import { describe, expect, it } from 'vitest';
import { computeCycleAnalytics } from '../analytics';
import { buildBackupDatabase, mergeDatabases, validateBackupJson } from '../backup';
import { calculateShiftTotals, createHistoricalSnapshot } from '../calculations';
import { getCycleForDate } from '../cycles';
import { generateCycleCsv, generateCycleTxtReport } from '../exporters';
import type { AppSettings, ShiftRecord, WorkEvent } from '../types';

const sampleEvent: WorkEvent = {
  id: 'ev-1',
  name: 'Montaje Escenario',
  color: 'indigo',
  netRate: 14,
  grossRate: 18,
  hasUnpaidBreak: true,
  defaultBreakMinutes: 30,
  minGuaranteedHours: 4,
  roundingMode: '15m',
  multipliers: { normal: 1, holiday: 1.5, night: 1.25, overtime: 1.5 },
  quickTemplates: [],
  archived: false,
  createdAt: '2026-05-01T00:00:00Z',
};

const sampleSettings: AppSettings = {
  cycleStartDay: 1,
  monthlyGoalNetEuros: 600,
  monthlyGoalHours: 40,
  monthlyGoalOverrides: {},
};

function createSampleShift(id: string, date: string): ShiftRecord {
  const snapshot = createHistoricalSnapshot(sampleEvent, 'normal');
  const computed = calculateShiftTotals({
    startTime: '08:00',
    endTime: '16:30',
    breakMinutes: 30,
    fixedBonus: 0,
    expenseAdjustment: 0,
    snapshot,
  });
  return {
    id,
    eventId: sampleEvent.id,
    date,
    startTime: '08:00',
    endTime: '16:30',
    breakMinutes: 30,
    rateType: 'normal',
    fixedBonus: 0,
    expenseAdjustment: 0,
    note: 'Festival de verano',
    snapshot,
    computed,
    createdAt: '2026-05-10T00:00:00Z',
  };
}

