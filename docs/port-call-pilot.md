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
