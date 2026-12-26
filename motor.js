/* =====================================================================
   ED MOTOR · escena 3D
   El motor, la palanca de cambios y la pieza de cada servicio.
   La forma de cada pieza está en img/motor.json. Aquí van los materiales,
   las luces, cómo se desarma y por dónde pasa la cámara.
   Para cambiar textos, servicios o contacto usa script.js e index.html.
   ===================================================================== */
import * as T from './vendor/three.min.js?v=1';

const PI = Math.PI, lim = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mez = (a, b, t) => a + (b - a) * t;
const sua = t => { t = lim(t); return t * t * t * (t * (t * 6 - 15) + 10); }, tramo = (p, a, b) => lim((p - a) / (b - a)), sal = t => 1 - Math.pow(1 - lim(t), 3);

// Medidas del motor: posición de los cilindros, radio del cigüeñal y largo de la biela
const BX = [-1.5, -.5, .5, 1.5], CR = .42, LB = 1.36, FASE = [0, PI, PI, 0], ENC = [0, 3 * PI, PI, 2 * PI];
const pin = th => CR * Math.cos(th) + Math.sqrt(LB * LB - (CR * Math.sin(th)) ** 2);

/* Cómo se desarma: d es a dónde va cada pieza y t en qué parte del desarme se mueve (0 a 1) */
const DESARME = {
  arnes: { d: [0, 2.75, -2.1], t: [0, .3] }, bobinas: { d: [0, 2.35, -2.1], t: [.03, .34] }, varilla: { d: [-1.1, 1.5, .9], t: [.02, .34], r: [0, 0, .25] },
  accesorios: { d: [-1.75, -.15, .25], t: [.04, .42] }, manguera: { d: [.7, 2.0, .2], t: [.04, .36], r: [0, 0, -.3] }, filtro: { d: [-.55, -.85, 1.5], t: [.06, .4] },
  escape: { d: [.75, -1.25, 1.7], t: [.08, .46] }, admision: { d: [.15, 1.0, -2.1], t: [.08, .46] }, bujias: { d: [0, 4.5, 0], t: [.14, .56] },
  tapa: { d: [0, 2.85, 0], t: [.2, .6] }, correa: { d: [-.75, .35, 0], t: [.26, .6] }, dientes: { d: [-.75, .35, 0], t: [.26, .6] }, tensores: { d: [-.55, .2, 0], t: [.3, .64] },
  pinonA: { d: [-.45, 2.35, 0], t: [.32, .7] }, pinonB: { d: [-.45, 2.35, 0], t: [.32, .7] }, pinonC: { d: [-.4, -1.05, 0], t: [.34, .8] },
  levaA: { d: [0, 2.35, 0], t: [.34, .72] }, levaB: { d: [0, 2.35, 0], t: [.34, .72] }, puentes: { d: [0, 2.58, 0], t: [.33, .7] },
  embrague: { d: [2.3, .75, 0], t: [.2, .62] }, volante: { d: [1.15, .75, 0], t: [.26, .68] }, carter: { d: [0, -1.65, 0], t: [.24, .7] },
  culata: { d: [0, 1.95, 0], t: [.42, .8] }, resortes: { d: [0, 1.95, 0], t: [.42, .8] }, valvulas: { d: [0, 1.62, 0], t: [.42, .84], abre: .2 }, empaque: { d: [0, 1.52, 0], t: [.5, .86] },
  pistones: { d: [0, 1.12, 0], t: [.58, .98] }, bielas: { d: [0, 1.12, 0], t: [.58, .98] }, ciguenal: { d: [0, -1.05, 0], t: [.55, .96] }, bloque: { d: [0, 0, 0], t: [0, 1] } };
const CASCARA = ['bloque', 'carter', 'culata', 'tapa', 'admision', 'escape', 'accesorios', 'varilla', 'filtro', 'manguera', 'arnes', 'bobinas'], DENTRO = ['pistones', 'bielas', 'ciguenal', 'valvulas', 'resortes', 'levaA', 'levaB', 'puentes', 'bujias'];

// Puntos de donde sale cada etiqueta en la vista desarmada: [pieza, x, y, z] con el motor armado
const ANCLAS = { bujias: [1.5, 2.6, 0], tapa: [2.1, 3.3, .5], levas: [1.9, 2.99, .45], culata: [2.1, 2.6, .8], empaque: [2.1, 2.07, .7], pistones: [1.5, 1.9, .2], bloque: [2.1, 1.0, .8], ciguenal: [1.5, .2, .4], carter: [1.9, -.7, .7], correa: [-2.42, 1.5, .75] };
const DUENO = { levas: 'levaA' };

