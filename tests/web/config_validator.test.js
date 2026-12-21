import { describe, expect, it } from 'vitest'
import { checkPinStrength, validateSunshineConfig } from '../../src_assets/common/assets/web/configs/config_validator.js'

describe('config_validator', () => {
  it('flags weak, repeated, sequential, and malformed PINs', () => {
    expect(checkPinStrength('1111')).toContain('repeats')
    expect(checkPinStrength('1234')).toContain('sequence')
    expect(checkPinStrength('9876')).toContain('sequence')
    expect(checkPinStrength('12a4')).toContain('4 digits')
    expect(checkPinStrength('4829')).toBeNull()
  })

  it('passes valid configuration cleanly', () => {
    const res = validateSunshineConfig({
      port: 47989,
      origin_web_ui_allowed: 'lan',
      address_family: 'ipv4',
      encoder: 'nvenc',
      min_threads: 2,
      fec_percentage: 20,
      channels: 1,
      min_log_level: 2,
    })
    expect(res.valid).toBe(true)
    expect(res.errors).toHaveLength(0)
    expect(res.warnings).toHaveLength(0)
  })

  it('reports errors for out-of-range ports, threads, encoder, and invalid options', () => {
    const res = validateSunshineConfig({
      port: 65530,
      origin_web_ui_allowed: 'public',
      address_family: 'ipv6-only',
      encoder: 'unknown_enc',
      min_threads: 0,
      fec_percentage: 300,
      channels: 0,
      min_log_level: 9,
    })
    expect(res.valid).toBe(false)
    expect(res.errors.map(e => e.field)).toEqual([
      'port',
      'origin_web_ui_allowed',
      'address_family',
      'encoder',
      'min_threads',
      'fec_percentage',
      'channels',
      'min_log_level',
    ])
  })

  it('emits security and performance warnings/info', () => {
    const res = validateSunshineConfig({
      origin_web_ui_allowed: 'wan',
      upnp: 'enabled',
      fec_percentage: 80,
      encoder: 'software',
      min_log_level: 0,
      pin: '0000',
    })
    expect(res.valid).toBe(true)
    expect(res.warnings.length).toBe(4)
    expect(res.info.length).toBe(2)
  })
})
