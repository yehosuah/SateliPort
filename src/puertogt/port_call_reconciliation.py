"""Compare an archived EMPORNAC departure with a manually captured historical report."""

import re
from datetime import date, timedelta
from hashlib import sha256
from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field, StringConstraints, model_validator

from puertogt.contracts import Contract
from puertogt.port_calls import CaptureWindow, Label, history, lookup_key, utc_text

SOURCE_URL = (
    "https://logistic.santotomasport.com.gt/ords/r/ws_tablero/"
    "tablero-principal-empornac119111118/listado-de-viajes"
)
Clock = Annotated[str, StringConstraints(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")]
Duration = Annotated[str, StringConstraints(pattern=r"^[0-9]+:[0-5][0-9]$")]
BOARD_TIME = re.compile(r"([a-záé]{3})/([0-9]{2}) ((?:[01][0-9]|2[0-3]):[0-5][0-9])", re.I)
WEEKDAYS = ("lun", "mar", "mie", "jue", "vie", "sab", "dom")


class HistoricalTouch(Contract):
    touch_number: Label
    billing_number: Label | None = None
    berth: Label | None = None
    arrival_date: date | None = None
    departure_date: date | None = None
    indicator_entry_clock: Clock | None = None
    indicator_exit_clock: Clock | None = None
    reported_stay: Duration | None = None


class HistoricalTrip(Contract):
    vessel: Label
    carrier_voyage: Label | None = None
    port_voyage: Label
    berth_date: date
    touches: list[HistoricalTouch] | None = None


class HistoricalReport(CaptureWindow):
    schema_version: Literal["empornac-historical-v1"]
    reported_count: int = Field(strict=True, ge=0)
    trips: list[HistoricalTrip]

    @model_validator(mode="after")
    def validate_list(self):
        if len(self.trips) > self.reported_count:
            raise ValueError("Captured trips exceed the count reported by the portal")
        if any(not self.start_date <= trip.berth_date <= self.end_date for trip in self.trips):
            raise ValueError("A listed berth date falls outside the historical report window")
        return self


def reconcile(archive: Path, evidence: Path, *, vessel: str, voyage: str) -> dict:
    payload = evidence.read_bytes()
    report = HistoricalReport.model_validate_json(payload)
    return _reconcile_report(
        archive, report, sha256(payload).hexdigest(), vessel=vessel, voyage=voyage
    )


def _reconcile_report(
    archive: Path, report: HistoricalReport, digest: str, *, vessel: str, voyage: str
) -> dict:
    observed = history(archive, vessel=vessel, voyage=voyage, as_of=report.observed_at)
    departures = [row for row in observed["observations"] if row["status"] == "zarpado"]
    candidates = [
        trip
        for trip in report.trips
        if lookup_key(trip.vessel) == lookup_key(vessel)
        and lookup_key(trip.carrier_voyage) == lookup_key(voyage)
    ]
    result = {
        "port_id": "stc",
        "vessel": vessel,
        "carrier_voyage": voyage,
        "historical_capture": {
            "source_url": SOURCE_URL,
            "observed_at": utc_text(report.observed_at),
            "start_date": report.start_date.isoformat(),
            "end_date": report.end_date.isoformat(),
            "reported_count": report.reported_count,
            "captured_count": len(report.trips),
            "payload_sha256": digest,
        },
        "board_departure_count": len(departures),
        "candidate_port_voyages": [trip.port_voyage for trip in candidates],
    }
    if len(report.trips) != report.reported_count:
        return result | {"status": "historical_list_incomplete"}
    if len(candidates) != 1:
        return result | {"status": "ambiguous_trip" if candidates else "no_trip_match"}
    trip = candidates[0]
    result["historical_trip"] = trip.model_dump(mode="json")
    if not departures:
        return result | {"status": "no_observed_departure"}
    if not trip.touches:
        status = "touch_not_checked" if trip.touches is None else "touch_not_visible"
        return result | {"status": status}

    matches = [
        (touch, comparisons)
        for touch in trip.touches
        if (comparisons := _compare_departures(touch, departures))
    ]
    if len(matches) != 1:
        return result | {"status": "ambiguous_touch" if matches else "departure_date_unmatched"}
    touch, comparisons = matches[0]
    return result | {
        "status": "linked",
        "match_basis": "vessel, carrier voyage and displayed departure day within board window",
        "touch": touch.model_dump(mode="json"),
        "board_clock_comparisons": comparisons,
        "stay": _reconcile_stay(touch),
    }


def attention(archive: Path, evidence: Path) -> list[dict]:
    """Find reviewable source discrepancies in trips whose details were checked."""
    if not archive.is_file() or not evidence.is_file():
        return []
    payload = evidence.read_bytes()
    report = HistoricalReport.model_validate_json(payload)
    if len(report.trips) != report.reported_count:
        return []
    digest = sha256(payload).hexdigest()
    signals = []
    for trip in report.trips:
        if trip.carrier_voyage is None or trip.touches is None:
            continue
        result = _reconcile_report(
            archive,
            report,
            digest,
            vessel=trip.vessel,
            voyage=trip.carrier_voyage,
        )
        if result["status"] == "touch_not_visible":
            signal = {"kind": "touch_not_visible"}
        elif result["status"] == "linked":
            delta = result["board_clock_comparisons"][-1]["displayed_clock_delta_minutes"]
            if not delta:
                continue
            signal = {"kind": "reported_clock_mismatch", "minutes": abs(delta)}
        else:
            continue
        signals.append({"vessel": trip.vessel, "voyage": trip.carrier_voyage, **signal})
    return signals


def _compare_departures(touch: HistoricalTouch, observations: list[dict]) -> list[dict]:
    departure_date = touch.departure_date
    if departure_date is None:
        return []
    comparisons = []
    for observation in observations:
        start = date.fromisoformat(observation["start_date"])
        end = date.fromisoformat(observation["end_date"])
        if not start <= departure_date <= end:
            continue
        match = BOARD_TIME.fullmatch(observation["reported_time_text"] or "")
        if match is None:
            continue
        weekday, day, clock = match.groups()
        weekday = weekday.casefold().replace("é", "e").replace("á", "a")
        if weekday != WEEKDAYS[departure_date.weekday()] or int(day) != departure_date.day:
            continue
        # The board omits month and year. Its window must disambiguate the displayed day.
        weeks_before = (departure_date - start).days // 7
        weeks_after = (end - departure_date).days // 7
        if any(
            (departure_date + timedelta(weeks=offset)).day == departure_date.day
            for offset in range(-weeks_before, weeks_after + 1)
            if offset != 0
        ):
            continue
        comparison = {
            "observed_at": observation["observed_at"],
            "board_payload_sha256": observation["payload_sha256"],
            "board_time_text": observation["reported_time_text"],
            "indicator_exit_clock": touch.indicator_exit_clock,
            "displayed_clock_delta_minutes": None,
            "clock_basis": "as_displayed_timezone_unspecified",
        }
        if touch.indicator_exit_clock is not None:
            comparison["displayed_clock_delta_minutes"] = _minutes(clock) - _minutes(
                touch.indicator_exit_clock
            )
        comparisons.append(comparison)
    return comparisons


def _reconcile_stay(touch: HistoricalTouch) -> dict:
    if (
        touch.arrival_date is None
        or touch.departure_date is None
        or touch.indicator_entry_clock is None
        or touch.indicator_exit_clock is None
        or touch.reported_stay is None
    ):
        return {"status": "incomplete", "reconciled_minutes": None}
    calculated = (
        (touch.departure_date - touch.arrival_date).days * 1440
        + _minutes(touch.indicator_exit_clock)
        - _minutes(touch.indicator_entry_clock)
    )
    reported = _minutes(touch.reported_stay)
    reconciles = calculated >= 0 and calculated == reported
    return {
        "status": "reconciled" if reconciles else "unreconciled",
        "reported_minutes": reported,
        "calculated_minutes": calculated,
        "reconciled_minutes": reported if reconciles else None,
        "clock_basis": "as_displayed_timezone_unspecified",
    }


def _minutes(text: str) -> int:
    hours, minutes = map(int, text.split(":"))
    return hours * 60 + minutes
