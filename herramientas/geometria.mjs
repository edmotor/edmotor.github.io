// Genera la geometría del motor, la palanca y las piezas de cada servicio.
// Hornea la oclusión (sombra de contacto) por vértice y guarda todo en motor.json
import * as T from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { MeshBVH } from 'three-mesh-bvh';
import fs from 'fs'; import zlib from 'zlib';

const PI = Math.PI, BX = [-1.5, -.5, .5, 1.5], CR = .42, LB = 1.36;
const V = (x, y, z) => new T.Vector3(x, y, z);
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new T.Matrix4().compose(V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), typeof s === 'number' ? V(s, s, s) : s);

// ---------- formas básicas ----------
const rr = (w, h, r, cx = 0, cy = 0, S = T.Shape) => { const s = new S(), x = cx - w / 2, y = cy - h / 2; r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4);
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, PI / 2, PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, PI, 1.5 * PI); return s; };
const hoyo = (x, y, r) => { const n = Math.round(Math.min(44, 7 + r * 90)), a = []; for (let i = n; i > 0; i--) a.push([x + r * Math.cos(i / n * 2 * PI), y + r * Math.sin(i / n * 2 * PI)]); return pol(a, T.Path); };
const pol = (pts, S = T.Shape) => { const s = new S(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); s.closePath(); return s; };
// Extrusión centrada en Z con canto redondeado
const ext = (s, d, b = .03, seg = 8, bs = 1) => { const g = new T.ExtrudeGeometry(s, { depth: Math.max(d - 2 * b, .001), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: bs, curveSegments: seg, steps: 1 }); g.translate(0, 0, -d / 2 + b); return g; };
const caja = (w, h, d, r = .05, b = .03) => ext(rr(w, h, r), d, b, Math.min(w, h) > .8 ? 4 : 2, Math.min(w, h) > .8 ? 2 : 1);
const torno = (pts, seg = 48) => { let a = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }); if (a < 0) pts = [...pts].reverse(); return new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), seg); };
// Normales suaves con peso por área: las caras grandes quedan planas y los cantos redondeados
const normales = (g, ang) => { const p = g.attributes.position, n = p.count, F = [], mapa = new Map(), cs = Math.cos(ang), a = V(), b = V(), c = V(), N = new Float32Array(n * 3), ll = []; for (let i = 0; i < n; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); const f = b.clone().sub(a).cross(c.clone().sub(a)); const l = f.length(); F.push([f, l > 1e-12 ? f.clone().divideScalar(l) : f.clone()]); }
  for (let i = 0; i < n; i++) { const k = Math.round(p.getX(i) * 2e3) + ',' + Math.round(p.getY(i) * 2e3) + ',' + Math.round(p.getZ(i) * 2e3); ll.push(k); (mapa.get(k) || mapa.set(k, []).get(k)).push(i / 3 | 0); }
  for (let i = 0; i < n; i++) { const u = F[i / 3 | 0][1]; a.set(0, 0, 0); for (const j of mapa.get(ll[i])) if (F[j][1].dot(u) > cs) a.add(F[j][0]); a.normalize(); if (!a.lengthSq()) a.copy(u); N.set([a.x, a.y, a.z], i * 3); } g.setAttribute('normal', new T.BufferAttribute(N, 3)); return g; };
const cil = (r, h, seg = 32, b = .02, r2 = r) => torno([[0, -h / 2], [r - b, -h / 2], [r, -h / 2 + b], [r2, h / 2 - b], [r2 - b, h / 2], [0, h / 2]], seg);
const anillo = (ro, ri, h, seg = 48, b = .015) => torno([[ri, -h / 2 + b], [ri + b, -h / 2], [ro - b, -h / 2], [ro, -h / 2 + b], [ro, h / 2 - b], [ro - b, h / 2], [ri + b, h / 2], [ri, h / 2 - b], [ri, -h / 2 + b]], seg);
const curva = pts => new T.CatmullRomCurve3(pts.map(p => V(...p)), false, 'centripetal');
const tubo = (pts, r, n = 40, seg = 14) => { const g = new T.TubeGeometry(curva(pts), n, r, seg, false); return g; };
const tapon = (p, dir, r, seg = 14) => { const g = new T.CircleGeometry(r, seg); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 0, 1), dir.clone().normalize())); g.translate(p.x, p.y, p.z); return g; };
const tuboTapado = (pts, r, n = 40, seg = 14) => { const c = curva(pts); return mergeGeometries([limpia(new T.TubeGeometry(c, n, r, seg, false)), limpia(tapon(c.getPoint(0), c.getTangent(0).negate(), r, seg)), limpia(tapon(c.getPoint(1), c.getTangent(1), r, seg))]); };
const engrane = (r, n, d, prof = .06, huecos = [], b = .012, fino = .5) => { const s = new T.Shape(); for (let i = 0; i < n; i++) { const a = i / n * 2 * PI, p = PI / n; const q = [[r - prof, a - p], [r - prof, a - p * fino], [r, a - p * fino * .55], [r, a + p * fino * .55], [r - prof, a + p * fino]]; q.forEach(([R, t], k) => (i + k) ? s.lineTo(R * Math.cos(t), R * Math.sin(t)) : s.moveTo(R * Math.cos(t), R * Math.sin(t))); } s.closePath(); s.holes.push(...huecos); return ext(s, d, b, 24, 1); };
const EX = [0, 0, PI / 2], EZ = [PI / 2, 0, 0];           // girar el eje Y hacia X o hacia Z
const limpia = g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (!g.attributes.normal) g.computeVertexNormals(); return g; };

// ---------- armador de piezas ----------
const PIEZAS = [];
let actual;
const pieza = (id, fn, op = {}) => { actual = { id, mats: {}, inst: op.inst || null, solo: !!op.solo, paso: op.paso || .36 }; fn((mat, g, m, op2 = {}) => { g = limpia(g); if (m) g.applyMatrix4(Array.isArray(m) ? M(...m) : m); (actual.mats[mat] ||= []).push({ g, liso: op2.liso ?? .62, tinte: op2.tinte }); }); PIEZAS.push(actual); };
const tornillo = (add, x, y, z, eje = 'y', r = .055, h = .06, mat = 'acero') => { const R = eje === 'y' ? [0, 0, 0] : eje === 'x' ? EX : eje === '-x' ? [0, 0, PI / 2] : EZ; const o = eje === '-x' ? -1 : 1, d = eje === 'y' ? V(0, 1, 0) : eje === 'z' ? V(0, 0, 1) : V(o, 0, 0);
  add(mat, cil(r * 1.35, .02, 12, .006), M(x + d.x * .01, y + d.y * .01, z + d.z * .01, ...R)); add(mat, cil(r, h, 6, .012), M(x + d.x * (h / 2 + .02), y + d.y * (h / 2 + .02), z + d.z * (h / 2 + .02), ...R), { liso: .3 }); };

// ---------- letras de la marca (mismas formas que el logo del SVG) ----------
const INC = .33;                                          // inclinación
const LET = {
  E: { w: 1.12, p: [[[0, 0], [1.06, 0], [1.06, .26], [.34, .26], [.34, .385], [.98, .385], [.98, .615], [.34, .615], [.34, .74], [1.06, .74], [1.06, 1], [0, 1]]] },
  D: { w: 1.24, d: 1 }, O: { w: 1.18, o: 1 },
  M: { w: 1.3, p: [[[0, 0], [.27, 0], [.27, .62], [.5, .2], [.72, .2], [.95, .62], [.95, 0], [1.22, 0], [1.22, 1], [.92, 1], [.61, .45], [.3, 1], [0, 1]]] },
  T: { w: 1.06, p: [[[.36, 0], [.64, 0], [.64, .75], [1, .75], [1, 1], [0, 1], [0, .75], [.36, .75]]] },
  R: { w: 1.14, r: 1 } };
