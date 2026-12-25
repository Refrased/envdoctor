'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { run } = require('../src/cli');

function fixture(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'envdoctor-test-'));
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

function invoke(argv, opts = {}) {
  let out = '';
  let err = '';
  const code = run(argv, {
    stdout: { write: (s) => { out += s; } },
    stderr: { write: (s) => { err += s; } },
    env: opts.env || {},
    isTTY: Boolean(opts.isTTY),
  });
  return { code, out, err };
}

function argsFor(dir, extra = []) {
  return ['--env', path.join(dir, '.env'), '--example', path.join(dir, '.env.example'), ...extra];
}

test('exit 0 when .env matches the example', () => {
  const dir = fixture({ '.env': 'PORT=3000\n', '.env.example': 'PORT=3000\n' });
  const { code, out } = invoke(argsFor(dir));
  assert.equal(code, 0);
  assert.match(out, /All good/);
});

test('exit 1 when there are errors', () => {
  const dir = fixture({ '.env': 'PORT=\n', '.env.example': 'PORT=3000\nDATABASE_URL=x\n' });
  const { code, out } = invoke(argsFor(dir));
  assert.equal(code, 1);
  assert.match(out, /DATABASE_URL/);
  assert.match(out, /2 errors/);
});

test('warnings pass by default and fail with --strict and --ci', () => {
  const dir = fixture({ '.env': 'PORT=3000\nDEBUG=true\n', '.env.example': 'PORT=3000\n' });
  assert.equal(invoke(argsFor(dir)).code, 0);
  assert.equal(invoke(argsFor(dir, ['--strict'])).code, 1);
  assert.equal(invoke(argsFor(dir, ['--ci'])).code, 1);
});

test('--json emits parseable JSON with summary and issues', () => {
  const dir = fixture({ '.env': 'PORT=3000\nDEBUG=true\n', '.env.example': 'PORT=3000\nDATABASE_URL=x\n' });
  const { code, out } = invoke(argsFor(dir, ['--json']));
  assert.equal(code, 1);
  const data = JSON.parse(out);
  assert.equal(data.ok, false);
  assert.equal(data.summary.checked, 2);
  assert.equal(data.summary.errors, 1);
  assert.equal(data.summary.warnings, 1);
  assert.equal(data.summary.byType.missing, 1);
  assert.ok(data.issues.every((i) => 'severity' in i && 'type' in i && 'message' in i));
});

test('--json on a clean env reports ok', () => {
  const dir = fixture({ '.env': 'PORT=3000\n', '.env.example': 'PORT=3000\n' });
  const { code, out } = invoke(argsFor(dir, ['--json']));
  assert.equal(code, 0);
  assert.equal(JSON.parse(out).ok, true);
});

test('missing files exit 2 with a helpful message', () => {
  const dir = fixture({ '.env.example': 'PORT=3000\n' });
  const { code, err } = invoke(argsFor(dir));
  assert.equal(code, 2);
  assert.match(err, /file not found/);
  assert.match(err, /Copy .*\.env\.example/);
});

test('missing file with --json still emits JSON and exits 2', () => {
  const dir = fixture({});
  const { code, out } = invoke(argsFor(dir, ['--json']));
  assert.equal(code, 2);
  assert.equal(JSON.parse(out).ok, false);
});

test('unknown options and stray arguments exit 2', () => {
  assert.equal(invoke(['--nope']).code, 2);
  assert.equal(invoke(['positional']).code, 2);
  assert.equal(invoke(['--env']).code, 2);
});

test('--help and --version exit 0', () => {
  const help = invoke(['--help']);
  assert.equal(help.code, 0);
  assert.match(help.out, /Exit codes/);
  const version = invoke(['--version']);
  assert.equal(version.code, 0);
  assert.match(version.out.trim(), /^\d+\.\d+\.\d+$/);
});

test('--env=path style is accepted', () => {
  const dir = fixture({ '.env': 'PORT=3000\n', '.env.example': 'PORT=3000\n' });
  const { code } = invoke([`--env=${path.join(dir, '.env')}`, `--example=${path.join(dir, '.env.example')}`]);
  assert.equal(code, 0);
});

test('colors appear on a TTY and respect NO_COLOR / --no-color / non-TTY', () => {
  const dir = fixture({ '.env': 'PORT=\n', '.env.example': 'PORT=3000\n' });
  assert.ok(invoke(argsFor(dir), { isTTY: true }).out.includes('\x1b['));
  assert.ok(!invoke(argsFor(dir), { isTTY: true, env: { NO_COLOR: '1' } }).out.includes('\x1b['));
  assert.ok(!invoke(argsFor(dir, ['--no-color']), { isTTY: true }).out.includes('\x1b['));
  assert.ok(!invoke(argsFor(dir), { isTTY: false }).out.includes('\x1b['));
});

test('values are never printed', () => {
  const secret = 'do-not-print-me-98765';
  const dir = fixture({
    '.env': `API_KEY=${secret}\nAPI_KEY=${secret}\n`,
    '.env.example': 'API_KEY=your-key-here\n',
  });
  const { out, err } = invoke(argsFor(dir));
  assert.ok(!out.includes(secret));
  assert.ok(!err.includes(secret));
});

test('a git-tracked .env is an error; gitignored is clean; unignored warns', (t) => {
  const dir = fixture({ '.env': 'PORT=3000\n', '.env.example': 'PORT=3000\n' });
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
  } catch {
    t.skip('git not available');
    return;
  }

  // Not tracked, not gitignored -> warning only.
  let result = invoke(argsFor(dir, ['--json']));
  let data = JSON.parse(result.out);
  assert.equal(result.code, 0);
  assert.equal(data.summary.byType['not-gitignored'], 1);

  // Gitignored -> clean.
  fs.writeFileSync(path.join(dir, '.gitignore'), '.env\n');
  result = invoke(argsFor(dir, ['--json']));
  data = JSON.parse(result.out);
  assert.equal(result.code, 0);
  assert.equal(data.issues.length, 0);

  // Tracked (staged is enough for ls-files) -> error, even though gitignored.
  execFileSync('git', ['add', '-f', '.env'], { cwd: dir });
  result = invoke(argsFor(dir, ['--json']));
  data = JSON.parse(result.out);
  assert.equal(result.code, 1);
  assert.equal(data.summary.byType['git-tracked'], 1);
});

test('the bin entry point runs and sets the exit code', () => {
  const dir = fixture({ '.env': 'PORT=\n', '.env.example': 'PORT=3000\n' });
  const bin = path.join(__dirname, '..', 'bin', 'envdoctor.js');
  const result = spawnSync(process.execPath, [bin, ...argsFor(dir)], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /envdoctor/);
});
