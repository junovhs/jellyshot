+++
area = "platform"
becomes = "history"
date = "2026-11-28"
evidence = ["DOCS-07", "base:fc6d0b373db465d63c3a482ec5bc515cb095ace7"]
id = "DEC-11"
revised_at = "2026-11-28T23:16:14.820931727Z"
scope = ["src/", "platform"]
status = "accepted"
superseded_by = []
supersedes = ["DEC-01"]
title = "Jellyshot stays a TypeScript web game, shipped as an installable PWA; no native port now"

[author]
agent = "shell"
person = "junovhs"
+++

# DEC-11: Jellyshot stays a TypeScript web game, shipped as an installable PWA; no native port now

## Context

The main game is the classic 2D TypeScript game on Canvas 2D, reskinned to Palmetto Point (FEAT-19, FEAT-20). In parallel, css-bevy explored compiling HTML/CSS worlds into native Bevy (Rust). DEC-01 chose Three.js on WebGL2 for a 3D game that is no longer the base.

## Decision

The classic 2D TypeScript game is the base. It ships on the web as an installable PWA (FEAT-08). There is no port to Bevy or another native engine now; css-bevy stays an experiment that a later port could use. DEC-01's phone performance budget (60 fps on an iPhone) still holds; the renderer is whatever the 2D game needs, including WebGL for jelly lighting.

## Why

In the person's words: 'we build typescript SO FAST compared to rust... I am more interested in the game taking shape and looking great... maybe one day we can port it.'

## Alternatives rejected

Port the whole game to Bevy (rejected for now: months of work before the game looks better). Use css-bevy only as an art pipeline for the web game (not needed: the web game can compose images directly).

## Consequences

3D-only issues (FEAT-01 scaffold, FEAT-03 3D jellies, LVL-01 3D diorama) are superseded. The plan's 'in 3D' wording changes to the 2D map.
