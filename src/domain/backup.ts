import { isValidTimeFormat } from './calculations';
import { clampCycleStartDay } from './cycles';
import { round2 } from './formatters';
import type {
  AppSettings,
  CategoryColor,
  CyclePayrollRecord,
  EventRateMode,
  MonthlyGoalConfig,
  RoundingMode,
  ScheduledShift,
  ShiftLogDatabase,
  ShiftRateType,
  ShiftRecord,
  WorkEvent,
} from './types';

const VALID_COLORS: Set<CategoryColor> = new Set([
  'emerald',
  'blue',
  'indigo',
  'violet',
  'amber',
  'rose',
  'cyan',
  'lime',
]);

const VALID_ROUNDING: Set<RoundingMode> = new Set(['none', '15m', '30m']);
const VALID_EVENT_RATE_MODES: Set<EventRateMode> = new Set([
  'net',
  'gross_withholding',
]);
const VALID_RATE_TYPES: Set<ShiftRateType> = new Set([
  'normal',
  'holiday',
  'night',
  'overtime',
]);
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidCalendarDate(dateStr: string): boolean {
  if (!ISO_DATE_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
  return (
    dt.getFullYear() === y &&
    dt.getMonth() === m - 1 &&
    dt.getDate() === d
  );
}

export function dedupeScheduledShifts(items: ScheduledShift[]): ScheduledShift[] {
  const byKey = new Map<string, ScheduledShift>();
  for (const item of items) {
    const key = `${item.eventId}|${item.date}`;
    if (!byKey.has(key)) {
      byKey.set(key, item);
    }
  }
  return Array.from(byKey.values()).sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.eventId.localeCompare(b.eventId);
  });
}

export function dedupeCyclePayrolls(
  items: CyclePayrollRecord[]
): CyclePayrollRecord[] {
  const byKey = new Map<string, CyclePayrollRecord>();
  for (const item of items) {
    const key = `${item.eventId}|${item.cycleKey}`;
    const prev = byKey.get(key);
    if (!prev || item.updatedAt >= prev.updatedAt) {
      byKey.set(key, {
        ...item,
        realNetAmount: round2(Math.max(0, item.realNetAmount)),
      });
    }
  }
  return Array.from(byKey.values()).sort((a, b) => {
    if (a.cycleKey !== b.cycleKey) return b.cycleKey.localeCompare(a.cycleKey);
    return a.eventId.localeCompare(b.eventId);
  });
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isFiniteNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

export function sanitizeShiftRecord(raw: ShiftRecord & { paymentStatus?: unknown }): ShiftRecord {
  const { paymentStatus: _legacyPaymentStatus, ...clean } = raw;
  return clean;
}

function validateQuickTemplate(raw: unknown, eventName: string, idx: number): string | null {
  if (!isRecord(raw)) {
    return `La plantilla ${idx + 1} del evento "${eventName}" no es un objeto válido.`;
  }
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    return `La plantilla ${idx + 1} del evento "${eventName}" no tiene un identificador válido.`;
  }
  if (typeof raw.label !== 'string' || raw.label.trim() === '') {
    return `La plantilla "${raw.id}" del evento "${eventName}" no tiene una etiqueta válida.`;
  }
  if (typeof raw.startTime !== 'string' || !isValidTimeFormat(raw.startTime)) {
    return `La plantilla "${raw.label}" del evento "${eventName}" tiene una hora de entrada inválida.`;
  }
  if (typeof raw.endTime !== 'string' || !isValidTimeFormat(raw.endTime)) {
    return `La plantilla "${raw.label}" del evento "${eventName}" tiene una hora de salida inválida.`;
  }
  if (
    raw.breakMinutes !== undefined &&
    (!isFiniteNumber(raw.breakMinutes) || raw.breakMinutes < 0)
  ) {
    return `La plantilla "${raw.label}" del evento "${eventName}" tiene minutos de descanso inválidos.`;
  }
  if (
    raw.rateType !== undefined &&
    !VALID_RATE_TYPES.has(raw.rateType as ShiftRateType)
  ) {
    return `La plantilla "${raw.label}" del evento "${eventName}" tiene un tipo de jornada inválido.`;
  }
  return null;
}

