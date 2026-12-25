'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseEnv } = require('../src/parse');

test('parses simple KEY=value lines, comments and blanks', () => {
  const { byKey, malformed } = parseEnv('# comment\n\nPORT=3000\nHOST=localhost\n');
  assert.equal(byKey.get('PORT').value, '3000');
  assert.equal(byKey.get('HOST').value, 'localhost');
  assert.equal(malformed.length, 0);
});

test('supports export prefix and spaces around =', () => {
  const { byKey } = parseEnv('export API_KEY = abc123\n');
  assert.equal(byKey.get('API_KEY').value, 'abc123');
});

test('strips quotes and inline comments, keeps # inside values', () => {
  const { byKey } = parseEnv(
    'A="quoted value"\nB=\'single\'\nC=plain # a comment\nD=abc#123\n'
  );
  assert.equal(byKey.get('A').value, 'quoted value');
  assert.equal(byKey.get('B').value, 'single');
  assert.equal(byKey.get('C').value, 'plain');
  assert.equal(byKey.get('D').value, 'abc#123');
});

test('handles CRLF and a BOM', () => {
  const { byKey } = parseEnv('﻿PORT=3000\r\nHOST=localhost\r\n');
  assert.equal(byKey.get('PORT').value, '3000');
  assert.equal(byKey.get('HOST').value, 'localhost');
});

test('handles multi-line quoted values', () => {
  const { byKey, malformed } = parseEnv('KEY="line one\nline two"\nPORT=3000\n');
  assert.equal(byKey.get('KEY').value, 'line one\nline two');
  assert.equal(byKey.get('PORT').value, '3000');
  assert.equal(malformed.length, 0);
});

test('reports malformed lines by number, without content', () => {
  const { malformed, byKey } = parseEnv('PORT=3000\nnot a var\n=orphan\n9BAD=x\n');
  assert.deepEqual(malformed.map((m) => m.line), [2, 3, 4]);
  assert.equal(byKey.size, 1);
});

test('reports unterminated quoted values as malformed', () => {
  const { malformed } = parseEnv('KEY="never closed\nPORT=3000\n');
  assert.equal(malformed.length, 1);
  assert.equal(malformed[0].line, 1);
});

test('detects duplicates and keeps the last value', () => {
  const { byKey, duplicates } = parseEnv('NODE_ENV=development\nNODE_ENV=production\n');
  assert.equal(byKey.get('NODE_ENV').value, 'production');
  assert.deepEqual(duplicates, [{ key: 'NODE_ENV', lines: [1, 2] }]);
});

test('empty values parse as empty strings', () => {
  const { byKey } = parseEnv('PORT=\nHOST=""\n');
  assert.equal(byKey.get('PORT').value, '');
  assert.equal(byKey.get('HOST').value, '');
});
