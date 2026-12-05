"""Historical search windows for the satellite visor, with their source."""

from datetime import date, datetime, time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from pydantic import AnyHttpUrl, Field, TypeAdapter, field_validator, model_validator

from puertogt.contracts import Contract, as_utc
from puertogt.port_calls import lookup_key
from puertogt.store import utc_text


class SatelliteAdvisory(Contract):
    vessel: str = Field(min_length=1, max_length=200)
    voyage: str = Field(min_length=1, max_length=100)
    source_url: AnyHttpUrl
    time_basis: str = Field(min_length=1, max_length=300)
    arrived_at: datetime
    berthed_at: datetime
    departed_at: datetime

    @field_validator("arrived_at", "berthed_at", "departed_at")
    @classmethod
    def normalize_time(cls, value: datetime) -> datetime:
        return as_utc(value)

    @model_validator(mode="after")
    def validate_call(self):
        if not all(self.key):
            raise ValueError("Se necesita buque y viaje")
        if not self.arrived_at < self.berthed_at < self.departed_at:
            raise ValueError("El aviso debe ordenar el arribo, el atraque y el zarpe")
        return self

    @property
    def key(self) -> tuple[str, str]:
        return lookup_key(self.vessel), lookup_key(self.voyage)


def read_advisories(path: Path) -> dict[tuple[str, str], SatelliteAdvisory]:
    try:
        payload = path.read_bytes()
    except FileNotFoundError:
        return {}
    advisories = TypeAdapter(list[SatelliteAdvisory]).validate_json(payload)
    by_call = {item.key: item for item in advisories}
    if len(by_call) != len(advisories):
        raise ValueError("El archivo contiene avisos duplicados para un mismo buque y viaje")
    return by_call


def satellite_windows(advisory: SatelliteAdvisory | None, closure: dict | None) -> dict | None:
    if advisory:
        source_url = str(advisory.source_url)
        label = "Aviso de la naviera"
        basis = advisory.time_basis
        periods = (
            ("stc_fondeo", "Fondeo · entre arribo y atraque", advisory.arrived_at, advisory.berthed_at),
            ("stc_muelles", "Muelles · entre atraque y zarpe", advisory.berthed_at, advisory.departed_at),
        )
    elif closure and closure["status"] == "linked":
        touch = closure["touch"]
        if not touch["arrival_date"] or not touch["departure_date"]:
            return None
        arrival = date.fromisoformat(touch["arrival_date"])
        departure = date.fromisoformat(touch["departure_date"])
        if departure < arrival:
            return None
        local_zone = ZoneInfo("America/Guatemala")
        start = datetime.combine(arrival, time.min, local_zone)
        end = datetime.combine(departure + timedelta(days=1), time.min, local_zone)
        source_url = closure["historical_capture"]["source_url"]
        label = "Histórico de EMPORNAC"
        basis = "La búsqueda abarca los días completos de la escala en hora de Guatemala. Las horas de los hitos quedan sin confirmar."
        periods = (
            ("stc_fondeo", "Fondeo · días de la escala", start, end),
            ("stc_muelles", "Muelles · días de la escala", start, end),
        )
    else:
        return None
    return {
        "source_url": source_url,
        "source_label": label,
        "time_basis": basis,
        "windows": [
            {"zone_id": zone, "label": title, "start": utc_text(start), "end": utc_text(end)}
            for zone, title, start, end in periods
        ],
    }
