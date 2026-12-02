// kampf.js - window.Kampf: Armee + Kampf (Epoch-4, M2 von tasks\EPOCH_WAR.md, 25.11). ONLY behind the flag ?war=1 (own URL or the parent
// app URL) or localStorage DS_WAR='1'; ?war=0 switches it off. Without the flag the file sets window.Kampf = {on:false} and changes nothing.
// die Kaserne in the village (Yard, from chapter 6 like the Markt stall): squad <= 6 units of units.json (A1 Wache/Bogenschütze, A2 Ritter/Katapult,
// B1 Kanone/Kavallerie, by the epoch of epoch.js / Skills.stage), each unit = words + verbs of its chapters, bought with coins (Eco.spend; dismiss = exact refund).
// The fight = a DOM round of round_s seconds: a queue of language tasks from the words of the squad (Artikel, Verbform, Übersetzung).
// Right -> the unit of the word strikes, damage from the FSRS stability of the word (IndexedDB deutschspiel/cards, read only); wrong -> the rival's turn (Mut -).
// M2 (replacement Epoch-4, 25.11 16:40): one damage formula for both kinds of fight = 24..36 × exp(ΔStärke/25) (Civ VI), the roll fixed by «day:fight id»;
// lessons: Stärke = accuracy + FSRS of the squad's words; «Nur Spiel»: counters + terrain + Trupp (3 equal units) — see «damage» and «Только игра» below.
// No blood, no broken houses, no bombs: the rival is «überzeugt» and becomes an ally (+Ruf with reasons that fade, like markt.js).
// Reward: once a day (Rewards.once('war:day')) via Rewards.coins(…,'war') + Rewards.xp; practice / allies / repeats = 0. Defeat: nothing is lost,
// the same target again tomorrow. Hit-stop + shake only without «Weniger Animation» (AnimFX.less()).
// Taps on the panels never reach Phaser (skills.js: every pointer/touch/mouse pair stops on the panel) and the scene is busy while a panel is open.
// Continent (Epoch-3, continent.js): reads Continent.regions() / Continent.owner(id) if present; window 'ds:war' {region|id} opens the fight for a region;
// result -> window 'ds:kampf' {t:'win'|'lose'|'ally', target, region, owner}.
// Own files: kampf.js, assets_v3/world/units.json, tasks/en/game_war_kampf.tsv. API: see window.Kampf at the end.
(function () {
  const RX1 = /[?&]war=1(?:&|#|$)/, RX0 = /[?&]war=0(?:&|#|$)/;
  const ON = (() => {
    let s = '', p = '';
    try { s = location.search; } catch (e) {}
    try { if (window.parent !== window) p = window.parent.location.search; } catch (e) { /* foreign parent */ }
    if (RX0.test(s) || RX0.test(p)) return false;
    if (RX1.test(s) || RX1.test(p)) return true;
    try { return localStorage.getItem('DS_WAR') === '1'; } catch (e) { return false; }
  })();
  if (!ON) { window.Kampf = { on: false }; return; }
  const LK = 'ds_proto.war', TK = 'ds_proto.warTest', HUD = ['bag', 'bFurn', 'bMap', 'cbHero'], STAGES = ['A1', 'A2', 'B1', 'B2'];
  const COL = { der: '#3a7be0', die: '#e24848', das: '#2f9a4f' }, P5 = ['ich', 'du', 'er', 'wir', 'ihr'];
  let U = null, sc = null, objs = null, was = {}, busyOwner = null, F = null, scr = 'off', lastEnd = null;
  const FXN = { hitstop: 0, shake: 0, flash: 0 };
  const ready = fetch('assets_v3/world/units.json').then(r => r.json()).then(j => { U = j; return j; }).catch(() => null);
  const day = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  // RNG of the fight: seeded from «day:target id» at the start (tasks, order, answer slots) -> a restart of the same fight the same day is the same fight
  let RNG = Math.random;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(RNG() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fire = (t, d) => { try { dispatchEvent(new CustomEvent('ds:kampf', { detail: Object.assign({ t }, d) })); } catch (e) {} };
  const less = () => { try { return !!(window.AnimFX && AnimFX.less && AnimFX.less()); } catch (e) { return false; } };
  const say = t => { try { if (window.speakDE) speakDE(t); } catch (e) {} };
  const test = () => { try { return JSON.parse(localStorage.getItem(TK)) || {}; } catch (e) { return {}; } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const unit = id => U && U.units.find(u => u.id === id);
  const target = id => targets().find(t => t.id === id);
  const nm = (art, w) => `<b style="color:${COL[art] || '#2e1e12'}">${art}</b> ${esc(w)}`;
  // ---------- state
  function load() {
    let v = null; try { v = JSON.parse(localStorage.getItem(LK)); } catch (e) {}
    v = v && typeof v === 'object' ? v : {};
    v.army = Array.isArray(v.army) ? v.army : []; v.allies = v.allies || {}; v.lost = v.lost || {}; v.ruf = v.ruf || {}; v.gain = v.gain || {};
    v.wins = v.wins || 0; v.fights = v.fights || 0; return v;
  }
  const save = v => { try { localStorage.setItem(LK, JSON.stringify(v)); } catch (e) {} };
  // chapter gate like markt.js reach(): chapter n open = chapter n-1 started; «Только игра» -> DSMode.chapters (Stufe)
  function reach() {
    const t = test(); if (+t.reach) return +t.reach;
    let ch = []; try { ch = window.DSMode ? DSMode.chapters() : JSON.parse(localStorage.getItem('ds_proto.app')).chapters || []; } catch (e) {}
    const started = (ch || []).filter(c => +c.done > 0).map(c => +c.n);
    return Math.max(1, started.length ? Math.max(...started) + 1 : 1);
  }
  const open6 = () => reach() >= ((U && U.from_chapter) || 6);
  function stage() {
    const t = test().stage; if (STAGES.includes(t)) return t;
    try { if (window.Epoch && Epoch.on && Epoch.cur) { const c = Epoch.cur(); if (c && STAGES.includes(c.id)) return c.id; } } catch (e) {}
    try { if (window.Skills && Skills.stage) { const s = Skills.stage(); if (STAGES.includes(s)) return s; } } catch (e) {}
    return 'A1';
  }
  const stageOk = st => STAGES.indexOf(st) <= STAGES.indexOf(stage());
  // author 15:30: «Только игра» (ds_mode=game) = a classic fight without language (squad, counters, target, retreat); units open by Stufe, not by epoch
  const gameMode = () => { const t = test().mode; if (t) return t === 'game'; try { return !!(window.DSMode && DSMode.mode() === 'game'); } catch (e) { return false; } };
  const stufeNow = () => { const t = +test().stufe; if (t) return t; try { return window.DSMode ? Math.max(DSMode.stufe(), DSMode.gameStufe()) : 1; } catch (e) { return 1; } };
  const unitOk = u => (gameMode() ? (u.stufe || 1) <= stufeNow() : stageOk(u.epoch));
  // ---------- FSRS stability of a word (cards of the app: {id, de, fsrs:{state, stability}}; read only, no base -> nothing is created)
  let CARDS = [], cardsAt = 0;
  const toks = s => String(s || '').toLowerCase().split(/[^a-zäöüß]+/).filter(Boolean);
  function loadCards() {
    return new Promise(res => {
      try {
        if (!window.indexedDB) return res(CARDS);
        const rq = indexedDB.open('deutschspiel');
        rq.onupgradeneeded = e => { try { e.target.transaction.abort(); } catch (x) {} };
        rq.onerror = () => res(CARDS); rq.onblocked = () => res(CARDS);
        rq.onsuccess = () => {
          const db = rq.result;
          try {
            if (!db.objectStoreNames.contains('cards')) { db.close(); return res(CARDS); }
            const g = db.transaction('cards', 'readonly').objectStore('cards').getAll();
            g.onsuccess = () => {
              CARDS = (g.result || []).map(c => ({ t: new Set(toks(c && c.de)), s: c && c.fsrs && +c.fsrs.state > 0 ? (+c.fsrs.stability || 0) : 0 })).filter(c => c.s > 0);
              cardsAt = Date.now(); STAB = {}; db.close(); res(CARDS);
            };
            g.onerror = () => { db.close(); res(CARDS); };
          } catch (e) { try { db.close(); } catch (x) {} res(CARDS); }
        };
      } catch (e) { res(CARDS); }
    });
  }
  let STAB = {};
  // it = {k:'n', n:{w}} | {k:'v', v:{inf, f}}: the best stability of a card that has the word (noun) or any form (verb)
  function stab(it) {
    const key = it.k === 'n' ? it.n.w : it.v.inf, t = test().stab;
    if (t && typeof t === 'object' && t[key] != null) return +t[key] || 0;
    if (STAB[key] != null) return STAB[key];
    const ws = it.k === 'n' ? [it.n.w.toLowerCase()] : [it.v.inf].concat(it.v.f).map(s => s.toLowerCase());
    let best = 0; CARDS.forEach(c => { if (c.s > best && ws.some(w => c.t.has(w))) best = c.s; });
    return (STAB[key] = Math.round(best * 10) / 10);
  }
  // ---------- damage, one formula for both kinds of fight (EPOCH_CODE_STUDY §1.11 + §4.2: Civ VI formula, Unciv idea of a fixed roll):
  // dmg = (base + extra·r) × exp((Stärke A − Stärke V) / scale) = 24..36 × exp(Δ/25); r ∈ [0,1) comes from the seed «day:fight id» + the number of the strike
  // (FNV-1a + mulberry32) -> a restart of the same fight on the same day rolls exactly the same numbers (no re-rolling for a better result).
  const fnv = s => { let h = 0x811c9dc5; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
  const mul32 = a => () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const roll = (seed, k) => mul32(fnv(seed + '#' + k))();
  const seedOf = t => day() + ':' + (t ? t.id : '');
  function civ(sa, sd, r) { const D = U.dmg; return Math.max(1, Math.round((D.base + D.extra * r) * Math.exp((sa - sd) / D.scale))); }
  // lessons: Stärke = str × accuracy (acc_low + (1 − acc_low) × share of right answers in this fight) × (1 + stab_pct % × FSRS stability: the word / 2 +
  // the mean of the squad's words / 2, full at stab_full days) + flank per other unit + Kombo (combo_str per right answer in a row after the 2nd, ≤ combo_max)
  // CHECK_war_m1m2 Д5 (25.11): FSRS weighs more — a Civ-like strength modifier: + stab_add × k, k = (stab_word·w_word + mean of the squad·(1 − w_word)) / stab_full
  // (≤ 1): a firm word against a new one ≈ +40 % damage (exp(0.7·12/25)), the whole squad firm ≈ +60 %. Equipment (equip.js Equip.fx('kampf'), 0..0.15) × strength.
  function stabSq(squad) { const its = items(squad); return its.length ? its.reduce((s, it) => s + stab(it), 0) / its.length : 0; }
  function stabK(it, squad) { const w = U.dmg.w_word != null ? U.dmg.w_word : 0.5; return Math.min(1, Math.max(0, w * Math.min(stab(it), U.dmg.stab_full) + (1 - w) * Math.min(stabSq(squad), U.dmg.stab_full)) / U.dmg.stab_full); }
  const eqFx = () => { try { return window.Equip && Equip.on && Equip.fx ? Math.max(0, Math.min(0.15, +Equip.fx('kampf') || 0)) : 0; } catch (e) { return 0; } };
  function strLang(u, it, squad, acc, combo, eq) {
    const D = U.dmg, e = eq == null ? eqFx() : eq;
    return (u.str * (D.acc_low + (1 - D.acc_low) * acc) + (D.stab_add || 0) * stabK(it, squad)) * (1 + e) + D.flank * Math.max(0, squad.length - 1)
      + Math.min(D.combo_max, D.combo_str * Math.max(0, (combo || 0) - 2));
  }
  const sqStr = sq => sq.reduce((s, id) => s + unit(id).str, 0) / Math.max(1, sq.length);
  const mutOf = sq => (U.mut_k || 1) * (U.mut_base + sq.reduce((s, id) => s + unit(id).mut, 0));      // Mut of the squad on the same 100-scale as the damage
  // the strike of a right answer (r = the roll; without r: the mean 0.5, for the preview «Kraft» and the checks)
  function dmg(u, it, squad, acc, combo, tStr, r, eq) { return civ(strLang(u, it, squad, acc == null ? 1 : acc, combo, eq), tStr, r == null ? 0.5 : r); }
  // ---------- Ruf with the neighbours (same idea as markt.js: reasons with text, each fades 1 a day, gains <= ruf_gain_day)
  const modNow = (m, now) => Math.sign(m.v) * Math.max(0, Math.abs(m.v) - Math.floor((now - m.t) / 86400000));
  function ruf(id, v) { v = v || load(); const now = Date.now(); return (v.ruf[id] || []).reduce((s, m) => s + modNow(m, now), 0); }
  function level(id) { const n = ruf(id); let L = U.ruf.levels[0]; U.ruf.levels.forEach(l => { if (n >= l.min) L = l; }); return L; }
  function addRuf(id, key) {
    const w = U.ruf.why[key], v = load(); if (!w || !id) return 0; let val = w.v; const d = day();
    if (v.gain.day !== d) v.gain = { day: d, n: 0 };
    if (val > 0) { val = Math.min(val, Math.max(0, U.antifarm.ruf_gain_day - v.gain.n)); v.gain.n += val; }
    if (!val) { save(v); return 0; }
    const now = Date.now(); v.ruf[id] = (v.ruf[id] || []).filter(m => modNow(m, now) !== 0).slice(-30); v.ruf[id].push({ k: key, v: val, t: now }); save(v);
    fire('ruf', { target: id, key, v: val, ruf: ruf(id) }); return val;
  }
  function reasons(id) { const v = load(), now = Date.now(); return (v.ruf[id] || []).map(m => ({ k: m.k, v: modNow(m, now) })).filter(m => m.v).slice(-2).reverse().map(m => Object.assign({ v: m.v }, U.ruf.why[m.k] || {})); }
  // ---------- army (die Kaserne)
  const army = () => load().army.filter(unit);
  function canRecruit(id) {
    const u = unit(id); if (!u) return { ok: false, why: 'unit' };
    if (!unitOk(u)) return { ok: false, why: gameMode() ? 'stufe' : 'epoch' };
    if (army().length >= U.squad_max) return { ok: false, why: 'full' };
    const v = load(); if (!v.free && id === 'wache') return { ok: true, free: true };
    const coins = window.Eco && Eco.coins ? +Eco.coins() || 0 : typeof state !== 'undefined' && state ? +state.coins || 0 : 0;
    return Math.min(u.cost, U.antifarm.cost_cap) <= coins ? { ok: true } : { ok: false, why: 'coins' };
  }
  function recruit(id) {
    const c = canRecruit(id), u = unit(id); if (!c.ok) return c;
    const v = load(), cost = Math.min(u.cost, U.antifarm.cost_cap);
    if (c.free) { v.free = 1; v.freeIn = 1; }
    else if (!(window.Eco && Eco.spend ? Eco.spend(cost, 'Kaserne') : false)) return { ok: false, why: 'coins' };
    v.army.push(id); save(v); fire('army', { add: id, army: v.army.slice() }); return { ok: true, free: !!c.free, cost: c.free ? 0 : cost };
  }
  function dismiss(i) {                                            // exact refund (no profit); the free first Wache gives nothing back
    const v = load(), id = v.army[i], u = unit(id); if (!u) return 0;
    v.army.splice(i, 1); let back = 0;
    if (id === 'wache' && v.freeIn) v.freeIn = 0; else back = Math.round(Math.min(u.cost, U.antifarm.cost_cap) * (U.antifarm.refund || 0));
    save(v); if (back && window.Eco && Eco.earn) Eco.earn(back, 'Kaserne zurück');
    fire('army', { del: id, back, army: v.army.slice() }); return back;
  }
  // ---------- targets: neighbours of units.json (+ regions of the continent, if Epoch-3 has it)
  function regions() {
    const C = window.Continent; if (!C || typeof C.regions !== 'function') return [];
    let R = []; try { R = C.regions() || []; } catch (e) { return []; }
    if (!Array.isArray(R)) R = Object.keys(R).map(k => Object.assign({ id: k }, R[k]));
    // continent.js (Epoch-3): regions() -> [{id, chapter, art, de, open, owner: 'me' | <other> | null}]; a fight = an open region that is not ours;
    // the win makes it an ally region: Continent.setOwner(id, 'ally:<neighbour>') (never 'me': the flag of the expansion stays Epoch-3's)
    const own = r => { try { return r.owner !== undefined ? r.owner : C.owner ? C.owner(r.id) : null; } catch (e) { return null; } };
    const CL = ['inf', 'arch', 'cav'], NB = U.targets.filter(t => t.chief), hx = s => { let x = 7; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };
    // CHECK_war_m1m2 Д2: a fight only for a region next to yours (like the flag, continent.json flag.need_link); regions won before (ally) count as yours
    let need = true; try { const cf = C.cfg && C.cfg(); need = !(cf && cf.flag && cf.flag.need_link === false); } catch (e) {}
    const mine = new Set(R.filter(r => { const o = own(r); return o === 'me' || (typeof o === 'string' && o.indexOf('ally:') === 0); }).map(r => r.id));
    return R.filter(r => r && r.id != null && r.open === true && !r.home && own(r) !== 'me' && (!need || mine.has(r.id) || (r.links || []).some(l => mine.has(l)))).map(r => {
      const ow = own(r), nb = NB[hx(r.id) % NB.length], ch = Math.min(16, +r.chapter || 6);
      let ter = null; try { const full = C.region ? C.region(r.id) : null; ter = (full && full.terrain) || r.terrain || null; } catch (e) {}
      ter = (U.game.terrain_map || {})[ter] || (U.game.terrain[ter] ? ter : 'wiese');                      // continent terrain -> wiese | wald | huegel | fluss
      return Object.assign({}, nb, { id: 'region:' + r.id, region: r.id, owner: ow, art: ['der', 'die', 'das'].includes(r.art) ? r.art : null, de: r.de || String(r.id),
        ru: 'регион континента', en: 'continent region', hp: 60 + 8 * ch, str: 14 + ch, terrain: ter, nb: nb.id, practice: false,
        garrison: { wall: ch >= 8 ? 60 + 5 * ch : 0, groups: [[CL[hx(r.id) % 3], 2, 30 + 2 * ch, 10 + ch], [CL[(hx(r.id) + 1) % 3], 1, 40 + 2 * ch, 10 + ch]] } });
    });
  }
  const targets = () => (U ? U.targets.concat(regions()) : []);
  function status(t) {                                              // ally | tomorrow | ok
    if (!t) return 'none'; const v = load(), k = t.nb || t.id;
    if (!t.practice && (v.allies[t.id] || (t.region != null && t.owner) || (t.region == null && v.allies[k]))) return 'ally';
    if (!t.practice && v.lost[t.id] === day()) return 'tomorrow';
    return 'ok';
  }
  // ---------- language tasks from the words of the squad: art (der/die/das), verb (Präsens form), tr (RU/EN -> German noun with article)
  function items(squad) {
    const out = [], seen = new Set();
    squad.forEach(id => { const u = unit(id); if (!u) return;
      u.nouns.forEach(n => { if (!seen.has('n:' + n.w)) { seen.add('n:' + n.w); out.push({ k: 'n', u, n }); } });
      u.verbs.forEach(v => { if (!seen.has('v:' + v.inf)) { seen.add('v:' + v.inf); out.push({ k: 'v', u, v }); } }); });
    return out;
  }
  function mkTask(it, pool) {
    if (it.k === 'v') {
      const i = Math.floor(RNG() * P5.length), ans = it.v.f[i], forms = [...new Set(it.v.f)];
      const opts = shuffle([ans].concat(shuffle(forms.filter(f => f !== ans)).slice(0, 3)));
      return { type: 'verb', it, unit: it.u.id, pron: P5[i], ans, opts, word: it.v.inf, ru: it.v.ru };
    }
    if (RNG() < 0.5) return { type: 'art', it, unit: it.u.id, ans: it.n.art, opts: ['der', 'die', 'das'], word: it.n.w, ru: it.n.ru };
    const same = pool.filter(p => p.k === 'n' && p.n.w !== it.n.w && p.n.ru !== it.n.ru), mine = same.filter(p => p.u.id === it.u.id);
    const others = shuffle(mine.length >= 3 ? mine : same).slice(0, 3).map(p => p.n.art + ' ' + p.n.w), ans = it.n.art + ' ' + it.n.w;
    return { type: 'tr', it, unit: it.u.id, ans, opts: shuffle([ans].concat(others)), word: it.n.w, ru: it.n.ru };
  }
  function queue(squad) {                                          // weaker words (low stability) come a bit earlier: they need the practice
    const pool = items(squad);
    return pool.map(it => ({ it, key: Math.min(1, stab(it) / U.dmg.stab_full) + RNG() * 0.9 })).sort((a, b) => a.key - b.key).map(x => mkTask(x.it, pool));
  }
  // ---------- can this target be fought now? (for a «Kampf!» button outside the Kaserne, e.g. the region panel of the continent — CHECK_war_m1m2 Д1)
  function canFight(tid) {
    if (!U) return { ok: false, why: 'data' }; if (!open6()) return { ok: false, why: 'chapter' };
    const t = target(tid); if (!t) return { ok: false, why: 'target' }; const st = status(t); if (st === 'ally' || st === 'tomorrow') return { ok: false, why: st };
    return army().length ? { ok: true } : { ok: true, army: false };                                    // without a squad the button opens the Kaserne
  }
  // ---------- the fight
  function start(tid) {
    const t = target(tid), sq = army(); if (!U) return { ok: false, why: 'target' };
    if (!open6()) return { ok: false, why: 'chapter' };
    if (!t || !sq.length) return { ok: false, why: !t ? 'target' : 'army' };
    const st = status(t); if (st === 'ally' || st === 'tomorrow') return { ok: false, why: st };
    const seed = seedOf(t); RNG = mul32(fnv(seed + '#q'));
    if (gameMode()) return startTaktik(t, sq, seed);
    const mutMax = mutOf(sq);
    F = { t, sq, seed, ka: 0, ke: 0, hp: t.hp, hpMax: t.hp, mut: mutMax, mutMax, q: queue(sq), qi: 0, cur: null, t0: performance.now(), paused: 0, pauseAt: 0, lock: false,
      right: 0, wrong: 0, log: [], end: null, round: (U.round_s || 60) * 1000 };
    F.cur = F.q[0]; scr = 'fight'; const v = load(); v.fights++; save(v);
    loadCards().then(() => { if (F && !F.end) render(); });
    render(); tick(); say(t.practice ? 'Los geht\'s!' : t.de + '! Los geht\'s!'); fire('start', { target: t.id, region: t.region }); return { ok: true };
  }
  // ---------- «Только игра»: the classic fight (no language), the same formula. Each turn: pick a target (a group or das Tor) -> every unit of the squad
  // strikes: Stärke = str × Trupp (3 equal units: +trupp_pct %) × counter (Fußvolk > Reiter > Schützen > Fußvolk: ×strong / ×weak) + Kombo, against the
  // defender's str × terrain (Wald/Hügel +def %, Fluss +melee % against Fußvolk/Reiter); das Tor: siege ×siege_wall, others ×wall_other; units behind a
  // closed Tor take ×behind_wall. Then every group left answers (its str × counter vs the squad, × answer × share of figures standing); Rückzug any time.
  function cmul(a, b) {
    const G = U.game; if (b === 'wall') return a === 'siege' ? G.siege_wall : G.wall_other;
    if (a === 'siege') return G.siege_units;
    return G.beats[a] === b ? G.strong : G.beats[b] === a ? G.weak : 1;
  }
  const aliveN = g => (g.hp > 0 ? Math.ceil(g.hp / g.each) : 0);
  const terr = t => { const G = U.game, k = t && G.terrain[t.terrain] ? t.terrain : 'wiese'; return Object.assign({ id: k }, G.terrain[k]); };
  const defStr = (s, t, atkCls) => { const T = terr(t); return s * (1 + ((T.def || 0) + (atkCls === 'inf' || atkCls === 'cav' ? T.melee || 0 : 0)) / 100); };
  function truppOf(sq) { const n = {}, G = U.game; sq.forEach(id => { n[id] = (n[id] || 0) + 1; }); const out = {}; Object.keys(n).forEach(id => { if (n[id] >= G.trupp_n) out[id] = n[id]; }); return out; }
  const uStr = (id, tr, eq) => unit(id).str * (tr && tr[id] ? 1 + U.game.trupp_pct / 100 : 1) * (1 + (eq == null ? eqFx() : eq));   // + equipment Equip.fx('kampf')
  function startTaktik(t, sq, seed) {
    const gar = t.garrison || { wall: 0, groups: [['inf', 1, t.hp, t.str]] };
    const foes = gar.groups.map(([cls, n, each, str]) => ({ cls, n, each, str, hp: n * each, hpMax: n * each }));
    const mutMax = mutOf(sq);
    F = { mode: 'taktik', t, sq, seed, ka: 0, ke: 0, foes, wall: gar.wall ? { hp: gar.wall, hpMax: gar.wall } : null, mut: mutMax, mutMax, turn: 0, turns: U.game.turns, lock: false,
      right: 0, wrong: 0, log: [], end: null, round: 9e9, t0: performance.now(), paused: 0, pauseAt: 0, q: [], qi: 0, cur: null, hp: 0, hpMax: 0, trupp: truppOf(sq), terrain: terr(t).id };
    F.hp = foes.reduce((s, g) => s + g.hp, 0); F.hpMax = F.hp; scr = 'fight'; const v = load(); v.fights++; save(v);
    render(); say(t.practice ? 'Los geht\'s!' : t.de + '! Los geht\'s!'); fire('start', { target: t.id, region: t.region, mode: 'game' }); return { ok: true, mode: 'game' };
  }
  function strike(i) {                                             // i = group index, -1 = das Tor
    if (!F || F.mode !== 'taktik' || F.end || F.lock) return null;
    const tg = i < 0 ? F.wall : F.foes[i]; if (!tg || tg.hp <= 0) return null;
    const G = U.game, D = U.dmg, cls = i < 0 ? 'wall' : tg.cls, shut = F.wall && F.wall.hp > 0, tr = F.trupp; let d = 0, best = 0;
    F.sq.forEach(id => { best = Math.max(best, cmul(unit(id).cls, cls)); });
    F.combo = best >= G.strong ? (F.combo || 0) + 1 : 0;              // Kombo for tactics: a series of right counters
    const cs = best >= G.strong ? Math.min(D.combo_max, D.combo_str * Math.max(0, F.combo - 1)) : 0, rolls = [];
    F.sq.forEach(id => { const u = unit(id), m = cmul(u.cls, cls), r = roll(F.seed, 'a' + F.ka++), S = uStr(id, tr); let x; rolls.push(+r.toFixed(4));
      if (i < 0) x = civ(S, defStr(F.t.str, F.t, u.cls), r) * m;
      else { x = civ(S * m + cs, defStr(tg.str, F.t, u.cls), r); if (shut) x *= u.cls === 'siege' ? (G.behind_wall_siege != null ? G.behind_wall_siege : 1) : G.behind_wall; }   // Д4: the Tor covers from stones too
      d += x; });
    d = Math.max(1, Math.round(d)); tg.hp = Math.max(0, tg.hp - d);
    let e = 0; const sS = F.sq.reduce((s, id) => s + uStr(id, tr), 0) / F.sq.length;
    F.foes.forEach(g => { const n = aliveN(g); if (!n) return; const m = F.sq.reduce((s, id) => s + cmul(g.cls, unit(id).cls), 0) / F.sq.length;
      e += civ(g.str * m, sS, roll(F.seed, 'e' + F.ke++)) * G.answer * n / g.n; });
    e = e ? Math.max(1, Math.round(e)) : 0; F.mut = Math.max(0, F.mut - e); F.turn++; F.right++;
    F.hp = F.foes.reduce((s, g) => s + g.hp, 0); F.lock = true;
    const res = { target: cls, dmg: d, strong: best >= U.game.strong, hit: e, turn: F.turn, rolls }; F.last = res; F.log.push(res);
    res.combo = F.combo; render(); hitstop(50); shake(false); arenaTurn(i, res); arenaCombo(F.combo);
    const done = F.hp <= 0 ? 'win' : F.mut <= 0 ? 'lose' : F.turn >= F.turns ? 'retreat' : null; if (done === 'win' || done === 'lose') arenaEnd(done === 'win');
    const me = F;                                                    // 25.11 M2: a late timer never touches a NEW fight (before: a won practice + a quick new fight = «Sieg» of the new one)
    setTimeout(() => { if (F !== me || F.end) return; if (done) return finish(done); F.lock = false; render(); }, less() ? 250 : done ? 1150 : 700);
    return res;
  }
  const elapsed = () => !F ? 0 : (F.pauseAt ? F.pauseAt : performance.now()) - F.t0 - F.paused;
  function hitstop(ms) {                                            // the round clock stands still for a moment (juice; off with «Weniger Animation»)
    if (less() || !F) return; FXN.hitstop++; F.pauseAt = performance.now();
    setTimeout(() => { if (F && F.pauseAt) { F.paused += performance.now() - F.pauseAt; F.pauseAt = 0; } }, ms);
  }
  function shake(big) {
    if (less()) return; FXN.shake++;
    try { const s = window.game && game.scene.getScenes(true)[0]; if (s && s.cameras && s.cameras.main) s.cameras.main.shake(big ? 120 : 80, big ? 0.004 : 0.002); } catch (e) {}
    const e = box.querySelector(big ? '.kp-me' : '.kp-foe'); if (e) { e.classList.remove('kp-shake'); void e.offsetWidth; e.classList.add('kp-shake'); }
  }
  function answer(i) {
    if (!F || F.end || F.lock || !F.cur) return null;
    const T = F.cur, pick = T.opts[i], ok = pick === T.ans, u = unit(T.unit); F.lock = true;
    let res;
    if (ok) {
      F.combo = (F.combo || 0) + 1; F.right++;
      const s = stab(T.it), acc = F.right / (F.right + F.wrong), S = strLang(u, T.it, F.sq, acc, F.combo), r = roll(F.seed, 'a' + F.ka++), d = civ(S, F.t.str, r);
      F.hp = Math.max(0, F.hp - d);
      res = { ok: true, dmg: d, stab: s, str: Math.round(S * 10) / 10, vs: F.t.str, acc: Math.round(acc * 100), r: +r.toFixed(4), unit: u.id, combo: F.combo };
      say(T.type === 'verb' ? T.pron + ' ' + T.ans : T.type === 'art' ? T.ans + ' ' + T.word : T.ans);
    } else {
      F.wrong++; F.combo = 0;                                         // the neighbours strike: their str against the mean str of the squad, × foe
      const r = roll(F.seed, 'e' + F.ke++), a = Math.max(1, Math.round(civ(F.t.str, sqStr(F.sq), r) * U.dmg.foe)); F.mut = Math.max(0, F.mut - a);
      res = { ok: false, hit: a, right: T.type === 'verb' ? T.pron + ' ' + T.ans : T.type === 'art' ? T.ans + ' ' + T.word : T.ans };
      if (T.it.k === 'n' && window.Combat && Combat.addReview) { try { Combat.addReview({ art: T.it.n.art, w: T.it.n.w }); } catch (e) {} }
    }
    F.log.push(Object.assign({ type: T.type, word: T.word }, res)); F.last = res;
    render(i);
    if (ok) { hitstop(50); shake(false); arenaRight(T.unit, res.dmg, res.stab >= U.dmg.stab_full || F.combo >= 3); } else { shake(true); arenaWrong(res.hit); }
    arenaCombo(F.combo);
    const done = F.hp <= 0 ? 'win' : F.mut <= 0 ? 'lose' : null; if (done) arenaEnd(done === 'win');
    const me = F;
    setTimeout(() => { if (F !== me || F.end) return; if (done) return finish(done); next(); }, done && !less() ? 1150 : ok ? (less() ? 350 : 520) : 1100);
    return res;
  }
  function next() { if (!F) return; F.qi++; if (F.qi >= F.q.length) { F.q = F.q.concat(queue(F.sq)); } F.cur = F.q[F.qi]; F.lock = false; F.last = null; render(); }
  let tickId = 0;
  function tick() {
    clearInterval(tickId);
    tickId = setInterval(() => {
      if (!F || F.end) { clearInterval(tickId); return; }
      if (elapsed() >= F.round && !F.lock) return finish('time');
      const b = box.querySelector('.kp-time i'); if (b) b.style.width = Math.max(0, 100 - 100 * elapsed() / F.round).toFixed(1) + '%';
    }, 100);
  }
  function giveXp(n) {                                             // the ledger (Rewards.xp, caps_day.xp) + the hero, like combat.js payFight
    const R = window.Rewards, g = R && R.xp ? R.xp(n) : 0;
    try {
      if (g && typeof state !== 'undefined' && state) {
        const need = l => (window.Combat && Combat.xpNeed ? Combat.xpNeed(l) : 50 * l); state.xp = (state.xp || 0) + g;
        while ((state.level || 1) < 50 && state.xp >= need(state.level || 1)) { state.xp -= need(state.level || 1); state.level = (state.level || 1) + 1; }
        if (typeof store !== 'undefined' && store.set) store.set(state);
      }
    } catch (e) {}
    return g;
  }
  // win -> ally + Ruf + one reward a day; lose/time -> nothing is lost, the same target tomorrow again; practice -> no reward, no lock
  function finish(how) {
    if (!F || F.end) return; clearInterval(tickId); const t = F.t, v = load(), win = how === 'win';
    const E = { how, win, target: t.id, region: t.region, practice: !!t.practice, coins: 0, xp: 0, rewarded: false, right: F.right, wrong: F.wrong };
    if (win && !t.practice) {
      v.allies[t.id] = day(); v.wins++; delete v.lost[t.id]; save(v);
      // Д2 (решение главного): the won region becomes yours + the alliance as its own mark — Continent.ally(id, nb) when continent.js has it;
      // until then the old contract setOwner(id, 'ally:<nb>') (continent.js is Epoch-3's file, changed only with the author's permission)
      if (t.region != null && window.Continent) { try { if (Continent.ally) Continent.ally(t.region, t.nb || 'nachbar'); else if (Continent.setOwner) Continent.setOwner(t.region, 'ally:' + (t.nb || 'nachbar')); } catch (e) {} }
      addRuf(t.nb || t.id, 'sieg');
      const R = window.Rewards, key = 'war:' + day();
      if (R && R.once && R.once(key)) {
        E.coins = R.coins ? R.coins(U.reward.coins, 'Sieg: ' + t.de, U.reward.kind) : 0;
        E.xp = giveXp(U.reward.xp); E.rewarded = true;
      }
      fire('win', { target: t.id, region: t.region, owner: t.owner || null, coins: E.coins });
    } else if (!win && !t.practice && how !== 'retreat') { v.lost[t.id] = day(); save(v); fire('lose', { target: t.id, region: t.region }); }
    else fire(win ? 'practice' : how === 'retreat' ? 'retreat' : 'lose', { target: t.id, practice: !!t.practice });
    E.mode = F.mode || 'lang'; F.end = E; lastEnd = E; scr = win && !t.practice && !F.mode && (t.ask || t.nb) ? 'ally' : 'end';
    if (win) say(t.practice ? 'Gut geübt!' : 'Gewonnen!');
    render(); return E;
  }
  function allyAnswer(okPick) {                                    // after the win: the chief asks, Sie/du like markt.js
    if (!F || !F.end || scr !== 'ally') return null; const t = F.t.nb ? U.targets.find(x => x.id === F.t.nb) || F.t : F.t, id = F.t.nb || F.t.id;
    const r = okPick ? addRuf(id, 'hoeflich') : addRuf(id, t.no_ruf || 'du');
    F.end.ally = { ok: !!okPick, ruf: r }; scr = 'end'; fire('ally', { target: F.t.id, ok: !!okPick, ruf: ruf(id) });
    if (okPick && t.ok) say(t.ok.de); render(); return F.end.ally;
  }
  function stop() { clearInterval(tickId); F = null; }
  // ---------- own pixel art (1 px of art = 3 px of the screen, no smoothing), like markt.js
  const PAL = { k: '#3b2314', s: '#f0c8a0', g: '#9aa4ae', G: '#5f6a74', c: '#3a6ea8', C: '#28507c', b: '#8a5a32', B: '#5e3a1e', l: '#b07a46', w: '#f2e6c8',
    r: '#c8402e', R: '#9e2f22', y: '#f0d040', Y: '#c9a020', e: '#5f9e34', E: '#3f7a22', p: '#e86aa8', o: '#fff6e6', h: '#6b3a1e', n: '#c98a4a', d: '#2e2e36', v: '#7a5ab0' };
  function canvasOf(W, H, draw, k) {
    const g = Array.from({ length: H }, () => Array(W).fill('.')), P = (ch, x, y, w = 1, h = 1) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (g[j] && i >= 0 && i < W) g[j][i] = ch; };
    draw(P); const c = document.createElement('canvas'); c.width = W * k; c.height = H * k; const x = c.getContext('2d');
    g.forEach((r, j) => r.forEach((ch, i) => { if (PAL[ch]) { x.fillStyle = PAL[ch]; x.fillRect(i * k, j * k, k, k); } })); return c;
  }
  const person = (P, helm, body, x0 = 2) => { P(helm, x0 + 1, 0, 6, 2); P('s', x0 + 2, 2, 4, 3); P('k', x0 + 3, 3); P('k', x0 + 5, 3); P(body, x0 + 1, 5, 6, 5); P('B', x0 + 2, 10, 2, 2); P('B', x0 + 4, 10, 2, 2); };
  const ART = {
    wache: P => { person(P, 'g', 'c'); P('b', 10, 0, 1, 12); P('g', 9, 0, 3, 1); P('C', 1, 6, 2, 3); },
    bogen: P => { person(P, 'E', 'e'); P('b', 10, 2, 1, 8); P('b', 9, 1); P('b', 9, 10); P('w', 9, 3, 1, 6); },
    ritter: P => { person(P, 'g', 'g'); P('r', 4, 0, 2, 1); P('G', 3, 3, 4, 1); P('r', 0, 5, 3, 5); P('y', 1, 6, 1, 3); P('w', 10, 1, 1, 8); P('Y', 9, 8, 3, 1); },
    katapult: P => { P('b', 1, 8, 10, 2); P('B', 2, 10, 2, 2); P('B', 8, 10, 2, 2); P('l', 3, 3, 1, 5); P('l', 4, 2, 6, 1); P('n', 9, 0, 3, 2); P('p', 10, 0); P('y', 11, 1); },
    kanone: P => { P('d', 2, 4, 8, 3); P('G', 9, 3, 2, 5); P('B', 2, 8, 3, 3); P('b', 3, 9); P('B', 7, 8, 3, 3); P('b', 8, 9); P('p', 11, 1); P('y', 10, 0); P('c', 11, 3); P('e', 10, 2); },
    kavallerie: P => { P('n', 1, 5, 9, 4); P('n', 9, 3, 3, 3); P('k', 10, 4); P('h', 8, 3, 1, 3); P('B', 2, 9, 1, 3); P('B', 4, 9, 1, 3); P('B', 7, 9, 1, 3); P('B', 9, 9, 1, 3);
      P('c', 4, 1, 3, 4); P('s', 4, 0, 3, 1); P('h', 0, 5, 1, 3); },
    flag: (col) => P => { P('b', 1, 0, 1, 16); P('Y', 0, 0, 3, 1); P(col, 2, 1, 9, 6); P(col === 'R' ? 'r' : col, 2, 7, 6, 1); P('w', 5, 3, 3, 2); P('B', 0, 15, 4, 1); }
  };
  const artUrl = {};
  function icon(id) { if (!artUrl[id]) { const f = ART[id]; artUrl[id] = f ? canvasOf(12, 12, f, 3).toDataURL() : ''; } return artUrl[id]; }
  function flagUrl(t) {
    const key = 'flag:' + t.id; if (artUrl[key]) return artUrl[key];
    const col = t.practice ? 'n' : t.style === 'freundlich' ? 'c' : t.style === 'formell' ? 'e' : t.style === 'händler' ? 'y' : 'R';
    return (artUrl[key] = canvasOf(12, 16, ART.flag(col), 4).toDataURL());
  }
  function kaserneRows(P) {                                          // 36 x 32: a wooden barracks, red roof, door, the yellow flag of Stillbach
    P('b', 17, 0, 1, 7); P('y', 18, 0, 6, 4); P('Y', 18, 3, 6, 1);
    for (let j = 0; j < 9; j++) P(j % 2 ? 'R' : 'r', 8 - j, 7 + j, 20 + 2 * j, 1);
    P('R', 0, 16, 36, 1); P('l', 2, 17, 32, 13); for (let y = 19; y < 30; y += 3) P('n', 2, y, 32, 1);
    P('B', 2, 17, 1, 13); P('B', 33, 17, 1, 13); P('h', 15, 21, 6, 9); P('B', 15, 21, 6, 1); P('y', 19, 25);
    P('c', 5, 20, 6, 5); P('w', 5, 22, 6, 1); P('w', 7, 20, 1, 5); P('B', 4, 19, 8, 1); P('c', 25, 20, 6, 5); P('w', 25, 22, 6, 1); P('w', 27, 20, 1, 5); P('B', 24, 19, 8, 1);
    P('G', 0, 30, 36, 2); P('g', 13, 30, 10, 2);
  }
  // ---------- the battlefield (author 15:36 «Бои должны быть зрелищными»): a small canvas inside the panel, own rAF loop only while a fight is on.
  // Units stand in rows (ours left, the neighbours right), walk/charge, swing, shoot arrows on arcs, the catapult throws a stone (dust on impact),
  // targets fly back; sparks / dust / splinters (no blood), hit-stop 2–3 frames, shake on strong hits, damage numbers, Kombo, slow-motion + zoom on
  // the last strike, banner «Sieg!» / «Niederlage». Web-Audio clicks (no files). «Weniger Animation» -> one still frame, no loop, no sound.
  const AR = { W: 312, H: 120, cv: null, x: null, bg: null, raf: 0, last: 0, now: 0, me: [], foe: [], gate: null, fx: [], acts: [], freeze: 0, slowUntil: 0,
    zoom: null, shakeT: 0, shakeA: 0, banner: null, combo: 0, comboT: 0, nfig: 3, st: { frames: 0, anims: 0, parts: 0, banner: 0, finisher: 0, sounds: 0, combo: 0 } };
  const SPR = {}; const spr = id => SPR[id] || (SPR[id] = canvasOf(12, 12, ART[id], 2));
  let AC = null, NOISE = null;
  function snd(kind) {                                               // tiny synth: hit, swing, bow, boom, win, lose (no files)
    if (less()) return; try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)(); const t = AC.currentTime, g = AC.createGain(); g.connect(AC.destination); AR.st.sounds++;
      if (!NOISE) { NOISE = AC.createBuffer(1, AC.sampleRate * 0.3, AC.sampleRate); const d = NOISE.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      if (kind === 'win' || kind === 'lose') { const o = AC.createOscillator(); o.type = 'triangle'; (kind === 'win' ? [523, 659, 784, 1047] : [392, 330, 262]).forEach((f, i) => o.frequency.setValueAtTime(f, t + i * 0.11));
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.1, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55); o.connect(g); o.start(t); o.stop(t + 0.56); return; }
      if (kind === 'bow') { const o = AC.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(300, t + 0.08);
        g.gain.setValueAtTime(0.04, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1); o.connect(g); o.start(t); o.stop(t + 0.11); return; }
      const s = AC.createBufferSource(), f = AC.createBiquadFilter(); s.buffer = NOISE; f.type = kind === 'swing' ? 'bandpass' : 'lowpass';
      f.frequency.setValueAtTime(kind === 'swing' ? 2400 : kind === 'boom' ? 380 : 1200, t); if (kind === 'swing') f.frequency.exponentialRampToValueAtTime(700, t + 0.12);
      const len = kind === 'boom' ? 0.28 : kind === 'swing' ? 0.13 : 0.09; g.gain.setValueAtTime(kind === 'boom' ? 0.22 : 0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      s.connect(f); f.connect(g); s.start(t); s.stop(t + len);
    } catch (e) {}
  }
  const VCOL = t => (t.practice ? '#c98a4a' : t.style === 'freundlich' ? '#3a7be0' : t.style === 'formell' ? '#2f9a4f' : t.style === 'händler' ? '#c9a020' : '#c8402e');
  function arenaSetup() {
    if (!F) return; if (!AR.cv) { AR.cv = document.createElement('canvas'); AR.cv.className = 'kp-arena'; AR.cv.width = AR.W * 2; AR.cv.height = AR.H * 2; AR.x = AR.cv.getContext('2d'); }
    const tk = F.terrain || terr(F.t).id; AR.bgs = AR.bgs || {};                                  // the terrain of the target is drawn: Wiese | Wald | Hügel | Fluss
    if (!AR.bgs[tk]) { const W3 = AR.W / 3, H3 = AR.H / 3; AR.bgs[tk] = canvasOf(W3, H3, P => {    // grass, a dirt field, tufts (3 px grid) + terrain
      P('e', 0, 0, W3, H3); P('n', 0, 13, W3, 22); for (let i = 0; i < 40; i++) P(i % 3 ? 'E' : 'l', (i * 37) % W3, (i * 23) % H3);
      if (tk === 'wald') for (let i = 0; i < 12; i++) { const x = 4 + i * 9 + (i % 2) * 3, y = i % 2 ? 1 : 3; P('B', x + 2, y + 5, 2, 4); P('E', x, y, 6, 5); P('e', x + 1, y + 1, 3, 2); }
      if (tk === 'huegel') { for (let j = 0; j < 12; j++) P(j % 3 ? 'l' : 'n', 58 + j * 2, 12 - j, W3, 1); P('E', 64, 2, 2, 1); P('E', 80, 4, 3, 1); P('E', 92, 1, 2, 1); }
      if (tk === 'fluss') { for (let y = 0; y < H3; y++) P(y % 4 ? 'c' : 'C', 60 + Math.round(2 * Math.sin(y / 3)), y, 5, 1); for (let y = 2; y < H3; y += 6) P('w', 61 + Math.round(2 * Math.sin(y / 3)), y, 2, 1); }
      if (tk === 'wiese') for (let i = 0; i < 14; i++) P(i % 2 ? 'y' : 'p', (i * 29 + 5) % W3, i % 2 ? 3 + (i % 5) : 36 + (i % 3)); }, 3); }
    AR.bg = AR.bgs[tk];
    const t = F.t, gar = t.garrison || { groups: [['inf', 3, 1, 1]] }; AR.me = F.sq.map((id, i) => { const col = Math.floor(i / 3), row = i % 3;
      return { id, cls: unit(id).cls, img: spr(id), x0: 30 + col * 30 + (row % 2) * 8, y0: 52 + row * 26, ox: 0, oy: 0, kb: 0, sw: 0 }; });
    AR.foe = []; const groups = F.foes || gar.groups.map(([cls, n]) => ({ cls, n }));
    groups.forEach((g, gi) => { for (let k = 0; k < Math.min(3, g.n || 1); k++) { const i = AR.foe.length, col = Math.floor(i / 3), row = i % 3;
      AR.foe.push({ gi, k, cls: g.cls, img: spr(U.classes[g.cls].icon), x0: 262 - col * 28 - (row % 2) * 8, y0: 52 + row * 26, ox: 0, oy: 0, kb: 0, sw: 0, out: 0 }); } });
    AR.nfig = AR.foe.length; AR.gate = F.wall ? { x: 214 } : null; AR.fx = []; AR.acts = []; AR.banner = null; AR.combo = 0; AR.zoom = null; AR.slowUntil = 0; AR.freeze = 0; AR.col = VCOL(t);
  }
  function figDraw(c, a, flip) {
    c.save(); c.translate(Math.round(a.x0 + a.ox + a.kb), Math.round(a.y0 + a.oy)); if (a.out) c.globalAlpha = 0.55;
    c.fillStyle = 'rgba(40,26,12,.25)'; c.fillRect(-9, -2, 18, 3);
    if (flip) c.scale(-1, 1); c.drawImage(a.img, -12, -24);
    if (a.sw) { c.strokeStyle = '#f2f2f2'; c.lineWidth = 2; c.beginPath(); const ang = -1.2 + a.sw * 2.2; c.moveTo(4, -14); c.lineTo(4 + Math.cos(ang) * 12, -14 + Math.sin(ang) * 12); c.stroke(); }
    c.restore();
    if (flip && !a.out) { c.fillStyle = AR.col; c.fillRect(Math.round(a.x0 + a.ox + a.kb) - 6, Math.round(a.y0) - 11, 12, 2); }
    if (a.out) { const x = Math.round(a.x0 + a.ox) + 6, y = Math.round(a.y0) - 30; c.fillStyle = '#5e3a1e'; c.fillRect(x, y, 1, 12); c.fillStyle = '#fff'; c.fillRect(x + 1, y, 6, 4); }   // white flag = überzeugt
  }
  function arenaDraw() {
    if (!AR.x || !F) return; const c = AR.x; AR.st.frames++;
    c.setTransform(2, 0, 0, 2, 0, 0); c.imageSmoothingEnabled = false;
    let sx = 0, sy = 0; if (AR.shakeT > AR.now) { const a = AR.shakeA * (AR.shakeT - AR.now) / 220; sx = (Math.random() * 2 - 1) * a; sy = (Math.random() * 2 - 1) * a; }
    if (AR.zoom && AR.zoom.until > AR.now) { const z = AR.zoom, k = 1 + (z.z - 1) * Math.min(1, (AR.now - z.t0) / 180); c.translate(z.cx, z.cy); c.scale(k, k); c.translate(-z.cx, -z.cy); }
    c.translate(Math.round(sx), Math.round(sy)); c.drawImage(AR.bg, 0, 0);
    if (AR.gate) { const open = !F.wall || F.wall.hp <= 0; c.fillStyle = '#5e3a1e'; c.fillRect(AR.gate.x - 2, 22, 4, 84); c.fillRect(AR.gate.x + 14, 22, 4, 84);
      if (!open) { c.fillStyle = '#8a5a32'; c.fillRect(AR.gate.x, 26, 16, 78); c.fillStyle = '#5e3a1e'; for (let y = 34; y < 104; y += 12) c.fillRect(AR.gate.x, y, 16, 2); } }
    const all = AR.me.map(a => [a, false]).concat(AR.foe.map(a => [a, true])).sort((p, q) => p[0].y0 - q[0].y0); all.forEach(([a, f]) => figDraw(c, a, f));
    AR.fx.forEach(p => { if (p.txt) { c.font = 'bold 13px Roboto, sans-serif'; c.lineWidth = 3; c.strokeStyle = '#2a170c'; c.fillStyle = p.col; const y = Math.round(p.y - 18 * (1 - p.life / p.max));
        c.globalAlpha = Math.min(1, p.life / 200); c.strokeText(p.txt, Math.round(p.x), y); c.fillText(p.txt, Math.round(p.x), y); c.globalAlpha = 1; }
      else if (p.arrow) { c.strokeStyle = '#3b2314'; c.lineWidth = 1; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 6, p.y - p.vy * 6); c.stroke(); }
      else { c.fillStyle = p.col; c.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size); } });
    c.setTransform(2, 0, 0, 2, 0, 0);
    if (AR.combo >= 2) { const pulse = AR.comboT > AR.now ? 1 + 0.25 * (AR.comboT - AR.now) / 300 : 1; c.save(); c.translate(8, 14); c.scale(pulse, pulse); c.font = 'bold 13px Roboto, sans-serif';
      c.lineWidth = 3; c.strokeStyle = '#2a170c'; c.fillStyle = '#ffd23f'; c.strokeText('Kombo ×' + AR.combo, 0, 0); c.fillText('Kombo ×' + AR.combo, 0, 0); c.restore(); }
    if (AR.banner) { const k = Math.min(1, (AR.now - AR.banner.t0) / 220); c.save(); c.translate(AR.W / 2, AR.H / 2); c.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k); c.font = 'bold 34px Roboto, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 6; c.strokeStyle = '#2a170c'; c.fillStyle = AR.banner.col; c.strokeText(AR.banner.txt, 0, 0); c.fillText(AR.banner.txt, 0, 0); c.restore(); }
  }
  function arenaLoop(ts) {
    AR.raf = 0; if (!F || !AR.cv || !AR.cv.isConnected || less()) return;
    const real = AR.last ? Math.min(50, ts - AR.last) : 16; AR.last = ts;
    let dt = real; if (AR.freeze > ts) dt = 0; else if (AR.slowUntil > ts) dt *= 0.35; AR.now += dt;
    AR.acts = AR.acts.filter(a => { const k = Math.min(1, (AR.now - a.t0) / a.dur); if (k >= 0) a.upd(k); if (k >= 1) { if (a.done) a.done(); return false; } return true; });
    let w = 0; const k16 = dt / 16;                                    // in-place compaction; dead pool particles go back to the pool
    for (let i = 0; i < AR.fx.length; i++) { const p = AR.fx[i]; p.life -= dt; if (!p.txt) { p.x += p.vx * k16; p.y += p.vy * k16; p.vy += (p.g || 0) * k16; if (p.arrow && p.tx != null && p.x >= p.tx) p.life = 0; }
      if (p.life > 0) AR.fx[w++] = p; else if (p.pool) { AR.np--; POOL.push(p); } }
    AR.fx.length = w;
    AR.me.concat(AR.foe).forEach(a => { if (a.kb) a.kb *= Math.pow(0.8, dt / 16); if (Math.abs(a.kb) < 0.3) a.kb = 0; });
    arenaDraw();
    if (AR.acts.length || AR.fx.length || AR.shakeT > AR.now || (AR.banner && AR.now - AR.banner.t0 < 1500) || AR.me.concat(AR.foe).some(a => a.kb)) AR.raf = requestAnimationFrame(arenaLoop);
  }
  function kick() { if (less() || AR.raf || !AR.cv || typeof requestAnimationFrame !== 'function') return; AR.last = 0; AR.raf = requestAnimationFrame(arenaLoop); }
  function act(dur, upd, done, delay) { AR.acts.push({ t0: AR.now + (delay || 0), dur, upd, done }); AR.st.anims++; kick(); }
  // CHECK_war_m1m2 Д3: particles from a pool (no new objects in the fight), at most PMAX at once; at most NMAX damage numbers; the loop compacts in place
  const PMAX = 64, NMAX = 6, POOL = [];
  function burst(x, y, kind, n) {                                    // sparks | dust | splinters — no blood
    const C = kind === 'dust' ? ['#c9b089', '#b89a6a', '#e3d3b0'] : kind === 'wood' ? ['#8a5a32', '#b07a46', '#5e3a1e'] : ['#fff6b0', '#ffd23f', '#ffffff'];
    n = Math.min(n, PMAX - (AR.np || 0)); if (n <= 0) return;
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = kind === 'dust' ? 0.6 + Math.random() : 1.2 + Math.random() * 1.8, p = POOL.pop() || {};
      p.x = x; p.y = y; p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v - (kind === 'dust' ? 0.6 : 1); p.g = kind === 'dust' ? 0.02 : 0.12; p.life = 260 + Math.random() * 240; p.max = 500;
      p.col = C[i % 3]; p.size = kind === 'wood' ? 3 : 2; p.txt = null; p.arrow = false; p.tx = null; p.pool = 1; AR.fx.push(p); }
    AR.np = (AR.np || 0) + n; AR.st.parts += n; AR.st.peak = Math.max(AR.st.peak || 0, AR.np);
  }
  const num = (x, y, txt, col) => { if (AR.fx.filter(p => p.txt).length >= NMAX) return; AR.fx.push({ x: x - 8, y, txt, col, life: 700, max: 700 }); };
  function impact(tg, dmg, strong, side, kind) {                     // tg: actor | 'gate'
    const x = tg === 'gate' ? AR.gate.x + 8 : tg.x0 + tg.ox, y = tg === 'gate' ? 64 : tg.y0 - 12;
    if (tg !== 'gate') tg.kb = (side === 'me' ? 10 : -10) * (strong ? 1.6 : 1);
    burst(x, y, 'spark', strong ? 12 : 7); if (kind === 'siege' || tg === 'gate') burst(x, y + 10, 'dust', 10); if (tg === 'gate') burst(x, y, 'wood', 8);
    if (dmg !== '' && dmg != null) num(x, y - 6, (side === 'me' ? '−' : 'Mut −') + dmg, side === 'me' ? (strong ? '#ffd23f' : '#ffffff') : '#ff9a8a');   // only the strike that carries the number
    const now = performance.now(); AR.freeze = now + 45;
    if ((strong || kind === 'siege') && now - (AR.lastShake || 0) > 200) { AR.lastShake = now; AR.shakeT = AR.now + 220; AR.shakeA = strong ? 4 : 3; shake(false); }   // Д3: ≤ 1 shake / 0.2 s
    if (now - (AR.lastSnd || 0) > 70) { AR.lastSnd = now; snd(kind === 'siege' ? 'boom' : 'hit'); }
  }
  function attackAnim(a, tg, side, cls, dmg, strong, delay, onHit) {  // a: attacker actor, tg: target actor | 'gate'
    const tx = tg === 'gate' ? AR.gate.x + (side === 'me' ? -6 : 22) : tg.x0 + tg.ox, ty = tg === 'gate' ? 64 : tg.y0, dir = side === 'me' ? 1 : -1, hit = () => { impact(tg, dmg, strong, side, cls); if (onHit) onHit(); };
    if (cls === 'inf' || cls === 'cav') {                              // run in, swing, run back
      const dx = tx - a.x0 - dir * 18, dy = ty - a.y0, run = cls === 'cav' ? 160 : 220;
      act(run, k => { a.ox = dx * k; a.oy = dy * k - Math.abs(Math.sin(k * Math.PI * 3)) * 2; }, null, delay);
      act(130, k => { a.sw = k; if (k > 0.5 && !a._h) { a._h = 1; hit(); snd('swing'); } }, () => { a.sw = 0; a._h = 0; }, (delay || 0) + run);
      act(200, k => { a.ox = dx * (1 - k); a.oy = dy * (1 - k); }, () => { a.ox = 0; a.oy = 0; }, (delay || 0) + run + 140);
    } else {                                                           // arrows on arcs | a stone from the catapult / the cannon
      const n = cls === 'arch' ? 3 : 1, dur = cls === 'arch' ? 340 : 460, top = cls === 'arch' ? 26 : 44;
      act(90, k => { a.ox = -dir * 3 * Math.sin(k * Math.PI); }, () => { a.ox = 0; snd(cls === 'arch' ? 'bow' : 'boom'); }, delay);
      for (let i = 0; i < n; i++) { const p = { x: a.x0 + dir * 8, y: a.y0 - 16, vx: 0, vy: 0, life: 9e9, max: 9e9, col: cls === 'arch' ? '#3b2314' : '#5a5a62', size: cls === 'arch' ? 1 : 4, arrow: cls === 'arch' };
        const x0 = p.x, y0 = p.y, x1 = tx + (i - 1) * 4, y1 = ty - 12;
        act(dur, k => { if (k <= 0) return; if (!p._in) { p._in = 1; AR.fx.push(p); } const px = p.x, py = p.y; p.x = x0 + (x1 - x0) * k; p.y = y0 + (y1 - y0) * k - top * Math.sin(Math.PI * k); p.vx = (p.x - px) / 6 || dir * 0.1; p.vy = (p.y - py) / 6; },
          () => { p.life = 0; if (i === 0) hit(); }, (delay || 0) + 90 + i * 50); }
    }
  }
  const standing = () => AR.foe.filter(f => !f.out);
  function arenaRight(unitId, dmg, strong) {                          // language mode: the unit of the word strikes one standing rival
    if (less() || !AR.cv) return; const a = AR.me.find(m => m.id === unitId) || AR.me[0], s = standing(); if (!a || !s.length) return;
    const tg = s[Math.floor(Math.random() * s.length)], keep = Math.ceil(AR.nfig * F.hp / F.hpMax);
    attackAnim(a, tg, 'me', a.cls, dmg, strong, 0, () => { standing().slice(keep).forEach(f => { f.out = 1; }); });
  }
  function arenaWrong(hit) { if (less() || !AR.cv) return; const s = standing(), a = s[Math.floor(Math.random() * s.length)], tg = AR.me[Math.floor(Math.random() * AR.me.length)]; if (a && tg) attackAnim(a, tg, 'foe', a.cls, hit, false, 0); }
  function arenaTurn(i, res) {                                         // game mode: the whole squad strikes group i (or das Tor), then the groups answer
    if (less() || !AR.cv) return; const tgs = i < 0 ? ['gate'] : AR.foe.filter(f => f.gi === i && !f.out);
    AR.me.forEach((a, k) => { const tg = tgs[k % Math.max(1, tgs.length)] || 'gate'; const share = k === 0 ? res.dmg : 0;
      attackAnim(a, tg, 'me', a.cls, share || '', res.strong, k * 70, k === AR.me.length - 1 ? () => { F && F.foes && F.foes.forEach((g, gi) => AR.foe.filter(f => f.gi === gi).forEach(f => { if (f.k >= aliveN(g)) f.out = 1; })); } : null); });
    if (res.hit) { const s = standing(), a = s[0], tg = AR.me[Math.floor(Math.random() * AR.me.length)]; if (a && tg) attackAnim(a, tg, 'foe', a.cls, res.hit, false, AR.me.length * 70 + 320); }
  }
  function arenaCombo(n) { AR.combo = n; AR.comboT = AR.now + 300; AR.st.combo = Math.max(AR.st.combo, n); if (n >= 3) snd('swing'); kick(); }
  function arenaEnd(win) {                                             // slow-motion + zoom on the last strike, then the banner
    if (less() || !AR.cv) return; AR.st.finisher++; const s = AR.foe.find(f => f.out) || AR.foe[0];
    if (win) { AR.slowUntil = performance.now() + 650; AR.zoom = { cx: s ? s.x0 : AR.W * 0.75, cy: s ? s.y0 - 12 : AR.H / 2, z: 1.35, t0: AR.now, until: AR.now + 900 }; }
    const me = F; setTimeout(() => { if (!F || F !== me) return; AR.banner = { txt: win ? 'Sieg!' : 'Niederlage', col: win ? '#ffd23f' : '#d8d8d8', t0: AR.now }; AR.st.banner++; snd(win ? 'win' : 'lose'); kick(); }, win ? 420 : 120);
    kick();
  }
  // ---------- Yard: die Kaserne (from chapter from_chapter, like the Markt stall)
  const alive = () => sc && sc.sys && sc.sys.isActive() && sc.sys.displayList;
  function setup(y) {
    if (objs) { [objs.house, objs.shadow, ...objs.label].forEach(o => { try { o.destroy(); } catch (e) {} }); }
    sc = y; objs = null; if (!U || !y.textures.exists('town_bg') || !open6()) return;
    if (!y.textures.exists('kp_kaserne')) y.textures.addCanvas('kp_kaserne', canvasOf(36, 32, kaserneRows, 3));
    const { x, y: by } = U.kaserne, sh = y.add.ellipse(x, by - 3, 120, 16, 0x2a1a0c, 0.22).setDepth(by - 2);
    const house = y.add.image(Math.round((x - 54) / 3) * 3, by - 96, 'kp_kaserne').setOrigin(0, 0).setDepth(by).setInteractive({ useHandCursor: true });
    house.on('pointerup', tap);
    const ST = { fontFamily: 'Roboto, sans-serif', fontStyle: 'bold', stroke: '#2a170c' };
    const la = y.add.text(0, 0, 'die ', { ...ST, fontSize: '20px', color: COL.die, strokeThickness: 6 }).setOrigin(0, 1).setDepth(6000);
    const lw = y.add.text(0, 0, 'Kaserne', { ...ST, fontSize: '20px', color: '#fff7e0', strokeThickness: 6 }).setOrigin(0, 1).setDepth(6000);
    const x0 = Math.round(x - (la.width + lw.width) / 2), ly = by - 118; la.setPosition(x0, ly); lw.setPosition(x0 + la.width, ly);
    const sub = y.add.text(x, ly + 2, 'казарма', { fontFamily: 'Roboto, sans-serif', fontSize: '12px', color: '#f3e3c3', stroke: '#2a170c', strokeThickness: 4 }).setOrigin(0.5, 0).setDepth(6000);
    objs = { house, shadow: sh, label: [la, lw, sub] };
  }
  function tap() {
    if (!alive() || sc.__dragged || sc.busy) return; say('die Kaserne');
    const s = U.kaserne.stand; if (window.walkToScene && s) window.walkToScene(sc, s[0], s[1], () => openK()); else openK();
  }
  // ---------- panel
  const css = document.createElement('style');
  css.textContent = `
    #kampfBox{position:absolute;left:12px;right:12px;top:58px;display:none;flex-direction:column;gap:6px;padding:8px 12px 10px;color:#2e1e12;z-index:74;max-height:calc(100% - 70px);overflow-y:auto;touch-action:manipulation}
    #kampfBox>*{flex-shrink:0}
    #kampfBox .t{font-size:21px;font-weight:700;line-height:1.1}
    #kampfBox .ru{display:block;font-size:12px;font-weight:400;color:#6b4a2e;line-height:1.15}
    #kampfBox .d{font-size:15px;line-height:1.2}
    #kampfBox .why{font-size:16px;font-weight:700;color:#9b2c1c;line-height:1.15}
    #kampfBox .good{font-size:16px;font-weight:700;color:#2f7a2a;line-height:1.15}
    #kampfBox .row{display:flex;gap:6px;flex-wrap:wrap}
    #kampfBox .ui-btn{font-family:inherit;color:#2e1e12;height:auto;min-height:48px;padding:3px 6px;font-size:16px;line-height:1.1;display:flex;flex-direction:column;align-items:center;justify-content:center;flex:1 1 40%;min-width:0}
    #kampfBox .ui-btn.x{flex:0 0 auto;min-width:96px}
    #kampfBox .ui-btn[disabled]{opacity:.55}
    #kampfBox .opts .ui-btn{flex:1 1 45%;font-size:19px;font-weight:700;min-height:52px}
    #kampfBox .opts.art .ui-btn{flex:1 1 28%}
    #kampfBox .opts .ui-btn .bar{align-self:stretch;margin:3px 0 1px}
    #kampfBox .opts [data-act="tk"]{font-size:16px}
    #kampfBox canvas.kp-arena{display:block;width:100%;height:auto;aspect-ratio:312/120;image-rendering:pixelated;border:2px solid #5e3a1e;box-sizing:border-box}
    #kampfBox .kp-ok{outline:3px solid #2f7a2a}
    #kampfBox .kp-no{outline:3px solid #c8402e}
    #kampfBox .sq{display:flex;gap:4px;flex-wrap:wrap}
    #kampfBox .sq .slot{flex:0 0 44px;width:44px;height:44px;min-height:44px;border:2px dashed #b89a6a;display:flex;align-items:center;justify-content:center;background:rgba(255,248,230,.5);padding:0}
    #kampfBox .sq .slot img{width:36px;height:36px;image-rendering:pixelated}
    #kampfBox .un{display:flex;gap:8px;align-items:center;border-top:1px solid #d6c29a;padding-top:4px}
    #kampfBox .un img{width:36px;height:36px;image-rendering:pixelated;flex:0 0 auto}
    #kampfBox .un .ct{flex:1 1 auto;min-width:0;font-size:15px;line-height:1.15}
    #kampfBox .un .ui-btn{flex:0 0 104px;min-height:44px;font-size:14px}
    #kampfBox .tg{display:flex;gap:8px;align-items:center;border-top:1px solid #d6c29a;padding-top:4px}
    #kampfBox .tg img{width:24px;height:32px;image-rendering:pixelated}
    #kampfBox .tg .ct{flex:1 1 auto;min-width:0;font-size:15px;line-height:1.15}
    #kampfBox .tg .ui-btn{flex:0 0 104px;min-height:44px;font-size:14px}
    #kampfBox .bar{height:12px;border:2px solid #5e3a1e;background:#f2e6c8;position:relative}
    #kampfBox .bar i{position:absolute;left:0;top:0;bottom:0;display:block}
    #kampfBox .kp-foe .bar i{background:#c9a020}
    #kampfBox .kp-me .bar i{background:#3a7be0}
    #kampfBox .kp-time{height:8px;border:2px solid #5e3a1e;background:#f2e6c8;position:relative}
    #kampfBox .kp-time i{position:absolute;left:0;top:0;bottom:0;background:#5f9e34;display:block}
    #kampfBox .vs{display:flex;gap:10px;align-items:center}
    #kampfBox .vs .side{flex:1 1 50%;min-width:0;font-size:14px;line-height:1.15}
    #kampfBox .vs img.fl{width:36px;height:48px;image-rendering:pixelated}
    #kampfBox .q{font-size:24px;font-weight:800;line-height:1.15;text-align:center;padding:4px 0}
    #kampfBox .q small{display:block;font-size:13px;font-weight:600;color:#6b4a2e}
    #kampfBox .fb{min-height:40px;font-size:16px;line-height:1.15}
    @keyframes kpShake{0%,100%{transform:translateX(0)}25%{transform:translateX(-6px)}50%{transform:translateX(6px)}75%{transform:translateX(-3px)}}
    .kp-shake{animation:kpShake .24s steps(4,end)}`;
  document.head.appendChild(css);
  const box = document.createElement('div'); box.id = 'kampfBox'; box.className = 'ui ui-panel-paper';
  // skills.js trick (CHECK_epoch_markt_2511 Д1/Д3): every down/up/move pair stops on the panel -> no tap «through» it into the town, no stuck finger
  const SHIELD = ['mousedown', 'mouseup', 'mousemove', 'touchstart', 'touchend', 'touchmove', 'touchcancel', 'pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'wheel'];
  SHIELD.forEach(t => box.addEventListener(t, e => e.stopPropagation(), { passive: true }));
  const COIN = '<img src="assets_v3/icon_coin.png" alt="" style="height:16px;vertical-align:-3px;display:inline;margin:0;image-rendering:pixelated">';
  // CHECK_war_m1m2 Д3 (probe app\checks\_kampf_prof2.cjs, 412x860 CPU4x): the village under the fight panel costs the frames (yard 44 fps; yard not drawn 60).
  // During a fight / its end the panel gets a backdrop and the scene below is not drawn (setVisible false, its state untouched); the Kaserne keeps the village.
  const back = document.createElement('div'); back.id = 'kampfBack';
  back.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0;z-index:0;display:none;background:radial-gradient(ellipse at 50% 40%,#6b4a2e 0%,#3b2314 70%,#2a170c 100%)';
  let hostScene = null;
  function setBack(on) {
    back.style.display = on ? 'block' : 'none';
    try { if (on && !hostScene) { hostScene = window.game && game.scene.getScenes(true)[0]; } if (hostScene && hostScene.sys) hostScene.sys.setVisible(!on); } catch (e) {}
    if (!on) hostScene = null;
  }
  function show() {
    box.style.display = 'flex';
    HUD.forEach(k => { const e = document.getElementById(k); if (e && was[k] === undefined) { was[k] = e.style.display; e.style.display = 'none'; } });
    try { const s = window.game && game.scene.getScenes(true)[0]; if (s && !s.busy) { s.busy = true; busyOwner = s; } } catch (e) {}
  }
  function close() {
    stop(); box.style.display = 'none'; scr = 'off'; setBack(false);
    HUD.forEach(k => { const e = document.getElementById(k); if (e && was[k] !== undefined) e.style.display = was[k]; }); was = {};
    if (busyOwner) busyOwner.busy = false; busyOwner = null;
    fire('close', {});                                                 // the continent panel can refresh itself (owner / flags after a won region)
  }
  function openK() { return ready.then(() => { if (!U) return false; if (F && !F.end) return true; stop(); scr = 'kaserne'; show(); loadCards(); render(); return true; }); }
  function fight(tid) { return ready.then(() => { if (!U) return { ok: false, why: 'data' }; show(); const r = start(tid); if (!r.ok) { scr = 'kaserne'; render(r); } return r; }); }
  const B = (act, de, ru, extra = '', cls = '') => `<button class="ui ui-btn ${cls}" data-act="${act}"${extra}>${de}${ru ? `<span class="ru">${ru}</span>` : ''}</button>`;
  const bar = (n, max) => `<div class="bar"><i style="width:${Math.max(0, Math.min(100, 100 * n / (max || 1))).toFixed(0)}%"></i></div>`;
  const WHY = {
    army: ['Wirb zuerst eine Wache an!', 'сначала найми стражника'], chapter: ['Kämpfen kannst du ab Kapitel 6.', 'бой открывается с главы 6'], chapterG: ['Kämpfen kannst du ab Stufe 5.', 'бой открывается со Stufe 5'],
    ally: ['Ihr seid schon Freunde.', 'вы уже союзники'], tomorrow: ['Morgen wieder!', 'попробуй завтра — ничего не потеряно'],
    coins: ['Nicht genug Münzen.', 'не хватает монет'], full: ['Dein Trupp ist voll (6).', 'отряд полный'], epoch: ['Erst in der nächsten Epoche.', 'позже, в новой эпохе'], stufe: ['Erst mit einer höheren Stufe.', 'позже: нужна Stufe героя повыше'], target: ['Dieses Ziel gibt es nicht.', 'такой цели нет']
  };
  function kaserneHTML(msg) {
    const sq = army(), mutMax = mutOf(sq), R = window.Rewards, got = R && R.has ? R.has('war:' + day()) : false;
    let h = `<div class="row" style="align-items:center"><div class="t" style="flex:1">${nm('die', 'Kaserne')}<span class="ru">казарма: твой отряд — до 6 воинов</span></div>${B('close', 'Zurück', 'назад', '', 'x')}</div>`;
    const mw = msg && (msg.why === 'chapter' && gameMode() ? 'chapterG' : msg.why);
    if (mw && WHY[mw]) h += `<div class="why" data-msg="${msg.why}">${WHY[mw][0]}<span class="ru">${WHY[mw][1]}</span></div>`;
    else if (msg && msg.ok && msg.add) h += `<div class="good">${nm(unit(msg.add).art, unit(msg.add).de)}: ${esc(unit(msg.add).say.de)}<span class="ru">${unit(msg.add).say.ru}</span></div>`;
    h += `<div class="d">Dein Trupp: <b data-n>${sq.length}</b>/${U.squad_max} · Mut <b data-mut>${mutMax}</b><span class="ru">твой отряд и его смелость; нажми на воина, чтобы отпустить (монеты вернутся)</span></div><div class="sq">`;
    for (let i = 0; i < U.squad_max; i++) h += sq[i] ? `<button class="ui ui-btn slot" data-act="dis" data-i="${i}" title="${unit(sq[i]).de}"><img src="${icon(sq[i])}" alt=""></button>` : '<div class="slot"></div>';
    h += '</div>';
    U.units.forEach(u => {
      const c = canRecruit(u.id), tp = u.topics.map(t => t.de).join(', ');
      const btn = c.ok ? B('rec', c.free ? 'Gratis!' : `${Math.min(u.cost, U.antifarm.cost_cap)} ${COIN}`, c.free ? 'первый бесплатно' : 'нанять', ` data-id="${u.id}"`)
        : B('rec', c.why === 'epoch' ? 'ab ' + u.epoch : c.why === 'stufe' ? 'ab Stufe ' + u.stufe : c.why === 'full' ? 'voll' : `${u.cost} ${COIN}`, WHY[c.why] ? WHY[c.why][1] : '', ` data-id="${u.id}" disabled`);
      const C = U.classes[u.cls] || { de: '', ru: '' }, gm = gameMode();
      h += `<div class="un" data-unit="${u.id}"><img src="${icon(u.id)}" alt=""><div class="ct">${nm(u.art, u.de)} · ${gm ? 'Stufe ' + u.stufe + ' · ' + C.de : u.epoch + ' · Kap. ' + u.chapters.join(', ')}<span class="ru">${u.ru}</span>`
        + (gm ? `<span class="ru">${C.ru}</span>` : `<span class="d" style="font-size:13px">${esc(tp)}</span>`) + `</div>${btn}</div>`;
    });
    if (gameMode()) h += `<div class="d" data-tri="kaserne" style="font-size:13px">${['inf', 'cav', 'arch', 'inf'].map(c => `<img src="${icon(U.classes[c].icon)}" alt="" style="width:20px;height:20px;vertical-align:middle;image-rendering:pixelated"> ${U.classes[c].de}`).join(' › ')}`
      + ` · Trupp: 3× = +${U.game.trupp_pct} %<span class="ru">контры до боя: пехота сильнее всадников, всадники — стрелков, стрелки — пехоты; 3 одинаковых воина = +25 % к силе</span></div>`;   // §4.2: the triangle before the fight
    h += `<div class="t" style="font-size:18px;margin-top:4px">Nachbarn<span class="ru">соседи: победа = союз, а не разрушение</span></div>`;
    h += `<div class="d" data-reward="${got ? 1 : 0}">${got ? 'Heute schon belohnt — üben kannst du immer.' : 'Heute: eine Belohnung für einen Sieg.'}<span class="ru">${got ? 'награда сегодня уже была — играть можно для практики' : 'награда за победу — раз в день'}</span></div>`;
    const TG = targets(), REG = TG.filter(t => t.region != null), allyReg = REG.filter(t => status(t) === 'ally').length;
    if (REG.length) h += `<div class="d" data-regions="${REG.length}">Sprachland: <b>${allyReg}</b> verbündet<span class="ru">союзные регионы континента</span></div>`;
    TG.filter(t => t.region == null).concat(REG.filter(t => status(t) !== 'ally').slice(0, 4)).forEach(t => {
      const st = status(t), L = t.practice ? null : level(t.nb || t.id), r = t.practice ? 0 : ruf(t.nb || t.id);
      const lab = st === 'ally' ? '<b style="color:#2f7a2a">verbündet ✓</b><span class="ru">союзники</span>' : st === 'tomorrow' ? '<b style="color:#9b2c1c">Morgen wieder</b><span class="ru">попробуй завтра — ничего не потеряно</span>' : `Widerstand ${t.hp}<span class="ru">сопротивление</span>`;
      const btn = st === 'ok' ? B('go', t.practice ? 'Üben' : 'Kampf!', t.practice ? 'тренировка' : 'в бой', ` data-id="${esc(t.id)}"${sq.length ? '' : ' disabled'}`) : '';
      h += `<div class="tg" data-target="${esc(t.id)}" data-st="${st}"><img src="${flagUrl(t)}" alt=""><div class="ct">${t.art ? nm(t.art, t.de) : '<b>' + esc(t.de) + '</b>'}${t.chief ? ' · ' + esc(t.chief.de) : ''}<span class="ru">${t.ru}</span>${lab}${L ? ` · Ruf: <b>${L.de}</b> (${r > 0 ? '+' : ''}${r})<span class="ru">${L.ru}</span>` : ''}</div>${btn}</div>`;
    });
    return h;
  }
  function stabRu(s) { return s >= U.dmg.stab_full ? 'слово выучено твёрдо — сильный удар' : s > 0 ? 'слово ещё учится — удар средний' : 'новое слово — удар слабее; повторяй, и отряд станет сильнее'; }
  function fightHTML(picked) {
    const T = F.cur, t = F.t, L = F.last;
    let h = `<div class="kp-time"><i style="width:${Math.max(0, 100 - 100 * elapsed() / F.round).toFixed(1)}%"></i></div>`;
    h += `<div class="vs"><div class="side kp-me"><div class="row" style="gap:2px">${F.sq.map(id => `<img src="${icon(id)}" alt="" style="width:24px;height:24px;image-rendering:pixelated">`).join('')}</div>Mut <b data-mut>${F.mut}</b>/${F.mutMax}${bar(F.mut, F.mutMax)}<span class="ru">смелость отряда</span></div>`;
    h += `<div class="side kp-foe" style="display:flex;gap:6px;align-items:center"><img class="fl" src="${flagUrl(t)}" alt=""><div style="flex:1;min-width:0">${t.art ? nm(t.art, t.de) : '<b>' + esc(t.de) + '</b>'}<br>Widerstand <b data-hp>${F.hp}</b>/${F.hpMax}${bar(F.hp, F.hpMax)}<span class="ru">сопротивление соседа</span></div></div></div>`;
    const acc = F.right + F.wrong ? (F.right + 1) / (F.right + F.wrong + 1) : 1, kr = Math.round(strLang(unit(T.unit), T.it, F.sq, acc, (F.combo || 0) + 1));
    h += `<div class="d" data-kraft="${kr}" style="font-size:13px">${nm(unit(T.unit).art, unit(T.unit).de)}: Kraft <b>${kr}</b> gegen <b>${t.str}</b><span class="ru">сила = точность ответов + насколько твёрдо выучены слова отряда</span></div>`;
    h += '<div class="kp-arena-slot"></div>';
    if (T.type === 'art') h += `<div class="q" data-type="art">___ ${esc(T.word)}<small>Welcher Artikel?</small><span class="ru">${T.ru}</span></div>`;
    else if (T.type === 'verb') h += `<div class="q" data-type="verb">${T.pron} ___<small>${esc(T.word)} · Welche Form?</small><span class="ru">${T.ru}</span></div>`;
    else h += `<div class="q" data-type="tr"><span class="ru" style="font-size:22px;font-weight:800;color:#2e1e12">${T.ru}</span><small>Was heißt das auf Deutsch?</small></div>`;
    h += `<div class="row opts${T.type === 'art' ? ' art' : ''}">` + T.opts.map((o, i) => {
      const art = T.type === 'art' ? o : T.type === 'tr' ? o.split(' ')[0] : '', txt = T.type === 'tr' ? nm(art, o.slice(art.length + 1)) : T.type === 'art' ? `<b style="color:${COL[o]}">${o}</b>` : esc(o);
      const cl = picked == null ? '' : o === T.ans ? 'kp-ok' : i === picked ? 'kp-no' : '';
      return `<button class="ui ui-btn ${cl}" data-act="ans" data-i="${i}"${F.lock ? ' disabled' : ''}>${txt}</button>`;
    }).join('') + '</div>';
    h += '<div class="fb">' + (L ? (L.ok ? `<div class="good">✓ ${nm(unit(L.unit).art, unit(L.unit).de)}: −${L.dmg} · Kraft ${Math.round(L.str)}:${L.vs}<span class="ru">${stabRu(L.stab)}</span></div>`
      : `<div class="why">✗ Richtig: ${esc(L.right)} · Mut −${L.hit}<span class="ru">${T.it.k === 'n' ? 'ошибка — ход соседа; слово в «Повторе»' : 'ошибка — ход соседа'}</span></div>`) : '') + '</div>';
    h += `<div class="row">${B('give', 'Aufgeben', 'сдаться — ничего не потеряешь', '', 'x')}</div>`;
    return h;
  }
  const clsDe = c => (c === 'wall' ? 'das Tor' : U.classes[c].de);
  function taktikHTML() {
    const t = F.t, L = F.last, shut = F.wall && F.wall.hp > 0;
    let h = `<div class="d" data-turn="${F.turn}">Runde <b>${Math.min(F.turn + 1, F.turns)}</b>/${F.turns}<span class="ru">раунд боя</span></div>`;
    h += `<div class="vs"><div class="side kp-me"><div class="row" style="gap:2px">${F.sq.map(id => `<img src="${icon(id)}" alt="" style="width:24px;height:24px;image-rendering:pixelated">`).join('')}</div>Mut <b data-mut>${F.mut}</b>/${F.mutMax}${bar(F.mut, F.mutMax)}<span class="ru">смелость отряда</span></div>`;
    h += `<div class="side kp-foe" style="display:flex;gap:6px;align-items:center"><img class="fl" src="${flagUrl(t)}" alt=""><div style="flex:1;min-width:0">${t.art ? nm(t.art, t.de) : '<b>' + esc(t.de) + '</b>'}<br>Widerstand <b data-hp>${F.hp}</b>/${F.hpMax}${bar(F.hp, F.hpMax)}<span class="ru">сопротивление соседа</span></div></div></div>`;
    const TR = terr(t), tp = Object.keys(F.trupp || {}), tpc = U.game.trupp_pct;
    h += `<div class="d" data-terrain="${TR.id}" data-trupp="${tp.join(',')}" style="font-size:13px">Gelände: ${nm(TR.art, TR.de)}${TR.def ? ' · +' + TR.def + ' %' : ''}${TR.melee ? ' · +' + TR.melee + ' %' : ''}`
      + ` · ${tp.length ? tp.map(id => 'Trupp: ' + F.trupp[id] + '× ' + unit(id).de).join(', ') + ' +' + tpc + ' %' : 'kein Trupp'}<span class="ru">${TR.ru}</span>`
      + `<span class="ru">${tp.length ? 'отряд из 3 одинаковых воинов: +25 % к силе' : 'возьми 3 одинаковых воина — отряд получит +25 % к силе'}</span></div>`;
    h += `<div class="d" style="font-size:13px" data-tri="1">${['inf', 'cav', 'arch', 'inf'].map(c => `<img src="${icon(U.classes[c].icon)}" alt="" style="width:20px;height:20px;vertical-align:middle;image-rendering:pixelated"> ${U.classes[c].de}`).join(' › ')}</div>`;
    h += '<div class="kp-arena-slot"></div>';
    h += '<div class="d">Wähle ein Ziel.<span class="ru">выбери цель: стрелки сильнее пехоты, пехота — всадников, всадники — стрелков; осадные машины открывают ворота</span></div><div class="row opts">';
    if (F.wall) h += `<button class="ui ui-btn" data-act="tk" data-i="-1"${F.lock || !shut ? ' disabled' : ''}><span><b style="color:#2f9a4f">das</b> Tor ${shut ? F.wall.hp + '/' + F.wall.hpMax : 'offen ✓'}</span>${bar(F.wall.hp, F.wall.hpMax)}<span class="ru">${shut ? 'ворота: за ними соседи защищены втрое' : 'ворота открыты'}</span></button>`;
    F.foes.forEach((g, i) => { const n = aliveN(g);
      h += `<button class="ui ui-btn" data-act="tk" data-i="${i}"${F.lock || !n ? ' disabled' : ''}><span><img src="${icon(U.classes[g.cls].icon)}" alt="" style="width:24px;height:24px;vertical-align:middle;image-rendering:pixelated"> ${n ? n + '× ' + U.classes[g.cls].de : U.classes[g.cls].de + ': überzeugt ✓'}</span>${bar(g.hp, g.hpMax)}<span class="ru">${U.classes[g.cls].ru}</span></button>`; });
    h += '</div><div class="fb">' + (L ? `<div class="${L.strong ? 'good' : 'd'}">→ ${clsDe(L.target)}: −${L.dmg}${L.strong ? ' · stark!' : ''} · Mut −${L.hit}<span class="ru">${L.strong ? 'сильный удар: правильный контр-юнит' : 'удар; ответ соседей'}</span></div>` : '') + '</div>';
    h += `<div class="row">${B('give', 'Rückzug', 'отступить — ничего не потеряешь', '', 'x')}</div>`;
    return h;
  }
  function allyHTML() {
    const t = F.t, opts = shuffle([{ ok: 1, o: t.ok }, { ok: 0, o: t.no }]);
    let h = `<div class="good">Gewonnen! ${esc(t.de)} ist überzeugt.<span class="ru">победа! Соседи убеждены — теперь вы союзники</span></div>${rewardHTML()}`;
    h += `<div class="vs"><img class="fl" src="${flagUrl(t)}" alt=""><div class="d" style="font-size:18px"><b>${esc(t.chief.de)}:</b> «${esc(t.ask.de)}»<span class="ru">${t.chief.ru}</span><span class="ru">${t.ask.ru}</span></div></div>`;
    h += '<div class="d">Was sagst du?<span class="ru">что ответишь?</span></div>';
    h += '<div class="row">' + opts.map(x => `<button class="ui ui-btn" style="flex:1 1 100%;align-items:flex-start;text-align:left" data-act="ally" data-ok="${x.ok}">${esc(x.o.de)}<span class="ru">${x.o.ru}</span></button>`).join('') + '</div>';
    return h;
  }
  function rewardHTML() {
    const E = F.end; if (!E || E.practice || !E.win) return '';
    return E.rewarded ? `<div class="good" data-got="${E.coins}">+${E.coins} ${COIN} · +${E.xp} XP<span class="ru">награда за сегодня</span></div>`
      : '<div class="d" data-got="0">+0 — heute schon belohnt. Üben kannst du immer.<span class="ru">награда сегодня уже была — играть можно для практики</span></div>';
  }
  function endHTML() {
    const E = F.end, t = F.t; let h = '';
    if (E.win && E.practice) h += '<div class="good">Gut geübt!<span class="ru">хорошая тренировка (без награды)</span></div>';
    else if (E.win) {
      h += `<div class="good">Gewonnen! ${esc(t.de)} ist überzeugt.<span class="ru">победа! Соседи убеждены — теперь вы союзники</span></div>${rewardHTML()}`;
      if (E.ally) h += E.ally.ok ? `<div class="good">${esc(t.ok.de)} — Ruf ${E.ally.ruf >= 0 ? '+' : ''}${E.ally.ruf}<span class="ru">ты был вежлив</span></div>`
        : `<div class="why">${esc(t.hint.de)}${E.ally.ruf ? ' Ruf ' + E.ally.ruf : ''}<span class="ru">${t.hint.ru}</span></div>`;
    } else if (E.how === 'retreat') {
      h += '<div class="why">Rückzug.<span class="ru">отступление</span></div><div class="d">Nichts ist verloren. Du kannst es gleich noch einmal versuchen.<span class="ru">ничего не потеряно — можно попробовать снова сразу</span></div>';
    } else {
      h += `<div class="why">${E.how === 'time' ? 'Die Zeit ist um.' : 'Dein Trupp braucht eine Pause.'}<span class="ru">${E.how === 'time' ? 'время вышло' : 'отряду нужен отдых'}</span></div>`;
      h += E.practice ? '<div class="d">Nichts ist verloren. Noch einmal?<span class="ru">ничего не потеряно — ещё раз?</span></div>'
        : '<div class="d">Nichts ist verloren. Versuch es morgen wieder!<span class="ru">ничего не потеряно: монеты, отряд и опыт остались. Попробуй завтра снова</span></div>';
    }
    h += E.mode === 'taktik' ? `<div class="d">Runden: <b>${E.right}</b><span class="ru">раунды боя</span></div>`
      : `<div class="d">Richtig: <b>${E.right}</b> · Fehler: <b>${E.wrong}</b><span class="ru">верно и ошибки</span></div>`;
    h += `<div class="row">${B('kaserne', 'Zur Kaserne', 'в казарму')}${B('close', 'Zurück', 'назад')}</div>`;
    return h;
  }
  function render(arg) {
    if (!U || box.style.display !== 'flex') return;
    box.dataset.scr = scr; setBack(scr !== 'kaserne' && scr !== 'off');
    box.innerHTML = scr === 'fight' && F ? (F.mode ? taktikHTML() : fightHTML(arg)) : scr === 'ally' && F ? allyHTML() : scr === 'end' && F ? endHTML() : kaserneHTML(arg);
    const slot = scr === 'fight' && F && box.querySelector('.kp-arena-slot');      // the same canvas moves into every new render of the fight
    if (slot) { try { if (AR.of !== F) { AR.of = F; arenaSetup(); } slot.appendChild(AR.cv); arenaDraw(); kick(); } catch (e) {} }
  }
  box.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-act]'); if (!b || b.disabled) return; const a = b.dataset.act;
    if (a === 'close') return close();
    if (a === 'kaserne') { stop(); scr = 'kaserne'; return render(); }
    if (a === 'rec') { const r = recruit(b.dataset.id); r.add = b.dataset.id; return render(r); }
    if (a === 'dis') { dismiss(+b.dataset.i); return render(); }
    if (a === 'go') { const r = start(b.dataset.id); if (!r.ok) { scr = 'kaserne'; render(r); } return; }
    if (a === 'ans') return answer(+b.dataset.i);
    if (a === 'give') return finish(F && F.mode ? 'retreat' : 'lose');
    if (a === 'tk') return strike(+b.dataset.i);
    if (a === 'ally') return allyAnswer(b.dataset.ok === '1');
  });
  // ---------- the continent (Epoch-3): 'ds:war' {region|id} = a fight for a region; without its API nothing happens here
  addEventListener('ds:war', e => {
    // continent.js fires 'ds:war' {t:'enter'|'leave'|'flag'|'hafen'} too: only t 'fight' | 'kampf' | 'attack' opens a fight
    const d = (e && e.detail) || {}, rid = d.region != null ? d.region : d.id; if (rid == null || !['fight', 'kampf', 'attack'].includes(d.t)) return;
    ready.then(() => { if (!U) return; const t = target('region:' + rid) || target(String(rid)); if (!t) return; fight(t.id); });
  });
  // ---------- API
  window.Kampf = {
    on: true, ready, cfg: () => U, units: () => (U ? U.units.slice() : []), unit, army: () => army(), recruit, canRecruit, dismiss, targets, target, status,
    reach, stage, gameMode, stufe: stufeNow, strike, cmul: (a, b) => cmul(a, b), open: openK, close, fight, start, answer, allyAnswer, finish, task: () => (F && F.cur ? { type: F.cur.type, word: F.cur.word, ans: F.cur.ans, opts: F.cur.opts.slice(), pron: F.cur.pron, unit: F.cur.unit } : null),
    fightState: () => (F ? { target: F.t.id, hp: F.hp, hpMax: F.hpMax, mut: F.mut, mutMax: F.mutMax, right: F.right, wrong: F.wrong, lock: F.lock, end: F.end, left: Math.max(0, F.round - elapsed()), qi: F.qi,
      mode: F.mode || 'lang', turn: F.turn || 0, wall: F.wall ? F.wall.hp : null, foes: F.foes ? F.foes.map(g => ({ cls: g.cls, hp: g.hp, n: aliveN(g), str: g.str })) : null,
      seed: F.seed, ka: F.ka, ke: F.ke, combo: F.combo || 0, sq: F.sq.slice(), str: F.t.str, terrain: terr(F.t).id, trupp: Object.assign({}, F.trupp || {}), log: F.log.slice() } : null),
    screen: () => scr, last: () => lastEnd, stab: w => { const it = items(U.units.map(u => u.id)).find(x => (x.k === 'n' ? x.n.w : x.v.inf) === w); return it ? stab(it) : 0; },
    // the strike of a right answer with this word: squad = n × the unit (or opt.sq), accuracy opt.acc (1), Kombo opt.combo (0), target str opt.vs (puppe), roll opt.r (0.5)
    dmgFor: (unitId, w, n, opt) => { opt = opt || {}; const u = unit(unitId), it = u && items([unitId]).find(x => (x.k === 'n' ? x.n.w : x.v.inf) === w); if (!it) return 0;
      const sq = opt.sq || Array(n || 1).fill(unitId); return dmg(u, it, sq, opt.acc, opt.combo, opt.vs != null ? opt.vs : U.targets[0].str, opt.r, opt.eq); },
    canFight, calc: { civ: (a, d, r) => civ(a, d, r), roll, eq: () => eqFx(), seedOf: id => seedOf(target(id) || { id }), stabSq: sq => stabSq(sq), defStr: (s, tid, c) => defStr(s, target(tid), c), trupp: sq => truppOf(sq), mut: sq => mutOf(sq) },
    ruf: id => ruf(id), level: id => level(id), reasons, loadCards, fx: () => Object.assign({}, FXN, AR.st, { raf: !!AR.raf, combo: AR.combo }), objects: () => objs, visible: () => !!(objs && objs.house && objs.house.scene),
    state: () => load(), tap,
    _reset() { stop(); try { localStorage.removeItem(LK); } catch (e) {} STAB = {}; },
    _round(ms) { if (F) F.round = ms; },                                // checks: a short round to test «time is up»
    _hp(n) { if (F) { F.hp = F.hpMax = n; } },                          // checks: a long fight to sample many tasks
    _rufAge(days) { const v = load(); Object.keys(v.ruf).forEach(k => v.ruf[k].forEach(m => { m.t -= days * 86400000; })); save(v); }
  };
  (function hook() {
    const ui = document.getElementById('ui'), g = window.game;
    if (!ui || !g || !g.scene || !g.scene.scenes || !g.scene.scenes.length) return setTimeout(hook, 80);
    ui.appendChild(box); ui.insertBefore(back, ui.firstChild);           // the backdrop lies under every HUD element, over the game canvas
    const y = g.scene.getScene('Yard');
    if (y) {
      y.events.on('create', () => { close(); ready.then(() => { if (y.sys.isActive()) setup(y); }); });
      y.events.on('shutdown', () => { close(); objs = null; });
      if (y.sys.isActive() && y.textures.exists('town_bg')) ready.then(() => setup(y));   // Yard already running (late script)
    }
  })();
})();
