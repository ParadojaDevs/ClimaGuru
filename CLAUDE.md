# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

ClimaGuru is a weather application with a clean client-server architecture:

- **Backend**: Flask API REST with JWT authentication (private zone) + public radar/weather endpoints (no auth)
- **Frontend**: React 18 + Vite + Leaflet (public map) with React Router
- **Database**: MySQL via Tailscale (private zone) + SQLite (public zone, isolated)
- **External APIs**: Open-Meteo (weather), IDEAM bart.ideam.gov.co (radar), OpenStreetMap (tiles)

## Key Architectural Decisions

1. **Two zones**:
   - **Private** (`/login`, `/dashboard`, `/users`): JWT in httpOnly cookies, MySQL/SQLAlchemy, Tailscale VPN to MySQL VM
   - **Public** (`/`, `/api/public/*`): No auth, SQLite (`backend/data/climaguru_public.sqlite`), throttle per IP hash, cache with TTL

2. **Public SQLite is isolated**: `public_db.py` uses raw sqlite3 (WAL mode), separate from SQLAlchemy models. Tables: `weather_cache`, `radar_scans`, `public_requests_log`.

3. **Radar georeferencing (F3.1a/F3.1b)**: `backend/services/radar_georef.py` defines 4 radars with confidence states:
   - `verified`: calibrated with PNG/GeoTIFF pair (none today)
   - `derived`: bounds from historical GeoTIFF, no temporal validation (GUA, MUN)
   - `assumed`: hypothesis from 300km radius + station coords (BAR, CAR)
   
   Visualization policy: `derived` = allowed with warning, `assumed` = blocked. Never upgrade state without evidence.

4. **IDEAM manifest parsing**: Single-line space-separated tokens handled via `split()`, deduped, sorted ascending, max 24 frames, URL validation against `bart.ideam.gov.co` (SSRF-safe).

## Common Commands

### Backend
```bash
cd backend
# Install deps
pip install -r requirements.txt

# Run server
python app.py

# Run tests (all)
python -m pytest tests -q

# Run specific test file
python -m pytest tests/test_radar_georef.py -v
python -m pytest tests/test_radar_f31b.py -v

# Run with coverage
python -m pytest tests --cov=routes --cov=services --cov=database

# CLI for radar georef (offline, no network)
python -m services.radar_georef --list
python -m services.radar_georef --radar guaviare
```

### Frontend
```bash
cd frontend
# Install deps
npm install

# Dev server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview

# Run tests (Vitest)
npx vitest run

# Run tests in watch mode
npx vitest

# Run single test file
npx vitest run src/components/radarOverlayPolicy.test.jsx
```

### Full Stack Development
```bash
# Terminal 1: Backend
cd backend && python app.py

# Terminal 2: Frontend
cd frontend && npm run dev

# Frontend at http://localhost:5173, Backend at http://localhost:5000
```

## Project Structure

```
ClimaGuru/
├── backend/
│   ├── app.py                 # Flask app factory, registers blueprints
│   ├── config.py              # Config classes (Dev/Prod/Test)
│   ├── routes/
│   │   ├── __init__.py
│   │   ├── auth.py            # POST /login, JWT cookies
│   │   ├── public.py          # Public endpoints (radar, weather, cities)
│   │   └── users.py           # CRUD users (JWT required)
│   ├── services/
│   │   ├── ideam_radar_client.py  # IDEAM radar API client
│   │   ├── open_meteo_client.py   # Open-Meteo weather client
│   │   └── radar_georef.py        # Georeferencing + policy (F3.1a/b)
│   ├── database/
│   │   ├── public_db.py       # SQLite for public zone (cache, scans, throttle)
│   │   └── ...                # MySQL/SQLAlchemy for private zone
│   ├── models/                # SQLAlchemy models (User, Consulta, ApiKey, DatosClima)
│   ├── tests/                 # pytest (138 tests, mocked upstreams)
│   └── data/                  # SQLite file: climaguru_public.sqlite
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── RadarViewer.jsx        # Radar panel (composite/overlay/frames)
│   │   │   ├── RadarOverlayLayer.jsx  # Leaflet ImageOverlay wrapper
│   │   │   ├── radarOverlayPolicy.js  # Frontend visualization policy
│   │   │   ├── radarTime.js           # COT stamp parsing, age, staleness
│   │   │   ├── PublicMap.jsx          # Leaflet map + markers + overlay
│   │   │   └── WeatherPanel.jsx       # Weather display
│   │   ├── services/api.js       # Axios wrapper for backend endpoints
│   │   ├── pages/
│   │   │   └── PublicMap.jsx     # Main public page
│   │   └── App.jsx
│   ├── vitest.config.js          # Vitest + React Testing Library
│   └── package.json
└── docs/
    ├── RADAR_GEOREF.md           # Georeferencing documentation
    ├── BACKEND_INTEGRATION.md    # Adapter pattern for weather sources
    └── DIAGRAMA_FLUJO_PROYECTO.md
```

## Public API Endpoints (no auth)

| Endpoint | Description |
|----------|-------------|
| `GET /api/public/cities` | Seed cities with defaults |
| `GET /api/public/weather?lat=&lon=` | Open-Meteo forecast |
| `GET /api/public/radar/stations` | 4 IDEAM radars + georef metadata |
| `GET /api/public/radar/latest` | National composite PNG (basemap) |
| `GET /api/public/radar/overlay?radar=<id>` | Transparent PNG + georef |
| `GET /api/public/radar/frames?radar=<id>` | Manifest frames (max 24, sorted) |

Response includes `georef` with: `state`, `visualization`, `render_allowed`, `overlay_enabled`, `warning`, `bounds`, `crs`.

## Testing Conventions

- **Backend**: pytest, all external calls mocked (`requests`, `ideam_radar_client`, `open_meteo_client`). SQLite temp DB per test. No MySQL/network required.
- **Frontend**: Vitest + React Testing Library + jsdom. Leaflet mocked. Components tested in isolation.
- **Run all**: `python -m pytest backend/tests -q && cd frontend && npx vitest run`

## Important Files to Know

| File | Purpose |
|------|---------|
| `backend/services/radar_georef.py` | Single source of truth for radar geometry & policy |
| `backend/routes/public.py` | Public endpoints, throttle, cache, georef integration |
| `backend/services/ideam_radar_client.py` | IDEAM manifest parsing, URL building, SSRF protection |
| `frontend/src/components/radarOverlayPolicy.js` | Frontend decision logic (mirrors backend policy) |
| `frontend/src/components/RadarOverlayLayer.jsx` | Leaflet overlay with error handling, cleanup |
| `frontend/src/services/api.js` | Axios instance, public API calls |

## Development Notes

- **Never commit `.env` files** (secrets). Use `.env.example` templates.
- **Private zone untouched in F3.1b**: No changes to auth, JWT, MySQL, Tailscale, API keys.
- **Radar state changes require evidence**: Don't upgrade `derived`→`verified` without PNG/GeoTIFF pair + IoU/center/edge metrics.
- **SSRF protection**: `_manifest_public_path()` validates host, scheme, no credentials, no traversal.
- **Cache TTL**: Radar discovery 300s (`RADAR_DISCOVERY_TTL`), weather 600s (`PUBLIC_WEATHER_TTL`). Errors not cached.

## CI/CD

- GitHub Actions: `.github/workflows/backend-tests.yml` runs pytest on push/PR to main
- Frontend: build step in CI (add if needed)

## License & Attribution

- Open-Meteo: CC BY 4.0
- IDEAM radar: CC BY 4.0
- OpenStreetMap tiles: © OpenStreetMap contributors