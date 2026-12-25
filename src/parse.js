'use strict';

/**
 * Minimal, dependency-free .env parser.
 *
 * Supports: KEY=value, `export KEY=value`, single/double-quoted values
 * (including multi-line quoted values), inline comments on unquoted
 * values, blank lines and full-line comments.
 *
 * Values are kept in memory only for checks — callers must never print
 * them. Malformed lines are reported by line number, never by content,
 * because a malformed line can still contain a secret.
 */

const KEY_RE = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

function stripInlineComment(value) {
  // dotenv-style: `KEY=value # comment`. A `#` only starts a comment
  // when preceded by whitespace, so `KEY=abc#123` keeps its value.
  const match = value.match(/\s+#.*$/);
  return match ? value.slice(0, match.index) : value;
}

function unquote(raw) {
  const value = raw.trim();
  if (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      const inner = value.slice(1, -1);
      // Double-quoted values interpret the common escapes; single-quoted
      // values are literal (matching dotenv behaviour).
      return first === '"'
        ? inner.replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\"/g, '"')
        : inner;
    }
  }
  return stripInlineComment(value).trim();
}

/**
 * Parse .env file content.
 *
 * @param {string} content raw file content
 * @returns {{
 *   entries: Array<{key: string, value: string, line: number}>,
 *   byKey: Map<string, {key: string, value: string, line: number}>,
 *   duplicates: Array<{key: string, lines: number[]}>,
 *   malformed: Array<{line: number, reason: string}>
 * }}
 */
function parseEnv(content) {
  const entries = [];
  const malformed = [];
  const lines = String(content).replace(/^﻿/, '').split(/\r\n|\r|\n/);

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    let line = lines[i].trim();

    if (line === '' || line.startsWith('#')) continue;
    if (line.startsWith('export ')) line = line.slice('export '.length).trim();

    const eq = line.indexOf('=');
    if (eq === -1) {
      malformed.push({ line: lineNo, reason: 'no "=" found' });
      continue;
    }

    const key = line.slice(0, eq).trim();
    if (key === '') {
      malformed.push({ line: lineNo, reason: 'empty key' });
      continue;
    }
    if (!KEY_RE.test(key)) {
      malformed.push({ line: lineNo, reason: `invalid key "${key}"` });
      continue;
    }

    let rawValue = line.slice(eq + 1).trim();

    // Multi-line quoted value: keep consuming lines until the closing
    // quote appears (or the file ends, which is malformed).
    const quote = rawValue[0];
    if ((quote === '"' || quote === "'") && !(rawValue.length >= 2 && rawValue.endsWith(quote))) {
      let closed = false;
      while (i + 1 < lines.length) {
        i++;
        rawValue += '\n' + lines[i];
        if (lines[i].trimEnd().endsWith(quote)) {
          closed = true;
          break;
        }
      }
      if (!closed) {
        malformed.push({ line: lineNo, reason: 'unterminated quoted value' });
        continue;
      }
    }

    entries.push({ key, value: unquote(rawValue), line: lineNo });
  }

  const byKey = new Map();
  const linesByKey = new Map();
  for (const entry of entries) {
    // Last occurrence wins, matching dotenv.
    byKey.set(entry.key, entry);
    if (!linesByKey.has(entry.key)) linesByKey.set(entry.key, []);
    linesByKey.get(entry.key).push(entry.line);
  }

  const duplicates = [...linesByKey.entries()]
    .filter(([, keyLines]) => keyLines.length > 1)
    .map(([key, keyLines]) => ({ key, lines: keyLines }));

  return { entries, byKey, duplicates, malformed };
}

module.exports = { parseEnv, KEY_RE };
