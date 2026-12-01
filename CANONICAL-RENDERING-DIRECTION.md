# Jellyshot — canonical rendering, camera, character and accessory direction

**Direction established:** 2026-12-01  
**Scope:** the production Palmetto Point island, its character art pipeline, camera, renderer, accessories, and the development workflow for future levels.  
**Canonical running reference:** [Jellyshot on GitHub Pages](https://junovhs.github.io/jellyshot/)  
**Source audit baseline:** pre-cleanup main commit e105cdda0a66221300e204d9c0c9a3c913e2dc21. The 2026-12-01 repository cleanup moved active sources into game/ and simplified deployment; the architecture and visual targets remain unchanged. Historical material lives on [the archive branch](https://github.com/junovhs/jellyshot/tree/archive/pre-canonical-cleanup-2026-12-01).  
**Status:** owner-endorsed direction and engineering specification; the implementation steps below are not claims of completed work. In particular, the 18° camera, miniature hat kit, expanded accessory slots and generated-art importer still require implementation and visual review.

## 0. Read this first

Jellyshot's actual island is the source of truth for how art must work in the game. The production page is not the original TypeScript game, the character randomizer, the workshop, a standalone pop demo, or an abandoned CSS/Three.js rendering experiment. Those are useful sources of art, techniques and lessons, but they are not the runtime contract.

The repository contains a large number of experiments because we have iterated aggressively to get the jellies and the island right. Do not treat every old file, comment, design decision or prototype as an equally current requirement. Conversely, do not assume that the current implementation is the best possible final solution just because it is live. Preserve what is genuinely good; improve what is limiting the visual result, workflow or performance.

The central decision of this document:

> Author assets using whichever method produces the best art and the most reliable spatial behavior. Bake those assets into the same directional, socketed sprite format. Render the crowd using the existing WebGL2 sprite architecture. Dress the jelly; do not redesign the jelly.

**Keep 3D where geometry matters. Use generated transparent 2D art where illustration matters. Do not confuse 3D asset authoring with real-time 3D rendering.** The current island already makes that distinction possible.

### Authority and historical context

- [DEC-08](https://github.com/junovhs/jellyshot/blob/archive/pre-canonical-cleanup-2026-12-01/docs/decisions/DEC-08.md): preserves the shared merged-arm character concept, no feet, and identity through accessories, color, size and behavior. Its older physical-material implementation is not the current canonical visual recipe.
- [DEC-07](https://github.com/junovhs/jellyshot/blob/archive/pre-canonical-cleanup-2026-12-01/docs/decisions/DEC-07.md): valuable empirical evidence that illustrated accessories worked well, and the 3D cigar beat the flat cigarette test. It is formally superseded by DEC-12, which in turn was superseded by DEC-15. Do not read it as a currently binding rule that all small props must be flat cards.
- [DEC-12](https://github.com/junovhs/jellyshot/blob/archive/pre-canonical-cleanup-2026-12-01/docs/decisions/DEC-12.md), [DEC-15](https://github.com/junovhs/jellyshot/blob/archive/pre-canonical-cleanup-2026-12-01/docs/decisions/DEC-15.md), [DEC-17](https://github.com/junovhs/jellyshot/blob/archive/pre-canonical-cleanup-2026-12-01/docs/decisions/DEC-17.md): historical experiments and architectural evolution. The current implementation inherits useful ideas from them, but DEC-19 supersedes the glossy PBR visual target.
- [DEC-19](https://github.com/junovhs/jellyshot/blob/archive/pre-canonical-cleanup-2026-12-01/docs/decisions/DEC-19.md): the accepted visual target is the clean vector/cel jelly and splatter look, exact white highlight shapes, clipped lower glow and organic splatters. This remains binding.
- [DEC-20](https://github.com/junovhs/jellyshot/blob/archive/pre-canonical-cleanup-2026-12-01/docs/decisions/DEC-20.md): the island's set pieces, shadows and characters share a depth-sorted WebGL renderer. The scene designer may remain DOM-based.
- [DEC-21](https://github.com/junovhs/jellyshot/blob/archive/pre-canonical-cleanup-2026-12-01/docs/decisions/DEC-21.md) and [DEC-22](https://github.com/junovhs/jellyshot/blob/archive/pre-canonical-cleanup-2026-12-01/docs/decisions/DEC-22.md): no live 3D ragdoll scene in the level; the later decision replaces the simple down-pose approach with recorded reactions, visible silhouette bites and no blending between baked cells.
- [Character handoff](https://github.com/junovhs/jellyshot/blob/archive/pre-canonical-cleanup-2026-12-01/docs/handoff-characters.md) and [world/style draft](https://github.com/junovhs/jellyshot/blob/archive/pre-canonical-cleanup-2026-12-01/docs/world-and-style.md): historical design and implementation context, not the current runtime specification where they disagree with the island and later decisions.
- [Game bible](docs/game-bible.md): governs the game's premise, tone and level-first approach. This document governs rendering and art production; it does not rewrite game rules.

This document consolidates the new direction without silently rewriting the old decision records. Follow this document for new camera/accessory work and the island code for actual runtime behavior. Where a proposed improvement differs from current code, implement and review it before declaring it shipped.

## 1. Design pillars

### 1.1 One jelly, many identities

The player should recognize the same species and shared silhouette immediately, regardless of whether the character is a tourist, guard, celebrity, waiter or target.

Keep the approved base body: soft round gumdrop, seamlessly merged stubby arms, no feet, clean oval white eyes with dark painted pupils, and the characteristic highlights and warm base glow. Color, uniform scale, accessories, controlled expression and behavior are the vocabulary for differentiation. Do not introduce separate anatomical shapes for individual outfits, realistic noses, human hands, feet, human proportions or a different shader per character.

Rosa, the red jelly holding the green drink in the current island, is the useful everyday benchmark: the body is recognizable with almost no costume. A new outfit should look as though a few items have been placed on that jelly, not as though another mascot has been drawn.

### 1.2 Readability at the real game scale

The game is a crowded, zoomable observation game, not an inventory-art viewer. Props must communicate their meaning when the jelly is tiny, and remain convincing at maximum scope zoom.

Design with the smallest useful shape, limited palette, clear negative space and selective highlights. A recognizable silhouette is more important than microdetail. Tiny stones, fabric textures, elaborate filigree, thin lettering and patterns usually disappear at gameplay scale; they should not be the primary identity signal.

The body remains visually dominant. The historical guidance of a few strong cues for named characters and fewer for the ambient crowd remains an art-direction principle, not a hard assertion about the current random spawn probabilities. Avoid dressing targets so extravagantly that they are identifiable solely because they have more accessories than everyone else. Build outfits because the level needs them, not because the asset catalog has room.

### 1.3 Visual quality and mobile efficiency are both requirements

The iPhone is a first-class platform. Target 60 fps on representative mobile hardware, including the owner's iPhone 16-class device and a lower-capability reference phone where available; measure rather than assume. The existing shared-body and baked-asset architecture is the starting point, not a license to accept ugly sprites. Conversely, improving an accessory must not accidentally introduce hundreds of per-character draw calls, live 3D meshes or unbounded texture growth.

### 1.4 Source artwork is not the final game asset

A beautiful generated transparent PNG, a CSS illustration, a vector drawing, a mesh or a Blender model is an authoring input. The canonical game asset is the packed, appropriately projected, alpha-correct directional sprite with metadata and attachment information that the island renderer actually consumes.

## 2. What is serving the canonical island today

### 2.1 Build and deployment chain (after repository cleanup)

1. [.github/workflows/pages.yml](.github/workflows/pages.yml) runs Node 22, npm ci, npm run check, npm test and npm run build. Successful main builds upload dist to GitHub Pages.
2. [package.json](package.json) defines the production build as node scripts/pages.mjs. Vite remains the local development and preview server; TypeScript checks the Vite configuration, and scripts/check.mjs checks the active JavaScript and inline scripts. The classic TypeScript game and its tests are archived.
3. Root [index.html](index.html) is only a local-development redirect to [game/island/index.html](game/island/index.html). Production builds directly from that island HTML; no intermediate classic game is built.
4. [scripts/pages.mjs](scripts/pages.mjs) clears dist, copies the active island runtime and cel shader (excluding raw source artwork), vendors the pinned Three.js module, and creates the original-size metadata and reduced mobile sprite atlases.
5. The script enables play mode, removes the development reference/panel, rewrites the Three.js import map, and emits the production island both as dist/index.html (with the correct base URL) and at the existing dist/concepts/island/index.html URL. The latter path is retained only for published URL compatibility, not as a source directory.
6. The deployed game no longer links to or publishes the legacy classic game. It is fully preserved on the archive branch. Offline bakers and review-only pages are not published.

The deployment build does not re-render character atlases. Commit the generated assets and matching manifests whenever an art change requires a bake.

### 2.2 Island startup and runtime ownership

| File | Actual responsibility |
| --- | --- |
| [game/island/index.html](game/island/index.html) | Island shell, script order, manifests, import map, dynamic import of jelly-world.js, graphics-failure UI. |
| [game/island/island.css](game/island/island.css) | Terrain/presentation layers and island interface styling. |
| [game/island/shapes.js](game/island/shapes.js) | Island/stage shape data. |
| [game/island/island.js](game/island/island.js) | Seeded terrain setup, settings, DOM/SVG layers, pan/zoom state and mobile/lite detection. Exposes ISLAND_S, ISLAND_VIEW and ISLAND_CAMERA. |
| [game/island/scenes/entrance.js](game/island/scenes/entrance.js) | Hand-authored scene set-piece placements. |
| [game/island/scene.js](game/island/scene.js), [contact.js](game/island/contact.js) | Shared sprite definitions/DOM scene designer and contact-shadow machinery. The playable WebGL path consumes the scene data rather than rendering one DOM element per character. |
| [game/island/walkers.js](game/island/walkers.js) | Compatibility bridge; passes crowd settings to WORLD. Not the current jelly renderer. |
| [game/island/jelly-world.js](game/island/jelly-world.js) | The canonical WebGL2 renderer, sprite buffers, palette and accessory lookup textures, world simulation, set-piece sorting, character motion, recorded reactions, shadow/syrup passes, debris and integration with the scope. |
| [game/island/scope.js](game/island/scope.js) | Play-mode interaction, scope and survey camera pan/zoom, controls and overlay. |
| [game/island/assets/jellies/cel-manifest.js](game/island/assets/jellies/cel-manifest.js) | Generated walking/idle atlas rects, pivots, facing count, bake pitch, socket data, accessory groups and versioned file names. |
| [game/island/assets/jellies/hit-manifest.js](game/island/assets/jellies/hit-manifest.js) | Generated recorded-hit clip metadata and atlas references. |

The island uses HTML/CSS/DOM/SVG for the terrain and interface, a raw WebGL2 canvas for the world and a canvas overlay. Three.js is imported for shared helpers, not used to render a live 3D scene of every character in the island. Offline authoring and recording do use Three.js scenes.

The game sorts world objects by their ground/depth position, with set-piece overrides where needed. Consecutive runs of walking jellies are batched with instanced quad draws; scene props, recorded reactions, debris, particles and shadow/syrup passes are composed as appropriate. Do not promise that the entire scene is literally a single GPU draw call. The advantage is shared textures, compact instances and batching without losing occlusion.

## 3. Current character pipeline in detail

### 3.1 Authoring the common 3D rig

[game/jelly-rig.js](game/jelly-rig.js) is a reusable authoring module. It loads the prebaked merged-arm body mesh from game/assets/jelly-body.json and jelly-body.bin. The mesh contains position, normal, UV and arm weight/gradient data. The rig's pose machinery bends the arms and moves the hand-hold groups with them.

The offline geometry source is [scripts/bake-jelly-body.mjs](scripts/bake-jelly-body.mjs). Do not regenerate or redesign the body merely to add props.

The current rig has shared geometry/material caches and helpers such as clay(), glossy(), mesh(), sph(), cyl(), tor(), cone(), domeShell() and brim(). The HATS, EXTRAS and PROPS registries author outfits procedurally. The general makeJelly() API already allows hat, extras, right prop and left prop, but that does not mean every combination is supported by the island's current sprite manifest/shader.

Authoring a 3D asset can mean ten lines of Three.js primitives. It need not mean a manually sculpted imported model, Blender dependency or generated GLB file. The baker can use physical lighting/materials on accessories while the body uses the specific accepted cel recipe.

### 3.2 Walking bake

[game/jelly-bake-cel.html](game/jelly-bake-cel.html) uses an orthographic Three.js camera, shared rig, and cel shader helpers from [game/jelly-cel.js](game/jelly-cel.js). [scripts/bake-cel.mjs](scripts/bake-cel.mjs) drives the page in headless Chromium through DevTools and writes the generated sheets and manifest.

Verified current manifest parameters (do not mistake these for the 18° proposal):

| Parameter | Current value |
| --- | --- |
| Pitch | 0.42 radians, approximately 24.06° |
| Body pixel density | 120 px per rig world unit |
| Accessory resolution multiplier | 1.25 |
| Character scale in baker | 0.64 (rig axes additionally use W=.88 and H=1.06) |
| Facing directions | 32, one every 11.25° |
| Unique body facings | 17; the remaining directions mirror |
| Walking frames | 16 per facing |
| Idle | one additional frame per unique facing |
| Body cell count | 17 × 17 = 289 |
| Body sheet dimensions | 2045 × 3062 |
| Accessory sheet dimensions | 2032 × 1618 |
| Accessory groups | eyes L/R, six head groups, five hand groups; 32 views per group |
| Right-hand socket rows | 544 (32 × 17) |
| Current nominal jellyPx | 99.61 |

The body sheets are encoded data, not just final-colored character photographs:
- cel-walking-a.png contains fields including coverage and inputs to the cel shading recipe.
- cel-walking-b.png contains supplementary fields such as arm weight and a normal component; it is uploaded as a two-channel texture.
- cel-walking-acc.png contains cropped color layers for eyes, head items and hand props.
- cel-manifest.js maps cells to rects, pivots, offsets, socket roll and front/back ordering, plus bake configuration and file versions.

The baker renders each head/eye layer with the body participating in depth occlusion so hidden parts are not drawn through the jelly. For held props, it renders the prop separately, and records the moving socket for each facing/walk frame; the runtime uses socket position, relative roll and front/behind flag. Head art is currently baked in the idle pose, not independently across the whole walk cycle.

The runtime uses premultiplied alpha compositing, one discrete body cell per frame, mirrored body where appropriate, and one selected accessory cell per facing. It expands the quad bounds to cover the relevant layers. Eyes blink; the whole character receives live squash/stretch, lean, bob and per-character phase. This is why an accessory already follows the motion without having its own full walking sprite sheet.

### 3.3 The current body look is DEC-19, not the old PBR reference

The accepted look is a simple clean cel jelly, with vibrant hue, no full ink outline around the body, a tapering darker lower rim, underside arm crease, a warm clipped lower glow and the literal approved white highlights. Preserve the exact highlight shapes defined in jelly-cel.js and used in the runtime mask. Do not use image generation to reinvent the body or substitute an approximate gradient/realistic glass shader.

Accessories may have simple material-specific outlines, shadows and highlights as needed to harmonize with the body. Do not require every accessory to copy the jelly shader: a straw hat, metal frame and glass each have different material cues. The entire assembled character must nevertheless feel like one coherent game asset.

The body is recolored by a runtime palette texture, not by baking separate red, yellow, purple and green characters. The shader reconstructs its cel fields and crisp coverage at screen resolution. A separate per-character full-color atlas is an architectural regression.

### 3.4 Hit reactions and detached accessories

[game/jelly-bake-hit.html](game/jelly-bake-hit.html) records real offline soft-body reactions from [game/jelly-ragdoll-cel.js](game/jelly-ragdoll-cel.js) at the same camera pitch. The current design records front/side/back orientations and mirrored variations, with hit zones and 30 fps recorded clip timing. These raw cel fields plus eye layer are played by the island's hit shader. World motion remains live; no live soft-body mesh simulation is needed in the level.

The canonical island currently detaches hats and held props into independent sprites via knockOff() and drawDebris(), using the selected baked cell, anchor and a spinning transform. The recorded hit clip needs no copy for every outfit.

Any new accessory slot needs an explicit policy for attachment, detachment, respawn restoration and debris scaling. A face decal may disappear or stay on the character according to a deliberate visual rule; it should not automatically fly off like a physical hat. If retention would require additional hit-clip data, document and budget it rather than accidentally rendering it in the wrong position. Preserve DEC-22's single-cell rule: no crossfading adjacent body or hit frames.

## 4. Camera: adopt an 18° target

### 4.1 Decision

**Use 18° (Math.PI / 10 ≈ 0.314159 radians) as the next canonical island camera target.** The owner found this pitch pleasing when exploring proportions. Retain the existing 24.06° bake as a reference until the new result is visually approved in the real island.

Pitch here means angle above the horizontal ground plane, not the angle from vertical. Lowering pitch moves the view closer to level with the characters: the faces and front silhouettes gain prominence, and less of the top surface is exposed.

18° is a better direction for this character style. At 24.1°, wide horizontal hats become unusually prominent on the round head. At 18°, the projected brim becomes shallower and the overall composition can feel more characterful and less top-down. This is not a substitute for resizing the hat.

### 4.2 Projection math and why this is a coordinated change

The current camera direction is (0, sin(pitch), cos(pitch)). For an orthographic view, a world point's vertical projected height relative to the origin is proportional to y*cos(pitch) - z*sin(pitch), subject to the screen's downward-positive axis convention.

| Quantity | Current 0.42 rad | Proposed 18° |
| --- | ---: | ---: |
| sin(pitch) (ground-depth foreshortening) | 0.4078 | 0.3090 |
| cos(pitch) (vertical height projection) | 0.9131 | 0.9511 |
| Flat circular brim's projected vertical/horizontal diameter ratio | 40.8% | 30.9% |
| Ground-depth conversion factor 1/sin(pitch) | 2.45 | 3.24 |

At equal horizontal diameter a perfectly flat brim is approximately 24.2% thinner vertically at 18°. A vertical object's projected height increases approximately 4.2%, before any new sprite framing/normalization. At the same screen-space ground Y separation, the inferred ground distance increases about 32%. These are geometric relationships, not measured subjective quality improvements.

The island uses:
    toScreenY(gy) = Y0 + (gy - Y0) * sin(pitch)
    toGroundY(sy) = Y0 + (sy - Y0) / sin(pitch)

Changing a manifest pitch changes more than the artwork. A* costs, collision footprints, walking speeds across the plane, projected lift, bush and pier tests, shadow/debris behavior, and ground-space effects can depend on these transforms or their consumers. The art in island shape/scene data is already laid out in screen space, not a fully 3D world that will automatically reproject. Do not mechanically stretch the whole map to compensate; review the existing set-piece artwork and ground relationships.

### 4.3 Migration plan

1. Capture a baseline from the real island at 24.1°: front/three-quarter/side/back, Rosa and a representative hat, survey and max scope, walking routes and typical crowded scene. Record device and render settings.
2. Introduce one explicit shared projection configuration (proposed path, choose during implementation) imported by the production walking baker, hit baker and relevant review tools. Do not use a global search/replace of every .42: unrelated artistic constants use that number. Let offline previews optionally compare angles without changing published assets.
3. Re-bake both the walking/idle and hit atlas families at 18°, including eyes, accessories, sockets, highlight bounds and updated original dimensions. The rig/ragdoll projection must agree. Add startup/build validation that manifest pitches match and that the expected orientation conventions agree. Do not mix a 24.1° hit set with an 18° walking set.
4. Audit how scene units and ground-world units flow through jelly-world.js: movement/pathfinding, body size/ground anchor, obstacle expansion, bushes/sea/pier, effects, debris heights, and the scope/overlay's coordinate conversion. Preserve pan/zoom behavior; zoom does not change camera pitch.
5. Compare fixed-height and fixed-screen-height normalization deliberately; a pitch change should not inadvertently make every jelly larger or smaller relative to the island.
6. Verify environmental sprites (especially pier, umbrellas, furniture and buildings) do not look mismatched against the new jelly projection. Re-author individual set pieces only if needed. Keep occlusion and contact points correct.
7. Inspect the result at actual gameplay scale and maximum scope on the owner's device. If 18° produces an unacceptable scene-depth/readability problem, revisit projection calibration rather than independently hacking body or hat pitch. Until review, the existing .42 atlas is the known implemented baseline.

## 5. Hats: miniature crown-mounted accessories

### 5.1 The problem is measurable

The current sun hat in jelly-rig.js uses a head-following shell starting at y0=1.06, a small offset and a brim extending another 0.72 rig units beyond the shell radius. The jelly's maximum central body radius is approximately 1.0 in the unscaled profile. The 24.1° camera then exposes a large elliptical disk.

The current manifest provides an objective way to measure the result. Use the front idle body crop width of 176 body pixels, and convert accessory crop widths from accessory pixels into body pixels by dividing by accScale (1.25). Combine eye bounds using their actual anchor offsets and pivots. These are crop-rectangle measurements, including some padding/coverage, not hand-measured physical radii.

| Front-facing asset | Width in body pixels (approx.) | Relative to full idle silhouette |
| --- | ---: | ---: |
| sun-hat | 257 / 1.25 = 205.6 | 117% |
| bucket-hat | 189 / 1.25 = 151.2 | 86% |
| cap-back | 143 / 1.25 = 114.4 | 65% |
| cat-eye | 93 / 1.25 = 74.4 | 42% |
| combined eye span | 61.6 | 35% |

The current sunhat is more than three times the width of the eyes and wider than the whole idle body including arms. It is not surprising that it looks like a dinner plate.

### 5.2 New sizing direction

Default headwear should be an emblematic miniature hat **perched at the top center of the body**, not a human-sized hat wrapped around the widest part of the head. Treat the eye span as the visual sizing ruler.

Start with 35–45% of the full front idle silhouette width; 40% is the initial comparison value, about 70 body pixels under the current baseline. At a new pitch, recompute the projected silhouette and eye span and apply the same relative intent, not a magic old pixel count. For a first review render, aim to get the brim near eye width, then adjust by character readability. The existing large brim is the control, not the default target.

Some designs can intentionally exceed that range when the silhouette requires it (a wide-brimmed resort hat or sombrero), but that is an art-direction exception reviewed on the real character. Do not let most hats visually outweigh the eyes and jelly. A miniature cap, bucket hat, bowler, crown, chef hat, tiara or sunhat should retain its recognizable silhouette even with simplified construction.

**Do not just uniformly scale the existing full-head hat around the rig origin.** That moves it downward and can bury it in the body. Also do not merely raise the same giant geometry above the head, leaving a floating disk.

### 5.3 How to model a better hat

- Establish a crown socket in rig-local space, based on the actual top surface of the shared jelly. The current body profile ends at y=1.34 before rig scaling; find the surface/normal and choose a shallow seating height.
- Build a miniature crown and brim in the hat's own local coordinates relative to a base/seat pivot, then attach that pivot to the crown socket. Make the crown only as deep as needed to suggest the hat's type; keep contact with the jelly.
- Use a compact lathe or rounded/capped primitive for crown volume, a narrow ring or custom curved surface for the brim, a colored band if it is an important identity cue. Slight asymmetric droop or tilt may add personality without obscuring the eyes.
- A broad head-following shell is useful for genuinely fitted headwear (swim cap, helmet, etc.), but not required for a miniature perched hat. Do not force the miniature brim radius to be derived from a lower, wider section of the jelly.
- Keep the geometry silhouette consistent when the character turns. Check from all 32 facings, not only the frontal screenshot. Check the actual 18° pitch, body-only comparison, side profile, and natural squash/bob.
- Scale in the rig or bake stage with a meaningful per-asset parameter and seat pivot, not by arbitrary post-atlas squeezing that breaks the spatial fit.

### 5.4 Why procedural 3D is the default for hats

Hats need volume, a believable contact patch, front/back occlusion and consistent shape through the turn. A single camera-facing 2D image can look attractive in a fixed frontal mockup but may look glued on, float, intersect the face, or retain the same orientation as the jelly rotates. An image plane rotating with the jelly can disappear edge-on. Asking an image generator for independent views can introduce mismatched geometry and temporal flicker.

A compact procedural model gives the baker correct directional views automatically; the game still draws a sprite. Runtime does not care whether the pixels started as a complex offline mesh, generated art or a primitive. That makes procedural 3D unusually attractive for hats in this architecture.

A 2D hat is not forbidden. Test an authored/generated flat hat in the same canonical review if its art is especially strong. It must still pass directional consistency, seating and occlusion. Do not replace the geometry route with a one-view sticker system for every hat.

## 6. Asset authoring: choose the technique by the object

### 6.1 The common destination

Three authoring methods are first-class:

1. **Procedural 3D geometry** for shape, orientation, thickness and lighting.
2. **Generated/illustrated 2D art** for expressive detail, graphic shape, patterns and static environmental sprites.
3. **2D art mapped onto simple 3D surfaces** for objects that need both illustration and spatial consistency (a decal, label, glasses texture, decorated bag, flower attached to a small volumetric base).

All feed the same directional, alpha-correct packed sprite renderer. Do not create a separate per-NPC DOM layer, a live Three.js overlay for hats or another body rendering pipeline just to introduce PNGs.

The old cigarette comparison is a useful example, not a contradiction: a cylinder becomes a different apparent length when viewed end-on versus side-on, and its highlights communicate volume. The person liked the 3D cigar more than the 2D cigarette ([DEC-07](https://github.com/junovhs/jellyshot/blob/archive/pre-canonical-cleanup-2026-12-01/docs/decisions/DEC-07.md)). That is a reason to use good geometry for cylindrical objects, not a reason to ban generated art on detailed objects.

### 6.2 What to use where

| Category | Default authoring method | Rationale |
| --- | --- | --- |
| Miniature sunhats, caps, bowlers, bucket hats, crowns, helmets | Procedural 3D | Volume, brim perspective, reliable seating and directional consistency. |
| Cigarettes, cigars, pens, rods | Procedural 3D | Foreshortening and readable silhouette; few primitives needed. |
| Cups, cans, bottles, champagne/cocktail glasses | Procedural 3D, optionally illustrated label | Body of revolution and clean depth; bake transparency carefully. |
| Phones, binoculars, cameras | Procedural 3D + screen/graphic textures | Edge and front views differ materially. |
| Sunglasses | Simplified 3D frame/lenses or generated frame art on a shallow curved surface | Needs to wrap and hide correctly across facings. Use actual 2D illustration when it gives a better frame silhouette; avoid thick blob-like lenses. |
| Moustache, lipstick, makeup | Generated 2D decal | Shape and expression are the art; conform to surface, do not model lips/beards as protruding blobs. |
| Eyelashes and brows | Generated 2D artwork/decal | A few expressive shapes; use mirrored one-sided assets when symmetrical. |
| Bows, flowers, clips | Generated 2D or shallow textured geometry | Strong graphic silhouette; directional visibility matters more than realistic thickness. |
| Hair | Only approved bespoke hat-like pieces | Keep the body's silhouette and avoid reviving the rejected generic human hairstyles. |
| Earrings, necklaces | Generated art or simplified geometry/curved decals depending on item | Side placement must turn and occlude; use simple hoops/pearls when volume is useful. |
| Detailed handbags, toys, specialty props | Generated art on simple card/volume as warranted | Art quality and recognizability; test viewing angles. |
| Paint, clothing patterns, printed graphics | Generated or hand-authored texture/decal | No need to remodel the body; keep character contours unchanged. |
| Foliage, fixed signage, furniture, environmental set pieces | Generated transparent 2D sprite | Best fit for an orthographic scene with static orientation and ground anchor. |

These are defaults, not hard restrictions. A specific asset wins on art quality, readability and practical pipeline cost after review, not on its category label.

### 6.3 Procedural modeling is feasible without a dedicated 3D artist

The current rig already contains the core tools:

| Primitive or technique | Examples |
| --- | --- |
| SphereGeometry and scaled spheres | Fruit, gems, ice cream, pearls, rounded cap domes |
| CylinderGeometry | Cups, cans, cigarettes, stems, hat bands |
| LatheGeometry | Revolved glass profiles, bottles, bowlers, compact hat crowns |
| TorusGeometry | Hoop earrings, rims, necklace curves, circular details |
| Shape + ExtrudeGeometry | Custom sunglasses frame silhouette, visor, badge |
| CapsuleGeometry and rounded boxes | Handles, food, phone-like objects, purse volumes |
| RingGeometry with modified vertices | Soft brim, uneven rim, drooping fabric edge |
| BufferGeometry and custom vertex deformation | Small stylized shapes beyond primitives |
| CanvasTexture/PNG texture maps | Graphics, colored bands, labels, illustrated details |

This is analogous to CSS/SVG design: construct intentional shapes, control proportions, transform them into place, choose color/material and compose a small number of layers. The extra dimension makes views consistent and allows real depth testing during bake. Complex sculpting is not necessary for most props.

Keep model code parameterized and deterministic. Key geometry/material cache entries by actual geometry-affecting parameters (e.g. miniature brim radii and droop), so a second preset cannot accidentally reuse the old shape. Seed or explicitly select colors in production bakes; random art should be variation metadata, not an unpredictable change on every rebake. Prefer a small coherent shape vocabulary and purposeful gradients over excessive tessellation and material complexity. Offline polygon counts are less directly costly at runtime than atlas size, but still matter for bake speed and maintainability.

Example construction: a miniature champagne flute could be a lathed bowl with simplified translucent/cream rim highlights, a narrow cylinder stem, small circular base, an amber liquid surface and maybe one or two bright bubbles. Tune the stem width so it survives downsampling and max-zoom inspection. The real difficulty is the visual balance and clean alpha at small size, not constructing the geometry. A flat illustrated alternative is legitimate if it looks better after the same tests.

## 7. Generated 2D art: a proper production path

We can generate attractive PNGs with transparency reliably. We should leverage this capability aggressively for the right assets. The existing island already uses image sprites for environment set pieces. Older [game/assets/2d](game/assets/2d/) bow, moustache and lollipop art is useful evidence and source material, but is not wired into the current island character shader merely by existing in that directory.

### 7.1 Source generation art brief

- One object per source image, centered, isolated, transparent background. No full jelly, scenery, captions, watermark or baked ground shadow. Generate complete object boundaries; avoid clipped brim edges or crop-dependent highlights.
- Use clean bold forms, readable silhouette, consistent upper-left-style lighting where appropriate, selective glossy highlights and limited internal detail. Match the actual DEC-19 cel body and canonical island, not the original highly ornate Tanya mockup or an unrelated generic sticker style.
- Generate high-quality source resolution (around 1024 pixels on the long side is a sensible starting point). Keep the source; downsample through a deterministic importer to the effective game resolution. A 1024 px source must not imply a 1024 px cell for all 32 directions.
- Inspect the alpha channel for background matte, halos, semitransparent edge errors and accidental shadows. Correct edge RGB/alpha before baking. Keep trim padding sufficient for filtering and mip levels; document the source crop and physical anchor separately.
- A symmetrical paired decoration can start with one side and mirror in the authoring stage. An asymmetrical object must preserve its true handedness rather than mirror decorative text or swap hands inadvertently.
- Use the fewest details that communicate identity. A simple gold glasses frame, a flower with five broad petals or a one-tone bow reads better in a crowd than realistic photographic detail.

### 7.2 Placement modes

The importer should expose explicit spatial modes; choose them per asset:

**Surface decal**: face makeup, moustache, eyebrows, markings. Project onto a conforming surface with controlled depth bias, or generate a suitable UV/decal mask using the rig. Allow the body to hide it at oblique/back facings. Do not paint the effect over the entire screen-space face regardless of direction.

**Body-relative card**: a flat decoration that physically rotates with the rig. Suitable when a thin edge is believable. During offline baking the camera/body occlusion reveals the correct visible portion. Avoid placements that disappear into the jelly at important angles.

**Camera-facing card/billboard**: allowed for a graphic whose appearance genuinely need not rotate, with correct rig-relative anchor and visibility rules. A side/back view may need a different anchor, mask or image. Do not use a billboard as the default solution for hats or glasses that must turn.

**Texture on simple volume**: map art to a shallow extruded shape, curved face surface, purse volume, cylinder or other minimal geometry. Combine reliable generated imagery with stable projection.

**Directional source set**: when a card/texture cannot represent the object well, provide coherent hand-authored or generated views. Ideally derive the intermediate projections from geometry rather than independently generating 32 unrelated pictures. Verify shapes, palette, handedness and pivot across the turn. A small set of views can be an authoring input, but output must satisfy the canonical facing convention; do not abruptly jump between four visibly different designs.

### 7.3 Integration into the baker

Recommended implementation: define the asset's source, local anchor, scale, placement mode, material/alpha handling and intended slot in the shared catalog, then load it in jelly-bake-cel.html (or a refactored shared baker). Use the same orthographic camera, rig pose, directional convention, depth mask, crop/pack step and generated metadata as procedural assets. The shader should continue sampling atlas cells in body pixel coordinates.

For source artwork with flat color, use an appropriate material/texture color space and avoid unwanted double lighting/tone mapping. When the art is placed on a volume, decide whether it is base color or already lit illustration. Preserve hue and contrast in the final bake. PNG alpha compositing must be premultiplied consistently with the existing atlas upload and shader over() operation; avoid premultiplying twice, dark fringes, incorrectly interpreted sRGB data or interpolation across neighboring cells. Do not treat raw body/hit shader-data channels as ordinary color images.

At runtime use identical metadata and compositing for a modeled prop and an illustrated prop whenever possible. Keep provenance/authoring type in the source catalog for maintenance, not as a mandatory runtime rendering branch.

## 8. Canonical architecture improvements

These are prioritized directions, not a demand for a large rewrite before any art can ship.

### 8.1 Split independent accessory slots

The current manifest and renderer support eyes plus one head group and one right-hand prop group. The head group is overloaded: a sunhat and cat-eye shades are mutually exclusive in the current runtime selection. The rig itself is capable of building several items, so a combined head outfit can be baked as a single head group today; use that only for a narrow prototype.

Long-term target:

| Slot | Examples | Attachment/layering |
| --- | --- | --- |
| Headwear | Miniature hat, cap, helmet, approved hair | Crown socket, directional occlusion |
| Eyewear | Cat-eye, aviators, round glasses | Eye-region anchors; overlay eyes, hide with head orientation |
| Face | Brows, eyelashes, lipstick, moustache | Face/decal anchors; explicit paint/eye ordering |
| Jewelry/body | Earrings, necklaces, badges, other body adornments | Side/neck/body anchors; possible layered subslots |
| Right hand | Drink, purse, phone | Existing animated right-hand socket |
| Left hand | Second independent prop | Equivalent separately baked left-hand socket |

This is a logical schema, not an instruction that all six slots must be sampled on every pixel of every jelly. Most characters wear very little. Prefer inexpensive default/empty sentinels, compact instance data and bounded slots. Measure shader cost and quad area. Avoid an unbounded array of accessory samples, one draw call per item or a full combinatorial atlas for every outfit.

First implement separate headwear and eyewear, plus the existing prop; it enables meaningful compositions such as the Tanya-inspired outfit. Introduce face, jewelry and the second hand when a level needs them and after profiling.

Implementation considerations:
- Extend the baker's accessory-kind/slot metadata and manifest schema. Keep eyes in their dedicated blink path.
- Update JELLY_VS quad expansion for every active slot and JELLY_FS compositing order, with explicit occlusion, per-layer anchors and consistent premultiplied alpha.
- Update instance packing (currently INST=16 float values and four vec4 per-instance attributes) and GPU buffer layout together. Consider packing group IDs into an extra attribute or lookup rather than blindly expanding every instance; benchmark.
- Define explicit face/eye layering; eyewear belongs over eyes and appropriate makeup, but a front hat brim may need to cover eyewear. Pre-occluding each accessory against the bare jelly is not a general accessory-to-accessory depth solution. If genuinely overlapping items need more complex treatment, use a deliberate layering split or per-asset masks / occasional baked outfit, not accidental layer order. Headwear and glasses that do not intersect make this simple.
- Add left-hand socket metadata for all facings/poses if left-hand props are introduced. Respect actual handedness; body mirroring is not a license to mirror an asymmetric prop into the wrong hand.
- Update spawn/preset selection, knockOff(), drawDebris(), respawn restoration and the palette/geometry bounds paths. Decide which accessories fly off; decals are not physical debris.
- Shadows and hidden-body silhouette passes currently emphasize body coverage. Review whether large accessories require shadow contribution; miniature hats may not need extra expense.
- Keep the current one-cell directional selection and live animation. More slots must not bring back ghosting.

### 8.2 A single source-of-truth asset catalog

Today HEADS and PROPS are declared in both jelly-bake-cel.html and jelly-world.js. This is a drift risk: an authoring definition can change without the runtime knowing its ID, or an ID can exist in a manifest but not spawn.

Introduce a shared data-only catalog (proposed example: game/jelly-assets.js or equivalent), safe to import without loading the heavy offline rig. The catalog maps stable IDs to explicit slot and source information; baker-side code resolves factories, while the runtime uses baked manifests and preset IDs. Do not force live runtime to import heavy mesh constructors or source textures.

Illustrative schema, not existing code:

    {
      id: "sun-hat-mini-cream-pink",
      slot: "headwear",
      source: { type: "procedural", factory: "mini sun hat" },
      params: { crownColor: "#fff1d6", bandColor: "#ff4f9a" },
      placement: { socket: "crown", pivot: "seat", widthRelativeToBody: 0.40 },
      visibility: "directional-occluded",
      detachOnHit: true
    }

For a generated asset, source.type can be image/decal/texture and point to a controlled repo path, with placement mode, physical scale and material treatment. Separate source art from generated output, keep stable IDs and asset variants, validate duplicate IDs and missing factory/file references. Presets should refer to asset IDs, not geometry details. Keep ambient randomization separate from named character outfits.

### 8.3 Asset manifest and build integrity

The production format should describe enough information to verify compatibility:
- schema/version, camera pitch, facing count and index convention, body dimensions/density, accessory scale and original dimensions, asset ID/slot, cell rectangles/pivots and offsets, per-frame sockets, file versions;
- required layer and slot lists, optional asset visibility/mirroring policy and attachment metadata;
- source/config hash or other deterministic version stamp if feasible, so stale generated assets can be detected.

At minimum add tests for matching walking/hit camera pitches, 32 valid facing entries per ordinary accessory, finite pivots and offsets, atlas bounds, matching socket counts, unique stable IDs, compatible layer types, and existence of every referenced texture and preset ID. Check that reduced-resolution mobile sheets use original normalized coordinates and preserve non-color shader fields.

Maintain a clear explicit re-bake command. Do not silently make every Pages deploy depend on a slow headless offline bake; a reproducible bake plus committed generated artifacts and validation is fine. Improve incremental accessory-only rebaking if the shared body is unchanged, while preserving deterministic layout/metadata and avoiding accidental atlas mismatch. Existing scripts can remain entry points.

### 8.4 Memory, filtering and mobile constraints

Offline model complexity is not the dominant per-frame character cost. The GPU sees cropped textured quads, lookup textures, compositing and live transforms. But that does not make new art free: more cell area, more active layers, larger quad bounds and more texture lookups cost memory, fill rate and bandwidth.

Current walking atlases alone represent roughly 48 MiB of base-level GPU texture data (assuming body A RGBA8, body B RG8 and accessory RGBA8 at current dimensions), excluding hit atlases, mipmaps, framebuffer targets, decoded image copies and other scene textures. This is an estimate from dimensions and upload formats, not a device memory profile. The mobile half-resolution variants reduce those base pixel counts to about one quarter; actual peak memory depends on decode/upload timing, mip levels and driver allocation.

Keep the existing lite path: coarse-pointer play mode or ?lite, smaller textures, original-size coordinates, limited mip levels and batched texture loading. Avoid huge source images or high-resolution cells for details no one can see. Preserve appropriate gutters for packed mip sampling and verify mobile minification at real zoom.

As the library grows, consider separate accessory atlas pages/categories, loading only the level's used assets or a capped texture array where supported. Respect max texture size and sampler limits; profile on real hardware. A larger sheet is not inherently better than multiple pages; choose based on actual level working set, batching and device memory. Never bake a complete walking/body atlas per outfit; the common body and separate layers are the point of the system.

## 9. One canonical art review workflow

The owner must judge accessories in the real game art direction. Old workshops, standalone pop demos, the CSS sprite studio, randomizer and photorealistic experiments can be used to create assets or diagnose a technique. They are not independent acceptance targets.

Create a single prop review environment that shares the actual island renderer, current production manifest schema, camera constants, body shading, scene scale and mobile behavior. It may be a review route/flag or an embedded panel in the island development shell. It must not become a separate implementation of the jelly that drifts visually.

### 9.1 Required review controls

- Bare reference jelly beside the dressed jelly, identical body color, shape, scale and pose.
- Select accessory and compatible outfit slots; adjust source-art scale, local seat/anchor, tilt, width and variants in an explicit preview configuration.
- Front, three-quarter, side, rear, and continuous turn through all 32 facings, with selected facing index visible.
- Idle, walking, blink, normal jiggle, and representative held-object movement. Pause on a selected frame for inspection.
- Actual gameplay scale, survey/normal scope/max scope and mobile-size preview; do not judge only a giant clean-background close-up.
- Compare 24.1° baseline and 18° candidate with their own correctly baked assets; a slider that merely squashes a 24.1° sprite is not a physical camera-pitch test.
- A neutral preview and the same item under actual island scenery/occlusion and shadows.
- Full and lite atlas versions, current crowd count and stress scene with frame timing/memory diagnostics as feasible.
- Verify a detachable item can detach, rotate and reset correctly. Face paint/decal follows its own retention policy.
- Save approved configuration and source asset ID, not just a screenshot.

### 9.2 Per-asset acceptance checklist

An asset is ready to ship only when:

- It reads as its intended object at small gameplay scale, not just on an enlarged preview.
- It is stylistically coherent with the canonical body and island.
- It preserves body identity and the approved highlights wherever they are not intentionally occluded.
- It sits at the intended anchor, with no float, clipping, sudden directional jumps, incorrect mirroring or hand swapping.
- Its form and shading stay coherent through front, side and rear views.
- Alpha edges are clean on light/dark backgrounds and after mobile downsampling.
- Animation and zoom do not expose new seams, disappearing edge-on surfaces, frame ghosting or incorrect layering.
- Debris/reset behavior, where applicable, is tested.
- Source, metadata, baked outputs and preset references agree, with automated validation passing.
- The owner approves the visual result in the canonical review view. Developer-generated screenshots or an isolated source asset are not evidence of owner approval.

A failed visual test should lead to revising the same asset in the real pipeline, not yet another disconnected replacement character system.

## 10. First representative outfit: Tanya-inspired glamorous resort tourist

The initial design reference was a glossy red jelly wearing an enormous cream sunhat, jeweled sunglasses, patterned scarf and champagne. It communicated the character inspiration but treated the whole jelly as a bespoke illustration. We should instead use the shared red jelly (Rosa's proportions and color as a benchmark) with three modular signals. This is a test outfit, not a claim that a licensed/named TV character is already in the game.

1. **Miniature resort sunhat.** Cream or pale straw, a bold pink band, restrained gently curved brim, seated on the crown. Aim initially at ~40% of the full idle body width, approximately eye-span scale; compare 35%, 40% and 45%. Use procedural 3D first. The crown should be clearly legible even when the brim is smaller.
2. **Cat-eye sunglasses.** Cream, blush or gold-toned frames with dark lenses; pronounced upward outer corners. Keep the frame big relative to the eyes, not the body. The current front cat-eye sprite is about 42% of the idle body width, a useful control. Refine the shape rather than piling on tiny rhinestones. The wearer may still show a suggestion of the original eyes through tinted lenses if the final art reads better.
3. **Champagne flute.** A simple stem, distinct bowl and golden drink, with one strong highlight; model it procedurally first. Place at the existing right-hand socket and confirm it remains legible on the move. Avoid excessively thin stems that vanish in lite mode.

No scarf, massive floral decoration, ornate embroidery or cluster of additional jewelry in the first pass. Those embellishments obscure the shared silhouette. If the archetype is not clear after the first three cues, improve those cues before adding more. A small generated flower decal or purse can be tested separately later if a real level calls for it.

Under the existing shader a combined sunhat+cat-eye head group and one prop can demonstrate the outfit without an immediate slot rewrite. Prefer independent headwear/eyewear once the reusable pipeline is implemented; the goal is not to permanently bake one atlas group per outfit combination.

Test the exact same red reference jelly at 18° and the existing baseline, not a newly generated replacement body. Keep the alternate 2D hat test if useful, but make the procedural miniature the primary candidate.

## 11. Implementation roadmap and definition of done

### Phase A — establish the canonical comparison (no redesign)
- Capture real production baseline; identify the specific running build when possible.
- Provide shared camera/asset review access to the existing renderer, or build the thinnest useful review shell around it.
- Make a body-only and current hat comparison reproducible.
- Deliverable: canonical baseline scenes and source links, not a new art pipeline.

### Phase B — camera migration
- Centralize pitch; bake 18° walking/idle and recorded-hit assets together.
- Validate projection consistency and retune actual ground-space behavior/environmental alignment where necessary.
- Review readability and performance at 18° on mobile and desktop.
- Deliverable: visually accepted 18° island; no mismatched manifests. If the camera still needs work, keep the approved existing build until the candidate passes.

### Phase C — miniature hats and first accessory comparison
- Implement crown socket and a miniature procedural sunhat with a few width variants. Compare current oversized geometry as control.
- Test a simple 2D authored/generated hat with directional placement if it can be integrated without a second runtime. Compare at equal projected scale.
- Model the miniature champagne glass and refine cat-eye eyewear. Review the complete three-cue outfit, using a temporary combined head group if required.
- Deliverable: approved reusable sunhat, eyewear and flute assets; the body remains unchanged. The first art iteration need not await a comprehensive catalog rewrite.

### Phase D — modularize the asset pipeline
- Introduce the shared asset catalog and validation, then independent headwear and eyewear slots. Preserve one shared body, the existing hand socket and depth-sorted batching.
- Add production PNG/decal/texture import through the same baker with a small test set (e.g. lipstick, moustache and flower/bow).
- Implement left hand and other slot types only as level-specific needs warrant.
- Deliverable: a repeatable workflow to add a new procedural or generated item once, bake it and select it independently in a preset.

### Phase E — scale and polish
- Profile at ordinary current crowd settings (default 60 plus Rosa), a representative denser level (e.g. 150) and a stress case near the existing 256-instance capacity, with mixed outfits and effects. These are proposed benchmark points, not a claim all must run at 60 fps on every device.
- Measure median and worst-tail frame times, stutters, texture upload/startup, CPU/GPU memory where available, and context loss. A 60 fps budget is about 16.7 ms per frame; use actual measured performance, including the scope and effects.
- Reduce unnecessary atlas area, sample count, oversized quads and unnecessary active slots. Consider paged assets/level working sets when warranted; don't prematurely replace a functioning renderer.
- Validate iPhone play and lite builds, desktop survey/scope, transparency/occlusion, hit/debris and scene transitions. Use existing npm run check, npm test and npm run build plus the new renderer/manifest checks.
- Deliverable: a scalable art production system supporting the real level design, with visual approval and measured performance.

## 12. Day-to-day workflow for a new prop

1. Identify the actual character and level need. Pick the simplest identity cue and slot.
2. Choose procedural geometry, generated transparent image, textured volume/decal or a coherent directional source set based on the object, not on an arbitrary 2D-versus-3D rule.
3. Author at a consistent rig scale/anchor, keep the original source, and test the bare-jelly comparison.
4. Add/update the stable asset ID in the catalog (until refactoring, keep current baker and runtime registries synchronized).
5. Start the Vite development server with npm run dev. With it running, invoke the existing production baker in another terminal:
       node scripts/bake-cel.mjs
   Re-bake recorded hit assets when projection or hit-related art changes:
       node scripts/bake-cel.mjs hit
   The baker requires compatible headless Chromium and writes generated sheets/manifests into game/island/assets/jellies. The current script accepts a query string for supported bake settings; the proposed pitch setting is not implemented yet.
6. Run the actual island/review and inspect all relevant facings, movement, zoom, lite and layered combinations. Use the canonical review checklist, and get owner art signoff.
7. Run npm run check, npm test, npm run build and any new manifest/visual regression tests. Verify the generated dist landing page is the island and references valid assets.
8. Commit source, relevant generated atlases/manifests, and documentation together. A Markdown direction update alone does not implement any renderer change.
9. Confirm the intended Pages deployment and inspect the real URL on the target phone.

## 13. Non-goals and traps to avoid

- Do not restart the project in a new engine, CSS character renderer, per-character DOM, separate live 3D crowd or entirely new art style just to make props.
- Do not treat the legacy source tree location or older handoff as evidence that the randomizer is the canonical runtime.
- Do not change the jelly body, exact DEC-19 highlights, eye design, arm shape or material recipe to accommodate a badly sized hat.
- Do not assume every prop must be generated 2D or every prop must be 3D. Use each method where it wins, with one runtime format.
- Do not confuse a generated illustration of a full dressed character with reusable assets. Generate isolated art and attach it to the approved shared rig.
- Do not ship camera-only or manifest-only angle changes while keeping the other atlas families and ground projection inconsistent.
- Do not equate smoothness with frame blending. The game must display one body/clip cell at a time; use live motion and well-chosen directional sampling.
- Do not turn 32 views per item into 32 separately invented designs. Maintain coherence and pivots.
- Do not make hats wrap around the widest part of the jelly by default. Use eye-span crown-mounted silhouettes.
- Do not make large props carry all the personality. Behavior, color and combinations of a few readable items are equally valuable.
- Do not add large new atlas pages, full-body outfit sheets or every conceivable slot without reviewing memory/fill-rate cost.
- Do not claim a visual fix is approved because a generated screenshot looks good to the implementer. The owner's real-game review is the standard.

## 14. Summary and open verification items

**Retain** the production hybrid architecture: shared offline 3D body, cel-field and accessory sprite atlases, recorded hit reactions, live GPU jiggle, WebGL2 depth sorting, one body across the cast and a mobile-lite path.

**Change** the direction of new art: 18° target camera, small hats seated at the crown (start at eye-span width), procedural models for geometry-dependent items, generated transparent 2D art for illustrative detail, all fed through the same baker. Move toward an independent slot catalog and a single production-renderer review environment.

**Validate before declaring shipped**: 18° in the full island (including world-space ground conversions and environmental sprites), fit and scale of the new hats, alpha/occlusion of generated art, accessory-slot cost and mobile performance. The source audit predates the path cleanup; the updated paths and build description reflect the cleanup. Neither the audited source nor the cleanup is an on-device benchmark. No visual or runtime claims about the proposed changes are implied by this specification.

The design goal is simple: keep the iconic jelly and make its world and outfits richer without sacrificing visual consistency, ease of art production, or the mobile performance that makes the game viable.
