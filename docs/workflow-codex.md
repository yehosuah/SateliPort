# Workflow de Codex para SateliPort

SateliPort comparte un registro por escala entre dos usos: seguir cambios publicados durante la operación e investigar escalas pasadas. El primer piloto se concentra en portacontenedores de Santo Tomás, con fuentes gratuitas y sin convenios. Durante la operación, el registro responde qué cambió y cuándo pudimos observarlo. Para investigar, conserva las versiones, las discrepancias y la evidencia física disponible. Hoy se puede probar la disponibilidad y la calidad de los datos. El valor para un comprador requiere probar una decisión con quien la toma.

## Modelos y herramientas

| Trabajo | Punto de partida |
| --- | --- |
| Diseñar la semántica de escalas y fuentes, o resolver contradicciones entre puertos | **GPT-6.2 Astra**, esfuerzo medio. Subirlo si hay ambigüedad que afecta el resultado. |
| Implementar y verificar una mejora acotada | **GPT-6.2 Sol**, esfuerzo medio. Usar el esfuerzo superior disponible si el diagnóstico requiere varias iteraciones. |
| Inspeccionar un tablero o una captura | **GPT-6.1 Terra** si está disponible y predomina la navegación visual. Usar el conector autorizado o el archivo oficial cuando expongan el mismo dato. |
| Extraer un campo con esquema estable o resumir un resultado ya verificado | **GPT-6 Luna** cuando haga falta un modelo. Una transformación determinista usa código y pruebas. |
| Revisar cambios que alteran una afirmación portuaria | **GPT-6.2 Astra** en una revisión con contexto separado. Entregar al revisor la base, el diff, la evidencia y las tres preguntas de verificación de abajo. |

Elegir el modelo en Codex según el trabajo y la disponibilidad de la cuenta. La aplicación portuaria funciona sin un modelo de lenguaje. Las instrucciones de captura y validación son verificables con código.

## Cómo se coordinan los cuatro frentes

| Frente | Qué entrega a los demás | Qué necesita para afirmar un resultado |
| --- | --- | --- |
| **OSINT** | Versiones de fuentes, campos observados, horas, alcance, evidencia y condiciones de uso. | Poder recuperar qué se sabía al corte e identificar el límite de cada fuente. |
| **Logística** | Definiciones de los hitos y métricas que leen esas observaciones. | Ejemplos operativos donde se pueda distinguir arribo, atraque, zarpe y evento de carga. |
| **Visión satelital** | Observación por pasada y zona, área útil, incertidumbre y versión del detector. | Referencias separadas por pasada y evidencia independiente para el tipo de afirmación evaluado. |
| **Market Intelligence** | Usuario, decisión, alternativa actual y prueba de qué mejora cambiaría el resultado. | Un caso real con quien toma la decisión para demostrar utilidad. Mientras llegue, puede contrastar la oferta con las fuentes públicas existentes. |

Cada frente mantiene su workflow en `docs/workflows/` y trabaja en su rama de SateliPort. Usar worktrees de Codex para modificar el mismo repositorio en paralelo. Los chats de cada frente deciden su método dentro del alcance acordado. Cuando cambien un campo compartido, presentarán en el mismo PR su significado, una entrada con el valor anterior, una con el nuevo y los consumidores afectados. Completar primero el PR del que dependan las otras ramas. El responsable del piloto integra esos cambios y resuelve los desacuerdos con los frentes involucrados.

Los subagentes son útiles, cuando se solicita delegación, para verificar una fuente, reproducir una evaluación o revisar el código con contexto separado. Encargarles resultados comprobables con rutas y conclusiones. La edición de un mismo contrato queda a cargo de una sola rama. Los chats especializados ya tienen su propio contexto de trabajo.

## Cómo llevar una mejora a revisión

