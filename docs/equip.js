// equip.js — die Ausrüstung (помощник Equip, 25.11; tasks\EPOCH_WAR.md §6 «16:44 ЭКИПИРОВКА»). Данные: assets_v3/world/equip.json.
// Слово автора: «должна выпадать из сундука или как награда за прохождение урока, и она должна отображаться».
// Источники: сундук (loot.js roll -> Equip.chestRoll, шанс по редкости сундука; сундук и так 1 раз на id и ≤ caps_count.chest в день);
//   ПЕРВЫЙ проход урока (приложение: сообщение {ds:'progress'}; мир: Room/Ort endCard с монетами) — Rewards.once('eq:lesson:…') + свой водяной знак;
//   «Только игра» (ds_mode=game): новая Stufe (1 раз на ступень), победа в бою (combat.js victory -> Equip.onFight) и задание (Quests.onDone)
//   с шансом из equip.json game.* и дневным капом Rewards.take('equipdrop') (caps_count.equipdrop).
//   Дубль -> монеты rar.dup через Rewards.coins(…, 'equip') (caps_day.equip) — бесконечного фарма нет (ANTIFARM.md).
// Вид: кукла во вкладке Rucksack «Ausrüstung» (skills.js), слои на спрайте Max — лист hero_walk пересобирается (canvas) из листа ступени
//   hero_walk_<kid|teen|adult> + пиксель-арт вещей (3 px, свой код, якоря кадра ищутся по цветам листа: волосы/лицо/рубашка/руки),
//   во всех 4 направлениях и во всех сценах, где ходит Max (двор, дом, места, Keller, Welt, бой combat.js). Цена в кадре — 0: перерисовка только при смене вещи/ступени.
// API: window.Equip = { on, ready, all(), items(), worn(), wear(id), take(id|slot), fx(k), item(id), icon(id), grant(id, src), drop(src), stage(),
//   chestRoll(rar, tier), onFight(sc) -> html, render(el), refresh() }; событие window 'ds:equip' {t:'get'|'dup'|'wear'|'take', id, slot, src, coins}.
//   fx(k): доля (0.05 = +5 %), сумма надетого, кап fx_cap (0.15). Ключи: garden, fish, restore (через Skills.fx: garden.speed, fish.wait, restore.speed),
//   dungeon = «Max im Kampf» (combat.js: урон Max в любом его бою — Keller, Welt, Arena; ключ прежний ради API, подпись по Д5 CHECK_equip_2511), kampf (kampf.js Epoch-4 читает сам).
//   Д2: награда за урок/мир/Stufe/бой/задание (drop) берёт вещь, которой ещё нет; дубль -> монеты только когда собран весь набор эпохи. Сундук — как раньше (любая вещь).
// Выключатель: ?equip=0 в адресе игры или приложения-родителя (как markt.js) — Equip.on=false, всё возвращает пусто/0, ничего не рисуется.
// «Weniger Animation» (AnimFX.less) — окно выпадения без анимации. EN: строки интерфейса здесь же (T(ru, en)), имена вещей — поле en в equip.json.
// Хранение: localStorage ds_proto.equip = {own:{id:n}, worn:{slot:id}, les:{chN:done}, base:1, stufe:N, log:[…]}.
(function () {
  const RX0 = /[?&]equip=0(?:&|#|$)/;
  const ON = (() => { try { if (RX0.test(location.search)) return false; } catch (e) {} try { if (window.parent !== window && RX0.test(window.parent.location.search)) return false; } catch (e) {} return true; })();
  if (!ON) { window.Equip = { on: false, ready: Promise.resolve(null), all: () => [], items: () => [], worn: () => ({}), wear: () => false, take: () => false, fx: () => 0, item: () => null, icon: () => '', grant: () => null, drop: () => null, stage: () => 'A1', chestRoll: () => null, onFight: () => '', render: () => {}, refresh: () => {} }; return; }

  const KEY = 'ds_proto.equip', SLOTS = ['kopf', 'koerper', 'waffe', 'schild', 'schmuck'], STAGES = ['A1', 'A2', 'B1'], RARS = ['h', 's', 'ss', 'l'];
  const ART = { der: '#3a7be0', die: '#e24848', das: '#2f9a4f' }, OUT = '#110f25';
  const EN = () => !!(window.DS_I18N && DS_I18N.lang === 'en');
  const T = (ru, en) => (EN() ? en : ru);
  try { if (window.DS_EN) Object.assign(DS_EN.x = DS_EN.x || {}, { 'снаряжение': 'gear' }); } catch (e) {}   // подпись вкладки в skills.js (i18n.js читает тот же объект)
  let J = null, BY = {};
  const ready = fetch('assets_v3/world/equip.json').then(r => r.json()).then(j => { J = j; BY = {}; (j.items || []).forEach(it => { BY[it.id] = it; }); afterLoad(); return j; }).catch(e => { console.warn('Equip json', e); return null; });

  const ld = () => { let v = null; try { v = JSON.parse(localStorage.getItem(KEY)); } catch (e) {} v = v && typeof v === 'object' ? v : {}; v.own = v.own || {}; v.worn = v.worn || {}; v.les = v.les || {}; v.log = v.log || []; return v; };
  const sv = v => { if (v.log.length > 30) v.log.splice(0, v.log.length - 30); try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} };
  const fire = d => { try { dispatchEvent(new CustomEvent('ds:equip', { detail: d })); } catch (e) {} };
  const mode = () => (window.DSMode ? DSMode.mode() : 'both');
  const less = () => !!(window.AnimFX && AnimFX.less && AnimFX.less());
  function stage() { try { if (window.Eco && Eco.level) { const s = Eco.level(); if (STAGES.includes(s)) return s; } } catch (e) {} const a = typeof window.maxAge === 'function' ? window.maxAge() : 'kid'; return a === 'adult' ? 'B1' : a === 'teen' ? 'A2' : 'A1'; }
  const item = id => BY[id] || null;
  const R = k => (J && J.rar && J.rar[k]) || { de: k, ru: k, en: k, bonus: 3, dup: 2, col: '#7d6b52', mark: '●' };
  const slotOf = id => SLOTS.find(s => s === id) || null;
  const val = it => (it && typeof it.v === 'number' ? it.v : R(it && it.rar).bonus) / 100;
  // ---------- API: owned, worn, fx
  function all() { return J ? J.items.slice() : []; }
  function items() { const v = ld(); return Object.keys(v.own).filter(id => BY[id] && v.own[id] > 0).map(id => Object.assign({ n: v.own[id], on: v.worn[BY[id].slot] === id }, BY[id])); }
  function worn() { const v = ld(), o = {}; SLOTS.forEach(s => { const id = v.worn[s]; if (id && BY[id] && v.own[id]) o[s] = BY[id]; }); return o; }
  function fx(k) { if (!J) return 0; const w = worn(); let s = 0; Object.values(w).forEach(it => { if (it.fx === k) s += val(it); }); return Math.min(+J.fx_cap || 0.15, Math.round(s * 1000) / 1000); }
  function wear(id) {
    const it = BY[id], v = ld(); if (!it || !v.own[id]) return false;
    v.worn[it.slot] = id; sv(v); refresh(); fire({ t: 'wear', id, slot: it.slot }); return true;
  }
  function take(x) {
    const v = ld(), s = slotOf(x) || (BY[x] && BY[x].slot); if (!s || !v.worn[s] || (BY[x] && v.worn[s] !== x)) return false;
    const id = v.worn[s]; delete v.worn[s]; sv(v); refresh(); fire({ t: 'take', id, slot: s }); return true;
  }
  // ---------- выдача (один путь для всех источников)
  let FORCE = null, CHANCE = null;                                   // только для проверок: Equip._test.force(id|rar), chance(p)
  const pool = (rar, st) => { const si = STAGES.indexOf(st || stage()); return all().filter(it => it.rar === rar && STAGES.indexOf(it.epoch) <= si); };
  function pickItem(rar, st, fresh) {
    if (FORCE && BY[FORCE]) { const id = FORCE; FORCE = null; return BY[id]; }
    if (FORCE && RARS.includes(FORCE)) { rar = FORCE; FORCE = null; }
    const v = ld(), si = STAGES.indexOf(st || stage());
    if (fresh) {                                                     // Д2 (CHECK_equip_2511): награда за урок/Stufe/бой/задание — вещь, которой ещё нет;
      const r0 = RARS.indexOf(rar), order = [r0, r0 - 1, r0 + 1, r0 - 2, r0 + 2, r0 - 3, r0 + 3];   // ближе к выпавшей редкости: сначала ниже, потом выше
      for (const r of order) { if (r < 0 || r > 3) continue; const P = pool(RARS[r], st).filter(it => !v.own[it.id]); if (!P.length) continue;
        const w = P.map(it => (STAGES.indexOf(it.epoch) === si ? 3 : 1)); let x = Math.random() * w.reduce((a, b) => a + b, 0);
        for (let i = 0; i < P.length; i++) { x -= w[i]; if (x < 0) return P[i]; } return P[P.length - 1]; }
    }                                                                // весь набор эпохи собран — дальше как сундук (дубль -> монеты по капу)
    for (let r = RARS.indexOf(rar); r >= 0; r--) {                   // в эпохе нет вещи этой редкости -> ступенью ниже
      const P = pool(RARS[r], st); if (!P.length) continue;
      const w = P.map(it => (STAGES.indexOf(it.epoch) === si ? 3 : 1) * (v.own[it.id] ? 1 : 3));   // своя эпоха и новые вещи — чаще (меньше дублей)
      let x = Math.random() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < P.length; i++) { x -= w[i]; if (x < 0) return P[i]; } return P[P.length - 1];
    }
    return null;
  }
  function rollRar(table) { const T0 = table || (J && J.lesson_table) || [60, 28, 10, 2]; let x = Math.random() * T0.reduce((a, b) => a + b, 0); for (let i = 0; i < 4; i++) { x -= T0[i]; if (x < 0) return RARS[i]; } return 'h'; }
  function grant(id, src) {
    const it = BY[id]; if (!it) return null;
    const v = ld(), dup = (v.own[id] || 0) > 0; let coins = 0, auto = false;
    if (dup) coins = window.Rewards ? Rewards.coins(R(it.rar).dup, 'Ausrüstung doppelt', 'equip') : 0;   // дубль = монеты по капу caps_day.equip
    else { v.own[id] = 1; if (!v.worn[it.slot]) { v.worn[it.slot] = id; auto = true; } }   // пустой слот — сразу надеть (вещь видна)
    v.log.push([Date.now(), id, src || '', dup ? 1 : 0, coins]); sv(v);
    flyTex(id); if (auto) refresh();
    fire({ t: dup ? 'dup' : 'get', id, slot: it.slot, src: src || '', coins });
    return { item: it, id, dup, coins, auto, src: src || '' };
  }
  function drop(src, table) { const it = pickItem(rollRar(table), null, true); return it ? grant(it.id, src) : null; }   // не сундук: сначала новое (Д2)
  function chestRoll(rar, tier) {                                    // loot.js roll(): вещь в сундуке? (шанс по редкости сундука)
    if (!J) return null; const C = J.chest_chance || {};
    let p = (+C[rar] || 0) + (tier === 'boss' ? +C.boss_plus || 0 : 0); if (CHANCE != null) p = CHANCE; if (FORCE) p = 1;
    if (Math.random() >= p) return null;
    const it = pickItem(rar); if (!it) return null; flyTex(it.id); return it.id;
  }
  // ---------- урок: первый проход (приложение — сообщение progress; мир — endCard Room/Ort)
  const appCh = () => { try { const c = JSON.parse(localStorage.getItem('ds_proto.app')).chapters; return Array.isArray(c) ? c : []; } catch (e) { return []; } };
  const curStufe = () => { try { return typeof state !== 'undefined' && state ? Math.max(1, +(state.level || state.lvl) || 1) : 1; } catch (e) { return 1; } };
  function baseline() {                                              // уже пройденные до Ausrüstung уроки/ступени — без выдачи задним числом (одна вещь «Willkommen»)
    const v = ld(); if (v.base) return false;
    v.base = Date.now(); let n = 0; appCh().forEach(c => { v.les[c.n] = Math.max(+v.les[c.n] || 0, +c.done || 0); n += +c.done || 0; }); v.stufe = curStufe(); sv(v);
    return n > 0 || v.stufe > 1;
  }
  function lessonCheck(ch) {
    if (!J) return void ready.then(() => lessonCheck(ch));
    baseline(); const got = [];
    ch.forEach(c => {
      const n = +c.n, d = +c.done || 0, p = +ld().les[n] || 0; if (!n || d <= p) return;
      for (let k = p + 1; k <= d; k++) {
        if (window.Rewards && !Rewards.once('eq:lesson:ch' + n + '_L' + k)) continue;   // один раз на урок навсегда
        const g = drop('lesson'); if (g) { g.why = { n, k }; got.push(g); }
      }
      const w = ld(); w.les[n] = Math.max(+w.les[n] || 0, d); sv(w);   // водяной знак: сброс главы и повтор не платят снова
    });
    if (got.length) showDrop(got, got.length === 1 ? { de: 'Lektion ' + got[0].why.k + ' · Kapitel ' + got[0].why.n, ru: T('за первый проход урока ' + got[0].why.k + ' (глава ' + got[0].why.n + ')', 'for passing lesson ' + got[0].why.k + ' (chapter ' + got[0].why.n + ') the first time') }
      : { de: got.length + ' neue Lektionen', ru: T('за первый проход уроков: ' + got.length, 'for passing ' + got.length + ' lessons the first time') });
  }
  addEventListener('message', e => {                                 // where.js уже записал ds_proto.app (его слушатель раньше) — сверяем по главам
    if (e.origin !== location.origin || !e.data || e.data.ds !== 'progress' || !Array.isArray(e.data.chapters)) return;
    const ch = e.data.chapters.map(c => ({ n: +c.n, done: +c.done || 0 })); setTimeout(() => lessonCheck(ch), 0);
  });
  function wrapEnd() {                                               // урок в мире (Room/Ort): первый раз (монеты > 0) -> вещь, иконка в карточке «Geschafft!»
    if (typeof window.endCard !== 'function' || window.endCard.__eq) return;
    const o = window.endCard;
    window.endCard = function (sc, opt) {
      const r = o.apply(this, arguments);
      try {
        if (J && opt && opt.coins > 0) {
          const key = 'eq:lesson:world:' + (typeof window.paidKey === 'function' ? window.paidKey(sc) : (sc && sc.scene && sc.scene.key));
          if (!window.Rewards || Rewards.once(key)) { const g = drop('world'); const box = document.getElementById('reward');
            if (g && box && box.lastElementChild) { const d = document.createElement('div'); d.className = 'eqRw' + (less() ? '' : ' eqPop'); d.innerHTML = rowHTML(g, true); box.insertBefore(d, box.lastElementChild); } }
        }
      } catch (e) { console.warn('Equip endCard', e); }
      return r;
    };
    Object.assign(window.endCard, o); window.endCard.__eq = 1;        // ERRORS_catalog №85: метки прежних обёрток сохраняются
  }
  // ---------- «Только игра»: Stufe, бои, задания (кап caps_count.equipdrop в день)
  function gameDrop(src, p) {
    if (mode() !== 'game' || !J) return null;
    if (!FORCE && Math.random() >= (CHANCE != null ? CHANCE : p)) return null;
    if (window.Rewards && !Rewards.take('equipdrop')) return null;
    return drop(src);
  }
  function onFight() { const g = gameDrop('fight', (J && J.game && J.game.fight_chance) || 0.25); return g ? `<div class="cb-eq eqRw${less() ? '' : ' eqPop'}">${rowHTML(g, true)}</div>` : ''; }
  function stufeTick() {
    if (!J) return; const lv = curStufe(), v = ld(); if (v.stufe == null) { v.stufe = lv; sv(v); return; }
    if (lv <= v.stufe) return; const from = v.stufe; v.stufe = lv; sv(v);
    if (mode() !== 'game') return;                                    // ступени из режимов с уроками не копятся задним числом
    const got = []; for (let L = from + 1; L <= lv; L++) { if (window.Rewards && !Rewards.once('eq:stufe:' + L)) continue; const g = drop('stufe'); if (g) got.push(g); }
    if (got.length) showDrop(got, { de: 'Stufe ' + lv + '!', ru: T('новая Stufe героя', 'a new hero Stufe') });
  }
  function hookQuests() {
    if (!window.Quests || !Quests.onDone || hookQuests.done) return; hookQuests.done = 1;
    Quests.onDone(q => { const g = gameDrop('quest', (J && J.game && J.game.quest_chance) || 0.35); if (g) setTimeout(() => showDrop([g], { de: 'Aufgabe erledigt', ru: T('за задание', 'for a task') }), 900); });
  }
  // ---------- пиксель-арт: лист 96x96 на кадр, пиксель арта = 3 px (32x32 клетки). Классы клеток по цветам листа Max (craftpix + лицо):
  // T пусто, O контур/глаза, S рубашка (голубая), K кожа, H волосы (только выше рубашки), L прочее (штаны, ворот, хохолок).
  const U = 3, NC = 32, N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  function classify(r, g, b, a) {
    if (a < 128) return 'T';
    if (r + g + b < 140) return 'O';
    if (b > r + 25 && b > 150) return 'S';
    if (r > 230 && g > 120 && g < 185 && b < 130) return 'K';
    if (r > 100 && r < 215 && g < 105 && b < 85 && r > g + 40) return 'H';
    return 'L';
  }
  function shade(h, d) { return '#' + [1, 3, 5].map(i => Math.max(0, Math.min(255, parseInt(h.slice(i, i + 2), 16) + d)).toString(16).padStart(2, '0')).join(''); }
  function anchors(C, dir) {                                         // якоря кадра: голова (волосы, лицо), рубашка, кисти рук
    let st = -1; for (let y = 0; y < NC && st < 0; y++) for (let x = 0; x < NC; x++) if (C(x, y) === 'S') { st = y; break; }
    if (st < 0) return null;
    const A = { dir, st, hx0: 99, hx1: -1, hy0: 99, hy1: -1, fx0: 99, fx1: -1, fy0: null, sx0: 99, sx1: -1, sy0: 99, sy1: -1, bot: 0 };
    for (let y = 0; y < NC; y++) for (let x = 0; x < NC; x++) {
      const c = C(x, y); if (c === 'T') continue; A.bot = Math.max(A.bot, y);
      if (y < st && c === 'H') { A.hx0 = Math.min(A.hx0, x); A.hx1 = Math.max(A.hx1, x); A.hy0 = Math.min(A.hy0, y); A.hy1 = Math.max(A.hy1, y); }
      if (y < st - 1 && c === 'K' && dir !== 3) { A.fx0 = Math.min(A.fx0, x); A.fx1 = Math.max(A.fx1, x); A.fy0 = A.fy0 == null ? y : Math.min(A.fy0, y); }
      if (c === 'S') { A.sx0 = Math.min(A.sx0, x); A.sx1 = Math.max(A.sx1, x); A.sy0 = Math.min(A.sy0, y); A.sy1 = Math.max(A.sy1, y); }
    }
    if (A.hx1 < 0) { for (let y = 0; y < st - 1; y++) for (let x = 0; x < NC; x++) if (C(x, y) !== 'T') { A.hx0 = Math.min(A.hx0, x); A.hx1 = Math.max(A.hx1, x); A.hy0 = Math.min(A.hy0, y); A.hy1 = Math.max(A.hy1, y); } }
    if (A.hx1 < 0) return null;
    A.cx = (A.sx0 + A.sx1) / 2;
    const hL = [], hR = [];
    for (let y = st + 3; y < NC; y++) for (let x = 0; x < NC; x++) if (C(x, y) === 'K') (x < A.cx ? hL : x > A.cx ? hR : []).push([x, y]);   // кисти ниже плеч (шея — не кисть)
    const avg = L => L.length ? { x: Math.round(L.reduce((s, p) => s + p[0], 0) / L.length), y: Math.round(L.reduce((s, p) => s + p[1], 0) / L.length), x0: Math.min(...L.map(p => p[0])), x1: Math.max(...L.map(p => p[0])) } : null;
    A.hL = avg(hL); A.hR = avg(hR);
    return A;
  }
  function outline(P, cells, behind) {                              // контур вещи: не на коже (кисть держит рукоять), не поверх уже нарисованной вещи
    const S = new Set(cells.map(c => c[0] + ',' + c[1]));
    cells.forEach(([x, y]) => N4.forEach(([dx, dy]) => { const X = x + dx, Y = y + dy; if (S.has(X + ',' + Y)) return; const k = P.cls(X, Y); if (k === 'K' || k === 'X' || (behind && k !== 'T')) return; P.set(X, Y, OUT); }));
  }
  function shape(P, cells, behind) { const put = cells.filter(([x, y]) => !behind || P.cls(x, y) === 'T'); put.forEach(([x, y, c]) => P.set(x, y, c)); outline(P, put, behind); }
  // голова: Mütze, Kapuze, Helm (Nase/Flügel), Hut (Feder/breit), Ritterhelm, Stirnreif, Krone
  function drawHelm(P, A, L) {
    const c = L.c, a = L.a || shade(c, -50), hl = shade(c, 45), sd = shade(c, -35), t = L.t, face = A.fy0 != null, cx = Math.round((A.hx0 + A.hx1) / 2);
    const fcx = face ? Math.floor((A.fx0 + A.fx1) / 2) : cx, back = A.dir === 1 ? 1 : A.dir === 2 ? -1 : 1;
    if (t === 'glasses') {                                           // die Brille: оправа по строке глаз (глаза остаются), блик над глазом; со спины не видно
      if (!face) return; const ey = A.fy0 + 1;
      for (let x = A.fx0; x <= A.fx1; x++) { const k = P.cls(x, ey); if (k === 'K') P.set(x, ey, c); else if (k === 'O' && P.cls(x, ey - 1) === 'K') P.set(x, ey - 1, a); }
      return;
    }
    if (t === 'headlamp') {                                          // die Lampe на лбу: ремешок по волосам над лбом + фонарик спереди/сбоку
      const y = face ? A.fy0 - 1 : A.hy0 + 2, B = []; for (let x = A.hx0; x <= A.hx1; x++) if (P.cls(x, y) === 'H') B.push(x);
      B.forEach(x => P.set(x, y, c)); if (!B.length || A.dir === 3) return;
      const lx = A.dir === 0 ? fcx : A.dir === 1 ? Math.min(...B) : Math.max(...B); shape(P, A.dir === 0 ? [[lx, y, a], [lx + 1, y, a], [lx, y - 1, '#fff7c0']] : [[lx, y, a], [lx, y - 1, '#fff7c0']]); return;
    }
    for (let y = 0; y < A.hy0; y++) for (let x = A.hx0 - 3; x <= A.hx1 + 3; x++) if (P.cls(x, y) !== 'T') P.clear(x, y);   // хохолок Max уходит под шапку
    const inFace = (x, y) => face && y >= A.fy0 && x >= A.fx0 && x <= A.fx1;
    if (t === 'circlet') { const y = face ? A.fy0 - 1 : A.hy0 + 2, B = []; for (let x = A.hx0; x <= A.hx1; x++) if (P.cls(x, y) === 'H') B.push([x, y, c]); B.forEach(([x, y, k]) => P.set(x, y, k)); if (A.dir === 0) P.set(fcx, y, a); return; }
    if (t === 'crown') {
      const B = []; for (let x = A.hx0; x <= A.hx1; x++) { const k = P.cls(x, A.hy0); if (k === 'H' || k === 'O') B.push([x, A.hy0, c]); }
      [[A.hx0 + 1, -1], [cx, -1], [cx, -2], [A.hx1 - 1, -1]].forEach(([x, d]) => B.push([x, A.hy0 + d, c]));
      if (A.dir !== 3) B.push([cx, A.hy0, a]); shape(P, B); return;
    }
    const bot = t === 'knight' ? A.st - 2 : t === 'hood' ? A.st - 1 : face ? A.fy0 : A.hy0 + Math.ceil((A.hy1 - A.hy0) * 0.6);
    const F = [];
    for (let y = A.hy0; y <= bot; y++) for (let x = A.hx0 - 1; x <= A.hx1 + 1; x++) {
      const k = P.cls(x, y); if (k === 'T') continue;
      if (t !== 'knight' && inFace(x, y) && !(y === A.fy0 && t !== 'hood')) continue;   // лицо открыто; лоб — под ободом
      if (t !== 'knight' && k === 'K' && !inFace(x, y) && (y >= A.st - 1 || t !== 'hood')) continue;   // шея (капюшон сзади закрывает затылок)
      F.push([x, y]);
    }
    const inF = new Set(F.map(p => p[0] + ',' + p[1]));
    F.forEach(([x, y]) => {
      let col = c;
      if (t === 'knight' && face && y === A.fy0 + 1 && inFace(x, y)) col = '#1c1a2a';   // смотровая щель
      else if (y === bot && t !== 'hood' && t !== 'knight') col = a;   // обод
      else if (y === A.hy0 && x <= A.hx0 + 1) col = hl;               // блик
      else if (!inF.has((x + 1) + ',' + y) || (t === 'hood' && face && N4.some(([dx, dy]) => inFace(x + dx, y + dy)))) col = sd;
      P.set(x, y, col);
    });
    outline(P, F);
    const ext = [];
    if (t === 'cap') { ext.push([cx, A.hy0 - 2, a], [cx, A.hy0 - 1, a]); }
    if (t === 'helm' && L.nose && A.dir === 0 && face) ext.push([fcx, bot + 1, a]);
    if (t === 'helm' && L.wing) { const y = A.hy0 + 1, W = (x0, s) => [[x0, y, '#f4f4f4'], [x0 + s, y - 1, '#f4f4f4'], [x0, y - 1, '#ffffff'], [x0 + s, y - 2, '#e0e4ea']];
      if (A.dir === 0 || A.dir === 3) ext.push(...W(A.hx0 - 2, -1), ...W(A.hx1 + 2, 1)); else ext.push(...W(back > 0 ? A.hx1 + 2 : A.hx0 - 2, back)); }
    if (t === 'hat') { const w = L.wide ? 3 : 2; for (let x = A.hx0 - w; x <= A.hx1 + w; x++) ext.push([x, bot, x <= A.hx0 - w + 1 ? shade(c, 20) : c]); for (let x = A.hx0; x <= A.hx1; x++) ext.push([x, bot - 1, a]);
      if (L.feather) { const s = A.dir === 0 || A.dir === 3 ? 1 : back, x0 = s > 0 ? A.hx1 : A.hx0; ext.push([x0 + s, bot - 2, a], [x0 + 2 * s, bot - 3, a], [x0 + 2 * s, bot - 4, shade(a, -30)], [x0 + 3 * s, bot - 5, a]); } }
    if (ext.length) shape(P, ext);
  }
  // тело: Wams, Weste, Leder, Kettenhemd, Panzer/Platten (+Schulter), Mantel (плащ за спиной)
  function drawBody(P, A, L) {
    const c = L.c, a = L.a || shade(c, -50), hl = shade(c, 40), sd = shade(c, -35), t = L.t, dir = A.dir, mid = A.cx, half = (A.sx1 - A.sx0) / 2 - 2;
    const core = x => Math.abs(x - mid) <= half, mx = Math.round(mid);
    if (t === 'backpack') {                                          // der Rucksack: спереди лямки, сзади ранец, сбоку — за спиной
      if (dir === 0) { for (let y = A.sy0; y <= A.sy0 + 3; y++) [Math.ceil(mid - half) + 1, Math.floor(mid + half) - 1].forEach(x => { if (P.base(x, y) === 'S') P.set(x, y, a); }); return; }
      const pk = []; if (dir === 3) { for (let y = A.sy0 + 1; y <= A.sy0 + 6; y++) for (let x = mx - 2; x <= mx + 1; x++) pk.push([x, y, y === A.sy0 + 1 ? a : (y === A.sy0 + 4 && x > mx - 2 && x < mx + 1) ? a : x === mx - 2 ? shade(c, 25) : c]); shape(P, pk); return; }
      const xs = dir === 1 ? [A.sx1 + 1, A.sx1 + 2] : [A.sx0 - 1, A.sx0 - 2]; for (let y = A.sy0 + 1; y <= A.sy0 + 5; y++) xs.forEach(x => pk.push([x, y, y === A.sy0 + 1 ? a : c])); shape(P, pk, true); return;
    }
    for (let y = 0; y < NC; y++) for (let x = 0; x < NC; x++) {
      if (P.base(x, y) !== 'S') continue;
      const light = P.lum(x, y) >= 440; let col = light ? c : sd;
      if (t === 'vest' && (!core(x) || (dir === 0 && Math.abs(x - mid) < 1))) continue;   // жилет: без рукавов, спереди рубашка видна посередине
      if (t === 'chain' && (x + y) % 2) col = light ? shade(c, -22) : shade(sd, -14);
      if (t === 'plate' && light && core(x) && (x === Math.ceil(mid - half) || y === A.sy0)) col = hl;
      if ((t === 'leather' || t === 'plate' || t === 'tunic') && y === A.sy1 && core(x)) col = a;   // пояс
      if (t === 'jacket' && dir === 0 && x === mx && y > A.sy0) col = a;   // die Jacke: молния посередине
      P.set(x, y, col);
    }
    if (t === 'leather' && (dir === 0 || dir === 3)) for (let y = A.sy0 + 1, x = Math.ceil(mid - half); y < A.sy1; y++, x++) if (P.base(x, y) === 'S' && core(x)) P.set(x, y, a);   // ремень наискось
    if (t === 'plate' && L.pauldron) {
      const sh = []; if (dir === 0 || dir === 3) [[A.sx0, 1], [A.sx1, -1]].forEach(([x0, s]) => sh.push([x0, A.sy0, c], [x0 + s, A.sy0, hl], [x0, A.sy0 + 1, sd], [x0 - s, A.sy0 + 1, sd]));
      else { const x0 = Math.round(mid); sh.push([x0, A.sy0, hl], [x0 + 1, A.sy0, c], [x0, A.sy0 + 1, c], [x0 + 1, A.sy0 + 1, sd]); }
      shape(P, sh);
    }
    if (t === 'cloak') {
      if (dir !== 3) P.set(Math.round(mid), A.sy0, a);                // застёжка
      const cape = [];
      if (dir === 3) { for (let y = A.sy0; y <= A.bot - 2; y++) for (let x = A.sx0 + 1; x <= A.sx1 - 1; x++) if (P.cls(x, y) !== 'T') cape.push([x, y, x <= A.sx0 + 1 || x >= A.sx1 - 1 ? sd : y === A.sy0 ? a : c]); cape.forEach(([x, y, k]) => P.set(x, y, k)); }
      else { const xs = dir === 0 ? [A.sx0 - 1, A.sx1 + 1] : dir === 1 ? [A.sx1 + 1, A.sx1 + 2] : [A.sx0 - 1, A.sx0 - 2];
        for (let y = A.sy0 + 1; y <= A.bot - 2; y++) xs.forEach(x => cape.push([x, y, sd])); shape(P, cape, true); }
    }
  }
  // кисти: оружие и щит; украшения
  function weaponCells(L, h, o) {
    const t = L.t, c = L.c, a = L.a || shade(c, -50), x = o < 0 ? h.x0 - 1 : h.x1 + 1, y = h.y, out = [], grip = '#6e4422';
    const col = (y0, y1, k) => { for (let yy = Math.min(y0, y1); yy <= Math.max(y0, y1); yy++) out.push([x, yy, k]); };
    if (t === 'stick') { col(y + 1, y - 7, c); out.push([x, y - 7, shade(c, 30)], [x, y - 3, a]); }
    else if (t === 'sword') { const len = L.len || 5; out.push([x, y + 1, a], [x, y, grip], [x - 1, y - 1, a], [x, y - 1, a], [x + 1, y - 1, a]); col(y - 2, y - 1 - len, c); out.push([x, y - 1 - len, shade(c, 25)]); }
    else if (t === 'axe') { col(y + 1, y - 7, c); for (let yy = y - 7; yy <= y - 4; yy++) { out.push([x + o, yy, a]); if (yy > y - 7 && yy < y - 4) out.push([x + 2 * o, yy, shade(a, 30)]); } }
    else if (t === 'spear') { col(y + 3, y - 9, c); out.push([x, y - 10, a], [x, y - 11, shade(a, 25)], [x - 1, y - 10, a], [x + 1, y - 10, a]); }
    else if (t === 'mace') { col(y + 1, y - 4, c); for (let yy = y - 7; yy <= y - 5; yy++) for (let xx = x - 1; xx <= x + 1; xx++) out.push([xx, yy, a]); out.push([x - 1, y - 7, shade(a, 35)], [x, y - 8, a], [x - 2, y - 6, a], [x + 2, y - 6, a]); }
    else if (t === 'pencil') { out.push([x, y + 1, a]); col(y, y - 6, c); out.push([x, y - 2, shade(c, -40)], [x, y - 7, '#e8c8a0'], [x, y - 8, '#3a3a4a']); }   // der Bleistift: ластик, грифель
    else if (t === 'spoon') { col(y + 1, y - 4, c); out.push([x - 1, y - 5, c], [x, y - 5, shade(c, -25)], [x + 1, y - 5, c], [x - 1, y - 6, c], [x, y - 6, shade(c, -25)], [x + 1, y - 6, c], [x, y - 7, c], [x - 1, y - 6, shade(c, 40)]); }
    else if (t === 'fork') { col(y + 1, y - 4, c); [-1, 0, 1].forEach(d => out.push([x + d, y - 5, c])); [-1, 1].forEach(d => out.push([x + d, y - 6, c], [x + d, y - 7, shade(c, 30)])); out.push([x, y - 6, c], [x, y - 7, shade(c, 30)]); }
    else if (t === 'staff') { col(y + 3, y - 8, c); out.push([x, y - 9, a], [x, y - 11, a], [x - 1, y - 10, a], [x + 1, y - 10, a], [x, y - 10, shade(a, 60)]); }
    return out;
  }
  function shieldCells(L, sx, sy) {
    const t = L.t, c = L.c, a = L.a || shade(c, -50), sd = shade(c, -30), hl = shade(c, 40), out = [];
    if (t === 'plank') { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 1; dx++) out.push([sx + dx, sy + dy, dx === 0 ? sd : dy === -2 ? hl : c]); if (L.rivet) [[-2, -2], [1, -2], [-2, 2], [1, 2]].forEach(([dx, dy]) => out.push([sx + dx, sy + dy, a])); else out.push([sx - 1, sy, a], [sx, sy, a]); }
    else if (t === 'round') { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const d = dx * dx + dy * dy; if (d > 6) continue; out.push([sx + dx, sy + dy, d >= 4 ? sd : c]); }
      out.push([sx, sy, a]); if (L.mirror) out.push([sx - 1, sy - 1, '#ffffff'], [sx, sy - 2, '#ffffff'], [sx - 2, sy, hl]); }
    else if (t === 'kite') { const R = { '-3': [-2, 2], '-2': [-2, 2], '-1': [-2, 2], '0': [-2, 2], '1': [-1, 1], '2': [0, 0] };
      Object.keys(R).forEach(k => { const dy = +k; for (let dx = R[k][0]; dx <= R[k][1]; dx++) out.push([sx + dx, sy + dy, dy === -3 ? hl : c]); });
      const E = L.emblem === 'drache' ? [[-1, -2], [1, -2], [0, -1], [-1, 0], [0, 0], [1, -1]] : [[0, -2], [0, -1], [0, 0], [-1, -1], [1, -1]]; E.forEach(([dx, dy]) => out.push([sx + dx, sy + dy, a])); }
    else if (t === 'book') { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 1; dx++) out.push([sx + dx, sy + dy, dx === -2 ? a : dy === -2 ? hl : c]); out.push([sx, sy - 1, '#f4f1e8'], [sx - 1, sy - 1, '#f4f1e8'], [sx, sy + 2, '#f4f1e8']); }   // das Heft / das Buch: корешок, наклейка
    else if (t === 'board') { for (let dy = -3; dy <= 2; dy++) for (let dx = -2; dx <= 1; dx++) out.push([sx + dx, sy + dy, dx === -2 || dx === 1 || dy === -3 || dy === 2 ? a : c]); out.push([sx - 1, sy - 1, '#f4f4f4'], [sx, sy - 1, '#f4f4f4'], [sx - 1, sy + 1, '#d8e8d8']); }   // die Tafel: рама, мел
    else if (t === 'tower') { for (let dy = -3; dy <= 3; dy++) for (let dx = -2; dx <= 1; dx++) out.push([sx + dx, sy + dy, dy === 0 ? a : dx === -2 ? hl : c]); [[-2, -3], [1, -3], [-2, 3], [1, 3]].forEach(([dx, dy]) => out.push([sx + dx, sy + dy, a])); }
    return out;
  }
  const JKIND = { watch: 'bracelet', flower: 'brooch', photo: 'amulet', key: 'amulet', heart: 'amulet' };   // вид на спрайте; иконка — своя (JT)
  const jk = t => JKIND[t] || t, onHand = t => /^(ring|bracelet)$/.test(jk(t));
  function drawJewel(P, A, L, hw) {
    const t = jk(L.t), c = L.c, a = L.a || c;
    if ((t === 'ring' || t === 'bracelet') && hw) { P.set(hw.x, t === 'ring' ? hw.y : hw.y - 1, t === 'ring' ? a : c); return; }
    if (t === 'brooch') { if (A.dir === 0) { P.set(Math.ceil(A.cx - (A.sx1 - A.sx0) / 2 + 3), A.sy0 + 1, a); } return; }
    if (t === 'necklace' || t === 'amulet') {                        // Д4: только шея спереди/сбоку; со спины (светлый затылок в строке шеи) — не рисуем
      if (A.dir === 3) return; const y = A.st - 1; let xs = []; for (let x = 0; x < NC; x++) if (P.cls(x, y) === 'K') xs.push(x);
      if (A.dir !== 0) xs = (A.dir === 1 ? xs : xs.reverse()).slice(0, 2);   // сбоку — 2 клетки у горла
      xs.forEach(x => P.set(x, y, c)); if (t === 'amulet' && A.dir === 0) P.set(Math.round(A.cx), A.st, a);
    }
  }
  function paintFrame(P, A, W) {
    const dir = A.dir, face = dir === 1 ? -1 : dir === 2 ? 1 : 0;
    let hw, hs, ow, os;
    if (dir === 0) { hw = A.hL; ow = -1; hs = A.hR; os = 1; } else if (dir === 3) { hw = A.hR; ow = 1; hs = A.hL; os = -1; }
    else { hw = face < 0 ? (A.hL || A.hR) : (A.hR || A.hL); ow = face; hs = null; }
    if (!hw) { const x = Math.round(face < 0 || dir === 0 ? A.sx0 : A.sx1); hw = { x, x0: x, x1: x, y: A.sy0 + Math.round((A.sy1 - A.sy0) * 0.7) }; }
    if (!hs && (dir === 0 || dir === 3)) { const x = os < 0 ? A.sx0 : A.sx1; hs = { x, x0: x, x1: x, y: A.sy0 + Math.round((A.sy1 - A.sy0) * 0.7) }; }   // кисть ушла за спину в шаге — щит у бока
    if (W.koerper) drawBody(P, A, W.koerper.look || {});
    if (W.schmuck && !onHand((W.schmuck.look || {}).t)) drawJewel(P, A, W.schmuck.look || {}, hw);
    if (W.kopf) drawHelm(P, A, W.kopf.look || {});
    if (W.schild) { const L = W.schild.look || {};
      if (hs) shape(P, shieldCells(L, os < 0 ? hs.x0 - 1 : hs.x1 + 1, hs.y - 1));
      else shape(P, shieldCells(L, Math.round(A.cx) - face * 2, A.sy0 + 3), true); }   // сбоку щит за спиной: видна кромка
    if (W.waffe) shape(P, weaponCells(W.waffe.look || {}, hw, ow));
    if (W.schmuck && onHand((W.schmuck.look || {}).t)) drawJewel(P, A, W.schmuck.look || {}, hw);
  }
  function framePainter(g, D, Wd, f) {
    const ox = f * 96, mk = new Map(), inR = (x, y) => x >= 0 && y >= 0 && x < NC && y < NC;
    const px = (x, y) => ((y * U + 1) * Wd + ox + x * U + 1) * 4;
    const base = (x, y) => { if (!inR(x, y)) return 'T'; const i = px(x, y); return classify(D[i], D[i + 1], D[i + 2], D[i + 3]); };
    return { base, lum: (x, y) => { const i = px(x, y); return D[i] + D[i + 1] + D[i + 2]; }, cls: (x, y) => mk.get(x + ',' + y) || base(x, y),
      set(x, y, col) { if (!inR(x, y)) return; g.fillStyle = col; g.fillRect(ox + x * U, y * U, U, U); mk.set(x + ',' + y, 'X'); },
      clear(x, y) { if (!inR(x, y)) return; g.clearRect(ox + x * U, y * U, U, U); mk.set(x + ',' + y, 'T'); } };
  }
  function compose(base, W) {
    const w = base.width, h = base.height, n = Math.floor(w / 96), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.drawImage(base, 0, 0);
    if (!Object.keys(W).length) return cv;
    const D = g.getImageData(0, 0, w, h).data;
    for (let f = 0; f < n; f++) { const P = framePainter(g, D, w, f), A = anchors(P.base, Math.floor(f / 3) % 4); if (A) paintFrame(P, A, W); }
    return cv;
  }
  // ---------- иконки (тот же код рисования на манекене-сетке; только клетки вещи)
  const JT = { ring: ['.cac.', 'c...c', 'c...c', '.ccc.'], bracelet: ['.cccc.', 'c....c', 'c....c', '.ccac.'], necklace: ['c.....c', 'c.....c', '.c...c.', '..ccc..'],
    amulet: ['c.....c', '.c...c.', '..c.c..', '...a...', '..aaa..', '...a...'], brooch: ['.ccc.', 'ccacc', 'caaac', 'ccacc', '.ccc.'],
    circlet: ['....a....', '.ccccccc.', 'c.......c', '.ccccccc.'],
    glasses: ['ccc...ccc', 'caacccaac', 'caac.caac', '.cc...cc.'], headlamp: ['...ww...', '..aaaa..', 'cccccccc', 'c......c', '.cccccc.'],
    watch: ['.ss.', '.ss.', 'cccc', 'caac', 'cccc', '.ss.', '.ss.'], flower: ['.a.a.', 'aacaa', '.aaa.', '..g..', '.gg..', '..g..'],
    photo: ['c.....c', '.c...c.', '..c.c..', '.ccccc.', '.caaac.', '.caaac.', '.ccccc.'], key: ['.ccc.', 'c...c', '.ccc.', '..c..', '..cc.', '..c..', '..cc.'],
    heart: ['c.....c', '.c...c.', '..c.c..', '.aa.aa.', '.aaaaa.', '..aaa..', '...a...'] };
  const JCOL = { s: '#5e3a1e', g: '#2f9a4f', w: '#fff7c0' };   // ремешок, стебель, свет
  function synHead(x, y) {                                           // манекен-голова 24x24 (как Max спереди)
    if (y === 6 && x >= 9 && x <= 14) return 'O'; if (y === 7) return x === 8 || x === 15 ? 'O' : x > 8 && x < 15 ? 'H' : 'T';
    if (y >= 8 && y <= 14 && (x === 7 || x === 16)) return 'O';
    if (y >= 8 && y <= 11 && x >= 8 && x <= 15) return 'H'; if (y >= 12 && y <= 14 && x >= 8 && x <= 15) return x >= 9 && x <= 14 ? 'K' : 'O';
    if (y === 15 && x >= 10 && x <= 13) return 'K'; if (y >= 16 && y <= 21 && x >= 6 && x <= 17) return 'S'; return 'T';
  }
  function synBody(x, y) {                                           // манекен-торс
    if (y >= 1 && y <= 4 && x >= 9 && x <= 14) return 'H'; if (y === 5 && x >= 10 && x <= 13) return 'K'; if (y >= 6 && y <= 15 && x >= 7 && x <= 16) return 'S';
    if (y >= 7 && y <= 12 && (x === 5 || x === 6 || x === 17 || x === 18)) return 'S'; if (y === 13 && (x === 5 || x === 6 || x === 17 || x === 18)) return 'K';
    if (y >= 16 && y <= 20 && x >= 8 && x <= 15) return 'L'; return 'T';
  }
  function iconPainter(syn) {
    const out = new Map();
    return { out, base: syn, lum: (x, y) => (syn(x, y) === 'S' && (x <= 6 || x >= 17) ? 389 : 485),
      cls: (x, y) => (out.has(x + ',' + y) ? (out.get(x + ',' + y) ? 'X' : 'T') : syn(x, y)), set(x, y, col) { out.set(x + ',' + y, col); }, clear(x, y) { out.set(x + ',' + y, null); } };
  }
  const ICN = new Map();
  function iconCanvas(id, px) {
    const it = BY[id]; if (!it) return null; px = px || 3; const k = id + ':' + px; if (ICN.has(k)) return ICN.get(k);
    const L = it.look || {}; let P;
    if (it.slot === 'waffe') { P = iconPainter(() => 'T'); shape(P, weaponCells(L, { x: 11, x0: 11, x1: 11, y: 16 }, 1)); }
    else if (it.slot === 'schild') { P = iconPainter(() => 'T'); shape(P, shieldCells(L, 12, 12)); }
    else if (it.slot === 'kopf' && !JT[L.t]) { P = iconPainter(synHead); drawHelm(P, anchors(synHead, 0), L); }
    else if (it.slot === 'koerper') { P = iconPainter(synBody); drawBody(P, anchors(synBody, L.t === 'cloak' || L.t === 'backpack' ? 3 : 0), L); }
    else { P = iconPainter(() => 'T'); const tp = JT[L.t] || JT.ring, cells = []; tp.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') cells.push([x + 9, y + 9, ch === 'a' ? (L.a || L.c) : JCOL[ch] || L.c]); })); shape(P, cells); }
    if (it.slot === 'koerper' || (it.slot === 'kopf' && !JT[L.t])) { const own = [...P.out].filter(([, c]) => c && c !== OUT).map(([k2]) => k2.split(',').map(Number));   // у иконки свой контур (на спрайте — контур листа)
      own.forEach(([x, y]) => N4.forEach(([dx, dy]) => { const k2 = (x + dx) + ',' + (y + dy); if (!P.out.get(k2)) P.out.set(k2, OUT); })); }
    const pts = [...P.out].filter(([, c]) => c).map(([k2, c]) => { const [x, y] = k2.split(',').map(Number); return [x, y, c]; });
    if (!pts.length) return null;
    const x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
    const cv = document.createElement('canvas'); cv.width = (x1 - x0 + 3) * px; cv.height = (y1 - y0 + 3) * px; const g = cv.getContext('2d');
    g.fillStyle = 'rgba(24,20,37,0.35)'; pts.forEach(([x, y]) => g.fillRect((x - x0 + 1) * px + 1, (y - y0 + 1) * px + 1, px, px));   // мягкая тень, как у иконок сундука
    pts.forEach(([x, y, c]) => { g.fillStyle = c; g.fillRect((x - x0 + 1) * px, (y - y0 + 1) * px, px, px); });
    ICN.set(k, cv); return cv;
  }
  const URL_ = new Map();
  function icon(id) { if (URL_.has(id)) return URL_.get(id); const cv = iconCanvas(id, 3); const u = cv ? cv.toDataURL() : ''; if (u) URL_.set(id, u); return u; }
  function flyTex(id) { try { const g = window.game; if (!g || !g.textures) return; const k = 'afx_ic_eq_' + id; if (!g.textures.exists(k)) { const cv = iconCanvas(id, 4); if (cv) g.textures.addCanvas(k, cv); } } catch (e) {} }
  // ---------- лист Max: hero_walk = лист ступени + вещи (пересборка только при смене вещи или ступени; кадр игры ничего не стоит)
  let applying = false;
  const sig = W => SLOTS.map(s => (W[s] ? W[s].id : '-')).join('|');
  function refresh() {
    const g = window.game; if (!g || !g.textures || !g.anims) return false;
    const tm = g.textures; if (!tm.exists('hero_walk')) return false;
    const src = tm.get('hero_walk').getSourceImage(), W = J ? worn() : {}, s = sig(W);
    if (!src || !src.width) return false;
    if (src.__eqBase ? src.__eqSig === s : s === '-|-|-|-|-') { renderDoll(); return true; }
    const base = src.__eqBase || src; let cv;
    try { cv = compose(base, W); } catch (e) { console.warn('Equip compose', e); return false; }
    cv.__eqBase = base; cv.__eqSig = s; applying = true;
    try {
      tm.remove('hero_walk'); tm.addSpriteSheet('hero_walk', cv, { frameWidth: 96, frameHeight: 96 });
      ['down', 'left', 'right', 'up'].forEach((d, k) => { if (g.anims.exists('w-' + d)) g.anims.remove('w-' + d);   // те же анимации, что walk.js / main.js maxGrow
        g.anims.create({ key: 'w-' + d, frames: g.anims.generateFrameNumbers('hero_walk', { frames: [k * 3, k * 3 + 1, k * 3 + 2, k * 3 + 1] }), frameRate: 8, repeat: -1 }); });
      g.scene.scenes.forEach(sc => { const w = sc.walker; if (!w || !w.scene || !w.setTexture) return;
        const fr = (w.frame && +w.frame.name) || 1, play = w.anims && w.anims.isPlaying && w.anims.currentAnim ? w.anims.currentAnim.key : null;
        w.anims.stop(); w.setTexture('hero_walk', fr); if (play) w.play(play, true); });
    } catch (e) { console.warn('Equip sheet', e); } finally { applying = false; }
    renderDoll(); return true;
  }
  function sheetNow() { try { const g = window.game; return g && g.textures && g.textures.exists('hero_walk') ? g.textures.get('hero_walk').getSourceImage() : null; } catch (e) { return null; } }
  function renderDoll() {
    const c = document.getElementById('eqDoll'); if (!c) return; const s = sheetNow(), g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, c.width, c.height);
    if (s) g.drawImage(s, 96 + 18, 0, 60, 96, 0, 0, 60, 96);         // кадр 1: Max смотрит на нас
  }
  function hookGame() {
    const g = window.game; if (!g || !g.textures || !g.scene || !g.scene.scenes || !g.scene.scenes.length) return setTimeout(hookGame, 150);
    const EV = (window.Phaser && Phaser.Textures && Phaser.Textures.Events && Phaser.Textures.Events.ADD) || 'addtexture';
    g.textures.on(EV, key => { if (key === 'hero_walk' && !applying) setTimeout(refresh, 0); });   // maxGrow (Max подрос) подменил лист — вещи снова на нём
    g.scene.scenes.forEach(sc => sc.events.on('create', () => setTimeout(refresh, 0)));
    refresh();
  }
  hookGame();
  // ---------- интерфейс (немецкий крупно, русский/английский мелко; артикль цветом der/die/das)
  const css = document.createElement('style');
  css.textContent = `#skills .tabs.grp .ui-btn{flex-basis:15%}
    #skills .eqTop{display:flex;gap:10px;align-items:center;margin:2px 0 4px}
    #skills #eqDoll{width:90px;height:144px;flex:0 0 90px;image-rendering:pixelated;background:radial-gradient(ellipse at 50% 88%,rgba(59,35,20,.28) 0 22%,transparent 23%),#e9d6ad;border:2px solid #c9a877;border-radius:8px}
    #skills .eqSlots{flex:1 1 auto;display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
    #skills .eqSlot{height:auto;min-height:62px;padding:2px;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#2e1e12;font-family:inherit;font-size:14px;line-height:1.05}
    #skills .eqSlot.on{outline:3px solid #ffd23f;outline-offset:-3px}
    #skills .eqSlot img{height:30px;max-width:44px;object-fit:contain;image-rendering:pixelated}
    #skills .eqSlot .ru{font-size:10px}
    #skills .eqEmpty{display:block;width:26px;height:26px;border:2px dashed #b89a6a;border-radius:6px;margin:2px}
    #skills .eqBon{font-size:15px;margin:4px 0}
    #skills .eqCard .eqIco{height:40px;width:40px;object-fit:contain;image-rendering:pixelated;flex:0 0 40px}
    #loot .rw img.eqi,.eqRw img.eqi,#eqDrop img.eqi{height:auto;max-height:54px;max-width:60px;image-rendering:pixelated}
    #loot .eqL b.ea,#eqDrop b.ea,.eqRw b.ea{font-weight:800}
    .eqRw{display:flex;gap:10px;align-items:center;justify-content:center;text-align:left;margin:6px 0;font-size:18px;line-height:1.15}
    .eqRw .ru,#eqDrop .ru{display:block;font-size:13px;font-weight:400;color:#6b4a2e}
    .eqRw .eqR{display:block;font-size:15px;font-weight:800}
    .eqPop img.eqi{animation:eqPop .55s cubic-bezier(.3,1.6,.5,1) both}
    @keyframes eqPop{0%{transform:translateY(18px) scale(.4);opacity:0}100%{transform:none;opacity:1}}
    #eqDrop{position:absolute;left:50%;top:60px;transform:translateX(-50%);width:440px;max-width:92%;display:none;flex-direction:column;gap:4px;padding:10px 14px 12px;color:#2e1e12;z-index:80;text-align:center}
    #eqDrop .t{font-size:24px;font-weight:800;line-height:1.1}#eqDrop .q{font-size:16px}
    #eqDrop .eqBtns{display:flex;gap:8px;justify-content:center;margin-top:4px}
    #eqDrop .ui-btn{height:auto;min-height:50px;font-size:19px;padding:3px 14px;color:#2e1e12;font-family:inherit;line-height:1.05}`;
  document.head.appendChild(css);
  const nameHTML = de => { const m = /^(der|die|das)\s+(.+)$/.exec(de || ''); return m ? `<b class="ea" style="color:${ART[m[1]]}">${m[1]}</b> ${m[2]}` : de; };
  const fxOf = it => (J && J.fx && J.fx[it.fx]) || { de: it.fx, ru: it.fx };
  function rowHTML(g) {
    const it = g.item, r = R(it.rar), f = fxOf(it), v = Math.round(val(it) * 100);
    return `<img class="eqi" src="${icon(it.id)}" alt=""><div><b>${nameHTML(it.de)}</b><span class="ru">${it.ru}</span>
      <span class="eqR" style="color:${r.col}" data-rar="${it.rar}">${r.mark} ${r.de} · +${v} % ${f.de}</span><span class="ru">${r.ru} · +${v} % ${f.ru}</span>
      ${g.dup ? `<span class="eqDup" style="font-size:15px">Schon da → +${g.coins} Münzen</span><span class="ru">${T('такая вещь уже есть — монеты' + (g.coins ? '' : ' на сегодня собраны'), 'you already have it — coins' + (g.coins ? '' : ' for today are collected'))}</span>` : g.auto ? `<span class="ru">${T('сразу надето — видно на Максе', 'put on at once — you can see it on Max')}</span>` : ''}</div>`;
  }
  function lootHTML(x) {                                             // строка в окне сундука (loot.js)
    const it = BY[x.id]; if (!it) return ''; const r = R(it.rar), f = fxOf(it), v = Math.round(val(it) * 100);
    return `<div class="eqL${less() ? '' : ' eqPop'}" data-eq="${it.id}" style="color:#2e1e12"><img class="eqi" src="${icon(it.id)}" alt=""><span>${nameHTML(it.de)}</span><span class="ru">${it.ru}</span>
      <span style="font-size:15px;font-weight:800;color:${r.col}">${r.mark} ${r.de} · +${v} % ${f.de}</span>${x.dup ? `<span class="ru">${T('уже есть — +' + (x.coins || 0) + ' монет', 'already yours — +' + (x.coins || 0) + ' coins')}</span>` : ''}</div>`;
  }
  // карточка выпадения: не запирает игру (тап мимо — в мир), сама уходит через 6 с; тап по ней в мир не проходит
  const SHIELD = ['mousedown', 'mouseup', 'mousemove', 'touchstart', 'touchend', 'touchmove', 'touchcancel', 'pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'wheel'];
  const shield = el => SHIELD.forEach(t => el.addEventListener(t, e => e.stopPropagation(), { passive: true }));
  let dropBox = null, dropT = 0; const queue = [];
  function box() {
    if (dropBox) return dropBox; const ui = document.getElementById('ui'); if (!ui) return null;
    dropBox = document.createElement('div'); dropBox.id = 'eqDrop'; dropBox.className = 'ui ui-panel-paper'; shield(dropBox); ui.appendChild(dropBox);
    dropBox.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.dataset.eqw) { wear(b.dataset.eqw); if (window.toast) toast('Angelegt!', 1000); } hideDrop(); });
    return dropBox;
  }
  function hideDrop() { if (!dropBox) return; clearTimeout(dropT); dropBox.style.display = 'none'; const n = queue.shift(); if (n) setTimeout(() => showDrop(n[0], n[1]), 250); }
  function showDrop(list, why) {
    const b = box(); if (!b || !list.length) return;
    if (b.style.display === 'flex') { queue.push([list, why]); return; }
    const neu = list.filter(g => !g.dup && !g.auto), all1 = list.every(g => g.dup);
    b.innerHTML = `<div class="t">${all1 ? 'Schon da!' : 'Neue Ausrüstung!'}<span class="ru">${all1 ? T('такая вещь уже есть', 'you already have it') : T('новое снаряжение', 'new gear')}</span></div>
      <div class="q">${why.de}<span class="ru">${why.ru}</span></div>
      ${list.slice(0, 3).map(g => `<div class="eqRw${less() ? '' : ' eqPop'}">${rowHTML(g)}</div>`).join('')}${list.length > 3 ? `<div class="q">+${list.length - 3} …<span class="ru">${T('остальное — в Rucksack → Ausrüstung', 'the rest is in Rucksack → Ausrüstung')}</span></div>` : ''}
      <div class="eqBtns">${neu.length ? `<button class="ui ui-btn" data-eqw="${neu[0].id}">Anlegen<span class="ru">${T('надеть', 'put on')}</span></button>` : ''}<button class="ui ui-btn" data-eqx="1">Super!<span class="ru">${T('отлично', 'great')}</span></button></div>`;
    const tst = document.getElementById('toast'); let top = 60;      // Д3: тост «+N Münzen für Lektionen» (where.js) виден — карточка ниже него
    if (tst && tst.style.display === 'block' && tst.offsetHeight) top = Math.max(top, tst.offsetTop + tst.offsetHeight + 8);
    b.style.top = top + 'px'; b.style.display = 'flex'; clearTimeout(dropT); dropT = setTimeout(hideDrop, 6000);
  }
  // ---------- вкладка Rucksack → Ausrüstung (skills.js зовёт Equip.render(list))
  let filt = null;
  const rerender = () => { if (window.Skills && Skills.render) Skills.render(); };
  function cardHTML(it) {
    const r = R(it.rar), f = fxOf(it), v = Math.round(val(it) * 100), S = (J.slots || []).find(s => s.id === it.slot) || { de: it.slot, ru: it.slot };
    return `<div class="sk eqCard" data-eqid="${it.id}" data-rar="${it.rar}"><img class="eqIco" src="${icon(it.id)}" alt=""><div class="info"><div class="nm">${nameHTML(it.de)}<span class="ru">${it.ru} · ${S.ru} · ${it.epoch}</span></div>
      <div class="tx"><b style="color:${r.col}">${r.mark} ${r.de}</b> · +${v} % ${f.de}<span class="ru">${r.ru} · +${v} % ${f.ru}</span></div></div>
      <button class="ui ui-btn" ${it.on ? `data-eqt="${it.id}">Ablegen<span class="ru">${T('снять', 'take off')}</span>` : `data-eqw="${it.id}">Anlegen<span class="ru">${T('надеть', 'put on')}</span>`}</button></div>`;
  }
  function render(el) {
    if (!el) return;
    if (!J) { el.innerHTML = '<div class="stat">…</div>'; ready.then(rerender); return; }
    const W = worn(), mine = items().sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot) || RARS.indexOf(b.rar) - RARS.indexOf(a.rar));
    const slotBtn = s => { const it = W[s], S = J.slots.find(x => x.id === s) || { de: s, ru: s };
      return `<button class="ui ui-btn eqSlot${filt === s ? ' on' : ''}" data-eqslot="${s}">${it ? `<img src="${icon(it.id)}" alt="">` : '<i class="eqEmpty"></i>'}<span>${S.de.replace(/^(der|die|das)\s+/, '')}</span><span class="ru">${S.ru}</span></button>`; };
    const fxs = Object.keys(J.fx || {}).map(k => ({ k, v: Math.round(fx(k) * 100) })).filter(x => x.v > 0);
    const bon = fxs.length ? `Bonus: ${fxs.map(x => `${J.fx[x.k].de} +${x.v} %`).join(' · ')}<span class="ru">${fxs.map(x => `${J.fx[x.k].ru} +${x.v} %`).join(' · ')}</span>`
      : `Noch kein Bonus<span class="ru">${T('бонусов пока нет — надень вещь', 'no bonus yet — put something on')}</span>`;
    const list = mine.filter(it => !filt || it.slot === filt);
    el.innerHTML = `<div class="eqTop"><canvas id="eqDoll" width="60" height="96"></canvas><div class="eqSlots">${SLOTS.map(slotBtn).join('')}</div></div><div class="stat eqBon">${bon}</div>` +
      (list.length ? list.map(cardHTML).join('') : `<div class="stat">Noch keine Ausrüstung.<span class="ru">${T('снаряжение выпадает из сундуков и за первый проход урока', 'gear drops from chests and for passing a lesson the first time')}${mode() === 'game' ? T(' · в «Только игра» — ещё за новую Stufe, бои и задания', ' · in “Game only” also for a new Stufe, fights and tasks') : ''}</span></div>`);
    renderDoll(); setTimeout(renderDoll, 60);
    if (!el.__eq) { el.__eq = 1; el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || !b.dataset) return; const d = b.dataset;
      if (d.eqslot) { filt = filt === d.eqslot ? null : d.eqslot; rerender(); }
      else if (d.eqw) { if (wear(d.eqw) && window.toast) toast('Angelegt!', 900); rerender(); }
      else if (d.eqt) { take(d.eqt); rerender(); }
    }); }
  }
  // ---------- бонусы мирной жизни через Skills.fx (garden.js / fishing.js / restore.js уже читают его)
  const SKMAP = { 'garden.speed': ['garden', 1], 'fish.wait': ['fish', -1], 'restore.speed': ['restore', -1] };
  function wrapSkills() {
    const S = window.Skills; if (!S || typeof S.fx !== 'function' || S.fx.__eq) return;
    const o = S.fx; S.fx = function (k) { let v = o.apply(this, arguments); const m = SKMAP[k]; if (m) v = (+v || 0) + m[1] * fx(m[0]); return v; }; Object.assign(S.fx, o); S.fx.__eq = 1; // 25.11 главный: сохранить метки прежних обёрток (__ep эпох)
  }
  function afterLoad() {
    wrapSkills(); wrapEnd(); hookQuests();
    if (baseline() && (!window.Rewards || Rewards.once('eq:welcome'))) {   // уже учился до Ausrüstung: одна вещь «Willkommen», без окна (только строка)
      const g = drop('welcome', [1, 0, 0, 0]); if (g && window.toast) setTimeout(() => toast('Neu: ' + g.item.de + ' · Rucksack → Ausrüstung', 2600), 2500);
    }
    refresh(); rerender();
  }
  setInterval(() => { try { stufeTick(); hookQuests(); wrapSkills(); wrapEnd(); } catch (e) {} }, 2000);
  window.Equip = { on: true, ready, all, items, worn, wear, take, fx, item, icon, iconCanvas, grant, drop, stage, chestRoll, onFight, render, refresh, lootHTML, showDrop, SLOTS,
    json: () => J, state: () => ld(),
    _test: { force(x) { FORCE = x; }, chance(p) { CHANCE = p == null ? null : +p; }, anchors: () => { const s = sheetNow(); if (!s) return null; const cv = document.createElement('canvas'); cv.width = s.width; cv.height = s.height; const g = cv.getContext('2d'); g.drawImage(s.__eqBase || s, 0, 0); const D = g.getImageData(0, 0, s.width, s.height).data;
      return [...Array(12)].map((_, f) => anchors(framePainter(g, D, s.width, f).base, Math.floor(f / 3))); }, sheet: sheetNow,
      compose(img, ids) { const W = {}; (ids || []).forEach(id => { if (BY[id]) W[BY[id].slot] = BY[id]; }); return compose(img, W).toDataURL(); },   // кадры для проверок
      reset() { try { localStorage.removeItem(KEY); } catch (e) {} } } };
})();
