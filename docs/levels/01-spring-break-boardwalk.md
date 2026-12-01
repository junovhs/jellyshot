# Level 1: Spring Break boardwalk

Status: **design brief, locked direction** (DEC-09, DEC-10). Names are working names; the person can rename anyone. This level is the vertical slice: everything here is built to final quality, and its archetypes become the library for levels 2 to 20.

**Implementation note:** This is a level-design brief, not an inventory of implemented systems. Follow the [canonical rendering specification](../../CANONICAL-RENDERING-DIRECTION.md) for current art, camera, accessory and runtime decisions; old task IDs and boardwalk descriptions are planning history.

**Canonical map:** [docs/reference/palmetto-point-canonical.webp](../reference/palmetto-point-canonical.webp) is the canonical look and layout of Palmetto Point (see docs/reference/README.md). Where this brief's older boardwalk layout disagrees with it, the image wins.

## The job

**Gig card:** *Removal × 3. Palmetto Point boardwalk, Spring Break weekend. Surge pricing ×2.4. Customer note: "These three ruined my retirement. make it look like an accident pls 🙏"*

**The client:** Doris Pembrook, a retiree who put her condo savings into a crypto coin, $JIGGLE, that went to zero by lunchtime. She's on the beach all day, so popping her is possible, and the app will have notes about it.

**The targets:**

| Target | Who they are | Look (reads at full zoom-out) | Bad deeds you can catch them in |
| --- | --- | --- | --- |
| **Brayden "Moonboy" Kessler** | Crypto bro launching $JIGGLE on the pier. | Lemon yellow. Backwards cap, gold chain, aviators, phone always out. | Sells $JIGGLE to retirees. Pours his energy drink on the kids' sandcastle. Laughs at Doris when the coin crashes. |
| **Skylar Lux** | Influencer running fake giveaways. | Pink. Floppy sun hat, cat-eye sunglasses, selfie stick. | Shoves a kid out of her shot. Fakes drowning for content (the lifeguards all run). Steals Kazoo Kevin's tip jar "for a prank". |
| **"Big" Rick Gillis** | Owner of the Grand Flamingo Resort. Rigs the volleyball final, keeps a gator in the resort pool, is evicting the bait shop. | Big, orange. Captain's hat, cigar (3D), Hawaiian shirt paint. | Collects "fees" from the vendors. Bribes the volleyball ref. Tears up the bait shop's lease in front of Lorna. |

All three end the day on Rick's yacht, the *Moonshot*, which leaves at the fireworks. If it sails with a target aboard, that target escapes.

## The space

**The perch (DEC-16):** you're in the basket of a hot air balloon on a sightseeing shore excursion, hanging high off the south shore where the pier points, looking down over the whole island. Our jelly paid for the ride and brought his little toy along. The balloon operator rides in the basket with you. The ride lasts the length of the level; when the balloon comes down, the job is over. The basket bobs gently, which is the scope sway.

*The zones below come from the earlier boardwalk layout. The canonical map (docs/reference/palmetto-point-canonical.webp) wins where they differ.* Five zones, left to right roughly as the scope sees them:

1. **The resort pool deck** (west). The Grand Flamingo Resort: a big pool with Mr. Chompers the gator in a "decorative" lagoon beside it, a tiki bar, a DJ booth, foam cannons, a gate with bouncers.
2. **The boardwalk strip** (across the middle, nearest the balloon). Margarita stand, hot dog cart, airbrush T-shirt shack, arcade with a claw machine, Gator Gus's mini-golf, a souvenir shop, a living statue, and the "WELCOME SPRING BREAKERS" banner hanging over the boardwalk exit by two chains.
3. **The beach** (the centre, the biggest zone). The volleyball court, two lifeguard towers, sunbathers under umbrellas, the sandcastle, coconut palms, the ice cream cart.
4. **The pier** (east). $JIGGLE's launch booth, a giant inflatable crab ("Shelly") tethered above it, the bait shop, fishing spots, a bench where the one-man band plays.
5. **The water and marina** (the far edge). Jet-ski rental dock, the parasail boat, the *Moonshot* yacht, the fireworks barge, and one lost kayaker.

