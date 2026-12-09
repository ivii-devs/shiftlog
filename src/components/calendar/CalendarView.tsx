import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { getCycleByAnchor, isDateInCycle } from '../../domain/cycles';
import {
  formatMinutes,
  formatMonthYearEs,
  getTodayIsoLocal,
  parseIsoDateLocal,
  round2,
  toIsoDateLocal,
} from '../../domain/formatters';
import {
  CATEGORY_COLOR_HEX,
  type CategoryColor,
  type ShiftRecord,
} from '../../domain/types';
import { useShiftStore } from '../../store/useShiftStore';
import {
  DayShiftsPanel,
  type CalendarWorkedDayGroup,
  type ResolvedScheduledShift,
} from './DayShiftsPanel';
import { ScheduleDaysSheet } from './ScheduleDaysSheet';

interface CalendarViewProps {
  onAddShiftOnDate: (dateStr: string) => void;
  onEditShift: (shift: ShiftRecord) => void;
  onRepeatShift: (shift: ShiftRecord) => void;
  onCompleteScheduledShift: (eventId: string, dateStr: string) => void;
  onGoToEvents?: () => void;
}

const WEEKDAYS_HEADER = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export const CalendarView: React.FC<CalendarViewProps> = ({
  onAddShiftOnDate,
  onEditShift,
  onRepeatShift,
  onCompleteScheduledShift,
  onGoToEvents,
}) => {
  const events = useShiftStore((s) => s.events);
  const shifts = useShiftStore((s) => s.shifts);
  const scheduledShifts = useShiftStore((s) => s.scheduledShifts);
  const removeScheduledShift = useShiftStore((s) => s.removeScheduledShift);
  const showToast = useShiftStore((s) => s.showToast);
  const activeCycleAnchor = useShiftStore((s) => s.activeCycleAnchor);
  const cycleStartDay = useShiftStore((s) => s.settings.cycleStartDay);

  const todayIso = getTodayIsoLocal();
  const activeCycle = useMemo(
    () =>
      getCycleByAnchor(
        activeCycleAnchor.year,
        activeCycleAnchor.month,
        cycleStartDay
      ),
    [activeCycleAnchor.year, activeCycleAnchor.month, cycleStartDay]
  );

  const initialTargetDate = isDateInCycle(todayIso, activeCycle)
    ? todayIso
    : activeCycle.startDate;
  const initialDateObj = parseIsoDateLocal(initialTargetDate);

  const [calYear, setCalYear] = useState(initialDateObj.getFullYear());
  const [calMonth, setCalMonth] = useState(initialDateObj.getMonth());
  const [selectedDate, setSelectedDate] = useState(initialTargetDate);
  const [scheduleSheetOpen, setScheduleSheetOpen] = useState(false);

  useEffect(() => {
    const target = isDateInCycle(todayIso, activeCycle)
      ? todayIso
      : activeCycle.startDate;
    const dObj = parseIsoDateLocal(target);
    setCalYear(dObj.getFullYear());
    setCalMonth(dObj.getMonth());
    setSelectedDate(target);
  }, [activeCycle, todayIso]);

  const eventsById = useMemo(() => {
    const map = new Map(events.map((ev) => [ev.id, ev]));
    return map;
  }, [events]);

  const shiftsByDate = useMemo(() => {
    const map = new Map<
      string,
      {
        shifts: ShiftRecord[];
        totalMinutes: number;
        totalNet: number;
        colors: CategoryColor[];
      }
    >();

    for (const s of shifts) {
      const existing = map.get(s.date);
      if (existing) {
        existing.shifts.push(s);
        existing.totalMinutes += s.computed.billableMinutes;
        existing.totalNet = round2(existing.totalNet + s.computed.totalNetAmount);
        if (!existing.colors.includes(s.snapshot.eventColorSnap)) {
          existing.colors.push(s.snapshot.eventColorSnap);
        }
      } else {
        map.set(s.date, {
          shifts: [s],
          totalMinutes: s.computed.billableMinutes,
          totalNet: s.computed.totalNetAmount,
          colors: [s.snapshot.eventColorSnap],
        });
      }
    }

    for (const entry of map.values()) {
      entry.shifts.sort((a, b) => b.startTime.localeCompare(a.startTime));
    }

    return map;
  }, [shifts]);

  const scheduledByDate = useMemo(() => {
    const map = new Map<string, ResolvedScheduledShift[]>();

    for (const sc of scheduledShifts) {
      const ev = eventsById.get(sc.eventId);
      if (!ev) continue;
      const resolved: ResolvedScheduledShift = {
        id: sc.id,
        eventId: sc.eventId,
        date: sc.date,
        eventName: ev.name,
        eventColor: ev.color,
      };
      const list = map.get(sc.date);
      if (list) {
        list.push(resolved);
      } else {
        map.set(sc.date, [resolved]);
      }
    }

    return map;
  }, [scheduledShifts, eventsById]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(calYear, calMonth, 1, 12, 0, 0, 0);
    const totalDays = new Date(calYear, calMonth + 1, 0, 12, 0, 0, 0).getDate();
    // Monday-first offset (0 = Lun ... 6 = Dom)
    const startOffset = (firstDay.getDay() + 6) % 7;

    const cells: ({ dateStr: string; dayNum: number } | null)[] = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= totalDays; d++) {
      const dateObj = new Date(calYear, calMonth, d, 12, 0, 0, 0);
      cells.push({
        dateStr: toIsoDateLocal(dateObj),
        dayNum: d,
      });
    }
    return cells;
  }, [calYear, calMonth]);

  const visibleMonthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-`;
  const monthLabel = formatMonthYearEs(calYear, calMonth);

  const {
    workedDays,
    workedDaysCount,
    monthScheduledCount,
    monthTotalMinutes,
    monthTotalNet,
  } = useMemo(() => {
    const dateSet = new Set<string>();
    for (const date of shiftsByDate.keys()) {
      if (date.startsWith(visibleMonthPrefix)) dateSet.add(date);
    }
    for (const date of scheduledByDate.keys()) {
      if (date.startsWith(visibleMonthPrefix)) dateSet.add(date);
    }

    const days: CalendarWorkedDayGroup[] = [];
    let totalMins = 0;
    let totalNet = 0;
    let workedCount = 0;
    let scheduledCount = 0;

    for (const date of dateSet) {
      const workedInfo = shiftsByDate.get(date);
      const dayScheduled = scheduledByDate.get(date) ?? [];
      const dayShifts = workedInfo?.shifts ?? [];
      const dayMinutes = workedInfo?.totalMinutes ?? 0;
      const dayNet = workedInfo?.totalNet ?? 0;

      if (dayShifts.length > 0) {
        workedCount += 1;
      }
      scheduledCount += dayScheduled.length;
      totalMins += dayMinutes;
      totalNet += dayNet;

      days.push({
        date,
        shifts: dayShifts,
        scheduledShifts: dayScheduled,
        totalMinutes: dayMinutes,
        totalNet: dayNet,
      });
    }

    // Orden cronológico descendente (más recientes primero)
    days.sort((a, b) => b.date.localeCompare(a.date));

    return {
      workedDays: days,
      workedDaysCount: workedCount,
      monthScheduledCount: scheduledCount,
      monthTotalMinutes: totalMins,
      monthTotalNet: round2(totalNet),
    };
  }, [shiftsByDate, scheduledByDate, visibleMonthPrefix]);

  const handleNavigateMonth = (offset: number) => {
    const next = new Date(calYear, calMonth + offset, 1, 12, 0, 0, 0);
    const nextYear = next.getFullYear();
    const nextMonth = next.getMonth();
    const nextPrefix = `${nextYear}-${String(nextMonth + 1).padStart(2, '0')}-`;

    setCalYear(nextYear);
    setCalMonth(nextMonth);
    setSelectedDate(
      todayIso.startsWith(nextPrefix) ? todayIso : toIsoDateLocal(next)
    );
  };

  const handleRemoveScheduledShift = (item: ResolvedScheduledShift) => {
    removeScheduledShift(item.id);
    showToast(`Día agendado de "${item.eventName}" eliminado`, 'info');
  };

  const getIntensityClass = (
    totalMinutes: number,
    hasScheduled: boolean,
    isSelected: boolean
  ): string => {
    if (isSelected) {
      return 'border-action bg-selected text-text ring-1 ring-focus';
    }
    if (totalMinutes === 0) {
      if (hasScheduled) {
        return 'border-dashed border-border-strong bg-surface-muted/70 text-text hover:bg-surface-muted';
      }
      return 'border-border bg-surface text-text-secondary hover:bg-surface-muted';
    }
    const hours = totalMinutes / 60;
    if (hours < 4) {
      return 'border-border-strong bg-surface-muted text-text';
    }
    if (hours <= 8) {
      return 'border-success-line bg-success-quiet/60 text-text';
    }
    return 'border-emerald-500 bg-success-quiet text-text';
  };

  const selectedDayShifts = shiftsByDate.get(selectedDate)?.shifts ?? [];
  const selectedDayScheduled = scheduledByDate.get(selectedDate) ?? [];

  return (
    <>
      <div className="scroll-container flex-1 min-h-0 flex flex-col overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-4 pb-10">
          <section
            aria-label="Calendario mensual de turnos"
            className="rounded-lg border border-border bg-surface px-1.5 py-4 sm:p-4"
          >
            {/* Cabecera del mes */}
            <div className="flex items-center justify-between px-2 sm:px-0">
              <button
                type="button"
                onClick={() => handleNavigateMonth(-1)}
                aria-label="Mes anterior en calendario"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-border bg-surface-muted text-text-secondary transition-transform duration-150 hover:text-text active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={2} />
              </button>

              <h1 className="text-base font-semibold tracking-tight text-text">
                {monthLabel}
              </h1>

              <button
                type="button"
                onClick={() => handleNavigateMonth(1)}
                aria-label="Mes siguiente en calendario"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-border bg-surface-muted text-text-secondary transition-transform duration-150 hover:text-text active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <ChevronRight className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>

            {/* Cabecera Lunes a Domingo */}
            <div className="mt-3 grid grid-cols-7 gap-0.5 text-center text-xs font-medium text-text-secondary sm:gap-1.5">
              {WEEKDAYS_HEADER.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>

            {/* Cuadrícula de días */}
            <div className="mt-1 grid grid-cols-7 gap-0.5 sm:gap-1.5">
              {calendarCells.map((cell, idx) => {
                if (!cell) {
                  return <div key={`blank-${idx}`} className="min-h-[52px]" />;
                }
                const dayInfo = shiftsByDate.get(cell.dateStr);
                const dayScheduled = scheduledByDate.get(cell.dateStr) ?? [];
                const totalMinutes = dayInfo?.totalMinutes ?? 0;
                const workedColors = dayInfo?.colors ?? [];
                const scheduledColors = Array.from(
                  new Set(dayScheduled.map((sc) => sc.eventColor))
                );
                const hasScheduled = dayScheduled.length > 0;
                const isSelected = cell.dateStr === selectedDate;
                const isToday = cell.dateStr === todayIso;

                const scheduledSuffix = hasScheduled
                  ? `, ${dayScheduled.length} ${
                      dayScheduled.length === 1 ? 'turno agendado' : 'turnos agendados'
                    }`
                  : '';

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateStr)}
                    aria-label={`Día ${cell.dayNum}, ${formatMinutes(totalMinutes)} trabajados${scheduledSuffix}`}
                    aria-pressed={isSelected}
                    data-has-scheduled={hasScheduled ? 'true' : 'false'}
                    className={`flex min-h-[52px] min-w-[44px] flex-col items-center justify-between rounded-sm border p-1.5 transition-transform duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${getIntensityClass(
                      totalMinutes,
                      hasScheduled,
                      isSelected
                    )}`}
                  >
                    <span
                      className={`font-mono tabular-nums text-xs ${
                        isToday
                          ? 'font-bold underline underline-offset-2 text-text'
                          : 'font-medium'
                      }`}
                    >
                      {cell.dayNum}
                    </span>

                    {totalMinutes > 0 ? (
                      <span className="font-mono tabular-nums text-xs leading-tight text-emerald-500">
                        {formatMinutes(totalMinutes)}
                      </span>
                    ) : hasScheduled ? (
                      <span className="text-xs leading-tight text-text-secondary">
                        Plan
                      </span>
                    ) : null}

                    {/* Puntos de color de categorías trabajadas y agendadas */}
                    <div className="flex items-center justify-center gap-1">
                      {workedColors.slice(0, 3).map((c) => (
                        <span
                          key={`w-${c}`}
                          className="h-1.5 w-1.5 rounded-sm"
                          style={{ backgroundColor: CATEGORY_COLOR_HEX[c] }}
                        />
                      ))}
                      {scheduledColors.slice(0, 3).map((c) => (
                        <span
                          key={`s-${c}`}
                          className="h-1.5 w-1.5 rounded-sm border"
                          style={{ borderColor: CATEGORY_COLOR_HEX[c] }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Leyenda de intensidad y días agendados + acceso rápido Agendar días */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border px-2 pt-3 text-xs text-text-secondary sm:px-0">
              <div className="font-mono tabular-nums flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm border border-border-strong bg-surface-muted" />
                  <span>&lt;4h</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm border border-success-line bg-success-quiet/60" />
                  <span>4-8h</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm border border-emerald-500 bg-success-quiet" />
                  <span>&gt;8h</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-sans">
                  <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-border-strong bg-surface-muted/70" />
                  <span>Agendado</span>
                </span>
              </div>

              <button
                type="button"
                onClick={() => setScheduleSheetOpen(true)}
                className="inline-flex min-h-[44px] min-w-[44px] w-full items-center justify-center gap-1.5 rounded-md border border-border-strong bg-surface-muted px-3 text-xs font-medium text-text transition-transform duration-150 hover:bg-selected active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:w-auto"
              >
                <CalendarDays className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>Agendar días</span>
              </button>
            </div>
          </section>

          {/* Barra rápida del día seleccionado y agenda completa del mes visible */}
          <DayShiftsPanel
            monthLabel={monthLabel}
            selectedDate={selectedDate}
            todayIso={todayIso}
            selectedDayShifts={selectedDayShifts}
            selectedDayScheduled={selectedDayScheduled}
            workedDays={workedDays}
            workedDaysCount={workedDaysCount}
            monthScheduledCount={monthScheduledCount}
            monthTotalMinutes={monthTotalMinutes}
            monthTotalNet={monthTotalNet}
            onAddShiftOnDate={onAddShiftOnDate}
            onEditShift={onEditShift}
            onRepeatShift={onRepeatShift}
            onCompleteScheduledShift={onCompleteScheduledShift}
            onRemoveScheduledShift={handleRemoveScheduledShift}
          />
        </div>
      </div>

      <ScheduleDaysSheet
        open={scheduleSheetOpen}
        onOpenChange={setScheduleSheetOpen}
        initialDate={selectedDate}
        onGoToEvents={onGoToEvents}
      />
    </>
  );
};
