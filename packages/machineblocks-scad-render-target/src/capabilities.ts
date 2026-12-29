import type { BlockDefinition, CapabilityDefinition, CompositionNode, SourceLocation } from "@blockml/bom";
import type { RenderContext } from "@blockml/compiler";
import { effectiveCompositions } from "@machineblocks/render";
import { FUNCTION_NO_RUNTIME, IMPLEMENTATION_UNSUPPORTED } from "./diagnostics.js";
import type { LowerError } from "./lower.js";
import { scadMathCall } from "./lower.js";
import { moduleNameForManifestation } from "./naming.js";

type Registry = RenderContext["session"]["typeRegistry"];

export const OPENSCAD_LANGUAGE = "org.blockml.bml.language.OpenSCAD";

export interface BeanBinding {
  typeFqn: string;
  scope: "local" | "context";
}

export type BeanScope = ReadonlyMap<string, BeanBinding>;

export interface ImplementationError {
  ok: false;
  code: string;
  message: string;
  source?: SourceLocation | undefined;
}

/**
 * Beans visible in `block`: context beans of the enclosing definitions, then
 * every bean bound in the block's effective compositions.
 */
export function beansIn(
  block: BlockDefinition,
  enclosing: BeanScope = new Map(),
  registry?: Registry,
): Map<string, BeanBinding> {
  const visible = new Map<string, BeanBinding>();
  for (const [name, binding] of enclosing) {
    if (binding.scope === "context") {
      visible.set(name, binding);
    }
  }
  const compositions = registry
    ? effectiveCompositions(block, registry)
    : block.compositions.length > 0
      ? block.compositions
      : block.members.flatMap((member) =>
          member.kind === "aggregation" && member.composition ? [member.composition] : [],
        );
  const nodes: CompositionNode[] = compositions.flatMap((composition) => composition.children);
  collectBeans(nodes, visible);
  return visible;
}

function collectBeans(nodes: readonly CompositionNode[], into: Map<string, BeanBinding>): void {
  for (const node of nodes) {
    if (node.kind === "virtualContainer") {
      collectBeans(node.children, into);
      continue;
    }
    const bean = node.instance.bean;
    if (bean?.kind === "literal" && typeof bean.value === "string" && bean.value.length > 0) {
      into.set(bean.value, { typeFqn: node.instance.typeFqn, scope: node.instance.scope ?? "local" });
    }
  }
}

/**
 * OpenSCAD capability implementations used by one generated file.
 * Every function and module an implementation declares is prefixed with the
 * owning block's module name, so the capability formatValue on
 * a.b.Utils becomes mb__a__b__Utils__formatValue.
 */
export class ScadFunctions {
  private readonly owners = new Map<string, BlockDefinition>();

  constructor(private readonly registry: Registry) {}

  resolve(beans: BeanScope, bean: string, capability: string): { ok: true; functionName: string } | LowerError {
    const binding = beans.get(bean);
    if (!binding) {
      return { ok: false, code: FUNCTION_NO_RUNTIME, message: `@${bean} is not bound in this block.` };
    }
    const owner = this.implementationOwner(binding.typeFqn, capability);
    if (!owner) {
      return {
        ok: false,
        code: FUNCTION_NO_RUNTIME,
        message: `@${bean}.${capability} has no OpenSCAD implementation on ${binding.typeFqn}.`,
      };
    }
    this.owners.set(owner.type, owner);
    return { ok: true, functionName: functionName(owner.type, capability) };
  }

  render(): { ok: true; text: string } | ImplementationError {
    const sections: string[] = [];
    for (const owner of this.owners.values()) {
      const rendered = renderOwner(owner);
      if (!rendered.ok) {
        return rendered;
      }
      sections.push(rendered.text);
    }
    return { ok: true, text: sections.join("\n\n") };
  }

  private implementationOwner(typeFqn: string, capability: string): BlockDefinition | undefined {
    const seen = new Set<string>();
    let current = this.registry.get(typeFqn)?.block;
    while (current && !seen.has(current.type)) {
      seen.add(current.type);
      if (scadCapabilities(current).some((member) => member.name === capability)) {
        return current;
      }
      current = current.baseType ? this.registry.get(current.baseType)?.block : undefined;
    }
    return undefined;
  }
}

function functionName(ownerFqn: string, name: string): string {
  return `${moduleNameForManifestation(ownerFqn)}__${name}`;
}

function scadCapabilities(block: BlockDefinition): CapabilityDefinition[] {
  return block.members.filter(
    (member): member is CapabilityDefinition =>
      member.kind === "capability" && member.implementation?.languageFqn === OPENSCAD_LANGUAGE,
  );
}

function renderOwner(owner: BlockDefinition): { ok: true; text: string } | ImplementationError {
  const capabilities = scadCapabilities(owner);
  const declared = new Set<string>();
  for (const capability of capabilities) {
    for (const name of declaredNames(capability.implementation?.source ?? "")) {
      declared.add(name);
    }
  }
  const parts: string[] = [];
  for (const capability of capabilities) {
    const implementation = capability.implementation;
    if (!implementation) {
      continue;
    }
    const source = implementation.sourceLocation ?? capability.source;
    const fail = (message: string): ImplementationError => ({
      ok: false,
      code: IMPLEMENTATION_UNSUPPORTED,
      message: `${owner.type}.${capability.name}: ${message}`,
      source,
    });
    if ((implementation.embeddedExpressions ?? []).length > 0) {
      return fail("embedded <$ $> expressions are not translated to OpenSCAD.");
    }
    if (!declaredNames(implementation.source).includes(capability.name)) {
      return fail(`the implementation does not declare function ${capability.name}.`);
    }
    const translated = translate(dedent(implementation.source), owner.type, declared);
    if (!translated.ok) {
      return fail(translated.message);
    }
    parts.push(`// ${owner.type}.${capability.name}\n${translated.text}`);
  }
  return { ok: true, text: parts.join("\n\n") };
}

