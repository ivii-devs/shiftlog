import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  formatHourlyRate,
  formatMonthYearEs,
  getTodayIsoLocal,
  parseIsoDateLocal,
  toIsoDateLocal,
} from '../../domain/formatters';
import { CATEGORY_COLOR_HEX } from '../../domain/types';
import { useShiftStore } from '../../store/useShiftStore';
import { BottomSheet } from '../ui/BottomSheet';

interface ScheduleDaysSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialEventId?: string;
  initialDate?: string;
  onGoToEvents?: () => void;
}

const WEEKDAYS_HEADER = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

export const ScheduleDaysSheet: React.FC<ScheduleDaysSheetProps> = ({
  open,
  onOpenChange,
  initialEventId,
  initialDate,
  onGoToEvents,
}) => {
  const events = useShiftStore((s) => s.events);
  const shifts = useShiftStore((s) => s.shifts);
  const scheduledShifts = useShiftStore((s) => s.scheduledShifts);
  const setScheduledDatesForEvent = useShiftStore((s) => s.setScheduledDatesForEvent);
  const showToast = useShiftStore((s) => s.showToast);

  const activeEvents = useMemo(
    () => events.filter((ev) => !ev.archived),
    [events]
  );

  const todayIso = getTodayIsoLocal();
  const [selectedEventId, setSelectedEventId] = useState('');
  const [viewYear, setViewYear] = useState(() => parseIsoDateLocal(todayIso).getFullYear());
  const [viewMonth, setViewMonth] = useState(() => parseIsoDateLocal(todayIso).getMonth());
  const [selectedDates, setSelectedDates] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;

    const targetEvent =
      (initialEventId
        ? activeEvents.find((ev) => ev.id === initialEventId)
        : undefined) ?? activeEvents[0];
    const nextEventId = targetEvent?.id ?? '';
    setSelectedEventId(nextEventId);

    const anchorDate = initialDate ?? getTodayIsoLocal();
    const anchorObj = parseIsoDateLocal(anchorDate);
    setViewYear(anchorObj.getFullYear());
    setViewMonth(anchorObj.getMonth());

    if (nextEventId) {
      setSelectedDates(
        scheduledShifts
          .filter((sc) => sc.eventId === nextEventId)
          .map((sc) => sc.date)
          .sort()
      );
    } else {
      setSelectedDates([]);
    }
  }, [open, initialEventId, initialDate, activeEvents, scheduledShifts]);

  const handleEventChange = (nextEventId: string) => {
    setSelectedEventId(nextEventId);
    setSelectedDates(
      scheduledShifts
        .filter((sc) => sc.eventId === nextEventId)
        .map((sc) => sc.date)
        .sort()
    );
  };

  const selectedEvent = activeEvents.find((ev) => ev.id === selectedEventId);

  const workedDatesForEvent = useMemo(() => {
    const set = new Set<string>();
    if (!selectedEventId) return set;
    for (const s of shifts) {
      if (s.eventId === selectedEventId) {
        set.add(s.date);
      }
    }
    return set;
  }, [shifts, selectedEventId]);

  const selectedDateSet = useMemo(() => new Set(selectedDates), [selectedDates]);

  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1, 12, 0, 0, 0);
    const totalDays = new Date(viewYear, viewMonth + 1, 0, 12, 0, 0, 0).getDate();
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;

    const cells: ({ dateStr: string; dayNum: number } | null)[] = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= totalDays; day++) {
      const dateObj = new Date(viewYear, viewMonth, day, 12, 0, 0, 0);
      cells.push({
        dateStr: toIsoDateLocal(dateObj),
        dayNum: day,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const visibleMonthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
  const selectedInVisibleMonth = useMemo(
    () => selectedDates.filter((d) => d.startsWith(visibleMonthPrefix)).length,
    [selectedDates, visibleMonthPrefix]
  );

  const toggleDate = (dateStr: string) => {
    if (workedDatesForEvent.has(dateStr)) return;
    setSelectedDates((prev) =>
      prev.includes(dateStr)
        ? prev.filter((d) => d !== dateStr)
        : [...prev, dateStr].sort()
    );
  };

  const handleChangeMonth = (offset: number) => {
    const next = new Date(viewYear, viewMonth + offset, 1, 12, 0, 0, 0);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const handleGoToday = () => {
    const d = parseIsoDateLocal(todayIso);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const handleSave = () => {
    if (!selectedEventId || !selectedEvent) return;
    const saved = setScheduledDatesForEvent(selectedEventId, selectedDates);
    if (saved.length === 0) {
      showToast(`Sin días agendados para "${selectedEvent.name}"`, 'info');
    } else {
      showToast(
        `${saved.length} ${saved.length === 1 ? 'día agendado' : 'días agendados'} para "${selectedEvent.name}"`
      );
    }
    onOpenChange(false);
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Agendar días por evento"
      description="Marca los días que trabajarás sin horario definido todavía. Puedes navegar entre meses."
      footer={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-border bg-surface-muted px-4 text-sm font-medium text-text-secondary transition-transform duration-150 hover:text-text active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!selectedEventId}
            onClick={handleSave}
            className="inline-flex min-h-[44px] min-w-[44px] flex-1 items-center justify-center gap-1.5 rounded-md bg-action px-4 text-sm font-semibold text-action-ink transition-transform duration-150 hover:bg-action-hover active:scale-[0.98] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <Check className="h-4 w-4" strokeWidth={2} />
            <span>
              Guardar agenda{' '}
              <span className="font-mono tabular-nums">
                ({selectedDates.length} {selectedDates.length === 1 ? 'día' : 'días'})
              </span>
            </span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {activeEvents.length === 0 ? (
          <div className="rounded-md border border-warning-line bg-warning-quiet p-3.5 text-xs text-text">
            <p className="font-medium text-amber-500">
              No tienes eventos activos todavía
            </p>
            <p className="mt-1 text-text-secondary">
              Crea primero un evento o trabajo en Ajustes para poder agendar sus días de trabajo.
            </p>
            {onGoToEvents && (
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onGoToEvents();
                }}
                className="mt-2.5 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md bg-action px-3.5 text-xs font-semibold text-action-ink transition-transform duration-150 hover:bg-action-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                Ir a Ajustes para crear evento
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Selector de evento */}
            <div>
              <label
                htmlFor="schedule-event-select"
                className="block text-sm font-medium text-text-secondary"
              >
                Evento
              </label>
              <select
                id="schedule-event-select"
                value={selectedEventId}
                onChange={(e) => handleEventChange(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-md border border-border bg-surface-muted px-3 text-base text-text focus:border-border-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                {activeEvents.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name} ({formatHourlyRate(ev.netRate)})
                  </option>
                ))}
              </select>
            </div>

            {/* Resumen del evento seleccionado */}
            {selectedEvent && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface-muted px-3.5 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-3 w-3 shrink-0 rounded-sm"
                    style={{ backgroundColor: CATEGORY_COLOR_HEX[selectedEvent.color] }}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-text">
                      {selectedEvent.name}
                    </div>
                    <div className="font-mono tabular-nums text-xs text-text-secondary">
                      {selectedDates.length}{' '}
                      {selectedDates.length === 1 ? 'día total' : 'días totales'} ·{' '}
                      {selectedInVisibleMonth} en este mes
                    </div>
                  </div>
                </div>
                {selectedDates.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedDates([])}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-text-secondary transition-transform duration-150 hover:text-red-500 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    Limpiar
                  </button>
                )}
              </div>
            )}

            {/* Navegador mensual */}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => handleChangeMonth(-1)}
                aria-label="Mes anterior en selector de agenda"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-border bg-surface-muted text-text-secondary transition-transform duration-150 hover:text-text active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={2} />
              </button>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-text">
                  {formatMonthYearEs(viewYear, viewMonth)}
                </span>
                <button
                  type="button"
                  onClick={handleGoToday}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-border bg-surface-muted px-2.5 text-xs font-medium text-text-secondary transition-transform duration-150 hover:text-text active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  Hoy
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleChangeMonth(1)}
                aria-label="Mes siguiente en selector de agenda"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-border bg-surface-muted text-text-secondary transition-transform duration-150 hover:text-text active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <ChevronRight className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>

            {/* Cuadrícula multi-día */}
            <div>
              <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-text-secondary">
                {WEEKDAYS_HEADER.map((d) => (
                  <div key={d} className="py-1">
                    {d}
                  </div>
                ))}
              </div>

              <div className="mt-1 grid grid-cols-7 gap-1">
                {calendarDays.map((cell, idx) => {
                  if (!cell) {
                    return <div key={`empty-${idx}`} className="min-h-[44px]" />;
                  }
                  const isWorked = workedDatesForEvent.has(cell.dateStr);
                  const isSelected = !isWorked && selectedDateSet.has(cell.dateStr);
                  const isToday = cell.dateStr === todayIso;

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      disabled={isWorked}
                      onClick={() => toggleDate(cell.dateStr)}
                      aria-label={
                        isWorked
                          ? `Fecha ${cell.dateStr}, turno ya registrado`
                          : `Agendar fecha ${cell.dateStr}`
                      }
                      aria-pressed={isSelected}
                      className={`font-mono tabular-nums flex min-h-[44px] min-w-[44px] flex-col items-center justify-center rounded-sm border text-sm font-medium transition-transform duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                        isWorked
                          ? 'cursor-not-allowed border-success-line/60 bg-success-quiet/40 text-emerald-500/80'
                          : isSelected
                            ? 'border-action bg-action font-semibold text-action-ink'
                            : 'border-border bg-surface-muted text-text hover:border-border-strong'
                      }`}
                    >
                      <span className={isToday ? 'underline underline-offset-2' : undefined}>
                        {cell.dayNum}
                      </span>
                      {isSelected && selectedEvent && (
                        <span
                          className="mt-0.5 h-1.5 w-1.5 rounded-sm"
                          style={{
                            backgroundColor: CATEGORY_COLOR_HEX[selectedEvent.color],
                          }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Leyenda compacta del selector */}
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-text-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm border border-action bg-action" />
                  <span>Agendado</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm border border-success-line bg-success-quiet" />
                  <span>Ya registrado</span>
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  );
};
