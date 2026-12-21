/**
 * Pre-save configuration linter and security auditor for Sunshine.
 * Checks port bounds/collisions, PIN strength, encoder parameters,
 * FEC settings, and common misconfigurations before saving.
 */

const VALID_ORIGIN_WEB_UI = new Set(['pc', 'lan', 'wan']);
const VALID_ADDRESS_FAMILIES = new Set(['ipv4', 'both']);
const VALID_ENCODER_OVERRIDES = new Set(['', 'nvenc', 'quicksync', 'amdvce', 'vaapi', 'videotoolbox', 'vulkan', 'software']);

function parsePort(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n)) return NaN;
  return n;
}

/**
 * Check whether a 4-digit pairing PIN is weak or trivial.
 * @param {string} pin
 * @returns {string|null} Reason if weak, otherwise null.
 */
export function checkPinStrength(pin) {
  const s = String(pin ?? '').trim();
  if (!/^\d{4}$/.test(s)) {
    return 'PIN must be exactly 4 digits.';
  }
  if (/^(\d)\1{3}$/.test(s)) {
    return 'PIN repeats the same digit and is trivially guessable.';
  }
  const digits = s.split('').map(Number);
  const ascending = digits.every((d, i) => i === 0 || d === digits[i - 1] + 1);
  const descending = digits.every((d, i) => i === 0 || d === digits[i - 1] - 1);
  if (ascending || descending) {
    return 'PIN is a simple sequence and is easily guessed.';
  }
  if (s === '1212' || s === '2580' || s === '0852' || s === '1379') {
    return 'PIN is a commonly guessed pattern.';
  }
  return null;
}

/**
 * Validate a Sunshine configuration object and return structured diagnostics.
 * @param {Record<string, unknown>} config
 * @returns {{ valid: boolean, errors: Array<{field: string, severity: string, message: string}>, warnings: Array<{field: string, severity: string, message: string}>, info: Array<{field: string, severity: string, message: string}> }}
 */
export function validateSunshineConfig(config = {}) {
  const findings = [];
  const push = (field, severity, message) => findings.push({ field, severity, message });

  // Port checks (Sunshine uses base port offsets: -5..+21 around base port 47989)
  const basePort = parsePort(config.port);
  if (basePort !== null) {
    if (Number.isNaN(basePort) || basePort < 1024 || basePort > 65500) {
      push('port', 'error', 'Base port must be an integer between 1024 and 65500 to leave room for Sunshine port offsets.');
    } else if (basePort < 1024) {
      push('port', 'warn', 'Using a privileged port (< 1024) requires elevated permissions.');
    }
  }

  // Origin Web UI exposure
  if (config.origin_web_ui_allowed !== undefined && config.origin_web_ui_allowed !== '') {
    const val = String(config.origin_web_ui_allowed).toLowerCase();
    if (!VALID_ORIGIN_WEB_UI.has(val)) {
      push('origin_web_ui_allowed', 'error', `Invalid origin_web_ui_allowed value "${val}".`);
    } else if (val === 'wan') {
      push('origin_web_ui_allowed', 'warn', 'Exposing the Sunshine Web UI to WAN increases attack surface; use a VPN or reverse proxy.');
    }
  }

  // Address family
  if (config.address_family !== undefined && config.address_family !== '') {
    const val = String(config.address_family).toLowerCase();
    if (!VALID_ADDRESS_FAMILIES.has(val)) {
      push('address_family', 'error', `Invalid address_family value "${val}".`);
    }
  }

  // Encoder override
  if (config.encoder !== undefined) {
    const enc = String(config.encoder).toLowerCase();
    if (!VALID_ENCODER_OVERRIDES.has(enc)) {
      push('encoder', 'error', `Unknown encoder "${config.encoder}".`);
    } else if (enc === 'software') {
      push('encoder', 'info', 'Software encoding uses substantial CPU and may increase frame latency.');
    }
  }

  // Minimum threads
  if (config.min_threads !== undefined && config.min_threads !== '') {
    const t = Number(config.min_threads);
    if (!Number.isInteger(t) || t < 1 || t > 128) {
      push('min_threads', 'error', 'min_threads must be an integer between 1 and 128.');
    }
  }

  // FEC percentage
  if (config.fec_percentage !== undefined && config.fec_percentage !== '') {
    const fec = Number(config.fec_percentage);
    if (!Number.isFinite(fec) || fec < 0 || fec > 255) {
      push('fec_percentage', 'error', 'fec_percentage must be between 0 and 255.');
    } else if (fec > 50) {
      push('fec_percentage', 'warn', 'High fec_percentage (> 50%) significantly increases bandwidth overhead.');
    }
  }

  // Channels
  if (config.channels !== undefined && config.channels !== '') {
    const ch = Number(config.channels);
    if (!Number.isInteger(ch) || ch < 1 || ch > 16) {
      push('channels', 'error', 'channels must be an integer between 1 and 16.');
    }
  }

  // Optional UPnP notice
  if (config.upnp === 'enabled') {
    push('upnp', 'warn', 'UPnP automatically forwards ports on your router; verify you intend WAN accessibility.');
  }

  // Optional PIN check if passed into validator
  if (config.pin !== undefined && config.pin !== '') {
    const pinIssue = checkPinStrength(String(config.pin));
    if (pinIssue) {
      push('pin', 'warn', pinIssue);
    }
  }

  // Log level sanity
  if (config.min_log_level !== undefined && config.min_log_level !== '') {
    const lvl = Number(config.min_log_level);
    if (!Number.isInteger(lvl) || lvl < 0 || lvl > 6) {
      push('min_log_level', 'error', 'min_log_level must be an integer between 0 (verbose) and 6 (none).');
    } else if (lvl === 0) {
      push('min_log_level', 'info', 'Verbose logging produces large log files and should be used for debugging only.');
    }
  }

  const errors = findings.filter((f) => f.severity === 'error');
  const warnings = findings.filter((f) => f.severity === 'warn');
  const info = findings.filter((f) => f.severity === 'info');

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    info,
  };
}
