'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('./parse');
const { checkEnv, compareIssues } = require('./check');
const { checkGit } = require('./git');
const { formatPretty, formatJson, summarize } = require('./report');

const VERSION = require('../package.json').version;

const HELP = `envdoctor — check your .env against .env.example before it breaks production.

Usage:
  envdoctor [options]

Options:
  --env <path>       Env file to check        (default: .env)
  --example <path>   Example/template file    (default: .env.example)
  --json             Machine-readable JSON output
  --strict           Warnings fail the run too
  --ci               CI mode: no colors, warnings fail (implies --strict)
  --no-color         Disable colors (NO_COLOR is also respected)
  -h, --help         Show this help
  -v, --version      Show version

Checks:
  missing variables, extra variables, empty values, duplicate keys,
  placeholder values (changeme, your-key-here, xxx, TODO, ...),
  malformed lines, a git-tracked .env, a .env missing from .gitignore,
  and real-looking secrets sitting in .env.example.
  Values are never printed — only key names and line numbers.

Exit codes:
  0  no errors (and no warnings with --strict / --ci)
  1  issues found
  2  usage or file error

Examples:
  envdoctor
  envdoctor --env .env.local --example .env.example
  envdoctor --ci
  envdoctor --json`;

class UsageError extends Error {}

function parseArgs(argv) {
  const opts = {
    env: '.env',
    example: '.env.example',
    json: false,
    strict: false,
    ci: false,
    noColor: false,
    help: false,
    version: false,
  };

  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];
    let inlineValue = null;
    const eq = arg.indexOf('=');
    if (arg.startsWith('--') && eq !== -1) {
      inlineValue = arg.slice(eq + 1);
      arg = arg.slice(0, eq);
    }

    const takeValue = (flag) => {
      if (inlineValue !== null && inlineValue !== '') return inlineValue;
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        throw new UsageError(`${flag} needs a path, e.g. ${flag} .env.local`);
      }
      i++;
      return next;
    };

    switch (arg) {
      case '--env':
        opts.env = takeValue('--env');
        break;
      case '--example':
        opts.example = takeValue('--example');
        break;
      case '--json':
        opts.json = true;
        break;
      case '--strict':
        opts.strict = true;
        break;
      case '--ci':
        opts.ci = true;
        opts.strict = true;
        break;
      case '--no-color':
        opts.noColor = true;
        break;
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '-v':
      case '--version':
        opts.version = true;
        break;
      default:
        throw new UsageError(
          arg.startsWith('-')
            ? `unknown option: ${arg}`
            : `unexpected argument: ${arg} (envdoctor takes options only — see --help)`
        );
    }
  }
  return opts;
}

function readFileOrThrow(filePath, flagHint) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      let hint = flagHint;
      // The other common template name is worth one helpful line.
      if (path.basename(filePath) === '.env.example' &&
          fs.existsSync(path.join(path.dirname(filePath), '.env.sample'))) {
        hint = 'Found .env.sample instead — run: envdoctor --example .env.sample';
      }
      const e = new UsageError(`file not found: ${filePath}${hint ? `\n  ${hint}` : ''}`);
      e.file = filePath;
      throw e;
    }
    const e = new UsageError(`could not read ${filePath}: ${err.message}`);
    e.file = filePath;
    throw e;
  }
}

/**
 * Run the CLI. Returns the exit code; writes to the given streams.
 * Kept injectable so tests can run it without spawning a process.
 */
function run(argv, io = {}) {
  const stdout = io.stdout || process.stdout;
  const stderr = io.stderr || process.stderr;
  const env = io.env || process.env;
  const isTTY = io.isTTY !== undefined ? io.isTTY : Boolean(stdout.isTTY);

  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    stderr.write(`envdoctor: ${err.message}\nRun "envdoctor --help" for usage.\n`);
    return 2;
  }

  if (opts.help) {
    stdout.write(HELP + '\n');
    return 0;
  }
  if (opts.version) {
    stdout.write(VERSION + '\n');
    return 0;
  }

  let envContent;
  let exampleContent;
  try {
    exampleContent = readFileOrThrow(
      opts.example,
      'Create one listing every variable your app needs (with placeholder values), or point --example at your template.'
    );
    envContent = readFileOrThrow(
      opts.env,
      `Copy ${opts.example} to ${opts.env} and fill in real values, or point --env at your env file.`
    );
  } catch (err) {
    if (opts.json) {
      stdout.write(JSON.stringify({ ok: false, error: err.message, file: err.file || null }, null, 2) + '\n');
    } else {
      stderr.write(`envdoctor: ${err.message}\n`);
    }
    return 2;
  }

  const parsedEnv = parseEnv(envContent);
  const parsedExample = parseEnv(exampleContent);
  const issues = [
    ...checkEnv(parsedEnv, parsedExample, { envName: opts.env, exampleName: opts.example }),
    ...checkGit(opts.env, opts.env),
  ];
  issues.sort(compareIssues);

  const { errors, warnings } = summarize(issues);
  const ok = errors === 0 && (!opts.strict || warnings === 0);
  const result = {
    issues,
    envName: opts.env,
    exampleName: opts.example,
    checked: parsedExample.byKey.size,
    ok,
    strict: opts.strict,
    ci: opts.ci,
  };

  if (opts.json) {
    stdout.write(formatJson(result) + '\n');
  } else {
    const color = isTTY && !opts.noColor && !opts.ci && !('NO_COLOR' in env);
    stdout.write(formatPretty(result, color) + '\n');
  }
  return ok ? 0 : 1;
}

module.exports = { run, parseArgs, HELP, VERSION };
