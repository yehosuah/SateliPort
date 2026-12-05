# Workflow de logística para SateliPort

El piloto sigue **escalas de portacontenedores en Santo Tomás de Castilla** con fuentes gratuitas y sin convenios. Usa el mismo registro para dos recorridos. En **seguimiento operativo**, responde qué publicó el puerto, cuándo se observó y qué cambió desde el corte anterior. En **investigación histórica**, reconstruye los hitos de una escala cerrada y calcula las duraciones que sus fuentes permiten comprobar. Los hitos por carga se incorporan para casos individuales con evidencia disponible.

Este workflow aplica el [workflow base de Codex](../workflow-codex.md). Consume los cortes y recibos del piloto de archivo OSINT. Visión satelital aporta la observación por pasada. Market Intelligence aporta la decisión y la prueba con el operador. Logística define los hitos, sus métricas y la evidencia que permite publicarlas.

## Modelos y herramientas

| Trabajo | Punto de partida |
| --- | --- |
| Diseñar el contrato de escalas, reconciliar relojes o resolver diferencias de significado entre fuentes | **GPT-6.2 Astra**, esfuerzo medio. Subir el esfuerzo si la ambigüedad cambia un indicador o una decisión. |
| Implementar o comprobar una mejora acotada, como consultar un corte o recalcular permanencia | **GPT-6.2 Sol**, esfuerzo medio. Subirlo si el diagnóstico requiere varias iteraciones. |
| Inspeccionar un indicador o captura que carece de lectura estructurada | **GPT-6.1 Terra**, si está disponible. Para extracciones repetibles, preferir la exportación oficial o el conector autorizado. |
| Resumir evidencia ya verificada o extraer un campo con esquema estable cuando haga falta un modelo | **GPT-6 Luna**. Para una transformación determinista, usar código y pruebas. |
| Revisar un cambio que altera una afirmación portuaria | **GPT-6.2 Astra** en un contexto separado, con la base, el diff y la evidencia. |