const letra = (c, ox, inc = INC) => { const sh = (x, y) => [ox + x + y * inc, y], S = [];
  const arco = (cx, cy, rx, ry, a, b, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const t = a + (b - a) * i / n; return sh(cx + rx * Math.cos(t), cy + ry * Math.sin(t)); });
  if (LET[c].p) LET[c].p.forEach(p => S.push(pol(p.map(q => sh(...q)))));
  if (c === 'D') { const s = pol([sh(0, 0), sh(.66, 0), ...arco(.66, .44, .46, .44, -PI / 2, 0), ...arco(.66, .56, .46, .44, 0, PI / 2), sh(0, 1)]); s.holes.push(pol([sh(.33, .25), sh(.33, .75), ...arco(.62, .57, .2, .18, PI / 2, 0), ...arco(.62, .43, .2, .18, 0, -PI / 2)], T.Path)); S.push(s); }
  if (c === 'O') { const s = pol([...arco(.36, .36, .36, .36, PI, 1.5 * PI), ...arco(.74, .36, .36, .36, -PI / 2, 0), ...arco(.74, .64, .36, .36, 0, PI / 2), ...arco(.36, .64, .36, .36, PI / 2, PI)]); s.holes.push(pol([...arco(.44, .56, .15, .19, PI, PI / 2), ...arco(.66, .56, .15, .19, PI / 2, 0), ...arco(.66, .44, .15, .19, 0, -PI / 2), ...arco(.44, .44, .15, .19, -PI / 2, -PI)], T.Path)); S.push(s); }
  if (c === 'R') { const s = pol([sh(0, 0), sh(.29, 0), sh(.29, .3), sh(.5, .3), sh(.74, 0), sh(1.08, 0), sh(.8, .34), ...arco(.78, .655, .28, .345, -PI / 2.6, PI / 2), sh(0, 1)]); s.holes.push(pol([sh(.29, .53), sh(.29, .77), ...arco(.7, .65, .1, .12, PI / 2, -PI / 2)], T.Path)); S.push(s); }
  return S; };
const palabra = (txt, sep = .06) => { let x = 0; const out = []; for (const c of txt) { if (c === ' ') { x += .34; continue; } out.push({ c, s: letra(c, x) }); x += LET[c].w + sep; } return { out, w: x }; };

// ---------- BLOQUE ----------
const LARGO = 4.3;
pieza('bloque', add => { actual.paso = .3;
  const s = new T.Shape(), zc = .1, R = .57, a0 = Math.asin(.5 / R), dz = Math.sqrt(R * R - .25);
  s.moveTo(-2, -(zc + dz)); BX.forEach(b => s.absarc(b, -zc, R, -PI / 2 - a0, -PI / 2 + a0)); s.lineTo(2.1, -(zc + dz)); s.lineTo(2.1, zc + dz); s.lineTo(2, zc + dz);
  [...BX].reverse().forEach(b => s.absarc(b, zc, R, PI / 2 - a0, PI / 2 + a0)); s.lineTo(-2.1, zc + dz); s.lineTo(-2.1, -(zc + dz)); s.closePath();
  s.holes.push(...BX.map(b => hoyo(b, 0, .43)));
  add('aluminio', ext(s, 1.3, .03, 14), M(0, 1.36, 0, PI / 2));
  const cub = rr(LARGO, 1.56, .12); cub.holes.push(...BX.map(b => hoyo(b, 0, .432)), ...[-2, -1, 0, 1, 2].flatMap(x => [hoyo(x, .62, .045), hoyo(x, -.62, .045)]));
  add('mecanizado', ext(cub, .16, .012, 20), M(0, 1.97, 0, PI / 2));
  BX.forEach(b => add('acero', anillo(.436, .415, 1.38, 48, .008), M(b, 1.365, 0)));
  // falda del cigüeñal
  const fal = rr(LARGO, 1.86, .16); fal.holes.push(rr(4.02, 1.56, .1, 0, 0, T.Path)); add('aluminio', ext(fal, 1.02, .035, 6), M(0, .23, 0, PI / 2));
  add('aluminio', caja(LARGO - .06, 1.7, .1, .14, .03), M(0, .72, 0, PI / 2)); // hombro
  for (const x of [-2.09, -1, 0, 1, 2.09]) { const w = new T.Shape(); w.moveTo(-.79, .72); w.lineTo(-.79, .02); w.lineTo(-.26, .02); w.absarc(0, .0, .26, PI, 0, true); w.lineTo(.79, .02); w.lineTo(.79, .72); w.closePath(); add('aluminio', ext(w, .14, .012, 12), M(x, 0, 0, 0, PI / 2));
    if (Math.abs(x) < 2) { const c = new T.Shape(); c.moveTo(-.42, 0); c.lineTo(-.42, -.2); c.quadraticCurveTo(-.4, -.34, -.2, -.36); c.lineTo(.2, -.36); c.quadraticCurveTo(.4, -.34, .42, -.2); c.lineTo(.42, 0); c.lineTo(.23, 0); c.absarc(0, 0, .23, 0, -PI, true); c.closePath(); add('acero', ext(c, .2, .015, 12), M(x, .0, 0, 0, PI / 2)); for (const z of [-.33, .33]) tornillo(add, x, -.3, z, 'y', .05, -.05); } }
  // nervios, tornillos y tapones
  for (const z of [1, -1]) {
    [-1.9, -1.2, -.65, 0, .65, 1.2, 1.9].forEach(x => add('aluminio', caja(.07, .82, .1, .02, .015), M(x, .22, z * .95)));
    add('aluminio', caja(4.1, .07, .1, .02, .015), M(0, .34, z * .95)); add('aluminio', caja(4.2, .1, .14, .03, .02), M(0, -.22, z * .94));
    [-2, -1, 0, 1, 2].forEach(x => { add('aluminio', cil(.11, 1.1, 18, .02), M(x * .995, 1.35, z * .585)); add('aluminio', caja(.05, .3, .22, .02, .012), M(x * .995, .84, z * .74, z * .5)); });
    BX.forEach(b => { add('aluminio', anillo(.2, .15, .05, 28, .012), M(b, 1.28, z * .665, ...EZ)); add('acero', torno([[0, -.02], [.13, -.02], [.15, .02], [.15, .03]], 28), M(b, 1.28, z * .665, z * PI / 2, 0, 0)); });
  }
  add('aluminio', caja(.62, .5, .16, .08, .03), M(.95, .28, 1.0)); [[.74, .14], [1.16, .14], [.74, .42], [1.16, .42]].forEach(([x, y]) => tornillo(add, x, y, 1.08, 'z', .045, .05));
  add('aluminio', cil(.33, .16, 32, .03), M(-1.02, .1, .98, ...EZ)); add('mecanizado', cil(.29, .03, 32, .01), M(-1.02, .1, 1.065, ...EZ));
  add('negro', caja(.16, .12, .14, .03, .02), M(.1, .62, .98)); add('amarillo', caja(.12, .09, .08, .02, .012), M(.1, .62, 1.08));
  // tapa trasera
  const cola = rr(1.9, 1.0, .1); cola.holes.push(hoyo(0, -.2, .3)); add('aluminio', ext(cola, .05, .012, 16), M(2.14, .2, 0, 0, PI / 2));
});

// ---------- CÁRTER ----------
pieza('carter', add => { actual.paso = .3;
  add('negro', caja(LARGO, 1.9, .08, .16, .02), M(0, -.33, 0, PI / 2));
  add('negro', caja(LARGO - .3, 1.56, .42, .2, .08), M(0, -.55, 0, PI / 2)); add('negro', caja(2.1, 1.5, .8, .22, .1), M(.85, -.74, 0, PI / 2));
  for (const z of [1, -1]) { for (let i = 0; i < 9; i++) tornillo(add, -1.96 + i * .49, -.4, z * .87, 'y', .04, -.05); for (let i = 0; i < 6; i++) add('negro', caja(.05, .56, .06, .02, .015), M(.05 + i * .32, -.78, z * .755)); }
  tornillo(add, .5, -.95, .75, 'z', .1, .09, 'amarillo'); add('acero', anillo(.15, .08, .02, 24, .005), M(.5, -.95, .755, ...EZ));
});

// ---------- EMPAQUE ----------
pieza('empaque', add => {
  const s = rr(LARGO, 1.56, .12); s.holes.push(...BX.map(b => hoyo(b, 0, .445)), ...[-2, -1, 0, 1, 2].flatMap(x => [hoyo(x, .62, .06), hoyo(x, -.62, .06)]), ...[-1.5, -.5, .5, 1.5].flatMap(x => [hoyo(x - .16, .63, .035), hoyo(x + .16, .63, .035), hoyo(x - .16, -.63, .035), hoyo(x + .16, -.63, .035)]));
  add('amarilloM', ext(s, .03, .004, 6, 1), M(0, 2.068, 0, PI / 2)); BX.forEach(b => add('acero', anillo(.475, .435, .044, 56, .01), M(b, 2.068, 0)));
});

