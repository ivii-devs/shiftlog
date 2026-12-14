---
id: "04-payroll-rates-recalc-and-calendar-polish"
title: "Retención sobre bruto, recálculo por ciclo, cierre real de nómina y limpieza del calendario"
status: done
rigor: "spec-first"
profile: "standard"
created: "2026-12-14"
updated: "2026-12-14"
---

# Spec: Retención sobre bruto, recálculo por ciclo, cierre real de nómina y limpieza del calendario (Feature 04)

> Esta especificación define el **qué** y el **por qué**, nunca el **cómo** técnico.

## Por qué / Contexto

Al contrastar el cálculo estimado de **Shift Log** con una nómina real surgen tres necesidades concretas de uso puntual (normalmente una vez al mes o al detectar un cambio de retención):

1. **Pérdida de precisión al introducir solo la tarifa neta en euros:** Cuando la empresa paga una tarifa bruta fija (p. ej. `9,81 €/h`) y aplica un porcentaje de retención real (p. ej. `6,50 %` de Seguridad Social con `0 %` de IRPF), la tarifa neta real tiene más de dos decimales (`9,17235 €/h`). Truncarla a dos decimales (`9,17 €/h`) acumula desviaciones de céntimos a lo largo del ciclo y obliga a recalcular manualmente la tarifa neta cada vez que varía la retención.
2. **Recálculo tedioso al corregir una tarifa o retención a final de mes:** Si durante el mes se registraron turnos con una retención estimada incorrecta, hoy es necesario abrir y actualizar cada turno uno a uno para recalcular el ciclo.
3. **Ausencia de referencia informativa del cobro real de nómina:** Al recibir el ingreso real de un evento en un ciclo, no existe un lugar discreto donde anotar cuánto se cobró realmente, ver la desviación frente a lo estimado ni deducir automáticamente la retención real aplicada para ajustar el evento de cara a futuros meses.
4. **Ruido visual redundante en el calendario:** Las celdas de días agendados muestran el texto `Plan` además del borde discontinuo gris y el indicador hueco del color del evento, resultando redundante.

Todas las capacidades de retención, recálculo en lote y cierre real deben integrarse de forma **discreta dentro de la configuración de cada evento**, manteniendo limpio y ágil el uso diario de la aplicación.

---

## Alcance incluido

1. **Modo de tarifa «Bruto + % retención» en cada evento:**
   - Añadir un selector compacto de modo en el bloque de tarifas de cada evento:
     - **Neto directo** (comportamiento actual: tarifa neta obligatoria y tarifa bruta opcional).
     - **Bruto + % retención** (tarifa bruta obligatoria y un único porcentaje total de retención, mostrando en vivo la tarifa neta resultante).
   - Conservar precisión completa en el cálculo derivado de neto a partir de bruto y `%` de retención sin truncar la tarifa por hora a dos decimales.
2. **Bloque plegable discreto «Nómina y ajustes de ciclo» al editar un evento:**
   - Situado al final del editor de un evento existente y **cerrado por defecto** para no entorpecer la edición habitual.
   - Contiene un selector de ciclo (con los ciclos que tengan turnos registrados de ese evento, preseleccionando el ciclo activo o el más reciente) compartido por dos herramientas puntuales:
     - **Recálculo en lote por ciclo:** muestra una previsualización con el número de turnos afectados y los importes antes/después usando las tarifas actualmente introducidas en el formulario. Al confirmar, actualiza solo las tarifas económicas y multiplicadores de los turnos de ese evento en el ciclo seleccionado, preservando intactos fechas, horarios, descansos, modo de redondeo, mínimo garantizado, pluses fijos, gastos/suplidos y notas.
     - **Cierre real de nómina (referencia informativa):** permite registrar, editar o eliminar el importe neto real cobrado para ese evento en el ciclo elegido. Calcula y muestra automáticamente la desviación en euros frente al estimado y la retención real deducida en porcentaje, ofreciendo un botón discreto para copiar esa retención a la tarifa del evento.
