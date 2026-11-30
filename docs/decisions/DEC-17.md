+++
area = "art"
becomes = "history"
date = "2026-11-29"
evidence = ["DOCS-11", "base:76d90cd3490a656a15f658400902174ebc9115f9", "docs/reference/characters/jelly-render-target.webp", "docs/reference/entrance-with-jelly-target.webp"]
id = "DEC-17"
revised_at = "2026-11-29T08:55:10.110919716Z"
scope = ["render/characters", "concepts/jelly-rig.js", "concepts/jelly-bake.html", "scripts/bake-jellies.mjs", "concepts/island/walkers.js", "docs/reference/characters/jelly-render-target.webp"]
status = "superseded"
superseded_by = ["DEC-19"]
supersedes = ["DEC-15"]
title = "Jellies are rendered to the glossy render target and baked as one shared body; jiggle and crowd scale happen at draw time"

[author]
agent = "agent-4066736"
person = "junovhs"
+++

# DEC-17: Jellies are rendered to the glossy render target and baked as one shared body; jiggle and crowd scale happen at draw time

## Context

DEC-15 baked the workshop 3D jellies with no visible difference from the workshop render. A first bake of Rosa (16 facings x 32 walk frames, about 73 MB of video memory unpacked) walked the island entrance with the set pieces' drop shadow. The person then set a new look: a glossier, deeper see-through jelly with a warm glow at the base, and approved it on the island ('YES this is what i want, its perfect'). They also asked what higher frame rates and about 150 jellies would cost, and suggested instancing for the bodies.

## Decision

1. Look: every jelly is rendered to docs/reference/characters/jelly-render-target.webp: glossy, deep see-through body colour, a warm glow pooling at the base, crisp white highlights, a darker rim where the jelly is thickest, no ink outline. The workshop rig's material is tuned to it, and the workshop stays the review bench; the bake may use any offline render (for example concepts/path-tracer.html) because cost is paid once. 2. One body for all: the body is baked once per behaviour in two layers, a tintable colour layer and an untinted highlight and glow layer, so all jellies share one sheet per behaviour; size is a scale. 3. Accessories (hats, eyewear, held props) are baked as separate small layers with socket points per frame, which lets left-facing views mirror right-facing ones with the prop still in the correct hand. 4. Only arm poses are baked (about 12 frames per step). Squash, stretch, bob, sway and the post-landing wobble are applied live on the GPU at the display's own frame rate, with a per-jelly phase so a crowd never moves in sync. 5. The crowd is drawn as instanced sprite quads sharing the sheets, one batch. Each jelly has a cheap baked soft shadow; the island's per-piece SVG drop-shadow filter is for set pieces only.

## Why

The person: 'THIS is the new render target' and, on the island, 'YES this is what i want, its perfect. ok thats the plan'. Per-character, per-behaviour sheets cost about 73 MB each for one walk, so 150 characters with several behaviours would need gigabytes; a shared body with tint and socketed accessories costs one sheet per behaviour for the whole cast. Baking the jiggle ties smoothness to sheet size; applying it live makes motion smoother as sheets get smaller. Baking makes the expensive look free at run time, which live 3D could not afford on a phone (PERF-01).

## Alternatives rejected

Keep DEC-15's exact workshop look (rejected: the person set a new target). Bake every character and behaviour as its own full sheet (rejected: gigabytes of video memory at 150 jellies, and higher frame rates double it). Live instanced 3D bodies (rejected: the transmissive skin, and the new glow, are too heavy for a phone; DEC-15 already ruled this out). Per-jelly SVG drop-shadow filters in the game (rejected: fine for set pieces, too slow for a crowd).

## Consequences

ART-02 builds the two-layer shared-body baker to the render target, with accessories as separate layers and mirrored facings. FEAT-21 draws instanced sprites with tint, socketed accessories, live jiggle and baked soft shadows. A new art issue tunes the jelly material in jelly-rig.js to the target, reviewed side by side in the workshop. PERF-01 measures sprites, not live jelly skin. The first Rosa bake (concepts/jelly-bake.html, scripts/bake-jellies.mjs, concepts/island/walkers.js) is a working prototype of the pipeline, not the final format.
