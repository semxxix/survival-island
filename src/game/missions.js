// Mission content: world themes, layouts, objective chains, dialogue, story.
import * as THREE from 'three';
import * as P from '../world/props.js';

const D2R = Math.PI / 180;

/* ───────────────────────────── helpers ───────────────────────────── */

function scatter(b, n, fn, { pad = 2, minGap = 0, zones = null } = {}) {
  const B = b.bounds;
  let placed = 0, guard = 0;
  while (placed < n && guard++ < n * 40) {
    const x = b.rng.range(B.x0 + pad, B.x1 - pad);
    const z = b.rng.range(B.z0 + pad, B.z1 - pad);
    if (!b.isFree(x, z, minGap || 1)) continue;
    if (zones && zones.some((zn) => Math.hypot(x - zn.x, z - zn.z) < zn.r)) continue;
    fn(x, z, placed);
    placed++;
  }
}


/** wall with optional door gaps — used by the bunker interiors */
function wallRun(b, axis, x, z, len, thick, h, gaps = [], matName = 'concreteDark') {
  const segs = [];
  let cursor = -len / 2;
  const sorted = gaps.slice().sort((a, c) => a.center - c.center);
  for (const gp of sorted) {
    const gs = gp.center - gp.width / 2;
    if (gs > cursor + 0.05) segs.push([cursor, gs]);
    cursor = Math.max(cursor, gp.center + gp.width / 2);
  }
  if (cursor < len / 2 - 0.05) segs.push([cursor, len / 2]);
  for (const [a, c] of segs) {
    const mid = (a + c) / 2, l = c - a;
    if (axis === 'x') b.boxB(matName, x + mid, 0, z, l, h, thick);
    else b.boxB(matName, x, 0, z + mid, thick, h, l);
  }
  // door frames
  for (const gp of sorted) {
    for (const s of [-1, 1]) {
      const off = gp.center + s * (gp.width / 2 + 0.09);
      if (axis === 'x') {
        b.boxB('metal', x + off, 0, z, 0.18, h * 0.92, thick + 0.14, 0, false);
      } else {
        b.boxB('metal', x, 0, z + off, thick + 0.14, h * 0.92, 0.18, 0, false);
      }
    }
  }
}

function room(b, { x, z, w, d, h, doors = [], matName = 'concreteDark' }) {
  b.boxB('floorConcrete', x, 0, z, w, 0.08, d, 0, false);
  b.boxB(matName, x, h, z, w + 0.5, 0.26, d + 0.5, 0, false);
  const doorOn = (side) => {
    const door = doors.find((dd) => dd.side === side);
    return door ? [{ center: door.offset || 0, width: door.w || 3 }] : [];
  };
  wallRun(b, 'x', x, z - d / 2, w, 0.32, h, doorOn('north'), matName);
  wallRun(b, 'x', x, z + d / 2, w, 0.32, h, doorOn('south'), matName);
  wallRun(b, 'z', x - w / 2, z, d, 0.32, h, doorOn('west'), matName);
  wallRun(b, 'z', x + w / 2, z, d, 0.32, h, doorOn('east'), matName);
  // wall trim + floor edge
  b.boxB('grate', x, 0.02, z - d / 2 - 0.24, w * 0.7, 0.04, 0.5, 0, false);
  b.boxB('grate', x, 0.02, z + d / 2 + 0.24, w * 0.7, 0.04, 0.5, 0, false);
}

function corridor(b, { x, z, len, w, h, dir = 'z', doors = [] }) {
  const along = dir === 'x';
  if (along) {
    b.boxB('floorConcrete', x, 0, z, len, 0.08, w, 0, false);
    b.boxB('concreteDark', x, h, z, len, 0.24, w + 0.4, 0, false);
    wallRun(b, 'x', x, z - w / 2, len, 0.3, h, [], 'concreteDark');
    wallRun(b, 'x', x, z + w / 2, len, 0.3, h, [], 'concreteDark');
  } else {
    b.boxB('floorConcrete', x, 0, z, w, 0.08, len, 0, false);
    b.boxB('concreteDark', x, h, z, w + 0.4, 0.24, len, 0, false);
    wallRun(b, 'z', x - w / 2, z, len, 0.3, h, [], 'concreteDark');
    wallRun(b, 'z', x + w / 2, z, len, 0.3, h, [], 'concreteDark');
  }
  // doorway lintels at both ends
  for (const s of [-1, 1]) {
    if (along) b.boxB('metal', x + s * len / 2, 2.5, z, 0.3, 0.5, w, 0, false);
    else b.boxB('metal', x, 2.5, z + s * len / 2, w, 0.5, 0.3, 0, false);
  }
}

/* ═══════════════════════════ MISSION 1 — PORT ═══════════════════════════ */

