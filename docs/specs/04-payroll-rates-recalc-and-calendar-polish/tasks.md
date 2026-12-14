# Tareas: Retención sobre bruto, recálculo por ciclo, cierre real de nómina y limpieza del calendario (Feature 04)

- **Spec:** [`./spec.md`](file:///c:/.d/shiftlog/docs/specs/04-payroll-rates-recalc-and-calendar-polish/spec.md)
- **Plan:** [`./plan.md`](file:///c:/.d/shiftlog/docs/specs/04-payroll-rates-recalc-and-calendar-polish/plan.md)

---

## Bloque 1: Dominio, Cálculos, Analítica y Copias JSON

- [x] **T1 · Tipos, precisión de retención sobre bruto y funciones puras de recálculo y nómina**
  - **Depende de:** ninguna
  - **Objetivo:** Extender `WorkEvent`, `ShiftHistoricalSnapshot` y `ShiftLogDatabase` con `EventRateMode`, `withholdingPct`, `withholdingPctSnap` y `CyclePayrollRecord`; añadir `round6`, `deriveNetRateFromGross`, cálculo exacto de `baseNet` desde bruto y `%` retención en `calculateShiftTotals`, recálculo económico puro (`buildRecalculatedShiftEconomicUpdate`, `previewBatchRecalculateCycleShifts`) y deducción de métricas reales (`computeEventCyclePayrollSummary`).
  - **Archivos:**
    - `src/domain/types.ts`
    - `src/domain/formatters.ts`
    - `src/domain/calculations.ts`
    - `src/domain/__tests__/calculations.test.ts`
  - **Verifica:** `AC01`, `AC04`, `AC05`
  - **Verde cuando:** `npx vitest run src/domain/__tests__/calculations.test.ts` pasa al 100 % cubriendo precisión `9,81 €/h` con `6,50 %` retención, preservación de reglas no económicas al recalcular y deducción de desviación/retención.

- [x] **T2 · Referencia informativa de nómina en analítica, exportadores y copias JSON**
  - **Depende de:** `T1`
  - **Objetivo:** Incorporar `payrollReference` estrictamente informativo en `computeCycleAnalytics` (sin alterar ninguna métrica estimada), añadir filas condicionales de cobro real y desviación en `generateCycleCsv` y `generateCycleTxtReport`, y soportar validación, deduplicación, retrocompatibilidad y fusión de los nuevos campos y `cyclePayrolls` en `backup.ts`.
  - **Archivos:**
    - `src/domain/analytics.ts`
    - `src/domain/exporters.ts`
    - `src/domain/backup.ts`
    - `src/domain/__tests__/cycles-analytics.test.ts`
    - `src/domain/__tests__/backup.test.ts`
  - **Verifica:** `AC06`, `AC08`
  - **Verde cuando:** `npx vitest run src/domain/__tests__/cycles-analytics.test.ts src/domain/__tests__/backup.test.ts` pasa al 100 % verificando aislamiento de totales estimados, salidas CSV/TXT condicionales y compatibilidad con copias JSON antiguas.

---

## Bloque 2: Estado Global (`useShiftStore`)

- [x] **T3 · Acciones de recálculo por ciclo y gestión de cierres de nómina en el store**
  - **Depende de:** `T1`, `T2`
  - **Objetivo:** Añadir `cyclePayrolls` al store con hidratación retrocompatible, acciones `recalculateCycleShiftsForEvent`, `setCyclePayroll` y `removeCyclePayroll`, limpieza en cascada al eliminar eventos archivados y soporte completo en `importDatabase` (`replace` y `merge`).
  - **Archivos:**
    - `src/store/useShiftStore.ts`
    - `src/domain/__tests__/store.test.ts`
  - **Verifica:** `AC02`, `AC04`, `AC05`, `AC08`
  - **Verde cuando:** `npx vitest run src/domain/__tests__/store.test.ts` pasa al 100 %.

---

## Bloque 3: Interfaz Discreta, Estadísticas, Informes y Calendario

- [x] **T4 · Selector de modo de tarifa y panel plegable «Nómina y ajustes de ciclo» en eventos**
  - **Depende de:** `T3`
  - **Objetivo:** Implementar el selector compacto «Neto directo» / «Bruto + % retención» en `EventFormSheet`, crear `EventPayrollToolsPanel` (cerrado por defecto al final del editor de eventos existentes) con selector de ciclo, recálculo en lote con previsualización, cierre real de nómina con desviación/retención deducida y botón «Usar X,XX % en este evento», reflejar discretamente el `%` en `EventsManagerSection`, actualizar la detección histórica en `ShiftFormSheet` e incluir `cyclePayrolls` en `BackupRestoreSection`.
  - **Archivos:**
    - `src/components/settings/EventPayrollToolsPanel.tsx`
    - `src/components/settings/EventFormSheet.tsx`
    - `src/components/settings/EventsManagerSection.tsx`
    - `src/components/settings/BackupRestoreSection.tsx`
    - `src/components/shifts/ShiftFormSheet.tsx`
  - **Verifica:** `AC01`, `AC02`, `AC03`, `AC04`, `AC05`, `AC08`
  - **Verde cuando:** `npm run build` compila limpio respetando `DESIGN.md` (Dark Mode OLED, `JetBrains Mono` con `tabular-nums`, áreas táctiles `>= 44x44px`, sin gradientes ni emojis).

- [x] **T5 · Visibilidad discreta en Estadísticas/PDF, conexión en `App` y limpieza del texto «Plan» en Calendario**
  - **Depende de:** `T2`, `T3`
  - **Objetivo:** Conectar `cyclePayrolls` en `App.tsx` (incluyendo filtrado por categoría para exportación), mostrar la fila informativa discreta en `GrossVsNetCard` y `PrintableReport` solo cuando existan cierres reales en el ciclo, y eliminar el texto `Plan` de las celdas agendadas en `CalendarView`.
  - **Archivos:**
    - `src/App.tsx`
    - `src/components/stats/GrossVsNetCard.tsx`
    - `src/components/stats/PrintableReport.tsx`
    - `src/components/calendar/CalendarView.tsx`
  - **Verifica:** `AC06`, `AC07`, `AC08`
  - **Verde cuando:** `npm run build` compila limpio sin errores ni avisos de TypeScript.

---

## Bloque 4: Pruebas de Integración UI y Verificación Final

- [x] **T6 · Pruebas de integración UI y validación completa de suite y build**
  - **Depende de:** `T4`, `T5`
  - **Objetivo:** Añadir pruebas end-to-end de UI en `app-ui.test.tsx` cubriendo `AC01`–`AC08`, actualizar el estado de `spec.md` y `tasks.md`, y ejecutar la suite completa de Vitest y el build de producción.
  - **Archivos:**
    - `src/domain/__tests__/app-ui.test.tsx`
    - `docs/specs/04-payroll-rates-recalc-and-calendar-polish/spec.md`
    - `docs/specs/04-payroll-rates-recalc-and-calendar-polish/tasks.md`
  - **Verifica:** `AC01`, `AC02`, `AC03`, `AC04`, `AC05`, `AC06`, `AC07`, `AC08`
  - **Verde cuando:** `npx vitest run` (100 % de tests en verde) y `npm run build` pasan sin errores.
