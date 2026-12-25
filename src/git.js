'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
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
  let abs = path.resolve(envPath);
  try { abs = fs.realpathSync.native(abs); } catch { /* keep resolved */ }
  const dir = path.dirname(abs);

  const root = git(['rev-parse', '--show-toplevel'], dir);
  if (!root.ok || !root.out) return [];
  // git prints forward slashes on Windows and the real path on macOS
  // (/private/var/...), while path.resolve may give C:\\... or /var/... —
  // normalize both sides or path.relative escapes the repo.
  let rootDir = path.resolve(root.out);
  try { rootDir = fs.realpathSync.native(rootDir); } catch { /* keep resolved */ }

  const rel = path.relative(rootDir, abs).split(path.sep).join('/');
  if (rel.startsWith('../')) return [];

  const issues = [];
  const tracked = git(['ls-files', '--error-unmatch', '--', rel], rootDir);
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

  const ignored = git(['check-ignore', '-q', '--', rel], rootDir);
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