function validateEvent(raw: unknown, index: number): string | null {
  if (!isRecord(raw)) {
    return `El evento en la posición ${index + 1} no es un objeto válido.`;
  }
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    return `El evento en la posición ${index + 1} no tiene un identificador válido.`;
  }
  if (typeof raw.name !== 'string' || raw.name.trim() === '') {
    return `El evento "${raw.id}" no tiene un nombre válido.`;
  }
  if (!VALID_COLORS.has(raw.color as CategoryColor)) {
    return `El evento "${raw.name}" tiene un color no reconocido.`;
  }
  if (!isFiniteNumber(raw.netRate) || raw.netRate < 0) {
    return `El evento "${raw.name}" tiene una tarifa neta inválida.`;
  }
  if (
    raw.rateMode !== undefined &&
    !VALID_EVENT_RATE_MODES.has(raw.rateMode as EventRateMode)
  ) {
    return `El evento "${raw.name}" tiene un modo de tarifa no reconocido.`;
  }
  if (
    raw.withholdingPct !== undefined &&
    raw.withholdingPct !== null &&
    (!isFiniteNumber(raw.withholdingPct) ||
      raw.withholdingPct < 0 ||
      raw.withholdingPct >= 100)
  ) {
    return `El evento "${raw.name}" tiene un porcentaje de retención inválido.`;
  }
  if (
    raw.grossRate !== undefined &&
    raw.grossRate !== null &&
    (!isFiniteNumber(raw.grossRate) || raw.grossRate < 0)
  ) {
    return `El evento "${raw.name}" tiene una tarifa bruta inválida.`;
  }
  if (typeof raw.hasUnpaidBreak !== 'boolean') {
    return `El evento "${raw.name}" no define correctamente el descanso no remunerado.`;
  }
  if (!isFiniteNumber(raw.defaultBreakMinutes) || raw.defaultBreakMinutes < 0) {
    return `El evento "${raw.name}" tiene minutos de descanso por defecto inválidos.`;
  }
  if (!isFiniteNumber(raw.minGuaranteedHours) || raw.minGuaranteedHours < 0) {
    return `El evento "${raw.name}" tiene un mínimo de horas garantizadas inválido.`;
  }
  if (!VALID_ROUNDING.has(raw.roundingMode as RoundingMode)) {
    return `El evento "${raw.name}" tiene un modo de redondeo inválido.`;
  }
  if (!isRecord(raw.multipliers)) {
    return `El evento "${raw.name}" no incluye multiplicadores válidos.`;
  }
  if (
    !isFiniteNumber(raw.multipliers.normal) ||
    !isFiniteNumber(raw.multipliers.holiday) ||
    !isFiniteNumber(raw.multipliers.night) ||
    !isFiniteNumber(raw.multipliers.overtime)
  ) {
    return `Los multiplicadores del evento "${raw.name}" deben ser numéricos.`;
  }
  if (!Array.isArray(raw.quickTemplates)) {
    return `Las plantillas rápidas del evento "${raw.name}" no son una lista válida.`;
  }
  for (let i = 0; i < raw.quickTemplates.length; i++) {
    const tplErr = validateQuickTemplate(raw.quickTemplates[i], raw.name, i);
    if (tplErr) return tplErr;
  }
  if (typeof raw.archived !== 'boolean') {
    return `El estado archivado del evento "${raw.name}" no es válido.`;
  }
  return null;
}

