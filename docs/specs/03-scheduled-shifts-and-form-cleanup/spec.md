---
id: "03-scheduled-shifts-and-form-cleanup"
title: "Turnos agendados por evento y limpieza visual de Registrar turno"
status: done
rigor: "spec-first"
profile: "standard"
created: "2026-12-09"
updated: "2026-12-09"
---

# Spec: Turnos agendados por evento y limpieza visual de Registrar turno (Feature 03)

> Esta especificación define el **qué** y el **por qué**, nunca el **cómo** técnico.

## Por qué / Contexto

Tras el uso real de **Shift Log** en un trabajo a tiempo parcial compaginado con estudios, han surgido dos mejoras concretas:

1. **Limpieza visual en el formulario «Registrar turno»:** La cabecera muestra una frase explicativa prescindible y la barra inferior de previsualización incluye la etiqueta de redondeo (p. ej. «Redondeo a 15 min»), añadiendo ruido innecesario en el uso diario.
2. **Planificación de días de trabajo sin horario confirmado:** Es habitual conocer con semanas o meses de antelación qué días exactos se va a trabajar en un evento hasta su finalización, pero recibir la hora concreta de entrada y salida con poca antelación. Actualmente la aplicación solo permite registrar turnos con horario cerrado, lo que genera dos limitaciones:
   - No existe un recordatorio visual en el calendario con los días ya asignados para un evento.
   - La pestaña **Predicciones** proyecta el cierre del mes extrapolando el ritmo diario sobre todos los días restantes del ciclo, lo que distorsiona la estimación cuando el trabajo se concentra en días puntuales conocidos de antelación (por ejemplo, haber trabajado los primeros días del mes y tener solo ciertos días concretos pendientes).

---

## Alcance incluido

1. **Retirada de textos superfluos en «Registrar turno»:**
   - Eliminar el texto descriptivo «Introduce el horario y verifica el cálculo neto instantáneo antes de guardar.» de la hoja de alta y edición de turno.
   - Eliminar la etiqueta de modo de redondeo (p. ej. «Redondeo a 15 min» / «Redondeo a 30 min») de la previsualización inferior de la hoja de alta y edición de turno, manteniendo intacto el cálculo de redondeo configurado en cada evento.
2. **Agendado en bloque de días por evento (sin horario):**
   - Permitir seleccionar un evento activo y marcar o desmarcar múltiples días en un calendario navegable por meses (pudiendo abarcar varios meses en la misma sesión de selección).
   - Acceso directo desde dos puntos: un botón **«Agendar días»** en la pestaña **Calendario** y un botón **«Agendar días»** en cada evento activo dentro de **Ajustes > Eventos**.
3. **Recordatorio visual y conversión a turno real en Calendario:**
   - Diferenciar visualmente en la cuadrícula mensual del calendario los días con turnos agendados sin horario frente a los días con turnos ya trabajados, incluyendo su explicación en la leyenda del calendario.
   - Integrar los días agendados del mes visible en la barra del día seleccionado y en la agenda mensual inferior con el distintivo explícito **«Sin horario» / «Agendado»**.
   - Permitir pulsar **«Registrar horario»** sobre cualquier día agendado para abrir «Registrar turno» pre-rellenado con ese evento y esa fecha; al guardar el turno real, el recordatorio agendado correspondiente se sustituye automáticamente.
   - Permitir quitar individualmente un recordatorio agendado desde el calendario.
4. **Predicciones basadas en días agendados y media histórica del evento:**
   - Estimar las horas e importe neto de cada día agendado pendiente usando la media histórica de todos los turnos ya registrados de ese mismo evento (con respaldo a la primera plantilla rápida del evento o 6 horas × tarifa neta del evento si aún no tiene turnos previos).
   - Cuando existan días agendados pendientes en el ciclo activo, calcular el **Cierre estimado del ciclo** como la suma exacta de lo ya devengado hasta hoy más los turnos futuros con horario fijo más la estimación de los días agendados pendientes, sin inflarlo con el ritmo diario sobre días libres.
   - Mostrar con claridad en **Estadísticas > Predicciones** el recuento, horas estimadas e importe estimado de los días agendados del ciclo, así como la base de cálculo utilizada.
