import React from 'react';
import { Calendar as CalendarIcon, Clock, Plus, Trash2 } from 'lucide-react';
import {
  formatCurrency,
  formatFullDateEs,
  formatMinutes,
  round2,
} from '../../domain/formatters';
import {
  CATEGORY_COLOR_HEX,
  type CategoryColor,
  type ShiftRecord,
} from '../../domain/types';
import { ShiftRow } from '../shifts/ShiftRow';
import { EmptyState } from '../ui/EmptyState';

export interface ResolvedScheduledShift {
  id: string;
  eventId: string;
  date: string;
  eventName: string;
  eventColor: CategoryColor;
}

export interface CalendarWorkedDayGroup {
  date: string;
  shifts: ShiftRecord[];
  scheduledShifts: ResolvedScheduledShift[];
  totalMinutes: number;
  totalNet: number;
}

interface DayShiftsPanelProps {
  monthLabel: string;
  selectedDate: string;
  todayIso: string;
  selectedDayShifts: ShiftRecord[];
  selectedDayScheduled: ResolvedScheduledShift[];
  workedDays: CalendarWorkedDayGroup[];
  workedDaysCount: number;
  monthScheduledCount: number;
  monthTotalMinutes: number;
  monthTotalNet: number;
  onAddShiftOnDate: (dateStr: string) => void;
  onEditShift: (shift: ShiftRecord) => void;
  onRepeatShift: (shift: ShiftRecord) => void;
  onCompleteScheduledShift: (eventId: string, dateStr: string) => void;
  onRemoveScheduledShift: (item: ResolvedScheduledShift) => void;
}

