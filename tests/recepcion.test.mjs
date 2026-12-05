import assert from "node:assert/strict";
import test from "node:test";
import {
  containerDepartures, followUpNote, interpretTrace,
} from "../src/puertogt/web/recepcion.mjs";

const departure = {
  status: "zarpado",
  observed_at: "2026-10-11T18:00:00Z",
  reported_time_text: "Dom/11 13:00",
};

function trace(closure) {
  return { vessel: "DEMO", voyage: "REF-11", observations: [departure], closure };
}

function linked(stay) {
  return {
    status: "linked",
    historical_trip: { port_voyage: "PUERTO-1" },
    touch: {
      arrival_date: "2026-10-10",
      departure_date: "2026-10-11",
      indicator_entry_clock: "22:00",
      indicator_exit_clock: "12:00",
      touch_number: "2",
    },
    stay,
    board_clock_comparisons: [{ displayed_clock_delta_minutes: 60 }],
  };
}

test("lista solo zarpes de portacontenedores con identidad consultable", () => {
  const row = { vessel: "DEMO", voyage: "REF-11", vessel_type: "portacontenedores" };
  const board = { lists: [
    { status: "atracado", rows: [{ ...row, voyage: "REF-10" }] },
    { ...departure, rows: [row, row, { ...row, voyage: null }, { ...row, vessel_type: "GRANEL" }] },
  ] };
  assert.deepEqual(containerDepartures(board), { rows: [row], observedAt: departure.observed_at });
  assert.deepEqual(containerDepartures({ lists: [] }), { rows: [], observedAt: null });
});

test("muestra la permanencia conciliada al cruzar medianoche y conserva ambos relojes", () => {
  const result = interpretTrace(trace(linked({
    status: "reconciled", reported_minutes: 840, calculated_minutes: 840, reconciled_minutes: 840,
  })));
  assert.equal(result.stay, "14 h 00 min");
  assert.equal(result.entry, "10/10/2026 · 22:00");
  assert.equal(result.exit, "11/10/2026 · 12:00");
  assert.equal(result.portVoyage, "PUERTO-1");
  assert.equal(result.observation.reported_time_text, "Dom/11 13:00");
  assert.match(result.clockNote, /difiere.*zona horaria/);
  assert.match(followUpNote(result), /14 h 00 min/);
  assert.match(followUpNote(result), /Retiro por verificar/);
});

test("un cálculo contradictorio o un vínculo ambiguo queda por conciliar", () => {
  const mismatch = interpretTrace(trace(linked({
    status: "unreconciled", reported_minutes: 900, calculated_minutes: 840, reconciled_minutes: null,
  })));
  assert.equal(mismatch.stay, null);
  assert.match(mismatch.explanation, /no coincide/);
  assert.match(followUpNote(mismatch), /sin conciliar/);
  const ambiguous = interpretTrace(trace({ ...linked({}), status: "ambiguous_touch" }));
  assert.equal(ambiguous.entry, null);
  assert.equal(ambiguous.stay, null);
  assert.match(ambiguous.explanation, /más de un toque/);
});

test("un caso sin zarpe conserva el estado publicado y mantiene la permanencia desconocida", () => {
  const active = interpretTrace({
    ...trace(null), observations: [{ ...departure, status: "atracado" }],
  });
  assert.equal(active.stay, null);
  assert.match(active.explanation, /todavía no contiene un zarpe/);
  assert.match(followUpNote(active), /Atracado/);
  assert.equal(interpretTrace({ observations: [] }), null);
  const boardOnly = interpretTrace(trace(null));
  assert.equal(boardOnly.stay, null);
  assert.equal(boardOnly.observation, departure);
  assert.match(followUpNote(boardOnly), /comprobar descarga y disponibilidad/);
});
