// continent.js — window.Continent: der Kontinent «Sprachland» (Epoch-3, 25.11, tasks\EPOCH_WAR.md этап M1). ТОЛЬКО ЗА ФЛАГОМ:
// ?war=1 в адресе игры или приложения-родителя, или localStorage DS_WAR = '1'; ?war=0 выключает всегда. Без флага — window.Continent = {on:false}
// и больше ничего: ни кнопки, ни сцены, ни текстур.
// Данные: assets_v3/world/continent.json (генератор app\checks\_war1_gen.py): тайлы суши/моря, регионы = главы 1–16, связи, острова (M3), порт.
// 1) Сцена «Kontinent» (ключ: «Karte» уже занят map.js): карта рисуется здесь же программно (свой пиксель-арт, сетка x3, без чужого арта),
//    одна статичная текстура + один слой «туман/свои/выбор», перерисовка только при изменении. Пальцем — тянуть, тап — регион.
// 2) Туман войны: регион N открыт, когда глава N пройдена (DSMode.chapters; в «Только игра» — Stufe N открывает главы 1…N, видимость со Stufe 3).
//    Деревня (гл. 1) — своя с начала. continent.json ghost_armies — задел под дуэли/лиги «Только игра» (не реализовано).
// 3) Экспансия: флаг в открытом соседнем (по связям) регионе — 1 раз в день; сначала артикль региона (der/die/das) — язык, не клик.
//    Награда только через Rewards.coins(…, 'war') (economy.json caps_day.war — общий кап с боем Epoch-4). Ничего не отнимается.
// 4) der Hafen: здание эпохи A2 (Epoch.cur()) в регионе-порте; там же видны места будущего флота (M3). Стоит монеты (Eco.spend) — сток, не источник.
// Континент виден с главы 4 (visible_from_chapter). Вход — кнопка «Sprachland» в HUD деревни (рядом с «Karte»).
// Тапы по кнопке и панели не уходят в Phaser (гасим pointer/mouse/touch down+up, как skills.js), сцена ставит busy.
// Хранение: localStorage ds_proto.continent = {own:{r1:t}, other:{}, flagDay:'Y-M-D', hafen:t|0}. Событие window 'ds:war' {t:'enter'|'leave'|'flag'|'hafen', id, …}.
// API (для Epoch-4): Continent.on, ready, cfg(), regions(), region(id), owner(id) -> 'me' | <строка M2> | null, isOpen(id), canFlag(id), visible(),
//   reach(), hafen() -> 'built'|'ready'|'epoch'|'region', setOwner(id, who) (M2: союзник, не 'me'), enter(), leave(), select(id), state();
//   тест: _flag(id) (без викторины), _newDay(), _reset().
(function () {
  const RX1 = /[?&]war=1(?:&|#|$)/, RX0 = /[?&]war=0(?:&|#|$)/;
  const ON = (() => {
    let s = '', ps = ''; try { s = location.search || ''; } catch (e) {}
    try { if (window.parent !== window) ps = window.parent.location.search || ''; } catch (e) { /* чужой родитель */ }
    if (RX0.test(s) || RX0.test(ps)) return false;
    if (RX1.test(s) || RX1.test(ps)) return true;
    try { return localStorage.getItem('DS_WAR') === '1'; } catch (e) { return false; }
  })();
  if (!ON) { window.Continent = { on: false }; return; }
  const KEY = 'ds_proto.continent', COL = { der: '#3a7be0', die: '#e24848', das: '#2f9a4f' }, EPOCHS = ['A1', 'A2', 'B1'];
  let M = null, scene = null;
  const ready = fetch('assets_v3/world/continent.json').then(r => r.json()).then(j => { M = j; return j; }).catch(e => { console.warn('Continent', e); return null; });
  const day = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  const hash = (a, b, k) => { let x = (a * 374761393 + b * 668265263 + k * 2147483647) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
  const fire = (t, d) => { try { dispatchEvent(new CustomEvent('ds:war', { detail: Object.assign({ t }, d || {}) })); } catch (e) {} };
  const less = () => { try { return !!(window.AnimFX && AnimFX.less && AnimFX.less()); } catch (e) { return false; } };
  const $ = id => document.getElementById(id);
  // ---------- state
  let ST = null;
  function load() {
    if (ST) return ST; let v = null; try { v = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    v = v && typeof v === 'object' ? v : {}; v.own = v.own || {}; v.other = v.other || {}; v.flagDay = v.flagDay || ''; v.hafen = +v.hafen || 0;
    if (!v.own.r1) v.own.r1 = 1;                                    // das Dorf Stillbach — дом, свой с начала
    return (ST = v);
  }
  const save = v => { ST = v; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} };
  addEventListener('storage', e => { if (e.key === KEY || e.key === null) ST = null; });
  // ---------- chapters (как epoch.js: DSMode.chapters, в «Только игра» — Stufe)
  function chapters() { try { return window.DSMode ? DSMode.chapters() : (JSON.parse(localStorage.getItem('ds_proto.app')) || {}).chapters || []; } catch (e) { return []; } }
  let RC = { t: 0, ch: [] };
  const chs = () => { const t = Date.now(); if (t - RC.t > 1500) RC = { t, ch: chapters() || [] }; return RC.ch; };
  function reach() { let r = 1; chs().forEach(c => { const n = +c.n || 0; if (+c.done > 0) r = Math.max(r, n); if (+c.total > 0 && +c.done >= +c.total) r = Math.max(r, n + 1); }); return r; }
  const chDone = n => chs().some(c => +c.n === +n && +c.total > 0 && +c.done >= +c.total);
  const visible = () => !!M && reach() >= (M.visible_from_chapter || 4);   // game: Stufe 3 = главы 1–3 «пройдены для мира» -> reach 4 (как DSMode.lock(4))
  const gameMode = () => { try { return !!(window.DSMode && DSMode.mode() === 'game'); } catch (e) { return false; } };
  const epochIdx = () => { try { return window.Epoch && Epoch.on && Epoch.cur ? Math.max(0, EPOCHS.indexOf(Epoch.cur().id)) : 0; } catch (e) { return 0; } };
  // ---------- rules
  const region = id => (M ? M.regions.find(r => r.id === id) || M.islands.find(r => r.id === id) || null : null);
  const byKey = k => (M ? M.regions.find(r => r.key === k) || M.islands.find(r => r.key === k) || null : null);
  const isIsland = id => !!(M && M.islands.some(r => r.id === id));
  const isOpen = id => { const g = region(id); if (!g || isIsland(id)) return false; return !!g.home || chDone(g.chapter); };
  const owner = id => { const v = load(); return v.own[id] ? 'me' : v.other[id] || null; };
  const links = id => (M ? M.links.filter(l => l.includes(id)).map(l => (l[0] === id ? l[1] : l[0])) : []);
  const linked = id => links(id).some(o => owner(o) === 'me');
  const WHY = {
    fog: { de: 'Noch im Nebel.', ru: 'регион в тумане — пройди главу, и он откроется' },
    fogGame: { de: 'Noch im Nebel.', ru: 'регион в тумане — подними Stufe героя, и он откроется' },
    island: { de: 'Nur mit dem Schiff.', ru: 'остров — только на корабле (скоро)' },
    mine: { de: 'Das ist schon dein Gebiet.', ru: 'твой регион' },
    other: { de: 'Hier wohnen schon Nachbarn.', ru: 'здесь уже живут соседи' },
    link: { de: 'Zuerst ein Nachbargebiet.', ru: 'сначала займи соседний регион' },
    today: { de: 'Heute schon eine Flagge. Morgen wieder!', ru: 'флаг на сегодня поставлен — следующий завтра' }
  };
  function canFlag(id) {
    const g = region(id); if (!g) return { ok: false, why: 'none' };
    if (isIsland(id)) return { ok: false, why: 'island' };
    if (!isOpen(id)) return { ok: false, why: 'fog' };
    const o = owner(id); if (o === 'me') return { ok: false, why: 'mine' }; if (o) return { ok: false, why: 'other' };
    if (M.flag.need_link && !linked(id)) return { ok: false, why: 'link' };
    if (load().flagDay === day()) return { ok: false, why: 'today' };
    return { ok: true };
  }
  function doFlag(id) {                                             // after the article quiz (or _flag in tests)
    const c = canFlag(id); if (!c.ok) return { ok: false, why: c.why };
    const v = load(); v.own[id] = Date.now(); v.flagDay = day(); save(v);
    const g = region(id), got = window.Rewards && Rewards.coins ? Rewards.coins(M.flag.coins, 'Flagge: ' + g.art + ' ' + g.de, M.flag.cap_kind || 'war') : 0;
    fire('flag', { id, coins: got, own: Object.keys(v.own).length });
    if (scene && scene.sys && scene.sys.isActive()) scene.refresh(id, true);
    return { ok: true, coins: got };
  }
  function hafen() {
    const v = load(); if (v.hafen) return 'built';
    if (epochIdx() < Math.max(1, EPOCHS.indexOf(M.hafen.epoch))) return 'epoch';
    if (owner(M.port.region) !== 'me') return 'region';
    return 'ready';
  }
  function buildHafen() {
    if (hafen() !== 'ready') return { ok: false, why: hafen() };
    if (!(window.Eco && Eco.spend && Eco.spend(M.hafen.cost, 'Hafen'))) return { ok: false, why: 'coins' };
    const v = load(); v.hafen = Date.now(); save(v); fire('hafen', { id: M.port.region });
    if (scene && scene.sys && scene.sys.isActive()) scene.refresh(M.port.region, false);
    return { ok: true };
  }
  // ---------- own pixel art: 1 tile = 8 art px, 1 art px = 3 world px (grid x3, no smoothing)
  const P = { sea: [47, 106, 166], sea2: [62, 128, 186], wave: [126, 182, 222], foam: [214, 236, 245], g1: [106, 168, 79], g2: [92, 154, 68], fy: [240, 208, 64], fp: [232, 120, 150],
    w1: [79, 138, 60], tc: [44, 98, 40], th: [96, 164, 72], tr: [94, 58, 30], rk: [138, 136, 128], rl: [188, 186, 176], sn: [244, 244, 240], f1: [201, 166, 74], f2: [178, 140, 56],
    lk: [74, 138, 208], lk2: [110, 170, 226], sd: [232, 212, 154], sd2: [214, 192, 130], roof: [200, 64, 46], roof2: [158, 47, 34], wall: [242, 230, 200], door: [94, 58, 30], bd: [52, 70, 38] };
  function paintBase() {
    const C = M.cols, R = M.rows, W = C * 8, H = R * 8, art = document.createElement('canvas'); art.width = W; art.height = H;
    const ax = art.getContext('2d'), im = ax.createImageData(W, H), d = im.data;
    const put = (x, y, c) => { const o = (y * W + x) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; };
    const at = (c, r) => (r < 0 || r >= R || c < 0 || c >= C ? '~' : M.map[r][c]);
    const land = (c, r) => at(c, r) !== '~';
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const k = at(c, r), g = k === '~' ? null : byKey(k), ter = !g ? 'sea' : g.terrain || 'island';
      const coast = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !land(c + dx, r + dy));
      const nearLand = !g && [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dy]) => land(c + dx, r + dy));
      const h0 = hash(c, r, 7), sx = g ? g.seed : [0, 0], ds = Math.hypot(c - sx[0], (r - sx[1]) * 1.1);
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
        const X = c * 8 + i, Y = r * 8 + j, h = hash(X, Y, 3); let px;
        if (!g) {                                                    // sea: deep / shallow, short waves, foam at the shore
          px = nearLand ? P.sea2 : P.sea;
          if ((Y % 6 === 2) && hash(Math.floor(X / 3), Y, 5) < 0.12) px = P.wave;
          if ((i === 0 && land(c - 1, r)) || (i === 7 && land(c + 1, r)) || (j === 0 && land(c, r - 1)) || (j === 7 && land(c, r + 1))) px = h < 0.7 ? P.foam : P.sea2;
        } else {
          px = h < 0.22 ? P.g2 : P.g1;                               // grass everywhere first
          if (ter === 'island' || (ter === 'kueste' && coast)) px = h < 0.3 ? P.sd2 : P.sd;
          if (ter === 'island' && !coast && (i - 3.5) ** 2 + (j - 3.5) ** 2 < 6) px = (i + j) % 3 ? P.w1 : P.tc;
          if (ter === 'wiese' && h < 0.015) px = h < 0.008 ? P.fy : P.fp;
          if (ter === 'feld') px = (i + j + r) % 3 === 0 ? P.f2 : P.f1;
          if (ter === 'wald') { px = h < 0.3 ? P.w1 : P.g2;
            [[2, 2], [6, 5], [h0 < 0.5 ? 1 : 5, 6]].forEach(([tx, ty]) => { const q = (i - tx) ** 2 + (j - ty) ** 2; if (q <= 2.2) px = (i < tx || j < ty) && q < 1.5 ? P.th : P.tc; if (i === tx && j === ty + 2) px = P.tr; }); }
          if (ter === 'berg' && h0 < 0.75) { const w = j * 0.55; if (j >= 1 && Math.abs(i - 3.5) <= w) px = i < 3.5 ? P.rl : P.rk; if (j <= 2 && Math.abs(i - 3.5) <= w && h0 < 0.45) px = P.sn; }
          if (ter === 'see' && ds < 1.8) px = (Y % 5 === 1 && h < 0.3) ? P.lk2 : P.lk;
          if (g.key === 'D') { const y0 = g.seed[1] + (c - g.seed[0]) * 0.45; if (Math.abs(r + j / 8 - y0 - 0.45) < 0.2) px = h < 0.25 ? P.lk2 : P.lk; }   // der Fluss: a river line
          if ((ter === 'stadt' && h0 < 0.6) || (ter === 'dorf' && h0 < 0.38)) {                                          // houses
            if (j >= 1 && j <= 3 && Math.abs(i - 3.5) <= j + 0.5) px = j === 3 ? P.roof2 : P.roof;
            if (j >= 4 && j <= 6 && i >= 1 && i <= 6) px = (i === 3 || i === 4) && j >= 5 ? P.door : P.wall;
          }
          // region border: dotted line on the right / bottom edge to another land region
          if ((i === 7 && land(c + 1, r) && at(c + 1, r) !== k && j % 2 === 0) || (j === 7 && land(c, r + 1) && at(c, r + 1) !== k && i % 2 === 0)) px = P.bd;
        }
        put(X, Y, px);
      }
    }
    ax.putImageData(im, 0, 0);
    const big = document.createElement('canvas'); big.width = W * 3; big.height = H * 3;
    const bx = big.getContext('2d'); bx.imageSmoothingEnabled = false; bx.drawImage(art, 0, 0, W * 3, H * 3); return big;
  }
  // overlay: fog (closed regions + islands), gold border of own regions, violet of neighbours (M2), white dashes of the selected one
  function paintOverlay(tex, sel) {
    const C = M.cols, R = M.rows, W = C * 8, H = R * 8;
    let art = paintOverlay.art; if (!art) { art = paintOverlay.art = document.createElement('canvas'); art.width = W; art.height = H; }
    const ax = art.getContext('2d'), im = ax.createImageData(W, H), d = im.data;
    const put = (x, y, c, a) => { const o = (y * W + x) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = a; };
    const at = (c, r) => (r < 0 || r >= R || c < 0 || c >= C ? '~' : M.map[r][c]);
    const info = {}; [...M.regions, ...M.islands].forEach(g => { info[g.key] = { fog: !isOpen(g.id), own: owner(g.id), sel: g.id === sel }; });
    const fogAt = (c, r) => { const k = at(c, r); return k !== '~' && info[k].fog; };
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const k = at(c, r); if (k === '~') continue; const I = info[k];
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
        const X = c * 8 + i, Y = r * 8 + j;
        if (I.fog) {                                                 // clouds: two greys, softer at the edge to an open tile
          const h = hash(Math.floor(X / 2), Math.floor(Y / 2), 11), edge = (i === 0 && !fogAt(c - 1, r)) || (i === 7 && !fogAt(c + 1, r)) || (j === 0 && !fogAt(c, r - 1)) || (j === 7 && !fogAt(c, r + 1));
          put(X, Y, h < 0.35 ? [204, 214, 222] : [234, 240, 244], edge ? (h < 0.5 ? 0 : 170) : 236); continue;
        }
        const out = (dx, dy) => { const n = at(c + dx, r + dy); return n === '~' || info[n] === undefined || n !== k; };
        const eL = i === 0 && out(-1, 0), eR = i === 7 && out(1, 0), eT = j === 0 && out(0, -1), eB = j === 7 && out(0, 1);
        if (I.own && (eL || eR || eT || eB)) put(X, Y, I.own === 'me' ? [246, 206, 64] : [200, 120, 220], 255);
        const iL = i === 1 && out(-1, 0), iR = i === 6 && out(1, 0), iT = j === 1 && out(0, -1), iB = j === 6 && out(0, 1);
        if (I.sel && (iL || iR || iT || iB) && (X + Y) % 2 === 0) put(X, Y, [255, 255, 255], 255);
      }
    }
    ax.putImageData(im, 0, 0);
    const ctx = tex.getContext(); ctx.clearRect(0, 0, W * 3, H * 3); ctx.imageSmoothingEnabled = false; ctx.drawImage(art, 0, 0, W * 3, H * 3); tex.refresh();
  }
  const SPR = {   // small sprites (palette letters), drawn x3
    flag0: ['kbbbbbb', 'kbwwbbb', 'kbbbbbb', 'kbbbbb.', 'k......', 'k......', 'k......', 'k......', 'k......', 'kk.....'],
    flag1: ['k......', 'kbbbbbb', 'kbwwbbb', 'kbbbbbb', 'kbbbbb.', 'k......', 'k......', 'k......', 'k......', 'kk.....'],
    hafen: ['.......rr.......', '......rrrr......', '.....rrrrrr.....', '.....wwwwww...k.', '.....wwddww...k.', '.....wwddww..kkk', 'bbbbbbbbbbbbbbbb', 'BbBbBbBbBbBbBbBb', '.B...B...B...B..', '.B...B...B...B..'],
    boot: ['.....k.....', '.....kw....', '.....kww...', '.....kwww..', 'bbbbbbbbbbb', '.bbbbbbbbb.', '..BBBBBBB..']
  };
  const SPAL = { k: '#3b2314', b: '#3a7be0', w: '#f2e6c8' }, HPAL = { k: '#3b2314', b: '#8a5a32', B: '#5e3a1e', w: '#f2e6c8', r: '#c8402e', d: '#5e3a1e' }, BPAL = { k: '#3b2314', w: '#f2e6c8', b: '#8a5a32', B: '#5e3a1e' };
  function sprite(rows, pal) {
    const c = document.createElement('canvas'), k = 3; c.width = rows[0].length * k; c.height = rows.length * k; const x = c.getContext('2d');
    rows.forEach((row, j) => [...row].forEach((ch, i) => { const col = (pal || SPAL)[ch]; if (col) { x.fillStyle = col; x.fillRect(i * k, j * k, k, k); } })); return c;
  }
  // ---------- DOM: panel (paper, like markt/restore) + HUD button; taps never reach Phaser (down+up pairs are stopped)
  const SHIELD = ['mousedown', 'mouseup', 'touchstart', 'touchend', 'touchcancel', 'pointerdown', 'pointerup', 'pointercancel', 'click', 'wheel'];
  const shield = el => SHIELD.forEach(t => el.addEventListener(t, e => e.stopPropagation(), { passive: true }));
  const css = document.createElement('style');
  css.textContent = `
    #warBox{position:absolute;right:12px;top:58px;width:330px;display:none;flex-direction:column;gap:6px;padding:8px 12px 10px;color:#2e1e12;z-index:73;max-height:calc(100% - 70px);overflow-y:auto}
    body.vert #warBox{left:12px;right:12px;width:auto;top:auto;bottom:12px;max-height:44%}
    #warBox .t{font-size:20px;font-weight:700;line-height:1.1}
    #warBox .t2{font-size:22px;font-weight:800;line-height:1.1}
    #warBox .d{font-size:16px;line-height:1.2}
    #warBox .why{font-size:16px;font-weight:700;color:#9b2c1c;line-height:1.15}
    #warBox .good{font-size:16px;font-weight:700;color:#2f7a2a;line-height:1.15}
    #warBox .ru{display:block;font-size:12px;font-weight:400;color:#6b4a2e;line-height:1.15}
    #warBox .row{display:flex;gap:6px;flex-wrap:wrap}
    #warBox .ui-btn{font-family:inherit;color:#2e1e12;height:auto;min-height:48px;padding:3px 8px;font-size:16px;line-height:1.1;display:flex;flex-direction:column;align-items:center;justify-content:center;flex:1 1 40%;min-width:0}
    #warBox .art .ui-btn{flex:1 1 25%;font-size:24px;font-weight:800}
    #warBox .ct-no{animation:ctNo .24s steps(4,end)}
    @keyframes ctNo{0%,100%{transform:translateX(0)}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
    #bWar{right:330px;bottom:84px;font-size:20px;padding:0 14px;color:#2e1e12}
    body.vert #bWar{right:auto;left:12px;bottom:84px}`;
  document.head.appendChild(css);
  const box = document.createElement('div'); box.id = 'warBox'; box.className = 'ui ui-panel-paper'; shield(box);
  const bWar = document.createElement('button'); bWar.id = 'bWar'; bWar.className = 'ui ui-btn hud'; bWar.textContent = 'Sprachland'; bWar.style.display = 'none'; shield(bWar);
  const A = g => `<b style="color:${COL[g.art]}">${g.art}</b> ${g.de}`;
  let quiz = null, note = null;
  function hafenLine() {
    const h = hafen(), H = M.hafen;
    if (h === 'built') return `<div class="good">${A(H)} ✓ · Platz für die Flotte<span class="ru">гавань построена — здесь будет флот</span></div>`;
    if (h === 'epoch') return `<div class="d">${A(H)}: ab Epoche ${H.epoch}<span class="ru">гавань откроется в эпоху A2 (городок)</span></div>`;
    if (h === 'region') return `<div class="d">${A(H)}: zuerst die Flagge an der Küste<span class="ru">сначала поставь флаг на побережье</span></div>`;
    return `<div class="row"><button class="ui ui-btn" data-hafen>${A(H)} bauen · ${H.cost} <img src="assets_v3/icon_coin.png" alt="" style="height:16px;display:inline;vertical-align:-3px"><span class="ru">построить гавань</span></button></div>`;
  }
  function render() {
    if (!M) return; const v = load(), today = v.flagDay === day(), sel = scene && scene.sel ? region(scene.sel) : null;
    const own = M.regions.filter(g => owner(g.id) === 'me').length;
    let h = `<div class="t">die Karte: ${M.name.de}<span class="ru">${M.name.ru}</span></div>`;
    h += `<div class="d" data-stat>Gebiete: <b>${own}</b> / ${M.regions.length} · Flagge heute: <b>${today ? 'morgen wieder' : 'frei'}</b><span class="ru">${today ? WHY.today.ru : 'флаг сегодня можно поставить'}</span></div>`;
    if (note) h += `<div class="${note.good ? 'good' : 'why'}" data-note>${note.de}<span class="ru">${note.ru}</span></div>`;
    if (quiz && sel) {
      h += `<div class="d">Welcher Artikel?<span class="ru">какой артикль?</span></div><div class="t2">___ ${sel.de}</div>`;
      h += '<div class="row art">' + ['der', 'die', 'das'].map(a => `<button class="ui ui-btn" data-art="${a}">${a}</button>`).join('') + '</div>';   // no colour hint
      h += '<div class="row"><button class="ui ui-btn" data-cancel>Abbrechen<span class="ru">отмена</span></button></div>';
    } else if (!sel) {
      h += `<div class="d">Tipp auf ein Gebiet.<span class="ru">нажми на регион на карте</span></div>` + hafenLine();
    } else if (isIsland(sel.id)) {
      h += `<div class="t2">${A(sel)}<span class="ru">${sel.ru}</span></div><div class="d">Thema: ${sel.topic_de}<span class="ru">${sel.topic_ru}</span></div>`;
      h += `<div class="why">${WHY.island.de}<span class="ru">${WHY.island.ru}</span></div>`;
    } else if (!isOpen(sel.id)) {
      const F = gameMode() ? WHY.fogGame : WHY.fog;                     // «Только игра»: регионы открывает Stufe героя (DSMode.chapters)
      h += `<div class="t2">??? · ${gameMode() ? 'ab Stufe' : 'Kapitel'} ${sel.chapter}</div><div class="why">${F.de}<span class="ru">${F.ru}</span></div>`;
    } else {
      const o = owner(sel.id), c = canFlag(sel.id);
      h += `<div class="t2">${A(sel)}${sel.home ? ' Stillbach' : ''}<span class="ru">${sel.ru}</span></div><div class="d">Kapitel ${sel.chapter}${sel.kapitel_de ? ': ' + sel.kapitel_de : ''}</div>`;
      if (o === 'me') h += `<div class="good">${sel.flag_de}<span class="ru">${sel.home ? 'домашний регион' : WHY.mine.ru}</span></div>`;
      else if (c.ok) h += `<div class="row"><button class="ui ui-btn" data-flag>Flagge setzen<span class="ru">поставить флаг (один раз в день)</span></button></div>`;
      else if (WHY[c.why]) h += `<div class="why">${WHY[c.why].de}<span class="ru">${WHY[c.why].ru}</span></div>`;
      if (sel.id === M.port.region) h += hafenLine();
    }
    h += '<div class="row"><button class="ui ui-btn" data-back>Zurück ins Dorf<span class="ru">в деревню</span></button></div>';
    box.innerHTML = h; box.style.display = 'flex'; if (scene) scene.artHidden(quiz ? quiz.id : null);   // during the quiz the map does not show the answer
    const q = s => box.querySelector(s);
    if (q('[data-back]')) q('[data-back]').onclick = () => { if (scene) scene.leave(); };
    if (q('[data-flag]')) q('[data-flag]').onclick = () => { quiz = { id: sel.id }; note = null; if (scene) scene.busy = true; render(); };
    if (q('[data-cancel]')) q('[data-cancel]').onclick = () => { quiz = null; note = null; if (scene) scene.busy = false; render(); };
    box.querySelectorAll('[data-art]').forEach(b => { b.onclick = () => answer(b.dataset.art, b); });
    if (q('[data-hafen]')) q('[data-hafen]').onclick = () => {
      const r = buildHafen();
      note = r.ok ? { de: 'Der Hafen ist fertig! Hier ist Platz für die Flotte.', ru: 'гавань построена — здесь будет флот', good: 1 } : { de: r.why === 'coins' ? 'Nicht genug Münzen.' : 'Noch nicht.', ru: r.why === 'coins' ? 'не хватает монет' : 'пока нельзя' };
      render();
    };
    if (scene) scene.fitSoon();
  }
  function answer(a, b) {
    const g = quiz && region(quiz.id); if (!g) return;
    if (a !== g.art) { note = { de: 'Nein — noch einmal!', ru: 'попробуй ещё раз' }; render(); const n = box.querySelector(`[data-art="${a}"]`); if (n && !less()) n.classList.add('ct-no'); return; }
    try { if (window.speakDE) speakDE(g.art + ' ' + g.de); } catch (e) {}
    const r = doFlag(g.id); quiz = null; if (scene) scene.busy = false;
    note = r.ok ? { de: `${g.flag_de} +${r.coins}`, ru: r.coins ? 'флаг поставлен!' : 'на сегодня награды за флаг собраны — флаг всё равно твой', good: 1 } : (WHY[r.why] || { de: 'Noch nicht.', ru: 'пока нельзя' });
    render();
  }
  function hidePanel() { box.style.display = 'none'; quiz = null; note = null; }
  // ---------- the scene «Kontinent»
  const HIDE = ['bag', 'bFurn', 'bMap', 'bWar', 'clock', 'cbHero', 'qTrack', 'bMentor'];
  const ST_TXT = { fontFamily: 'Roboto, sans-serif', fontStyle: 'bold', fontSize: '14px', stroke: '#2a170c', strokeThickness: 4 };
  class Kontinent extends Phaser.Scene {
    constructor() { super('Kontinent'); }
    create() {
      scene = this; this.busy = false; this.sel = null; this.leaving = false; this.was = {}; this.fixed = []; this.flags = {}; this.labels = {};
      const yard = this.scene.manager.getScene('Yard'); if (yard) yard.busy = false;        // the Yard is stopped; it starts clean next time
      const T = this.textures, t = M.tile, WW = M.cols * t, WH = M.rows * t; this.WW = WW; this.WH = WH;
      if (!T.exists('ct_base')) T.addCanvas('ct_base', paintBase());
      [['ct_flag0', SPR.flag0], ['ct_flag1', SPR.flag1]].forEach(([k, s]) => { if (!T.exists(k)) T.addCanvas(k, sprite(s)); });
      if (!T.exists('ct_hafen')) T.addCanvas('ct_hafen', sprite(SPR.hafen, HPAL));
      if (!T.exists('ct_boot')) T.addCanvas('ct_boot', sprite(SPR.boot, BPAL));
      this.ovl = T.exists('ct_ovl') ? T.get('ct_ovl') : T.createCanvas('ct_ovl', WW, WH);
      const cam = this.cameras.main; cam.setBackgroundColor('#2f6aa6'); cam.fadeIn(250, 29, 19, 11);
      this.add.image(0, 0, 'ct_base').setOrigin(0, 0).setDepth(0);
      this.add.image(0, 0, 'ct_ovl').setOrigin(0, 0).setDepth(5);
      // port: der Hafen (ghost until built) + berths of the future fleet (dashed, ghost boats)
      const [pc, pr] = M.port.tile, g = this.add.graphics().setDepth(7);
      M.port.berths.forEach(([bc, br]) => { const x = bc * t + 2, y = br * t + 2, s = t - 4;
        for (let k = 0; k < s; k += 6) { g.fillStyle(0xffffff, 0.85); g.fillRect(x + k, y, 3, 2); g.fillRect(x + k, y + s - 2, 3, 2); g.fillRect(x, y + k, 2, 3); g.fillRect(x + s - 2, y + k, 2, 3); } });
      this.boats = M.port.berths.map(([bc, br]) => this.add.image(bc * t + t / 2, br * t + t / 2, 'ct_boot').setDepth(7).setAlpha(0.3));
      this.hafenImg = this.add.image(pc * t + t / 2, pr * t + t / 2 - 4, 'ct_hafen').setDepth(8);
      const [b0c, b0r] = M.port.berths[0];
      this.fleetTxt = this.fix(this.add.text(b0c * t + t, b0r * t - 22, 'Platz für die Flotte', Object.assign({}, ST_TXT, { fontSize: '12px', color: '#e8f4ff' })).setOrigin(0.5, 1).setDepth(9));
      this.hafenTxt = this.fix(this.add.text(pc * t + t / 2, pr * t + t + 4, '', Object.assign({}, ST_TXT, { fontSize: '12px', color: '#fff7e0' })).setOrigin(0.5, 0).setDepth(9));
      // labels: article in its colour + noun, constant size on the screen
      M.regions.forEach(r => {
        const [sc, sr] = r.seed, x = sc * t + t / 2, y = sr * t + t / 2 + 8;
        const a = this.add.text(0, 0, r.art + ' ', Object.assign({}, ST_TXT, { color: COL[r.art] })).setOrigin(0, 0).setDepth(10);
        const n = this.add.text(0, 0, r.de, Object.assign({}, ST_TXT, { color: '#fff7e0' })).setOrigin(0, 0).setDepth(10);
        this.labels[r.id] = { a, n, x, y };
      });
      M.islands.forEach(r => { const [sc, sr] = r.seed; this.fix(this.add.text(sc * t + t / 2, sr * t + t / 2, '?', Object.assign({}, ST_TXT, { fontSize: '18px', color: '#5a6a78', stroke: '#f4f8fa' })).setOrigin(0.5).setDepth(10)); });
      // input: one finger drags, a short tap selects
      this.input.on('pointerdown', p => { this.drag = { x: p.x, y: p.y, cx: this.cx, cy: this.cy, moved: false }; });
      this.input.on('pointermove', p => { const d = this.drag; if (!d || !p.isDown) return; if (!d.moved && Math.hypot(p.x - d.x, p.y - d.y) > 8) d.moved = true;
        if (d.moved) this.center(d.cx - (p.x - d.x) / cam.zoom, d.cy - (p.y - d.y) / cam.zoom); });
      this.input.on('pointerup', p => { const d = this.drag; this.drag = null; if (!d || d.moved || this.busy || this.leaving) return;
        const w = this.toWorld(p.x, p.y); if (w) this.tapAt(w.x, w.y); });
      this.flagTimer = less() ? null : this.time.addEvent({ delay: 450, loop: true, callback: () => { this.wave = !this.wave; Object.values(this.flags).forEach(s => s.setTexture(this.wave ? 'ct_flag1' : 'ct_flag0')); } });
      // HUD: hide the village buttons, title «Sprachland»; the panel
      HIDE.forEach(k => { const e = $(k); if (e) { this.was[k] = e.style.display; e.style.display = 'none'; } });
      const gt = $('goalTxt'); this.goalWas = gt ? gt.textContent : ''; if (gt) gt.textContent = M.name.de;
      const home = region('r1'); this.cx = home.seed[0] * t + t * 3; this.cy = home.seed[1] * t;
      this.onResize = () => setTimeout(() => this.fit(), 40); addEventListener('resize', this.onResize);
      this.events.once('shutdown', () => {
        removeEventListener('resize', this.onResize); hidePanel(); scene = null; this.flags = {};
        HIDE.forEach(k => { const e = $(k); if (e && this.was[k] !== undefined) e.style.display = this.was[k]; });
        const gt2 = $('goalTxt'); if (gt2 && gt2.textContent === M.name.de) gt2.textContent = this.goalWas; fire('leave', {});
      });
      this.refresh(null, false); render(); this.fit(); setTimeout(() => this.fit(), 0); setTimeout(() => this.fit(), 80);
      fire('enter', { own: Object.keys(load().own).length });
    }
    fix(o) { this.fixed.push(o); return o; }
    artHidden(id) { Object.entries(this.labels).forEach(([rid, L]) => L.a.setVisible(isOpen(rid) && rid !== id)); }
    fitSoon() { if (!this.__fs) { this.__fs = 1; setTimeout(() => { this.__fs = 0; this.fit(); }, 0); } }
    fit() {                                                            // map beside the panel (landscape) or above it (portrait); zoom n/3 keeps the x3 grid
      if (!this.sys || !this.sys.isActive()) return;
      const vw = this.scale.width, vh = this.scale.height, cam = this.cameras.main, vert = vh > vw * 1.05;
      let w = vw, h = vh; const r = box.style.display !== 'none' ? box.getBoundingClientRect() : null;
      if (r && r.width) { if (vert) h = Math.max(160, Math.round(r.top) - 6); else w = Math.max(200, Math.round(r.left) - 6); }
      cam.setViewport(0, 0, vw, vh); this.aw = w; this.ah = h;       // the camera fills the screen (sea under the panel), the map is centred in the free area w x h
      const want = vert ? h / this.WH : Math.min(w / this.WW, h / this.WH);   // phone upright: the map fills the height, one finger pans sideways
      const z = Math.min(2, Math.max(2 / 3, Math.floor(want * 3 + 0.02) / 3)); cam.setZoom(z); this.z = z;
      this.center(this.cx, this.cy); this.place();
    }
    center(x, y) {
      const cam = this.cameras.main, z = cam.zoom, aw = this.aw || cam.width, ah = this.ah || cam.height, hw = aw / z / 2, hh = ah / z / 2;
      const cl = (v, half, size) => (half * 2 >= size ? size / 2 : Math.max(half, Math.min(size - half, v)));
      this.cx = cl(x, hw, this.WW); this.cy = cl(y, hh, this.WH);
      this.ox = (cam.width - aw) / 2 / z; this.oy = (cam.height - ah) / 2 / z;
      cam.centerOn(Math.round(this.cx + this.ox), Math.round(this.cy + this.oy));
    }
    toWorld(px, py) { const cam = this.cameras.main; if (px < 0 || py < 0 || px > (this.aw || cam.width) || py > (this.ah || cam.height)) return null;
      return { x: this.cx + (px - (this.aw || cam.width) / 2) / cam.zoom, y: this.cy + (py - (this.ah || cam.height) / 2) / cam.zoom }; }
    place() {                                                          // labels and small texts: constant screen size (1 / zoom)
      const s = 1 / (this.z || 1);
      this.fixed.forEach(o => o.setScale(s));
      Object.values(this.labels).forEach(L => { const wa = L.a.width * s, wn = L.n.width * s, x0 = Math.round(L.x - (wa + wn) / 2); L.a.setScale(s).setPosition(x0, L.y); L.n.setScale(s).setPosition(x0 + wa, L.y); });
    }
    tapAt(x, y) {
      const t = M.tile, c = Math.floor(x / t), r = Math.floor(y / t);
      const onPort = [M.port.tile, ...M.port.berths].some(([a, b]) => a === c && b === r);
      const k = onPort ? byKey('L').key : (M.map[r] || '')[c];
      if (!k || k === '~') { this.select(null); return; }
      const g = byKey(k); this.select(g ? g.id : null);
    }
    select(id) { this.sel = id; quiz = null; note = null; this.busy = false; paintOverlay(this.ovl, this.sel); render(); }
    refresh(id, pop) {
      paintOverlay(this.ovl, this.sel); const t = M.tile;
      M.regions.forEach(r => {
        const L = this.labels[r.id], open = isOpen(r.id); L.a.setVisible(open); L.n.setVisible(open);
        if (owner(r.id) === 'me' && !this.flags[r.id]) {
          const [sc, sr] = r.seed, f = this.add.image(sc * t + t / 2 + 6, sr * t + t / 2 + 6, 'ct_flag0').setOrigin(0, 1).setDepth(11); this.flags[r.id] = f;
          if (pop && r.id === id && !less()) { f.setScale(1, 0); this.tweens.add({ targets: f, scaleY: 1, duration: 360, ease: 'Back.easeOut' }); }
        }
      });
      const h = hafen(); this.hafenImg.setAlpha(h === 'built' ? 1 : 0.45); this.boats.forEach(b => b.setAlpha(h === 'built' ? 0.55 : 0.3));
      this.hafenTxt.setText(h === 'epoch' ? 'der Hafen · ab ' + M.hafen.epoch : 'der Hafen');
      this.place();
    }
    leave() {
      if (this.leaving) return; this.leaving = true; hidePanel();
      this.cameras.main.fadeOut(250, 29, 19, 11); this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Yard'));
    }
  }
  // ---------- hook: add the scene, the HUD button (visible in the Yard from chapter 4)
  function enter() {
    const g = window.game, y = g && g.scene.getScene('Yard'); if (!M || !y || !y.sys.isActive() || y.busy || !visible()) return false;
    y.busy = true; bWar.style.display = 'none'; ['bMap', 'bFurn'].forEach(k => { const e = $(k); if (e) e.style.display = 'none'; });
    y.cameras.main.fadeOut(250, 29, 19, 11); y.cameras.main.once('camerafadeoutcomplete', () => y.scene.start('Kontinent')); return true;
  }
  bWar.addEventListener('click', enter);
  (function hook() {
    const ui = $('ui'), g = window.game;
    if (!ui || !g || !g.isBooted || !g.scene || !g.scene.scenes || !g.scene.scenes.length) return setTimeout(hook, 80);
    ui.appendChild(bWar); ui.appendChild(box);
    ready.then(() => { if (M && !g.scene.getScene('Kontinent')) g.scene.add('Kontinent', Kontinent, false); });
    setInterval(() => {                                                // the button follows «Karte»: only in the Yard, free, from chapter 4
      const y = g.scene.getScene('Yard'), bm = $('bMap'), dlg = $('dlg');
      const show = !!M && !!y && y.sys.isActive() && !y.busy && bm && bm.style.display !== 'none' && bm.offsetParent !== null && !(dlg && dlg.style.display === 'block') && visible();
      const want = show ? '' : 'none'; if (bWar.style.display !== want) bWar.style.display = want;
    }, 400);
  })();
  window.Continent = {
    on: true, ready, cfg: () => M, reach, visible, region, isOpen, owner, canFlag, hafen, state: () => load(),
    regions: () => (M ? M.regions.map(r => ({ id: r.id, chapter: r.chapter, art: r.art, de: r.de, open: isOpen(r.id), owner: owner(r.id), links: links(r.id), port: r.id === M.port.region })) : []),
    setOwner(id, who) { if (!region(id) || who === 'me' || isIsland(id)) return false; const v = load(); if (v.own[id]) return false; if (who) v.other[id] = String(who); else delete v.other[id]; save(v); if (scene) scene.refresh(id, false); return true; },
    ghosts: () => (M && M.ghost_armies ? M.ghost_armies : null),   // задел: «призрачные» армии соседей для дуэлей/лиг в «Только игра» (пока не используется)
    enter, leave: () => { if (scene) scene.leave(); }, select: id => { if (scene) scene.select(id); }, scene: () => scene, panel: () => box, button: () => bWar,
    buildHafen,
    _flag: id => doFlag(id), _newDay() { const v = load(); v.flagDay = ''; save(v); }, _reset() { try { localStorage.removeItem(KEY); } catch (e) {} ST = null; }
  };
})();
