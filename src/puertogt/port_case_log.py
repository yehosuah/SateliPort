"""Append-only analyst decisions, separate from EMPORNAC observations."""

from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from sqlite3 import connect
from typing import Annotated, Literal
from uuid import UUID

from pydantic import StringConstraints

from puertogt.contracts import Contract
from puertogt.port_calls import history, lookup_key, utc_text

CREATE_LOG = """
CREATE TABLE IF NOT EXISTS port_decisions (
    decision_id TEXT PRIMARY KEY,
    vessel TEXT NOT NULL,
    voyage TEXT NOT NULL,
    state TEXT NOT NULL,
    note TEXT NOT NULL,
    evidence_sha256 TEXT NOT NULL,
    recorded_at TEXT NOT NULL
)
"""


class Decision(Contract):
    decision_id: UUID
    vessel: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    voyage: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    state: Literal["investigar", "pendiente", "revisado"]
    note: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=600)]
    evidence_sha256: Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]


class DecisionConflict(ValueError):
    """A retry attempted to use an existing decision ID for different content."""


def record(path: Path, archive: Path, decision: Decision) -> None:
    evidence = history(archive, vessel=decision.vessel, voyage=decision.voyage)["observations"]
    if not any(row["payload_sha256"] == decision.evidence_sha256 for row in evidence):
        raise ValueError("El corte indicado no corresponde a este buque y viaje")
    payload = (
        decision.vessel,
        decision.voyage,
        decision.state,
        decision.note,
        decision.evidence_sha256,
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(connect(path)) as db, db:
        db.execute(CREATE_LOG)
        cursor = db.execute(
            """INSERT INTO port_decisions VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(decision_id) DO NOTHING""",
            (str(decision.decision_id), *payload, utc_text(datetime.now(timezone.utc))),
        )
        if not cursor.rowcount:
            existing = db.execute(
                """SELECT vessel, voyage, state, note, evidence_sha256
                   FROM port_decisions WHERE decision_id=?""",
                (str(decision.decision_id),),
            ).fetchone()
            if existing != payload:
                raise DecisionConflict("La misma decisión ya se registró con otros datos")


def list_cases(path: Path) -> list[dict]:
    if not path.is_file():
        return []
    cases = {}
    with closing(connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)) as db:
        for vessel, voyage, state, note, digest, timestamp in db.execute(
            """SELECT vessel, voyage, state, note, evidence_sha256, recorded_at
               FROM port_decisions ORDER BY rowid"""
        ):
            case = cases.setdefault(
                (lookup_key(vessel), lookup_key(voyage)),
                {"vessel": vessel, "voyage": voyage, "log": []},
            )
            case["state"] = state
            case["log"].append(
                {"state": state, "note": note, "at": timestamp, "evidence_sha256": digest}
            )
    return list(cases.values())
