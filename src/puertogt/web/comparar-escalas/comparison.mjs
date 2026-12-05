const statusLabels = {
  anunciado: "Anunciado",
  confirmado: "Confirmado",
  atracado: "Atracado",
  fondeo_interno: "Fondeo interno",
  fondeo_externo: "Fondeo externo",
  zarpado: "Zarpado",
};

export function cutoffUtc(localTime, now = new Date()) {
  const instant = localTime ? new Date(localTime + "-06:00") : now;
  return instant.toISOString().replace("Z", "000Z");
}

export function compareReadings(observations, cutoff) {
  // The archive returns UTC timestamps with six fractional digits.
  const atCutoff = observations.filter((row) => row.observed_at <= cutoff)
    .sort((a, b) => b.observed_at.localeCompare(a.observed_at));
  const latest = atCutoff[0];
  const publicReadings = atCutoff.filter((row) => row.observed_at === latest?.observed_at);
  const priorCandidates = atCutoff.filter((row) => row.observed_at < latest?.observed_at
    && row.status === latest.status
    && row.start_date === latest.start_date && row.end_date === latest.end_date);
  const priorReadings = priorCandidates.filter(
    (row) => row.observed_at === priorCandidates[0]?.observed_at,
  );
  const prior = priorReadings[0];
  let finding = "unknown";
  if (publicReadings.length === 1 && priorReadings.length === 1
      && latest.status === "confirmado" && latest.reported_time_text && prior.reported_time_text) {
    finding = latest.reported_time_text === prior.reported_time_text ? "unchanged" : "changed";
  }
  return { publicReadings, history: atCutoff, prior, finding };
}

const findings = {
  changed: ["Cambió la hora mostrada", "Contrasta la nueva referencia con la naviera antes de coordinar el retiro."],
  unchanged: ["La misma hora en dos lecturas comparables", "El historial permite comprobar que las dos lecturas muestran la misma referencia."],
  unknown: ["Cambio de hora indeterminado", "Para compararla se requieren dos lecturas de confirmado con hora publicada, en la misma ventana y sin ambigüedad."],
};

function node(tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

function displayTime(value) {
  const format = new Intl.DateTimeFormat("es-GT", {
    timeZone: "America/Guatemala", dateStyle: "medium", timeStyle: "medium", hourCycle: "h23",
  });
  return format.format(new Date(value));
}

function renderReading(row) {
  const reading = document.createElement("li");
  reading.append(
    node("strong", statusLabels[row.status] ?? row.status),
    node("small", "Hora mostrada · " + (row.reported_time_text ?? "Sin hora")),
    node("small", "Leído el " + displayTime(row.observed_at)),
    node("small", "Filas archivadas en el listado · " + row.captured_count + " de " + row.reported_count),
  );
  return reading;
}

async function request(path) {
  const response = await fetch(path, { headers: { Accept: "application/json" } });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.detail === "string" ? body.detail : "No se pudo leer el archivo local.");
  }
  return response.json();
}

function start() {
  const $ = (id) => document.getElementById(id);
  const form = $("comparison-form");
  const select = $("archived-calls");
  const submit = form.querySelector("button");
  const result = $("result");
  const feedback = $("feedback");
  const linked = new URLSearchParams(location.search);
  if (linked.get("buque") && linked.get("viaje")) {
    $("vessel").value = linked.get("buque");
    $("voyage").value = linked.get("viaje");
    const selected = new URLSearchParams({
      buque: linked.get("buque"), viaje: linked.get("viaje"), vista: linked.get("vista") || "investigacion",
    });
    const back = document.querySelector('nav a[href="/escalas"]');
    if (back) back.href = "/escalas?" + selected;
  }

  function showFeedback(message) {
    feedback.textContent = message;
    feedback.hidden = !message;
  }

  select.addEventListener("change", () => {
    if (!select.value) return;
    const [vessel, voyage] = JSON.parse(select.value);
    $("vessel").value = vessel;
    $("voyage").value = voyage;
  });

  request("/v1/port-calls").then(({ lists }) => {
    const values = new Set();
    for (const row of lists.flatMap((list) => list.rows)) {
      if (!row.voyage) continue;
      const value = JSON.stringify([row.vessel, row.voyage]);
      if (values.has(value)) continue;
      values.add(value);
      const option = node("option", row.vessel + " · " + row.voyage);
      option.value = value;
      select.append(option);
    }
  }).catch(() => {
    select.options[0].textContent = "Listados no disponibles · ingresar buque y viaje";
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    const vessel = $("vessel").value.trim();
    const voyage = $("voyage").value.trim();
    result.hidden = true;
    if (!vessel || !voyage) {
      showFeedback("Indica buque y viaje.");
      return;
    }
    submit.disabled = true;
    showFeedback("Leyendo el archivo de escalas…");
    try {
      const cutoff = cutoffUtc($("cutoff").value);
      const query = new URLSearchParams({ vessel, voyage });
      const trace = await request("/v1/port-calls/trace?" + query);
      const comparison = compareReadings(trace.observations, cutoff);
      $("result-title").textContent = trace.vessel + " · " + trace.voyage;
      $("result-cutoff").textContent = "Corte común · " + displayTime(cutoff) + " (Guatemala)";
      $("public-readings").replaceChildren(...(comparison.publicReadings.length
        ? comparison.publicReadings.map(renderReading)
        : [node("li", "Sin coincidencia archivada al corte.")]));
      const count = comparison.history.length;
      $("history-summary").textContent = count === 1
        ? "1 coincidencia archivada al corte." : count + " coincidencias archivadas al corte.";
      $("history-readings").replaceChildren(...comparison.history.map(renderReading));
      const [title, detail] = findings[comparison.finding];
      $("finding-title").textContent = title;
      const previous = comparison.prior?.reported_time_text;
      const current = comparison.publicReadings[0]?.reported_time_text;
      $("finding-detail").textContent = comparison.finding === "changed"
        ? previous + " → " + current + ". " + detail : detail;
      result.hidden = false;
      showFeedback("");
    } catch (error) {
      showFeedback(error.message);
    } finally {
      submit.disabled = false;
    }
  });
}

if (typeof document !== "undefined") start();
