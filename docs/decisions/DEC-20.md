+++
area = "render"
becomes = "history"
date = "2026-11-30"
evidence = ["ART-13", "base:da027a7b9a8da88c1034c8630d5be9c793131138"]
id = "DEC-20"
revised_at = "2026-11-30T04:02:10.770554784Z"
scope = ["concepts/island/jelly-world.js", "concepts/island/index.html", "concepts/island/entrance.html"]
status = "accepted"
superseded_by = []
supersedes = []
title = "The island draws set pieces, shadows and the jelly crowd in one depth-sorted WebGL pass; the set-piece designer stays DOM"

[author]
agent = "agent-1916503"
person = "junovhs"
+++

# DEC-20: The island draws set pieces, shadows and the jelly crowd in one depth-sorted WebGL pass; the set-piece designer stays DOM

## Context

Levels need 45-70 real characters plus a herd crowd at 60 fps on phones (DEC-10, DEC-17). One DOM element per jelly cannot carry that, and an instanced WebGL jelly batch can only sort behind the arch sign, in front of the pier and into bushes if the set pieces are in the same pass.

## Decision

On the island (the main level) the scene data from scenes/*.js is drawn in WebGL: set pieces as textured quads sorted with the instanced cel jellies by z = item.z ?? item.y, their drop shadows rebuilt from the same contact settings (angle, distance, spread, size, hardness, trim, fade) in one shadow buffer, syrup puddles under everything and repeated on the pier cut to its shape. The set-piece designer (entrance.html) keeps the DOM pieces and keeps saving the same scenes/*.js data. The DOM scene stays in index.html as the hidden fallback.

## Why

The person: 'sounds good. we want great performance on phones. but I also demand it looks great and smooth.' One sorted GL pass keeps the crowd to a handful of draw calls while every jelly still passes correctly behind and in front of each piece.

## Alternatives rejected

One DOM canvas per jelly copied from a shared GL canvas (rejected: per-jelly readback and DOM layout do not scale to a crowd). An occlusion pass that erases jellies under nearer DOM pieces (rejected: two sources of truth for piece shapes, and wrong at piece edges). Moving the designer to WebGL too (rejected: the person works pieces out by hand there; DOM editing is simpler and the data is shared anyway).

## Consequences

Island features that touch pieces (rustling bushes, pier syrup, piece shadows) live in jelly-world.js. Changing a piece in the designer shows on the island with no extra step. The island needs WebGL2.
