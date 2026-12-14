import { round2, round6 } from './formatters';
import type {
  CycleWindow,
  EventRateMode,
  RoundingMode,
  ShiftComputedTotals,
  ShiftHistoricalSnapshot,
  ShiftRateType,
  ShiftRecord,
  WorkEvent,
} from './types';

export interface EventEconomicConfig {
  rateMode?: EventRateMode;
  netRate: number;
  grossRate?: number;
  withholdingPct?: number;
  multipliers: WorkEvent['multipliers'];
}

export interface BatchRecalculatePreview {
  affectedCount: number;
  beforeNet: number;
  afterNet: number;
  beforeGross: number;
  afterGross: number;
  netDiff: number;
  grossDiff: number;
}

export interface EventCyclePayrollSummary {
  estimatedNet: number;
  estimatedGross: number;
  billableMinutes: number;
  realNetAmount: number;
  deviation: number;
  realHourlyNetRate: number | null;
  deducedWithholdingPct: number | null;
}

export function clampWithholdingPct(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  return round2(Math.max(0, Math.min(99.99, pct)));
}

export function deriveNetRateFromGross(
  grossRate: number,
  withholdingPct: number
): number {
  const safeGross = Number.isFinite(grossRate) ? Math.max(0, grossRate) : 0;
  const safePct = clampWithholdingPct(withholdingPct);
  return round6(safeGross * (1 - safePct / 100));
}

export function resolveEventEconomicSnapshotFields(
  config: EventEconomicConfig,
  rateType: ShiftRateType
): Pick<
  ShiftHistoricalSnapshot,
  'netRateSnap' | 'grossRateSnap' | 'withholdingPctSnap' | 'multiplierSnap'
> {
  const multiplierSnap = config.multipliers?.[rateType] ?? 1.0;

  if (
    config.rateMode === 'gross_withholding' &&
    typeof config.grossRate === 'number' &&
    Number.isFinite(config.grossRate) &&
    config.grossRate > 0
  ) {
    const grossRateSnap = round2(config.grossRate);
    const withholdingPctSnap = clampWithholdingPct(config.withholdingPct ?? 0);
    const netRateSnap = deriveNetRateFromGross(grossRateSnap, withholdingPctSnap);
    return {
      netRateSnap,
      grossRateSnap,
      withholdingPctSnap,
      multiplierSnap,
    };
  }

  const netRateSnap = round2(Math.max(0, config.netRate));
  const grossRateSnap =
    typeof config.grossRate === 'number' &&
    Number.isFinite(config.grossRate) &&
    config.grossRate > 0
      ? round2(config.grossRate)
      : netRateSnap;

  return {
    netRateSnap,
    grossRateSnap,
    multiplierSnap,
  };
}

export function timeToMinutes(timeStr: string): number {
  const parts = timeStr.trim().split(':');
  if (parts.length !== 2) return 0;
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return 0;
  const clampedHours = Math.max(0, Math.min(23, hours));
  const clampedMinutes = Math.max(0, Math.min(59, minutes));
  return clampedHours * 60 + clampedMinutes;
}

export function isValidTimeFormat(timeStr: string): boolean {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(timeStr.trim());
}

export function applyRounding(minutes: number, mode: RoundingMode): number {
  const safe = Math.max(0, Math.round(minutes));
  if (mode === '15m') {
    return Math.round(safe / 15) * 15;
  }
  if (mode === '30m') {
    return Math.round(safe / 30) * 30;
  }
  return safe;
}

export function createHistoricalSnapshot(
  event: WorkEvent,
  rateType: ShiftRateType
): ShiftHistoricalSnapshot {
  const economic = resolveEventEconomicSnapshotFields(event, rateType);

  const snapshot: ShiftHistoricalSnapshot = {
    eventNameSnap: event.name,
    eventColorSnap: event.color,
    netRateSnap: economic.netRateSnap,
    grossRateSnap: economic.grossRateSnap,
    multiplierSnap: economic.multiplierSnap,
    roundingModeSnap: event.roundingMode,
    minGuaranteedHoursSnap: Math.max(0, event.minGuaranteedHours || 0),
  };

  if (economic.withholdingPctSnap !== undefined) {
    snapshot.withholdingPctSnap = economic.withholdingPctSnap;
  }

  return snapshot;
}

export interface CalculateShiftInput {
  startTime: string;
  endTime: string;
  breakMinutes: number;
  fixedBonus: number;
  expenseAdjustment: number;
  snapshot: ShiftHistoricalSnapshot;
}

