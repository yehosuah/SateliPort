"""Select one verifiable satellite preview within a historical window."""

from contextlib import closing
from datetime import datetime

from puertogt.pass_coverage import pass_key
from puertogt.store import Store, confined_path, sha256_file, utc_text


def evidence_for_window(
    store: Store, *, zone_id: str, start: datetime, end: datetime, minimum: float
) -> dict:
    with closing(store.connect()) as connection:
        rows = connection.execute(
            """
            SELECT o.observation_id, o.acquisition_key, o.captured_at, o.observable_fraction,
                   o.sensor, o.recipe_version, o.model_id, o.processed_at, o.review_status,
                   a.scene_id, a.provider, a.product_level, a.published_at,
                   p.asset_id, p.path, p.size_bytes, p.sha256, p.attribution
              FROM observations o
              JOIN acquisitions a ON a.acquisition_key = o.acquisition_key
              LEFT JOIN assets p ON p.observation_id = o.observation_id
                 AND o.status IN ('usable', 'partial') AND o.observable_fraction > 0
                 AND p.state = 'ready' AND p.mime_type = 'image/png'
                 AND json_extract(p.metadata_json, '$.role') = 'preview'
             WHERE o.port_id = 'stc' AND o.zone_id = ?
               AND o.captured_at >= ? AND o.captured_at < ?
               AND o.review_status != 'rejected'
             ORDER BY o.observable_fraction DESC, o.captured_at DESC,
                      o.processed_at DESC, o.observation_id, p.asset_id
            """,
            (zone_id, utc_text(start), utc_text(end)),
        ).fetchall()

    result = {
        "port_id": "stc",
        "zone_id": zone_id,
        "start": utc_text(start),
        "end": utc_text(end),
        "min_observable_fraction": minimum,
        "status": "no_usable_scene" if rows else "no_observations",
        "scene": None,
    }
    for row in rows:
        if row["asset_id"] is None:
            continue
        try:
            path = confined_path(store.data_dir, row["path"])
            if path.stat().st_size != row["size_bytes"] or sha256_file(path) != row["sha256"]:
                continue
        except (OSError, ValueError):
            continue
        scene = dict(row)
        scene.pop("path")
        scene.pop("size_bytes")
        scene["pass_key"] = pass_key(scene["acquisition_key"], scene["sensor"])
        result["scene"] = scene
        result["status"] = (
            "usable" if scene["observable_fraction"] >= minimum else "below_threshold"
        )
        break
    return result
