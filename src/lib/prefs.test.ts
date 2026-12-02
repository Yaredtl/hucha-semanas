import { describe, expect, it } from 'vitest'
import { MemoryStorage } from './memory-storage'
import { exportReminderDue, markExported, PREF_KEYS, snoozeExportReminder } from './prefs'

describe('recordatorio de exportar', () => {
  it('el primer uso solo anota la fecha', () => {
    const s = new MemoryStorage()
    expect(exportReminderDue(s, '2026-12-01', true)).toBe(false)
    expect(s.getItem(PREF_KEYS.firstSeen)).toBe('2026-12-01')
  })

  it('avisa a partir de 15 dias sin exportar y solo si hay movimientos', () => {
    const s = new MemoryStorage()
    markExported(s, '2026-12-01')
    expect(exportReminderDue(s, '2026-12-15', true)).toBe(false)
    expect(exportReminderDue(s, '2026-12-16', true)).toBe(true)
    expect(exportReminderDue(s, '2026-12-16', false)).toBe(false)
  })

  it('posponer reinicia la cuenta', () => {
    const s = new MemoryStorage()
    markExported(s, '2026-12-01')
    snoozeExportReminder(s, '2026-12-20')
    expect(exportReminderDue(s, '2026-12-21', true)).toBe(false)
  })
})
