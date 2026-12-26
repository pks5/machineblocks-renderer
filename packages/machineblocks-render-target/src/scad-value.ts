/** Structurally the same as RenderRequest.defines values of @machineblocks/scad-renderer. */
export type ScadValue = number | boolean | string | null | ScadValue[];

export function scadString(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** SCAD literal of a value, as the writer prints it. */
export function formatScad(value: ScadValue): string {
  if (value === null) {
    return "undef";
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => formatScad(item)).join(", ")}]`;
  }
  if (typeof value === "string") {
    return scadString(value);
  }
  return String(value);
}

const NUMBER = /^-?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/;
const ESCAPES: Readonly<Record<string, string>> = { n: "\n", t: "\t", r: "\r" };

/**
 * Value of one SCAD literal: a number, a double-quoted string, true, false,
 * undef, or a vector of those. Undefined for anything else, such as an expression.
 */
export function parseScadLiteral(text: string): ScadValue | undefined {
  const parser = { text, at: 0 };
  const value = parseValue(parser);
  skipSpace(parser);
  return value.ok && parser.at === text.length ? value.value : undefined;
}

interface Parser {
  text: string;
  at: number;
}

type Parsed = { ok: true; value: ScadValue } | { ok: false };

function parseValue(parser: Parser): Parsed {
  skipSpace(parser);
  const rest = parser.text.slice(parser.at);
  if (rest.startsWith("[")) {
    return parseVector(parser);
  }
  if (rest.startsWith('"')) {
    return parseString(parser);
  }
  for (const [word, value] of [
    ["true", true],
    ["false", false],
    ["undef", null],
  ] as const) {
    if (rest.startsWith(word) && !/[A-Za-z0-9_]/.test(rest.charAt(word.length))) {
      parser.at += word.length;
      return { ok: true, value };
    }
  }
  const number = NUMBER.exec(rest);
  if (number && !/[A-Za-z0-9_.]/.test(rest.charAt(number[0].length))) {
    parser.at += number[0].length;
    return { ok: true, value: Number(number[0]) };
  }
  return { ok: false };
}

function parseVector(parser: Parser): Parsed {
  parser.at += 1;
  const items: ScadValue[] = [];
  skipSpace(parser);
  if (parser.text.charAt(parser.at) === "]") {
    parser.at += 1;
    return { ok: true, value: items };
  }
  for (;;) {
    const item = parseValue(parser);
    if (!item.ok) {
      return item;
    }
    items.push(item.value);
    skipSpace(parser);
    const next = parser.text.charAt(parser.at);
    parser.at += 1;
    if (next === "]") {
      return { ok: true, value: items };
    }
    if (next !== ",") {
      return { ok: false };
    }
  }
}

function parseString(parser: Parser): Parsed {
  let value = "";
  for (let at = parser.at + 1; at < parser.text.length; at += 1) {
    const char = parser.text.charAt(at);
    if (char === '"') {
      parser.at = at + 1;
      return { ok: true, value };
    }
    if (char === "\\") {
      at += 1;
      const escaped = parser.text.charAt(at);
      value += ESCAPES[escaped] ?? escaped;
      continue;
    }
    value += char;
  }
  return { ok: false };
}

function skipSpace(parser: Parser): void {
  while (/\s/.test(parser.text.charAt(parser.at))) {
    parser.at += 1;
  }
}