5. **Persistencia local y compatibilidad en copias de seguridad:**
   - Guardar los días agendados en el almacenamiento local del dispositivo e incluirlos en la exportación e importación de copias de seguridad JSON manteniendo plena compatibilidad con copias anteriores que no los contengan.

---

## Fuera de alcance (Qué NO construir)

- Notificaciones push del sistema operativo, alarmas sonoras o sincronización con calendarios externos (Google Calendar / Apple Calendar / `.ics`).
- Incluir los días agendados sin horario en los totales reales de la pestaña **Turnos**, en las métricas reales de **Estadísticas > Mes actual**, en **Estadísticas > Historial** ni en los informes exportados (CSV, PDF, TXT).
- Reglas de recurrencia automática compleja (p. ej. «cada tercer jueves salvo festivos»); la selección se realiza directamente sobre los días concretos en el selector mensual.
- Horarios aproximados o franjas horarias personalizadas por cada día agendado individual (las estimaciones se derivan automáticamente de la media histórica del evento).
- Cambio de divisas o sincronización en la nube.

---

## Reglas de negocio y casos límite

### RN1. Limpieza visual en el formulario de turno
- En la hoja inferior de creación («Registrar turno») y edición («Editar turno»):
  - No se muestra el subtítulo «Introduce el horario y verifica el cálculo neto instantáneo antes de guardar.».
  - En la barra inferior de previsualización en vivo se conservan el tiempo computable, la tarifa neta, el multiplicador, el mínimo garantizado (si existe) y los importes neto/bruto, pero se omite la etiqueta de redondeo (como «Redondeo a 15 min» o «Redondeo a 30 min»).
- La configuración y visibilidad del redondeo dentro de **Ajustes > Eventos** y su aplicación en el motor de cálculo no sufren ningún cambio.

### RN2. Naturaleza y unicidad de los días agendados
- Cada día agendado representa la previsión de trabajar un evento concreto en una fecha local (`YYYY-MM-DD`) con horario aún por confirmar.
- Solo puede existir un recordatorio agendado por pareja `(evento, fecha)`. En una misma fecha sí pueden coexistir días agendados de distintos eventos.
- Los días agendados no computan como horas ni ingresos reales en:
  - El resumen ni el listado de la pestaña **Turnos**.
  - Las métricas reales ni gráficos de **Estadísticas > Mes actual** e **Historial**.
  - Los informes exportables (CSV, PDF, TXT).

### RN3. Gestión en bloque e individual de días agendados
- Al abrir **«Agendar días»** desde **Calendario**, el usuario puede elegir cualquier evento activo y marcar o desmarcar días en uno o varios meses consecutivos antes de confirmar el guardado.
- Al abrir **«Agendar días»** desde un evento concreto en **Ajustes > Eventos**, ese evento queda preseleccionado y el selector muestra ya marcados los días previamente agendados para dicho evento, permitiendo añadir nuevos días o desmarcar existentes.
- Si no existen eventos activos, la interfaz informa de ello claramente con acceso a crear un evento.
- Si el usuario ya tiene un turno real registrado para ese mismo evento en una fecha concreta, el selector indica que ese día ya tiene turno registrado para evitar agendarlo de nuevo innecesariamente.
- Si se elimina definitivamente un evento archivado, se eliminan también los días agendados pendientes asociados a dicho evento.

### RN4. Representación en Calendario y conversión a turno real
- **Cuadrícula mensual:**
  - Los días con turnos agendados (y sin horas trabajadas ese día) muestran un borde diferenciado (discontinuo) y un marcador de color del evento con etiqueta breve («Agendado» o indicador claro sin horas).
  - Si un día tiene horas trabajadas reales y además un recordatorio agendado de otro evento, muestra las horas trabajadas y conserva el indicador del evento agendado.
  - La leyenda inferior del calendario incluye la muestra visual correspondiente a «Agendado».