function validateShift(raw: unknown, index: number): string | null {
  if (!isRecord(raw)) {
    return `El turno en la posición ${index + 1} no es un objeto válido.`;
  }
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    return `El turno en la posición ${index + 1} no tiene un identificador válido.`;
  }
  if (typeof raw.eventId !== 'string' || raw.eventId.trim() === '') {
    return `El turno "${raw.id}" no tiene un evento asociado válido.`;
  }
  if (typeof raw.date !== 'string' || !isValidCalendarDate(raw.date)) {
    return `El turno "${raw.id}" tiene una fecha inválida (formato esperado YYYY-MM-DD).`;
  }
  if (typeof raw.startTime !== 'string' || !isValidTimeFormat(raw.startTime)) {
    return `El turno "${raw.id}" tiene una hora de entrada inválida (HH:MM).`;
  }
  if (typeof raw.endTime !== 'string' || !isValidTimeFormat(raw.endTime)) {
    return `El turno "${raw.id}" tiene una hora de salida inválida (HH:MM).`;
  }
  if (!isFiniteNumber(raw.breakMinutes) || raw.breakMinutes < 0) {
    return `El turno "${raw.id}" tiene minutos de descanso inválidos.`;
  }
  if (!VALID_RATE_TYPES.has(raw.rateType as ShiftRateType)) {
    return `El turno "${raw.id}" tiene un tipo de tarifa inválido.`;
  }
  if (!isFiniteNumber(raw.fixedBonus) || !isFiniteNumber(raw.expenseAdjustment)) {
    return `El turno "${raw.id}" tiene importes de plus o gasto inválidos.`;
  }
  if (typeof raw.note !== 'string') {
    return `El turno "${raw.id}" tiene un campo de nota inválido.`;
  }
  if (!isRecord(raw.snapshot)) {
    return `El turno "${raw.id}" carece de instantánea histórica (snapshot).`;
  }
  if (
    typeof raw.snapshot.eventNameSnap !== 'string' ||
    !VALID_COLORS.has(raw.snapshot.eventColorSnap as CategoryColor) ||
    !isFiniteNumber(raw.snapshot.netRateSnap) ||
    raw.snapshot.netRateSnap < 0 ||
    !isFiniteNumber(raw.snapshot.grossRateSnap) ||
    raw.snapshot.grossRateSnap < 0 ||
    (raw.snapshot.withholdingPctSnap !== undefined &&
      (!isFiniteNumber(raw.snapshot.withholdingPctSnap) ||
        raw.snapshot.withholdingPctSnap < 0 ||
        raw.snapshot.withholdingPctSnap >= 100)) ||
    !isFiniteNumber(raw.snapshot.multiplierSnap) ||
    raw.snapshot.multiplierSnap <= 0 ||
    !VALID_ROUNDING.has(raw.snapshot.roundingModeSnap as RoundingMode) ||
    !isFiniteNumber(raw.snapshot.minGuaranteedHoursSnap) ||
    raw.snapshot.minGuaranteedHoursSnap < 0
  ) {
    return `La instantánea histórica del turno "${raw.id}" está incompleta o dañada.`;
  }
  if (!isRecord(raw.computed)) {
    return `El turno "${raw.id}" carece de totales calculados (computed).`;
  }
  if (
    typeof raw.computed.crossesMidnight !== 'boolean' ||
    !isFiniteNumber(raw.computed.rawDurationMinutes) ||
    !isFiniteNumber(raw.computed.netWorkedMinutes) ||
    !isFiniteNumber(raw.computed.roundedMinutes) ||
    !isFiniteNumber(raw.computed.billableMinutes) ||
    !isFiniteNumber(raw.computed.totalNetAmount) ||
    !isFiniteNumber(raw.computed.totalGrossAmount)
  ) {
    return `Los totales calculados del turno "${raw.id}" son inválidos.`;
  }
  return null;
}

