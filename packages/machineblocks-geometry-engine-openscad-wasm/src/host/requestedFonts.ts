import type { CollectedScad } from "@machineblocks/scad-renderer";
import type { BindingPlan } from "@machineblocks/scad-render-target/customizer";

const FONT_ASSIGN = /\b(?:textFont|font)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const TEXT_FONT = /\bfont\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const TEXT_FONT_LIST = /\btextFont\s*=\s*(?:"[^"]*"|'[^']*')\s*;\s*\/\/\s*\[([^\]]+)\]/g;
const TEXT_STYLE_LIST = /\btextStyle\s*=\s*(?:"[^"]*"|'[^']*')\s*;\s*\/\/\s*\[([^\]]+)\]/g;

function add(names: Set<string>, value: string | undefined): void {
  const name = value?.trim();
  if (name) {
    names.add(name);
  }
}

function quoted(match: RegExpExecArray): string | undefined {
  return match[1] ?? match[2];
}

function optionNames(list: string): string[] {
  return list
    .split(",")
    .map((entry) => entry.split(":")[0]!.trim())
    .filter((entry) => entry.length > 0 && entry !== "none");
}

function assignments(source: string, pattern: RegExp): string[] {
  const values: string[] = [];
  pattern.lastIndex = 0;
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    const value = quoted(match);
    if (value !== undefined) {
      values.push(value);
    }
  }
  return values;
}

function lastAssignment(source: string, variable: string): string | undefined {
  const pattern = new RegExp(`\\b${variable}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "g");
  let last: string | undefined;
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    last = quoted(match);
  }
  return last;
}

function listValues(source: string, pattern: RegExp): string[] {
  const values: string[] = [];
  pattern.lastIndex = 0;
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    values.push(...optionNames(match[1]!));
  }
  return values;
}

/** Font names one SCAD text can request, including combined :style= names. */
export function fontNamesInScad(source: string): string[] {
  const names = new Set<string>();
  for (const value of assignments(source, FONT_ASSIGN)) {
    add(names, value);
  }
  for (const value of assignments(source, TEXT_FONT)) {
    add(names, value);
  }
  const fonts = [lastAssignment(source, "textFont"), ...listValues(source, TEXT_FONT_LIST)].filter(
    (value): value is string => Boolean(value?.trim()),
  );
  for (const font of fonts) {
    add(names, font);
  }
  const styles = [lastAssignment(source, "textStyle"), ...listValues(source, TEXT_STYLE_LIST)].filter(
    (value): value is string => Boolean(value?.trim()),
  );
  for (const font of fonts) {
    for (const style of styles) {
      add(names, `${font.trim()}:style=${style.trim()}`);
    }
  }
  return [...names];
}

function textOf(content: unknown): string | undefined {
  if (typeof content === "string") {
    return content;
  }
  if (content instanceof Uint8Array) {
    return new TextDecoder().decode(content);
  }
  return undefined;
}

function namesFromPresetFile(presetFile: string): string[] {
  try {
    const parsed = JSON.parse(presetFile) as { parameterSets?: Record<string, Record<string, unknown>> };
    const names = new Set<string>();
    for (const set of Object.values(parsed.parameterSets ?? {})) {
      const font = typeof set.textFont === "string" ? set.textFont : undefined;
      const style = typeof set.textStyle === "string" ? set.textStyle : undefined;
      add(names, font);
      if (font?.trim() && style?.trim()) {
        add(names, `${font.trim()}:style=${style.trim()}`);
      }
    }
    return [...names];
  } catch {
    return [];
  }
}

function namesFromBindingPlan(plan: BindingPlan | undefined): string[] {
  if (!plan) {
    return [];
  }
  const names = new Set<string>();
  let font: string | undefined;
  let style: string | undefined;
  for (const property of plan.properties) {
    if (property.name === "textFont" && typeof property.value === "string") {
      font = property.value;
      add(names, font);
    }
    if (property.name === "textStyle" && typeof property.value === "string") {
      style = property.value;
    }
  }
  if (font?.trim() && style?.trim()) {
    add(names, `${font.trim()}:style=${style.trim()}`);
  }
  return [...names];
}

/** Every font name the prepared model or preset catalog can request. */
export function requestedFontNames(
  collected: CollectedScad,
  presetFile?: string,
  bindingPlan?: BindingPlan,
): string[] {
  const names = new Set<string>(fontNamesInScad(collected.source));
  for (const file of collected.files) {
    if (!file.path.endsWith(".scad")) {
      continue;
    }
    const text = textOf(file.content);
    if (text) {
      for (const name of fontNamesInScad(text)) {
        names.add(name);
      }
    }
  }
  if (presetFile) {
    for (const name of namesFromPresetFile(presetFile)) {
      names.add(name);
    }
  }
  for (const name of namesFromBindingPlan(bindingPlan)) {
    names.add(name);
  }
  return [...names];
}