**Sightlines:** from the balloon you see most of the island from above. The pool deck is partly behind the resort's palms. The yacht is far, so shots there need patience and zoom. The pier booth sits under the inflatable crab.

## The timeline (about 8 minutes)

| Time | Phase | What happens | Targets |
| --- | --- | --- | --- |
| 0:00 | **Morning setup** | Vendors open, lifeguards climb their towers, the bait shop gets its eviction notice. | Brayden sets up his booth. Skylar shoots morning content on the beach. Rick walks the boardwalk collecting "fees". |
| 1:30 | **The $JIGGLE launch** | Brayden's pitch to a crowd of retirees on the pier, under the inflatable crab. | Brayden on stage. Skylar films. Rick watches from the bait shop and tears up Lorna's lease. |
| 3:00 | **The volleyball final** | Team Thunderthighs vs Team Sandy Cheeks. Ref Dennis takes Rick's bribe at half-time. | Rick bribes the ref and cheers. Skylar films courtside. Brayden bets on his phone, then pours his drink on the sandcastle. |
| 4:30 | **The foam party** | DJ Turbo Splash starts the foam cannons on the pool deck. **The twist: anything popped in the foam is hidden.** | Rick hosts. Skylar dances for content. Brayden takes a jet ski out. |
| 5:45 | **The parasail giveaway** | Skylar's stunt: she parasails over the beach "giving away" a car that doesn't exist. She fakes drowning at the end, and every lifeguard runs. | Skylar in the air. Brayden checks $JIGGLE, which crashes; he laughs at Doris. Rick counts money on the yacht. |
| 6:45 | **Sunset yacht party** | All three board the *Moonshot*. The champagne tower goes up on deck. | All three on the yacht. |
| 7:30 | **Fireworks** | The barge fires. The *Moonshot* raises anchor and sails; anyone aboard escapes. Everyone else heads for the boardwalk exit under the banner. | Leaving. |

If suspicion maxes out (lockdown), the targets abandon the schedule and run for the yacht early, and the whole beach turns to stare up at the balloon.

## The guards: lifeguards

This level's guard type is the **lifeguard**, plus a few others.

- **Three lifeguards** (two towers and one at the pool). Each sweeps a vision cone with binoculars. **Anything that happens in the water is seen**, almost at once, inside their cone: the opposite of the 2D game's ponds, which hid pops. The water is watched; the foam isn't.
- **The whistle.** A lifeguard who sees something blows the whistle, and every crowd jelly nearby turns to look where they're looking. Then they run to the spot.
- **Their weakness:** they always respond to someone drowning. Skylar's fake drowning at 5:45 pulls all of them off their towers. That's a window.
- **The beach patrol** (one officer on an ATV) loops the sand and investigates puddles and screams.
- **The resort bouncers** (two) guard the pool gate. They watch the deck but can't see through the foam.
- **Brayden's bodyguard** follows him. If a shot misses near Brayden, he bundles Brayden toward the yacht early.

## The twist

**The foam party hides pops.** From 4:30, the pool deck fills with foam. A jelly popped in the foam is a puddle nobody can see, until the foam drains at the parasail phase and the eyes are found blinking in a puddle on the deck.

## Accidents and opportunities

