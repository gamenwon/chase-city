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
