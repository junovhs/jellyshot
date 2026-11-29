+++
area = "design"
becomes = "history"
date = "2026-11-29"
evidence = ["DOCS-12", "base:03ba6b34126b392a5242c971237bf91d9d2743fb"]
id = "DEC-18"
revised_at = "2026-11-29T18:18:36.357212617Z"
scope = ["src/rules.ts", "design", "concepts/pop-demo.html"]
status = "accepted"
superseded_by = []
supersedes = ["DEC-14"]
title = "Kills take two shots: the first leaves a ragdoll body to hide, the second pops it into a fading puddle"

[author]
agent = "agent-907717"
person = "junovhs"
+++

# DEC-18: Kills take two shots: the first leaves a ragdoll body to hide, the second pops it into a fading puddle

## Context

DEC-14 made disposal jelly-native and rejected shooting bodies into cover or off ledges as the core. FEAT-27 then built the pop: a burst, splats and a puddle that stays. The person proposed a two-stage kill and said their word supersedes prior decisions.

## Decision

1. The first hit kills: the jelly goes limp as a ragdoll and stays whole. The player can move the limp body into cover (a bush, off a pier, behind or into props). A body hidden this way is the best outcome. A limp body left in the open is the most noticeable evidence, seen from far away. 2. A second hit on a limp body pops it into jelly (the FEAT-27 burst). The puddle disappears over about 15 to 20 seconds. It is less noticeable than a body: a witness has to get closer to notice it, but it still counts. 3. So the ladder is: hidden body (best), puddle (the penalty for not getting the body hidden), body in the open (worst). DEC-14's jelly-native disposal (water, grill, matching drink, sand, seagulls) stays available as more places to put a body or puddle.

## Why

The person wants the clean result to come from the first shot and hiding the body, with the second shot as a fallback that costs a little: 'you couldn't get them in one shot, well now there's a little bit of a penalty'.

## Alternatives rejected

DEC-14's one-shot pop with jelly-native disposal only (superseded: the person wants ragdoll bodies hidden in cover). Pushing bodies only through jelly physics and props, to stay away from Hitman Sniper (not chosen: the person's call stands).

## Consequences

Pops are no longer the first-shot result: FEAT-04 needs a limp/ragdoll state and a second-hit pop, and FEAT-06 needs separate notice ranges for bodies and puddles plus a 15 to 20 second puddle fade. FEAT-27's permanent puddle becomes a fading one. How a limp body is moved (first-shot impulse, nudge shots, or props) is still open. Keep avoiding Hitman's names, look, UI and specific level designs.