const M1 = {
  id: 1,
  name: 'ТИХАЯ ГАВАНЬ',
  code: 'ОПЕРАЦИЯ 01',
  place: 'ПОРТ НОРД-БЕЙ',
  date: '21 ФЕВРАЛЯ 2029 · 02:40',
  cond: 'НОЧЬ · МОКРЫЙ АСФАЛЬТ · +3°C · ВЕТЕР 6 М/С',
  squad: 'ЛИС · БАЙКАЛ · КЛЕЩ',
  brief:
    'Полевой координатор «Аспид» назначил встречу с покупателем на контейнерной площадке. Группе «Ворон» приказано взять его живым и изъять документы. Тихо, без выстрелов, за двенадцать минут. Всё пойдёт не так.',
  seed: 1101,
  bounds: { x0: -56, z0: -54, x1: 56, z1: 54 },
  start: { x: -2, z: 44, yaw: 0 },
  perimeter: 'fence',
  openSides: ['north'],
  allies: [
    { name: 'ЛИС', role: 'ЛИС', pos: [3, 35], weapon: 'rifle', skill: 0.75 },
    { name: 'БАЙКАЛ', role: 'БАЙКАЛ', pos: [-4, 34], weapon: 'rifle', skill: 0.62 },
    { name: 'КЛЕЩ', role: 'КЛЕЩ', pos: [1, 31], weapon: 'shotgun', skill: 0.58 },
  ],
  theme: {
    exposure: 1.7,
    ground: 'asphalt', groundWet: true, puddles: true, litter: 110,
    fog: { color: 0x2a3a44, density: 0.015 },
    sky: { top: 0x121f2c, horizon: 0x33454e, ground: 0x0b1114, sunDir: [-0.3, 0.34, 0.62], sunColor: 0xd8e4ec, sunSize: 0.00012, stars: 0.8, clouds: 0.6, haze: 0.66 },
    hemi: { sky: 0x7896a8, ground: 0x2a2e26, intensity: 1.75 },
    ambient: { color: 0x556a70, intensity: 1.45 },
    sun: { color: 0x9fb8cc, intensity: 1.15, dir: [-0.35, 0.55, 0.6], shadow: true },
    tint: { concrete: 0x9aa098, concreteDark: 0x848b84, asphalt: 0x6e787d, metal: 0x98a3a5, metalRed: 0x9a7368, rust: 0x9a8b80 },
    water: { level: -0.8, deep: 0x04090d, shallow: 0x0d1a1f, sky: 0x22333c, spec: 0xc8d6dd },
    weather: 'rain', weatherOpts: { count: 1500, alpha: 0.28, speed: 16 },
    navCell: 0.85,
  },
  layout(b) {
    const B = b.bounds;
    // ── quay + water ───────────────────────────────
    b.boxB('concreteDark', 0, -1.2, B.z0 + 1.4, (B.x1 - B.x0) * 2, 1.4, 3.4);
    for (let x = B.x0; x < B.x1; x += 8) {
      b.cylB('rust', x, 0.1, B.z0 + 3.1, 0.32, 0.5, 8, 0, 0, false);
      b.boxB('rust', x, 0.05, B.z0 + 4.4, 0.3, 0.3, 0.3, 0, false);
    }
    // mooring bollards + old ropes
    for (let i = 0; i < 6; i++) {
      const x = -40 + i * 16;
      b.cylB('rust', x, 0.1, B.z0 + 5, 0.22, 0.5, 8, 0, 0, false);
      b.tube('cloth', [[x, 0.35, B.z0 + 5], [x + 2, 0.1, B.z0 + 6], [x + 4, 0.25, B.z0 + 4]], 0.05, 5);
    }
    // dock for exfil
    b.boxB('wood', 0, -0.2, 48.5, 9, 0.5, 7);
    for (let i = -2; i <= 2; i++) b.cylB('wood', i * 2, -1.2, 51.6, 0.16, 1.8, 6, 0, 0, false);
    b.lights.push({ type: 'point', color: 0x94c8e0, intensity: 6, dist: 12, pos: [0, 3.2, 47] });

    // ── cranes ─────────────────────────────────────
    P.crane(b, { x: -26, z: -34, h: 24, jib: 18, ry: 0.3 });
    P.crane(b, { x: 22, z: -44, h: 28, jib: 22, ry: -0.9 });

    // ── container rows ─────────────────────────────
    const rows = [
      { z: -18, x0: -42, n: 7, ry: 0 },
      { z: -8, x0: -30, n: 6, ry: 0.02 },
      { z: 2, x0: -14, n: 5, ry: -0.01 },
      { z: -24, x0: 4, n: 6, ry: 0 },
      { z: -12, x0: 14, n: 5, ry: 0.03 },
      { z: 10, x0: 22, n: 4, ry: 0 },
    ];
    for (const r of rows) {
      for (let i = 0; i < r.n; i++) {
        P.container(b, { x: r.x0 + i * 7.4, z: r.z, ry: r.ry, colorIdx: (i + Math.floor(r.x0)) % 3, stack: b.rng() < 0.3 ? 2 : 1 });
      }
    }
    // a couple of containers on the quay edge
    P.container(b, { x: -44, z: -44, ry: 0.2, colorIdx: 1, stack: 2 });
    P.container(b, { x: 36, z: -40, ry: -0.1, colorIdx: 0 });

    // ── warehouse + office ─────────────────────────
    b.boxB('metal', 30, 0, 20, 24, 9, 16);
    b.boxB('rust', 30, 9, 20, 24.6, 0.5, 16.6, 0, false);
    for (let i = 0; i < 4; i++) b.boxB('metal', 19.2 + i * 6, 0, 28.1, 3.6, 7, 0.3, 0, false);
    b.boxB('metal', 30, 6.2, 12.1, 10, 1.6, 0.2, 0, false);
    b.boxB('warmGlow', 31, 2.4, 12.06, 2.2, 0.5, 0.05, 0, false);
    b.lights.push({ type: 'point', color: 0xffdca8, intensity: 12, dist: 16, pos: [30, 4.5, 16] });
    // office windows from inside
    for (let f = 0; f < 3; f++) for (let w = 0; w < 4; w++) {
      b.quad('warmGlow', 24 + w * 2.2, 4 + f * 3.2, 28.02, 0.9, 1.1, 0, false);
    }
    b.boxB('concreteDark', 24, 0, 12.4, 0.3, 9, 0.3);
    // cargo inside the warehouse
    for (let i = 0; i < 8; i++) P.crateStack(b, { x: 22 + b.rng.range(0, 14), z: 15 + b.rng.range(0, 8), n: b.rng.int(1, 3), ry: b.rng() * 3 });
    P.truck(b, { x: 44, z: 30, ry: 1.2 });

    // ── port office (south-west) ───────────────────
    P.building(b, { x: -34, z: 26, w: 15, d: 12, h: 12, floors: 4, ruin: 0.1, lit: 0.22 });
    b.boxB('metal', -34, 12, 26, 15.4, 0.3, 12.4, 0, false);
    P.antenna(b, { x: -40, z: 31, h: 6 });
    P.satelliteDish(b, { x: -28, y: 12.3, z: 23, ry: 1.2, s: 1.2 });

    // ── light masts & fires ────────────────────────
    P.floodMast(b, { x: -18, z: 24, h: 13, color: 0xfff2d8 });
    P.floodMast(b, { x: -7, z: 38, h: 11, color: 0xfff0d4 });
    P.floodMast(b, { x: 6, z: 8, h: 12, color: 0xffeccd });
    P.floodMast(b, { x: 16, z: -22, h: 14, color: 0xffe8c0 });
    P.floodMast(b, { x: -44, z: -6, h: 12, color: 0xd8ecff, on: true });
    P.barrelFire(b, { x: -8, z: 26 });
    P.barrelFire(b, { x: 26, z: 2 });
    P.barrelFire(b, { x: -30, z: -28 });

    // ── fencing inside the yard ────────────────────
    P.fence(b, { x0: -50, z0: 12, x1: -12, z1: 12, h: 2.4 });
    P.fence(b, { x0: 10, z0: -34, x1: 44, z1: -34, h: 2.4 });
    P.checkpointBarrier(b, { x: -10, z: 34, ry: 0.2 });
    P.checkpointBarrier(b, { x: 14, z: 34, ry: -0.3 });

    // ── clutter ────────────────────────────────────
    for (let i = 0; i < 8; i++) P.crateStack(b, { x: b.rng.range(-46, 46), z: b.rng.range(-30, 40), n: b.rng.int(1, 4), ry: b.rng() * 3 });
    for (let i = 0; i < 14; i++) P.barrel(b, { x: b.rng.range(-46, 46), z: b.rng.range(-30, 42), col: b.rng() < 0.5 ? 'metal' : 'rust' });
    for (let i = 0; i < 6; i++) P.tire(b, { x: b.rng.range(-40, 40), z: b.rng.range(-26, 40), ry: b.rng() * 3 });
    P.carWreck(b, { x: 6, z: 22, ry: 0.4 });
    P.carWreck(b, { x: -20, z: -2, ry: 2.1 });
    P.truck(b, { x: -38, z: 44, ry: 0.2 });
    P.sandbagNest(b, { x: 2, z: 30, ry: 0.1 });
    P.sandbagNest(b, { x: 20, z: -4, ry: -0.4 });
    P.powerPole(b, { x: -50, z: 34, h: 9 });
    P.powerPole(b, { x: -30, z: 44, h: 9 });
    P.wiresBetween(b, [-50, 8.4, 34], [-30, 8.4, 44], 2.5);
    P.wiresBetween(b, [-30, 8.4, 44], [-8, 7.4, 48], 2);
    P.debrisField(b, { x: 34, z: 26, r: 8, n: 26 });
    P.debrisField(b, { x: -30, z: -18, r: 10, n: 30 });
    P.rubblePile(b, { x: 46, z: -8, r: 2, n: 16 });

    // warehouse shelving for silhouette
    for (let i = 0; i < 5; i++) {
      b.boxB('metal', 21 + i * 3.4, 0, 24, 0.12, 4, 6, 0, false);
      b.boxB('metal', 21 + i * 3.4, 1.4, 24, 0.1, 0.1, 6, 0, false);
      b.boxB('metal', 21 + i * 3.4, 2.8, 24, 0.1, 0.1, 6, 0, false);
    }
  },
  intro: [
    { who: 'РАДИО', text: 'Ворон, это штаб. «Аспид» на площадке, рядом охрана. Работаем тихо. Как понял?', radio: true },
    { who: 'ВОРОН', text: 'Понял тебя. Входим с юга, группа за мной.' },
    { who: 'ЛИС', text: 'Ворон, у нас дождь и ноль видимости. Как в кино, только холодно.' },
    { who: 'ВОРОН', text: 'Держим дистанцию. Без команды не стрелять.' },
  ],
  objectives: [
    {
      id: 'regroup',
      text: 'Собрать группу у второго причала',
      type: 'reach',
      at: [0, 33],
      radius: 5,
      say: [
        { who: 'КЛЕЩ', text: 'Ну наконец. Я уже думал, ты утонул, командир.' },
        { who: 'ВОРОН', text: 'Всем тихо. Прицелы вниз. Работаем по «Аспиду».' },
        { who: 'БАЙКАЛ', text: 'Мне не нравится этот порт. Слишком много контейнеров и ни одного человека.' },
      ],
      next: 'yard',
    },
    {
      id: 'yard',
      text: 'Проверить контейнерный ряд — площадка «С»',
      type: 'reach',
      at: [0, -3.5],
      radius: 6,
      clearRadius: 26,
      spawns: [
        { x: -40, z: -8, count: 3, skill: 0.45 },
        { x: 26, z: -16, count: 3, skill: 0.45 },
      ],
      say: [
        { who: 'ЛИС', text: 'Контакт! Слева, между контейнерами!' },
        { who: 'ВОРОН', text: 'Открывать огонь! Работаем по двое!' },
      ],
      next: 'manifest',
    },
    {
      id: 'manifest',
      text: 'Изъять манифест из портовой конторы',
      type: 'reach',
      at: [-24.5, 27.5],
      radius: 4,
      clearRadius: 18,
      spawns: [{ x: -22, z: 16, count: 3, skill: 0.5 }],
      evidence: true,
      evidenceAt: [-24.5, 25],
      say: [
        { who: 'КЛЕЩ', text: 'Контора чистая… почти. Командир, тут папки с печатями. И свежие.' },
        { who: 'ВОРОН', text: 'Беру манифест. Радио, у нас документы на обе стороны конфликта.' },
        { who: 'РАДИО', text: 'Ворон, выведи их. Вас встретят.', radio: true },
      ],
      next: 'betrayal',
    },
    {
      id: 'hold_office',
      text: 'Удерживать контору, пока ЛИС копирует журнал',
      type: 'hold',
      at: [-24.5, 25],
      radius: 7,
      hold: 40,
      clearRadius: 18,
      spawns: [
        { x: -20, z: 12, count: 3, skill: 0.55 },
        { x: -32, z: 34, count: 2, skill: 0.55 },
      ],
      say: [
        { who: 'ЛИС', text: 'Мне нужно сорок секунд. Ворон, прикрой.' },
        { who: 'ВОРОН', text: 'Работаем. Никого не пускать внутрь.' },
      ],
    },

    {
      id: 'betrayal',
      text: 'Прорываться к катеру',
      type: 'custom',
      at: [0, 46],
      radius: 4,
      say: [{ who: 'ВОРОН', text: 'Катимся к воде. Живо!' }],
      next: 'extract',
    },
    {
      id: 'extract',
      text: 'Дойти до катера',
      type: 'reach',
      at: [0, 48],
      radius: 3.4,
      spawns: [
        { x: 20, z: 30, count: 3, skill: 0.55 },
        { x: -18, z: 34, count: 3, skill: 0.55 },
      ],
      say: [{ who: 'ЛИС', text: 'Катер на месте! Ворон, не останавливайся!' }],
    },
  ],
  evidence: { id: 'manifest', title: 'ПОРТОВЫЙ МАНИФЕСТ', text: 'Список поставок: оружие, координаты, две подписи. Одна из них — «ГРАНИТ».' },
  betrayal: {
    at: [0, 40],
    radius: 5,
    lines: [
      { who: 'ЛИС', text: 'Стоп! Не двигайся, Ворон!' },
      { who: 'ЛИС', text: 'Приказ сверху. Ты знаешь слишком много.' },
      { who: 'БАЙКАЛ', text: 'Лис, ты что делаешь?! Ты охренел?!' },
    ],
    kills: ['БАЙКАЛ'],
  },
  outro: [
    { who: 'ВОРОН', text: 'Байкал… Байкал, ответь. Ответь мне.' },
    { who: 'ЛИС', text: 'Он не ответит. И тебе не советую.' },
    { who: 'РАДИО', text: 'Ворон, слышу стрельбу. Что у вас происходит?', radio: true },
  ],
};

/* ═══════════════════════════ MISSION 2 — MOUNTAINS ═══════════════════════════ */

