/**
 * Application profile health checker and weighted search/filter utility.
 * Detects duplicate names, missing launch targets, unclosed quotes, and
 * filters/scores app profiles across name, command, and capability flags.
 */

function hasUnclosedQuote(command) {
  let active = null;
  let escaped = false;
  for (const ch of String(command ?? '')) {
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && active !== "'") {
      escaped = true;
      continue;
    }
    if (active) {
      if (ch === active) active = null;
    } else if (ch === '"' || ch === "'") {
      active = ch;
    }
  }
  return active !== null;
}

/**
 * Audit an array of Sunshine application definitions for common problems.
 * @param {Array<Record<string, any>>} apps
 * @returns {Array<{index: number, name: string, severity: 'error'|'warn'|'info', code: string, message: string}>}
 */
export function auditAppProfiles(apps = []) {
  const issues = [];
  const nameCounts = new Map();

  for (const app of apps) {
    const key = String(app?.name ?? '').trim().toLowerCase();
    if (key) nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }

  apps.forEach((app, index) => {
    const name = String(app?.name ?? '').trim();
    if (!name) {
      issues.push({ index, name: `(index ${index})`, severity: 'error', code: 'missing_name', message: 'Application name is empty.' });
    } else if ((nameCounts.get(name.toLowerCase()) ?? 0) > 1) {
      issues.push({ index, name, severity: 'warn', code: 'duplicate_name', message: `Duplicate application name "${name}".` });
    }

    const cmd = String(app?.cmd ?? '').trim();
    const detached = Array.isArray(app?.detached) ? app.detached.filter((c) => String(c ?? '').trim()) : [];
    if (!cmd && detached.length === 0) {
      issues.push({ index, name: name || `(index ${index})`, severity: 'info', code: 'no_command', message: 'No launch command configured (desktop/passive entry).' });
    }
    if (cmd && hasUnclosedQuote(cmd)) {
      issues.push({ index, name: name || `(index ${index})`, severity: 'error', code: 'unclosed_quote', message: 'Launch command contains an unclosed quote.' });
    }
    for (const d of detached) {
      if (hasUnclosedQuote(d)) {
        issues.push({ index, name: name || `(index ${index})`, severity: 'error', code: 'unclosed_detached_quote', message: 'Detached command contains an unclosed quote.' });
      }
    }
    if (app?.elevated && app?.['auto-detach']) {
      issues.push({ index, name: name || `(index ${index})`, severity: 'warn', code: 'elevated_auto_detach', message: 'Combining elevated launch with auto-detach may leave background admin processes running.' });
    }
  });

  return issues;
}

/**
 * Filter and rank Sunshine app profiles using a search query and optional capability flags.
 * @param {Array<Record<string, any>>} apps
 * @param {{ query?: string, elevatedOnly?: boolean, withPrepOnly?: boolean, withDetachedOnly?: boolean }} [filters]
 * @returns {Array<{ app: Record<string, any>, index: number, score: number }>}
 */
export function filterAndRankApps(apps = [], filters = {}) {
  const query = String(filters.query ?? '').trim().toLowerCase();
  const results = [];

  apps.forEach((app, index) => {
    if (filters.elevatedOnly && !app?.elevated) return;
    if (filters.withPrepOnly && !(Array.isArray(app?.['prep-cmd']) && app['prep-cmd'].length > 0)) return;
    if (filters.withDetachedOnly && !(Array.isArray(app?.detached) && app.detached.length > 0)) return;

    const name = String(app?.name ?? '').toLowerCase();
    const cmd = String(app?.cmd ?? '').toLowerCase();
    const workdir = String(app?.['working-dir'] ?? '').toLowerCase();

    if (!query) {
      results.push({ app, index, score: 0 });
      return;
    }

    let score = 0;
    if (name === query) score += 100;
    else if (name.startsWith(query)) score += 60;
    else if (name.includes(query)) score += 40;
    if (cmd.includes(query)) score += 20;
    if (workdir.includes(query)) score += 10;

    if (score > 0) {
      results.push({ app, index, score });
    }
  });

  return results.sort((a, b) => b.score - a.score || a.index - b.index);
}
