import json
from uuid import uuid4

from fastapi.testclient import TestClient

from puertogt.api import create_app
from puertogt.port_calls import ingest
from puertogt.store import Store

ORIGIN = "http://127.0.0.1:8793"


def make_snapshot(path, status="confirmado", time="2026-12-04T18:00:00-06:00", total=1):
    source = path / f"{status}-{time.replace(':', '')}.json"
    source.write_text(
        json.dumps(
            {
                "schema_version": "empornac-situacion-v1",
                "observed_at": time,
                "status": status,
                "start_date": "2026-12-01",
                "end_date": "2026-12-04",
                "reported_count": total,
                "rows": [
                    {
                        "vessel": "Buque sintético",
                        "voyage": "V1",
                        "reported_time_text": "Mié/02 15:45",
                    }
                ],
            }
        )
    )
    return ingest(path / "port-calls.sqlite", source)


def desk(path, host="127.0.0.1"):
    return TestClient(
        create_app(Store(path / "catalog.sqlite")), base_url=ORIGIN, client=(host, 58000)
    )


def test_board_prefers_complete_cuts_and_detail_keeps_partial_reads(tmp_path):
    client = desk(tmp_path)
    assert "Escalas en Santo Tomás" in client.get("/").text
    assert client.get("/v1/port-calls").json()["lists"] == []
    complete = make_snapshot(tmp_path)
    partial = make_snapshot(tmp_path, time="2026-12-04T18:10:00-06:00", total=2)
    make_snapshot(tmp_path, "zarpado")
    lists = client.get("/v1/port-calls").json()
    assert lists["last_observed_at"] == partial["observed_at"]
    confirmed = next(item for item in lists["lists"] if item["status"] == "confirmado")
    assert confirmed["payload_sha256"] == complete["payload_sha256"]
    trace = client.get("/v1/port-calls/trace", params={"vessel": "Buque sintético", "voyage": "V1"})
    assert trace.status_code == 200
    assert [row["all_reported_rows_captured"] for row in trace.json()["observations"]] == [
        True,
        True,
        False,
    ]
    assert trace.json()["closure"] is None
    assert "Selecciona una observación" in client.get("/satelite").text


def test_departure_detail_uses_the_selected_local_report(tmp_path):
    make_snapshot(tmp_path, "zarpado")
    (tmp_path / "port-call-history.json").write_text(
        json.dumps(
            {
                "schema_version": "empornac-historical-v1",
                "observed_at": "2026-12-04T18:30:00-06:00",
                "start_date": "2026-12-01",
                "end_date": "2026-12-04",
                "reported_count": 1,
                "trips": [
                    {
                        "vessel": "Buque sintético",
                        "carrier_voyage": "V1",
                        "port_voyage": "OFICIAL",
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
                    }
                ],
            }
        )
    )
    client = desk(tmp_path)
    assert client.get("/v1/port-calls").json()["attention"] == [
        {
            "vessel": "Buque sintético",
            "voyage": "V1",
            "kind": "reported_clock_mismatch",
            "minutes": 50,
        },
    ]
    closure = client.get(
        "/v1/port-calls/trace", params={"vessel": "Buque sintético", "voyage": "V1"}
    ).json()["closure"]
    assert closure["status"] == "linked"
    assert closure["stay"]["reconciled_minutes"] == 1109
    assert closure["board_clock_comparisons"][0]["displayed_clock_delta_minutes"] == -50


def test_case_actions_are_local_idempotent_and_bound_to_evidence(tmp_path):
    observed = make_snapshot(tmp_path)
    payload = {
        "decision_id": str(uuid4()),
        "vessel": "Buque sintético",
        "voyage": "V1",
        "state": "investigar",
        "note": "Verificar la hora del indicador.",
        "evidence_sha256": observed["payload_sha256"],
    }
    path = "/v1/port-calls/cases"
    client = desk(tmp_path)
    assert desk(tmp_path, host="192.0.2.10").get(path).status_code == 403
    assert client.post(path, json=payload).status_code == 403
    assert (
        client.post(path, json=payload, headers={"origin": "https://example.com"}).status_code
        == 403
    )
    headers = {"origin": ORIGIN}
    assert client.post(path, json={**payload, "voyage": "otro"}, headers=headers).status_code == 422
    assert client.post(path, json=payload, headers=headers).status_code == 200
    assert client.post(path, json=payload, headers=headers).status_code == 200
    assert client.post(path, json={**payload, "note": "otra"}, headers=headers).status_code == 409
    saved = desk(tmp_path).get(path).json()["items"][0]
    assert len(saved["log"]) == 1
    assert saved["log"][0]["evidence_sha256"] == observed["payload_sha256"]
