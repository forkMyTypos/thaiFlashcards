// Flash the Cat: funny kills, first set.
//
//   Headless wander (common)   skull pops off like a cork and rolls away; the body walks on, looks left and
//                              right for its head, then flops into a pile
//   Legs run off (common)      the legs walk off on their own; the top half drops and goes after them on
//                              its hands, then pops
//   Banana peel (uncommon)     a kluai peel underfoot: one foot shoots up, arms fling, it goes over and splats
//   Paw swat (uncommon)        the skull flies at Flash, he swats it back into a skeleton on the other side
//   Durian drop (rare)         a shadow grows, it looks up, a durian lands: pancake, and the skull corks up
//
// Rules: only skeletons near Flash (they're the ones you can see), at most 3 at once, a short gap between
// them, rarity tiers so the rare ones stay a surprise. Everything is drawn from art/funny.png (made by
// assets/.../funny_bake.py): baked poses and the 18 rig bones at 16 spin angles, so it all runs on Phaser
// Blitter bobs (move, flip, fade, change frame: no rotate or scale).
//
// The engine is plain JS with no Phaser in it: the game passes hooks in and draws what draw() returns
// (renderTo() does that with two Blitters). Units are screen px (the art is 1x1).
(function (root) {
  "use strict";
  const G = 520, BOUNCE = 0.32, FRICTION = 0.55, FADE = 0.35;
  const STYLES = {
    pop:   { speed: [35, 85],  up: [70, 150],  spin: [300, 700],  life: [1.1, 1.6], skullUp: 1.25, spread: 2.2 },
    boom:  { speed: [70, 170], up: [130, 260], spin: [600, 1300], life: [1.6, 2.2], skullUp: 1.9,  spread: 3.5 },
    flop:  { speed: [4, 14],   up: [10, 45],   spin: [80, 260],   life: [3.0, 3.4], skullUp: 1.0,  spread: 0.25 },
    splat: { speed: [60, 110], up: [0, 25],    spin: [150, 400],  life: [2.6, 3.0], skullUp: 1.0,  spread: 1.6 },
  };
  const SET = [
    { id: "headless", name: "Headless wander", tier: "common" },
    { id: "legless",  name: "Legs run off",    tier: "common" },
    { id: "banana",   name: "Banana peel",     tier: "uncommon" },
    { id: "swat",     name: "Paw swat",        tier: "uncommon" },
    { id: "durian",   name: "Durian drop",     tier: "rare" },
  ];
  // chance that a kill near Flash turns funny, per tier (checked rarest first)
  const TIERS = { rare: 1 / 250, uncommon: 1 / 90, common: 1 / 30 };
  const LEGS = ["thighL", "shinL", "footL", "thighR", "shinR", "footR"];
  const BIG = new Set(["skull", "pelvis", "ribsL", "ribsR"]);
  const DROP = 15;                                   // the legless top half sits this much lower

  class FunnyKills {
    // atlas: the parsed art/funny.json. hooks: see the style test (flash, swat, findTarget, killTarget, light)
    constructor(atlas, hooks, opts = {}) {
      const m = atlas.meta.funny;
      this.anc = m.anchors; this.rest = m.rest; this.N = m.angles; this.feetY = m.feetY; this.cx0 = m.bodyCx;
      this.names = m.pieces;
      this.size = {};
      for (const k in atlas.frames) { const f = atlas.frames[k].frame; this.size[k] = [f.w, f.h]; }
      this.h = hooks; this.R = opts.random || Math.random;
      this.near = opts.near || 150;            // only skeletons this close to Flash
      this.maxActive = opts.maxActive || 3;
      this.gap = opts.gap == null ? 1.2 : opts.gap;   // seconds between two funny kills starting
      this.maxPieces = opts.maxPieces || 500;
      this.mode = "rare";                      // "rare" = game odds, "always" = every kill near Flash, "off"
      this.acts = []; this.pieces = []; this.props = []; this.cool = 0; this.count = {};
      this.upper = this.names.filter(n => !LEGS.includes(n));
      this.body = this.names.filter(n => n !== "skull" && n !== "jaw");
    }
    static get SET() { return SET; }
    rr(a, b) { return a + this.R() * (b - a); }

    // Called for every kill. True = a funny kill took it over (the game then just hides that skeleton).
    maybe(k) {
      if (this.mode === "off" || this.acts.length >= this.maxActive || this.cool > 0) return false;
      const f = this.h.flash();
      if (Math.hypot(k.x - f.x, k.y - f.y) > this.near) return false;
      let ids = [];
      if (this.mode === "always") ids = SET.map(s => s.id);
      else for (const tier of ["rare", "uncommon", "common"]) if (this.R() < TIERS[tier]) { ids = SET.filter(s => s.tier === tier).map(s => s.id); break; }
      for (let i = ids.length; i > 1; i--) { const j = (this.R() * i) | 0; [ids[i - 1], ids[j]] = [ids[j], ids[i - 1]]; }
      for (const id of ids) if (this.start(id, k)) return true;      // the swat needs a target; else try another
      return false;
    }
    // Start one by name on skeleton k ({x, y, flip}). False if it can't run here (the swat with no target).
    start(id, k) {
      const a = this["k_" + id](k.x, k.y, !!k.flip);
      if (!a) return false;
      a.id = id; a.t = 0; this.acts.push(a); this.cool = this.gap;
      this.count[id] = (this.count[id] || 0) + 1;
      return true;
    }
    get busy() { return this.acts.length + this.pieces.length + this.props.length > 0; }

    // ---------------------------------------------------------------- bones
    burst(x, y, style, names, flip, dz = 0) {
      const st = STYLES[style], out = [];
      if (this.pieces.length > this.maxPieces) names = names.filter(n => BIG.has(n));   // busy: just the big ones
      for (const name of names) {
        let [cx, cy] = this.rest[name];
        if (flip) cx = 2 * this.cx0 - cx;
        const ox = cx - this.cx0, h = this.feetY - cy + dz;
        const sp = this.rr(...st.speed), ang = Math.atan2(-0.4 + this.rr(-1, 1), ox / 19 + this.rr(-0.6, 0.6));
        const p = {
          name, flip, x: x + ox, y: y + this.rr(-1.5, 1.5), z: Math.max(0, h),
          vx: Math.cos(ang) * sp + ox * st.spread, vy: this.rr(-1, 1) * sp * 0.55,
          vz: this.rr(...st.up) * (name === "skull" ? st.skullUp : 1) * (0.6 + 0.4 * h / 60),
          a: 0, va: (this.R() < 0.5 ? -1 : 1) * this.rr(...st.spin) / (360 / this.N),
          t: 0, life: this.rr(...st.life) * (name === "skull" ? 1.25 : 1), rest: false, roll: false,
        };
        out.push(p); this.pieces.push(p);
      }
      return out;
    }
    stepPiece(p, dt) {
      p.t += dt;
      if (p.rest) {
        if (p.roll && Math.abs(p.vx) > 3) {            // a skull rolls on along the floor
          p.x += p.vx * dt; p.vx *= Math.pow(0.47, dt); p.a += p.vx * dt * 0.6;
          if (Math.abs(p.vx) <= 3) p.a = Math.round(p.a);
        }
        return;
      }
      p.vz -= G * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.a += p.va * dt;
      if (p.z <= 0) {
        p.z = 0;
        if (Math.abs(p.vz) > 45) { p.vz = -p.vz * BOUNCE; p.vx *= p.roll ? 0.85 : FRICTION; p.vy *= FRICTION; p.va *= 0.5; }
        else { p.vz = 0; p.rest = true; if (!p.roll) p.a = Math.round(p.a); }
      }
    }

    // ---------------------------------------------------------------- the kills
    // Each returns {actor, update(dt, T) -> true when its own part is over}. Bones and props live on in the engine.
    k_headless(x, y, flip) {
      const E = this, dir = this.R() < 0.5 ? -1 : 1;
      for (const p of this.burst(x, y, "boom", ["skull", "jaw"], flip)) {
        p.vy = 0; p.vz *= 1.1; p.life = 4;
        if (p.name === "skull") { p.vx = -dir * 38; p.roll = true; } else p.vx = dir * 15;
      }
      this.h.light(x, y - 58, "pop");
      const A = { key: "headless/walk1", x, y, z: 0, flip };
      return { actor: A, update(dt, T) {
        if (T < 1.4) { A.key = "headless/walk" + ((T * 16 | 0) % 8 + 1); A.x += dir * 30 * dt; }
        else if (T < 2.1) { A.key = "headless/stand"; A.flip = ((T - 1.4) / 0.18 | 0) % 2 ? !flip : flip; }   // "where's my head?"
        else { E.burst(A.x, A.y, "flop", E.body, A.flip); return true; }
      } };
    }
    k_legless(x, y, flip) {
      const E = this, f = this.h.flash(), away = -(Math.sign(f.x - x) || 1);
      const legs = { key: "legs/stand", x, y, z: 0, flip, shadow: "m", sortDy: 1 };   // in front of the top half
      const top = { key: "legless/2", x, y, z: DROP, vz: 0, flip };
      this.h.light(x, y - 18, "pop");
      let legsGone = false;
      return { actor: top, extra: [legs], update(dt, T) {
        if (!legsGone) {                               // the legs run off on their own
          if (T < 0.15) legs.key = "legs/stand";
          else if (T < 1.5) { legs.key = "legs/walk" + ((T * 14 | 0) % 8 + 1); legs.x += away * 34 * dt; }
          else { legsGone = true; E.burst(legs.x, legs.y, "flop", LEGS, flip); this.extra = []; }
        }
        if (top.z > 0) { top.vz -= G * dt; top.z = Math.max(0, top.z + top.vz * dt); return; }
        if (T < 2.6) {                                 // the top half goes after them on its hands
          const tx = legs.x, d = tx - top.x;
          if (Math.abs(d) > 8) top.x += Math.sign(d) * 16 * dt;
          top.key = "legless/" + ((T * 7 | 0) % 4 + 1);
        } else { E.burst(top.x, top.y, "pop", E.upper, flip, -DROP); E.h.light(top.x, top.y - 24, "pop"); return true; }
      } };
    }
    k_banana(x, y, flip) {
      const E = this, f = this.h.flash(), sx = Math.sign(f.x - x) || 1, sy = Math.sign(f.y - y) * 0.4;
      const peel = { key: "peel", x: x + sx * 9, y: y + 1, z: 0, flip: sx < 0, vx: 0, t: 0, life: 9, prop: true };
      this.props.push(peel);
      const A = { key: "walk/1", x, y, z: 0, vz: 0, flip };
      let state = 0;
      return { actor: A, update(dt, T) {
        if (state === 0) {                             // walks onto it
          A.key = "walk/" + ((T * 12 | 0) % 8 + 1); A.x += sx * 26 * dt; A.y += sy * 26 * dt;
          if (T > 0.34) { state = 1; A.vz = 150; peel.vx = -sx * 70; peel.life = peel.t + 1.6; }
        } else {
          A.key = T < 0.5 ? "slip/1" : "slip/2";
          A.vz -= G * dt; A.z += A.vz * dt; A.x += sx * 10 * dt;
          if (A.z <= 0 && T > 0.5) {
            const ps = E.burst(A.x, A.y, "splat", E.names, flip);
            for (const p of ps) if (p.name === "skull") { p.vz = 230; p.life = 3.2; p.roll = true; }
            E.h.light(A.x, A.y - 10, "pop");
            return true;
          }
        }
      } };
    }
    k_durian(x, y, flip) {
      const E = this, f = this.h.flash(), HIT = 0.9;
      const ex = f.x - x, ey = f.y - y, d = Math.hypot(ex, ey) || 1;
      const A = { key: "walk/1", x, y, z: 0, flip };
      const dur = { key: "durian", x, y: y + 0.5, z: 200, flip: false, t: 0, life: 99, prop: true, shadow: null, alpha: 0 };
      this.props.push(dur);
      let hit = false;
      return { actor: A, update(dt, T) {
        if (T > 0.2 && !hit) {                          // shadow grows, then it drops
          const fall = Math.min(1, (T - 0.2) / (HIT - 0.2));
          dur.x = A.x; dur.y = A.y + 0.5; dur.z = 58 + (1 - fall * fall) * 140; dur.alpha = 1;   // lands on the head
          dur.shadow = fall < 0.4 ? "s" : fall < 0.8 ? "m" : "l"; dur.shadowA = 0.4 + 0.6 * fall;
        }
        if (T < 0.35) { A.key = "walk/" + ((T * 12 | 0) % 8 + 1); A.x += ex / d * 20 * dt; A.y += ey / d * 20 * dt; }
        else if (T < HIT) A.key = "look/up";
        else if (T < HIT + 0.08) { A.key = "squash/1"; dur.z = 30; }
        else if (T < HIT + 0.16) { A.key = "squash/2"; dur.z = 14; }
        else if (!hit) {
          hit = true; A.key = null;
          for (const p of E.burst(A.x, A.y, "splat", E.body, flip)) { p.z = Math.min(p.z, 3); p.vz = Math.min(p.vz, 20); }
          for (const p of E.burst(A.x, A.y, "boom", ["skull"], flip)) { p.vx = 0; p.vy = 0; p.vz = 330; p.z = 20; p.life = 3.2; }
          E.h.light(A.x, A.y - 8, "boom");
          dur.life = dur.t + 2.0; dur.shadow = "l"; dur.shadowA = 1;
        }
        if (hit && T > HIT + 0.16 && T < HIT + 0.26) dur.z = 1;      // a little bounce
        else if (hit) dur.z = 0;
        return hit && T > HIT + 0.3;
      } };
    }
    k_swat(x, y, flip) {
      const E = this, f = this.h.flash();
      const target = this.h.findTarget(f.x, f.y, x, y);
      if (!target) return null;
      this.burst(x, y, "pop", [...E.body, "jaw"], flip);
      const sk = this.burst(x, y, "pop", ["skull"], flip)[0];
      sk.life = 99; sk.vx = (f.x - sk.x) / 0.5; sk.vy = (f.y - sk.y) / 0.5; sk.vz = 70;
      this.h.light(x, y - 30, "pop");
      let state = 0, ts = 0;
      return { actor: null, update(dt, T) {
        if (state === 0 && (Math.hypot(sk.x - f.x, sk.y - f.y) < 20 || T > 0.7)) {      // SWAT
          state = 1; ts = T; sk.rest = false;
          const dir = Math.sign(target.x - f.x) || 1, Tf = 0.32;
          E.h.swat(dir);
          sk.vx = (target.x - sk.x) / Tf; sk.vy = (target.y - sk.y) / Tf;
          sk.vz = (30 - sk.z + 0.5 * G * Tf * Tf) / Tf; sk.va = -dir * 40;
          E.h.light(f.x + dir * 16, f.y - 30, "pop");
        }
        if (state === 1 && (Math.hypot(sk.x - target.x, sk.y - target.y) < 12 || T - ts > 0.5)) {
          state = 2;
          if (target.alive !== false && E.h.killTarget(target)) {
            E.burst(target.x, target.y, "boom", E.names, !!target.flip);
            E.h.light(target.x, target.y - 30, "boom");
          }
          sk.vx *= -0.25; sk.vy *= -0.2; sk.vz = 90; sk.life = sk.t + 2.2; sk.roll = true;
          return true;
        }
      } };
    }

    // ---------------------------------------------------------------- frame
    update(dt) {
      this.cool = Math.max(0, this.cool - dt);
      for (let i = this.acts.length - 1; i >= 0; i--) {
        const a = this.acts[i]; a.t += dt;
        if (a.update(dt, a.t)) this.acts.splice(i, 1);
      }
      for (let i = this.pieces.length - 1; i >= 0; i--) {
        const p = this.pieces[i]; this.stepPiece(p, dt);
        if (p.t >= p.life) this.pieces.splice(i, 1);
      }
      for (let i = this.props.length - 1; i >= 0; i--) {
        const p = this.props[i]; p.t += dt;
        if (p.vx) { p.x += p.vx * dt; p.vx *= Math.pow(0.08, dt); }
        if (p.t >= p.life) this.props.splice(i, 1);
      }
    }
    // What to draw this frame: {shadows: [...], items: [...]}, each {key, X, Y, flip, alpha}, items sorted
    // back to front. X, Y = the frame's top-left in screen px.
    draw() {
      const shadows = [], items = [];
      const place = (key, x, y, z, flip, alpha, list, sortY) => {
        const [ax, ay] = this.anc[key], w = this.size[key][0];
        list.push({ key, X: Math.round(x - (flip ? w - ax : ax)), Y: Math.round(y - z - ay), flip: !!flip, alpha, s: sortY });
      };
      const fade = p => Math.max(0, Math.min(1, (p.life - p.t) / FADE));
      for (const a of this.acts) for (const A of [a.actor, ...(a.extra || [])]) if (A && A.key) {
        place("shadow/" + (A.shadow || "l"), A.x + 1, A.y, 0, false, Math.max(0.3, 1 - A.z / 90), shadows, 0);
        place(A.key, A.x, A.y, A.z, A.flip, 1, items, A.y + (A.sortDy || 0));
      }
      for (const p of this.props) {
        const al = fade(p) * (p.alpha == null ? 1 : p.alpha);
        if (p.shadow) place("shadow/" + p.shadow, p.x, p.y, 0, false, al * (p.shadowA || 1), shadows, 0);
        if (al > 0) place(p.key, p.x, p.y, p.z, p.flip, al, items, p.y + (p.key === "durian" ? 0.5 : -0.5));
      }
      for (const p of this.pieces) {
        const al = fade(p); if (al <= 0) continue;
        place(BIG.has(p.name) ? "shadow/m" : "shadow/s", p.x, p.y, 0, false, al * Math.max(0.3, 1 - p.z / 90), shadows, 0);
        const ai = ((Math.round(p.a) % this.N) + this.N) % this.N;
        place(`p/${p.name}/${ai}`, p.x, p.y, p.z, p.flip, al, items, p.y);
      }
      items.sort((a, b) => a.s - b.s);
      return { shadows, items };
    }
    // Phaser: draw into two Blitters made from the "funny" texture (shadows under the skeletons, the rest over).
    renderTo(shadowBlitter, blitter) {
      const d = this.draw();
      shadowBlitter.clear(); blitter.clear();
      for (const s of d.shadows) shadowBlitter.create(s.X, s.Y, s.key).alpha = s.alpha;
      for (const s of d.items) { const b = blitter.create(s.X, s.Y, s.key); b.flipX = s.flip; b.alpha = s.alpha; }
    }
  }
  if (typeof module !== "undefined" && module.exports) module.exports = FunnyKills;
  else root.FunnyKills = FunnyKills;
})(typeof self !== "undefined" ? self : this);
