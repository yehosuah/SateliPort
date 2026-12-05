import { isContainerVessel } from "./port-call-types.mjs";

const consultationClock = new Intl.DateTimeFormat("es-GT", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Guatemala",
});
const statuses = {
  anunciado: "Anunciado", confirmado: "Confirmado", atracado: "Atracado",
  fondeo_interno: "Fondeo interno", fondeo_externo: "Fondeo externo", zarpado: "Zarpado",
};

function duration(minutes) {
  if (!Number.isInteger(minutes) || minutes < 0) return "No disponible";
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

function dayAndClock(date, clock) {
  return date && clock ? `${date.split("-").reverse().join("/")} · ${clock}` : "No disponible";
}

export function containerDepartures(board) {
  const list = board.lists.find((entry) => entry.status === "zarpado");
  if (!list) return { rows: [], observedAt: null };
  const choices = new Map();
  for (const row of list.rows) {
    if (row.voyage && isContainerVessel(row)) {
      choices.set(JSON.stringify([row.vessel, row.voyage]), row);
    }
  }
  return { rows: [...choices.values()], observedAt: list.observed_at };
}

const pendingReasons = {
  ambiguous_trip: "Hay más de un viaje compatible.",
  ambiguous_touch: "Hay más de un toque compatible.",
  historical_list_incomplete: "El corte histórico está incompleto.",
  departure_date_unmatched: "El día de zarpe del tablero quedó sin enlace con el detalle.",
  no_trip_match: "El viaje quedó sin enlace con el detalle histórico.",
  report_unavailable: "El detalle histórico local está temporalmente indisponible.",
  touch_not_checked: "El toque todavía no se ha cotejado.",
  touch_not_visible: "La fuente no mostró detalle del toque.",
};

export function interpretTrace(trace) {
  const departure = trace.observations.filter((row) => row.status === "zarpado").at(-1);
  const observation = departure ?? trace.observations.at(-1);
  if (!observation) return null;
  const closure = trace.closure;
  const touch = departure && closure?.status === "linked" ? closure.touch : null;
  const stay = touch ? closure.stay : null;
  const reconciled = stay?.status === "reconciled" && Number.isInteger(stay.reconciled_minutes)
    && stay.reconciled_minutes >= 0;
  let explanation = pendingReasons[closure?.status] || "Falta un detalle histórico enlazado.";
  if (!departure) explanation = "El archivo todavía no contiene un zarpe para este viaje.";
  if (touch) {
    explanation = "Faltan extremos comparables o una duración publicada.";
    if (stay?.status === "unreconciled") {
      explanation = `Publicada ${duration(stay.reported_minutes)}. El cálculo de entrada a salida no coincide.`;
    }
    if (reconciled) {
      explanation = `Salida menos entrada. Coincide con las ${duration(stay.reported_minutes)} publicadas por EMPORNAC.`;
    }
  }
  const differingClock = touch && closure.board_clock_comparisons.some(
    (row) => Number.isInteger(row.displayed_clock_delta_minutes)
      && row.displayed_clock_delta_minutes !== 0,
  );
  const notes = [];
  if (differingClock) notes.push("El reloj de zarpe del tablero difiere del reloj del indicador.");
  if (touch) notes.push("El detalle no declara zona horaria. Se conservan las horas mostradas.");
  return {
    vessel: trace.vessel,
    voyage: trace.voyage,
    portVoyage: touch ? closure.historical_trip.port_voyage : null,
    touchNumber: touch?.touch_number,
    observation,
    entry: touch && dayAndClock(touch.arrival_date, touch.indicator_entry_clock),
    exit: touch && dayAndClock(touch.departure_date, touch.indicator_exit_clock),
    stay: reconciled ? duration(stay.reconciled_minutes) : null,
    explanation,
    clockNote: notes.join(" "),
  };
}

export function followUpNote(record) {
  const { status, reported_time_text: boardTime } = record.observation;
  const lines = [
    `Santo Tomás de Castilla · ${record.vessel} · viaje ${record.voyage}`,
    `Estado publicado por EMPORNAC: ${statuses[status]} · ${boardTime || "sin hora mostrada"}.`,
    `Permanencia en puerto: ${record.stay ?? "sin conciliar"}.`,
  ];
  if (record.clockNote) lines.push(record.clockNote);
  lines.push(
    "Retiro por verificar. Antes de confirmar la recepción o despachar el camión, "
    + "comprobar descarga y disponibilidad del contenedor, levante, liberación de naviera y retiro.",
  );
  return lines.join("\n");
}

async function readJson(path, signal) {
  const response = await fetch(path, { signal, cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function init() {
  const element = (id) => document.getElementById(id);
  const picker = element("voyage");
  const message = element("selection-message");
  const panel = element("case");
  const copyButton = element("copy-note");
  const copyStatus = element("copy-status");
  const returnLink = element("return-to-call");
  const params = new URLSearchParams(location.search);
  const linkedVessel = params.get("buque")?.trim();
  const linkedVoyage = params.get("viaje")?.trim();
  const linkedView = params.get("vista");
  if (linkedVessel && linkedVoyage) {
    const origin = new URLSearchParams({
      buque: linkedVessel, viaje: linkedVoyage, vista: linkedView || "investigacion",
    });
    returnLink.href = `/escalas?${origin}`;
  }
  let request;
  let current;

  async function selectVoyage() {
    request?.abort();
    current = null;
    panel.hidden = true;
    copyStatus.textContent = "";
    message.hidden = false;
    if (!picker.value) {
      returnLink.href = "/escalas";
      history.replaceState(null, "", location.pathname);
      message.textContent = "Selecciona un viaje para consultar su ficha.";
      return;
    }
    message.textContent = "Consultando el detalle del viaje…";
    const [vessel, voyage] = JSON.parse(picker.value);
    const query = new URLSearchParams({ vessel, voyage });
    const call = new URLSearchParams({ buque: vessel, viaje: voyage });
    const requestedView = vessel === linkedVessel && voyage === linkedVoyage ? linkedView : null;
    const back = new URLSearchParams(call);
    back.set("vista", requestedView || "investigacion");
    returnLink.href = `/escalas?${back}`;
    const pending = new AbortController();
    request = pending;
    try {
      const trace = await readJson(`/v1/port-calls/trace?${query}`, pending.signal);
      if (pending.signal.aborted) return;
      current = interpretTrace(trace);
      if (!current) {
        message.textContent = "El archivo no contiene cortes para este buque y viaje.";
        return;
      }
      if (!trace.observations.some(isContainerVessel)) {
        current = null;
        message.textContent = "Los cortes no identifican el buque como portacontenedores.";
        return;
      }
      element("ship-title").textContent = current.vessel;
      const identity = [`Viaje de naviera ${current.voyage}`];
      if (current.portVoyage) identity.push(`Viaje del puerto ${current.portVoyage}`, `Toque ${current.touchNumber}`);
      element("ship-meta").textContent = identity.join(" · ");
      const { status, reported_time_text: boardTime, observed_at: observedAt } = current.observation;
      element("stay").textContent = current.stay || (status === "zarpado" ? "Por conciliar" : "Sin zarpe observado");
      element("stay-detail").textContent = current.explanation;
      element("indicator-times").hidden = !current.entry;
      element("entry").textContent = current.entry;
      element("exit").textContent = current.exit;
      const observed = consultationClock.format(new Date(observedAt));
      element("board-time").textContent =
        `${statuses[status]} en tablero · ${boardTime || "sin hora mostrada"} · consultado ${observed} (Guatemala)`;
      element("clock-note").textContent = current.clockNote;
      element("clock-note").hidden = !current.clockNote;
      call.set("buque", current.vessel);
      call.set("viaje", current.voyage);
      if (requestedView) call.set("vista", requestedView);
      history.replaceState(null, "", `${location.pathname}?${call}`);
      call.set("vista", requestedView || (status === "zarpado" ? "investigacion" : "operacion"));
      returnLink.href = `/escalas?${call}`;
      message.hidden = true;
      panel.hidden = false;
    } catch {
      if (!pending.signal.aborted) message.textContent = "No se pudo leer el detalle de este viaje. Vuelve a seleccionarlo.";
    }
  }

  picker.addEventListener("change", selectVoyage);
  copyButton.addEventListener("click", async () => {
    if (!current) return;
    const record = current;
    let feedback;
    try {
      await navigator.clipboard.writeText(followUpNote(record));
      feedback = "Nota copiada.";
    } catch {
      feedback = "El navegador no pudo copiar la nota.";
    }
    if (record === current) copyStatus.textContent = feedback;
  });

  readJson("/v1/port-calls").then((board) => {
    const { rows, observedAt } = containerDepartures(board);
    if (observedAt) {
      const formatted = consultationClock.format(new Date(observedAt));
      element("board-cut").textContent = `Corte de zarpes ${formatted} (Guatemala)`;
    }
    for (const row of rows) {
      const option = new Option(`${row.vessel} · ${row.voyage}`, JSON.stringify([row.vessel, row.voyage]));
      picker.add(option);
    }
    picker.disabled = !rows.length;
    message.textContent = rows.length
      ? "Selecciona un viaje para consultar su ficha."
      : "El corte local aún no contiene zarpes de portacontenedores con número de viaje.";
    if (linkedVessel && linkedVoyage) {
      const value = JSON.stringify([linkedVessel, linkedVoyage]);
      if (![...picker.options].some((option) => option.value === value)) {
        picker.add(new Option(`${linkedVessel} · ${linkedVoyage}`, value));
      }
      picker.disabled = false;
      picker.value = value;
      selectVoyage();
    }
  }).catch(() => {
    message.textContent = "El archivo local de escalas no está disponible. Revisa la página Escalas.";
  });
}

if (typeof document !== "undefined") init();