1. **Formular la prueba.** Escribir qué decisión o afirmación se quiere mejorar, qué fuente se usa hoy, el universo al que aplica y una condición de terminado. Para decisiones abiertas, usar modo Plan. Fijar primero las definiciones, la ventana de tiempo, un caso positivo y el caso límite que más daño haría.
2. **Fijar la base.** Registrar commit, fuente, fecha, terminal y reglas de emparejamiento que afectan el resultado. Usar un volumen local por experimento y conservar recibos. Para datos de terceros, verificar por separado el acceso, la persistencia, la redistribución y el uso comercial que requiere el entregable.
3. **Construir un tramo que se pueda probar.** Pasar por la entrada normal con un ejemplo. Usar pruebas sintéticas para reintentos, ausencias e identidades cruzadas y un caso real acotado para comprobar qué entrega la fuente. Mantener credenciales y cortes reales fuera de Git.
4. **Revisar contra la base.** En Codex, usar `/review` por rama o revisar el PR desde un contexto nuevo si cambia una métrica, un contrato o un umbral científico. Revisar tres preguntas: ¿un registro ajeno o posterior puede contaminar el resultado?, ¿un faltante puede convertirse en cero o en evento?, ¿se puede reconstruir la conclusión a partir de la evidencia? Resolver los hallazgos contra el diff y repetir las verificaciones afectadas.
5. **Entregar con el estado correcto.** Abrir un PR en SateliPort con los comandos y resultados de pruebas, la prueba de fuente y los campos que siguen sin resolver. Registrar las decisiones operativas en el documento de su fase. La CI que pasa establece comportamiento del software. Una comprobación con el usuario y un registro externo establecen otras afirmaciones y necesitan su propia evidencia.

Para abrir una tarea nueva en Codex, usar este formato: **decisión o afirmación**, **base y fuentes**, **alcance y restricciones**, **caso límite**, **terminado cuando**. Mantener `AGENTS.md` breve. Usar captura puntual durante el piloto. Evaluar una automatización cuando ya se conozcan la cadencia, la estabilidad y el uso autorizado de la fuente.

## Secuencia del piloto

| Paso | Criterio de aceptación |
| --- | --- |
| 1. Archivar cortes del tablero público de Santo Tomás | Importar listados con su hora de observación y el texto temporal original. Repetir el mismo corte sin duplicarlo, rechazar otra versión bajo la misma identidad y consultar por buque, viaje y hora de corte. Probar con al menos un listado público real. |
| 2. Enlazar el seguimiento con el histórico | Seguir una escala hasta que se publique como zarpada y buscar su detalle por viaje o toque. Conservar el método de enlace, la versión previa de cada cambio y los intervalos sin captura. Calcular permanencia cuando haya entrada y salida comparables. Contabilizar cambios observados sobre cortes realizados y reportar por separado las horas efectivas corroboradas. |
| 3. Evaluar el aporte de Sentinel | Seleccionar antes de mirar el resultado un caso con pasada y un control sin escena útil. Comparar el registro público con y sin la imagen. Para el uso operativo, exigir evidencia de que el producto ya estaba disponible y era utilizable antes de la decisión. Para el histórico, reportar la distancia temporal y el área observable junto a lo que la imagen permite afirmar. |
| 4. Ampliar alcance según la evidencia | Probar tránsito, fondeo y atraque en los límites Santo Tomás–Puerto Barrios antes de sumar o comparar terminales. Registrar permisos y continuidad por campo. Medir utilidad con un operador cuando haya acceso. |

**Cómo decidir al revisar el piloto.** Si hay cambios publicados trazables y a tiempo, avanzar con seguimiento de estados y seguir evaluando utilidad operativa. Si los estados se pueden enlazar al cierre pero se publican tarde, avanzar con investigación histórica y mostrar la fecha de corte. Si el enlace sigue ambiguo o la fuente está inaccesible, conservar el registro fuente o el fallo y el motivo de abstención. La imagen revisada puede aportar evidencia de presencia física dentro de su área observable. La identidad y el atraque requieren corroboración propia.

Referencias consultadas el 4 de diciembre de 2026. [Buenas prácticas de Codex](https://learn.chatgpt.com/guides/best-practices) · [Selección de modelos](https://developers.openai.com/api/docs/guides/model-selection) · [Guía de GPT-6.2](https://developers.openai.com/api/docs/guides/latest-model) · [Subagentes](https://learn.chatgpt.com/docs/agent-configuration/subagents) · [Worktrees](https://learn.chatgpt.com/docs/environments/git-worktrees) · [Revisión de código](https://learn.chatgpt.com/docs/code-review)