const M2 = {
  id: 2,
  name: 'СЕРПАНТИН',
  code: 'ОПЕРАЦИЯ 02',
  place: 'ГОРНЫЙ ПЕРЕВАЛ СЕРПАНТИН',
  date: '26 ФЕВРАЛЯ 2029 · 06:15',
  cond: 'СНЕГ · −14°C · ВИДИМОСТЬ 180 М',
  squad: 'ЛИС · КЛЕЩ',
  brief:
    'Штаб молчит, но «Аспид» мёртв, а его люди ушли в горы. В деревне у перевала стоит ретранслятор — через него Громов говорил с обеими сторонами. Нужны логи. И желательно без потерь.',
  seed: 2202,
  bounds: { x0: -58, z0: -58, x1: 58, z1: 58 },
  start: { x: 0, z: 44, yaw: 0 },
  perimeter: 'cliff',
  openSides: [],
  allies: [
    { name: 'ЛИС', role: 'ЛИС', pos: [2.5, 38], weapon: 'rifle', skill: 0.78 },
    { name: 'КЛЕЩ', role: 'КЛЕЩ', pos: [-2.5, 38], weapon: 'shotgun', skill: 0.6 },
  ],
  theme: {
    exposure: 1.0,
    ground: 'snow', litter: 55,
    fog: { color: 0xa9b7c0, density: 0.018 },
    sky: { top: 0x4a5f74, horizon: 0xb9c6cd, ground: 0x7d8b93, sunDir: [0.55, 0.42, 0.72], sunColor: 0xffd9b0, sunSize: 0.00012, stars: 0, clouds: 0.72, haze: 0.7 },
    hemi: { sky: 0xa8c0d4, ground: 0x5c6668, intensity: 0.85 },
    ambient: { color: 0x6b7a80, intensity: 0.45 },
    sun: { color: 0xffe3c2, intensity: 1.5, dir: [0.55, 0.5, 0.66], shadow: true, shadowExtent: 52 },
    tint: { snow: 0xf0f4f6, rock: 0x8a9195, wood: 0x6e6252, concrete: 0x9aa0a0, concreteDark: 0x7e8788, metal: 0x9aa4a8, rust: 0x8d7a66, cloth: 0x8a8b76 },
    weather: 'snow', weatherOpts: { count: 2400, alpha: 0.9 },
    navCell: 0.9,
  },
  layout(b) {
    const B = b.bounds;
    // trees & rocks framing the pass
    scatter(b, 54, (x, z) => {
      const r = b.rng();
      if (r < 0.5) P.pineTree(b, { x, z, h: b.rng.range(5, 11), snow: true });
      else if (r < 0.85) P.treeBare(b, { x, z, h: b.rng.range(5, 9), snow: true });
      else P.rock(b, { x, z, r: b.rng.range(1.2, 3), snow: true });
    }, { pad: 4, minGap: 2 });

    // village: three houses + shed, around a small square
    P.building(b, { x: -16, z: -4, w: 11, d: 9, h: 6.4, floors: 2, ruin: 0.18, lit: 0.15 });
    P.building(b, { x: 14, z: -10, w: 13, d: 10, h: 9.6, floors: 3, ruin: 0.25 });
    b.boxB('wood', 10, 0, 12, 12, 5.4, 8);
    b.boxB('snow', 10, 5.4, 12, 12.4, 0.35, 8.4, 0, false);
    b.boxB('wood', 10, 0, 16.05, 1.2, 2.2, 0.12, 0, false);
    b.boxB('wood', -30, 0, 12, 8, 4.2, 7);
    b.boxB('snow', -30, 4.2, 12, 8.4, 0.3, 7.4, 0, false);
    // fences / woodpile / well
    P.fence(b, { x0: -34, z0: -16, x1: -6, z1: -16, h: 1.6 });
    for (let i = 0; i < 10; i++) b.boxB('wood', 20 + (i % 5) * 0.4, Math.floor(i / 5) * 0.35, 18, 0.36, 0.34, 2.4, 0.1, false);
    b.cylB('concreteDark', 2, 0, 6, 1.1, 0.9, 12);
    b.cylB('snow', 2, 0.9, 6, 1.05, 0.12, 12, 0, 0, false);
    P.barrelFire(b, { x: 4, z: -2 });
    P.truck(b, { x: -2, z: 20, ry: 1.4 });
    P.carWreck(b, { x: 22, z: 4, ry: 0.9, burnt: false });
    P.tent(b, { x: -24, z: -14, ry: 0.4 });
    P.tent(b, { x: 26, z: 14, ry: 2.4 });

    // uplink station on a raised concrete pad (stairs both sides)
    b.boxB('concreteDark', -26, 0, -30, 18, 2.6, 14);
    b.boxB('snow', -26, 2.6, -30, 18.2, 0.18, 14.2, 0, false);
    P.stairs(b, { x: -26, z: -22.2, w: 4, steps: 7, rise: 0.37, run: 0.5, ry: Math.PI / 2 });
    P.stairs(b, { x: -16.5, z: -30, w: 3, steps: 7, rise: 0.37, run: 0.5, ry: 0 });
    b.boxB('metal', -26, 2.8, -32, 8, 3.6, 6);
    b.boxB('snow', -26, 6.4, -32, 8.4, 0.2, 6.4, 0, false);
    P.satelliteDish(b, { x: -20, y: 2.8, z: -28, ry: -0.8, s: 2.1 });
    P.antenna(b, { x: -32, z: -34, h: 9 });
    P.generator(b, { x: -33, z: -26, ry: 0.3 });
    P.sandbagNest(b, { x: -18, z: -24, ry: 0.2 });
    P.floodMast(b, { x: -34, z: -36, h: 9, color: 0xffe0b8 });
    b.lights.push({ type: 'point', color: 0x9fd0ff, intensity: 5, dist: 10, pos: [-26, 5, -31] });

    // crashed transport heli
    b.boxB('metal', 34, 1.2, 12, 4.6, 2.6, 10, 0.5);
    b.boxB('glass', 35.4, 2.2, 5.4, 3.4, 1.6, 2, 0.5, false);
    b.cyl('metal', 34, 2.6, 1.2, 0.3, 0.3, 8, 8, Math.PI / 2, 0, 0.5, false);
    b.boxB('metal', 36, 3.4, 13, 0.4, 0.4, 8, 0.5, false);
    b.line('metal', [[33, 4.2, 9], [38, 2.4, 16]]);
    b.line('metal', [[36, 3.8, 9], [32, 2.6, 15]]);
    b.boxB('rust', 30, 0.4, 15, 1.4, 0.8, 2.4, 0.8, false);
    P.debrisField(b, { x: 34, z: 9, r: 9, n: 36 });
    b.lights.push({ type: 'point', color: 0xff7b30, intensity: 5, dist: 8, pos: [34, 2, 12], flicker: true });
    P.barrelFire(b, { x: 30, z: 6 });

    // frozen pipeline crossing the valley
    P.pipeRun(b, { x: 0, z: 26, len: 46, ry: Math.PI / 2, y: 1.6, r: 0.4 });
    P.pipeRun(b, { x: -6, z: 26, len: 46, ry: Math.PI / 2, y: 1.2, r: 0.26 });
    for (let x = -22; x <= 22; x += 6) b.boxB('rust', x, 0, 26, 0.3, 1.8, 0.3, 0, true);

    // snow trenches / cover
    P.sandbagNest(b, { x: 8, z: 26, ry: 0.3 });
    P.sandbagNest(b, { x: -10, z: -18, ry: -0.5 });
    P.sandbagNest(b, { x: 12, z: 30, ry: 1.2 });
    P.sandbagWall(b, { x: -4, z: 0, len: 6, ry: 0.2, layers: 3 });
    P.jerseyBarrier(b, { x: 26, z: 30, len: 4, ry: 1.2 });
    P.watchtower(b, { x: 20, z: -34, h: 7 });
    P.powerPole(b, { x: 20, z: 36, h: 8 });
    P.powerPole(b, { x: -2, z: 40, h: 8 });
    P.wiresBetween(b, [20, 7.4, 36], [-2, 7.4, 40], 2.2);

    // snow drifts
    scatter(b, 22, (x, z) => {
      const r = b.rng.range(1.4, 3.6);
      const g = new THREE.SphereGeometry(r, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.5);
      g.scale(1, 0.22, 1);
      b.geo('snow', g, x, 0.1, z, b.rng() * 6, 0, 0, false);
    }, { pad: 6, minGap: 2 });
  },
  intro: [
    { who: 'РАДИО', text: 'Ворон, штаб тебя не слышит. Я на частоте один. Молчи и слушай.', radio: true },
    { who: 'ВОРОН', text: 'Кто это?' },
    { who: 'РАДИО', text: 'Тот, кто успел уйти до приказа. В деревне у перевала ретранслятор Громова. Логи — твой единственный шанс.', radio: true },
    { who: 'КЛЕЩ', text: 'Деревня впереди. И, судя по дыму, там не только пастухи.' },
  ],
  objectives: [
    {
      id: 'village',
      text: 'Войти в деревню у перевала',
      type: 'reach', at: [0, 12], radius: 7, clearRadius: 24,
      spawns: [{ x: -14, z: -6, count: 3, skill: 0.5 }, { x: 14, z: -8, count: 3, skill: 0.5 }, { x: 6, z: 16, count: 2, skill: 0.45 }],
      say: [
        { who: 'ЛИС', text: 'Контакт справа! В окне второго этажа!' },
        { who: 'ВОРОН', text: 'Работаем по укрытиям. Наверх не лезем — выкурим гранатой.' },
      ],
      next: 'uplink',
    },
    {
      id: 'uplink',
      text: 'Вскрыть ретранслятор на площадке',
      type: 'reach', at: [-26, -26], radius: 4.5, clearRadius: 16,
      spawns: [{ x: -22, z: -22, count: 3, skill: 0.55 }, { x: -34, z: -28, count: 2, skill: 0.55 }],
      evidence: true, evidenceAt: [-26, -30],
      say: [
        { who: 'КЛЕЩ', text: 'Тут сервер. Логи за февраль. Командир, строки с оплатой: два получателя, один приказ.' },
        { who: 'ВОРОН', text: 'Копирую. Уходим на север, к лесу.' },
        { who: 'ЛИС', text: 'Ворон, они глушат частоты. Не сможем вызвать своих.' },
      ],
      next: 'forest',
    },
    {
      id: 'hold_relay',
      text: 'Держать площадку — прикрыть ЛИСа у ретранслятора',
      type: 'hold',
      at: [-26, -26],
      radius: 7,
      hold: 45,
      clearRadius: 20,
      spawns: [
        { x: -18, z: -34, count: 3, skill: 0.6 },
        { x: -34, z: -18, count: 3, skill: 0.58 },
      ],
      say: [
        { who: 'ЛИС', text: 'Качаю частоты. Сорок секунд — и у нас весь его трафик.' },
        { who: 'КЛЕЩ', text: 'Идут снизу! Много!' },
      ],
    },

    {
      id: 'forest',
      text: 'Уйти в лес на север',
      type: 'reach', at: [0, -46], radius: 5, clearRadius: 20,
      spawns: [{ x: 18, z: -30, count: 3, skill: 0.55 }, { x: -18, z: -34, count: 3, skill: 0.55 }],
      say: [{ who: 'ВОРОН', text: 'Держимся деревьев! Не останавливаться!' }],
    },
  ],
  evidence: { id: 'uplink', title: 'ЛОГИ РЕТРАНСЛЯТОРА', text: 'Пакет оплаты и приказ на ликвидацию группы «Ворон». Отправитель подписан позывным «ГРАНИТ».' },
  outro: [
    { who: 'ЛИС', text: 'Ворон. Это же его подпись. Полковник Громов.' },
    { who: 'ВОРОН', text: 'Значит, спросим у него лично.' },
  ],
};

