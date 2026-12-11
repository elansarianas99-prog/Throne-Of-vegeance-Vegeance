import * as THREE from 'three';
import { C, TAU, angDiff, clamp, fbm, hash2, pick, rand, rng, sleep, smooth, vnoise } from './math';
import {
  Actor,
  box,
  buildHuman,
  cyl,
  mat,
  signMesh,
  type SceneHandle,
} from './characters';
import type { AmbienceKind } from './audio';
import { buildTeleporterGate, type TeleporterGateVisual } from './goblins';

export interface InteractiveZone {
  x: number;
  z: number;
  r: number;
  label: string;
  fn: () => void;
}

export interface GameScene extends SceneHandle {
  ob: Map<number, { x: number; z: number; r: number }[]>;
  ints: InteractiveZone[];
  lights: THREE.Light[];
  fires?: THREE.Mesh[];
  fireL?: THREE.PointLight;
  caveGlow?: THREE.PointLight;
  portal?: TeleporterGateVisual;
  folk?: Actor[];
  indoor: boolean;
  bounds: [number, number, number, number] | null;
  clampFn?: (p: { x: number; z: number }) => void;
  env: { tod: number; fog: number; hemiMul: number; sunMul: number };
  amb: AmbienceKind;
  bed?: { x: number; z: number };
  onTalkNpc?: (actor: Actor, name: string, lines: string[]) => void;
  guards?: { x: number; z: number }[];
  kingPos?: { x: number; z: number };
}

export const CITY_R = 236;
export const CASTLE = { x: -96, z: -98 };
export const ROYAL = { x: 0, z: -48 };
export const GUILD = { x: -54, z: 22, w: 20, d: 13 };
export const TAVERN = { x: 40, z: 28 };
export const SMITH = { x: -36, z: -36 };
export const CATH = { x: 70, z: -56 };
export const HOME = { x: 0, z: 108 };
export const PIT = { x: 4, z: -28, r: 10 };

export const roadZ = (x: number) => Math.sin(x * 0.02) * 14 + Math.sin(x * 0.007 + 1) * 20;

export function cityH(x: number, z: number): number {
  const r = Math.hypot(x, z);
  let h = (fbm(x * 0.012 + 3, z * 0.012 + 8, 4) - 0.5) * 34 * smooth(248, 420, r);
  const dh = Math.hypot(x - CASTLE.x, z - CASTLE.z);
  h += 16 * (1 - smooth(14, 52, dh));
  return h;
}

export function caveH(x: number, z: number): number {
  let h = (fbm(x * 0.04 + 5, z * 0.04 + 2, 4) - 0.5) * 3.2;
  const d = Math.hypot(x - PIT.x, z - PIT.z);
  h -= 15 * (1 - smooth(2.5, PIT.r, d));
  h += smooth(-60, -74, z) * 28;
  h += Math.abs(x) > 30 ? smooth(30, 70, Math.abs(x)) * 16 : 0;
  return h;
}

const tmpC = new THREE.Color();
const tmpC2 = new THREE.Color();

/* ============ Instancing Collector ============ */
type IBType = 'box' | 'win' | 'cyl' | 'cone' | 'ico' | 'prism';
const IBL: Record<string, [number, number, number, number, number, number, number, number][]> = {};
const GEO: Partial<Record<IBType, THREE.BufferGeometry>> = {};
export let winMatShared: THREE.MeshStandardMaterial | null = null;

function prismGeo() {
  const p = [
    -0.5, 0, -0.5, 0.5, 0, -0.5, 0, 1, -0.5,
    -0.5, 0, 0.5, 0, 1, 0.5, 0.5, 0, 0.5,
    -0.5, 0, -0.5, 0, 1, -0.5, 0, 1, 0.5,
    -0.5, 0, -0.5, 0, 1, 0.5, -0.5, 0, 0.5,
    0.5, 0, -0.5, 0.5, 0, 0.5, 0, 1, 0.5,
    0.5, 0, -0.5, 0, 1, 0.5, 0, 1, -0.5,
    -0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5,
    -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0, -0.5,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
  g.computeVertexNormals();
  return g;
}

function geoFor(t: IBType): THREE.BufferGeometry {
  if (GEO[t]) return GEO[t]!;
  let g: THREE.BufferGeometry;
  if (t === 'box' || t === 'win') {
    g = new THREE.BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0);
  } else if (t === 'cyl') {
    g = new THREE.CylinderGeometry(1, 1, 1, 10);
    g.translate(0, 0.5, 0);
  } else if (t === 'cone') {
    g = new THREE.ConeGeometry(1, 1, 8);
    g.translate(0, 0.5, 0);
  } else if (t === 'ico') {
    g = new THREE.IcosahedronGeometry(1, 0);
  } else {
    g = prismGeo();
  }
  GEO[t] = g;
  return g;
}

function ib(
  t: IBType,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  ry: number,
  col: number
) {
  (IBL[t] || (IBL[t] = [])).push([x, y, z, sx, sy, sz, ry || 0, col]);
}

let _stoneBump: THREE.CanvasTexture | null = null;
function getStoneBump() {
  if (_stoneBump) return _stoneBump;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#808080';
  x.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 4; row++) {
    const y = row * 32;
    const off = (row % 2) * 32;
    x.fillStyle = '#404040';
    x.fillRect(0, y, 128, 3);
    for (let col = 0; col < 3; col++) {
      x.fillRect((col * 64 + off) % 128, y, 3, 32);
    }
  }
  const img = x.getImageData(0, 0, 128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 28;
    const v = clamp(img.data[i] + n, 0, 255);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
  }
  x.putImageData(img, 0, 0);
  _stoneBump = new THREE.CanvasTexture(c);
  _stoneBump.wrapS = THREE.RepeatWrapping;
  _stoneBump.wrapT = THREE.RepeatWrapping;
  _stoneBump.repeat.set(2, 2);
  return _stoneBump;
}

function getWindowTex() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const x = c.getContext('2d')!;
  x.fillStyle = '#604528';
  x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#ffbe66';
  for (const px of [6, 35]) {
    for (const py of [6, 35]) {
      x.fillRect(px, py, 23, 23);
    }
  }
  x.strokeStyle = '#2a1a0e';
  x.lineWidth = 4;
  x.strokeRect(2, 2, 60, 60);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function flushIB(group: THREE.Group) {
  const d = new THREE.Object3D();
  const c = new THREE.Color();
  const stoneBump = getStoneBump();
  for (const t of Object.keys(IBL) as IBType[]) {
    const L = IBL[t];
    if (!L || !L.length) continue;
    const m =
      t === 'win'
        ? winMatShared ||
          (winMatShared = new THREE.MeshStandardMaterial({
            color: C(0x4c3620),
            map: getWindowTex(),
            emissive: C(0xffaa44),
            emissiveMap: getWindowTex(),
            emissiveIntensity: 0.15,
            roughness: 0.45,
            metalness: 0.1,
          }))
        : new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: t === 'cyl' || t === 'cone' ? 0.82 : 0.78,
            metalness: 0.04,
            flatShading: t === 'ico',
            bumpMap: t === 'box' || t === 'cyl' ? stoneBump : null,
            bumpScale: 0.03,
            side: t === 'prism' ? THREE.DoubleSide : THREE.FrontSide,
          });
    const im = new THREE.InstancedMesh(geoFor(t), m, L.length);
    L.forEach((a, i) => {
      d.position.set(a[0], a[1], a[2]);
      d.scale.set(a[3], a[4], a[5]);
      d.rotation.set(0, a[6], 0);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
      if (t !== 'win') im.setColorAt(i, c.set(a[7]).convertSRGBToLinear());
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = t !== 'win';
    im.receiveShadow = true;
    im.computeBoundingSphere();
    im.frustumCulled = false;
    group.add(im);
    L.length = 0;
  }
}

const OB_CELL = 16;
const obKey = (cx: number, cz: number) => (cx + 500) * 1000 + (cz + 500);

export function addOb(x: number, z: number, r: number, sc: GameScene) {
  const k = obKey(Math.floor(x / OB_CELL), Math.floor(z / OB_CELL));
  let a = sc.ob.get(k);
  if (!a) {
    a = [];
    sc.ob.set(k, a);
  }
  a.push({ x, z, r });
}

export function obBox(x: number, z: number, w: number, d: number, ry: number, sc: GameScene) {
  const r = Math.min(w, d) * 0.5 * 0.92;
  const L = Math.max(w, d);
  const n = Math.max(1, Math.ceil(L / (r * 1.4)));
  const al = w >= d;
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : (i / (n - 1) - 0.5) * (L - 2 * r);
    const lx = al ? t : 0;
    const lz = al ? 0 : t;
    addOb(x + lx * Math.cos(ry) + lz * Math.sin(ry), z - lx * Math.sin(ry) + lz * Math.cos(ry), r, sc);
  }
}

export function collideInScene(p: { x: number; z: number }, rad: number, sc: GameScene) {
  const cx = Math.floor(p.x / OB_CELL);
  const cz = Math.floor(p.z / OB_CELL);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const a = sc.ob.get(obKey(cx + dx, cz + dz));
      if (!a) continue;
      for (const o of a) {
        const ex = p.x - o.x;
        const ez = p.z - o.z;
        const rr = o.r + rad;
        const d2 = ex * ex + ez * ez;
        if (d2 < rr * rr && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          p.x = o.x + (ex / d) * rr;
          p.z = o.z + (ez / d) * rr;
        }
      }
    }
  }
  if (sc.bounds) {
    p.x = clamp(p.x, sc.bounds[0] + rad, sc.bounds[1] - rad);
    p.z = clamp(p.z, sc.bounds[2] + rad, sc.bounds[3] - rad);
  }
  if (sc.clampFn) sc.clampFn(p);
}

const wl = (x: number, z: number, ry: number) => {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
};
export const faceTo = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);

const PLASTER = [0xe6d6b0, 0xd9c49a, 0xcfb78a, 0xe0cfa8, 0xc9b08a, 0xd8c8a8];
const ROOFS = [0x8a3a2a, 0x7a3426, 0x6a4a38, 0x5a4a44, 0x8a4a30, 0x4a4a52];

