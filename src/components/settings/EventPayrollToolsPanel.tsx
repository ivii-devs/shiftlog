import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, RefreshCw, Trash2 } from 'lucide-react';
import {
  buildRecalculatedShiftEconomicUpdate,
  computeEventCyclePayrollSummary,
  previewBatchRecalculateCycleShifts,
  type EventEconomicConfig,
} from '../../domain/calculations';
import {
  getCycleByAnchor,
  getCycleForDate,
  getCycleGoalKey,
  parseYearMonthKey,
} from '../../domain/cycles';
import {
  formatCurrency,
  formatHourlyRate,
  formatMinutes,
  formatPercentage,
  formatSignedCurrency,
  round2,
} from '../../domain/formatters';
import type { CycleWindow } from '../../domain/types';
import { useShiftStore } from '../../store/useShiftStore';

interface EventPayrollToolsPanelProps {
  eventId: string;
  currentEconomicConfig: EventEconomicConfig | null;
  economicValidationError: string | null;
  onApplyDeducedWithholding: (pct: number, fallbackGrossRate?: number) => void;
  onConfirmBatchRecalculate: (cycle: CycleWindow) => number;
}

interface CycleOptionEntry {
  cycleKey: string;
  cycle: CycleWindow;
  shiftsCount: number;
  billableMinutes: number;
  estimatedNet: number;
  estimatedGross: number;
  hasPayrollRecord: boolean;
}

