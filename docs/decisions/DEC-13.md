+++
area = "art"
becomes = "history"
date = "2026-11-28"
evidence = ["DOCS-07", "base:fc6d0b373db465d63c3a482ec5bc515cb095ace7"]
id = "DEC-13"
revised_at = "2026-11-28T23:16:14.943791954Z"
scope = ["world", "art"]
status = "accepted"
superseded_by = []
supersedes = []
title = "The world is generated image layers, composed and animated in code and CSS"

[author]
agent = "shell"
person = "junovhs"
+++

# DEC-13: The world is generated image layers, composed and animated in code and CSS

## Context

The beach map is currently painted in code. The person generates island art in layers: sand and water base, palms and foliage, set pieces (Spring Break stage, BBQ tent, ice cream truck, margaritas and sno-cone stands, A Boom shack, Sky Drop, fountain, waterfall, pier, entrance arch); docs/reference/palmetto-point-scene.png is a composed reference.

## Decision

World art is generated individual images (transparent cut-outs at one camera angle and one light direction). The game places, stacks and animates them, and CSS-style effects (shadows, glows, tints, sway, bob, water shimmer) glue them together. Code-painted art is a stand-in until a generated asset replaces it.

## Why

The person: 'largely use generated individual assets we string together.'

## Alternatives rejected

Pure CSS-authored art (rejected as the production path: it is slower and lossy to compile; the CSS island study stays a reference in css-bevy). Code-painted art (kept only as stand-ins).

## Consequences

Generated sheets must be cut into transparent PNGs, kept to one camera angle and light, and generated at display size or larger.