// Colores de los materiales
const MAT = { aluminio: ['#b3b9c1', .9, .42, 9, .05], mecanizado: ['#d4d8dd', 1, .24], acero: ['#a7adb5', 1, .3], cromo: ['#eef1f4', 1, .09], oscuro: ['#14171c', .7, .55], negro: ['#15181d', .25, .42, 11, .03], goma: ['#0e1013', 0, .78], azul: ['#0045ee', .6, .3], azulM: ['#0052ff', .95, .22], amarillo: ['#ffc400', .02, .34], amarilloM: ['#ffbf1a', 1, .28], blanco: ['#f5f7fa', .1, .3], ceramica: ['#f7f5ef', 0, .18], cobre: ['#c9703a', 1, .3], titanio: ['#d9d3cb', 1, .2], disco: ['#b9bec5', 1, .26], placa: ['#1a1f28', .85, .36], fondo: ['#05070b', 0, .9], pomo: ['#0c0e12', 0, .12], luz: ['#ffcf00', 0, .35] };

const RUIDO = `float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float rui(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`;

export async function crearEscena(lienzo, { movil = false, YP = -10, progreso = () => { } } = {}) {
  const re = new T.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true, powerPreference: 'high-performance' });
  re.toneMapping = T.NeutralToneMapping; re.toneMappingExposure = .92; re.shadowMap.enabled = true; re.shadowMap.type = T.PCFShadowMap; re.shadowMap.autoUpdate = false; re.localClippingEnabled = true;
  const esc = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, .5, 120);

  // ---------- estudio: cajas de luz que se reflejan en el metal ----------
  { const s = new T.Scene(), caja = (c, k, x, y, z, w, h, d) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k) })); m.position.set(x, y, z); s.add(m); return m; };
    const cuarto = new T.Mesh(new T.BoxGeometry(40, 24, 40), new T.MeshBasicMaterial({ color: '#0a0e16', side: T.BackSide })); s.add(cuarto);
    caja('#ffffff', 13, 0, 11, 2, 16, .3, 5); caja('#e9f1ff', 9, -15, 4, 8, .3, 13, 3.2); caja('#ffffff', 7, -6, 5, 18, 2.2, 13, .3); caja('#ffffff', 5, 7, 7, 18, 7, 2.2, .3); caja('#1767ff', 16, 17, 3, -5, .3, 14, 5); caja('#1767ff', 8, -9, 2, -18, 7, 6, .3); caja('#ffbe1a', 7, 14, -3, 10, .3, 5, 2.2); caja('#e6edf8', .85, 0, 3, 19.4, 34, 15, .2); caja('#2b3444', 1, 0, -11, 0, 40, .3, 40);
    const pm = new T.PMREMGenerator(re); esc.environment = pm.fromScene(s, .025).texture; pm.dispose(); esc.environmentIntensity = 0; }
  const clave = new T.DirectionalLight('#ffffff', 0), contra = new T.DirectionalLight('#2f7bff', 0), foco = new T.Object3D(); esc.add(clave, contra, foco); clave.target = foco; contra.target = foco;
  clave.castShadow = true; clave.shadow.mapSize.set(movil ? 1024 : 2048, movil ? 1024 : 2048); Object.assign(clave.shadow.camera, { left: -7, right: 7, top: 8, bottom: -7, near: 1, far: 34 }); clave.shadow.bias = -.0004; clave.shadow.normalBias = .025; clave.shadow.radius = 3;
  progreso(.1);

  // ---------- leer las piezas ----------
  const res = await fetch(new URL('img/motor.json?v=1', import.meta.url)); if (!res.ok) throw new Error('motor.json');
  const b64 = atob((await res.json()).piezas), gz = new Uint8Array(b64.length); for (let i = 0; i < gz.length; i++) gz[i] = b64.charCodeAt(i);
  const dat = new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); progreso(.55);
  const nJ = new DataView(dat.buffer).getUint32(0, true), info = JSON.parse(new TextDecoder().decode(dat.subarray(4, 4 + nJ))); let pos = 4 + nJ;
  const col = (n, bits) => { const lo = dat.subarray(pos, pos += n), hi = bits > 8 ? dat.subarray(pos, pos += n) : null, m = (1 << bits) - 1, o = new Uint16Array(n); let v = 0; for (let i = 0; i < n; i++) { v = (v + lo[i] + (hi ? hi[i] << 8 : 0)) & m; o[i] = v; } return o; };
  const leer = (n, m) => { const c = [12, 12, 12, 6, 6, 6, 6, 6, 6].map(b => col(n, b)), P = new Int16Array(n * 4), N = new Int8Array(n * 4), A = new Uint8Array(n * 4);
    for (let i = 0, j = 0; i < n; i++, j += 4) { for (let k = 0; k < 3; k++) { P[j + k] = Math.round((c[k][i] / 4095 * 2 - 1) * 32767); N[j + k] = Math.round((c[3 + k][i] / 62 * 2 - 1) * 127); A[j + k] = c[6 + k][i] * 255 / 63; } }
    const a = dat.subarray(pos, pos += m), b = dat.subarray(pos, pos += m), I = n < 65536 ? new Uint16Array(m) : new Uint32Array(m); let max = 0; for (let i = 0; i < m; i++) { const v = max - (a[i] + (b[i] << 8) - 1); if (v >= max) max = v + 1; I[i] = v; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 4, true)); g.setAttribute('normal', new T.BufferAttribute(N, 4, true)); g.setAttribute('ao', new T.BufferAttribute(A, 4, true)); g.setIndex(new T.BufferAttribute(I, 1)); return g; };

  // ---------- materiales ----------
  const U = { uArmado: { value: 1 }, uMarcha: { value: new T.Vector3(9, 9, 0) }, uPlaca: { value: null }, uPomo: { value: null }, uBrillo: { value: 1 } };
  const corteS = new T.Plane(new T.Vector3(1, 0, 0), 99), corteX = new T.Plane(new T.Vector3(-1, 0, 0), -99);
  const mats = {};
  const material = (n, corte, solo, tenue) => { const k = n + (corte ? 'c' : '') + (solo ? 's' : '') + (tenue ? 't' : ''); if (mats[k]) return mats[k]; const [c, me, ro, gE = 0, gF = 0] = MAT[n];
    const m = new T.MeshStandardMaterial({ color: c, metalness: me, roughness: ro }); if (corte) { m.clippingPlanes = [corteS]; m.clipShadows = false; } if (n === 'luz') { m.emissive = new T.Color('#ffc800'); m.emissiveIntensity = 1; }
    m.onBeforeCompile = s => { Object.assign(s.uniforms, U); if (n === 'luz') m.userData.s = s;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 ao; varying vec3 vAo; varying vec3 vO; varying vec3 vNO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAo=ao.xyz; vNO=normal; vO=position*ESCALA;'.replace('ESCALA', 'length(modelMatrix[0].xyz)'));
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAo; varying vec3 vO; varying vec3 vNO; uniform mat3 normalMatrix; uniform float uArmado,uBrillo; uniform vec3 uMarcha; uniform sampler2D uPlaca,uPomo;\n${RUIDO}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        ${n === 'titanio' ? `float tt=vAo.z; vec3 oro=vec3(.86,.60,.20),viol=vec3(.36,.22,.62),azu=vec3(.06,.26,.92),pla=vec3(.80,.78,.75);
          vec3 tc=mix(oro,viol,smoothstep(.02,.16,tt)); tc=mix(tc,azu,smoothstep(.12,.30,tt)); tc=mix(tc,vec3(.35,.55,.85),smoothstep(.36,.55,tt)); tc=mix(tc,pla,smoothstep(.5,.8,tt)); diffuseColor.rgb=tc;` : ''}
        ${n === 'placa' ? `vec2 pu=vec2(vO.x/3.98+.5,.5-vO.z/3.98); vec4 pt=texture2D(uPlaca,pu); float act=1.-smoothstep(.30,.36,distance(vO.xz,uMarcha.xy)); float arr=step(.6,vNO.y); vec3 gr=mix(vec3(.92),vec3(1.,.70,.0),act*uMarcha.z); diffuseColor.rgb=mix(diffuseColor.rgb*(.86+.2*pt.g),gr,pt.r*arr);` : ''}
        ${n === 'pomo' ? `vec2 pq=vec2(vO.x/.86+.5,.5-vO.z/.86); float arrb=smoothstep(.35,.6,vNO.y); vec4 pp=texture2D(uPomo,pq); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95),pp.r*arrb);` : ''}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${n === 'placa' ? 'roughnessFactor=mix(roughnessFactor+.10*(pt.g-.5),.7,pt.r*arr); ' : ''}${n === 'disco' ? 'roughnessFactor+=.10*(rui(vec3(length(vO.yz)*70.,1.,1.))-.5);' : ''}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${gF ? `{ vec3 q=vO*${(gE*3.2).toFixed(1)}; float fw=max(max(fwidth(q.x),fwidth(q.y)),fwidth(q.z)); float am=${gF.toFixed(3)}*7.*(1.-smoothstep(.45,1.5,fw)); if(am>.002){ float n0=rui(q); vec3 gd=vec3(rui(q+vec3(.35,0.,0.)),rui(q+vec3(0.,.35,0.)),rui(q+vec3(0.,0.,.35)))-n0; vec3 no=normalize(vNO); gd-=no*dot(gd,no); vec3 gv=normalMatrix*gd; normal=normalize(normal-gv*am); } }` : ''}`)
        .replace('#include <aomap_fragment>', `float oc=${solo ? 'vAo.x' : 'mix(vAo.x,vAo.y,uArmado)'}; oc=clamp((oc-.42)/.52,0.,1.); oc=mix(.12,1.,oc*oc*(3.-2.*oc)); reflectedLight.indirectDiffuse*=oc; reflectedLight.indirectSpecular*=mix(oc,1.,.08); reflectedLight.directDiffuse*=mix(.45,1.,oc); reflectedLight.directSpecular*=mix(.3,1.,oc);`);
      if (tenue) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight*=.16;\n#include <opaque_fragment>'); };
    m.userData.par = [n, corte, solo];
    m.customProgramCacheKey = () => k; return mats[k] = m; };
  const rayosX = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, clipping: true, clippingPlanes: [corteX], uniforms: { f: { value: 1 } },
    vertexShader: `#include <common>\n#include <clipping_planes_pars_vertex>\nvarying vec3 n,v;varying float y;void main(){vec3 transformed=position;vec3 objectNormal=normal;
      #ifdef USE_INSTANCING\n transformed=(instanceMatrix*vec4(transformed,1.)).xyz;objectNormal=mat3(instanceMatrix)*objectNormal;\n#endif\n vec4 mvPosition=modelViewMatrix*vec4(transformed,1.);n=normalize(normalMatrix*objectNormal);v=normalize(-mvPosition.xyz);y=(modelMatrix*vec4(transformed,1.)).x;gl_Position=projectionMatrix*mvPosition;\n#include <clipping_planes_vertex>\n}`,
    fragmentShader: `#include <common>\n#include <clipping_planes_pars_fragment>\nuniform float f;varying vec3 n,v;varying float y;void main(){\n#include <clipping_planes_fragment>\nfloat k=pow(1.-abs(dot(normalize(n),normalize(v))),2.6);gl_FragColor=vec4(vec3(.05,.34,1.)*(k*1.15+.018)*f,1.);}` });

  // ---------- letras de la placa y del pomo ----------
  const textura = (n, dib) => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'); dib(x, n); const t = new T.CanvasTexture(c); t.anisotropy = 8; return t; };
  const NUM = [['1', -.95, -1.36], ['3', 0, -1.36], ['5', .95, -1.36], ['2', -.95, 1.36], ['4', 0, 1.36], ['R', .95, 1.36]];
  U.uPlaca.value = textura(1024, (x, n) => { x.fillStyle = '#000'; x.fillRect(0, 0, n, n); for (let y = 0; y < n; y += 1) { x.fillStyle = `rgb(0,${90 + Math.random() * 130 | 0},0)`; x.fillRect(0, y, n, 1); } x.globalCompositeOperation = 'lighter'; x.fillStyle = '#f00'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `italic 900 ${n * .105}px Anybody, sans-serif`; NUM.forEach(([t, a, b]) => x.fillText(t, (a / 3.98 + .5) * n, (b / 3.98 + .5) * n + n * .006)); });
  U.uPomo.value = textura(512, (x, n) => { x.fillStyle = '#000'; x.fillRect(0, 0, n, n); x.strokeStyle = x.fillStyle = '#f00'; x.lineWidth = n * .022; x.lineCap = 'round'; const h = n / 2, a = n * .15, b = n * .12; x.beginPath(); [-a, 0, a].forEach(d => { x.moveTo(h + d, h - b); x.lineTo(h + d, h + b); }); x.moveTo(h - a, h); x.lineTo(h + a, h); x.stroke(); x.font = `900 ${n * .085}px Anybody, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; ['1', '3', '5'].forEach((t, i) => x.fillText(t, h + (i - 1) * a, h - b - n * .075)); ['2', '4', 'R'].forEach((t, i) => x.fillText(t, h + (i - 1) * a, h + b + n * .08)); });

  // ---------- armar los grupos ----------
  const G = {}, motor = new T.Group(), palanca = new T.Group(), Mx = new T.Matrix4(), q0 = new T.Quaternion(), e0 = new T.Euler(), v0 = new T.Vector3(), v1 = new T.Vector3(1, 1, 1);
  const piezas = {}; for (const p of info.p) piezas[p.id] = { ...p, geos: p.m.map(([m, n, k]) => [m, leer(n, k)]) }; progreso(.8);
  const colgar = (id, padre, { corte = false, solo = false } = {}) => { const p = piezas[id], g = new T.Group(); g.userData = { id, inst: [] }; const c = p.c || [0, 0, 0]; g.position.set(c[0], c[1], c[2]); if (c.length > 3) g.rotation.set(c[3], c[4], c[5]); g.userData.p0 = g.position.clone(); g.userData.r0 = g.rotation.clone(); const cont = new T.Group(); cont.scale.setScalar(p.e); g.add(cont);
    const mats0 = id === 'diente' ? Array(info.NT).fill(0).map(() => new T.Matrix4()) : p.i?.map(a => new T.Matrix4().fromArray(a));
    for (const [m, geo] of p.geos) { let o; if (mats0) { o = new T.InstancedMesh(geo, material(m, corte, solo), mats0.length); o.instanceMatrix.setUsage(T.DynamicDrawUsage); o.frustumCulled = false; g.userData.inst.push(o); } else o = new T.Mesh(geo, material(m, corte, solo)); o.castShadow = o.receiveShadow = !solo || ['disco', 'mordaza', 'placa', 'vastago', 'pomo'].includes(id); o.userData.pieza = id; cont.add(o); }
    if (mats0) { g.userData.m0 = mats0; g.userData.e = p.e; mats0.forEach((m, i) => poner(g, i, m)); } padre.add(g); return g; };
  // matriz de cada copia, corrigiendo la escala con que viene guardada la pieza
  const S = new T.Matrix4(), Si = new T.Matrix4(); const poner = (g, i, m) => { const e = g.userData.e; S.makeScale(e, e, e); Si.makeScale(1 / e, 1 / e, 1 / e); Mx.copy(Si).multiply(m).multiply(S); g.userData.inst.forEach(o => { o.setMatrixAt(i, Mx); o.instanceMatrix.needsUpdate = true; }); };
  for (const id of Object.keys(DESARME)) G[id] = colgar(id === 'dientes' ? 'diente' : id, motor, { corte: CASCARA.includes(id) });
  esc.add(motor, palanca);
  const equis = CASCARA.filter(i => !['bobinas', 'arnes', 'varilla'].includes(i)).map(id => { const g = new T.Group(); G[id].children[0].children.forEach(m => { const o = new T.Mesh(m.geometry, rayosX); o.renderOrder = 5; g.add(o); }); g.scale.copy(G[id].children[0].scale); G[id].add(g); g.visible = false; return g; });
  const linea = new T.Mesh(new T.PlaneGeometry(4.6, 6.4), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { a: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float a;void main(){vec2 d=abs(u-.5)*2.;float b=smoothstep(.955,.985,max(d.x,d.y))*(1.-smoothstep(.985,1.,max(d.x,d.y)));float r=.5+.5*sin(u.y*220.);gl_FragColor=vec4(vec3(1.,.74,.0)*(b*1.4+.05+.035*r*(1.-max(d.x,d.y)))*a,1.);}' }));
  linea.rotation.y = PI / 2; linea.position.set(0, 1.35, 0); linea.renderOrder = 6; motor.add(linea);

  // piso del taller
  const piso = new T.Mesh(new T.PlaneGeometry(30, 30), new T.MeshStandardMaterial({ color: '#0a101c', roughness: .5, metalness: .1, transparent: true })); piso.rotation.x = -PI / 2; piso.position.y = -1.16; piso.receiveShadow = true; const UP = { uO: { value: 1 } };
  piso.material.onBeforeCompile = s => { s.uniforms.uO = UP.uO; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vq;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvq=position.xy;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vq;uniform float uO;').replace('#include <opaque_fragment>', `float rr=length(vq*vec2(1.,1.12)); float an=abs(rr-4.15),lu=(smoothstep(.05,.0,an)*1.6+exp(-an*2.6)*.16); float ang=atan(vq.y,vq.x); float mar=step(.86,fract(ang*28.6479))*smoothstep(.02,.0,abs(rr-4.5)-.11); outgoingLight+=vec3(.03,.30,1.)*lu+vec3(1.,.72,.02)*mar*.55; diffuseColor.a=uO*(1.-smoothstep(3.6,8.6,rr));\n#include <opaque_fragment>`); };
  motor.add(piso);

  // palanca y piezas de los servicios
  palanca.position.set(0, YP, 0); const base = new T.Group(); palanca.add(base); base.rotation.x = .42; colgar('placa', base, { solo: true }); const varilla = new T.Group(); base.add(varilla); varilla.position.y = -2.4; const vs = new T.Group(); vs.position.y = 2.4; varilla.add(vs); colgar('vastago', vs, { solo: true }); colgar('pomo', vs, { solo: true });
  const vitrina = new T.Group(); vitrina.position.set(0, 3.2, -1.7); palanca.add(vitrina); const mues = [];
  const nueva = f => { const a = new T.Group(), b = new T.Group(); a.add(b); vitrina.add(a); f(b); mues.push({ a, b, k: 0 }); };
  nueva(b => { colgar('testigo', b, { solo: true }); b.scale.setScalar(1.35); });
  nueva(b => { const f = colgar('filtro', b, { solo: true }); f.position.set(0, -.75, 0); f.rotation.set(0, 0, 0); b.scale.setScalar(2.5); });
  nueva(b => { const c = new T.Group(); c.rotation.y = PI / 2; c.position.set(0, 0, 0); const d = new T.Group(); d.position.set(2.42, -1.5, 0); c.add(d); ['correa', 'diente', 'tensores', 'pinonA', 'pinonB', 'pinonC'].forEach(i => { G['v_' + i] = colgar(i, d, { solo: true }); }); b.add(c); b.scale.setScalar(.84); });
  nueva(b => { const c = new T.Group(); c.rotation.y = PI / 2; G.v_disco = colgar('disco', c, { solo: true }); const z = colgar('mordaza', c, { solo: true }); z.rotation.x = -.42; b.add(c); b.scale.setScalar(1.22); });
  nueva(b => { const d = new T.Group(); d.position.y = -.85; ['ciguenal', 'pistones', 'bielas'].forEach(i => { G['v_' + i] = colgar(i, d, { solo: true }); }); b.add(d); b.scale.setScalar(.92); });
  mues.push({ motor: true, k: 0 });

  // ---------- movimiento interno ----------
  const dien = info.dientes, ND = dien.length / 2, NT = info.NT; let ang = 0, pasoCorrea = 0; const RCo = .2;
  const girar = (pref, off = 0) => { const P = G[pref + 'pistones'], B = G[pref + 'bielas']; if (P) BX.forEach((b, i) => { const th = ang + FASE[i], y = pin(th); poner(P, i, Mx2.makeTranslation(b, y, 0)); poner(B, i, Mx2.compose(v0.set(b, y, 0), q0.setFromEuler(e0.set(Math.atan2(-CR * Math.sin(th), y - CR * Math.cos(th)), 0, 0)), v1)); }); if (G[pref + 'ciguenal']) G[pref + 'ciguenal'].rotation.x = ang; };
  const Mx2 = new T.Matrix4(), Mx3 = new T.Matrix4();
  const correas = pref => { for (const [k, r] of [['pinonA', .5], ['pinonB', .5], ['pinonC', 1]]) G[pref + k].rotation.x = ang * r; const g = G[pref + (pref ? 'diente' : 'dientes')], av = ((-ang / (2 * PI) * 22 * 4) % 4 + 4) % 4; for (let i = 0; i < NT; i++) { const f = i * 4 + av, a = Math.floor(f) % ND, b = (a + 1) % ND, c = (a + 2) % ND, t = f - Math.floor(f), z = mez(dien[a * 2], dien[b * 2], t), y = mez(dien[a * 2 + 1], dien[b * 2 + 1], t), z1 = mez(dien[b * 2], dien[c * 2], t), y1 = mez(dien[b * 2 + 1], dien[c * 2 + 1], t), an = Math.atan2(y1 - y, z1 - z); poner(g, i, Mx2.compose(v0.set(-2.42, y - Math.cos(an) * -.012, z + Math.sin(an) * -.012), q0.setFromEuler(e0.set(-an, 0, 0)), v1)); } };
  const m0v = G.valvulas.userData.m0, bajar = new T.Matrix4();
  const valvulas = () => { m0v.forEach((m, i) => { const cil = i >> 2, adm = i % 2 === 1, fz = ((ang + ENC[cil]) % (4 * PI) + 4 * PI) % (4 * PI), c = adm ? 2.5 * PI : 1.5 * PI, d = Math.abs(fz - c) / (.62 * PI), h = d < 1 ? .13 * Math.cos(d * PI / 2) ** 2 : 0; poner(G.valvulas, i, Mx2.copy(m).multiply(bajar.makeTranslation(0, -h, 0))); }); };

  // ---------- estado público ----------
  const E = { luz: 0, abrir: 0, rayos: 0, vel: 0, temblor: 0, piso: 1, verMotor: true, verPalanca: false, vit: 0, cambio: [0, 0] };
  let W = 1, H = 1, tempo = 0, nSombra = 0;
  const redim = (w, h, dpr) => { W = w; H = h; re.setPixelRatio(dpr); re.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  // Pone la cámara: k = {az, el, W, H, t:[x,y,z]} y reg = zona de la pantalla donde debe caber
  const camara = (k, reg) => { const t = Math.tan(cam.fov * PI / 360), d = Math.max(k.H / (2 * t * reg.h), k.W / (2 * t * cam.aspect * reg.w)), a = k.az * PI / 180, e = k.el * PI / 180; cam.position.set(k.t[0] + d * Math.sin(a) * Math.cos(e), k.t[1] + d * Math.sin(e), k.t[2] + d * Math.cos(a) * Math.cos(e)); cam.lookAt(k.t[0], k.t[1], k.t[2]); cam.setViewOffset(W, H, (.5 - reg.x) * W, (.5 - reg.y) * H, W, H); foco.position.set(k.t[0], k.t[1], k.t[2]); clave.position.set(k.t[0] - 6, k.t[1] + 13, k.t[2] + 9); contra.position.set(k.t[0] + 9, k.t[1] + 4, k.t[2] - 9); };
  
  const pintar = dt => { tempo += dt; ang += E.vel * dt; const ab = E.abrir, arm = 1 - sua(ab * 1.6); U.uArmado.value = arm; esc.environmentIntensity = E.luz * .95; clave.intensity = E.luz * 2.6; contra.intensity = E.luz * 3.4;
    const enV = E.vit > 4.02; motor.visible = E.verMotor || enV;
    if (motor.visible) { if (enV) { const k = sua(E.vit - 4); motor.scale.setScalar(.52 * k + .001); motor.position.set(0, YP + 2.55, -1.7); motor.rotation.set(0, Math.sin(tempo * .45) * .55 + .35, 0); piso.visible = false; } else { motor.scale.setScalar(1); motor.rotation.set(0, 0, 0); const tm = E.temblor; motor.position.set(Math.sin(tempo * 71) * .006 * tm, Math.sin(tempo * 93 + 1) * .008 * tm, 0); piso.visible = E.piso > .01; UP.uO.value = E.piso * E.luz; }
      for (const id in DESARME) { const d = DESARME[id], g = G[id], u = g.userData, k = sua(tramo(ab, d.t[0], d.t[1])), arco = Math.sin(k * PI) * .12; g.position.set(u.p0.x + d.d[0] * k, u.p0.y + d.d[1] * k + arco, u.p0.z + d.d[2] * k); if (d.r) g.rotation.set(u.r0.x + d.r[0] * k, u.r0.y + d.r[1] * k, u.r0.z + d.r[2] * k); }
      const ver = ab > .005 || E.rayos > .001; DENTRO.forEach(i => G[i].visible = ver); G.bujias.visible = ver;
      if (ver) { girar(''); G.levaA.rotation.x = G.levaB.rotation.x = ang / 2; valvulas(); } correas(''); G.volante.rotation.x = G.embrague.rotation.x = ang;
      const r = E.rayos, sx = mez(-3.9, 3.6, r); corteS.constant = r > .001 ? -(sx + motor.position.x) : 99; corteX.constant = r > .001 ? sx + motor.position.x : -99; equis.forEach(g => g.visible = r > .001); linea.visible = r > .001 && r < .999; linea.position.x = sx; linea.material.uniforms.a.value = Math.min(1, Math.sin(r * PI) * 3); }
    palanca.visible = E.verPalanca; if (palanca.visible) { const [gx, gz] = E.cambio; varilla.rotation.set(Math.atan2(gz, 2.4), 0, -Math.atan2(gx, 2.4));
      mues.forEach((m, i) => { if (m.motor) return; const k = 1 - Math.min(1, Math.abs(E.vit - i)); m.a.visible = k > .01; if (!m.a.visible) return; const s = sua(k); m.a.scale.setScalar(.55 + .45 * s); m.a.position.set((i - E.vit) * 3.4 + (i === 2 ? -1.15 : 0), (1 - s) * .5, (1 - s) * -1.5); m.b.rotation.y = i === 2 ? Math.sin(tempo * .6) * .3 - .62 : i === 3 ? Math.sin(tempo * .5) * .4 - .55 : i === 0 ? Math.sin(tempo * .8) * .45 : i === 4 ? Math.sin(tempo * .4) * .5 - .35 : tempo * .7; m.b.rotation.x = i === 1 ? .28 : i === 4 ? .16 : .06; m.a.position.y += Math.sin(tempo * 1.3) * .06; });
      if (mues[2].a.visible) correas('v_'); if (mues[4].a.visible) girar('v_'); if (mues[3].a.visible) G.v_disco.rotation.x = ang * .5; if (mues[0].a.visible) mats.luzs.emissiveIntensity = .08 + .55 * (Math.sin(tempo * 4.2) > -.25 ? 1 : 0); }
    // las sombras se recalculan cada 2 cuadros (3 en celular) para que todo corra más suave
    if (nSombra++ % (movil ? 3 : 2) === 0) re.shadowMap.needsUpdate = true; re.render(esc, cam); };
  // Resaltar una pieza en la vista desarmada
  const resaltar = id => { const lista = !id ? null : id === 'levas' ? ['levaA', 'levaB', 'puentes'] : id === 'pistones' ? ['pistones', 'bielas'] : id === 'culata' ? ['culata', 'resortes', 'valvulas'] : id === 'correa' ? ['correa', 'dientes', 'pinonA', 'pinonB', 'pinonC', 'tensores'] : [id]; for (const k in DESARME) { const g = G[k]; g.children[0].children.forEach(m => { const n = m.userData.mat0 ||= m.material; if (lista && !lista.includes(k)) m.material = material(...n.userData.par, true); else m.material = n; }); } };
  const ancla = id => { const p = ANCLAS[id], g = G[DUENO[id] || id], u = g.userData; v0.set(p[0] + g.position.x - u.p0.x, (id === 'pistones' ? pin(ang + FASE[3]) : p[1]) + g.position.y - u.p0.y, p[2] + g.position.z - u.p0.z).project(cam); return [(v0.x * .5 + .5) * W, (-v0.y * .5 + .5) * H]; };
  const enPlaca = n => { const p = NUM.find(a => a[0] === n); base.updateWorldMatrix(true, false); v0.set(p[1], .1, p[2]).applyMatrix4(base.matrixWorld).project(cam); return [(v0.x * .5 + .5) * W, (-v0.y * .5 + .5) * H]; };
  const digito = (n, k) => { const p = NUM.find(a => a[0] === n); p ? U.uMarcha.value.set(p[1], p[2], k) : U.uMarcha.value.set(9, 9, 0); };
  progreso(.9); return { E, YP, piezas: G, camara, pintar, redim, ancla, enPlaca, digito, resaltar, re, cam, compilar: () => re.compileAsync ? re.compileAsync(esc, cam) : Promise.resolve(re.compile(esc, cam)), mostrarTodo: v => { esc.traverse(o => { if (v) { o.userData.vv = o.visible; o.visible = true; } else if ('vv' in o.userData) o.visible = o.userData.vv; }); } };
}