/* ═══════════════════════════ MISSION 3 — RUINED CITY ═══════════════════════════ */

const M3 = {
  id: 3,
  name: 'КВАРТАЛ ДЕВЯТЬ',
  code: 'ОПЕРАЦИЯ 03',
  place: 'ГОРОД НОРД-ВЕЙЛ, КВАРТАЛ 9',
  date: '03 МАРТА 2029 · 15:40',
  cond: 'ПЫЛЬНАЯ МГЛА · +9°C · ВЕТЕР 11 М/С',
  squad: 'ЛИС · КЛЕЩ',
  brief:
    'В городе остался архив гражданской администрации — счета, которые Громов не смог сжечь. Квартал держит смешанная группа: часть — наёмники, часть — местное ополчение. Документы в подвале жилого дома на восточной стороне.',
  seed: 3303,
  bounds: { x0: -52, z0: -52, x1: 52, z1: 52 },
  start: { x: 0, z: 44, yaw: 0 },
  perimeter: 'ruin',
  allies: [
    { name: 'ЛИС', role: 'ЛИС', pos: [3, 38], weapon: 'rifle', skill: 0.8 },
    { name: 'КЛЕЩ', role: 'КЛЕЩ', pos: [-3, 38], weapon: 'shotgun', skill: 0.62 },
  ],
  theme: {
    exposure: 1.0,
    ground: 'concrete', litter: 130, puddles: true,
    fog: { color: 0x9c968a, density: 0.021 },
    sky: { top: 0x5e6b6e, horizon: 0xbfb49f, ground: 0x6d6a5e, sunDir: [-0.5, 0.32, 0.8], sunColor: 0xffcf9a, sunSize: 0.00012, stars: 0, clouds: 0.8, haze: 0.85 },
    hemi: { sky: 0xa9b0a8, ground: 0x50493d, intensity: 0.8 },
    ambient: { color: 0x6e6d5f, intensity: 0.4 },
    sun: { color: 0xffd7a8, intensity: 1.15, dir: [-0.45, 0.42, 0.78], shadow: true, shadowExtent: 50 },
    tint: { concrete: 0x9a978e, concreteDark: 0x84837c, brick: 0x8f7f6d, asphalt: 0x8b8a84, metal: 0x8f9590, rust: 0x94826c },
    weather: 'dust', weatherOpts: { count: 1400, alpha: 0.3 },
    navCell: 0.85,
  },
  layout(b) {
    // city grid of ruins with clear streets
    const blocks = [
      [-38, -34, 18, 16], [-12, -38, 16, 14], [18, -36, 16, 16], [40, -28, 14, 20],
      [-40, -8, 16, 18], [14, -6, 20, 16], [-16, -6, 14, 14], [38, 4, 16, 18],
      [-38, 22, 18, 14], [16, 24, 20, 16], [-12, 34, 14, 12], [40, 30, 12, 14],
    ];
    for (const [x, z, w, d] of blocks) {
      P.ruinBuilding(b, { x, z, w, d, h: b.rng.range(7, 13), floors: b.rng.int(2, 4) });
    }
    // the archive house (east) — enterable ground floor, still standing
    P.building(b, { x: 30, z: -14, w: 16, d: 14, h: 10, floors: 3, ruin: 0.3, lit: 0 });
    b.boxB('concreteDark', 30, 0, -7.8, 4.2, 2.6, 0.4, 0, false);
    b.quad('glass', 30, 1.3, -8.02, 3.4, 2.2, Math.PI, false);
    b.boxB('concreteDark', 22.2, 0, -14, 0.4, 2.6, 4, 0, false);

    // central square with monument and wrecks
    b.boxB('concreteDark', 0, 0, 6, 8, 0.8, 8);
    b.boxB('concreteDark', 0, 0.8, 6, 2.4, 0.5, 2.4);
    b.cyl('concreteDark', 0, 3.4, 6, 0.35, 1.15, 5.4, 7, 0, 0, 0, true);
    P.carWreck(b, { x: -3, z: 18, ry: 0.6 });
    P.carWreck(b, { x: 5, z: -18, ry: 2.2 });
    P.truck(b, { x: -20, z: 18, ry: 1.6 });
    P.carWreck(b, { x: 22, z: 18, ry: -0.8 });
    P.carWreck(b, { x: 12, z: -26, ry: 0.2 });
    P.rubblePile(b, { x: 8, z: 6, r: 3, n: 22 });
    P.rubblePile(b, { x: -8, z: -16, r: 3.4, n: 24 });
    P.rubbleBeam(b, { x: 0, z: -8, len: 12, ry: 0.4 });
    P.rubbleBeam(b, { x: -14, z: 6, len: 9, ry: 2.4, y: 0.5 });
    // tires, barrels, debris in the street
    for (let i = 0; i < 16; i++) P.barrel(b, { x: b.rng.range(-30, 30), z: b.rng.range(-30, 30) });
    for (let i = 0; i < 10; i++) P.tire(b, { x: b.rng.range(-30, 30), z: b.rng.range(-30, 30) });
    P.debrisField(b, { x: 0, z: 20, r: 14, n: 50 });
    P.debrisField(b, { x: -26, z: 2, r: 12, n: 40 });
    P.debrisField(b, { x: 26, z: 10, r: 12, n: 40 });

    // defensive positions
    P.sandbagNest(b, { x: 4, z: 20, ry: 0.2 });
    P.sandbagNest(b, { x: -18, z: -2, ry: 1.4 });
    P.sandbagWall(b, { x: 20, z: 2, len: 8, ry: 1.5, layers: 3 });
    P.jerseyBarrier(b, { x: -2, z: 28, len: 6, ry: 0.1 });
    P.jerseyBarrier(b, { x: -9, z: 28, len: 6, ry: 0.1 });
    P.watchtower(b, { x: -30, z: -20, h: 8 });
    P.floodMast(b, { x: 14, z: 30, h: 10, on: false });
    P.barrelFire(b, { x: -6, z: 22 });
    P.barrelFire(b, { x: 24, z: -20 });
    P.crateStack(b, { x: 12, z: 22, n: 3 });
    P.crateStack(b, { x: -22, z: 12, n: 2 });

    // hanging cables across the street + laundry
    for (let i = 0; i < 5; i++) {
      const z = -20 + i * 12;
      P.wiresBetween(b, [-22, 9 + b.rng() * 2, z], [18, 8 + b.rng() * 2, z + 2], 1.8);
    }
    scatter(b, 26, (x, z) => {
      const s = b.rng.range(0.08, 0.3);
      b.box(b.rng() < 0.4 ? 'rust' : 'concrete', x, s, z, s * 2, s * 0.4, s * 1.4, b.rng() * 6, false);
    }, { pad: 4, minGap: 1 });

    // street lamps (some dead) + wires
    for (let i = 0; i < 4; i++) {
      const x = -30 + i * 18;
      b.cylB('metal', x, 0, 24, 0.08, 7.4, 6);
      b.boxB('metal', x + 1.4, 7.2, 24, 3, 0.12, 0.12, 0, false);
      b.boxB('warmGlow', x + 2.8, 7.0, 24, 0.5, 0.16, 0.3, 0, false);
      b.lights.push({ type: 'point', color: 0xffdca0, intensity: 10, dist: 16, pos: [x + 2.8, 6.8, 24], flicker: i % 2 === 0 });
    }
  },
  intro: [
    { who: 'КЛЕЩ', text: 'Квартал девять. Тут до нас жило тысяч двадцать. Теперь — только мыши и снайперы.' },
    { who: 'ЛИС', text: 'Архив в доме на востоке. Между нами — площадь и минимум два пулемёта.' },
    { who: 'ВОРОН', text: 'Идём дворами. Клещ, держи левый фланг. Лис — правый.' },
  ],
  objectives: [
    {
      id: 'square',
      text: 'Пересечь площадь',
      type: 'reach', at: [0, 8], radius: 6, clearRadius: 22,
      spawns: [
        { x: -4, z: -4, count: 3, skill: 0.55 },
        { x: 10, z: 14, count: 2, skill: 0.5 },
        { x: -18, z: 6, count: 2, skill: 0.55 },
      ],
      say: [
        { who: 'ЛИС', text: 'Снайпер на крыше! Запад, третий этаж!' },
        { who: 'КЛЕЩ', text: 'Не высовывайся! Я его не вижу, он нас видит!' },
      ],
      next: 'archive',
    },
    {
      id: 'archive',
      text: 'Войти в дом с архивом',
      type: 'reach', at: [26, -12], radius: 4, clearRadius: 14,
      spawns: [{ x: 20, z: -6, count: 3, skill: 0.55 }, { x: 34, z: -20, count: 2, skill: 0.6 }],
      say: [{ who: 'ВОРОН', text: 'Внутрь! Подвал справа, за лестницей.' }],
      next: 'vault',
    },
    {
      id: 'vault',
      text: 'Изъять архив администрации',
      type: 'reach', at: [33, -18], radius: 3.2,
      evidence: true, evidenceAt: [33, -18],
      say: [
        { who: 'КЛЕЩ', text: 'Сейф вскрыт. Кто-то был здесь до нас, но папки остались.' },
        { who: 'ВОРОН', text: 'Беру всё. Радио — у нас счета, заверенные печатью штаба.' },
        { who: 'РАДИО', text: 'Ворон, уходите. На площадь идёт броня.', radio: true },
      ],
      next: 'exfil',
    },
    {
      id: 'hold_archive',
      text: 'Удерживать архив, пока папки грузят в мешок',
      type: 'hold',
      at: [33, -18],
      radius: 6,
      hold: 42,
      clearRadius: 16,
      spawns: [
        { x: 26, z: -26, count: 3, skill: 0.6 },
        { x: 38, z: -8, count: 3, skill: 0.6 },
      ],
      say: [
        { who: 'КЛЕЩ', text: 'Складываю всё. Сорок секунд, не больше.' },
        { who: 'ВОРОН', text: 'Держим вход. Смотрите лестницу.' },
      ],
    },

    {
      id: 'exfil',
      text: 'Прорваться к переулку на юге',
      type: 'reach', at: [-2, -44], radius: 4, clearRadius: 18,
      spawns: [
        { x: -14, z: -30, count: 3, skill: 0.6 },
        { x: 8, z: -34, count: 3, skill: 0.6 },
      ],
      say: [{ who: 'ЛИС', text: 'Переулок чистый! Ворон, давай, давай!' }],
    },
  ],
  evidence: { id: 'archive', title: 'АРХИВ АДМИНИСТРАЦИИ', text: 'Счета за март: три перевода на «ГРАНИТ» и два — на полевые группы обеих сторон. Война финансируется из одного кармана.' },
  outro: [
    { who: 'КЛЕЩ', text: 'Командир… Я тут посчитал. Если это всё правда, нас с тобой уже нет в списках.' },
    { who: 'ВОРОН', text: 'Мы есть. И он ответит.' },
  ],
};