function declaredNames(source: string): string[] {
  const names: string[] = [];
  const pattern = /\b(?:function|module)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
  for (const segment of codeSegments(source)) {
    for (const match of segment.matchAll(pattern)) {
      if (match[1]) {
        names.push(match[1]);
      }
    }
  }
  return names;
}

function codeSegments(source: string): string[] {
  const segments: string[] = [];
  let current = "";
  let index = 0;
  while (index < source.length) {
    const skipped = skipNonCode(source, index);
    if (skipped > index) {
      segments.push(current);
      current = "";
      index = skipped;
      continue;
    }
    current += source[index];
    index += 1;
  }
  segments.push(current);
  return segments;
}

/** End of the string literal or comment starting at `index`, else `index`. */
function skipNonCode(source: string, index: number): number {
  const char = source[index];
  const next = source[index + 1];
  if (char === '"') {
    let cursor = index + 1;
    while (cursor < source.length && source[cursor] !== '"') {
      cursor += source[cursor] === "\\" ? 2 : 1;
    }
    return Math.min(cursor + 1, source.length);
  }
  if (char === "/" && next === "/") {
    const end = source.indexOf("\n", index);
    return end < 0 ? source.length : end;
  }
  if (char === "/" && next === "*") {
    const end = source.indexOf("*/", index + 2);
    return end < 0 ? source.length : end + 2;
  }
  return index;
}

/**
 * Prefixes calls of declared names and lowers #math calls. Strings and
 * comments are copied unchanged.
 */
function translate(
  source: string,
  ownerFqn: string,
  declared: ReadonlySet<string>,
): { ok: true; text: string } | { ok: false; message: string } {
  let out = "";
  let index = 0;
  while (index < source.length) {
    const skipped = skipNonCode(source, index);
    if (skipped > index) {
      out += source.slice(index, skipped);
      index = skipped;
      continue;
    }
    const char = source[index] ?? "";
    if (char === "@") {
      return { ok: false, message: "bean calls inside an OpenSCAD implementation are not translated." };
    }
    const service = char === "#" ? /^#([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)\s*\(/.exec(source.slice(index)) : null;
    if (service) {
      const open = index + service[0].length - 1;
      const call = callArguments(source, open);
      if (!call) {
        return { ok: false, message: `unbalanced parentheses after #${service[1]}.${service[2]}.` };
      }
      const args: string[] = [];
      for (const arg of call.args) {
        const inner = translate(arg, ownerFqn, declared);
        if (!inner.ok) {
          return inner;
        }
        args.push(inner.text.trim());
      }
      const callee = `#${service[1]}.${service[2]}`;
      const scad = scadMathCall(callee, args);
      if (!scad) {
        return { ok: false, message: `${callee} has no OpenSCAD runtime.` };
      }
      out += scad;
      index = call.end;
      continue;
    }
    if (/[A-Za-z_]/.test(char) && !/[A-Za-z0-9_.$]/.test(source[index - 1] ?? "")) {
      const identifier = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(index))?.[0] ?? char;
      const after = source.slice(index + identifier.length);
      out += declared.has(identifier) && /^\s*\(/.test(after) ? functionName(ownerFqn, identifier) : identifier;
      index += identifier.length;
      continue;
    }
    out += char;
    index += 1;
  }
  return { ok: true, text: out };
}

/** Top-level arguments of the call whose "(" is at `open`. */
function callArguments(source: string, open: number): { args: string[]; end: number } | undefined {
  const args: string[] = [];
  let depth = 0;
  let start = open + 1;
  let index = open;
  while (index < source.length) {
    const skipped = skipNonCode(source, index);
    if (skipped > index) {
      index = skipped;
      continue;
    }
    const char = source[index];
    if (char === "(" || char === "[" || char === "{") {
      depth += 1;
    } else if (char === ")" || char === "]" || char === "}") {
      depth -= 1;
      if (depth === 0) {
        const last = source.slice(start, index);
        if (last.trim().length > 0 || args.length > 0) {
          args.push(last);
        }
        return { args, end: index + 1 };
      }
    } else if (char === "," && depth === 1) {
      args.push(source.slice(start, index));
      start = index + 1;
    }
    index += 1;
  }
  return undefined;
}

function dedent(source: string): string {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  while (lines.length > 0 && (lines[0] ?? "").trim().length === 0) {
    lines.shift();
  }
  while (lines.length > 0 && (lines[lines.length - 1] ?? "").trim().length === 0) {
    lines.pop();
  }
  const indents = lines
    .filter((line) => line.trim().length > 0)
    .map((line) => /^[ \t]*/.exec(line)?.[0].length ?? 0);
  const common = indents.length > 0 ? Math.min(...indents) : 0;
  return lines.map((line) => (line.trim().length === 0 ? "" : line.slice(common).trimEnd())).join("\n");
}
