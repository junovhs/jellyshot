+++
area = "art"
becomes = "history"
date = "2026-11-30"
evidence = ["DOCS-13", "FEAT-30", "FIX-02", "FIX-03", "base:76de9deee13e0d5cff3a053a5b67d0ae34f5f532", "concepts/jelly-ragdoll-cel.js", "concepts/pop-demo-cel.html", "dist/pop-demo-cel-standalone.html"]
id = "DEC-19"
revised_at = "2026-11-30T03:17:52.386075371Z"
scope = ["render/characters", "concepts/pop-demo-cel.html", "concepts/jelly-ragdoll-cel.js", "concepts/jelly-rig.js", "concepts/jelly-bake.html", "scripts/bake-jellies.mjs"]
status = "accepted"
superseded_by = []
supersedes = ["DEC-17"]
title = "Canonical jelly and splatter style is flat vector/cel with exact jelly-only.html highlights, clipped bottom glow, and cube-free cel splatters"

[author]
agent = "agent-2804455"
person = "junovhs"
+++

# DEC-19: Canonical jelly and splatter style is flat vector/cel with exact jelly-only.html highlights, clipped bottom glow, and cube-free cel splatters

## Context

DEC-17 targeted a glossy, deep see-through 3D render style. During pop-demo iteration, the glossy/PBR shader plus discard-cut ragdoll holes produced torn-paper edges, dual-shell shading, and noisy specular highlights, while the splatters had global UV wobble and blocky Jell-O cubes. The person introduced a clean flat vector/cel style (reference: /home/juno/siesta-designer/jelly/jelly-only.html and matching cel metaball splat art), approved the forked implementation in concepts/pop-demo-cel.html and concepts/jelly-ragdoll-cel.js ('ok that is now fully approved that is the new canonical thing for jellies'), and explicitly mandated that the 4 head/body highlight shapes be implemented literally identically with no deviation.

## Decision

1. Jelly character look (canonical): Flat vibrant candy fill (cherry #fb2b4d with subtle #f4133e edge), 3-layer variable-thickness dark underside rim (.under #c4031f + .lip #f41342, thickest at bottom center, tapering smoothly up the sides, fading out completely by midway — no full outline), crisp underside arm crease crescents, multi-stop elliptical warm bottom-center glow (#fcfaa6 -> #feec79 -> #fca354 -> #fb594e, harmonized per cast hue) abruptly clipped at the top of the dark bottom rim (and gated off the flat underside when flipped), crisp flat warm-tan oval ground shadow (#eca880), and the LITERAL EXACT 4 pure-white vector highlight polygons (.hl.top, .hl.streak, .hl.lobe, .dot from /home/juno/siesta-designer/jelly/jelly-only.html) rasterized and mapped 1:1 to each jelly's exact projected 2D silhouette bounds with zero deviation. Exact sRGB hex colours must survive ACES compositing (e.g. via analytical inverse-ACES). 2. Shot ragdolls: Watertight, noise-free sculpted scoops (no discard holes, no separate bore() inner tube, no torn-paper edges or dual-shell shading), cel-stepped interior shading, and ZERO white flash on hit. 3. Metaball splatters: Flat vibrant candy fill, automatic 2.5D extruded dark bottom rim projected from the metaball mask (thickest on bottom curves, tapering up sides, vanishing at top), crisp flat warm-tan cel ground shadows, smooth pure-white vector shine pills + flat light-pink upper-lobe cel accent, localized warm golden bottom-center glow per puddle abruptly clipped at the dark 2.5D rim, NO global splatter UV wobble (landed puddles stay still), and NO blocky Jell-O cubes — pure organic metaball puddles, droplets, and popped googly eyes. 4. Carried forward from DEC-17: One shared baked body per behaviour + socketed accessories + live GPU jiggle + instanced sprite crowd at 60 fps.

## Why

The person approved the forked cel demo as the new canonical look for jellies and splatters: it reads cleanly at game scale, eliminates torn-paper/dual-shell artifacts on shot ragdolls, is simpler and cheaper to render than glossy PBR, and locks in the exact iconic vector highlights and clipped bottom glow.

## Alternatives rejected

Keep DEC-17's glossy PBR/see-through look (rejected: too detailed/noisy on shot ragdolls, inconsistent highlights, and harder to keep clean); use approximate Bezier/normal-based highlights (rejected: the person required literal exact highlight shapes with zero deviation from jelly-only.html); include Jell-O cubes and global splatter UV wobble (rejected: cubes broke the organic splat look and global UV wobble made all puddles jiggle together as one sheet); white flash on hit (rejected: person disliked the white flash).

## Consequences

concepts/pop-demo-cel.html, concepts/jelly-ragdoll-cel.js, and dist/pop-demo-cel-standalone.html are the canonical visual reference for jellies and splatters. Follow-up art work must port this exact shader and highlight mask into concepts/jelly-rig.js and the production baker (ART-02) so the island, workshop, and Level 1 all render to DEC-19. Any future agent touching jelly shaders or splatters must preserve the literal exact 4 highlight polygons from jelly-only.html, the clipped bottom glow, the variable-thickness underside rim, no white hit flash, no global splatter wobble, and no splat cubes.