// ---------- CULATA ----------
const YL = 2.99, ZL = .45, INCV = .3;
pieza('culata', add => { actual.paso = .3;
  const b = rr(LARGO, 1.56, .12); add('mecanizado', ext(b, .05, .008, 8), M(0, 2.115, 0, PI / 2));
  add('aluminio', caja(LARGO - .04, 1.52, .4, .12, .03), M(0, 2.33, 0, PI / 2));
  const p = rr(LARGO, 1.74, .14); p.holes.push(rr(4.06, 1.5, .1, 0, 0, T.Path)); add('aluminio', ext(p, .46, .02, 8), M(0, 2.7, 0, PI / 2)); add('mecanizado', (() => { const q = rr(LARGO, 1.76, .14); q.holes.push(rr(4.05, 1.49, .1, 0, 0, T.Path)); return ext(q, .03, .006, 8); })(), M(0, 2.925, 0, PI / 2));
  add('aluminio', caja(4.1, 1.52, .06, .08, .015), M(0, 2.5, 0, PI / 2));
  for (const x of [-2, -1, 0, 1, 2]) for (const z of [ZL, -ZL]) { const c = new T.Shape(); c.moveTo(-.23, 2.5); c.lineTo(-.23, YL); c.lineTo(-.125, YL); c.absarc(0, YL, .125, PI, 0, false); c.lineTo(.23, YL); c.lineTo(.23, 2.5); c.closePath(); add('aluminio', ext(c, .17, .012, 12), M(x * .99, 0, z, 0, PI / 2)); }
  BX.forEach(b => { add('aluminio', anillo(.17, .12, .62, 28, .015), M(b, 2.78, 0)); });
  for (const z of [1, -1]) {
    BX.forEach(b => { const f = rr(.78, .5, .12); f.holes.push(hoyo(0, 0, .15)); add('mecanizado', ext(f, .06, .012, 16), M(b, 2.4, z * .8)); add('oscuro', cil(.15, .01, 24, .002), M(b, 2.4, z * .795, ...EZ)); add('aluminio', caja(.5, .12, .1, .04, .02), M(b, 2.76, z * .88)); });
    [-2, -1, 0, 1, 2].forEach(x => add('aluminio', caja(.09, .6, .1, .03, .02), M(x * 1.0, 2.52, z * .84)));
  }
  add('aluminio', caja(.5, .4, .18, .1, .03), M(2.2, 2.52, .3, 0, PI / 2)); add('aluminio', cil(.17, .24, 28, .02), M(2.36, 2.54, .3, ...EX));
  [[-.02, .16], [.62, .38]].forEach(() => 0); tornillo(add, 2.28, 2.66, .12, 'x', .045, .05); tornillo(add, 2.28, 2.4, .48, 'x', .045, .05);
});

// ---------- VÁLVULAS Y RESORTES ----------
const valvM = []; BX.forEach(b => [-.21, .21].forEach(dx => [1, -1].forEach(z => valvM.push(M(b + dx, 2.14, z * .2, z * INCV)))));
pieza('valvulas', add => { add('acero', torno([[0, 0], [.13, 0], [.165, .015], [.165, .035], [.08, .09], [.034, .17], [.028, .3], [.028, .78], [0, .79]], 28)); }, { inst: valvM });
pieza('resortes', add => { const n = 5.5, pts = []; for (let i = 0; i <= 90; i++) { const t = i / 90; pts.push([.088 * Math.cos(t * n * 2 * PI), .4 + t * .3, .088 * Math.sin(t * n * 2 * PI)]); } add('azulM', new T.TubeGeometry(curva(pts), 110, .0155, 6), null, { liso: 1.2 }); add('acero', cil(.12, .035, 20, .008), M(0, .72, 0)); }, { inst: valvM });

// ---------- ÁRBOLES DE LEVAS ----------
const FASE = [0, 3 * PI / 2, PI / 2, PI]; // orden de encendido 1-3-4-2, a media vuelta del cigüeñal
const leva = (id, z, desf) => pieza(id, add => {
  add('acero', cil(.075, 4.5, 24, .015), M(-.12, 0, 0, ...EX)); [-2, -1, 0, 1, 2].forEach(x => add('cromo', cil(.115, .2, 28, .012), M(x * .99, 0, 0, ...EX)));
  BX.forEach((b, i) => [-.21, .21].forEach(dx => { const s = new T.Shape(); const a = .115, h = .2, r2 = .045, t = Math.acos((a - r2) / h); s.absarc(0, 0, a, t, 2 * PI - t, false); s.absarc(h, 0, r2, -t, t, false); s.closePath(); add('cromo', ext(s, .15, .01, 20), M(b + dx, 0, 0, FASE[i] + desf, 0, 0).multiply(M(0, 0, 0, 0, PI / 2)).multiply(M(0, 0, 0, 0, 0, PI / 2))); }));
  add('mecanizado', cil(.17, .06, 28, .015), M(-2.25, 0, 0, ...EX));
}, { centro: [0, YL, z] });
leva('levaA', ZL, -.95); leva('levaB', -ZL, .95);
const puM = [-2, -1, 0, 1, 2].flatMap(x => [M(x * .99, YL, ZL), M(x * .99, YL, -ZL)]);
pieza('puentes', add => { const c = new T.Shape(); c.moveTo(-.23, 0); c.lineTo(-.23, .07); c.lineTo(-.15, .09); c.absarc(0, 0, .18, PI * .82, PI * .18, true); c.lineTo(.15, .09); c.lineTo(.23, .07); c.lineTo(.23, 0); c.lineTo(.122, 0); c.absarc(0, 0, .122, 0, PI, false); c.closePath(); add('mecanizado', ext(c, .17, .012, 14), M(0, .004, 0, 0, PI / 2)); tornillo(add, 0, .075, .185, 'y', .035, .045); tornillo(add, 0, .075, -.185, 'y', .035, .045); }, { inst: puM });

// ---------- TAPA DE VÁLVULAS ----------
pieza('tapa', add => { actual.paso = .17;
  const s = pol([[-.87, 0], [-.87, .16], [-.6, .56], [-.22, .6], [-.17, .36], [.17, .36], [.22, .6], [.44, .6], [.87, .2], [.87, 0]]);
  add('azul', ext(s, LARGO, .055, 6, 3), M(0, 2.96, 0, 0, -PI / 2).multiply(M(0, 0, 0, 0, 0, 0)));
  add('azul', caja(LARGO + .04, 1.82, .08, .14, .02), M(0, 2.985, 0, PI / 2));
  // nervios sobre los lomos
  for (let i = 0; i < 5; i++) add('azul', caja(3.6, .03, .035, .012, .01), M(0, 3.575, -.28 - i * .065));
  // marca en relieve sobre la cara inclinada
  const { out, w } = palabra('ED MOTOR'), al = .36, esc = al, ang = Math.atan2(.4, .43), base = M(0, 3.36, .655, -(PI / 2 - ang), 0, 0);
  out.forEach(({ c, s }) => s.forEach(q => add('blanco', ext(q, .1, .02, 8, 1), base.clone().multiply(M(-(w * esc) / 2 - .06, -al / 2, .012, 0, 0, 0, V(esc, esc, .6))), { liso: .5 })));
  // tornillos perimetrales
  for (const z of [1, -1]) [-1.95, -1, 0, 1, 1.95].forEach(x => { add('azul', cil(.09, .1, 18, .015), M(x, 3.04, z * .85)); tornillo(add, x, 3.08, z * .85, 'y', .045, .05); });
  // tapa del aceite
  add('azul', cil(.23, .07, 32, .015), M(1.35, 3.57, -.42)); const g = engrane(.22, 18, .16, .025, [], .02, .6); add('amarillo', g, M(1.35, 3.68, -.42, PI / 2)); add('amarillo', caja(.32, .075, .09, .03, .02), M(1.35, 3.79, -.42, 0, .5));
  // respiradero
  add('negro', tuboTapado([[-1.5, 3.55, -.4], [-1.5, 3.74, -.42], [-1.42, 3.82, -.62], [-1.3, 3.72, -.95], [-1.25, 3.6, -1.12]], .06, 36, 12)); add('acero', anillo(.085, .055, .05, 20, .01), M(-1.5, 3.63, -.4));
});

