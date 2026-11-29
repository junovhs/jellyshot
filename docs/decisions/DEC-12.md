+++
area = "render"
becomes = "history"
date = "2026-11-28"
evidence = ["DOCS-07", "base:fc6d0b373db465d63c3a482ec5bc515cb095ace7"]
id = "DEC-12"
revised_at = "2026-11-28T23:16:14.88385618Z"
scope = ["render/characters", "concepts/css-sprite.html"]
status = "superseded"
superseded_by = ["DEC-15"]
supersedes = ["DEC-06", "DEC-07"]
title = "Jellies are CSS rigs baked to relit sprite sheets with sockets and a tint mask"

[author]
agent = "shell"
person = "junovhs"
+++

# DEC-12: Jellies are CSS rigs baked to relit sprite sheets with sockets and a tint mask

## Context

DEC-06 rendered jellies as instanced 3D meshes and DEC-07 put 2D cut-out accessories on them. concepts/css-sprite.html (the bake studio POC) authors a jelly as a ~28-node CSS rig with material tokens, steps animation by a --phase value from 0 to 1, and bakes diffuse and tangent-space normal sprite sheets that a 2D shader relights live (coastal sun, sunset, neon, flashlight).

## Decision

Each jelly is authored once as a parametric CSS rig and baked offline (Playwright and headless Chromium, not foreignObject) into sprite sheets per behaviour: diffuse plus normal, later a material mask (gloss, subsurface, tint). The game relights them at runtime. One neutral body per archetype is tinted per character through the tint mask. Hats, eyewear and held props are separate baked sprites attached at socket points (hat, eyes, hands, ground pivot) recorded per frame. The look DEC-05 and DEC-08 locked (simple jelly, arm nubs, accessories and behaviours) is kept; only how it is drawn changes.

## Why

The person chose the css-sprite.html look: 'the jellies need to look so great.' Baked sprites keep that look cheap on a phone and fit the 2D map.

## Alternatives rejected

Instanced 3D meshes (DEC-06; rejected: the base game is 2D). Canvas-painted jellies as today (rejected: not the bar). Flat baked sprites without normals (kept as a fallback if lighting never varies).

## Consequences

Needs a production baker and an atlas manifest (rects, pivots, fps, sockets), plus a lighting shader in the game. Accessories become socketed sprites.
