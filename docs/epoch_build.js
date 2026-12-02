// epoch_build.js — M5 «Gebäude»: дома деревни перерисовываются под эпоху (Epoch-5, 25.11; tasks\EPOCH_WAR.md §5–§6 M5, EPOCH_CODE_STUDY §4 (8), EPOCH_REF, EPOCH_STUDY §3).
// A1 das Dorf — как было (town_bg, ничего не рисуем). A2 das Städtchen — каменный цоколь, черепица, фахверк, вывески, фонари.
// B1 die Stadt — кирпич/штукатурка в 2–3 этажа, балконы, уличные фонари, мостовая. Данные: assets_v3/world/buildings.json.
// Рост как в Anno: вид дома = эпоха деревни (Epoch.cur(); в «Только игра» — по Stufe) И закрытые базовые потребности дома (главы-темы, needs.basis).
//   Потребности не закрыты — дом ждёт (без наказания); вид запоминается и НЕ деградирует (localStorage ds_proto.epoch_build = {lv:{id:'A2'}}).
//   «Роскошь» (needs.luxus) — только косметика: цветы в ящиках, флажки, знамёна.
// Арт свой, программно: canvas в пикселях арта (1 px = 3 px мира) -> текстура -> картинка setScale(3) на месте дома. Хитбоксы, двери, стены
//   не трогаются: картинки не интерактивны, под ними остаются town.js-зоны и спрайт Elternhaus; трубы стоят там, где fx.js пускает дым.
// Катсцена «Neue Epoche» (epoch.js play): Gerüst (леса) поднимается, пыль, «было -> стало» ступенями, леса уходят; «меньше анимации» — сразу новый вид.
// Ночью окна светятся своими окнами (fx.js-окна старого дома над перерисованным домом прячутся). ?epoch=0 -> модуль выключен, вид A1.
// Порт на континенте (сцена Kontinent): вид по эпохе (A2 der Hafen + Kogge, B1 die Werft + Fregatte) через событие create — continent.js не меняется.
// API: EpochBuild.on, ready, look(id), level(id), list(), refresh(sc, force), morph(sc, id), has(id), targets(sc), html(), stats(), _paint(id, ep, lux) -> canvas.
(function () {
  if (!window.Epoch || !Epoch.on) { window.EpochBuild = { on: false, look: () => 'A1', level: () => 0, has: () => false, targets: () => [], refresh() {}, html: () => '', stats: () => ({ on: false }) }; return; }
  const EPS = ['A1', 'A2', 'B1'], KEY = 'ds_proto.epoch_build';
  let BJ = { buildings: [], port: {} }, EJ = { epochs: [] };
  const ready = Promise.all([
    fetch('assets_v3/world/buildings.json').then(r => r.json()).then(j => { BJ = j; BJ.buildings = BJ.buildings || []; BJ.port = BJ.port || {}; }),
    fetch('assets_v3/world/epochs.json').then(r => r.json()).then(j => { EJ = j; EJ.epochs = EJ.epochs || []; })
  ]).catch(e => console.warn('EpochBuild', e)).then(() => (window.Epoch.ready || Promise.resolve()));
  const ld = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && typeof v === 'object') { v.lv = v.lv || {}; return v; } } catch (e) {} return { lv: {} }; };
  const sv = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} };
  const less = () => { try { return !!(window.AnimFX && AnimFX.less()); } catch (e) { return false; } };
  const chapters = () => { try { return window.DSMode ? DSMode.chapters() : ((JSON.parse(localStorage.getItem('ds_proto.app')) || {}).chapters || []); } catch (e) { return []; } };
  const isGame = () => { try { return !!(window.DSMode && DSMode.mode() === 'game'); } catch (e) { return false; } };
  const B = id => BJ.buildings.find(b => b.id === id) || null;

  // ---------- уровень дома: эпоха деревни × потребности (Anno), монотонно
  function townIdx() {
    let i = Math.max(0, EPS.indexOf((Epoch.cur() || {}).id));
    if (isGame()) EJ.epochs.forEach(e => {                         // «Только игра»: эпоха по Stufe (ворота-главы), праздник не обязателен
      const k = EPS.indexOf(e.id); if (k <= i || !e.gate) return;
      const g = (Epoch.gate(e) || []).filter(c => /^Kapitel/.test(c.de)); if (g.length && g.every(c => c.ok)) i = k;
    });
    return i;
  }
  const chOk = list => { const C = chapters(); return (list || []).every(n => C.some(c => +c.n === +n && +c.total > 0 && +c.done >= +c.total)); };
  const need = (b, i) => ((b && b.needs) || {})[EPS[i]] || null;
  function want(b, T) { let lv = 0; for (let i = 1; i <= T; i++) { const n = need(b, i); if (n && !chOk(n.basis)) break; lv = i; } return lv; }
  function level(b) { if (typeof b === 'string') b = B(b); if (!b) return 0; const T = townIdx(), s = Math.max(0, EPS.indexOf(ld().lv[b.id] || 'A1')); return Math.max(s, want(b, T)); }   // Выпуск 30.11 Д4 (решение главного): вид монотонный — max(запомненный, вычисленный); смена режима game -> both не откатывает
  const lux = (b, i) => { const n = need(b, i); return !!(i > 0 && n && (n.luxus || []).length && chOk(n.luxus)); };
  function commit(id, i) { const v = ld(); if (Math.max(0, EPS.indexOf(v.lv[id] || 'A1')) < i) { v.lv[id] = EPS[i]; v.t = Date.now(); sv(v); } }

  // ---------- геометрия дома из town.json (хитбоксы/двери оттуда же)
  function geo(b, T) {
    const [kind, k] = String(b.ref).split(':'); let box, door, area;
    if (kind === 'house') { const h = (T.houses || [])[+k]; if (!h) return null; box = h.box; door = h.door; area = box; }
    else { const o = (T.buildings || {})[k]; if (!o) return null; box = o.box; door = o.door; area = o.area || o.box; }
    const ax = Math.floor(area[0] / 3) * 3, ay = Math.floor(area[1] / 3) * 3, W = Math.round((area[2] - ax) / 3), H = Math.round((area[3] - ay) / 3);
    const d = { id: b.id, ax, ay, W, H, base: Math.round((box[3] - ay) / 3), door: Math.round((door[0] - ax) / 3), bx0: Math.round((box[0] - ax) / 3), bx1: Math.round((box[2] - ax) / 3), style: b.style, wall: b.wall };
    d.chim = b.chim ? [Math.round((b.chim[0] - ax) / 3), Math.round((b.chim[1] - ay) / 3)] : null;
    return d;
  }

  // ---------- палитра деревни (взята из town_bg: черепица, сланец, штукатурка, дерево, камень, трава, мостовая)
  const OUT = '#2a1c22';
  const PAL = {
    tile: ['#e0644a', '#c93c36', '#aa3133', '#952a32', '#84202d', '#5e1622'],
    slate: ['#7d889b', '#636d80', '#535c6b', '#485267', '#3a4255', '#2a3040'],
    copper: ['#a6dcc4', '#7cc2a6', '#58a48a', '#43856f', '#326453', '#22463b'],
    creme: ['#fff4d6', '#f6e2b4', '#eccfa3', '#dcb98a', '#c49f72'],
    gelb: ['#fff1c2', '#f8dd96', '#efca72', '#d9ad55', '#b98d3e'],
    blau: ['#eef1ea', '#d8e0dc', '#bfcdcc', '#a3b4b6', '#87989c'],
    rosa: ['#fff0e6', '#f6d8c8', '#ecbfaa', '#d6a18a', '#b8826d'],
    timber: ['#a8603e', '#8b4a30', '#6b3a24', '#4f2a1b'],
    stone: ['#e6e0cf', '#cfc6b0', '#b5ab93', '#9a907a', '#7c735f', '#5a523f'],
    sand: ['#f5e6c0', '#e8d3a2', '#d6bd88', '#bfa36f', '#a08657', '#7a6440'],
    brick: ['#d57a5c', '#c0614a', '#a84e3b', '#8f3f30', '#6e2f24'],
    wood: ['#c48a55', '#a96b3d', '#8b563d', '#6f4230', '#553226'],
    glass: ['#dff0ff', '#a9c8ec', '#7398cc', '#5070a8', '#34497a'],
    shut: ['#7fbf72', '#5c9c57', '#3f7a43'],
    iron: ['#6a6570', '#4a4652', '#2c2933'],
    cob: ['#fbe6bf', '#f2d7aa', '#e2c092', '#c9a37c', '#a67b65'],
    flower: ['#e24848', '#ffd23f', '#f08ac0', '#fff7e0', '#8a6ee0'], leaf: ['#5aa04a', '#3f7d39'],
    banner: ['#c8402e', '#9b2c24', '#ffd23f'], warm: ['#fff3c0', '#ffd27a', '#f2a94a']
  };
  const GRASS = [[2352, 876], [1812, 888], [2400, 876], [168, 900]];   // чистая трава town_bg (48×48 px арта) — участок под новым домом

  function rng(s) { let a = s >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); const g = c.getContext('2d'); g.imageSmoothingEnabled = false; return [c, g]; };

  // ---------- кисть: всё в пикселях арта, целые координаты
  function Brush(g, seed) {
    const P = { g, rnd: rng(seed), wins: [] };
    const R = P.R = (x, y, w, h, c) => { x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h); if (w <= 0 || h <= 0 || !c) return; g.fillStyle = c; g.fillRect(x, y, w, h); };
    P.box = (x, y, w, h, fill, out) => { R(x, y, w, h, out || OUT); R(x + 1, y + 1, w - 2, h - 2, fill); };
    P.pick = a => a[Math.floor(P.rnd() * a.length) % a.length];
    // штукатурка: ровный тон + редкие пятнышки
    P.plaster = (x0, y0, x1, y1, p) => { R(x0, y0, x1 - x0, y1 - y0, p[2]); const n = ((x1 - x0) * (y1 - y0) / 26) | 0;
      for (let i = 0; i < n; i++) R(x0 + P.rnd() * (x1 - x0 - 1), y0 + P.rnd() * (y1 - y0 - 1), 1, 1, P.rnd() < 0.5 ? p[1] : p[3]); R(x0, y0, x1 - x0, 1, p[4]); };
    // камень: ряды блоков 3–4 px, шов p[4], верхняя грань блока светлее
    P.stones = (x0, y0, x1, y1, p, big) => { R(x0, y0, x1 - x0, y1 - y0, p[4]); let y = y0, row = 0;
      while (y < y1) { const h = Math.min(y1 - y, (big ? 4 : 3) + (P.rnd() < 0.4 ? 1 : 0)); let x = x0 - (row % 2 ? 3 : 0);
        while (x < x1) { const w = (big ? 6 : 4) + ((P.rnd() * 4) | 0), a = Math.max(x, x0), b = Math.min(x + w - 1, x1); if (b > a) { R(a, y, b - a, h - 1, p[1 + ((P.rnd() * 3) | 0)]); R(a, y, b - a, 1, p[0]); } x += w; }
        y += h; row++; } };
    // кирпич: 2 px кирпич + 1 px шов, перевязка
    P.bricks = (x0, y0, x1, y1, p) => { R(x0, y0, x1 - x0, y1 - y0, '#d9c4a6'); for (let y = y0, row = 0; y < y1; y += 3, row++) {
        for (let x = x0 - (row % 2 ? 3 : 0); x < x1; x += 6) { const a = Math.max(x, x0), b = Math.min(x + 5, x1); R(a, y, b - a, Math.min(2, y1 - y), p[1 + ((P.rnd() * 3) | 0)]); if (P.rnd() < 0.15) R(a, y, 1, 1, p[0]); } } };
    // мостовая (как дороги деревни): булыжники 4–6×3 px со швами
    P.cobbles = (x0, y0, x1, y1) => { const p = PAL.cob; R(x0, y0, x1 - x0, y1 - y0, p[3]); for (let y = y0, row = 0; y < y1; y += 4, row++) {
        for (let x = x0 - (row % 2 ? 3 : 0); x < x1; ) { const w = 4 + ((P.rnd() * 3) | 0), a = Math.max(x, x0), b = Math.min(x + w - 1, x1); if (b > a) { R(a, y, b - a, Math.min(3, y1 - y), p[1 + (P.rnd() < 0.3 ? 1 : 0)]); R(a, y, b - a, 1, p[0]); R(b - 1, y + 1, 1, Math.min(2, y1 - y - 1), p[2]); } x += w; } } };
    // черепица/сланец: трапеция (inset — вальма), ряды по 4 px, швы со сдвигом; грани вальмы темнее
    P.roof = (x0, x1, yt, ye, p, inset, opt = {}) => { const h = Math.max(1, ye - yt), st = opt.slate ? 5 : 6;
      for (let y = yt; y < ye; y++) { const k = h > 1 ? (y - yt) / (h - 1) : 1, a = Math.round(x0 + inset * (1 - k)), b = Math.round(x1 - inset * (1 - k)), row = y - yt, rr = row % 4;
        R(a, y, b - a, 1, rr === 3 ? p[4] : rr === 0 ? p[1] : p[2]); if (rr !== 3) for (let x = a + ((row >> 2) % 2 ? 3 : 0); x < b; x += st) R(x, y, 1, 1, p[3]);
        if (inset > 0) { const fa = Math.round(x0 + inset) - a, fb = b - Math.round(x1 - inset); g.fillStyle = 'rgba(40,12,24,0.2)'; if (fa > 0) g.fillRect(a, y, fa, 1); g.fillStyle = 'rgba(255,240,220,0.10)'; if (fb > 0) g.fillRect(b - fb, y, fb, 1); }
        R(a, y, 1, 1, OUT); R(b - 1, y, 1, 1, OUT); }
      R(Math.round(x0 + inset), yt, Math.round(x1 - x0 - 2 * inset), 1, OUT); R(x0, ye, x1 - x0, 1, p[5]); R(x0, ye + 1, x1 - x0, 1, OUT); };
    // фронтон: треугольник крыши (кромка в черепице) + стена внутри (fill(x0,y0,x1,y1) рисует материал)
    P.gable = (cx, ya, yb, hw, p, wallFn, edge = 3) => { for (let y = ya; y <= yb; y++) { const t = (y - ya) / Math.max(1, yb - ya), hf = Math.round(hw * t) + 1;
        R(cx - hf - 1, y, 1, 1, OUT); R(cx + hf, y, 1, 1, OUT); R(cx - hf, y, hf * 2, 1, (y - ya) % 4 === 3 ? p[4] : p[2]); }
      const [c2, g2] = cv(hw * 2 + 2, yb - ya + 2); const P2 = Brush(g2, P.rnd() * 1e9); wallFn(P2, 0, 0, hw * 2 + 2, yb - ya + 2); P.wins.push(...P2.wins.map(w => [w[0] + cx - hw - 1, w[1] + ya, w[2], w[3]]));
      for (let y = ya + edge + 1; y <= yb; y++) { const t = (y - ya) / Math.max(1, yb - ya), hf = Math.round(hw * t) + 1 - edge; if (hf <= 0) continue; g.drawImage(c2, hw + 1 - hf, y - ya, hf * 2, 1, cx - hf, y, hf * 2, 1); R(cx - hf - 1, y, 1, 1, p[4]); }
      R(cx - 1, ya - 1, 2, 2, OUT); };
    // окно: рама, стекло с бликом, переплёт, подоконник; sh — ставни, arch — полукруглый верх, frame — цвет рамы
    P.win = (x, y, w, h, o = {}) => { const fr = o.frame || PAL.wood[2];
      if (o.sh) { P.box(x - 4, y, 4, h, PAL.shut[1]); P.box(x + w, y, 4, h, PAL.shut[1]); for (let k = y + 2; k < y + h - 1; k += 2) { R(x - 3, k, 2, 1, PAL.shut[2]); R(x + w + 1, k, 2, 1, PAL.shut[2]); } }
      R(x - 1, y - 1, w + 2, h + 2, OUT); R(x, y, w, h, fr); R(x + 1, y + 1, w - 2, h - 2, PAL.glass[2]); R(x + 1, y + 1, w - 2, 2, PAL.glass[1]);
      for (let k = 0; k < Math.min(w, h) - 3; k++) R(x + 2 + k, y + h - 3 - k, 1, 1, k < 2 ? PAL.glass[0] : PAL.glass[1]);
      R(x + (w >> 1), y + 1, 1, h - 2, fr); R(x + 1, y + Math.round(h * 0.45), w - 2, 1, fr);
      if (o.arch) { R(x - 1, y - 1, 2, 2, o.bg || PAL.stone[2]); R(x + w - 1, y - 1, 2, 2, o.bg || PAL.stone[2]); R(x, y, 1, 1, OUT); R(x + w - 1, y, 1, 1, OUT); }
      if (o.sill !== false) { R(x - 2, y + h + 1, w + 4, 2, PAL.stone[1]); R(x - 2, y + h + 2, w + 4, 1, PAL.stone[3]); }
      if (o.box) P.flowers(x - 1, y + h + 1, w + 2);
      P.wins.push([x + 1, y + 1, w - 2, h - 2]); };
    P.flowers = (x, y, w) => { P.box(x, y, w, 3, PAL.wood[2]); for (let k = x + 1; k < x + w - 1; k++) { R(k, y - 1 - (k % 2), 1, 1 + (k % 2), PAL.leaf[k % 2]); if (P.rnd() < 0.55) R(k, y - 2 - ((k * 7) % 2), 1, 1, P.pick(PAL.flower)); } };
    // дверь: доски, ручка, арка в камне, ступень
    P.door = (cx, yb, w, h, o = {}) => { const x = Math.round(cx - w / 2), y = yb - h - 2;
      R(x - 2, y - 2, w + 4, h + 3, o.frame || PAL.stone[2]); R(x - 2, y - 2, w + 4, 1, OUT);
      R(x - 1, y - 1, w + 2, h + 2, OUT); R(x, y, w, h, PAL.wood[2]); for (let k = x + 2; k < x + w; k += 3) R(k, y + 1, 1, h - 1, PAL.wood[3]); R(x + 1, y + 1, w - 2, 1, PAL.wood[1]);
      if (o.arch) { for (let k = 0; k < 3; k++) { R(x + k, y + 2 - k, 1, k + 1, o.frame || PAL.stone[2]); R(x + w - 1 - k, y + 2 - k, 1, k + 1, o.frame || PAL.stone[2]); } R(x, y + 2, 1, 1, OUT); R(x + w - 1, y + 2, 1, 1, OUT); }
      if (o.fan) { R(x + 1, y + 1, w - 2, 3, PAL.glass[1]); R(x + 1, y + 4, w - 2, 1, OUT); P.wins.push([x + 1, y + 1, w - 2, 3]); }
      R(x + w - 3, y + (h >> 1) + 1, 1, 2, '#ffd23f'); R(x - 3, yb - 2, w + 6, 2, PAL.stone[1]); R(x - 3, yb - 1, w + 6, 1, PAL.stone[3]); };
    // фонарь на стене (кронштейн), уличный фонарь, кованая вывеска
    P.lantern = (x, y, dir = 1) => { R(x, y, 4 * dir, 1, PAL.iron[2]); const lx = x + (dir > 0 ? 3 : -6); P.box(lx, y + 1, 4, 5, PAL.warm[1]); R(lx + 1, y + 2, 2, 2, PAL.warm[0]); R(lx - 1, y, 6, 1, PAL.iron[1]); P.wins.push([lx + 1, y + 2, 2, 3]); };
    P.lamp = (x, yb, h = 30) => { R(x - 2, yb - 2, 5, 2, PAL.iron[1]); R(x - 1, yb - 3, 3, 1, OUT); R(x, yb - h, 1, h - 2, PAL.iron[2]); R(x + 1, yb - h, 1, h - 2, PAL.iron[0]);
      P.box(x - 2, yb - h - 6, 6, 6, PAL.warm[1]); R(x - 1, yb - h - 5, 2, 3, PAL.warm[0]); R(x - 3, yb - h - 7, 8, 1, OUT); R(x - 2, yb - h - 8, 6, 1, PAL.iron[1]); R(x, yb - h - 9, 2, 1, OUT); P.wins.push([x - 1, yb - h - 5, 4, 4]); };
    P.sign = (x, y, icon, dir = -1) => { const bx = dir < 0 ? x - 12 : x; R(dir < 0 ? x - 10 : x, y, 11, 1, PAL.iron[2]); R(dir < 0 ? x - 10 : x + 9, y - 1, 2, 1, PAL.iron[2]);
      R(bx + 1, y + 1, 1, 2, PAL.iron[1]); R(bx + 9, y + 1, 1, 2, PAL.iron[1]); P.box(bx, y + 3, 11, 9, PAL.wood[1]); R(bx + 1, y + 4, 9, 1, PAL.wood[0]);
      const I = ICON[icon] || ICON.brezel; I.forEach((row, j) => [...row].forEach((c, i) => { if (c !== '.') R(bx + 2 + i, y + 5 + j, 1, 1, c === 'o' ? OUT : c === 'y' ? '#ffd23f' : c === 'r' ? PAL.banner[0] : c === 'w' ? '#fff7e0' : '#c8853a'); })); };
    P.chimney = (x, yt, yb, p) => { P.box(x - 3, yt, 7, yb - yt, p[2]); for (let y = yt + 3; y < yb - 1; y += 3) R(x - 2, y, 5, 1, p[3]); R(x - 4, yt, 9, 2, p[1]); R(x - 4, yt, 9, 1, OUT); R(x - 2, yt + 2, 2, yb - yt - 3, p[1]); };
    P.balcony = (x0, x1, y) => { R(x0 - 1, y, x1 - x0 + 2, 3, OUT); R(x0, y, x1 - x0, 2, PAL.stone[1]); R(x0, y + 2, x1 - x0, 1, PAL.stone[3]);
      R(x0, y - 7, x1 - x0, 1, PAL.iron[2]); for (let x = x0; x < x1; x += 2) R(x, y - 6, 1, 6, PAL.iron[1]); R(x0, y - 4, x1 - x0, 1, PAL.iron[2]); };
    P.awning = (x0, x1, y, h, c) => { for (let x = x0; x < x1; x++) { const s = Math.floor((x - x0) / 3) % 2 ? '#fff4e0' : c; R(x, y, 1, h - (((x - x0) % 3) === 1 ? 0 : 1), s); } R(x0 - 1, y - 1, x1 - x0 + 2, 1, OUT); R(x0 - 1, y, 1, h, OUT); R(x1, y, 1, h, OUT);
      for (let x = x0; x < x1; x += 3) R(x, y + h, 2, 1, 'rgba(30,15,10,0.35)'); };
    P.banner = (x, y, w, h, c, emb) => { R(x - 1, y - 1, w + 2, 1, PAL.iron[2]); R(x - 1, y, w + 2, h, OUT); R(x, y, w, h - 1, c[0]); R(x + w - 2, y, 1, h - 1, c[1]);
      for (let k = 0; k < (w >> 1); k++) { R(x + k, y + h - 1 + k, w - 2 * k, 1, k ? c[0] : c[0]); R(x + k - 1, y + h - 1 + k, 1, 1, OUT); R(x + w - k, y + h - 1 + k, 1, 1, OUT); }
      if (emb) { R(x + (w >> 1) - 1, y + 3, 2, 5, c[2]); R(x + (w >> 1) - 2, y + 4, 4, 2, c[2]); } };
    P.flag = (x, y, c) => { R(x, y, 1, 14, PAL.iron[2]); R(x - 1, y - 1, 3, 1, '#ffd23f'); R(x + 1, y, 9, 7, OUT); R(x + 1, y + 1, 8, 5, c[0]); R(x + 1, y + 5, 8, 1, c[1]); R(x + 4, y + 2, 3, 3, c[2]); R(x + 5, y + 3, 1, 1, c[0]); };   // знамя гильдии: красное с золотым ромбом
    P.shadow = (x0, y, x1, h = 2) => { g.fillStyle = 'rgba(20,30,10,0.30)'; g.fillRect(x0, y, x1 - x0, h); };
    return P;
  }
  const ICON = {
    brezel: ['.oo.oo.', 'o..o..o', 'o.o.o.o', '.o...o.'],
    gilde: ['..y..', '.yry.', 'yrrry', '.yry.', '..y..'],
    anker: ['..o..', 'ooooo', '..o..', 'o.o.o', '.ooo.']
  };

  // ---------- участок: A2 — трава деревни (чистые куски town_bg), B1 — мостовая с бордюром
  // Выпуск 30.11 Д2 (модель: tasks\_rel\lot_sim.py): участок = свои пиксели town_bg; бесшовной травой (кусок 72x72 из GRASS2, ближний по тону, 64x64 с дизерингом
  //   краёв, тон подогнан) заменяются старый дом (не-трава), его тени (блоки 3x3 темнее медианы на 14), обводка (+2 px) и щели ≤ 24 px; край замены — дизеринг 3 px.
  //   Трава вне старого дома — своя -> нет прямоугольных стыков и шва по краю area. B1: тротуар — по ширине фасада, с бордюром на концах.
  const GRASS2 = [[1020, 1728], [1416, 1752], [2460, 924]];   // чистая трава town_bg, 216x216 px мира (tasks\_rel\grass_find.py)
  const grassy = (r, g, b) => g > r + 6 && g > b + 12;
  function grassTile(src, mean) {
    const [, tg] = cv(72, 72); let best = null, bm = null, bd = 1e9;
    GRASS2.forEach(([gx, gy]) => { tg.clearRect(0, 0, 72, 72); tg.drawImage(src, gx, gy, 216, 216, 0, 0, 72, 72); const t = tg.getImageData(0, 0, 72, 72).data, m = [0, 0, 0];
      for (let i = 0; i < t.length; i += 4) { m[0] += t[i]; m[1] += t[i + 1]; m[2] += t[i + 2]; } m.forEach((v, c) => { m[c] = v / (t.length / 4); });
      const dd = Math.abs(m[0] - mean[0]) + Math.abs(m[1] - mean[1]) + Math.abs(m[2] - mean[2]); if (dd < bd) { bd = dd; best = t; bm = m; } });
    const hh = (y, x) => (y * 7 + x * 13) % 8, T = new Uint8ClampedArray(64 * 64 * 3), at = (y, x) => (y * 72 + x) * 4;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      let sy = y, sx = x; if (x < 8 && hh(y, x) < 8 - x) sx = x + 64; if (y < 8 && hh(y, x) < 8 - y) sy = y + 64;   // начало куска = продолжение его конца -> повтор без стыка
      const j = at(sy, sx), o = (y * 64 + x) * 3; for (let c = 0; c < 3; c++) T[o + c] = best[j + c] + (mean[c] - bm[c]);
    }
    return T;
  }
  function lot(P, d, ep, src) {
    const { W, H } = d;
    if (src) {
      try {
        P.g.drawImage(src, d.ax, d.ay, W * 3, H * 3, 0, 0, W, H);
        const im = P.g.getImageData(0, 0, W, H), q = im.data, N = W * H, G = new Uint8Array(N), lum = new Float32Array(N), mean = [0, 0, 0]; let n = 0;
        for (let p = 0; p < N; p++) { const i = p * 4; lum[p] = (q[i] + q[i + 1] + q[i + 2]) / 3; if (grassy(q[i], q[i + 1], q[i + 2])) { G[p] = 1; n++; mean[0] += q[i]; mean[1] += q[i + 1]; mean[2] += q[i + 2]; } }
        if (n) mean.forEach((v, c) => { mean[c] = v / n; });
        const T = grassTile(src, mean), M = new Uint8Array(N); for (let p = 0; p < N; p++) M[p] = G[p] ? 0 : 1;
        const blk = []; for (let by = 0; by < H; by += 3) for (let bx = 0; bx < W; bx += 3) { let ok = 1, s = 0, c = 0;   // тени старого дома на траве
          for (let y = by; y < Math.min(H, by + 3); y++) for (let x = bx; x < Math.min(W, bx + 3); x++) { const p = y * W + x; if (!G[p]) ok = 0; s += lum[p]; c++; } if (ok) blk.push([by, bx, s / c]); }
        const srt = blk.map(b => b[2]).sort((a, b) => a - b), med = srt.length ? srt[srt.length >> 1] : 0;
        blk.forEach(([by, bx, v]) => { if (v < med - 14) for (let y = by; y < Math.min(H, by + 3); y++) for (let x = bx; x < Math.min(W, bx + 3); x++) M[y * W + x] = 1; });
        const M2 = new Uint8Array(N), M3 = new Uint8Array(N);                                        // + обводка 2 px
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (M[y * W + x]) for (let k = Math.max(0, x - 2); k <= Math.min(W - 1, x + 2); k++) M2[y * W + k] = 1;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (M2[y * W + x]) for (let k = Math.max(0, y - 2); k <= Math.min(H - 1, y + 2); k++) M3[k * W + x] = 1;
        for (let y = 0; y < H; y++) { let last = -1; for (let x = 0; x < W; x++) { if (!M3[y * W + x]) continue; if (last >= 0 && x - last > 1 && x - last <= 24) for (let k = last + 1; k < x; k++) M3[y * W + k] = 1; last = x; } }
        const D = new Uint8Array(N); let cur = M3.slice();                                             // расстояние до края замены (1..3, внутри 4)
        for (let p = 0; p < N; p++) D[p] = M3[p] ? 4 : 0;
        for (let k = 1; k <= 3; k++) { const e = new Uint8Array(N);
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; e[p] = cur[p] && (y === 0 || cur[p - W]) && (y === H - 1 || cur[p + W]) && (x === 0 || cur[p - 1]) && (x === W - 1 || cur[p + 1]) ? 1 : 0; if (cur[p] && !e[p] && D[p] === 4) D[p] = k; }
          cur = e; }
        const ox = d.ax / 3, oy = d.ay / 3;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; if (!M3[p] || !(D[p] >= 4 || (y * 7 + x * 13) % 4 < D[p] || !G[p])) continue;
          const i = p * 4, o = ((((y + oy) % 64) * 64) + ((x + ox) % 64)) * 3; q[i] = T[o]; q[i + 1] = T[o + 1]; q[i + 2] = T[o + 2]; q[i + 3] = 255; }
        P.g.putImageData(im, 0, 0);
      } catch (e) { console.warn('EpochBuild lot', e); P.R(0, 0, W, H, '#7aad55'); }
    }
    else P.R(0, 0, W, H, '#7aad55');
    if (ep === 2) {                                                  // B1: мостовая вдоль фасада (тротуар, фонари стоят на ней)
      const y0 = Math.max(0, Math.min(d.base, H) - 12), wide = d.bx0 <= 2 && d.bx1 >= W - 2;
      const x0 = wide ? 0 : Math.max(0, Math.min(d.bx0, d.door - 24) - 10), x1 = wide ? W : Math.min(W, Math.max(d.bx1, d.door + 24) + 10);
      P.cobbles(x0, y0, x1, H); P.R(x0, y0, x1 - x0, 1, PAL.stone[4]); P.R(x0, y0 + 1, x1 - x0, 1, PAL.stone[1]);
      if (x0 > 0) { P.R(x0, y0, 1, H - y0, PAL.stone[4]); P.R(x0 + 1, y0 + 1, 1, H - y0 - 1, PAL.stone[1]); }
      if (x1 < W) { P.R(x1 - 1, y0, 1, H - y0, PAL.stone[4]); P.R(x1 - 2, y0 + 1, 1, H - y0 - 1, PAL.stone[1]); }
    }
  }
  const wallOf = d => PAL[d.wall] || PAL.creme;
  const cols = (x0, x1, step) => { const n = Math.max(1, Math.floor((x1 - x0) / step)); return Array.from({ length: n }, (_, i) => Math.round(x0 + (i + 0.5) * (x1 - x0) / n)); };
  function chimInset(d, x0, x1, inset) { if (!d.chim) return inset; const c = d.chim[0]; return Math.max(0, Math.min(inset, c - x0 - 5, x1 - c - 5)); }

  // ---------- A2 das Städtchen: каменный цоколь, штукатурка с угловыми камнями, выступающий фахверковый этаж, черепица с фронтоном, ставни, фонарь, вывеска
  function homeA2(P, d, L) {
    const { W, H, base, door } = d, R = P.R, wall = wallOf(d), shop = d.style === 'shop';
    const fx0 = Math.max(5, Math.min(d.bx0 + 4, door - 24)), fx1 = Math.min(W - 5, Math.max(d.bx1 - 4, door + 24));
    const yPl = base - 5, yJ = base - 29, yU = yJ - 24, ux0 = fx0 - 2, ux1 = fx1 + 2;
    if (base < H) { P.shadow(fx0 - 2, base, fx1 + 3, 2); P.cobbles(door - 8, base, door + 8, H); }
    // крыша: высота — до трубы (fx.js пускает дым из точки chim), иначе по ширине
    const top = d.chim ? Math.max(2, Math.min(yU - 22, d.chim[1] + 7)) : Math.max(3, yU - Math.round((ux1 - ux0) * 0.5));
    const rx0 = ux0 - 4, rx1 = ux1 + 4, ins = chimInset(d, rx0, rx1, Math.round((yU - top) * 0.42));
    P.roof(rx0, rx1, top, yU, PAL.tile, ins);
    if (d.chim) P.chimney(d.chim[0], d.chim[1], Math.max(d.chim[1] + 9, top + 5), PAL.brick);
    // верхний этаж: фахверк
    P.plaster(ux0, yU + 2, ux1, yJ - 2, PAL.creme);
    const bays = cols(ux0, ux1, 19), bw = (ux1 - ux0) / bays.length;
    R(ux0, yU + 2, ux1 - ux0, 2, PAL.timber[2]); R(ux0, yJ - 4, ux1 - ux0, 2, PAL.timber[2]);
    for (let i = 0; i <= bays.length; i++) { const x = Math.min(ux1 - 2, Math.round(ux0 + i * bw)); R(x, yU + 2, 2, yJ - yU - 4, PAL.timber[2]); R(x, yU + 4, 1, yJ - yU - 8, PAL.timber[1]); }
    bays.forEach((cx, i) => { const xl = Math.round(cx - bw / 2) + 2, xr = Math.round(cx + bw / 2) - 1; for (let k = 0; k < 6; k++) { R(xl + k, yJ - 5 - k * 2, 1, 2, PAL.timber[2]); R(xr - k - 1, yJ - 5 - k * 2, 1, 2, PAL.timber[2]); }
      P.win(cx - 4, yU + 6, 8, 10, { frame: PAL.timber[3], sill: false, box: L }); });
    R(ux0 - 1, yU + 2, 1, yJ - yU - 2, OUT); R(ux1, yU + 2, 1, yJ - yU - 2, OUT);
    // фронтон над серединой (фахверк + окно)
    const gw = Math.max(14, Math.min(26, Math.round((ux1 - ux0) * 0.2))), gcx = Math.round((ux0 + ux1) / 2), gya = Math.max(top + 3, yU - Math.round(gw * 1.25));
    P.gable(gcx, gya, yU + 1, gw, PAL.tile, (Q, x0, y0, x1, y1) => { Q.plaster(x0, y0, x1, y1, PAL.creme); const c = (x1 >> 1);
      for (let y = y1 - 3; y > 2; y -= 1) { Q.R(c - 1 - (y1 - y), y, 1, 1, PAL.timber[2]); Q.R(c + (y1 - y), y, 1, 1, PAL.timber[2]); } Q.R(c - 1, 2, 2, y1, PAL.timber[2]); Q.R(0, y1 - 2, x1, 2, PAL.timber[2]);
      if (y1 > 16) Q.win(c - 4, y1 - 14, 8, 8, { frame: PAL.timber[3], sill: false }); });
    // балка выступа (Auskragung)
    R(fx0 - 4, yJ - 2, fx1 - fx0 + 8, 3, PAL.timber[2]); R(fx0 - 4, yJ - 2, fx1 - fx0 + 8, 1, PAL.timber[0]); R(fx0 - 4, yJ + 1, fx1 - fx0 + 8, 1, OUT);
    for (let x = fx0; x < fx1; x += 9) R(x, yJ + 1, 2, 2, PAL.timber[3]);
    // первый этаж: штукатурка, угловые камни, каменный цоколь
    P.plaster(fx0, yJ + 2, fx1, yPl, wall); R(fx0, yJ + 2, fx1 - fx0, 2, 'rgba(40,20,20,0.25)');
    for (let y = yJ + 3, k = 0; y < yPl; y += 4, k++) { R(fx0, y, k % 2 ? 4 : 6, 3, PAL.stone[1]); R(fx1 - (k % 2 ? 4 : 6), y, k % 2 ? 4 : 6, 3, PAL.stone[1]); R(fx0, y + 3, 6, 1, PAL.stone[3]); R(fx1 - 6, y + 3, 6, 1, PAL.stone[3]); }
    P.stones(fx0, yPl, fx1, base, PAL.stone); R(fx0, yPl, fx1 - fx0, 1, PAL.stone[0]);
    R(fx0 - 1, yJ + 2, 1, base - yJ - 2, OUT); R(fx1, yJ + 2, 1, base - yJ - 2, OUT);
    P.door(door, base, 11, 18, { arch: true, frame: PAL.stone[2] });
    const gws = cols(fx0 + 4, fx1 - 4, 18).filter(c => Math.abs(c - door) > 15);
    if (shop && gws.length) {                                        // Bäckerei: витрина с хлебом под маленьким навесом
      const c = gws.reduce((a, b) => (Math.abs(b - door) < Math.abs(a - door) ? b : a)), x = c - 9;
      R(x - 1, yJ + 7, 20, 14, OUT); R(x, yJ + 8, 18, 12, PAL.glass[2]); R(x, yJ + 8, 18, 3, PAL.glass[1]); R(x, yJ + 17, 18, 3, PAL.wood[2]);
      for (let k = 0; k < 4; k++) { R(x + 2 + k * 4, yJ + 15, 3, 2, '#d08a3a'); R(x + 2 + k * 4, yJ + 15, 3, 1, '#f0b860'); }
      R(x - 2, yJ + 21, 22, 2, PAL.stone[1]); P.awning(x - 2, x + 20, yJ + 4, 4, PAL.banner[0]); P.wins.push([x, yJ + 8, 18, 9]);
      gws.filter(o => o !== c).forEach(o => P.win(o - 4, yJ + 7, 8, 11, { sh: true, box: L }));
      P.sign(door - 9, yJ + 4, 'brezel', -1);
    } else gws.forEach(c => P.win(c - 4, yJ + 7, 8, 11, { sh: true, box: L }));
    P.lantern(door + 8, base - 23, 1);
    if (L) { P.flowers(fx0 + 1, base - 2, 8); P.flowers(fx1 - 9, base - 2, 8); }
    return { fx0: ux0 - 4, fx1: ux1 + 4, top, base, fl: [ux0, ux1, yU - 1, 4] };   // fl: гирлянда Neue Epoche (x0, x1, y, провис) — Выпуск 30.11 Д3
  }

  // ---------- B1 die Stadt: 2–3 этажа, руст первого этажа, кирпич или штукатурка, карнизы, высокие окна с сандриками, балкон, мансарда из сланца, уличные фонари
  function homeB1(P, d, L) {
    const { W, H, base, door } = d, R = P.R, shop = d.style === 'shop', brick = d.wall === 'ziegel', wall = wallOf(d);
    const fx0 = Math.max(8, Math.min(d.bx0 + 2, door - 24)), fx1 = Math.min(W - 8, Math.max(d.bx1 - 2, door + 24));
    const up2 = base - 2 >= 26 + 2 + 22 + 2 + 21 + 3 + 16 + (d.chim ? Math.max(0, 6 - d.chim[1]) : 0);
    const yG = base - 26, y2 = yG - 24, y3 = up2 ? y2 - 23 : y2, yC = y3 - 3;
    const floor = (y0, y1) => (brick ? P.bricks(fx0, y0, fx1, y1, PAL.brick) : P.plaster(fx0, y0, fx1, y1, wall));
    // мансарда
    const rt = d.chim ? Math.max(2, Math.min(yC - 12, Math.max(yC - 34, d.chim[1] + 6))) : Math.max(2, yC - 22), rm = yC - Math.round((yC - rt) * 0.62);
    P.roof(fx0 + 1, fx1 - 1, rt, rm + 1, PAL.slate, chimInset(d, fx0 + 1, fx1 - 1, Math.round((rm - rt) * 1.1)), { slate: 1 });
    P.roof(fx0 - 2, fx1 + 2, rm, yC, PAL.slate, 3, { slate: 1 });
    if (d.chim) P.chimney(d.chim[0], d.chim[1], Math.max(d.chim[1] + 8, rt + 4), PAL.brick);
    const C = cols(fx0 + 2, fx1 - 2, 16);
    if (yC - rm >= 11) C.forEach((c, i) => { if (i % 2 && C.length > 3) return; P.box(c - 4, rm + 2, 9, yC - rm - 2, PAL.slate[1]); P.win(c - 2, rm + 4, 5, Math.max(4, yC - rm - 7), { frame: '#f3ead6', sill: false }); R(c - 5, rm + 1, 11, 1, OUT); R(c - 4, rm, 9, 1, PAL.slate[4]); });
    // этажи
    floor(y3, yG - 2); if (up2) { R(fx0 - 2, y2 - 2, fx1 - fx0 + 4, 2, PAL.stone[1]); R(fx0 - 2, y2, fx1 - fx0 + 4, 1, PAL.stone[3]); }
    R(fx0 - 3, yC, fx1 - fx0 + 6, 3, PAL.stone[1]); R(fx0 - 3, yC, fx1 - fx0 + 6, 1, PAL.stone[0]); for (let x = fx0 - 2; x < fx1 + 2; x += 2) R(x, yC + 3, 1, 1, PAL.stone[3]);
    R(fx0 - 1, y3, 1, base - y3, OUT); R(fx1, y3, 1, base - y3, OUT);
    if (!brick) for (let y = yC + 4, k = 0; y < yG - 2; y += 4, k++) { R(fx0, y, k % 2 ? 3 : 5, 3, PAL.stone[1]); R(fx1 - (k % 2 ? 3 : 5), y, k % 2 ? 3 : 5, 3, PAL.stone[1]); }
    const mid = C.reduce((a, b) => (Math.abs(b - (fx0 + fx1) / 2) < Math.abs(a - (fx0 + fx1) / 2) ? b : a), C[0]);
    [[y2, 13], up2 ? [y3, 12] : null].forEach(f => { if (!f) return; const [yy, wh] = f;
      C.forEach(c => { const bal = yy === y2 && c === mid && C.length >= 3;
        R(c - 6, yy + 1, 12, 2, PAL.stone[1]); R(c - 5, yy, 10, 1, PAL.stone[0]); R(c - 6, yy + 3, 12, 1, PAL.stone[3]);
        P.win(c - 4, yy + 5, 8, bal ? 18 : wh, { frame: '#f3ead6', sill: !bal, box: L && !bal }); }); });
    if (C.length >= 3) { P.balcony(mid - 10, mid + 11, yG - 3); if (L) P.flowers(mid - 9, yG - 5, 19); }
    // первый этаж: руст, карниз, дверь с фрамугой, витрины
    R(fx0 - 2, yG - 2, fx1 - fx0 + 4, 2, PAL.stone[0]); R(fx0 - 2, yG, fx1 - fx0 + 4, 1, OUT);
    P.stones(fx0, yG + 1, fx1, base, PAL.stone, true); for (let y = yG + 5; y < base; y += 5) R(fx0, y, fx1 - fx0, 1, PAL.stone[4]);
    P.door(door, base, 12, 20, { fan: true, frame: PAL.stone[1] });
    const gws = C.filter(c => Math.abs(c - door) > 14);
    if (shop) { gws.forEach(c => { const x = c - 7; R(x - 1, yG + 6, 16, 17, OUT); R(x, yG + 7, 14, 15, PAL.glass[2]); R(x, yG + 7, 14, 4, PAL.glass[1]); R(x, yG + 18, 14, 4, PAL.wood[2]);
        for (let k = 0; k < 3; k++) { R(x + 1 + k * 4, yG + 16, 4, 2, '#d08a3a'); R(x + 2 + k * 4, yG + 15, 2, 1, '#f0b860'); } P.wins.push([x, yG + 7, 14, 9]); });
      P.awning(fx0 + 1, fx1 - 1, yG + 1, 5, PAL.banner[0]); P.sign(fx0 - 1, yG - 11, 'brezel', -1); }   // вывеска-крендель на углу, над тротуаром
    else gws.forEach(c => P.win(c - 4, yG + 6, 8, 12, { frame: '#f3ead6', arch: true, bg: PAL.stone[2] }));
    P.lantern(door + 8, base - 25, 1);
    if (fx0 >= 7 && !shop) P.lamp(fx0 - 4, Math.min(H, base + 1), 32); if (W - fx1 >= 7) P.lamp(fx1 + 4, Math.min(H, base + 1), 32);
    return { fx0: fx0 - 3, fx1: fx1 + 3, top: rt, base, fl: [fx0, fx1, yC + 2, 2] };
  }

  // доп. кисти для гильдии и церкви
  function extra(P) {
    const R = P.R;
    P.lancet = (x, y, w, h, bg, o = {}) => { R(x - 1, y - 1, w + 2, h + 2, OUT); R(x, y, w, h, PAL.glass[2]); R(x, y, w, 3, PAL.glass[1]); R(x + (w >> 1), y, 1, h, o.frame || PAL.stone[1]); R(x, y + (h >> 1), w, 1, o.frame || PAL.stone[1]);
      const k = (w + 2) >> 1; for (let j = 0; j < k; j++) { const c = k - j - (o.round ? (j < 2 ? 0 : 1) : 0); if (c <= 0) continue; R(x - 1, y - 1 + j, c - (o.round ? 0 : 0), 1, bg); R(x + w + 1 - c, y - 1 + j, c, 1, bg); R(x - 1 + c, y - 1 + j, 1, 1, OUT); R(x + w - c, y - 1 + j, 1, 1, OUT); }
      R(x - 2, y + h + 1, w + 4, 2, PAL.stone[1]); P.wins.push([x, y + 2, w, h - 2]); };
    P.rose = (cx, cy, r) => { for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) { const q = Math.hypot(x, y); if (q > r + 0.6) continue;
        const a = Math.atan2(y, x), sp = Math.abs(Math.sin(a * 4)) < 0.25; R(cx + x, cy + y, 1, 1, q > r - 0.6 ? OUT : q > r - 1.6 ? PAL.stone[1] : q < 1.5 ? '#ffd23f' : sp ? PAL.stone[1] : (Math.floor(q) % 2 ? PAL.glass[1] : PAL.banner[0])); }
      P.wins.push([cx - r + 2, cy - r + 2, 2 * r - 3, 2 * r - 3]); };
    P.arch = (x, yb, w, h, fill, frame) => { R(x - 2, yb - h - 2, w + 4, h + 2, frame); R(x - 1, yb - h - 1, w + 2, h + 1, OUT); R(x, yb - h, w, h, fill);
      const k = w >> 1; for (let j = 0; j < Math.min(k, 4); j++) { const c = [3, 2, 1, 1][j] || 0; R(x, yb - h + j, c, 1, frame); R(x + w - c, yb - h + j, c, 1, frame); R(x + c, yb - h + j, 1, 1, OUT); R(x + w - c - 1, yb - h + j, 1, 1, OUT); } };
    P.spire = (cx, yt, yb, hw, p) => { for (let y = yt; y <= yb; y++) { const t = (y - yt) / Math.max(1, yb - yt), h = Math.max(0, Math.round(hw * t)); R(cx - h - 1, y, h * 2 + 2, 1, OUT); if (h > 0) { R(cx - h, y, h, 1, p[3]); R(cx, y, h, 1, p[1]); if ((y - yt) % 4 === 3) R(cx - h, y, h * 2, 1, p[4]); } } };
    P.cross = (cx, y) => { R(cx - 1, y - 7, 2, 8, OUT); R(cx - 3, y - 5, 6, 2, OUT); R(cx, y - 6, 1, 6, '#ffd23f'); R(cx - 2, y - 4, 4, 1, '#ffd23f'); };
    return P;
  }

  // ---------- das Gildenhaus
  function guildA2(P, d, L) {
    extra(P); const { W, H, base, door } = d, R = P.R, fx0 = 8, fx1 = W - 8, yG = base - 32, yU = yG - 28;
    const top = Math.max(16, yU - 44), ins = Math.round((yU - top) * 0.45);
    P.roof(fx0 - 6, fx1 + 6, top, yU, PAL.tile, ins);
    // дозорная башенка на коньке: колокол + шпиль из сланца + флаг
    const tc = door, tt = Math.max(13, top - 6); P.stones(tc - 6, tt, tc + 6, top + 8, PAL.sand); P.box(tc - 7, tt - 1, 14, 2, PAL.sand[3]); R(tc - 7, tt, 1, top + 8 - tt, OUT); R(tc + 6, tt, 1, top + 8 - tt, OUT);
    P.arch(tc - 3, top + 6, 6, 7, '#3a2a2a', PAL.sand[2]); R(tc - 1, top + 2, 2, 3, '#ffd23f'); P.spire(tc, Math.max(1, tt - 12), tt - 1, 8, PAL.slate); P.flag(tc, Math.max(0, tt - 26), PAL.banner);
    // верхний этаж: фахверк + знамёна гильдии
    P.plaster(fx0, yU + 1, fx1, yG - 2, PAL.creme); R(fx0, yU + 1, fx1 - fx0, 2, PAL.timber[2]); R(fx0, yG - 4, fx1 - fx0, 2, PAL.timber[2]);
    const C = cols(fx0, fx1, 21); C.forEach((c, i) => { R(c - 11, yU + 1, 2, yG - yU - 3, PAL.timber[2]); P.win(c - 4, yU + 7, 8, 11, { frame: PAL.timber[3], sill: false, box: L }); for (let k = 0; k < 5; k++) { R(c - 9 + k, yG - 5 - k * 2, 1, 2, PAL.timber[2]); R(c + 8 - k, yG - 5 - k * 2, 1, 2, PAL.timber[2]); } });
    R(fx1 - 2, yU + 1, 2, yG - yU - 3, PAL.timber[2]); R(fx0 - 1, yU + 1, 1, yG - yU, OUT); R(fx1, yU + 1, 1, yG - yU, OUT);
    [C[0] + 10, C[C.length - 1] - 10].forEach(x => P.banner(x - 3, yU + 4, 7, 16, PAL.banner, true));
    R(fx0 - 3, yG - 2, fx1 - fx0 + 6, 3, PAL.timber[2]); R(fx0 - 3, yG - 2, fx1 - fx0 + 6, 1, PAL.timber[0]); R(fx0 - 3, yG + 1, fx1 - fx0 + 6, 1, OUT);
    // первый этаж: тёсаный камень, аркада, портал с гербом
    P.stones(fx0, yG + 2, fx1, base, PAL.sand, true); R(fx0 - 1, yG + 2, 1, base - yG - 2, OUT); R(fx1, yG + 2, 1, base - yG - 2, OUT);
    [door - 34, door - 20, door + 14, door + 28].forEach(x => { if (x > fx0 + 1 && x + 9 < fx1 - 1) P.arch(x - 2, base, 9, 20, '#4a3530', PAL.sand[1]); });
    P.door(door, base, 14, 22, { arch: true, frame: PAL.sand[1] }); P.sign(door - 6, yG + 1, 'gilde', 1);
    P.lantern(door - 11, base - 26, -1); P.lantern(door + 11, base - 26, 1);
    if (L) { P.flag(fx0 + 2, yU - 13, PAL.banner); P.flag(fx1 - 3, yU - 13, PAL.banner); P.flowers(fx0 + 2, base - 2, 10); P.flowers(fx1 - 12, base - 2, 10); }
    return { fx0: fx0 - 6, fx1: fx1 + 6, top: tt - 12, base, fl: [fx0, fx1, yU - 1, 4] };
  }
  function guildB1(P, d, L) {
    extra(P); const { W, H, base, door } = d, R = P.R, fx0 = 9, fx1 = W - 9, yG = base - 28, y2 = yG - 25, y3 = y2 - 23, yC = y3 - 3, rx0 = door - 22, rx1 = door + 22;
    // крыша из сланца + медный купол с фонарём + флаги
    const rt = Math.max(16, yC - 26); P.roof(fx0 - 2, fx1 + 2, rt, yC, PAL.slate, Math.round((yC - rt) * 0.8), { slate: 1 });
    const dt = Math.max(5, rt - 9); for (let y = dt; y < rt + 6; y++) { const t = (y - dt) / (rt + 6 - dt), h = Math.round(4 + 7 * Math.sqrt(t)); R(door - h - 1, y, 2 * h + 2, 1, OUT); R(door - h, y, h, 1, PAL.copper[2]); R(door, y, h, 1, PAL.copper[1]); }
    P.box(door - 3, dt - 7, 6, 8, PAL.creme[1]); R(door - 1, dt - 5, 2, 3, PAL.warm[1]); P.flag(door, Math.max(0, dt - 21), PAL.banner);
    // этажи: светлая штукатурка, угловой руст; ризалит по центру
    P.plaster(fx0, y3, fx1, yG - 2, PAL.creme); P.plaster(rx0, y3, rx1, yG - 2, ['#fffaf0', '#fff4dc', '#f8ead0', '#e6d0aa', '#cdb58c']);
    R(rx0 - 1, y3, 1, yG - y3, OUT); R(rx1, y3, 1, yG - y3, OUT);
    for (let y = y3 + 1, k = 0; y < yG - 2; y += 4, k++) [fx0, rx0, rx1 - (k % 2 ? 3 : 5), fx1 - (k % 2 ? 3 : 5)].forEach(x => R(x, y, k % 2 ? 3 : 5, 3, PAL.stone[1]));
    R(fx0 - 3, yC, fx1 - fx0 + 6, 3, PAL.stone[1]); R(fx0 - 3, yC, fx1 - fx0 + 6, 1, PAL.stone[0]); for (let x = fx0 - 2; x < fx1 + 2; x += 2) R(x, yC + 3, 1, 1, PAL.stone[3]);
    R(fx0 - 2, y2 - 2, fx1 - fx0 + 4, 2, PAL.stone[1]); R(fx0 - 1, y3, 1, base - y3, OUT); R(fx1, y3, 1, base - y3, OUT);
    P.gable(door, yC - 20, yC + 1, rx1 - door + 2, PAL.stone, (Q, x0, y0, x1, y1) => { Q.R(x0, y0, x1, y1, PAL.stone[1]); const c = x1 >> 1; Q.R(c - 3, y1 - 10, 6, 7, PAL.banner[0]); Q.R(c - 1, y1 - 9, 2, 5, '#ffd23f'); Q.R(c - 2, y1 - 8, 4, 2, '#ffd23f'); }, 2);
    const C = cols(fx0 + 2, fx1 - 2, 15);
    [[y2, 14], [y3, 13]].forEach(([yy, wh]) => C.forEach(c => { const mid = Math.abs(c - door) < 8;
      R(c - 6, yy + 1, 12, 2, PAL.stone[1]); if (yy === y2) { R(c - 5, yy - 1, 10, 1, PAL.stone[1]); R(c - 3, yy - 2, 6, 1, PAL.stone[1]); }
      P.win(c - 4, yy + 4, 8, mid && yy === y2 ? 19 : wh, { frame: '#f3ead6', sill: !(mid && yy === y2), box: L && !mid }); }));
    P.balcony(door - 12, door + 13, yG - 3); if (L) P.flowers(door - 11, yG - 5, 23);
    R(fx0 - 2, yG - 2, fx1 - fx0 + 4, 2, PAL.stone[0]); R(fx0 - 2, yG, fx1 - fx0 + 4, 1, OUT);
    P.stones(fx0, yG + 1, fx1, base, PAL.stone, true); for (let y = yG + 5; y < base; y += 5) R(fx0, y, fx1 - fx0, 1, PAL.stone[4]);
    [door - 11, door + 9].forEach(x => { P.box(x, yG + 1, 4, base - yG - 2, PAL.stone[0]); R(x - 1, yG + 1, 6, 2, PAL.stone[1]); R(x - 1, base - 3, 6, 2, PAL.stone[2]); });
    P.door(door, base, 14, 21, { fan: true, frame: PAL.stone[1] });
    C.filter(c => Math.abs(c - door) > 16).forEach(c => P.win(c - 4, yG + 6, 8, 12, { frame: '#f3ead6', arch: true, bg: PAL.stone[2] }));
    P.lamp(fx0 - 5, H, 32); P.lamp(fx1 + 5, H, 32); P.flag(fx0 + 1, yC - 14, PAL.banner); P.flag(fx1 - 2, yC - 14, PAL.banner);
    return { fx0: fx0 - 3, fx1: fx1 + 3, top: dt - 7, base, fl: [fx0, fx1, yC + 2, 2] };
  }

  // ---------- die Kirche
  function churchA2(P, d, L) {             // романская: песчаник, колокольня с шатром, фронтон с розой, портал с арками, черепица
    extra(P); const { W, H, base, door } = d, R = P.R, nx0 = Math.max(18, door - 40), nx1 = Math.min(W - 24, door + 40), yN = base - 64, tx0 = nx1 + 1, tx1 = W - 3, ty = 30;
    R(4, base - 38, nx0 - 3, 1, OUT); P.roof(3, nx0 + 4, base - 50, base - 38, PAL.tile, 6); P.stones(5, base - 37, nx0, base, PAL.sand, true); R(4, base - 37, 1, 37, OUT);
    P.lancet(9, base - 30, 5, 14, PAL.sand[2], { round: 1 });
    P.roof(nx0 - 3, nx1 + 3, yN - 42, yN, PAL.tile, 40);                 // скаты нефа за фронтоном
    P.stones(nx0, yN, nx1, base, PAL.sand, true); R(nx0 - 1, yN, 1, base - yN, OUT); R(nx1, yN, 1, base - yN, OUT);
    P.gable(door, yN - 40, yN + 1, nx1 - door + 1, PAL.tile, (Q, x0, y0, x1, y1) => { Q.stones(x0, y0, x1, y1, PAL.sand, true); }, 3);
    extra(P); P.rose(door, yN - 14, 7);
    for (let x = nx0 + 1; x < nx1 - 1; x += 3) { R(x, yN, 2, 2, PAL.sand[1]); R(x, yN + 2, 2, 1, PAL.sand[4]); }
    [nx0 + 9, nx1 - 15].forEach(x => P.lancet(x, yN + 12, 6, 20, PAL.sand[2], { round: 1 }));
    P.arch(door - 12, base - 1, 24, 32, PAL.sand[1], PAL.sand[0]); P.arch(door - 9, base - 1, 18, 28, PAL.sand[2], PAL.sand[1]); P.door(door, base, 13, 23, { arch: true, frame: PAL.sand[3] });
    // колокольня
    P.stones(tx0, ty, tx1, base, PAL.sand, true); R(tx0 - 1, ty, 1, base - ty, OUT); R(tx1, ty, 1, base - ty, OUT); R(tx0 - 1, ty, tx1 - tx0 + 2, 2, PAL.sand[0]);
    const tc = (tx0 + tx1) >> 1; P.arch(tc - 5, ty + 16, 4, 10, '#3a2a2a', PAL.sand[1]); P.arch(tc + 1, ty + 16, 4, 10, '#3a2a2a', PAL.sand[1]); R(tc - 1, ty + 8, 2, 3, '#ffd23f');
    P.lancet(tc - 2, ty + 34, 4, 12, PAL.sand[2], { round: 1 }); P.lancet(tc - 2, ty + 60, 4, 12, PAL.sand[2], { round: 1 });
    P.spire(tc, 6, ty, ((tx1 - tx0) >> 1) + 1, PAL.slate); P.cross(tc, 6);
    if (L) { P.flowers(door - 22, base - 2, 8); P.flowers(door + 14, base - 2, 8); P.banner(nx0 + 3, yN + 2, 6, 12, PAL.banner, true); }
    return { fx0: 3, fx1: tx1 + 1, top: 0, base, fl: [nx0, nx1, yN + 1, 2] };
  }
  function churchB1(P, d, L) {             // кирпичная готика: башня над порталом с медным шпилем, контрфорсы, стрельчатые окна, роза, сланец
    extra(P); const { W, H, base, door } = d, R = P.R, nx0 = 6, nx1 = W - 6, yN = base - 72, tx0 = door - 15, tx1 = door + 15, ty = 46;
    P.roof(nx0 - 2, nx1 + 2, yN - 26, yN, PAL.slate, 20, { slate: 1 });
    P.bricks(nx0, yN, nx1, base, PAL.brick); R(nx0 - 1, yN, 1, base - yN, OUT); R(nx1, yN, 1, base - yN, OUT); R(nx0 - 2, yN, nx1 - nx0 + 4, 2, PAL.stone[1]);
    for (let x = nx0; x < nx1; x += 18) { if (x > tx0 - 6 && x < tx1 + 2) continue; P.box(x, yN + 6, 5, base - yN - 6, PAL.stone[2]); R(x + 1, yN + 2, 3, 4, PAL.stone[1]); R(x + 2, yN - 2, 1, 4, OUT);
      const wx = x + 7; if (wx + 7 < nx1 - 1 && (wx + 7 < tx0 - 1 || wx > tx1 + 1)) P.lancet(wx, yN + 14, 7, 36, PAL.brick[2]); }
    P.bricks(tx0, ty, tx1, base, PAL.brick); R(tx0 - 1, ty, 1, base - ty, OUT); R(tx1, ty, 1, base - ty, OUT);
    [tx0, tx1 - 3].forEach(x => { R(x, ty, 3, base - ty, PAL.stone[2]); R(x, ty, 1, base - ty, PAL.stone[1]); });
    R(tx0 - 2, ty, tx1 - tx0 + 4, 3, PAL.stone[1]); R(tx0 - 2, ty, tx1 - tx0 + 4, 1, OUT);
    P.spire(door, 4, ty, ((tx1 - tx0) >> 1) - 1, PAL.copper); P.cross(door, 4);
    for (const x of [tx0 - 1, tx1 + 1]) { R(x - 1, ty - 9, 3, 9, OUT); R(x, ty - 8, 1, 8, PAL.stone[1]); }
    P.lancet(door - 4, ty + 8, 8, 18, PAL.brick[2]); P.rose(door, ty + 40, 8);
    P.arch(door - 10, base - 1, 20, 30, PAL.stone[1], PAL.stone[0]); P.lancet(door - 7, base - 29, 14, 4, PAL.stone[1]); P.door(door, base, 13, 22, { arch: true, frame: PAL.stone[2] });
    if (L) { P.banner(tx0 + 4, ty + 60, 6, 14, PAL.banner, true); P.banner(tx1 - 10, ty + 60, 6, 14, PAL.banner, true); P.flowers(door - 24, base - 2, 9); P.flowers(door + 15, base - 2, 9); }
    P.lamp(3, H, 30); P.lamp(W - 4, H, 30);
    return { fx0: nx0 - 2, fx1: nx1 + 2, top: 0, base, fl: [nx0, nx1, yN + 2, 2] };
  }

  // ---------- леса (Gerüst) для катсцены: стойки, настилы, раскосы — поверх фасада
  function scaffold(P, f) {
    const R = P.R, y0 = Math.max(0, f.top + 6), y1 = f.base;
    for (let x = f.fx0 + 2; x <= f.fx1 - 2; x += 14) { R(x, y0, 2, y1 - y0, PAL.wood[2]); R(x, y0, 1, y1 - y0, PAL.wood[1]); R(x - 1, y0, 1, y1 - y0, OUT); }
    for (let y = y1 - 16; y > y0; y -= 18) { R(f.fx0, y, f.fx1 - f.fx0, 3, PAL.wood[1]); R(f.fx0, y, f.fx1 - f.fx0, 1, PAL.wood[0]); R(f.fx0, y + 3, f.fx1 - f.fx0, 1, OUT);
      for (let x = f.fx0 + 2; x + 14 <= f.fx1; x += 28) for (let k = 0; k < 14; k++) R(x + k, y + 4 + Math.round(k * 1.0), 1, 1, PAL.wood[3]); }
  }

  // ---------- порт на континенте (A2 der Hafen, B1 die Werft) и корабли у причала (Kogge, Fregatte)
  function portArt(ep) {
    const [c, g] = cv(22, 14), P = extra(Brush(g, 77 + ep)), R = P.R;
    R(0, 9, 22, 2, PAL.stone[2]); R(0, 9, 22, 1, PAL.stone[0]); R(0, 11, 22, 1, OUT); for (let x = 1; x < 22; x += 5) R(x, 12, 2, 2, PAL.wood[3]);
    if (ep === 1) { P.box(2, 4, 9, 6, PAL.creme[2]); P.roof(1, 12, 1, 4, PAL.tile, 3); R(5, 6, 2, 3, PAL.wood[3]);
      R(15, 1, 1, 9, PAL.wood[3]); R(15, 1, 6, 1, PAL.wood[2]); R(20, 2, 1, 4, OUT); P.box(18, 5, 4, 4, PAL.wood[1]); R(13, 7, 2, 2, PAL.wood[1]); }
    else { P.box(1, 3, 10, 7, PAL.brick[2]); P.roof(0, 12, 0, 3, PAL.slate, 2, { slate: 1 }); R(3, 5, 2, 2, PAL.glass[1]); R(7, 5, 2, 2, PAL.glass[1]);
      R(12, 6, 9, 3, PAL.wood[2]); for (let x = 13; x < 21; x += 2) R(x, 4, 1, 3, PAL.wood[3]); R(17, 0, 1, 9, PAL.iron[1]); R(13, 0, 8, 1, PAL.iron[2]); R(14, 1, 1, 3, OUT); }
    return up(c);
  }
  function shipArt(ep) {
    const [c, g] = cv(14, 11), P = Brush(g, 91 + ep), R = P.R;
    R(1, 7, 12, 2, PAL.wood[2]); R(2, 9, 10, 1, PAL.wood[3]); R(0, 6, 14, 1, OUT); R(1, 7, 1, 2, OUT); R(12, 7, 1, 2, OUT);
    if (ep === 1) { R(6, 0, 1, 7, OUT); R(3, 1, 7, 4, '#f2e6c8'); R(6, 1, 1, 4, PAL.banner[0]); R(3, 3, 7, 1, PAL.banner[0]); R(0, 5, 3, 1, PAL.wood[2]); R(11, 5, 3, 1, PAL.wood[2]); }
    else { [3, 7, 11].forEach((x, i) => { R(x, i === 1 ? 0 : 1, 1, 6 - (i === 1 ? -1 : 0), OUT); R(x - 2, 2, 5, 2, '#f2e6c8'); R(x - 1, 4, 3, 1, '#f2e6c8'); }); R(1, 6, 12, 1, '#3a5a8a'); R(7, 0, 2, 1, PAL.banner[0]); }
    return up(c);
  }
  function up(c) { const [o, g] = cv(c.width * 3, c.height * 3); g.drawImage(c, 0, 0, c.width * 3, c.height * 3); return o; }

  // ---------- сборка текстур: арт, окна для ночи, леса
  const PAINT = { home: [homeA2, homeB1], shop: [homeA2, homeB1], guild: [guildA2, guildB1], church: [churchA2, churchB1] };
  const FMAP = {};
  function paint(b, d, i, L, src) {
    const [c, g] = cv(d.W, d.H), P = Brush(g, hash(b.id + ':' + i)); lot(P, d, i, src);
    const f = (PAINT[b.style] || PAINT.home)[i - 1](P, d, L);
    const [gc, gg] = cv(d.W, d.H); P.wins.forEach(([x, y, w, h]) => { gg.fillStyle = PAL.warm[1]; gg.fillRect(x, y, w, h); gg.fillStyle = PAL.warm[0]; gg.fillRect(x, y, w, Math.min(2, h)); });
    const [sc2, sg] = cv(d.W, d.H); scaffold(Brush(sg, 5), f);
    return { art: c, glow: gc, scaf: sc2, f };
  }
  const add = (sc, k, c) => { const t = sc.textures.addCanvas(k, c); try { t.setFilter(Phaser.Textures.FilterMode.NEAREST); } catch (e) {} return t; };
  function texFor(sc, b, d, i, L) {
    const k = 'eb_' + b.id + '_' + EPS[i] + (L ? 'L' : '');
    if (!sc.textures.exists(k)) { const src = sc.textures.exists('town_bg') ? sc.textures.get('town_bg').getSourceImage() : null, r = paint(b, d, i, L, src);
      add(sc, k, r.art); add(sc, k + '_g', r.glow); add(sc, k + '_s', r.scaf); FMAP[k] = r.f; }
    return k;
  }
  const depthOf = (sc, b) => (b.ref === 'house:0' && sc.house ? sc.house.depth + 0.02 : -9.45);   // Elternhaus — над его спрайтом; дома town_bg — над фоном и ветром (-9.5), под всем остальным

  // ---------- деревня (сцена Yard)
  const yard = () => { try { const s = window.game && game.scene.getScene('Yard'); return s && s.sys.isActive() && s.__eb ? s : null; } catch (e) { return null; } };
  function dOf(sc, b) { const S = sc.__eb; if (!S.d[b.id]) S.d[b.id] = geo(b, sc.cache.json.get('town') || {}); return S.d[b.id]; }
  // «Запекание» (FPS): новый вид пишется прямо в GPU-текстуру town_bg (Elternhaus — в текстуру своего спрайта v3_house) через texSubImage2D —
  // лишних картинок на кадр нет. Картинка поверх — только на время стройки в катсцене и если нет WebGL (canvas-рендер). A1 = оригинал из картинки.
  const BAKED = {};                                                  // id -> уровень, что сейчас в текстуре (текстура общая для всех входов в деревню)
  const GLR = () => { try { const r = window.game && game.renderer; return r && r.gl && r.glTextureUnits && r.glWrapper ? r : null; } catch (e) { return null; } };
  function bake(sc, b, d, i, k) {
    const r = GLR(); if (!r) return false;
    try {
      const key = b.ref === 'house:0' ? 'v3_house' : 'town_bg', T = sc.textures.get(key), src = T && T.source && T.source[0], wrap = src && src.glTexture; if (!wrap || !wrap.webGLTexture) return false;
      let ox = d.ax, oy = d.ay; if (key === 'v3_house') { const h = sc.house; if (!h) return false; ox = d.ax - Math.round(h.x - h.displayWidth * h.originX); oy = d.ay - Math.round(h.y - h.displayHeight * h.originY); }
      const w = Math.min(d.W * 3, src.width - ox), h = Math.min(d.H * 3, src.height - oy); if (ox < 0 || oy < 0 || w <= 0 || h <= 0) return false;
      const [c, g] = cv(w, h);
      if (i > 0) g.drawImage(sc.textures.get(k).getSourceImage(), 0, 0, w / 3, h / 3, 0, 0, w, h); else g.drawImage(T.getSourceImage(), ox, oy, w, h, 0, 0, w, h);
      const gl = r.gl; r.glTextureUnits.bind(wrap, 0, true); r.glWrapper.updateTexturing({ texturing: { flipY: !!wrap.flipY, premultiplyAlpha: !!wrap.pma } });
      gl.texSubImage2D(gl.TEXTURE_2D, 0, ox, wrap.flipY ? src.height - oy - h : oy, gl.RGBA, gl.UNSIGNED_BYTE, c);
      return true;
    } catch (e) { console.warn('EpochBuild bake', e); return false; }
  }
  function onRestore() { try { const r = GLR(); if (r && r.on && !r.__ebR) { r.__ebR = 1; r.on('restorewebgl', () => { Object.keys(BAKED).forEach(k => delete BAKED[k]); const sc = yard(); if (sc) { Object.values(sc.__eb.on).forEach(e => { if (e.img) e.img.destroy(); e.glow.destroy(); }); sc.__eb.on = {}; refresh(sc); } }); } } catch (e) {} }   // GPU-контекст потерян -> текстура снова оригинал -> запечь заново
  // ветер anim.js (кроны/цветы — копии пикселей town_bg на -9.5) над перерисованным домом не качаем: там уже другой арт
  function hideWind(sc) {
    const S = sc.__eb; if (!S) return;
    (sc.children.list || []).forEach(o => { if (!o.texture || o.texture.key !== 'afx_wind') return;
      if (o.__ebHid && !S.on[o.__ebHid]) { o.__ebHid = null; o.setVisible(true); return; }
      if (o.__ebHid || !o.visible) return; const r = o.getBounds();
      for (const id in S.on) { const d = S.d[id]; if (d && r.x < d.ax + d.W * 3 - 6 && r.right > d.ax + 6 && r.y < d.ay + d.H * 3 - 6 && r.bottom > d.ay + 6) { o.__ebHid = id; o.setVisible(false); break; } } });
  }
  function show(sc, b, i) {
    const S = sc && sc.__eb; if (!S) return; const d = dOf(sc, b); if (!d) return;
    const cur = S.on[b.id], L = lux(b, i);
    if (i <= 0) { if (cur) { if (cur.img) cur.img.destroy(); cur.glow.destroy(); delete S.on[b.id]; reflag(sc, b.id); } if (BAKED[b.id]) { bake(sc, b, d, 0, null); BAKED[b.id] = 0; } hideWind(sc); return; }
    if (cur && cur.i === i && cur.L === L) return;
    const k = texFor(sc, b, d, i, L), dep = depthOf(sc, b), mark = EPS[i] + (L ? 'L' : '');
    const baked = BAKED[b.id] === mark || bake(sc, b, d, i, k); if (baked) BAKED[b.id] = mark;
    let img = null; if (!baked) { img = sc.add.image(d.ax, d.ay, k).setOrigin(0, 0).setScale(3).setDepth(dep); img.ebId = b.id; img.ebLook = EPS[i]; }
    const glow = sc.add.image(d.ax, d.ay, k + '_g').setOrigin(0, 0).setScale(3).setDepth(cur ? cur.glow.depth : dep + 0.001).setVisible(cur ? cur.glow.visible : false).setAlpha(cur ? cur.glow.alpha : 0); glow.ebGlow = b.id;
    if (cur) { if (cur.img) cur.img.destroy(); cur.glow.destroy(); }
    S.on[b.id] = { img, glow, i, L, k, baked }; commit(b.id, i); hidePlus(sc); syncWin(sc); hideWind(sc); reflag(sc, b.id);
  }
  // Выпуск 30.11 Д3: гирлянда Neue Epoche (epoch.js) — по карнизу нового вида; линия в мировых px [x0, x1, y, провис]
  function flagLine(sc, id) { const S = sc && sc.__eb, e = S && S.on[id], d = S && S.d[id], f = e && FMAP[e.k]; if (!f || !f.fl || !d) return null; return [d.ax + f.fl[0] * 3, d.ax + f.fl[1] * 3, d.ay + f.fl[2] * 3, f.fl[3] * 3]; }
  function reflag(sc, id) { try { if (window.Epoch && Epoch.redecorate) Epoch.redecorate(sc, id); } catch (e) {} }
  // fx.js: окна старых домов светятся ночью кусками fx_win над домом — над перерисованным домом их заменяет свечение его новых окон
  function syncWin(sc) {
    const S = sc.__eb; if (!S) return;
    (sc.children.list || []).forEach(o => {
      if (o.__ebP || !o.texture || o.texture.key !== 'fx_win') return; o.__ebP = 1;
      const bx = o.getBounds(), hit = BJ.buildings.find(b => { const d = dOf(sc, b); return d && bx.x < d.ax + d.W * 3 - 6 && bx.right > d.ax + 6 && bx.y < d.ay + d.H * 3 - 6 && bx.bottom > d.ay + 6; });
      if (!hit) return; o.__ebId = hit.id; const v0 = o.setVisible, a0 = o.setAlpha;
      o.setVisible = function (v) { const e = sc.__eb && sc.__eb.on[this.__ebId]; if (e) { v0.call(this, false); e.glow.setDepth(this.depth).setVisible(!!v && (!e.img || e.img.visible)); return this; } return v0.call(this, v); };
      o.setAlpha = function (a) { const e = sc.__eb && sc.__eb.on[this.__ebId]; if (e) e.glow.setAlpha(a); return a0.call(this, a); };
      if (S.on[hit.id]) o.setVisible(o.visible);
    });
  }
  // town_plus.js «verbessert» (ящики, доски на фасаде старого дома) — над новым видом прячется: украшения нового вида рисует его «роскошь»
  function hidePlus(sc) {
    const S = sc.__eb; if (!S) return; const hide = {}; BJ.buildings.forEach(b => { if (b.plus && S.on[b.id]) hide[b.plus] = 1; });
    (sc.children.list || []).forEach(o => { if (o.townPlus && hide[o.townPlus] && o.visible) o.setVisible(false); });
  }
  const wait = (sc, ms) => new Promise(res => sc.time.delayedCall(ms, res));
  function puff(sc, d, f) {                                          // пыль стройки (квадратики 6 px, 4 кадра) + искры молотка
    const y = d.ay + f.base * 3 - 12;
    for (let k = 0; k < 16; k++) {
      const x = d.ax + (f.fx0 + Math.random() * (f.fx1 - f.fx0)) * 3, r = sc.add.rectangle(Math.round(x / 3) * 3, Math.round((y - Math.random() * 30) / 3) * 3, 6, 6, k % 3 ? 0xd9c7a0 : 0xb89b6a).setDepth(5995);
      sc.tweens.add({ targets: r, x: r.x + Math.round((Math.random() - 0.5) * 20) * 3, y: r.y - 12 - Math.round(Math.random() * 6) * 3, alpha: 0, scale: 2, duration: 520, ease: 'Stepped', easeParams: [4], onComplete: () => r.destroy() });
    }
    for (let k = 0; k < 5; k++) { const s = sc.add.rectangle(Math.round((d.ax + (f.fx0 + Math.random() * (f.fx1 - f.fx0)) * 3) / 3) * 3, Math.round((d.ay + (f.top + Math.random() * (f.base - f.top)) * 3) / 3) * 3, 6, 6, 0xffd23f).setDepth(5996);
      sc.time.delayedCall(140 + k * 40, () => s.destroy()); }
  }
  async function morph(sc, id, skip) {
    const b = B(id), S = sc && sc.__eb; if (!b || !S) return false; const d = dOf(sc, b); if (!d) return false;
    const to = level(b), cur = S.on[id] ? S.on[id].i : 0; if (to <= cur) return false;
    if (less()) { show(sc, b, to); return true; }
    const k = texFor(sc, b, d, to, lux(b, to)), f = FMAP[k], dep = depthOf(sc, b), H = d.H, done = () => !!(skip && skip()) || !sc.sys.isActive();
    const sca = sc.add.image(d.ax, d.ay, k + '_s').setOrigin(0, 0).setScale(3).setDepth(dep + 0.01); sca.ebScaf = id;
    try {
      for (const q of [0.34, 0.67, 1]) { if (done()) break; sca.setCrop(0, Math.round(H * (1 - q)), d.W, Math.ceil(H * q)); await wait(sc, 90); }
      if (!done()) { puff(sc, d, f); if (window.Sfx && Sfx.play) try { Sfx.play('klopf'); } catch (e) {} await wait(sc, 180); }
      const nu = sc.add.image(d.ax, d.ay, k).setOrigin(0, 0).setScale(3).setDepth(dep + 0.005).setAlpha(0);
      for (const a of [0.25, 0.5, 0.75, 1]) { if (done()) break; nu.setAlpha(a); await wait(sc, 80); }
      show(sc, b, to); nu.destroy();
      if (!done()) { puff(sc, d, f); await wait(sc, 140); }
      for (const q of [0.67, 0.34]) { if (done()) break; sca.setCrop(0, Math.round(H * (1 - q)), d.W, Math.ceil(H * q)); await wait(sc, 80); }
    } catch (e) { console.warn('EpochBuild morph', e); show(sc, b, to); }
    sca.destroy(); return true;
  }
  function refresh(sc) { sc = sc || yard(); if (!sc || !sc.__eb) return 0; let n = 0; BJ.buildings.forEach(b => { const i = level(b); show(sc, b, i); if (i > 0) n++; }); return n; }
  function grow(sc) {                                                // потребности закрыты вне праздника (новая глава) -> дом достраивается на месте
    const up = BJ.buildings.filter(b => level(b) > (sc.__eb.on[b.id] ? sc.__eb.on[b.id].i : 0)); if (!up.length) return 0;
    up.forEach(b => morph(sc, b.id)); if (window.toast) toast('Neu gebaut! · дома выросли', 2000); return up.length;
  }
  function onYard(sc) {
    sc.__eb = { on: {}, d: {} };
    ready.then(() => {
      if (!sc.sys.isActive() || !sc.__eb) return; const st = ld();
      BJ.buildings.forEach(b => show(sc, b, Math.min(level(b), Math.max(0, EPS.indexOf(st.lv[b.id] || 'A1')))));   // сначала — как было в прошлый раз
      sc.time.delayedCall(700, () => { if (!sc.sys.isActive() || !sc.__eb) return; const s = Epoch.stats(); if (!s.pending && !s.playing) grow(sc); });
    });
    sc.time.addEvent({ delay: 700, loop: true, callback: () => { if (sc.__eb) { syncWin(sc); hidePlus(sc); hideWind(sc); } } });
    const pu = () => {                                               // вне экрана дома не рисуем (FPS 412x860 CPU 4x): 7 прямоугольников на кадр
      const S = sc.__eb; if (!S) return; const v = sc.cameras.main.worldView;
      for (const id in S.on) { const e = S.on[id], d = S.d[id]; if (!d || !e.img) continue; const vis = d.ax < v.right + 30 && d.ax + d.W * 3 > v.x - 30 && d.ay < v.bottom + 30 && d.ay + d.H * 3 > v.y - 30;
        if (e.img.visible !== vis) { e.img.setVisible(vis); if (!vis && e.glow.visible) e.glow.setVisible(false); } }
    };
    if (sc.__ebPU) sc.events.off('postupdate', sc.__ebPU);           // Выпуск 30.11 Д1: события сцены живут между входами — один слушатель, снимается на shutdown
    sc.__ebPU = pu; sc.events.on('postupdate', pu);
    sc.events.once('shutdown', () => { sc.events.off('postupdate', pu); if (sc.__ebPU === pu) sc.__ebPU = null; sc.__eb = null; });
  }
  addEventListener('ds:epoch', e => { const t = e.detail && e.detail.t; if (t !== 'epoch' && t !== 'bonus') return; const sc = yard(); if (sc && !Epoch.stats().playing) refresh(sc); });
  (function hook() {
    const g = window.game; if (!g || !g.scene || !g.scene.scenes || !g.scene.scenes.length) return setTimeout(hook, 60);
    const y = g.scene.getScene('Yard'); if (!y) return setTimeout(hook, 60);
    y.events.on('create', () => onYard(y)); if (y.sys.isActive() && !y.__eb) onYard(y); onRestore();
  })();

  // ---------- континент: порт по эпохе (DomiNations: Dock тоже должен меняться)
  function port(k) {
    if (!k || !k.sys.isActive() || !k.hafenImg) return; const i = townIdx(); if (i < 1) return;
    const pk = 'eb_port_' + EPS[i], sk = 'eb_ship_' + EPS[i];
    if (!k.textures.exists(pk)) add(k, pk, portArt(i)); if (!k.textures.exists(sk)) add(k, sk, shipArt(i));
    k.hafenImg.setTexture(pk); (k.boats || []).forEach(b => b.setTexture(sk)); k.ebPort = EPS[i];
    if (!k.__ebRef && typeof k.refresh === 'function') { const r0 = k.refresh; k.__ebRef = 1;
      k.refresh = function (...a) { const r = r0.apply(this, a); try { const P = BJ.port[EPS[townIdx()]]; if (P && this.hafenTxt && !/ab /.test(this.hafenTxt.text)) this.hafenTxt.setText(P.de); } catch (e) {} return r; };
      try { k.refresh(); } catch (e) {} }
  }
  (function hookK(n) {
    const g = window.game; if (!g || !g.scene || !g.scene.scenes || !g.scene.scenes.length) return setTimeout(() => hookK(n), 100);
    const k = g.scene.getScene('Kontinent'); if (!k) return n < 600 ? setTimeout(() => hookK(n + 1), 100) : null;
    k.events.on('create', () => ready.then(() => port(k))); if (k.sys.isActive()) ready.then(() => port(k));
  })(0);

  // ---------- вкладка Forschung: блок «die Gebäude» (epoch.js html)
  const ART = { der: '#3a7be0', die: '#e24848', das: '#2f9a4f' };
  const AH = de => { const [a, ...w] = String(de).split(' '); return ART[a] ? `<b style="color:${ART[a]}">${a}</b> ${w.join(' ')}` : de; };
  function html() {
    const T = townIdx();
    const rows = BJ.buildings.map(b => {
      const i = level(b), res = (b.residents || {})[EPS[i]], nx = i + 1 < EPS.length ? need(b, i + 1) : null, L = lux(b, i);
      let ru;
      if (!nx) ru = 'всё построено';
      else if (i + 1 > T) ru = 'следующий вид с эпохой ' + EPS[i + 1] + '; нужны главы ' + (nx.basis || []).join(', ') + ' (' + nx.topic + ')';
      else ru = 'ждёт тем: главы ' + nx.basis.filter(n => !chOk([n])).join(', ') + ' (' + nx.topic + '), дом не ветшает';
      return `<div class="tx">${AH(b.de)} · ${EPS[i]}${res ? ' · ' + res + ' Bewohner' : ''}${L ? ' · Schmuck ✓' : ''}<span class="ru">${b.ru} — ${ru}</span></div>`;
    }).join('');
    return `<div class="stat" id="ebHouses"><b>die Gebäude</b><span class="ru">дом растёт, когда закрыты его темы-потребности (главы); «роскошь» — только украшения</span></div>${rows}`;
  }
  function stats() { const sc = yard(), on = sc ? sc.__eb.on : {}, looks = {}, levels = {}; BJ.buildings.forEach(b => { looks[b.id] = on[b.id] ? EPS[on[b.id].i] : 'A1'; levels[b.id] = EPS[level(b)]; });
    return { on: true, town: EPS[townIdx()], looks, levels, store: ld().lv, imgs: Object.keys(on).length, baked: Object.values(on).filter(e => e.baked).length, overlay: sc ? (sc.children.list || []).filter(o => o.ebId).length : 0, scaf: sc ? (sc.children.list || []).filter(o => o.ebScaf).length : 0 }; }
  window.EpochBuild = { on: true, ready, look: id => stats().looks[id] || 'A1', level: id => EPS[level(id)], list: () => BJ.buildings, refresh, morph, has: id => !!B(id), flagLine,
    targets: sc => { const T = (sc && sc.cache.json.get('town')) || {}; return BJ.buildings.filter(b => /^house:/.test(b.ref)).map(b => { const d = geo(b, T); return d ? { key: b.id, box: [d.ax, d.ay, d.ax + d.W * 3, d.ay + d.H * 3] } : null; }).filter(Boolean); },
    html, stats, port, _paint: (id, ep, L) => { const b = B(id), sc = window.game && game.scene.getScene('Yard'); if (!b || !sc) return null; const d = geo(b, sc.cache.json.get('town')); return paint(b, d, EPS.indexOf(ep), !!L, sc.textures.exists('town_bg') ? sc.textures.get('town_bg').getSourceImage() : null).art; },
    _reset() { try { localStorage.removeItem(KEY); } catch (e) {} } };
})();
