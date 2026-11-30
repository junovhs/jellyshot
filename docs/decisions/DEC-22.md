+++
area = "render"
becomes = "history"
date = "2026-11-30"
evidence = ["FIX-05", "base:4a9f7f6177f77996d881633716d8d27c440d26b9"]
id = "DEC-22"
revised_at = "2026-11-30T04:55:39.11631465Z"
scope = ["concepts/jelly-ragdoll-cel.js", "concepts/jelly-bake-hit.html", "concepts/island/jelly-world.js"]
status = "accepted"
superseded_by = []
supersedes = []
title = "A shot takes a visible chunk out of the jelly's silhouette; shot reactions are recorded ragdoll clips; sprites never blend frames"

[author]
agent = "agent-1916503"
person = "junovhs"
+++

# DEC-22: A shot takes a visible chunk out of the jelly's silhouette; shot reactions are recorded ragdoll clips; sprites never blend frames

## Context

DEC-19 kept the ragdoll's smooth melon-baller dent; it runs along the bullet, into the screen, so from the perch the outline barely changed. The island's first baked knockdowns were a stretched pose and blended frames, which the person saw as double exposure and 'cheap stretching tricks'.

## Decision

1. Every shot also bites a deep bowl sideways out of the body, centred on its outline on the hit side, so the silhouette loses the chunk (T.BITE = 1, in the pop demo too). 2. In the game, a shot jelly plays a clip recorded from the soft-body ragdoll (jelly-bake-hit.html: hit spots x front/side/back, mirrored for the rest), stored as raw cel fields plus the crater so any colour plays it, while its path through the air is the live bank-shot arc. 3. A sprite shows exactly one baked cell per frame (nearest facing and frame): frames and facings are never cross-faded. 4. No stealth overlays (exposed rings, EXPOSED labels, dazed stars, syrup timers) unless the person asks for them.

## Why

The person: 'i wanted it to look like chunk was taken out you know like i wanted you to be able to change the silhouette'; 'just record them getting shot from like various parts ... theres probably only like 4-8 possible variations of chunks'; 'im sick of this double exposure thing'; 'i really dont ever want these exposed rings ever ... i certainly dont want the labels saying EXPOSED'.

## Alternatives rejected

Keep the smooth dent (rejected: the outline stays round). Bake flight paths per direction (rejected: the path is live; only the body's reaction is recorded). Blend neighbouring frames for smoothness (rejected: it ghosts; smoothness comes from live motion at full frame rate).

## Consequences

Re-bake with node scripts/bake-cel.mjs hit after any ragdoll change. A second hit restarts a clip from an unwounded body (the earlier crater is not carried over). Turning shows 32 discrete facings.
