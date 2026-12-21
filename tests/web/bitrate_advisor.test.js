import { describe, expect, it } from 'vitest'
import { estimateStreamBandwidth, formatBandwidthReport } from '../../src_assets/common/assets/web/configs/bitrate_advisor.js'

describe('bitrate_advisor', () => {
  it('computes lower bitrate for HEVC and AV1 than H.264', () => {
    const h264 = estimateStreamBandwidth({ width: 1920, height: 1080, fps: 60, codec: 'h264' })
    const hevc = estimateStreamBandwidth({ width: 1920, height: 1080, fps: 60, codec: 'hevc' })
    const av1 = estimateStreamBandwidth({ width: 1920, height: 1080, fps: 60, codec: 'av1' })
    expect(hevc.videoMbps).toBeLessThan(h264.videoMbps)
    expect(av1.videoMbps).toBeLessThan(hevc.videoMbps)
    expect(av1.totalMbps).toBeGreaterThan(av1.videoMbps)
  })

  it('increases bitrate for HDR and high motion profiles', () => {
    const sdr = estimateStreamBandwidth({ width: 2560, height: 1440, fps: 60, codec: 'hevc', motion: 'low', hdr: false })
    const hdr = estimateStreamBandwidth({ width: 2560, height: 1440, fps: 60, codec: 'hevc', motion: 'high', hdr: true })
    expect(hdr.videoMbps).toBeGreaterThan(sdr.videoMbps * 2)
  })

  it('flags HDR + H.264 and 4K60 H.264 warnings', () => {
    const est = estimateStreamBandwidth({ width: 3840, height: 2160, fps: 60, codec: 'h264', hdr: true })
    expect(est.warnings.length).toBe(2)
  })

  it('reports link overflow and tight headroom accurately', () => {
    const tooLow = estimateStreamBandwidth({ width: 3840, height: 2160, fps: 120, codec: 'h264', availableMbps: 5 })
    expect(tooLow.fitsLink).toBe(false)
    expect(tooLow.warnings.some(w => w.includes('exceeds available link'))).toBe(true)

    const ample = estimateStreamBandwidth({ width: 1920, height: 1080, fps: 60, codec: 'av1', availableMbps: 500 })
    expect(ample.fitsLink).toBe(true)
    expect(ample.warnings).toHaveLength(0)
  })

  it('formats a readable bandwidth report and rejects invalid inputs', () => {
    const est = estimateStreamBandwidth({ width: 1920, height: 1080, fps: 60, codec: 'hevc', audio: 'surround51', fecPercent: 20 })
    const report = formatBandwidthReport(est)
    expect(report).toContain('Video:')
    expect(report).toContain('Total:')
    expect(() => estimateStreamBandwidth({ width: 0, height: 1080, fps: 60 })).toThrow(RangeError)
    expect(() => estimateStreamBandwidth({ width: 1920, height: 1080, fps: 60, codec: 'vp9' })).toThrow(RangeError)
    expect(() => estimateStreamBandwidth({ width: 1920, height: 1080, fps: 60, fecPercent: 120 })).toThrow(RangeError)
  })
})