| Opportunity | The setup | The shot | What happens |
| --- | --- | --- | --- |
| **Shelly the inflatable crab** | Tethered over the $JIGGLE booth on the pier. | The tether, during the launch. | Shelly drops and flattens the booth and whoever's at it. |
| **The parasail line** | Skylar's stunt. | The tow line, mid-flight. | She sails off over the horizon. Gone. |
| **Mr. Chompers' gate** | The gator lagoon beside the pool has one latch. | The latch, when a target is at the pool edge. | Lunch. |
| **The margarita blender** | Rosa's blender has never been right. | The blender. | It overloads and blasts brain-freeze slush; whoever's at the stand is frozen solid. |
| **The volleyball net pole** | Spring-loaded and badly anchored. | The pole's cable, at the final. | The pole whips and launches whoever's beside it, usually the ref or the target taking a photo. |
| **Lifeguard tower leg** | One tower leans. | The leg, when someone's underneath. | The tower topples. |
| **The jet ski throttle** | Brayden's rental. | The throttle, while he rides. | Runaway jet ski, straight into the dock. |
| **Hot dog cart propane** | Hal's cart. | The tank. | A very loud hot dog. Not quiet. |
| **The welcome banner** | Hanging over the boardwalk exit by two chains. | Both chains, at the end of the day. | Flattens whoever's leaving. |
| **Coconut palms** | Coconuts above the volleyball sidelines and the sandcastle. | A coconut. | Bonk. |
| **Seagull swarm** | Seagulls want fries. | A bag of fries in someone's hand. | Fries everywhere; the gulls swarm whoever's covered, chasing them into the water (where the lifeguards see everything). |
| **Foam cannon overload** | The DJ's foam cannons. | A cannon's pressure valve. | A foam wave that sweeps whoever's on the pool edge into the gator lagoon. |
| **The champagne tower** | On the *Moonshot*'s deck at sunset. | The base glass. | It collapses; the targets slip, and the deck rail is low. |
| **The anchor winch** | On the *Moonshot*. | The winch brake, as they raise anchor. | The yacht lurches, and anyone at the rail goes overboard. |
| **The fireworks barge** | Loaded for 7:30. | A crate, early. | Fireworks go off sideways, across the marina. Very loud. Very funny. |

## The cast (62 real characters)

Archetypes are from the library (see below); several are new for this level. Colour is the body colour; sizes vary by archetype (kids half-size, bouncers big).

### Targets, client and guards (11)

| Name | Archetype | Zone | Daily loop | Quirk and links |
| --- | --- | --- | --- | --- |
| Brayden "Moonboy" Kessler | target (crypto bro) | pier → beach → water → yacht | See targets and timeline. | Talks only in hype. Hype man: Jaxon. Bodyguard: Tank. |
| Skylar Lux | target (influencer) | beach → pool → air → yacht | See targets and timeline. | Narrates her own life to camera. Assistant: Madison. |
| "Big" Rick Gillis | target (resort owner) | boardwalk → pier → beach → pool → yacht | See targets and timeline. | Calls everyone "chief". Owns Mr. Chompers. Feud: Lorna, Felicia. |
| Doris Pembrook | client (retiree) | pier → beach | At the launch, then a beach chair, then she watches the fireworks. | Knits furiously when angry. Pop her and the app asks who's paying now. |
| Chip | lifeguard | beach tower A | Scans, whistles, runs, climbs back up. | Flexes between scans. Crush: Marisol. |
| Marisol | lifeguard | beach tower B | Scans, whistles, runs, climbs back up. | The only competent jelly on the beach. |
| Trent | lifeguard | pool deck | Watches the pool, ignores the gator. | Afraid of Mr. Chompers; never looks at the lagoon. |
| Officer Gary Plunk | beach patrol | the sand, on an ATV | Loops the beach, investigates puddles and screams. | Writes everyone a ticket, including seagulls. |
| Big Moe | bouncer | pool gate | Checks everyone at the gate. | Lets anyone in who compliments his hat. |
| Little Moe | bouncer | pool gate | Same as Big Moe. | Big Moe's even bigger brother. |
| Tank | bodyguard | follows Brayden | Shadows Brayden, scans the crowd. | Secretly owns more $JIGGLE than anyone; panics when it crashes. |

### The pier (8)

