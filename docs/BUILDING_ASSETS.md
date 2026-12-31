# Buildings of the new DOWNTOWN (in review, test page only)

`src/render/downtown/` holds the look; `src/preview/street/{block,quarter}.js`
put it in the test page. The game itself does not use it yet.

- **Never changed:** a building's place, width, depth, height, street sides,
  shop, collisions and when it breaks. All of these are read from the city.
- **One material, one picture.** `art.js` draws `atlas.webp` (colour; clear =
  the wall shows) and `atlas-l.webp` (light it gives, gloss, warmth);
  `road.js` draws `road.webp`. After changing a drawing run
  `CHROMIUM=/path/to/chromium node scripts/downtown-assets.mjs`.
- **Texture first.** Windows, doors, shop fronts, signs, paintings and wear are
  pictures. Only what changes the outline or throws a shadow is modelled:
  cornices, sills, awnings, balconies, stairs, roof plant (`parts.js`).
- **Only +z, +x and the roof are dressed:** the camera never turns. Walls hidden
  by a neighbour stay bare (`covered`).
- `ordinary.js` makes any building of the city list. `WEAR` holds the colour
  sets; the same building always wears the same.
- `records.js` is the corner shop made by hand; `ruin.js` its rooms, broken
  floors and rubble, made only when something breaks (cell by cell, by the
  game's own rules). The others fall the way the game already lets them fall,
  in their new walls.
- In the crossing (phone, whole-city stress run): 197 draw calls and 360,000
  triangles a frame on average, against 404 and 514,000 in the old look.
- Budget: under 1,900 triangles a building, 20,000 for the crossing's 19;
  all of them one draw call, road paint one more (`tests/downtown-kit.test.js`).
- Pictures in memory: about 35 MB, a quarter of that with LOW.

## Breaking (corner building first; the others after approval)

- `debris.js`: the shared pieces: a plate with a ragged edge and real
  thickness, an irregular lump, a slab of wall. `ruin.js` puts them together:
  walls 0.46 m, floors 0.4 m, plain storeys 1.45 m deep, heaps under 2.6 m.
  Another building only needs its own `wear` (colours, floor heights, signs).
- `block.js`: a part that breaks sinks behind its dust in 0.6 to 1 s while the
  heap rises. Drawing only: for the rules it is gone at once.
- `preview/street/fx.js`: solid faceted bunches of puffs like the game's own
  explosions, one mesh for dust, fire and smoke (fire cools into its smoke),
  no pictures and nothing see-through, so no sorting and little drawn twice.
  Pieces, puffs and sparks come from pools made once; `LIMITS` holds the most
  of each per option (LOW has a coarser puff and no dust shadow). The more is
  in the air, the less is added; puffs between the camera and the car, or the
  road ahead of it, stay small.
- `preview/street/show.js`: the steps for review (whole, struck, partly
  broken, fallen, what is left), by the game's own blows.