describe('backup validation, merge & exporters (T-01)', () => {
  it('rejects malformed or structurally invalid JSON files with descriptive Spanish errors', () => {
    expect(validateBackupJson('').ok).toBe(false);
    expect(validateBackupJson('{malformed').ok).toBe(false);
    expect(validateBackupJson(JSON.stringify({ version: 2 })).ok).toBe(false);
    expect(
      validateBackupJson(
        JSON.stringify({ version: 1, events: 'not-array', shifts: [], settings: {} })
      ).ok
    ).toBe(false);

    // Invalid shift date format
    const badShiftDb = buildBackupDatabase({
      events: [sampleEvent],
      shifts: [{ ...createSampleShift('s-1', '2026-05-10'), date: '10/05/2026' }],
      settings: sampleSettings,
    });
    const res = validateBackupJson(JSON.stringify(badShiftDb));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain('fecha inválida');
    }

    // Impossible calendar date (2026-02-30)
    const impossibleDateDb = buildBackupDatabase({
      events: [sampleEvent],
      shifts: [{ ...createSampleShift('s-1', '2026-05-10'), date: '2026-02-30' }],
      settings: sampleSettings,
    });
    expect(validateBackupJson(JSON.stringify(impossibleDateDb)).ok).toBe(false);

    // Non-string shift note
    const badNoteDb = buildBackupDatabase({
      events: [sampleEvent],
      shifts: [
        {
          ...createSampleShift('s-1', '2026-05-10'),
          note: null as unknown as string,
        },
      ],
      settings: sampleSettings,
    });
    expect(validateBackupJson(JSON.stringify(badNoteDb)).ok).toBe(false);

    // Invalid quickTemplate item in event
    const badTemplateDb = buildBackupDatabase({
      events: [
        {
          ...sampleEvent,
          quickTemplates: [
            { id: 't-1', label: 'Mañana', startTime: '99:99', endTime: '16:00' },
          ],
        },
      ],
      shifts: [],
      settings: sampleSettings,
    });
    expect(validateBackupJson(JSON.stringify(badTemplateDb)).ok).toBe(false);

    // Invalid monthlyGoalOverrides key & value
    const badOverrideKey = {
      version: 1,
      events: [sampleEvent],
      shifts: [],
      settings: {
        cycleStartDay: 1,
        monthlyGoalNetEuros: 600,
        monthlyGoalHours: 40,
        monthlyGoalOverrides: {
          '2026-13': { netEuros: 800, hours: 50 },
        },
      },
    };
    expect(validateBackupJson(JSON.stringify(badOverrideKey)).ok).toBe(false);

    const badOverrideValue = {
      version: 1,
      events: [sampleEvent],
      shifts: [],
      settings: {
        cycleStartDay: 1,
        monthlyGoalNetEuros: 600,
        monthlyGoalHours: 40,
        monthlyGoalOverrides: {
          '2026-11': { netEuros: -50, hours: null },
        },
      },
    };
    expect(validateBackupJson(JSON.stringify(badOverrideValue)).ok).toBe(false);
  });

  it('accepts legacy backups containing paymentStatus and lacking monthlyGoalOverrides without data loss (AC12)', () => {
    const legacyShift = {
      ...createSampleShift('s-legacy', '2026-05-10'),
      paymentStatus: 'paid',
    };
    const legacyPayload = {
      version: 1,
      exportedAt: '2026-05-11T10:00:00.000Z',
      events: [sampleEvent],
      shifts: [legacyShift],
      settings: {
        cycleStartDay: 1,
        monthlyGoalNetEuros: 700,
        monthlyGoalHours: 45,
      },
    };

    const res = validateBackupJson(JSON.stringify(legacyPayload));
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.events).toHaveLength(1);
    expect(res.data.shifts).toHaveLength(1);
    expect(res.data.shifts[0].id).toBe('s-legacy');
    expect('paymentStatus' in res.data.shifts[0]).toBe(false);
    expect(res.data.settings.monthlyGoalOverrides).toEqual({});
  });

  it('validates and merges databases including monthlyGoalOverrides preserving local overrides and shift snapshots', () => {
    const s1 = createSampleShift('s-1', '2026-05-10'); // snapshot netRateSnap = 14
    const s2 = createSampleShift('s-2', '2026-05-12');
    const updatedEventInBackup: WorkEvent = {
      ...sampleEvent,
      netRate: 22,
      grossRate: 28,
    };
    const db = buildBackupDatabase({
      events: [updatedEventInBackup],
      shifts: [s2],
      settings: {
        ...sampleSettings,
        monthlyGoalOverrides: {
          '2026-11': { netEuros: 450, hours: 30 },
          '2026-12': { netEuros: 1100, hours: null },
        },
      },
    });

    const validation = validateBackupJson(JSON.stringify(db));
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;

    const merged = mergeDatabases(
      {
        events: [sampleEvent],
        shifts: [s1, s2],
        settings: {
          ...sampleSettings,
          monthlyGoalOverrides: {
            '2026-11': { netEuros: 500, hours: 35 }, // local override wins on conflict
          },
        },
      },
      validation.data
    );

    expect(merged.events).toHaveLength(1);
    expect(merged.events[0].netRate).toBe(22);
    expect(merged.shifts).toHaveLength(2);
    expect(merged.shifts.find((s) => s.id === 's-1')?.snapshot.netRateSnap).toBe(14);
    expect(merged.shifts.find((s) => s.id === 's-1')?.computed.totalNetAmount).toBe(112);
    expect(merged.settings.monthlyGoalOverrides).toEqual({
      '2026-11': { netEuros: 500, hours: 35 },
      '2026-12': { netEuros: 1100, hours: null },
    });
  });

  it('generates UTF-8 BOM CSV and TXT summary without payment status and with effective hourly net rate (AC04)', () => {
    const s1 = createSampleShift('s-1', '2026-05-10');
    const cycle = getCycleForDate('2026-05-10', 1);
    const analytics = computeCycleAnalytics({
      cycle,
      allShifts: [s1],
      events: [sampleEvent],
      settings: sampleSettings,
      referenceDate: '2026-05-15',
    });

    const csv = generateCycleCsv(cycle, [s1], analytics);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Montaje Escenario');
    expect(csv).toContain('112,00'); // 8h * 14€/h = 112,00
    expect(csv).toContain('Tarifa media neta (€/h);14,00');
    expect(csv).not.toContain('Estado cobro');
    expect(csv).not.toContain('Importe Cobrado');
    expect(csv).not.toContain('Importe Pendiente');

    const txt = generateCycleTxtReport(cycle, [s1], analytics);
    expect(txt).toContain('INFORME DE TURNOS - SHIFT LOG');
    expect(txt).toContain('112,00 €');
    expect(txt).toContain('14,00 €/h');
    expect(txt).toContain('Festival de verano');
    expect(txt).not.toContain('Cobrado');
    expect(txt).not.toContain('Pendiente');

    // Empty cycle or empty filtered export must report 0,00 €/h (not an unrelated event's rate)
    const emptyAnalytics = computeCycleAnalytics({
      cycle,
      allShifts: [],
      events: [sampleEvent],
      settings: sampleSettings,
      referenceDate: '2026-05-15',
    });
    const emptyCsv = generateCycleCsv(cycle, [], emptyAnalytics);
    const emptyTxt = generateCycleTxtReport(cycle, [], emptyAnalytics);
    expect(emptyCsv).toContain('Tarifa media neta (€/h);0,00');
    expect(emptyTxt).toContain('0,00 €/h');
  });

  it('validates, exports, and merges scheduledShifts while keeping backward compatibility with backups lacking scheduledShifts (AC10)', () => {
    const legacyWithoutScheduled = {
      version: 1,
      exportedAt: '2026-05-11T10:00:00.000Z',
      events: [sampleEvent],
      shifts: [],
      settings: sampleSettings,
    };
    const legacyRes = validateBackupJson(JSON.stringify(legacyWithoutScheduled));
    expect(legacyRes.ok).toBe(true);
    if (legacyRes.ok) {
      expect(legacyRes.data.scheduledShifts).toEqual([]);
    }

    // Rejects malformed scheduledShifts
    const badScheduledArray = {
      ...legacyWithoutScheduled,
      scheduledShifts: 'not-an-array',
    };
    expect(validateBackupJson(JSON.stringify(badScheduledArray)).ok).toBe(false);

    const badScheduledDate = {
      ...legacyWithoutScheduled,
      scheduledShifts: [
        { id: 'sc-bad', eventId: 'ev-1', date: '2026-02-30', createdAt: '2026-05-01T00:00:00Z' },
      ],
    };
    expect(validateBackupJson(JSON.stringify(badScheduledDate)).ok).toBe(false);

    // Exports & validates scheduledShifts deduplicating (eventId, date)
    const exported = buildBackupDatabase({
      events: [sampleEvent],
      shifts: [createSampleShift('s-1', '2026-05-10')],
      scheduledShifts: [
        { id: 'sc-1', eventId: 'ev-1', date: '2026-05-18', createdAt: '2026-05-01T00:00:00Z' },
        { id: 'sc-dup', eventId: 'ev-1', date: '2026-05-18', createdAt: '2026-05-02T00:00:00Z' },
        { id: 'sc-2', eventId: 'ev-1', date: '2026-05-22', createdAt: '2026-05-01T00:00:00Z' },
      ],
      settings: sampleSettings,
    });
    const validated = validateBackupJson(JSON.stringify(exported));
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    expect(validated.data.scheduledShifts).toHaveLength(2);

    // Merges scheduledShifts deduplicating and dropping any already-worked (eventId, date)
    const merged = mergeDatabases(
      {
        events: [sampleEvent],
        shifts: [],
        scheduledShifts: [
          { id: 'sc-local-worked', eventId: 'ev-1', date: '2026-05-10', createdAt: '2026-05-01T00:00:00Z' },
          { id: 'sc-local-keep', eventId: 'ev-1', date: '2026-05-25', createdAt: '2026-05-01T00:00:00Z' },
          { id: 'sc-local-same', eventId: 'ev-1', date: '2026-05-18', createdAt: '2026-05-01T00:00:00Z' },
        ],
        settings: sampleSettings,
      },
      validated.data
    );
    expect(merged.scheduledShifts.map((s) => s.date)).toEqual([
      '2026-05-18',
      '2026-05-22',
      '2026-05-25',
    ]);
  });

  it('validates, exports, and merges rateMode, withholdingPct, and cyclePayrolls with backward compatibility (Feature 04 AC08)', () => {
    const legacyNoPayroll = {
      version: 1,
      exportedAt: '2026-05-11T10:00:00.000Z',
      events: [sampleEvent],
      shifts: [createSampleShift('s-1', '2026-05-10')],
      settings: sampleSettings,
    };
    const legacyRes = validateBackupJson(JSON.stringify(legacyNoPayroll));
    expect(legacyRes.ok).toBe(true);
    if (legacyRes.ok) {
      expect(legacyRes.data.cyclePayrolls).toEqual([]);
    }

    // Rejects invalid rateMode, withholdingPct, or cyclePayrolls
    expect(
      validateBackupJson(
        JSON.stringify({
          ...legacyNoPayroll,
          events: [{ ...sampleEvent, rateMode: 'invalid' }],
        })
      ).ok
    ).toBe(false);
    expect(
      validateBackupJson(
        JSON.stringify({
          ...legacyNoPayroll,
          events: [{ ...sampleEvent, withholdingPct: 120 }],
        })
      ).ok
    ).toBe(false);
    expect(
      validateBackupJson(
        JSON.stringify({
          ...legacyNoPayroll,
          cyclePayrolls: [
            {
              id: 'pay-bad',
              eventId: 'ev-1',
              cycleKey: '2026-99',
              realNetAmount: 400,
              updatedAt: '2026-05-31T00:00:00Z',
            },
          ],
        })
      ).ok
    ).toBe(false);

    const withholdingEvent: WorkEvent = {
      ...sampleEvent,
      rateMode: 'gross_withholding',
      grossRate: 9.81,
      withholdingPct: 6.5,
      netRate: 9.17235,
    };
    const exported = buildBackupDatabase({
      events: [withholdingEvent],
      shifts: [createSampleShift('s-1', '2026-05-10')],
      cyclePayrolls: [
        {
          id: 'pay-1',
          eventId: 'ev-1',
          cycleKey: '2026-05',
          realNetAmount: 490.72,
          updatedAt: '2026-05-31T10:00:00Z',
        },
        {
          id: 'pay-dup-older',
          eventId: 'ev-1',
          cycleKey: '2026-05',
          realNetAmount: 480.0,
          updatedAt: '2026-05-30T10:00:00Z',
        },
      ],
      settings: sampleSettings,
    });
    const validated = validateBackupJson(JSON.stringify(exported));
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    expect(validated.data.events[0].rateMode).toBe('gross_withholding');
    expect(validated.data.events[0].withholdingPct).toBe(6.5);
    expect(validated.data.cyclePayrolls).toHaveLength(1);
    expect(validated.data.cyclePayrolls?.[0].realNetAmount).toBe(490.72);

    // Merging keeps latest updatedAt per (eventId, cycleKey)
    const merged = mergeDatabases(
      {
        events: [sampleEvent],
        shifts: [],
        cyclePayrolls: [
          {
            id: 'pay-local',
            eventId: 'ev-1',
            cycleKey: '2026-05',
            realNetAmount: 495.0,
            updatedAt: '2026-06-01T10:00:00Z',
          },
          {
            id: 'pay-apr',
            eventId: 'ev-1',
            cycleKey: '2026-04',
            realNetAmount: 310.0,
            updatedAt: '2026-04-30T10:00:00Z',
          },
        ],
        settings: sampleSettings,
      },
      validated.data
    );
    expect(merged.cyclePayrolls).toHaveLength(2);
    expect(
      merged.cyclePayrolls.find((p) => p.cycleKey === '2026-05')?.realNetAmount
    ).toBe(495.0);
  });
});
