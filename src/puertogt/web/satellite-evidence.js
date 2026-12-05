(() => {
  const panel = document.querySelector("#satellite-evidence");
  const form = document.querySelector("#satellite-evidence-form");
  const status = document.querySelector("#satellite-evidence-status");
  const result = document.querySelector("#satellite-evidence-result");
  const fieldset = form.querySelector("fieldset");
  const sourceTimes = new Map();
  const percent = new Intl.NumberFormat("es-GT", { style: "percent", maximumFractionDigits: 1 });
  const utc = new Intl.DateTimeFormat("es-GT", {
    dateStyle: "medium", timeStyle: "medium", timeZone: "UTC", hourCycle: "h23",
  });
  const messages = {
    no_observations: "Sin escena útil. El catálogo local no tiene observaciones admitidas para esta zona y ventana.",
    no_usable_scene: "Sin escena útil. El catálogo local no ofrece un recorte observable con imagen verificable en esta ventana.",
  };

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function formatDate(value) {
    return value ? utc.format(new Date(value)) + " UTC" : "Sin registro";
  }

  function comparableTime(value) {
    const [clock, fraction = ""] = value.split(".");
    return (clock.length === 16 ? clock + ":00" : clock) + "." + fraction.padEnd(6, "0");
  }

  function showEvidence(data) {
    if (!data.scene) {
      status.textContent = messages[data.status] + " La presencia de buques queda indeterminada.";
      return;
    }

    const scene = data.scene;
    const area = percent.format(scene.observable_fraction);
    const sensor = scene.sensor === "sentinel-1" ? "Sentinel-1 · radar" : "Sentinel-2 · óptico";
    const available = data.status === "usable";
    status.textContent = available
      ? "Escena disponible para revisión visual · " + area + " del área observable"
      : "Sin escena que alcance " + percent.format(data.min_observable_fraction) +
        ". Recorte parcial disponible · " + area + " del área observable";

    const figure = element("figure");
    const image = element("img");
    image.alt = "Recorte satelital de " + form.elements.zone_id.selectedOptions[0].textContent +
      " en Santo Tomás, " + formatDate(scene.captured_at);
    image.addEventListener("error", () => {
      image.hidden = true;
      status.textContent = "Sin imagen disponible. No se pudo abrir el recorte registrado.";
    });
    image.src = "/v1/assets/" + encodeURIComponent(scene.asset_id);
    figure.append(image, element("figcaption", scene.attribution, "quiet"));

    const details = element("div");
    const metadata = element("dl");
    for (const [label, value] of [
      ["Sensor", sensor],
      ["Pasada", scene.pass_key],
      ["Hora de captura", formatDate(scene.captured_at)],
      ["Publicación de la fuente", formatDate(scene.published_at)],
      ["Procesamiento local", formatDate(scene.processed_at)],
      ["Procedencia", [scene.provider, scene.product_level, scene.scene_id].filter(Boolean).join(" · ")],
      ["Receta y modelo", [scene.recipe_version, scene.model_id].filter(Boolean).join(" · ")],
    ]) {
      metadata.append(element("dt", label), element("dd", value));
    }
    const interpretation = element("p",
      "La imagen permite revisar formas compatibles con buques en el sector visible y a la hora de captura. " +
      "La identificación del buque, su atraque y los tiempos de la escala requieren corroboración. " +
      "Las propuestas del visor son experimentales.", "system-note");
    const link = element("a", "Abrir observación en el visor →");
    const selected = new URLSearchParams(location.search);
    selected.set("observation", scene.observation_id);
    link.href = "/satelite?" + selected + "#workspace";
    details.append(metadata, interpretation, link);
    const card = element("div", "", "satellite-result");
    card.append(figure, details);
    result.append(card);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const values = new URLSearchParams(new FormData(form));
    for (const [field, source] of sourceTimes) {
      if (values.get(field) === source.displayed) values.set(field, source.exact);
    }
    result.replaceChildren();
    if (comparableTime(values.get("start")) >= comparableTime(values.get("end"))) {
      status.textContent = "El inicio debe ser anterior al fin de la ventana.";
      return;
    }
    const pageUrl = new URL(location.href);
    for (const [key, value] of values) pageUrl.searchParams.set("evidence_" + key, value);
    history.replaceState(history.state, "", pageUrl);
    for (const field of ["start", "end"]) values.set(field, values.get(field) + "Z");

    fieldset.disabled = true;
    status.textContent = "Buscando escenas en el catálogo local…";
    try {
      const response = await fetch("/v1/satellite-evidence?" + values);
      if (!response.ok) throw new Error("Evidence request failed");
      showEvidence(await response.json());
    } catch {
      status.textContent = "No se pudo consultar la evidencia satelital. Vuelve a intentarlo.";
    } finally {
      fieldset.disabled = false;
    }
  });

  const saved = new URLSearchParams(location.search);
  const vessel = saved.get("buque") || saved.get("evidence_vessel");
  const voyage = saved.get("viaje") || saved.get("evidence_voyage");
  if (vessel && voyage) {
    const back = document.querySelector("#return-to-port-call");
    const scope = new URLSearchParams({ vista: saved.get("vista") || "investigacion", buque: vessel, viaje: voyage });
    back.href = "/escalas?" + scope;
    back.textContent = "Volver a la escala";
    panel.querySelector("summary").append(element("span", vessel + " · viaje " + voyage, "quiet"));
  }
  if (saved.has("evidence_start") && saved.has("evidence_end")) {
    panel.open = true;
    for (const field of ["zone_id", "start", "end", "min_observable_fraction"]) {
      const value = saved.get("evidence_" + field);
      if (value === null) continue;
      const control = form.elements.namedItem(field);
      if (control.type === "datetime-local") {
        // The browser control only accepts milliseconds. Keep the source precision for the query.
        control.value = value.replace(/(\.\d{3})\d+$/, "$1");
        if (control.value) sourceTimes.set(field, { displayed: control.value, exact: value });
      } else {
        control.value = value;
      }
    }
    if (form.checkValidity()) form.requestSubmit();
  }
})();
