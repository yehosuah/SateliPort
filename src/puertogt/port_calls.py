"""Local archive of EMPORNAC's published lists, independent of the Sentinel catalog."""

from contextlib import closing
from datetime import date, datetime
from hashlib import sha256
from pathlib import Path
from sqlite3 import connect
from typing import Annotated, Literal

from pydantic import Field, StringConstraints, field_validator, model_validator

from puertogt.contracts import Contract, as_utc

SOURCE_URL = "https://logistic.santotomasport.com.gt/ords/r/ws_tablero/situacion-puerto/home"
Status = Literal[
    "anunciado", "confirmado", "atracado", "fondeo_interno", "fondeo_externo", "zarpado"
]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]

CREATE_ARCHIVE = """
CREATE TABLE IF NOT EXISTS empornac_snapshots (
    observed_at TEXT NOT NULL,
    status TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    payload_sha256 TEXT NOT NULL,
    input_json BLOB NOT NULL,
    PRIMARY KEY (observed_at, status, start_date, end_date)
)
"""


class PublishedRow(Contract):
    vessel: Label
    voyage: Label | None = None
    reported_time_text: Label | None = None
    vessel_type: Label | None = None


class CaptureWindow(Contract):
    observed_at: datetime
    start_date: date
    end_date: date

    @field_validator("observed_at", mode="before")
    @classmethod
    def parse_observed_at(cls, value) -> datetime:
        if not isinstance(value, str):
            raise ValueError("Use an ISO8601 observation timestamp with UTC offset")
        return as_utc(datetime.fromisoformat(value))

    @model_validator(mode="after")
    def validate_window(self):
        if self.end_date < self.start_date:
            raise ValueError("The portal date window is reversed")
        return self


class Snapshot(CaptureWindow):
    schema_version: Literal["empornac-situacion-v1"]
    status: Status
    reported_count: int = Field(strict=True, ge=0)
    rows: list[PublishedRow]

    @model_validator(mode="after")
    def validate_count(self):
        if len(self.rows) > self.reported_count:
            raise ValueError("Captured rows exceed the count reported by the portal")
        return self

    def receipt(self, digest: str) -> dict:
        return {
            "port_id": "stc",
            "source_url": SOURCE_URL,
            "observed_at": utc_text(self.observed_at),
            "status": self.status,
            "start_date": self.start_date.isoformat(),
            "end_date": self.end_date.isoformat(),
            "reported_count": self.reported_count,
            "captured_count": len(self.rows),
            "all_reported_rows_captured": len(self.rows) == self.reported_count,
            "payload_sha256": digest,
        }


def utc_text(value: datetime) -> str:
    return as_utc(value).isoformat(timespec="microseconds").replace("+00:00", "Z")


def ingest(path: Path, evidence: Path) -> dict:
    payload = evidence.read_bytes()
    snapshot = Snapshot.model_validate_json(payload)
    digest = sha256(payload).hexdigest()
    key = (
        utc_text(snapshot.observed_at),
        snapshot.status,
        snapshot.start_date.isoformat(),
        snapshot.end_date.isoformat(),
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(connect(path)) as db, db:
        db.execute(CREATE_ARCHIVE)
        inserted = db.execute(
            """INSERT INTO empornac_snapshots
               (observed_at, status, start_date, end_date, payload_sha256, input_json)
               VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING""",
            (*key, digest, payload),
        ).rowcount
        if not inserted:
            recorded = db.execute(
                """SELECT payload_sha256 FROM empornac_snapshots
                   WHERE observed_at=? AND status=? AND start_date=? AND end_date=?""",
                key,
            ).fetchone()[0]
            if recorded != digest:
                raise ValueError("A snapshot with this observation time and scope already differs")
    return {
        **snapshot.receipt(digest),
        "disposition": "archived" if inserted else "already_archived",
    }


def history(
    path: Path,
    *,
    vessel: str,
    voyage: str,
    since: datetime | None = None,
    as_of: datetime | None = None,
) -> dict:
    vessel_key, voyage_key = lookup_key(vessel), lookup_key(voyage)
    if not vessel_key or not voyage_key:
        raise ValueError("Supply both a vessel name and a voyage number")
    lower = utc_text(since) if since is not None else None
    upper = utc_text(as_of) if as_of is not None else None
    if lower is not None and upper is not None and lower > upper:
        raise ValueError("History start must be at or before the cutoff")
    observations = []
    for snapshot, digest in _snapshots(path, lower, upper):
        for row in snapshot.rows:
            if lookup_key(row.vessel) == vessel_key and lookup_key(row.voyage) == voyage_key:
                observations.append(
                    {
                        **snapshot.receipt(digest),
                        **row.model_dump(),
                        "published_at": None,
                        "effective_at": None,
                    }
                )
    return {
        "vessel": vessel,
        "voyage": voyage,
        "since": lower,
        "as_of": upper,
        "observations": observations,
    }


def latest_lists(path: Path) -> dict:
    """Prefer a complete list for each status, retaining partial cuts in the timeline."""
    if not path.is_file():
        return {"source_url": SOURCE_URL, "last_observed_at": None, "lists": []}
    lists = {}
    last_observed_at = None
    for snapshot, digest in _snapshots(path):
        receipt = snapshot.receipt(digest)
        last_observed_at = receipt["observed_at"]
        previous = lists.get(snapshot.status)
        if (
            previous is None
            or not previous["all_reported_rows_captured"]
            or receipt["all_reported_rows_captured"]
        ):
            lists[snapshot.status] = {
                **receipt,
                "rows": [row.model_dump() for row in snapshot.rows],
            }
    return {
        "source_url": SOURCE_URL,
        "last_observed_at": last_observed_at,
        "lists": list(lists.values()),
    }


def _snapshots(path: Path, lower: str | None = None, upper: str | None = None):
    if not path.is_file():
        raise FileNotFoundError("No port-call archive found. Import a snapshot first.")
    with closing(connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)) as db:
        snapshots = db.execute(
            """SELECT observed_at, payload_sha256, input_json FROM empornac_snapshots
               WHERE (? IS NULL OR observed_at >= ?) AND (? IS NULL OR observed_at <= ?)
               ORDER BY observed_at, status, start_date, end_date""",
            (lower, lower, upper, upper),
        )
        for observed_at, digest, payload in snapshots:
            if sha256(payload).hexdigest() != digest:
                raise ValueError("Stored snapshot bytes failed SHA256 verification")
            snapshot = Snapshot.model_validate_json(payload)
            if utc_text(snapshot.observed_at) != observed_at:
                raise ValueError("Stored observation time differs from the archived snapshot")
            yield snapshot, digest


def lookup_key(value: str | None) -> str:
    return " ".join((value or "").split()).casefold()