function addHouse(
  sc: GameScene,
  x: number,
  z: number,
  w: number,
  d: number,
  floors: number,
  ry: number,
  o?: { plaster?: number; beam?: number; roof?: number; stone?: boolean; thatch?: boolean; door?: number }
) {
  const opts = o || {};
  const gy = sc.h(x, z);
  const T = wl(x, z, ry);
  const fh = 2.7;
  const plaster = opts.plaster || pick(PLASTER);
  const beam = opts.beam || 0x3a2818;
  const roof = opts.roof || pick(ROOFS);
  let y = gy;
  let cw = w;
  let cd = d;
  const stoneBase = opts.stone;

  for (let f = 0; f < floors; f++) {
    if (f > 0) {
      cw = w + 0.7;
      cd = d + 0.7;
    }
    const col = f === 0 && stoneBase ? 0x8a867c : plaster;
    ib('box', x, y, z, cw, fh, cd, ry, col);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p = T(sx * (cw / 2), sz * (cd / 2));
        ib('box', p[0], y, p[1], 0.28, fh, 0.28, ry, beam);
      }
    }
    for (const sz of [-1, 1]) {
      const p = T(0, sz * (cd / 2));
      ib('box', p[0], y + fh - 0.25, p[1], cw + 0.1, 0.22, 0.3, ry, beam);
    }
    for (const sx of [-1, 1]) {
      const p = T(sx * (cw / 2), 0);
      ib('box', p[0], y + fh - 0.25, p[1], 0.3, 0.22, cd + 0.1, ry, beam);
    }
    if (!(f === 0 && stoneBase)) {
      const p = T(0, cd / 2);
      ib('box', p[0], y + 0.2, p[1], cw, 0.18, 0.3, ry, beam);
      const dg = T(-cw * 0.25, cd / 2 + 0.01);
      const dg2 = T(cw * 0.25, cd / 2 + 0.01);
      ib('box', dg[0], y + 0.2, dg[1], 0.18, fh - 0.4, 0.3, ry, beam);
      ib('box', dg2[0], y + 0.2, dg2[1], 0.18, fh - 0.4, 0.3, ry, beam);
    }
    const nW = Math.max(1, Math.floor(cw / 3));
    for (let k = 0; k < nW; k++) {
      const lx = (k - (nW - 1) / 2) * (cw / nW);
      if (f === 0 && Math.abs(lx) < 1.0) continue;
      const p = T(lx, cd / 2 + 0.04);
      ib('win', p[0], y + 1.0, p[1], 0.8, 0.9, 0.12, ry, 0);
      const sh = T(lx - 0.6, cd / 2 + 0.06);
      const sh2 = T(lx + 0.6, cd / 2 + 0.06);
      ib('box', sh[0], y + 0.95, sh[1], 0.3, 1, 0.1, ry, 0x5a3a22);
      ib('box', sh2[0], y + 0.95, sh2[1], 0.3, 1, 0.1, ry, 0x5a3a22);
      const pb = T(lx, -cd / 2 - 0.04);
      ib('win', pb[0], y + 1.0, pb[1], 0.8, 0.9, 0.12, ry, 0);
    }
    y += fh;
  }

  const dp = T(0, d / 2 + 0.05);
  ib('box', dp[0], gy, dp[1], 1.4, 2.2, 0.16, ry, opts.door || 0x4a2e18);
  const lt = T(0, d / 2 + 0.2);
  ib('box', lt[0], gy + 2.2, lt[1], 1.8, 0.25, 0.35, ry, beam);

  const rh = opts.thatch ? 3.2 : 2.6 + Math.max(0, (cw - 6) * 0.25);
  const rc = opts.thatch ? 0xb09a50 : roof;
  const rp = T(0, 0);
  ib('prism', rp[0], y, rp[1], cw + 1.1, rh, cd + 1.2, ry, rc);

  if (!opts.thatch && rng() < 0.7) {
    const cp = T(cw * 0.25, 0);
    ib('box', cp[0], y, cp[1], 0.8, rh + 1.2, 0.8, ry, 0x6a6258);
  }
  obBox(x, z, w + 0.6, d + 0.6, ry, sc);
  const door = T(0, d / 2 + 2.2);
  return { door: { x: door[0], z: door[1] } };
}

function addTower(sc: GameScene, x: number, z: number, r: number, h: number, roof?: number) {
  const y = sc.h(x, z);
  ib('cyl', x, y - 1, z, r, h + 1, r, 0, 0x8f8a7e);
  ib('cyl', x, y + h, z, r + 0.5, 0.8, r + 0.5, 0, 0x7a766c);
  ib('cone', x, y + h + 0.8, z, r + 0.8, r * 1.6, r + 0.8, 0, roof || 0x6a3a2a);
  addOb(x, z, r + 0.4, sc);
}

function buildGround(
  sc: GameScene,
  size: number,
  seg: number,
  hfn: (x: number, z: number) => number,
  colfn: (x: number, z: number, h: number, c: THREE.Color) => void
) {
  const g = new THREE.PlaneGeometry(size, size, seg, seg);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = hfn(x, z);
    pos.setY(i, h);
    colfn(x, z, h, c);
    c.convertSRGBToLinear();
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const groundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    bumpMap: getStoneBump(),
    bumpScale: 0.04,
  });
  const m = new THREE.Mesh(g, groundMat);
  m.receiveShadow = true;
  sc.g.add(m);
  return m;
}

function mkScene(
  root: THREE.Scene,
  id: string,
  def: Partial<GameScene>
): GameScene {
  const g = new THREE.Group();
  g.visible = false;
  root.add(g);
  return {
    id,
    g,
    ob: new Map(),
    acts: [],
    ints: [],
    lights: [],
    h: () => 0,
    indoor: false,
    bounds: null,
    env: { tod: 0.3, fog: 0.004, hemiMul: 1, sunMul: 1 },
    amb: null,
    ...def,
  };
}

function furnBox(
  sc: GameScene,
  w: number,
  h: number,
  d: number,
  col: number,
  x: number,
  y: number,
  z: number,
  ry = 0
) {
  const m = box(w, h, d, mat(col), x, y + h / 2, z);
  if (ry) m.rotation.y = ry;
  sc.g.add(m);
  return m;
}

function buildRoomShell(
  sc: GameScene,
  w: number,
  d: number,
  h: number,
  floorC: number,
  wallC: number,
  beamC: number
) {
  const hx = w / 2;
  const hz = d / 2;
  sc.g.add(box(w + 1, 0.4, d + 1, mat(floorC), 0, -0.2, 0));
  const wm = mat(wallC);
  sc.g.add(box(w + 0.8, h, 0.4, wm, 0, h / 2, -hz - 0.2));
  sc.g.add(box(w + 0.8, h, 0.4, wm, 0, h / 2, hz + 0.2));
  sc.g.add(box(0.4, h, d, wm, -hx - 0.2, h / 2, 0));
  sc.g.add(box(0.4, h, d, wm, hx + 0.2, h / 2, 0));
  sc.g.add(box(w + 1, 0.3, d + 1, mat(beamC), 0, h + 0.15, 0));
  for (let x = -hx + 1; x <= hx - 0.5; x += Math.max(2, w / 5)) {
    sc.g.add(box(0.3, 0.35, d, mat(beamC), x, h - 0.15, 0));
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      sc.g.add(box(0.35, h, 0.35, mat(beamC), sx * (hx - 0.1), h / 2, sz * (hz - 0.1)));
    }
  }
  sc.bounds = [-hx + 0.3, hx - 0.3, -hz + 0.3, hz - 0.3];
}

export interface WorldCallbacks {
  onEnterGuild: () => void;
  onEnterHouse: () => void;
  onExitHouse: () => void;
  onExitGuild: () => void;
  onOpenPortal: () => void;
  onOpenQuestBoard: () => void;
  onSleepInGuild: () => void;
  onTalkKing: () => void;
  onTalkNpc: (actor: Actor, name: string, lines: string[]) => void;
}

