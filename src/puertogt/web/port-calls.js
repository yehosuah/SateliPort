import { isContainerVessel } from "./port-call-types.mjs";

const statuses = {
  atracado: "Atracado", fondeo_interno: "Fondeo interno", fondeo_externo: "Fondeo externo",
  confirmado: "Confirmado", anunciado: "Anunciado", zarpado: "Zarpado",
};
const decisions = {
  investigar: "En investigación", pendiente: "Pendiente de confirmación", revisado: "Revisión cerrada",
};
const modes = { operations: "operacion", investigation: "investigacion", cases: "casos" };
const closureMessages = {
  no_trip_match: "El corte histórico no muestra un viaje coincidente.",
  ambiguous_trip: "El listado muestra más de un viaje candidato.",
  touch_not_checked: "El toque de este viaje sigue por consultar.",
  touch_not_visible: "EMPORNAC no devolvió filas en la consulta de toques.",
  historical_list_incomplete: "La consulta histórica conservada contiene un listado parcial.",
  ambiguous_touch: "Hay más de un toque compatible con el día de zarpe.",
  departure_date_unmatched: "El día del tablero no pudo enlazarse con un toque.",
  no_observed_departure: "No hay un zarpe compatible al corte del histórico.",
  report_unavailable: "El detalle histórico no se pudo leer.",
};
const localDateTime = new Intl.DateTimeFormat("es-GT", {
  timeZone: "America/Guatemala", day: "numeric", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const localDay = new Intl.DateTimeFormat("es-GT", {
  timeZone: "UTC", day: "numeric", month: "short", year: "numeric",
});
const $ = (id) => document.getElementById(id);
const urlParams = new URLSearchParams(location.search);
let mode = Object.keys(modes).find((name) => modes[name] === urlParams.get("vista")) || "operations";
let sourceLists = [];
let satelliteCases = [];
let satelliteAdvisoriesUnavailable = false;
let signals = [];
let selected = null;
let detailRequest = 0;
let listRequest = 0;
let loadFailed = false;
let cases = {};
let casesAvailable = false;

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function dateTime(value) {
  return localDateTime.format(new Date(value));
}

function key(row) {
  const normalize = (value) => value.trim().replace(/\s+/g, " ").toLowerCase();
  return JSON.stringify([normalize(row.vessel), normalize(row.voyage)]);
}

function setCases(result) {
  cases = Object.fromEntries(result.items.map((entry) => [key(entry), entry]));
  casesAvailable = true;
}

async function getJSON(path, options = {}) {
  const response = await fetch(path, { cache: "no-store", ...options });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    throw new Error(typeof problem.detail === "string" ? problem.detail : "No se pudo leer el archivo.");
  }
  return response.json();
}

function updateURL() {
  const next = new URL("/escalas", location.href);
  if (mode !== "operations") next.searchParams.set("vista", modes[mode]);
  if (selected) {
    next.searchParams.set("buque", selected.vessel);
    next.searchParams.set("viaje", selected.voyage);
  }
  window.history.replaceState(null, "", next);
  for (const link of $("detail-content").querySelectorAll("a[data-from-desk]")) {
    const tool = new URL(link.href);
    tool.searchParams.set("vista", modes[mode]);
    link.href = tool;
  }
}

function callParams(row) {
  return new URLSearchParams({ buque: row.vessel, viaje: row.voyage, vista: modes[mode] });
}

function statusTag(row) {
  if (row.advisory) return node("span", "Aviso de naviera", "state");
  return node("span", statuses[row.status] || "Sin corte disponible", "state state-" + row.status);
}

function displayRows() {
  return sourceLists.flatMap((list) => list.rows.map((row) => ({
    ...row, status: list.status, observedAt: list.observed_at, partial: !list.all_reported_rows_captured,
  })));
}

function renderBoard() {
  const rows = displayRows();
  const operations = rows.filter((row) => row.status !== "zarpado");
  const departures = rows.filter((row) => row.status === "zarpado");
  const departureKeys = new Set(departures.filter((row) => row.voyage).map(key));
  const investigations = departures.concat(satelliteCases
    .filter((row) => !departureKeys.has(key(row))).map((row) => ({ ...row, advisory: true })));
  const saved = Object.values(cases);
  $("operations-count").textContent = sourceLists.some((list) => list.status !== "zarpado")
    ? operations.length : "—";
  if (satelliteAdvisoriesUnavailable) {
    $("departure-count").textContent = investigations.length ? investigations.length + "+" : "—";
    $("investigation-sources").textContent = "Avisos de navieras no disponibles";
  } else {
    $("departure-count").textContent = satelliteCases.length || sourceLists.some((list) => list.status === "zarpado")
      ? investigations.length : "—";
    $("investigation-sources").textContent = "Zarpes publicados y avisos de navieras";
  }
  $("case-count").textContent = casesAvailable
    ? saved.filter((entry) => entry.state !== "revisado").length : "—";
  Object.keys(modes).forEach((name) => {
    $("view-" + name).setAttribute("aria-pressed", String(mode === name));
  });
  const modeRows = mode === "operations" ? operations : mode === "investigation" ? investigations :
    saved.map((entry) => {
      const current = rows.filter((row) => row.voyage && key(row) === key(entry))
        .sort((left, right) => right.observedAt.localeCompare(left.observedAt))[0];
      return { ...current, ...entry };
    });
  $("board-title").textContent = {
    operations: "Estados del puerto", investigation: "Zarpes y avisos de naviera", cases: "Casos guardados",
  }[mode];

  const chosen = $("status").value;
  const options = new Set(modeRows.map((row) => row.status).filter(Boolean));
  $("status").replaceChildren(new Option("Todos", ""), ...Object.entries(statuses)
    .filter(([value]) => options.has(value)).map(([value, label]) => new Option(label, value)));
  $("status").value = options.has(chosen) ? chosen : "";
  $("status").disabled = options.size < 2;
  const needle = $("search").value.trim().toLowerCase();
  const found = modeRows.filter((row) => (!$("status").value || row.status === $("status").value)
    && (row.vessel + " " + (row.voyage || "")).toLowerCase().includes(needle));
  $("call-rows").replaceChildren(...found.map(renderRow));
  $("result-count").textContent = found.length + (found.length === 1 ? " registro" : " registros");
  $("calls").hidden = !found.length;
  $("board-message").hidden = Boolean(found.length);
  if (!found.length) $("board-message").textContent = loadFailed ? "El archivo no respondió." :
    needle ? "No hay coincidencias. Cambia el filtro o busca en otra vista." :
      mode === "cases" ? (casesAvailable ? "Abre una escala y guarda una decisión para agregarla a esta cola."
        : "La cola de casos está disponible en el visor local.") :
        "Este archivo todavía no tiene cortes para esta vista.";
}

function renderRow(row) {
  const tr = node("tr");
  const name = node("td");
  const vessel = node(row.voyage ? "button" : "strong", row.vessel, row.voyage ? "vessel" : null);
  if (row.voyage) {
    vessel.type = "button";
    vessel.setAttribute("aria-pressed", String(Boolean(selected && key(selected) === key(row))));
    vessel.setAttribute("aria-label", row.vessel + ", viaje " + row.voyage);
    vessel.addEventListener("click", () => selectCall(row, true));
  }
  name.append(vessel, node("span", row.voyage || "Viaje desconocido", "subtle"));
  const status = node("td");
  status.append(statusTag(row));
  if (row.observedAt) status.append(node("span", dateTime(row.observedAt), "subtle"));
  if (row.partial) status.append(node("span", "Corte parcial", "subtle"));
  if (row.state) status.append(node("span", decisions[row.state], "subtle"));
  tr.append(name, status, node("td", row.reported_time_text || "—", "board-clock"));
  return tr;
}

function renderHistory(observations, target) {
  target.append(node("h3", "Lo observado en el tablero"));
  if (!observations.length) {
    target.append(node("p", "No hay observaciones archivadas para este buque y viaje.", "message"));
    return;
  }
  const list = node("ol", undefined, "timeline");
  [...observations].reverse().forEach((row) => {
    const item = node("li");
    const status = node("div");
    status.append(statusTag(row));
    const cutoff = "Corte del " + dateTime(row.observed_at)
      + (row.all_reported_rows_captured ? "" : " · parcial");
    item.append(status, node("strong", row.reported_time_text || "Hora sin publicar"),
      node("span", cutoff, "subtle"));
    list.append(item);
  });
  target.append(list);
}

function renderAttention() {
  const target = $("detail-content");
  const unresolved = signals?.filter((signal) => cases[key(signal)]?.state !== "revisado");
  target.replaceChildren();
  if (!unresolved?.length) {
    $("detail-title").textContent = "Historial de escala";
    $("detail-subtitle").textContent = "Selecciona un buque para ver sus cortes y el detalle al zarpe.";
    if (signals === null) target.append(node("p", "Por ahora no se pudieron leer los cotejos históricos.", "message"));
    return;
  }
  $("detail-title").textContent = "Qué revisar";
  $("detail-subtitle").textContent = "Hallazgos de las fuentes archivadas";
  const queue = node("div", undefined, "attention-queue");
  unresolved.forEach((signal) => {
    const action = node("button", undefined, "attention-item");
    action.type = "button";
    const label = signal.kind === "reported_clock_mismatch" ?
      "Horas publicadas con " + signal.minutes + " min de diferencia" : "El histórico aún no muestra un toque";
    action.append(node("strong", signal.vessel), node("span", label));
    action.addEventListener("click", () => {
      mode = "investigation";
      $("status").value = "";
      selectCall(signal, true);
    });
    queue.append(action);
  });
  target.append(queue);
}

function renderClosure(closure, target) {
  target.append(node("h3", "Detalle histórico de EMPORNAC"));
  if (closure?.status !== "linked") {
    target.append(node("p", closureMessages[closure?.status] ||
      "Este archivo todavía no contiene el detalle histórico del zarpe.", "message"));
    if (closure?.historical_trip) {
      target.append(node("p", "Viaje portuario " + closure.historical_trip.port_voyage, "subtle"));
    }
    return;
  }
  const comparison = closure.board_clock_comparisons.at(-1);
  if (comparison.displayed_clock_delta_minutes) {
    const difference = Math.abs(comparison.displayed_clock_delta_minutes);
    target.append(node("p", "Las horas mostradas difieren por " + difference
      + " min. El significado de la diferencia sigue por confirmar.", "notice"));
  }
  const stay = closure.stay.reconciled_minutes;
  const metrics = node("dl", undefined, "metrics");
  const labels = [
    ["Permanencia conciliada", stay === null ? "Indeterminada" :
      Math.floor(stay / 60) + " h " + stay % 60 + " min", "stay"],
    ["Viaje portuario", closure.historical_trip.port_voyage],
    ["Toque / atracadero", closure.touch.touch_number + " / " + (closure.touch.berth || "—")],
  ];
  labels.forEach(([label, value, className]) => {
    const metric = node("div", undefined, className);
    metric.append(node("dt", label), node("dd", value));
    metrics.append(metric);
  });
  target.append(metrics);
  const clocks = node("dl", undefined, "clocks");
  [
    ["Hora en tablero de zarpados", comparison.board_time_text],
    ["Salida en indicador", comparison.indicator_exit_clock || "Hora desconocida"],
  ].forEach(([label, value]) => {
    const line = node("div");
    line.append(node("dt", label), node("dd", value));
    clocks.append(line);
  });
  target.append(clocks);
  const departure = localDay.format(new Date(closure.touch.departure_date + "T00:00:00Z"));
  target.append(node("p", "Zarpe registrado el " + departure + " · histórico consultado el "
    + dateTime(closure.historical_capture.observed_at), "subtle"));
  const link = node("a", "Consultar en el histórico oficial ↗", "source");
  link.href = closure.historical_capture.source_url;
  link.target = "_blank";
  link.rel = "noreferrer";
  target.append(link);
}

function renderSatelliteEvidence(trace, row, target) {
  const section = node("section", undefined, "case-panel");
  section.append(node("h3", "Evidencia satelital"));
  const evidence = trace.satellite_evidence;
  if (!evidence) {
    const message = trace.satellite_advisories_unavailable
      ? "El archivo local de avisos no está disponible."
      : "Falta un periodo respaldado por la fuente de la escala.";
    section.append(node("p", message, "message"));
  } else {
    const source = node("a", evidence.source_label + " ↗", "source");
    source.href = evidence.source_url;
    source.target = "_blank";
    source.rel = "noreferrer";
    section.append(source, node("p", evidence.time_basis, "subtle"));
    for (const window of evidence.windows) {
      const { start, end } = window;
      // The observation list uses whole UTC days. The evidence query keeps the exact bounds.
      const endDay = new Date(end);
      if (!end.endsWith("T00:00:00.000000Z")) endDay.setUTCDate(endDay.getUTCDate() + 1);
      const scope = callParams(row);
      scope.set("port_id", "stc");
      scope.set("start", start.slice(0, 10));
      scope.set("end", endDay.toISOString().slice(0, 10));
      scope.set("evidence_zone_id", window.zone_id);
      scope.set("evidence_start", start.slice(0, -1));
      scope.set("evidence_end", end.slice(0, -1));
      const satellite = node("a", window.label + " →", "source evidence-link");
      satellite.href = "/satelite?" + scope + "#satellite-evidence";
      satellite.dataset.fromDesk = "";
      section.append(satellite);
    }
  }
  target.append(section);
}

function renderTools(row, canPrepareReception, target) {
  const params = callParams(row);
  const tools = node("nav", undefined, "case-tools");
  tools.setAttribute("aria-label", "Herramientas de la escala");
  const compare = node("a", "Comparar cortes");
  compare.href = "/comparar-escalas/?" + params;
  compare.dataset.fromDesk = "";
  tools.append(compare);
  if (canPrepareReception) {
    const receive = node("a", "Preparar recepción");
    receive.href = "/recepcion.html?" + params;
    receive.dataset.fromDesk = "";
    tools.append(receive);
  }
  target.append(tools);
}

function renderCase(row, observations, panel) {
  const id = key(row);
  const stored = cases[id];
  panel.replaceChildren(node("h3", "Decisiones de seguimiento"));
  const last = observations.at(-1);
  if (!casesAvailable || !last) {
    panel.append(node("p", casesAvailable ? "Se necesita un corte archivado para abrir el caso." :
      "Abre el visor local para registrar decisiones.", "message"));
    return;
  }
  const form = node("form", undefined, "case-form");
  const decision = document.createElement("select");
  const note = document.createElement("textarea");
  decision.replaceChildren(...Object.entries(decisions).map(([value, label]) => new Option(label, value)));
  decision.value = stored?.state || "investigar";
  note.rows = 2;
  note.maxLength = 600;
  note.placeholder = "Qué decidiste o qué falta confirmar";
  note.required = true;
  const stateLabel = node("label", "Estado del caso");
  const noteLabel = node("label", "Nota de decisión");
  stateLabel.append(decision);
  noteLabel.append(note);
  const save = node("button", stored ? "Registrar decisión" : "Abrir caso");
  save.type = "submit";
  const feedback = node("p", "", "subtle");
  feedback.setAttribute("role", "status");
  form.append(stateLabel, noteLabel, save, feedback);
  let previousAttempt = null;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = note.value.trim();
    if (!text) {
      feedback.textContent = "Escribe qué se decidió o qué queda pendiente.";
      return;
    }
    const payload = {
      vessel: row.vessel, voyage: row.voyage, state: decision.value, note: text,
      evidence_sha256: last.payload_sha256,
    };
    const serialized = JSON.stringify(payload);
    if (serialized !== previousAttempt?.serialized) {
      previousAttempt = { serialized, id: crypto.randomUUID() };
    }
    save.disabled = true;
    try {
      const saved = await getJSON("/v1/port-calls/cases", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, decision_id: previousAttempt.id }),
      });
      setCases(saved);
    } catch (error) {
      save.disabled = false;
      feedback.textContent = error.message;
      return;
    }
    renderBoard();
    renderCase(row, observations, panel);
    panel.querySelector('[role="status"]').textContent = "Decisión guardada en el archivo local.";
  });
  panel.append(node("p", "La decisión queda vinculada al corte del " + dateTime(last.observed_at) + ".", "subtle"));
  panel.append(form);
  if (stored?.log?.length) {
    const list = node("ol", undefined, "case-log");
    [...stored.log].reverse().forEach((entry) => {
      const item = node("li");
      const evidence = observations.find((observation) => observation.payload_sha256 === entry.evidence_sha256);
      item.append(node("span", decisions[entry.state] + " · " + dateTime(entry.at), "subtle"),
        node("p", entry.note),
        node("span", evidence ? "Corte del " + dateTime(evidence.observed_at) :
          "SHA-256 " + entry.evidence_sha256.slice(0, 12), "subtle"));
      list.append(item);
    });
    panel.append(list);
  }
}