// ---------- BOBINAS, BUJÍAS Y ARNÉS ----------
const bobM = BX.map(b => M(b, 3.32, 0));
pieza('bobinas', add => { add('negro', caja(.3, .28, .17, .05, .03), M(0, .1, 0, PI / 2)); add('negro', caja(.2, .2, .1, .04, .02), M(0, .21, 0, PI / 2)); add('goma', cil(.1, .7, 20, .02, .115), M(0, -.32, 0)); add('amarillo', caja(.13, .12, .13, .025, .015), M(.19, .13, 0)); tornillo(add, 0, .17, .2, 'y', .04, .04); add('negro', caja(.12, .08, .12, .03, .015), M(0, .13, .19)); }, { inst: bobM });
const bujM = BX.map(b => M(b, 2.12, 0));
pieza('bujias', add => { add('acero', torno([[0, -.02], [.028, -.02], [.028, .03], [.075, .03], [.08, .045], [.08, .06], [.07, .068], [.08, .076], [.08, .09], [.07, .098], [.08, .106], [.08, .12], [.07, .128], [.08, .136], [.08, .15], [.07, .158], [.08, .166], [.085, .2], [.12, .21], [.12, .235], [.09, .25]], 28)); add('acero', cil(.125, .11, 6, .012), M(0, .3, 0), { liso: .3 }); add('ceramica', torno([[.085, .35], [.085, .38], [.065, .42], [.062, .44], [.068, .455], [.062, .47], [.068, .485], [.062, .5], [.068, .515], [.055, .56], [.05, .66], [.03, .68]], 28)); add('cromo', torno([[0, .8], [.035, .8], [.045, .785], [.045, .74], [.03, .72], [.045, .7], [.045, .67], [0, .665]], 20)); add('acero', tuboTapado([[.055, .03, 0], [.055, -.05, 0], [.04, -.068, 0], [-.01, -.07, 0]], .016, 14, 8)); }, { inst: bujM });
pieza('arnes', add => { add('amarillo', tuboTapado([[-1.75, 3.66, -.13], [-1.2, 3.7, -.15], [-.3, 3.68, -.13], [.6, 3.71, -.15], [1.6, 3.69, -.13], [2.1, 3.62, -.2], [2.28, 3.35, -.4], [2.3, 2.95, -.6]], .042, 90, 12)); BX.forEach(b => add('amarillo', tuboTapado([[b + .25, 3.45, 0], [b + .33, 3.5, -.02], [b + .33, 3.62, -.09], [b + .26, 3.69, -.14]], .024, 18, 8))); [-1.5, -.35, .5, 1.5].forEach(x => add('negro', cil(.056, .07, 16, .01), M(x, 3.7, -.14, ...EX))); });

// ---------- MÚLTIPLE DE ESCAPE (titanio azulado) ----------
pieza('escape', add => {
  const J = V(.62, .62, 1.42), of = [[-.13, .12], [-.13, -.12], [.13, .12], [.13, -.12]];
  BX.forEach((b, i) => { const [ox, oz] = of[i]; const f = rr(.72, .44, .12); add('mecanizado', ext(f, .06, .012, 8), M(b, 2.4, .862)); for (const dx of [-.29, .29]) tornillo(add, b + dx, 2.4 + (dx > 0 ? .13 : -.13), .89, 'z', .04, .05);
    const m = (b + J.x) / 2, pts = [[b, 2.4, .87], [b, 2.4, 1.08], [b + (J.x - b) * .1, 2.25, 1.32 + (i % 2) * .05], [b + (J.x - b) * .42, 1.72 - Math.abs(b - J.x) * .06, 1.5 + oz * .5], [b + (J.x - b) * .82 + ox * .6, 1.2, 1.47 + oz], [J.x + ox, .86, J.z + oz], [J.x + ox * .9, .66, J.z + oz * .9]];
    add('titanio', tubo(pts, .128, 64, 18), null, { tinte: p => Math.min(1, Math.max(0, (2.4 - p.y) / 1.75 * .8 + (p.z - .87) * .35)), liso: 1.2 }); add('titanio', anillo(.155, .12, .05, 26, .015), M(b, 2.4, .92, ...EZ), { tinte: () => 0 }); });
  add('titanio', torno([[.27, .72], [.275, .66], [.26, .52], [.2, .3], [.17, .22], [.17, .12]], 32), M(J.x, 0, J.z), { tinte: p => .8 });
  add('titanio', tubo([[J.x, .14, J.z], [J.x + .02, -.2, J.z - .02], [J.x + .3, -.62, 1.36], [J.x + .9, -.86, 1.3], [J.x + 1.6, -.9, 1.28], [J.x + 2.1, -.9, 1.28]], .168, 60, 20), null, { tinte: p => Math.min(1, .72 + (p.x - J.x) * .2), liso: 1.2 });
  add('mecanizado', anillo(.3, .16, .07, 32, .015), M(J.x + 2.12, -.9, 1.28, ...EX)); add('oscuro', cil(.16, .02, 24, .004), M(J.x + 2.12, -.9, 1.28, ...EX)); add('acero', cil(.05, .16, 6, .01), M(J.x + .2, .02, J.z + .2, .9, 0, -.6)); add('negro', cil(.06, .2, 16, .02), M(J.x + .3, .12, J.z + .31, .9, 0, -.6));
});

// ---------- MÚLTIPLE DE ADMISIÓN ----------
pieza('admision', add => {
  BX.forEach(b => { add('aluminio', ext(rr(.72, .44, .12), .06, .012, 8), M(b, 2.4, -.862)); add('aluminio', tubo([[b, 2.4, -.86], [b, 2.42, -1.15], [b, 2.62, -1.5], [b, 3.0, -1.72], [b, 3.4, -1.66], [b, 3.62, -1.42]], .15, 40, 18), null, { liso: 1.2 }); add('azulM', cil(.055, .34, 16, .015), M(b, 2.72, -1.02, .5)); add('negro', caja(.12, .1, .12, .02, .012), M(b + .09, 2.8, -1.1, .5)); });
  add('aluminio', torno([[0, -2.02], [.2, -2.02], [.3, -1.94], [.34, -1.8], [.34, 1.8], [.3, 1.94], [.22, 2.0], [.22, 2.1]], 40), M(0, 3.6, -1.3, ...EX), { liso: .9 }); [-1, 0, 1].forEach(x => add('aluminio', anillo(.365, .33, .05, 40, .012), M(x, 3.6, -1.3, ...EX)));
  add('azulM', cil(.065, 3.7, 18, .015), M(0, 2.9, -1.13, ...EX)); add('acero', cil(.08, .08, 6, .012), M(-1.89, 2.9, -1.13, ...EX));
  // cuerpo de aceleración y filtro cónico (hacia +x, que es -y del torno)
  add('mecanizado', anillo(.29, .18, .16, 32, .02), M(-2.14, 3.6, -1.3, ...EX)); add('negro', caja(.2, .22, .3, .04, .03), M(-2.14, 3.86, -1.3)); add('azul', anillo(.27, .2, .3, 32, .03), M(-2.36, 3.6, -1.3, ...EX));
  const plg = []; const n = 34; const s = new T.Shape(); for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * 2 * PI, r = i % 2 ? .4 : .345; i ? s.lineTo(r * Math.cos(a), r * Math.sin(a)) : s.moveTo(r * Math.cos(a), r * Math.sin(a)); } s.closePath();
  const cono = new T.ExtrudeGeometry(s, { depth: .62, bevelEnabled: false, steps: 6 }); const po = cono.attributes.position; for (let i = 0; i < po.count; i++) { const k = 1 - .3 * po.getZ(i) / .62; po.setX(i, po.getX(i) * k); po.setY(i, po.getY(i) * k); } cono.computeVertexNormals(); add('amarillo', cono, M(-2.52, 3.6, -1.3, 0, -PI / 2), { liso: .25 }); add('cromo', cil(.31, .07, 36, .025, .27), M(-3.17, 3.6, -1.3, 0, 0, PI / 2)); add('goma', anillo(.42, .22, .07, 36, .02), M(-2.5, 3.6, -1.3, ...EX));
});

