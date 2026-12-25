'use strict';

/**
 * The checks. Every issue is { severity, type, key, file, line, message }.
 * Messages never contain a value — envdoctor must be safe to run in CI
 * logs, so it reports key names and line numbers only.
 */

const PLACEHOLDER_PATTERNS = [
  /^change[-_ ]?me$/i,
  /^your[-_ ].*$/i, // your-key-here, your_api_key, "your key here"
  /^x{2,}$/i, // xxx, XXXX
  /^todo\b/i,
  /^fixme\b/i,
  /^placeholder$/i,
  /^replace[-_ ]?me$/i,
  /^insert[-_ ].*$/i,
  /^<.*>$/, // <your-key>
  /^\$\{.*\}$/, // ${SOME_VAR} left unexpanded
  /^(dummy|sample|example|test)[-_ ]?(key|secret|token|value)?$/i,
  /^123456(78|789)?$/,
  /^password123$/i,
  /^secret123$/i,
  /^none$/i,
  /^null$/i,
  /^undefined$/i,
];

const SENSITIVE_KEY_RE = /(secret|token|password|passwd|api[-_]?key|private|credential|auth)/i;

// Well-known credential shapes. If one of these shows up in the example
// file (which is meant to be committed), it is almost certainly real.
const SECRET_VALUE_PATTERNS = [
  /^sk-[A-Za-z0-9_-]{16,}$/, // OpenAI-style
  /^sk_live_[A-Za-z0-9]{16,}$/, // Stripe live
  /^gh[pousr]_[A-Za-z0-9]{20,}$/, // GitHub tokens
  /^github_pat_[A-Za-z0-9_]{20,}$/,
  /^AKIA[A-Z0-9]{16}$/, // AWS access key id
  /^xox[baprs]-[A-Za-z0-9-]{10,}$/, // Slack
  /^AIza[A-Za-z0-9_-]{20,}$/, // Google API key
  /^-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /^eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}$/, // JWT
];

function isPlaceholder(value) {
  return PLACEHOLDER_PATTERNS.some((re) => re.test(value.trim()));
}

function looksLikeSecret(key, value) {
  const v = value.trim();
  if (v === '' || isPlaceholder(v)) return false;
  if (SECRET_VALUE_PATTERNS.some((re) => re.test(v))) return true;
  // A long, mixed-character value on a sensitive-looking key in the
  // example file is suspicious even without a known prefix.
  if (
    SENSITIVE_KEY_RE.test(key) &&
    v.length >= 24 &&
    /[a-z]/.test(v) &&
    /[A-Z0-9]/.test(v) &&
    !/localhost|127\.0\.0\.1|example\.(com|org|net)/i.test(v)
  ) {
    return true;
  }
  return false;
}

function issue(severity, type, key, file, line, message) {
  return { severity, type, key: key || null, file, line: line || null, message };
}

/**
 * Compare a parsed .env against a parsed .env.example.
 *
 * @param {object} env parsed .env (from parseEnv)
 * @param {object} example parsed .env.example
 * @param {{envName?: string, exampleName?: string}} [names] display names
 * @returns {Array<object>} issues, errors first then warnings
 */
function checkEnv(env, example, names = {}) {
  const envName = names.envName || '.env';
  const exampleName = names.exampleName || '.env.example';
  const issues = [];

  for (const { line, reason } of env.malformed) {
    issues.push(issue('error', 'malformed', null, envName, line,
      `malformed line in ${envName} (${reason})`));
  }
  for (const { line, reason } of example.malformed) {
    issues.push(issue('error', 'malformed', null, exampleName, line,
      `malformed line in ${exampleName} (${reason})`));
  }

  for (const { key, lines } of env.duplicates) {
    issues.push(issue('error', 'duplicate', key, envName, lines[lines.length - 1],
      `defined ${lines.length} times in ${envName} (lines ${lines.join(', ')}); only the last one is used`));
  }
  for (const { key, lines } of example.duplicates) {
    issues.push(issue('warning', 'duplicate', key, exampleName, lines[lines.length - 1],
      `defined ${lines.length} times in ${exampleName} (lines ${lines.join(', ')})`));
  }

  for (const key of example.byKey.keys()) {
    if (!env.byKey.has(key)) {
      issues.push(issue('error', 'missing', key, envName, null,
        `in ${exampleName} but missing from ${envName}`));
    }
  }

  for (const [key, entry] of env.byKey) {
    if (!example.byKey.has(key)) {
      issues.push(issue('warning', 'extra', key, envName, entry.line,
        `in ${envName} but not in ${exampleName} — add it to the example or remove it`));
    }
    if (entry.value.trim() === '') {
      issues.push(issue('error', 'empty', key, envName, entry.line,
        `set in ${envName} but empty`));
    } else if (isPlaceholder(entry.value)) {
      issues.push(issue('error', 'placeholder', key, envName, entry.line,
        `still has a placeholder value in ${envName} — replace it with the real value`));
    }
  }

  for (const [key, entry] of example.byKey) {
    if (looksLikeSecret(key, entry.value)) {
      issues.push(issue('error', 'secret-in-example', key, exampleName, entry.line,
        `value in ${exampleName} looks like a real secret — ${exampleName} is meant to be committed, so replace it with a placeholder and rotate the secret if it was ever pushed`));
    }
  }

  issues.sort(compareIssues);
  return issues;
}

// Errors before warnings; within a severity, the most dangerous /
// most actionable problems first.
const TYPE_ORDER = [
  'git-tracked',
  'secret-in-example',
  'missing',
  'placeholder',
  'empty',
  'duplicate',
  'malformed',
  'extra',
  'not-gitignored',
];

function compareIssues(a, b) {
  const rank = { error: 0, warning: 1 };
  if (rank[a.severity] !== rank[b.severity]) return rank[a.severity] - rank[b.severity];
  return TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type);
}

module.exports = { checkEnv, isPlaceholder, looksLikeSecret, compareIssues };
