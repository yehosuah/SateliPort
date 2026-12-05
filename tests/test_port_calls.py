import hashlib
import json
import sqlite3
from contextlib import closing

import pytest

from puertogt.cli import execute, parser


def write_snapshot(path, **overrides):
    snapshot = {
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
                "vessel_type": "PORTACONTENEDORES",
            }
        ],
        **overrides,
    }
    path.write_text(json.dumps(snapshot, ensure_ascii=False), encoding="utf-8")
    return path


def run_port_calls(data_dir, *arguments):
    return execute(parser().parse_args(["--data-dir", str(data_dir), "port-calls", *arguments]))


def read_history(data_dir, *options):
    return run_port_calls(
        data_dir, "history", "--vessel", " BUQUE  sintético ", "--voyage", "01/26", *options
    )["observations"]


def test_history_shows_only_information_at_cutoff_and_keeps_source_clock(tmp_path):
    volume = tmp_path / "data"
    first = write_snapshot(tmp_path / "first.json")
    later = write_snapshot(
        tmp_path / "later.json",
        status="atracado",
        observed_at="2026-12-05T03:20:00Z",
        rows=[
            {"vessel": "Buque Sintético", "voyage": "01/26", "reported_time_text": "Sáb/05 01:15"},
            {"vessel": "Buque Sintético", "voyage": "02/26"},
        ],
        reported_count=2,
    )
    run_port_calls(volume, "ingest", str(later))
    run_port_calls(volume, "ingest", str(first))
    with_cutoff = read_history(volume, "--as-of", "2026-12-04T18:30:00-06:00")
    assert [row["status"] for row in with_cutoff] == ["confirmado"]
    assert [row["status"] for row in read_history(volume)] == ["confirmado", "atracado"]
    assert len(read_history(volume, "--since", "2026-12-05T00:30:01Z")) == 1
    archived = with_cutoff[0]
    assert archived["reported_time_text"] == "Sáb/05 04:00"
    assert archived["published_at"] is None and archived["effective_at"] is None
    assert archived["observed_at"] == "2026-12-05T00:30:00.000000Z"
    assert archived["payload_sha256"] == hashlib.sha256(first.read_bytes()).hexdigest()
    assert not (volume / "catalog.sqlite").exists()


def test_retry_is_idempotent_and_a_conflicting_receipt_preserves_bytes(tmp_path):
    volume = tmp_path / "data"
    original = write_snapshot(tmp_path / "original.json")
    assert run_port_calls(volume, "ingest", str(original))["disposition"] == "archived"
    assert run_port_calls(volume, "ingest", str(original))["disposition"] == "already_archived"
    conflict = write_snapshot(
        tmp_path / "conflict.json", observed_at="2026-12-05T00:30:00Z", reported_count=3
    )
    with pytest.raises(ValueError, match="observation time and scope already differs"):
        run_port_calls(volume, "ingest", str(conflict))
    assert len(read_history(volume)) == 1
    with closing(sqlite3.connect(volume / "port-calls.sqlite")) as db:
        assert db.execute("SELECT input_json FROM empornac_snapshots").fetchone()[0] == (
            original.read_bytes()
        )
        with db:
            db.execute("UPDATE empornac_snapshots SET input_json=?", (conflict.read_bytes(),))
    with pytest.raises(ValueError, match="SHA256 verification"):
        read_history(volume)


def test_partial_or_empty_list_does_not_invent_a_state(tmp_path):
    volume = tmp_path / "data"
    partial = write_snapshot(tmp_path / "partial.json", reported_count=5)
    empty = write_snapshot(tmp_path / "empty.json", status="zarpado", reported_count=0, rows=[])
    assert run_port_calls(volume, "ingest", str(partial))["all_reported_rows_captured"] is False
    assert run_port_calls(volume, "ingest", str(empty))["all_reported_rows_captured"] is True
    assert [row["status"] for row in read_history(volume)] == ["confirmado"]


def test_modified_index_time_cannot_make_an_observation_appear_earlier(tmp_path):
    volume = tmp_path / "data"
    input_path = write_snapshot(tmp_path / "snapshot.json")
    run_port_calls(volume, "ingest", str(input_path))
    with closing(sqlite3.connect(volume / "port-calls.sqlite")) as db, db:
        db.execute("UPDATE empornac_snapshots SET observed_at='2026-12-04T00:00:00.000000Z'")
    with pytest.raises(ValueError, match="observation time differs"):
        read_history(volume, "--as-of", "2026-12-04T12:00:00Z")


@pytest.mark.parametrize(
    "invalid",
    [
        {"observed_at": "2026-12-04T18:30:00"},
        {"observed_at": 1796430600},
        {"observed_at": "1796430600"},
        {"end_date": "2026-11-30"},
        {"reported_count": 0},
    ],
)
def test_invalid_receipt_creates_no_archive(tmp_path, invalid):
    input_path = write_snapshot(tmp_path / "invalid.json", **invalid)
    volume = tmp_path / "data"
    with pytest.raises(ValueError):
        run_port_calls(volume, "ingest", str(input_path))
    assert not volume.exists()
