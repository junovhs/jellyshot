+++
area = "render"
becomes = "history"
date = "2026-12-03"
evidence = ["ART-23", "base:8bbf935e36470c99c798952f545e0dc77a7ba63b"]
id = "DEC-25"
revised_at = "2026-12-03T05:37:38.333189391Z"
scope = ["game/jelly-softbody.js", "game/jelly-physics-lab.js", "game/jelly-animations.js", "game/jelly-model-studio.html", "tests/studio-physics.test.js"]
status = "accepted"
superseded_by = []
supersedes = ["DEC-24"]
title = "Finalized 34-key official soft-body physics & splatter settings and pop-only juice rule"

[author]
agent = "agent-15651"
person = "junovhs"
+++

# DEC-25: Finalized 34-key official soft-body physics & splatter settings and pop-only juice rule

## Context

After fixing splatter highlight orientation and adding the real-time Splatter Designer, the owner tuned all 34 ragdoll and splatter parameters in game/jelly-model-studio.html and specified that jellies should not bleed on regular hits—juice should only appear when popped.

## Decision

Update OFFICIAL_PHYSICS_PARAMS (18 keys) and DEFAULT_SPLAT_DESIGN_PARAMS (16 keys) to the owner's finalized 34-key JSON preset (including impulse: 4.25, lift: 5.25, jiggleDamping: 1.4, bounciness: 0.84, craterSize: 0.66, dropletCount: 58, burstSpread: 0.5, dropSize: 2.2, dropStretch: 0, centerPoolSize: 1.7, chunkCount: 0, splatMerge: 0.48, lightAngle: 88, lightElev: 58), and restrict liquid droplets/floor splatter to pop bursts only (no bleeding on single shots, floor bounces, or wall impacts).

## Why

Matches the owner's approved bouncy, crisp soft-body feel and bold, chunk-free glossy puddle aesthetic while keeping non-lethal hits clean and playful rather than bloody.

## Alternatives rejected

Keeping DEC-24 defaults or bleeding droplets/stains on every shot and floor/wall bounce — rejected by owner feedback.

## Consequences

Fresh studio loads, exported JSON, live pops, and simulated hit clips default to the 34-key preset; shooting a jelly leaves craters and bouncy motion with zero floor juice until the jelly pops; tests/studio-physics.test.js enforces exact parity and pop-only juice.
