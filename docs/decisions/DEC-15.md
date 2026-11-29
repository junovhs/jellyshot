+++
area = "art"
becomes = "history"
date = "2026-11-29"
evidence = ["DOCS-09", "base:dc499b7b63ae855b88a2b8139821295c560ca3ad"]
id = "DEC-15"
revised_at = "2026-11-29T01:15:01.139474898Z"
scope = ["render/characters", "concepts/jelly-rig.js", "concepts/cast-l1.js", "concepts/workshop.html"]
status = "superseded"
superseded_by = ["DEC-17"]
supersedes = ["DEC-12"]
title = "Jellies are the workshop's 3D cast baked to sprites with no visible difference; relighting is optional"

[author]
agent = "agent-3344382"
person = "junovhs"
+++

# DEC-15: Jellies are the workshop's 3D cast baked to sprites with no visible difference; relighting is optional

## Context

DEC-12 baked jellies from a CSS rig (concepts/css-sprite.html, a Skylar Lux proof of concept). The person says that rig is a rough approximation made during the bake experiments. The real cast is the 3D jellies in concepts/workshop.html, built from jelly-rig.js and cast-l1.js, which were carefully crafted. The person's beach mock-up (Rosa under an umbrella with a drink) shows the target look on the island.

## Decision

The baker renders the workshop's 3D jellies themselves (same rig, materials, paint, hats and props) from one fixed camera that matches the island art, frame by frame per behaviour, into sprite atlases with a manifest. The baked sprite must match the workshop render with no visible difference in look or silhouette. Each jelly gets a soft baked shadow from one fixed light direction matching the island art, drawn under it in the world. Normal passes and live relighting are optional: unlit sprites are acceptable. The CSS rig in css-sprite.html is not a source for game jellies.

## Why

The person: 'what I showed you is how they NEED to look... those jellies were carefully crafted and I am extremely sensitive to any difference in appearance or silhouette', and 'probably not the worst thing in the world to not have lit jellies'. Shadows: 'the shadows make sense for sure.'

## Alternatives rejected

Bake from the CSS rig (rejected: it does not look like the cast). Render the 3D jellies live in the game (rejected: the transmission/clearcoat skin is too heavy for the phone budget, PERF-01). Require normal maps and live relighting (dropped as a requirement: optional).

## Consequences

ART-02 bakes from jelly-rig.js and cast-l1.js, and its check is a side-by-side match with the workshop. FEAT-21 draws the sprites with their shadows; relighting is a nice-to-have. The person signs off on every baked character against the workshop. Explosions (FEAT-22) follow docs/reference/exploding-reference.mp4 and get their own careful pass later.