3. **Visibilidad discreta de la nómina real (estrictamente informativa):**
   - El importe real de nómina **no modifica** los totales estimados del ciclo, las metas, los gráficos ni los importes individuales de los turnos.
   - Únicamente cuando un ciclo tiene al menos una nómina real registrada, se muestra una fila discreta de referencia (cobro real y desviación) en **Estadísticas > Mes actual** (dentro de la comparativa Bruto vs. Neto) y en los informes exportables (CSV, TXT e impresión/PDF).
4. **Limpieza visual en el calendario:**
   - Eliminar el texto `Plan` de las celdas con turnos agendados sin horas trabajadas en la cuadrícula mensual del calendario, conservando el borde discontinuo gris, el indicador hueco de color del evento y la etiqueta accesible para lectores de pantalla.
5. **Persistencia local y compatibilidad en copias de seguridad JSON:**
   - Persistir el modo de tarifa, porcentaje de retención y registros de nómina real en el dispositivo e incluirlos en copias de seguridad JSON (`version: 1`), manteniendo plena compatibilidad hacia atrás con copias anteriores.

---

## Fuera de alcance (Qué NO construir)

- Desglose obligatorio de la retención en múltiples impuestos o tramos legales (Seguridad Social, MEI, IRPF por tramos autonómicos); se utiliza un único porcentaje total configurable por el usuario.
- Alteración de los totales estimados del ciclo, metas mensuales, evolución de 6 ciclos, predicciones o filas de turnos individuales al registrar un cobro real de nómina.
- Recálculo masivo automático de todos los ciclos históricos de golpe sin elegir ciclo concreto.
- Modificación de horarios, descansos, redondeo o mínimo garantizado de turnos pasados al ejecutar el recálculo en lote.
- Generación de nóminas legales oficiales ni sincronización con bancos o servicios externos.

---

## Reglas de negocio y casos límite

### RN1. Modos de tarifa y precisión de retención
- Cada evento admite dos modos de configuración tarifaria:
  - **`Neto directo` (por defecto en eventos existentes):** requiere tarifa neta `> 0 €`; la tarifa bruta es opcional (si se omite, el bruto equivale al neto).
  - **`Bruto + % retención`:** requiere tarifa bruta `> 0 €` y porcentaje de retención en el rango `0 %` a `99,99 %` (incluyendo `0 %`).
- En modo `Bruto + % retención`, la tarifa neta derivada por hora es `tarifaBruta × (1 - retencion / 100)` conservando precisión completa en el cálculo por turno (`importeNetoBase = importeBrutoBase × (1 - retencion / 100)`), redondeando a dos decimales únicamente el importe final del turno.
- Los pluses fijos y gastos/suplidos del turno mantienen su comportamiento actual sin verse alterados por la retención horaria.
- Al editar un turno individual de un evento cuya tarifa, bruto o porcentaje de retención haya cambiado respecto a la instantánea histórica del turno, sigue ofreciéndose la casilla para actualizar ese turno a la tarifa actual del evento.

### RN2. Discreción y estructura del bloque «Nómina y ajustes de ciclo»
- El bloque plegable **«Nómina y ajustes de ciclo»** solo aparece al editar un evento ya existente y se muestra **contraído por defecto**.
- Al desplegarlo, si el evento no tiene turnos registrados todavía, se muestra un estado informativo breve indicando que aparecerán opciones cuando existan turnos registrados en algún ciclo.
- Cuando existen turnos del evento en uno o más ciclos, el selector lista dichos ciclos ordenados del más reciente al más antiguo, seleccionando inicialmente el ciclo activo si contiene turnos de ese evento o, en su defecto, el ciclo más reciente con turnos del evento.

