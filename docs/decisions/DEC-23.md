+++
area = "render"
becomes = "history"
date = "2026-12-01"
evidence = ["CANONICAL-RENDERING-DIRECTION.md", "DOCS-14", "base:c886f4806c4682027641296a540cf10c90cf97ab", "c886f4806c4682027641296a540cf10c90cf97ab"]
id = "DEC-23"
revised_at = "2026-12-01T21:08:12.005004573Z"
scope = ["CANONICAL-RENDERING-DIRECTION.md", "game/", "scripts/bake-cel.mjs", "scripts/pages.mjs", "tests/island-assets.test.js"]
status = "accepted"
superseded_by = []
supersedes = []
title = "Canonical island rendering, 18° camera target, miniature headwear, and hybrid modular accessory pipeline"

[author]
agent = "agent-2804455"
person = "junovhs"
+++

# DEC-23: Canonical island rendering, 18° camera target, miniature headwear, and hybrid modular accessory pipeline

## Context

The 2026-12-01 repository cleanup archived legacy experiments, the classic TypeScript game, and historical docs/decisions/DEC-01..DEC-22.md on archive/pre-canonical-cleanup-2026-12-01 and moved the canonical Palmetto Point island and authoring pipeline into game/. CANONICAL-RENDERING-DIRECTION.md establishes the owner-endorsed master direction.

## Decision

Consolidate on one active pipeline in game/: shared offline 3D body rig -> directional baked DEC-19 cel-field & accessory atlases -> depth-sorted instanced WebGL2 island renderer (game/island/jelly-world.js), preserving DEC-19 cel body look, DEC-20 WebGL2 scene pass, and DEC-21/DEC-22 recorded hit clips and single-cell display (no frame blending). Adopt 18° (Math.PI / 10) as the next coordinated camera pitch target (keeping 24.06° baseline until owner visual approval), miniature crown-mounted hats sized to ~35–45% of front idle silhouette width (eye-span ruler, procedural 3D default), object-driven hybrid authoring (procedural 3D where geometry matters, generated transparent 2D art where illustration matters, all baked into one runtime sprite format), a single source-of-truth asset catalog with independent accessory slots (starting with headwear, eyewear, rightHand), and one canonical production-renderer art review view.

## Why

Preserves the iconic shared jelly body and mobile WebGL2 performance budget while eliminating oversized hats, duplicated registries, disconnected review tools, and rigid 2D-vs-3D dogma.

## Alternatives rejected

Restarting in a new engine, CSS/DOM character rendering, live 3D crowd/ragdolls, per-character full-color atlases, forcing all props to 2D cards or all to 3D, or keeping 24.06° oversized hats — all rejected for visual drift, directional inconsistency, or mobile memory/frame-rate cost.

## Consequences

Camera pitch changes require coordinated walking+hit re-bakes and ground-projection audit; raw art sources stay out of dist/; all new props pass the §9.2 owner review checklist inside the real renderer; historical decisions DEC-01..DEC-22 remain referenceable on archive/pre-canonical-cleanup-2026-12-01.