| Name | Archetype | Daily loop | Quirk and links |
| --- | --- | --- | --- |
| Earl Bassmeyer | fisher | Fishes off the pier end all day. | Waiting thirty years for a big one. Feud with the seagulls. |
| Lorna | vendor (bait shop) | Runs the bait shop; storms out after the eviction; drinks at the margarita stand. | Rick is evicting her. Side-job client in a later contract. |
| Chet | mascot handler | Holds Shelly's tether; naps against the railing. | Falls asleep the moment anyone stops talking. |
| Walt Hutchins | retiree | Launch crowd, then the bench, then the fireworks. | Married to Bev for 52 years; they argue about everything. |
| Bev Hutchins | retiree | With Walt. | Bought $JIGGLE behind Walt's back. |
| Sal Trombetta | retiree | Launch crowd, then fishes with Earl. | His hearing aid squeals whenever someone yells. |
| Kazoo Kevin | street performer | One-man band on the pier bench; moves to the boardwalk after Skylar steals his tip jar. | Plays one song. Only one. |
| Jaxon | hype man | Films Brayden all day. | Laughs at everything Brayden says, a beat too late. |

### The boardwalk (12)

| Name | Archetype | Daily loop | Quirk and links |
| --- | --- | --- | --- |
| Rosa | vendor (margaritas) | Runs the margarita stand. | Her blender is cursed and she knows it. |
| Hot Dog Hal | vendor (hot dog cart) | Runs the cart. | Talks to his hot dogs by name. |
| Vinnie Spray | vendor (airbrush shirts) | Airbrushes T-shirts. | Spells every name wrong, confidently. |
| Tyler | arcade kid (teen) | Plays the claw machine all day. | Has never won. Will never win. |
| Gator Gus | vendor (mini-golf) | Runs the mini-golf. | His dentures fall out when he laughs. Hates Mr. Chompers' "fake" fame. |
| Pam | vendor (souvenirs) | Sells shark-tooth necklaces. | Every tooth is a painted pebble. |
| Silver Steve | living statue | Stands perfectly still on the boardwalk. | Never moves. Challenge: make him flinch. |
| Craig Feldman | tourist parent | Leads the family looking for "the real beach". | Sunburnt in the shape of his map. Married to Linda. |
| Linda Feldman | tourist parent | Follows Craig, then gives up and sunbathes. | Has had enough of Craig's map. |
| Mason Feldman | kid | Follows his parents, begs for a hot dog. | Wants a hot dog more than anything. |
| Ava Feldman | kid | Follows her parents, joins the sandcastle. | Collects "shark teeth" from Pam. |
| Kayden | teen | Tries to sneak into the pool party all day. | Gets turned away by the Moes every time. |

### The beach (17)

| Name | Archetype | Daily loop | Quirk and links |
| --- | --- | --- | --- |
| Brock | volleyball player (gym bro) | Warms up, plays the final, celebrates. | Team Thunderthighs. Flexes after every point, won or lost. |
| Duke | volleyball player (gym bro) | With Brock. | Team Thunderthighs. Only says "BRO". |
| Jess | volleyball player | Warms up, plays the final. | Team Sandy Cheeks. Actually good. |
| Bree | volleyball player | With Jess. | Team Sandy Cheeks. Trash talks the gulls. |
| Ref Dennis | referee | Referees the final; takes Rick's bribe at half-time. | Whistle duel with the lifeguards. |
| Glenda | sunbather | Basts in oil all day. | Never turns over. Turns lobster red by sunset (paint). |
| Ronnie Fitch | conspiracy guy | Sweeps the sand with a metal detector. | Finds a "government chip" (a bottle cap) and tells everyone. |
| Lily | kid | Builds an epic sandcastle. | The sandcastle is a scale replica of the Grand Flamingo. |
| Ollie | kid | Builds the sandcastle with Lily. | Pokes every puddle with a stick. |
| Marcus | parent (asleep) | Naps under an umbrella next to the sandcastle. | Lily and Ollie's dad. Wakes only for fireworks. |
| Devin | couple (first date) | Walks the beach with Priya, shows off. | Keeps trying to impress her. It never works. |
| Priya | couple (first date) | Walks with Devin. | Is more interested in the volleyball. |
| Tony | couple (fighting) | Breaks up with Gina, gets back together, repeat. | Six times today and counting. |
| Gina | couple (fighting) | With Tony, then not, then with him again. | Throws his hat in the sea each time. |
| Uncle Rudy | drunk uncle | Sleeps in a beach chair in a soda-can hat. | Wakes up only to yell "FIREWORKS!" |
| Kai | surfer | Waits on his board for a wave. | There are no waves. There have never been waves. |
| Frosty Frank | vendor (ice cream cart) | Pushes the ice cream cart up and down the beach. | His cart jingle is the same notes as Kazoo Kevin's song. They hate each other. |

