# Plan Técnico: Turnos agendados por evento y limpieza visual de Registrar turno (Feature 03)

- **Spec de referencia:** [`./spec.md`](file:///c:/.d/shiftlog/docs/specs/03-scheduled-shifts-and-form-cleanup/spec.md)
- **Perfil:** `standard`

---

## Enfoque arquitectónico

La solución sigue estrictamente KISS, YAGNI y los principios de [`docs/constitution.md`](file:///c:/.d/shiftlog/docs/constitution.md), [`agents.md`](file:///c:/.d/shiftlog/agents.md) y [`DESIGN.md`](file:///c:/.d/shiftlog/DESIGN.md):

| Dimensión | Decisión técnica | Justificación KISS / YAGNI |
| :--- | :--- | :--- |
| **Separación de entidades** | Nuevo tipo ligero `ScheduledShift` (`id`, `eventId`, `date`, `createdAt`) en una colección propia `scheduledShifts` dentro del store y del backup JSON | Mantiene `ShiftRecord` 100 % inmutable y exclusivamente para turnos trabajados reales. Garantiza por construcción que los días agendados jamás contaminen totales reales de **Turnos**, **Mes actual**, **Historial** ni informes CSV/PDF/TXT. |
| **Unicidad y sustitución automática** | Unicidad por clave lógica `(eventId, date)` en `scheduledShifts`; al guardar cualquier turno real (`addShift`, `addShiftFromTemplate`, `duplicateShiftToDate`, `repeatShiftOnDates`, `updateShift`) se elimina automáticamente cualquier `ScheduledShift` coincidente | Evita duplicidades entre recordatorio y turno trabajado sin añadir pasos manuales al usuario. |
| **Motor de medias por evento** | Función pura `computeEventShiftAverage(eventId, allShifts, events)` en `src/domain/analytics.ts` | Desacopla la lógica de cálculo de React, permite pruebas unitarias deterministas y resuelve en cascada: media histórica del evento → primera plantilla rápida → 6 h por defecto. |
| **Fórmula de predicción** | Ampliación retrocompatible de `computeCycleAnalytics` aceptando `scheduledShifts?: ScheduledShift[]` | Cuando existen días agendados computables (`date >= todayIso` en ciclo en curso, o en ciclo futuro), `projectedTotal` suma `devengado + turnos futuros confirmados + días agendados estimados` sin inflar por días libres. Sin días agendados, conserva la fórmula previa. |
| **Selector multi-mes reutilizable** | Nuevo componente `ScheduleDaysSheet` basado en `BottomSheet` (`Vaul`), reutilizado tanto desde `CalendarView` como desde `EventsManagerSection` | Un único componente coherente con `RepeatShiftSheet`, sin duplicar lógica de navegación mensual ni selección en bloque. |
| **Limpieza de `ShiftFormSheet`** | Retirar `description` del `BottomSheet` y la etiqueta `ROUNDING_MODE_LABELS` del pie de previsualización, añadiendo `initialEventId?: string` para pre-rellenar evento al convertir un día agendado | Cambio mínimo y limpio; el redondeo configurado en cada evento sigue ejecutándose en `calculateShiftTotals`. |

---

## Impacto en el código (archivos afectados)

| Acción | Ruta | Propósito |
| :--- | :--- | :--- |
| Modificar | `src/domain/types.ts` | Añadir interfaz `ScheduledShift` y campo opcional `scheduledShifts?: ScheduledShift[]` en `ShiftLogDatabase`. |
| Modificar | `src/domain/analytics.ts` | Añadir `EventAverageEstimate`, `PlannedEventSummary`, función pura `computeEventShiftAverage` y ampliar `CyclePredictions` + `computeCycleAnalytics` con soporte para días agendados. |
| Modificar | `src/domain/backup.ts` | Validar, sanitizar, exportar y fusionar `scheduledShifts` manteniendo `version: 1` y compatibilidad total con copias previas sin ese campo. |
| Modificar | `src/store/useShiftStore.ts` | Añadir estado `scheduledShifts`, hidratación retrocompatible, acciones `setScheduledDatesForEvent` y `removeScheduledShift`, limpieza en `deleteEvent` y sustitución automática al registrar/actualizar turnos reales. |
| Modificar | `src/components/shifts/ShiftFormSheet.tsx` | Eliminar el texto descriptivo superior y la etiqueta de redondeo en la previsualización inferior (`AC01`), y soportar `initialEventId?: string` para el flujo «Registrar horario» (`AC06`). |
| Crear | `src/components/calendar/ScheduleDaysSheet.tsx` | Hoja inferior con selector de evento activo y calendario navegable por meses para marcar/desmarcar múltiples días en bloque (`AC02`, `AC03`). |
| Modificar | `src/components/calendar/CalendarView.tsx` | Botón «Agendar días», renderizado diferenciado (borde discontinuo y color del evento) en celdas agendadas, leyenda actualizada y apertura de `ScheduleDaysSheet` (`AC02`, `AC04`). |
| Modificar | `src/components/calendar/DayShiftsPanel.tsx` | Integrar días agendados en la barra del día seleccionado y en la agenda del mes visible con distintivo «Agendado · Sin horario» / «Horario pendiente», acción «Registrar horario» y botón para quitar (`AC05`, `AC06`). |
| Modificar | `src/components/settings/EventsManagerSection.tsx` | Mostrar botón «Agendar días» (y contador si tiene días agendados) en cada evento activo abriendo `ScheduleDaysSheet` preseleccionado (`AC03`). |
| Modificar | `src/components/settings/BackupRestoreSection.tsx` | Incluir `scheduledShifts` al exportar JSON y reflejar su conteo en el resumen de verificación al importar (`AC10`). |
| Modificar | `src/components/stats/PredictionsView.tsx` | Mostrar el bloque de días agendados pendientes, el subtítulo según base de proyección (`planned` vs `pace`) y el desglose conciso de la media histórica aplicada por evento (`AC08`, `AC09`). |
| Modificar | `src/App.tsx` | Pasar `scheduledShifts` a `computeCycleAnalytics` (y omitirlo en `exportAnalytics` para preservar aislamiento total de informes), y conectar `onCompleteScheduledShift(eventId, date)` con `ShiftFormSheet`. |
| Modificar | `src/domain/__tests__/cycles-analytics.test.ts` | Añadir pruebas unitarias de `computeEventShiftAverage` (historial, plantilla, fallback 6 h) y de proyección de cierre con y sin días agendados (ciclo actual, futuro, pasado, día de hoy, días pasados no proyectados). |
| Modificar | `src/domain/__tests__/backup.test.ts` | Probar validación, compatibilidad hacia atrás sin `scheduledShifts`, rechazo de entradas inválidas y fusión deduplicada en `mergeDatabases`. |
| Modificar | `src/domain/__tests__/store.test.ts` | Probar `setScheduledDatesForEvent`, `removeScheduledShift`, sustitución automática al crear turno real, limpieza al eliminar evento e hidratación retrocompatible. |
| Modificar | `src/domain/__tests__/app-ui.test.tsx` | Probar limpieza de textos en `ShiftFormSheet`, agendado en bloque desde Calendario y Ajustes > Eventos, visualización/leyenda, conversión «Registrar horario», aislamiento de totales y desglose en Predicciones. |

---

## Modelo de datos, interfaces y contratos

### 1. Nuevo tipo `ScheduledShift` (`src/domain/types.ts`)

```typescript
export interface ScheduledShift {
  id: string;
  eventId: string;
  date: string; // Formato ISO local YYYY-MM-DD
  createdAt: string;
}

export interface ShiftLogDatabase {
  version: 1;
  exportedAt: string;
  events: WorkEvent[];
  shifts: ShiftRecord[];
  scheduledShifts?: ScheduledShift[];
  settings: AppSettings;
}
```

### 2. Analítica y Predicciones (`src/domain/analytics.ts`)

```typescript
export type PlannedEstimateSource = 'history' | 'template' | 'default';

export interface EventAverageEstimate {
  eventId: string;
  eventName: string;
  color: CategoryColor;
  avgMinutes: number;
  avgNetAmount: number;
  source: PlannedEstimateSource;
  sampleShiftsCount: number;
}

export interface PlannedEventSummary {
  eventId: string;
  eventName: string;
  color: CategoryColor;
  daysCount: number;
  avgMinutesPerShift: number;
  avgNetPerShift: number;
  estimatedMinutes: number;
  estimatedNet: number;
  source: PlannedEstimateSource;
  sampleShiftsCount: number;
}
```

Ampliación de `CyclePredictions`:

```typescript
export interface CyclePredictions {
  // Campos existentes sin cambios...
  plannedDaysCount: number;
  plannedDaysEstimatedNet: number;
  plannedDaysEstimatedMinutes: number;
  projectionBasis: 'planned' | 'pace' | 'closed' | 'future';
  plannedEventSummaries: PlannedEventSummary[];
}
```

Firma de `computeCycleAnalytics`:

```typescript
export function computeCycleAnalytics(params: {
  cycle: CycleWindow;
  allShifts: ShiftRecord[];
  events: WorkEvent[];
  settings: AppSettings;
  scheduledShifts?: ScheduledShift[];
  referenceDate?: string;
}): CycleAnalytics
```

### 3. Acciones del Store (`src/store/useShiftStore.ts`)

```typescript
scheduledShifts: ScheduledShift[];
setScheduledDatesForEvent: (eventId: string, dates: string[]) => ScheduledShift[];
removeScheduledShift: (scheduledShiftId: string) => void;
```

---

## Flujo de lógica

1. **Agendado en bloque (`ScheduleDaysSheet`):**
   - Al abrir desde Calendario o desde un evento en Ajustes > Eventos, el componente carga las fechas ya agendadas de `eventId` en un `Set<string>` local y calcula las fechas donde `eventId` ya tiene turno real trabajado (marcadas como ya registradas para evitar duplicar).
   - El usuario navega libremente entre meses activando o desactivando días (las selecciones de meses anteriores se preservan en el `Set<string>`).
   - Al confirmar, se llama a `setScheduledDatesForEvent(eventId, Array.from(selectedDates))`, que actualiza exclusivamente las entradas de ese evento deduplicadas y ordenadas, conservando intactos los días agendados de otros eventos.
2. **Visualización en Calendario y conversión a turno real:**
   - `CalendarView` cruza `shifts` y `scheduledShifts` (filtrando huérfanos cuyo evento ya no exista).
   - Las celdas con solo días agendados muestran borde discontinuo (`border-dashed`), texto breve `Agend.` y marcador del color del evento; la leyenda añade el elemento «Agendado».
   - `DayShiftsPanel` unifica las fechas del mes visible que tienen turnos reales y/o días agendados en orden cronológico descendente. Cada recordatorio muestra el nombre y color del evento, el distintivo «Agendado · Sin horario» (o «Horario pendiente» si `date < todayIso`), botón **«Registrar horario»** y botón de borrado individual.
   - Al pulsar «Registrar horario», `App` abre `ShiftFormSheet` con `initialEventId` y `initialDate`. Al guardar el turno, `addShift` elimina automáticamente el `ScheduledShift` que coincida con `(eventId, date)`.
3. **Cálculo de media histórica y proyección de cierre:**
   - Para cada día agendado elegible en el ciclo (`isDateInCycle(sc.date, cycle)`, sin turno real del mismo evento en esa fecha, y `sc.date >= todayIso` en ciclo en curso o cualquiera en ciclo futuro; ninguno en ciclo pasado):
     - `computeEventShiftAverage` calcula la media de `billableMinutes` y `totalNetAmount` sobre **todos** los `ShiftRecord` históricos de `eventId` en `allShifts`.
     - Si no hay turnos previos para `eventId`, toma la duración neta de `event.quickTemplates[0]` (descontando descanso no remunerado si `hasUnpaidBreak` es `true`) o `360` min (`6 h`) por defecto, y calcula `round2((avgMinutes / 60) * event.netRate)`.
   - En ciclo en curso con `plannedDaysCount > 0`:
     - `projectedTotalNet = round2(earnedToDateNet + scheduledFutureNet + plannedDaysEstimatedNet)`
     - `projectedTotalMinutes = Math.round(workedToDateMinutes + scheduledFutureMinutes + plannedDaysEstimatedMinutes)`
     - `projectionBasis = 'planned'`
   - En ciclo en curso sin días agendados (`plannedDaysCount === 0`), se mantiene el comportamiento original (`projectionBasis = 'pace'`).
4. **Manejo de errores y casos límite:**
   - Si el usuario abre «Agendar días» sin eventos activos, se muestra un aviso claro con botón para ir a Ajustes > Eventos.
   - En `validateBackupJson`, cualquier `scheduledShifts` mal formado (no array, fecha calendario inválida, `eventId` vacío) bloquea la importación con mensaje claro sin tocar el estado actual.
   - Si un backup antiguo omite `scheduledShifts`, se normaliza a `[]`.

---

## Estrategia de pruebas

| Criterio (`spec.md`) | Tipo de prueba | Qué verifica |
| :--- | :--- | :--- |
| `AC01` | Integración UI (`app-ui.test.tsx`) | Al abrir «Registrar turno» y «Editar turno» (incluso con evento con redondeo `15m`), no aparecen ni la frase descriptiva ni «Redondeo a 15 min», y el importe calculado sigue aplicando el redondeo. |
| `AC02` | Integración UI (`app-ui.test.tsx`) + Unitaria (`store.test.ts`) | Abrir «Agendar días» desde Calendario, seleccionar días en distintos meses y verificar persistencia en bloque y deduplicación. |
| `AC03` | Integración UI (`app-ui.test.tsx`) | Abrir «Agendar días» desde un evento activo en Ajustes > Eventos, comprobar preselección del evento y sus días existentes, y editar la selección. |
| `AC04` | Integración UI (`app-ui.test.tsx`) | Presencia de estilo diferenciado (`data-has-scheduled="true"` / borde discontinuo) en celdas agendadas y entrada «Agendado» en la leyenda del calendario. |
| `AC05` | Integración UI (`app-ui.test.tsx`) | Visualización en barra rápida y agenda mensual con distintivo «Agendado · Sin horario» / «Horario pendiente» y eliminación individual. |
| `AC06` | Integración UI (`app-ui.test.tsx`) + Unitaria (`store.test.ts`) | Pulsar «Registrar horario» pre-rellena evento y fecha en `ShiftFormSheet` y al guardar desaparece automáticamente el recordatorio agendado. |
| `AC07` | Unitaria (`cycles-analytics.test.ts`) + Integración UI (`app-ui.test.tsx`) | Los días agendados no modifican `totalNetEarned`, `totalBillableMinutes`, `totalShifts`, `workedDaysCount` ni informes CSV/TXT. |
| `AC08` | Unitaria (`cycles-analytics.test.ts`) | `computeEventShiftAverage` calcula media histórica multi-mes del evento, respaldo por primera plantilla rápida y respaldo por 6 h × tarifa neta. |
| `AC09` | Unitaria (`cycles-analytics.test.ts`) + Integración UI (`app-ui.test.tsx`) | Con días agendados (`fecha >= hoy`), `projectedTotalNet` suma exactamente `devengado + futuros confirmados + agendados estimados` sin inflar por días libres; `PredictionsView` muestra el desglose y la media aplicada. |
| `AC10` | Unitaria (`backup.test.ts`, `store.test.ts`) + Build | Exportación/importación JSON con y sin `scheduledShifts`, merge deduplicado, hidratación segura, tests en verde y `npm run build` exitoso. |

---

## Riesgos y mitigaciones

- **Riesgo:** Que las celdas del calendario en pantallas móviles estrechas (`375px`) desborden horizontalmente al añadir la indicación de día agendado. → **Mitigación:** Mantener `min-w-[44px]` y contenido compacto de 1 línea (`Agend.` o indicador de color + borde discontinuo `border-dashed`) sin aumentar el ancho de columna ni usar textos largos dentro de las celdas.
- **Riesgo:** Que el usuario agende un día de un evento y luego borre el evento archivado dejando referencias huérfanas. → **Mitigación:** `deleteEvent` limpia los `scheduledShifts` de ese `eventId`, y tanto `CalendarView` como `computeCycleAnalytics` ignoran defensivamente cualquier `ScheduledShift` cuyo evento no exista.
- **Riesgo:** Que un usuario tenga días agendados en fechas pasadas que olvidó registrar y eso infle la proyección futura. → **Mitigación:** En ciclos en curso solo entran en `plannedDaysCount` los días agendados con `date >= todayIso`, mientras que en Calendario los días pasados siguen visibles con etiqueta «Horario pendiente» para recordarlos o eliminarlos.
- **Riesgo:** Romper backups JSON o el estado guardado en `localStorage` de usuarios actuales. → **Mitigación:** `scheduledShifts` es opcional en `ShiftLogDatabase` (v1) y `hydratePersistedShiftState` inicializa `[]` por defecto cuando no existe en `localStorage`.

---

## Alternativas descartadas

- **Unificar turnos reales y agendados en `ShiftRecord` con `startTime?: string` y `status: 'worked' | 'scheduled'`:** → Descartado porque obligaría a introducir condicionales de filtrado en todos los componentes y utilidades existentes (`ShiftList`, `CycleSummaryHero`, `CategoryBreakdown`, `SixCyclesChart`, `exporters.ts`, `PrintableReport`) y debilitaría la invariante de inmutabilidad histórica (`snapshot`/`computed` siempre válidos en `ShiftRecord`).
- **Añadir un modo «Solo agendar» dentro de `ShiftFormSheet`:** → Descartado por el usuario y por ergonomía: agendar 8 o 15 días conocidos de un tirón es mucho más rápido en una cuadrícula mensual multi-selección que enviando el formulario día por día.
- **Calcular la media usando únicamente los turnos del ciclo actual:** → Descartado porque a principio de mes (o tras el primer día trabajado) la muestra del mes actual sería muy pequeña o vacía; usar el historial completo de ese evento estabiliza la estimación desde el día 1 del ciclo.