// ---------- CIGÜEÑAL ----------
const TH = [0, PI, PI, 0];
pieza('ciguenal', add => {
  [-2, -1, 0, 1, 2].forEach(x => add('cromo', cil(.215, .28, 36, .012), M(x, 0, 0, ...EX)));
  BX.forEach((b, i) => { const c = Math.cos(TH[i]); add('cromo', cil(.18, .26, 32, .01), M(b, CR * c, 0, ...EX));
    for (const dx of [-.2, .2]) { const s = new T.Shape(); s.absarc(0, -.0, .57, PI * 1.13, PI * 1.87, false); s.lineTo(.3, .08); s.absarc(0, CR, .245, -.35, PI + .35, false); s.lineTo(-.3, .08); s.closePath(); add('acero', ext(s, .125, .02, 18), M(b + dx, 0, 0, i === 1 || i === 2 ? PI : 0, PI / 2)); } });
  add('acero', cil(.13, .95, 28, .015), M(-2.5, 0, 0, ...EX)); add('acero', cil(.3, .14, 40, .02), M(2.2, 0, 0, ...EX));
}, { centro: [0, 0, 0] });

// ---------- PISTONES Y BIELAS ----------
const perno = th => CR * Math.cos(th) + Math.sqrt(LB * LB - (CR * Math.sin(th)) ** 2);
const pisM = BX.map((b, i) => M(b, perno(TH[i]), 0)), bieM = BX.map((b, i) => { const y = perno(TH[i]); return M(b, y, 0, Math.atan2(-CR * Math.sin(TH[i]), y - CR * Math.cos(TH[i]))); });
pieza('pistones', add => {
  const R = .408, ran = .385; add('mecanizado', torno([[0, .235], [.24, .235], [.27, .262], [R - .02, .262], [R, .245], [R, .215], [ran, .212], [ran, .183], [R, .18], [R, .152], [ran, .149], [ran, .12], [R, .117], [R, .09], [ran, .087], [ran, .05], [R, .047], [R, -.02], [R, -.3], [R - .03, -.32], [R - .045, -.3], [R - .05, .0], [0, .05]], 56), null, { liso: .5 });
  add('oscuro', anillo(R + .006, ran - .01, .022, 56, .004), M(0, .198, 0)); add('oscuro', anillo(R + .006, ran - .01, .022, 56, .004), M(0, .134, 0)); add('acero', anillo(R + .004, ran - .01, .03, 56, .004), M(0, .068, 0));
  for (const x of [1, -1]) { add('mecanizado', anillo(.16, .1, .05, 28, .01), M(x * .392, 0, 0, ...EX)); add('cromo', anillo(.098, .05, .1, 24, .01), M(x * .365, 0, 0, ...EX)); } add('cromo', cil(.095, .7, 24, .01), M(0, 0, 0, ...EX));
}, { inst: pisM });
pieza('bielas', add => {
  const s = new T.Shape(); s.moveTo(-.13, -.12); s.lineTo(-.155, -LB + .3); s.lineTo(.155, -LB + .3); s.lineTo(.13, -.12); s.closePath(); const h = pol([[-.075, -.24], [-.09, -LB + .36], [.09, -LB + .36], [.075, -.24]]);
  add('acero', ext(s, .1, .012, 6), M(0, 0, 0, 0, PI / 2)); for (const z of [-1, 1]) add('acero', caja(.2, LB - .42, .04, .015, .008), M(0, -LB / 2 - .02, z * .125, 0, PI / 2 * 0));
  add('acero', anillo(.175, .098, .24, 32, .012), M(0, 0, 0, ...EX)); add('acero', anillo(.285, .185, .235, 40, .012), M(0, -LB, 0, ...EX)); add('amarilloM', anillo(.19, .181, .24, 40, .003), M(0, -LB, 0, ...EX));
  for (const z of [-1, 1]) { add('acero', caja(.2, .3, .13, .03, .015), M(0, -LB, z * .265)); add('oscuro', cil(.045, .42, 6, .01), M(0, -LB - .03, z * .275), { liso: .3 }); }
}, { inst: bieM });

// ---------- DISTRIBUCIÓN ----------
const camino = (circ, n) => { // correa exterior alrededor de círculos [z,y,r,sentido] en orden
  const pts = [], N = circ.length, tan = []; for (let i = 0; i < N; i++) { const [ax, ay, ar, as] = circ[i], [bx, by, br, bs] = circ[(i + 1) % N]; const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy), th = Math.atan2(dy, dx), k = (ar * as - br * bs) / d, al = th - Math.acos(Math.max(-1, Math.min(1, k))); tan.push([[ax + ar * as * Math.cos(al), ay + ar * as * Math.sin(al)], [bx + br * bs * Math.cos(al), by + br * bs * Math.sin(al)]]); }
  for (let i = 0; i < N; i++) { const [cx, cy, r, s] = circ[i], e = tan[(i + N - 1) % N][1], o = tan[i][0]; let a = Math.atan2(e[1] - cy, e[0] - cx), b = Math.atan2(o[1] - cy, o[0] - cx); if (s > 0) while (b < a) b += 2 * PI; else while (b > a) b -= 2 * PI; const m = Math.max(2, Math.ceil(Math.abs(b - a) * r / .05)); for (let j = 0; j <= m; j++) { const t = a + (b - a) * j / m; pts.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } const q = tan[i][1], L = Math.hypot(q[0] - o[0], q[1] - o[1]), w = Math.floor(L / .12); for (let j = 1; j < w; j++) pts.push([o[0] + (q[0] - o[0]) * j / w, o[1] + (q[1] - o[1]) * j / w]); }
  let L = 0; const ac = pts.map((p, i) => { const q = pts[(i + 1) % pts.length], v = L; L += Math.hypot(q[0] - p[0], q[1] - p[1]); return v; }); const out = []; let j = 0; for (let i = 0; i < n; i++) { const t = i / n * L; while (j < pts.length - 1 && ac[j + 1] <= t) j++; const p = pts[j], q = pts[(j + 1) % pts.length], l = (j < pts.length - 1 ? ac[j + 1] : L) - ac[j], f = l > 1e-6 ? (t - ac[j]) / l : 0; out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); } return { pts: out, L }; };