/* ═══════════════════════════ MISSION 4 — BUNKER ═══════════════════════════ */

const BUNKER = {
  ...M3,
  id: 4,
  name: 'ГЛУБИНА',
  code: 'ОПЕРАЦИЯ 04',
  place: 'БУНКЕР «СЕВЕР-6»',
  date: '06 МАРТА 2029 · 23:10',
  cond: 'ПОД ЗЕМЛЁЙ · +11°C · БЕЗ СВЯЗИ',
  squad: 'ЛИС · КЛЕЩ',
  brief:
    'Под перевалом — заброшенный командный бункер. Громов хранит там резервную копию: записи разговоров за полгода. Вход охраняет гарнизон, у которого приказ не выпускать никого. Света нет. Работаем с фонарями.',
  seed: 4404,
  bounds: { x0: -34, z0: -36, x1: 34, z1: 36 },
  start: { x: 0, z: 30, yaw: 0 },
  perimeter: 'none',
  openSides: ['north', 'south', 'east', 'west'],
  allies: [
    { name: 'ЛИС', role: 'ЛИС', pos: [2.5, 27], weapon: 'rifle', skill: 0.82 },
    { name: 'КЛЕЩ', role: 'КЛЕЩ', pos: [-2.5, 27], weapon: 'shotgun', skill: 0.64 },
  ],
  theme: {
    exposure: 1.42,
    ground: 'concrete', litter: 70,
    fog: { color: 0x111a1c, density: 0.045 },
    sky: { top: 0x04070a, horizon: 0x101619, ground: 0x030405, sunDir: [0, 1, 0], sunColor: 0x0a0c0d, sunSize: 0.00002, stars: 0, clouds: 0, haze: 0.2 },
    hemi: { sky: 0x4d6068, ground: 0x1b1f1a, intensity: 0.9 },
    ambient: { color: 0x445458, intensity: 1.05 },
    fill: { near: 0xb7c8cc, nearIntensity: 5.2 },
    sun: { color: 0x000000, intensity: 0, dir: [0, 1, 0], shadow: false },
    tint: { concreteDark: 0x6a6f6a, floorConcrete: 0x74766c, metal: 0x7b8486, rust: 0x7a6a58, grate: 0x777c74 },
    weather: 'none',
    navCell: 0.8,
  },
  layout(b) {
    const W = 4.6; // wall height
    // ── main hall (entry) ──
    room(b, { x: 0, z: 26, w: 18, d: 14, h: 4.6, doors: [{ side: 'south', w: 4 }, { side: 'north', w: 3.4 }] });
    // ── corridor north ──
    corridor(b, { x: 0, z: 14, len: 12, w: 4.4, h: 3.4, doors: [] });
    // ── junction ──
    room(b, { x: 0, z: 6, w: 12, d: 8, h: 4.0, doors: [{ side: 'north', w: 4 }, { side: 'south', w: 3.4 }, { side: 'east', w: 3 }, { side: 'west', w: 3 }] });
    // ── east: control room ──
    corridor(b, { x: 12, z: 6, len: 10, w: 3.2, h: 3.2, dir: 'x', doors: [] });
    room(b, { x: 24, z: 6, w: 12, d: 12, h: 4.2, doors: [{ side: 'west', w: 3 }] });
    // ── west: generator hall ──
    corridor(b, { x: -12, z: 4, len: 10, w: 3.2, h: 3.2, dir: 'x', doors: [] });
    room(b, { x: -24, z: 4, w: 12, d: 14, h: 5.2, doors: [{ side: 'east', w: 3 }] });
    // ── north: server vault ──
    corridor(b, { x: 0, z: -6, len: 16, w: 3.6, h: 3.2, doors: [] });
    room(b, { x: 0, z: -22, w: 22, d: 14, h: 4.4, doors: [{ side: 'south', w: 3 }, { side: 'west', w: 3.4, offset: -4 }] });
    // ── south exit tunnel ──
    corridor(b, { x: -19, z: -26, len: 16, w: 3.4, h: 3.0, dir: 'x', doors: [] });

    // pipes, cables, lights
    for (let i = 0; i < 7; i++) P.pipeRun(b, { x: -28 + i * 3, z: 14, len: 26, ry: 0, y: 3.1, r: 0.18 });
    for (let i = 0; i < 4; i++) P.pipeRun(b, { x: -30, z: -20 + i * 8, len: 14, ry: Math.PI / 2, y: 2.8, r: 0.14 });
    P.pipeRun(b, { x: 24, z: 0, len: 12, ry: 0, y: 3.4, r: 0.22 });
    const lamps = [[0, 26], [0, 20], [0, 14], [0, 9], [0, 6], [7, 6], [15, 6], [24, 6], [24, 1], [-7, 4], [-15, 4], [-24, 4], [-24, 10], [0, -6], [0, -14], [0, -22], [-6, -22], [-19, -26], [-14, -26], [6, 18]];
    for (const [x, z] of lamps) {
      b.boxB('metal', x, 3.0, z, 0.4, 0.2, 0.24, 0, false);
      b.boxB('warmGlow', x, 3.0, z + 0.14, 0.3, 0.14, 0.06, 0, false);
      b.lights.push({ type: 'point', color: 0xffd8b4, intensity: 13, dist: 13, pos: [x, 2.9, z], flicker: b.rng() < 0.4 });
    }
    b.lights.push({ type: 'point', color: 0x66ff9c, intensity: 4, dist: 7, pos: [24, 2.4, 10] });
    b.lights.push({ type: 'point', color: 0xff4040, intensity: 4, dist: 7, pos: [-24, 2.4, 8] });

    // furniture & clutter
    for (let i = 0; i < 10; i++) {
      P.table(b, { x: b.rng.range(-14, 14), z: b.rng.range(22, 30), ry: b.rng() * 3 });
      P.campChair(b, { x: b.rng.range(-14, 14), z: b.rng.range(22, 30), ry: b.rng() * 3 });
    }
    for (let i = 0; i < 6; i++) P.crateStack(b, { x: b.rng.range(-14, 14), z: b.rng.range(22, 30), n: 2, ry: b.rng() * 3 });
    // servers in the vault
    for (let i = 0; i < 7; i++) {
      b.boxB('metal', -16 + i * 3.4, 0, -26, 1.2, 2.4, 3.4);
      b.boxB('greenGlow', -16 + i * 3.4, 1.2, -24.28, 0.16, 0.1, 0.02, 0, false);
      b.boxB('greenGlow', -16 + i * 3.4 + 0.3, 1.6, -24.28, 0.1, 0.06, 0.02, 0, false);
    }
    // generator hall: big machines
    b.boxB('metal', -26, 0, 0, 3.4, 2.6, 5.4);
    b.boxB('rust', -26, 2.6, 0, 1.4, 1.2, 2);
    b.boxB('metal', -26, 0, 8, 3.4, 2.6, 4);
    b.cyl('metal', -20, 3.4, 4, 0.4, 0.4, 8, 8, Math.PI / 2, 0, 0, false);
    // chest-high control desks
    for (let i = 0; i < 4; i++) b.boxB('metal', 20 + i * 2.4, 0, 2, 2.0, 1.0, 0.9, 0.2, true);
    b.boxB('warmGlow', 21, 1.1, 1.1, 2.2, 0.9, 0.06, 0.2, false);
    // hanging cables
    for (let i = 0; i < 8; i++) {
      const x = b.rng.range(-28, 28), z = b.rng.range(-28, 30);
      P.wiresBetween(b, [x, 4.2, z], [x + b.rng.range(-4, 4), 4.2, z + b.rng.range(-4, 4)], 0.8);
    }
    // debris on floor
    for (let i = 0; i < 40; i++) {
      const s = b.rng.range(0.06, 0.24);
      b.box(b.rng() < 0.5 ? 'floorConcrete' : 'rust', b.rng.range(-26, 26), s * 0.4, b.rng.range(-30, 30), s, s * 0.4, s * 1.4, b.rng() * 6, false);
    }
    // blast door frames
    b.boxB('metal', 0, 0, 20.2, 5.6, 4.0, 0.5, 0, false);
    b.boxB('metal', 0, 0, -10.2, 5.2, 3.8, 0.5, 0, false);
  },
  intro: [
    { who: 'КЛЕЩ', text: 'Фонари включаем. Тут темно, как у меня в голове после отпуска.' },
    { who: 'ЛИС', text: 'Тихо. Слышишь? Генератор работает. Значит, кто-то есть.' },
    { who: 'ВОРОН', text: 'Серверный зал в конце. Без света не разберёмся — работаем связкой.' },
  ],
  objectives: [
    {
      id: 'hall',
      text: 'Пройти КПП бункера',
      type: 'reach', at: [0, 20], radius: 5, clearRadius: 16,
      spawns: [{ x: -4, z: 14, count: 2, skill: 0.55 }, { x: 5, z: 10, count: 2, skill: 0.55 }],
      say: [
        { who: 'ЛИС', text: 'Контакт в коридоре! Прижали!' },
        { who: 'ВОРОН', text: 'Гранату в проём — и вперёд!' },
      ],
      next: 'control',
    },
    {
      id: 'control',
      text: 'Скопировать записи в комнате связи',
      type: 'reach', at: [23, 6], radius: 4, clearRadius: 12,
      spawns: [{ x: 20, z: 8, count: 3, skill: 0.6 }, { x: 28, z: 12, count: 2, skill: 0.6 }],
      evidence: true, evidenceAt: [25, 4],
      say: [
        { who: 'КЛЕЩ', text: 'Диски. Полгода разговоров. Командир, он здесь называет наш отряд расходным материалом.' },
        { who: 'ВОРОН', text: 'Копируй всё. Лис, на выход.' },
      ],
      next: 'power',
    },
    {
      id: 'hold_control',
      text: 'Удерживать комнату связи — идёт копирование',
      type: 'hold',
      at: [23, 6],
      radius: 6,
      hold: 45,
      clearRadius: 16,
      spawns: [
        { x: 14, z: 14, count: 3, skill: 0.62 },
        { x: 30, z: -2, count: 3, skill: 0.62 },
      ],
      say: [
        { who: 'КЛЕЩ', text: 'Копирую. Свет мигает — они знают, что мы здесь.' },
        { who: 'ВОРОН', text: 'Фонари в коридор. Держим дверь.' },
      ],
    },

    {
      id: 'power',
      text: 'Отключить генератор — обесточить бункер',
      type: 'reach', at: [-24, 4], radius: 4.5, clearRadius: 14,
      spawns: [{ x: -20, z: 8, count: 2, skill: 0.6 }, { x: -28, z: -2, count: 2, skill: 0.6 }],
      say: [{ who: 'КЛЕЩ', text: 'Ворон! На пол! Сзади!' }],
      next: 'klesch',
    },
    {
      id: 'klesch',
      text: 'Вытащить Клеща к шахте выхода',
      type: 'custom', at: [-14, -26], radius: 4,
      say: [{ who: 'ВОРОН', text: 'Клещ! Держись, слышишь?! Держись!' }],
      next: 'escape',
    },
    {
      id: 'escape',
      text: 'Уйти по вентиляционной шахте',
      type: 'reach', at: [2, -32], radius: 3.5,
      say: [{ who: 'ЛИС', text: 'Ворон, идём. Он уже ничего не чувствует.' }],
    },
  ],
  evidence: { id: 'vault', title: 'ЗАПИСИ БУНКЕРА', text: 'Шесть месяцев переговоров. Громов продаёт обе стороны конфликта и докладывает наверх, что «контролирует ситуацию».' },
  kleschDeath: {
    at: [-24, 4],
    radius: 6,
    lines: [
      { who: 'КЛЕЩ', text: 'Ворон… кажется, меня зацепило.' },
      { who: 'ВОРОН', text: 'Клещ, лежи! Лис, прикрой!' },
      { who: 'КЛЕЩ', text: 'Не надо… не таскай меня. Скажи им, что мы были здесь не зря.' },
      { who: 'ЛИС', text: 'Ворон… он ушёл.' },
    ],
  },
  outro: [
    { who: 'ВОРОН', text: 'Он ушёл, Лис.' },
    { who: 'ЛИС', text: 'Мы все уйдём. Вопрос — с чем. У нас есть записи. Этого хватит.' },
  ],
};