- **Barra del día seleccionado y agenda mensual:**
  - Si el día seleccionado tiene recordatorios agendados, la barra rápida lo refleja junto al resumen del día y ofrece acción directa para registrar su horario o añadir otro turno.
  - La agenda inferior del mes visible integra tanto los días trabajados como los días agendados del mes, manteniendo el orden cronológico descendente (días más recientes o lejanos del mes arriba, o separados claramente dentro del mismo orden cronológico del mes) y mostrando en cada recordatorio: color y nombre del evento, distintivo «Agendado · Sin horario» (o «Horario pendiente» si la fecha es anterior a hoy), botón **«Registrar horario»** y botón para quitar el recordatorio.
- **Sustitución automática al registrar turno real:**
  - Al pulsar **«Registrar horario»** en un día agendado, se abre la hoja «Registrar turno» con ese evento y esa fecha ya seleccionados.
  - Al guardar cualquier turno real (ya sea desde «Registrar horario» o desde el alta normal de turno) cuya pareja `(evento, fecha)` coincida con un día agendado, dicho recordatorio agendado se elimina automáticamente.

### RN5. Estimación por media histórica del evento y cálculo de Predicciones
- **Estimación unitaria por evento `E`:**
  1. Si existen uno o más turnos reales registrados históricamente para el evento `E` (independientemente del mes o ciclo):
     - Minutos estimados por día agendado = media redondeada de los minutos computables de todos los turnos históricos de `E`.
     - Importe neto estimado por día agendado = media redondeada a 2 decimales del importe neto total de todos los turnos históricos de `E`.
  2. Si el evento `E` no tiene ningún turno real registrado todavía:
     - Si `E` tiene al menos una plantilla rápida, se usa la duración neta de su primera plantilla rápida (descontando su descanso no remunerado si aplica).
     - En caso contrario, se usan `360` minutos (`6 h`) por defecto.
     - Importe neto estimado = `(minutos estimados / 60) × tarifa neta del evento E`, redondeado a 2 decimales.
- **Días agendados computables en las predicciones de un ciclo:**
  - En un **ciclo en curso**: se incluyen todos los días agendados cuya fecha esté dentro del ciclo y sea **mayor o igual a hoy (`fecha >= hoy`)** (siempre que no exista ya un turno real del mismo evento en esa misma fecha). Los días agendados con fecha anterior a hoy no se proyectan como trabajo futuro.
  - En un **ciclo futuro**: se incluyen todos los días agendados cuya fecha pertenezca al ciclo.
  - En un **ciclo pasado**: no se proyectan días agendados; el cierre coincide con los turnos reales registrados.
- **Cálculo del «Cierre estimado del ciclo»:**
  - Si el ciclo (en curso o futuro) tiene **al menos un día agendado computable**:
    - `Cierre estimado neto = Devengado hasta hoy + Turnos futuros con horario fijo + Estimación neta de días agendados pendientes`.
    - `Cierre estimado minutos = Trabajado hasta hoy + Minutos futuros con horario fijo + Minutos estimados de días agendados pendientes`.
    - No se aplica la extrapolación de ritmo diario sobre los días libres restantes.
  - Si el ciclo en curso **no** tiene días agendados computables:
    - Se conserva la proyección existente: `Devengado hasta hoy + max(ritmo diario hasta hoy × días restantes, turnos futuros con horario fijo)`.
- **Presentación en `Estadísticas > Predicciones`:**
  - Se visualiza de forma explícita el bloque de días agendados pendientes del ciclo (número de días, importe neto estimado y horas estimadas) diferenciándolo o desglosándolo claramente respecto a los turnos con horario ya confirmado.
  - Se indica el origen de la estimación (p. ej. «Proyección basada en tus días agendados y media por evento» cuando hay días agendados, frente a «Estimación basada en tu ritmo diario real» cuando no los hay), mostrando una nota breve con la media aplicada por evento cuando proceda.