### RN3. Recálculo en lote por ciclo
- Dentro del bloque desplegable, para el ciclo seleccionado:
  - Se calcula en vivo la previsualización usando las tarifas y multiplicadores actualmente presentes en el formulario del evento (para evitar tener que guardar, cerrar y volver a abrir el editor).
  - La previsualización muestra el número de turnos afectados y el total neto (y bruto si varía) antes y después del recálculo.
- Si los datos tarifarios del formulario no son válidos (p. ej. bruto `<= 0` o retención fuera de rango), el recálculo queda bloqueado mostrando el motivo de validación.
- Al confirmar el recálculo:
  - Se guardan los cambios del evento para mantener coherencia con los turnos recalculados.
  - Se actualizan exclusivamente los parámetros económicos de la instantánea de cada turno del evento en ese ciclo (tarifa neta, tarifa bruta, `%` de retención si aplica y multiplicador correspondiente al tipo de jornada de cada turno) y se recalculan sus totales.
  - Se preservan sin cambios fecha, hora de entrada/salida, descanso, tipo de jornada, modo de redondeo, mínimo garantizado, plus fijo, gasto/suplido y nota de cada turno.
  - Los turnos de otros ciclos o de otros eventos permanecen intactos.

### RN4. Cierre real de nómina por evento y ciclo (estrictamente informativo)
- Para cada pareja `(evento, ciclo)` puede registrarse un único importe neto real cobrado (`>= 0 €`, redondeado a 2 decimales), que puede editarse o eliminarse en cualquier momento.
- Con un importe real introducido (ya sea en edición o guardado), el bloque muestra automáticamente:
  - **Desviación frente al estimado:** `cobroReal - netoEstimadoEventoEnCiclo` con signo explícito (`+` / `-`).
  - **Retención real deducida (%):** cuando el bruto estimado del evento en ese ciclo es `> 0 €` y `0 <= cobroReal <= brutoEstimado`, se calcula `((brutoEstimado - cobroReal) / brutoEstimado) × 100` redondeado a 2 decimales, junto con la tarifa neta real por hora si hay horas computables. Si `cobroReal > brutoEstimado`, se omite el porcentaje deducido para no mostrar retenciones negativas incoherentes.
  - **Acción discreta «Usar X,XX % en este evento»:** cuando existe una retención real deducida válida (`0 %` a `99,99 %`), permite copiar ese porcentaje al bloque de tarifas del formulario activando automáticamente el modo `Bruto + % retención` (si el evento carecía de tarifa bruta, toma la tarifa bruta estimada del ciclo o mantiene el foco para completarla).
- **Aislamiento de métricas:** Registrar, modificar o eliminar un cobro real de nómina **nunca altera** los totales estimados del ciclo, progreso de metas, desglose por categoría, gráficos de actividad/historial, predicciones ni importes de turnos individuales.
- **Visibilidad discreta fuera de Ajustes:**
  - En **Estadísticas > Mes actual** (dentro de la tarjeta **Comparativa Bruto vs. Neto**), solo si el ciclo visible tiene al menos un registro de nómina real, se añade una fila secundaria discreta con el cobro real registrado y su desviación frente al estimado de los eventos cerrados (indicando «parcial» si en el ciclo hay otros eventos con turnos que aún no tienen nómina registrada).
  - En los informes exportados (CSV, TXT e impresión/PDF), solo cuando existan registros de nómina real aplicables al ciclo y filtro de categoría seleccionados, se añaden líneas informativas con el cobro real registrado y su desviación.
- Al eliminar definitivamente un evento archivado, se eliminan también sus registros de nómina real asociados.

### RN5. Limpieza visual del calendario
- En la cuadrícula mensual de **Calendario**, las celdas de días con turnos agendados y `0` minutos trabajados no muestran el texto `Plan`.
- Dichas celdas conservan el borde discontinuo gris, el fondo atenuado, el indicador hueco de color de cada evento agendado y el atributo `aria-label` con el número de turnos agendados.

