/**
 * Log analyzer and sensitive-data redactor for Sunshine diagnostics.
 * Parses standard Sunshine log lines, groups repeating issues by subsystem,
 * and strips IP addresses, bearer tokens, PINs, and secrets before sharing.
 */

const LOG_LINE_RE = /^\[(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?)\]:\s*(Verbose|Debug|Info|Warning|Error|Fatal):\s*(.*)$/i;

const SUBSYSTEM_RULES = [
  ['encoder', /\b(nvenc|hevc|av1|h\.?264|vaapi|quicksync|amf|vulkan|videotoolbox|encoder|libx264)\b/i],
  ['display', /\b(display|monitor|dxgi|kms|wayland|x11|xrandr|wlr-randr|hdr|resolution|refresh)\b/i],
  ['audio', /\b(audio|sink|opus|pulse|pipewire|wasapi|coreaudio|steam audio)\b/i],
  ['input', /\b(gamepad|controller|vigem|uinput|keyboard|mouse|virtualhid|input)\b/i],
  ['network', /\b(rtsp|udp|tcp|port|upnp|socket|bind|connection|peer|timeout|ping)\b/i],
  ['auth', /\b(pin|pair|certificate|cert|tls|auth|login|password|cookie|token)\b/i],
];

/**
 * Redact common secrets and network identifiers from log text.
 * @param {string} text
 * @returns {string}
 */
export function redactLogText(text) {
  return String(text ?? '')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[REDACTED_IP]')
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[REDACTED_TOKEN]')
    .replace(/(\b(?:pin|password|passwd|secret|token|api[_-]?key)\s*[:=]\s*)[^\s,;]+/gi, '$1[REDACTED]')
    .replace(/(-----BEGIN [A-Z ]*PRIVATE KEY-----)[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----)/g, '$1\n[REDACTED_KEY]\n$2');
}

/**
 * Classify a log message into a Sunshine subsystem bucket.
 * @param {string} message
 * @returns {string}
 */
export function classifyLogSubsystem(message) {
  for (const [name, re] of SUBSYSTEM_RULES) {
    if (re.test(message)) return name;
  }
  return 'general';
}

/**
 * Parse and summarize Sunshine log text.
 * @param {string} rawText
 * @param {{ redact?: boolean }} [options]
 */
export function analyzeSunshineLogs(rawText, { redact = false } = {}) {
  const input = String(rawText ?? '').replace(/\r\n/g, '\n');
  const lines = input.split('\n');

  const counts = {
    verbose: 0,
    debug: 0,
    info: 0,
    warning: 0,
    error: 0,
    fatal: 0,
    unparsed: 0,
  };

  const subsystemCounts = {};
  const issueMap = new Map();
  let parsedLines = 0;

  for (const line of lines) {
    if (!line.trim()) continue;
    const match = LOG_LINE_RE.exec(line);
    if (!match) {
      counts.unparsed += 1;
      continue;
    }

    parsedLines += 1;
    const [, timestamp, rawLevel, rawMessage] = match;
    const level = rawLevel.toLowerCase();
    counts[level] = (counts[level] ?? 0) + 1;

    const subsystem = classifyLogSubsystem(rawMessage);
    subsystemCounts[subsystem] = (subsystemCounts[subsystem] ?? 0) + 1;

    if (level === 'warning' || level === 'error' || level === 'fatal') {
      const normalized = (redact ? redactLogText(rawMessage) : rawMessage).trim();
      const key = `${level}|${subsystem}|${normalized}`;
      const existing = issueMap.get(key);
      if (existing) {
        existing.count += 1;
        existing.lastSeen = timestamp;
      } else {
        issueMap.set(key, {
          level,
          subsystem,
          message: normalized,
          count: 1,
          firstSeen: timestamp,
          lastSeen: timestamp,
        });
      }
    }
  }

  const topIssues = [...issueMap.values()].sort((a, b) => {
    const rank = { fatal: 3, error: 2, warning: 1 };
    return (rank[b.level] - rank[a.level]) || (b.count - a.count);
  });

  return {
    totalNonEmptyLines: parsedLines + counts.unparsed,
    parsedLines,
    counts,
    subsystemCounts,
    topIssues,
    sanitizedExcerpt: redact ? redactLogText(input) : null,
  };
}