async function selectCall(row, scrollToDetail = false) {
  selected = row;
  updateURL();
  renderBoard();
  const request = ++detailRequest;
  $("detail-title").textContent = row.vessel;
  $("detail-subtitle").textContent = "Viaje de naviera " + row.voyage;
  $("case-jump").hidden = true;
  const target = $("detail-content");
  target.replaceChildren(node("p", "Leyendo la escala…", "message"));
  if (scrollToDetail && matchMedia("(max-width: 900px)").matches) {
    $("detail-title").scrollIntoView({ block: "start" });
    $("detail-title").tabIndex = -1;
    $("detail-title").focus({ preventScroll: true });
  }
  const params = new URLSearchParams({ vessel: row.vessel, voyage: row.voyage });
  try {
    const trace = await getJSON("/v1/port-calls/trace?" + params);
    if (request !== detailRequest) return;
    target.replaceChildren();
    const departed = trace.observations.some((item) => item.status === "zarpado");
    renderTools(row, departed && trace.observations.some(isContainerVessel), target);
    renderHistory(trace.observations, target);
    if (departed) renderClosure(trace.closure, target);
    renderSatelliteEvidence(trace, row, target);
    const casePanel = node("div", undefined, "case-panel");
    casePanel.id = "case-actions";
    renderCase(row, trace.observations, casePanel);
    target.append(casePanel);
    $("case-jump").hidden = !casesAvailable || !trace.observations.length;
  } catch (error) {
    if (request !== detailRequest) return;
    target.replaceChildren(node("p", error.message, "message"));
  }
}

