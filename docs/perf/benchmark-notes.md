# Palmetto Point Performance & Mobile Lite Benchmark Notes (PERF-01)

> [!IMPORTANT]
> **Headless SwiftShader Software Rendering Only**: All frame-time and FPS numbers below were measured in headless Chromium using `--use-angle=swiftshader` (CPU software rasterization) at `1280x800` (`DPR 1`, `mobile: false`) against built `dist/` served by `vite preview`. Software rendering results validate relative scaling, draw-call stability, adaptive quality behavior, texture memory budgets, and zero-error execution, and are **NOT a substitute for real-device iPhone / Safari WebGL2 hardware FPS**.

## 1. Measured Headless SwiftShader Benchmark (`dist/` via `vite preview`)

Command:
```bash
node scripts/perf-bench.mjs --url=http://localhost:5198 --verify-review --shots-dir=/tmp/perf01-verify
```

Protocol per mode (`full` = `/index.html?perf`, `lite` = `/index.html?perf&lite`):
- Navigate fresh, wait for `window.WORLD?.perf` and zero `data-graphics-failed`, record `startupMs`.
- For each §11 Phase E crowd point (`60`, `150`, `250` crowd besides Rosa, i.e., `61`, `151`, `251` total jellies):
  - Call `window.WORLD.perf.setCrowd(n); window.WORLD.perf.reset();`
  - Warm up `45` animation frames, call `window.WORLD.perf.reset()`, sample `120` animation frames, and read `window.WORLD.perf.getSnapshot()`.