function validateScheduledShifts(
  raw: unknown
):
  | { ok: true; value: ScheduledShift[] }
  | { ok: false; error: string } {
  if (raw === undefined) {
    return { ok: true, value: [] };
  }
  if (!Array.isArray(raw)) {
    return {
      ok: false,
      error: 'El bloque "scheduledShifts" del archivo debe ser una lista válida.',
    };
  }

  const validItems: ScheduledShift[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!isRecord(item)) {
      return {
        ok: false,
        error: `El día agendado en la posición ${i + 1} no es un objeto válido.`,
      };
    }
    if (typeof item.id !== 'string' || item.id.trim() === '') {
      return {
        ok: false,
        error: `El día agendado en la posición ${i + 1} no tiene un identificador válido.`,
      };
    }
    if (typeof item.eventId !== 'string' || item.eventId.trim() === '') {
      return {
        ok: false,
        error: `El día agendado "${item.id}" no tiene un evento asociado válido.`,
      };
    }
    if (typeof item.date !== 'string' || !isValidCalendarDate(item.date)) {
      return {
        ok: false,
        error: `El día agendado "${item.id}" tiene una fecha inválida (formato esperado YYYY-MM-DD).`,
      };
    }
    validItems.push({
      id: item.id,
      eventId: item.eventId,
      date: item.date,
      createdAt:
        typeof item.createdAt === 'string' && item.createdAt.trim() !== ''
          ? item.createdAt
          : new Date().toISOString(),
    });
  }

  return { ok: true, value: dedupeScheduledShifts(validItems) };
}

function validateCyclePayrolls(
  raw: unknown
):
  | { ok: true; value: CyclePayrollRecord[] }
  | { ok: false; error: string } {
  if (raw === undefined) {
    return { ok: true, value: [] };
  }
  if (!Array.isArray(raw)) {
    return {
      ok: false,
      error: 'El bloque "cyclePayrolls" del archivo debe ser una lista válida.',
    };
  }

  const validItems: CyclePayrollRecord[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!isRecord(item)) {
      return {
        ok: false,
        error: `El registro de nómina en la posición ${i + 1} no es un objeto válido.`,
      };
    }
    if (typeof item.id !== 'string' || item.id.trim() === '') {
      return {
        ok: false,
        error: `El registro de nómina en la posición ${i + 1} no tiene un identificador válido.`,
      };
    }
    if (typeof item.eventId !== 'string' || item.eventId.trim() === '') {
      return {
        ok: false,
        error: `El registro de nómina "${item.id}" no tiene un evento asociado válido.`,
      };
    }
    if (typeof item.cycleKey !== 'string' || !YEAR_MONTH_KEY_REGEX.test(item.cycleKey)) {
      return {
        ok: false,
        error: `El registro de nómina "${item.id}" tiene una clave de ciclo inválida (formato esperado YYYY-MM).`,
      };
    }
    if (!isFiniteNumber(item.realNetAmount) || item.realNetAmount < 0) {
      return {
        ok: false,
        error: `El registro de nómina "${item.id}" tiene un importe real inválido.`,
      };
    }
    validItems.push({
      id: item.id,
      eventId: item.eventId,
      cycleKey: item.cycleKey,
      realNetAmount: round2(item.realNetAmount),
      updatedAt:
        typeof item.updatedAt === 'string' && item.updatedAt.trim() !== ''
          ? item.updatedAt
          : new Date().toISOString(),
    });
  }

  return { ok: true, value: dedupeCyclePayrolls(validItems) };
}