### The pool deck (8)

| Name | Archetype | Daily loop | Quirk and links |
| --- | --- | --- | --- |
| DJ Turbo Splash | DJ | Spins all day; runs the foam party. | Airhorn on every beat. |
| Tiki Tom | bartender | Runs the tiki bar. | Garnishes everything with a tiny umbrella, including people. |
| Floatie Phil | pool float guy | Floats on an inflatable in the pool. | Has been floating for three days. |
| Madison | influencer's assistant | Holds Skylar's ring light, copies her every move. | Underpaid. Secretly the client of a later contract. |
| Brody | spring breaker | Chants, dances, chugs soda. | Starts every chant. Herd leader for the crowd. |
| Zack | spring breaker | With Brody. | Finishes every chant wrong. |
| Felicia | resort manager | Runs around fixing Rick's messes. | Hates Rick. Side-job client: Rick, by gator. |
| Benny | waiter | Carries a tray of drinks around the deck. | Everyone takes his drinks; he never delivers one. |

### The water and marina (6)

| Name | Archetype | Daily loop | Quirk and links |
| --- | --- | --- | --- |
| Darnell | vendor (jet-ski rental) | Rents jet skis from the dock. | Reads every customer the full safety speech. |
| Captain Lou | boat operator | Runs the parasail boat. | Wears three captain's hats, stacked. |
| Pierre | yacht steward | Serves on the *Moonshot*. | Snooty to everyone, including Rick. |
| Ziggy | deckhand | Works the *Moonshot*'s anchor and lines. | Seasick. On a yacht. |
| Sparky | fireworks tech | Preps the barge all day. | Lights his cigar near the fireworks, often. |
| Stan | lost kayaker | Paddles in circles all day. | Has been lost since Tuesday. |

### Critters (not cast, but they act)

- **Seagulls** (a flock): steal food from hands, swarm anything covered in fries, steal hats from puddles.
- **Mr. Chompers** (the gator): lounges in the lagoon, eats whatever falls in.
- **A crab:** walks across the boardwalk at the worst possible moments, and pinches.

### The crowd

About 150 to 250 background jellies, by zone: beachgoers under umbrellas, spring breakers on the pool deck, tourists on the boardwalk, retirees on the pier. They copy what's near them (Brody's chants spread across the deck; a whistle turns every head). The final number comes from PERF-01.

## What this level needs built

### Archetypes (behaviour loops)

Vendor (stall or cart), lifeguard, beach patrol, bouncer, bodyguard, DJ, bartender, waiter, influencer, influencer's assistant, crypto bro, hype man, resort owner, retiree, tourist parent, kid, teen, couple on a date, fighting couple, sunbather, volleyball player, referee, fisher, metal detectorist (conspiracy), street performer, living statue, mascot handler, surfer, drunk uncle, sleeping parent, pool floater, spring breaker, boat operator, yacht crew, fireworks tech, lost kayaker. Plus critters: seagull, gator, crab.

