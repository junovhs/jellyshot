# 24° Art-Review Baseline (`24deg-baseline`)

Frozen pre-migration visual baseline for the Palmetto Point jelly cel sprite system at `0.42 rad` (`24.06°` pitch), captured from commit `d61cff58d70232e21dae022dd60b4ac2ed15a0a5` before Phase B's camera pitch migration.

## Manifest Summary

- **Pitch**: `0.42 rad` (`24.06°`)
- **Facings / Frames**: `32` dirs × `16` walk frames (`ppu: 120`, `accScale: 1.25`, `jellyPx: 99.61`)
- **Atlas dimensions**: body `2045×3062`, accessories `2032×1618`
- **Viewport**: `1280×800` (`DPR = 1`, headless Chromium SwiftShader WebGL2)

## Captures

| Screenshot | Description | Review Query |
| --- | --- | --- |
| [01-pair-front-neutral.png](./01-pair-front-neutral.png) | Bare vs dressed (`sun-hat` + `drink-green`) pair at facing `#0` (`0.0°`), idle, neutral-light closeup | `?review=1&head=sun-hat&prop=drink-green&facing=0&pose=idle&paused=1&jiggle=0&backdrop=neutral-light&scale=closeup&panel=0` |
| [02-pair-34-neutral.png](./02-pair-34-neutral.png) | Bare vs dressed pair at 3/4 facing `#4` (`45.0°`), idle, neutral-light closeup | `?review=1&head=sun-hat&prop=drink-green&facing=4&pose=idle&paused=1&jiggle=0&backdrop=neutral-light&scale=closeup&panel=0` |
| [03-pair-side-neutral.png](./03-pair-side-neutral.png) | Bare vs dressed pair at side facing `#8` (`90.0°`), idle, neutral-light closeup | `?review=1&head=sun-hat&prop=drink-green&facing=8&pose=idle&paused=1&jiggle=0&backdrop=neutral-light&scale=closeup&panel=0` |
| [04-pair-rear-neutral.png](./04-pair-rear-neutral.png) | Bare vs dressed pair at rear facing `#16` (`180.0°`), idle, neutral-light closeup | `?review=1&head=sun-hat&prop=drink-green&facing=16&pose=idle&paused=1&jiggle=0&backdrop=neutral-light&scale=closeup&panel=0` |
| [05-pair-plaza-gameplay.png](./05-pair-plaza-gameplay.png) | Bare vs dressed pair on island plaza at `1x` gameplay zoom, full atlas | `?review=1&head=sun-hat&prop=drink-green&facing=0&pose=idle&paused=1&jiggle=0&backdrop=island-plaza&scale=gameplay&atlas=full&panel=0` |
| [06-pair-plaza-maxscope-full.png](./06-pair-plaza-maxscope-full.png) | Bare vs dressed pair on island plaza at `max-scope` zoom, full atlas | `?review=1&head=sun-hat&prop=drink-green&facing=0&pose=idle&paused=1&jiggle=0&backdrop=island-plaza&scale=max-scope&atlas=full&panel=0` |
| [07-pair-plaza-maxscope-lite.png](./07-pair-plaza-maxscope-lite.png) | Bare vs dressed pair on island plaza at `max-scope` zoom, lite (half-res) atlas | `?review=1&head=sun-hat&prop=drink-green&facing=0&pose=idle&paused=1&jiggle=0&backdrop=island-plaza&scale=max-scope&atlas=lite&panel=0` |
| [08-island-crowd-survey.png](./08-island-crowd-survey.png) | Full island survey with 60-jelly crowd on island plaza | `?review=1&mode=crowd&crowd=60&backdrop=island-plaza&scale=survey&panel=0` |
| [09-island-crowd-maxscope.png](./09-island-crowd-maxscope.png) | Island plaza `max-scope` zoom with 60-jelly crowd | `?review=1&mode=crowd&crowd=60&backdrop=island-plaza&scale=max-scope&panel=0` |
| [10-review-ui-open.png](./10-review-ui-open.png) | Art Review UI drawer open on island plaza at `scope` zoom | `?review=1&head=sun-hat&prop=drink-green&facing=0&pose=idle&paused=1&jiggle=0&backdrop=island-plaza&scale=scope&panel=1` |

Metadata for all captures is recorded in [baseline.json](./baseline.json).

## Reproducing the Baseline

Start a local Vite dev server and run [`scripts/capture-baseline.mjs`](../../../scripts/capture-baseline.mjs):

```bash
npx vite --port 5188 --strictPort &
VITE_PID=$!
trap 'kill "$VITE_PID" 2>/dev/null || true' EXIT

BASELINE_BASE=http://localhost:5188 node scripts/capture-baseline.mjs
```

Optional CDP smoke checks:

```bash
# Verify review exportConfig(), detachTest(), and resetOutfit()
BASELINE_BASE=http://localhost:5188 node scripts/capture-baseline.mjs --smoke

# Build and verify production dist/ has data-play and no review UI
npm run build
npx vite preview --port 5189 --strictPort &
PREVIEW_PID=$!
node scripts/capture-baseline.mjs --prod-url=http://localhost:5189
kill "$PREVIEW_PID"
```