const cinta = (c, ancho, g, x) => { const n = c.pts.length, pos = []; const nor = c.pts.map((p, i) => { const a = c.pts[(i + n - 1) % n], b = c.pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; }); const P = (i, o, w) => { const p = c.pts[i % n], k = nor[i % n]; return [x + w, p[1] + k[1] * o, p[0] + k[0] * o]; }; const quad = (a, b, d, e) => pos.push(...a, ...b, ...d, ...a, ...d, ...e); const h = ancho / 2; for (let i = 0; i < n; i++) { const j = i + 1; quad(P(i, g, -h), P(i, g, h), P(j, g, h), P(j, g, -h)); quad(P(i, 0, h), P(i, 0, -h), P(j, 0, -h), P(j, 0, h)); quad(P(i, g, h), P(i, 0, h), P(j, 0, h), P(j, g, h)); quad(P(i, 0, -h), P(i, g, -h), P(j, g, -h), P(j, 0, -h)); } const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); G.computeVertexNormals(); return G; };
const XD = -2.42, RD = .4, NT = 128;
const cD = camino([[0, 0, .2, 1], [.62, 1.75, .2, -1], [ZL, YL, RD, 1], [-ZL, YL, RD, 1], [-.6, 1.35, .17, -1]], 220);
const dientes = camino([[0, 0, .2, 1], [.62, 1.75, .2, -1], [ZL, YL, RD, 1], [-ZL, YL, RD, 1], [-.6, 1.35, .17, -1]], NT * 4);
pieza('correa', add => { add('goma', cinta(cD, .28, .045, XD), null, { liso: 1 }); });
pieza('diente', add => { add('goma', caja(.05, .27, .045, .012, .01), M(0, 0, 0, PI / 2, 0, PI / 2)); }, { solo: true, inst: [M()] });
const pinon = (id, z) => pieza(id, add => { const h = [...Array(5)].map((_, i) => hoyo(.2 * Math.cos(i * 2 * PI / 5), .2 * Math.sin(i * 2 * PI / 5), .07)); add('acero', engrane(RD - .005, 44, .26, .045, h, .01), M(0, 0, 0, 0, PI / 2), { liso: .5 }); add('azul', cil(.3, .03, 40, .01), M(-.135, 0, 0, ...EX)); add('azul', anillo(.33, .29, .04, 44, .01), M(-.14, 0, 0, ...EX)); h.forEach((_, i) => add('oscuro', cil(.068, .035, 18, .004), M(-.137, .2 * Math.sin(i * 2 * PI / 5), .2 * Math.cos(i * 2 * PI / 5), ...EX))); tornillo(add, -.15, 0, 0, '-x', .08, .07); }, { centro: [XD, YL, z] });
pinon('pinonA', ZL); pinon('pinonB', -ZL);
pieza('pinonC', add => { add('acero', engrane(.2, 22, .28, .035, [], .01), M(0, 0, 0, 0, PI / 2), { liso: .5 }); add('acero', cil(.26, .03, 36, .008), M(.15, 0, 0, ...EX)); }, { centro: [XD, 0, 0] });
pieza('tensores', add => { [[.62, 1.75, .155], [-.6, 1.35, .125]].forEach(([z, y, r]) => { add('mecanizado', cil(r, .3, 36, .02), M(XD, y, z, ...EX)); add('azulM', cil(r * .62, .33, 28, .012), M(XD, y, z, ...EX)); tornillo(add, XD - .165, y, z, '-x', .06, .06); }); add('aluminio', caja(.5, .3, .05, .1, .015), M(-2.18, 1.68, .55, 0, PI / 2)); });
const XP = -2.78, cA = camino([[0, 0, .44, 1], [1.3, .92, .2, 1], [.55, .95, .13, -1]], 150);
pieza('accesorios', add => {
  add('goma', cinta(cA, .2, .03, XP), null, { liso: 1 });
  // polea del cigüeñal
  const p = (r, x, w = .24) => { const q = [[r * .55, -w / 2], [r - .015, -w / 2], [r, -w / 2 + .012]]; for (let i = 0; i < 5; i++) { const y = -w / 2 + .03 + i * (w - .06) / 5; q.push([r, y], [r - .022, y + (w - .06) / 10], [r, y + (w - .06) / 5]); } q.push([r, w / 2 - .012], [r - .015, w / 2], [r * .55, w / 2]); return torno(q, 56); };
  add('negro', p(.435), M(XP, 0, 0, 0, 0, PI / 2), { liso: .4 }); add('negro', cil(.3, .14, 40, .02), M(XP, 0, 0, ...EX)); add('azulM', anillo(.35, .28, .05, 48, .012), M(XP - .1, 0, 0, ...EX)); add('mecanizado', cil(.17, .1, 36, .015), M(XP - .08, 0, 0, ...EX)); tornillo(add, XP - .12, 0, 0, '-x', .09, .08); for (let i = 0; i < 6; i++) add('oscuro', cil(.035, .02, 14, .003), M(XP - .068, .225 * Math.sin(i * PI / 3), .225 * Math.cos(i * PI / 3), ...EX));
  // alternador
  const ay = .92, az = 1.3; add('acero', p(.19), M(XP, ay, az, 0, 0, PI / 2), { liso: .4 }); tornillo(add, XP - .1, ay, az, '-x', .07, .07); add('acero', cil(.07, .4, 20, .01), M(XP + .2, ay, az, ...EX));
  add('aluminio', torno([[0, -.45], [.26, -.45], [.36, -.36], [.4, -.2], [.4, .22], [.34, .38], [.2, .44], [0, .44]], 44), M(-2.05, ay, az, ...EX), { liso: .7 }); for (let i = 0; i < 16; i++) { const a = i / 16 * 2 * PI; add('oscuro', caja(.16, .06, .03, .02, .008), M(-2.28, ay + .375 * Math.sin(a), az + .375 * Math.cos(a), -a + PI / 2 - PI / 2, 0, 0).multiply(M(0, 0, 0, 0, 0, 0))); add('cobre', caja(.14, .055, .03, .015, .008), M(-1.86, ay + .388 * Math.sin(a), az + .388 * Math.cos(a), -a, 0, 0)); } add('acero', anillo(.408, .38, .1, 44, .01), M(-2.05, ay, az, ...EX));
  add('aluminio', caja(.14, .5, .1, .04, .02), M(-2.05, .55, 1.12, -.5)); add('mecanizado', cil(.115, .26, 28, .02), M(XP, .95, .55, ...EX)); tornillo(add, XP - .13, .95, .55, '-x', .05, .05); add('aluminio', caja(.34, .34, .3, .06, .02), M(-2.35, .85, .78, 0, PI / 2 * 0));
});

// ---------- VOLANTE, EMBRAGUE, FILTRO, VARILLA, MANGUERA ----------
pieza('volante', add => { const h = [...Array(6)].map((_, i) => hoyo(.62 * Math.cos(i * PI / 3), .62 * Math.sin(i * PI / 3), .1)); add('acero', engrane(1.12, 104, .1, .045, [hoyo(0, 0, .95)], .008), M(0, 0, 0, 0, PI / 2), { liso: .4 }); const d = new T.Shape(); d.absarc(0, 0, 1.03, 0, 2 * PI); d.holes.push(...h, hoyo(0, 0, .1)); add('mecanizado', ext(d, .15, .02, 32), M(.02, 0, 0, 0, PI / 2)); for (let i = 0; i < 6; i++) tornillo(add, .095, .2 * Math.sin(i * PI / 3 + .3), .2 * Math.cos(i * PI / 3 + .3), 'x', .045, .04); }, { centro: [2.4, 0, 0] });
pieza('embrague', add => { add('azul', torno([[.46, .2], [.62, .2], [.7, .16], [.76, .02], [.9, .0], [.93, -.015], [.93, -.04], [.42, -.04]], 56), M(0, 0, 0, 0, 0, -PI / 2), { liso: .5 }); add('goma', anillo(.86, .45, .05, 56, .01), M(-.06, 0, 0, ...EX)); for (let i = 0; i < 18; i++) { const a = i / 18 * 2 * PI; add('acero', ext(pol([[.15, -.022], [.5, -.065], [.5, .065], [.15, .022]]), .025, .006, 4, 1), M(.19, 0, 0, -a, 0, 0).multiply(M(0, 0, 0, 0, PI / 2)).multiply(M(0, 0, 0, 0, 0, 0))); } add('cromo', anillo(.5, .45, .035, 48, .01), M(.2, 0, 0, ...EX)); for (let i = 0; i < 9; i++) { const a = i / 9 * 2 * PI; tornillo(add, .0, .87 * Math.sin(a), .87 * Math.cos(a), 'x', .04, .045, 'amarillo'); } }, { centro: [2.56, 0, 0] });
pieza('filtro', add => { add('amarillo', torno([[0, .74], [.12, .74], [.25, .7], [.29, .62], [.3, .56], [.3, .05], [.31, .03], [.31, 0], [.1, 0]], 48), null, { liso: .5 }); add('goma', anillo(.27, .2, .03, 40, .01), M(0, -.01, 0)); for (let i = 0; i < 14; i++) { const a = i / 14 * 2 * PI; add('amarillo', caja(.05, .13, .03, .012, .01), M(.292 * Math.cos(a), .6, .292 * Math.sin(a), 0, -a + PI / 2)); } add('azul', anillo(.304, .296, .24, 56, .002), M(0, .3, 0)); add('blanco', anillo(.305, .296, .03, 56, .002), M(0, .44, 0)); add('blanco', anillo(.305, .296, .03, 56, .002), M(0, .16, 0)); }, { centro: [-1.02, .1, 1.09], giro: [PI / 2, 0, 0] });
pieza('varilla', add => { add('acero', tuboTapado([[-1.98, .5, .98], [-1.98, .9, 1.0], [-1.95, 1.6, .95], [-1.94, 2.6, 1.0], [-1.94, 3.12, 1.03]], .035, 40, 10)); const a = []; for (let i = 0; i <= 28; i++) { const t = -PI / 2 + i / 28 * 2 * PI; a.push([-1.94 + .11 * Math.cos(t), 3.36 + .13 * Math.sin(t), 1.045]); } add('amarillo', new T.TubeGeometry(curva(a), 40, .032, 10), null, { liso: 1.2 }); add('amarillo', cil(.05, .16, 16, .015), M(-1.94, 3.17, 1.035)); });
pieza('manguera', add => { const p = [[2.42, 2.54, .3], [2.62, 2.54, .32], [2.8, 2.45, .48], [2.86, 2.2, .72], [2.84, 1.92, .95], [2.84, 1.72, 1.16]]; add('azul', tuboTapado(p, .165, 60, 20), null, { liso: 1.1 }); add('oscuro', tapon(V(...p[5]).add(V(0, -.008, .009)), V(0, -.68, .72), .13, 20)); const c = curva(p); [.05, .95].forEach(t => { const q = c.getPoint(t), d = c.getTangent(t), g = anillo(.185, .16, .07, 32, .01); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d)); add('acero', g, M(q.x, q.y, q.z)); }); });

