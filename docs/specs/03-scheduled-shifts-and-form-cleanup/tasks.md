# Tareas: Turnos agendados por evento y limpieza visual de Registrar turno (Feature 03)

- **Spec:** [`./spec.md`](file:///c:/.d/shiftlog/docs/specs/03-scheduled-shifts-and-form-cleanup/spec.md)
- **Plan:** [`./plan.md`](file:///c:/.d/shiftlog/docs/specs/03-scheduled-shifts-and-form-cleanup/plan.md)

---

## Bloque 1: Dominio, Persistencia y Motor de Predicciones

- [x] **T1 · Modelo `ScheduledShift`, acciones del store y compatibilidad de backup JSON**
  - **Depende de:** ninguna
  - **Objetivo:** Definir `ScheduledShift`, añadir `scheduledShifts` y sus acciones (`setScheduledDatesForEvent`, `removeScheduledShift`) en el store con hidratación retrocompatible, sustitución automática al crear/actualizar turnos reales y limpieza al eliminar eventos archivados; soportar validación, exportación y fusión deduplicada en copias JSON.
  - **Archivos:**
    - `src/domain/types.ts`
    - `src/domain/backup.ts`
    - `src/store/useShiftStore.ts`
    - `src/components/settings/BackupRestoreSection.tsx`
    - `src/domain/__tests__/backup.test.ts`
    - `src/domain/__tests__/store.test.ts`
  - **Verifica:** `AC02`, `AC06`, `AC07`, `AC10`
  - **Verde cuando:** `npx vitest run src/domain/__tests__/backup.test.ts src/domain/__tests__/store.test.ts` pasa al 100 % cubriendo deduplicación por `(eventId, date)`, sustitución automática al añadir turno real, borrado en cascada al eliminar evento y retrocompatibilidad con backups antiguos sin `scheduledShifts`.

- [x] **T2 · Motor de media histórica por evento y proyección exacta con días agendados**
  - **Depende de:** `T1`
  - **Objetivo:** Implementar `computeEventShiftAverage` (media histórica de todos los turnos del evento → primera plantilla rápida → 6 h × tarifa neta) y ampliar `computeCycleAnalytics` para calcular `plannedDaysCount`, `plannedDaysEstimatedNet`, `plannedDaysEstimatedMinutes`, `projectionBasis` y `plannedEventSummaries`, aplicando la suma real (`devengado + futuros confirmados + agendados pendientes`) cuando existan días agendados computables (`date >= todayIso` en ciclo en curso o en ciclo futuro) sin alterar los totales reales del ciclo.
  - **Archivos:**
    - `src/domain/analytics.ts`
    - `src/domain/__tests__/cycles-analytics.test.ts`
  - **Verifica:** `AC07`, `AC08`, `AC09`
  - **Verde cuando:** `npx vitest run src/domain/__tests__/cycles-analytics.test.ts` pasa al 100 % verificando medias históricas multi-mes, respaldos por plantilla y 6 h, aislamiento de totales reales, días agendados hoy vs pasados y proyección en ciclos en curso, futuros y pasados.

---

## Bloque 2: Formulario de Turno y Agendado en Bloque

- [x] **T3 · Limpieza visual de «Registrar turno» y conexión de datos en `App`**
  - **Depende de:** `T2`
  - **Objetivo:** Retirar la descripción superior y la etiqueta de redondeo en la previsualización inferior de `ShiftFormSheet` (manteniendo activo el redondeo en el cálculo), añadir `initialEventId?: string` para pre-rellenar evento y fecha al convertir un día agendado, y conectar `scheduledShifts` en `App.tsx` (pasándolo a `computeCycleAnalytics` y excluyéndolo de `exportAnalytics`).
  - **Archivos:**
    - `src/components/shifts/ShiftFormSheet.tsx`
    - `src/App.tsx`
  - **Verifica:** `AC01`, `AC06`, `AC07`
  - **Verde cuando:** `npm run build` compila sin errores de TypeScript y los tests existentes siguen en verde.

- [x] **T4 · Hoja reutilizable «Agendar días» y botón por evento en Ajustes > Eventos**
  - **Depende de:** `T1`
  - **Objetivo:** Crear `ScheduleDaysSheet` (selector de evento activo + calendario mensual navegable multi-mes con días ya agendados preseleccionados e indicación de días ya trabajados para ese evento) y añadir el botón «Agendar días» (con contador cuando haya días agendados) en cada evento activo dentro de `EventsManagerSection`.
  - **Archivos:**
    - `src/components/calendar/ScheduleDaysSheet.tsx`
    - `src/components/settings/EventsManagerSection.tsx`
  - **Verifica:** `AC02`, `AC03`, `AC10`
  - **Verde cuando:** `npm run build` compila limpio y cumple `DESIGN.md` (Dark Mode OLED, `JetBrains Mono` con `tabular-nums`, áreas táctiles `>= 44x44px`, sin gradientes ni emojis).

---

## Bloque 3: Calendario, Predicciones y Validación Integral

- [x] **T5 · Visualización en Calendario, agenda mensual y conversión «Registrar horario»**
  - **Depende de:** `T3`, `T4`
  - **Objetivo:** Integrar el botón «Agendar días», el estilo diferenciado en celdas agendadas (borde discontinuo y color del evento) y la leyenda «Agendado» en `CalendarView`; mostrar los recordatorios agendados en la barra del día seleccionado y en la agenda del mes de `DayShiftsPanel` con distintivo «Agendado · Sin horario» / «Horario pendiente», acción «Registrar horario» y botón de eliminación individual.
  - **Archivos:**
    - `src/components/calendar/CalendarView.tsx`
    - `src/components/calendar/DayShiftsPanel.tsx`
    - `src/App.tsx`
  - **Verifica:** `AC02`, `AC04`, `AC05`, `AC06`, `AC10`
  - **Verde cuando:** `npm run build` compila limpio y el flujo completo Calendario → Agendar días → Registrar horario → sustitución automática funciona de extremo a extremo.

- [x] **T6 · Actualización de Predicciones, tests de integración UI y verificación final**
  - **Depende de:** `T2`, `T5`
  - **Objetivo:** Actualizar `PredictionsView` para mostrar el bloque de días agendados pendientes, el subtítulo acorde a la base de proyección (`planned` vs `pace`) y el desglose conciso de la media aplicada por evento; añadir pruebas de integración completas en `app-ui.test.tsx` cubriendo `AC01`–`AC10` y ejecutar la suite completa más el build de producción.
  - **Archivos:**
    - `src/components/stats/PredictionsView.tsx`
    - `src/domain/__tests__/app-ui.test.tsx`
  - **Verifica:** `AC01`, `AC02`, `AC03`, `AC04`, `AC05`, `AC06`, `AC07`, `AC08`, `AC09`, `AC10`
  - **Verde cuando:** `npx vitest run` (todos los tests al 100 %) y `npm run build` pasan sin errores ni warnings de tipado.
