import { beforeEach, describe, expect, it } from 'vitest';
import { deriveNetRateFromGross } from '../calculations';
import { getCycleForDate } from '../cycles';
import { getTodayIsoLocal } from '../formatters';
import type { WorkEvent } from '../types';
import {
  DEFAULT_EVENTS,
  hydratePersistedShiftState,
  useShiftStore,
} from '../../store/useShiftStore';

const TEST_EVENTS: WorkEvent[] = [
  {
    id: 'ev-test-1',
    name: 'Eventos y catering',
    color: 'emerald',
    netRate: 12.5,
    grossRate: 15.0,
    hasUnpaidBreak: true,
    defaultBreakMinutes: 30,
    minGuaranteedHours: 4,
    roundingMode: 'none',
    multipliers: {
      normal: 1.0,
      holiday: 1.5,
      night: 1.25,
      overtime: 1.5,
    },
    quickTemplates: [
      {
        id: 'tpl-test-1',
        label: 'Mañana',
        startTime: '08:00',
        endTime: '16:30',
        rateType: 'normal',
      },
    ],
    archived: false,
    createdAt: '2026-01-01T08:00:00.000Z',
  },
  {
    id: 'ev-test-2',
    name: 'Logística y montaje',
    color: 'blue',
    netRate: 14.0,
    grossRate: 17.5,
    hasUnpaidBreak: false,
    defaultBreakMinutes: 0,
    minGuaranteedHours: 0,
    roundingMode: '15m',
    multipliers: {
      normal: 1.0,
      holiday: 1.5,
      night: 1.25,
      overtime: 1.5,
    },
    quickTemplates: [],
    archived: false,
    createdAt: '2026-01-01T08:05:00.000Z',
  },
];

