import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../../App';
import { PredictionsView } from '../../components/stats/PredictionsView';
import { computeCycleAnalytics } from '../analytics';
import { getCycleForDate } from '../cycles';
import type { WorkEvent } from '../types';
import { useShiftStore } from '../../store/useShiftStore';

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

describe('App UI integration', () => {
  beforeEach(() => {
    useShiftStore.getState().resetStoreForTests({ events: TEST_EVENTS });
  });

  it('starts without mock events and guides user from ShiftFormSheet to Ajustes when empty', async () => {
    const user = userEvent.setup();
    useShiftStore.getState().resetStoreForTests();

    render(<App />);
    expect(useShiftStore.getState().events).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Registrar turno' }));
    expect(
      await screen.findByText(/No tienes eventos activos todavía/i)
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /Ir a Ajustes para crear evento/i })
    );
    expect(
      screen.getByText('Eventos y categorías de trabajo')
    ).toBeInTheDocument();
  });

  it('renders compact summary without Edit goal CTA, avoids duplicated totals on 1-shift days, and uses 3 icon-only row actions', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(
      screen.getByText('Aún no hay turnos en este ciclo')
    ).toBeInTheDocument();

    // Tap 1-touch quick template (08:00 - 16:30, 30m break = 8h * 12.50 = 100,00 €)
    await user.click(
      screen.getByRole('button', { name: /Eventos y catering · Mañana/i })
    );

    const summarySection = screen.getByRole('region', {
      name: /Resumen del ciclo actual/i,
    });
    expect(within(summarySection).getAllByText('100,00 €').length).toBeGreaterThan(0);
    expect(within(summarySection).getByText(/500,00 €/i)).toBeInTheDocument();
    expect(within(summarySection).getByText('Meta base')).toBeInTheDocument();

    // No duplicate "Registrar turno", no "Editar meta", no "Cobrado / Pendiente"
    expect(
      within(summarySection).queryByRole('button', { name: /Registrar turno/i })
    ).not.toBeInTheDocument();
    expect(
      within(summarySection).queryByRole('button', { name: /Editar meta/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Cobrado/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Pendiente/i)).not.toBeInTheDocument();

    // Single shift on today -> 3 icon-only actions (Repetir, Editar, Eliminar) and no Clonar hoy / Duplicar
    const shiftListSection = screen.getByRole('region', {
      name: /Listado de turnos del ciclo/i,
    });
    expect(
      within(shiftListSection).getAllByText('100,00 €')
    ).toHaveLength(1);
    expect(
      within(shiftListSection).queryByRole('button', { name: /Clonar hoy/i })
    ).not.toBeInTheDocument();
    expect(
      within(shiftListSection).queryByRole('button', { name: /Duplicar/i })
    ).not.toBeInTheDocument();
    expect(
      within(shiftListSection).getByRole('button', { name: 'Repetir turno' })
    ).toBeInTheDocument();
    expect(
      within(shiftListSection).getByRole('button', { name: 'Editar turno' })
    ).toBeInTheDocument();
    expect(
      within(shiftListSection).getByRole('button', { name: 'Eliminar turno' })
    ).toBeInTheDocument();

    // Open RepeatShiftSheet, click "Marcar hoy", confirm repeat -> now 2 shifts on same day show daily subtotal
    await user.click(
      within(shiftListSection).getByRole('button', { name: 'Repetir turno' })
    );
    await user.click(await screen.findByRole('button', { name: 'Marcar hoy' }));
    await user.click(screen.getByRole('button', { name: /Repetir en 1 día/i }));

    expect(within(summarySection).getAllByText('200,00 €').length).toBeGreaterThan(0);
    // Date group header now shows daily subtotal 200,00 € because 2 shifts exist on that day
    expect(within(shiftListSection).getByText('200,00 €')).toBeInTheDocument();

    // Header navigation to previous cycle shows secondary bar "Volver al mes actual"
    await user.click(screen.getByRole('button', { name: 'Ciclo anterior' }));
    const returnBtn = screen.getByRole('button', { name: 'Volver al mes actual' });
    expect(returnBtn).toBeInTheDocument();
    await user.click(returnBtn);
    expect(
      screen.queryByRole('button', { name: 'Volver al mes actual' })
    ).not.toBeInTheDocument();
  });

  it('toggles between net euros and hours goals via compact switch and hides switch when only one goal is configured', async () => {
    const user = userEvent.setup();
    render(<App />);

    const summarySection = screen.getByRole('region', {
      name: /Resumen del ciclo actual/i,
    });

    // Both goals active by default (600 € and 45h): shows net goal only and compact switch
    expect(within(summarySection).getByText('Meta neta')).toBeInTheDocument();
    expect(within(summarySection).queryByText('Meta de horas')).not.toBeInTheDocument();

    const netToggle = within(summarySection).getByRole('button', {
      name: 'Ver meta neta en euros',
    });
    const hoursToggle = within(summarySection).getByRole('button', {
      name: 'Ver meta de horas',
    });
    expect(netToggle).toHaveAttribute('aria-pressed', 'true');
    expect(hoursToggle).toHaveAttribute('aria-pressed', 'false');

    // Switch to hours goal
    await user.click(hoursToggle);
    expect(within(summarySection).getByText('Meta de horas')).toBeInTheDocument();
    expect(within(summarySection).queryByText('Meta neta')).not.toBeInTheDocument();
    expect(hoursToggle).toHaveAttribute('aria-pressed', 'true');

    // Persists across tab switches
    await user.click(screen.getByRole('button', { name: 'Calendario' }));
    await user.click(screen.getByRole('button', { name: 'Turnos' }));
    const summaryAfterNav = screen.getByRole('region', {
      name: /Resumen del ciclo actual/i,
    });
    expect(within(summaryAfterNav).getByText('Meta de horas')).toBeInTheDocument();
    expect(within(summaryAfterNav).queryByText('Meta neta')).not.toBeInTheDocument();

    // When only one goal is active, compact switch disappears and single goal renders directly
    act(() => {
      useShiftStore.getState().updateSettings({
        monthlyGoalNetEuros: 700,
        monthlyGoalHours: null,
      });
    });
    expect(within(summaryAfterNav).getByText('Meta neta')).toBeInTheDocument();
    expect(
      within(summaryAfterNav).queryByRole('group', { name: 'Cambiar meta visible' })
    ).not.toBeInTheDocument();
  });

  it('shows selected day quick bar and full descending list of worked days in Calendario', async () => {
    const user = userEvent.setup();
    useShiftStore.getState().setCycleForDate('2026-11-15');
    useShiftStore.getState().addShift({
      eventId: 'ev-test-1',
      date: '2026-11-05',
      startTime: '08:00',
      endTime: '16:00',
      breakMinutes: 0,
      note: 'Turno inicial',
    });
    useShiftStore.getState().addShift({
      eventId: 'ev-test-2',
      date: '2026-11-20',
      startTime: '10:00',
      endTime: '18:00',
      breakMinutes: 0,
      note: 'Turno reciente',
    });

    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Calendario' }));

    expect(
      screen.getByRole('button', { name: /Añadir turno en este día/i })
    ).toBeInTheDocument();

    const dayCards = document.querySelectorAll('[data-calendar-day]');
    expect(dayCards).toHaveLength(2);
    expect(dayCards[0].getAttribute('data-calendar-day')).toBe('2026-11-20');
    expect(dayCards[1].getAttribute('data-calendar-day')).toBe('2026-11-05');

    const day20Btn = screen.getByRole('button', { name: /Día 20,/i });
    await user.click(day20Btn);
    expect(dayCards[0].getAttribute('data-selected')).toBe('true');
    expect(dayCards[1].getAttribute('data-selected')).toBe('false');

    const day12Btn = screen.getByRole('button', { name: /Día 12,/i });
    await user.click(day12Btn);
    expect(screen.getByText('Sin actividad registrada')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-calendar-day]')).toHaveLength(2);
  });

  it('organizes Estadísticas into 3 sub-views with daily/weekly chart and interactive simulator', async () => {
    const user = userEvent.setup();
    useShiftStore.getState().addShiftFromTemplate('ev-test-1', 'tpl-test-1');

    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Estadísticas' }));

    expect(
      screen.queryByRole('button', { name: /Exportar Excel \(\.csv\)/i })
    ).not.toBeInTheDocument();

    expect(screen.getByText('Días trabajados / libres')).toBeInTheDocument();
    expect(screen.getByText('Tarifa media neta real')).toBeInTheDocument();
    expect(screen.getByText('Comparativa Bruto vs. Neto')).toBeInTheDocument();

    const byDaysBtn = screen.getByRole('button', { name: 'Por días' });
    await user.click(byDaysBtn);
    expect(byDaysBtn).toHaveAttribute('aria-pressed', 'true');

    const hoursBtn = screen.getByRole('button', { name: 'Horas' });
    await user.click(hoursBtn);
    expect(hoursBtn).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('tab', { name: 'Predicciones' }));
    expect(screen.getByText('Devengado hasta hoy')).toBeInTheDocument();
    expect(screen.getByText('Cierre estimado del ciclo')).toBeInTheDocument();
    expect(screen.getByText('Simulador rápido')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Turnos extra' }));
    const qtyInput = screen.getByLabelText(/Número de turnos extra/i);
    await user.clear(qtyInput);
    await user.type(qtyInput, '2');

    const hoursPerShiftInput = screen.getByLabelText(/Horas por turno/i);
    await user.clear(hoursPerShiftInput);
    await user.type(hoursPerShiftInput, '5');

    const rateSourceSelect = screen.getByLabelText(/Tarifa de referencia/i);
    await user.selectOptions(rateSourceSelect, 'ev-test-2');
    const rateTypeSelect = screen.getByLabelText(/Tipo de jornada/i);
    await user.selectOptions(rateTypeSelect, 'holiday');

    const simSection = screen.getByRole('region', {
      name: /Simulador rápido de horas o turnos extra/i,
    });
    expect(within(simSection).getByText(/\+210,00 €/i)).toBeInTheDocument();
    expect(within(simSection).getByText('310,00 €')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Historial' }));
    expect(
      screen.getByText('Evolución intermensual (últimos 6 ciclos)')
    ).toBeInTheDocument();
  });

  it('shows 0,00 €/h real rate on an empty cycle and accurate last-day-of-cycle messaging in Predicciones', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    await user.click(screen.getByRole('button', { name: 'Estadísticas' }));

    const activitySection = screen.getByRole('region', {
      name: /Actividad y ritmos del mes actual/i,
    });
    expect(within(activitySection).getByText('0,00 €/h')).toBeInTheDocument();
    expect(within(activitySection).getByText('0 turnos registrados')).toBeInTheDocument();
    unmount();

    const state = useShiftStore.getState();
    const lastDayAnalytics = computeCycleAnalytics({
      cycle: getCycleForDate('2026-11-30', 1),
      allShifts: [],
      events: state.events,
      settings: state.settings,
      referenceDate: '2026-11-30',
    });
    render(<PredictionsView analytics={lastDayAnalytics} events={state.events} />);
    expect(screen.getByText('Ciclo en curso')).toBeInTheDocument();
    expect(screen.getAllByText(/Hoy es el último día del ciclo/i)).toHaveLength(2);
    expect(screen.queryByText(/Este ciclo ya ha finalizado/i)).not.toBeInTheDocument();
  });

  it('organizes Ajustes into 3 sub-views, deletes archived events with confirmation, manages per-month goals, and imports legacy JSON', async () => {
    const user = userEvent.setup();
    useShiftStore.getState().addShiftFromTemplate('ev-test-1', 'tpl-test-1');

    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Ajustes' }));

    // Archive and then delete archived event with 2-step confirmation
    expect(screen.getByText('Eventos y categorías de trabajo')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: /Archivar Logística y montaje/i })
    );
    expect(
      useShiftStore.getState().events.find((e) => e.id === 'ev-test-2')?.archived
    ).toBe(true);

    await user.click(screen.getByRole('button', { name: /Archivados \(1\)/i }));
    await user.click(
      screen.getByRole('button', { name: /Eliminar Logística y montaje/i })
    );
    await user.click(
      screen.getByRole('button', { name: /Confirmar borrado de Logística y montaje/i })
    );
    expect(
      useShiftStore.getState().events.find((e) => e.id === 'ev-test-2')
    ).toBeUndefined();

    // Sub-view 2: Ciclo y metas
    await user.click(screen.getByRole('tab', { name: 'Ciclo y metas' }));
    const cycleSelect = screen.getByLabelText(/Día de inicio del ciclo mensual/i);
    await user.selectOptions(cycleSelect, '25');
    expect(useShiftStore.getState().settings.cycleStartDay).toBe(25);

    const monthEuros = screen.getByLabelText(/Meta neta de /i);
    await user.clear(monthEuros);
    await user.type(monthEuros, '850');
    await user.click(screen.getByRole('button', { name: /Guardar meta del mes/i }));
    expect(
      screen.getByText(/Meses con meta personalizada \(1\)/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/850,00 €/i)).toBeInTheDocument();

    // Sub-view 3: Informes y datos
    await user.click(screen.getByRole('tab', { name: 'Informes y datos' }));
    expect(
      screen.getByRole('button', { name: /Exportar Excel \(\.csv\)/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Copiar resumen al portapapeles/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText(/Filtrar informe por estado de cobro/i)
    ).not.toBeInTheDocument();

    const fileInput = screen.getByLabelText(
      /Seleccionar archivo JSON de copia de seguridad/i
    );
    const badFile = new File(['{"version": 99}'], 'bad.json', {
      type: 'application/json',
    });
    await user.upload(fileInput, badFile);
    expect(
      await screen.findByText(/Importación bloqueada por formato inválido/i)
    ).toBeInTheDocument();

    const currentState = useShiftStore.getState();
    const legacyShift = {
      ...currentState.shifts[0],
      id: 'sh-legacy-import',
      paymentStatus: 'paid',
    };
    const legacyPayload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      events: currentState.events.map((ev) =>
        ev.id === 'ev-test-1' ? { ...ev, netRate: 20 } : ev
      ),
      shifts: [legacyShift],
      settings: {
        cycleStartDay: 25,
        monthlyGoalNetEuros: 900,
        monthlyGoalHours: 60,
      },
    };
    const goodFile = new File([JSON.stringify(legacyPayload)], 'legacy-backup.json', {
      type: 'application/json',
    });
    await user.upload(fileInput, goodFile);
    await user.click(
      await screen.findByRole('button', { name: /Combinar registros/i })
    );

    expect(
      useShiftStore.getState().events.find((e) => e.id === 'ev-test-1')?.netRate
    ).toBe(20);
    expect(useShiftStore.getState().shifts).toHaveLength(2);
    expect(
      'paymentStatus' in
        (useShiftStore.getState().shifts.find((s) => s.id === 'sh-legacy-import') ?? {})
    ).toBe(false);
  });

  it('hides descriptive subtitle and rounding label in ShiftFormSheet while preserving rounding calculation (AC01)', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Registrar turno' }));

    // Select event with 15m rounding ("Logística y montaje", 14 €/h, roundingMode: '15m')
    const eventSelect = await screen.findByLabelText(/Evento o categoría/i);
    await user.selectOptions(eventSelect, 'ev-test-2');

    expect(
      screen.queryByText(
        /Introduce el horario y verifica el cálculo neto instantáneo antes de guardar\./i
      )
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Redondeo a 15 min/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Redondeo a 30 min/i)).not.toBeInTheDocument();

    // Verify 15m rounding calculation still applies behind the scenes (08:00 - 09:08 -> 1h 15m = 17,50 €)
    const startInput = screen.getByLabelText(/Hora de entrada/i);
    const endInput = screen.getByLabelText(/Hora de salida/i);
    await user.clear(startInput);
    await user.type(startInput, '08:00');
    await user.clear(endInput);
    await user.type(endInput, '09:08');

    expect(screen.getByText('1h 15m')).toBeInTheDocument();
    expect(screen.getByText('17,50 €')).toBeInTheDocument();
  });

  it('schedules days in bulk from Calendario and Ajustes > Eventos, renders reminders, converts via Registrar horario, and isolates real totals (AC02-AC07)', async () => {
    const user = userEvent.setup();
    useShiftStore.getState().setCycleForDate('2026-12-10');

    render(<App />);

    // 1) Schedule days from Calendario (multi-day selection)
    await user.click(screen.getByRole('button', { name: 'Calendario' }));
    expect(screen.getByText('Agendado')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Agendar días' }));
    await user.click(await screen.findByRole('button', { name: 'Agendar fecha 2026-12-18' }));
    await user.click(screen.getByRole('button', { name: 'Agendar fecha 2026-12-22' }));
    await user.click(screen.getByRole('button', { name: /Guardar agenda \(2 días\)/i }));

    expect(useShiftStore.getState().scheduledShifts).toHaveLength(2);

    // Calendar cell shows data-has-scheduled="true", omits redundant "Plan" text, and agenda shows "Agendado · Sin horario"
    const day18Cell = screen.getByRole('button', { name: /Día 18,.*1 turno agendado/i });
    expect(day18Cell).toHaveAttribute('data-has-scheduled', 'true');
    expect(within(day18Cell).queryByText(/^Plan$/i)).not.toBeInTheDocument();
    expect(screen.getAllByText('Agendado · Sin horario')).toHaveLength(2);

    // Selecting day 18 updates quick bar with scheduled summary
    await user.click(day18Cell);
    const quickBar = screen.getByRole('region', { name: /Día seleccionado 2026-12-18/i });
    expect(within(quickBar).getByText(/agendado sin horario/i)).toBeInTheDocument();

    // 2) Isolation check (AC07): Turnos still shows empty state & 0,00 € real totals
    await user.click(screen.getByRole('button', { name: 'Turnos' }));
    expect(screen.getByText('Aún no hay turnos en este ciclo')).toBeInTheDocument();

    // 3) Access from Ajustes > Eventos preselected for ev-test-2
    await user.click(screen.getByRole('button', { name: 'Ajustes' }));
    await user.click(
      screen.getByRole('button', { name: /Agendar días para Logística y montaje/i })
    );
    const scheduleSelect = await screen.findByLabelText('Evento');
    expect((scheduleSelect as HTMLSelectElement).value).toBe('ev-test-2');
    await user.click(screen.getByRole('button', { name: 'Agendar fecha 2026-12-26' }));
    await user.click(screen.getByRole('button', { name: /Guardar agenda \(1 día\)/i }));
    expect(useShiftStore.getState().scheduledShifts).toHaveLength(3);

    // 4) Back in Calendario: remove one reminder individually and convert another via Registrar horario
    await user.click(screen.getByRole('button', { name: 'Calendario' }));
    await user.click(
      screen.getByRole('button', {
        name: /Quitar día agendado de Eventos y catering el 2026-12-22/i,
      })
    );
    expect(useShiftStore.getState().scheduledShifts).toHaveLength(2);

    await user.click(
      screen.getByRole('button', {
        name: /Registrar horario de Logística y montaje el 2026-12-26/i,
      })
    );
    const formEventSelect = (await screen.findByLabelText(
      /Evento o categoría/i
    )) as HTMLSelectElement;
    const formDateInput = screen.getByLabelText(/Fecha de inicio/i) as HTMLInputElement;
    expect(formEventSelect.value).toBe('ev-test-2');
    expect(formDateInput.value).toBe('2026-12-26');

    await user.click(screen.getByRole('button', { name: 'Guardar turno' }));

    // Reminder for (ev-test-2, 2026-12-26) was automatically replaced by the real shift
    expect(useShiftStore.getState().shifts).toHaveLength(1);
    expect(useShiftStore.getState().scheduledShifts).toHaveLength(1);
    expect(useShiftStore.getState().scheduledShifts[0].date).toBe('2026-12-18');
  });

  it('displays scheduled-day average breakdown and exact projection in PredictionsView (AC08, AC09)', () => {
    const state = useShiftStore.getState();
    // 2 historical shifts of ev-test-1: 4h (50 €) and 6h (75 €) -> avg 5h (300m), 62,50 €/turno
    useShiftStore.getState().addShift({
      eventId: 'ev-test-1',
      date: '2026-12-02',
      startTime: '10:00',
      endTime: '14:00',
      breakMinutes: 0,
    });
    useShiftStore.getState().addShift({
      eventId: 'ev-test-1',
      date: '2026-12-05',
      startTime: '10:00',
      endTime: '16:00',
      breakMinutes: 0,
    });
    useShiftStore
      .getState()
      .setScheduledDatesForEvent('ev-test-1', ['2026-12-15', '2026-12-20']);

    const nextState = useShiftStore.getState();
    const analytics = computeCycleAnalytics({
      cycle: getCycleForDate('2026-12-09', 1),
      allShifts: nextState.shifts,
      events: nextState.events,
      settings: state.settings,
      scheduledShifts: nextState.scheduledShifts,
      referenceDate: '2026-12-09',
    });

    render(<PredictionsView analytics={analytics} events={nextState.events} />);

    expect(
      screen.getByText(/Proyección basada en tus días agendados y la media histórica por evento\./i)
    ).toBeInTheDocument();
    expect(screen.getByText('Días agendados (2)')).toBeInTheDocument();
    expect(screen.getByText('~125,00 €')).toBeInTheDocument();
    expect(screen.getByText('250,00 €')).toBeInTheDocument();
    expect(screen.getByText('Media aplicada a los días agendados')).toBeInTheDocument();
    expect(screen.getByText(/media de 2 turnos/i)).toBeInTheDocument();
  });

  it('supports gross + withholding % rate mode, discreet collapsed payroll panel, deduced withholding copy, batch recalculation, and informative payroll reference in Stats (Feature 04 AC01-AC06)', async () => {
    const user = userEvent.setup();
    useShiftStore.getState().setCycleForDate('2026-12-10');

    // Configure ev-test-1 with 8.87 net / 9.81 gross and log 2 shifts totaling 10h (gross 98.10 €, net 88.70 €)
    useShiftStore.getState().updateEvent('ev-test-1', {
      netRate: 8.87,
      grossRate: 9.81,
      hasUnpaidBreak: false,
      defaultBreakMinutes: 0,
      minGuaranteedHours: 0,
    });
    useShiftStore.getState().addShift({
      eventId: 'ev-test-1',
      date: '2026-12-03',
      startTime: '08:00',
      endTime: '13:00', // 5h -> 44.35 net, 49.05 gross
      breakMinutes: 0,
    });
    useShiftStore.getState().addShift({
      eventId: 'ev-test-1',
      date: '2026-12-05',
      startTime: '08:00',
      endTime: '13:00', // 5h -> 44.35 net, 49.05 gross
      breakMinutes: 0,
    });

    render(<App />);

    // Go to Ajustes > Eventos
    await user.click(screen.getByRole('button', { name: 'Ajustes' }));

    // AC03: Creating a new event does NOT show the payroll tools panel
    await user.click(screen.getByRole('button', { name: /Añadir evento/i }));
    expect(
      screen.queryByRole('button', { name: /Nómina y ajustes de ciclo/i })
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    // Edit existing event -> payroll tools panel is present and collapsed by default
    await user.click(
      screen.getByRole('button', { name: /Editar Eventos y catering/i })
    );
    const payrollToggle = await screen.findByRole('button', {
      name: /Nómina y ajustes de ciclo/i,
    });
    expect(payrollToggle).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByLabelText(/Importe neto real cobrado/i)
    ).not.toBeInTheDocument();

    // Expand discreet panel
    await user.click(payrollToggle);
    expect(payrollToggle).toHaveAttribute('aria-expanded', 'true');

    // AC05: Enter real net received (91.72 € for 98.10 € gross -> deduced 6.50 % withholding, +3.02 € deviation)
    const realNetInput = screen.getByLabelText(/Importe neto real cobrado/i);
    await user.type(realNetInput, '91.72');

    expect(screen.getByText('+3,02 €')).toBeInTheDocument();
    expect(screen.getByText('6,50 %')).toBeInTheDocument();

    // Save real payroll record
    await user.click(screen.getByRole('button', { name: /Guardar cobro real/i }));
    expect(useShiftStore.getState().cyclePayrolls).toHaveLength(1);
    expect(useShiftStore.getState().cyclePayrolls[0].realNetAmount).toBe(91.72);

    // AC05 + AC01: Apply deduced 6.50 % withholding to event form -> switches to Bruto + % retención
    await user.click(
      screen.getByRole('button', { name: /Usar 6,50 % en este evento/i })
    );
    const withholdingBtn = screen.getByRole('button', {
      name: 'Bruto + % retención',
    });
    expect(withholdingBtn).toHaveAttribute('aria-pressed', 'true');
    expect(
      (screen.getByLabelText(/Retención total \(%\)/i) as HTMLInputElement).value
    ).toBe('6.5');

    // AC04: Batch recalculate preview updates immediately and applies to the 2 shifts of this cycle
    const payrollPanel = document.getElementById('event-payroll-tools-content');
    expect(payrollPanel).not.toBeNull();
    expect(within(payrollPanel!).getByText('91,72 €')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: /Recalcular 2 turnos del ciclo/i })
    );

    const recalculatedShifts = useShiftStore.getState().shifts;
    expect(recalculatedShifts).toHaveLength(2);
    expect(recalculatedShifts[0].snapshot.withholdingPctSnap).toBe(6.5);
    expect(
      recalculatedShifts.reduce((acc, s) => acc + s.computed.totalNetAmount, 0)
    ).toBeCloseTo(91.72, 2);

    // Close event form
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    // AC06: Change saved real payroll to 95.00 € to verify informative-only behavior
    act(() => {
      useShiftStore.getState().setCyclePayroll('ev-test-1', '2026-12', 95.0);
    });

    // Turnos still shows estimated 91,72 €, NOT 95,00 €
    await user.click(screen.getByRole('button', { name: 'Turnos' }));
    const summarySection = screen.getByRole('region', {
      name: /Resumen del ciclo actual/i,
    });
    expect(within(summarySection).getAllByText('91,72 €').length).toBeGreaterThan(0);
    expect(within(summarySection).queryByText('95,00 €')).not.toBeInTheDocument();

    // Estadísticas > Mes actual shows discreet reference row inside GrossVsNetCard
    await user.click(screen.getByRole('button', { name: 'Estadísticas' }));
    const grossVsNetSection = screen.getByRole('region', {
      name: /Comparativa Bruto frente a Neto/i,
    });
    expect(
      within(grossVsNetSection).getByText('Cobro real registrado')
    ).toBeInTheDocument();
    expect(within(grossVsNetSection).getByText('95,00 €')).toBeInTheDocument();
    expect(within(grossVsNetSection).getByText('+3,28 €')).toBeInTheDocument();

    // Removing the payroll record hides the discreet row cleanly
    act(() => {
      useShiftStore.getState().removeCyclePayroll('ev-test-1', '2026-12');
    });
    expect(
      within(grossVsNetSection).queryByText(/Cobro real registrado/i)
    ).not.toBeInTheDocument();

    // AC02: Changing event withholding % later is detected when editing an individual shift
    act(() => {
      useShiftStore.getState().updateEvent('ev-test-1', {
        rateMode: 'gross_withholding',
        grossRate: 9.81,
        withholdingPct: 10,
        netRate: 8.829,
      });
    });
    await user.click(screen.getByRole('button', { name: 'Turnos' }));
    const editButtons = screen.getAllByRole('button', { name: 'Editar turno' });
    await user.click(editButtons[0]);
    const refreshCheckbox = await screen.findByLabelText(
      /Actualizar este turno a la tarifa actual del evento/i
    );
    await user.click(refreshCheckbox);
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    const updatedIndividual = useShiftStore.getState().shifts.find(
      (s) => s.snapshot.withholdingPctSnap === 10
    );
    expect(updatedIndividual).toBeDefined();
    // 5h * 9.81 * 0.90 = 44.145 -> 44.15 €
    expect(updatedIndividual?.computed.totalNetAmount).toBe(44.15);
  });
});