export function buildAllWorlds(root: THREE.Scene, cb: WorldCallbacks) {
  const scenes: Record<string, GameScene> = {};
  const cityDoors: { home: { x: number; z: number }; guild: { x: number; z: number } } = {
    home: { x: 0, z: 100 },
    guild: { x: -45, z: 20 },
  };

  /* 1. Stage (AAA Character Showcase Pedestal & Torchlight) */
  {
    const sc = mkScene(root, 'stage', {
      h: () => 0,
      env: { tod: 0.54, fog: 0.015, hemiMul: 1.05, sunMul: 1.15 },
      amb: null,
    });
    buildGround(sc, 200, 24, () => 0, (x, z, _h, c) => {
      c.set(0x3a4d2c).lerp(tmpC.set(0x4a5e36), vnoise(x * 0.2, z * 0.2));
    });
    // Multi-tiered carved stone & gold pedestal
    sc.g.add(cyl(2.4, 2.7, 0.22, 32, mat(0x524e48, { roughness: 0.72 }), 0, 0.11, 0));
    sc.g.add(cyl(1.85, 2.05, 0.16, 32, mat(0x706b62, { roughness: 0.65 }), 0, 0.25, 0));
    const goldRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.84, 0.03, 10, 48),
      new THREE.MeshStandardMaterial({ color: C(0xd9b35b), metalness: 0.85, roughness: 0.25 })
    );
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = 0.33;
    sc.g.add(goldRing);

    // Warm rim braziers framing the character
    const fires: THREE.Mesh[] = [];
    for (const sx of [-2.1, 2.1]) {
      sc.g.add(cyl(0.24, 0.32, 0.75, 12, mat(0x46423d), sx, 0.37, -0.6));
      const f = new THREE.Mesh(
        new THREE.ConeGeometry(0.18, 0.44, 10),
        new THREE.MeshBasicMaterial({ color: C(0xff9b3a) })
      );
      f.position.set(sx, 0.92, -0.6);
      sc.g.add(f);
      fires.push(f);
      const bl = new THREE.PointLight(C(0xff8c38), 1.6, 12, 1.5);
      bl.position.set(sx, 1.25, -0.5);
      sc.g.add(bl);
    }
    sc.fires = fires;

    for (let i = 0; i < 28; i++) {
      const a = rng() * TAU;
      const r = 8 + rng() * 30;
      ib('cyl', Math.cos(a) * r, 0, Math.sin(a) * r, 0.35, 3.2, 0.35, 0, 0x4e351c);
      ib('cone', Math.cos(a) * r, 2.4, Math.sin(a) * r, 2.1, 5.4, 2.1, 0, 0x2b5e2e);
    }
    flushIB(sc.g);
    scenes.stage = sc;
  }

  /* 2. City (عاصمة اللاعبين) */
  {
    const sc = mkScene(root, 'city', {
      h: cityH,
      env: { tod: 0.31, fog: 0.0024, hemiMul: 1, sunMul: 1 },
      amb: 'city',
      guards: [],
      kingPos: { x: ROYAL.x, z: ROYAL.z - 1.5 },
      clampFn(p) {
        const r = Math.hypot(p.x, p.z);
        const maxR = CITY_R + 52;
        if (r > maxR) {
          p.x *= maxR / r;
          p.z *= maxR / r;
        }
      },
    });
    buildGround(sc, 1020, 200, cityH, (x, z, h, c) => {
      const r = Math.hypot(x, z);
      const n = vnoise(x * 0.2, z * 0.2) * 0.1 + hash2(Math.floor(x / 1.5), Math.floor(z / 1.5)) * 0.06;
      const onGateRoad = (Math.abs(x) < 5.5 || Math.abs(z) < 5.5) && r < CITY_R + 46;
      if (r < CITY_R + 5 || onGateRoad) {
        c.set(0x8a8272)
          .lerp(tmpC.set(0x6e6658), vnoise(x * 0.05, z * 0.05))
          .lerp(tmpC2.set(0xa09882), n * 3);
        if (r < 28) {
          const ring = Math.floor(r / 3) % 2;
          c.set(ring ? 0x9a927f : 0x877f6e).lerp(tmpC.set(0xb0a890), n * 2);
        }
        if (onGateRoad) {
          c.lerp(tmpC.set(0x9b9079), 0.45);
        }
        if (vnoise(x * 0.03 + 9, z * 0.03) > 0.66 && r > 44 && !onGateRoad) {
          c.set(0x5a7a3a).lerp(tmpC.set(0x4a6a30), n * 4);
        }
      } else {
        c.set(0x55803a)
          .lerp(tmpC.set(0x3f6a30), vnoise(x * 0.02, z * 0.02))
          .lerp(tmpC.set(0x8a9a45), n);
        if (h > 8) c.lerp(tmpC.set(0x7a7a6a), smooth(8, 18, h) * 0.5);
      }
    });

    const reserved = [
      [0, 0, 32],
      [ROYAL.x, ROYAL.z, 26],
      [GUILD.x, GUILD.z, 26],
      [TAVERN.x, TAVERN.z, 19],
      [SMITH.x, SMITH.z, 17],
      [CATH.x, CATH.z, 31],
      [CASTLE.x, CASTLE.z, 60],
      [HOME.x, HOME.z, 16],
      [10.5, 10.5, 10],
    ];
    const taken = (r: [number, number]) =>
      Math.abs(r[0]) < 10.5 ||
      Math.abs(r[1]) < 10.5 ||
      reserved.some((q) => Math.hypot(r[0] - q[0], r[1] - q[1]) < q[2]);

    for (let r = 38; r <= 208; r += 13) {
      const n = Math.floor((TAU * r) / 14.5);
      for (let i = 0; i < n; i++) {
        const th = (i / n) * TAU + rng() * 0.05;
        const u = ((th / TAU) * 8) % 1;
        if (u < 0.06 || u > 0.94) continue;
        const x = Math.cos(th) * r;
        const z = Math.sin(th) * r;
        if (taken([x, z])) continue;
        if (rng() < 0.14) continue;
        const w = 5.5 + rng() * 3.2;
        const d = 5.5 + rng() * 3.2;
        const fl = r < 95 ? 2 + Math.floor(rng() * 2) : 1 + Math.floor(rng() * 2);
        const poor = r > 170;
        addHouse(sc, x, z, w, d, poor ? 1 : fl, faceTo(x, z, 0, 0) + (rng() - 0.5) * 0.15, {
          thatch: poor && rng() < 0.7,
          stone: rng() < 0.35,
        });
      }
    }

    // Guild Hall
    {
      const ry = faceTo(GUILD.x, GUILD.z, 0, 0);
      addHouse(sc, GUILD.x, GUILD.z, GUILD.w, GUILD.d, 3, ry, {
        plaster: 0xdcc9a0,
        stone: true,
        roof: 0x4a4a56,
        door: 0x3a2410,
      });
      const T = wl(GUILD.x, GUILD.z, ry);
      const door = T(0, GUILD.d / 2 + 3);
      cityDoors.guild = { x: door[0], z: door[1] };
      const dp = T(0, GUILD.d / 2 + 0.2);
      ib('box', dp[0], sc.h(GUILD.x, GUILD.z), dp[1], 5, 3.6, 0.5, ry, 0x3a2410);
      const sp = T(-6.5, GUILD.d / 2 + 0.9);
      const sign = signMesh('نقابة المغامرين', 4.2, 1.5, '#2a1a10', '#f3d98a');
      sign.position.set(sp[0], sc.h(GUILD.x, GUILD.z) + 5.2, sp[1]);
      sign.rotation.y = ry;
      sc.g.add(sign);
      const bp = T(-6.5, GUILD.d / 2 + 0.55);
      ib('box', bp[0], sc.h(GUILD.x, GUILD.z) + 4.7, bp[1], 0.15, 0.15, 0.8, ry, 0x222222);
      for (const sx of [-1, 1]) {
        const p = T(sx * 8.6, GUILD.d / 2 + 0.3);
        ib('box', p[0], sc.h(GUILD.x, GUILD.z) + 1, p[1], 0.12, 5, 1.2, ry, sx > 0 ? 0x8a1e1e : 0x1e3a8a);
      }
    }

    // Tavern
    {
      const ry = faceTo(TAVERN.x, TAVERN.z, 0, 0);
      addHouse(sc, TAVERN.x, TAVERN.z, 13, 10, 2, ry, { plaster: 0xe0cfa8, roof: 0x8a3a2a });
      const T = wl(TAVERN.x, TAVERN.z, ry);
      const p = T(-3.5, 5.8);
      const s = signMesh('نزل الغراب', 2.6, 1, '#4a2a14', '#f3d98a');
      s.position.set(p[0], sc.h(TAVERN.x, TAVERN.z) + 3.6, p[1]);
      s.rotation.y = ry;
      sc.g.add(s);
    }

    // Blacksmith
    {
      const ry = faceTo(SMITH.x, SMITH.z, 0, 0);
      addHouse(sc, SMITH.x, SMITH.z, 10, 8, 1, ry, { plaster: 0xb8a888, stone: true, roof: 0x5a4a44 });
      const T = wl(SMITH.x, SMITH.z, ry);
      const fp = T(0, 7);
      const y = sc.h(fp[0], fp[1]);
      ib('box', fp[0], y, fp[1], 2, 1, 2, 0, 0x4a4640);
      const fire = new THREE.Mesh(
        new THREE.ConeGeometry(0.5, 0.9, 6),
        new THREE.MeshBasicMaterial({ color: C(0xff7a2a) })
      );
      fire.position.set(fp[0], y + 1.4, fp[1]);
      sc.g.add(fire);
      sc.fires = [fire];
      const L = new THREE.PointLight(C(0xff7a2a), 1.4, 20, 1.6);
      L.position.set(fp[0], y + 2, fp[1]);
      sc.g.add(L);
      sc.lights.push(L);
      const ap = T(3, 7);
      ib('box', ap[0], y, ap[1], 1, 0.9, 1.4, ry, 0x333333);
    }

    // Cathedral
    {
      const ry = faceTo(CATH.x, CATH.z, 0, 0);
      const T = wl(CATH.x, CATH.z, ry);
      const y = sc.h(CATH.x, CATH.z);
      ib('box', CATH.x, y, CATH.z, 16, 16, 26, ry, 0xb0aaa0);
      const rp = T(0, 0);
      ib('prism', rp[0], y + 16, rp[1], 18, 8, 27, ry, 0x4a4a54);
      const tw = T(0, 16);
      ib('box', tw[0], y, tw[1], 9, 36, 9, ry, 0xb8b2a8);
      ib('box', tw[0], y + 36, tw[1], 10, 1, 10, ry, 0x8a867c);
      ib('cone', tw[0], y + 37, tw[1], 6.5, 17, 6.5, ry, 0x3a4a5a);
      for (const sx of [-1, 1]) {
        for (const k of [-8, 0, 8]) {
          const p = T(sx * 8.8, k);
          ib('box', p[0], y, p[1], 1.6, 12, 2, ry, 0x9a948a);
        }
      }
      const dp = T(0, 13.1);
      ib('box', dp[0], y, dp[1], 4, 6.5, 0.4, ry, 0x3a2410);
      const wp = T(0, 13.15);
      ib('win', wp[0], y + 8, wp[1], 3.4, 5, 0.2, ry, 0);
      obBox(CATH.x, CATH.z, 17, 27, ry, sc);
      addOb(tw[0], tw[1], 5.2, sc);
    }

    // Castle
    {
      const cx = CASTLE.x;
      const cz = CASTLE.z;
      const y = cityH(cx, cz);
      ib('box', cx, y, cz, 22, 30, 22, 0, 0x8f8a7e);
      ib('box', cx, y + 30, cz, 24, 1.2, 24, 0, 0x77726a);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        ib('box', cx + Math.cos(a) * 11.5, y + 31, cz + Math.sin(a) * 11.5, 2, 1.6, 2, 0, 0x8f8a7e);
      }
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        addTower(sc, cx + sx * 28, cz + sz * 28, 5, 26, 0x8a3a2a);
      }
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const l = 56;
        const wx = cx + Math.cos(a) * 28;
        const wz = cz + Math.sin(a) * 28;
        const horiz = i % 2 === 0;
        ib('box', wx, cityH(wx, wz) - 1, wz, horiz ? 3.2 : l, 15, horiz ? l : 3.2, 0, 0x8a867c);
        if (i !== 0) obBox(wx, wz, horiz ? 3.2 : l, horiz ? l : 3.2, 0, sc);
        else {
          obBox(wx, cz - 21, 3.2, 14, 0, sc);
          obBox(wx, cz + 21, 3.2, 14, 0, sc);
        }
      }
      for (const s of [-1, 1]) {
        ib('box', cx + s * 5, y + 34, cz, 0.2, 6, 1.6, 0, s > 0 ? 0x8a1e1e : 0xe8c46a);
      }
    }

    // Player's House
    {
      const ry = faceTo(HOME.x, HOME.z, 0, 0);
      const r = addHouse(sc, HOME.x, HOME.z, 6, 5, 1, ry, {
        thatch: true,
        plaster: 0xc8b08a,
        roof: 0xb09a50,
        door: 0x5a3a22,
      });
      cityDoors.home = r.door;
      for (let i = -4; i <= 4; i++) {
        ib('box', HOME.x + i * 1.3, sc.h(HOME.x + i * 1.3, HOME.z + 6), HOME.z + 6, 0.15, 0.9, 0.15, 0, 0x5a3e22);
      }
      ib('box', HOME.x, sc.h(HOME.x, HOME.z + 6) + 0.7, HOME.z + 6, 10, 0.12, 0.1, 0, 0x5a3e22);
    }

    // Market Plaza & Well
    {
      const wy = sc.h(0, 0);
      ib('cyl', 0, wy, 0, 2.2, 1, 2.2, 0, 0x8a867c);
      ib('cyl', 0, wy + 0.9, 0, 1.7, 0.15, 1.7, 0, 0x2a5a7a);
      for (const s of [-1, 1]) ib('box', s * 1.9, wy, 0, 0.25, 3.6, 0.25, 0, 0x4a3220);
      ib('prism', 0, wy + 3.6, 0, 5, 1.4, 2.2, 0, 0x7a3426);
      addOb(0, 0, 2.6, sc);

      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.2;
        const r = 19;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const y = sc.h(x, z);
        const col = pick([0xa83232, 0x2e5a8a, 0xc89a2a, 0x3a7a4a, 0x8a3a7a]);
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const p = wl(x, z, a + Math.PI / 2)(sx * 1.4, sz * 1);
            ib('box', p[0], y, p[1], 0.12, 2.4, 0.12, 0, 0x4a3220);
          }
        }
        ib('prism', x, y + 2.4, z, 3.3, 0.9, 2.4, a + Math.PI / 2, col);
        ib('box', x, y, z, 2.6, 0.9, 1.2, a + Math.PI / 2, 0x7a5a38);
        obBox(x, z, 3, 2.4, a + Math.PI / 2, sc);
        for (let k = 0; k < 3; k++) {
          ib(
            'box',
            x + Math.cos(a + 1.57) * (k - 1) * 0.7,
            y + 0.9,
            z + Math.sin(a + 1.57) * (k - 1) * 0.7,
            0.4,
            0.3,
            0.4,
            0,
            pick([0xc84a3a, 0xe8c84a, 0x7ab040])
          );
        }
      }
      for (let i = 0; i < 30; i++) {
        const a = rng() * TAU;
        const r = 8 + rng() * 100;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (taken([x, z]) && r < 35) continue;
        const y = sc.h(x, z);
        if (rng() < 0.5) ib('cyl', x, y, z, 0.45, 0.95, 0.45, 0, 0x6a4a2a);
        else ib('box', x, y, z, 0.9, 0.9, 0.9, rng() * 3, 0x7a5a38);
        addOb(x, z, 0.6, sc);
      }
    }

    // Walls & 4 Grand Entrances/Exits (المداخل والمخارج الأربعة لعاصمة اللاعبين)
    const GATES: { angle: number; label: string }[] = [
      { angle: 0, label: 'عاصمة اللاعبين — البوابة الشرقية' },
      { angle: -Math.PI / 2, label: 'عاصمة اللاعبين — البوابة الشمالية' },
      { angle: Math.PI, label: 'عاصمة اللاعبين — البوابة الغربية' },
      { angle: Math.PI / 2, label: 'عاصمة اللاعبين — البوابة الجنوبية' },
    ];
    const N = 128;
    for (let i = 0; i < N; i++) {
      const a = ((i + 0.5) / N) * TAU;
      if (GATES.some((g) => Math.abs(angDiff(a, g.angle)) < 0.058)) continue;
      const x = Math.cos(a) * CITY_R;
      const z = Math.sin(a) * CITY_R;
      const len = ((TAU * CITY_R) / N) * 1.06;
      const ry = -a + Math.PI / 2;
      ib('box', x, cityH(x, z) - 1, z, len, 11, 3.4, ry, 0x948e82);
      for (let k = -1; k <= 1; k++) {
        const p = wl(x, z, ry)(k * len * 0.33, 0);
        ib('box', p[0], cityH(x, z) + 10, p[1], len * 0.2, 1.5, 1.2, ry, 0x948e82);
      }
      obBox(x, z, len, 3.4, ry, sc);
      if (i % 8 === 4 && !GATES.some((g) => Math.abs(angDiff(a, g.angle)) < 0.12)) {
        addTower(sc, Math.cos(a) * (CITY_R + 1), Math.sin(a) * (CITY_R + 1), 4.6, 15, 0x6a3a2a);
      }
    }
    for (const gt of GATES) {
      const ga = gt.angle;
      const ry = -ga + Math.PI / 2;
      for (const s of [-1, 1]) {
        const ta = ga + s * 0.064;
        addTower(sc, Math.cos(ta) * CITY_R, Math.sin(ta) * CITY_R, 5.2, 19, 0x8a3a2a);
      }
      const gx = Math.cos(ga) * CITY_R;
      const gz = Math.sin(ga) * CITY_R;
      const gy = cityH(gx, gz);
      ib('box', gx, gy + 8.4, gz, 18, 2.8, 3.8, ry, 0x8a867c);
      const gateSign = signMesh(gt.label, 6.2, 1.35, '#1f160d', '#facc15');
      gateSign.position.set(gx, gy + 11.4, gz);
      gateSign.rotation.y = ga + Math.PI / 2;
      sc.g.add(gateSign);
    }

    // Royal Court & Throne Dais (البلاط الملكي في ساحة عاصمة اللاعبين)
    {
      const rx = ROYAL.x;
      const rz = ROYAL.z;
      const ryBase = sc.h(rx, rz);
      // Marble podium + crimson royal carpet
      ib('box', rx, ryBase, rz, 18, 0.45, 16, 0, 0xd4cfc4);
      ib('box', rx, ryBase + 0.45, rz - 1.5, 12, 0.45, 10, 0, 0xe2ddd2);
      ib('box', rx, ryBase + 0.9, rz - 2.2, 4.4, 0.08, 13.5, 0, 0x991b1b);
      ib('box', rx, ryBase + 0.05, rz + 10.5, 3.8, 0.06, 11, 0, 0x991b1b);
      // Throne chair
      ib('box', rx, ryBase + 0.92, rz - 4.0, 2.2, 0.9, 1.8, 0, 0xd4af37);
      ib('box', rx, ryBase + 1.8, rz - 4.7, 2.2, 2.5, 0.4, 0, 0x8e1922);
      // 4 Golden Pillars + Braziers
      for (const sx of [-5.8, 5.8]) {
        for (const sz of [-5.8, 3.2]) {
          ib('cyl', rx + sx, ryBase + 0.45, rz + sz, 0.55, 6.8, 0.55, 0, 0xe7dfd1);
          ib('box', rx + sx, ryBase + 7.25, rz + sz, 1.3, 0.5, 1.3, 0, 0xd4af37);
        }
        addOb(rx + sx, rz - 5.8, 0.7, sc);
        addOb(rx + sx, rz + 3.2, 0.7, sc);
      }
      const royalBanner = signMesh('البلاط الملكي — عرش عاصمة اللاعبين', 6.4, 1.4, '#3b0d12', '#fde68a');
      royalBanner.position.set(rx, ryBase + 6.4, rz - 5.8);
      sc.g.add(royalBanner);
    }

    // Outdoor Quest Board beside Adventurers' Guild Entrance
    {
      const gRy = faceTo(GUILD.x, GUILD.z, 0, 0);
      const GT = wl(GUILD.x, GUILD.z, gRy);
      const qbp = GT(8.4, GUILD.d / 2 + 2.8);
      const qby = sc.h(qbp[0], qbp[1]);
      ib('box', qbp[0], qby, qbp[1], 3.4, 2.6, 0.25, gRy, 0x5c3c1e);
      for (let k = -1; k <= 1; k++) {
        const sp = wl(qbp[0], qbp[1], gRy)(k * 0.85, 0.16);
        ib('box', sp[0], qby + 1.15, sp[1], 0.65, 0.85, 0.04, gRy, k === 0 ? 0xfef08a : 0xe8dcb8);
      }
      const qSign = signMesh('سبورة المهمات', 2.6, 0.8, '#2a1a10', '#facc15');
      qSign.position.set(qbp[0], qby + 3.1, qbp[1]);
      qSign.rotation.y = gRy;
      sc.g.add(qSign);
      addOb(qbp[0], qbp[1], 0.9, sc);
      sc.ints.push({
        x: qbp[0],
        z: qbp[1],
        r: 3.4,
        label: 'تفحّص سبورة المهمات والمكافآت',
        fn: cb.onOpenQuestBoard,
      });
    }

    // Central Plaza Capital Sign
    {
      const capSign = signMesh('عاصمة اللاعبين — الساحة الكبرى', 5.2, 1.25, '#1e1b2e', '#fde68a');
      capSign.position.set(0, sc.h(0, 0) + 5.6, 0);
      sc.g.add(capSign);
    }

    // Flags, exterior trees, fields, 4 roads
    for (let i = 0; i < 20; i++) {
      const a = rng() * TAU;
      const r = 34 + rng() * 175;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (taken([x, z])) continue;
      const y = sc.h(x, z);
      ib('box', x, y, z, 0.12, 5, 0.12, 0, 0x3a2a1a);
      ib('box', x + 0.5, y + 3.6, z, 1, 1.4, 0.05, a, pick([0x8a1e1e, 0x1e3a8a, 0xc89a2a]));
    }
    for (let i = 0; i < 720; i++) {
      const a = rng() * TAU;
      const r = CITY_R + 18 + rng() * 220;
      if (GATES.some((g) => Math.abs(angDiff(a, g.angle)) < 0.14) && r < CITY_R + 120) continue;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const s = 0.8 + rng() * 1.1;
      const y = cityH(x, z);
      ib('cyl', x, y - 0.3, z, 0.35 * s, 3.2 * s, 0.35 * s, 0, 0x5a3e22);
      if (rng() < 0.55) ib('cone', x, y + 2.5 * s, z, 2.2 * s, 6 * s, 2.2 * s, 0, pick([0x2f6b34, 0x3a7a3a, 0x275a2e]));
      else ib('ico', x, y + 4.5 * s, z, 2.4 * s, 2.1 * s, 2.4 * s, 0, pick([0x4a8a3a, 0x5a9a40, 0x6a8a30]));
    }
    for (let i = 0; i < 12; i++) {
      const a = (i - 6) * 0.09;
      const r = CITY_R + 30 + rng() * 45;
      const x = Math.cos(a + 0.5) * r;
      const z = Math.sin(a + 0.5) * r;
      ib('box', x, cityH(x, z) + 0.04, z, 18, 0.1, 12, a, pick([0xc8b04a, 0x7a9a3a, 0xa8984a]));
    }
    for (const gt of GATES) {
      for (let dist = CITY_R - 4; dist < CITY_R + 220; dist += 6) {
        const rx = Math.cos(gt.angle) * dist;
        const rz = Math.sin(gt.angle) * dist;
        ib('box', rx, cityH(rx, rz) + 0.06, rz, 6.2, 0.08, 6.2, gt.angle, 0x8a7a5a);
      }
    }
    flushIB(sc.g);

    // Townsfolk
    const clothes = [0x7a5a3a, 0x4a6a4a, 0x8a4a3a, 0x5a5a7a, 0x7a6a4a, 0x6a3a4a];
    const mk = () =>
      buildHuman({
        skin: pick([0xe0b088, 0xc99a6a, 0xb98a5a, 0xd9a679]),
        cloth: pick(clothes),
        pants: pick([0x4a3a2a, 0x3a3028]),
        hair: pick([0x2a1a10, 0x4a3220, 0x1a1a1a, 0x8a6a3a]),
        hairStyle: pick(['short', 'short', 'long', 'cap', 'bald']),
        capC: pick([0x6a4a2a, 0x4a5a6a]),
        beard: Math.random() < 0.3,
      });
    sc.folk = [];
    for (let i = 0; i < 18; i++) {
      const a = rng() * TAU;
      const r = 14 + rng() * (CITY_R - 40);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (taken([x, z]) && r > 32) continue;
      const act = new Actor(mk(), x, z, sc);
      act.face = rng() * TAU;
      sc.folk.push(act);
      (async () => {
        while (act.root.parent) {
          await sleep(rand(900, 4500));
          const ang = rng() * TAU;
          const rr = 14 + rng() * (CITY_R - 45);
          const p = { x: Math.cos(ang) * rr, z: Math.sin(ang) * rr };
          collideInScene(p, 0.6, sc);
          await act.goto(p.x, p.z, rand(1.2, 1.9));
        }
      })();
    }

    // The King & His Royal Entourage (الملك وحاشيته)
    {
      const kingActor = new Actor(
        buildHuman({
          skin: 0xdfb184,
          cloth: 0x8e1922,
          pants: 0x2b1d16,
          armor: 0xd4af37,
          metal: true,
          hair: 0x3a2414,
          hairStyle: 'long',
          beard: true,
          hat: 'crown',
          cape: 0x991b1b,
          weapon: 'sword',
          swordC: 0xfacc15,
          swordL: 1.1,
          scale: 1.12,
        }),
        ROYAL.x,
        ROYAL.z - 1.5,
        sc
      );
      kingActor.name = 'الملك المعظم';
      kingActor.face = 0;
      kingActor.pos.y = sc.h(ROYAL.x, ROYAL.z - 1.5) + 0.95;
      kingActor.apply(0);
      addOb(ROYAL.x, ROYAL.z - 1.5, 0.9, sc);
      sc.ints.push({
        x: ROYAL.x,
        z: ROYAL.z - 1.5,
        r: 4.4,
        label: 'تحدّث إلى الملك المعظم',
        fn: () => {
          cb.onTalkKing();
          cb.onTalkNpc(kingActor, 'الملك المعظم', [
            'مرحباً بك يا بطل في عاصمة اللاعبين! عرشنا يصمد بسواعد المغامرين الشجعان.',
            'الأشباح والغيلان يتربصون خارج البوابات الأربع... ارفع سلاحك وافتح سبورة المهمات في النقابة!',
            'جندنا في كل مدخل ومخرج يسهرون على أمن المواطنين، ولكل مسلك موارده الملكية النادرة.',
          ]);
        },
      });
      sc.folk!.push(kingActor);

      const entourageSpecs: {
        dx: number;
        dz: number;
        name: string;
        lines: string[];
        opts: Parameters<typeof buildHuman>[0];
      }[] = [
        {
          dx: -3.2,
          dz: -0.6,
          name: 'الوزير الحكيم',
          lines: [
            'أهلاً بك أمام البلاط الملكي. كل بطل يسجل اسمه في هذه المملكة تبقى روحه القتالية حاضرة في المدينة.',
            'تفقد سبورة المهمات في النقابة واسأل أمينة النقابة سلمى عن مكافآت الغيلان والوحوش.',
          ],
          opts: { skin: 0xd8a87e, cloth: 0x3b245e, pants: 0x231738, hair: 0xcbd5e1, hairStyle: 'long', beard: true, robe: 0x3b245e, weapon: 'staff', orb: 0x38bdf8 },
        },
        {
          dx: 3.2,
          dz: -0.6,
          name: 'قائد الحرس الملكي',
          lines: [
            'فرسان عاصمة اللاعبين منتشرون في البوابات الشرقية والغربية والشمالية والجنوبية.',
            'إذا هاجمت الغيلان أسوارنا، قاتلهم خارج البوابات وستغنم موارد مسلكك الخاصة!',
          ],
          opts: { skin: 0xc9966b, cloth: 0x1e3a8a, armor: 0xd4af37, metal: true, hat: 'horned', beard: true, cape: 0x1e3a8a, weapon: 'sword', shield: 0xd4af37 },
        },
        {
          dx: -5.2,
          dz: 2.2,
          name: 'مستشار الخزانة',
          lines: ['كل غوول أو وحش تهزمه يمنحك موارد ثمينة تزيد من جاهزيتك وثروتك الملكية.'],
          opts: { skin: 0xe3b996, cloth: 0x7a5a18, pants: 0x3a2a14, hair: 0x3a2414, hairStyle: 'cap', capC: 0x7a5a18, beard: true },
        },
        {
          dx: 5.2,
          dz: 2.2,
          name: 'أمينة المراسم',
          lines: ['هل زرت الطابق العلوي لنقابة المغامرين؟ هناك أسرّة مريحة لاستعادة طاقتك وصحتك بالكامل.'],
          opts: { skin: 0xe6be9a, cloth: 0x831843, pants: 0x4c1d32, hair: 0x2a1410, hairStyle: 'long', robe: 0x831843 },
        },
      ];

      for (const spec of entourageSpecs) {
        const ex = ROYAL.x + spec.dx;
        const ez = ROYAL.z + spec.dz;
        const ea = new Actor(buildHuman(spec.opts), ex, ez, sc);
        ea.name = spec.name;
        ea.face = faceTo(ex, ez, ROYAL.x, ROYAL.z + 10);
        if (Math.abs(spec.dx) < 4) ea.pos.y = sc.h(ex, ez) + 0.45;
        ea.apply(0);
        addOb(ex, ez, 0.7, sc);
        sc.ints.push({
          x: ex,
          z: ez,
          r: 3.0,
          label: 'تحدّث إلى ' + spec.name,
          fn: () => cb.onTalkNpc(ea, spec.name, spec.lines),
        });
        sc.folk!.push(ea);
      }
    }

    // Guards at ALL Entrances & Exits + Landmarks (جنود في المداخل والمخارج)
    const guardPlacements: { x: number; z: number; title: string; faceAngle: number }[] = [];
    for (const gt of GATES) {
      const cos = Math.cos(gt.angle);
      const sin = Math.sin(gt.angle);
      const px = -sin;
      const pz = cos;
      for (const offset of [-5.8, 5.8]) {
        // Inner Entrance Guard
        guardPlacements.push({
          x: cos * (CITY_R - 6) + px * offset,
          z: sin * (CITY_R - 6) + pz * offset,
          title: 'حارس المدخل (' + gt.label.replace('عاصمة اللاعبين — ', '') + ')',
          faceAngle: gt.angle + Math.PI / 2 + Math.PI,
        });
        // Outer Exit Guard
        guardPlacements.push({
          x: cos * (CITY_R + 7) + px * offset,
          z: sin * (CITY_R + 7) + pz * offset,
          title: 'حارس المخرج (' + gt.label.replace('عاصمة اللاعبين — ', '') + ')',
          faceAngle: gt.angle + Math.PI / 2,
        });
      }
    }
    // Landmark Entrance Guards (Guild & Castle)
    guardPlacements.push(
      { x: cityDoors.guild.x - 3.6, z: cityDoors.guild.z + 1.5, title: 'حارس مدخل النقابة', faceAngle: faceTo(cityDoors.guild.x - 3.6, cityDoors.guild.z + 1.5, 0, 0) },
      { x: cityDoors.guild.x + 3.6, z: cityDoors.guild.z - 1.5, title: 'حارس مدخل النقابة', faceAngle: faceTo(cityDoors.guild.x + 3.6, cityDoors.guild.z - 1.5, 0, 0) },
      { x: CASTLE.x + 30, z: CASTLE.z - 6.5, title: 'حارس مدخل القلعة', faceAngle: Math.PI / 2 },
      { x: CASTLE.x + 30, z: CASTLE.z + 6.5, title: 'حارس مدخل القلعة', faceAngle: Math.PI / 2 }
    );

    guardPlacements.forEach(({ x, z, title, faceAngle }) => {
      const g = new Actor(
        buildHuman({
          skin: 0xd9a679,
          cloth: 0x1e3a8a,
          pants: 0x3a3a40,
          armor: 0x94a3b8,
          metal: true,
          hat: 'helm',
          weapon: 'spear',
          shield: 0x1e3a8a,
        }),
        x,
        z,
        sc
      );
      g.name = 'جندي الحراسة';
      g.face = faceAngle;
      g.P.armR.rotation.x = -0.15;
      g.P.busy = true;
      g.apply(0);
      sc.guards!.push({ x, z });
      sc.folk!.push(g);
      sc.ints.push({
        x,
        z,
        r: 2.9,
        label: 'تحدّث إلى ' + title,
        fn: () =>
          cb.onTalkNpc(g, title, [
            'الأمن مستتب في مداخل ومخارج عاصمة اللاعبين، أيها المغامر!',
            'خارج البوابة تنتشر الغيلان والوحوش — كن مستعداً واقفز عبر العقبات عند الاشتباك.',
          ]),
      });
    });

    const talkers: [number, number, string, string[]][] = [
      [8, -14, 'الخبّاز', ['خبز طازج! رغيف بنحاسة واحدة!', 'سمعتُ أن نقابة المغامرين تبحث عن دماء جديدة.']],
      [-14, 10, 'العجوز', ['كان الأطلس مسالماً قبل أن يكثر الطمع.', 'عاصمة اللاعبين تكبر يوماً بعد يوم بفضل الأبطال.']],
      [16, 16, 'طفلة', ['هل رأيت الملك في الساحة الشمالية؟ تاجه يلمع من بعيد!', 'أنا أريد أن أصير ساحرة عندما أكبر!']],
      [-8, 28, 'تاجر', ['أقمشة من الشرق، توابل من الجنوب!', 'النقابة؟ جهة الغرب، والطابق العلوي فيها أسرّة للراحة والنوم!']],
    ];
    talkers.forEach(([x, z, nm, lines]) => {
      const a = new Actor(mk(), x, z, sc);
      a.name = nm;
      a.face = faceTo(x, z, 0, 0);
      addOb(x, z, 0.6, sc);
      sc.ints.push({ x, z, r: 3.2, label: 'تحدّث إلى ' + nm, fn: () => cb.onTalkNpc(a, nm, lines) });
      sc.folk!.push(a);
    });

    // Arcane Teleporter Gate in central plaza of عاصمة اللاعبين
    const gateX = 10.5;
    const gateZ = 10.5;
    const gateY = sc.h(gateX, gateZ);
    const portal = buildTeleporterGate(gateX, gateZ, gateY, faceTo(gateX, gateZ, 0, 0));
    sc.g.add(portal.group);
    sc.portal = portal;
    addOb(gateX - 1.4, gateZ, 0.9, sc);
    addOb(gateX + 1.4, gateZ, 0.9, sc);

    sc.ints.push({
      x: gateX,
      z: gateZ,
      r: 4.2,
      label: 'بوابة الانتقال (اصنع كودك أو ادخل كود صديقك)',
      fn: cb.onOpenPortal,
    });
    sc.ints.push({ x: cityDoors.home.x, z: cityDoors.home.z, r: 3.2, label: 'ادخل قصرك/بيتك', fn: cb.onEnterHouse });
    sc.ints.push({ x: cityDoors.guild.x, z: cityDoors.guild.z, r: 3.6, label: 'ادخل نقابة المغامرين', fn: cb.onEnterGuild });
    scenes.city = sc;
  }

  /* 3. House Interior */
  {
    const sc = mkScene(root, 'house', {
      indoor: true,
      env: { tod: 0.28, fog: 0, hemiMul: 0.55, sunMul: 0 },
      amb: 'morning',
    });
    buildRoomShell(sc, 8, 6, 3.2, 0x6a4a2a, 0xcdb98f, 0x4a3220);
    const hx = 4;
    const hz = 3;
    furnBox(sc, 2.2, 0.5, 1.2, 0x5a3e22, -2.8, 0, -2.2);
    furnBox(sc, 2.0, 0.25, 1.05, 0xa89878, -2.8, 0.5, -2.2);
    furnBox(sc, 0.7, 0.2, 0.9, 0xd8d0b8, -3.5, 0.75, -2.2);
    furnBox(sc, 1.2, 0.18, 1.05, 0x7a3a2a, -2.4, 0.75, -2.2);
    addOb(-2.8, -2.2, 0.9, sc);
    addOb(-2.2, -2.2, 0.7, sc);

    furnBox(sc, 1.8, 0.12, 1.0, 0x7a5a38, 2, 0.8, 0.4);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) furnBox(sc, 0.12, 0.8, 0.12, 0x5a3e22, 2 + sx * 0.8, 0, 0.4 + sz * 0.4);
    }
    addOb(2, 0.4, 0.85, sc);
    furnBox(sc, 0.5, 0.45, 0.5, 0x6a4a2a, 2.9, 0, 0.4);
    furnBox(sc, 0.5, 0.45, 0.5, 0x6a4a2a, 1.1, 0, 1.3);
    furnBox(sc, 0.3, 0.1, 0.3, 0xb8a888, 1.7, 0.92, 0.4);

    furnBox(sc, 2.2, 1.4, 0.9, 0x6a665e, 0, 0, -hz + 0.6);
    furnBox(sc, 1.2, 0.7, 0.4, 0x1a1210, 0, 0.1, -hz + 0.9);
    addOb(0, -hz + 0.7, 1.1, sc);
    const fire = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.6, 6),
      new THREE.MeshBasicMaterial({ color: C(0xff8a2a) })
    );
    fire.position.set(0, 0.5, -hz + 0.95);
    sc.g.add(fire);
    sc.fires = [fire];
    const fl = new THREE.PointLight(C(0xff8a3a), 1.8, 12, 1.5);
    fl.position.set(0, 1.2, -hz + 1.4);
    sc.g.add(fl);
    sc.fireL = fl;
    sc.lights.push(fl);

    const win = box(
      0.1,
      1.2,
      1.4,
      new THREE.MeshStandardMaterial({ color: C(0xcfe4ff), emissive: C(0xbfdcff), emissiveIntensity: 1.4 }),
      hx - 0.02,
      1.8,
      -0.5
    );
    win.castShadow = false;
    sc.g.add(win);
    sc.g.add(box(0.14, 0.08, 1.6, mat(0x4a3220), hx - 0.04, 2.45, -0.5));
    sc.g.add(box(0.14, 0.08, 1.6, mat(0x4a3220), hx - 0.04, 1.15, -0.5));
    const wl2 = new THREE.PointLight(C(0xcfe0ff), 1.5, 14, 1.4);
    wl2.position.set(hx - 1, 1.9, -0.5);
    sc.g.add(wl2);
    sc.lights.push(wl2);

    furnBox(sc, 1.6, 0.1, 0.4, 0x5a3e22, -hx + 0.5, 1.6, 1.2);
    furnBox(sc, 0.4, 0.4, 0.4, 0x8a6a3a, -hx + 0.5, 1.7, 1.2);
    furnBox(sc, 0.5, 0.5, 0.5, 0x5a4a30, -hx + 0.6, 0, 2.2);
    addOb(-hx + 0.6, 2.2, 0.4, sc);

    sc.g.add(box(1.4, 2.3, 0.12, mat(0x4a2e18), 0, 1.15, hz - 0.02));
    sc.ints.push({ x: 0, z: hz - 0.9, r: 1.8, label: 'اخرج من البيت إلى المدينة', fn: cb.onExitHouse });
    sc.bed = { x: -2.8, z: -2.2 };
    scenes.house = sc;
  }

  /* 4. Guild Interior (مع الطابق العلوي للنوم وسبورة المهمات ومولات النقابة) */
  {
    const FLOOR_Y = 3.6;
    const sc = mkScene(root, 'guild', {
      indoor: true,
      h: (x, z) => {
        if (x >= 6.2 && z <= 1.2) return FLOOR_Y;
        if (x >= 6.3 && x <= 9.7 && z > 1.2 && z <= 7.2) {
          return clamp((7.2 - z) / 6.0, 0, 1) * FLOOR_Y;
        }
        return 0;
      },
      env: { tod: 0.3, fog: 0, hemiMul: 0.72, sunMul: 0 },
      amb: null,
    });
    buildRoomShell(sc, 30, 22, 9.5, 0x6a5a46, 0xc9b58f, 0x3a2616);
    const hx = 15;
    const hz = 11;

    // Ground hall pillars
    for (const [x, z] of [
      [-6, -2.5],
      [-6, 3.8],
      [4.5, -2.5],
      [4.5, 3.8],
    ]) {
      sc.g.add(cyl(0.45, 0.5, 9.5, 8, mat(0x5a4028), x, 4.75, z));
      addOb(x, z, 0.6, sc);
    }

    // Warm fireplace on West Wall (away from East Sleeping Loft)
    furnBox(sc, 0.9, 3.4, 4.2, 0x7a766c, -hx + 0.6, 0, -4.5);
    furnBox(sc, 0.5, 1.6, 2.4, 0x1a1210, -hx + 0.8, 0.1, -4.5);
    addOb(-hx + 1.0, -4.5, 2.0, sc);
    const fire = new THREE.Mesh(
      new THREE.ConeGeometry(0.48, 1, 6),
      new THREE.MeshBasicMaterial({ color: C(0xff8a2a) })
    );
    fire.position.set(-hx + 1.25, 0.7, -4.5);
    sc.g.add(fire);
    sc.fires = [fire];
    const fl = new THREE.PointLight(C(0xff8a3a), 2, 22, 1.4);
    fl.position.set(-hx + 2.2, 1.5, -4.5);
    sc.g.add(fl);
    sc.fireL = fl;
    sc.lights.push(fl);

    // Chandeliers (ground hall + upper sleeping loft)
    for (const [x, yTop, z] of [
      [-5, 6.2, -3],
      [2, 6.2, 3],
      [10.8, 8.1, -4.8],
    ]) {
      const ch = new THREE.Group();
      ch.add(cyl(1.1, 1.1, 0.12, 10, mat(0x2a2a2a), 0, 0, 0));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const f = new THREE.Mesh(
          new THREE.ConeGeometry(0.07, 0.2, 5),
          new THREE.MeshBasicMaterial({ color: C(0xffc060) })
        );
        f.position.set(Math.cos(a), 0.18, Math.sin(a));
        ch.add(f);
      }
      ch.position.set(x, yTop, z);
      sc.g.add(ch);
      const L = new THREE.PointLight(C(0xffb060), 1.4, 20, 1.5);
      L.position.set(x, yTop - 0.2, z);
      sc.g.add(L);
      sc.lights.push(L);
      sc.g.add(cyl(0.02, 0.02, 9.5 - yTop, 4, mat(0x222222), x, (9.5 + yTop) / 2, z));
    }

    const table = (x: number, z: number, w: number) => {
      furnBox(sc, w, 0.12, 1.3, 0x7a5a38, x, 0.85, z);
      for (const sx of [-1, 1]) furnBox(sc, 0.14, 0.85, 1.1, 0x5a3e22, x + sx * (w / 2 - 0.3), 0, z);
      addOb(x, z, (w / 2) * 0.8, sc);
      furnBox(sc, w, 0.12, 0.4, 0x6a4a2a, x, 0.5, z + 1.1);
      furnBox(sc, w, 0.12, 0.4, 0x6a4a2a, x, 0.5, z - 1.1);
      for (let k = 0; k < 3; k++) furnBox(sc, 0.3, 0.3, 0.3, 0xb8a888, x - w / 3 + (k * w) / 3, 0.97, z);
    };
    table(-6, -5, 4.4); // Chapter 1 party table
    table(1.2, -5.0, 3.8);
    table(-2.2, 4.8, 4.0);

    // Guild Receptionist Counter (مولات النقابة)
    furnBox(sc, 6.4, 1.1, 1.2, 0x5a3e22, -3, 0, -8.4);
    furnBox(sc, 6.6, 0.1, 1.4, 0x7a5a38, -3, 1.1, -8.4);
    obBox(-3, -8.4, 6.6, 1.4, 0, sc);

    // Interactive Quest Board (سبورة المهمات داخل النقابة)
    const bd = furnBox(sc, 4.0, 2.6, 0.25, 0x6a4a2a, -hx + 0.5, 1, 3.2);
    bd.rotation.y = Math.PI / 2;
    for (let i = 0; i < 9; i++) {
      sc.g.add(
        box(0.5, 0.72, 0.04, mat(pick([0xfef08a, 0xe8dcb8, 0xd8c898])), -hx + 0.7, 1.25 + Math.floor(i / 3) * 0.65, 1.85 + (i % 3) * 1.1)
      );
    }
    const qBoardSign = signMesh('سبورة المهمات', 3.4, 0.95, '#3b2412', '#facc15');
    qBoardSign.position.set(-hx + 0.75, 4.15, 3.2);
    qBoardSign.rotation.y = Math.PI / 2;
    sc.g.add(qBoardSign);
    sc.ints.push({
      x: -hx + 2.0,
      z: 3.2,
      r: 3.2,
      label: 'افتح سبورة المهمات واختر مهمتك',
      fn: cb.onOpenQuestBoard,
    });

    // Upper Floor Sleeping Loft (الطابق العلوي للراحة والنوم)
    {
      // Wooden mezzanine deck at y = FLOOR_Y (x: 6.2..14.9, z: -10.9..1.2)
      sc.g.add(box(8.8, 0.36, 12.2, mat(0x5b3f24), 10.6, FLOOR_Y - 0.18, -4.85));
      // Partition wall enclosing space underneath deck so players use stairs cleanly
      furnBox(sc, 0.4, FLOOR_Y, 12.0, 0x4c341d, 6.2, 0, -4.8);
      furnBox(sc, 5.4, FLOOR_Y, 0.4, 0x4c341d, 12.3, 0, 1.2);
      obBox(6.2, -4.8, 0.6, 12.2, 0, sc);
      obBox(12.3, 1.2, 5.4, 0.6, 0, sc);

      // Walkable Wooden Staircase (x: 6.4..9.6, z: 1.2..7.2)
      for (let s = 0; s < 12; s++) {
        const sy = ((s + 1) / 12) * FLOOR_Y;
        const sz = 7.2 - (s + 0.5) * (6.0 / 12);
        furnBox(sc, 3.2, sy, 0.52, s % 2 === 0 ? 0x735232 : 0x67472a, 8.0, 0, sz);
      }
      // Stair side rails
      furnBox(sc, 0.22, 0.9, 6.2, 0x3a2410, 6.3, FLOOR_Y * 0.5, 4.2);
      furnBox(sc, 0.22, 0.9, 6.2, 0x3a2410, 9.7, FLOOR_Y * 0.5, 4.2);
      obBox(6.25, 4.2, 0.4, 6.2, 0, sc);
      obBox(9.75, 4.2, 0.4, 6.2, 0, sc);

      // Guardrail along loft balcony
      furnBox(sc, 0.2, 1.0, 12.2, 0x3a2410, 6.2, FLOOR_Y, -4.85);
      furnBox(sc, 5.4, 1.0, 0.2, 0x3a2410, 12.3, FLOOR_Y, 1.2);

      const upSign = signMesh('الطابق العلوي — غرف النوم', 3.4, 0.9, '#2a1a10', '#fde68a');
      upSign.position.set(8.0, 2.9, 7.25);
      sc.g.add(upSign);

      // Woven Carpet on Upper Loft
      sc.g.add(box(6.4, 0.05, 9.4, mat(0x7c2d12), 10.6, FLOOR_Y + 0.025, -4.8));

      // 4 Comfortable Beds Upstairs with Sleep Interaction
      const bedCoords: [number, number, number][] = [
        [8.4, -8.8, 0x8a1e1e],
        [12.8, -8.8, 0x1e3a8a],
        [12.8, -4.8, 0x8a5a18],
        [12.8, -0.8, 0x1e5a3a],
      ];
      for (const [bx, bz, blanketC] of bedCoords) {
        furnBox(sc, 1.45, 0.46, 2.25, 0x5a3e22, bx, FLOOR_Y, bz);
        furnBox(sc, 1.3, 0.22, 2.08, 0xe8e0cc, bx, FLOOR_Y + 0.46, bz);
        furnBox(sc, 1.15, 0.16, 0.65, 0xf8fafc, bx, FLOOR_Y + 0.68, bz - 0.68);
        furnBox(sc, 1.32, 0.14, 1.35, blanketC, bx, FLOOR_Y + 0.68, bz + 0.28);
        addOb(bx, bz, 0.95, sc);
        sc.ints.push({
          x: bx,
          z: bz,
          r: 2.35,
          label: 'نم في السرير العلوي واستعد صحتك وطاقتك',
          fn: cb.onSleepInGuild,
        });
      }
    }

    for (const z of [-6, 0, 7]) {
      sc.g.add(box(0.08, 3, 1.3, mat(z === 0 ? 0x8a1e1e : 0x1e3a8a), -hx + 0.3, 5.2, z));
    }
    const sw = signMesh('نقابة المغامرين — عاصمة اللاعبين', 6.2, 1.3, '#2a1a10', '#f3d98a');
    sw.position.set(-2, 6.2, -hz + 0.35);
    sc.g.add(sw);
    const mp = new THREE.Mesh(new THREE.PlaneGeometry(3, 2), new THREE.MeshStandardMaterial({ color: C(0xd8c38a), roughness: 1 }));
    mp.position.set(2.8, 3.2, -hz + 0.22);
    sc.g.add(mp);
    sc.g.add(box(3, 3.4, 0.14, mat(0x3a2410), 0, 1.7, hz - 0.02));
    sc.ints.push({ x: 0, z: hz - 1.2, r: 2.0, label: 'اخرج إلى عاصمة اللاعبين', fn: cb.onExitGuild });
    scenes.guild = sc;
  }

  /* 5. Night Road */
  {
    const sc = mkScene(root, 'road', {
      h: () => 0,
      env: { tod: 0.88, fog: 0.006, hemiMul: 2.0, sunMul: 2.4 },
      amb: 'night',
    });
    buildGround(sc, 900, 90, () => 0, (x, z, _h, c) => {
      const dz = Math.abs(z - roadZ(x));
      c.set(0x2c4026).lerp(tmpC.set(0x1c3020), vnoise(x * 0.05, z * 0.05));
      if (dz < 4.2) c.set(0x6a5a44).lerp(tmpC.set(0x544634), vnoise(x * 0.3, z * 0.3));
    });
    for (let i = 0; i < 520; i++) {
      const x = -30 + rng() * 520;
      const side = rng() < 0.5 ? -1 : 1;
      const z = roadZ(x) + side * (9 + rng() * 60);
      const s = 0.9 + rng() * 1.3;
      ib('cyl', x, -0.3, z, 0.35 * s, 3 * s, 0.35 * s, 0, 0x3a2a1c);
      ib('cone', x, 2.2 * s, z, 2.3 * s, 6.5 * s, 2.3 * s, 0, pick([0x1a3a26, 0x14301f, 0x1f4a2a]));
      ib('cone', x, 5 * s, z, 1.7 * s, 5 * s, 1.7 * s, 0, 0x1a3a26);
    }
    for (let i = 0; i < 60; i++) {
      const x = rng() * 460;
      const z = roadZ(x) + (rng() < 0.5 ? -1 : 1) * (5 + rng() * 5);
      ib('ico', x, 0.3, z, 0.5 + rng() * 0.8, 0.4 + rng() * 0.5, 0.5 + rng() * 0.8, rng() * 3, 0x5a5a56);
    }
    flushIB(sc.g);
    scenes.road = sc;
  }

  /* 6. Cave */
  {
    const sc = mkScene(root, 'cave', {
      h: caveH,
      env: { tod: 0.9, fog: 0.012, hemiMul: 2.2, sunMul: 2.6 },
      amb: 'night',
      bounds: [-50, 50, -72, 66],
    });
    buildGround(sc, 260, 170, caveH, (x, z, h, c) => {
      const d = Math.hypot(x - PIT.x, z - PIT.z);
      c.set(0x2b3a24).lerp(tmpC.set(0x1c2a1a), vnoise(x * 0.06, z * 0.06));
      if (Math.abs(x) < 2.2 + Math.sin(z * 0.1)) c.set(0x4a4030);
      if (d < PIT.r + 1) c.lerp(tmpC.set(0x2a2018), smooth(PIT.r + 1, 3, d));
      if (z < -62) c.set(0x4a4640).lerp(tmpC.set(0x35322e), vnoise(x * 0.1, z * 0.1));
      if (h > 12) c.lerp(tmpC.set(0x4a4640), smooth(12, 24, h));
    });
    for (let i = 0; i < 240; i++) {
      const x = -55 + rng() * 110;
      const z = -62 + rng() * 128;
      const d = Math.hypot(x - PIT.x, z - PIT.z);
      if (d < PIT.r + 4 || Math.abs(x) < 3.5) continue;
      const s = 0.8 + rng() * 1.4;
      const y = caveH(x, z);
      ib('cyl', x, y - 0.3, z, 0.35 * s, 3 * s, 0.35 * s, 0, 0x3a2a1c);
      ib('cone', x, y + 2.2 * s, z, 2.3 * s, 6.5 * s, 2.3 * s, 0, pick([0x1a3a26, 0x14301f, 0x1f4a2a]));
      ib('cone', x, y + 5 * s, z, 1.7 * s, 5 * s, 1.7 * s, 0, 0x1a3a26);
      addOb(x, z, 0.5 * s, sc);
    }
    for (let i = 0; i < 30; i++) {
      const x = -45 + rng() * 90;
      const z = -60 + rng() * 120;
      const d = Math.hypot(x - PIT.x, z - PIT.z);
      if (d < PIT.r + 2 || Math.abs(x) < 3) continue;
      ib('ico', x, caveH(x, z) + 0.2, z, 0.6 + rng() * 1.2, 0.5 + rng() * 0.9, 0.6 + rng() * 1.2, rng() * 3, 0x5a5a56);
      addOb(x, z, 0.9, sc);
    }
    const cy = caveH(0, -72);
    ib('box', -9, cy - 4, -76, 10, 22, 12, 0, 0x4a463f);
    ib('box', 9, cy - 4, -76, 10, 22, 12, 0, 0x4a463f);
    ib('box', 0, cy + 12, -76, 28, 10, 12, 0, 0x4a463f);
    sc.g.add(box(8, 12, 3, new THREE.MeshBasicMaterial({ color: 0x000000 }), 0, cy + 5.5, -80));
    const glow = new THREE.PointLight(C(0xaa3322), 2.4, 28, 1.6);
    glow.position.set(0, cy + 4, -70);
    sc.g.add(glow);
    sc.lights.push(glow);
    sc.caveGlow = glow;

    for (let i = 0; i < 14; i++) {
      const a = rng() * TAU;
      const r = PIT.r - 1 + rng() * 3;
      const px = PIT.x + Math.cos(a) * r;
      const pz = PIT.z + Math.sin(a) * r;
      ib('box', px, caveH(px, pz) + 0.2, pz, 0.2, 0.2, 1.4 + rng(), rng() * 3, 0x8a7a5a);
    }
    for (let i = 0; i < 12; i++) {
      const a = rng() * TAU;
      const r = 2 + rng() * 5;
      const x = PIT.x + Math.cos(a) * r;
      const z = PIT.z + Math.sin(a) * r;
      ib('cone', x, caveH(x, z), z, 0.18, 1.6 + rng(), 0.18, 0, 0x6a5a44);
    }
    flushIB(sc.g);
    scenes.cave = sc;
  }

  /* 7. Deep Cave Two-Chamber Sanctuary (الحجرة الأولى -> الممر -> الحجرة الثانية مع العجوز والكرسي والشاي) */
  {
    const sc = mkScene(root, 'deep_cave', {
      indoor: true,
      h: () => 0,
      env: { tod: 0.92, fog: 0.022, hemiMul: 0.72, sunMul: 0 },
      amb: 'cave',
      bounds: [-7.0, 7.0, -22.5, 17.8],
      clampFn(p) {
        if (p.z > 5.0) {
          p.x = clamp(p.x, -4.8, 4.8);
        } else if (p.z >= -8.0) {
          p.x = clamp(p.x, -2.0, 2.0);
        } else {
          p.x = clamp(p.x, -6.5, 6.5);
        }
      },
    });

    const rockM = mat(0x3a3733, { roughness: 0.92 });
    const darkRockM = mat(0x282623, { roughness: 0.95 });
    const floorM = mat(0x322f2b, { roughness: 0.9 });
    const woodM = mat(0x5b3b20, { roughness: 0.78 });
    const woodDarkM = mat(0x3c2512, { roughness: 0.84 });

    // Continuous cave floor & stone ceiling
    sc.g.add(box(18, 0.5, 48, floorM, 0, -0.25, -2));
    sc.g.add(box(18, 0.5, 48, darkRockM, 0, 5.4, -2));

    // Chamber 1 (الحجرة الأولى): z = 5 .. 19, x = -5.6 .. 5.6
    sc.g.add(box(12, 5.4, 0.8, rockM, 0, 2.7, 19.0)); // back wall
    sc.g.add(box(0.9, 5.4, 14.5, rockM, -5.8, 2.7, 12.0)); // left wall
    sc.g.add(box(0.9, 5.4, 14.5, rockM, 5.8, 2.7, 12.0)); // right wall
    // Chamber 1 exit archway wall at z = 4.8 (open center x in [-2.3, 2.3])
    sc.g.add(box(3.8, 5.4, 1.0, darkRockM, -4.2, 2.7, 4.8));
    sc.g.add(box(3.8, 5.4, 1.0, darkRockM, 4.2, 2.7, 4.8));
    sc.g.add(box(5.0, 1.8, 1.0, darkRockM, 0, 4.5, 4.8));

    // Dim cold moonlight crack inside Chamber 1
    const c1Light = new THREE.PointLight(C(0x5f88b8), 1.6, 18, 1.3);
    c1Light.position.set(0, 4.2, 12.5);
    sc.g.add(c1Light);
    sc.lights.push(c1Light);

    // Subtle glowing moss crystals guiding toward Chamber 1 exit
    for (const [cx, cz] of [
      [-2.8, 10.5],
      [2.6, 8.0],
      [-2.1, 4.5],
      [2.1, 4.5],
    ]) {
      sc.g.add(box(0.45, 0.65, 0.45, new THREE.MeshStandardMaterial({ color: C(0x3a7d8c), emissive: C(0x1b4d5c), emissiveIntensity: 0.7 }), cx, 0.32, cz));
    }

    // Tunnel corridor walls (z = -8 .. 5, x = -2.8 / +2.8)
    sc.g.add(box(1.0, 5.0, 13.0, darkRockM, -2.9, 2.5, -1.5));
    sc.g.add(box(1.0, 5.0, 13.0, darkRockM, 2.9, 2.5, -1.5));

    // Chamber 2 (الحجرة الثانية): z = -23.5 .. -8, x = -7.6 .. 7.6
    // Entrance archway at z = -8.0 (open center x in [-2.4, 2.4])
    sc.g.add(box(5.2, 5.4, 1.0, rockM, -5.0, 2.7, -8.0));
    sc.g.add(box(5.2, 5.4, 1.0, rockM, 5.0, 2.7, -8.0));
    sc.g.add(box(5.2, 1.6, 1.0, rockM, 0, 4.6, -8.0));
    // Chamber 2 back & side walls
    sc.g.add(box(16, 5.4, 0.9, rockM, 0, 2.7, -23.6));
    sc.g.add(box(0.9, 5.4, 16, rockM, -7.7, 2.7, -15.8));
    sc.g.add(box(0.9, 5.4, 16, rockM, 7.7, 2.7, -15.8));

    // Woven Sanctuary Rug
    sc.g.add(box(6.0, 0.06, 4.6, mat(0x5e2024, { roughness: 0.95 }), 0, 0.03, -16.6));
    sc.g.add(box(5.2, 0.07, 3.8, mat(0x8a5e29, { roughness: 0.95 }), 0, 0.035, -16.6));

    // Warm Hearth / Brazier at back of Chamber 2
    furnBox(sc, 2.6, 0.65, 1.6, 0x4f4b45, 0, 0, -21.8);
    const hearthFire = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 1.15, 7),
      new THREE.MeshBasicMaterial({ color: C(0xff8e2b) })
    );
    hearthFire.position.set(0, 1.05, -21.8);
    sc.g.add(hearthFire);
    sc.fires = [hearthFire];

    const hearthL = new THREE.PointLight(C(0xff963a), 2.8, 24, 1.3);
    hearthL.position.set(0, 2.2, -20.6);
    sc.g.add(hearthL);
    sc.fireL = hearthL;
    sc.lights.push(hearthL);

    const lanternL = new THREE.PointLight(C(0xffc978), 2.2, 20, 1.4);
    lanternL.position.set(0, 4.1, -15.8);
    sc.g.add(lanternL);
    sc.lights.push(lanternL);

    // Helper to build carved wooden chairs
    const addChair = (cx: number, cz: number, ry: number) => {
      const ch = new THREE.Group();
      ch.position.set(cx, 0, cz);
      ch.rotation.y = ry;
      // Seat
      ch.add(box(0.92, 0.1, 0.88, woodM, 0, 0.56, 0));
      // 4 legs
      for (const lx of [-0.36, 0.36]) {
        for (const lz of [-0.34, 0.34]) {
          ch.add(box(0.1, 0.56, 0.1, woodDarkM, lx, 0.28, lz));
        }
      }
      // Backrest & armrests
      ch.add(box(0.92, 0.92, 0.1, woodDarkM, 0, 1.05, -0.38));
      ch.add(box(0.1, 0.28, 0.82, woodM, -0.42, 0.76, 0));
      ch.add(box(0.1, 0.28, 0.82, woodM, 0.42, 0.76, 0));
      sc.g.add(ch);
    };

    // Old Man's chair at (1.9, -16.8) facing Player's chair at (-1.7, -16.4)
    addChair(1.9, -16.8, -Math.PI / 2 - 0.15);
    // Player's chair at (-1.7, -16.4) facing Old Man's chair
    addChair(-1.7, -16.4, Math.PI / 2 - 0.15);

    // Tea Table between them at (0.1, -16.6)
    sc.g.add(cyl(0.68, 0.68, 0.09, 14, woodM, 0.1, 0.72, -16.6));
    sc.g.add(cyl(0.12, 0.22, 0.72, 10, woodDarkM, 0.1, 0.36, -16.6));
    // Ceramic Teapot + 2 Tea Cups
    const potM = mat(0xd8c398, { roughness: 0.35, metalness: 0.2 });
    sc.g.add(cyl(0.14, 0.18, 0.24, 12, potM, 0.1, 0.88, -16.6));
    sc.g.add(cyl(0.06, 0.05, 0.12, 8, potM, 0.44, 0.82, -16.75));
    sc.g.add(cyl(0.06, 0.05, 0.12, 8, potM, -0.24, 0.82, -16.5));

    // Cave rock pillars & bookshelves in Chamber 2
    furnBox(sc, 2.2, 2.6, 0.5, 0x4b321b, -5.8, 0, -21.2);
    furnBox(sc, 2.2, 2.6, 0.5, 0x4b321b, 5.8, 0, -21.2);
    for (const [rx, rz, rs] of [
      [-4.2, 15.0, 1.1],
      [4.1, 14.2, 1.0],
      [-4.3, 8.2, 0.9],
      [4.2, 7.6, 0.95],
      [-6.0, -11.5, 1.2],
      [6.1, -12.0, 1.1],
    ]) {
      ib('ico', rx, 0.45, rz, rs, rs * 0.9, rs, rx * 0.7, 0x44403b);
      addOb(rx, rz, rs * 0.8, sc);
    }

    flushIB(sc.g);
    scenes.deep_cave = sc;
  }

  return { scenes, cityDoors };
}