### RN6. Persistencia local y copias de seguridad JSON
- Los días agendados se almacenan localmente junto al resto de datos de la aplicación.
- Al exportar una copia de seguridad JSON (`version: 1`), se incluyen los días agendados.
- Al importar una copia de seguridad JSON creada antes de esta versión (sin días agendados), la validación es exitosa y se inicializa la lista vacía sin errores.
- Al restaurar en modo «Combinar», los días agendados de ambas fuentes se fusionan evitando duplicados para la misma pareja `(evento, fecha)`.

---

## Criterios de aceptación

- [x] **AC01 (Limpieza de «Registrar turno»):** Al abrir la hoja «Registrar turno» (para crear o editar), no aparece el texto «Introduce el horario y verifica el cálculo neto instantáneo antes de guardar.» ni ninguna etiqueta de redondeo como «Redondeo a 15 min» en la barra inferior, mientras el cálculo de redondeo del evento sigue aplicándose correctamente.
- [x] **AC02 (Agendado en bloque desde Calendario):** Desde la pestaña **Calendario** puedo abrir «Agendar días», elegir un evento activo, marcar o desmarcar varios días navegando por uno o varios meses y guardarlos en bloque.
- [x] **AC03 (Agendado desde Ajustes > Eventos):** Desde **Ajustes > Eventos**, cada evento activo muestra un botón «Agendar días» que abre el selector con ese evento preseleccionado y sus días ya agendados marcados para editarlos en bloque.
- [x] **AC04 (Indicador visual y leyenda en Calendario):** En la cuadrícula mensual del calendario, los días agendados sin horario se distinguen visualmente de los días trabajados (borde discontinuo y color del evento) y la leyenda del calendario explica este indicador.
- [x] **AC05 (Agenda del mes y eliminación individual):** Los días agendados del mes visible aparecen en la barra rápida del día seleccionado y en la agenda inferior del calendario con el distintivo «Agendado · Sin horario» (o «Horario pendiente» si ya pasaron) y opción para quitarlos.
- [x] **AC06 (Conversión automática a turno real):** Al pulsar «Registrar horario» en un día agendado, se abre «Registrar turno» con el evento y la fecha pre-rellenados; al guardar el turno real, el recordatorio agendado para ese evento y fecha se elimina automáticamente.
- [x] **AC07 (Aislamiento de totales reales):** Agendar días sin horario no altera los totales de **Turnos**, **Estadísticas > Mes actual**, **Estadísticas > Historial** ni los informes exportados (CSV, PDF, TXT).
- [x] **AC08 (Media histórica por evento en Predicciones):** Cada día agendado pendiente se estima usando la media histórica de minutos e importe neto de todos los turnos registrados en ese mismo evento, y si el evento aún no tiene turnos, recurre a su primera plantilla rápida o a 6 h × tarifa neta del evento.
- [x] **AC09 (Cierre estimado exacto con días agendados):** Cuando el ciclo tiene días agendados pendientes (`fecha >= hoy`), **Estadísticas > Predicciones** calcula el cierre estimado como la suma de lo devengado hasta hoy + turnos futuros confirmados + estimación de los días agendados pendientes (sin inflar por días libres), mostrando claramente dicho desglose y la base de cálculo.
- [x] **AC10 (Compatibilidad JSON, diseño OLED y suite verde):** Los días agendados se persisten en local y se exportan/importan en backups JSON manteniendo compatibilidad con backups antiguos sin ese campo; se respetan estrictamente `DESIGN.md` (Dark Mode OLED, `JetBrains Mono` con `tabular-nums`, áreas táctiles `>= 44x44px`, sin gradientes ni emojis) y pasan tanto los tests como el build de producción.

---

## Preguntas abiertas

Ninguna (decisiones clave de alcance, entradas de agendado, cálculo de media, fórmula de predicción y sustitución automática confirmadas con el usuario).