La selección se hace según el [workflow base](../workflow-codex.md#modelos-y-herramientas) y la disponibilidad de la cuenta. La consulta, la asociación de registros y las fórmulas se verifican con evidencia y código reproducible.

## Fuentes y alcance de la evidencia

| Fuente | Uso en el piloto | Evidencia disponible y límite |
| --- | --- | --- |
| [Situación de Puerto de EMPORNAC](https://logistic.santotomasport.com.gt/ords/r/ws_tablero/situacion-puerto/home) | Comparar cortes de los estados publicados de anuncio, confirmación, fondeo interno o externo, atraque y zarpe. | Se verificó la vista pública. La cadencia de publicación y la disponibilidad de identificadores por fila se comprueban al seguir una escala. |
| [Estadísticas de EMPORNAC](https://logistic.santotomasport.com.gt/ords/r/ws_tablero/tablero-principal-empornac119111118/home) | Buscar el listado de viajes y, cuando estén disponibles, sus toques e indicadores. Los agregados del tablero sirven para contrastar unidades y perímetros. | En una muestra local intencional, ocho de doce escalas devolvieron detalle y sus permanencias publicadas conciliaron. Las cuatro de enero de 2020 carecían de detalle por la ruta probada. La zona horaria de las vistas de detalle quedó sin confirmar. La captura original se conserva fuera del repositorio. |
| [Servicios de EMPORNAC](https://santotomasport.com.gt/) y [estudio de levante de la SAT](https://mag.wcoomd.org/es/magazine/wco-news-109-edicion-1-2026/trs-guatemala/) | Documentar el recorrido de una carga conocida y el tramo atribuible a la aduana. | El puerto ofrece trazabilidad por número de contenedor o de BL (conocimiento de embarque), e indica que el sistema de citas de exportación requiere credenciales. El estudio de aduanas aporta metodología. La cobertura de eventos de importación por contenedor se verifica caso por caso. |
| Sentinel-1 y Sentinel-2 | Adjuntar una imagen pertinente para revisar lo visible en un instante. Registrar sensor, hora de adquisición, disponibilidad, zona y área observable. | El repositorio ya conserva cobertura por pasada. La geometría de fondeo de Santo Tomás es provisional y la propuesta V2 sigue inactiva. [Cobertura y límites](../coverage.md) |
| AIS y Global Fishing Watch | Corroboración eventual si existen posiciones fechadas, correspondencia y derechos compatibles. | El conector de GFW recupera intervalos de visita y se conserva como referencia de investigación. Su API restringe el uso comercial. AIS Stream anunció el cierre de su API el 31 de diciembre de 2026 UTC. El diseño del piloto toma los estados de EMPORNAC. [Conector GFW](../gfw-connection.md) · [Condiciones GFW](https://api-doc.globalfishingwatch.org/our-apis/documentation/docs/license-rate-limits) · [Aviso de AIS Stream](https://aisstream.io/documentation) |

Por fuente, registrar qué se puede consultar, conservar, transformar y entregar. Anotar cadencia observada, estabilidad de acceso, condiciones de uso y dependencia por campo. Vincular cada afirmación al recibo del corte o a la referencia del detalle. Mantener originales, números de contenedor o BL entregados para un caso y credenciales en el volumen local. Usar ejemplos sintéticos en Git.

## Eventos y métricas por escala

La unidad es **una escala en un puerto**, con uno o más toques. Conservar puerto, terminal o atracadero cuando se conozca, identificador de viaje de EMPORNAC, identificador de toque, buque y referencias de la fuente. Si el tablero en vivo carece de viaje o toque, registrar el vínculo como candidato y resolverlo con el listado o el detalle. Conservar la justificación del enlace. Un nombre parecido, por sí solo, deja la relación pendiente.

Cada versión separa el texto original, el instante en que se observó el corte y la hora declarada por la fuente. Para el hito, distinguir previsión, plan, hecho reportado e inferencia. Para comparar fuentes, usar zona horaria y precisión confirmadas. Si falta la zona horaria, preservar el valor sin convertirlo a UTC. Un cambio visible entre dos cortes acota cuándo **se observó** la transición publicada. El instante físico puede ser anterior. Una fila ausente deja el estado desconocido. [Referencia de eventos de DCSA](https://reference.dcsa.org/content/standards/releases/port-call/v2/pc-v2-use-cases)

| Hito o medida | Regla |
| --- | --- |
| Anuncio, confirmación y revisiones | Guardar cada previsión con la fecha en que estuvo disponible. Medir desviación únicamente contra la previsión conservada antes del evento y para el mismo punto de referencia. |
| Arribo y fondeo | Guardar el punto y el evento descritos por la fuente. Calcular tiempo hasta atraque como atraque real menos arribo real al punto definido. Solo llamar **tiempo en fondeo** al intervalo entre entrada y salida verificadas del fondeo. |
| Atraque y desatraque | Calcular permanencia en muelle para cada toque con desatraque real menos atraque real. Una fecha sin hora permite análisis por día. Un cambio de muelle queda como otro toque. |
| Inicio y fin de carga o descarga | Calcular duración de la ventana de operación si hay ambos extremos. Conservar las horas efectivas y las demoras como campos propios, con el denominador y definición de la fuente. |
| Zarpe o salida del puerto | Calcular permanencia total como salida real menos entrada real, con perímetro y relojes comparables. Distinguir la última aparición en el tablero del evento de salida explícito. |

En seguimiento, mostrar última consulta exitosa, edad del dato cuando se pueda calcular y cambios con respaldo. En el histórico, reportar escalas elegibles, presencia de detalle y número de pares de eventos válidos por métrica. Usar la mediana y, si la muestra soporta el cálculo, percentiles por tipo de operación y perímetro. Mantener separados los resultados provisionales y los conciliados. Las comparaciones entre terminales requieren perímetros, poblaciones y denominadores equivalentes.

## Eventos y métricas por carga

Para la carga agregada de una escala, conservar **carga, descarga, bruto, tapas, neto y movimientos por tipo de grúa** en sus unidades originales cuando estén disponibles. Los movimientos, los contenedores físicos, los TEU y las toneladas son unidades distintas. En la muestra local, carga más descarga coincidió con el neto en uno de ocho casos, y la duración de atraque mostrada reprodujo la tasa de atraque en cero de ocho. Conservar los valores publicados y marcar la diferencia para revisión. Calcular productividad únicamente con movimientos y tiempo cuyo significado se haya conciliado.

Para un caso individual, usar el contenedor o BL autorizado para la revisión y el viaje o toque comprobado. Un BL puede agrupar varios contenedores, y un mismo contenedor puede participar en distintos embarques. Separar los eventos de cada unidad y su visita. La secuencia orienta la búsqueda de evidencia. Las liberaciones documentales pueden tramitarse en paralelo.

| Tramo de importación | Referencia y medida |
| --- | --- |
| Descarga y disponibilidad en terminal | EMPORNAC registra eventos del contenedor. Separar descarga de disponibilidad física. Medir desde descarga solo si consta el hito del contenedor y su hora. |
| Retención o levante aduanero | Usar la referencia de la SAT. Definir el hito inicial y medir hasta el levante registrado. Identificar retenciones y su actor cuando lo indique una fuente. |
| Liberación de naviera y disponibilidad para entregar | Registrar por separado autorización de la naviera y habilitación de la terminal si existen. Un levante de la SAT deja esas otras condiciones por verificar. |
| Coordinación de transporte y salida | Conservar cita o autorización de retiro cuando aplique y el evento real de salida de puerta. Medir descarga a salida y levante a salida solo con ambos extremos comprobados. El cierre de la escala del buque deja el retiro por verificar. |

Cuando falte evidencia, devolver **no disponible** y la razón. Separar almacenaje de la terminal, demurrage y detention de la naviera. Cualquier cálculo de exposición a cargos requiere vigencia, días libres, reloj contractual, responsable de pago y factura o tarifa del caso. Las duraciones del buque quedan fuera de ese cálculo. [Ejemplo de condiciones publicadas para Guatemala](https://www.maersk.com/local-information/latin-america/guatemala/import)

## Cómo llevar una mejora a revisión

1. **Definir.** Elegir un puerto, una métrica o decisión, su unidad, una hora límite y la referencia que permitiría comprobarla.
2. **Fijar la base.** Registrar commit, fuente, corte, terminal y regla de enlace. Usar una rama dedicada en SateliPort y partir del contrato de archivo que mantiene OSINT.
3. **Construir un tramo completo.** Consumir un corte conservado, vincularlo con una escala, mostrar qué se sabía a esa hora y reconciliar su cierre con el indicador disponible. Adjuntar Sentinel solo con una pasada pertinente y observable. En una reconstrucción operativa, probar también que la imagen estaba disponible antes del corte.
4. **Verificar.** Repetir la importación del corte, ensayar correcciones de fuente, cambios de muelle, filas desaparecidas y relojes sin zona. Comparar conteos y duraciones con un caso real por la entrada normal. Ejecutar las pruebas y lint aplicables del workflow base. Si cambia un contrato o una métrica, revisarla en un contexto nuevo. Comprobar que un registro posterior o de otra escala quede excluido, que los faltantes conserven su estado y que la evidencia permita reconstruir el resultado. Registrar comandos, resultados e incógnitas.
5. **Entregar.** Abrir un PR con alcance, pruebas y datos que quedaron sin comprobar. Mantener la consulta manual y acotada hasta que el piloto de archivo acredite cadencia, estabilidad y condiciones de uso para automatizar.

## Prueba con un operador en Guatemala

Elegir a un agente de carga o coordinador de importaciones que atienda Santo Tomás. La decisión inicial propuesta es **qué fecha preliminar de recepción comunicar al cliente y cuándo revisarla**. Registrar la hora límite, el itinerario y los canales que el operador usa hoy. Preparar un caso histórico con los datos efectivamente disponibles al corte. Mantener el desenlace separado hasta recoger primero su decisión con el flujo habitual y luego con SateliPort.

Medir tiempo de consulta, decisión elegida y antelación disponible antes de avisar al cliente. Guardar el resultado sin atribuir ahorro o causalidad. Para aislar el aporte satelital, seleccionar antes de mirar resultados un caso con pasada y un control sin escena útil. Comparar el mismo corte con y sin imagen y registrar qué cambia. En el uso histórico, registrar también la distancia temporal entre el hito y la captura. Si surge una mejora que el operador reconoce, probarla en una próxima escala como observación paralela al proceso habitual.

## Criterios de aceptación

| Parte | Se acepta cuando |
| --- | --- |
| Seguimiento operativo | Una escala real tiene dos o más cortes consultables y termina con un evento de zarpe explícito. Su asociación con viaje y toque conserva evidencia. Reimportar el mismo corte produce el mismo resultado y un conflicto queda expuesto. El usuario puede consultar el texto y el reloj originales. |
| Investigación histórica | Un caso reproduce la permanencia publicada con entradas y salidas comparables. Un segundo caso incompleto conserva nulos y explica el dato faltante. El informe muestra denominadores, unidad, perímetro y exclusiones. |
| Métricas por carga | Un caso contrasta los movimientos publicados sin cambiar sus unidades. Si existe evidencia de contenedor, cada tiempo se puede reconstruir contra sus hitos y fuentes. Cuando falte acceso o un extremo, la métrica queda no disponible. |
| Valor incremental de Sentinel | Queda un contraste al mismo corte con y sin imagen, con sensor, instante, área observable y resultado de correspondencia. Identidad, espera o actividad indeterminadas siguen como tales. El caso sin evidencia mide una abstención. |
| Utilidad para el operador | Se registra el flujo habitual, la decisión con SateliPort y la diferencia que el operador puede explicar. Se valida utilidad operativa cuando el operador usa el resultado en una escala próxima y documenta si cambió su acción o su anticipación. Sin acceso a un operador, este criterio queda pendiente. |

Los criterios describen cómo verificar futuras mejoras. Al 4 de diciembre de 2026 quedaron documentadas las referencias, la muestra histórica acotada y la hipótesis de decisión. La continuidad del archivo, la cobertura por contenedor y el valor operativo se comprueban durante el piloto. Si los datos llegan tarde para el operador y el enlace con el cierre concilia, se puede avanzar con el histórico. Si el enlace sigue ambiguo, se conserva el corte y el motivo de la abstención.
