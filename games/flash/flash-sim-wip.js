/* Flash the Cat - game simulation.
 *
 * Pure JavaScript: no Phaser, no DOM. Everything that decides what happens in
 * a run lives here and reads its numbers from Gamebase's JSON data. The
 * renderer only draws `sim.st` and the events this produces, so the art can
 * change (or be switched off) without touching combat.
 *
 * Runs in the browser (window.FlashSim) and in Node (for headless tests).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FlashSim = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Arena in world units. Portrait, because the game lives in a tall column.
  // The arena is 1000 units tall; its width follows the game column's shape
  // (opts.width / setWidth), from WMIN to WMAX. 600 is the classic size.
  const W = 600, H = 1000, CX = W / 2, CY = H / 2, WMIN = 480, WMAX = 1200;

  // For Flash these stats are bonuses around 1.0 (0.25 = +25%), not raw values.
  const BONUS = new Set(["damage", "weapon_damage", "spell_damage", "area", "duration", "projectile_speed",
    "pickup_range", "xp_gain", "gold_gain", "knockback", "rare_loot", "item_drop_chance", "weapon_range",
    "healing_power", "burn_power"]);

  const ENEMY_COLOURS = { melee: 0xe8e2d0, ranged: 0xc8d68a, tank: 0x9fb0c8, caster: 0xb59aff, support: 0x9affd0,
                          boss: 0xff6a6a };
  const TYPE_COLOURS = { skeleton_grunt: 0xe8e2d0, skeleton_archer: 0xd2dc8c, skeleton_armoured: 0x9fb0c8,
                         skeleton_berserker: 0xf08a6a, skeleton_mage: 0xb59aff, skeleton_elemental: 0xffa24a };

  const byId = list => { const m = {}; for (const r of list || []) m[r.id] = r; return m; };
  // 🎲 the run seed (step 2): one number makes the whole run. mulberry32 is a small,
  // fast generator; hashSeed mixes the seed with a name so each part of the run
  // (the fight, the map, the finds...) gets its own stream and adding a draw to one
  // never shifts another. Same seed = same map, same finds, same route.
  function mulberry32(a) {
    a = a >>> 0;
    return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hashSeed(seed, name) {
    let h = (seed >>> 0) ^ 0x9E3779B9;
    for (const ch of String(name || "")) { h = Math.imul(h ^ ch.charCodeAt(0), 0x85EBCA6B); h ^= h >>> 13; }
    h = Math.imul(h ^ (h >>> 16), 0x7FEB352D); h ^= h >>> 15;
    return h >>> 0;
  }
  const newSeed = () => (Math.floor(Math.random() * 0xFFFFFFFF) >>> 0) || 1;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ------------------------------------------------------------ stat stacks
  function Stats(base, player) {
    this.base = base || {}; this.player = !!player; this.mods = []; this.cache = {};
  }
  Stats.prototype.add = function (list, src, scale) {
    for (const m of list || []) this.mods.push({ stat: m.stat, op: m.op, value: m.value * (scale == null ? 1 : scale), src });
    this.cache = {};
  };
  Stats.prototype.remove = function (src) { this.mods = this.mods.filter(m => m.src !== src); this.cache = {}; };
  Stats.prototype.get = function (stat) {
    if (stat in this.cache) return this.cache[stat];
    const b = this.base[stat] || 0; let A = 0, P = 0, M = 1;
    for (const m of this.mods) {
      if (m.stat !== stat) continue;
      if (m.op === "add") A += m.value; else if (m.op === "add_pct") P += m.value; else if (m.op === "multiply") M *= m.value;
    }
    const v = (this.player && BONUS.has(stat)) ? (1 + b + A + P) * M : (b + A) * (1 + P) * M;
    return (this.cache[stat] = v);
  };
  function modSum(mods, stat) {
    let A = 0, P = 0, M = 1;
    for (const m of mods) {
      if (m.stat !== stat) continue;
      if (m.op === "add") A += m.value; else if (m.op === "add_pct") P += m.value; else if (m.op === "multiply") M *= m.value;
    }
    return { A, P, M, mul: (1 + P) * M };
  }

  // ===================================================================== sim
  // The data files the simulation reads (the renderer also loads icons and the
  // Shared library for looks). A bot runner loads exactly these.
  const DATA_TYPES = ["weapons", "stats_base", "enemies", "enemy_equipment", "reward_effects", "game_settings",
                      "enemy_scaling", "spawn_curve", "enemy_mix", "elite_modifiers", "upgrades", "items",
                      "passives", "rarities", "mega_waves", "spells", "status_effects", "bosses", "boss_schedule", "shop_stock",
                      "tags", "kits", "evolutions", "locations", "foods"];
  // A short fingerprint of the game data, so balance charts can separate runs
  // played before and after a change.
  function dataHash(data) {
    const s = JSON.stringify(DATA_TYPES.map(k => [k, data[k] || null]));
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h.toString(36);
  }

  function create(data, opts) {
    opts = opts || {};
    const DATA_HASH = dataHash(data);
    // every random choice in the fight goes through rnd(); a run's seed reseeds it
    // (opts.random still wins: the bot runner passes its own)
    let RNG = opts.random || Math.random;
    const rnd = () => RNG();
    const rngFor = name => mulberry32(hashSeed(st.seed || 1, name));
    let W = Math.max(WMIN, Math.min(WMAX, Math.round(opts.width || 600)));
    // Flash's position. Every system aims at / measures from these, and they
    // follow Flash now that he moves (they were fixed at the centre before).
    let CX = W / 2, CY = H / 2;
    const D = {
      weapons: byId(data.weapons), base: byId(data.stats_base), enemies: data.enemies || [],
      equip: byId(data.enemy_equipment), rewards: data.reward_effects || [], upgrades: data.upgrades || [],
      items: data.items || [], passives: data.passives || [], scaling: data.enemy_scaling || [],
      spawn: (data.spawn_curve || []).slice().sort((a, b) => a.stage - b.stage), mix: data.enemy_mix || [],
      elites: data.elite_modifiers || [], rarity: byId(data.rarities), settings: byId(data.game_settings),
      waves: data.mega_waves || [],
      tags: data.tags || [], kits: data.kits || [], evos: (data.evolutions || []).filter(e => e.kind === "weapon" && e.min_level),
    };
    // 💀 The 12 Skellies (step 5; Enemy Bestiary doc, "The 12 Skellies"). Five are the game's old
    // types with a behaviour added; seven are new. A Gamebase "enemies" row overrides any of these
    // fields; the fields here only fill what a row doesn't say, so Dan's edits always win.
    //   behaviour: lunge | shield | reach | firecracker | dance | cart | ride | lantern | gong | charge
    const SKELLIES = [
      { id: "skeleton_grunt", sk_name: "Basic Skellie" },
      { id: "skeleton_berserker", sk_name: "Muay Thai Skellie", behaviour: "lunge", lunge_range: 150, lunge_speed: 4, lunge_every: 2.6 },
      { id: "skeleton_armoured", sk_name: "Shield Skellie", behaviour: "shield", front: 0.7 },
      { id: "skeleton_archer", sk_name: "Archer Skellie" },
      { id: "skeleton_mage", sk_name: "Lantern Bearer", behaviour: "lantern", size: 1.3, light_radius: 140, light_damage: 0.35 },
      { id: "skeleton_spear", name: "Spear Skellie", base: "skeleton_basic", role: "melee", equipment_pool: ["rusty_sword"], armour_pool: [], xp: 6, gold: 1,
        spawn_weight: 4, min_level: 5, behaviour: "reach", reach: 34, description: "Pokes Flash from two body-widths away." },
      { id: "skeleton_firecracker", name: "Firecracker Skellie", base: "skeleton_basic", role: "melee", equipment_pool: ["bone_club"], armour_pool: [], xp: 6, gold: 1,
        spawn_weight: 1.2, min_level: 7, behaviour: "firecracker", blast_radius: 70, blast_damage: 3, stat_modifiers: [{ stat: "movement_speed", op: "add_pct", value: 0.35 }],
        description: "Runs at Flash and goes off, taking its neighbours with it." },
      { id: "skeleton_dancer", name: "Dancing Skellie", base: "skeleton_basic", role: "support", equipment_pool: ["bone_club"], armour_pool: [], xp: 8, gold: 2,
        spawn_weight: 1.5, min_level: 9, behaviour: "dance", dance_radius: 130, dance_speed: 1.35, description: "Its dance speeds up every skellie around it." },
      { id: "skeleton_vendor", name: "Street Vendor Skellie", base: "skeleton_basic", role: "tank", equipment_pool: ["bone_club"], armour_pool: ["bone_armour"], xp: 14, gold: 5,
        spawn_weight: 1, min_level: 12, behaviour: "cart", front: 0.75, food_drop: 0.5, stat_modifiers: [{ stat: "max_hp", op: "add_pct", value: 1 }, { stat: "movement_speed", op: "add_pct", value: -0.3 }],
        description: "Pushes a food cart that blocks shots from the front. Drops a Thai dish." },
      { id: "skeleton_motorbike", name: "Motorbike Skellie", base: "skeleton_basic", role: "melee", equipment_pool: ["rusty_sword"], armour_pool: [], xp: 16, gold: 5,
        spawn_weight: 0.6, min_level: 14, behaviour: "ride", stat_modifiers: [{ stat: "movement_speed", op: "add_pct", value: 1.6 }, { stat: "max_hp", op: "add_pct", value: 0.8 }],
        description: "A ghost motorbike taxi in an orange vest. Zooms in, running over other skellies." },
      { id: "skeleton_gong", name: "Gong Carrier", base: "skeleton_basic", role: "tank", equipment_pool: ["skull_mace"], armour_pool: ["bone_armour"], xp: 30, gold: 10,
        spawn_weight: 0.35, min_level: 18, behaviour: "gong", size: 1.4, stun: 0.5, boom_radius: 120, stat_modifiers: [{ stat: "max_hp", op: "add_pct", value: 3 }, { stat: "damage", op: "add_pct", value: 0.5 }, { stat: "movement_speed", op: "add_pct", value: -0.25 }],
        description: "A gong strike stuns Flash for a moment. It booms when it dies." },
      { id: "skeleton_buffalo", name: "Buffalo Skellie", base: "skeleton_basic", role: "tank", equipment_pool: ["skull_mace"], armour_pool: [], xp: 36, gold: 12,
        spawn_weight: 0.3, min_level: 22, behaviour: "charge", size: 1.45, charge_every: 5, charge_speed: 5, stat_modifiers: [{ stat: "max_hp", op: "add_pct", value: 4 }, { stat: "damage", op: "add_pct", value: 1 }],
        description: "Charges straight through the crowd, flattening skeletons." },
    ];
    {
      const have = {}; for (const e of D.enemies) have[e.id] = e;
      const out = D.enemies.map(e => Object.assign({}, e));
      const byOut = {}; for (const e of out) byOut[e.id] = e;
      for (const d of SKELLIES) {
        const row = byOut[d.id];
        if (row) { for (const k in d) if (row[k] === undefined) row[k] = d[k]; }
        else { const n = Object.assign({ sk_new: true }, d); out.push(n); }
      }
      D.enemies = out;
    }
    // 🎳 Strike Ball (29 Nov, Dan: "a mega thin bowling ball, really knocks over everything, but a thin
    // line"): a Gamebase "weapons" row with this id overrides it
    if (!D.weapons.strike_ball) D.weapons.strike_ball = {
      id: "strike_ball", name: "Strike Ball", damage: 40, cooldown: 3.2, range: 1400, behaviour: "lane_ball", targeting: "densest_line",
      unlock_stage: 3, starting: false, rarity: "rare", projectile_count: 1, pierce: -1, knockback: 60, projectile_speed: 1500,
      ball_radius: 13, lane_width: 30, windup: 0.35, side_kick: 0.75, tags: ["paws"],
      description: "Flash rolls a huge, heavy bowling ball down a thin lane. It never slows down and nothing in its line stays standing. Strike!",
      special_upgrades: ["a second ball", "a wider lane", "flaming ball"] };
    const set = (id, key, d) => { const r = D.settings[id]; return r && r.values && r.values[key] !== undefined ? r.values[key] : d; };
    const T = {   // global tuning knobs (game_settings row "tuning")
      // defaults = the values tuned in headless tests (1 Nov): no study -> dies in round 1-2
      enemy_hp: set("tuning", "enemy_hp", 0.4), enemy_damage: set("tuning", "enemy_damage", 0.2),
      spawn_rate: set("tuning", "spawn_rate", 3), flash_hp: set("tuning", "flash_hp", 1),
      xp: set("tuning", "xp", 1), study_power: set("tuning", "study_power", 3),
      enemy_speed: set("tuning", "enemy_speed", 1),
    };
    const S = {
      roundLen: set("rounds", "round_length", 60), stageLen: set("stages", "stage_length_seconds", 30),
      xpBase: set("levelling", "xp_base", 50), xpLin: set("levelling", "xp_linear", 25), xpSq: set("levelling", "xp_square", 5),
      choices: set("levelling", "choices_per_level", 3), minDamage: set("combat", "min_damage", 1),
      dodgeCap: set("combat", "dodge_cap", 0.75), slots: set("combat", "weapon_slots", 4),
      initial: set("spawning", "initial_enemies", 5), maxCap: set("spawning", "max_active_cap", 1000),
      skipGold: set("choices", "skip_gold", 10),
    };
    const SPN = { group_spread: set("spawning", "group_spread", 110) };
    const xpNext = L => S.xpBase + S.xpLin * L + S.xpSq * L * L;
    const MV = {   // smart movement (game_settings row "movement")
      enabled: set("movement", "enabled", true), speed: set("movement", "speed", 95),
      lookahead: set("movement", "look_ahead", 0.5), margin: set("movement", "wall_margin", 45),
      decide: set("movement", "decide_every", 0.1), prefer: set("movement", "preferred_range", 0.6),
      fear: set("movement", "fear", 1), trap: set("movement", "trap_fear", 1),
    };
    const DR = {   // the director (game_settings row "director")
      enabled: set("director", "enabled", true), low: set("director", "target_low", 0.3),
      high: set("director", "target_high", 0.65), min: set("director", "min_intensity", 1),
      max: set("director", "max_intensity", 5), up: set("director", "ramp_up", 0.03),
      down: set("director", "ramp_down", 0.25), perRound: set("director", "cap_per_round", 0.35),
      warmup: set("director", "warmup_seconds", 15), surge: set("director", "final_surge_seconds", 10),
      surgeMul: set("director", "final_surge_mult", 1.6), danger: set("director", "danger_hp", 0.3),
      dmgPow: set("director", "damage_power", 0.8), hpPow: set("director", "hp_power", 0.5),
    };

    // 🧢 soft caps (30 Nov, balance pass 4): Flash's damage stats stop running away. Each one climbs
    // as before up to its knee, then bends toward knee + room: every pick still helps, just less.
    // Crit chance stops at crit_chance_max. Off unless game_settings row "caps" has on: 1.
    const CAP = {
      on: !!set("caps", "on", 0),
      dmgK: set("caps", "damage_knee", 3), dmgR: set("caps", "damage_room", 5),
      spdK: set("caps", "attack_speed_knee", 2), spdR: set("caps", "attack_speed_room", 2),
      cntK: set("caps", "projectiles_knee", 3), cntR: set("caps", "projectiles_room", 4),
      critMax: set("caps", "crit_chance_max", 1),
      cdK: set("caps", "crit_damage_knee", 2.5), cdR: set("caps", "crit_damage_room", 2.5),
      prcK: set("caps", "pierce_knee", 4), prcR: set("caps", "pierce_room", 4),
      areaK: set("caps", "area_knee", 2), areaR: set("caps", "area_room", 2),
      // chain reactions that hurt skellies by a share of their own max HP (shatter, firecracker, gong,
      // storm and toxic deaths, superconduct): × chain_share, so tougher skellies stay tough in a crowd
      chain: set("caps", "on", 0) ? set("caps", "chain_share", 1) : 1, chainFrom: set("caps", "chain_from", 20), chainFull: set("caps", "chain_full", 40),
      // Flash's defence cuts every hit by (1 - defence): at 100% he took 1 damage a hit (immune from about
      // round 13). It bends toward defence_knee + defence_room; ignore_damage_chance stops at ignore_max
      defK: set("caps", "defence_knee", 0.4), defR: set("caps", "defence_room", 0.35), ignoreMax: set("caps", "ignore_max", 0.3),
    };
    const soft = (v, k, r) => !CAP.on || v <= k ? v : k + r * (1 - Math.exp(-(v - k) / r));
    const capCrit = c => CAP.on ? Math.min(CAP.critMax, c) : c;
    // chain reactions keep full strength through stage chain_from (the early game as pass 3 tuned it),
    // then fade to chain_share by chain_full
    const chainNow = () => { if (CAP.chain >= 1) return 1; const k = clamp((st.stage - CAP.chainFrom) / Math.max(1, CAP.chainFull - CAP.chainFrom), 0, 1); return 1 - k * (1 - CAP.chain); };

    // ---------------------------------------------------------- telemetry
    // Everything balancing needs, recorded as the run happens. The renderer
    // (or a bot runner) sends it to Gamebase; nothing here talks to a server.
    const SAMPLE_KEYS = ["t", "round", "stage", "level", "hp", "alive", "intensity", "dealt", "taken", "buffs", "danger", "rewards"];
    let tel = null, acc1 = null, accR = null;
    function telStart(weaponId) {
      tel = { v: 1, uid: (opts.uid || "run_" + Date.now().toString(36) + "_" + Math.floor(rnd() * 1e6).toString(36)),
        source: opts.source || "human", started: new Date().toISOString(), status: "running",
        data_hash: DATA_HASH, meta: opts.meta || null, arena_width: W,
        start_weapon: weaponId, mode: st.mode || "test", settings: { tuning: T, director: DR, movement: MV },
        sample_keys: SAMPLE_KEYS, samples: [], rounds: [], picks: [], dmg_by: {}, kills_by: {}, taken_by: {},
        rewards: {}, study: [], study_keys: ["t", "what", "strength"], shop: [], bosses: [], final: null };
      acc1 = { next: 1, dealt: 0, taken: 0, rewards: 0 };
      telRoundStart();
    }
    function telRoundStart() {
      accR = { round: st.round, start: st.fightT, kills: st.kills, dealt: 0, taken: 0, dangers: 0, rewards: 0,
               penalties: 0, intMax: st.intensity, level: st.level, wave: st.wave ? st.wave.row.id : null };
    }
    function telRoundEnd() {
      if (!tel || !accR) return;
      tel.rounds.push({ round: accR.round, wave: accR.wave, seconds: Math.round(st.fightT - accR.start),
        min_hp: Math.round(st.minHpRound * 100), kills: st.kills - accR.kills, dealt: Math.round(accR.dealt),
        taken: Math.round(accR.taken), dangers: accR.dangers, rewards: accR.rewards, penalties: accR.penalties,
        intensity_max: +accR.intMax.toFixed(2), level_start: accR.level, level_end: st.level,
        died: st.phase === "over" });
      accR = null;
    }
    function telSample() {
      if (!tel || st.fightT < acc1.next) return;
      acc1.next += 1;
      const f = st.flash;
      tel.samples.push([Math.round(st.fightT), st.round, st.stage, st.level, Math.round(f.hp / f.maxHp() * 100),
        st.enemies.length, +st.intensity.toFixed(2), Math.round(acc1.dealt), Math.round(acc1.taken), st.buffs.length,
        st.danger ? 1 : 0, acc1.rewards]);
      acc1.dealt = acc1.taken = acc1.rewards = 0;
      if (accR) accR.intMax = Math.max(accR.intMax, st.intensity);
    }
    const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };

    const st = {
      W, H, CX, CY, phase: "start", paused: false, speed: 1,
      t: 0, fightT: 0, roundT: 0, round: 0, stage: 1, level: 1, xp: 0, xpNext: xpNext(1), gold: 0, kills: 0,
      pending: 0, offer: null, flash: null, weapons: [], tail: false, owned: {}, buffs: [],
      enemies: [], proj: [], eproj: [], events: [], spawnAcc: 0, warning: null, streak: 0,
      runStats: null, nextId: 1, damageDone: 0, dmgBy: {}, rDmgBy: {},
      wave: null, pops: [], combo: 0, lastKillT: -9, comboMax: 0, wavesCleared: 0,
      intensity: 1, stressAvg: 0, danger: false, minHpRound: 1, moveOn: MV.enabled, directorOn: DR.enabled,
      spells: [], spellOwned: {}, zones: [], allies: [], delayed: [], tele: [], boss: null, bossDone: {}, bossesKilled: 0,
      shop: null, shield: 0, shieldMax: 0, shieldUntil: 0,
      paws: [], pickups: [], bodies: [], tumbling: [], lanes: [], skBumps: 0, fish: 0, autoEat: false, eatAt: 0, livesUsed: 0, safeUntil: 0,
      items: {}, taken: {}, kit: null, build: { counts: {}, tiers: {} },
    };
    const ev = e => { st.events.push(e); };

    // ------------------------------------------------------------- grid
    const CS = 48, GX0 = -240, GY0 = -240, GW = Math.ceil((WMAX + 480) / CS), GH = Math.ceil((H + 480) / CS);
    const head = new Int32Array(GW * GH);
    let nxt = new Int32Array(2048);
    function buildGrid() {
      head.fill(-1);
      const es = st.enemies;
      if (nxt.length < es.length) nxt = new Int32Array(es.length * 2);
      for (let i = 0; i < es.length; i++) {
        const e = es[i];
        const gx = clamp(((e.x - GX0) / CS) | 0, 0, GW - 1), gy = clamp(((e.y - GY0) / CS) | 0, 0, GH - 1);
        const c = gy * GW + gx; nxt[i] = head[c]; head[c] = i;
      }
    }
    function query(x, y, r, fn) {
      const x0 = clamp(((x - r - GX0) / CS) | 0, 0, GW - 1), x1 = clamp(((x + r - GX0) / CS) | 0, 0, GW - 1);
      const y0 = clamp(((y - r - GY0) / CS) | 0, 0, GH - 1), y1 = clamp(((y + r - GY0) / CS) | 0, 0, GH - 1);
      const es = st.enemies;
      for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
        for (let i = head[gy * GW + gx]; i !== -1; i = nxt[i]) {
          const e = es[i];
          if (!e.alive) continue;
          const dx = e.x - x, dy = e.y - y, rr = r + e.r;
          const d2 = dx * dx + dy * dy;
          if (d2 <= rr * rr) { if (fn(e, d2) === false) return; }
        }
      }
    }

    // ------------------------------------------------------------ flash
    function newFlash() {
      const b = (D.base.flash && D.base.flash.stats) || { max_hp: 150, hp_regen: 1, defence: 0.05, crit_chance: 0.05, crit_damage: 1.5, dodge: 0.05, attack_speed: 1, attack_range: 1 };
      const stats = new Stats(Object.assign({ attack_speed: 1, attack_range: 1 }, b, { damage: 0 }), true);
      const f = { x: W / 2, y: H / 2, vx: 0, vy: 0, face: 1, r: 20, stats, hp: 0, hurtT: 0, decideT: 0, gx: 0, gy: 0,
                  maxHp: () => stats.get("max_hp") * T.flash_hp };
      f.hp = f.maxHp();
      return f;
    }
    function changeMax(fn) {           // keep the gain when max HP goes up
      const before = st.flash.maxHp(); fn(); const after = st.flash.maxHp();
      if (after > before) st.flash.hp += after - before;
      st.flash.hp = Math.min(st.flash.hp, after);
    }

    // ---------------------------------------------------------- weapons
    function addWeapon(id) {
      const def = D.weapons[id]; if (!def) return null;
      const w = { uid: st.nextId++, id, def, level: 1, mods: [], cd: 0.3 + rnd() * 0.3, angle: rnd() * 6.28, slot: st.weapons.length };
      st.weapons.push(w); st.owned[id] = w;
      return w;
    }
    function wp(w) {        // a weapon's effective numbers right now
      const f = st.flash.stats, def = w.def, m = s => modSum(w.mods, s);
      const dm = m("damage"), sp = m("attack_speed"), rg = m("attack_range"), ps = m("projectile_speed"),
            cc = m("crit_chance"), cd = m("crit_damage"), kb = m("knockback"), ar = m("area"),
            pc = m("projectile_count"), pi = m("pierce"), bo = m("bounces");
      return {
        damage: (def.damage + dm.A) * soft(dm.mul * f.get("damage") * f.get("weapon_damage"), CAP.dmgK, CAP.dmgR),
        cooldown: def.cooldown / Math.max(0.05, soft(sp.mul * f.get("attack_speed"), CAP.spdK, CAP.spdR)),
        range: def.range * rg.mul * f.get("attack_range") * f.get("weapon_range"),
        speed: (def.projectile_speed || 450) * ps.mul * f.get("projectile_speed"),
        count: Math.max(1, (def.projectile_count || 1) + soft(pc.A + f.get("projectile_count"), CAP.cntK, CAP.cntR)),
        pierce: def.pierce < 0 ? -1 : (def.pierce || 0) + soft(pi.A + f.get("pierce"), CAP.prcK, CAP.prcR),
        bounces: (def.bounces || 0) + bo.A + f.get("bounces"),
        critC: capCrit(f.get("crit_chance") + cc.A), critD: soft(f.get("crit_damage") + cd.A, CAP.cdK, CAP.cdR),
        kb: ((def.knockback || 0) + kb.A) * kb.mul * f.get("knockback"),
        radius: (def.radius || 0) * soft(ar.mul * f.get("area"), CAP.areaK, CAP.areaR),
        explodeChance: f.get("explode_chance") + (def.explode_chance || 0),
      };
    }

    // -------------------------------------------------------- targeting
    function targets(mode, range, n) {
      const out = [];
      query(CX, CY, range, (e, d2) => { out.push({ e, d: Math.sqrt(d2) }); });
      if (!out.length) return [];
      const doomed = o => o.e.hp - o.e.incoming <= 0;
      let list = out;
      if (mode === "spread" || mode === "smart" || mode === "strongest") {
        const alive = out.filter(o => !doomed(o));
        if (alive.length) list = alive;
      }
      const score = {
        nearest: o => -o.d, homing: o => -o.d, area: o => -o.d, directional: o => -o.d,
        weakest: o => -o.e.hp, strongest: o => o.e.max + (o.e.elite ? 1e6 : 0),
        random: () => rnd(),
        spread: o => -o.d - o.e.incoming * 4,
        smart: o => (1 - o.d / range) * 3 + (o.e.elite ? 3 : 0) + (o.e.attacking ? 1.5 : 0) + o.e.dmg / 20,
      }[mode] || (o => -o.d);
      list.sort((a, b) => score(b) - score(a));
      return list.slice(0, n).map(o => o.e);
    }

    // ----------------------------------------------------------- damage
    // el: the hit's element (fire, ice, lightning, nuclear, steam, ...); by
    // default the element of whatever did it (a spell's element, a weapon's)
    function hitEnemy(e, base, critC, critD, kb, src, el) {
      if (!e.alive) return 0;
      el = el || ELX[src] || EL[src] || null;
      if (el && e.fx) combo(e, el, base, src);              // 🔥 on 🧊 = steam, ⚡ on 🧊 / 🔥 ...
      if (!e.alive) return 0;
      const crit = rnd() < critC;
      let dmg = base * (crit ? critD : 1), def = e.def;
      // 🛡 a shield or a food cart blocks shots that come from the front (from Flash's side);
      // blasts, zones, chains and lobbed things get round it
      if (e.front && !HO && D.weapons[src] && /projectile/.test(D.weapons[src].behaviour || "") && !/explosive|bouncing/.test(D.weapons[src].behaviour || "")) dmg *= 1 - e.front;
      if (e.elem) { if (el === e.elem || (el === "lightning" && e.elem === "storm")) dmg *= 0.5; else if (el === ELEM_WEAK[e.elem]) dmg *= 1.5; }
      if (e.fx) {
        if (e.fx.mark > st.t) dmg *= 1 + (e.fx.markB || 0.4);                 // Death Mark
        if (e.fx.curse > st.t) def = Math.max(0, def - (e.fx.curseD || 0.2));  // Bone Curse
        if ((e.fx.frozen || 0) > st.t) dmg *= 1 + ELS.shatter_bonus + st.flash.stats.get("frozen_bonus");   // frozen skeletons are brittle
      }
      dmg = Math.max(S.minDamage, Math.round(dmg * (1 - def)));
      e.hp -= dmg; e.hitT = 0.08; st.damageDone += dmg;
      // who did it, for the run and this round (the DPS breakdown between rounds)
      const by = src || "other"; st.dmgBy[by] = (st.dmgBy[by] || 0) + dmg; st.rDmgBy[by] = (st.rDmgBy[by] || 0) + dmg;
      if (tel) { add(tel.dmg_by, src || "other", dmg); acc1.dealt += dmg; if (accR) accR.dealt += dmg; }
      if (kb > 0 && !e.held) {
        const ox = HO ? HO.x : CX, oy = HO ? HO.y : CY;
        const dx = e.x - ox, dy = e.y - oy, d = Math.hypot(dx, dy) || 1;
        const k = kb * 6 / Math.max(0.6, e.size);
        e.kx += dx / d * k; e.ky += dy / d * k;
        if (SK.on) tumble(e);
      }
      // a big hit on something big (a boss or a big elite) can flash the screen
      const big = crit && e.max >= 400 && dmg >= e.max * 0.08;
      ev({ t: "hit", x: e.x, y: e.y, v: dmg, crit, src, el, big });
      const ls = st.flash.stats.get("lifesteal");
      if (ls > 0) st.flash.hp = Math.min(st.flash.maxHp(), st.flash.hp + dmg * ls);
      if (!inTick && D.weapons[src]) weaponProcs(e, base, src, el, e.hp <= 0);
      if (e.hp <= 0) kill(e, src, el, kb >= 25 || dmg >= e.max * 2.5);
      return dmg;
    }
    function explode(x, y, r, dmg, critC, critD, src, fx, power, c) {
      ev({ t: "explode", x, y, r, c });
      const prev = HO; HO = { x, y, r };
      query(x, y, r, (e, d2) => {
        hitEnemy(e, dmg, critC, critD, 4, src); if (fx) for (const id of fx) applyStatus(e, id, power, src);
        if (SK.on && e.alive && !e.held && !e.boss) blastPush(e, x, y, r, d2, 1);
      });
      HO = prev;
    }
    function kill(e, src, el, heavy) {
      if (!e.alive) return;
      e.alive = false; st.kills++;
      if (tel) add(tel.kills_by, src || "other", 1);
      st.combo = st.t - st.lastKillT < 1.2 ? st.combo + 1 : 1; st.lastKillT = st.t;
      if (st.combo > st.comboMax) st.comboMax = st.combo;
      if (e.fodder && st.wave) st.wave.killed++;
      if (e.beh || e.elem) skellyDeath(e);
      if (e.chain > 0 && st.pops.length < 400 && rnd() < e.chain) st.pops.push({ x: e.x, y: e.y, r: e.chainR, dmg: e.max * 1.2 });
      const x = e.fx, frozen = !!x && (x.frozen || 0) > st.t, burning = !!x && !!x.burn && x.burn.until > st.t;
      if (x) {
        const pl = x.plague, bu = x.burst;
        if (pl && pl.until > st.t) query(e.x, e.y, 75, o => { if (o !== e && !(o.fx && o.fx.poison && o.fx.poison.until > st.t)) {
          const x2 = fxOf(o); x2.poison = { dps: (x.poison ? x.poison.dps : 5), until: st.t + 4, src: pl.src }; x2.plague = Object.assign({}, pl); } });
        if (bu && bu.until > st.t && st.delayed.length < 200) st.delayed.push({ at: st.t + 0.05, x: e.x, y: e.y, r: bu.r, dmg: bu.dmg, src: bu.src, c: 0xc8a0ff });
        // 🔥 fire spreads: a burning skeleton that falls sets its neighbours alight
        if (burning && tok("spread", 1)) spreadFire(e, x.burn, ELS.spread_on_death);
        // 🧊 a frozen skeleton shatters, and the shards hurt (and chill) the ones close by
        if (frozen && !e.boss && tok("combo", 1)) {
          const dmg = e.max * ELS.shatter_damage * chainNow() + 6, sr = ELS.shatter_radius * Math.sqrt(e.size);
          const prev = HO; HO = { x: e.x, y: e.y, r: sr };
          query(e.x, e.y, sr, o => { if (o !== e && !o.held) { chill(o, 1); hitEnemy(o, dmg, 0, 1, 2, "shatter", "shards"); } });
          HO = prev;
        }
      }
      // how it went: the renderer gives each a funny death of its own
      const how = e.thrown ? "pins" : e.pinned > st.t ? "pins" : el === "nuclear" ? "launch"
        : frozen || el === "ice" || el === "shards" || el === "superconduct" ? "shatter"
        : el === "lightning" ? "zap" : burning || el === "fire" || el === "overload" || el === "steam" || el === "rad" ? "ash"
        : heavy && rnd() < 0.6 ? "launch" : "pop";
      if (e.boss) bossDown(e);
      const body = SK.on ? flingBody(e, src, how, heavy) : null;
      const f = st.flash.stats;
      // 🐟 a fish, now and then (always from a boss)
      if (!st.practice && !e.fodder) {
        const ch = e.boss ? 1 : e.elite ? FI.elite : FI.drop * (1 + (f.get("luck") || 0) / 100);
        for (let k = e.boss ? FI.boss : 1; k > 0; k--) if (rnd() < ch && st.pickups.length < FI.floor_max)
          st.pickups.push({ id: st.nextId++, k: "fish", x: e.x + (k - 1) * 18, y: e.y, until: st.t + FI.life, born: st.t });
      } else if (e.fodder && !st.practice && FI.horde > 0 && rnd() < FI.horde && st.pickups.length < FI.floor_max)
        st.pickups.push({ id: st.nextId++, k: "fish", x: e.x, y: e.y, until: st.t + FI.life, born: st.t });
      const dx = body ? body.vx : e.x - CX, dy = body ? body.vy : e.y - CY, dd = Math.hypot(dx, dy) || 1;
      ev({ t: "death", x: e.x, y: e.y, elite: e.elite, colour: e.colour, size: e.size, how, el, type: e.type, dx: dx / dd, dy: dy / dd,
           body: body ? body.id : 0, chain: e.skChain || 0, heavy: !!heavy, id: e.id });
      if (st.practice) return;                       // learning mode: no XP, gold or level-ups
      if (e.mapElite && st.stop && st.stop.kind === "elite" && --st.elitesLeft <= 0)     // 👑 the last elite: a big chest
        dropFind({ kind: "chest", big: true, x: clamp(e.x, B.x0 + 40, B.x1 - 40), y: clamp(e.y, B.y0 + 40, B.y1 - 40) });
      st.xp += e.xp * f.get("xp_gain") * T.xp * (1 + RT.loopReward * (st.loop || 0));
      st.gold += Math.round(e.gold * f.get("gold_gain"));
      while (st.xp >= st.xpNext) {
        st.xp -= st.xpNext; st.level++; st.pending++; st.xpNext = xpNext(st.level);
        ev({ t: "levelup", level: st.level });
      }
    }

    // ------------------------------------------------------------ firing
    function fire(w) {
      const p = wp(w), def = w.def, b = def.behaviour;
      if (b === "orbit") return true;            // orbits are always out (see updateOrbits)
      const mode = def.targeting || "nearest";
      if (b === "melee_arc" || b === "area_smash") {
        const [t] = targets("nearest", p.range, 1);
        if (!t) return false;
        const ang = Math.atan2(t.y - CY, t.x - CX);
        if (b === "melee_arc") {
          query(CX, CY, p.range, e => {
            let da = Math.abs(Math.atan2(e.y - CY, e.x - CX) - ang); if (da > Math.PI) da = 2 * Math.PI - da;
            if (da < (def.arc || 1.1)) hitEnemy(e, p.damage, p.critC, p.critD, p.kb, w.id);
          });
          ev({ t: "swing", a: ang, r: p.range, w: w.id, x: CX, y: CY, arc: def.arc || 0 });
        } else {
          const r = p.radius || 110;
          explode(t.x, t.y, r, p.damage, p.critC, p.critD, w.id);
        }
        return true;
      }
      if (b === "melee_rapid" || b === "continuous" || b === "melee_heavy") {
        const ts = targets(mode, p.range, Math.max(1, def.hits || 1)), t = ts[0];
        if (!t) return false;
        for (const o of ts) {
          hitEnemy(o, p.damage, p.critC, p.critD, b === "melee_heavy" ? Math.max(p.kb, 20) : p.kb, w.id);
          ev({ t: "stab", x: o.x, y: o.y, w: w.id });
        }
        if (b === "melee_heavy") { HO = { x: t.x, y: t.y, r: 34 }; query(t.x, t.y, 34, e => { if (e !== t) hitEnemy(e, p.damage * 0.5, 0, 1, p.kb, w.id); }); HO = null; }
        return true;
      }
      if (b === "paw_bowl") return grabOne(w, p);
      if (b === "lane_ball") return laneBall(w, p);
      // projectiles
      const n = Math.round(p.count);
      let aims;
      if (b === "spread_projectile") {
        const [t] = targets(mode, p.range, 1);
        if (!t) return false;
        const a0 = Math.atan2(t.y - CY, t.x - CX), spread = 0.22;
        aims = []; for (let i = 0; i < n; i++) aims.push({ a: a0 + (i - (n - 1) / 2) * spread, t: i === (n >> 1) ? t : null });
      } else {
        const ts = targets(mode, p.range, n);
        if (!ts.length) return false;
        aims = []; for (let i = 0; i < n; i++) { const t = ts[i % ts.length]; aims.push({ a: Math.atan2(t.y - CY, t.x - CX) + (i >= ts.length ? (rnd() - 0.5) * 0.3 : 0), t }); }
      }
      for (const a of aims) {
        if (a.t) a.t.incoming += p.damage;
        st.proj.push({
          x: CX, y: CY, vx: Math.cos(a.a) * p.speed, vy: Math.sin(a.a) * p.speed, r: 7, w: w.id, b,
          dmg: p.damage, critC: p.critC, critD: p.critD, kb: p.kb, pierce: b === "returning_projectile" ? -1 : p.pierce,
          bounces: b === "bouncing_projectile" ? Math.max(1, p.bounces) : 0, radius: p.radius || 60,
          life: p.range / p.speed, back: false, hit: new Set(), target: a.t, expl: p.explodeChance,
          speed: p.speed, alive: true,
        });
      }
      ev({ t: "fire", w: w.id });
      return true;
    }

    // ---- 🐾 paws (Dan: "paws that grab and throw skeletons"): Flash's paw
    // reaches out, grabs one, winds up and bowls it into the thickest part of
    // the crowd. Everything it rolls through is hit and sent flying like pins.
    function grabOne(w, p) {
      if (st.paws.some(q => q.w === w.uid)) return false;          // one throw at a time per paw
      const def = w.def;
      let t = null, bd = 1e12;
      query(CX, CY, p.range, (e, d2) => { if (!e.boss && !e.held && e.size <= 1.6 && d2 < bd) { bd = d2; t = e; } });
      if (!t) return false;
      // which way: the line through the most skeletons
      const reach = (def.throw_range || 420) * p.range / Math.max(1, def.range || 140);
      let best = 0, bn = -1;
      for (let k = 0; k < 16; k++) {
        const a = k * Math.PI / 8, ca = Math.cos(a), sa = Math.sin(a);
        let n = 0;
        for (let s = 1; s <= 5; s++) { const d = s * reach / 5; n += countNear(t.x + ca * d, t.y + sa * d, 34); }
        if (n > bn) { bn = n; best = a; }
      }
      t.held = true; t.attacking = false; t.kx = t.ky = 0;
      st.paws.push({ w: w.uid, wid: w.id, e: t, phase: "grab", t: def.hold || 0.32, a: best, dmg: p.damage, critC: p.critC, critD: p.critD,
                     kb: Math.max(p.kb, 30), speed: def.throw_speed || 520, left: reach, hit: new Set([t.id]), pins: 0, sx: t.x, sy: t.y });
      ev({ t: "paw", k: "grab", id: t.id, x: t.x, y: t.y });
      return true;
    }
    function updatePaws(dt) {
      if (!st.paws.length) return;
      for (const q of st.paws) {
        const e = q.e;
        if (!e.alive) { q.done = true; continue; }
        if (q.phase === "grab") {
          // pulled in beside Flash, on the far side from where it's going (the wind-up)
          q.t -= dt;
          const tx = CX - Math.cos(q.a) * 30, ty = CY - Math.sin(q.a) * 30, k = Math.min(1, dt * 12);
          e.x += (tx - e.x) * k; e.y += (ty - e.y) * k;
          if (q.t <= 0) { q.phase = "roll"; e.thrown = true; e.spin = 0; ev({ t: "paw", k: "throw", id: e.id, x: e.x, y: e.y, a: q.a }); }
          continue;
        }
        const step = q.speed * dt, ca = Math.cos(q.a), sa = Math.sin(q.a);
        e.x += ca * step; e.y += sa * step; q.left -= step;
        query(e.x, e.y, e.r + 6, o => {
          if (q.hit.has(o.id) || o.held) return;
          q.hit.add(o.id); q.pins++;
          o.pinned = st.t + 0.6;                                   // if it dies now, it goes flying like a pin
          // knocked sideways off the ball's path, and back a little
          const side = ((o.x - e.x) * -sa + (o.y - e.y) * ca) >= 0 ? 1 : -1, f = q.kb * 7 / Math.max(0.6, o.size);
          o.kx += (-sa * side * 0.9 + ca * 0.5) * f; o.ky += (ca * side * 0.9 + sa * 0.5) * f;
          hitEnemy(o, q.dmg, q.critC, q.critD, 0, q.wid);
        });
        const out = e.x < -60 || e.x > W + 60 || e.y < -60 || e.y > H + 60;
        if (q.left <= 0 || out) {
          if (q.pins >= FEEL.strike) { ev({ t: "strike", x: e.x, y: e.y, n: q.pins }); if (q.pins >= FEEL.strike * 2) ev({ t: "big", k: "strike", x: e.x, y: e.y }); }
          // the ball is spent: it smashes (the big ones just take a lot of damage)
          e.held = false; e.thrown = false;
          if (e.size > 1.25) { hitEnemy(e, q.dmg * 3, 0, 1, 0, q.wid); e.pinned = st.t + 0.3; }
          else { e.thrown = true; hitEnemy(e, e.hp + 1, 0, 1, 0, q.wid); e.thrown = false; }
          if (e.alive && out) { e.x = clamp(e.x, -20, W + 20); e.y = clamp(e.y, -20, H + 20); }
          q.done = true;
        }
      }
      st.paws = st.paws.filter(q => !q.done);
      for (const q of st.paws) if (!q.e.alive) q.e.held = false;
    }

    function updateOrbits(dt) {
      for (const w of st.weapons) {
        if (w.def.behaviour !== "orbit") continue;
        const p = wp(w), n = Math.round(p.count) + 1, rad = Math.max(40, p.range * 0.8);
        w.angle += dt * 2.6 * (1 + (p.cooldown < 0.5 ? 0.5 : 0));
        w.blades = [];
        for (let i = 0; i < n; i++) {
          const a = w.angle + i * 6.283 / n, bx = CX + Math.cos(a) * rad, by = CY + Math.sin(a) * rad;
          w.blades.push({ x: bx, y: by, a });
          query(bx, by, 16 + (p.radius ? p.radius * 0.3 : 0), e => {
            const k = "o" + w.uid;
            if ((e[k] || 0) > st.t) return;
            e[k] = st.t + p.cooldown;
            hitEnemy(e, p.damage, p.critC, p.critD, p.kb, w.id);
          });
        }
      }
    }

    function updateProjectiles(dt) {
      for (const pr of st.proj) {
        if (!pr.alive) continue;
        if (pr.b === "returning_projectile" && pr.back) {
          const dx = CX - pr.x, dy = CY - pr.y, d = Math.hypot(dx, dy);
          if (d < 20) { pr.alive = false; continue; }
          pr.vx = dx / d * pr.speed; pr.vy = dy / d * pr.speed;
        } else if ((pr.b === "projectile" || pr.homing) && pr.target && pr.target.alive && (pr.homing || (pr.w && D.weapons[pr.w] && D.weapons[pr.w].targeting === "homing"))) {
          const dx = pr.target.x - pr.x, dy = pr.target.y - pr.y, d = Math.hypot(dx, dy) || 1;
          pr.vx = dx / d * pr.speed; pr.vy = dy / d * pr.speed;
        }
        pr.x += pr.vx * dt; pr.y += pr.vy * dt;
        pr.life -= dt;
        if (pr.life <= 0) {
          if (pr.b === "returning_projectile" && !pr.back) { pr.back = true; pr.hit.clear(); pr.life = 99; }
          else { pr.alive = false; if (pr.target) pr.target.incoming = Math.max(0, pr.target.incoming - pr.dmg); continue; }
        }
        query(pr.x, pr.y, pr.r, e => {
          if (pr.hit.has(e.id)) return;
          pr.hit.add(e.id);
          if (e === pr.target) { e.incoming = Math.max(0, e.incoming - pr.dmg); pr.target = null; }
          { const sp = Math.hypot(pr.vx, pr.vy) || 1; HOP.x = e.x - pr.vx / sp * 30; HOP.y = e.y - pr.vy / sp * 30; HOP.r = 0; HO = HOP; }
          hitEnemy(e, pr.dmg, pr.critC, pr.critD, pr.kb, pr.w);
          HO = null;
          if (pr.fx) for (const id of pr.fx) applyStatus(e, id, pr.power, pr.w, pr.chance);
          if (pr.b === "explosive_projectile" || (pr.expl > 0 && rnd() < pr.expl)) {
            explode(pr.x, pr.y, pr.radius, pr.dmg * 0.6, pr.critC, pr.critD, pr.w, pr.fx, pr.power, pr.c);
            if (pr.b === "explosive_projectile") { pr.alive = false; return false; }
          }
          if (pr.b === "bouncing_projectile") {
            if (pr.bounces-- <= 0) { pr.alive = false; return false; }
            let best = null, bd = 1e9;
            query(pr.x, pr.y, 220, (o, d2) => { if (!pr.hit.has(o.id) && d2 < bd) { bd = d2; best = o; } });
            if (!best) { pr.alive = false; return false; }
            const dx = best.x - pr.x, dy = best.y - pr.y, d = Math.hypot(dx, dy) || 1;
            pr.vx = dx / d * pr.speed; pr.vy = dy / d * pr.speed; pr.life = 1;
            return false;
          }
          if (pr.pierce >= 0) {
            if (pr.pierce-- <= 0) { pr.alive = false; return false; }
          }
        });
      }
      st.proj = st.proj.filter(p => p.alive);
    }

    // ------------------------------------------------------------ enemies
    function lerpStage(rows, key, stage) {
      // smooth curve between table rows (geometric for multipliers)
      if (!rows.length) return 1;
      const sorted = rows.slice().sort((a, b) => a.from_stage - b.from_stage);
      for (let i = 0; i < sorted.length; i++) {
        const r = sorted[i], nx = sorted[i + 1];
        const to = r.to_stage == null ? Infinity : r.to_stage;
        if (stage >= r.from_stage && stage <= to) {
          if (r.to_stage == null) return r[key] * Math.pow(1 + (r.growth_per_stage || 0), stage - r.from_stage);
          if (!nx) return r[key];
          const k = (stage - r.from_stage) / Math.max(1, nx.from_stage - r.from_stage);
          return r[key] * Math.pow(nx[key] / r[key], k);
        }
      }
      return sorted[sorted.length - 1][key];
    }
    function spawnParams(stage) {
      const rows = D.spawn;
      if (!rows.length) return { interval: 2, min: 1, max: 1, target: 40 };
      let a = rows[0], b = rows[rows.length - 1];
      for (let i = 0; i < rows.length - 1; i++) if (stage >= rows[i].stage && stage <= rows[i + 1].stage) { a = rows[i]; b = rows[i + 1]; break; }
      if (stage >= rows[rows.length - 1].stage) a = b = rows[rows.length - 1];
      const k = a === b ? 0 : (stage - a.stage) / (b.stage - a.stage);
      const L = (x, y) => x + (y - x) * k;
      return { interval: L(a.spawn_interval, b.spawn_interval), min: Math.round(L(a.per_spawn_min, b.per_spawn_min)),
               max: Math.round(L(a.per_spawn_max, b.per_spawn_max)), target: L(a.active_target, b.active_target) };
    }
    function mixFor(stage) {
      const row = D.mix.find(r => stage >= r.from_stage && (r.to_stage == null || stage <= r.to_stage)) || D.mix[D.mix.length - 1];
      let pool = D.enemies;
      if (row && row.enemies && !row.enemies.includes("*")) pool = D.enemies.filter(e => row.enemies.includes(e.id) || e.sk_new);
      pool = pool.filter(e => (e.min_level || 1) <= Math.max(stage, 1)) || pool;
      return { pool: pool.length ? pool : D.enemies, elite: row ? row.elite_chance || 0 : 0 };
    }
    const pickWeighted = (list, w) => {
      let tot = 0; for (const x of list) tot += w(x);
      let r = rnd() * tot; for (const x of list) { r -= w(x); if (r <= 0) return x; }
      return list[list.length - 1];
    };
    const pickOne = arr => arr && arr.length ? arr[(rnd() * arr.length) | 0] : null;

    // Archers and other shooters (3 Nov balance pass): they stood at 300 range,
    // out of reach of every melee weapon, and did 75-90% of the damage in
    // Dan's runs. Tunable in Game settings > combat:
    //   ranged_max_share  at most this share of the live skeletons shoot
    //   ranged_damage     their shots' damage (x)
    //   ranged_range      how far away they stop to shoot (x)
    //   arrow_speed       how fast their shots fly (slower = Flash dodges more)
    const RG = { share: set("combat", "ranged_max_share", 1), dmg: set("combat", "ranged_damage", 1),
                 range: set("combat", "ranged_range", 1), arrow: set("combat", "arrow_speed", 240) };
    function spawnEnemy(forceElite, defId, at) {
      if (st.enemies.length >= S.maxCap) return null;
      const { pool, elite } = mixFor(st.stage);
      let def = (defId && D.enemies.find(x => x.id === defId)) || pickWeighted(pool, locWeight);
      if (def && !defId && RG.share < 1 && /ranged|caster/.test(def.role || "")) {
        let n = 0; for (const o of st.enemies) if (o.alive && o.ranged) n++;
        if (n >= Math.max(2, RG.share * locRanged() * st.enemies.length)) { const melee = pool.filter(e => !/ranged|caster/.test(e.role || "")); if (melee.length) def = pickWeighted(melee, locWeight); }
      }
      if (!def) return null;
      const base = (D.base[def.base] && D.base[def.base].stats) || { max_hp: 40, damage: 5, attack_speed: 1, movement_speed: 60, attack_range: 60 };
      const s = new Stats(base, false);
      const eq = [pickOne(def.equipment_pool), rnd() < 0.5 ? pickOne(def.armour_pool) : null,
                  rnd() < 0.3 ? pickOne(def.accessory_pool) : null].filter(Boolean);
      for (const id of eq) if (D.equip[id]) s.add(D.equip[id].modifiers, id);
      if (def.stat_modifiers) s.add(def.stat_modifiers, "def");
      let isElite = forceElite || rnd() < elite, mod = null, size = 1;
      if (isElite && D.elites.length) {
        mod = pickOne(D.elites); s.add(mod.effects, "elite"); size = mod.size_scale || 1.35;
      }
      const loopK = st.loop || 0;              // 🗺 each loop of a map: tougher skellies
      const hpMul = lerpStage(D.scaling, "hp_mult", st.stage) * T.enemy_hp * Math.pow(st.intensity, DR.hpPow) * (1 + RT.loopHp * loopK);
      const dmgMul = lerpStage(D.scaling, "damage_mult", st.stage) * T.enemy_damage * (1 + RT.loopDmg * loopK);
      // spawn just outside the arena (56: a whole skellie, so none stands half in view at the edge)
      const side = (rnd() * 4) | 0, m = 56;
      let x, y;
      if (side === 0) { x = rnd() * W; y = -m; } else if (side === 1) { x = W + m; y = rnd() * H; }
      else if (side === 2) { x = rnd() * W; y = H + m; } else { x = -m; y = rnd() * H; }
      if (at) { x = at.x; y = at.y; }
      const role = def.role || "melee";
      const ranged = role === "ranged" || role === "caster";
      const e = {
        id: st.nextId++, type: def.id, role, ranged, x, y, kx: 0, ky: 0, alive: true, elite: isElite,
        eliteMod: mod ? mod.id : null, size,
        r: 11 * Math.sqrt(size), max: Math.max(1, s.get("max_hp") * hpMul), dmg: s.get("damage") * dmgMul * (ranged ? RG.dmg : 1),
        atkSpd: Math.max(0.1, s.get("attack_speed")), range: Math.max(40, s.get("attack_range") * (ranged ? RG.range : 1)),
        speed: Math.max(10, s.get("movement_speed") || 60) * T.enemy_speed * (isElite && mod && mod.id === "swift" ? 1 : 1),
        def: s.get("defence"), regen: s.get("hp_regen") + (mod && mod.id === "regenerating" ? 0.05 * s.get("max_hp") * hpMul : 0),
        lifesteal: s.get("lifesteal"), atkT: 0.5 + rnd(), attacking: false, incoming: 0, hitT: 0,
        xp: (def.xp || 5) * (isElite ? 5 : 1), gold: (def.gold || 1) * (isElite ? 5 : 1),
        colour: TYPE_COLOURS[def.id] || ENEMY_COLOURS[role] || 0xe8e2d0, explodes: !!(mod && mod.on_death && mod.on_death.length),
      };
      e.hp = e.max;
      if (def.behaviour) {                       // 💀 the 12 Skellies
        e.beh = def.behaviour; e.bd = def;
        const sz = def.size || 1; if (sz !== 1) { e.size *= sz; e.r = 11 * Math.sqrt(e.size); }
        if (def.front) e.front = def.front;
        if (def.reach) e.reachX = def.reach;
        e.bt = 1 + rnd() * 2;                    // its own timer (lunges, charges)
      }
      // ⚡ an element (the route map's stop leans one way: about 1 in 5 carry it)
      const elWant = st.stop && st.stop.el;
      if (elWant && !e.boss && rnd() < SKEL.el_share) { e.elem = elWant; e.colour = ELEM_COLOUR[elWant]; }
      st.enemies.push(e);
      return e;
    }
    const SKEL = { el_share: set("skellies", "element_share", 0.2), stun_cap: set("skellies", "stun_max", 0.6) };
    const ELEM_COLOUR = { fire: 0xff9a5a, ice: 0x9adcff, storm: 0xc8a0ff, toxic: 0x9aff7a };
    const ELEM_WEAK = { fire: "ice", ice: "fire", storm: "ice", toxic: "fire" };

    // ------------------------------------------------------- mega waves
    function waveFor(round) {
      let best = null;
      for (const w of D.waves) {
        if (w.ambush) continue;                      // ambushes come mid-round, by chance (nextRound)
        const hit = round === w.from_round || (w.every_rounds > 0 && round > w.from_round && (round - w.from_round) % w.every_rounds === 0);
        if (hit && (!best || w.total > best.total)) best = w;
      }
      return best;
    }
    function startWave(row) {
      const r = Object.assign({ name: "Mega wave", total: 5000, max_alive: 1000, spawn_per_second: 160, hp_mult: 0.3,
        damage_mult: 0.35, speed_mult: 1.15, xp_each: 0.4, gold_chance: 0.08, chain_chance: 0.35, chain_radius: 42,
        colour: "#e8e2d0" }, row || {});
      // parts: back-to-back waves of `total` each (Dan: "mega hordes, like 5x 10k")
      const parts = Math.max(1, r.parts || 1);
      const side0 = (rnd() * 4) | 0;
      st.wave = { row: r, total: r.total * parts, partSize: r.total, parts, part: 1, spawned: 0, killed: 0, acc: 0, side: side0, nextSide: nextSideFrom(side0), sideT: 0,
                  sideEvery: r.side_every || 2.2, pause: 0, t: 0, ambush: !!r.ambush };
      // an ambush has no warning (Dan: "shock hordes, like 10k block.. no warning"): a ring
      // closes in around Flash at once, and the banner only comes when it's already there
      if (r.ambush) {
        const n = Math.min(st.wave.total, aliveCap, Math.round((r.burst || r.max_alive) * aliveScale()));
        for (let i = 0; i < n; i++) spawnFodder(0, true);
        ev({ t: "ambush", name: r.name, total: st.wave.total, banner: r.banner || `😱 AMBUSH! ${st.wave.total.toLocaleString()} skeletons` });
      } else ev({ t: "mega_start", name: r.name, total: st.wave.total, parts, banner: r.banner || `💀 ${r.name}! ${st.wave.total.toLocaleString()} skeletons` });
    }
    // how many skeletons this device keeps on screen at once, as a share of the
    // data's max_alive (the game sets it from ⚙ Effects quality)
    let aliveK = 1, aliveCap = Infinity;
    const aliveScale = () => aliveK;
    // the side the next front comes from, picked ahead so the game can warn about it
    const nextSideFrom = s0 => (s0 + 1 + ((rnd() * 3) | 0)) % 4;
    function spawnFodder(side, ring) {
      const w = st.wave, r = w.row;
      const base = (D.base.skeleton_basic && D.base.skeleton_basic.stats) || { max_hp: 40, damage: 5, attack_speed: 1, movement_speed: 60, attack_range: 60 };
      const hpMul = lerpStage(D.scaling, "hp_mult", st.stage) * T.enemy_hp * r.hp_mult * Math.pow(st.intensity, DR.hpPow);
      const dmgMul = lerpStage(D.scaling, "damage_mult", st.stage) * T.enemy_damage * r.damage_mult;
      // a thick front rolling in from one side
      const depth = 20 + rnd() * 160;
      let x, y;
      if (ring) {                    // the ambush ring: all around Flash, thick
        // close enough to see the whole ring on screen, thick
        const a = rnd() * 6.283, rr = Math.min(W, H) * (0.3 + rnd() * 0.24);
        x = Math.max(-30, Math.min(W + 30, CX + Math.cos(a) * rr)); y = Math.max(-30, Math.min(H + 30, CY + Math.sin(a) * rr));
      } else if (side === 0) { x = rnd() * W; y = -depth; } else if (side === 1) { x = W + depth; y = rnd() * H; }
      else if (side === 2) { x = rnd() * W; y = H + depth; } else { x = -depth; y = rnd() * H; }
      const max = Math.max(1, (base.max_hp || 40) * hpMul);
      st.enemies.push({
        id: st.nextId++, type: "fodder", role: "melee", ranged: false, x, y, kx: 0, ky: 0, alive: true, elite: false,
        size: 0.85, r: 9.5, max, hp: max, dmg: (base.damage || 5) * dmgMul, atkSpd: base.attack_speed || 1,
        range: base.attack_range || 60, speed: (base.movement_speed || 60) * r.speed_mult * T.enemy_speed * (0.85 + rnd() * 0.3),
        def: 0, regen: 0, lifesteal: 0, atkT: 0.5 + rnd(), attacking: false, incoming: 0, hitT: 0,
        xp: r.xp_each, gold: rnd() < r.gold_chance ? 1 : 0, colour: parseInt(String(r.colour).slice(1), 16) || 0xe8e2d0,
        fodder: true, chain: r.chain_chance, chainR: r.chain_radius, explodes: false, wob: rnd() * 6.28,
      });
      w.spawned++;
    }
    function updateWave(dt) {
      const w = st.wave, r = w.row;
      w.t += dt; w.sideT += dt;
      // a breather between the waves of a set (part_gap), then the next one; the
      // front stays put meanwhile, on the side the countdown points at
      if (w.pause > 0) {
        w.sideT = 0;
        w.pause -= dt;
        if (w.pause <= 0) { w.pause = 0; w.part++; w.sideT = 0; ev({ t: "mega_part", name: r.name, part: w.part, parts: w.parts, total: w.partSize, side: w.side }); }
        return;
      }
      if (w.sideT > w.sideEvery) { w.sideT = 0; w.side = w.nextSide; w.nextSide = nextSideFrom(w.side); }
      if (w.spawned < w.total) {
        // the next wave of a back-to-back set: straight on, or after a breather
        if (w.parts > 1 && w.spawned >= w.part * w.partSize && w.part < w.parts) {
          if (r.part_gap > 0) { w.pause = r.part_gap; w.side = w.nextSide; w.nextSide = nextSideFrom(w.side); ev({ t: "mega_gap", name: r.name, part: w.part + 1, parts: w.parts, gap: r.part_gap, side: w.side }); return; }
          w.part++; ev({ t: "mega_part", name: r.name, part: w.part, parts: w.parts, total: w.partSize, side: w.side });
        }
        w.acc += dt * r.spawn_per_second;
        const room = Math.min(aliveCap, Math.round(r.max_alive * aliveScale())) - st.enemies.length;
        let n = Math.min(Math.floor(w.acc), room, w.total - w.spawned);
        if (n > 0) { w.acc -= n; while (n-- > 0) spawnFodder(rnd() < 0.8 ? w.side : (rnd() * 4) | 0); }
        if (w.acc > r.spawn_per_second) w.acc = r.spawn_per_second;    // don't bank forever while the screen is full
      } else if (st.enemies.length && st.enemies.length <= Math.max(8, w.total * 0.02)) {
        w.stragT = (w.stragT || 0) + dt;                   // the last few stop hanging back and charge
        if (w.stragT > 5 && !w.rushed) { w.rushed = true; for (const e of st.enemies) { e.ranged = false; e.speed *= 1.6; } ev({ t: "rush" }); }
        // 30 Nov: one stuck where Flash can't reach would hold the round forever; after 25 s the last ones fall
        if (w.stragT > 25) for (const e of st.enemies.slice()) if (e.alive && !e.boss) kill(e, "straggler", null, true);
      } else if (!st.enemies.length || (w.ambush && w.spawned >= w.total && st.enemies.length <= 3)) {
        ev({ t: "mega_end", name: r.name, total: w.total, time: w.t, ambush: w.ambush });
        st.wavesCleared++;
        st.wave = null;
        // an ambush comes in the middle of a round: the round carries on to its end
        if (!w.ambush || st.roundT >= S.roundLen) endRound();
      }
    }
    function processPops() {
      if (!st.pops.length) return;
      const list = st.pops; st.pops = [];
      let n = 0;
      for (const p of list) {
        if (n++ > 150) break;
        ev({ t: "pop", x: p.x, y: p.y, r: p.r });
        HO = { x: p.x, y: p.y, r: p.r };
        query(p.x, p.y, p.r, e => { hitEnemy(e, p.dmg, 0, 1, 2, "chain"); });
        HO = null;
      }
    }

    function hurtFlash(dmg, e) {
      if (st.god || st.practice || st.t < st.safeUntil) return;
      dmg *= Math.pow(st.intensity, DR.dmgPow);
      if (st.mode === "learn") dmg *= LEARN_DMG;          // 1 (normal) unless set
      const f = st.flash, s = f.stats;
      if (rnd() < Math.min(s.get("dodge"), S.dodgeCap)) { ev({ t: "dodge" }); return; }
      if (rnd() < (CAP.on ? Math.min(CAP.ignoreMax, s.get("ignore_damage_chance")) : s.get("ignore_damage_chance"))) { ev({ t: "dodge" }); return; }
      let d = Math.max(S.minDamage, dmg * (1 - soft(s.get("defence"), CAP.defK, CAP.defR)));
      if (st.shield > 0 && st.shieldUntil > st.t) {             // Magic Shield soaks it first
        const soak = Math.min(st.shield, d); st.shield -= soak; d -= soak;
        ev({ t: "shield_hit", left: st.shield });
        if (d <= 0) return;
      }
      f.hp -= d; f.hurtT = 0.15;
      if (st.mode === "learn" && LEARN_FLOOR > 0) f.hp = Math.max(f.hp, f.maxHp() * LEARN_FLOOR);   // off unless set
      const who = e ? (e.elite ? "elite_" + e.type : e.type) : "explosion";
      st.lastHitBy = who;
      if (tel) { add(tel.taken_by, who, d); acc1.taken += d; if (accR) accR.taken += d; }
      ev({ t: "hurt", v: Math.round(d) });
      if (e && e.alive) {
        const th = s.get("thorns") + d * s.get("thorns_pct");
        if (th > 0) hitEnemy(e, th, 0, 1, 0, "thorns");
      }
      if (f.hp <= 0 && !nineLives()) gameOver();
    }
    // 😼 Nine Lives (a rare item): once per charm, Flash gets back up instead of falling
    function livesLeft() { return Math.max(0, Math.floor(st.flash.stats.get("nine_lives") + 1e-6) - st.livesUsed); }
    function nineLives() {
      if (livesLeft() <= 0) return false;
      st.livesUsed++;
      const f = st.flash; f.hp = f.maxHp() * FEEL.revive_hp; f.hurtT = 0;
      st.safeUntil = st.t + FEEL.revive_safe;
      // he springs up and everything close is thrown back
      query(CX, CY, FEEL.revive_radius, (e, d2) => {
        hitEnemy(e, FEEL.revive_damage + 4 * st.level, 0, 1, 0, "nine_lives", "holy");
        if (e.alive && !e.boss) { const d = Math.sqrt(d2) || 1, k = 700 * (1 - d / (FEEL.revive_radius + 40)) / e.size; e.kx += (e.x - CX) / d * k; e.ky += (e.y - CY) / d * k; }
      });
      st.eproj = [];
      if (tel) (tel.revives = tel.revives || []).push(Math.round(st.fightT));
      ev({ t: "revive", x: CX, y: CY, left: livesLeft(), r: FEEL.revive_radius });
      ev({ t: "big", k: "revive", x: CX, y: CY });
      return true;
    }
    // ---- 🐟 fish: picked up when Flash is close (if he has room), eaten by a tap, H, or by himself
    function updatePickups(dt) {
      if (!st.pickups.length && !(st.autoEat && st.fish)) return;
      const f = st.flash, mag = FI.magnet * Math.max(1, f.stats.get("pickup_range"));
      for (const p of st.pickups) {
        if (st.t > p.until) { p.gone = true; ev({ t: "fish", k: "lost", x: p.x, y: p.y }); continue; }
        if (st.fish >= FI.carry) continue;                       // his arms are full
        const dx = CX - p.x, dy = CY - p.y, d = Math.hypot(dx, dy) || 1;
        if (d < 22) { p.gone = true; st.fish++; ev({ t: "fish", k: "got", x: p.x, y: p.y, n: st.fish }); continue; }
        if (d < mag) { const v = Math.min(d, (240 + (mag - d) * 4) * dt); p.x += dx / d * v; p.y += dy / d * v; }
      }
      st.pickups = st.pickups.filter(p => !p.gone);
      if (st.autoEat && st.fish > 0 && f.hp / f.maxHp() < FI.auto_below && st.t >= st.eatAt) eatFish(true);
    }
    function eatFish(auto) {
      const f = st.flash;
      if (!f || st.fish <= 0 || (st.phase !== "fight" && st.phase !== "break") || f.hp >= f.maxHp() - 0.5) return false;
      if (st.phase === "fight" && st.t < st.eatAt) return false;       // one at a time (eat_gap)
      st.fish--; st.eatAt = st.t + FI.eat_gap;
      const was = f.hp; f.hp = Math.min(f.maxHp(), f.hp + f.maxHp() * FI.heal * f.stats.get("healing_power"));
      if (tel) add(tel.fish = tel.fish || {}, auto ? "auto" : "eaten", 1);
      ev({ t: "fish", k: "eat", auto: !!auto, heal: Math.round(f.hp - was), n: st.fish });
      return true;
    }

    // ---- props that stand in the way (the renderer's prop layout sends them: pillars, walls, trees).
    // Each is an ellipse round the prop's feet; skeletons and Flash are pushed out of it and slide
    // round it towards Flash.
    let OBS = [];
    function pushOut(o, r, dt, sp, tx, ty) {
      for (const b of OBS) {
        const ax = b.rx + r, ay = b.ry + r * 0.6, dx = o.x - b.x, dy = o.y - b.y;
        if (dx > ax || dx < -ax || dy > ay || dy < -ay) continue;
        const q = (dx / ax) ** 2 + (dy / ay) ** 2;
        if (q >= 1) continue;
        const k = 1 / Math.sqrt(q || 1e-4);
        o.x = b.x + dx * k; o.y = b.y + dy * k;
        if (sp) {            // slide round it, whichever way is shorter to the target
          const nx = dx / ax, ny = dy / ay, nl = Math.hypot(nx, ny) || 1;
          let txn = -ny / nl, tyn = nx / nl;
          if (txn * (tx - o.x) + tyn * (ty - o.y) < 0) { txn = -txn; tyn = -tyn; }
          o.x += txn * sp * dt * 0.7; o.y += tyn * sp * dt * 0.7;
        }
      }
    }
    let DANCE_K = 1.35, LANTERN_K = 0.35;
    function auras() {
      // 💃 dancers speed up the skellies round them; 🏮 lanterns make them hit harder
      for (const e of st.enemies) {
        if (!e.alive || (e.beh !== "dance" && e.beh !== "lantern")) continue;
        const dance = e.beh === "dance", r = dance ? e.bd.dance_radius || 130 : e.bd.light_radius || 140;
        if (dance) DANCE_K = e.bd.dance_speed || 1.35; else LANTERN_K = e.bd.light_damage || 0.35;
        query(e.x, e.y, r, o => { if (dance) o.danceT = st.t + 0.3; else o.litT = st.t + 0.3; });
      }
    }
    function skellyMove(e, dt) {
      const b = e.beh, bd = e.bd;
      e.bt -= dt;
      if (b === "lunge") {                       // 🦵 Muay Thai: a flying-knee lunge to close the gap
        if (e.lungeT > 0) { e.lungeT -= dt; return bd.lunge_speed || 4; }
        if (e.bt <= 0 && Math.hypot(CX - e.x, CY - e.y) < (bd.lunge_range || 150)) { e.bt = bd.lunge_every || 2.6; e.lungeT = 0.3; ev({ t: "sk", k: "lunge", id: e.id, x: e.x, y: e.y }); return bd.lunge_speed || 4; }
      } else if (b === "charge") {               // 🐃 Buffalo: charges in a straight line, flattening skellies
        if (e.chargeT > 0) {
          e.chargeT -= dt;
          const sp = e.speed * (bd.charge_speed || 5);
          e.x += e.cvx * sp * dt; e.y += e.cvy * sp * dt;
          query(e.x, e.y, e.r + 12, o => { if (o === e || o.boss || o.held) return; o.kx += -e.cvy * 260 * (rnd() < 0.5 ? 1 : -1) + e.cvx * 120; o.ky += e.cvx * 260 * (rnd() < 0.5 ? 1 : -1) + e.cvy * 120; if (o.alive && !o.big) hitEnemy(o, o.max * 0.5, 0, 1, 0, "buffalo"); });
          if (Math.hypot(CX - e.x, CY - e.y) < st.flash.r + e.r) { hurtFlash(e.dmg * 1.5, e); e.chargeT = 0; }
          return 0;
        }
        if (e.bt <= 0) { const dx = CX - e.x, dy = CY - e.y, d = Math.hypot(dx, dy) || 1; if (d < 520) { e.bt = bd.charge_every || 5; e.chargeT = Math.min(1.4, d / (e.speed * (bd.charge_speed || 5)) + 0.25); e.cvx = dx / d; e.cvy = dy / d; ev({ t: "sk", k: "charge", id: e.id, x: e.x, y: e.y, dx: e.cvx, dy: e.cvy }); return 0; } }
        if (e.bt > (bd.charge_every || 5) - 0.6) return 0.2;            // a snort and a scrape before it goes
      } else if (b === "ride") {                 // 🛵 Motorbike: zooms in, knocking skellies aside
        query(e.x, e.y, e.r + 8, o => { if (o === e || o.boss || o.held) return; const dx = o.x - e.x, dy = o.y - e.y, dd = Math.hypot(dx, dy) || 1; o.kx += dx / dd * 220; o.ky += dy / dd * 220; });
      }
      return 1;
    }
    function stunFlash(t, e) {
      const f = st.flash; if (st.god || st.t < st.safeUntil) return;
      if (rnd() < (f.stats.get("stun_resist") || 0)) return;
      f.stunT = Math.min(SKEL.stun_cap, Math.max(f.stunT || 0, t));
      ev({ t: "sk", k: "stun", x: f.x, y: f.y, by: e ? e.type : null });
    }
    // an elemental skellie's hit on Flash
    function elemHit(e) {
      const f = st.flash;
      if (e.elem === "fire") f.dot = { dps: e.dmg * 0.35, until: st.t + 3, el: "fire" };
      else if (e.elem === "toxic") f.dot = { dps: e.dmg * 0.25, until: st.t + 5, el: "toxic" };
      else if (e.elem === "ice") f.slowAtkT = st.t + 1.5;
      else if (e.elem === "storm") stunFlash(0.15, e);
    }
    // 🧨 a firecracker goes off: Flash if he's close, and its neighbours either way
    function skellyBlast(e) {
      const bd = e.bd || {}, r = bd.blast_radius || 70;
      if (Math.hypot(CX - e.x, CY - e.y) < r + st.flash.r * 0.5) hurtFlash(e.dmg * (bd.blast_damage || 3), e);
      const prev = HO; HO = { x: e.x, y: e.y, r };
      query(e.x, e.y, r, o => { if (o !== e && o.alive) { hitEnemy(o, o.max * 0.8 * chainNow() + 10, 0, 1, 8, "firecracker"); if (SK.on && o.alive && !o.boss) blastPush(o, e.x, e.y, r, (o.x - e.x) ** 2 + (o.y - e.y) ** 2, 1); } });
      HO = prev;
      ev({ t: "explode", x: e.x, y: e.y, r, c: 0xff6a3a, enemy: true });
      if (e.alive) { e.beh = "spent"; kill(e, "firecracker", "fire", true); }
    }
    function skellyDeath(e) {
      const b = e.beh;
      if (b === "firecracker") skellyBlast(e);
      else if (b === "gong") {                    // 🔔 the gong booms: everything round it is knocked flat
        const r = e.bd.boom_radius || 120, prev = HO; HO = { x: e.x, y: e.y, r };
        query(e.x, e.y, r, o => { if (o !== e && o.alive) { hitEnemy(o, o.max * 0.4 * chainNow(), 0, 1, 14, "gong"); } });
        HO = prev; ev({ t: "sk", k: "boom", x: e.x, y: e.y, r });
      } else if (b === "cart" && rnd() < (e.bd.food_drop || 0.5) && st.finds && st.phase === "fight") {
        const r = rngFor("vendor" + e.id), f = pickFood(r);       // 🍢 the vendor drops a dish
        dropFind({ kind: "food", food: f.id, x: clamp(e.x, B.x0 + 30, B.x1 - 30), y: clamp(e.y, B.y0 + 30, B.y1 - 30) });
      }
      if (e.elem) {                                // elemental deaths help you
        const el = e.elem;
        if (el === "fire") query(e.x, e.y, 60, o => { if (o !== e && o.alive) applyStatus(o, "burn", 1, "embers"); });
        else if (el === "ice") st.zones.push({ k: "slow", x: e.x, y: e.y, r: 60, mul: 0.5, until: st.t + 3, src: "frost", c: 0x9adcff });
        else if (el === "storm") { const pts = [{ x: e.x, y: e.y }]; query(e.x, e.y, 120, o => { if (o !== e && o.alive && pts.length < 4) { pts.push({ x: o.x, y: o.y }); hitEnemy(o, o.max * 0.5 * chainNow(), 0, 1, 0, "storm_arc", "lightning"); } }); if (pts.length > 1) ev({ t: "arc", pts }); }
        else if (el === "toxic") st.zones.push({ k: "rad", x: e.x, y: e.y, r: 55, dps: e.max * 0.3 * chainNow(), until: st.t + 3, src: "toxic_cloud", c: 0x9aff7a, tick: 0 });
        ev({ t: "sk", k: "elem_death", el, x: e.x, y: e.y });
      }
    }
    function updateEnemies(dt) {
      auras();
      const es = st.enemies;
      for (let i = 0; i < es.length; i++) {
        const e = es[i];
        if (!e.alive) continue;
        if (e.hitT > 0) e.hitT -= dt;
        if (e.held) { e.attacking = false; continue; }            // in a paw: it can't walk or bite
        if (e.regen > 0 && e.hp < e.max) e.hp = Math.min(e.max, e.hp + e.regen * dt);
        let move = 1;
        if (e.fx) { move = statusTick(e, dt); if (!e.alive) continue; }
        if (e.slowMul != null) { move *= e.slowMul; e.slowMul = null; }
        if (st.enemySlow < 1 && !e.boss) move *= st.enemySlow;           // 💦 Songkran
        // knockback velocity
        e.x += e.kx * dt; e.y += e.ky * dt; e.kx *= 0.86; e.ky *= 0.86;
        if (e.danceT > st.t) move *= DANCE_K;                          // 💃 a dancer nearby
        if (e.beh) { move *= skellyMove(e, dt); if (!e.alive) continue; }
        const dx = CX - e.x, dy = CY - e.y, d = Math.hypot(dx, dy) || 1;
        const reach = (e.ranged ? e.range : st.flash.r + e.r + Math.min(e.range, 40) * 0.5) + (e.reachX || 0);
        if (st.fleeUntil > st.t && d < st.fleeR && !e.boss) {        // 🟢 durian: they can't stand the smell
          e.attacking = false;
          e.x -= dx / d * e.speed * 1.2 * dt * move; e.y -= dy / d * e.speed * 1.2 * dt * move;
        } else if (d > reach) {
          e.attacking = false;
          e.x += dx / d * e.speed * dt * move; e.y += dy / d * e.speed * dt * move;
        } else {
          e.attacking = move > 0;
          e.atkT -= dt * (move > 0 ? Math.max(0.4, move) : 0);
          if (e.atkT <= 0) {
            e.atkT = 1 / e.atkSpd;
            const lit = e.litT > st.t ? 1 + LANTERN_K : 1;                // 🏮 a lantern's light: they hit harder
            if (e.ranged) st.eproj.push({ x: e.x, y: e.y, vx: dx / d * RG.arrow, vy: dy / d * RG.arrow, dmg: e.dmg * lit, alive: true, life: 4 * 240 / RG.arrow, src: e, colour: e.colour });
            else if (e.beh === "firecracker") { skellyBlast(e); continue; }
            else { hurtFlash(e.dmg * lit, e); if (e.beh === "gong") stunFlash(e.bd.stun || 0.5, e); if (e.elem) elemHit(e); }
          }
        }
      }
      // light separation so the horde spreads into a crowd instead of one dot.
      // Staggered (half the crowd each step) and capped per skeleton, so it
      // stays cheap when thousands are packed together.
      const big = es.length > 1500, half = (st.frame = (st.frame || 0) + 1) & 1;
      const cap = es.length > 4000 ? 2 : 4;
      for (let i = big ? half : 0; i < es.length; i += big ? 2 : 1) {
        const e = es[i]; if (!e.alive || e.held) continue;
        let n = 0, seen = 0;
        query(e.x, e.y, e.r, o => {
          if (o === e || o.held) return;
          if (++seen > 12) return false;
          const dx = e.x - o.x, dy = e.y - o.y, d = Math.hypot(dx, dy) || 0.01, ov = e.r + o.r - d;
          if (ov > 0) { const k = ov * (big ? 0.5 : 0.35) / d; e.x += dx * k; e.y += dy * k; o.x -= dx * k; o.y -= dy * k; if (++n >= cap) return false; }
        });
      }
      if (OBS.length) for (let i = 0; i < es.length; i++) { const e = es[i]; if (e.alive && !e.held && !e.boss) pushOut(e, e.r, dt, e.speed, CX, CY); }
      // enemy projectiles
      for (const p of st.eproj) {
        if (!p.alive) continue;
        p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
        if (p.life <= 0) { p.alive = false; continue; }
        const dx = p.x - CX, dy = p.y - CY;
        if (dx * dx + dy * dy < (st.flash.r + 5) ** 2) { p.alive = false; hurtFlash(p.dmg, p.src); }
      }
      st.eproj = st.eproj.filter(p => p.alive);
    }


    // ------------------------------------------------------------ 🎳 the Strike Ball
    // A huge ball rolls from Flash down a thin lane, the whole way across the arena. It's far
    // too heavy to slow down: everything in its lane is hit hard and thrown forward and to the
    // side as a flying body (so the skittles carry the strike into the crowd beside the lane).
    // It aims down the line with the most skellies in it. Bosses only take the damage.
    function laneAim(len, width) {
      let best = null, bn = -1;
      for (let k = 0; k < 24; k++) {
        const a = k / 24 * 6.2832 + rnd() * 0.05, ux = Math.cos(a), uy = Math.sin(a);
        let n = 0;
        for (let d = 40; d < len; d += 50) query(CX + ux * d, CY + uy * d, width, () => { n++; });
        if (n > bn) { bn = n; best = [ux, uy]; }
      }
      return bn > 0 ? best : null;
    }
    function laneBall(w, p) {
      const def = w.def, len = Math.hypot(W, H), count = Math.max(1, Math.round(p.count));
      const width = (def.lane_width || 30) * Math.sqrt(p.area || 1);
      const aim = laneAim(len, width); if (!aim) return false;
      for (let i = 0; i < count; i++) {
        // a second ball goes down the next best lane: a little turned from the first
        const a = Math.atan2(aim[1], aim[0]) + (i ? (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.35 : 0);
        const L = { id: st.nextId++, x: CX, y: CY, ux: Math.cos(a), uy: Math.sin(a), t: -(def.windup || 0.35) - i * 0.12, sp: p.speed,
                    r: (def.ball_radius || 13) * Math.sqrt(p.area || 1), dmg: p.damage, critC: p.critC, critD: p.critD, kb: Math.max(40, p.kb),
                    side: def.side_kick || 0.75, w: w.id, seen: new Set(), n: 0, gone: 0, len: len + 60, el: EL[w.id] || ELX[w.id] || null };
        st.lanes.push(L);
        ev({ t: "lane", k: "aim", id: L.id, x: L.x, y: L.y, ux: L.ux, uy: L.uy, len: L.len, r: L.r, wait: -L.t });
      }
      return true;
    }
    function updateLanes(dt) {
      if (!st.lanes || !st.lanes.length) return;
      for (const L of st.lanes) {
        L.t += dt;
        if (L.t < 0) { L.x = CX; L.y = CY; continue; }           // wind-up: it leaves from where Flash is
        if (!L.rolling) { L.rolling = true; ev({ t: "lane", k: "go", id: L.id, x: L.x, y: L.y, ux: L.ux, uy: L.uy }); }
        let move = L.sp * dt;
        while (move > 0 && L.gone < L.len) {
          const d = Math.min(12, move); move -= d; L.gone += d;
          L.x += L.ux * d; L.y += L.uy * d;
          query(L.x, L.y, L.r + 10, o => {
            if (L.seen.has(o.id) || o.held) return;
            L.seen.add(o.id);
            if (o.boss) { hitEnemy(o, L.dmg, L.critC, L.critD, 0, L.w, L.el); return; }
            L.n++;
            const side = ((o.x - L.x) * -L.uy + (o.y - L.y) * L.ux) >= 0 ? 1 : -1, big = 1 / Math.max(0.6, o.size) * (o.elite ? 0.5 : 1);
            o.kx += (L.ux * 0.75 - L.uy * side * L.side) * L.sp * 0.55 * big;
            o.ky += (L.uy * 0.75 + L.ux * side * L.side) * L.sp * 0.55 * big;
            o.pinned = st.t + 0.6;                               // a kill now is a pin flying
            hitEnemy(o, L.dmg, L.critC, L.critD, 0, L.w, L.el);
            if (o.alive) tumble(o);
          });
        }
        if (L.gone >= L.len || L.x < -80 || L.x > W + 80 || L.y < -80 || L.y > H + 80) {
          L.done = true;
          ev({ t: "lane", k: "end", id: L.id, n: L.n, x: L.x, y: L.y });
          if (tel) add(tel.kills_by, "strike_pins", L.n);
        }
      }
      st.lanes = st.lanes.filter(L => !L.done);
    }
    // ------------------------------------------------------------ 🎳 skittles
    function blastPush(e, x, y, r, d2, k) {
      const d = Math.sqrt(d2) || 1, f = 1 - 0.6 * Math.min(1, d / (r + e.r));
      const push = SK.blast_push * f * k / Math.max(0.6, e.size) * (e.elite ? 0.4 : 1);
      const [ux, uy] = awayFromFlash(e, (e.x - x) / d, (e.y - y) / d);
      e.kx += ux * push; e.ky += uy * push;
      tumble(e);
    }
    // a blast throws things out of its middle, but mostly on into the crowd (away from Flash), not back at him
    function awayFromFlash(e, ux, uy) {
      const fx = e.x - CX, fy = e.y - CY, fd = Math.hypot(fx, fy) || 1, b = SK.into_crowd;
      const x = ux + fx / fd * b, y = uy + fy / fd * b, l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    }
    function tumble(e) {
      if (e.tum || e.boss || e.held || !e.alive) return;
      if (e.kx * e.kx + e.ky * e.ky < SK.tumble * SK.tumble || st.tumbling.length >= SK.tumbling_max) return;
      e.tum = true; e.bh = new Set([e.id]); st.tumbling.push(e);
    }
    function flingBody(e, src, how, heavy) {
      if (e.boss || st.bodies.length >= SK.bodies_max) return null;
      if (!(how === "pop" || how === "pins" || (how === "launch" && rnd() < SK.launch_body))) return null;
      const ks = Math.hypot(e.kx, e.ky);
      let ux, uy, sp;
      if (src === "skittles") {                       // bowled over: it carries on with what it was given
        if (ks < 1) return null;
        ux = e.kx / ks; uy = e.ky / ks; sp = ks * 0.9;
      } else {
        if (HO) {
          const dx = e.x - HO.x, dy = e.y - HO.y, d = Math.hypot(dx, dy) || 1;
          [ux, uy] = awayFromFlash(e, dx / d, dy / d);
          sp = SK.fling * (HO.r ? 1 - 0.55 * Math.min(1, d / HO.r) : 0.75);
        } else if (ks > 30) { ux = e.kx / ks; uy = e.ky / ks; sp = SK.fling * 0.6; }
        else { const dx = e.x - CX, dy = e.y - CY, d = Math.hypot(dx, dy) || 1; ux = dx / d; uy = dy / d; sp = SK.fling * 0.5; }
        if (heavy) sp *= 1.3;
        sp = sp * (0.8 + rnd() * 0.4) / Math.sqrt(Math.max(0.6, e.size)) + ks * 0.4;
        const j = (rnd() - 0.5) * 0.6, c = Math.cos(j), s = Math.sin(j), nx = ux * c - uy * s; uy = ux * s + uy * c; ux = nx;
      }
      if (sp < SK.stop * 1.5) return null;
      const b = { id: st.nextId++, x: e.x, y: e.y, vx: ux * sp, vy: uy * sp, v0: sp, t: 0, dist: 0, size: e.size, r: e.r, colour: e.colour,
                  type: e.type, elite: e.elite, hp: e.max, chain: e.skChain || 0, hit: e.bh || new Set(), spin: rnd() * 6.283 };
      b.hit.add(e.id);
      st.bodies.push(b);
      return b;
    }
    // something moving fast runs into the crowd: each one it touches is knocked along and to the side
    // (like a pin), may be hurt, may start tumbling itself; the bowler loses speed for each
    function bowl(x, y, r, vx, vy, seen, dmg, chain, by) {
      const sp = Math.hypot(vx, vy); if (sp < 1) return 0;
      const ux = vx / sp, uy = vy / sp; let n = 0;
      query(x, y, r, o => {
        if (o.held || o.boss || seen.has(o.id)) return;
        const rx = o.x - x, ry = o.y - y;
        if (rx * ux + ry * uy < -2) return;                 // only the ones in front of it
        seen.add(o.id); n++;
        const side = (rx * -uy + ry * ux) >= 0 ? 1 : -1;
        const push = sp * SK.transfer / Math.max(0.6, o.size) * (o.elite ? 0.45 : 1);
        let kx = o.kx + (ux * 0.8 - uy * side * 0.6) * push, ky = o.ky + (uy * 0.8 + ux * side * 0.6) * push;
        const ks = Math.hypot(kx, ky), cap = sp * 0.85;     // a bump never sends it faster than the bowler
        if (ks > cap) { kx *= cap / ks; ky *= cap / ks; }
        o.kx = kx; o.ky = ky;
        o.pinned = st.t + 0.6; o.skChain = chain + 1;
        if (dmg > 0) hitEnemy(o, dmg, 0, 1, 0, "skittles");
        if (o.alive) { tumble(o); if (o.bh && by) o.bh.add(by); }   // and it won't bowl back the one that hit it
        if (n >= 6) return false;
      });
      st.skBumps += n;
      return n;
    }
    function updateSkittles(dt) {
      if (!SK.on) return;
      const tl = st.tumbling; st.tumbling = [];
      for (const e of tl) {
        if (!e.alive || e.held) { e.tum = false; e.bh = null; continue; }
        if (e.kx * e.kx + e.ky * e.ky < SK.tumble * SK.tumble * 0.4) { e.tum = false; e.bh = null; continue; }
        st.tumbling.push(e);
        const n = bowl(e.x, e.y, e.r * 1.6, e.kx, e.ky, e.bh, 0, e.skChain || 0, e.id);
        if (n) { const k = Math.pow(SK.keep, n); e.kx *= k; e.ky *= k; }
      }
      const bs = st.bodies, fr = Math.exp(-SK.friction * dt);
      let j = 0;
      for (let i = 0; i < bs.length; i++) {          // bodies made by bumps this step join the end and move too
        const b = bs[i];
        b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= fr; b.vy *= fr;
        const sp = Math.hypot(b.vx, b.vy); b.dist += sp * dt;
        if (sp > SK.bowl_min && b.t > dt * 1.5) {          // a new body first gets clear of where it died: the chain ripples out frame by frame
          const n = bowl(b.x, b.y, b.r * 1.7, b.vx, b.vy, b.hit, b.hp * SK.bump * Math.pow(SK.decay, b.chain), b.chain, 0);
          if (n) { const k = Math.pow(SK.keep, n); b.vx *= k; b.vy *= k; }
        }
        const out = b.x < -80 || b.x > W + 80 || b.y < -80 || b.y > H + 80;
        if (b.t >= SK.life || sp < SK.stop || out) { if (!out) ev({ t: "body_end", id: b.id, x: b.x, y: b.y, size: b.size, colour: b.colour, type: b.type, elite: b.elite }); continue; }
        bs[j++] = b;
      }
      bs.length = j;
    }

    function compact() {
      const es = st.enemies; let j = 0;
      for (let i = 0; i < es.length; i++) {
        const e = es[i];
        if (e.alive) es[j++] = e;
        else if (e.explodes) { e.explodes = false; ev({ t: "explode", x: e.x, y: e.y, r: 60, enemy: true });
          const dx = e.x - CX, dy = e.y - CY; if (dx * dx + dy * dy < 80 * 80) hurtFlash(e.dmg, null); }
      }
      es.length = j;
    }

    // =================================================================
    // Spells, status effects, bosses and the shop (2 Nov)
    // =================================================================
    // Everything here reads Gamebase data: spells, status_effects, bosses,
    // boss_schedule, shop_stock, and the Game settings rows "shop" / "boss".
    const SPELLS = byId(data.spells), STATUS = byId(data.status_effects), BOSSES = byId(data.bosses);
    const BOSS_SCHED = data.boss_schedule || [], SHOP = data.shop_stock || [];
    const SPELL_COLOUR = { fire: 0xff7a2a, ice: 0xaee8ff, lightning: 0xd8c8ff, dark: 0xa66cff, poison: 0x8fe36a,
                           wind: 0xdff5ec, earth: 0xc8a070, holy: 0xfff0a0, arcane: 0x7cc4ff };
    const spellColour = d => SPELL_COLOUR[d.element] || 0xb59aff;
    const SH = { slots: set("shop", "stock_slots", 5), reroll: set("shop", "reroll_cost", 25),
                 growth: set("shop", "price_scaling_per_stage", 0.02), potion: set("shop", "potion_heal", 0.4),
                 // Dan (9 Nov): "shop items need to scale ... some levels, we have absolutely
                 // massive amounts of cash, and nothing really special to buy"
                 power: set("shop", "item_power_per_stage", 0),          // an item bought at stage s is (1 + power*(s-1)) as strong
                 shift: set("shop", "rarity_shift_per_stage", 0),        // rarer tiers turn up more often stage by stage
                 vaultFrom: set("shop", "vault_from_stage", 0),          // 💎 one rare-or-better item, from this stage (0 = never)
                 vaultMarkup: set("shop", "vault_markup", 1.4),
                 upFrom: set("shop", "weapon_upgrade_from_stage", 0),    // ⬆ upgrade a weapon you own, for gold (0 = never)
                 upPrice: set("shop", "weapon_upgrade_price", 70),
                 upGrowth: set("shop", "weapon_upgrade_price_per_level", 0.35) };
    const TIER = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4, mythical: 5 };
    const stageK = k => 1 + Math.max(0, st.stage - 1) * k;
    // an item's numbers, k times as strong (add and add_pct; anything else as it is)
    const scaleFx = (fx, k) => k === 1 ? fx : (fx || []).map(e => (e.op === "add" || e.op === "add_pct") && typeof e.value === "number"
      ? Object.assign({}, e, { value: Math.round(e.value * k * 1000) / 1000 }) : e);
    const BS = { first: set("boss", "first_stage", 10), every: set("boss", "every_stages", 10), hp: set("boss", "hp_mult", 1),
                 damage: set("boss", "damage_mult", 1), picks: set("boss", "bonus_picks", 2),
                 // 15 Nov balance pass: x on ordinary spawning while a boss is alive (1 = as before). The boss comes in the
                 // last seconds of a round, on top of the final surge, and the round then lasts as long as the boss does
                 calm: set("boss", "spawn_while_alive", 1),
                 // 30 Nov: no endless boss fights. After enrage_after seconds the boss hits enrage_rate harder every
                 // 10 s (and moves faster), so a build that can't finish it loses instead of the round never ending
                 enrageAfter: set("boss", "enrage_after", 120), enrageRate: set("boss", "enrage_rate", 0.5) };
    const FAVOUR = set("choices", "favour_current_build", 0.5);

    // ---- elements (Round 3 step 3, seed v21: Game settings → elements)
    // Dan: "elemental weapons (fire, ice, lightning in several colours, nuclear)".
    //   🔥 fire burns and spreads (to neighbours as it ticks, and when a burning skeleton falls)
    //   🧊 ice chills (slower), freezes after a few hits, frozen skeletons take extra damage and shatter
    //   ⚡ lightning chains and stuns
    //   ☢️ nuclear: a rare, huge blast that leaves a glowing zone
    // and combos: 🔥 on 🧊 = steam burst, ⚡ on 🧊 = superconduct, ⚡ on 🔥 = overload.
    // Spreads and combos are rationed per second, so 10,000 burning skeletons stay cheap.
    const es_ = (k, d) => set("elements", k, d);
    const ELS = {
      spread_chance: es_("burn_spread_chance", 0.3), spread_radius: es_("burn_spread_radius", 46), spread_on_death: es_("burn_spread_on_death", 2),
      spread_power: es_("burn_spread_power", 0.6), spreads_ps: es_("spreads_per_second", 90),
      chill_slow: es_("chill_slow", 0.4), chill_dur: es_("chill_duration", 2), freeze_hits: es_("freeze_after_hits", 3),
      shatter_bonus: es_("frozen_damage_bonus", 0.5), shatter_damage: es_("shatter_damage", 0.35), shatter_radius: es_("shatter_radius", 46),
      steam_damage: es_("steam_damage", 28), steam_radius: es_("steam_radius", 70),
      super_mult: es_("superconduct_mult", 2.5), overload_damage: es_("overload_damage", 24), overload_radius: es_("overload_radius", 56),
      combos_ps: es_("combos_per_second", 30), big_combo: es_("big_combo_hits", 8),
    };
    // a hit's element, from whatever did it: spells and weapons say theirs in Gamebase
    const EL = {};
    for (const s of Object.values(SPELLS)) if (s.element && s.element !== "none") EL[s.id] = s.element;
    for (const w of Object.values(D.weapons)) if (w.element && w.element !== "none") EL[w.id] = w.element;
    // per-second rations (token buckets), refilled every step
    const TOK = { spread: ELS.spreads_ps, combo: ELS.combos_ps };
    const tokMax = { spread: ELS.spreads_ps, combo: ELS.combos_ps };
    function tok(k, n) { if (TOK[k] < n) return false; TOK[k] -= n; return true; }
    function refill(dt) { for (const k in TOK) TOK[k] = Math.min(tokMax[k], TOK[k] + tokMax[k] * dt); }
    // 🐟 healing fish (seed v21: Game settings → fish). Dan: "carryable heal items (~5)"
    const fi_ = (k, d) => set("fish", k, d);
    const FI = { drop: fi_("drop_chance", 0.006), elite: fi_("elite_drop_chance", 0.25), boss: fi_("boss_drops", 2), horde: fi_("horde_drop_chance", 0.0004),
                 carry: fi_("carry", 5), heal: fi_("heal", 0.25), auto_below: fi_("auto_eat_below", 0.3), life: fi_("floor_seconds", 18),
                 floor_max: fi_("floor_max", 10), magnet: fi_("magnet_range", 70), eat_gap: fi_("eat_gap", 0.6) };
    // 🐾 paws, 😼 nine lives, ☢️ the nuke (seed v21: Game settings → feel)
    const fe_ = (k, d) => set("feel", k, d);
    const FEEL = { revive_hp: fe_("revive_hp", 0.5), revive_safe: fe_("revive_invulnerable", 2.5), revive_radius: fe_("revive_radius", 280),
                   revive_damage: fe_("revive_damage", 60), strike: fe_("strike_pins", 5) };
    // 🎳 skittles (Dan, 28 Nov: "knock back large groups like skittles... it needs to be satisfying").
    // Game settings → skittles. A dead skellie doesn't vanish: its body flies off away from the hit
    // (out of a blast's middle, along an arrow's path, away from Flash's sword) and bowls over the ones
    // it runs into. Ones knocked hard enough tumble too and bowl the next ones. Each bump costs speed,
    // so a dense crowd soaks it up; bodies that die from a bump carry on with what speed is left.
    const sk_ = (k, d) => set("skittles", k, d);
    const SK = { on: sk_("on", 1),
                 fling: sk_("death_fling", 480),          // how fast a body flies off (units/s, before size)
                 blast_push: sk_("blast_push", 520),      // how hard a blast shoves the ones it doesn't kill
                 tumble: sk_("tumble_speed", 230),        // knocked faster than this: it tumbles and bowls others
                 transfer: sk_("transfer", 0.55),         // share of the speed a bump passes on
                 keep: sk_("keep", 0.72),                 // speed kept after each bump
                 bump: sk_("bump_damage", 0.2),           // a body's bump hurts for this share of its own max HP
                 decay: sk_("chain_decay", 0.6),          // ... less each generation of the chain
                 friction: sk_("friction", 2.2),          // bodies slow by this (per second, exponential)
                 life: sk_("body_seconds", 0.9), stop: 60, bowl_min: 90,
                 bodies_max: sk_("bodies_max", 300), tumbling_max: sk_("tumbling_max", 500), launch_body: 0.65,
                 into_crowd: sk_("into_crowd", 0.9) };          // how much a blast's bodies lean away from Flash (0 = straight out of the blast)
    let HO = null;                                        // where the hit being dealt came from (a blast's middle, an arrow's tail)
    const HOP = { x: 0, y: 0, r: 0 };                     // reused for arrows and swings

    // ---- the build (Round 3 step 4, seed v22: data types tags, kits, evolutions)
    // "Choices that mean something": every weapon, spell and item carries a
    // tag or two (fire, ice, storm, paws ...). Each different thing Flash owns
    // counts once per tag (a kit counts once too); 2 / 4 / 6 of a tag switch
    // its tiers on, and a tier is a list of stat effects like an item's.
    // A weapon at a certain level plus a certain item can evolve. Offers and
    // the shop lean towards what the build already has.
    const bu_ = (k, d) => set("build", k, d);
    const BU = { elChance: bu_("weapon_element_chance", 0.35), arcDmg: bu_("arc_damage", 0.5), arcR: bu_("arc_radius", 90),
                 arcN: bu_("arc_targets", 2), arcsPs: bu_("arcs_per_second", 40),
                 lean: set("choices", "lean_towards_build", 0), leanNext: set("choices", "lean_next_tier", 1),
                 leanEvo: set("choices", "lean_evolution", 1) };
    TOK.arc = tokMax.arc = BU.arcsPs;
    const TAG = byId(D.tags), KITS = byId(D.kits);
    const ELX = {};                         // this run's evolved weapons: weapon id -> element
    let inTick = false;                     // a burn / poison tick is not a weapon hit
    const itemById = byId(D.items);
    const evoFor = w => w.evo ? null : D.evos.find(r => r.from === w.id) || null;
    const owns = id => !!(st.items[id] || st.spellOwned[id] || st.taken[id] || st.owned[id]);
    const evoReady = w => { const r = evoFor(w); return r && w.level >= (r.min_level || 1) && (r.requires || []).every(owns) ? r : null; };
    const tagsOfWeapon = w => (w.evoRow && w.evoRow.tags) || w.def.tags || [];
    // what a weapon hit does on top of its damage: set alight, chill, arc
    // (dead: this hit finished it, so there's nothing to burn or chill, but it can still arc)
    function weaponProcs(e, base, src, el, dead) {
      const f = st.flash.stats;
      const ig = dead ? 0 : f.get("ignite_chance") + (el === "fire" ? BU.elChance : 0),
            ch = dead ? 0 : f.get("chill_chance") + (el === "ice" ? BU.elChance : 0),
            sh = f.get("shock_chance") + (el === "lightning" ? BU.elChance : 0);
      if (ig > 0 && rnd() < ig) applyStatus(e, "burn", Math.max(0.5, base / 20), src);
      if (ch > 0 && rnd() < ch) chill(e, 1);
      if (sh > 0 && rnd() < sh && tok("arc", 1)) {
        let k = 0; const pts = [{ x: e.x, y: e.y }];
        query(e.x, e.y, BU.arcR, o => {
          if (o === e || !o.alive) return;
          pts.push({ x: o.x, y: o.y });
          hitEnemy(o, base * BU.arcDmg, 0, 1, 0, "arc", "lightning");
          if (++k >= BU.arcN) return false;
        });
        if (k) ev({ t: "arc", pts });
      }
    }
    // count the tags and switch the tiers on or off. quiet: no "tier up" events (a restored run)
    function recalcBuild(quiet) {
      const c = {}, bump = tags => { for (const t of tags || []) if (TAG[t]) c[t] = (c[t] || 0) + 1; };
      for (const w of st.weapons) bump(tagsOfWeapon(w));
      for (const s of st.spells) bump(s.def.tags);
      for (const id in st.items) bump((itemById[id] || {}).tags);
      if (st.kit && KITS[st.kit]) bump(KITS[st.kit].tags);
      const was = st.build.tiers, tiers = {};
      changeMax(() => {
        for (const row of D.tags) {
          const n = c[row.id] || 0, src = "tag:" + row.id;
          let tier = 0; for (const t of row.tiers || []) if (n >= t.count) tier++;
          tiers[row.id] = tier;
          if (tier === (was[row.id] || 0)) continue;
          st.flash.stats.remove(src);
          for (let i = 0; i < tier; i++) st.flash.stats.add(row.tiers[i].effects, src);
          if (!quiet && tier > (was[row.id] || 0)) {
            const t = row.tiers[tier - 1];
            ev({ t: "tag", id: row.id, tier, n, icon: row.icon, name: row.name, tname: t.name, desc: t.description || fmtMods(t.effects) });
            if (tel) (tel.tags = tel.tags || []).push({ round: st.round, tag: row.id, tier });
          }
        }
      });
      st.build = { counts: c, tiers };
    }
    // would taking this add a tag (a thing Flash doesn't own yet)?
    const addsTags = o => o.kind === "weapon" || o.kind === "spell" || o.kind === "evolve" || (o.kind === "item" && !st.items[o.id]);
    // how much more often an offer comes up because of the build
    function leanK(o) {
      let k = 1;
      if (BU.lean > 0 && o.tags && addsTags(o)) for (const t of o.tags) {
        const row = TAG[t]; if (!row) continue;
        const n = st.build.counts[t] || 0;
        k += BU.lean * Math.min(n, 6);
        if (n > 0 && (row.tiers || []).some(x => x.count === n + 1)) k *= BU.leanNext;     // one more switches a tier on
      }
      if (BU.leanEvo > 1) {
        // the thing an owned weapon needs to evolve, or the level it's short of
        if ((o.kind === "item" || o.kind === "spell") && !owns(o.id) && st.weapons.some(w => { const r = evoFor(w); return r && (r.requires || []).includes(o.id); })) k *= BU.leanEvo;
        else if (o.kind === "wup") { const w = st.weapons.find(x => x.uid === o.wuid), r = w && evoFor(w);
          if (r && w.level < (r.min_level || 1) && (r.requires || []).every(owns)) k *= BU.leanEvo; }
      }
      return k;
    }
    // "✨ Storm Crossbow" on the card of the item that would get a weapon there
    function evoHint(o) {
      if (o.kind !== "item" && o.kind !== "spell") return null;
      for (const w of st.weapons) { const r = evoFor(w); if (r && (r.requires || []).includes(o.id) && !owns(o.id)) return { weapon: w.def.name, into: r.name, icon: r.icon || "✨", level: w.level, min: r.min_level || 1 }; }
      return null;
    }
    const withBuild = o => { const h = evoHint(o); if (h) o.evo = h; return o; };
    function evolveOffer(w, r) {
      return { kind: "evolve", id: r.id, wuid: w.uid, wid: w.id, name: r.name, rarity: "legendary", icon: r.icon || "✨",
               desc: r.description || "", tag: `✨ Evolve ${w.def.name}`, tags: r.tags || w.def.tags || [] };
    }
    function evolveWeapon(w, r) {
      const def = Object.assign({}, w.def), base = { projectile_speed: 450, throw_range: 420, radius: 60, knockback: 10 };
      for (const [k, v] of Object.entries(r.mult || {})) def[k] = Math.round((def[k] == null ? base[k] || 0 : def[k]) * v * 100) / 100;
      for (const [k, v] of Object.entries(r.add || {})) def[k] = (def[k] < 0 ? def[k] : (def[k] || (k === "projectile_count" ? 1 : 0)) + v);
      Object.assign(def, r.set || {}, { name: r.name, description: r.description || def.description, evolved_from: w.def.name });
      if (r.element && r.element !== "none") { def.element = r.element; ELX[w.id] = r.element; }
      if (r.tags) def.tags = r.tags;
      w.def = def; w.evo = r.id; w.evoRow = r;
    }

    // ---- status effects on skeletons
    const fxOf = e => e.fx || (e.fx = {});
    // 🧊 chill: slower for a moment; enough cold hits in a row and it freezes
    function chill(e, hits) {
      if (!e.alive) return;
      const x = fxOf(e), cold = (x.chill || 0) > st.t;
      x.chill = st.t + ELS.chill_dur;
      x.ice = (cold ? x.ice || 0 : 0) + (hits || 1);
      if (!e.boss && x.ice >= ELS.freeze_hits) { x.frozen = st.t + 2 * st.flash.stats.get("duration"); x.ice = 0; }
    }
    function spreadFire(e, burn, n) {
      let k = 0;
      query(e.x, e.y, ELS.spread_radius + e.r, o => {
        if (o === e || o.held || (o.fx && o.fx.burn && o.fx.burn.until > st.t)) return;
        applyStatus(o, "burn", Math.max(0.2, burn.dps / ((STATUS.burn || {}).damage_per_second || 5)) * ELS.spread_power, burn.src);
        if (++k >= n) return false;
      });
    }
    // combos: what a hit's element does to a skeleton already burning or frozen
    function combo(e, el, base, src) {
      const x = e.fx, frozen = (x.frozen || 0) > st.t, burning = !!x.burn && x.burn.until > st.t;
      let k = null;
      if ((el === "fire" && frozen) || (el === "ice" && burning)) k = "steam";
      else if (el === "lightning" && frozen) k = "superconduct";
      else if (el === "lightning" && burning) k = "overload";
      if (!k || !tok("combo", 1)) return;
      const pw = Math.max(1, base / 20);
      let n = 0;
      if (k === "steam") {             // the ice melts, the fire goes out, and a scalding cloud bursts
        x.frozen = 0; x.burn = null; x.chill = 0;
        query(e.x, e.y, ELS.steam_radius, o => { n++; chill(o, 0); hitEnemy(o, ELS.steam_damage * pw, 0, 1, 3, "steam", "steam"); });
      } else if (k === "superconduct") {   // a frozen skeleton conducts: the bolt hits it far harder and it shatters
        n = 1; hitEnemy(e, base * ELS.super_mult + e.max * 0.15 * chainNow(), 0, 1, 6, src, "superconduct");
        if (e.alive) x.frozen = 0;
      } else {                          // fire and lightning: it overloads and goes off
        query(e.x, e.y, ELS.overload_radius, o => { n++; hitEnemy(o, ELS.overload_damage * pw, 0, 1, 8, "overload", "overload");
          if (o.alive && o !== e) applyStatus(o, "burn", 0.5, x.burn ? x.burn.src : src); });
      }
      ev({ t: "combo", k, x: e.x, y: e.y, n, r: k === "steam" ? ELS.steam_radius : k === "overload" ? ELS.overload_radius : 30 });
      if (n >= ELS.big_combo) ev({ t: "big", k, x: e.x, y: e.y });
      if (tel) add(tel.combos = tel.combos || {}, k, 1);
    }
    function applyStatus(e, id, power, src, extraChance) {
      if (!e.alive || !id) return;
      const row = STATUS[id] || {}, f = st.flash.stats, x = fxOf(e);
      const dur = (row.duration || 3) * f.get("duration");
      const chance = (row.chance == null ? 1 : row.chance) + f.get("effect_chance") + (extraChance || 0);
      if (id === "burn" || id === "poison" || id === "bleed") {
        const dps = (row.damage_per_second || 5) * (power || 1) * (id === "burn" ? f.get("burn_power") : 1), cur = x[id];
        const grow = cur && cur.until > st.t && row.stacking === "refresh_and_increase";
        x[id] = { dps: grow ? Math.min(dps * 3, cur.dps + dps * 0.5) : Math.max(dps, cur && cur.until > st.t ? cur.dps : 0), until: st.t + dur, src };
      } else if (id === "freeze") { chill(e, 1); if (!e.boss && rnd() < chance) x.frozen = st.t + dur; }
      else if (id === "shock") { if (rnd() < chance) { if (!e.boss) x.stun = st.t + (row.duration || 0.3); hitEnemy(e, (row.damage || 10) * (power || 1), 0, 1, 0, src); } }
      else if (id === "stun") { if (!e.boss) x.stun = st.t + dur; }
      else if (id === "knockback") { const dx = e.x - CX, dy = e.y - CY, d = Math.hypot(dx, dy) || 1; e.kx += dx / d * 500 / e.size; e.ky += dy / d * 500 / e.size; }
      else if (id === "plague_spread") x.plague = { until: st.t + dur + 2, src, power };
    }
    // burns and poisons tick twice a second; returns how fast this skeleton can move (0 = frozen)
    function statusTick(e, dt) {
      const x = e.fx;
      let dot = 0, src = null, el = null;
      for (const k of ["burn", "poison", "bleed"]) { const s = x[k]; if (s && s.until > st.t) { dot += s.dps; src = s.src; el = k === "burn" ? "fire" : k === "poison" ? "poison" : null; } }
      if (dot > 0) {
        x.acc = (x.acc || 0) + dot * dt; x.tickT = (x.tickT || 0) + dt;
        if (x.tickT >= 0.5) {
          const d = x.acc; x.acc = 0; x.tickT = 0;
          // a burn tick can catch the skeleton next to it
          if (x.burn && x.burn.until > st.t && rnd() < ELS.spread_chance && tok("spread", 1)) spreadFire(e, x.burn, 1);
          inTick = true; hitEnemy(e, d, 0, 1, 0, src, el === "fire" ? "burn" : el); inTick = false;
        }
      }
      if ((x.frozen || 0) > st.t || (x.stun || 0) > st.t) return 0;
      if ((x.chill || 0) > st.t) return e.boss ? 1 - ELS.chill_slow * 0.5 : 1 - ELS.chill_slow;
      return 1;
    }

    // ---- spells: owned like weapons, but unlimited, and they cast themselves
    function addSpell(id) {
      const def = SPELLS[id]; if (!def || st.spellOwned[id]) return null;
      const s = { uid: st.nextId++, id, def, level: 1, mods: [], cd: 0.6 + rnd() * 0.8 };
      st.spells.push(s); st.spellOwned[id] = s;
      return s;
    }
    function spp(s) {       // a spell's effective numbers right now
      const f = st.flash.stats, d = s.def, m = k => modSum(s.mods, k);
      const lv = 1 + 0.15 * (s.level - 1), pw = soft(m("damage").mul * f.get("damage") * f.get("spell_damage"), CAP.dmgK, CAP.dmgR) * lv;
      return {
        damage: (d.damage || 0) * pw, dps: (d.damage_per_second || 0) * pw, power: pw,
        cooldown: (d.cooldown || 5) * Math.max(0.35, 1 - m("cooldown_reduction").A - f.get("cooldown_reduction") - 0.04 * (s.level - 1)),
        radius: (d.radius || 0) * soft(m("area").mul * f.get("area"), CAP.areaK, CAP.areaR), range: d.range || 400,
        duration: (d.duration || 3) * m("duration").mul * f.get("duration"),
        count: Math.max(1, Math.round((d.projectile_count || 1) + m("projectile_count").A)),
        targets: Math.max(1, (d.targets || 1) + m("targets").A + Math.floor((s.level - 1) / 2)),
        summons: Math.max(1, (d.summons || 1) + Math.floor((s.level - 1) / 3)),
        summonDur: (d.summon_duration || 8) * m("summon_duration").mul * f.get("duration"),
        heal: ((d.heal || 0) + (d.heal_per_second || 0)) * m("healing_power").mul * f.get("healing_power"),
        shield: (d.shield || 0) * lv, chance: m("effect_chance").A,
        critC: capCrit(f.get("crit_chance")), critD: soft(f.get("crit_damage"), CAP.cdK, CAP.cdR),
      };
    }
    function countNear(x, y, r) { let n = 0; query(x, y, r, () => { n++; }); return n; }
    function castSpell(s) {
      const d = s.def, p = spp(s), b = d.behaviour, c = spellColour(d), src = s.id, f = st.flash;
      const fxs = d.applies_effects || [], hpFrac = f.hp / f.maxHp();
      const hitAll = (x, y, r, dmg, kb) => { const prev = HO; HO = { x, y, r };
        query(x, y, r, e => { hitEnemy(e, dmg, p.critC, p.critD, kb || 0, src); for (const id of fxs) applyStatus(e, id, p.power, src, p.chance); });
        HO = prev; };
      if (b === "projectile") {
        const ts = targets(d.targeting === "spread" ? "spread" : "smart", p.range, p.count);
        if (!ts.length) return false;
        for (let i = 0; i < p.count; i++) {
          const t = ts[i % ts.length], a = Math.atan2(t.y - CY, t.x - CX) + (i >= ts.length ? (rnd() - 0.5) * 0.5 : 0);
          t.incoming += p.damage;
          st.proj.push({ x: CX, y: CY, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, r: 9, w: src, b: p.radius ? "explosive_projectile" : "projectile",
            dmg: p.damage, critC: p.critC, critD: p.critD, kb: 0, pierce: d.pierce || 0, bounces: 0, radius: p.radius || 60,
            life: p.range / 420, back: false, hit: new Set(), target: t, expl: 0, speed: 420, alive: true,
            homing: d.targeting !== "spread", spell: true, c, fx: fxs, power: p.power, chance: p.chance });
        }
        ev({ t: "cast", s: src, k: "projectile", c });
        return true;
      }
      if (b === "chain") {
        const [t0] = targets("smart", 340, 1); if (!t0) return false;
        const hit = new Set([t0.id]), pts = [{ x: CX, y: CY }, { x: t0.x, y: t0.y }];
        hitEnemy(t0, p.damage, p.critC, p.critD, 0, src); applyStatus(t0, "shock", p.power, src, p.chance);
        let cur = t0;
        for (let j = 0; j < p.targets; j++) {
          let best = null, bd = 1e9;
          query(cur.x, cur.y, 180, (o, d2) => { if (!hit.has(o.id) && d2 < bd) { bd = d2; best = o; } });
          if (!best) break;
          hit.add(best.id); hitEnemy(best, p.damage * 0.85, p.critC, p.critD, 0, src); applyStatus(best, "shock", p.power, src, p.chance);
          pts.push({ x: best.x, y: best.y }); cur = best;
        }
        ev({ t: "cast", s: src, k: "chain", pts, c });
        return true;
      }
      if (b === "nova" || b === "ground_area") {
        const r = p.radius || 150; if (!countNear(CX, CY, r)) return false;
        hitAll(CX, CY, r, p.damage, b === "ground_area" ? 30 : 6);
        ev({ t: "cast", s: src, k: b === "nova" ? "nova" : "quake", x: CX, y: CY, r, c });
        return true;
      }
      if (b === "area_drop") {
        const ts = targets("random", 460, 4 + s.level); if (!ts.length) return false;
        const r = p.radius || 100, drops = [];
        ts.forEach((t, i) => { const at = st.t + 0.55 + i * 0.16; st.delayed.push({ at, x: t.x, y: t.y, r, dmg: p.damage, src, fx: fxs, power: p.power, c }); drops.push({ x: t.x, y: t.y, at }); });
        ev({ t: "cast", s: src, k: "meteors", drops, r, c });
        return true;
      }
      if (b === "vortex") {
        const [t] = targets("smart", 360, 1); if (!t) return false;
        st.zones.push({ k: "tornado", x: t.x, y: t.y, r: p.radius || 90, dps: p.dps, until: st.t + p.duration, src, c, tick: 0 });
        ev({ t: "cast", s: src, k: "tornado", c });
        return true;
      }
      if (b === "drain") {
        const r = p.radius || 120; if (countNear(CX, CY, r) < 2) return false;
        st.zones.push({ k: "drain", follow: true, x: CX, y: CY, r, dps: p.dps, until: st.t + p.duration, src, c, tick: 0, hits: [] });
        ev({ t: "cast", s: src, k: "drain", c });
        return true;
      }
      if (b === "mark") {
        const [t] = targets("strongest", 460, 1); if (!t || (t.fx && t.fx.mark > st.t)) return false;
        const x = fxOf(t); x.mark = st.t + p.duration; x.markB = d.damage_taken_bonus || 0.4;
        ev({ t: "cast", s: src, k: "mark", id: t.id, x: t.x, y: t.y, c });
        return true;
      }
      if (b === "spread") {
        const ts = targets("nearest", 320, 2 + s.level); if (!ts.length) return false;
        for (const e of ts) { const x = fxOf(e); x.poison = { dps: Math.max(p.dps, 1), until: st.t + p.duration, src }; x.plague = { until: st.t + p.duration + 2, src, power: p.power }; }
        ev({ t: "cast", s: src, k: "plague", pts: ts.map(e => ({ x: e.x, y: e.y })), c });
        return true;
      }
      if (b === "curse") {
        const ts = targets("smart", 360, 4 + s.level); if (!ts.length) return false;
        for (const e of ts) { const x = fxOf(e); x.curse = st.t + p.duration; x.curseD = d.defence_reduction || 0.2; hitEnemy(e, p.damage, p.critC, p.critD, 0, src); }
        ev({ t: "cast", s: src, k: "curse", pts: ts.map(e => ({ x: e.x, y: e.y })), c });
        return true;
      }
      if (b === "death_burst") {
        const r = 230; if (countNear(CX, CY, r) < 3) return false;
        query(CX, CY, r, e => { fxOf(e).burst = { until: st.t + 4, dmg: p.damage, r: p.radius || 100, src }; });
        ev({ t: "cast", s: src, k: "souls", x: CX, y: CY, r, c });
        return true;
      }
      if (b === "shield") {
        if (st.shieldUntil > st.t || (countNear(CX, CY, 220) < 3 && hpFrac > 0.8)) return false;
        st.shield = p.shield; st.shieldMax = p.shield; st.shieldUntil = st.t + p.duration;
        ev({ t: "cast", s: src, k: "shield", c });
        return true;
      }
      if (b === "heal_aura") {
        if (hpFrac > 0.85) return false;
        st.zones.push({ k: "heal", follow: true, x: CX, y: CY, r: 60, hps: p.heal, until: st.t + p.duration, src, c });
        ev({ t: "cast", s: src, k: "heal", c });
        return true;
      }
      if (b === "heal_burst") {
        const r = p.radius || 130;
        if (hpFrac > 0.9 && countNear(CX, CY, r) < 4) return false;
        f.hp = Math.min(f.maxHp(), f.hp + p.heal);
        hitAll(CX, CY, r, p.damage, 4);
        ev({ t: "cast", s: src, k: "holy", x: CX, y: CY, r, c });
        return true;
      }
      if (b === "slow_field") {
        const r = p.radius || 200; if (countNear(CX, CY, r) < 4) return false;
        st.zones.push({ k: "slow", x: CX, y: CY, r, mul: 1 - (d.slow || 0.4), until: st.t + p.duration, src, c });
        ev({ t: "cast", s: src, k: "slow", x: CX, y: CY, r, c });
        return true;
      }
      if (b === "summon") {
        if (!countNear(CX, CY, 450)) return false;
        for (let i = 0; i < p.summons; i++) {
          const a = rnd() * 6.283;
          st.allies.push({ id: st.nextId++, kind: s.id === "ghost_cats" ? "ghost_cat" : "wolf", x: CX + Math.cos(a) * 30, y: CY + Math.sin(a) * 30,
            dmg: p.damage, until: st.t + p.summonDur, cd: 0, speed: 240, src, c, r: 10 });
        }
        ev({ t: "cast", s: src, k: "summon", c });
        return true;
      }
      if (b === "convert") {
        let best = null, bd = 1e12;
        query(CX, CY, 320, (e, d2) => { if (!e.boss && !e.fodder && !e.elite && d2 < bd) { bd = d2; best = e; } });
        if (!best) return false;
        best.alive = false;                                   // leaves the horde (no XP: he's on our side now)
        st.allies.push({ id: st.nextId++, kind: "bone", type: best.type, colour: best.colour, size: best.size, x: best.x, y: best.y,
          dmg: Math.max(10, best.dmg * 2), until: st.t + p.duration, cd: 0, speed: Math.max(120, best.speed * 1.6), src, c: 0x8fe36a, r: best.r });
        ev({ t: "cast", s: src, k: "convert", x: best.x, y: best.y, c: 0x8fe36a });
        return true;
      }
      if (b === "nuke") {
        // ☢️ rare and huge: it waits for a real crowd, lobs itself at the thickest
        // part, and goes off a moment later, leaving a glowing zone
        const r = p.radius || 260, ts = targets("random", 520, 14), need = d.min_targets || 25;
        let best = null, bn = 0;
        for (const t of ts) { const n = countNear(t.x, t.y, r * 0.6); if (n > bn) { bn = n; best = t; } }
        if (!best || bn < need) return false;
        const at = st.t + 1.1;
        st.delayed.push({ at, x: best.x, y: best.y, r, dmg: p.damage, src, nuke: true, power: p.power,
          zr: (d.zone_radius || 150) * modSum(s.mods, "area").mul * f.stats.get("area"), zdps: (d.zone_dps || 20) * p.power, zdur: (d.zone_duration || 5) * f.stats.get("duration") });
        ev({ t: "cast", s: src, k: "nuke", x: best.x, y: best.y, r, at, c });
        return true;
      }
      return false;
    }
    function castSpells(dt) {
      for (const s of st.spells) {
        s.cd -= dt;
        if (s.cd <= 0) s.cd = castSpell(s) ? spp(s).cooldown : 0.3;
      }
    }
    function updateZones(dt) {
      const f = st.flash;
      for (const z of st.zones) {
        if (z.follow) { z.x = CX; z.y = CY; }
        if (z.k === "tornado") {
          let best = null, bd = 1e12;
          query(z.x, z.y, 320, (e, d2) => { if (d2 < bd) { bd = d2; best = e; } });
          if (best) { const dx = best.x - z.x, dy = best.y - z.y, d = Math.hypot(dx, dy) || 1; z.x += dx / d * 70 * dt; z.y += dy / d * 70 * dt; }
          query(z.x, z.y, z.r, e => { if (!e.boss) { e.x += (z.x - e.x) * 2.2 * dt; e.y += (z.y - e.y) * 2.2 * dt; } });
        }
        if (z.k === "tornado" || z.k === "drain") {
          z.tick += dt;
          if (z.tick >= 0.25) {
            const dmg = z.dps * z.tick; z.tick = 0; let dealt = 0; z.hits = [];
            query(z.x, z.y, z.r, e => { dealt += hitEnemy(e, dmg, 0, 1, 0, z.src); if (z.hits && z.hits.length < 8) z.hits.push({ x: e.x, y: e.y }); });
            if (z.k === "drain" && dealt > 0) f.hp = Math.min(f.maxHp(), f.hp + dealt * 0.3 * f.stats.get("healing_power"));
          }
        }
        if (z.k === "rad") {                                   // ☢️ the glow left behind
          z.tick += dt;
          if (z.tick >= 0.25) { const dmg = z.dps * z.tick; z.tick = 0; query(z.x, z.y, z.r, e => { hitEnemy(e, dmg, 0, 1, 0, z.src, "rad"); }); }
        }
        if (z.k === "heal") f.hp = Math.min(f.maxHp(), f.hp + z.hps * dt);
        if (z.k === "slow") query(z.x, z.y, z.r, e => { e.slowMul = Math.min(e.slowMul == null ? 1 : e.slowMul, e.boss ? Math.max(z.mul, 0.7) : z.mul); });
      }
      st.zones = st.zones.filter(z => z.until > st.t);
      if (st.shieldUntil <= st.t) st.shield = 0;
    }
    function updateAllies(dt) {
      for (const a of st.allies) {
        let best = null, bd = 1e12;
        query(a.x, a.y, 420, (e, d2) => { if (d2 < bd) { bd = d2; best = e; } });
        if (!best) {                                         // nothing to bite: stay with Flash
          const dx = CX - a.x, dy = CY - a.y, d = Math.hypot(dx, dy) || 1;
          if (d > 50) { a.x += dx / d * a.speed * 0.6 * dt; a.y += dy / d * a.speed * 0.6 * dt; }
          continue;
        }
        const dx = best.x - a.x, dy = best.y - a.y, d = Math.sqrt(bd) || 1;
        a.face = dx >= 0 ? 1 : -1;
        if (d > best.r + a.r + 2) { a.x += dx / d * a.speed * dt; a.y += dy / d * a.speed * dt; }
        a.cd -= dt;
        if (a.cd <= 0 && d < best.r + a.r + 10) { a.cd = 0.55; hitEnemy(best, a.dmg, 0, 1, 3, a.src); ev({ t: "stab", x: best.x, y: best.y, w: a.src }); }
      }
      st.allies = st.allies.filter(a => a.until > st.t);
    }
    function nukeGoesOff(d) {
      let n = 0;
      query(d.x, d.y, d.r, (e, d2) => {
        n++;
        const k = 1 - Math.sqrt(d2) / (d.r + e.r);           // full damage in the middle, half at the edge
        hitEnemy(e, d.dmg * (0.5 + 0.5 * Math.max(0, k)), 0, 1, 0, d.src, "nuclear");
        if (e.alive && !e.boss) { const dx = e.x - d.x, dy = e.y - d.y, dd = Math.hypot(dx, dy) || 1; e.kx += dx / dd * 900 / e.size; e.ky += dy / dd * 900 / e.size; }
      });
      st.zones.push({ k: "rad", x: d.x, y: d.y, r: d.zr, dps: d.zdps, until: st.t + d.zdur, src: d.src, c: 0x9dff5a, tick: 0 });
      ev({ t: "nuke", x: d.x, y: d.y, r: d.r, zr: d.zr, n });
      ev({ t: "big", k: "nuke", x: d.x, y: d.y });
    }
    function updateDelayed() {
      if (!st.delayed.length) return;
      const keep = [];
      for (const d of st.delayed) {
        if (st.t < d.at) { keep.push(d); continue; }
        if (d.nuke) { nukeGoesOff(d); continue; }
        if (d.f) { d.f(); continue; }                     // a scheduled action (the route's elites)
        explode(d.x, d.y, d.r, d.dmg, 0, 1, d.src, d.fx, d.power, d.c);
      }
      st.delayed = keep;
    }

    // ------------------------------------------------------------------
    // Locations (Round 3 step 5, 11 Nov): where Flash fights. A row of
    // `locations` sets the floor (the renderer's business), the skeleton mix,
    // the boss and one hazard. With no location nothing here does anything,
    // and no random number is drawn, so a run without one plays as before.
    const hexN = (v, d) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? parseInt(v.slice(1), 16) : d;
    const LOCS = (data.locations || []).filter(l => l && l.id).sort((a, b) => (a.order || 0) - (b.order || 0));
    const LOCBY = byId(LOCS);
    const LC = { on: set("locations", "enabled", true), per: Math.max(1, set("locations", "lessons_per_location", 10)),
                 loop: set("locations", "loop", true), haz: set("locations", "hazards", true),
                 from: set("locations", "hazards_from_round", 2), dmg: set("locations", "hazard_damage", 1),
                 edmg: set("locations", "hazard_enemy_damage", 1) };
    let locWant = null;                       // where the next run (or the next round of this one) will be
    const locRow = () => (LC.on && st.loc && LOCBY[st.loc]) || null;
    // lesson number (1, 2, 3 ...) -> its location row
    function locationFor(n) {
      if (!LC.on || !LOCS.length) return null;
      let i = Math.floor((Math.max(1, n | 0) - 1) / LC.per);
      i = LC.loop ? i % LOCS.length : Math.min(i, LOCS.length - 1);
      return LOCS[i];
    }
    function enterLocation(id, quiet) {
      const was = st.loc; st.loc = LC.on && id && LOCBY[id] ? id : null;
      st.haz = { next: 0, list: [], id: 0 };
      if (tel) tel.location = st.loc;
      if (st.loc !== was && !quiet) { const L = locRow(); ev({ t: "location", id: st.loc, name: L ? L.name : "", icon: L ? L.icon || "" : "", thai: L ? L.thai || "" : "" }); }
    }
    // the mix: a location makes some skeletons commoner or rarer among those the stage allows
    const locWeight = e => { const L = locRow(), k = L && L.mix ? L.mix[e.id] : null; return (e.spawn_weight || 1) * (k == null ? 1 : Math.max(0, k)); };

    // archers and mages are capped at a share of the crowd: a location can raise or lower that cap
    const locRanged = () => { const L = locRow(); return L && L.ranged > 0 ? L.ranged : 1; };
    // ---- hazards: one per location, every `every` seconds, always with a warning.
    // st.haz.list holds the ones on their way (the renderer draws them, Flash steps out of them).
    function startHazard(hz) {
      const H0 = st.haz, f = st.flash, warn = hz.warn || 1.3, c = hexN(hz.colour, 0xffb03a);
      if (hz.kind === "sweep") {
        const dir = rnd() < 0.5 ? 1 : -1, r = hz.radius || 100;
        const y = clamp(f.y + (rnd() - 0.5) * r, B.y0 + r * 0.5, B.y1 - r * 0.5);
        H0.list.push({ id: ++H0.id, k: "sweep", hz, dir, y, r, x: dir > 0 ? -40 : W + 40, at: st.t + warn, warn, c, hitF: false });
        ev({ t: "hazard_warn", kind: "sweep", name: hz.name, icon: hz.icon || "⚠", side: dir > 0 ? 3 : 1 });
      } else {
        const n = Math.max(1, hz.count || 1), r = hz.radius || 60;
        for (let i = 0; i < n; i++) {       // the first lands where Flash is standing, the rest around him
          const x = i === 0 ? f.x : clamp(f.x + (rnd() - 0.5) * 640, B.x0, B.x1), y = i === 0 ? f.y : clamp(f.y + (rnd() - 0.5) * 640, B.y0, B.y1);
          H0.list.push({ id: ++H0.id, k: "strike", hz, x, y, r, at: st.t + warn + i * 0.18, warn, c });
        }
        ev({ t: "hazard_warn", kind: "strike", name: hz.name, icon: hz.icon || "⚠" });
      }
    }
    function hazardHurt(hz) {
      const d = st.flash.maxHp() * (hz.flash_damage || 0) * LC.dmg;
      // a share of his health whatever the director is doing (hurtFlash scales by intensity)
      if (d > 0) hurtFlash(d / Math.pow(st.intensity, DR.dmgPow), { type: "hazard", elite: false, alive: false });
    }
    function hazardEnemy(e, hz, el) {
      if (e.held) return;
      const d = e.max * (hz.enemy_damage || 0) * LC.edmg * (e.boss ? 0.1 : 1);
      if (d > 0) hitEnemy(e, d, 0, 1, 0, "hazard", el);
      if (!e.alive) return;
      if (el === "fire") applyStatus(e, "burn", 1, "hazard"); else if (el === "ice") chill(e, 1);
    }
    function updateHazards(dt) {
      const H0 = st.haz; if (!H0) return;
      const L = locRow(), hz = L && L.hazard;
      if (hz && LC.haz && !st.practice && st.round >= LC.from) {
        if (!H0.next) H0.next = st.t + Math.max(6, hz.every * (0.5 + rnd() * 0.5));
        else if (st.t >= H0.next) { H0.next = st.t + hz.every * (0.75 + rnd() * 0.5); startHazard(hz); }
      }
      if (!H0.list.length) return;
      const keep = [];
      for (const h of H0.list) {
        if (st.t < h.at) { keep.push(h); continue; }
        const z = h.hz, el = z.element && z.element !== "none" ? z.element : null;
        if (h.k === "strike") {
          ev({ t: "hazard", kind: "strike", x: h.x, y: h.y, r: h.r, c: h.c, el, icon: z.icon || "" });
          if (Math.hypot(CX - h.x, CY - h.y) < h.r + st.flash.r * 0.5) hazardHurt(z);
          if (st.phase !== "fight") return;
          query(h.x, h.y, h.r, e => { hazardEnemy(e, z, el); });
          if (z.slow > 0 && z.linger > 0) st.zones.push({ k: "slow", x: h.x, y: h.y, r: h.r, mul: 1 - z.slow, until: st.t + z.linger, src: "hazard", c: h.c });
          continue;
        }
        // a sweep: the front moves across; what it meets is hit once and carried along
        if (!h.going) { h.going = true; ev({ t: "hazard", kind: "sweep", y: h.y, r: h.r, dir: h.dir, c: h.c, el, icon: z.icon || "" }); }
        h.x += h.dir * (z.speed || 400) * dt;
        const f = st.flash, push = z.push || 0;
        if (!h.hitF && Math.abs(f.x - h.x) < 40 && Math.abs(f.y - h.y) < h.r) {
          h.hitF = true; f.vx += h.dir * push * 2; hazardHurt(z);
          if (st.phase !== "fight") return;
        }
        query(h.x, h.y, Math.hypot(40, h.r) + 4, e => {
          if (e.hz === h.id || Math.abs(e.x - h.x) > 40 || Math.abs(e.y - h.y) > h.r) return;
          e.hz = h.id;
          if (!e.boss && !e.held) e.kx += h.dir * push * 6 / Math.max(0.6, e.size);
          hazardEnemy(e, z, el);
        });
        if (h.dir > 0 ? h.x < W + 60 : h.x > -60) keep.push(h);
      }
      H0.list = keep;
    }

    // ---- bosses (boss_schedule: every 10 stages from stage 10)
    const BOSS_COLOUR = { skeleton_king: 0xffd23a, bone_dragon: 0xff7a4a, lich: 0xb59aff, bone_golem: 0xb8c4d0 };
    function bossRowFor(stage) {
      if (stage < BS.first || (stage - BS.first) % BS.every !== 0 || st.bossDone[stage]) return null;
      return BOSS_SCHED.find(r => stage >= r.from_stage && (r.to_stage == null || stage <= r.to_stage)) || null;
    }
    function spawnBoss(row) {
      st.bossDone[st.stage] = true;
      // a location has its own boss (under its own name); the bench's "boss now" with an id overrides it
      const L = locRow(), lb = L && !row.forced && L.boss && BOSSES[L.boss] ? L.boss : null;
      const pool = lb ? [lb] : (row.boss_pool || []).filter(id => BOSSES[id]);
      let def = BOSSES[pickOne(pool.length ? pool : Object.keys(BOSSES))]; if (!def) return;
      if (lb && L.boss_name) def = Object.assign({}, def, { name: L.boss_name });
      const base = (D.base[def.base] && D.base[def.base].stats) || { max_hp: 40, damage: 5, attack_speed: 1, movement_speed: 60, attack_range: 60 };
      const hpMul = lerpStage(D.scaling, "hp_mult", st.stage) * T.enemy_hp * BS.hp;
      const dmgMul = lerpStage(D.scaling, "damage_mult", st.stage) * T.enemy_damage * BS.damage;
      const max = Math.max(50, (base.max_hp || 40) * (def.hp_multiplier || 60) * hpMul * (lb ? L.boss_hp || 1 : 1));
      const e = {
        id: st.nextId++, type: def.id, role: "boss", ranged: false, x: W / 2, y: -50, kx: 0, ky: 0, alive: true, elite: false,
        boss: def, size: 3, r: 30, max, hp: max, dmg: (base.damage || 5) * dmgMul * 3, atkSpd: 0.7, range: 60,
        speed: (base.movement_speed || 60) * 0.55 * T.enemy_speed, def: 0.1, regen: 0, lifesteal: 0, atkT: 1, attacking: false,
        incoming: 0, hitT: 0, xp: def.xp || 250, gold: def.gold || 100, colour: BOSS_COLOUR[def.id] || 0xff6a6a, explodes: false,
        phase: 1, phases: Math.max(1, def.phases || 1), specT: 3, sumT: 5,
      };
      st.enemies.push(e); st.boss = e;
      if (tel) tel.bosses.push({ id: def.id, stage: st.stage, round: st.round, spawned: Math.round(st.fightT), down: null });
      ev({ t: "boss", id: def.id, name: def.name, encounter: row.encounter || "" });
    }
    function updateBoss(dt) {
      const e = st.boss;
      if (!e || !e.alive) { st.boss = null; return; }
      // 😡 enrage (30 Nov): a boss still standing after enrage_after seconds gets steadily deadlier
      e.age = (e.age || 0) + dt;
      if (BS.enrageAfter > 0 && e.age > BS.enrageAfter) {
        const k = Math.floor((e.age - BS.enrageAfter) / 10) + 1;
        if (k > (e.rage || 0)) {
          if (!e.rage) { e.baseDmg = e.dmg; ev({ t: "boss_phase", phase: "😡 enraged", name: e.boss.name }); }
          e.rage = k; e.dmg = e.baseDmg * Math.pow(1 + BS.enrageRate, k); e.speed *= 1.03;
        }
      }
      // phases: at each threshold the boss gets angrier
      const want = Math.min(e.phases, 1 + Math.floor((1 - e.hp / e.max) * e.phases));
      if (want > e.phase) { e.phase = want; e.speed *= 1.2; e.atkSpd *= 1.25; ev({ t: "boss_phase", phase: e.phase, name: e.boss.name }); }
      e.specT -= dt;
      if (e.specT <= 0) {
        e.specT = 3.6 / (1 + 0.3 * (e.phase - 1));
        const atk = pickOne(e.boss.attacks || ["slam"]) || "slam";
        const dx = CX - e.x, dy = CY - e.y, a0 = Math.atan2(dy, dx);
        if (/breath/.test(atk)) {
          for (let i = -3; i <= 3; i++) { const a = a0 + i * 0.12; st.eproj.push({ x: e.x, y: e.y, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, dmg: e.dmg * 0.5, alive: true, life: 4, src: e, colour: 0xff8a3a }); }
        } else if (/volley/.test(atk)) {
          for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; st.eproj.push({ x: e.x, y: e.y, vx: Math.cos(a) * 200, vy: Math.sin(a) * 200, dmg: e.dmg * 0.45, alive: true, life: 5, src: e, colour: 0xb59aff }); }
        } else if (/tail|sweep|nova/.test(atk)) {
          st.tele.push({ x: e.x, y: e.y, r: /nova/.test(atk) ? 230 : 160, at: st.t + 1.1, dmg: e.dmg * 1.2, src: e, c: /nova/.test(atk) ? 0xa66cff : 0xff7a4a, follow: e });
        } else {   // slam / smash: where Flash is standing now
          st.tele.push({ x: CX, y: CY, r: 95, at: st.t + 1.15, dmg: e.dmg * 1.6, src: e, c: 0xff5a3a });
        }
        ev({ t: "boss_attack", kind: atk });
      }
      if (e.boss.summons) {
        e.sumT -= dt;
        if (e.sumT <= 0) {
          e.sumT = 7 / (1 + 0.3 * (e.phase - 1));
          for (let i = 0; i < 2 + e.phase; i++) spawnEnemy(false, e.boss.summons, { x: e.x + (rnd() - 0.5) * 120, y: e.y + (rnd() - 0.5) * 120 });
          ev({ t: "boss_summon", x: e.x, y: e.y });
        }
      }
    }
    function updateTele() {
      if (!st.tele.length) return;
      const keep = [];
      for (const t of st.tele) {
        if (t.follow && t.follow.alive) { t.x = t.follow.x; t.y = t.follow.y; }
        if (st.t < t.at) { keep.push(t); continue; }
        ev({ t: "explode", x: t.x, y: t.y, r: t.r, enemy: true, c: t.c });
        if (Math.hypot(CX - t.x, CY - t.y) < t.r + st.flash.r * 0.5) hurtFlash(t.dmg, t.src);
      }
      st.tele = keep;
    }
    function bossDown(e) {
      st.boss = null; st.bossesKilled = (st.bossesKilled || 0) + 1;
      st.tele = [];
      st.pending += BS.picks;
      if (tel) { const b = tel.bosses.filter(x => x.id === e.type && x.down == null).pop(); if (b) b.down = Math.round(st.fightT); }
      ev({ t: "boss_down", id: e.type, name: e.boss.name, x: e.x, y: e.y, picks: BS.picks });
      if (st.stop && st.stop.kind === "boss") {
        dropFind({ kind: "chest", big: true, x: clamp(e.x, B.x0 + 40, B.x1 - 40), y: clamp(e.y, B.y0 + 40, B.y1 - 40) });
        placeBeaten();
      }
    }
    // 🏆 a place's boss is down: that place is beaten. Every place beaten = the game is won (then loops go on, endless)
    function placeBeaten() {
      if (!st.map || st.map.beat) return; st.map.beat = true;      // once a map (a boss with a second phase is still one boss)
      const id = st.loc || "_"; st.beaten = st.beaten || [];
      const first = !st.beaten.includes(id); if (first) st.beaten.push(id);
      const total = Math.max(1, LC.on ? LOCS.length : 1), n = st.beaten.filter(x => x === "_" || LOCBY[x]).length;
      ev({ t: "place", k: "beaten", loc: st.loc, first, n, total, loop: st.map ? st.map.loop || 0 : 0 });
      if (!st.won && n >= total) { st.won = true; ev({ t: "place", k: "won", n, total, round: st.round, kills: st.kills }); }
    }
    // the place after this one (by order), wrapping round to the first
    function nextPlace() {
      if (!LC.on || LOCS.length < 2) return null;
      const i = LOCS.findIndex(l => l.id === st.loc);
      return LOCS[(i + 1) % LOCS.length].id;
    }

    // ---- the shop, in the break between rounds
    function spellOffer(sp) {
      return withBuild({ kind: "spell", id: sp.id, name: sp.name, rarity: sp.rarity || "uncommon", desc: sp.description || "", tag: "New spell", tags: sp.tags });
    }
    function shopOffer(row) {
      const k = row.kind; let o = null;
      if (k === "item") {
        const pool = D.items.filter(it => it.effects && it.effects.length && (it.rarity || "common") === (row.rarity || "common"));
        const it = pool.length ? pickWeighted(pool, it => leanK({ kind: "item", id: it.id, tags: it.tags })) : null;
        if (it) {
          const pw = Math.round(stageK(SH.power) * 100) / 100, fx = scaleFx(it.effects, pw);
          o = withBuild({ kind: "item", id: it.id, name: it.name, rarity: it.rarity || "common", desc: pw > 1 ? fmtMods(fx) : (it.description || fmtMods(it.effects)), effects: fx, pow: pw, tags: it.tags });
        }
      } else if (k === "weapon") {
        if (st.weapons.length < S.slots + (st.tail ? 1 : 0)) {
          const ws = Object.values(D.weapons).filter(w => !st.owned[w.id] && (w.unlock_stage || 1) <= Math.max(2, st.stage));
          const w = ws.length ? pickWeighted(ws, w => leanK({ kind: "weapon", id: w.id, tags: w.tags })) : null;
          if (w) o = { kind: "weapon", id: w.id, name: w.name, rarity: w.rarity || "common", desc: w.description || "", tags: w.tags };
        }
      } else if (k === "spell") {
        const sps = Object.values(SPELLS).filter(s => !st.spellOwned[s.id] && (s.unlock_stage || 1) <= Math.max(1, st.stage));
        const sp = sps.length ? pickWeighted(sps, s => leanK({ kind: "spell", id: s.id, tags: s.tags })) : null;
        if (sp) o = spellOffer(sp);
      } else if (k === "upgrade") {
        const u = pickOne(D.upgrades.filter(u => u.applies_to === "global" && u.effects && u.effects.length));
        if (u) o = { kind: "stat", id: u.id, name: u.name, rarity: u.rarity || "common", desc: fmtMods(u.effects), effects: u.effects };
      } else if (k === "consumable") {
        o = { kind: "potion", id: row.id, name: row.name || "Healing potion", rarity: "common", desc: `Heals ${Math.round(SH.potion * 100)}% of Flash's HP now` };
      }
      if (!o) return null;
      return Object.assign(o, { row: row.id, price: Math.round((row.price || 50) * (1 + (st.stage - 1) * SH.growth)), tag: o.pow > 1.05 ? `×${o.pow.toFixed(1)} power` : "Shop" });
    }
    // ⬆ a weapon you own, one level, for gold
    function weaponUpOffer() {
      const ws = st.weapons.slice(); if (!ws.length) return null;
      for (let tries = 0; tries < 6; tries++) {
        const w = pickOne(ws);
        const ups = D.upgrades.filter(u => u.applies_to === "weapon" && u.effects && u.effects.length).filter(u => {
          const s0 = (u.effects[0] || {}).stat;
          if (["projectile_speed", "pierce", "bounces"].includes(s0) && !PROJECTILE(w.def.behaviour)) return false;
          return !(s0 === "bounces" && w.def.behaviour !== "bouncing_projectile");
        });
        const u = pickOne(ups); if (!u) continue;
        return { kind: "wup", id: u.id, wuid: w.uid, wid: w.id, name: `${w.def.name} · ${u.name}`, rarity: u.rarity || "uncommon", desc: fmtMods(u.effects),
                 price: Math.round(SH.upPrice * (1 + SH.upGrowth * (w.level - 1)) * stageK(SH.growth)), tag: `⬆ Lv ${w.level} → ${w.level + 1}`, row: "weapon_upgrade" };
      }
      return null;
    }
    // 💎 the vault: one rare-or-better item, at a premium
    function vaultOffer() {
      const best = D.items.filter(it => it.effects && it.effects.length && (TIER[it.rarity] || 0) >= 2);
      if (!best.length) return null;
      const top = best.filter(it => (TIER[it.rarity] || 0) >= 3);
      const lw = it => leanK({ kind: "item", id: it.id, tags: it.tags });
      const it = top.length && rnd() < 0.35 + 0.05 * st.stage ? pickWeighted(top, lw) : pickWeighted(best, lw);
      const row = SHOP.find(r => r.kind === "item" && r.rarity === it.rarity) || { price: 250 };
      const pw = Math.round(stageK(SH.power) * 100) / 100, fx = scaleFx(it.effects, pw);
      return withBuild({ kind: "item", id: it.id, name: it.name, rarity: it.rarity, desc: fmtMods(fx), effects: fx, pow: pw, row: "vault", tags: it.tags,
               price: Math.round((row.price || 250) * SH.vaultMarkup * stageK(SH.growth)), tag: "💎 Vault" + (pw > 1.05 ? ` · ×${pw.toFixed(1)}` : "") });
    }
    function makeShop(rerolls) {
      const rows = SHOP.filter(r => r.kind !== "reroll"), out = [];
      if (SH.vaultFrom && st.stage >= SH.vaultFrom) { const v = vaultOffer(); if (v) out.push(v); }
      if (SH.upFrom && st.stage >= SH.upFrom) { const u = weaponUpOffer(); if (u) out.push(u); }
      // rarer tiers more often as the stages go up
      const w = r => r.kind === "item" ? rarityW(r.rarity) * (1 + SH.shift * (TIER[r.rarity] || 0) * Math.max(0, st.stage - 1)) * 4 : r.kind === "consumable" ? 0.5 : 0.7;
      const want = SH.slots + out.length;           // the vault and the upgrade come on top of the usual slots
      for (let tries = 0; rows.length && out.length < want && tries < 60; tries++) {
        const o = shopOffer(pickWeighted(rows, w));
        if (o && !out.some(x => x.kind === o.kind && x.id === o.id)) out.push(o);
      }
      st.shop = { items: out, rerolls: rerolls || 0 };
    }
    const rerollPrice = () => { const row = SHOP.find(r => r.kind === "reroll");
      return Math.round((row ? row.price : SH.reroll) * (1 + 0.5 * (st.shop ? st.shop.rerolls : 0)) * (1 + (st.stage - 1) * SH.growth)); };
    function buy(i) {
      const sh = st.shop; if (!sh || st.phase !== "break") return false;
      const o = sh.items[i]; if (!o || o.sold || st.gold < o.price) return false;
      st.gold -= o.price; o.sold = true;
      applyOffer(o);
      if (tel) tel.shop.push({ round: st.round, bought: offerKey(o), price: o.price });
      ev({ t: "bought", name: o.name, price: o.price });
      return true;
    }
    function reroll() {
      if (!st.shop || st.phase !== "break") return false;
      const price = rerollPrice(); if (st.gold < price) return false;
      st.gold -= price; makeShop(st.shop.rerolls + 1);
      if (tel) tel.shop.push({ round: st.round, bought: "reroll", price });
      return true;
    }
    // every offer a run takes, in order, so a saved run can be rebuilt (Dan:
    // "do we have a way to save the game state? ... in learning mode, the game
    // might last longer")
    function logOffer(o) {
      if (!st.log || o.kind === "potion") return;
      const l = { k: o.kind, id: o.id };
      if (o.pow && o.pow !== 1) l.p = o.pow;
      if (o.kind === "wup") { const w = st.weapons.find(x => x.uid === o.wuid); l.w = o.wid || (w && w.id); }
      if (o.kind === "sup") { const sp = st.spells.find(x => x.uid === o.suid); l.s = o.sid || (sp && sp.id); }
      st.log.push(l);
    }
    function applyOffer(o) {
      logOffer(o);
      if (o.kind === "weapon") addWeapon(o.id);
      else if (o.kind === "spell") addSpell(o.id);
      else if (o.kind === "wup") { const w = st.weapons.find(x => x.uid === o.wuid); const u = D.upgrades.find(x => x.id === o.id); if (w && u) { w.mods.push(...u.effects); w.level++; } }
      else if (o.kind === "sup") { const s = st.spells.find(x => x.uid === o.suid); const u = D.upgrades.find(x => x.id === o.id); if (s && u) { s.mods.push(...u.effects); s.level++; } }
      else if (o.kind === "tail") st.tail = true;
      else if (o.kind === "evolve") { const w = st.weapons.find(x => x.uid === o.wuid) || st.owned[o.wid], r = w && evoFor(w);
        if (w && r && r.id === o.id) { const from = w.def.name; evolveWeapon(w, r); ev({ t: "evolved", id: r.id, wid: w.id, name: r.name, from, icon: r.icon || "✨", el: r.element || null });
          if (tel) (tel.evolved = tel.evolved || []).push({ round: st.round, id: r.id }); } }
      else if (o.kind === "potion") { const f = st.flash; f.hp = Math.min(f.maxHp(), f.hp + f.maxHp() * SH.potion); }
      else if (o.effects) {
        changeMax(() => st.flash.stats.add(o.effects, "perm"));
        if (o.kind === "item") st.items[o.id] = (st.items[o.id] || 0) + 1; else if (o.id) st.taken[o.id] = (st.taken[o.id] || 0) + 1;
      }
      if (o.kind !== "potion") recalcBuild();
    }

    // ------------------------------------------------------------ rewards
    const DASH = { every: Math.max(1, set("words", "dash_every", 5)), radius: set("words", "dash_radius", 240),
                   damage: set("words", "dash_damage", 15), per_level: set("words", "dash_damage_per_level", 4),
                   knockback: set("words", "dash_knockback", 160) };
    function flashDash() {
      if (!st.flash || st.phase !== "fight") return;
      const dmg = DASH.damage + DASH.per_level * st.level, hits = [];
      buildGrid();                   // called between steps (a reward arrived): the grid may be stale
      query(CX, CY, DASH.radius, (e, d2) => hits.push([e, Math.sqrt(d2)]));
      for (const [e, d] of hits) hitEnemy(e, dmg, 0, 1, DASH.knockback * (0.5 + 0.5 * Math.max(0, 1 - d / DASH.radius)), "flash_dash");
      ev({ t: "dash", x: CX, y: CY, r: DASH.radius, n: hits.length, streak: st.streak });
      if (tel && tel.study.length < 5000) tel.study.push([Math.round(st.fightT * 10) / 10, "flash_dash", hits.length]);
    }
    function applyReward(d) {
      d = d || {};
      if (st.paused) return;               // a paused game earns nothing
      const kind = d.kind || "reward", source = d.source || "quiz";
      const logStudy = (what, strength) => { if (tel && tel.study.length < 5000) tel.study.push([Math.round(st.fightT * 10) / 10, what, strength]); };
      if (kind === "warning") { logStudy("warning", 0); st.warning = { text: d.message || "Flash needs quiz answers to survive!", until: st.t + 6 }; ev({ t: "warning", text: st.warning.text }); return; }
      if (typeof d.streak === "number") st.streak = d.streak;
      const row = D.rewards.find(r => r.kind === kind && r.source === source) || D.rewards.find(r => r.kind === kind);
      if (!row) return;
      const strength = clamp(d.strength == null ? 1 : +d.strength, 0, 1);
      if (row.kind === "penalty") {
        if (row.clears_buffs === "all") { for (const b of st.buffs) st.flash.stats.remove(b.id); st.buffs = []; }
        else if (row.clears_buffs !== "none" && st.buffs.length) { const b = st.buffs.pop(); st.flash.stats.remove(b.id); }
        st.streak = 0;
        logStudy("penalty", 0);
        if (tel) { add(tel.rewards, "penalty", 1); if (accR) accR.penalties++; }
        ev({ t: "reward", text: row.floating_text || "Oops!", bad: true });
        return;
      }
      const streakMul = 1 + (row.streak_bonus_per_step || 0) * Math.min(st.streak, row.streak_cap || 999);
      const scale = strength * streakMul * T.study_power;
      if (!row.stacks) {
        const old = st.buffs.find(b => b.row === row.id);
        if (old) { old.until = st.fightT + (row.duration || 10); old.total = row.duration || 10; }
      }
      if (row.stacks || !st.buffs.find(b => b.row === row.id)) {
        const b = { id: "buff" + st.nextId++, row: row.id, source, until: st.fightT + (row.duration || 10), total: row.duration || 10 };
        changeMax(() => st.flash.stats.add(row.effects, b.id, scale));
        st.buffs.push(b);
      }
      if (row.heal_pct) st.flash.hp = Math.min(st.flash.maxHp(), st.flash.hp + st.flash.maxHp() * row.heal_pct * scale);
      logStudy(source, Math.round(strength * 100) / 100);
      // "in a flash": every DASH.every quiz answers in a row, Flash lets out a
      // blue shockwave that throws back (and hurts) everything close by
      // (the word card asks for it on its own streaks: d.dash)
      if ((source === "quiz" || d.dash) && st.streak > 0 && st.streak % DASH.every === 0) flashDash();
      if (tel) { add(tel.rewards, source, 1); acc1.rewards++; if (accR) accR.rewards++; }
      const text = (row.floating_text || "+POWER").replace("{word}", d.word || "").replace(/\(\s*\)/, "").trim();
      ev({ t: "reward", text, source });
    }
    function updateBuffs() {
      const keep = [];
      for (const b of st.buffs) {
        if (st.fightT >= b.until) changeMax(() => st.flash.stats.remove(b.id));
        else keep.push(b);
      }
      st.buffs = keep;
      if (st.warning && st.t > st.warning.until) st.warning = null;
    }

    // ------------------------------------------------------------- offers
    const rarityW = r => (D.rarity[r] && D.rarity[r].weight) || ({ common: .6, uncommon: .25, rare: .1, epic: .04, legendary: .009, mythical: .001 }[r] || .3);
    const fmtMods = mods => (mods || []).map(m => {
      const n = m.stat.replace(/_/g, " ");
      if (m.op === "add_pct") return `+${Math.round(m.value * 100)}% ${n}`;
      if (m.op === "multiply") return `x${m.value} ${n}`;
      return (Math.abs(m.value) < 1 && m.value !== 0 ? `${m.value > 0 ? "+" : ""}${Math.round(m.value * 100)}% ` : `${m.value > 0 ? "+" : ""}${m.value} `) + n;
    }).join(", ");
    const PROJECTILE = b => /projectile/.test(b);
    function makeOffer() {
      const pool = [];
      const slots = S.slots + (st.tail ? 1 : 0);
      const available = Object.values(D.weapons).filter(w => (w.unlock_stage || 1) <= 2 || w.starting);
      if (st.weapons.length < slots)
        for (const w of available) if (!st.owned[w.id]) pool.push({ kind: "weapon", id: w.id, name: w.name, rarity: w.rarity || "common",
          desc: w.description || "", tag: "New weapon", tags: w.tags });
      for (const w of st.weapons) {
        for (const u of D.upgrades.filter(u => u.applies_to === "weapon")) {
          const st_ = (u.effects[0] || {}).stat;
          if (["projectile_speed", "pierce", "bounces"].includes(st_) && !PROJECTILE(w.def.behaviour)) continue;
          if (st_ === "bounces" && w.def.behaviour !== "bouncing_projectile") continue;
          pool.push({ kind: "wup", id: u.id, wuid: w.uid, wid: w.id, name: `${w.def.name} · ${u.name}`, rarity: u.rarity || "common",
            desc: fmtMods(u.effects), tag: `Lv ${w.level} → ${w.level + 1}` });
        }
      }
      for (const u of D.upgrades.filter(u => u.applies_to === "global")) {
        if (u.id === "extra_weapon_slot") { if (!st.tail && st.weapons.length >= S.slots) pool.push({ kind: "tail", id: u.id, name: u.name, rarity: u.rarity || "legendary", desc: u.description, tag: "Special" }); continue; }
        if (u.effects && u.effects.length) pool.push({ kind: "stat", id: u.id, name: u.name, rarity: u.rarity || "common", desc: fmtMods(u.effects), tag: "Upgrade", effects: u.effects });
      }
      for (const sp of Object.values(SPELLS)) if (!st.spellOwned[sp.id] && (sp.unlock_stage || 1) <= Math.max(1, st.stage)) pool.push(spellOffer(sp));
      for (const s of st.spells) {
        if (s.level >= 8) continue;
        for (const u of D.upgrades.filter(u => u.applies_to === "spell")) {
          const st_ = (u.effects[0] || {}).stat, b = s.def.behaviour;
          if (st_ === "projectile_count" && b !== "projectile") continue;
          if (st_ === "summon_duration" && b !== "summon") continue;
          if (st_ === "healing_power" && !/heal|drain/.test(b)) continue;
          if (st_ === "targets" && !/chain|spread|curse|projectile/.test(b)) continue;
          if (st_ === "area" && !s.def.radius && !/nova|ground_area|area_drop|vortex|slow_field|drain/.test(b)) continue;
          pool.push({ kind: "sup", id: u.id, suid: s.uid, sid: s.id, name: `${s.def.name} · ${u.name}`, rarity: u.rarity || "common",
            desc: fmtMods(u.effects), tag: `Lv ${s.level} → ${s.level + 1}` });
        }
      }
      for (const it of D.items) if (it.effects && it.effects.length) pool.push(withBuild({ kind: "item", id: it.id, name: it.name, rarity: it.rarity || "common", desc: it.description || fmtMods(it.effects), tag: "Item", effects: it.effects, tags: it.tags }));
      for (const p of D.passives) if (p.trigger === "always" && p.effects && p.effects.length) pool.push({ kind: "passive", id: p.id, name: p.name, rarity: p.rarity || "uncommon", desc: p.description || fmtMods(p.effects), tag: "Passive", effects: p.effects });
      const out = [], used = new Set();
      // leaning towards the build changes WHICH item, weapon or spell comes up, not how many of
      // them do: each kind's lean is divided by that kind's average, so the mix of kinds stays put
      const lk = new Map(), ls = {}, ln = {};
      for (const o of pool) { const k = leanK(o); lk.set(o, k); ls[o.kind] = (ls[o.kind] || 0) + k; ln[o.kind] = (ln[o.kind] || 0) + 1; }
      const lean = o => lk.get(o) * ln[o.kind] / ls[o.kind];
      for (let i = 0; i < S.choices && pool.length; i++) {
        let pick, tries = 0;
        // favour_current_build: upgrades to what Flash already has come up more often
        do { pick = pickWeighted(pool, o => rarityW(o.rarity) * (o.kind === "weapon" ? 1.6 : o.kind === "spell" ? 1.3
               : o.kind === "wup" || o.kind === "sup" ? 1.2 * (1 + FAVOUR) : 1) * lean(o)); tries++; }
        while (used.has(pick.kind + pick.id + (pick.wuid || "")) && tries < 30);
        used.add(pick.kind + pick.id + (pick.wuid || ""));
        out.push(pick);
      }
      // ✨ a weapon that can evolve: the evolution is always one of the choices
      for (const w of st.weapons) { const r = evoReady(w); if (r && out.length) { out[0] = evolveOffer(w, r); break; } }
      return out;
    }
    const offerKey = o => o.kind === "wup" ? `wup:${o.wid}:${o.id}` : o.kind === "sup" ? `sup:${o.sid}:${o.id}` : `${o.kind}:${o.id}`;
    function choose(i) {
      if (!st.offer || !st.offer[i]) return;
      const o = st.offer[i];
      if (tel) tel.picks.push({ round: st.round, level: st.level, offered: st.offer.map(offerKey), picked: offerKey(o) });
      applyOffer(o);
      st.picked = (st.picked || []).concat([o.name]);
      st.pending--;
      st.offer = st.pending > 0 ? makeOffer() : null;
      ev({ t: "picked", name: o.name });
    }
    function skip() {
      if (!st.offer) return;
      if (tel) tel.picks.push({ round: st.round, level: st.level, offered: st.offer.map(offerKey), picked: "skip" });
      st.gold += S.skipGold; st.pending--;
      st.offer = st.pending > 0 ? makeOffer() : null;
    }

    // -------------------------------------------------------------- flow
    function startRun(weaponId, kitId, seed) {
      st.seed = (seed >>> 0) || newSeed();
      if (!opts.random) RNG = mulberry32(hashSeed(st.seed, "fight"));
      Object.assign(st, { phase: "fight", paused: false, t: 0, fightT: 0, roundT: 0, round: 1, stage: 1, level: 1,
        xp: 0, xpNext: xpNext(1), gold: 0, kills: 0, pending: 0, offer: null, weapons: [], owned: {}, tail: false,
        buffs: [], enemies: [], proj: [], eproj: [], spawnAcc: 0, warning: null, streak: 0, runStats: null,
        damageDone: 0, dmgBy: {}, rDmgBy: {}, picked: [], wave: null, pops: [], combo: 0, lastKillT: -9, comboMax: 0, wavesCleared: 0,
        intensity: 1, stressAvg: 0, danger: false, minHpRound: 1, lastHitBy: null,
        stressUsed: !!st.god, megaUsed: false,
        spells: [], spellOwned: {}, zones: [], allies: [], delayed: [], tele: [], boss: null, bossDone: {}, bossesKilled: 0,
        bossQueue: null, shop: null, shield: 0, shieldMax: 0, shieldUntil: 0, practice: false, log: [], startWeapon: weaponId || null,
        paws: [], pickups: [], bodies: [], tumbling: [], lanes: [], skBumps: 0, fish: 0, eatAt: 0, livesUsed: 0, safeUntil: 0,
        items: {}, taken: {}, kit: null, build: { counts: {}, tiers: {} } });
      enterLocation(locWant, true);
      for (const k in ELX) delete ELX[k];
      CX = W / 2; CY = H / 2;
      st.flash = newFlash();
      // a starting kit: its weapons, spells and items, a tag and a small perk. It isn't
      // in the run's log (a saved run remembers the kit and starts from it again)
      const kit = kitId && KITS[kitId] && (KITS[kitId].weapons || []).some(id => D.weapons[id]) ? KITS[kitId] : null;
      if (kit) {
        st.kit = kit.id;
        for (const id of kit.weapons) if (D.weapons[id] && !st.owned[id] && st.weapons.length < S.slots) addWeapon(id);
        for (const id of kit.spells || []) addSpell(id);
        for (const id of kit.items || []) { const it = itemById[id]; if (it && it.effects) { st.flash.stats.add(it.effects, "perm"); st.items[id] = (st.items[id] || 0) + 1; } }
        if (kit.effects && kit.effects.length) st.flash.stats.add(kit.effects, "kit");
        st.flash.hp = st.flash.maxHp();
        st.startWeapon = st.weapons[0].id;
      } else addWeapon(weaponId || Object.values(D.weapons).find(w => w.starting).id);
      recalcBuild(true);
      telStart(st.weapons[0].id);
      if (tel) { tel.kit = st.kit; tel.location = st.loc; tel.seed = st.seed; }
      st.loop = 0; st.mapsDone = 0; st.stopId = null; st.nextStop = null; st.skipCol = false; st.visited = []; st.dogRounds = 0; st.gamble = null;
      st.beaten = []; st.won = false;            // 🏆 places whose boss Flash beat this run; all of them = the game is won
      st.map = RT.on ? genMap(st.seed, st.loc, 1, 0) : null;
      if (st.map) st.nextStop = autoPickStart();
      enterStop();
      if (!st.stop || st.stop.kind !== "horde") for (let i = 0; i < S.initial; i++) spawnEnemy();
      st.fleeUntil = 0; planFinds(); stopRound();
      ev({ t: "start" });
    }
    // ---- saving a run: only between rounds, when the arena is empty. What is
    // kept is the run's recipe (the starting weapon and every pick, upgrade
    // and purchase, in order) and its numbers; restoring replays the recipe.
    const RUN_KEEP = ["round", "stage", "level", "xp", "xpNext", "gold", "kills", "pending", "damageDone", "dmgBy", "comboMax",
                      "wavesCleared", "fightT", "t", "bossesKilled", "mode", "fish", "livesUsed", "beaten", "won", "loop"];
    function exportRun() {
      if (st.phase !== "break" || st.practice || !st.flash || !st.log) return null;
      const n = {}; for (const k of RUN_KEEP) n[k] = st[k];
      n.bossDone = Object.assign({}, st.bossDone); n.hp = st.flash.hp / st.flash.maxHp(); n.picked = (st.picked || []).slice(-60);
      if (st.map) n.route = { n: st.map.n, loop: st.map.loop || 0, stop: st.stopId, visited: (st.visited || []).slice(), next: st.nextStop || null };
      return { v: 1, start: st.startWeapon || (st.weapons[0] && st.weapons[0].id), kit: st.kit || null, loc: st.loc || null, seed: st.seed, log: st.log.slice(), n, data: DATA_HASH, at: Date.now() };
    }
    function restoreRun(s) {
      if (!s || !s.start || !D.weapons[s.start] || !Array.isArray(s.log) || !s.n) return false;
      if (s.loc !== undefined) locWant = s.loc && LOCBY[s.loc] ? s.loc : null;      // a saved run comes back where it was
      startRun(s.start, s.kit, s.seed);
      st.enemies = []; st.events = [];
      const log = st.log = [];
      const eff = (list, id) => { const x = (list || []).find(r => r.id === id); return x && x.effects && x.effects.length ? x.effects : null; };
      for (const l of s.log) {
        if (!l || !l.k) continue;
        if (l.k === "weapon") { if (D.weapons[l.id] && !st.owned[l.id]) addWeapon(l.id); else continue; }
        else if (l.k === "spell") { if (!addSpell(l.id)) continue; }
        else if (l.k === "wup") { const w = st.owned[l.w], u = D.upgrades.find(x => x.id === l.id); if (!w || !u) continue; w.mods.push(...u.effects); w.level++; }
        else if (l.k === "sup") { const sp = st.spellOwned[l.s], u = D.upgrades.find(x => x.id === l.id); if (!sp || !u) continue; sp.mods.push(...u.effects); sp.level++; }
        else if (l.k === "tail") st.tail = true;
        else if (l.k === "evolve") { const r = D.evos.find(x => x.id === l.id), w = r && st.owned[r.from]; if (!w || w.evo) continue; evolveWeapon(w, r); }
        else {
          let e = l.k === "stat" ? eff(D.upgrades, l.id) : l.k === "item" ? eff(D.items, l.id) : l.k === "passive" ? eff(D.passives, l.id) : null;
          if (!e) continue;
          if (l.p) e = scaleFx(e, l.p);
          changeMax(() => st.flash.stats.add(e, "perm"));
          if (l.k === "item") st.items[l.id] = (st.items[l.id] || 0) + 1; else st.taken[l.id] = (st.taken[l.id] || 0) + 1;
        }
        log.push(l);
      }
      recalcBuild(true);
      for (const k of RUN_KEEP) if (s.n[k] !== undefined) st[k] = s.n[k];
      st.bossDone = Object.assign({}, s.n.bossDone || {}); st.picked = (s.n.picked || []).slice();
      st.beaten = (s.n.beaten || []).slice(); st.won = !!s.n.won;
      if (RT.on && s.n.route) {                  // back on the same map, at the same stop
        const r = s.n.route; st.map = genMap(st.seed, st.loc, r.n || 1, r.loop || 0); st.loop = r.loop || 0;
        st.stopId = r.stop; st.stop = stopOf(r.stop); st.visited = (r.visited || []).slice(); st.nextStop = r.next || null;
      }
      st.flash.hp = st.flash.maxHp() * Math.max(0.05, Math.min(1, +s.n.hp || 1));
      st.phase = "break"; st.roundT = 0;
      st.offer = st.pending > 0 ? makeOffer() : null;
      makeShop(0);
      if (tel) tel.resumed = { round: st.round, level: st.level, saved_at: s.at || null };
      ev({ t: "resumed", round: st.round });
      return true;
    }
    function endRound() {
      st.phase = "break";
      st.lastRoundMinHp = st.minHpRound;
      telRoundEnd(); st.danger = false;
      for (const e of st.enemies) if (e.alive) ev({ t: "death", x: e.x, y: e.y, colour: e.colour, size: e.size, quiet: true });
      st.enemies = []; st.proj = []; st.eproj = [];
      st.zones = []; st.allies = []; st.delayed = []; st.tele = []; st.boss = null; st.paws = [];
      if (st.haz) st.haz.list = [];
      if (st.findOpen) claimFind("miss");                 // the round ended with a question up
      if (st.stop && st.stop.kind === "food" && !st.practice) {     // 🍜 the food stall: pick 1 of 3 dishes
        const r = rngFor("stall:" + st.round + ":" + (st.loop || 0)), ds = [];
        for (let k = 0; k < 20 && ds.length < 3; k++) { const f = pickFood(r, true); if (!ds.includes(f.id)) ds.push(f.id); }
        st.stall = { dishes: ds, done: false };
        if (opts.autoFinds) stallPick(0, typeof opts.autoFinds === "function" ? opts.autoFinds({ kind: "food" }) : "silver");
      }
      if (st.gamble && st.gamble.open) settleGamble("miss");
      st.finds = []; st.findPlan = [];
      // fish left on the floor are scooped up at the end of a round (if there's room)
      let scooped = 0;
      for (const p of st.pickups) if (st.fish < FI.carry) { st.fish++; scooped++; }
      st.pickups = [];
      if (scooped) ev({ t: "fish", k: "scoop", n: st.fish, got: scooped });
      st.offer = st.pending > 0 ? makeOffer() : null;
      makeShop(0);
      ev({ t: "round_end", round: st.round });
    }
    function nextRound() {
      if (st.phase !== "break" || st.pending > 0) return;
      st.round++; st.roundT = 0; st.phase = "fight"; st.spawnAcc = 0; st.minHpRound = 1; st.shop = null; st.rDmgBy = {};
      st.intensity = 1 + (st.intensity - 1) * 0.5;          // a breather at the start of each round
      // the lesson moved on to another location while this run was going: the new round is there
      // (with the route map on, the route decides: a run moves on to the next place by beating a boss)
      if (!(RT.on && st.map) && locWant !== (st.loc || null)) enterLocation(locWant);
      if (st.haz) { st.haz.next = 0; st.haz.list = []; }
      enterStop();
      if (st.dogRounds > 0) st.dogRounds--;
      ev({ t: "round_start", round: st.round });
      st.fleeUntil = 0; planFinds();
      const routed = !!st.stop;
      const mw = routed ? null : waveFor(st.round);
      if (routed && stopRound()) { telRoundStart(); return; }
      if (mw) startWave(mw);
      else for (let i = 0; i < S.initial + st.round; i++) spawnEnemy();
      // an ambush, some time in this round (rows with ambush: true and a chance)
      st.ambushAt = 0; st.ambushRow = null;
      if (!mw && (!routed || st.stop.kind === "fight")) {
        const am = D.waves.filter(w => w.ambush && st.round >= (w.from_round || 1) && rnd() < (w.chance || 0));
        if (am.length) { st.ambushRow = am.sort((a, b) => (b.total || 0) - (a.total || 0))[0]; st.ambushAt = S.roundLen * (0.25 + rnd() * 0.45); }
      }
      telRoundStart();
    }
    // ---- learning mode after Flash falls (Dan: "very few skeletons, we show
    // the user the correct answers ... then test mode, if the user gets above
    // 80% they get a bonus item next run"). The renderer runs the words; the
    // sim only keeps the arena calm and Flash safe, and gives no XP or gold.
    // The finished run's record is put aside so practice adds nothing to it
    // but the result (tel.learn).
    const PR = { every: set("learn", "skeleton_every", 3.5), max: set("learn", "skeleton_max", 3) };
    // the run's mode, chosen on the start screen: "learn" (hints, gentler) or "test"
    // Learn mode is the normal game with the answers showing (Dan: "learn mode
    // = normal mode but with all the answers, we don't need to make the game
    // easier"). These stay as knobs, off by default: 1 = normal damage, 0 = no
    // health floor, 1 = normal skeleton rate.
    const LEARN_DMG = set("modes", "learn_enemy_damage", 1), LEARN_FLOOR = set("modes", "learn_hp_floor", 0),
          LEARN_SPAWN = set("modes", "learn_spawn_rate", 1);
    let practiceTel = null;
    function startPractice() {
      if (st.phase !== "over" || !st.flash) return false;
      practiceTel = tel; tel = null; accR = null;
      Object.assign(st, { phase: "fight", paused: false, practice: true, enemies: [], proj: [], eproj: [], zones: [], allies: [], paws: [], pickups: [], bodies: [], tumbling: [],
        delayed: [], tele: [], pops: [], boss: null, bossQueue: null, wave: null, offer: null, shop: null, pending: 0, buffs: [],
        danger: false, intensity: 1, spawnAcc: PR.every - 1, warning: null, surge: false, combo: 0 });
      const f = st.flash; f.hp = f.maxHp(); f.hurtT = 0;
      ev({ t: "practice", on: true });
      return true;
    }
    function endPractice(result) {
      if (!st.practice) return false;
      st.practice = false; tel = practiceTel; practiceTel = null;
      if (tel && result) (tel.learn = tel.learn || []).push(result);
      for (const e of st.enemies) if (e.alive) ev({ t: "death", x: e.x, y: e.y, colour: e.colour, size: e.size, quiet: true });
      Object.assign(st, { phase: "over", enemies: [], proj: [], eproj: [], zones: [], allies: [], delayed: [], tele: [], paws: [], pickups: [], bodies: [], tumbling: [] });
      ev({ t: "practice", on: false });
      return true;
    }
    // a study bonus carried into a new run: one item, as if picked
    function grantItem(id) {
      const it = D.items.find(x => x.id === id && x.effects && x.effects.length);
      if (!it || !st.flash) return null;
      applyOffer({ kind: "item", id: it.id, name: it.name, effects: it.effects });
      if (tel) (tel.bonus = tel.bonus || []).push(it.id);
      return it;
    }
    // which item a pass earns: random, from the better rarities when there are any
    function bonusItem() {
      const want = set("learn", "bonus_rarities", ["rare", "epic"]);
      const all = D.items.filter(it => it.effects && it.effects.length);
      const pool = all.filter(it => (want || []).includes(it.rarity || "common"));
      const from = pool.length ? pool : all;
      return from.length ? from[Math.floor(rnd() * from.length)] : null;
    }
    function gameOver(win) {
      if (st.phase === "over") return;
      st.phase = "over"; if (!win) st.flash.hp = 0;
      st.paused = false;                       // "paused" only means something in a fight (the bench can end a paused run)
      st.runStats = { round: st.round, stage: st.stage, level: st.level, kills: st.kills, gold: st.gold,
                      time: st.fightT, weapons: st.weapons.map(w => `${w.def.name} Lv${w.level}`), damage: Math.round(st.damageDone),
                      comboMax: st.comboMax, waves: st.wavesCleared, places: (st.beaten || []).length,
                      placesTotal: LC.on ? LOCS.length : 1, won: !!win };
      telRoundEnd();
      if (tel) {
        tel.status = win ? "won" : "over";
        tel.final = { round: st.round, stage: st.stage, level: st.level, kills: st.kills, seconds: Math.round(st.fightT),
          cause: st.lastHitBy || "unknown", damage: Math.round(st.damageDone), combo_max: st.comboMax,
          waves: st.wavesCleared, gold: st.gold, weapons: st.weapons.map(w => ({ id: w.id, level: w.level })),
          spells: st.spells.map(s => ({ id: s.id, level: s.level })), bosses: st.bossesKilled || 0 };
      }
      ev({ t: "over", stats: st.runStats });
    }

    // ------------------------------------------------------ smart movement
    // Every decide_every seconds Flash scores 16 directions (and standing
    // still) by where he'd be after look_ahead seconds: nearby skeletons
    // (elites count more), incoming arrows, being boxed in on many sides,
    // walls, and how far he is from his weapons' sweet spot. He takes the
    // safest, with a little inertia so he doesn't jitter.
    let prefRange = 120;
    // Where Flash may stand: the HUD covers the top ~110 units and the weapon
    // slots the bottom ~70, so those count as walls.
    const B = { x0: 30, x1: W - 30, y0: 125, y1: H - 85 };
    function chooseDir() {
      const f = st.flash, T = MV.lookahead;
      const sp = MV.speed * (1 + f.stats.mods.filter(m => m.stat === "movement_speed" && m.op === "add_pct").reduce((a, m) => a + m.value, 0));
      let maxR = 60;
      for (const w of st.weapons) maxR = Math.max(maxR, w.def.behaviour === "orbit" ? w.def.range * 0.8 : w.def.range);
      prefRange = maxR * MV.prefer;
      const near = [];
      query(f.x, f.y, 280, (e) => { if (near.length < 160) near.push(e); });
      let hunt = null;
      if (!near.length && st.enemies.length) {          // nothing close: go and find them
        let bd = 1e12;
        for (const e of st.enemies) { const d = (e.x - f.x) ** 2 + (e.y - f.y) ** 2; if (d < bd) { bd = d; hunt = e; } }
      }
      const shots = [];
      for (const p of st.eproj) { const dx = p.x - f.x, dy = p.y - f.y; if (dx * dx + dy * dy < 260 * 260) shots.push(p); if (shots.length > 60) break; }
      const goal = findGoal();                           // 🎁 a find worth walking to
      let best = 16, bestS = Infinity;
      for (let k = 0; k <= 16; k++) {
        const a = k * Math.PI / 8, dx = k < 16 ? Math.cos(a) : 0, dy = k < 16 ? Math.sin(a) : 0;
        const px = f.x + dx * sp * T, py = f.y + dy * sp * T;
        let sc = 0;
        const m = MV.margin, wl = Math.min(px - B.x0, B.x1 - px, py - B.y0, B.y1 - py);
        if (wl < m) sc += ((m - wl) / m) ** 2 * 6;
        // walls block escape routes too: a corner is a trap
        let mask = 0, nd = 1e9;
        const reach = 130;
        if (px - B.x0 < reach) mask |= 1 << 0 | 1 << 7;
        if (B.x1 - px < reach) mask |= 1 << 3 | 1 << 4;
        if (py - B.y0 < reach) mask |= 1 << 1 | 1 << 2;
        if (B.y1 - py < reach) mask |= 1 << 5 | 1 << 6;
        for (const e of near) {
          const ex = e.x - px, ey = e.y - py, d = Math.sqrt(ex * ex + ey * ey);
          const gap = Math.max(4, d - e.r - f.r);
          const w = (e.elite ? 2.5 : 1) * (e.ranged ? 0.4 : 1);
          sc += MV.fear * w * 220 / (gap * gap);
          if (d < nd) nd = d;
          if (d < 150) mask |= 1 << (((Math.atan2(ey, ex) + Math.PI) / (Math.PI / 4)) | 0) % 8;
        }
        let sides = 0; for (let b = 0; b < 8; b++) if (mask & (1 << b)) sides++;
        if (sides >= 6) sc += MV.trap * (sides - 5) * 1.5;
        for (const p of shots) {                          // closest approach of each arrow to where I'd be
          const vx = p.vx * T, vy = p.vy * T, wx = px - p.x, wy = py - p.y;
          const tt = Math.max(0, Math.min(1, (wx * vx + wy * vy) / (vx * vx + vy * vy || 1)));
          const cx = p.x + vx * tt - px, cy = p.y + vy * tt - py, dd = Math.sqrt(cx * cx + cy * cy);
          if (dd < 28) sc += 3 * (1 - dd / 28);
        }
        for (const t of st.tele) {                       // a boss attack is about to land here: get out
          const dd = Math.hypot(px - t.x, py - t.y);
          if (dd < t.r + 14) sc += 5 + 4 * (1 - dd / (t.r + 14));
        }
        if (st.haz) for (const h of st.haz.list) {       // the location's hazard is about to land here: step out of it
          if (h.k === "strike") { const dd = Math.hypot(px - h.x, py - h.y); if (dd < h.r + 14) sc += 4 + 3 * (1 - dd / (h.r + 14)); }
          else if (Math.abs(py - h.y) < h.r + 12 && (h.dir > 0 ? px > h.x - 40 : px < h.x + 40)) sc += 3 + 2 * (1 - Math.abs(py - h.y) / (h.r + 12));
        }
        if (goal) sc += Math.hypot(goal.x - px, goal.y - py) / 260 * FD.pull + (near.length ? Math.abs(nd - prefRange) / Math.max(60, prefRange) * 0.15 : 0);
        else if (near.length) sc += Math.abs(nd - prefRange) / Math.max(60, prefRange) * 0.5;
        else if (hunt) sc += Math.hypot(hunt.x - px, hunt.y - py) / 400;
        else sc += Math.hypot((B.x0 + B.x1) / 2 - px, (B.y0 + B.y1) / 2 - py) / 600;      // calm: drift home
        sc += (1 - (dx * f.gx + dy * f.gy)) * 0.12;                 // inertia
        for (const b of OBS) { const q = ((px - b.x) / (b.rx + 30)) ** 2 + ((py - b.y) / (b.ry + 24)) ** 2; if (q < 1) sc += 2.5 * (1 - q); }
        if (sc < bestS) { bestS = sc; best = k; }
      }
      const a = best * Math.PI / 8;
      return best < 16 ? { x: Math.cos(a), y: Math.sin(a), sp } : { x: 0, y: 0, sp };
    }

    // ------------------------------------------------------------ 🎁 finds (step 3)
    // Run Design doc, "Finds inside a round": chests, XP bursts, street food and the
    // rare lucky find drop onto the arena floor during a round and Flash walks to
    // them on his own (one more goal for his movement brain, after "survive"). When he
    // reaches one, the renderer asks a question (step 4) and says how it went with
    // claimFind(tier): gold (fast), silver, bronze (slow) or miss (wrong / skipped).
    // A faster answer means a better reward; a wrong one still pays a little and
    // never costs anything. Where and when they drop comes from the run's seed, so
    // the same seed gives the same finds. Bots and a game with no questions claim
    // them by themselves.
    // Game settings -> finds (row "finds"); the dishes are the "foods" data type.
    const fd_ = (k, d) => set("finds", k, d);
    const FD = { on: fd_("on", 1), life: fd_("life", 18), reach: fd_("reach", 26), chests: fd_("chests_per_round", 1),
                 xp_every: fd_("xp_every_rounds", 3), food_every: fd_("food_every_rounds", 4), lucky_every: fd_("lucky_every_rounds", 15),
                 first: fd_("first_after", 6), last: fd_("last_before_end", 14), pull: fd_("pull", 2), crowd: fd_("crowd_max", 20),
                 brave_hp: fd_("brave_hp", 0.4), chest_gold: fd_("chest_gold", 40), xp_share: fd_("xp_share", 0.7),
                 tiers: Object.assign({ gold: 1, silver: 0.7, bronze: 0.4, miss: 0.15 }, fd_("tiers", {})) };
    // The dishes (Run Design doc, "Thai food"). A Gamebase "foods" row overrides one by id.
    //   heal: share of max HP now · carry: + that many carried heals (the fish, now ปลาทู)
    //   buff: [{stat, op, value}] for `rounds` rounds · flee: skellies near Flash run for `seconds`
    // weight = how often it turns up as a find (0 = only at food stalls)
    const FOOD_DEFAULTS = [
      { id: "plaa_thuu", desc: "+1 carried heal (2 for a fast answer)", name: "Grilled mackerel", th: "ปลาทู", rom: "plaa thuu", en: "mackerel", icon: "🐟", carry: 1, weight: 2 },
      { id: "moo_ping", desc: "Heals 10%", name: "Grilled pork skewers", th: "หมูปิ้ง", rom: "mǔu bpîng", en: "grilled pork", icon: "🍢", heal: 0.1, weight: 4 },
      { id: "kluay_tod", desc: "Heals 10%", name: "Fried banana", th: "กล้วยทอด", rom: "glûay thâwt", en: "fried banana", icon: "🍌", heal: 0.1, weight: 4 },
      { id: "khao_niao_mamuang", desc: "Heals 50%", name: "Mango sticky rice", th: "ข้าวเหนียวมะม่วง", rom: "khâao nǐao má-mûang", en: "mango sticky rice", icon: "🥭", heal: 0.5, weight: 1 },
      { id: "som_tam", desc: "Spicy! +20% fire, +6% damage · 2 rounds", name: "Papaya salad", th: "ส้มตำ", rom: "sôm-dtam", en: "papaya salad", icon: "🥗", buff: [{ stat: "burn_power", op: "add_pct", value: 0.2 }, { stat: "damage", op: "add_pct", value: 0.06 }], rounds: 2, weight: 0, spicy: true },
      { id: "pad_kaphrao", desc: "+15% attack speed · 2 rounds", name: "Holy basil stir-fry", th: "ผัดกะเพรา", rom: "phàt gà-phrao", en: "holy basil stir-fry", icon: "🌿", buff: [{ stat: "attack_speed", op: "add_pct", value: 0.15 }], rounds: 2, weight: 0 },
      { id: "chaa_thai", desc: "Faster, longer reach for pickups · 2 rounds", name: "Thai iced tea", th: "ชาไทย", rom: "chaa thai", en: "Thai tea", icon: "🧋", buff: [{ stat: "movement_speed", op: "add_pct", value: 0.2 }, { stat: "pickup_range", op: "add_pct", value: 0.4 }], rounds: 2, weight: 2 },
      { id: "tom_yum", desc: "So hot he can't be frozen · 2 rounds", name: "Tom yum", th: "ต้มยำกุ้ง", rom: "dtôm yam gûng", en: "tom yum (spicy prawn soup)", icon: "🍲", buff: [{ stat: "freeze_resist", op: "add", value: 1 }], rounds: 2, weight: 0 },
      { id: "maphrao", desc: "Cools him: fire resistance · 2 rounds", name: "Coconut", th: "มะพร้าว", rom: "má-phráao", en: "coconut", icon: "🥥", buff: [{ stat: "fire_resist", op: "add", value: 0.5 }], rounds: 2, weight: 1, where: ["beach", "jungle"] },
      { id: "thurian", desc: "The smell: skellies flee for 10 s", name: "Durian", th: "ทุเรียน", rom: "thú-rian", en: "durian", icon: "🟢", flee: 10, weight: 0.6 },
    ];
    const FOODS = (() => {
      const by = {}; for (const f of FOOD_DEFAULTS) by[f.id] = Object.assign({}, f);
      for (const r of data.foods || []) if (r && r.id) by[r.id] = Object.assign(by[r.id] || {}, r);
      return Object.values(by).filter(f => f.on !== false);
    })();
    const FOODBY = byId(FOODS);
    function pickFood(r, stall) {
      const loc = st.loc || "";
      const pool = FOODS.filter(f => (stall ? true : (f.weight || 0) > 0) && (!f.where || !loc || f.where.some(w => loc.includes(w))));
      const tot = pool.reduce((a, f) => a + (stall ? 1 : f.weight), 0);
      let x = r() * tot; for (const f of pool) { x -= stall ? 1 : f.weight; if (x <= 0) return f; }
      return pool[pool.length - 1] || FOODS[0];
    }
    // where a find may sit: inside the walls, off the props, not on top of Flash
    function findSpot(r) {
      for (let k = 0; k < 40; k++) {
        const x = B.x0 + 70 + r() * (B.x1 - B.x0 - 140), y = B.y0 + 70 + r() * (B.y1 - B.y0 - 140);
        if (OBS.some(b => ((x - b.x) / (b.rx + 40)) ** 2 + ((y - b.y) / (b.ry + 34)) ** 2 < 1)) continue;
        if (st.flash && Math.hypot(x - st.flash.x, y - st.flash.y) < 180 && k < 30) continue;
        return { x, y };
      }
      return { x: W / 2, y: H / 2 };
    }
    // a round's finds, decided at its start from the seed
    function planFinds() {
      st.finds = []; st.findPlan = []; st.findOpen = null;
      if (!FD.on || st.practice) return;
      const r = rngFor("finds:" + st.round + ":" + (st.loop || 0)), plan = st.findPlan, len = S.roundLen;
      const when = () => FD.first + r() * Math.max(1, len - FD.last - FD.first);
      const stop = st.stop || {};
      const chests = stop.kind === "treasure" ? 3 : FD.chests;
      for (let i = 0; i < chests; i++) plan.push({ kind: "chest", at: when() });
      if (r() < 1 / Math.max(1, FD.xp_every)) plan.push({ kind: "xp", at: when() });
      if (r() < 1 / Math.max(1, FD.food_every)) plan.push({ kind: "food", at: when(), food: pickFood(r).id });
      if (r() < 1 / Math.max(1, FD.lucky_every)) plan.push({ kind: "lucky", at: when() });
      for (const p of plan) Object.assign(p, findSpot(r));
      plan.sort((a, b) => a.at - b.at);
    }
    function dropFind(p) {
      const f = { id: st.nextId++, kind: p.kind, x: p.x, y: p.y, born: st.t, until: st.t + FD.life * (p.big ? 2 : 1), food: p.food || null, state: "floor", big: !!p.big };
      st.finds.push(f);
      ev({ t: "find", k: "drop", id: f.id, kind: f.kind, x: f.x, y: f.y, food: f.food, big: f.big });
      return f;
    }
    function updateFinds() {
      if (!st.finds) { st.finds = []; st.findPlan = []; }
      while (st.findPlan.length && st.roundT >= st.findPlan[0].at && !st.boss) dropFind(st.findPlan.shift());
      if (!st.finds.length) return;
      const f = st.flash;
      st.finds = st.finds.filter(x => {
        if (x.state === "gone") return false;
        if (x.state === "floor" && st.t >= x.until) { ev({ t: "find", k: "fade", id: x.id }); return false; }
        return true;
      });
      if (st.findOpen) return;
      for (const x of st.finds) {
        if (x.state !== "floor") continue;
        if (Math.hypot(x.x - f.x, x.y - f.y) < FD.reach + f.r) { openFind(x); break; }
      }
    }
    function openFind(x) {
      x.state = "open"; st.findOpen = x;
      if (tel) (tel.finds = tel.finds || []).push([Math.round(st.fightT), x.kind, null]);
      ev({ t: "find", k: "open", id: x.id, kind: x.kind, x: x.x, y: x.y, food: x.food, big: x.big });
      if (opts.autoFinds) claimFind(typeof opts.autoFinds === "function" ? opts.autoFinds(x) : "silver");
    }
    // the find Flash is heading for, if it's worth the walk (survive comes first)
    function findGoal() {
      if (!st.finds || !st.finds.length || st.findOpen) return null;
      const f = st.flash; if (f.hp / f.maxHp() < FD.brave_hp && st.danger) return null;
      let best = null, bd = 1e12;
      for (const x of st.finds) {
        if (x.state !== "floor") continue;
        let crowd = 0; query(x.x, x.y, 90, () => { crowd++; if (crowd > FD.crowd) return false; });
        if (crowd > FD.crowd) continue;                  // too thick around it: not now
        const d = (x.x - f.x) ** 2 + (x.y - f.y) ** 2; if (d < bd) { bd = d; best = x; }
      }
      return best;
    }
    function gainXp(n) {
      st.xp += n;
      while (st.xp >= st.xpNext) { st.xp -= st.xpNext; st.level++; st.pending++; st.xpNext = xpNext(st.level); ev({ t: "levelup", level: st.level }); }
    }
    function chestItem(tier) {
      const ok = tier === "gold" ? ["rare", "epic", "legendary"] : ["uncommon", "rare", "epic"];
      const all = D.items.filter(it => it.effects && it.effects.length);
      const pool = all.filter(it => ok.includes(it.rarity || "common"));
      const from = pool.length ? pool : all; if (!from.length) return null;
      const tot = from.reduce((a, it) => a + rarityW(it.rarity || "common"), 0);
      let x = rnd() * tot; for (const it of from) { x -= rarityW(it.rarity || "common"); if (x <= 0) return it; }
      return from[0];
    }
    function eatFood(food, mult, src) {
      const fl = st.flash, out = [];
      if (food.heal) { const h = fl.maxHp() * food.heal * (0.5 + 0.5 * mult); fl.hp = Math.min(fl.maxHp(), fl.hp + h); out.push(`+${Math.round(h)} HP`); }
      if (food.carry) { const n = Math.max(1, Math.round(food.carry * (mult >= 0.7 ? 2 : 1))); st.fish = Math.min(FI.carry, st.fish + n); out.push(`+${n} ${food.th}`); ev({ t: "fish", k: "got", n: st.fish, x: fl.x, y: fl.y }); }
      if (food.buff && food.buff.length) {
        const b = { id: "food" + st.nextId++, row: "food:" + food.id, source: "food", food: food.id, until: st.fightT + (food.rounds || 2) * S.roundLen, total: (food.rounds || 2) * S.roundLen };
        const old = st.buffs.find(x => x.row === b.row); if (old) { changeMax(() => fl.stats.remove(old.id)); st.buffs = st.buffs.filter(x => x !== old); }
        changeMax(() => fl.stats.add(food.buff, b.id, 0.4 + 0.6 * mult));
        st.buffs.push(b); out.push(`${food.rounds || 2} rounds`);
      }
      if (food.flee) { st.fleeUntil = st.t + food.flee * (0.4 + 0.6 * mult); st.fleeR = 300; out.push("skellies flee!"); }
      if (tel) add(tel.rewards, "food", 1);
      ev({ t: "food", id: food.id, th: food.th, name: food.name, icon: food.icon, text: out.join(" · "), spicy: !!food.spicy, src: src || "find" });
    }
    // the answer came back: tier = gold | silver | bronze | miss
    function claimFind(tier, id) {
      const x = st.findOpen && (!id || st.findOpen.id === id) ? st.findOpen : null;
      if (!x) return null;
      st.findOpen = null; x.state = "gone";
      if (!FD.tiers[tier]) tier = "miss";
      const mult = FD.tiers[tier], R = Math.max(1, st.round);
      let text = "", got = null;
      if (x.kind === "chest" || x.kind === "lucky") {
        const rich = x.kind === "lucky" || x.big;          // a lucky find, a big chest (elites, bosses): better loot
        const it = (tier === "gold" || tier === "silver" || rich && tier !== "miss") ? chestItem(rich ? "gold" : tier) : null;
        if (it && st.flash) { applyOffer({ kind: "item", id: it.id, name: it.name, effects: it.effects, tags: it.tags }); got = it.id; text = `${it.name}`; }
        const coins = Math.round(FD.chest_gold * (1 + 0.25 * (R - 1)) * (rich ? 3 : 1) * (it ? 0.5 * mult : mult) * (1 + RT.loopReward * (st.loop || 0)));
        st.gold += coins; text = (text ? text + " + " : "") + `💰${coins}`;
      } else if (x.kind === "xp") {
        const n = st.xpNext * FD.xp_share * mult; gainXp(n); text = `+${Math.round(n)} XP`;
      } else if (x.kind === "food") {
        const food = FOODBY[x.food] || FOODS[0];
        eatFood(food, mult, "find"); text = `${food.icon || ""} ${food.th}`;
      }
      if (tel && tel.finds && tel.finds.length) tel.finds[tel.finds.length - 1][2] = tier;
      ev({ t: "find", k: "claim", id: x.id, kind: x.kind, tier, x: x.x, y: x.y, text, item: got });
      return { tier, text };
    }

    // ------------------------------------------------------------ 🗺 the route map (step 5)
    // Run Design doc, "The route map": a map is 8 rounds and a boss, generated from the run's
    // seed. Each column is a round with 2 to 4 stops; 3 or 4 paths cross between them. In the
    // break you pick the next stop (the renderer shows the map; after rt.auto_pick seconds
    // Flash picks the safest one himself). After the boss: a new map, or round again (a loop:
    // tougher skellies, better rewards). genMap is a pure function of (seed, location, map
    // number, loop): the same seed always makes the same map, and an open world can lay the
    // same map out as a place later.
    // Game settings -> route (row "route"): on, columns, auto_pick, and the stop shares.
    const rt_ = (k, d) => set("route", k, d);
    const RT = { on: rt_("on", 1), cols: rt_("columns", 8), auto: rt_("auto_pick", 10),
                 share: Object.assign({ fight: 40, horde: 12, elite: 10, treasure: 10, food: 10, event: 13, nap: 5 }, rt_("shares", {})),
                 loopHp: rt_("loop_hp", 0.4), loopDmg: rt_("loop_damage", 0.25), loopReward: rt_("loop_reward", 0.25),
                 calm: rt_("calm_spawn", 0.45), elites: rt_("elites", 3), eventsOn: rt_("events", ["tuktuk", "songkran", "gamble", "monsoon", "soi_dog"]) };
    const STOP_INFO = {
      fight: { icon: "⚔️", name: "Fight", about: "A normal round" },
      horde: { icon: "💀", name: "Horde", about: "A mega wave: thousands of skellies" },
      elite: { icon: "👑", name: "Elite", about: "Crowned elites join the horde; a big chest when they fall" },
      treasure: { icon: "🎁", name: "Treasure", about: "Three chests on the floor" },
      food: { icon: "🍜", name: "Food stall", about: "A calm round, then pick 1 of 3 Thai dishes" },
      event: { icon: "❓", name: "Event", about: "Something happens" },
      nap: { icon: "💤", name: "Nap spot", about: "A calm round: Flash naps (full heal) and you review your hardest words" },
      boss: { icon: "☠️", name: "Boss", about: "The location's boss" },
    };
    const EVENT_INFO = {
      tuktuk: { icon: "🛺", name: "Tuk-tuk ride", about: "Skip a column; skellies get run over on the way" },
      songkran: { icon: "💦", name: "Songkran", about: "A water fight: every skellie is slowed this round" },
      gamble: { icon: "🎲", name: "Night market gamble", about: "Bet XP on a fast answer" },
      monsoon: { icon: "⛈", name: "Monsoon", about: "Lightning strikes everyone, Flash included" },
      soi_dog: { icon: "🐕", name: "Lost soi dog", about: "A dog fights beside Flash for 3 rounds" },
    };
    const ELEMENTS = ["fire", "ice", "storm", "toxic"];
    function genMap(seed, loc, n, loop) {
      const r = mulberry32(hashSeed(seed, "map:" + n + ":" + (loc || "")));
      const C = Math.max(3, RT.cols), ROWS = 4, P = 3 + (r() < 0.5 ? 1 : 0);
      const cols = []; for (let c = 0; c < C; c++) cols.push({});
      // paths walk left to right, a row up or down at each step; where they meet, a stop is shared
      const starts = [0, 1, 2, 3].sort(() => r() - 0.5).slice(0, Math.min(P, 3));
      while (starts.length < P) starts.push((r() * ROWS) | 0);
      const edges = new Set(), paths = [];
      for (const s0 of starts) {
        let row = s0; const path = [row];
        for (let c = 1; c < C; c++) { row = Math.max(0, Math.min(ROWS - 1, row + ((r() * 3) | 0) - 1)); path.push(row); }
        paths.push(path);
      }
      for (const path of paths) for (let c = 0; c < C; c++) { cols[c][path[c]] = true; if (c) edges.add((c - 1) + ":" + path[c - 1] + ">" + path[c]); }
      // what each stop is
      const kinds = Object.keys(RT.share).filter(k => STOP_INFO[k] && RT.share[k] > 0);
      const roll = (no) => { const ks = kinds.filter(k => !no.includes(k)), tot = ks.reduce((a, k) => a + RT.share[k], 0); let x = r() * tot; for (const k of ks) { x -= RT.share[k]; if (x <= 0) return k; } return "fight"; };
      const nodes = {}, colNodes = [];
      for (let c = 0; c < C; c++) {
        const rows = Object.keys(cols[c]).map(Number).sort((a, b) => a - b);
        colNodes.push(rows.map(row => {
          const id = c + ":" + row;
          let kind = c === 0 ? "fight" : roll(c < 2 ? ["elite", "horde"] : []);
          const el = c === 0 || r() < 0.6 ? null : ELEMENTS[(r() * 4) | 0];
          const node = { id, col: c, row, kind, el, next: [], event: null };
          nodes[id] = node; return node;
        }));
      }
      for (const e of edges) { const [a, b] = e.split(">"); const [c, row] = a.split(":"); nodes[a].next.push((+c + 1) + ":" + b); }
      // map rules: no two events in a row; every path passes a food stall or nap spot before the boss
      for (const nd of Object.values(nodes)) if (nd.kind === "event") for (const nx of nd.next) if (nodes[nx].kind === "event") nodes[nx].kind = "fight";
      for (const path of paths) {
        if (path.some((row, c) => /food|nap/.test(nodes[c + ":" + row].kind))) continue;
        const c = C - 2 - ((r() * 2) | 0), nd = nodes[c + ":" + path[c]];
        nd.kind = r() < 0.7 ? "food" : "nap";
      }
      // a loop adds one more elite to the map
      for (let k = 0; k < Math.min(loop || 0, 3); k++) {
        const cand = Object.values(nodes).filter(nd => nd.col >= 2 && nd.kind === "fight");
        if (cand.length) cand[(r() * cand.length) | 0].kind = "elite";
      }
      const evs = (RT.eventsOn || []).filter(k => EVENT_INFO[k]);
      for (const nd of Object.values(nodes)) {
        if (nd.kind === "event") nd.event = evs.length ? evs[(r() * evs.length) | 0] : null;
        if (nd.kind === "event" && nd.event === "tuktuk" && nd.col >= C - 1) nd.event = "songkran";   // nothing left to skip
        if (nd.kind === "event" && !nd.event) nd.kind = "fight";
      }
      const boss = { id: C + ":b", col: C, row: 1.5, kind: "boss", el: null, next: [] };
      nodes[boss.id] = boss;
      for (const nd of colNodes[C - 1]) nd.next.push(boss.id);
      return { seed, loc: loc || null, n, loop: loop || 0, cols: C, nodes, start: colNodes[0].map(x => x.id) };
    }
    const stopOf = id => st.map && st.map.nodes[id] || null;
    // how risky a stop looks (Flash's own pick: the lowest score; food and naps when he's hurt)
    function stopRisk(nd) {
      const f = st.flash, hp = f ? f.hp / f.maxHp() : 1;
      const base = { fight: 2, horde: 4, elite: 5, treasure: 1.5, food: hp < 0.6 ? 0 : 2.5, event: 3, nap: hp < 0.6 ? 0.5 : 2.8, boss: 9 }[nd.kind] || 3;
      return base + (nd.el ? 0.4 : 0) + nd.row * 0.01;
    }
    function routeChoices() {
      if (!st.map) return [];
      if (!st.stopId) return st.map.start.slice();
      const cur = stopOf(st.stopId); if (!cur) return [];
      if (cur.kind === "boss") return nextPlace() ? ["next", "loop"] : ["new", "loop"];
      let ids = cur.next.slice();
      if (st.skipCol) { ids = [...new Set(ids.flatMap(id => (stopOf(id) || { next: [] }).next))]; if (!ids.length) ids = cur.next.slice(); }
      return ids;
    }
    function autoPick() {
      const ch = routeChoices(); if (!ch.length) return null;
      if (ch[0] === "new" || ch[0] === "next") return ch[0];
      return ch.map(stopOf).filter(Boolean).sort((a, b) => stopRisk(a) - stopRisk(b))[0].id;
    }
    function pickStop(id) {
      if (!RT.on || !st.map || st.phase !== "break" && st.phase !== "fight") return false;
      const ch = routeChoices(); if (!ch.includes(id)) return false;
      st.nextStop = id; ev({ t: "route", k: "picked", id });
      return true;
    }
    // the next round goes to the picked stop (or Flash's pick)
    function enterStop() {
      if (!RT.on || !st.map) { st.stop = null; return; }
      let id = st.nextStop || autoPick(); st.nextStop = null;
      if (id === "next") {                       // ➡ on to the next place: a new map there, a bit tougher than the last
        const to = nextPlace();
        if (to) { locWant = to; enterLocation(to); }
        const n = st.map.n + 1;
        st.map = genMap(st.seed, st.loc, n, 0); st.loop = 0; st.mapsDone = (st.mapsDone || 0) + 1;
        id = autoPickStart();
        ev({ t: "route", k: "map", n, loop: 0, loc: st.loc, place: true });
      } else if (id === "new" || id === "loop") {
        const loop = id === "loop" ? (st.map.loop || 0) + 1 : 0, n = id === "new" ? st.map.n + 1 : st.map.n;
        st.map = genMap(st.seed, st.loc, n, loop); st.loop = loop; st.mapsDone = (st.mapsDone || 0) + 1;
        id = autoPickStart();
        ev({ t: "route", k: id === null ? "none" : "map", n, loop });
      }
      st.skipCol = false;
      st.stopId = id; st.stop = stopOf(id);
      st.visited = (st.visited || []).concat(id);
      if (tel) (tel.route = tel.route || []).push([st.round, st.map.n, st.map.loop, st.stop ? st.stop.kind : null, st.stop && st.stop.event || null, st.stop && st.stop.el || null]);
    }
    function autoPickStart() { const s = st.map.start.map(stopOf); return s[(s.length / 2) | 0].id; }
    // what a stop does to its round (called at the round's start, after the spawns are set up)
    function stopRound() {
      const nd = st.stop; st.calm = 1; st.enemySlow = 1; st.monsoon = 0; st.tuk = null; st.stall = null; st.elitesLeft = 0;
      if (!nd) return false;
      ev({ t: "route", k: "enter", id: nd.id, kind: nd.kind, event: nd.event, el: nd.el, col: nd.col, n: st.map.n, loop: st.map.loop });
      if (nd.kind === "horde") {
        const rows = D.waves.filter(w => !w.ambush).sort((a, b) => (a.total || 0) - (b.total || 0));
        const k = Math.min(rows.length - 1, Math.floor((st.map.n + st.map.loop) * 1.2 + nd.col / 4));
        if (rows.length) { startWave(rows[Math.max(0, k)]); return true; }
      } else if (nd.kind === "elite") {
        st.elitesLeft = RT.elites + (st.map.loop || 0);
        for (let i = 0; i < st.elitesLeft; i++) st.delayed.push({ at: st.t + 4 + i * 6, f: () => { const e = spawnEnemy(true); if (e) e.mapElite = true; } });
      } else if (nd.kind === "food" || nd.kind === "nap") {
        st.calm = RT.calm;
        if (nd.kind === "nap") { const f = st.flash; f.hp = f.maxHp(); ev({ t: "nap_spot" }); }
      } else if (nd.kind === "boss") {
        st.bossQueue = { boss_pool: [], forced: false, mapBoss: true };
      } else if (nd.kind === "event") {
        const k = nd.event;
        if (k === "songkran") st.enemySlow = 0.6;
        else if (k === "monsoon") { st.monsoon = st.t + 3; if (!st.haz) st.haz = { next: 0, list: [], id: 0 }; }
        else if (k === "tuktuk") { st.tuk = { next: st.t + 3, n: 0 }; st.skipCol = true; }
        else if (k === "soi_dog") st.dogRounds = 3;
        else if (k === "gamble") st.gamble = { open: true };
        ev({ t: "event", kind: k, name: EVENT_INFO[k].name, icon: EVENT_INFO[k].icon });
        if (k === "gamble" && opts.autoFinds) settleGamble(typeof opts.autoFinds === "function" ? opts.autoFinds({ kind: "gamble" }) : "silver");
      }
      return false;
    }
    function stallPick(i, tier) {
      if (!st.stall || st.stall.done) return false;
      const id = st.stall.dishes[i]; if (!id || !FOODBY[id]) return false;
      st.stall.done = true; st.stall.picked = id;
      eatFood(FOODBY[id], FD.tiers[tier] || FD.tiers.miss, "stall");
      return true;
    }
    // the night market gamble: bet a share of this level's XP on a fast answer
    function settleGamble(tier) {
      if (!st.gamble || !st.gamble.open) return null;
      st.gamble.open = false;
      const win = tier === "gold" ? 1 : tier === "silver" ? 0.6 : tier === "bronze" ? 0.25 : -0.5;
      const n = st.xpNext * win;
      if (n > 0) gainXp(n); else st.xp = Math.max(0, st.xp + n);
      ev({ t: "event", kind: "gamble_done", tier, xp: Math.round(n) });
      return n;
    }
    // events that run during the round
    function updateStop(dt) {
      if (st.monsoon && st.t >= st.monsoon && st.haz) {
        st.monsoon = st.t + 3.2 + rnd() * 2;
        startHazard({ kind: "strike", name: "Monsoon", icon: "⛈", count: 3, radius: 58, warn: 1.1, flash_damage: 0.05, enemy_damage: 1.5, colour: "#9ad8ff", element: "storm" });
      }
      if (st.tuk && st.t >= st.tuk.next) {
        // a tuk-tuk tears across the arena at Flash's height and runs over everything in its lane
        st.tuk.next = st.t + 5; st.tuk.n++;
        const dir = st.tuk.n % 2 ? 1 : -1, y = clamp(st.flash.y + (rnd() - 0.5) * 120, B.y0 + 40, B.y1 - 40);
        ev({ t: "tuktuk", y, dir });
        let n = 0;
        for (const e of st.enemies) if (e.alive && !e.boss && Math.abs(e.y - y) < 46) { hitEnemy(e, e.max * 3, 0, 1, 0, "tuktuk"); if (e.alive) { e.kx += dir * 500; } n++; }
        if (n) ev({ t: "event", kind: "tuktuk_hit", n });
      }
      if (st.dogRounds > 0 && !st.allies.some(a => a.src === "soi_dog")) {
        st.allies.push({ id: st.nextId++, kind: "wolf", x: CX + 30, y: CY + 20, dmg: 14 * (1 + 0.3 * (st.round - 1)), until: st.t + 9999, cd: 0, speed: 230, src: "soi_dog", c: 0xc8a070, r: 11, dog: true });
      }
    }
    function moveFlash(dt) {
      const f = st.flash;
      if (!st.moveOn) { f.vx = f.vy = 0; return; }
      f.decideT -= dt;
      if (f.decideT <= 0) { f.decideT = MV.decide; const g = chooseDir(); f.gx = g.x; f.gy = g.y; f.gsp = g.sp; }
      const k = Math.min(1, dt * 8);
      f.vx += (f.gx * f.gsp - f.vx) * k; f.vy += (f.gy * f.gsp - f.vy) * k;
      f.x = clamp(f.x + f.vx * dt, B.x0, B.x1); f.y = clamp(f.y + f.vy * dt, B.y0, B.y1);
      if (OBS.length) pushOut(f, f.r, dt, 0);
      if (Math.abs(f.vx) > 5) f.face = f.vx > 0 ? 1 : -1;
      CX = f.x; CY = f.y;
    }

    // ----------------------------------------------------------- director
    // Keeps the player on the edge of their seat: it watches Flash's HP and
    // turns the pressure up while he's comfortable and back down (never
    // below normal) when he's in trouble. Below danger_hp it raises the alarm
    // so the player knows a quiz answer would save him.
    function direct(dt) {
      const f = st.flash, hp = f.hp / f.maxHp();
      st.minHpRound = Math.min(st.minHpRound, hp);
      if (st.god || st.practice || !st.directorOn) { st.intensity = 1; return; }
      st.stressAvg += ((1 - hp) - st.stressAvg) * Math.min(1, dt / 3);
      // pressure builds over the run: round 1 can only get a little harder, later rounds much more
      const cap = Math.min(DR.max, 1 + DR.perRound * st.round);
      const settling = st.roundT < DR.warmup || st.wave;        // no ramping while the round warms up or during mega waves
      if (!settling && st.stressAvg < DR.low) st.intensity += DR.up * dt;
      else if (st.stressAvg > DR.high) st.intensity -= DR.down * dt;
      if (hp < DR.danger) st.intensity -= DR.down * 2 * dt;     // emergency: back off fast
      st.intensity = clamp(st.intensity, DR.min, cap);
      if (!st.danger && hp < DR.danger) { st.danger = true; if (accR) accR.dangers++; ev({ t: "danger", on: true }); }
      else if (st.danger && hp > DR.danger + 0.12) { st.danger = false; ev({ t: "danger", on: false }); }
    }

    function step(dt) {
      if (st.phase !== "fight" || st.paused) return;
      st.t += dt;
      if (!st.practice) { st.fightT += dt; st.roundT += dt; st.stage = 1 + Math.floor(st.fightT / S.stageLen); }
      refill(dt);
      const f = st.flash;
      buildGrid();
      if (f.stunT > 0) { f.stunT -= dt; f.vx = f.vy = 0; } else moveFlash(dt);
      if (f.dot && f.dot.until > st.t) { const d = f.dot.dps * dt; if (!st.god && st.t >= st.safeUntil) { f.hp -= d; if (f.hp <= 0) { f.hp = 0; hurtFlash(1, { type: f.dot.el, elite: false, alive: false }); } } } else if (f.dot) f.dot = null;
      if (!st.practice) updateFinds();
      direct(dt);
      f.hp = Math.min(f.maxHp(), f.hp + f.stats.get("hp_regen") * dt);
      if (f.hurtT > 0) f.hurtT -= dt;
      updateBuffs();
      // spawning (adapts: if Flash clears the screen, more come)
      const sp = spawnParams(st.stage), alive = st.enemies.length;
      const surge = !st.wave && st.roundT > S.roundLen - DR.surge ? DR.surgeMul : 1;
      st.surge = surge > 1;
      if (st.practice) {
        // learning mode: a calm arena, just a few skeletons wandering in
        st.spawnAcc += dt;
        if (st.spawnAcc >= PR.every) { st.spawnAcc = 0; if (alive < PR.max) spawnEnemy(); }
      } else st.spawnAcc += st.wave ? 0 : dt * T.spawn_rate * st.intensity * surge * (alive < Math.min(6, sp.target * 0.25) ? 1.6 : 1) * (st.mode === "learn" ? LEARN_SPAWN : 1) * (st.boss ? BS.calm : 1) * (st.calm || 1);
      while (!st.practice && st.spawnAcc >= sp.interval) {
        st.spawnAcc -= sp.interval;
        if (alive < sp.target * 1.5 * st.intensity) {
          const n = sp.min + ((rnd() * (sp.max - sp.min + 1)) | 0);
          // (balance pass, 28 Nov) a batch comes in as a group from one spot on one edge,
          // so there are packs to bowl over (Dan: "knock back large groups like skittles").
          // Game settings -> spawning: group_spread (how loose a group is, 0 = the old
          // way: each from a random spot)
          const spread = SPN.group_spread;
          if (n > 1 && spread > 0) {
            const side = (rnd() * 4) | 0, m = 56, u = rnd();
            const cx = side === 0 || side === 2 ? u * W : side === 1 ? W + m : -m, cy = side === 1 || side === 3 ? u * H : side === 0 ? -m : H + m;
            for (let i = 0; i < n; i++) {
              const ox = (rnd() - 0.5) * spread * (side % 2 ? 0.6 : 2), oy = (rnd() - 0.5) * spread * (side % 2 ? 2 : 0.6);
              const dx = side === 1 ? rnd() * spread * 0.5 : side === 3 ? -rnd() * spread * 0.5 : 0, dy = side === 2 ? rnd() * spread * 0.5 : side === 0 ? -rnd() * spread * 0.5 : 0;
              spawnEnemy(false, null, { x: cx + ox + dx, y: cy + oy + dy });
            }
          } else for (let i = 0; i < n; i++) spawnEnemy();
        }
      }
      if (st.ambushRow && !st.wave && !st.boss && st.phase === "fight" && st.roundT >= st.ambushAt) { const r = st.ambushRow; st.ambushRow = null; startWave(r); }
      if (st.wave) updateWave(dt);
      if (st.phase !== "fight") return;
      buildGrid();
      processPops();
      const atkK = (f.stunT > 0 ? 0 : 1) * (f.slowAtkT > st.t ? 0.6 : 1);      // stunned: no attacks; 🧊 hit: slower
      for (const w of (st.noWeapons ? [] : st.weapons)) {
        w.cd -= dt * atkK;
        if (w.cd <= 0) {
          const p = wp(w);
          w.cd = fire(w) ? p.cooldown : 0.1;
        }
      }
      if (!st.noWeapons) updateOrbits(dt);
      updatePaws(dt);
      if (!st.noWeapons) castSpells(dt);
      updateZones(dt);
      updateAllies(dt);
      updateDelayed();
      // a boss stage was reached: the boss comes as soon as no mega wave is on
      if (!st.practice && !st.stop) { const br = bossRowFor(st.stage); if (br) { st.bossDone[st.stage] = true; st.bossQueue = br; } }
      if (st.stop && !st.practice) updateStop(dt);
      if (st.bossQueue && !st.boss && !st.wave) { const br = st.bossQueue; st.bossQueue = null; spawnBoss(br); }
      if (st.boss) updateBoss(dt);
      updateTele();
      if (st.phase !== "fight") return;
      updateHazards(dt);
      if (st.phase !== "fight") return;
      updateProjectiles(dt);
      updateEnemies(dt);
      buildGrid();
      updateLanes(dt);
      updateSkittles(dt);
      updatePickups(dt);
      compact();
      telSample();
      // a round can't end with a boss still standing
      if (st.phase === "fight" && !st.practice && !st.wave && !st.boss && st.roundT >= S.roundLen) endRound();
      if (st.t - st.lastKillT > 1.2) st.combo = 0;
    }

    return {
      st, D, S, T, step, startRun, rngFor, mulberry32, hashSeed,
      claimFind, dropFindNow: kind => { if (st.phase !== "fight") return null; const r = rngFor("bench" + st.nextId); const p = Object.assign({ kind: kind || "chest" }, findSpot(r)); if (p.kind === "food") p.food = pickFood(r).id; return dropFind(p); },
      foods: () => FOODS.map(f => Object.assign({}, f)), food: id => FOODBY[id] || null, eatFood: (id, tier) => { const f = FOODBY[id]; if (!f || !st.flash) return false; eatFood(f, FD.tiers[tier] || 1, "stall"); return true; },
      findSettings: () => FD,
      // the funny kills' paw swat: the skull it knocked back takes out this skellie
      killEnemy: (id, src) => { const e = st.enemies.find(x => x.id === id && x.alive); if (!e || e.boss) return false; buildGrid(); hitEnemy(e, e.max * 20 + 50, 0, 1, 0, src || "swat"); return !e.alive; },
      bonusXp: share => { if (!st.flash || st.practice) return 0; const n = st.xpNext * share; gainXp(n); return n; },
      genMap, routeChoices, pickStop, autoPick, stopOf, nextPlace, finishRun: () => { if (st.phase !== "break" || !st.won) return false; gameOver(true); return true; }, stallPick, settleGamble, stopInfo: () => STOP_INFO, eventInfo: () => EVENT_INFO, route: () => RT, choose, skip, nextRound, applyReward, wp, xpNext, spp, buy, reroll, rerollPrice,
      addSpell(id) { const ok = !!addSpell(id); if (ok) recalcBuild(); return ok; },
      spellIds: () => Object.keys(SPELLS),
      // test bench: bring the next boss now
      bossNow(id) { if (st.phase !== "fight" || st.boss) return false; buildGrid();
        spawnBoss(id && BOSSES[id] ? { boss_pool: [id], forced: true } : (BOSS_SCHED[0] || { boss_pool: Object.keys(BOSSES) })); st.bossDone[st.stage] = false; st.stressUsed = true; return true; },
      pause(on) { st.paused = on === undefined ? !st.paused : !!on; },
      spawn(n, elite, defId) { buildGrid(); for (let i = 0; i < n; i++) spawnEnemy(elite, defId); },
      telemetry() {     // a snapshot safe to send (adds the current state of an unfinished round)
        if (!tel) return null;
        const t = Object.assign({}, tel, { snapshot_at: new Date().toISOString(),
          progress: { round: st.round, stage: st.stage, level: st.level, kills: st.kills, seconds: Math.round(st.fightT) } });
        t.tainted = !!(st.god || st.noWeapons || st.stressUsed || st.megaUsed);
        return t;
      },
      setGod(on) { st.god = !!on; if (on) st.stressUsed = true; },
      eatFish: () => eatFish(false),
      setAutoEat(on) { st.autoEat = !!on; },
      livesLeft: () => st.flash ? livesLeft() : 0,
      fishCarry: () => FI.carry,
      // test bench: a fish in Flash's arms, a Nine Lives charm
      giveFish(n) { st.fish = Math.max(0, Math.min(FI.carry, st.fish + (n || 1))); return st.fish; },
      giveWeapon(id) {
        if (!D.weapons[id] || st.owned[id] || !st.flash) return false;
        if (st.weapons.length >= S.slots + (st.tail ? 1 : 0)) { const old = st.weapons.pop(); delete st.owned[old.id]; }
        addWeapon(id); recalcBuild(); st.stressUsed = true; return true;
      },
      // ---- locations: the rows in order, the one for a lesson number, the one this run is in.
      // setLocation says where the next run will be (a run already going moves there when its next round starts)
      locations: () => LOCS.slice(), locationFor, location: () => locRow(), locationWanted: () => locWant,
      setLocation(id) { locWant = LC.on && id && LOCBY[id] ? id : null; return locWant; },
      // test bench: go there now; bring the hazard now
      goLocation(id) { locWant = LC.on && id && LOCBY[id] ? id : null; if (st.flash) { enterLocation(locWant); st.stressUsed = true; } return locWant; },
      hazardNow() { const L = locRow(); if (!L || !L.hazard || st.phase !== "fight" || !st.haz) return false; startHazard(L.hazard); st.stressUsed = true; return true; },
      // ---- the build (tags, evolutions, kits)
      kits: () => D.kits.filter(k => (k.weapons || []).some(id => D.weapons[id])),
      // every tag Flash has anything of (or all of them), with its tiers: for the HUD and the break screen
      build(all) {
        return D.tags.map(row => { const n = st.build.counts[row.id] || 0, tier = st.build.tiers[row.id] || 0, nx = (row.tiers || [])[tier];
          return { id: row.id, name: row.name, icon: row.icon, colour: row.colour, description: row.description, n, tier, next: nx ? nx.count : null,
                   tiers: (row.tiers || []).map((t, i) => ({ count: t.count, name: t.name, desc: t.description || fmtMods(t.effects), on: i < tier })) }; })
          .filter(b => all || b.n > 0);
      },
      tagRow: id => TAG[id] || null,
      // each weapon that can still evolve: what it needs and what it has
      evolutions() {
        return st.weapons.map(w => { const r = evoFor(w); if (!r) return null;
          return { wid: w.id, weapon: w.def.name, level: w.level, min: r.min_level || 1, id: r.id, name: r.name, icon: r.icon || "✨",
                   needs: (r.requires || []).map(id => ({ id, name: (itemById[id] || SPELLS[id] || D.upgrades.find(u => u.id === id) || { name: id }).name, have: owns(id) })),
                   ready: !!evoReady(w) }; }).filter(Boolean);
      },
      // test bench: an item, as if bought; the next evolution, ready or not
      giveItem(id) { const it = itemById[id]; if (!it || !it.effects || !st.flash) return false; applyOffer({ kind: "item", id, name: it.name, effects: it.effects, tags: it.tags }); st.stressUsed = true; return true; },
      evolveNow(wid) { const w = wid ? st.owned[wid] : st.weapons.find(x => evoFor(x)), r = w && evoFor(w); if (!r) return false; applyOffer(evolveOffer(w, r)); st.stressUsed = true; return r.id; },
      giveLife() { if (!st.flash) return 0; changeMax(() => st.flash.stats.add([{ stat: "nine_lives", op: "add", value: 1 }], "bench")); st.stressUsed = true; return livesLeft(); },
      startPractice, endPractice, grantItem, bonusItem,
      die() { if (st.phase === "fight" && !st.practice) gameOver(); },
      setMode(m) { st.mode = m === "learn" ? "learn" : "test"; if (tel && st.phase === "fight") tel.mode = st.mode; },
      setWeapons(on) { st.noWeapons = !on; },
      // The column was resized: the arena gets wider or narrower (height stays 1000).
      setWidth(w) {
        W = Math.max(WMIN, Math.min(WMAX, Math.round(w)));
        st.W = W; B.x1 = W - 30;
        if (st.flash) {
          if (!st.moveOn) { st.flash.x = W / 2; CX = W / 2; }
          else if (st.flash.x > B.x1) { st.flash.x = B.x1; CX = B.x1; }
        }
        return W;
      },
      // Something the learner did that isn't a reward (a wrong word match, a
      // closed pop quiz), so balance can see it.
      noteStudy(what) { if (tel && tel.study.length < 5000) tel.study.push([Math.round(st.fightT * 10) / 10, String(what), 0]); },
      setMove(on) { st.moveOn = !!on; if (!on && st.flash) { st.flash.x = W / 2; st.flash.y = H / 2; CX = W / 2; CY = H / 2; } },
      setDirector(on) { st.directorOn = !!on; },
      // the props that block the way, as ellipses round their feet: [{ x, y, rx, ry }]
      setObstacles(list) { OBS = (list || []).filter(b => b && b.rx > 0 && b.ry > 0); },
      obstacles: () => OBS.slice(),
      clearEnemies() { st.enemies = []; st.proj = []; st.eproj = []; st.paws = []; },
      // stress test: n skeletons at once from every side, ignoring the on-screen cap
      stressWave(n) {
        if (st.phase !== "fight") return 0;
        st.stressUsed = true;
        S.maxCap = Math.max(S.maxCap, st.enemies.length + n);
        const start = st.enemies.length;
        for (let i = 0; i < n; i++) spawnEnemy();
        for (let i = start; i < st.enemies.length; i++) {      // a thick front, not a single line
          const e = st.enemies[i], d = rnd() * 220;
          e.xp = 0; e.gold = 0;                               // test skeletons give no XP or gold
          if (e.y < 0) e.y -= d; else if (e.y > H) e.y += d; else if (e.x < 0) e.x -= d; else e.x += d;
        }
        return st.enemies.length - start;
      },
      // test bench: a wave row by id, now
      waveNow(id) { const r = D.waves.find(w => w.id === id); if (!r || st.phase !== "fight" || st.wave) return false; st.megaUsed = true; startWave(r); return true; },
      // k: a share of each wave's max_alive; cap: never more than this on screen (from Dan's PC: smooth up to ~4,300)
      setAliveScale(k, cap) { aliveK = Math.max(0.1, Math.min(3, +k || 1)); aliveCap = cap > 0 ? cap : Infinity; },
      ambushNow(total) { if (st.phase !== "fight" || st.wave) return false; st.megaUsed = true; startWave(Object.assign({}, D.waves.find(w => w.ambush) || { hp_mult: 0.3, damage_mult: 0.35, speed_mult: 1.1, max_alive: 3000, spawn_per_second: 400 }, { ambush: true, total: total || 3000, name: "Ambush", banner: null })); return true; },
      megaWave(total) { if (st.phase === "fight" && !st.wave) { st.megaUsed = true; st.enemies = []; startWave(Object.assign({}, waveFor(999) || {}, { total, parts: 1, name: total >= 10000 ? "Skeleton apocalypse" : "Mega horde", banner: null })); } },
      drain() { const e = st.events; st.events = []; return e; },
      startingWeapons: () => Object.values(D.weapons).filter(w => w.starting),
      exportRun, restoreRun,
      fmtMods,
    };
  }

  return { create, W, H, WMIN, WMAX, DATA_TYPES };
});
