# JELLYSHOT

A cute, absurd perch-sniper puzzle game about jellies. The canonical playable level is **Palmetto Point**.

**[Play the live island](https://junovhs.github.io/jellyshot/)** · **[Read the canonical rendering direction](CANONICAL-RENDERING-DIRECTION.md)** · [Game bible](docs/game-bible.md)

## Start here

There is one active game pipeline: shared offline 3D rig → directional baked cel and accessory atlases → instanced WebGL2 island renderer. Generated 2D accessory art and procedural geometry are authoring inputs to that same pipeline. The target camera pitch is 18°; the committed production atlases still use 0.42 radians (24.06°) until the coordinated migration is reviewed.

The old classic game, CSS rigs, randomizer, workshops, alternative maps, historical decision records and superseded tests are preserved on [archive/pre-canonical-cleanup-2026-12-01](https://github.com/junovhs/jellyshot/tree/archive/pre-canonical-cleanup-2026-12-01). Do not revive those as active pipelines.

## Repository map

| Path | Purpose |
| --- | --- |
| [CANONICAL-RENDERING-DIRECTION.md](CANONICAL-RENDERING-DIRECTION.md) | Current architecture, art direction, camera, prop strategy and roadmap. Read first. |
| [game/island/](game/island/) | Actual island runtime, scope, scene designer, environment assets, and generated character atlases. |
| [game/jelly-rig.js](game/jelly-rig.js), [game/jelly-cel.js](game/jelly-cel.js) | Shared offline character rig and canonical cel shader recipe. |
| [game/jelly-bake-cel.html](game/jelly-bake-cel.html), [game/jelly-bake-hit.html](game/jelly-bake-hit.html) | Offline walking/accessory and recorded-hit bakers. |
| [game/jelly-ragdoll-cel.js](game/jelly-ragdoll-cel.js), [game/pop-demo-cel.html](game/pop-demo-cel.html) | Offline hit recording and accepted cel reference demo; not a second game runtime. |
| [game/assets/](game/assets/) | Shared body mesh and reusable source artwork. |
| [scripts/](scripts/) | Build, syntax validation and bake tooling. |
| [tests/](tests/) | Checks for the active island and generated asset contract. |
| [docs/](docs/) | Active game/level design and selected supporting visual references. |

## Develop

Requires Node 22 and npm.

```sh
npm ci
npm run dev       # http://localhost:5177/ -> game/island/index.html (developer review)
npm run check     # Vite config and JS/inline-script syntax
npm test          # active island asset/manifest contracts
npm run build     # production island and mobile atlases -> dist/
npm run preview   # inspect the actual production play-mode build
```

Local tools (with Vite running): [island developer view](game/island/index.html), [scene editor](game/island/entrance.html), [cel reference demo](game/pop-demo-cel.html). The reference demo is an art/physics authoring tool, not the island runtime.

## Bake characters

With the dev server running and a compatible Chromium executable installed:

```sh
npm run bake:cel
npm run bake:hit
```

Outputs go to game/island/assets/jellies/. Commit the generated sheets and manifests together. The Pages build creates the reduced-resolution mobile versions, but does not rebake the originals. Only use npm run bake:body when deliberately changing the locked shared mesh. See the canonical specification before doing so.

## Deploy

GitHub Actions checks, tests, builds and deploys dist from main to GitHub Pages. Source code is under game/, not concepts/. The build retains the previously deployed /concepts/island/ URL for compatibility while serving the playable island at the site root. Raw art source sheets and offline authoring pages are not deployed. The classic game is archived, not published.

## Design discipline

Dress the shared jelly; don't redesign it. Use procedural geometry for form and generated transparent art for illustrative detail. Review new assets using the canonical island at actual game scale, not disconnected experiments. Keep historical work on the archive branch.
