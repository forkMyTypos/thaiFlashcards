/* Flash the Cat - the world's art: floors, the shared prop library, prop layouts.
 *
 *   FlashWorld.preload(scene, artPath)          queue the tile and prop sheets
 *   FlashWorld.ready(scene)                     after loading: read the prop library from the sheets
 *   FlashWorld.has(locId)                       true if that location has real art
 *   FlashWorld.build(scene, locId, W, H, seed)  -> { floorKey, props, lights, obstacles }
 *
 * The prop library is shared by every location: each prop sheet (props_<name>.png/.json, made by
 * assets\wip-temple\tools\export.py) adds its props to one list, by id. A location only says which
 * props it uses, how often (w), and where they may stand (at: edge, middle or any). So a lotus pot
 * drawn for the temple can turn up in the jungle just by naming it there.
 *
 * Everything is seeded: the same location, width and seed always give the same floor and props.
 */
(function () {
  "use strict";

  // ---------------------------------------------------------------- the sheets
  // floor sets (32 x 32 grid). The five after the temple came on 29 Nov (wip-route tiles_more.py)
  const TILESETS = ["tiles_temple", "tiles_night_market", "tiles_beach", "tiles_jungle", "tiles_rooftops", "tiles_backstreets"];
  const PROP_SHEETS = ["props_temple", "props_more"];   // every sheet's props go into the one library (props_more: 29 Nov, the other places)
  // 🍂 bits (30 Nov): hundreds of little floor details per place (bits.png, made by assets\wip-basic\tools\bits.py).
  // Painted into the floor once when a place loads, so they cost nothing while the game runs.
  // A location row's art.bits = pixels of floor per bit (default BITS_EVERY; 0 = none).
  const BITS_SHEET = "bits", BITS_EVERY = 4500;

  // What the sheets can't say about a prop. canopy: the rows above `split` are a top layer that
  // draws over everyone (and fades when Flash is under it). light: a glow where the flame is.
  const PROP_EXTRA = {
    banyan: { canopy: true },
    frangipani: { canopy: true },
    torch: { light: { dx: 0, dy: -64, r: 150, c: 0xff8c32, k: 0.55 } },
    palm: { canopy: true }, wild_banana: { canopy: true }, bamboo: { canopy: true }, market_parasol: { canopy: true }, beach_parasol: { canopy: true },
    lantern_pole: { light: { dx: 0, dy: -70, r: 130, c: 0xff6a3a, k: 0.5 } },
    neon_sign: { light: { dx: 0, dy: -30, r: 140, c: 0xff5aa8, k: 0.45 } },
    flash_n_dash: { light: { dx: 0, dy: -50, r: 150, c: 0xffe85a, k: 0.5 } },
    market_stall: { light: { dx: 0, dy: -40, r: 110, c: 0xffd27a, k: 0.35 } },
  };

  // ---------------------------------------------------------------- locations
  // floor: which tileset. props: { id, w (weight), at: "edge" | "middle" | "any", min, max }.
  // middle: how many props stand out in the arena (the rest line the edges). Props never stand
  // within `clear` of Flash's home in the middle.
  // Locations not listed here keep their old drawn floor until they get tiles.
  const LOCATION_ART = {
    temple: {
      floor: "tiles_temple",
      middle: 5, clear: 210,
      props: [
        { id: "torch", w: 3, at: "edge", min: 4, max: 6 },
        { id: "pillar_broken", w: 3, at: "edge" },
        { id: "pillar_short", w: 3, at: "any" },
        { id: "pillar_stump", w: 2, at: "any" },
        { id: "wall_ruin", w: 2, at: "edge", max: 3 },
        { id: "banyan", w: 1.5, at: "edge", max: 2 },
        { id: "frangipani", w: 1.5, at: "edge", max: 2 },
        { id: "pillar_fallen", w: 2, at: "middle", max: 2 },
        { id: "bell", w: 1.5, at: "middle", max: 1 },
        { id: "chofa_broken", w: 1, at: "middle", max: 1 },
        { id: "lotus_pot", w: 2, at: "any", max: 4 },
        { id: "rubble", w: 3, at: "any" },
        { id: "roof_tiles", w: 2, at: "any" },
      ],
    },
    // 29 Nov: the other places, each with props of its own (props_more.png) plus a few shared ones.
    // Gamebase rows win (useRows).
    night_market: {"floor": "tiles_night_market", "middle": 4, "clear": 210, "props": [{"id": "market_stall", "w": 3, "at": "edge", "max": 5}, {"id": "lantern_pole", "w": 3, "at": "edge", "min": 3, "max": 6}, {"id": "market_parasol", "w": 2, "at": "any", "max": 3}, {"id": "stool_stack", "w": 2, "at": "any", "max": 4}, {"id": "fruit_crates", "w": 2, "at": "any", "max": 4}, {"id": "trash_bin", "w": 1.5, "at": "edge", "max": 3}, {"id": "trash_bags", "w": 1, "at": "any", "max": 3}]},
    beach: {"floor": "tiles_beach", "middle": 3, "clear": 220, "props": [{"id": "palm", "w": 3, "at": "edge", "max": 5}, {"id": "beach_parasol", "w": 2, "at": "any", "max": 3}, {"id": "deck_chair", "w": 2, "at": "any", "max": 3}, {"id": "rock_beach", "w": 2, "at": "any"}, {"id": "sandcastle", "w": 1.5, "at": "middle", "max": 2}, {"id": "longtail_boat", "w": 1, "at": "edge", "max": 1}, {"id": "coconut_pile", "w": 1.5, "at": "any", "max": 3}, {"id": "torch", "w": 1.5, "at": "edge", "min": 2, "max": 4}]},
    jungle: {"floor": "tiles_jungle", "middle": 5, "clear": 210, "props": [{"id": "wild_banana", "w": 3, "at": "edge", "max": 4}, {"id": "bamboo", "w": 2.5, "at": "edge", "max": 4}, {"id": "banyan", "w": 1.5, "at": "edge", "max": 2}, {"id": "fern", "w": 3, "at": "any"}, {"id": "boulder", "w": 2, "at": "any", "max": 4}, {"id": "stump", "w": 2, "at": "any", "max": 4}, {"id": "vine_log", "w": 1.5, "at": "middle", "max": 2}, {"id": "pillar_fallen", "w": 1, "at": "middle", "max": 1}, {"id": "torch", "w": 1, "at": "edge", "min": 2, "max": 3}]},
    rooftops: {"floor": "tiles_rooftops", "middle": 4, "clear": 210, "props": [{"id": "ac_unit", "w": 3, "at": "any", "max": 6}, {"id": "water_tank", "w": 2, "at": "edge", "max": 3}, {"id": "antenna", "w": 2, "at": "edge", "max": 3}, {"id": "neon_sign", "w": 2, "at": "edge", "min": 2, "max": 4}, {"id": "vent_pipe", "w": 2.5, "at": "any", "max": 5}, {"id": "satellite_dish", "w": 1.5, "at": "any", "max": 3}, {"id": "trash_bags", "w": 1, "at": "any", "max": 2}]},
    backstreets: {"floor": "tiles_backstreets", "middle": 4, "clear": 210, "props": [{"id": "power_pole", "w": 3, "at": "edge", "min": 2, "max": 5}, {"id": "flash_n_dash", "w": 1.5, "at": "edge", "min": 1, "max": 1}, {"id": "parked_moto", "w": 2.5, "at": "any", "max": 4}, {"id": "plastic_chairs", "w": 2, "at": "any", "max": 3}, {"id": "market_stall", "w": 1.5, "at": "edge", "max": 2}, {"id": "trash_bags", "w": 2, "at": "any", "max": 4}, {"id": "lotus_pot", "w": 2, "at": "any", "max": 4}, {"id": "lantern_pole", "w": 1, "at": "edge", "max": 2}]},
  };

  // ---------------------------------------------------------------- seeded numbers
  function rng(seed) {                         // mulberry32
    let a = seed >>> 0;
    const R = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    R.int = (a0, b0) => a0 + Math.floor(R() * (b0 - a0 + 1));
    R.pick = arr => arr[Math.floor(R() * arr.length)];
    R.weighted = (items, wOf) => { let tot = 0; for (const it of items) tot += wOf(it); let r = R() * tot; for (const it of items) { r -= wOf(it); if (r <= 0) return it; } return items[items.length - 1]; };
    return R;
  }
  const hashStr = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const hash01 = (x, y, seed, k = 0) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2246822519) + Math.imul(k, 3266489917); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  // ---------------------------------------------------------------- loading
  let PROPS = {};               // id -> { sheet, frames:[name], fps, size, feet, kind, split, shadow, foot, canopy, light }
  let TILES = {};               // tileset key -> meta.sprites
  let BITS = {};                // place -> [frame names in bits.png]
  let loaded = false;

  function preload(scene, artPath) {
    for (const k of TILESETS.concat(PROP_SHEETS, [BITS_SHEET])) scene.load.atlas("fw-" + k, artPath + k + ".png", artPath + k + ".json");
  }
  function ready(scene) {
    PROPS = {}; TILES = {}; BITS = {};
    if (scene.textures.exists("fw-" + BITS_SHEET)) {
      const t = scene.textures.get("fw-" + BITS_SHEET); t.setFilter(Phaser.Textures.FilterMode.NEAREST);
      const m = t.customData && t.customData.meta;
      if (m && m.places) BITS = m.places;
    }
    for (const k of TILESETS) {
      if (!scene.textures.exists("fw-" + k)) continue;
      const t = scene.textures.get("fw-" + k); t.setFilter(Phaser.Textures.FilterMode.NEAREST);
      const m = t.customData && t.customData.meta;
      if (m && m.sprites) TILES[k] = m.sprites;
    }
    for (const k of PROP_SHEETS) {
      if (!scene.textures.exists("fw-" + k)) continue;
      const t = scene.textures.get("fw-" + k); t.setFilter(Phaser.Textures.FilterMode.NEAREST);
      const m = t.customData && t.customData.meta;
      if (!m || !m.sprites) continue;
      for (const id in m.sprites) PROPS[id] = Object.assign({ id, sheet: "fw-" + k }, m.sprites[id], PROP_EXTRA[id] || {});
    }
    loaded = Object.keys(TILES).length > 0;
    return loaded;
  }
  const has = id => loaded && !!LOCATION_ART[id] && !!TILES[LOCATION_ART[id].floor];

  // ---------------------------------------------------------------- floor
  // The temple's courtyard: slab blocks (2 x 2 tiles, weighted), a red-and-gold walkway up the
  // middle and across (a vertex mask, worn away at the edges), then decals. The same as
  // tools\floor.py, in the browser.
  const T = 32;
  function walkMask(cols, rows, mid, R) {
    const V = Array.from({ length: rows + 1 }, () => new Uint8Array(cols + 1));
    for (let y = 0; y <= rows; y++) {
      const wob = ((y / 5) | 0) % 3 === 1 ? 1 : 0;
      for (let x = mid - 1 + wob; x < mid + 2 + wob; x++) if (x >= 0 && x <= cols) V[y][x] = 1;
    }
    const cy = (rows * 0.58) | 0;
    for (let x = 4; x < cols - 3; x++) for (const y of [cy, cy + 1]) V[y][x] = 1;
    for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) {
      if (V[y][x] && R() < 0.10) {
        let n = 0;
        for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) if (yy >= 0 && yy <= rows && xx >= 0 && xx <= cols) n += V[yy][xx];
        if (n < 9) V[y][x] = 0;
      }
    }
    for (let i = 0; i < 3; i++) { const px = R.int(2, cols - 3), py = R.int(2, rows - 3); V[py][px] = V[py + 1][px] = V[py][px + 1] = 1; }
    return V;
  }

  function blit(ctx, scene, sheet, name, dx, dy) {
    const f = scene.textures.getFrame(sheet, name); if (!f) return null;
    ctx.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, Math.round(dx), Math.round(dy), f.cutWidth, f.cutHeight);
    return f;
  }

  // soft-edged pixel shadows, never darker than one shadow where they overlap
  function shadows(ctx, w, h, ells) {
    const img = ctx.createImageData(w, h), d = img.data;
    for (const [cx, cy, rx, ry] of ells) {
      const x0 = Math.max(0, Math.floor(cx - rx - 1)), x1 = Math.min(w, Math.ceil(cx + rx + 2));
      const y0 = Math.max(0, Math.floor(cy - ry - 1)), y1 = Math.min(h, Math.ceil(cy + ry + 2));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const q = ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2;
        const a = q < 0.7 ? 97 : q < 1 && (x + y) % 2 ? 97 : 0;
        const i = (y * w + x) * 4 + 3; if (a > d[i]) d[i] = a;
      }
    }
    const c2 = document.createElement("canvas"); c2.width = w; c2.height = h;
    c2.getContext("2d").putImageData(img, 0, 0);
    ctx.drawImage(c2, 0, 0);
  }

  function bakeFloor(scene, key, set, W, H, R, seed, flat, shade) {
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const sheet = "fw-" + set, meta = TILES[set];
    const cols = Math.ceil(W / T), rows = Math.ceil(H / T);
    const tex = scene.textures.createCanvas(key, W, H), ctx = tex.getContext();
    ctx.imageSmoothingEnabled = false;
    // slab blocks
    const wts = (meta.slab && meta.slab.weights) || { whole: 1 }, kinds = Object.keys(wts);
    for (let by = 0; by < rows; by += 2) for (let bx = 0; bx < cols; bx += 2) {
      const k = R.weighted(kinds, n => wts[n]);
      blit(ctx, scene, sheet, "slab/" + k + R.int(0, 2), bx * T, by * T);
    }
    // the walkway, centred on the arena whatever its width
    const V = walkMask(cols, rows, Math.round(W / 2 / T), R);
    for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cols; tx++) {
      const m = V[ty][tx] | V[ty][tx + 1] << 1 | V[ty + 1][tx] << 2 | V[ty + 1][tx + 1] << 3;
      if (!m) continue;
      const v = hash01(tx, ty, seed) < 0.5 ? 1 : 0;
      const name = m !== 15 ? `walk/${m}_${v}` : hash01(tx, ty, seed, 2) < 0.35 ? "walk/15_2" : `walk/15_${v}`;
      blit(ctx, scene, sheet, name, tx * T, ty * T);
    }
    // decals: more of them off the walkway
    const kinds2 = ["crack", "crack2", "moss", "moss2", "blossoms", "leaves", "bones", "rubble", "shards"];
    const n = Math.round(W * H / 9000);
    for (let i = 0; i < n; i++) {
      const k = R.pick(kinds2), f = scene.textures.getFrame(sheet, "decal/" + k); if (!f) continue;
      const x = R.int(-10, W - 10), y = R.int(-10, H - 10);
      const tx = ((x + f.cutWidth / 2) / T) | 0, ty = ((y + f.cutHeight / 2) / T) | 0;
      const onWalk = ty >= 0 && ty < rows && tx >= 0 && tx < cols && V[ty][tx] && V[ty + 1][tx + 1];
      if (onWalk && /crack|moss/.test(k) && R() < 0.8) continue;
      blit(ctx, scene, sheet, "decal/" + k, x, y);
    }
    // 🍂 bits: the little things on the floor of this place (flowers, shells, litter, bolts...)
    const place = set.replace(/^tiles_/, ""), bl = BITS[place] || [];
    const every = (LOCATION_ART[place] && LOCATION_ART[place].bits != null) ? LOCATION_ART[place].bits : BITS_EVERY;
    if (bl.length && every > 0) {
      const nb = Math.round(W * H / every);
      for (let i = 0; i < nb; i++) blit(ctx, scene, "fw-" + BITS_SHEET, R.pick(bl), R.int(-8, W - 8), R.int(-8, H - 8));
    }
    // props' shadows, then the flat props (rubble, roof tiles) lie on the floor
    shadows(ctx, W, H, shade);
    for (const p of flat) { const P = PROPS[p.id]; blit(ctx, scene, P.sheet, P.frames[0], p.x - P.feet[0], p.y - P.feet[1]); }
    tex.refresh();
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    return key;
  }

  // ---------------------------------------------------------------- layout
  // Slots round the edge (left, right, top under the HUD, bottom over the weapon bar) and a few in
  // the middle, away from Flash's home. Each slot picks a prop by weight among those allowed there;
  // one that would overlap another is skipped.
  function layout(cfg, W, H, R) {
    const lib = cfg.props.filter(p => PROPS[p.id]);
    const placed = [], count = {};
    const rectOf = (P, x, y) => ({ x0: x - P.feet[0], x1: x - P.feet[0] + P.size[0], y0: y - P.feet[1], y1: y - P.feet[1] + P.size[1],
                                  fx0: x - (P.foot ? P.foot[0] + 14 : P.size[0] / 2), fx1: x + (P.foot ? P.foot[0] + 14 : P.size[0] / 2),
                                  fy0: y - (P.foot ? P.foot[1] + 14 : 8), fy1: y + (P.foot ? P.foot[1] + 14 : 8) });
    const clearMid = cfg.clear || 200, cx = W / 2, cy = H / 2;
    const fits = (P, x, y) => {
      const r = rectOf(P, x, y);
      if (r.x1 < -20 || r.x0 > W + 20) return false;
      for (const q of placed) {
        const o = q.r;
        // flat props may lie under tall ones' tops, but no two footprints or bodies overlap
        if (r.fx0 < o.fx1 && r.fx1 > o.fx0 && r.fy0 < o.fy1 && r.fy1 > o.fy0) return false;
        if (P.kind !== "low" && PROPS[q.id].kind !== "low" && r.x0 < o.x1 - 6 && r.x1 > o.x0 + 6 && r.y0 < o.y1 - 10 && r.y1 > o.y0 + 10) return false;
      }
      return true;
    };
    const tryPlace = (slot, only) => {
      for (let t = 0; t < 6; t++) {
        const pool = lib.filter(p => (only ? p.id === only : true) && (p.at === "any" || p.at === slot.at) && (count[p.id] || 0) < (p.max || 99));
        if (!pool.length) return false;
        const pick = R.weighted(pool, p => p.w || 1), P = PROPS[pick.id];
        let { x, y } = slot;
        // big ones lean in from the side they stand on, so they show
        if (slot.side === "L") x = Math.max(x, P.size[0] * 0.3);
        if (slot.side === "R") x = Math.min(x, W - P.size[0] * 0.3);
        if (slot.at === "middle" && Math.hypot(x - cx, (y - cy) * 1.2) < clearMid + P.size[0] / 2) continue;
        if (fits(P, x, y)) { placed.push({ id: pick.id, x: Math.round(x), y: Math.round(y), r: rectOf(P, x, y) }); count[pick.id] = (count[pick.id] || 0) + 1; return true; }
        if (only) return false;
      }
      return false;
    };
    // the edge slots
    const slots = [];
    for (let y = 250; y < H - 60; y += 125) { slots.push({ x: 30 + R() * 34, y: y + (R() - 0.5) * 40, at: "edge", side: "L" }); slots.push({ x: W - 30 - R() * 34, y: y + (R() - 0.5) * 40, at: "edge", side: "R" }); }
    for (let x = 120; x < W - 80; x += 150) { slots.push({ x: x + (R() - 0.5) * 50, y: 150 + R() * 30, at: "edge", side: "T" }); slots.push({ x: x + 50 + (R() - 0.5) * 50, y: H - 8 - R() * 20, at: "edge", side: "B" }); }
    // shuffle, then the props with a minimum (torches) go first
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    const used = new Set();
    for (const p of lib) if (p.min) {
      let n = 0;
      for (let i = 0; i < slots.length && n < p.min; i++) {
        if (used.has(i) || (p.id === "torch" && slots[i].side !== "L" && slots[i].side !== "R")) continue;
        if (tryPlace(slots[i], p.id)) { used.add(i); n++; }
      }
    }
    slots.forEach((s, i) => { if (!used.has(i) && R() < 0.85) tryPlace(s); });
    // the middle
    const nMid = Math.round((cfg.middle || 4) * W / 800);
    for (let i = 0, tries = 0; i < nMid && tries < 60; tries++) {
      const s = { x: 110 + R() * (W - 220), y: 270 + R() * (H - 430), at: "middle" };
      if (tryPlace(s)) i++;
    }
    return placed.map(({ id, x, y }) => ({ id, x, y }));
  }

  // ---------------------------------------------------------------- build
  function build(scene, locId, W, H, seed) {
    const cfg = LOCATION_ART[locId]; if (!has(locId)) return null;
    W = Math.round(W); H = Math.round(H);
    seed = (hashStr(locId) ^ (seed >>> 0)) >>> 0;
    const R = rng(seed);
    const props = layout(cfg, W, H, R);
    const shade = [], flat = [], solid = [], lights = [], obstacles = [];
    for (const p of props) {
      const P = PROPS[p.id];
      if (P.shadow) { const [dx, dy, rx, ry] = P.shadow; shade.push([p.x + dx, p.y + dy, rx, ry]); }
      if (P.kind === "low") flat.push(p); else solid.push(p);
      if (P.light) lights.push({ x: p.x + P.light.dx, y: p.y + P.light.dy, r: P.light.r, c: P.light.c, k: P.light.k });
      if (P.kind !== "low" && P.foot) obstacles.push({ x: p.x, y: p.y - 1, rx: P.foot[0], ry: P.foot[1] });
    }
    const floorKey = `fw-floor-${locId}-${W}-${seed}`;
    bakeFloor(scene, floorKey, cfg.floor, W, H, rng(seed ^ 0x9e3779b9), seed, flat, shade);
    return { floorKey, props: solid.map(p => Object.assign({}, p, { P: PROPS[p.id] })), lights, obstacles };
  }

  // A location row in Gamebase with an "art" field ({ floor, middle, clear, props }) replaces the
  // list above, so props can be edited there (28 Nov). A row without one keeps the list here.
  function useRows(rows) {
    for (const r of rows || []) if (r && r.art && r.art.floor && Array.isArray(r.art.props)) LOCATION_ART[r.id] = Object.assign({}, LOCATION_ART[r.id] || {}, r.art);
  }
  window.FlashWorld = { preload, ready, has, build, rng, hashStr, useRows, PROPS: () => PROPS, LOCATION_ART };
})();