export const DayShiftsPanel: React.FC<DayShiftsPanelProps> = ({
  monthLabel,
  selectedDate,
  todayIso,
  selectedDayShifts,
  selectedDayScheduled,
  workedDays,
  workedDaysCount,
  monthScheduledCount,
  monthTotalMinutes,
  monthTotalNet,
  onAddShiftOnDate,
  onEditShift,
  onRepeatShift,
  onCompleteScheduledShift,
  onRemoveScheduledShift,
}) => {
  const selectedDayMinutes = selectedDayShifts.reduce(
    (acc, s) => acc + s.computed.billableMinutes,
    0
  );
  const selectedDayNet = round2(
    selectedDayShifts.reduce((acc, s) => acc + s.computed.totalNetAmount, 0)
  );

  const hasSelectedWorked = selectedDayShifts.length > 0;
  const hasSelectedScheduled = selectedDayScheduled.length > 0;

  return (
    <div className="space-y-4">
      {/* Barra rápida del día seleccionado */}
      <section
        aria-label={`Día seleccionado ${selectedDate}`}
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-strong bg-surface p-3.5"
      >
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-text-secondary">
            Día seleccionado
          </div>
          <h2 className="mt-0.5 text-sm font-semibold text-text">
            {formatFullDateEs(selectedDate)}
          </h2>
          <div className="font-mono tabular-nums mt-0.5 text-xs text-text-secondary">
            {!hasSelectedWorked && !hasSelectedScheduled ? (
              <span>Sin actividad registrada</span>
            ) : (
              <span>
                {hasSelectedWorked && (
                  <>
                    {selectedDayShifts.length}{' '}
                    {selectedDayShifts.length === 1 ? 'turno' : 'turnos'} ·{' '}
                    <strong className="text-text">
                      {formatMinutes(selectedDayMinutes)}
                    </strong>{' '}
                    ·{' '}
                    <strong className="text-emerald-500">
                      {formatCurrency(selectedDayNet)}
                    </strong>
                  </>
                )}
                {hasSelectedWorked && hasSelectedScheduled ? ' · ' : ''}
                {hasSelectedScheduled && (
                  <span className="font-sans text-text">
                    <span className="font-mono tabular-nums">
                      {selectedDayScheduled.length}
                    </span>{' '}
                    {selectedDayScheduled.length === 1
                      ? 'agendado sin horario'
                      : 'agendados sin horario'}
                  </span>
                )}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onAddShiftOnDate(selectedDate)}
          className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 rounded-md bg-action px-3.5 text-xs font-semibold text-action-ink transition-transform duration-150 hover:bg-action-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <Plus className="h-4 w-4" strokeWidth={2} />
          <span>Añadir turno en este día</span>
        </button>
      </section>

      {/* Listado completo de días trabajados y agendados del mes visible */}
      <section
        aria-label={`Agenda de ${monthLabel}`}
        className="space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <h3 className="text-sm font-semibold tracking-tight text-text">
            {monthScheduledCount > 0
              ? `Agenda de ${monthLabel}`
              : `Días trabajados en ${monthLabel}`}
          </h3>
          <div className="font-mono tabular-nums text-xs text-text-secondary">
            {workedDaysCount}{' '}
            {workedDaysCount === 1 ? 'día' : 'días'} ·{' '}
            <strong className="text-text">
              {formatMinutes(monthTotalMinutes)}
            </strong>{' '}
            ·{' '}
            <strong className="text-emerald-500">
              {formatCurrency(monthTotalNet)}
            </strong>
            {monthScheduledCount > 0 && (
              <>
                {' '}
                ·{' '}
                <span className="text-text">
                  {monthScheduledCount}{' '}
                  {monthScheduledCount === 1 ? 'agendado' : 'agendados'}
                </span>
              </>
            )}
          </div>
        </div>

        {workedDays.length === 0 ? (
          <EmptyState
            icon={CalendarIcon}
            title={`Sin turnos en ${monthLabel}`}
            description="Pulsa cualquier día en la cuadrícula para registrar un turno o usa Agendar días."
            actionLabel="Añadir turno en este día"
            onAction={() => onAddShiftOnDate(selectedDate)}
          />
        ) : (
          <div className="space-y-3">
            {workedDays.map((day) => {
              const isSelected = day.date === selectedDate;
              const isPastScheduledDate = day.date < todayIso;
              return (
                <article
                  key={day.date}
                  data-calendar-day={day.date}
                  data-selected={isSelected ? 'true' : 'false'}
                  className={`overflow-hidden rounded-lg border bg-surface ${
                    isSelected
                      ? 'border-action ring-1 ring-focus'
                      : day.shifts.length === 0 && day.scheduledShifts.length > 0
                        ? 'border-dashed border-border-strong'
                        : 'border-border'
                  }`}
                >
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 border-b border-border px-3.5 py-2 ${
                      isSelected ? 'bg-selected' : 'bg-surface-muted'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-text">
                        {formatFullDateEs(day.date)}
                      </span>
                      {isSelected && (
                        <span className="rounded-sm border border-border-strong bg-surface px-1.5 py-0.5 text-xs font-medium text-text">
                          Seleccionado
                        </span>
                      )}
                    </div>
                    {day.shifts.length > 1 && (
                      <span className="font-mono tabular-nums text-xs text-text-secondary">
                        {formatMinutes(day.totalMinutes)} ·{' '}
                        <strong className="text-emerald-500">
                          {formatCurrency(day.totalNet)}
                        </strong>
                      </span>
                    )}
                  </div>

                  <div className="divide-y divide-border">
                    {day.shifts.map((shift) => (
                      <ShiftRow
                        key={shift.id}
                        shift={shift}
                        onEdit={onEditShift}
                        onRepeat={onRepeatShift}
                      />
                    ))}

                    {day.scheduledShifts.map((item) => (
                      <div
                        key={item.id}
                        data-scheduled-shift={item.id}
                        className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-sm border-2"
                              style={{
                                borderColor: CATEGORY_COLOR_HEX[item.eventColor],
                              }}
                            />
                            <span className="truncate text-sm font-medium text-text">
                              {item.eventName}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center rounded-sm border px-1.5 py-0.5 text-xs font-medium ${
                                isPastScheduledDate
                                  ? 'border-warning-line bg-warning-quiet text-amber-500'
                                  : 'border-border-strong bg-surface-muted text-text-secondary'
                              }`}
                            >
                              {isPastScheduledDate
                                ? 'Horario pendiente'
                                : 'Agendado · Sin horario'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onCompleteScheduledShift(item.eventId, item.date)
                            }
                            aria-label={`Registrar horario de ${item.eventName} el ${item.date}`}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 rounded-md border border-border-strong bg-surface-muted px-3 text-xs font-medium text-text transition-transform duration-150 hover:bg-selected active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                          >
                            <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                            <span>Registrar horario</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveScheduledShift(item)}
                            aria-label={`Quitar día agendado de ${item.eventName} el ${item.date}`}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-border bg-surface-muted text-text-secondary transition-transform duration-150 hover:border-danger-line hover:text-red-500 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
