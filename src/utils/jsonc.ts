
import { parse as parseJsonc, modify, applyEdits, type ParseError } from "jsonc-parser";

export interface JsoncParseResult<T = any> {
  data: T | null;
  errors: ParseError[];
}

export const JSONC_PARSE_OPTIONS = {
  allowTrailingComma: true,
  allowEmptyContent: true,
  disallowComments: false,
} as const;

export function parseJsoncText<T = any>(text: string): JsoncParseResult<T> {
  const errors: ParseError[] = [];
  const data = parseJsonc(text, errors, JSONC_PARSE_OPTIONS);
  return { data: (data ?? null) as T | null, errors };
}

export function hasComments(text: string): boolean {
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "/" && (text[i + 1] === "/" || text[i + 1] === "*")) return true;
  }
  return false;
}

export function setJsoncValue(
  text: string,
  path: (string | number)[],
  value: unknown
): string {
  const edits = modify(text, path, value, {
    formattingOptions: { insertSpaces: true, tabSize: 2, eol: detectEol(text) },
  });
  return applyEdits(text, edits);
}

export function deleteJsoncKey(text: string, path: (string | number)[]): string {
  const edits = modify(text, path, undefined, {
    formattingOptions: { insertSpaces: true, tabSize: 2, eol: detectEol(text) },
  });
  return applyEdits(text, edits);
}

export function detectEol(text: string): string {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

export function mergeJsoncObject(
  text: string,
  path: (string | number)[],
  patch: Record<string, unknown>,
  opts?: { removeKeys?: string[] }
): string {
  let out = text;
  for (const key of opts?.removeKeys ?? []) {
    out = deleteJsoncKey(out, [...path, key]);
  }
  for (const [key, value] of Object.entries(patch)) {
    out = setJsoncValue(out, [...path, key], value);
  }
  return out;
}

export interface JsoncFileRead<T = any> {

  text: string;

  data: T | null;

  exists: boolean;

  hasComments: boolean;
  errors: ParseError[];
}