export function calculateShiftTotals(input: CalculateShiftInput): ShiftComputedTotals {
  const startMinutes = timeToMinutes(input.startTime);
  const endMinutes = timeToMinutes(input.endTime);

  const crossesMidnight = endMinutes <= startMinutes;
  const rawDurationMinutes = crossesMidnight
    ? 1440 - startMinutes + endMinutes
    : endMinutes - startMinutes;

  const safeBreak = Math.max(0, Math.round(input.breakMinutes || 0));
  const netWorkedMinutes = Math.max(0, rawDurationMinutes - safeBreak);

  const roundedMinutes = applyRounding(netWorkedMinutes, input.snapshot.roundingModeSnap);

  const minGuaranteedMinutes = Math.round(
    Math.max(0, input.snapshot.minGuaranteedHoursSnap || 0) * 60
  );

  const billableMinutes =
    rawDurationMinutes > 0 ? Math.max(roundedMinutes, minGuaranteedMinutes) : 0;

  const billableHours = billableMinutes / 60;
  const baseGross =
    billableHours * input.snapshot.grossRateSnap * input.snapshot.multiplierSnap;
  const baseNet =
    typeof input.snapshot.withholdingPctSnap === 'number' &&
    Number.isFinite(input.snapshot.withholdingPctSnap)
      ? baseGross * (1 - clampWithholdingPct(input.snapshot.withholdingPctSnap) / 100)
      : billableHours * input.snapshot.netRateSnap * input.snapshot.multiplierSnap;

  const bonus = Number.isFinite(input.fixedBonus) ? input.fixedBonus : 0;
  const expense = Number.isFinite(input.expenseAdjustment) ? input.expenseAdjustment : 0;

  const totalNetAmount = round2(baseNet + bonus + expense);
  const totalGrossAmount = round2(baseGross + bonus + expense);

  return {
    crossesMidnight,
    rawDurationMinutes,
    netWorkedMinutes,
    roundedMinutes,
    billableMinutes,
    totalNetAmount,
    totalGrossAmount,
  };
}

export function buildRecalculatedShiftEconomicUpdate(
  shift: ShiftRecord,
  eventConfig: EventEconomicConfig
): ShiftRecord {
  const economic = resolveEventEconomicSnapshotFields(eventConfig, shift.rateType);

  const nextSnapshot: ShiftHistoricalSnapshot = {
    eventNameSnap: shift.snapshot.eventNameSnap,
    eventColorSnap: shift.snapshot.eventColorSnap,
    netRateSnap: economic.netRateSnap,
    grossRateSnap: economic.grossRateSnap,
    multiplierSnap: economic.multiplierSnap,
    roundingModeSnap: shift.snapshot.roundingModeSnap,
    minGuaranteedHoursSnap: shift.snapshot.minGuaranteedHoursSnap,
  };

  if (economic.withholdingPctSnap !== undefined) {
    nextSnapshot.withholdingPctSnap = economic.withholdingPctSnap;
  }

  const nextComputed = calculateShiftTotals({
    startTime: shift.startTime,
    endTime: shift.endTime,
    breakMinutes: shift.breakMinutes,
    fixedBonus: shift.fixedBonus,
    expenseAdjustment: shift.expenseAdjustment,
    snapshot: nextSnapshot,
  });

  return {
    ...shift,
    snapshot: nextSnapshot,
    computed: nextComputed,
  };
}

export function previewBatchRecalculateCycleShifts(
  allShifts: ShiftRecord[],
  eventId: string,
  cycle: Pick<CycleWindow, 'startDate' | 'endDate'>,
  eventConfig: EventEconomicConfig
): BatchRecalculatePreview {
  const matching = allShifts.filter(
    (s) => s.eventId === eventId && s.date >= cycle.startDate && s.date <= cycle.endDate
  );

  let beforeNet = 0;
  let afterNet = 0;
  let beforeGross = 0;
  let afterGross = 0;

  for (const shift of matching) {
    beforeNet += shift.computed.totalNetAmount;
    beforeGross += shift.computed.totalGrossAmount;
    const recalculated = buildRecalculatedShiftEconomicUpdate(shift, eventConfig);
    afterNet += recalculated.computed.totalNetAmount;
    afterGross += recalculated.computed.totalGrossAmount;
  }

  const rBeforeNet = round2(beforeNet);
  const rAfterNet = round2(afterNet);
  const rBeforeGross = round2(beforeGross);
  const rAfterGross = round2(afterGross);

  return {
    affectedCount: matching.length,
    beforeNet: rBeforeNet,
    afterNet: rAfterNet,
    beforeGross: rBeforeGross,
    afterGross: rAfterGross,
    netDiff: round2(rAfterNet - rBeforeNet),
    grossDiff: round2(rAfterGross - rBeforeGross),
  };
}

export function computeEventCyclePayrollSummary(params: {
  estimatedNet: number;
  estimatedGross: number;
  billableMinutes: number;
  realNetAmount: number;
}): EventCyclePayrollSummary {
  const estimatedNet = round2(params.estimatedNet);
  const estimatedGross = round2(params.estimatedGross);
  const billableMinutes = Math.max(0, Math.round(params.billableMinutes));
  const realNetAmount = round2(Math.max(0, params.realNetAmount));
  const deviation = round2(realNetAmount - estimatedNet);

  const realHourlyNetRate =
    billableMinutes > 0 ? round2(realNetAmount / (billableMinutes / 60)) : null;

  const deducedWithholdingPct =
    estimatedGross > 0 && realNetAmount >= 0 && realNetAmount <= estimatedGross
      ? round2(((estimatedGross - realNetAmount) / estimatedGross) * 100)
      : null;

  return {
    estimatedNet,
    estimatedGross,
    billableMinutes,
    realNetAmount,
    deviation,
    realHourlyNetRate,
    deducedWithholdingPct,
  };
}