function validateMonthlyGoalOverrides(
  raw: unknown
):
  | { ok: true; value: Record<string, MonthlyGoalConfig> }
  | { ok: false; error: string } {
  if (raw === undefined) {
    return { ok: true, value: {} };
  }
  if (!isRecord(raw)) {
    return {
      ok: false,
      error: 'El bloque "monthlyGoalOverrides" de configuración no es un objeto válido.',
    };
  }

  const sanitized: Record<string, MonthlyGoalConfig> = {};
  for (const [key, entry] of Object.entries(raw)) {
    if (!YEAR_MONTH_KEY_REGEX.test(key)) {
      return {
        ok: false,
        error: `La clave de meta mensual "${key}" no tiene formato YYYY-MM válido.`,
      };
    }
    if (!isRecord(entry)) {
      return {
        ok: false,
        error: `La meta personalizada de "${key}" no es un objeto válido.`,
      };
    }
    const rawNet = entry.netEuros;
    const rawHours = entry.hours;
    if (rawNet !== null && (!isFiniteNumber(rawNet) || rawNet <= 0)) {
      return {
        ok: false,
        error: `La meta neta en euros de "${key}" debe ser un número positivo o null.`,
      };
    }
    if (rawHours !== null && (!isFiniteNumber(rawHours) || rawHours <= 0)) {
      return {
        ok: false,
        error: `La meta de horas de "${key}" debe ser un número positivo o null.`,
      };
    }
    sanitized[key] = {
      netEuros: rawNet,
      hours: rawHours,
    };
  }

  return { ok: true, value: sanitized };
}

export type BackupValidationResult =
  | { ok: true; data: ShiftLogDatabase }
  | { ok: false; error: string };

export function validateBackupJson(rawText: string): BackupValidationResult {
  if (!rawText || typeof rawText !== 'string' || rawText.trim() === '') {
    return { ok: false, error: 'El archivo está vacío.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'El archivo seleccionado no contiene un formato JSON válido.',
    };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      error: 'La estructura raíz del archivo de copia de seguridad no es válida.',
    };
  }

  if (parsed.version !== 1) {
    return {
      ok: false,
      error: 'Versión de copia de seguridad no compatible (se requiere version: 1).',
    };
  }

  if (!Array.isArray(parsed.events) || !Array.isArray(parsed.shifts)) {
    return {
      ok: false,
      error: 'El archivo debe incluir las listas "events" y "shifts".',
    };
  }

  if (!isRecord(parsed.settings)) {
    return {
      ok: false,
      error: 'El archivo no incluye el bloque "settings" de configuración.',
    };
  }

  const rawSettings = parsed.settings;
  if (
    !isFiniteNumber(rawSettings.cycleStartDay) ||
    rawSettings.cycleStartDay < 1 ||
    rawSettings.cycleStartDay > 28
  ) {
    return {
      ok: false,
      error: 'El día de inicio de ciclo en "settings" debe estar entre 1 y 28.',
    };
  }

  const overridesResult = validateMonthlyGoalOverrides(rawSettings.monthlyGoalOverrides);
  if (!overridesResult.ok) {
    return overridesResult;
  }

  const scheduledResult = validateScheduledShifts(parsed.scheduledShifts);
  if (!scheduledResult.ok) {
    return scheduledResult;
  }

  const payrollsResult = validateCyclePayrolls(parsed.cyclePayrolls);
  if (!payrollsResult.ok) {
    return payrollsResult;
  }

  for (let i = 0; i < parsed.events.length; i++) {
    const err = validateEvent(parsed.events[i], i);
    if (err) {
      return { ok: false, error: err };
    }
  }

  const sanitizedShifts: ShiftRecord[] = [];
  for (let i = 0; i < parsed.shifts.length; i++) {
    const err = validateShift(parsed.shifts[i], i);
    if (err) {
      return { ok: false, error: err };
    }
    sanitizedShifts.push(
      sanitizeShiftRecord(parsed.shifts[i] as ShiftRecord & { paymentStatus?: unknown })
    );
  }

  const sanitizedSettings: AppSettings = {
    cycleStartDay: clampCycleStartDay(rawSettings.cycleStartDay),
    monthlyGoalNetEuros:
      isFiniteNumber(rawSettings.monthlyGoalNetEuros) &&
      rawSettings.monthlyGoalNetEuros > 0
        ? rawSettings.monthlyGoalNetEuros
        : null,
    monthlyGoalHours:
      isFiniteNumber(rawSettings.monthlyGoalHours) && rawSettings.monthlyGoalHours > 0
        ? rawSettings.monthlyGoalHours
        : null,
    monthlyGoalOverrides: overridesResult.value,
  };

  return {
    ok: true,
    data: {
      version: 1,
      exportedAt:
        typeof parsed.exportedAt === 'string'
          ? parsed.exportedAt
          : new Date().toISOString(),
      events: parsed.events as WorkEvent[],
      shifts: sanitizedShifts,
      scheduledShifts: scheduledResult.value,
      cyclePayrolls: payrollsResult.value,
      settings: sanitizedSettings,
    },
  };
}

