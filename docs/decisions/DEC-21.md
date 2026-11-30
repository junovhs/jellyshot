+++
area = "render"
becomes = "history"
date = "2026-11-30"
evidence = ["FIX-04", "base:0a52e135a0ea588026212e307e7676c269f69243"]
id = "DEC-21"
revised_at = "2026-11-30T04:34:34.288007339Z"
scope = ["concepts/island/jelly-world.js", "concepts/jelly-bake-cel.html"]
status = "accepted"
superseded_by = []
supersedes = []
title = "Shot jellies in levels are baked sprites too: no live 3D ragdolls in the game"

[author]
agent = "agent-1916503"
person = "junovhs"
+++

# DEC-21: Shot jellies in levels are baked sprites too: no live 3D ragdolls in the game

## Context

The island swapped shot jellies for the pop demo's live soft-body 3D ragdolls. With ~15 knocked out the frame rate fell, the physics went unstable (violent jiggling in unison), and cutting each ragdoll out of one shared render as a box sliced neighbours and loose hats.

## Decision

Knocked jellies stay in the instanced sprite batch. The bake adds a knocked-down pose per facing; a shot flies the jelly along the pop demo's bank-shot arc (calcImpulse/predictArc, now the actual path, so the aim preview is exact), tumbling by roll and spinning facings, slamming down with a live squash into the down pose, twitching while exposed. Hats and props fly off as their baked sprites. Pops, syrup, bush hides and sea sinks stay as in the pop demo. The body sheet stores the cel recipe's raw fields so bands are cut per screen pixel and stay sharp at any zoom. The pop demo keeps its live ragdolls as the reference for the look.

## Why

The person: 'cant we bake them flying in like any of 6-8 directions or something, or who knows maybe we can get away with even less by being clever', with the main platform an iPhone 16. Reusing the walking facings for the tumble plus one down pose costs 17 extra cells, not a flight sheet per direction.

## Alternatives rejected

Keep live ragdolls with a cap and per-ragdoll render targets (rejected: still heavy on a phone and unstable at low frame rates). Bake flight cycles in 6-8 directions (rejected: roll plus continuous facings already covers every direction for far less memory).

## Consequences

No three.js scene runs in the island; three.js is loaded only for the shared palette maths. Wounds show as syrup spatter, not dents in the body. Changing a pose means re-baking (node scripts/bake-cel.mjs).
