import { describe, expect, it } from 'vitest'
import { analyzeSunshineLogs, classifyLogSubsystem, redactLogText } from '../../src_assets/common/assets/web/log_analyzer.js'

const SAMPLE_LOG = [
  '[2026-12-21 10:00:01.100]: Info: Sunshine version: 2026.927.1200',
  '[2026-12-21 10:00:02.200]: Info: Found encoder nvenc (hevc)',
  '[2026-12-21 10:00:03.300]: Warning: Connection timeout from peer 192.168.1.42',
  '[2026-12-21 10:00:04.400]: Error: Failed to initialize NVENC session with token=supersecret123',
  '[2026-12-21 10:00:05.500]: Error: Failed to initialize NVENC session with token=supersecret123',
  '[2026-12-21 10:00:06.600]: Fatal: Unable to bind RTSP port 48010',
  'non-structured continuation line',
].join('\r\n')

describe('log_analyzer', () => {
  it('classifies subsystems accurately', () => {
    expect(classifyLogSubsystem('NVENC HEVC ready')).toBe('encoder')
    expect(classifyLogSubsystem('HDMI-1 monitor refresh 60Hz')).toBe('display')
    expect(classifyLogSubsystem('PipeWire audio sink created')).toBe('audio')
    expect(classifyLogSubsystem('ViGEm gamepad connected')).toBe('input')
    expect(classifyLogSubsystem('RTSP connection timeout')).toBe('network')
    expect(classifyLogSubsystem('PIN pairing succeeded')).toBe('auth')
    expect(classifyLogSubsystem('Hello Sunshine')).toBe('general')
  })

  it('redacts IP addresses, bearer tokens, secrets, and private keys', () => {
    const raw = 'peer 10.0.0.5 Authorization: Bearer abc.def-123 password=hunter2\n-----BEGIN PRIVATE KEY-----\nSECRET\n-----END PRIVATE KEY-----'
    const clean = redactLogText(raw)
    expect(clean).not.toContain('10.0.0.5')
    expect(clean).not.toContain('abc.def-123')
    expect(clean).not.toContain('hunter2')
    expect(clean).not.toContain('SECRET')
    expect(clean).toContain('[REDACTED_IP]')
    expect(clean).toContain('[REDACTED_TOKEN]')
    expect(clean).toContain('[REDACTED_KEY]')
  })

  it('counts severities, groups recurring issues, and handles CRLF + redaction', () => {
    const report = analyzeSunshineLogs(SAMPLE_LOG, { redact: true })
    expect(report.parsedLines).toBe(6)
    expect(report.counts.info).toBe(2)
    expect(report.counts.warning).toBe(1)
    expect(report.counts.error).toBe(2)
    expect(report.counts.fatal).toBe(1)
    expect(report.counts.unparsed).toBe(1)
    expect(report.topIssues[0].level).toBe('fatal')
    expect(report.topIssues[1].count).toBe(2)
    expect(report.topIssues[1].message).toContain('[REDACTED]')
    expect(report.sanitizedExcerpt).not.toContain('192.168.1.42')
    expect(report.sanitizedExcerpt).not.toContain('supersecret123')
  })
})
