import { describe, expect, it } from 'vitest'
import { auditAppProfiles, filterAndRankApps } from '../../src_assets/common/assets/web/app_diagnostics.js'

const APPS = [
  { name: 'Desktop', cmd: '', detached: [] },
  { name: 'Steam Big Picture', cmd: 'steam -bigpicture', 'working-dir': 'C:\\Games', 'prep-cmd': [{ do: 'echo hi' }] },
  { name: 'Steam Big Picture', cmd: 'steam "unclosed', elevated: true, 'auto-detach': true },
  { name: '', cmd: 'broken.exe', detached: ['ok.exe'] },
]

describe('app_diagnostics', () => {
  it('audits missing names, duplicates, unclosed quotes, and elevated auto-detach', () => {
    const issues = auditAppProfiles(APPS)
    const codes = issues.map(i => i.code)
    expect(codes).toContain('no_command')
    expect(codes).toContain('duplicate_name')
    expect(codes).toContain('unclosed_quote')
    expect(codes).toContain('elevated_auto_detach')
    expect(codes).toContain('missing_name')
  })

  it('filters by flags and ranks exact/prefix matches above command matches', () => {
    const ranked = filterAndRankApps(APPS, { query: 'steam' })
    expect(ranked).toHaveLength(2)
    expect(ranked[0].index).toBe(1)

    const prepOnly = filterAndRankApps(APPS, { withPrepOnly: true })
    expect(prepOnly.map(r => r.index)).toEqual([1])

    const elevatedOnly = filterAndRankApps(APPS, { elevatedOnly: true })
    expect(elevatedOnly.map(r => r.index)).toEqual([2])

    const workdirMatch = filterAndRankApps(APPS, { query: 'games' })
    expect(workdirMatch.map(r => r.index)).toEqual([1])
  })
})