// ---------- PIEZAS DE LOS SERVICIOS ----------
pieza('disco', add => { const d = () => { const s = new T.Shape(); s.absarc(0, 0, 1.3, 0, 2 * PI); s.holes.push(hoyo(0, 0, .72)); for (let i = 0; i < 10; i++) for (let k = 0; k < 3; k++) { const a = i / 10 * 2 * PI + k * .13, r = .84 + k * .16; s.holes.push(hoyo(r * Math.cos(a), r * Math.sin(a), .032)); } return s; };
  for (const x of [-.1, .1]) add('disco', ext(d(), .07, .01, 36), M(x, 0, 0, 0, PI / 2)); for (let i = 0; i < 32; i++) { const a = i / 32 * 2 * PI; add('acero', caja(.5, .03, .14, .01, .006), M(0, Math.sin(a) * 1.0, Math.cos(a) * 1.0, -a, 0, 0).multiply(M(0, 0, 0, 0, PI / 2)).multiply(M(0, 0, 0, 0, 0, 0))); }
  add('negro', torno([[.2, .34], [.56, .34], [.6, .3], [.6, .12], [.74, .1], [.74, .04], [.56, .04], [.56, .28], [.2, .3]], 56), M(0, 0, 0, 0, 0, PI / 2), { liso: .5 }); for (let i = 0; i < 5; i++) { const a = i * 2 * PI / 5; add('cromo', cil(.045, .34, 16, .015), M(-.46, .4 * Math.sin(a), .4 * Math.cos(a), ...EX)); add('oscuro', cil(.03, .02, 14, .003), M(-.345, .4 * Math.sin(a + .63), .4 * Math.cos(a + .63), ...EX)); } add('acero', torno([[0, .5], [.12, .5], [.17, .47], [.19, .3]], 32), M(0, 0, 0, 0, 0, PI / 2)); }, { solo: true });
pieza('mordaza', add => { const s = new T.Shape(), a0 = -.52, a1 = .52; s.absarc(0, 0, 1.52, a0, a1, false); s.absarc(0, 0, .86, a1 * .92, a0 * .92, true); s.closePath(); const v = new T.Path(); v.absarc(0, 0, 1.36, -.2, .2, false); v.absarc(0, 0, 1.08, .2, -.2, true); v.closePath();
  for (const x of [-.3, .3]) { add('amarillo', ext(s, .24, .045, 24, 3), M(x, 0, 0, 0, PI / 2)); } const p = new T.Shape(); p.absarc(0, 0, 1.56, a0, a1, false); p.absarc(0, 0, 1.36, a1, a0, true); p.closePath(); add('amarillo', ext(p, .62, .03, 24, 2), M(0, 0, 0, 0, PI / 2));
  for (const t of [-.3, .3]) add('mecanizado', cil(.13, .05, 32, .015), M(-.43, 1.14 * Math.sin(t), -1.14 * Math.cos(t), ...EX)); for (const t of [-.45, .45]) tornillo(add, -.42, 1.26 * Math.sin(t), -1.26 * Math.cos(t), '-x', .06, .06);
  const { out, w } = palabra('ED'), k = .2; out.forEach(({ s }) => s.forEach(q => add('negro', ext(q, .1, .01, 8, 1), M(-.43, -k / 2, -1.2, 0, -PI / 2, 0).multiply(M(-w * k / 2 - .02, 0, 0, 0, 0, 0, V(k, k, .5))), { liso: .5 }))); for (const x of [-.16, .16]) add('oscuro', ext(s, .05, .01, 20), M(x, 0, 0, 0, PI / 2)); }, { solo: true });
pieza('testigo', add => { // luz de motor del tablero
  const b = pol([[-.95, -.42], [-.95, .05], [-.68, .05], [-.68, .4], [-.42, .62], [.42, .62], [.6, .42], [.78, .42], [.78, .16], [.95, .16], [.95, -.62], [.78, -.62], [.78, -.36], [.62, -.36], [.62, -.72], [-.1, -.72], [-.34, -.48], [-.68, -.48], [-.68, -.2]].map(p => p));
  const o = [[-.7, .3], [-.46, .52], [.4, .52], [.56, .34], [.76, .34], [.76, .06], [.98, .06], [.98, -.56], [.76, -.56], [.76, -.3], [.6, -.3], [.6, -.7], [-.14, -.7], [-.38, -.44], [-.7, -.44], [-.7, -.16], [-.9, -.16], [-.9, -.5], [-1.06, -.5], [-1.06, .36], [-.9, .36], [-.9, .02], [-.7, .02]]; const s = pol(o); const f = .72, c = [[-.54, .22], [-.4, .36], [.33, .36], [.42, .24], [.42, -.52], [-.07, -.52], [-.31, -.28], [-.54, -.28]]; s.holes.push(pol([...c].reverse(), T.Path)); add('luz', ext(s, .2, .03, 6, 2)); add('luz', ext(pol([[-.42, .74], [.3, .74], [.3, .62], [.04, .62], [.04, .48], [-.16, .48], [-.16, .62], [-.42, .62]]), .2, .03, 4, 2)); add('luz', ext(pol([[.1, .26], [-.24, -.12], [-.04, -.12], [-.14, -.42], [.24, .0], [.03, .0]]), .2, .02, 4, 2)); }, { solo: true });

// ---------- PALANCA DE CAMBIOS ----------
const GX = .95, GZ = .92, AN = .15; // carriles
pieza('placa', add => { const h = new T.Path(), r = AN, e = [-GX, 0, GX]; // recorrido en H de tres carriles, contorno de una sola pieza (sentido horario)
  h.moveTo(-GX - r, 0); h.lineTo(-GX - r, GZ); h.absarc(-GX, GZ, r, PI, 0, true); h.lineTo(-GX + r, r); h.lineTo(-r, r); h.lineTo(-r, GZ); h.absarc(0, GZ, r, PI, 0, true); h.lineTo(r, r); h.lineTo(GX - r, r); h.lineTo(GX - r, GZ); h.absarc(GX, GZ, r, PI, 0, true); h.lineTo(GX + r, -GZ); h.absarc(GX, -GZ, r, 0, -PI, true); h.lineTo(GX - r, -r); h.lineTo(r, -r); h.lineTo(r, -GZ); h.absarc(0, -GZ, r, 0, -PI, true); h.lineTo(-r, -r); h.lineTo(-GX + r, -r); h.lineTo(-GX + r, -GZ); h.absarc(-GX, -GZ, r, 0, -PI, true); h.closePath();
  const s = rr(3.7, 3.3, .42); s.holes.push(h); add('placa', ext(s, .14, .025, 16, 3), M(0, 0, 0, -PI / 2)); const m = rr(3.98, 3.58, .54); m.holes.push(rr(3.72, 3.32, .43, 0, 0, T.Path)); add('negro', ext(m, .26, .05, 14, 3), M(0, -.05, 0, -PI / 2)); add('fondo', caja(3.6, 3.2, .06, .38, .01), M(0, -.5, 0, -PI / 2));
  for (const x of [-1, 1]) for (const z of [-1, 1]) { add('acero', cil(.1, .05, 28, .015), M(x * 1.57, .08, z * 1.37)); add('oscuro', cil(.05, .012, 6, .002), M(x * 1.57, .106, z * 1.37), { liso: .3 }); } }, { solo: true });
pieza('vastago', add => { add('cromo', torno([[0, -1.1], [.1, -1.1], [.1, .3], [.115, .34], [.115, .42], [.095, .46], [.08, .7], [.075, 1.1], [.11, 1.15], [.13, 1.21], [.13, 1.31], [.1, 1.35]], 32), null, { liso: .5 }); add('amarillo', anillo(.145, .1, .08, 32, .02), M(0, 1.25, 0)); add('goma', torno([[.42, -.5], [.36, -.42], [.38, -.36], [.28, -.28], [.3, -.22], [.2, -.16], [.21, -.1], [.12, -.06]], 36), null, { liso: 1 }); }, { solo: true });
pieza('pomo', add => { add('pomo', new T.SphereGeometry(.43, 56, 40), M(0, 1.7, 0), { liso: 2 }); }, { solo: true });

