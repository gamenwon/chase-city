# CHASE CITY — Map Design Standards

Permanent requirements for every CHASE CITY gameplay map (PORT CITY and all
future maps). TRAINING is a practice ground and is exempt. Each map adapts
these to its own theme: the same *kinds* of driving and destruction, not the
same assets and layouts.

## Driving

| Requirement | What it means in practice |
|---|---|
| Wide main roads | 12–18 m roads that carry police pursuits at speed (avenues, ring, waterfront road). |
| MINI CAR shortcuts | Gaps of about 1.9 m between buildings: the MINI (1.4 m) fits, every other car and every NPC is stopped (`minigap` colliders; never part of the road graph, so NPCs never plan through them). |
| Hills and slopes | Rolling or sloped streets (mounds, `game/jumps.js`); steep sides cannot be climbed. |
| Elevated / multi-level routes | At least one elevated road (`overpass`) or raised driving surface (decks, ramps) with two ways on and off. |
| Alternative routes | Every major area reachable by two or more routes; no long dead ends; turning space at every end. |
| Police barricades | The shared barricade / roadblock mechanics work on the map's straight streets. |
| NPC navigation | The road graph covers every drivable route, including slopes, elevated roads and raised areas; stuck recovery applies everywhere. |

## Destruction

| Tier | Examples (theme-dependent) |
|---|---|
| Small, frequent | Chairs, crates, signs, bins, barrels, small market props, lamps. |
| Medium | Tables, stalls, awnings, cargo stacks, railings, fences. |
| Large | Ordinary buildings (all of them destructible by repeated hard hits), warehouses, cabins, masts, elevated road supports, the map's landmark. |
| Explosive | Visually distinct explosive objects in groups that can chain (shared `game/blast.js`). |
| Landmark | At least one map-specific landmark that can be reached by car and destroyed (progressive damage, explosion, collapse) without blocking the way back. |

Rules: existing vehicle destruction power and damage rules apply unchanged;
large structures need repeated meaningful impacts; debris must never leave an
essential route permanently impassable.

## Identity and performance

- Its own look: terrain, road layout, landmarks, palette and building style
  distinct from the other maps; the shared low-poly style, vehicle scale and
  camera are kept.
- Mobile first: instanced / baked geometry, pooled debris and particles,
  simple box colliders, bounded draw calls; destruction variety is not cut to
  save objects.
- Map data stays in the map's generator (`src/world/<map>.js`); shared systems
  get only optional hooks that leave other maps unchanged.

## Checklist for a new map

- [ ] Wide pursuit roads, MINI shortcuts (and larger cars blocked), slopes, an elevated route
- [ ] Two or more routes between major areas; no long dead ends
- [ ] Barricades work; police reach every level
- [ ] Small / medium / large / explosive destruction, with chains
- [ ] A drivable, destructible landmark; routes stay open after destruction
- [ ] Map-unique palette, buildings and landmarks
- [ ] Mobile performance checked (draw calls, triangles, FPS)