describe('useShiftStore state, actions, monthly goals & migration', () => {
  beforeEach(() => {
    useShiftStore.getState().resetStoreForTests({ events: TEST_EVENTS });
  });

  it('starts fresh installations with zero default mock events and allows deleting events', () => {
    expect(DEFAULT_EVENTS).toEqual([]);
    useShiftStore.getState().resetStoreForTests();
    expect(useShiftStore.getState().events).toEqual([]);

    useShiftStore.getState().resetStoreForTests({ events: TEST_EVENTS });
    useShiftStore.getState().deleteEvent('ev-test-2');
    expect(useShiftStore.getState().events.map((e) => e.id)).toEqual(['ev-test-1']);
  });

  it('creates shift via 1-touch quick template with event default break and respects break updates', () => {
    const store = useShiftStore.getState();
    const created = store.addShiftFromTemplate(
      'ev-test-1',
      'tpl-test-1',
      '2026-05-10'
    );
    expect(created).not.toBeNull();
    expect(created?.breakMinutes).toBe(30);
    expect(created?.computed.billableMinutes).toBe(480);
    expect(created?.computed.totalNetAmount).toBe(100);
    expect('paymentStatus' in (created ?? {})).toBe(false);

    useShiftStore.getState().updateEvent('ev-test-1', { defaultBreakMinutes: 15 });
    const with15mBreak = useShiftStore
      .getState()
      .addShiftFromTemplate('ev-test-1', 'tpl-test-1', '2026-05-11');
    expect(with15mBreak?.breakMinutes).toBe(15);
    expect(with15mBreak?.computed.billableMinutes).toBe(495);

    useShiftStore.getState().updateEvent('ev-test-1', { hasUnpaidBreak: false });
    const withNoBreak = useShiftStore
      .getState()
      .addShiftFromTemplate('ev-test-1', 'tpl-test-1', '2026-05-12');
    expect(withNoBreak?.breakMinutes).toBe(0);
    expect(withNoBreak?.computed.billableMinutes).toBe(510);
  });

  it('clones shift to today, duplicates to specific date, and repeats across multiple dates', () => {
    const store = useShiftStore.getState();
    const base = store.addShift({
      eventId: 'ev-test-1',
      date: '2026-05-01',
      startTime: '09:00',
      endTime: '14:00',
      breakMinutes: 0,
    });
    expect(base).not.toBeNull();
    if (!base) return;

    const clonedToday = useShiftStore.getState().cloneShiftToToday(base.id);
    expect(clonedToday?.date).toBe(getTodayIsoLocal());

    const duplicated = useShiftStore
      .getState()
      .duplicateShiftToDate(base.id, '2026-05-03');
    expect(duplicated?.date).toBe('2026-05-03');

    const repeated = useShiftStore
      .getState()
      .repeatShiftOnDates(base.id, ['2026-05-05', '2026-05-06', '2026-05-07']);
    expect(repeated).toHaveLength(3);
    expect(useShiftStore.getState().shifts).toHaveLength(1 + 1 + 1 + 3);
  });

  it('keeps past shift amounts immutable when event rate is updated later', () => {
    const store = useShiftStore.getState();
    const shift = store.addShift({
      eventId: 'ev-test-1',
      date: '2026-05-01',
      startTime: '08:00',
      endTime: '16:00',
      breakMinutes: 0,
    });
    expect(shift?.computed.totalNetAmount).toBe(100);

    useShiftStore.getState().updateEvent('ev-test-1', { netRate: 25, grossRate: 30 });

    const savedShift = useShiftStore.getState().shifts.find((s) => s.id === shift?.id);
    expect(savedShift?.computed.totalNetAmount).toBe(100);
    expect(savedShift?.snapshot.netRateSnap).toBe(12.5);

    if (savedShift) {
      useShiftStore.getState().updateShift(savedShift.id, {
        eventId: savedShift.eventId,
        date: savedShift.date,
        startTime: savedShift.startTime,
        endTime: savedShift.endTime,
        breakMinutes: savedShift.breakMinutes,
        rateType: savedShift.rateType,
        fixedBonus: savedShift.fixedBonus,
        expenseAdjustment: savedShift.expenseAdjustment,
        note: 'Nota editada',
      });
    }
    const afterNoteEdit = useShiftStore.getState().shifts.find((s) => s.id === shift?.id);
    expect(afterNoteEdit?.computed.totalNetAmount).toBe(100);
    expect(afterNoteEdit?.note).toBe('Nota editada');
  });

  it('sets, disables, and clears per-month goal overrides without resetting activeCycleAnchor', () => {
    useShiftStore.getState().setCycleForDate('2026-12-10');
    const anchorBefore = useShiftStore.getState().activeCycleAnchor;
    expect(anchorBefore).toEqual({ year: 2026, month: 11 });

    useShiftStore.getState().updateSettings({
      monthlyGoalNetEuros: 750,
      monthlyGoalHours: 50,
    });
    expect(useShiftStore.getState().activeCycleAnchor).toEqual({ year: 2026, month: 11 });

    useShiftStore.getState().setCycleGoalOverride('2026-11', {
      netEuros: 400,
      hours: 30,
    });
    useShiftStore.getState().setCycleGoalOverride('2027-01', {
      netEuros: null,
      hours: 0,
    });
    expect(useShiftStore.getState().activeCycleAnchor).toEqual({ year: 2026, month: 11 });
    expect(useShiftStore.getState().settings.monthlyGoalOverrides).toEqual({
      '2026-11': { netEuros: 400, hours: 30 },
      '2027-01': { netEuros: null, hours: null },
    });

    useShiftStore.getState().clearCycleGoalOverride('2026-11');
    expect(useShiftStore.getState().settings.monthlyGoalOverrides).toEqual({
      '2027-01': { netEuros: null, hours: null },
    });

    useShiftStore.getState().setCycleGoalOverride('2026-99', {
      netEuros: 500,
      hours: 30,
    });
    expect(useShiftStore.getState().settings.monthlyGoalOverrides).toEqual({
      '2027-01': { netEuros: null, hours: null },
    });
  });

  it('silently migrates persisted localStorage data stripping legacy paymentStatus without losing records', () => {
    const store = useShiftStore.getState();
    const sample = store.addShift({
      eventId: 'ev-test-1',
      date: '2026-11-05',
      startTime: '08:00',
      endTime: '16:00',
      breakMinutes: 0,
    });
    expect(sample).not.toBeNull();
    if (!sample) return;

    const legacyPersisted = {
      events: store.events,
      shifts: [{ ...sample, paymentStatus: 'paid' }],
      settings: {
        cycleStartDay: 1,
        monthlyGoalNetEuros: 800,
        monthlyGoalHours: 50,
      },
    };

    const hydrated = hydratePersistedShiftState(
      legacyPersisted,
      useShiftStore.getState()
    );
    expect(hydrated.events).toHaveLength(store.events.length);
    expect(hydrated.shifts).toHaveLength(1);
    expect(hydrated.shifts[0].id).toBe(sample.id);
    expect('paymentStatus' in hydrated.shifts[0]).toBe(false);
    expect(hydrated.settings.monthlyGoalOverrides).toEqual({});

    const hydratedWithMalformedOverrides = hydratePersistedShiftState(
      {
        ...legacyPersisted,
        settings: {
          ...legacyPersisted.settings,
          monthlyGoalOverrides: {
            'bad-key': { netEuros: 500, hours: 30 },
            '2026-11': { netEuros: 725, hours: -10 },
          },
        },
      },
      useShiftStore.getState()
    );
    expect(hydratedWithMalformedOverrides.settings.monthlyGoalOverrides).toEqual({
      '2026-11': { netEuros: 725, hours: null },
    });
    expect(hydrated.scheduledShifts).toEqual([]);
  });

  it('schedules dates in bulk per event, replaces matching reminder when real shift is added, and cleans up on deleteEvent (AC02, AC06, AC10)', () => {
    const store = useShiftStore.getState();

    // Schedule multiple dates for event 1 (with duplicate & invalid date ignored)
    const created1 = store.setScheduledDatesForEvent('ev-test-1', [
      '2026-12-20',
      '2026-12-15',
      '2026-12-15',
      '2026-02-30',
      '2027-01-04',
    ]);
    expect(created1.map((s) => s.date)).toEqual(['2026-12-15', '2026-12-20', '2027-01-04']);

    // Schedule same date for event 2 (allowed across different events)
    store.setScheduledDatesForEvent('ev-test-2', ['2026-12-15', '2026-12-22']);
    expect(useShiftStore.getState().scheduledShifts).toHaveLength(5);

    // Updating event 1 dates keeps event 2 untouched
    useShiftStore.getState().setScheduledDatesForEvent('ev-test-1', [
      '2026-12-15',
      '2026-12-28',
    ]);
    expect(
      useShiftStore
        .getState()
        .scheduledShifts.filter((s) => s.eventId === 'ev-test-1')
        .map((s) => s.date)
    ).toEqual(['2026-12-15', '2026-12-28']);
    expect(
      useShiftStore
        .getState()
        .scheduledShifts.filter((s) => s.eventId === 'ev-test-2')
        .map((s) => s.date)
    ).toEqual(['2026-12-15', '2026-12-22']);

    // Adding a real shift for ev-test-1 on 2026-12-15 auto-removes ONLY ev-test-1's reminder on that date
    useShiftStore.getState().addShift({
      eventId: 'ev-test-1',
      date: '2026-12-15',
      startTime: '09:00',
      endTime: '14:00',
      breakMinutes: 0,
    });
    expect(
      useShiftStore
        .getState()
        .scheduledShifts.filter((s) => s.eventId === 'ev-test-1')
        .map((s) => s.date)
    ).toEqual(['2026-12-28']);
    expect(
      useShiftStore
        .getState()
        .scheduledShifts.filter((s) => s.eventId === 'ev-test-2')
        .map((s) => s.date)
    ).toEqual(['2026-12-15', '2026-12-22']);

    // Individual removal works
    const toRemove = useShiftStore
      .getState()
      .scheduledShifts.find((s) => s.eventId === 'ev-test-2' && s.date === '2026-12-15');
    expect(toRemove).toBeDefined();
    if (toRemove) {
      useShiftStore.getState().removeScheduledShift(toRemove.id);
    }
    expect(
      useShiftStore
        .getState()
        .scheduledShifts.filter((s) => s.eventId === 'ev-test-2')
        .map((s) => s.date)
    ).toEqual(['2026-12-22']);

    // Deleting an event removes its remaining scheduled shifts
    useShiftStore.getState().deleteEvent('ev-test-2');
    expect(
      useShiftStore.getState().scheduledShifts.filter((s) => s.eventId === 'ev-test-2')
    ).toEqual([]);
  });

  it('recalculates cycle shifts in batch for one event only and manages cyclePayrolls with deleteEvent cleanup (Feature 04 AC04, AC05, AC08)', () => {
    const store = useShiftStore.getState();

    // Add shifts across Nov and Dec for ev-test-1, plus Dec for ev-test-2
    const novShift = store.addShift({
      eventId: 'ev-test-1',
      date: '2026-11-10',
      startTime: '08:00',
      endTime: '16:00',
      breakMinutes: 0,
      note: 'Noviembre',
    });
    const decShift1 = store.addShift({
      eventId: 'ev-test-1',
      date: '2026-12-04',
      startTime: '08:00',
      endTime: '16:00',
      breakMinutes: 0,
      fixedBonus: 5,
      note: 'Diciembre normal',
    });
    const decShift2 = store.addShift({
      eventId: 'ev-test-1',
      date: '2026-12-08',
      startTime: '08:00',
      endTime: '12:00',
      breakMinutes: 0,
      rateType: 'holiday',
      note: 'Diciembre festivo',
    });
    const otherEventShift = store.addShift({
      eventId: 'ev-test-2',
      date: '2026-12-04',
      startTime: '08:00',
      endTime: '12:00',
      breakMinutes: 0,
    });

    const decCycle = getCycleForDate('2026-12-10', 1);
    const affected = useShiftStore
      .getState()
      .recalculateCycleShiftsForEvent('ev-test-1', decCycle, {
        rateMode: 'gross_withholding',
        grossRate: 9.81,
        withholdingPct: 6.5,
        netRate: deriveNetRateFromGross(9.81, 6.5),
        multipliers: { normal: 1, holiday: 1.5, night: 1.25, overtime: 1.5 },
      });
    expect(affected).toBe(2);

    const shiftsAfter = useShiftStore.getState().shifts;
    // Nov shift & other event shift remain completely untouched
    expect(
      shiftsAfter.find((s) => s.id === novShift?.id)?.computed.totalNetAmount
    ).toBe(100);
    expect(
      shiftsAfter.find((s) => s.id === otherEventShift?.id)?.computed.totalNetAmount
    ).toBe(56);

    // Dec shifts of ev-test-1 recalculated with new economic rates, keeping bonus, rateType, and notes
    const updatedDec1 = shiftsAfter.find((s) => s.id === decShift1?.id);
    expect(updatedDec1?.snapshot.withholdingPctSnap).toBe(6.5);
    expect(updatedDec1?.fixedBonus).toBe(5);
    expect(updatedDec1?.note).toBe('Diciembre normal');
    // 8h * 9.81 * 0.935 = 73.3788 + 5 = 78.38
    expect(updatedDec1?.computed.totalNetAmount).toBe(78.38);

    const updatedDec2 = shiftsAfter.find((s) => s.id === decShift2?.id);
    expect(updatedDec2?.rateType).toBe('holiday');
    // 4h * 9.81 * 1.5 * 0.935 = 55.0341 -> 55.03
    expect(updatedDec2?.computed.totalNetAmount).toBe(55.03);

    // Cycle payroll upsert, remove, hydration & deleteEvent cascade
    const saved = useShiftStore.getState().setCyclePayroll('ev-test-1', '2026-12', 135.5);
    expect(saved?.realNetAmount).toBe(135.5);
    useShiftStore.getState().setCyclePayroll('ev-test-1', '2026-12', 136.0);
    expect(useShiftStore.getState().cyclePayrolls).toHaveLength(1);
    expect(useShiftStore.getState().cyclePayrolls[0].realNetAmount).toBe(136.0);

    useShiftStore.getState().setCyclePayroll('ev-test-2', '2026-12', 60.0);
    useShiftStore.getState().removeCyclePayroll('ev-test-1', '2026-12');
    expect(useShiftStore.getState().cyclePayrolls).toHaveLength(1);

    useShiftStore.getState().deleteEvent('ev-test-2');
    expect(useShiftStore.getState().cyclePayrolls).toEqual([]);

    // Hydration ignores malformed payroll entries and preserves valid ones
    const hydrated = hydratePersistedShiftState(
      {
        events: TEST_EVENTS,
        shifts: [],
        cyclePayrolls: [
          {
            id: 'pay-ok',
            eventId: 'ev-test-1',
            cycleKey: '2026-12',
            realNetAmount: 490.72,
            updatedAt: '2026-12-14T00:00:00Z',
          },
          {
            id: 'pay-bad',
            eventId: 'ev-test-1',
            cycleKey: 'bad',
            realNetAmount: -10,
            updatedAt: '2026-12-14T00:00:00Z',
          },
        ],
      },
      useShiftStore.getState()
    );
    expect(hydrated.cyclePayrolls).toHaveLength(1);
    expect(hydrated.cyclePayrolls[0].realNetAmount).toBe(490.72);
  });
});
