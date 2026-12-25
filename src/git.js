'use strict';

const { execFileSync } = require('node:child_process');
const path = require('node:path');

function git(args, cwd) {
  try {
    const out = execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return { ok: true, out: out.trim() };
  } catch {
    return { ok: false, out: '' };
  }
}

/**
 * Git-related checks for the env file. Returns [] when the file is not
 * inside a git repository (or git is not installed) — envdoctor should
 * never fail a check just because git is unavailable.
 *
 * @param {string} envPath path to the env file (as given / resolved)
 * @param {string} envName display name for messages
 * @returns {Array<object>} issues
 */
function checkGit(envPath, envName) {
  const abs = path.resolve(envPath);
  const dir = path.dirname(abs);

  const root = git(['rev-parse', '--show-toplevel'], dir);
  if (!root.ok || !root.out) return [];

  const rel = path.relative(root.out, abs).split(path.sep).join('/');
  if (rel.startsWith('../')) return [];

  const issues = [];
  const tracked = git(['ls-files', '--error-unmatch', '--', rel], root.out);
  if (tracked.ok) {
    issues.push({
      severity: 'error',
      type: 'git-tracked',
      key: null,
      file: envName,
      line: null,
      message: `${envName} is tracked by git — its secrets are in your repo history. Remove it with "git rm --cached ${rel}", add it to .gitignore, and rotate anything real that was committed`,
    });
    return issues;
  }

  const ignored = git(['check-ignore', '-q', '--', rel], root.out);
  if (!ignored.ok) {
    issues.push({
      severity: 'warning',
      type: 'not-gitignored',
      key: null,
      file: envName,
      line: null,
      message: `${envName} is not covered by .gitignore — one "git add ." could commit your secrets`,
    });
  }
  return issues;
}

module.exports = { checkGit };