// ================= HORNEADO =================
const CENTRO = { levaA: [0, YL, ZL], levaB: [0, YL, -ZL], pinonA: [XD, YL, ZL], pinonB: [XD, YL, -ZL], pinonC: [XD, 0, 0], volante: [2.4, 0, 0], embrague: [2.56, 0, 0], filtro: [-1.02, .1, 1.09, PI / 2, 0, 0] };
const tes = (g, max) => new TessellateModifier(max, 5).modify(g);
let total = 0;
for (const p of PIEZAS) { p.geos = {}; for (const [m, L] of Object.entries(p.mats)) { const gs = L.map(({ g, liso, tinte }) => { let q = normales(limpia(g), liso); q = limpia(tes(q, p.paso)); const n = q.attributes.position.count, ti = new Float32Array(n); if (tinte) { const v = V(); for (let i = 0; i < n; i++) ti[i] = tinte(v.fromBufferAttribute(q.attributes.position, i)); } q.setAttribute('tinte', new T.BufferAttribute(ti, 1)); return q; }); const G = mergeVertices(mergeGeometries(gs), 1e-4); p.geos[m] = G; total += G.attributes.position.count; }
  p.base = CENTRO[p.id] ? M(...CENTRO[p.id]) : M(); }
console.log('vértices', total, 'triángulos', PIEZAS.reduce((s, p) => s + Object.values(p.geos).reduce((a, g) => a + g.index.count / 3, 0) * (p.inst?.length || 1), 0) | 0);

const sopa = lista => { const pos = []; const v = V(); for (const [g, m] of lista) { const a = g.attributes.position, ix = g.index; for (let i = 0; i < ix.count; i++) { v.fromBufferAttribute(a, ix.getX(i)).applyMatrix4(m); pos.push(v.x, v.y, v.z); } } const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); return new MeshBVH(G); };
const NR = +(process.env.RAYOS || 40), DIR = [...Array(NR)].map((_, i) => { const u = (i + .5) / NR, f = i * PI * (3 - Math.sqrt(5)), r = Math.sqrt(u); return V(r * Math.cos(f), r * Math.sin(f), Math.sqrt(1 - u)); });
const ray = new T.Ray(), q = new T.Quaternion(), Z = V(0, 0, 1), nn = V(), pp = V();
const ao = (bvh, p, n, max) => { q.setFromUnitVectors(Z, n); let s = 0, den = 0; for (const d of DIR) { ray.origin.copy(p).addScaledVector(n, .006); ray.direction.copy(d).applyQuaternion(q); const h = bvh.raycastFirst(ray, T.DoubleSide, 0, max); if (h && h.face.normal.dot(ray.direction) > 0) den++; s += h ? Math.min(1, h.distance / max) ** .8 * .55 : 1; } return den > NR * .34 ? -1 : s / NR; };
const rellena = (A, ix) => { for (let k = 0; k < 14; k++) { const S = new Map(); for (let i = 0; i < ix.length; i += 3) for (let a = 0; a < 3; a++) { const v = ix[i + a]; if (A[v] >= 0) continue; for (let b = 1; b < 3; b++) { const w = A[ix[i + (a + b) % 3]]; if (w >= 0) { const e = S.get(v) || S.set(v, [0, 0]).get(v); e[0] += w; e[1]++; } } } if (!S.size) break; S.forEach(([a, n], v) => A[v] = a / n); } for (let i = 0; i < A.length; i++) if (A[i] < 0) A[i] = .5; };
const motor = PIEZAS.filter(p => !p.solo), t0 = Date.now();
const todos = sopa(motor.flatMap(p => (p.inst || [M()]).flatMap(m => Object.values(p.geos).map(g => [g, p.base.clone().multiply(m)]))));
for (const p of PIEZAS) { const propio = sopa(Object.values(p.geos).map(g => [g, M()])); const m0 = p.base.clone().multiply(p.inst ? p.inst[Math.min(1, p.inst.length - 1)] : M()), nm = new T.Matrix3().getNormalMatrix(m0);
  for (const g of Object.values(p.geos)) { const a = g.attributes.position, n = g.attributes.normal, c = a.count, A = new Float32Array(c), B = new Float32Array(c); for (let i = 0; i < c; i++) { pp.fromBufferAttribute(a, i); nn.fromBufferAttribute(n, i).normalize(); A[i] = ao(propio, pp, nn, p.solo ? 1.2 : .9); if (p.solo) B[i] = A[i]; else { pp.applyMatrix4(m0); nn.applyMatrix3(nm).normalize(); B[i] = ao(todos, pp, nn, 1.3); } } rellena(A, g.index.array); rellena(B, g.index.array); g.setAttribute('aoA', new T.BufferAttribute(A, 1)); g.setAttribute('aoB', new T.BufferAttribute(B, 1)); } }
console.log('horneado', ((Date.now() - t0) / 1000).toFixed(1), 's');

// ================= ARCHIVO =================
const cab = [], bloques = [];
for (const p of PIEZAS) { const e = { id: p.id, m: [] }; if (CENTRO[p.id]) e.c = CENTRO[p.id]; if (p.inst && p.id !== 'diente') e.i = p.inst.map(m => m.elements.map(x => +x.toFixed(4)));
  let ext = 0; for (const g of Object.values(p.geos)) { g.computeBoundingBox(); const b = g.boundingBox; ext = Math.max(ext, ...b.min.toArray().map(Math.abs), ...b.max.toArray().map(Math.abs)); } e.e = +ext.toFixed(5);
  for (const [mat, g] of Object.entries(p.geos)) { const n = g.attributes.position.count, a = g.attributes, ix = g.index.array, L = [];
    // columnas con diferencias: 12 bits de posición, 6 de normal y de sombra. Comprime mucho mejor.
    const col = (f, bits) => { const lo = new Uint8Array(n), hi = bits > 8 ? new Uint8Array(n) : null; let ant = 0; const mas = (1 << bits) - 1; for (let i = 0; i < n; i++) { const v = f(i), d = (v - ant) & mas; ant = v; lo[i] = d & 255; if (hi) hi[i] = d >> 8; } L.push(lo); if (hi) L.push(hi); };
    for (const k of ['getX', 'getY', 'getZ']) col(i => Math.round((a.position[k](i) / ext * .5 + .5) * 4095), 12);
    for (const k of ['getX', 'getY', 'getZ']) col(i => Math.round((a.normal[k](i) * .5 + .5) * 62), 6);
    col(i => Math.round(a.aoA.getX(i) * 63), 6); col(i => Math.round(a.aoB.getX(i) * 63), 6); col(i => Math.round(a.tinte.getX(i) * 63), 6);
    let max = 0; const m = ix.length, I = [new Uint8Array(m), new Uint8Array(m)]; for (let i = 0; i < m; i++) { const d = max - ix[i]; if (ix[i] >= max) max = ix[i] + 1; const e = d + 1; I[0][i] = e & 255; I[1][i] = e >> 8; if (e > 65535) throw 'indice'; }
    e.m.push([mat, n, m]); [...L, ...I].forEach(x => bloques.push(Buffer.from(x))); } cab.push(e); }
const J = Buffer.from(JSON.stringify({ p: cab, dientes: dientes.pts.flat().map(x => +x.toFixed(4)), NT })); const H = Buffer.alloc(4); H.writeUInt32LE(J.length);
const bin = Buffer.concat([H, J, ...bloques]); const gz = zlib.gzipSync(bin, { level: 9 }); fs.writeFileSync(process.argv[2] || 'motor.json', JSON.stringify({ piezas: gz.toString('base64') })); console.log('bin', (bin.length / 1e6).toFixed(2), 'MB, comprimido', (gz.length / 1e6).toFixed(2), 'MB');
// contorno de las letras para el logo en SVG
const svg = (t, sep) => { const { out, w } = palabra(t, sep); return { w, d: out.map(({ c, s }) => ({ c, d: s.map(q => [q.getPoints(1), ...q.holes.map(h => h.getPoints(1))].map(L => 'M' + L.map(v => (v.x * 100).toFixed(1) + ' ' + (100 - v.y * 100).toFixed(1)).join('L') + 'Z').join('')).join('') })) }; };
// fs.writeFileSync('logo.json', JSON.stringify({ ED: svg('ED'), MOTOR: svg('MOTOR') })); // letras del logo