| Mode | Crowd (+Rosa) | FPS | Median (ms) | p95 (ms) | Worst (ms) | Stutters (>20ms) | Draws | Active Walkers | DPR | Quality | Atlas MiB | GPU Tex MiB | Boot (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| full | 60 (61) | 23 | 50.00 | 50.00 | 83.30 | 120 | 90 | 61 | 0.67 | 67% | 130.80 | 171.93 | 2882.5 |
| full | 150 (151) | 22 | 50.00 | 50.10 | 50.10 | 120 | 94 | 151 | 0.67 | 67% | 130.80 | 171.93 | 2882.5 |
| full | 250 (251) | 20 | 50.00 | 66.60 | 66.80 | 120 | 95 | 251 | 0.67 | 67% | 130.80 | 171.93 | 2882.5 |
| lite | 60 (61) | 55 | 16.70 | 33.30 | 66.60 | 10 | 95 | 61 | 0.82 | 90% | 32.73 | 70.32 | 2071.2 |
| lite | 150 (151) | 54 | 16.70 | 33.30 | 50.00 | 13 | 97 | 151 | 0.66 | 73% | 32.73 | 69.18 | 2071.2 |
| lite | 250 (251) | 47 | 16.70 | 33.40 | 33.40 | 34 | 98 | 251 | 0.61 | 67% | 32.73 | 68.85 | 2071.2 |

Key observations under SwiftShader:
- **Instanced scaling**: Increasing active walkers 4.1× (`61` → `251`) keeps draw calls nearly constant (`90–95` in `full`, `95–98` in `lite`).
- **Lite mode speedup & boot**: Switching to pre-downsampled `lite` atlases drops boot time (`2882.5 ms` → `2071.2 ms`) and reduces SwiftShader median frame time (`50.00 ms` → `16.70 ms`).
- **Zero errors**: `0` console errors, `0` uncaught exceptions, and `0` `island-graphics-failed` events across all runs, including `390x844` mobile `/review.html` (`data-review`, `window.WORLD.review.isActive() === true`, `#reviewPanel` visible) and `capture-baseline.mjs --prod-url` (`data-play`, `#reviewPanel`/`#panel` absent).

## 2. Texture Memory Breakdown (`full` vs `lite`)

`scripts/pages.mjs` generates half-resolution (`Math.ceil(w / 2)` × `Math.ceil(h / 2)`) channel-interpolated PNGs in `dist/concepts/island/assets/jellies/lite/` alongside `sizes.json` (preserving original atlas dimensions for geometry and normalized UVs).

In `game/island/jelly-world.js`:
- `bodyA`, `acc`, `hitA`, and `hitEyes` upload as `RGBA8` (`4` bytes/px); `bodyB`, `hitB`, and `hitC` upload as `RG8` (`2` bytes/px).
- `measureGpuTextures()` applies `MIP_FACTOR = 1.33` for mipmapped atlases and adds data/LUT textures, scenery textures, and FBO render targets (`groundOut`, `shadowB`, field buffers, and per-piece shadow maps).

| Atlas File | Full Dimensions | Lite Dimensions | Pixel Ratio | Format | PNG Size (Full → Lite) |
| --- | --- | --- | ---: | --- | --- |
| `cel-walking-a.png` | `2045x2993` | `1023x1497` | 25.02% | RGBA8 | `3063.6 KiB` → `1884.0 KiB` |
| `cel-walking-b.png` | `2045x2993` | `1023x1497` | 25.02% | RG8 | `2227.9 KiB` → `1203.6 KiB` |
| `cel-walking-acc.png` | `2045x1745` | `1023x873` | 25.03% | RGBA8 | `2613.7 KiB` → `854.2 KiB` |
| `hit-a.png` | `2045x2823` | `1023x1412` | 25.02% | RGBA8 | `6647.0 KiB` → `1943.2 KiB` |
| `hit-b.png` | `2045x2823` | `1023x1412` | 25.02% | RG8 | `2540.1 KiB` → `788.7 KiB` |
| `hit-c.png` | `2045x2823` | `1023x1412` | 25.02% | RG8 | `1376.6 KiB` → `550.4 KiB` |
| `hit-eyes.png` | `2038x729` | `1019x365` | 25.03% | RGBA8 | `601.5 KiB` → `225.3 KiB` |
| **Total (7 sheets)** | — | — | **25.02%** | — | **`18.62 MiB` → `7.27 MiB`** |

Summary from `window.WORLD.perf.getSnapshot()`:
- **Atlas GPU memory (`atlasTexMiB`, incl. mip estimate)**: `130.80 MiB` (`full`) → `32.73 MiB` (`lite`) (**74.98% reduction**, ~25.0% of full).
- **Total estimated GPU texture memory (`gpuTexMiB`, incl. FBOs & scenery)**: `171.93 MiB` (`full`) → `68.85–70.32 MiB` (`lite`, varies with dynamic canvas quality).
- **Base pixel footprint (uncompressed 4 Bpp equivalent across 7 sheets)**: `132.04 MiB` → `33.04 MiB` (**25.02%** pixel count).

## 3. Real-Device iPhone Verification Checklist

Use the deployed GitHub Pages URLs below on a real iPhone (Safari, portrait & landscape, plus Low Power Mode if testing thermal throttling):

- **Play island**: `https://junovhs.github.io/jellyshot/`
- **Play + perf overlay**: `https://junovhs.github.io/jellyshot/?perf`
- **Play + mobile lite + perf overlay**: `https://junovhs.github.io/jellyshot/?perf&lite`
- **Phone art review studio**: `https://junovhs.github.io/jellyshot/review.html`

Checklist:
1. **Default mobile detection (`/` and `/?perf`)**: Confirm `data-lite` activates automatically on touch phones (`matchMedia('(any-pointer: coarse)').matches`), `atlasMode` reports `lite`, and `tex` in `#perfOverlay` stays around `~69–75 MiB`.
2. **Sustained framerate & thermals (`/?perf&lite`)**: Pan/scope around the island and shoot jellies into groups; confirm target `60 fps` (or `30 fps` in Low Power Mode) without WebGL context loss or `island-graphics-failed`.
3. **Overlay layout (`/?perf`)**: Verify `#perfOverlay` does not overlap the top-left HUD or notch/safe-area insets in portrait or landscape.
4. **Isolation (`/` vs `/review.html`)**: Confirm `/` shows pure gameplay with no `#panel` or `#reviewPanel`, while `/review.html` opens the touch-friendly Jelly Review Studio drawer with legible controls, working outfit/pose/turntable controls, and unobstructed framing of the bare/dressed pair.

## 4. Owner Real-Device Notes (iPhone 16, 2026-12-01)

- **18° camera pitch**: Visually approved on iPhone 16.
- **Full-resolution atlases & crowd scaling**: Testing full-resolution atlases (`atlas=full`) with the 150-jelly crowd option showed no noticeable slowdown on iPhone 16.
- **Tuned resort `sun-hat`**: Owner preferred the wider resort `sun-hat` tuned to `0.82×` scale and raised cleanly above `cat-eye` shades (`dy = -5.5` body px at `jellyHeight = 32`), now baked directly into `game/jelly-rig.js` (`scale: 0.82, lift: 0.075`).
