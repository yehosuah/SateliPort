# Workflow de Codex para SateliPort

SateliPort comparte un registro por escala entre dos usos: seguir cambios publicados durante la operación e investigar escalas pasadas. El primer piloto se concentra en portacontenedores de Santo Tomás, con fuentes gratuitas y sin convenios. La evidencia satelital se adjunta cuando hay una pasada pertinente y observable.

## Modelos y herramientas

| Trabajo | Punto de partida |
| --- | --- |
| Diseñar la semántica de escalas y fuentes, o resolver contradicciones entre puertos | **GPT-6.2 Astra**, esfuerzo medio. Subirlo si hay ambigüedad que afecta el resultado. |
| Implementar y verificar una mejora acotada | **GPT-6.2 Sol**, esfuerzo medio. Usar el esfuerzo superior disponible si el diagnóstico requiere varias iteraciones. |
| Inspeccionar un tablero o una captura cuando sus campos no se pueden leer de forma estructurada | **GPT-6.1 Terra** si está disponible. Preferir el conector autorizado o el archivo oficial para extracciones repetibles. |

Elegir el modelo en Codex según el trabajo y la disponibilidad de la cuenta. La aplicación portuaria funciona sin un modelo de lenguaje. Las instrucciones de captura y validación son verificables con código.

## Cómo llevar una mejora a revisión

1. **Definir.** Escribir la decisión o pregunta portuaria, las fuentes, el alcance y una condición comprobable de terminado. Para cambios con incógnitas, usar el modo Plan y fijar primero la unidad, los eventos y lo que la fuente permite afirmar.
2. **Aislar.** Trabajar en una rama del repositorio SateliPort. Usar un worktree de Codex cuando haya tareas que deban avanzar en paralelo sin editar los mismos archivos. Si se solicita delegación, asignar a cada agente una tarea independiente, como verificación de una fuente o revisión de un diff; el responsable integra y comprueba el resultado.
3. **Construir un tramo completo.** Priorizar un flujo que pueda ejecutarse por la entrada normal con un ejemplo: captura, conservación, consulta y verificación. Reutilizar los contratos y herramientas del repositorio. Usar material sintético en pruebas y conservar los cortes reales en el volumen local.
4. **Verificar.** Ejecutar las pruebas del cambio, lint y la suite aplicable. Probar la entrada normal con datos reales cuando la fuente esté disponible. Revisar el diff contra la base y comprobar específicamente atribución, relojes, ausencias y reintentos. Registrar comandos, salida y qué quedó sin verificar.
5. **Entregar.** Abrir un PR en SateliPort con alcance, evidencia y preguntas abiertas. Mantener cambios y commits en la rama del piloto. Incorporar una automatización recurrente cuando ya estén comprobadas la cadencia, la estabilidad y las condiciones de uso de la fuente.

Para abrir una tarea nueva en Codex, basta con dar el objetivo, los archivos o fuentes relevantes, las restricciones y cómo se comprobará el resultado. Mantener en `AGENTS.md` las reglas que se repiten y dejar las decisiones de cada fase en esta página.

## Secuencia del piloto

| Paso | Criterio de aceptación |
| --- | --- |
| 1. Archivar cortes del tablero público de Santo Tomás | Importar listados con su hora de observación y el texto temporal original. Repetir el mismo corte sin duplicarlo, rechazar otra versión bajo la misma identidad y consultar por buque, viaje y hora de corte. Probar con al menos un listado público real. |
| 2. Enlazar un historial operativo | Seguir una escala hasta que se publique como zarpada y buscar su detalle por viaje o toque. Reconciliar permanencia solo si hay entrada y salida comparables. Publicar con qué datos se estableció la asociación y cuántos cambios quedaron sin comprobar. |
| 3. Evaluar el aporte de Sentinel | Comparar un caso con el registro público solo y con la imagen disponible al corte. Registrar qué afirmación sostiene la imagen, tanto la cobertura espacial como la temporal, y qué sigue indeterminado. |
| 4. Ampliar alcance según la evidencia | Validar la atribución por puerto y terminal antes de comparar el Caribe, y comprobar permisos y continuidad para los campos que se entregarían. Medir utilidad con un operador cuando haya acceso. |

Una lectura posterior solo describe el estado publicado a esa hora. Mantener por separado la hora de consulta, la hora declarada por la fuente y la hora efectiva, cuando estén disponibles. La desaparición de una fila deja un estado desconocido. La coincidencia con una pasada Sentinel permite revisar la imagen y por sí sola no adjudica un buque a un muelle.

Referencias consultadas el 4 de diciembre de 2026. [Buenas prácticas de Codex](https://learn.chatgpt.com/guides/best-practices) · [Selección de modelos](https://developers.openai.com/api/docs/guides/model-selection) · [Guía de GPT-6.2](https://developers.openai.com/api/docs/guides/latest-model) · [Workflow de desarrollo con Codex](https://developers.openai.com/cookbook/examples/codex/iterating-development-workflows-with-codex)
