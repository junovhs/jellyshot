// The island's jellies live in jelly-world.js now: an instanced crowd of baked cel jellies (DEC-17 shared body,
// DEC-19 look) drawn in WebGL with the set pieces, and shot as in the pop demo. This keeps island.js's calls:
// settings are held until the world module has loaded, then passed straight through.
window.WALKERS = {
  pending: {},
  attach() {},
  set(o) { Object.assign(this.pending, o); window.WORLD?.set(o); },
  where: () => window.WORLD?.where(),
};