export function mergeDatabases(
  current: {
    events: WorkEvent[];
    shifts: ShiftRecord[];
    scheduledShifts?: ScheduledShift[];
    cyclePayrolls?: CyclePayrollRecord[];
    settings: AppSettings;
  },
  incoming: ShiftLogDatabase
): {
  events: WorkEvent[];
  shifts: ShiftRecord[];
  scheduledShifts: ScheduledShift[];
  cyclePayrolls: CyclePayrollRecord[];
  settings: AppSettings;
} {
  const eventsMap = new Map<string, WorkEvent>();
  for (const ev of current.events) {
    eventsMap.set(ev.id, ev);
  }
  for (const ev of incoming.events) {
    eventsMap.set(ev.id, ev);
  }

  const shiftsMap = new Map<string, ShiftRecord>();
  for (const sh of current.shifts) {
    shiftsMap.set(sh.id, sanitizeShiftRecord(sh));
  }
  for (const sh of incoming.shifts) {
    shiftsMap.set(sh.id, sanitizeShiftRecord(sh));
  }

  const mergedShifts = Array.from(shiftsMap.values()).sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.startTime.localeCompare(a.startTime);
  });

  const workedKeys = new Set(mergedShifts.map((s) => `${s.eventId}|${s.date}`));
  const mergedScheduled = dedupeScheduledShifts([
    ...(current.scheduledShifts ?? []),
    ...(incoming.scheduledShifts ?? []),
  ]).filter((sc) => !workedKeys.has(`${sc.eventId}|${sc.date}`));

  const mergedPayrolls = dedupeCyclePayrolls([
    ...(current.cyclePayrolls ?? []),
    ...(incoming.cyclePayrolls ?? []),
  ]);

  const mergedOverrides: Record<string, MonthlyGoalConfig> = {
    ...(incoming.settings.monthlyGoalOverrides ?? {}),
    ...(current.settings.monthlyGoalOverrides ?? {}),
  };

  return {
    events: Array.from(eventsMap.values()),
    shifts: mergedShifts,
    scheduledShifts: mergedScheduled,
    cyclePayrolls: mergedPayrolls,
    settings: {
      cycleStartDay: current.settings.cycleStartDay || incoming.settings.cycleStartDay,
      monthlyGoalNetEuros:
        current.settings.monthlyGoalNetEuros ?? incoming.settings.monthlyGoalNetEuros,
      monthlyGoalHours:
        current.settings.monthlyGoalHours ?? incoming.settings.monthlyGoalHours,
      monthlyGoalOverrides: mergedOverrides,
    },
  };
}

export function buildBackupDatabase(state: {
  events: WorkEvent[];
  shifts: ShiftRecord[];
  scheduledShifts?: ScheduledShift[];
  cyclePayrolls?: CyclePayrollRecord[];
  settings: AppSettings;
}): ShiftLogDatabase {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    events: state.events,
    shifts: state.shifts.map((s) => sanitizeShiftRecord(s)),
    scheduledShifts: dedupeScheduledShifts(state.scheduledShifts ?? []),
    cyclePayrolls: dedupeCyclePayrolls(state.cyclePayrolls ?? []),
    settings: {
      ...state.settings,
      monthlyGoalOverrides: state.settings.monthlyGoalOverrides ?? {},
    },
  };
}
