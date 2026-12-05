# Piloto de escalas en Santo Tomás

La primera prueba archiva lecturas del tablero público de EMPORNAC y permite recuperar lo observado antes de una hora de corte. Usa una base separada del catálogo satelital. El recolector es manual durante el piloto. [Situación de Puerto de EMPORNAC](https://logistic.santotomasport.com.gt/ords/r/ws_tablero/situacion-puerto/home)

## Capturar un listado

1. Abre el tablero, registra su ventana de fechas y el número reportado para el estado que vas a leer. Al cambiar de estado, el título puede actualizarse antes que las filas. Espera a que se actualice la tabla y comprueba que el título y el total corresponden a ese estado. Si el título cambió y no puedes comprobar la actualización, vuelve al tablero y abre ese estado primero. Si solo recoges algunas filas de un listado actualizado, conserva el conteo que reportó el portal.
2. Registra la hora en que leíste el listado, con zona horaria, como `observed_at`. Conserva literalmente la columna «Fecha y Hora» en `reported_time_text`. Su significado y su zona horaria quedan por verificar.
3. Guarda el corte como JSON en `data/`. Si falta el número de viaje, usa `null`. Ese registro queda archivado, y el historial por escala exige coincidencia de nombre y viaje. El emparejamiento con el identificador oficial de viaje o toque queda para el siguiente paso.

Ejemplo sintético:

```json
{
  "schema_version": "empornac-situacion-v1",
  "observed_at": "2026-12-04T18:30:00-06:00",
  "status": "confirmado",
  "start_date": "2026-12-01",
  "end_date": "2026-12-08",
  "reported_count": 1,
  "rows": [
    {
      "vessel": "Buque Sintético",
      "voyage": "01/26",
      "reported_time_text": "Sáb/05 04:00",
      "vessel_type": "PORTACONTENEDORES"
    }
  ]
}
```

Los estados aceptados son `anunciado`, `confirmado`, `atracado`, `fondeo_interno`, `fondeo_externo` y `zarpado`.

## Archivar y consultar

```sh
uv sync --frozen --no-editable --python 3.11
uv run --no-sync puertogt port-calls ingest data/corte-confirmado.json
uv run --no-sync puertogt port-calls history \
  --vessel "Buque Sintético" --voyage "01/26" \
  --since 2026-12-01T00:00:00-06:00 --as-of 2026-12-04T18:30:00-06:00
```

Los dos límites temporales son inclusivos y se aplican a la **hora de observación**. El archivo guarda los bytes del JSON de entrada y su SHA256 en `data/port-calls.sqlite`. La misma entrada se puede importar dos veces. Si otra entrada tiene la misma hora de observación en UTC, estado y ventana, el comando conserva la primera y devuelve un error. El recibo expresa qué fracción del listado declarado quedó capturada.

El historial muestra las filas positivas observadas. Una lista incompleta, vacía o sin coincidencia deja indeterminado el estado del buque. Los cambios de hora, matrícula o tipo pueden requerir una revisión de identidad. `published_at` y `effective_at` se dejan nulos para esta fuente. El SHA256 acredita los bytes del corte local. La hora del evento y la autenticidad del contenido se verifican contra fuentes separadas.

## Enlazar con el histórico

Abre **Listado de viajes**, acota las fechas de atraque y conserva todas las filas reportadas en el ámbito de búsqueda. Incluye días anteriores al zarpe para cubrir escalas que empezaron antes. Guarda por separado el **Viaje Barco**, que es el valor contrastado con el tablero de estados, y el **Número de Viaje** local. Para el candidato, abre **Ver toques**. Si hay datos, conserva el número de toque, las fechas y los campos del indicador que correspondan a ese toque. Registra la hora del último corte empleado en el archivo histórico. [Tablero histórico de EMPORNAC](https://logistic.santotomasport.com.gt/ords/r/ws_tablero/tablero-principal-empornac119111118/home)

```json
{
  "schema_version": "empornac-historical-v1",
  "observed_at": "2026-12-04T18:35:00-06:00",
  "start_date": "2026-12-01",
  "end_date": "2026-12-04",
  "reported_count": 1,
  "trips": [
    {
      "vessel": "Buque Sintético",
      "carrier_voyage": "01/26",
      "port_voyage": "2026000001",
      "berth_date": "2026-12-01",
      "touches": [
        {
          "touch_number": "1",
          "arrival_date": "2026-12-01",
          "departure_date": "2026-12-02",
          "indicator_entry_clock": "22:00",
          "indicator_exit_clock": "16:00",
          "reported_stay": "18:00"
        }
      ]
    }
  ]
}
```

Usa `touches: null` si está pendiente la consulta y `touches: []` si el reporte consultado no devolvió filas. El reporte conserva el conteo del listado acotado. Un listado con filas pendientes de captura deja la asociación sin resolver.

```sh
uv run --no-sync puertogt port-calls reconcile data/corte-historico.json \
  --vessel "Buque Sintético" --voyage "01/26" > data/conciliacion.json
```

El comando enlaza cuando hay un viaje histórico único por buque y viaje de naviera, y un único toque con fecha de zarpe compatible con el día mostrado en un corte de zarpados ya archivado. El día debe ser inequívoco dentro de la ventana de ese corte, ya que el tablero omite mes y año. La permanencia conciliada exige que las fechas y las horas del indicador reproduzcan la duración publicada. El resultado conserva las horas que difieren entre las vistas y expresa sus diferencias en los relojes mostrados. La zona horaria efectiva y la latencia de publicación siguen indeterminadas.

## Mesa de operaciones

Sirve el volumen que contiene `port-calls.sqlite`. Para consultar el detalle al zarpe desde la mesa, conserva el reporte histórico verificado en ese volumen con el nombre `port-call-history.json`. La mesa abre en `/` y el visor de imágenes en `/satelite`.

La cola de casos funciona en el servidor local. Cada decisión conserva la hora de registro y el hash de un corte del mismo buque y viaje en `port-case-decisions.sqlite`. Los estados del caso corresponden al trabajo del analista y se presentan junto al estado publicado por el puerto. La lista principal prefiere el último corte completo de cada estado y el historial individual incluye también los cortes parciales archivados.

## Abrir evidencia desde una escala

En **Investigar escalas**, abre la ficha y elige **Fondeo** o **Muelles** en **Evidencia satelital**. El visor carga la ventana automáticamente. Si el histórico de EMPORNAC aporta fechas de arribo y zarpe, usa ambos días completos de Guatemala como límites de búsqueda. Los enlaces muestran la fuente de las fechas. Las horas de los eventos quedan por confirmar.

Un aviso público de la naviera con los tres hitos permite preparar ventanas distintas para arribo a atraque y atraque a zarpe. Conserva los avisos transcritos y revisados en `data/port-call-satellite-advisories.json`, en el mismo volumen del visor. Indica el huso aplicado y su base, incluso cuando sea un supuesto. Cada buque y viaje aparece una sola vez en el archivo. El aviso se muestra en **Investigar escalas** y se mantiene separado del historial observado en EMPORNAC. Ejemplo sintético:

```json
[
  {
    "vessel": "Buque Sintético",
    "voyage": "01/26",
    "source_url": "https://example.com/aviso",
    "time_basis": "Horas declaradas en el aviso, interpretadas como hora de Guatemala.",
    "arrived_at": "2026-12-01T08:00:00-06:00",
    "berthed_at": "2026-12-01T15:45:00-06:00",
    "departed_at": "2026-12-02T16:00:00-06:00"
  }
]
```

La consulta es retrospectiva. Las ventanas delimitan qué imágenes buscar por hora de captura. Se mantienen separados el procesamiento, la observación visual y los hitos declarados por la fuente.
