"""
AstrologyStudio ·
server/tests/test_installable.py

The installed app (PWA): the manifest is served as a manifest, and the service worker and icons
are served as themselves rather than as the app's page.

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from astrologystudio.app import create_app
from astrologystudio.config import Settings

from .fake_ephemeral import FakeEphemeral


def test_manifest_worker_and_icons(tmp_path: Path) -> None:
    web = tmp_path / "web"
    (web / "icons").mkdir(parents=True)
    (web / "index.html").write_text("<!doctype html><title>app</title>")
    (web / "manifest.webmanifest").write_text('{"name": "AstrologyStudio"}')
    (web / "sw.js").write_text("self.addEventListener('fetch', () => {});")
    (web / "icons" / "icon-192.png").write_bytes(b"\x89PNG\r\n\x1a\n")
    app = create_app(Settings(data_dir=tmp_path / "data", ephemeral_url="http://ephemeral.test", web_dir=web))
    app.state.ephemeral_transport = FakeEphemeral().transport
    with TestClient(app) as client:
        manifest = client.get("/manifest.webmanifest")
        assert manifest.status_code == 200
        assert manifest.headers["content-type"].startswith("application/manifest+json")
        assert manifest.json()["name"] == "AstrologyStudio"

        worker = client.get("/sw.js")
        assert "javascript" in worker.headers["content-type"]
        assert worker.headers["cache-control"] == "no-cache"  # a new release's worker is picked up
        assert "addEventListener" in worker.text

        icon = client.get("/icons/icon-192.png")
        assert icon.headers["content-type"] == "image/png"
        # The app's own addresses still get the page.
        assert "<title>app</title>" in client.get("/charts/abc").text
