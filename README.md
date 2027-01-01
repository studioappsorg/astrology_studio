# AstrologyStudio

Astrology charts and basic cosmobiology, with everything that's needed and nothing
that isn't. Free and MIT licensed, to run on your own server.

Every calculation and every chart lives in [ephemeralREST](https://github.com/gmelh/ephemeralREST)
(Swiss Ephemeris). AstrologyStudio is the screens and working tools around it: each
person enters their own ephemeralREST API key, and their display preferences stay in
this install.

| Folder | Contents |
| --- | --- |
| [`server/`](server/README.md) | API and server (Python, FastAPI, SQLite) |
| [`web/`](web/README.md) | The web app (Preact + TypeScript), served by the server |
| [`install/`](install/README.md) | The one-line installer and the `astrologystudio` command it adds |

See the [user guide](docs/user-guide.md) for everything the app does.

## Install

```sh
curl -fsSL https://getstudioapps.com/astro | sudo bash
```

The code is at [github.com/studioappsorg/astrology_studio](https://github.com/studioappsorg/astrology_studio);
releases (and the image, `ghcr.io/studioappsorg/astrologystudio`) are published from there.
Then open the address it gives you, create the owner account, connect ephemeralREST
and add your API key.

## Development

In VS Code: open this folder and press **F5**. The first time, it installs what's needed
(Python 3.12+ and Node 22+ must be on your PC). The app opens at http://localhost:8100 and
rebuilds as you edit. See
[VS Code Setup.md](VS%20Code%20Setup.md) for the details.

Without VS Code:

```sh
python3 -m venv .venv && .venv/bin/pip install -e "server[dev]"
cd web && npm ci && npm run build && cd ..
.venv/bin/astrologystudio serve --port 8100      # API docs at /api/docs
```

Tests:

```sh
cd server && ../.venv/bin/pytest -q              # server
cd web && npm test                               # web app: geometry, formats, colours, presets
# Browser tests of the main paths (Chromium, against a stand-in ephemeralREST):
.venv/bin/pip install -e "server[e2e]" && .venv/bin/python -m playwright install chromium
cd web && npm run build && cd ../server && ../.venv/bin/pytest -m e2e -q
```

## What's new

See the [changelog](CHANGELOG.md).

## Credits

Astrology symbols: [Astronomicon](https://astronomicon.co/en/astronomicon-fonts/) by Roberto Corona,
under the [SIL Open Font License](web/fonts/OFL.txt). The app ships a copy remapped to the standard
Unicode astrology characters, renamed "Studio Astro Glyphs" as the licence requires
([how it's made](web/fonts/make-glyph-font.py)).