/* ═══════════════════════════ MISSION 5 — FACTORY ═══════════════════════════ */

const M5 = {
  id: 5,
  name: 'ВОЛНА',
  code: 'ОПЕРАЦИЯ 05',
  place: 'ЗАВОД «ВОЛНА»',
  date: '09 МАРТА 2029 · 21:35',
  cond: 'ЛИВЕНЬ · +6°C · ПРОЖЕКТОРА',
  squad: 'ЛИС · СОКОЛ',
  brief:
    'Завод не закрывался ни на день после начала конфликта. Здесь перегружают оружие и деньги. В конторе — складские книги с печатью штаба Громова. Территория под током, охрана усилена. Работаем в дождь: камеры слепнут.',
  seed: 5505,
  bounds: { x0: -52, z0: -52, x1: 52, z1: 52 },
  start: { x: 0, z: 44, yaw: 0 },
  perimeter: 'wall',
  perimeterHeight: 3,
  allies: [
    { name: 'ЛИС', role: 'ЛИС', pos: [2.5, 38], weapon: 'rifle', skill: 0.85 },
    { name: 'СОКОЛ', role: 'СОКОЛ', pos: [-2.5, 38], weapon: 'rifle', skill: 0.7 },
  ],
  theme: {
    exposure: 1.52,
    ground: 'asphalt', groundWet: true, puddles: true, litter: 120,
    fog: { color: 0x1e282c, density: 0.02 },
    sky: { top: 0x101a20, horizon: 0x2e3d45, ground: 0x090e10, sunDir: [0.2, 0.5, -0.8], sunColor: 0x9fb4c2, sunSize: 0.00008, stars: 0.4, clouds: 0.9, haze: 0.62 },
    hemi: { sky: 0x6d8794, ground: 0x24271f, intensity: 1.45 },
    ambient: { color: 0x4c5a5c, intensity: 1.0 },
    fill: { near: 0xa9c0c8, nearIntensity: 5 },
    sun: { color: 0x93a9b6, intensity: 1.0, dir: [0.2, 0.5, -0.8], shadow: true },
    tint: { concrete: 0x8a8d86, concreteDark: 0x757a75, metal: 0x859092, rust: 0x907c66, asphalt: 0x767e82, grate: 0x82887f },
    water: { level: -0.35, deep: 0x050b0d, shallow: 0x101c1f, sky: 0x25343b, spec: 0xb9ccd4 },
    puddleColor: 0x0b1418,
    weather: 'rain', weatherOpts: { count: 3400, alpha: 0.42, speed: 26 },
    navCell: 0.85,
  },
  layout(b) {
    // gate / wall entry
    P.floodMast(b, { x: -8, z: 34, h: 13 });
    P.floodMast(b, { x: 10, z: 34, h: 13 });
    P.checkpointBarrier(b, { x: -1, z: 32, ry: 0.1 });
    P.sandbagNest(b, { x: 4, z: 30, ry: 0.2 });
    P.watchtower(b, { x: -14, z: 28, h: 7 });
    P.watchtower(b, { x: 16, z: 28, h: 7 });

    // tank farm
    P.tank(b, { x: 22, z: 8, r: 3.4, h: 8 });
    P.tank(b, { x: 34, z: 14, r: 2.8, h: 7 });
    P.tank(b, { x: 30, z: -6, r: 3.0, h: 9 });
    P.tank(b, { x: -30, z: 16, r: 3.2, h: 7 });
    P.pipeRun(b, { x: 0, z: 12, len: 70, ry: Math.PI / 2, y: 2.2, r: 0.3 });
    P.pipeRun(b, { x: 4, z: 12, len: 60, ry: Math.PI / 2, y: 1.4, r: 0.2 });
    P.pipeRun(b, { x: -40, z: -10, len: 44, ry: 0, y: 3.0, r: 0.24 });

    // main shop hall - enterable
    b.boxB('concreteDark', -18, 0, -14, 40, 0.1, 26);
    b.boxB('metal', -18, 0, -27, 40, 12, 0.5);
    b.boxB('metal', -18, 0, -1.2, 40, 12, 0.5);
    b.boxB('metal', -38, 0, -14, 0.5, 12, 26);
    b.boxB('metal', 2, 0, -14, 0.5, 12, 26);
    b.boxB('rust', -18, 12, -14, 41, 0.4, 27, 0, false);
    // openings in the hall
    b.boxB('metal', -10, 0, -1.0, 10, 7, 0.6, 0, false);
    b.boxB('metal', 4, 0, -14, 0.5, 6, 12, 0, false);
    // roof trusses
    for (let i = 0; i < 8; i++) {
      b.boxB('metal', -36 + i * 5, 8.4, -14, 0.3, 0.3, 26, 0, false);
      b.line('metal', [[-38 + i * 5, 9, -27], [-36 + i * 5, 12, -14], [-38 + i * 5, 9, -1]]);
    }
    P.catwalk(b, { x0: -36, z0: -24, x1: 0, z1: -24, y: 7.2, w: 1.8 });
    P.ladder(b, { x: -36.5, y0: 0, z: -24, h: 7.2 });
    // machines inside
    for (let i = 0; i < 5; i++) {
      b.boxB('metal', -32 + i * 8, 0, -8, 4, 2.2, 3);
      b.cyl('rust', -32 + i * 8, 2.6, -8, 0.5, 0.5, 1.6, 8, 0, 0, 0, false);
      b.boxB('rust', -30 + i * 8, 0, -20, 2.4, 1.6, 2.4);
    }
    for (let i = 0; i < 8; i++) P.crateStack(b, { x: b.rng.range(-36, -2), z: b.rng.range(-26, -4), n: b.rng.int(1, 3) });
    P.floodLightMount(b, { x: -30, y: 11.4, z: -14, ry: Math.PI / 2, intensity: 50 });
    P.floodLightMount(b, { x: -6, y: 11.4, z: -14, ry: Math.PI / 2, intensity: 50 });

    // control room block (east of hall)
    b.boxB('concreteDark', 16, 0, -18, 14, 0.1, 12);
    b.boxB('concrete', 16, 0, -24, 14, 5, 0.5);
    b.boxB('concrete', 16, 0, -12, 14, 5, 0.5);
    b.boxB('concrete', 9, 0, -18, 0.5, 5, 12);
    b.boxB('concrete', 23, 0, -18, 0.5, 5, 12);
    b.boxB('concrete', 16, 5, -18, 14.6, 0.4, 12.6);
    b.boxB('glass', 9, 1.8, -15, 0.06, 2, 4, 0, false);
    for (let i = 0; i < 3; i++) b.boxB('metal', 12 + i * 3.2, 0, -20, 2.4, 1.0, 1.0);
    b.boxB('warmGlow', 14, 1.1, -19.2, 2.6, 0.9, 0.05, 0, false);
    b.lights.push({ type: 'point', color: 0xffd9a0, intensity: 11, dist: 14, pos: [16, 2.6, -18] });

    // rail yard at north
    for (let i = 0; i < 3; i++) {
      const z = -38 - i * 3.6;
      b.boxB('metal', 0, 0, z, 96, 0.16, 0.16, 0, false);
      b.boxB('metal', 0, 0, z + 1.5, 96, 0.16, 0.16, 0, false);
      for (let x = -44; x <= 44; x += 3) b.boxB('wood', x, 0, z + 0.75, 1.8, 0.16, 2.4, 0, false);
    }
    b.boxB('metalRed', 26, 0, -40, 3, 3.4, 12);
    b.boxB('metal', 26, 3.4, -40, 3.2, 0.4, 12.2, 0, false);
    P.container(b, { x: -20, z: -40, ry: 0, colorIdx: 2, stack: 2 });
    P.container(b, { x: -34, z: -42, ry: 0.1, colorIdx: 1 });
    P.carWreck(b, { x: 40, z: -6, ry: 0.8 });
    P.truck(b, { x: -44, z: 4, ry: 1.4 });
    P.barrelFire(b, { x: 8, z: 22 });
    for (let i = 0; i < 12; i++) P.barrel(b, { x: b.rng.range(-40, 40), z: b.rng.range(-30, 40), col: b.rng() < 0.5 ? 'metal' : 'rust' });
    P.powerPole(b, { x: 40, z: 24, h: 10 });
    P.powerPole(b, { x: 44, z: -2, h: 10 });
    P.wiresBetween(b, [40, 9.4, 24], [44, 9.4, -2], 2.6);
    P.sandbagWall(b, { x: 5, z: 2, len: 6, ry: 0.3, layers: 3 });
    P.sandbagWall(b, { x: -8, z: -4, len: 5, ry: 1.4, layers: 3 });
    P.debrisField(b, { x: 40, z: 30, r: 10, n: 30 });
    P.floodMast(b, { x: 42, z: -20, h: 15 });
    P.floodMast(b, { x: -46, z: -30, h: 13 });
    P.debrisField(b, { x: -20, z: 24, r: 12, n: 40 });
  },
  intro: [
    { who: 'СОКОЛ', text: 'Ворон, это Сокол. Лис сказал, вам нужен человек, который умеет считать патроны.' },
    { who: 'ВОРОН', text: 'Нужен человек, который умеет не умирать. Держись за Лисом.' },
    { who: 'ЛИС', text: 'Завод под током. Ворота впереди, прожектора — по нам. Входим быстро.' },
  ],
  objectives: [
    {
      id: 'gate',
      text: 'Пройти через КПП завода',
      type: 'reach', at: [0, 30], radius: 5, clearRadius: 18,
      spawns: [{ x: -6, z: 26, count: 3, skill: 0.6 }, { x: 8, z: 24, count: 2, skill: 0.6 }],
      say: [
        { who: 'СОКОЛ', text: 'Двое на вышке! Я их вижу!' },
        { who: 'ЛИС', text: 'Ворон, влево, влево!' },
      ],
      next: 'tanks',
    },
    {
      id: 'tanks',
      text: 'Пройти через парк резервуаров',
      type: 'reach', at: [20, 8], radius: 6, clearRadius: 20,
      spawns: [{ x: 26, z: 6, count: 3, skill: 0.6 }, { x: 16, z: -4, count: 2, skill: 0.65 }],
      say: [{ who: 'ВОРОН', text: 'Укрываемся за резервуарами. Не давайте им обойти!' }],
      next: 'hall',
    },
    {
      id: 'hall',
      text: 'Зачистить сборочный цех',
      type: 'reach', at: [-18, -12], radius: 6, clearRadius: 22,
      spawns: [{ x: -14, z: -18, count: 3, skill: 0.62 }, { x: -28, z: -8, count: 3, skill: 0.62 }],
      say: [
        { who: 'СОКОЛ', text: 'В цеху пулемёт на катwalk! Сверху поливает!' },
        { who: 'ЛИС', text: 'Ворон, отвлеки, я обойду справа!' },
      ],
      next: 'ledger',
    },
    {
      id: 'ledger',
      text: 'Изъять складские книги в конторе',
      type: 'reach', at: [16, -18], radius: 4, clearRadius: 12,
      spawns: [{ x: 13, z: -20, count: 2, skill: 0.65 }],
      evidence: true, evidenceAt: [18, -20],
      say: [
        { who: 'ЛИС', text: 'Книги. Каждая поставка — две подписи. Одна его.' },
        { who: 'ВОРОН', text: 'Радио, у нас всё. Выходим через железнодорожные пути.' },
        { who: 'РАДИО', text: 'Ворон, слушай меня: завтра он будет на базе «Гранит». Это твой единственный день.', radio: true },
      ],
      next: 'rail',
    },
    {
      id: 'hold_ledger',
      text: 'Прикрыть контору с книгами',
      type: 'hold',
      at: [16, -18],
      radius: 6,
      hold: 42,
      clearRadius: 18,
      spawns: [
        { x: 8, z: -10, count: 3, skill: 0.62 },
        { x: 26, z: -26, count: 3, skill: 0.62 },
      ],
      say: [
        { who: 'ЛИС', text: 'Книги тяжёлые, командир. Ещё немного.' },
        { who: 'ВОРОН', text: 'Прикрываю. Не подставляйтесь.' },
      ],
    },

    {
      id: 'rail',
      text: 'Уйти к железнодорожным путям',
      type: 'reach', at: [0, -44], radius: 5, clearRadius: 20,
      spawns: [{ x: 20, z: -40, count: 3, skill: 0.62 }, { x: -18, z: -44, count: 3, skill: 0.62 }],
      say: [{ who: 'СОКОЛ', text: 'Поезд ушёл. Уходим пешком, вдоль насыпи.' }],
    },
  ],
  evidence: { id: 'ledger', title: 'СКЛАДСКИЕ КНИГИ', text: 'Двойная бухгалтерия завода. Партии оружия уходят обеим сторонам с одной подписью: «ГРАНИТ».' },
  outro: [
    { who: 'ЛИС', text: 'Ворон. Это последняя бумага. Дальше только база и его лицо.' },
    { who: 'ВОРОН', text: 'Тогда пусть посмотрит мне в глаза.' },
  ],
};