async function reload() {
  const request = ++listRequest;
  const loadedCases = getJSON("/v1/port-calls/cases").catch(() => null);
  try {
    const [result, caseResult] = await Promise.all([getJSON("/v1/port-calls"), loadedCases]);
    if (request !== listRequest) return;
    if (caseResult) setCases(caseResult);
    sourceLists = result.lists;
    satelliteCases = result.satellite_cases;
    satelliteAdvisoriesUnavailable = result.satellite_advisories_unavailable;
    signals = result.attention === undefined ? [] : result.attention;
    loadFailed = false;
    $("freshness").textContent = result.last_observed_at ?
      "Última lectura " + dateTime(result.last_observed_at) : "Sin cortes archivados";
    renderBoard();
    if (selected) selectCall(selected);
    else renderAttention();
  } catch (error) {
    if (request !== listRequest) return;
    loadFailed = true;
    $("freshness").textContent = error.message;
    renderBoard();
  }
}

$("search").addEventListener("input", renderBoard);
$("status").addEventListener("change", renderBoard);
$("refresh").addEventListener("click", reload);
Object.keys(modes).forEach((name) => {
  $("view-" + name).addEventListener("click", () => {
    mode = name;
    $("status").value = "";
    updateURL();
    renderBoard();
  });
});
if (urlParams.get("buque") && urlParams.get("viaje")) {
  selected = { vessel: urlParams.get("buque"), voyage: urlParams.get("viaje") };
}
reload();
