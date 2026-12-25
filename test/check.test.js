'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseEnv } = require('../src/parse');
const { checkEnv, isPlaceholder, looksLikeSecret } = require('../src/check');

function check(envText, exampleText) {
  return checkEnv(parseEnv(envText), parseEnv(exampleText));
}
const types = (issues) => issues.map((i) => `${i.severity}:${i.type}:${i.key}`);

test('clean env produces no issues', () => {
  assert.deepEqual(check('PORT=3000\n', 'PORT=3000\n'), []);
});

test('missing variables are errors', () => {
  const issues = check('PORT=3000\n', 'PORT=3000\nDATABASE_URL=postgres://x\n');
  assert.deepEqual(types(issues), ['error:missing:DATABASE_URL']);
});

test('extra variables are warnings', () => {
  const issues = check('PORT=3000\nDEBUG=true\n', 'PORT=3000\n');
  assert.deepEqual(types(issues), ['warning:extra:DEBUG']);
});

test('empty values are errors, empty example values are fine', () => {
  const issues = check('PORT=\n', 'PORT=\n');
  assert.deepEqual(types(issues), ['error:empty:PORT']);
});

test('placeholder values in .env are errors', () => {
  for (const value of ['changeme', 'your-key-here', 'xxx', 'TODO', '<insert-key>', 'your_api_key']) {
    const issues = check(`API_KEY=${value}\n`, 'API_KEY=your-key-here\n');
    assert.deepEqual(types(issues), ['error:placeholder:API_KEY'], value);
  }
});

test('real-looking values are not placeholders', () => {
  assert.equal(isPlaceholder('sk-proj-abc123def456'), false);
  assert.equal(isPlaceholder('production'), false);
  assert.equal(isPlaceholder('3000'), false);
});

test('duplicate keys in .env are errors, in the example warnings', () => {
  assert.deepEqual(
    types(check('A=1\nA=2\n', 'A=1\n')),
    ['error:duplicate:A']
  );
  assert.deepEqual(
    types(check('A=1\n', 'A=1\nA=2\n')),
    ['warning:duplicate:A']
  );
});

test('malformed lines in either file are errors', () => {
  const issues = check('broken line\n', 'also broken\n');
  assert.equal(issues.filter((i) => i.type === 'malformed').length, 2);
  assert.ok(issues.every((i) => i.severity === 'error'));
});

test('secret-looking values in .env.example are errors', () => {
  // Fake, made-up values that merely have the shape of real credentials.
  // Built dynamically so no secret-shaped literal sits in the repo.
  const example = [
    'OPENAI_KEY=' + 'sk-' + 'a1'.repeat(10),
    'GITHUB_TOKEN=' + 'ghp_' + 'b2'.repeat(15),
    'AWS_KEY=' + 'AKIA' + 'C3'.repeat(8),
  ].join('\n');
  const env = 'OPENAI_KEY=real-value-1\nGITHUB_TOKEN=real-value-2\nAWS_KEY=real-value-3\n';
  const issues = check(env, example);
  assert.equal(issues.filter((i) => i.type === 'secret-in-example').length, 3);
});

test('placeholder values in .env.example are not flagged as secrets', () => {
  assert.equal(looksLikeSecret('API_KEY', 'your-key-here'), false);
  assert.equal(looksLikeSecret('JWT_SECRET', 'changeme'), false);
  assert.equal(looksLikeSecret('DATABASE_URL', 'postgres://user:password@localhost:5432/app'), false);
  assert.deepEqual(check('API_KEY=real-value\n', 'API_KEY=your-key-here\n'), []);
});

test('long random value on a sensitive key in the example is flagged', () => {
  assert.equal(looksLikeSecret('SESSION_SECRET', 'aB3dEf6hIjKlMnOpQrStUvWx'), true);
  assert.equal(looksLikeSecret('APP_NAME', 'aB3dEf6hIjKlMnOpQrStUvWx'), false);
});

test('issue messages never contain values', () => {
  const secret = 'super-secret-value-12345';
  const issues = check(`API_KEY=${secret}\nAPI_KEY=${secret}\n`, 'API_KEY=your-key-here\nOTHER=1\n');
  assert.ok(issues.length > 0);
  for (const i of issues) assert.ok(!i.message.includes(secret), i.message);
});

test('errors sort before warnings', () => {
  const issues = check('EXTRA=1\n', 'MISSING=1\n');
  assert.deepEqual(issues.map((i) => i.severity), ['error', 'warning']);
});
