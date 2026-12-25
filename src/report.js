'use strict';

/**
 * Terminal + JSON reporting. Colors are used only on a TTY and are
 * disabled by NO_COLOR (https://no-color.org) or --no-color / --ci.
 */

const CODES = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  green: '\x1b[32m',
};

function makePainter(enabled) {
  const paint = (code) => (text) => (enabled ? `${code}${text}${CODES.reset}` : text);
  return {
    bold: paint(CODES.bold),
    dim: paint(CODES.dim),
    red: paint(CODES.red),
    yellow: paint(CODES.yellow),
    green: paint(CODES.green),
  };
}

const TYPE_LABELS = {
  missing: 'missing',
  extra: 'extra',
  empty: 'empty',
  duplicate: 'duplicate',
  placeholder: 'placeholder',
  malformed: 'malformed',
  'git-tracked': 'git-tracked',
  'not-gitignored': 'gitignore',
  'secret-in-example': 'secret',
};

function summarize(issues) {
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.length - errors;
  const byType = {};
  for (const i of issues) byType[i.type] = (byType[i.type] || 0) + 1;
  return { errors, warnings, byType };
}

/**
 * @param {object} result
 * @param {Array<object>} result.issues
 * @param {string} result.envName
 * @param {string} result.exampleName
 * @param {number} result.checked number of variables in the example file
 * @param {boolean} result.ok
 * @param {boolean} [color]
 * @returns {string}
 */
function formatPretty(result, color) {
  const c = makePainter(Boolean(color));
  const { issues, envName, exampleName, checked } = result;
  const { errors, warnings } = summarize(issues);
  const lines = [];

  lines.push(`${c.bold('envdoctor')}  ${c.dim(`${envName} vs ${exampleName}`)}`);
  lines.push('');

  if (issues.length === 0) {
    lines.push(`  ${c.green('✓')} ${checked} variable${checked === 1 ? '' : 's'} checked — ${envName} matches ${exampleName}.`);
    lines.push('');
    lines.push(c.green('All good. No issues found.'));
    return lines.join('\n');
  }

  const labelWidth = Math.max(...issues.map((i) => (TYPE_LABELS[i.type] || i.type).length));
  for (const i of issues) {
    const icon = i.severity === 'error' ? c.red('✕') : c.yellow('!');
    const label = (TYPE_LABELS[i.type] || i.type).padEnd(labelWidth);
    const paintedLabel = i.severity === 'error' ? c.red(label) : c.yellow(label);
    const subject = i.key ? `${c.bold(i.key)} — ` : '';
    const where = i.line ? c.dim(` (line ${i.line})`) : '';
    lines.push(`  ${icon} ${paintedLabel}  ${subject}${i.message}${where}`);
  }

  lines.push('');
  const parts = [];
  if (errors) parts.push(c.red(`${errors} error${errors === 1 ? '' : 's'}`));
  if (warnings) parts.push(c.yellow(`${warnings} warning${warnings === 1 ? '' : 's'}`));
  lines.push(`${parts.join(', ')}  ${c.dim(`(${checked} variable${checked === 1 ? '' : 's'} in ${exampleName})`)}`);
  if (errors) {
    lines.push(c.dim(`Fix the errors above, then run envdoctor again.`));
  } else {
    lines.push(c.dim(`No errors. Warnings only fail the run with --strict or --ci.`));
  }
  return lines.join('\n');
}

function formatJson(result) {
  const { errors, warnings, byType } = summarize(result.issues);
  return JSON.stringify(
    {
      ok: result.ok,
      strict: Boolean(result.strict),
      ci: Boolean(result.ci),
      files: { env: result.envName, example: result.exampleName },
      summary: { checked: result.checked, errors, warnings, byType },
      issues: result.issues.map((i) => ({
        severity: i.severity,
        type: i.type,
        key: i.key,
        file: i.file,
        line: i.line,
        message: i.message,
      })),
    },
    null,
    2
  );
}

module.exports = { formatPretty, formatJson, summarize };