/* ═══════════════════════════ MISSION 6 — BASE ═══════════════════════════ */

const M6 = {
  id: 6,
  name: 'ГРАНИТ',
  code: 'ОПЕРАЦИЯ 06',
  place: 'БАЗА «ГРАНИТ»',
  date: '10 МАРТА 2029 · 05:50',
  cond: 'РАССВЕТ · ТУМАН · ВЕТЕР СТИХ',
  squad: 'ЛИС · СОКОЛ',
  brief:
    'Последний рубеж. База «Гранит» — его база, его люди, его правила. Документов достаточно, чтобы его уничтожить, — если они дойдут до тех, кто не боится их читать. Громов ждёт в командном пункте. У тебя один заход.',
  seed: 6606,
  bounds: { x0: -56, z0: -56, x1: 56, z1: 56 },
  start: { x: 0, z: 48, yaw: 0 },
  perimeter: 'wall',
  perimeterHeight: 4,
  allies: [
    { name: 'ЛИС', role: 'ЛИС', pos: [2.5, 42], weapon: 'rifle', skill: 0.88 },
    { name: 'СОКОЛ', role: 'СОКОЛ', pos: [-2.5, 42], weapon: 'rifle', skill: 0.74 },
  ],
  theme: {
    exposure: 1.05,
    ground: 'concrete', litter: 110, puddles: true,
    fog: { color: 0x5d6a6e, density: 0.024 },
    sky: { top: 0x2d4352, horizon: 0xc9a887, ground: 0x3e3d34, sunDir: [-0.75, 0.22, -0.62], sunColor: 0xffb478, sunSize: 0.00012, stars: 0, clouds: 0.7, haze: 0.8 },
    hemi: { sky: 0x8ea3ad, ground: 0x3a362c, intensity: 0.7 },
    ambient: { color: 0x5b5a4b, intensity: 0.4 },
    sun: { color: 0xffc794, intensity: 1.2, dir: [-0.72, 0.26, -0.64], shadow: true, shadowExtent: 52 },
    tint: { concrete: 0x93918a, concreteDark: 0x7e7c74, metal: 0x8d9598, rust: 0x8d7d6a, asphalt: 0x87857c },
    weather: 'dust', weatherOpts: { count: 1200, alpha: 0.26 },
    navCell: 0.85,
  },
  layout(b) {
    const B = b.bounds;
    // breach point at the south wall
    b.boxB('concreteDark', 0, 0, B.z1 - 0.6, 9, 4, 1.2);
    b.boxB('concreteDark', 0, 3.2, B.z1 - 0.6, 9.4, 0.5, 1.4, 0, false);
    P.rubblePile(b, { x: 0, z: B.z1 - 2.5, r: 3.4, n: 30 });
    P.sandbagNest(b, { x: 0, z: 44, ry: 0.1 });
    P.floodMast(b, { x: -10, z: 42, h: 11 });
    P.floodMast(b, { x: 11, z: 42, h: 11 });

    // barracks blocks
    P.building(b, { x: -26, z: 20, w: 22, d: 14, h: 7.4, floors: 2, ruin: 0.05, lit: 0.3 });
    P.building(b, { x: 26, z: 18, w: 20, d: 12, h: 6.4, floors: 2, ruin: 0.05, lit: 0.25 });
    // command post
    P.building(b, { x: 0, z: -12, w: 20, d: 16, h: 9, floors: 3, ruin: 0.02, lit: 0.35 });
    b.boxB('metal', 0, 0, -4.2, 5, 3.2, 1.0);
    b.lights.push({ type: 'point', color: 0xa8d8ff, intensity: 12, dist: 16, pos: [0, 4, -6] });
    P.antenna(b, { x: 7, z: -18, h: 10 });
    P.satelliteDish(b, { x: -7, y: 9, z: -14, ry: 0.4, s: 1.6 });
    // helipad + fuel
    P.helipad(b, { x: 0, z: -38, r: 8 });
    P.floodMast(b, { x: -12, z: -42, h: 12, color: 0xfff1d0 });
    P.floodMast(b, { x: 12, z: -42, h: 12, color: 0xfff1d0 });
    b.boxB('metal', 18, 0, -30, 8, 2.4, 5);
    for (let i = 0; i < 4; i++) P.barrel(b, { x: 10 + i * 0.9, z: -28 + (i % 2) * 1.2 });
    // vehicles
    P.truck(b, { x: -16, z: -30, ry: 0.2 });
    P.truck(b, { x: 16, z: 34, ry: 2.8 });
    P.carWreck(b, { x: -8, z: 26, ry: 1.1, burnt: false });
    P.carWreck(b, { x: 22, z: -4, ry: 0.3 });
    // watchtowers on the wall corners
    P.watchtower(b, { x: B.x0 + 5, z: B.z0 + 12, h: 8 });
    P.watchtower(b, { x: B.x1 - 5, z: B.z0 + 12, h: 8 });
    P.watchtower(b, { x: B.x0 + 5, z: B.z1 - 12, h: 8 });
    P.watchtower(b, { x: B.x1 - 5, z: B.z1 - 12, h: 8 });
    // sandbag lines and barriers
    for (let i = 0; i < 6; i++) P.sandbagWall(b, { x: -18 + i * 7.5, z: 2, len: 6, ry: 0.02, layers: 3 });
    P.jerseyBarrier(b, { x: -10, z: -24, len: 5, ry: 1.5 });
    P.jerseyBarrier(b, { x: 10, z: -24, len: 5, ry: 1.5 });
    P.sandbagNest(b, { x: -22, z: -2, ry: 0.9 });
    P.sandbagNest(b, { x: 22, z: -2, ry: -0.9 });
    // fence lines inside base
    P.fence(b, { x0: -40, z0: 6, x1: -12, z1: 6, h: 2 });
    P.fence(b, { x0: 12, z0: 6, x1: 40, z1: 6, h: 2 });
    P.fence(b, { x0: -40, z0: -22, x1: -14, z1: -22, h: 2 });
    P.fence(b, { x0: 14, z0: -22, x1: 40, z1: -22, h: 2 });
    P.checkpointBarrier(b, { x: 0, z: 8, ry: 0.05 });
    // power + clutter
    P.powerPole(b, { x: -42, z: 30, h: 9 });
    P.powerPole(b, { x: -42, z: 2, h: 9 });
    P.wiresBetween(b, [-42, 8.4, 30], [-42, 8.4, 2], 2.2);
    P.generator(b, { x: -14, z: 14, ry: 0.4 });
    P.generator(b, { x: 14, z: 12, ry: -0.3 });
    for (let i = 0; i < 10; i++) P.crateStack(b, { x: b.rng.range(-34, 34), z: b.rng.range(-30, 36), n: b.rng.int(1, 3) });
    for (let i = 0; i < 14; i++) P.barrel(b, { x: b.rng.range(-36, 36), z: b.rng.range(-32, 38) });
    P.debrisField(b, { x: 0, z: 30, r: 12, n: 34 });
    P.barrelFire(b, { x: -6, z: 34 });
    P.barrelFire(b, { x: 20, z: -14 });
    // a flag mast for silhouette
    b.cylB('metal', -2, 0, -20, 0.07, 12, 6);
    b.boxB('cloth', -1.4, 9.4, -20, 1.4, 2.2, 0.04, 0, false);
  },
  intro: [
    { who: 'СОКОЛ', text: 'База впереди. Туман, смена караула через шесть минут. Это наш шанс.' },
    { who: 'ЛИС', text: 'Ворон, последний раз спрашиваю: ты уверен, что мы не идём на смерть за бумажку?' },
    { who: 'ВОРОН', text: 'За бумажку — нет. За Байкала и Клеща — да.' },
    { who: 'РАДИО', text: 'Ворон, командование уже в воздухе. У тебя меньше часа.', radio: true },
  ],
  objectives: [
    {
      id: 'breach',
      text: 'Пробиться через южные ворота',
      type: 'reach', at: [0, 40], radius: 5, clearRadius: 18,
      spawns: [{ x: -8, z: 34, count: 3, skill: 0.65 }, { x: 9, z: 34, count: 3, skill: 0.65 }],
      say: [
        { who: 'СОКОЛ', text: 'Стрелки на вышках! Снимаю правого!' },
        { who: 'ЛИС', text: 'Ворон, вперёд, не стой в проёме!' },
      ],
      next: 'barracks',
    },
    {
      id: 'barracks',
      text: 'Зачистить казармы',
      type: 'reach', at: [24, 16], radius: 6, clearRadius: 20,
      spawns: [{ x: 22, z: 12, count: 3, skill: 0.68 }, { x: 30, z: 22, count: 2, skill: 0.68 }],
      say: [{ who: 'ЛИС', text: 'Казармы чистые. Он держит людей у КП.' }],
      next: 'command',
    },
    {
      id: 'hold_barracks',
      text: 'Удерживать казармы — расчистить путь к КП',
      type: 'hold',
      at: [24, 16],
      radius: 7,
      hold: 45,
      clearRadius: 22,
      spawns: [
        { x: 16, z: 26, count: 3, skill: 0.65 },
        { x: 32, z: 6, count: 3, skill: 0.65 },
      ],
      say: [
        { who: 'ЛИС', text: 'Казармы зачищены. Дай мне минуту — соберу людей.' },
        { who: 'ВОРОН', text: 'Минута. Потом идём за ним.' },
      ],
    },

    {
      id: 'command',
      text: 'Войти в командный пункт',
      type: 'reach', at: [0, -4], radius: 4.5, clearRadius: 16,
      spawns: [{ x: -4, z: 0, count: 2, skill: 0.7 }, { x: 6, z: -2, count: 2, skill: 0.7 }],
      say: [
        { who: 'СОКОЛ', text: 'Ворон, у тебя чисто. Мы держим периметр.' },
        { who: 'ЛИС', text: 'Иди. Это твой разговор.' },
      ],
      next: 'gromov',
    },
    {
      id: 'gromov',
      text: 'Найти Громова',
      type: 'custom', at: [0, -14], radius: 5,
      say: [{ who: 'ГРОМОВ', text: 'Алексей. Я знал, что ты придёшь. Садись, у нас мало времени.' }],
      next: 'choice',
    },
    {
      id: 'choice',
      text: 'Принять решение',
      type: 'choice', at: [0, -38], radius: 6,
    },
  ],
  evidence: { id: 'order', title: 'ПРИКАЗ НА ЛИКВИДАЦИЮ', text: 'Последний документ: приказ на уничтожение группы «Ворон» за подписью полковника Громова.' },
  gromovScene: {
    at: [0, -14],
    radius: 7,
    lines: [
      { who: 'ГРОМОВ', text: 'Ты жив. Это уже больше, чем я планировал.' },
      { who: 'ВОРОН', text: 'Байкал мёртв. Клещ мёртв. Ты продавал обе стороны, пока мы умирали за тебя.' },
      { who: 'ГРОМОВ', text: 'Я покупал время. Пока ты воевал за идею, я держал этот регион от большой войны.' },
      { who: 'ВОРОН', text: 'Ты держал его в своей кассе.' },
      { who: 'ГРОМОВ', text: 'У тебя есть записи. У меня есть командование. Решай, Алексей. Только помни: правильного ответа нет.' },
    ],
  },
  outro: [],
};