Shared behaviours they're made of: walk a route, idle, dance, cheer, chant, sell, carry, eat, drink, film or take selfies, fish, sunbathe, sleep, swim and float, ride (jet ski, ATV, parasail, kayak), play volleyball, scan (guards), whistle, point and snitch, panic, run, flee, mourn, poke a puddle, steal a hat.

### Outfit kit (built because someone here needs it)

- **Headwear (use miniature crown-mounted geometry by default):** backwards cap (Brayden, Brody), floppy sun hat (Skylar), captain's hat (Rick; Captain Lou wears three), bucket hat (the protagonist, tourists), visor (Glenda, retirees), wide lifeguard straw hat (lifeguards), soda-can hat (Uncle Rudy), paper hot dog hat (Hal), bandana (Kai), swim cap (Phil), bouncer's beanie (the Moes), ref's cap (Dennis).
- **Accessory candidates (choose source method per the canonical specification):** aviators, cat-eye sunglasses, sport wraparounds, gold chain, whistle on a lanyard, phone, selfie stick, ring light, clipboard (Felicia), drink cup with a straw, coconut drink, hot dog, ice cream, bag of fries, shark-tooth necklace, dentures (Gus), hearing aid (Sal), metal detector, fishing rod, tip jar, ticket book (Plunk), money stack (Rick).
- **Additional prop candidates:** the cigar (Rick, Sparky), arm floaties (on the arm stubs), surfboard, pool float, volleyball, kayak paddle, champagne glass.
- **Paints:** Hawaiian shirt (Rick and tourists), sunburn and tan lines, zinc on the nose (lifeguards), lobster red (Glenda by sunset), board shorts, a tattoo or two (Sparky, Duke), a referee stripe (Dennis).

### Level systems

- The lifeguard guard type (vision cones with binoculars, the water rule, whistle, the drowning response).
- The foam concealment twist.
- Water: floating, swimming, the lifeguard rule, things that fall in.
- Vehicles: jet ski, ATV, parasail, kayak, yacht.
- Critters: seagulls, gator, crab.
- The gig app presentation: the job card, notifications as the handler, the rating as the score.

## Build order (the plan "Level 1: Spring Break boardwalk, playable")

1. **See it:** LVL-01, the boardwalk concept diorama, so the person approves the coastal look and the sightlines before anything is built on it. ART-01, the outfit kit, can run alongside it.
2. **Foundations, in parallel:** the canonical island scaffold, ARCH-02 (cast as data and the archetype library), FEAT-02 (Jelly Time gestures), PERF-01 (the budget, which also sets the crowd size).
3. **The sim:** ARCH-01 (headless sim running level 1), then CONT-01 (all 62 characters as data).
4. **Bring it to life:** FEAT-03 (sim-driven jellies), FEAT-13 (herd crowd), FEAT-15 (water, vehicles, critters).
5. **The game:** FEAT-04 (shooting and the pop), FEAT-05 (Shelly the crab), FEAT-06 (witnesses, suspicion, foam), FEAT-14 (lifeguards and the other guards), FEAT-07 (the gig app and rating).
6. **Fill it out and ship it:** FEAT-16 (the remaining accidents), FEAT-08 (the installable app shell).

## Contracts and challenges (first ideas)

- **Main contract:** all three targets, for Doris.
- **Felicia's side job:** Rick only, and it has to be Mr. Chompers.
- **Lorna's side job:** Rick, while he's tearing up her lease.
- **Madison's side job:** Skylar, on camera, in the act.
- **Challenges:** catch each target red-handed; make Silver Steve flinch; pop someone in the foam unseen; win the claw machine for Tyler (shoot the claw); flatten the $JIGGLE booth with nobody but Brayden under it; drop the banner on the exit with all three targets under it; finish without a single lifeguard whistle.

## Open questions

1. Can jellies swim? If not, water is lethal, and the lifeguards become the main rescue-versus-kill tension.
2. Run length: 8 minutes, or longer for a big level?
3. Do targets escaping by yacht fail the contract, or leave a harder second chance at sea?
