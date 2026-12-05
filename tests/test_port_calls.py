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


@pytest.fixture
def reconciliation_case(tmp_path):
    archive = tmp_path / "data"
    departure_file = write_snapshot(
        tmp_path / "departed.json",
        status="zarpado",
        rows=[
            {"vessel": "Buque Sintético", "voyage": "01/26", "reported_time_text": "Mié/02 15:45"}
        ],
    )
    run_port_calls(archive, "ingest", str(departure_file))
    report = {
        "schema_version": "empornac-historical-v1",
        "observed_at": "2026-12-04T18:35:00-06:00",
        "start_date": "2026-12-01",
        "end_date": "2026-12-04",
        "reported_count": 2,
        "trips": [
            {
                "vessel": "Buque Sintético",
                "carrier_voyage": "01/26",
                "port_voyage": "2026000001",
                "berth_date": "2026-12-01",
                "touches": [
                    {
                        "touch_number": "1",
                        "arrival_date": "2026-12-01",
                        "departure_date": "2026-12-02",
                        "indicator_entry_clock": "22:06",
                        "indicator_exit_clock": "16:35",
                        "reported_stay": "18:29",
                    }
                ],
            },
            {
                "vessel": "Buque Sintético",
                "carrier_voyage": "02/26",
                "port_voyage": "2026000002",
                "berth_date": "2026-12-04",
            },
        ],
    }
    return archive, tmp_path / "historical.json", report


def run_reconciliation(case):
    archive, report_file, report = case
    report_file.write_text(json.dumps(report, ensure_ascii=False), encoding="utf-8")
    return run_port_calls(
        archive, "reconcile", str(report_file), "--vessel", "buque sintético", "--voyage", "01/26"
    )


def test_reconcile_keeps_distinct_clocks_and_checks_stay(reconciliation_case):
    result = run_reconciliation(reconciliation_case)
    assert result["status"] == "linked"
    assert result["candidate_port_voyages"] == ["2026000001"]
    assert result["historical_trip"]["port_voyage"] == "2026000001"
    comparison = result["board_clock_comparisons"][0]
    assert comparison["board_time_text"] == "Mié/02 15:45"
    assert comparison["indicator_exit_clock"] == "16:35"
    assert comparison["displayed_clock_delta_minutes"] == -50
    assert comparison["clock_basis"] == "as_displayed_timezone_unspecified"
    assert result["stay"]["reconciled_minutes"] == 18 * 60 + 29


def test_unreconciled_stay_does_not_override_the_published_value(reconciliation_case):
    reconciliation_case[2]["trips"][0]["touches"][0]["reported_stay"] = "18:00"
    result = run_reconciliation(reconciliation_case)
    assert result["status"] == "linked"
    assert result["stay"]["status"] == "unreconciled"
    assert result["stay"]["reported_minutes"] == 18 * 60
    assert result["stay"]["reconciled_minutes"] is None


@pytest.mark.parametrize(
    ("change", "expected"),
    [
        ("truncated", "historical_list_incomplete"),
        ("same_name_only", "no_trip_match"),
        ("two_candidates", "ambiguous_trip"),
        ("unchecked_touch", "touch_not_checked"),
        ("empty_touch_report", "touch_not_visible"),
        ("mismatched_day", "departure_date_unmatched"),
        ("same_day_touches", "ambiguous_touch"),
        ("future_board_capture", "no_observed_departure"),
    ],
)
def test_reconcile_exposes_unresolved_links(reconciliation_case, change, expected):
    report = reconciliation_case[2]
    first, second = report["trips"]
    if change == "truncated":
        report["reported_count"] += 1
    elif change == "same_name_only":
        first["carrier_voyage"] = "03/26"
    elif change == "two_candidates":
        second["carrier_voyage"] = "01/26"
    elif change == "unchecked_touch":
        first["touches"] = None
    elif change == "empty_touch_report":
        first["touches"] = []
    elif change == "mismatched_day":
        first["touches"][0]["departure_date"] = "2026-12-03"
    elif change == "same_day_touches":
        first["touches"].append({**first["touches"][0], "touch_number": "2"})
    elif change == "future_board_capture":
        report["observed_at"] = "2026-12-04T18:29:00-06:00"
    result = run_reconciliation(reconciliation_case)
    assert result["status"] == expected
    assert "stay" not in result


def test_board_window_with_two_possible_dates_is_ambiguous(reconciliation_case, tmp_path):
    archive = tmp_path / "long-report-data"
    departure_file = write_snapshot(
        tmp_path / "ambiguous-board.json",
        start_date="2026-09-02",
        end_date="2026-12-04",
        status="zarpado",
        rows=[
            {"vessel": "Buque Sintético", "voyage": "01/26", "reported_time_text": "Mié/02 15:45"}
        ],
    )
    run_port_calls(archive, "ingest", str(departure_file))
    result = run_reconciliation((archive, *reconciliation_case[1:]))
    assert result["status"] == "departure_date_unmatched"
