# ADR-0009: Weather map data sources

## Status

Accepted (#157). Parent: #153.

## Context

The Weather mode gets a map with observed and forecast layers on one timeline. Constraints from #153: no API keys or accounts, open data, no identifiers sent, the vault never holds weather data, the webview CSP stays `default-src 'self'`, and a user who only wants the forecast must be able to contact no extra host.

Candidates were measured from Italy on 2026-11-11 (one request each unless noted).

| Need | Candidate | Result |
| --- | --- | --- |
| Radar | RainViewer public API (`api.rainviewer.com/public/weather-maps.json`, tiles on `tilecache.rainviewer.com`) | Keyless. 13 past frames, 10 min apart (2 h). **No nowcast frames and no satellite frames** in the index any more. Tiles are real up to **zoom 7**; zoom 8 returns a placeholder. No published rate limit ("cache aggressively"); free tier is for personal / educational / small projects, attribution with a link requested, no SLA. |
| Satellite | NASA GIBS WMTS (`gibs.earthdata.nasa.gov`, EPSG:3857) | Keyless, ~0.6 s per tile. Clean infrared (band 13) every 10 min, kept ~16 h, up to zoom 6: `GOES-East_ABI_Band13_Clean_Infrared`, `GOES-West_ABI_Band13_Clean_Infrared`, `Himawari_AHI_Band13_Clean_Infrared`. Unknown times answer 404. **No Meteosat layer**, so Europe, Africa and the Middle East are not covered. |
| Satellite (Europe) | EUMETView WMS (`view.eumetsat.int/geoserver`), `msg_fes:ir108` every 15 min | Keyless, access constraints "none". A 1024 px image took **26 s and 41 s**; a 256 px tile 1–12 s; JPEG and out-of-range times answered 500 / 502. Too slow and too flaky to animate. |
| Forecast fields | Open-Meteo, several coordinates in one request | Works; each coordinate counts as one call against the free limits (10 000 / day). No tile service, so fields are drawn client-side from a grid. |
| Base map | OpenStreetMap raster tiles | Has labels, but adds a host, and the tile usage policy discourages distributed apps without their own tile budget. |
| Base map | Natural Earth 1:50m countries (public domain), bundled as TopoJSON (`world-atlas`, ~750 kB, lazy-loaded) | No host, draws offline, follows the theme. No place labels. |

## Decision

1. **Base map:** bundled Natural Earth country outlines, drawn on a canvas in Web Mercator. No tile host. The selected place and the saved places are the only labels.
2. **Precipitation layer:** RainViewer radar for the past 2 h, then Open-Meteo `precipitation` for the following hours. The timeline marks which frames are observed and which are forecast. Until RainViewer brings nowcast frames back there is no radar extrapolation.
3. **Clouds layer:** GIBS clean-infrared for the past 3 h where a satellite covers the place (nearest of GOES-West, GOES-East, Himawari within 45° of longitude; none between about 30° W and 96° E), then Open-Meteo `cloud_cover`. Where no satellite is available the past hours also come from Open-Meteo.
4. **Temperature and Wind layers:** Open-Meteo only (3 h back, 48 h ahead, hourly).
5. **Forecast grid:** one Open-Meteo request per place for an 11 × 9 lattice (1.6° × 1.1° spacing, snapped to 0.5°), cached for 1 h. The overlay covers that box and does not follow panning, so a place costs 99 call-equivalents per hour at most.
6. **Fetching:** all requests are made from Rust (`src-tauri/src/weather_map.rs`). Commands take a layer id, a frame time and tile coordinates and build the URL themselves; they are not a general proxy. Tiles reach the webview as bytes and are shown through `blob:` URLs, which the existing CSP already allows — **the CSP is unchanged**.
7. **Cache:** `~/.forgetmenote-app/cache/weather-map/`, outside the vault. Files older than 24 h are removed and the directory is capped at 64 MB (oldest first). Turning the map off deletes it.
8. **Opt-in:** the map is off until the user turns it on (`weatherMapEnabled`). While off, the commands refuse and no host other than Open-Meteo's forecast API is contacted. The Weather mode lists every host next to the switch.
9. **Privacy:** tile requests carry tile coordinates and a frame time; the grid request carries coordinates rounded to 0.5°. No identifiers, same generic User-Agent as the forecast.
10. **Zoom:** 3 to 7. Layers with a lower maximum (GIBS: 6) are upscaled.

## Consequences

- Satellite imagery is missing for Europe, Africa and the Middle East. Revisit if GIBS adds Meteosat or EUMETView gets fast enough; the layer id list in `weather_map.rs` and `src/weather/map/sources.ts` is the only place to extend.
- Forecast fields are a coarse sample (one model value roughly every 120 km, interpolated), good for the overall picture, not for street-level detail; wind in mountains looks patchy.
- Radar tiles arrive coloured with RainViewer's own palette, so their legend is qualitative (light to heavy); our colour-vision-safe scales apply to the forecast fields only.
- The map has no city labels. Adding a bundled populated-places list is a possible follow-up.
- RainViewer is best-effort and may change again; radar failing must leave the forecast frames and the other layers usable.
- Hosts contacted when the map is on: `api.rainviewer.com`, `tilecache.rainviewer.com`, `gibs.earthdata.nasa.gov`, `api.open-meteo.com`.
