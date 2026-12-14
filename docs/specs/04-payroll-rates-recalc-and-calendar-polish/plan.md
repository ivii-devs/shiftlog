# Plan Técnico: Retención sobre bruto, recálculo por ciclo, cierre real de nómina y limpieza del calendario (Feature 04)

- **Spec de referencia:** [`./spec.md`](file:///c:/.d/shiftlog/docs/specs/04-payroll-rates-recalc-and-calendar-polish/spec.md)
- **Perfil:** `standard`

---

## Enfoque arquitectónico

La solución sigue estrictamente KISS, YAGNI y los principios de [`docs/constitution.md`](file:///c:/.d/shiftlog/docs/constitution.md), [`agents.md`](file:///c:/.d/shiftlog/agents.md) y [`DESIGN.md`](file:///c:/.d/shiftlog/DESIGN.md):

| Dimensión | Decisión técnica | Justificación KISS / YAGNI |
| :--- | :--- | :--- |
| **Precisión de retención** | Añadir `rateMode?: 'net' \| 'gross_withholding'` y `withholdingPct?: number` a `WorkEvent`, más `withholdingPctSnap?: number` a `ShiftHistoricalSnapshot`, derivando `netRate` con precisión de 6 decimales (`round6`) y calculando `baseNet = baseGross * (1 - withholdingPctSnap / 100)` en `calculateShiftTotals` | Evita la pérdida de céntimos causada por truncar la tarifa neta a 2 decimales (`9,17` vs `9,17235 €/h`), manteniendo `netRate` siempre relleno para total retrocompatibilidad con predicciones, vistas y copias existentes. |
| **Recálculo económico en lote** | Funciones puras `buildRecalculatedShiftEconomicUpdate` y `previewBatchRecalculateCycleShifts` en `src/domain/calculations.ts`, más acción `recalculateCycleShiftsForEvent` en `useShiftStore` | Reutiliza `calculateShiftTotals`, garantiza que solo se actualizan tarifas y multiplicadores (conservando intactos `roundingModeSnap`, `minGuaranteedHoursSnap`, horarios, descansos, pluses, gastos y notas) y permite previsualizar antes/después en tiempo real sin efectos secundarios. |
| **Cierre real de nómina informativo** | Nueva colección ligera `cyclePayrolls: CyclePayrollRecord[]` única por `(eventId, cycleKey)` con `realNetAmount` y `updatedAt`, y cálculo puro `computeEventCyclePayrollSummary` + `payrollReference` en `CycleAnalytics` | Separar la referencia de nómina en su propia entidad garantiza por construcción que los totales estimados, metas, gráficos y turnos individuales permanezcan 100 % inalterados, mientras Estadísticas e informes leen un bloque opcional limpio. |
| **Discreción en `EventFormSheet`** | Selector compacto de modo en el bloque de tarifas y panel plegable nativo controlado (cerrado por defecto) «Nómina y ajustes de ciclo» al final de `EventFormSheet` (extraído en subcomponente dedicado `EventPayrollToolsPanel.tsx`) | Mantiene `EventFormSheet` limpio y mantenible, respeta la estética técnica OLED sin card-in-card y oculta las herramientas puntuales bajo un único control desplegable accesible de `>= 44px`. |
| **Calendario sin texto `Plan`** | Retirar únicamente el `<span>Plan</span>` en `CalendarView.tsx` manteniendo `border-dashed`, los puntos huecos con color del evento y el `aria-label` | Cambio mínimo, quirúrgico y sin regresiones en accesibilidad ni en la agenda inferior. |

---

## Impacto en el código (archivos afectados)

| Acción | Ruta | Propósito |
| :--- | :--- | :--- |
| Modificar | `src/domain/types.ts` | Añadir `EventRateMode`, `CyclePayrollRecord`, campos opcionales `rateMode?`/`withholdingPct?` en `WorkEvent`, `withholdingPctSnap?` en `ShiftHistoricalSnapshot` y `cyclePayrolls?` en `ShiftLogDatabase`. |
| Modificar | `src/domain/formatters.ts` | Añadir helper `round6` para precisión interna de tarifas derivadas de bruto + `%` retención. |
| Modificar | `src/domain/calculations.ts` | Añadir `deriveNetRateFromGross`, soporte de `withholdingPctSnap` en `createHistoricalSnapshot` y `calculateShiftTotals`, `buildRecalculatedShiftEconomicUpdate`, `previewBatchRecalculateCycleShifts` y `computeEventCyclePayrollSummary`. |
| Modificar | `src/domain/analytics.ts` | Añadir tipos `CyclePayrollReferenceItem` y `CyclePayrollSummary`, aceptar `cyclePayrolls?` en `computeCycleAnalytics` y poblar `payrollReference` de forma estrictamente informativa sin alterar ninguna métrica estimada. |
| Modificar | `src/domain/backup.ts` | Validar, sanitizar, deduplicar, exportar y fusionar `rateMode`/`withholdingPct`, `withholdingPctSnap` y `cyclePayrolls` manteniendo `version: 1` y retrocompatibilidad completa. |
| Modificar | `src/domain/exporters.ts` | Añadir líneas informativas de cobro real y desviación en CSV y TXT únicamente cuando `analytics.payrollReference !== null`. |
| Modificar | `src/store/useShiftStore.ts` | Añadir estado `cyclePayrolls`, acciones `recalculateCycleShiftsForEvent`, `setCyclePayroll`, `removeCyclePayroll`, limpieza en `deleteEvent`, hidratación retrocompatible e importación/fusión. |
| Crear | `src/components/settings/EventPayrollToolsPanel.tsx` | Panel plegable cerrado por defecto «Nómina y ajustes de ciclo» con selector de ciclo, previsualización y confirmación de recálculo en lote, registro/edición/eliminación de nómina real, desviación, retención deducida y botón «Usar X,XX % en este evento». |
| Modificar | `src/components/settings/EventFormSheet.tsx` | Añadir selector compacto «Neto directo» / «Bruto + % retención» con previsualización en vivo e integrar `EventPayrollToolsPanel` al editar eventos existentes. |
| Modificar | `src/components/settings/EventsManagerSection.tsx` | Mostrar discretamente el `%` de retención en la fila del evento cuando utilice modo `gross_withholding`. |
| Modificar | `src/components/settings/BackupRestoreSection.tsx` | Incluir `cyclePayrolls` al exportar JSON y reflejar su conteo en el resumen de verificación si existen registros. |
| Modificar | `src/components/shifts/ShiftFormSheet.tsx` | Actualizar detección de diferencia histórica (`hasHistoricalRateDifference`) y previsualización para contemplar cambios de `withholdingPct` y tarifa derivada con precisión. |
| Modificar | `src/components/stats/GrossVsNetCard.tsx` | Mostrar fila informativa discreta de cobro real y desviación cuando `analytics.payrollReference !== null`. |
| Modificar | `src/components/stats/PrintableReport.tsx` | Incluir bloque informativo discreto de nómina real en el informe imprimible/PDF cuando `analytics.payrollReference !== null`. |
| Modificar | `src/components/calendar/CalendarView.tsx` | Eliminar el texto `Plan` de las celdas agendadas manteniendo el borde discontinuo, el indicador hueco de color y el `aria-label`. |
| Modificar | `src/App.tsx` | Pasar `cyclePayrolls` (y su subconjunto filtrado por evento al exportar) a `computeCycleAnalytics`. |
| Modificar | `src/domain/__tests__/calculations.test.ts` | Probar cálculo bruto + `%` retención con precisión completa, recálculo económico en lote y deducción de retención real. |
| Modificar | `src/domain/__tests__/cycles-analytics.test.ts` | Probar `payrollReference` completo y parcial, y verificar aislamiento total respecto a métricas estimadas y exportaciones CSV/TXT. |
| Modificar | `src/domain/__tests__/backup.test.ts` | Probar validación, retrocompatibilidad y fusión deduplicada de `rateMode`, `withholdingPct`, `withholdingPctSnap` y `cyclePayrolls`. |
| Modificar | `src/domain/__tests__/store.test.ts` | Probar `recalculateCycleShiftsForEvent`, `setCyclePayroll`, `removeCyclePayroll`, limpieza al borrar evento e hidratación retrocompatible. |
| Modificar | `src/domain/__tests__/app-ui.test.tsx` | Probar flujo completo en UI: modo bruto + `%`, panel plegable cerrado por defecto, recálculo en lote, cierre real con copia de retención, visibilidad discreta en `GrossVsNetCard` y ausencia del texto `Plan` en Calendario. |

---

## Modelo de datos, interfaces y contratos

### 1. Extensiones de dominio (`src/domain/types.ts`)

```typescript
export type EventRateMode = 'net' | 'gross_withholding';

export interface WorkEvent {
  // Campos existentes...
  rateMode?: EventRateMode;
  withholdingPct?: number;
}

export interface ShiftHistoricalSnapshot {
  // Campos existentes...
  withholdingPctSnap?: number;
}

export interface CyclePayrollRecord {
  id: string;
  eventId: string;
  cycleKey: string; // Formato YYYY-MM (getCycleGoalKey)
  realNetAmount: number;
  updatedAt: string;
}

export interface ShiftLogDatabase {
  version: 1;
  exportedAt: string;
  events: WorkEvent[];
  shifts: ShiftRecord[];
  scheduledShifts?: ScheduledShift[];
  cyclePayrolls?: CyclePayrollRecord[];
  settings: AppSettings;
}
```

### 2. Contratos puros de cálculo (`src/domain/calculations.ts`)

```typescript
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
```

### 3. Referencia informativa en analítica (`src/domain/analytics.ts`)

```typescript
export interface CyclePayrollReferenceItem {
  eventId: string;
  eventName: string;
  color: CategoryColor;
  realNetAmount: number;
  estimatedNetAmount: number;
  estimatedGrossAmount: number;
  deviation: number;
  deducedWithholdingPct: number | null;
}

export interface CyclePayrollSummary {
  entries: CyclePayrollReferenceItem[];
  totalRealNet: number;
  totalEstimatedNetForClosedEvents: number;
  totalDeviation: number;
  isPartial: boolean;
}
```

---

## Flujo de lógica

1. **Tarifa desde bruto y `%` retención:**
   - Al elegir `Bruto + % retención` en `EventFormSheet`, el usuario introduce `Tarifa bruta (€/h)` y `Retención total (%)`.
   - Se calcula `derivedNet = deriveNetRateFromGross(gross, withholding)` (`round6(gross * (1 - withholding / 100))`) y se muestra en vivo (`Tarifa neta equivalente: 9,17 €/h`).
   - Al guardar el evento, se persisten `rateMode: 'gross_withholding'`, `grossRate`, `withholdingPct` y `netRate: derivedNet`.
   - En `calculateShiftTotals`, si `snapshot.withholdingPctSnap !== undefined`, `baseNet = baseGross * (1 - snapshot.withholdingPctSnap / 100)` y finalmente `totalNetAmount = round2(baseNet + bonus + expense)`.
2. **Recálculo en lote por ciclo:**
   - En `EventPayrollToolsPanel` (dentro de `EventFormSheet` al editar), se derivan los ciclos existentes a partir de todos los turnos de `editingEvent.id` usando `getCycleForDate(s.date, settings.cycleStartDay)`, ordenados de más reciente a más antiguo.
   - Con la configuración económica actual del formulario (`currentEconomicConfig`), `previewBatchRecalculateCycleShifts` muestra turnos afectados y variación antes/después.
   - Al confirmar, se valida y persiste el evento actual y se llama a `recalculateCycleShiftsForEvent(editingEvent.id, selectedCycle, currentEconomicConfig)`, actualizando solo `netRateSnap`, `grossRateSnap`, `withholdingPctSnap`, `multiplierSnap` y `computed` en los turnos coincidentes.
3. **Cierre real de nómina informativo:**
   - Para el ciclo seleccionado en el mismo panel, el usuario puede guardar o quitar `realNetAmount` vía `setCyclePayroll` / `removeCyclePayroll`.
   - `computeEventCyclePayrollSummary` muestra en vivo desviación, tarifa real por hora y retención deducida (si `estimatedGross > 0 && realNetAmount <= estimatedGross`).
   - Pulsar «Usar X,XX % en este evento» invoca un callback hacia `EventFormSheet` que cambia el modo de tarifa a `gross_withholding`, fija `withholdingPct` a ese valor (y si `grossRate` estaba vacío pero existe tarifa bruta estimada en el ciclo, la precarga) y actualiza de inmediato la previsualización del recálculo en lote.
4. **Exposición discreta en Estadísticas e informes:**
   - `computeCycleAnalytics` busca en `cyclePayrolls` las entradas cuyo `cycleKey === getCycleGoalKey(cycle)` y calcula `payrollReference` sin tocar ningún campo estimado.
   - `GrossVsNetCard`, `generateCycleCsv`, `generateCycleTxtReport` y `PrintableReport` solo renderizan el bloque informativo cuando `analytics.payrollReference !== null`.

---

## Estrategia de pruebas

| Criterio (`spec.md`) | Tipo de prueba | Qué verifica |
| :--- | :--- | :--- |
| `AC01` | Unitaria (`calculations.test.ts`) + UI (`app-ui.test.tsx`) | `deriveNetRateFromGross` y `calculateShiftTotals` con `9,81 €/h` y `6,50 %` sin truncado intermedio (`53,5 h` → `490,72 €` neto, `524,84 €` bruto); cambio de modo y previsualización en `EventFormSheet`. |
| `AC02` | Integración UI (`app-ui.test.tsx`) + Unitaria (`store.test.ts`) | Cambio de `%` de retención en evento detectado en `ShiftFormSheet` y actualizado correctamente al marcar la casilla individual. |
| `AC03` | Integración UI (`app-ui.test.tsx`) | Bloque «Nómina y ajustes de ciclo» ausente al crear evento y cerrado por defecto al editar evento existente. |
| `AC04` | Unitaria (`calculations.test.ts`, `store.test.ts`) + UI (`app-ui.test.tsx`) | Previsualización de turnos afectados antes/después; recálculo solo de tarifas económicas y multiplicadores en el ciclo elegido, preservando redondeo, mínimo garantizado, horarios, descansos, pluses, gastos, notas y otros ciclos/eventos. |
| `AC05` | Unitaria (`calculations.test.ts`, `store.test.ts`) + UI (`app-ui.test.tsx`) | Guardar/eliminar cobro real, cálculo de desviación y retención deducida (`6,50 %`), y botón «Usar 6,50 % en este evento» rellenando el formulario. |
| `AC06` | Unitaria (`cycles-analytics.test.ts`) + UI (`app-ui.test.tsx`) | Inmutabilidad de totales estimados/metas/gráficos al guardar nómina real; presencia condicional de la fila informativa en `GrossVsNetCard`, CSV, TXT y `PrintableReport`. |
| `AC07` | Integración UI (`app-ui.test.tsx`) | Ausencia del texto `Plan` en celdas agendadas de `CalendarView`, manteniendo `data-has-scheduled="true"`, borde discontinuo, punto hueco y `aria-label`. |
| `AC08` | Unitaria (`backup.test.ts`, `store.test.ts`) + Build | Exportación/importación/fusión JSON con y sin nuevos campos, limpieza al borrar evento, cumplimiento `DESIGN.md`, `npx vitest run` y `npm run build` en verde. |

---

## Riesgos y mitigaciones

- **Riesgo:** Que el usuario haga clic en «Recalcular turnos» teniendo cambios tarifarios sin guardar en `EventFormSheet` y luego cierre el panel sin guardar el evento, dejando desalineados los turnos respecto al evento. → **Mitigación:** Confirmar el recálculo guarda simultáneamente los campos válidos actuales del evento junto con el recálculo del ciclo, informándolo en el toast.
- **Riesgo:** Que `round2(netRate)` en `formatHourlyRate` o `EventFormSheet` corrompa la precisión interna de `netRate` al reabrir un evento en modo `gross_withholding`. → **Mitigación:** En modo `gross_withholding`, `EventFormSheet` edita `grossRate` y `withholdingPct` (no el `netRate` redondeado) y recalcula siempre `deriveNetRateFromGross(grossRate, withholdingPct)` con 6 decimales.
- **Riesgo:** Romper copias JSON o `localStorage` existentes de usuarios que no tienen `rateMode`, `withholdingPct`, `withholdingPctSnap` ni `cyclePayrolls`. → **Mitigación:** Todos los campos nuevos son opcionales en `version: 1`; `validateBackupJson` y `hydratePersistedShiftState` los normalizan con valores seguros.

---

## Alternativas descartadas

- **Ajustar el total neto del ciclo con el cobro real de nómina:** → Descartado por decisión expresa del usuario para preservar la transparencia entre cálculo por turnos y referencia real de nómina.
- **Desglosar la retención en dos campos obligatorios (Seguridad Social + IRPF):** → Descartado por el usuario en favor de un único porcentaje total más simple y universal.
- **Recalcular todos los ciclos históricos automáticamente al editar una tarifa:** → Descartado por violar la inmutabilidad financiera histórica (`docs/constitution.md` §3) y por decisión del usuario de elegir siempre un ciclo concreto con previsualización previa.
