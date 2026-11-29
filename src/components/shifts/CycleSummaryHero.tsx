import React, { useState } from 'react';
import type { CycleAnalytics } from '../../domain/analytics';
import {
  formatCurrency,
  formatHourlyRate,
  formatMinutes,
  formatPercentage,
} from '../../domain/formatters';

export type GoalViewMode = 'net' | 'hours';

interface CycleSummaryHeroProps {
  analytics: CycleAnalytics;
  goalViewMode?: GoalViewMode;
  onChangeGoalViewMode?: (mode: GoalViewMode) => void;
}

export const CycleSummaryHero: React.FC<CycleSummaryHeroProps> = ({
  analytics,
  goalViewMode,
  onChangeGoalViewMode,
}) => {
  const [internalGoalView, setInternalGoalView] = useState<GoalViewMode>('net');
  const selectedGoalView = goalViewMode ?? internalGoalView;

  const handleSelectGoalView = (mode: GoalViewMode) => {
    if (onChangeGoalViewMode) {
      onChangeGoalViewMode(mode);
    } else {
      setInternalGoalView(mode);
    }
  };

  const hasEurosGoal = analytics.goalEurosTarget !== null;
  const hasHoursGoal = analytics.goalHoursTarget !== null;
  const hasAnyGoal = hasEurosGoal || hasHoursGoal;
  const hasBothGoals = hasEurosGoal && hasHoursGoal;

  const activeGoalView: GoalViewMode = hasBothGoals
    ? selectedGoalView
    : hasEurosGoal
      ? 'net'
      : 'hours';

  return (
    <section
      aria-label="Resumen del ciclo actual"
      className="rounded-lg border border-border bg-surface p-3.5"
    >
      <div>
        <div className="text-xs font-medium text-text-secondary">
          Ingresos netos estimados ({analytics.cycle.label})
        </div>
        <div className="font-mono tabular-nums mt-0.5 text-3xl font-semibold tracking-tight text-emerald-500">
          {formatCurrency(analytics.totalNetEarned)}
        </div>
        <div className="font-mono tabular-nums mt-1 flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-xs text-text-secondary">
          <strong className="text-text">
            {formatMinutes(analytics.totalBillableMinutes)}
          </strong>
          <span>·</span>
          <span>
            <strong className="text-text">{analytics.totalShifts}</strong>{' '}
            {analytics.totalShifts === 1 ? 'turno' : 'turnos'}
          </span>
          <span>·</span>
          <span className="truncate">
            Bruto{' '}
            <strong className="text-blue-500">
              {formatCurrency(analytics.totalGrossEarned)}
            </strong>
          </span>
        </div>
      </div>

      {/* Bloque compacto de metas del ciclo (edición centralizada en Ajustes > Ciclo y metas) */}
      {hasAnyGoal && (
        <div className="mt-3 space-y-2.5 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-2">
            <div
              className={`flex min-w-0 items-center gap-2 ${
                hasBothGoals ? '' : 'flex-1 justify-between'
              }`}
            >
              <span className="truncate text-xs font-semibold text-text">
                {hasBothGoals ? 'Metas del ciclo' : 'Meta del ciclo'}
              </span>
              <span
                className={`shrink-0 rounded-sm border px-2 py-0.5 text-xs font-medium ${
                  analytics.isCustomGoalOverride
                    ? 'border-info-line bg-info-quiet text-blue-500'
                    : 'border-border bg-surface-muted text-text-secondary'
                }`}
              >
                {analytics.isCustomGoalOverride ? 'Personalizada' : 'Meta base'}
              </span>
            </div>

            {hasBothGoals && (
              <div
                role="group"
                aria-label="Cambiar meta visible"
                className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-border bg-surface-muted p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={activeGoalView === 'net'}
                  aria-label="Ver meta neta en euros"
                  onClick={() => handleSelectGoalView('net')}
                  className={`font-mono inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-sm px-2.5 text-xs transition-transform duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                    activeGoalView === 'net'
                      ? 'bg-selected font-semibold text-text'
                      : 'font-medium text-text-secondary hover:text-text'
                  }`}
                >
                  €
                </button>
                <button
                  type="button"
                  aria-pressed={activeGoalView === 'hours'}
                  aria-label="Ver meta de horas"
                  onClick={() => handleSelectGoalView('hours')}
                  className={`font-mono inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-sm px-2.5 text-xs transition-transform duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                    activeGoalView === 'hours'
                      ? 'bg-selected font-semibold text-text'
                      : 'font-medium text-text-secondary hover:text-text'
                  }`}
                >
                  h
                </button>
              </div>
            )}
          </div>

          {activeGoalView === 'net' && analytics.goalEurosTarget !== null && (
            <div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="shrink-0 font-medium text-text-secondary">
                  Meta neta
                </span>
                <span className="font-mono tabular-nums truncate text-text">
                  {formatCurrency(analytics.totalNetEarned)} /{' '}
                  {formatCurrency(analytics.goalEurosTarget)} (
                  {formatPercentage(analytics.goalEurosProgressPct, 0)})
                </span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-sm bg-surface-muted">
                <div
                  className="h-full bg-emerald-500 transition-all duration-150"
                  style={{ width: `${analytics.goalEurosProgressPct}%` }}
                />
              </div>
              <div className="font-mono tabular-nums mt-1 truncate text-xs text-text-secondary">
                {analytics.remainingEuros <= 0 ? (
                  <span className="text-emerald-500">Meta neta superada</span>
                ) : analytics.effectiveHourlyNetRate > 0 ? (
                  <span>
                    Faltan{' '}
                    <strong className="text-text">
                      {formatCurrency(analytics.remainingEuros)}
                    </strong>{' '}
                    (~
                    <strong className="text-text">
                      {formatMinutes(analytics.remainingMinutesAtCurrentPace)}
                    </strong>{' '}
                    a {formatHourlyRate(analytics.effectiveHourlyNetRate)})
                  </span>
                ) : (
                  <span>
                    Faltan{' '}
                    <strong className="text-text">
                      {formatCurrency(analytics.remainingEuros)}
                    </strong>
                  </span>
                )}
              </div>
            </div>
          )}

          {activeGoalView === 'hours' && analytics.goalHoursTarget !== null && (
            <div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="shrink-0 font-medium text-text-secondary">
                  Meta de horas
                </span>
                <span className="font-mono tabular-nums truncate text-text">
                  {formatMinutes(analytics.totalBillableMinutes)} /{' '}
                  {analytics.goalHoursTarget}h (
                  {formatPercentage(analytics.goalHoursProgressPct, 0)})
                </span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-sm bg-surface-muted">
                <div
                  className="h-full bg-blue-500 transition-all duration-150"
                  style={{ width: `${analytics.goalHoursProgressPct}%` }}
                />
              </div>
              <div className="font-mono tabular-nums mt-1 truncate text-xs text-text-secondary">
                {analytics.remainingGoalMinutes <= 0 ? (
                  <span className="text-emerald-500">Meta de horas alcanzada</span>
                ) : (
                  <span>
                    Faltan{' '}
                    <strong className="text-text">
                      {formatMinutes(analytics.remainingGoalMinutes)}
                    </strong>{' '}
                    para la meta
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
