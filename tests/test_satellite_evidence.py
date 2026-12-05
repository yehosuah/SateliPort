from fastapi.testclient import TestClient

from puertogt.api import create_app
from puertogt.jobs import JobQueue
from puertogt.store import Store


def add_preview(store, hour, fraction, *, zone="stc_fondeo", rejected=False):
    acquisition_key = f"S2B:L1C:20250331T{hour:02}0000:R097:{zone}"
    job_id = JobQueue(store).enqueue(
        {
            "acquisition_key": acquisition_key,
            "scene_id": f"scene-{hour}-{zone}",
            "sensor": "sentinel-2",
            "product_level": "L1C",
            "captured_at": f"2025-03-31T{hour:02}:00:00Z",
            "published_at": f"2025-03-31T{hour + 1:02}:00:00Z",
            "footprint": {},
            "port_ids": ["stc"],
        },
        zone,
        "test-v1",
    )
    with store.transaction() as connection:
        observation_id = connection.execute(
            "SELECT observation_id FROM jobs WHERE job_id = ?", (job_id,)
        ).fetchone()[0]
        connection.execute(
            "UPDATE observations SET status = 'partial', observable_fraction = ?, review_status = ? "
            "WHERE observation_id = ?",
            (fraction, "rejected" if rejected else "provisional", observation_id),
        )
    preview = store.data_dir / f"{observation_id}.png"
    preview.write_bytes(b"synthetic preview bytes")
    store.register_asset(
        preview.name,
        observation_id=observation_id,
        metadata={"role": "preview", "mime_type": "image/png", "attribution": "Synthetic fixture"},
    )
    return preview


def test_window_distinguishes_partial_evidence_from_missing_observations(tmp_path):
    store = Store(tmp_path / "catalog.sqlite")
    add_preview(store, 10, 0.835)
    add_preview(store, 11, 1.0, rejected=True)
    add_preview(store, 12, 1.0, zone="stc_muelles")
    add_preview(store, 13, 1.0)
    client = TestClient(create_app(store))
    params = {"zone_id": "stc_fondeo", "start": "2025-03-31T04:00:00-06:00", "end": "2025-03-31T13:00:00Z"}
    response = client.get("/v1/satellite-evidence", params=params)
    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "below_threshold"
    assert result["scene"]["observable_fraction"] == 0.835
    assert result["scene"]["captured_at"] == "2025-03-31T10:00:00.000000Z"
    assert result["scene"]["published_at"] == "2025-03-31T11:00:00.000000Z"
    assert result["scene"]["pass_key"] == "S2B:L1C:20250331T100000:R097"
    assert "path" not in result["scene"]
    assert client.get(f"/v1/assets/{result['scene']['asset_id']}").content == b"synthetic preview bytes"

    params["min_observable_fraction"] = 0.5
    assert client.get("/v1/satellite-evidence", params=params).json()["status"] == "usable"
    params["start"] = "2025-03-31T10:30:00Z"
    empty = client.get("/v1/satellite-evidence", params=params).json()
    assert empty["status"] == "no_observations"
    assert empty["scene"] is None
    for start in ("2025-03-31T10:00:00", params["end"]):
        assert client.get("/v1/satellite-evidence", params=params | {"start": start}).status_code == 422


def test_window_skips_a_preview_whose_bytes_changed(tmp_path):
    store = Store(tmp_path / "catalog.sqlite")
    lesser = add_preview(store, 10, 0.8)
    corrupt = add_preview(store, 11, 1.0)
    corrupt.write_bytes(b"different preview bytes")
    client = TestClient(create_app(store))
    params = {"zone_id": "stc_fondeo", "start": "2025-03-31T09:00:00Z", "end": "2025-03-31T12:00:00Z"}
    assert client.get("/v1/satellite-evidence", params=params).json()["scene"]["observable_fraction"] == 0.8

    lesser.write_bytes(b"different preview bytes")
    result = client.get("/v1/satellite-evidence", params=params).json()
    assert result["status"] == "no_usable_scene"
    assert result["scene"] is None