export const MISSIONS = [M1, M2, M3, BUNKER, M5, M6];

export const ENDINGS = {
  hand: {
    title: 'ПРОТОКОЛ',
    paragraphs: [
      'Ты передаёшь записи и задержанного командованию. Формально — всё по уставу. Восемь дней ты пишешь рапорты в комнате без окон.',
      'Через месяц Громов выходит из здания штаба под аплодисменты: «недостаточно доказательств», «процедурные нарушения», «заслуги перед регионом». Тебе вручают медаль и переводят на север, в учебный центр.',
      'Документы исчезают из архива. Через полгода «Гранит» снова появляется в сводках — уже как советник. Улики не пропали. Просто их некому читать.',
      'Ты жив. Ты прав. И это ничего не изменило.',
    ],
    quote: '«Ты сделал всё правильно, Ворон. Именно поэтому он жив». — Лис',
  },
  kill: {
    title: 'НАРУШИТЕЛЬ',
    paragraphs: [
      'Ты не даёшь ему встать. Один выстрел, и полковник Громов падает на бетон своего же плаца. Ты стоишь над ним, пока не приходит вертолёт.',
      'Записи уходят в эфир — открытым каналом, всем. Через сутки регион знает правду. Через двое — тебя объявляют нарушителем: убийство старшего офицера, самовольное оставление части, шесть пунктов обвинения.',
      'Лис и Сокол остаются, чтобы прикрыть твой отход. Их судьбу ты узнаёшь через год, из списка потерь.',
      'Правда вышла наружу. Ты — нет. Ты живёшь в горах и слышишь своё имя только в новостях, где тебя называют убийцей.',
      'Иногда ночью ты думаешь: был ли другой путь. Ответа нет.',
    ],
    quote: '«Ты сделал то, что не смогли сделать все остальные. Именно поэтому тебя и объявят преступником». — Лис',
  },
  both: {
    title: 'ДВЕ ВЕРСИИ',
    paragraphs: [
      'Оба исхода записаны. Оба существуют одновременно: в одном мире ты отдаёшь его суду, в другом — пуле. Ни один не чище другого.',
      'Ты выбрал тот, который сможешь носить.',
    ],
  },
};
