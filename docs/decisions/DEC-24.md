+++
area = "render"
becomes = "history"
date = "2026-12-02"
evidence = ["ART-22", "base:efbb5680729d7e36c902590db675e4a6fbcd965a"]
id = "DEC-24"
revised_at = "2026-12-02T16:24:15.175010596Z"
scope = ["game/jelly-softbody.js", "game/jelly-physics-lab.js", "game/jelly-animations.js", "game/jelly-model-studio.html", "tests/studio-physics.test.js"]
status = "superseded"
superseded_by = ["DEC-25"]
supersedes = []
title = "Official soft-body gelatin physics and glossy liquid splat settings"

[author]
agent = "agent-15651"
person = "junovhs"
+++

# DEC-24: Official soft-body gelatin physics and glossy liquid splat settings

## Context

Owner tuned the volumetric soft-body gelatin physics and GPU metaball liquid splat lab in game/jelly-model-studio.html and submitted the exported 18-key JSON preset as the official project baseline.

## Decision

Lock OFFICIAL_PHYSICS_PARAMS in game/jelly-softbody.js (re-exported as DEFAULT_PHYSICS_PARAMS in game/jelly-physics-lab.js and consumed by game/jelly-animations.js and game/jelly-model-studio.html) to the exact 18 owner-tuned values (impulse: 7.5, lift: 1.75, spin: 16, firmness: 0.12, jiggleDamping: 0.2, bounciness: 0.42, friction: 0.65, craterSize: 0.52, timeScale: 1.05, cupDetach: false, backWall: false, dropletCount: 32, burstSpread: 0.8, splatThickness: 2, lipRim: 0.3, glossStrength: 1.2, innerGlow: 0.45, swellMs: 190).

## Why

Captures the owner's approved soft, lively gelatin motion (firmness: 0.12, jiggleDamping: 0.2, impulse: 7.5, lift: 1.75, spin: 16, cupDetach: false) and thicker, glossier, tighter liquid splats (splatThickness: 2, glossStrength: 1.2, lipRim: 0.3, innerGlow: 0.45, dropletCount: 32, burstSpread: 0.8, swellMs: 190) in one shared constant so the live lab, simulated hit clips, and future sprite bakes never drift apart.

## Alternatives rejected

Keeping the prototype FEAT-32 defaults or duplicating parameter literals across game/jelly-softbody.js, game/jelly-physics-lab.js, and game/jelly-animations.js — rejected because they drifted from owner-approved feel and caused silent mismatches between live ragdoll and deterministic hit clips.

## Consequences

Fresh studio loads, JSON preset exports, live soft-body ragdoll shots, and all 9 deterministic hit animations default to this official preset; tests/studio-physics.test.js guards against accidental drift.