### RN6. Persistencia local y copias de seguridad JSON
- Los nuevos campos de evento (`rateMode`, `withholdingPct`), instantánea de turno (`withholdingPctSnap`) y la colección de cierres de nómina (`cyclePayrolls`) se guardan en almacenamiento local y se incluyen en la exportación JSON (`version: 1`).
- Los archivos JSON anteriores a esta versión (sin dichos campos) se validan e importan sin errores, aplicando valores por defecto retrocompatibles (`rateMode: 'net'`, `cyclePayrolls: []`).
- En restauración modo «Combinar», los cierres de nómina se fusionan sin duplicados por clave `(evento, ciclo)` conservando la actualización más reciente.

---

## Criterios de aceptación

- [x] **AC01 (Modo Bruto + % retención con precisión completa):** En el editor de eventos puedo alternar entre «Neto directo» y «Bruto + % retención»; al configurar `9,81 €/h` brutos y `6,50 %` de retención, el formulario previsualiza la tarifa neta derivada y los turnos creados calculan el neto sobre el bruto sin truncar la tarifa por hora a 2 decimales (p. ej. `53,5 h` producen `524,84 €` brutos y `490,72 €` netos).
- [x] **AC02 (Compatibilidad de edición individual de turnos):** Al editar un turno histórico de un evento cuya retención o tarifa ha cambiado, se detecta la diferencia histórica y marcar «Actualizar este turno a la tarifa actual del evento» recalcula correctamente su instantánea con el nuevo porcentaje de retención.
- [x] **AC03 (Panel plegable discreto cerrado por defecto):** Al editar un evento existente, el bloque «Nómina y ajustes de ciclo» aparece contraído por defecto al final del formulario; al crear un evento nuevo no se muestra.
- [x] **AC04 (Recálculo en lote por ciclo con previsualización):** Desplegando «Nómina y ajustes de ciclo», puedo elegir un ciclo con turnos de ese evento, ver cuántos turnos cambian y el neto antes/después usando las tarifas actuales del formulario, y confirmar el recálculo actualizando solo tarifas económicas y multiplicadores sin alterar horarios, descansos, redondeo, mínimo garantizado, pluses, gastos, notas ni turnos de otros ciclos o eventos.
- [x] **AC05 (Cierre real de nómina informativo y deducción de retención):** En el mismo panel puedo guardar o eliminar el cobro real de un evento en un ciclo, ver automáticamente la desviación (€) y la retención real deducida (%), y pulsar el botón discreto para copiar esa retención al modo «Bruto + % retención» del evento.
- [x] **AC06 (Aislamiento de totales y visualización discreta):** Guardar un cobro real de nómina no modifica los totales estimados en **Turnos**, metas, gráficos ni turnos individuales; cuando el ciclo tiene nómina registrada, aparece de forma discreta el cobro real y su desviación en **Estadísticas > Mes actual (Bruto vs. Neto)** y en los informes exportados (CSV, TXT e impresión/PDF), y desaparece si no hay nómina registrada.
- [x] **AC07 (Eliminación del texto «Plan» en Calendario):** En la cuadrícula mensual de **Calendario**, las celdas de días agendados sin turnos trabajados ya no muestran el texto `Plan`, conservando el borde discontinuo, el indicador hueco de color del evento y el `aria-label` accesible.
- [x] **AC08 (Compatibilidad JSON, diseño OLED y verificación completa):** Los datos nuevos persisten en local y se exportan/importan en backups JSON manteniendo compatibilidad total con copias antiguas; la interfaz cumple estrictamente `DESIGN.md` (Dark Mode OLED, `JetBrains Mono` con `tabular-nums`, áreas táctiles `>= 44x44px`, sin gradientes ni emojis, *sentence case* sin raya larga) y pasan tanto toda la suite de tests como el build de producción.

---

## Preguntas abiertas

Ninguna (todas las decisiones de alcance, modo de retención, alcance del recálculo en lote, carácter informativo del cierre de nómina, ayudas de deducción y ubicación discreta han sido confirmadas con el usuario mediante entrevista previa).