export const EventPayrollToolsPanel: React.FC<EventPayrollToolsPanelProps> = ({
  eventId,
  currentEconomicConfig,
  economicValidationError,
  onApplyDeducedWithholding,
  onConfirmBatchRecalculate,
}) => {
  const shifts = useShiftStore((s) => s.shifts);
  const cyclePayrolls = useShiftStore((s) => s.cyclePayrolls);
  const settings = useShiftStore((s) => s.settings);
  const activeCycleAnchor = useShiftStore((s) => s.activeCycleAnchor);
  const setCyclePayroll = useShiftStore((s) => s.setCyclePayroll);
  const removeCyclePayroll = useShiftStore((s) => s.removeCyclePayroll);
  const showToast = useShiftStore((s) => s.showToast);

  const [expanded, setExpanded] = useState(false);

  const activeCycleKey = useMemo(() => {
    const active = getCycleByAnchor(
      activeCycleAnchor.year,
      activeCycleAnchor.month,
      settings.cycleStartDay
    );
    return getCycleGoalKey(active);
  }, [activeCycleAnchor.year, activeCycleAnchor.month, settings.cycleStartDay]);

  const cycleOptions = useMemo<CycleOptionEntry[]>(() => {
    const byKey = new Map<string, CycleOptionEntry>();

    for (const shift of shifts) {
      if (shift.eventId !== eventId) continue;
      const cycle = getCycleForDate(shift.date, settings.cycleStartDay);
      const cycleKey = getCycleGoalKey(cycle);
      const existing = byKey.get(cycleKey);
      if (existing) {
        existing.shiftsCount += 1;
        existing.billableMinutes += shift.computed.billableMinutes;
        existing.estimatedNet = round2(
          existing.estimatedNet + shift.computed.totalNetAmount
        );
        existing.estimatedGross = round2(
          existing.estimatedGross + shift.computed.totalGrossAmount
        );
      } else {
        byKey.set(cycleKey, {
          cycleKey,
          cycle,
          shiftsCount: 1,
          billableMinutes: shift.computed.billableMinutes,
          estimatedNet: shift.computed.totalNetAmount,
          estimatedGross: shift.computed.totalGrossAmount,
          hasPayrollRecord: false,
        });
      }
    }

    for (const record of cyclePayrolls) {
      if (record.eventId !== eventId) continue;
      const existing = byKey.get(record.cycleKey);
      if (existing) {
        existing.hasPayrollRecord = true;
      } else {
        const parsed = parseYearMonthKey(record.cycleKey);
        if (!parsed) continue;
        const cycle = getCycleByAnchor(
          parsed.year,
          parsed.month,
          settings.cycleStartDay
        );
        byKey.set(record.cycleKey, {
          cycleKey: record.cycleKey,
          cycle,
          shiftsCount: 0,
          billableMinutes: 0,
          estimatedNet: 0,
          estimatedGross: 0,
          hasPayrollRecord: true,
        });
      }
    }

    return Array.from(byKey.values()).sort((a, b) =>
      b.cycleKey.localeCompare(a.cycleKey)
    );
  }, [shifts, cyclePayrolls, eventId, settings.cycleStartDay]);

  const [selectedCycleKey, setSelectedCycleKey] = useState<string>('');

  useEffect(() => {
    if (cycleOptions.length === 0) {
      setSelectedCycleKey('');
      return;
    }
    const stillValid = cycleOptions.some((c) => c.cycleKey === selectedCycleKey);
    if (stillValid) return;

    const hasActive = cycleOptions.find((c) => c.cycleKey === activeCycleKey);
    setSelectedCycleKey(hasActive ? hasActive.cycleKey : cycleOptions[0].cycleKey);
  }, [cycleOptions, activeCycleKey, selectedCycleKey]);

  const selectedOption = useMemo(
    () => cycleOptions.find((c) => c.cycleKey === selectedCycleKey) ?? null,
    [cycleOptions, selectedCycleKey]
  );

  const savedPayroll = useMemo(
    () =>
      cyclePayrolls.find(
        (cp) => cp.eventId === eventId && cp.cycleKey === selectedCycleKey
      ) ?? null,
    [cyclePayrolls, eventId, selectedCycleKey]
  );

  const [realNetInput, setRealNetInput] = useState('');
  const [payrollError, setPayrollError] = useState<string | null>(null);

  useEffect(() => {
    setPayrollError(null);
    setRealNetInput(
      savedPayroll !== null ? String(savedPayroll.realNetAmount) : ''
    );
  }, [savedPayroll, selectedCycleKey]);

  const recalcPreview = useMemo(() => {
    if (!selectedOption || !currentEconomicConfig) return null;
    return previewBatchRecalculateCycleShifts(
      shifts,
      eventId,
      selectedOption.cycle,
      currentEconomicConfig
    );
  }, [shifts, eventId, selectedOption, currentEconomicConfig]);

  const hasEconomicSnapshotChange = useMemo(() => {
    if (!selectedOption || !currentEconomicConfig) return false;
    return shifts.some((s) => {
      if (
        s.eventId !== eventId ||
        s.date < selectedOption.cycle.startDate ||
        s.date > selectedOption.cycle.endDate
      ) {
        return false;
      }
      const next = buildRecalculatedShiftEconomicUpdate(s, currentEconomicConfig);
      return (
        next.snapshot.netRateSnap !== s.snapshot.netRateSnap ||
        next.snapshot.grossRateSnap !== s.snapshot.grossRateSnap ||
        next.snapshot.withholdingPctSnap !== s.snapshot.withholdingPctSnap ||
        next.snapshot.multiplierSnap !== s.snapshot.multiplierSnap
      );
    });
  }, [shifts, eventId, selectedOption, currentEconomicConfig]);

  const parsedRealNet = useMemo(() => {
    const trimmed = realNetInput.trim();
    if (!trimmed) return null;
    const val = Number(trimmed.replace(',', '.'));
    if (!Number.isFinite(val) || val < 0) return null;
    return round2(val);
  }, [realNetInput]);

  const payrollSummary = useMemo(() => {
    if (!selectedOption || parsedRealNet === null) return null;
    return computeEventCyclePayrollSummary({
      estimatedNet: selectedOption.estimatedNet,
      estimatedGross: selectedOption.estimatedGross,
      billableMinutes: selectedOption.billableMinutes,
      realNetAmount: parsedRealNet,
    });
  }, [selectedOption, parsedRealNet]);

  const handleSavePayroll = () => {
    if (!selectedOption) return;
    if (parsedRealNet === null) {
      setPayrollError('Introduce un importe real válido mayor o igual que 0 €.');
      return;
    }
    setPayrollError(null);
    setCyclePayroll(eventId, selectedOption.cycleKey, parsedRealNet);
    showToast(`Cobro real de ${selectedOption.cycle.label} guardado`);
  };

  const handleRemovePayroll = () => {
    if (!selectedOption) return;
    removeCyclePayroll(eventId, selectedOption.cycleKey);
    setRealNetInput('');
    setPayrollError(null);
    showToast('Registro de cobro real eliminado', 'info');
  };

  const handleApplyDeducedPct = () => {
    if (!selectedOption || !payrollSummary || payrollSummary.deducedWithholdingPct === null) {
      return;
    }
    const fallbackGrossRate =
      selectedOption.billableMinutes > 0 && selectedOption.estimatedGross > 0
        ? round2(
            selectedOption.estimatedGross / (selectedOption.billableMinutes / 60)
          )
        : undefined;
    onApplyDeducedWithholding(
      payrollSummary.deducedWithholdingPct,
      fallbackGrossRate
    );
    showToast(
      `Retención del ${formatPercentage(payrollSummary.deducedWithholdingPct, 2)} aplicada en el formulario`,
      'info'
    );
  };

  const handleBatchRecalculate = () => {
    if (!selectedOption || economicValidationError) return;
    onConfirmBatchRecalculate(selectedOption.cycle);
  };

  return (
    <div className="border-t border-border pt-4">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls="event-payroll-tools-content"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-md border border-border bg-surface-muted px-3.5 py-2.5 text-left transition-transform duration-150 hover:bg-selected active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <div className="min-w-0">
          <div className="text-sm font-medium text-text">
            Nómina y ajustes de ciclo
          </div>
          <div className="text-xs text-text-secondary">
            Recalcular turnos de un ciclo o anotar el cobro real
          </div>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-text-secondary transition-transform duration-150 ${
            expanded ? 'rotate-180' : ''
          }`}
          strokeWidth={1.75}
        />
      </button>

      {expanded && (
        <div
          id="event-payroll-tools-content"
          className="mt-3 space-y-4 rounded-md border border-border bg-surface-muted p-3.5"
        >
          {cycleOptions.length === 0 ? (
            <p className="text-xs text-text-secondary">
              Aún no hay turnos registrados para este evento. Cuando registres turnos en un ciclo podrás recalcular sus tarifas o anotar el cobro real de nómina.
            </p>
          ) : (
            <>
              {/* Selector de ciclo compartido */}
              <div>
                <label
                  htmlFor="ev-payroll-cycle"
                  className="block text-xs font-medium text-text-secondary"
                >
                  Ciclo a revisar
                </label>
                <select
                  id="ev-payroll-cycle"
                  value={selectedCycleKey}
                  onChange={(e) => setSelectedCycleKey(e.target.value)}
                  className="font-mono tabular-nums mt-1.5 min-h-[44px] w-full rounded-md border border-border bg-surface px-3 text-base text-text focus:border-border-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  {cycleOptions.map((opt) => (
                    <option key={opt.cycleKey} value={opt.cycleKey}>
                      {opt.cycle.label} ({opt.shiftsCount}{' '}
                      {opt.shiftsCount === 1 ? 'turno' : 'turnos'} ·{' '}
                      {formatMinutes(opt.billableMinutes)})
                    </option>
                  ))}
                </select>
              </div>

              {/* Bloque 1: Recálculo en lote por ciclo */}
              {selectedOption && (
                <div className="space-y-2.5 border-t border-border pt-3.5">
                  <div>
                    <div className="text-sm font-medium text-text">
                      Recalcular turnos de este ciclo
                    </div>
                    <p className="mt-0.5 text-xs text-text-secondary">
                      Aplica las tarifas y multiplicadores actuales del formulario solo a este ciclo, conservando horarios, descansos, redondeo, pluses y notas.
                    </p>
                  </div>

                  {economicValidationError ? (
                    <div
                      role="alert"
                      className="rounded-md border border-danger-line bg-danger-quiet px-3 py-2 text-xs text-red-500"
                    >
                      {economicValidationError}
                    </div>
                  ) : recalcPreview && recalcPreview.affectedCount > 0 ? (
                    <div className="rounded-md border border-border bg-surface px-3 py-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-text-secondary">
                          Turnos afectados:{' '}
                          <strong className="font-mono tabular-nums text-text">
                            {recalcPreview.affectedCount}
                          </strong>
                        </span>
                        <span
                          className={`font-mono tabular-nums font-medium ${
                            recalcPreview.netDiff > 0
                              ? 'text-emerald-500'
                              : recalcPreview.netDiff < 0
                                ? 'text-red-500'
                                : 'text-text-secondary'
                          }`}
                        >
                          {formatSignedCurrency(recalcPreview.netDiff)}
                        </span>
                      </div>

                      <div className="font-mono tabular-nums mt-1.5 flex flex-wrap items-center justify-between gap-2 text-text">
                        <span>
                          Neto: {formatCurrency(recalcPreview.beforeNet)} →{' '}
                          <strong className="text-emerald-500">
                            {formatCurrency(recalcPreview.afterNet)}
                          </strong>
                        </span>
                        {recalcPreview.beforeGross !== recalcPreview.afterGross && (
                          <span className="text-blue-500">
                            Bruto: {formatCurrency(recalcPreview.beforeGross)} →{' '}
                            {formatCurrency(recalcPreview.afterGross)}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-text-secondary">
                      No hay turnos de este evento en el ciclo seleccionado.
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={
                      Boolean(economicValidationError) ||
                      !recalcPreview ||
                      recalcPreview.affectedCount === 0 ||
                      !hasEconomicSnapshotChange
                    }
                    onClick={handleBatchRecalculate}
                    className="inline-flex min-h-[44px] min-w-[44px] w-full items-center justify-center gap-2 rounded-md border border-border-strong bg-surface px-3.5 text-sm font-medium text-text transition-transform duration-150 hover:bg-selected active:scale-[0.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    <RefreshCw className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>
                      {recalcPreview && recalcPreview.affectedCount > 0
                        ? hasEconomicSnapshotChange
                          ? `Recalcular ${recalcPreview.affectedCount} ${
                              recalcPreview.affectedCount === 1 ? 'turno' : 'turnos'
                            } del ciclo`
                          : 'Los turnos ya usan esta tarifa'
                        : 'Sin turnos para recalcular'}
                    </span>
                  </button>
                </div>
              )}

              {/* Bloque 2: Cierre real de nómina (referencia informativa) */}
              {selectedOption && (
                <div className="space-y-2.5 border-t border-border pt-3.5">
                  <div>
                    <div className="text-sm font-medium text-text">
                      Cobro real de nómina (informativo)
                    </div>
                    <p className="mt-0.5 text-xs text-text-secondary">
                      Anota cuánto cobraste realmente en este ciclo para comprobar desviaciones. No modifica los totales estimados, metas ni gráficos.
                    </p>
                  </div>

                  {payrollError && (
                    <div
                      role="alert"
                      className="rounded-md border border-danger-line bg-danger-quiet px-3 py-2 text-xs text-red-500"
                    >
                      {payrollError}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="ev-payroll-real-net"
                      className="block text-xs font-medium text-text-secondary"
                    >
                      Importe neto real cobrado (€)
                    </label>
                    <input
                      id="ev-payroll-real-net"
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Ej. 490.72"
                      value={realNetInput}
                      onChange={(e) => {
                        setRealNetInput(e.target.value);
                        setPayrollError(null);
                      }}
                      className="font-mono tabular-nums mt-1 min-h-[44px] w-full rounded-md border border-border bg-surface px-3 text-base text-text placeholder:text-text-muted focus:border-border-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    />
                  </div>

                  {payrollSummary && (
                    <div className="space-y-2 rounded-md border border-border bg-surface px-3 py-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-text-secondary">
                          Estimado:{' '}
                          <span className="font-mono tabular-nums text-text">
                            {formatCurrency(payrollSummary.estimatedNet)}
                          </span>
                        </span>
                        <span className="text-text-secondary">
                          Desviación:{' '}
                          <strong
                            className={`font-mono tabular-nums ${
                              payrollSummary.deviation > 0
                                ? 'text-emerald-500'
                                : payrollSummary.deviation < 0
                                  ? 'text-red-500'
                                  : 'text-text'
                            }`}
                          >
                            {formatSignedCurrency(payrollSummary.deviation)}
                          </strong>
                        </span>
                      </div>

                      {(payrollSummary.deducedWithholdingPct !== null ||
                        payrollSummary.realHourlyNetRate !== null) && (
                        <div className="font-mono tabular-nums flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-text-secondary">
                          {payrollSummary.realHourlyNetRate !== null && (
                            <span>
                              Tarifa real:{' '}
                              <strong className="text-text">
                                {formatHourlyRate(payrollSummary.realHourlyNetRate)}
                              </strong>
                            </span>
                          )}
                          {payrollSummary.deducedWithholdingPct !== null && (
                            <span>
                              Retención real deducida:{' '}
                              <strong className="text-amber-500">
                                {formatPercentage(
                                  payrollSummary.deducedWithholdingPct,
                                  2
                                )}
                              </strong>
                            </span>
                          )}
                        </div>
                      )}

                      {payrollSummary.deducedWithholdingPct !== null && (
                        <button
                          type="button"
                          onClick={handleApplyDeducedPct}
                          className="inline-flex min-h-[44px] min-w-[44px] w-full items-center justify-center rounded-md border border-info-line bg-info-quiet px-3 text-xs font-medium text-blue-500 transition-transform duration-150 hover:text-text active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                        >
                          Usar{' '}
                          {formatPercentage(payrollSummary.deducedWithholdingPct, 2)}{' '}
                          en este evento
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={parsedRealNet === null}
                      onClick={handleSavePayroll}
                      className="inline-flex min-h-[44px] min-w-[44px] flex-1 items-center justify-center rounded-md border border-border-strong bg-surface px-3.5 text-sm font-medium text-text transition-transform duration-150 hover:bg-selected active:scale-[0.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      {savedPayroll ? 'Actualizar cobro real' : 'Guardar cobro real'}
                    </button>

                    {savedPayroll && (
                      <button
                        type="button"
                        onClick={handleRemovePayroll}
                        aria-label="Quitar cobro real del ciclo"
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-text-secondary transition-transform duration-150 hover:border-danger-line hover:text-red-500 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Quitar</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
