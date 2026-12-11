import * as THREE from 'three';
import { C, TAU, clamp, hexStr, lerp, lerpAng } from './math';

/* ============ Procedural Surface Micro-Detail Textures ============ */
const _texCache = new Map<string, THREE.CanvasTexture>();

function makeGrainTexture(kind: 'cloth' | 'leather' | 'metal' | 'skin'): THREE.CanvasTexture {
  const hit = _texCache.get(kind);
  if (hit) return hit;

  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const x = c.getContext('2d')!;
  const img = x.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    for (let px = 0; px < size; px++) {
      const i = (y * size + px) * 4;
      let v = 128;
      if (kind === 'cloth') {
        const weave = ((px % 4 < 2) !== (y % 4 < 2) ? 14 : -14) + (Math.random() - 0.5) * 18;
        v = clamp(128 + weave, 60, 210);
      } else if (kind === 'leather') {
        const cell = Math.sin(px * 0.45) * Math.cos(y * 0.45) * 14 + (Math.random() - 0.5) * 24;
        v = clamp(128 + cell, 50, 210);
      } else if (kind === 'metal') {
        const brush = Math.sin(y * 1.4) * 10 + (Math.random() - 0.5) * 16;
        v = clamp(128 + brush, 80, 190);
      } else {
        const pore = (Math.random() - 0.5) * 12;
        v = clamp(128 + pore, 105, 155);
      }
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  _texCache.set(kind, t);
  return t;
}

export function mat(c: number | string, o?: THREE.MeshStandardMaterialParameters) {
  return new THREE.MeshStandardMaterial({
    color: C(c),
    roughness: 0.72,
    metalness: 0.06,
    flatShading: false,
    ...o,
  });
}

export function clothMat(c: number | string, o?: THREE.MeshPhysicalMaterialParameters) {
  return new THREE.MeshPhysicalMaterial({
    color: C(c),
    roughness: 0.84,
    metalness: 0.02,
    sheen: 0.45,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.35),
    bumpMap: makeGrainTexture('cloth'),
    bumpScale: 0.015,
    ...o,
  });
}

export function leatherMat(c: number | string, o?: THREE.MeshStandardMaterialParameters) {
  return new THREE.MeshStandardMaterial({
    color: C(c),
    roughness: 0.58,
    metalness: 0.08,
    bumpMap: makeGrainTexture('leather'),
    bumpScale: 0.02,
    ...o,
  });
}

export function metalMat(c: number | string, o?: THREE.MeshPhysicalMaterialParameters) {
  return new THREE.MeshPhysicalMaterial({
    color: C(c),
    roughness: 0.26,
    metalness: 0.88,
    clearcoat: 0.25,
    clearcoatRoughness: 0.2,
    bumpMap: makeGrainTexture('metal'),
    bumpScale: 0.008,
    ...o,
  });
}

export function box(
  w: number,
  h: number,
  d: number,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0
) {
  const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  me.position.set(x, y, z);
  me.castShadow = true;
  me.receiveShadow = true;
  return me;
}

export function cyl(
  rt: number,
  rb: number,
  h: number,
  seg: number,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0
) {
  const me = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  me.position.set(x, y, z);
  me.castShadow = true;
  me.receiveShadow = true;
  return me;
}

export function sph(
  r: number,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  ws = 16,
  hs = 12
) {
  const me = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), m);
  me.position.set(x, y, z);
  me.castShadow = true;
  me.receiveShadow = true;
  return me;
}

export function capsule(
  r: number,
  len: number,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  capSeg = 6,
  radSeg = 14
) {
  const me = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, capSeg, radSeg), m);
  me.position.set(x, y, z);
  me.castShadow = true;
  me.receiveShadow = true;
  return me;
}

export function mkCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/* ============ High-Res Painterly & Photo-Wrapped Face Textures (256x256) ============ */
const FACE_RES = 256;

export function faceCanvas(
  skin: string,
  o?: { hair?: string; beard?: boolean; eye?: string; brow?: string; mood?: 'neutral' | 'smile' | 'sad' | 'angry' }
): HTMLCanvasElement {
  const opts = o || {};
  const S = FACE_RES;
  const c = mkCanvas(S, S);
  const x = c.getContext('2d')!;
  const k = S / 96;

  // Base skin with subtle anatomical subsurface shading
  x.fillStyle = skin;
  x.fillRect(0, 0, S, S);

  const skinHighlight = x.createRadialGradient(48 * k, 46 * k, 8 * k, 48 * k, 48 * k, 52 * k);
  skinHighlight.addColorStop(0, 'rgba(255, 236, 220, 0.18)');
  skinHighlight.addColorStop(0.55, 'rgba(255, 210, 185, 0.04)');
  skinHighlight.addColorStop(1, 'rgba(40, 18, 10, 0.24)');
  x.fillStyle = skinHighlight;
  x.fillRect(0, 0, S, S);

  // Subtle eye-socket and temple shading
  for (const sx of [31 * k, 65 * k]) {
    const sock = x.createRadialGradient(sx, 43 * k, 2 * k, sx, 43 * k, 13 * k);
    sock.addColorStop(0, 'rgba(70, 32, 22, 0.2)');
    sock.addColorStop(1, 'rgba(70, 32, 22, 0)');
    x.fillStyle = sock;
    x.beginPath();
    x.arc(sx, 43 * k, 13 * k, 0, TAU);
    x.fill();
  }

  // Cheek warmth
  x.fillStyle = 'rgba(205, 82, 72, 0.16)';
  x.beginPath();
  x.ellipse(24 * k, 58 * k, 9 * k, 6 * k, 0, 0, TAU);
  x.ellipse(72 * k, 58 * k, 9 * k, 6 * k, 0, 0, TAU);
  x.fill();

  const hair = opts.hair || '#2a1a10';
  if (opts.beard) {
    const bg = x.createLinearGradient(0, 56 * k, 0, S);
    bg.addColorStop(0, 'rgba(0,0,0,0)');
    bg.addColorStop(0.25, hair);
    bg.addColorStop(1, hair);
    x.fillStyle = bg;
    x.beginPath();
    x.moveTo(14 * k, 56 * k);
    x.quadraticCurveTo(48 * k, 68 * k, 82 * k, 56 * k);
    x.lineTo(86 * k, S);
    x.lineTo(10 * k, S);
    x.closePath();
    x.fill();

    // Mustache
    x.fillStyle = hair;
    x.beginPath();
    x.ellipse(48 * k, 69 * k, 14 * k, 3.6 * k, 0, 0, TAU);
    x.fill();
  }

  // Realistic detailed eyes
  const drawEye = (cx: number) => {
    const cy = 43.5 * k;
    // Sclera
    x.fillStyle = '#f5f2eb';
    x.beginPath();
    x.ellipse(cx, cy, 7.8 * k, 4.6 * k, 0, 0, TAU);
    x.fill();

    // Iris
    const irisCol = opts.eye || '#47301c';
    const ig = x.createRadialGradient(cx, cy, 1 * k, cx, cy, 4.1 * k);
    ig.addColorStop(0, '#140c06');
    ig.addColorStop(0.45, irisCol);
    ig.addColorStop(1, '#1a120c');
    x.fillStyle = ig;
    x.beginPath();
    x.arc(cx, cy, 4.1 * k, 0, TAU);
    x.fill();

    // Pupil
    x.fillStyle = '#070709';
    x.beginPath();
    x.arc(cx, cy, 1.9 * k, 0, TAU);
    x.fill();

    // Specular catchlight
    x.fillStyle = 'rgba(255,255,255,0.88)';
    x.beginPath();
    x.arc(cx - 1.3 * k, cy - 1.3 * k, 1.1 * k, 0, TAU);
    x.fill();

    // Upper lash line & lid crease
    x.strokeStyle = 'rgba(20,10,8,0.85)';
    x.lineWidth = 1.9 * k;
    x.beginPath();
    x.ellipse(cx, cy, 8.1 * k, 4.7 * k, 0, Math.PI * 1.04, Math.PI * 1.96);
    x.stroke();

    x.strokeStyle = 'rgba(80,40,25,0.45)';
    x.lineWidth = 1 * k;
    x.beginPath();
    x.ellipse(cx, cy - 2.3 * k, 7.5 * k, 3.2 * k, 0, Math.PI * 1.1, Math.PI * 1.9);
    x.stroke();
  };
  drawEye(31.5 * k);
  drawEye(64.5 * k);

  // Expressive eyebrows
  x.strokeStyle = opts.brow || hair;
  x.lineWidth = 2.9 * k;
  x.lineCap = 'round';
  const mood = opts.mood || 'neutral';
  const by = mood === 'angry' ? [-2.5 * k, 2.5 * k] : mood === 'sad' ? [2.5 * k, -2.5 * k] : [0, 0];
  x.beginPath();
  x.moveTo(21 * k, 34.5 * k + by[0]);
  x.quadraticCurveTo(31 * k, 31.5 * k + (by[0] + by[1]) * 0.4, 41 * k, 34 * k + by[1]);
  x.stroke();
  x.beginPath();
  x.moveTo(55 * k, 34 * k + by[1]);
  x.quadraticCurveTo(65 * k, 31.5 * k + (by[0] + by[1]) * 0.4, 75 * k, 34.5 * k + by[0]);
  x.stroke();

  // Nose bridge highlight & nostrils shadow
  const noseG = x.createLinearGradient(46 * k, 43 * k, 50 * k, 61 * k);
  noseG.addColorStop(0, 'rgba(255,240,225,0.18)');
  noseG.addColorStop(1, 'rgba(95,45,30,0.22)');
  x.fillStyle = noseG;
  x.beginPath();
  x.ellipse(48 * k, 52 * k, 2.6 * k, 8 * k, 0, 0, TAU);
  x.fill();

  x.fillStyle = 'rgba(70,32,20,0.45)';
  x.beginPath();
  x.ellipse(44.8 * k, 60.5 * k, 1.8 * k, 1.1 * k, 0, 0, TAU);
  x.ellipse(51.2 * k, 60.5 * k, 1.8 * k, 1.1 * k, 0, 0, TAU);
  x.fill();

  // Lips & Mouth
  x.fillStyle = 'rgba(138, 64, 58, 0.72)';
  x.beginPath();
  x.ellipse(48 * k, 72.5 * k, 9 * k, 2.5 * k, 0, 0, TAU);
  x.fill();

  x.strokeStyle = 'rgba(72, 28, 25, 0.85)';
  x.lineWidth = 1.6 * k;
  x.beginPath();
  if (mood === 'smile') {
    x.moveTo(38 * k, 71.5 * k);
    x.quadraticCurveTo(48 * k, 77 * k, 58 * k, 71.5 * k);
  } else if (mood === 'sad' || mood === 'angry') {
    x.moveTo(39 * k, 74 * k);
    x.quadraticCurveTo(48 * k, 69 * k, 57 * k, 74 * k);
  } else {
    x.moveTo(38.5 * k, 72.5 * k);
    x.quadraticCurveTo(48 * k, 73.5 * k, 57.5 * k, 72.5 * k);
  }
  x.stroke();

  return c;
}

export function screamify(src: HTMLCanvasElement): HTMLCanvasElement {
  const S = FACE_RES;
  const c = mkCanvas(S, S);
  const x = c.getContext('2d')!;
  const k = S / 96;
  x.drawImage(src, 0, 0, S, S);

  // Strained dark brow furrows
  x.strokeStyle = 'rgba(25, 10, 8, 0.85)';
  x.lineWidth = 3.2 * k;
  x.lineCap = 'round';
  x.beginPath();
  x.moveTo(20 * k, 28 * k);
  x.lineTo(41 * k, 35 * k);
  x.stroke();
  x.beginPath();
  x.moveTo(55 * k, 35 * k);
  x.lineTo(76 * k, 28 * k);
  x.stroke();

  // Wide-open screaming mouth sculpted onto UV map
  const mx = 48 * k;
  const my = 73 * k;
  x.fillStyle = '#1d0306';
  x.beginPath();
  x.ellipse(mx, my, 11.5 * k, 14.5 * k, 0, 0, TAU);
  x.fill();

  // Upper teeth
  x.fillStyle = '#efe7d6';
  x.beginPath();
  x.ellipse(mx, my - 9.5 * k, 9 * k, 3.2 * k, 0, 0, TAU);
  x.fill();

  // Lower teeth & tongue
  x.fillStyle = '#8b1e2a';
  x.beginPath();
  x.ellipse(mx, my + 7.5 * k, 7.5 * k, 4.5 * k, 0, 0, TAU);
  x.fill();

  // Lip rim highlight
  x.strokeStyle = 'rgba(135, 55, 50, 0.7)';
  x.lineWidth = 1.8 * k;
  x.beginPath();
  x.ellipse(mx, my, 12.2 * k, 15 * k, 0, 0, TAU);
  x.stroke();

  // Dramatic crimson tension wash
  const vg = x.createRadialGradient(48 * k, 48 * k, 18 * k, 48 * k, 48 * k, 62 * k);
  vg.addColorStop(0, 'rgba(180, 10, 10, 0.08)');
  vg.addColorStop(1, 'rgba(160, 0, 0, 0.28)');
  x.fillStyle = vg;
  x.fillRect(0, 0, S, S);
  return c;
}

export function texFrom(c: HTMLCanvasElement, aniso = 8): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/**
 * Fits the user's face photo cleanly onto the 256x256 3D Head UV Template ("القالب"):
 * - Centers cropped face inside the facial oval
 * - Smoothly feathers edges into the detected skin tone so back/sides/neck blend seamlessly
 */
export function photoFaceCanvas(
  img: HTMLImageElement | HTMLCanvasElement,
  cr: { cx: number; cy: number; zoom: number },
  skin: string
): HTMLCanvasElement {
  const S = FACE_RES;
  const c = mkCanvas(S, S);
  const x = c.getContext('2d')!;
  x.fillStyle = skin;
  x.fillRect(0, 0, S, S);

  // Render photo into temp canvas masked by a smooth anatomical oval so edges feather organically
  const tmp = mkCanvas(S, S);
  const tx = tmp.getContext('2d')!;
  const base = Math.min(img.width, img.height) / cr.zoom;
  const sx = clamp(cr.cx - base / 2, -img.width, img.width);
  const sy = clamp(cr.cy - base / 2, -img.height, img.height);
  tx.drawImage(img, sx, sy, base, base, S * 0.08, S * 0.06, S * 0.84, S * 0.88);

  // Feathered oval mask -> removes background/hair corners so only the face wraps onto the 3D mold
  tx.globalCompositeOperation = 'destination-in';
  const mask = tx.createRadialGradient(S * 0.5, S * 0.49, S * 0.22, S * 0.5, S * 0.5, S * 0.43);
  mask.addColorStop(0, 'rgba(0,0,0,1)');
  mask.addColorStop(0.68, 'rgba(0,0,0,0.96)');
  mask.addColorStop(0.88, 'rgba(0,0,0,0.45)');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  tx.fillStyle = mask;
  tx.beginPath();
  tx.ellipse(S * 0.5, S * 0.5, S * 0.41, S * 0.46, 0, 0, TAU);
  tx.fill();

  x.drawImage(tmp, 0, 0);

  // Subtle rim shade at outermost edge so skull sides feel naturally shaded
  const col = new THREE.Color(skin);
  const crR = Math.round(col.r * 255);
  const crG = Math.round(col.g * 255);
  const crB = Math.round(col.b * 255);
  const edge = x.createRadialGradient(S * 0.5, S * 0.5, S * 0.32, S * 0.5, S * 0.5, S * 0.56);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, `rgba(${crR},${crG},${crB},0.92)`);
  x.fillStyle = edge;
  x.fillRect(0, 0, S, S);

  return c;
}

export function toTinyThumb(c: HTMLCanvasElement): string {
  const small = mkCanvas(64, 64);
  const ctx = small.getContext('2d')!;
  ctx.drawImage(c, 0, 0, 64, 64);
  return small.toDataURL('image/jpeg', 0.76);
}

export function canvasFromDataUrl(url: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = mkCanvas(FACE_RES, FACE_RES);
      c.getContext('2d')!.drawImage(img, 0, 0, FACE_RES, FACE_RES);
      resolve(c);
    };
    img.onerror = reject;
    img.src = url;
  });
}

export function avgColor(c: HTMLCanvasElement, x0: number, y0: number, w: number, h: number): [number, number, number] {
  const sx = clamp(Math.round((x0 / 96) * c.width), 0, Math.max(0, c.width - 1));
  const sy = clamp(Math.round((y0 / 96) * c.height), 0, Math.max(0, c.height - 1));
  const sw = clamp(Math.round((w / 96) * c.width), 1, c.width - sx);
  const sh = clamp(Math.round((h / 96) * c.height), 1, c.height - sy);
  const d = c.getContext('2d')!.getImageData(sx, sy, sw, sh).data;
  let r = 0,
    g = 0,
    b = 0,
    n = 0;
  for (let i = 0; i < d.length; i += 4) {
    r += d[i];
    g += d[i + 1];
    b += d[i + 2];
    n++;
  }
  return n ? [r / n, g / n, b / n] : [217, 166, 121];
}

export const rgbHex = (a: [number, number, number]) =>
  '#' + a.map((v) => ('0' + Math.round(clamp(v, 0, 255)).toString(16)).slice(-2)).join('');

/* ============ Sculpted 3D Anatomical Head Template (Shared Geometry) ============ */
let _sculptedHeadGeo: THREE.BufferGeometry | null = null;

function getSculptedHeadGeo(): THREE.BufferGeometry {
  if (_sculptedHeadGeo) return _sculptedHeadGeo;

  const geo = new THREE.SphereGeometry(1, 36, 28);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);

    // Base human skull proportions (width, height, depth)
    let x = nx * 0.165;
    let y = ny * 0.215;
    let z = nz * 0.19;

    // Narrow jaw & chin taper below cheeks
    if (ny < -0.05) {
      const jawT = clamp((-ny - 0.05) / 0.95, 0, 1);
      x *= 1 - jawT * 0.34;
      if (nz > 0) {
        z += Math.pow(jawT, 0.9) * nz * 0.025; // Chin prominence
      }
      if (ny < -0.65 && nz < 0) {
        z *= 0.85; // Nape / base of skull tuck
      }
    }

    // Cranium widens slightly at temples/back
    if (ny > 0.15) {
      x *= 1 + Math.sin(clamp((ny - 0.15) / 0.85, 0, 1) * Math.PI) * 0.07;
    }

    // Sculpt facial anatomy on the front face (nz > 0)
    if (nz > 0.08) {
      // Cheekbone volume
      const cheek = Math.exp(-((Math.abs(nx) - 0.44) ** 2) / 0.07 - ((ny + 0.08) ** 2) / 0.06);
      z += cheek * 0.018;
      x += Math.sign(nx) * cheek * 0.008;

      // Subtle brow ridge
      const brow = Math.exp(-((nx * 1.1) ** 2) / 0.35 - ((ny - 0.24) ** 2) / 0.018);
      z += brow * 0.018;

      // Gentle orbital eye-socket recesses
      const eyeL = Math.exp(-((nx + 0.32) ** 2) / 0.032 - ((ny - 0.1) ** 2) / 0.018);
      const eyeR = Math.exp(-((nx - 0.32) ** 2) / 0.032 - ((ny - 0.1) ** 2) / 0.018);
      z -= (eyeL + eyeR) * 0.016;

      // Sculpted nose bridge & tip
      const noseBridge = Math.exp(-(nx ** 2) / 0.014 - ((ny + 0.06) ** 2) / 0.045);
      const noseTip = Math.exp(-(nx ** 2) / 0.012 - ((ny + 0.2) ** 2) / 0.012);
      z += noseBridge * 0.036 + noseTip * 0.028;

      // Sculpted mouth/lips fullness
      const lips = Math.exp(-(nx ** 2) / 0.045 - ((ny + 0.42) ** 2) / 0.012);
      z += lips * 0.016;
    }

    pos.setXYZ(i, x, y, z);

    // Custom frontal UV projection so the 256x256 face canvas wraps cleanly onto the 3D mold
    if (nz > -0.05) {
      const blend = clamp((nz + 0.05) / 0.35, 0, 1);
      const uFront = clamp(0.5 + (nx / 0.92) * 0.43, 0.04, 0.96);
      const vFront = clamp(0.52 + (ny / 0.94) * 0.45, 0.04, 0.96);
      // Feather side transition into pure matched skin margin (u = 0.03, v = 0.5)
      uv.setXY(i, lerp(0.03, uFront, blend), lerp(0.5, vFront, blend));
    } else {
      uv.setXY(i, 0.03, 0.5);
    }
  }

  geo.computeVertexNormals();
  _sculptedHeadGeo = geo;
  return geo;
}

/* ============ AAA Sculpted Weapons & Equipment ============ */
export function makeSword(col: number, len = 1.12, glow?: number) {
  const g = new THREE.Group();
  const bladeMat = new THREE.MeshPhysicalMaterial({
    color: C(col),
    roughness: 0.18,
    metalness: 0.92,
    clearcoat: 0.35,
    emissive: glow ? C(glow) : C(0),
    emissiveIntensity: glow ? 0.7 : 0,
  });

  // Fluted tapered steel blade
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.048, 0);
  bladeShape.lineTo(0.048, 0);
  bladeShape.lineTo(0.032, len * 0.82);
  bladeShape.lineTo(0, len);
  bladeShape.lineTo(-0.032, len * 0.82);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  bladeGeo.translate(0, 0.24, -0.008);
  const blade = new THREE.Mesh(bladeGeo, bladeMat);
  blade.castShadow = true;
  g.add(blade);

  // Fuller groove strip
  const fuller = box(0.018, len * 0.68, 0.034, metalMat(0x6e7580), 0, 0.26 + len * 0.36, 0);
  g.add(fuller);

  // Curved brass/gold crossguard
  const guardCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.2, 0.25, 0),
    new THREE.Vector3(-0.08, 0.22, 0),
    new THREE.Vector3(0.08, 0.22, 0),
    new THREE.Vector3(0.2, 0.25, 0),
  ]);
  const guard = new THREE.Mesh(
    new THREE.TubeGeometry(guardCurve, 12, 0.028, 8, false),
    metalMat(0xd4ac4e)
  );
  guard.castShadow = true;
  g.add(guard);

  // Leather-wrapped grip + brass pommel
  g.add(cyl(0.026, 0.03, 0.24, 10, leatherMat(0x3a2012), 0, 0.1, 0));
  const pommel = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.052, 1),
    metalMat(0xd4ac4e)
  );
  pommel.position.y = -0.04;
  pommel.castShadow = true;
  g.add(pommel);
  return g;
}

export function makeStaff(orbCol: number) {
  const g = new THREE.Group();
  const wood = leatherMat(0x3b2617, { roughness: 0.72 });
  // Organic gnarled staff shaft
  const shaftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.35, 0),
    new THREE.Vector3(0.02, 0.35, 0.01),
    new THREE.Vector3(-0.02, 1.05, -0.01),
    new THREE.Vector3(0.015, 1.65, 0.015),
    new THREE.Vector3(0, 1.88, 0),
  ]);
  const shaft = new THREE.Mesh(new THREE.TubeGeometry(shaftCurve, 18, 0.036, 10, false), wood);
  shaft.castShadow = true;
  g.add(shaft);

  // Golden filigree cradle & glowing crystal orb
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 8, 20), metalMat(0xcfa54a));
  ring.position.y = 1.9;
  ring.rotation.x = Math.PI / 2;
  g.add(ring);

  const ring2 = ring.clone();
  ring2.rotation.x = 0.45;
  ring2.rotation.z = 0.6;
  ring2.scale.setScalar(1.18);
  g.add(ring2);

  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.135, 18, 14),
    new THREE.MeshPhysicalMaterial({
      color: C(orbCol),
      emissive: C(orbCol),
      emissiveIntensity: 1.9,
      roughness: 0.1,
      metalness: 0.1,
      clearcoat: 1,
    })
  );
  orb.position.y = 1.96;
  g.add(orb);
  g.userData.orb = orb;
  return g;
}

export function makeSpear() {
  const g = new THREE.Group();
  g.add(cyl(0.03, 0.034, 2.55, 10, leatherMat(0x5d4124, { roughness: 0.75 }), 0, 0.9, 0));
  g.add(cyl(0.042, 0.042, 0.12, 10, metalMat(0xb88b3a), 0, 2.15, 0));
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.42, 6), metalMat(0xd4dae2));
  tip.position.y = 2.38;
  tip.scale.set(1, 1, 0.55);
  tip.castShadow = true;
  g.add(tip);
  return g;
}

export function makeTorch() {
  const g = new THREE.Group();
  g.add(cyl(0.036, 0.046, 0.88, 10, leatherMat(0x4a3220), 0, 0.35, 0));
  g.add(cyl(0.07, 0.05, 0.14, 10, metalMat(0x3a3a3e), 0, 0.78, 0));
  const f = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 0.34, 10),
    new THREE.MeshBasicMaterial({ color: C(0xff9a2a) })
  );
  f.position.y = 0.96;
  g.add(f);
  const L = new THREE.PointLight(C(0xff8a2a), 1.8, 24, 1.5);
  L.position.y = 1.1;
  g.add(L);
  g.userData.f = f;
  g.userData.L = L;
  return g;
}

export function makeHammer() {
  const g = new THREE.Group();
  const wood = leatherMat(0x4a2f1d, { roughness: 0.72 });
  const iron = metalMat(0x7b8394, { roughness: 0.34 });
  const gold = metalMat(0xcfa54a, { roughness: 0.25 });

  // Heavy wrapped shaft
  g.add(cyl(0.032, 0.038, 1.38, 12, wood, 0, 0.45, 0));
  g.add(sph(0.058, gold, 0, -0.22, 0, 10, 8));
  for (let i = 0; i < 4; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.011, 6, 14), gold);
    r.rotation.x = Math.PI / 2;
    r.position.y = -0.08 + i * 0.075;
    g.add(r);
  }
  // Massive warhammer head
  g.add(box(0.24, 0.26, 0.52, iron, 0, 1.15, 0));
  for (const k of [-1, 1]) {
    g.add(box(0.27, 0.29, 0.06, gold, 0, 1.15, k * 0.27));
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.19, 6), iron);
    spike.rotation.x = (k * Math.PI) / 2;
    spike.position.set(0, 1.15, k * 0.38);
    spike.castShadow = true;
    g.add(spike);
  }
  const topSpike = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.18, 6), iron);
  topSpike.position.set(0, 1.36, 0);
  topSpike.castShadow = true;
  g.add(topSpike);
  return g;
}

export function makeBow() {
  const g = new THREE.Group();
  const wood = leatherMat(0x6b4322, { roughness: 0.58 });
  const gold = metalMat(0xd4ac4e);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.68, -0.14),
    new THREE.Vector3(0, -0.34, 0.14),
    new THREE.Vector3(0, 0, 0.2),
    new THREE.Vector3(0, 0.34, 0.14),
    new THREE.Vector3(0, 0.68, -0.14),
  ]);
  const limbs = new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.026, 8, false), wood);
  limbs.castShadow = true;
  g.add(limbs);
  g.add(cyl(0.03, 0.03, 0.22, 10, gold, 0, 0, 0.19));
  // Bowstring
  const str = cyl(0.006, 0.006, 1.36, 6, mat(0xeae6d8, { roughness: 0.9 }), 0, 0, -0.14);
  g.add(str);
  // Nocked arrow
  const arrow = cyl(0.011, 0.011, 0.85, 6, leatherMat(0x7c5330), 0, 0, 0.26);
  arrow.rotation.x = Math.PI / 2;
  g.add(arrow);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.09, 6), metalMat(0xdce2ec));
  tip.rotation.x = Math.PI / 2;
  tip.position.set(0, 0, 0.72);
  g.add(tip);
  return g;
}

export function makeSpellbook() {
  const g = new THREE.Group();
  const cover = leatherMat(0x28184a, { roughness: 0.55 });
  const gold = metalMat(0xe8c46a);
  const page = mat(0xf6ecd2, { roughness: 0.85 });
  const glow = new THREE.MeshBasicMaterial({ color: C(0x7ef2ff), transparent: true, opacity: 0.85 });

  // Open angled covers + parchment pages
  const leftCov = box(0.24, 0.025, 0.34, cover, -0.11, 0, 0);
  leftCov.rotation.z = 0.26;
  const rightCov = box(0.24, 0.025, 0.34, cover, 0.11, 0, 0);
  rightCov.rotation.z = -0.26;
  g.add(leftCov, rightCov);

  const leftPg = box(0.21, 0.032, 0.3, page, -0.1, 0.025, 0);
  leftPg.rotation.z = 0.26;
  const rightPg = box(0.21, 0.032, 0.3, page, 0.1, 0.025, 0);
  rightPg.rotation.z = -0.26;
  g.add(leftPg, rightPg);

  // Spine + floating rune above pages
  g.add(box(0.045, 0.04, 0.35, gold, 0, -0.015, 0));
  const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), glow);
  rune.position.set(0, 0.14, 0);
  g.add(rune);
  return g;
}

export function makeBoneStaff(orbCol = 0x3dffa0) {
  const g = new THREE.Group();
  const bone = mat(0xd8cfb4, { roughness: 0.65 });
  g.add(cyl(0.028, 0.034, 1.85, 10, bone, 0, 0.65, 0));
  g.add(sph(0.085, bone, 0, 1.62, 0, 10, 8));
  for (const s of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.22, 6), bone);
    horn.position.set(s * 0.09, 1.72, 0);
    horn.rotation.z = -s * 0.55;
    g.add(horn);
  }
  const orb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.11, 0),
    new THREE.MeshBasicMaterial({ color: C(orbCol) })
  );
  orb.position.set(0, 1.82, 0);
  g.add(orb);
  return g;
}

/* ============ Human Options & Articulated AAA Rig ============ */
export interface HumanOptions {
  skin?: number | string;
  cloth?: number | string;
  pants?: number | string;
  armor?: number | string;
  metal?: boolean;
  hair?: number | string;
  hairStyle?: string;
  capC?: number | string;
  hoodC?: number | string;
  hat?: 'witch' | 'helm' | 'horned' | 'headband' | 'crown';
  beard?: boolean;
  face?: HTMLCanvasElement;
  weapon?: 'sword' | 'dual_sword' | 'hammer' | 'bow' | 'katana' | 'staff' | 'bone_staff' | 'spear' | 'torch';
  swordC?: number;
  swordL?: number;
  orb?: number;
  shield?: number;
  shieldScale?: number;
  spellbook?: boolean;
  quiver?: boolean;
  scabbard?: boolean;
  boneSpikes?: boolean;
  cape?: number;
  robe?: number;
  pack?: boolean;
  scale?: number;
}

export interface HumanRig {
  mS: THREE.MeshStandardMaterial;
  mC: THREE.MeshStandardMaterial;
  mA: THREE.MeshStandardMaterial;
  mHair: THREE.MeshStandardMaterial;
  legL: THREE.Group;
  legR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  hip: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  armR: THREE.Group;
  armL: THREE.Group;
  forearmR: THREE.Group;
  forearmL: THREE.Group;
  weapon: THREE.Group;
  wobj?: THREE.Group;
  wobjL?: THREE.Group;
  orbiters?: THREE.Mesh[];
  cape?: THREE.Group;
  robe?: THREE.Mesh;
  pack?: THREE.Group;
  faceTex: THREE.CanvasTexture;
  faceMat: THREE.MeshStandardMaterial;
  heavyPack?: boolean;
  busy?: boolean;
}

export function buildHuman(o: HumanOptions): { g: THREE.Group; P: HumanRig } {
  const g = new THREE.Group();
  const skinVal = o.skin ?? 0xd9a679;
  const hairVal = o.hair ?? 0x2a1a10;
  const mS = new THREE.MeshPhysicalMaterial({
    color: C(skinVal),
    roughness: 0.62,
    metalness: 0.0,
    sheen: 0.25,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color(0xffd2b8),
  });
  const mC = clothMat(o.cloth ?? 0x7a5a3a);
  const mP = clothMat(o.pants ?? 0x3a2d22, { roughness: 0.88 });
  const mBoot = leatherMat(0x281b12);
  const mA = o.metal
    ? metalMat(o.armor ?? 0x9aa0a8)
    : leatherMat(o.armor ?? o.cloth ?? 0x6a5038);
  const mHair = clothMat(hairVal, { roughness: 0.78, sheen: 0.35 });

  // Articulated Legs (Thigh + Knee + Calf + Cuffed Leather Boot)
  const legL = new THREE.Group();
  const legR = new THREE.Group();
  const kneeL = new THREE.Group();
  const kneeR = new THREE.Group();

  (
    [
      [legL, kneeL, -0.145],
      [legR, kneeR, 0.145],
    ] as [THREE.Group, THREE.Group, number][]
  ).forEach(([leg, knee, sx]) => {
    leg.position.set(sx, 0.96, 0);
    // Thigh
    const thigh = cyl(0.115, 0.088, 0.44, 14, mP, 0, -0.22, 0);
    leg.add(thigh);
    // Knee joint
    knee.position.set(0, -0.46, 0);
    knee.add(sph(0.084, o.metal ? mA : mP, 0, 0, 0, 12, 10));
    // Calf / Lower leg
    knee.add(cyl(0.085, 0.068, 0.34, 14, mP, 0, -0.17, 0));
    // Cuffed leather medieval boot
    knee.add(cyl(0.082, 0.072, 0.16, 14, mBoot, 0, -0.35, 0));
    knee.add(capsule(0.068, 0.12, mBoot, 0, -0.44, 0.045, 5, 12).rotateX(Math.PI / 2));
    // Boot sole
    knee.add(cyl(0.074, 0.076, 0.04, 12, leatherMat(0x160e09), 0, -0.48, 0.03));
    leg.add(knee);
    g.add(leg);
  });

  // Hip & Pelvis
  const hip = new THREE.Group();
  hip.position.y = 0.96;
  g.add(hip);
  hip.add(cyl(0.195, 0.205, 0.2, 16, mP, 0, 0.03, 0));

  // Torso (Anatomical Tapered Chest + Shoulders + Tunic Skirt + Belt + Armor)
  const torso = new THREE.Group();
  hip.add(torso);

  // Tunic lower flap
  torso.add(cyl(0.205, 0.25, 0.24, 16, mC, 0, 0.04, 0));
  // Waist to Chest sculpted taper
  torso.add(cyl(0.245, 0.185, 0.42, 16, mC, 0, 0.34, 0));
  // Chest ribcage depth
  const chestMass = sph(0.215, mC, 0, 0.44, 0.015, 16, 12);
  chestMass.scale.set(1.16, 0.96, 0.72);
  torso.add(chestMass);

  // Collar / Scarf trim
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.13, 0.036, 8, 16),
    leatherMat(o.metal ? 0x6a4a2a : 0x563e26)
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.59, 0.01);
  torso.add(collar);

  // Belt & brass buckle
  torso.add(cyl(0.208, 0.21, 0.085, 16, leatherMat(0x3a2210), 0, 0.12, 0));
  torso.add(box(0.09, 0.085, 0.04, metalMat(0xd4ac4e), 0, 0.12, 0.205));

  // Armored breastplate & pauldrons when o.armor or o.metal is specified
  if (o.armor !== undefined || o.metal) {
    const plate = cyl(0.258, 0.198, 0.38, 16, mA, 0, 0.39, 0);
    plate.scale.set(1.02, 1, 0.78);
    torso.add(plate);
    const chestCrest = sph(0.18, mA, 0, 0.44, 0.055, 14, 10);
    chestCrest.scale.set(1.18, 0.78, 0.58);
    torso.add(chestCrest);
    // Brass armor trim
    torso.add(box(0.26, 0.03, 0.04, metalMat(0xc9a24a), 0, 0.52, 0.17));
  }

  // Sculpted Neck
  torso.add(cyl(0.072, 0.088, 0.16, 14, mS, 0, 0.64, 0));

  // Sculpted 3D Head ("القالب") + Fitted Face Texture
  const head = new THREE.Group();
  head.position.set(0, 0.85, 0.01);
  torso.add(head);

  const skinStr = typeof skinVal === 'string' ? skinVal : hexStr(skinVal);
  const hairStr = typeof hairVal === 'string' ? hairVal : hexStr(hairVal);
  const faceC = o.face || faceCanvas(skinStr, { hair: hairStr, beard: o.beard });
  const faceTex = texFrom(faceC);
  const faceMat = new THREE.MeshPhysicalMaterial({
    map: faceTex,
    roughness: 0.58,
    metalness: 0,
    sheen: 0.22,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color(0xffd2b8),
    bumpMap: makeGrainTexture('skin'),
    bumpScale: 0.004,
  });

  const headMesh = new THREE.Mesh(getSculptedHeadGeo(), faceMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  head.add(headMesh);

  // Sculpted Ears
  for (const sx of [-1, 1]) {
    const ear = sph(0.036, mS, sx * 0.165, -0.01, -0.01, 10, 8);
    ear.scale.set(0.45, 1.35, 0.75);
    ear.rotation.y = sx * 0.25;
    head.add(ear);
  }

  // Sculpted Hair / Hat / Hood / Knight Helm
  const hs = o.hairStyle || 'short';
  if ((hs === 'short' || hs === 'long') && o.hat !== 'helm') {
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.184, 20, 14, 0, TAU, 0, Math.PI * 0.62),
      mHair
    );
    hairCap.scale.set(0.95, 1.15, 1.08);
    hairCap.position.set(0, 0.03, -0.018);
    hairCap.rotation.x = -0.24;
    hairCap.castShadow = true;
    head.add(hairCap);

    // Sculpted bangs & side locks
    for (let i = -2; i <= 2; i++) {
      const lock = capsule(0.032, 0.09, mHair, i * 0.048, 0.135, 0.125 - Math.abs(i) * 0.02, 5, 8);
      lock.rotation.x = 0.55;
      lock.rotation.z = -i * 0.14;
      head.add(lock);
    }
    if (hs === 'long') {
      // Flowing back hair + side tresses
      const backMane = cyl(0.175, 0.21, 0.44, 14, mHair, 0, -0.14, -0.14);
      backMane.scale.set(1.05, 1, 0.42);
      backMane.rotation.x = 0.14;
      head.add(backMane);
      for (const sx of [-1, 1]) {
        const side = capsule(0.042, 0.34, mHair, sx * 0.155, -0.11, -0.03, 5, 10);
        side.rotation.z = sx * 0.08;
        head.add(side);
      }
    }
  }

  if (hs === 'cap') {
    const capM = clothMat(o.capC ?? 0x6a4a2a);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.195, 18, 12, 0, TAU, 0, Math.PI * 0.54),
      capM
    );
    dome.scale.set(0.98, 1.08, 1.08);
    dome.position.set(0, 0.04, -0.01);
    dome.rotation.x = -0.18;
    dome.castShadow = true;
    head.add(dome);
    const visor = cyl(0.18, 0.22, 0.03, 14, leatherMat(0x3a2410), 0, 0.045, 0.09);
    visor.scale.set(0.95, 1, 0.72);
    visor.rotation.x = 0.18;
    head.add(visor);
  }

  if (hs === 'hood') {
    const hm = clothMat(o.hoodC ?? o.cloth ?? 0x4a3a2a, { side: THREE.DoubleSide });
    const cowl = new THREE.Mesh(
      new THREE.SphereGeometry(0.225, 20, 14, 0, TAU, 0, Math.PI * 0.74),
      hm
    );
    cowl.scale.set(1.02, 1.12, 1.15);
    cowl.position.set(0, 0.02, -0.035);
    cowl.rotation.x = -0.35;
    cowl.castShadow = true;
    head.add(cowl);
    // Neck drape
    const neckDrape = cyl(0.19, 0.25, 0.16, 16, hm, 0, -0.2, -0.02);
    head.add(neckDrape);
  }

  if (o.hat === 'witch') {
    const hm = clothMat(0x271538);
    const brim = cyl(0.42, 0.44, 0.035, 24, hm, 0, 0.125, -0.01);
    brim.rotation.x = -0.08;
    head.add(brim);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.58, 16), hm);
    crown.position.set(0, 0.39, -0.05);
    crown.rotation.x = -0.22;
    crown.castShadow = true;
    head.add(crown);
    head.add(cyl(0.205, 0.21, 0.06, 18, metalMat(0xd4ac4e), 0, 0.16, -0.015));
  }

  if (o.hat === 'helm' || o.hat === 'horned') {
    const hm = metalMat(o.hat === 'horned' ? 0x7b8394 : 0xa5acb5);
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.205, 20, 14, 0, TAU, 0, Math.PI * 0.62),
      hm
    );
    helm.scale.set(0.96, 1.12, 1.1);
    helm.position.set(0, 0.035, -0.01);
    helm.rotation.x = -0.15;
    helm.castShadow = true;
    head.add(helm);
    head.add(box(0.035, 0.19, 0.03, hm, 0, 0.04, 0.2));
    head.add(cyl(0.19, 0.22, 0.2, 14, hm, 0, -0.06, -0.05).rotateX(0.12));
    head.add(capsule(0.035, 0.22, clothMat(0x8a1e1e), 0, 0.25, -0.02, 5, 10).rotateX(Math.PI / 2 - 0.15));
    if (o.hat === 'horned') {
      const boneM = mat(0xe9dfc6, { roughness: 0.55 });
      const goldM = metalMat(0xd4ac4e);
      for (const sx of [-1, 1]) {
        head.add(sph(0.05, goldM, sx * 0.19, 0.08, 0, 8, 6));
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.26, 8), boneM);
        horn.position.set(sx * 0.28, 0.18, 0);
        horn.rotation.z = -sx * 0.65;
        horn.castShadow = true;
        head.add(horn);
      }
    }
  }

  if (o.hat === 'headband') {
    const bandM = clothMat(0xc8372d);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.178, 0.022, 8, 24), bandM);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.08, -0.005);
    head.add(band);
    for (const sx of [-1, 1]) {
      const ribbon = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.3, 6), bandM);
      ribbon.position.set(sx * 0.04, -0.04, -0.2);
      ribbon.rotation.x = Math.PI - 0.45 + sx * 0.15;
      head.add(ribbon);
    }
  }

  if (o.hat === 'crown') {
    const goldM = metalMat(0xf5c84c);
    const velvetM = clothMat(0x8e1922);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.175, 0.085, 16, 1, true), goldM);
    ring.position.set(0, 0.155, -0.005);
    head.add(ring);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 10, 0, TAU, 0, Math.PI * 0.5), velvetM);
    cap.position.set(0, 0.155, -0.005);
    head.add(cap);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.12, 6), goldM);
      spike.position.set(Math.cos(a) * 0.172, 0.23, Math.sin(a) * 0.172 - 0.005);
      head.add(spike);
      const gemCol = i % 2 === 0 ? 0xef4444 : 0x38bdf8;
      const gem = sph(0.019, new THREE.MeshBasicMaterial({ color: C(gemCol) }), Math.cos(a) * 0.184, 0.165, Math.sin(a) * 0.184 - 0.005, 8, 6);
      head.add(gem);
    }
  }

  // Sculpted Beard mesh if bearded (adds 3D chin silhouette on top of texture)
  if (o.beard) {
    const beardGeo = new THREE.SphereGeometry(0.145, 14, 10, 0, Math.PI, Math.PI * 0.45, Math.PI * 0.55);
    const beardMesh = new THREE.Mesh(beardGeo, mHair);
    beardMesh.scale.set(0.95, 1.15, 0.92);
    beardMesh.position.set(0, -0.06, 0.032);
    beardMesh.rotation.y = Math.PI;
    beardMesh.castShadow = true;
    head.add(beardMesh);
  }

  // Articulated 2-Segment Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Hand)
  const armR = new THREE.Group();
  const armL = new THREE.Group();
  const forearmR = new THREE.Group();
  const forearmL = new THREE.Group();

  (
    [
      [armR, forearmR, 0.305, 1],
      [armL, forearmL, -0.305, -1],
    ] as [THREE.Group, THREE.Group, number, number][]
  ).forEach(([a, fa, sx, side]) => {
    a.position.set(sx, 0.51, 0);
    // Shoulder deltoid / Pauldron
    const shoulder = sph(o.metal ? 0.125 : 0.095, o.metal ? mA : mC, 0, 0, 0, 14, 10);
    shoulder.scale.set(1.05, 0.95, 1.02);
    a.add(shoulder);
    if (o.metal) {
      const pauldron = new THREE.Mesh(
        new THREE.SphereGeometry(0.135, 14, 10, 0, TAU, 0, Math.PI * 0.5),
        mA
      );
      pauldron.rotation.z = -side * 0.4;
      pauldron.position.set(side * 0.015, 0.02, 0);
      a.add(pauldron);
    }

    // Upper arm sleeve
    a.add(cyl(0.076, 0.066, 0.32, 12, mC, 0, -0.17, 0));

    // Elbow & Forearm
    fa.position.set(0, -0.34, 0);
    fa.add(sph(0.064, mC, 0, 0, 0, 10, 8));
    const bracerMat = o.metal ? mA : leatherMat(0x4b331e);
    fa.add(cyl(0.066, 0.052, 0.28, 12, bracerMat, 0, -0.15, 0));
    // Sculpted Hand + Thumb
    const hand = sph(0.052, mS, 0, -0.32, 0.01, 10, 8);
    hand.scale.set(0.85, 1.15, 0.72);
    fa.add(hand);
    const thumb = capsule(0.018, 0.04, mS, -side * 0.036, -0.31, 0.035, 4, 6);
    thumb.rotation.x = 0.4;
    fa.add(thumb);

    a.add(fa);
    torso.add(a);
  });

  const weapon = new THREE.Group();
  weapon.position.set(0, -0.33, 0.02);
  forearmR.add(weapon);

  const P: HumanRig = {
    mS,
    mC,
    mA,
    mHair,
    legL,
    legR,
    kneeL,
    kneeR,
    hip,
    torso,
    head,
    armR,
    armL,
    forearmR,
    forearmL,
    weapon,
    faceTex,
    faceMat,
    heavyPack: !!o.pack,
  };

  if (o.weapon === 'sword') {
    const s = makeSword(o.swordC ?? 0xd8dee6, o.swordL ?? 1.12);
    weapon.add(s);
    weapon.rotation.x = Math.PI * 0.52;
    P.wobj = s;
  } else if (o.weapon === 'dual_sword') {
    const sR = makeSword(o.swordC ?? 0xe8eef8, o.swordL ?? 1.08, 0x6fe3ff);
    weapon.add(sR);
    weapon.rotation.x = Math.PI * 0.52;
    P.wobj = sR;

    const wL = new THREE.Group();
    wL.position.set(0, -0.33, 0.02);
    wL.rotation.x = Math.PI * 0.52;
    const sL = makeSword(o.swordC ?? 0xe8eef8, o.swordL ?? 1.04, 0x6fe3ff);
    wL.add(sL);
    forearmL.add(wL);
    P.wobjL = sL;
  } else if (o.weapon === 'katana') {
    const s = makeSword(o.swordC ?? 0xf2f6ff, o.swordL ?? 1.24, 0xfbbf24);
    weapon.add(s);
    weapon.rotation.x = Math.PI * 0.5;
    P.wobj = s;
  } else if (o.weapon === 'hammer') {
    const h = makeHammer();
    weapon.add(h);
    weapon.rotation.x = Math.PI * 0.48;
    P.wobj = h;
  } else if (o.weapon === 'bow') {
    // Bow held in left forearm, small shortsword in right hand!
    const b = makeBow();
    b.position.set(-0.04, -0.28, 0.06);
    b.rotation.z = 0.2;
    forearmL.add(b);
    P.wobjL = b;

    const smallSw = makeSword(0xd8dee6, 0.62);
    weapon.add(smallSw);
    weapon.rotation.x = Math.PI * 0.52;
    P.wobj = smallSw;
  } else if (o.weapon === 'staff') {
    const s = makeStaff(o.orb ?? 0xb04aff);
    weapon.add(s);
    weapon.rotation.x = Math.PI * 0.45;
    weapon.position.set(0, -0.34, 0.04);
    P.wobj = s;
  } else if (o.weapon === 'bone_staff') {
    const s = makeBoneStaff(o.orb ?? 0x3dffa0);
    weapon.add(s);
    weapon.rotation.x = Math.PI * 0.45;
    weapon.position.set(0, -0.34, 0.04);
    P.wobj = s;
  } else if (o.weapon === 'spear') {
    const s = makeSpear();
    weapon.add(s);
    weapon.rotation.x = Math.PI * 0.42;
    P.wobj = s;
  } else if (o.weapon === 'torch') {
    const s = makeTorch();
    weapon.add(s);
    weapon.rotation.x = 0.6;
    P.wobj = s;
  }

  if (o.spellbook) {
    const bk = makeSpellbook();
    bk.position.set(0, -0.28, 0.14);
    bk.rotation.x = -0.35;
    forearmL.add(bk);
    // Orbiting elemental crystals
    const orbCols = [0xff5a14, 0x2f9bff, 0xc79a63, 0x9dffe0];
    P.orbiters = orbCols.map((col, idx) => {
      const cry = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.065, 0),
        new THREE.MeshBasicMaterial({ color: C(col) })
      );
      const a = (idx * Math.PI) / 2;
      cry.position.set(Math.sin(a) * 0.62, 0.52, Math.cos(a) * 0.62);
      torso.add(cry);
      return cry;
    });
  }

  if (o.boneSpikes) {
    const boneM = mat(0xd8cfb4, { roughness: 0.6 });
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.22 - i * 0.04, 6), boneM);
        sp.position.set(sx * (0.28 + i * 0.05), 0.58 - i * 0.04, 0);
        sp.rotation.z = -sx * (0.45 + i * 0.28);
        torso.add(sp);
      }
    }
    const greenM = new THREE.MeshBasicMaterial({ color: C(0x3dffa0) });
    P.orbiters = [0, 1, 2].map((idx) => {
      const sk = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 1), greenM);
      const a = (idx * TAU) / 3;
      sk.position.set(Math.sin(a) * 0.66, 0.45, Math.cos(a) * 0.66);
      torso.add(sk);
      return sk;
    });
  }

  if (o.quiver) {
    const qv = new THREE.Group();
    qv.position.set(0.12, 0.38, -0.24);
    qv.rotation.z = -0.45;
    qv.add(cyl(0.075, 0.06, 0.52, 10, leatherMat(0x4a2f1a)));
    for (let i = -1; i <= 1; i++) {
      qv.add(cyl(0.01, 0.01, 0.22, 6, leatherMat(0x7c5330), i * 0.032, 0.34, 0));
      qv.add(box(0.042, 0.08, 0.008, clothMat(0x2f6b3a), i * 0.032, 0.42, 0));
    }
    torso.add(qv);
  }

  if (o.scabbard) {
    const scb = new THREE.Group();
    scb.position.set(-0.23, 0.05, 0.04);
    scb.rotation.set(1.9, 0, -0.14);
    scb.add(box(0.046, 0.05, 0.88, leatherMat(0x221610), 0, 0, 0.42));
    scb.add(box(0.056, 0.06, 0.07, metalMat(0xe08a2e), 0, 0, 0.05));
    hip.add(scb);
  }

  if (o.shield) {
    const sc = o.shieldScale ?? 1;
    const s = new THREE.Group();
    const d = cyl(0.42 * sc, 0.42 * sc, 0.06, 20, metalMat(o.shield, { roughness: 0.4 }), 0, 0, 0);
    d.rotation.x = Math.PI / 2;
    s.add(d);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.41 * sc, 0.028 * sc, 8, 22), metalMat(0xc9a24a));
    s.add(rim);
    s.add(sph(0.1 * sc, metalMat(0xe8c46a), 0, 0, 0.04, 12, 8));
    s.position.set(-0.08, -0.18, 0.08);
    s.rotation.y = -Math.PI / 2;
    forearmL.add(s);
  }

  if (o.cape) {
    const cp = new THREE.Group();
    cp.position.set(0, 0.56, -0.17);
    const capeGeo = new THREE.CylinderGeometry(0.24, 0.42, 1.18, 12, 4, true, Math.PI * 0.72, Math.PI * 0.56);
    const capeMesh = new THREE.Mesh(
      capeGeo,
      clothMat(o.cape, { side: THREE.DoubleSide, roughness: 0.85 })
    );
    capeMesh.position.set(0, -0.58, 0.06);
    capeMesh.castShadow = true;
    cp.add(capeMesh);
    torso.add(cp);
    P.cape = cp;
  }

  if (o.robe) {
    const rm = clothMat(o.robe, { side: THREE.DoubleSide });
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.48, 0.98, 18, 1, true), rm);
    r.position.y = 0.54;
    r.castShadow = true;
    g.add(r);
    P.robe = r;
  }

  if (o.pack) {
    const pk = new THREE.Group();
    const packCanvas = clothMat(0x5f4328, { roughness: 0.9 });
    const leather = leatherMat(0x3a2412);
    // Main canvas pack body
    const packBody = capsule(0.26, 0.34, packCanvas, 0, 0.36, 0, 6, 12);
    packBody.scale.set(1.18, 1.0, 0.8);
    pk.add(packBody);
    // Flap lid & brass straps
    pk.add(cyl(0.3, 0.31, 0.18, 14, leather, 0, 0.66, 0));
    for (const sx of [-0.14, 0.14]) {
      pk.add(box(0.05, 0.55, 0.04, leather, sx, 0.38, -0.29));
      pk.add(box(0.06, 0.06, 0.05, metalMat(0xd4ac4e), sx, 0.48, -0.3));
    }
    // Rolled sleeping blanket on top
    const roll = cyl(0.125, 0.125, 0.74, 14, clothMat(0x8a7959), 0, 0.84, 0);
    roll.rotation.z = Math.PI / 2;
    pk.add(roll);
    // Heavy cargo crate / chest strapped behind pack
    pk.add(box(0.56, 0.36, 0.34, leatherMat(0x4a301a), 0, 0.2, -0.34));
    pk.add(box(0.58, 0.05, 0.36, metalMat(0x7c828a), 0, 0.36, -0.34));
    pk.position.set(0, 0.06, -0.34);
    torso.add(pk);
    P.pack = pk;
  }

  g.scale.setScalar(o.scale ?? 1);
  return { g, P };
}

/* ============ AAA Procedural Articulated Kinematics ============ */
export function walkAnim(P: HumanRig, t: number, amt: number) {
  const s = Math.sin(t);
  const c = Math.cos(t);
  const a = clamp(amt, 0, 1.35);

  // Heavy pack alters posture (hunched spine + shorter heavy steps)
  const hunch = P.heavyPack ? 0.28 : 0.03 * a;

  // Thigh swing & realistic knee bend on forward/recovery phase
  const stride = a * (P.heavyPack ? 0.55 : 0.78);
  P.legL.rotation.x = s * stride;
  P.legR.rotation.x = -s * stride;

  // Knee only bends backward (+X in local down-oriented leg)
  const kL = Math.max(0, -c) * 0.82 * a + (P.heavyPack ? 0.16 : 0);
  const kR = Math.max(0, c) * 0.82 * a + (P.heavyPack ? 0.16 : 0);
  P.kneeL.rotation.x = kL;
  P.kneeR.rotation.x = kR;

  // Pelvis vertical bounce & subtle yaw counter-twist
  P.hip.position.y = 0.96 - (P.heavyPack ? 0.04 : 0) + Math.abs(s) * 0.055 * a;
  P.hip.rotation.y = -s * 0.09 * a;
  P.torso.rotation.y = s * 0.13 * a;
  P.torso.rotation.x = hunch + Math.sin(t * 2) * 0.025 * a;
  P.head.rotation.y = -s * 0.05 * a;

  if (!P.busy) {
    const armSwing = P.heavyPack ? 0.22 : 0.62;
    const baseArm = P.wobj && P.weapon.rotation.x > 1 ? -0.22 : 0;
    P.armR.rotation.x = -s * armSwing * a + baseArm + (P.heavyPack ? -0.35 : 0);
    P.armL.rotation.x = s * armSwing * a + (P.heavyPack ? -0.35 : 0);
    P.armR.rotation.z = -0.07;
    P.armL.rotation.z = 0.07;

    // Natural elbow flexion (forearm bends forward: negative X)
    P.forearmR.rotation.x = -0.18 - Math.max(0, s) * 0.42 * a - (P.heavyPack ? 0.45 : 0);
    P.forearmL.rotation.x = -0.18 - Math.max(0, -s) * 0.42 * a - (P.heavyPack ? 0.45 : 0);
  }

  if (P.cape) {
    P.cape.rotation.x = 0.08 + a * 0.28 + Math.sin(t * 2) * 0.05 * a;
  }
}

export interface SceneHandle {
  id: string;
  g: THREE.Group;
  acts: Actor[];
  h: (x: number, z: number) => number;
}

export type ActorPoseState = 'stand' | 'sit' | 'lie' | 'kneel' | 'crawl' | 'dead';

export class Actor {
  sc: SceneHandle;
  g: THREE.Group;
  P: HumanRig;
  root: THREE.Group;
  pos: THREE.Vector3;
  face = 0;
  walk = Math.random() * 6;
  spd = 0;
  state: ActorPoseState = 'stand';
  t = Math.random() * 9;
  target: { x: number; z: number } | null = null;
  onArrive: (() => void) | null = null;
  walkSpeed = 1.5;
  sy = 0;
  name = '';
  bubble = '';
  bubbleAt = 0;

  constructor(h: { g: THREE.Group; P: HumanRig }, x: number, z: number, sc: SceneHandle) {
    this.sc = sc;
    this.g = h.g;
    this.P = h.P;
    this.root = new THREE.Group();
    this.root.add(this.g);
    this.sc.g.add(this.root);
    this.pos = new THREE.Vector3(x, this.sc.h(x, z), z);
    this.sc.acts.push(this);
    this.apply(0);
  }

  place(x: number, z: number, face?: number, y?: number) {
    this.pos.set(x, y !== undefined ? y : this.sc.h(x, z), z);
    if (face !== undefined) this.face = face;
    this.target = null;
    this.apply(0);
  }

  goto(x: number, z: number, spd = 2.2): Promise<void> {
    return new Promise((res) => {
      this.target = { x, z };
      this.walkSpeed = spd;
      this.onArrive = res;
    });
  }

  setState(s: ActorPoseState) {
    this.state = s;
    const P = this.P;
    P.legL.rotation.set(0, 0, 0);
    P.legR.rotation.set(0, 0, 0);
    P.kneeL.rotation.set(0, 0, 0);
    P.kneeR.rotation.set(0, 0, 0);
    P.torso.rotation.set(0, 0, 0);
    P.hip.rotation.set(0, 0, 0);
    P.head.rotation.set(0, 0, 0);
    P.armL.rotation.set(0, 0, 0.08);
    P.armR.rotation.set(0, 0, -0.08);
    P.forearmL.rotation.set(-0.18, 0, 0);
    P.forearmR.rotation.set(-0.18, 0, 0);
    this.g.rotation.set(0, 0, 0);

    if (s === 'sit') {
      this.g.position.y = -0.45;
      P.legL.rotation.x = P.legR.rotation.x = -1.42;
      P.kneeL.rotation.x = P.kneeR.rotation.x = 1.42;
      P.torso.rotation.x = 0.06;
      P.armL.rotation.x = P.armR.rotation.x = -0.55;
      P.forearmL.rotation.x = P.forearmR.rotation.x = -0.55;
    } else if (s === 'lie') {
      this.g.position.y = 0.26;
      this.g.rotation.x = -Math.PI / 2;
      P.kneeL.rotation.x = 0.18;
      P.kneeR.rotation.x = 0.12;
      P.armL.rotation.x = -0.15;
      P.armR.rotation.x = -0.1;
      P.forearmL.rotation.x = -0.3;
      P.forearmR.rotation.x = -0.25;
    } else if (s === 'kneel') {
      this.g.position.y = -0.34;
      P.legL.rotation.x = -1.15;
      P.kneeL.rotation.x = 1.25;
      P.legR.rotation.x = 0.25;
      P.kneeR.rotation.x = 1.45;
      P.torso.rotation.x = 0.24;
    } else if (s === 'crawl') {
      this.g.position.y = 0.28;
      this.g.rotation.x = Math.PI / 2 - 0.14;
      P.head.rotation.x = -0.92;
      P.armL.rotation.x = -1.35;
      P.armR.rotation.x = -1.35;
      P.forearmL.rotation.x = -0.75;
      P.forearmR.rotation.x = -0.75;
      P.legL.rotation.x = 0.15;
      P.legR.rotation.x = 0.22;
      P.kneeL.rotation.x = 0.45;
      P.kneeR.rotation.x = 0.18;
    } else if (s === 'dead') {
      this.g.position.y = 0.22;
      this.g.rotation.x = Math.PI / 2;
      this.g.rotation.z = 0.18;
      P.legL.rotation.z = -0.15;
      P.legR.rotation.z = 0.22;
      P.kneeL.rotation.x = 0.35;
      P.kneeR.rotation.x = 0.15;
      P.armL.rotation.z = 0.65;
      P.armR.rotation.z = -0.8;
      P.forearmL.rotation.x = -0.45;
      P.forearmR.rotation.x = -0.3;
    } else {
      this.g.position.y = 0;
    }
  }

  update(dt: number) {
    this.t += dt;
    if (this.target) {
      const dx = this.target.x - this.pos.x;
      const dz = this.target.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.25) {
        this.target = null;
        this.spd = 0;
        const f = this.onArrive;
        this.onArrive = null;
        if (f) f();
      } else {
        const st = Math.min(this.walkSpeed * dt, d);
        this.pos.x += (dx / d) * st;
        this.pos.z += (dz / d) * st;
        this.face = lerpAng(this.face, Math.atan2(dx, dz), 1 - Math.exp(-9 * dt));
        this.spd = this.walkSpeed;
        this.pos.y = this.sc.h(this.pos.x, this.pos.z);
      }
    } else {
      this.spd *= 0.8;
    }
    this.apply(dt);
  }

  apply(dt: number) {
    const P = this.P;
    this.root.position.copy(this.pos);
    this.root.position.y += this.sy;
    this.root.rotation.y = this.face;

    if (P.orbiters && P.orbiters.length > 0) {
      P.orbiters.forEach((orb, idx) => {
        const a = this.t * 1.4 + (idx * TAU) / P.orbiters!.length;
        orb.position.set(Math.sin(a) * 0.64, 0.48 + Math.sin(a * 2 + idx) * 0.11, Math.cos(a) * 0.64);
        orb.rotation.y = a * 2;
      });
    }

    if (this.state === 'stand') {
      this.walk += this.spd * dt * 1.55;
      walkAnim(P, this.walk, clamp(this.spd / 2.6, 0, 1.3));
      // Subtle organic idle breathing & look sway when standing still
      if (this.spd < 0.3 && !P.busy) {
        const breath = Math.sin(this.t * 1.9);
        P.hip.position.y = 0.96 - (P.heavyPack ? 0.04 : 0) + breath * 0.012;
        P.torso.rotation.x = (P.heavyPack ? 0.26 : 0.02) + breath * 0.018;
        P.head.rotation.y = Math.sin(this.t * 0.7) * 0.07;
      }
    } else if (this.state === 'crawl') {
      if (!P.busy) {
        this.walk += this.spd * dt * 2.5;
        const amt = clamp(this.spd / 1.8, 0, 1);
        const s = Math.sin(this.walk);
        const c = Math.cos(this.walk);
        P.armL.rotation.x = -1.35 + s * 0.58 * amt;
        P.armR.rotation.x = -1.35 - s * 0.58 * amt;
        P.forearmL.rotation.x = -0.75 - Math.max(0, c) * 0.36 * amt;
        P.forearmR.rotation.x = -0.75 - Math.max(0, -c) * 0.36 * amt;
        P.legL.rotation.x = 0.15 - s * 0.26 * amt;
        P.legR.rotation.x = 0.22 + s * 0.12 * amt;
        P.kneeL.rotation.x = 0.45 + Math.max(0, s) * 0.35 * amt;
        P.kneeR.rotation.x = 0.18;
        P.torso.rotation.z = s * 0.08 * amt;
        P.head.rotation.x = -0.92 + Math.sin(this.t * 2.2) * 0.04;
        this.g.position.y = 0.27 + Math.abs(s) * 0.04 * amt;
      }
    } else if (this.state === 'sit' || this.state === 'lie') {
      if (!P.busy) {
        const breath = Math.sin(this.t * 1.7);
        P.torso.rotation.x = (this.state === 'sit' ? 0.06 : 0) + breath * 0.02;
      }
    }
  }
}

/* ============ AAA Sculpted Wolf ============ */
export interface WolfRig {
  head: THREE.Group;
  tail: THREE.Group;
  legs: THREE.Group[];
  knees: THREE.Group[];
}

export function buildWolf(furColor = 0x6b665c, eyeColor = 0xffcc33): { g: THREE.Group; P: WolfRig } {
  const g = new THREE.Group();
  const fur = clothMat(furColor, { roughness: 0.92, sheen: 0.5 });
  const ruff = clothMat(new THREE.Color(furColor).lerp(new THREE.Color(0xffffff), 0.22).getHex(), { roughness: 0.95 });
  const dark = leatherMat(0x201d1a);

  // Tapered muscular body & ribcage
  const body = capsule(0.32, 0.9, fur, 0, 0.92, 0, 8, 16);
  body.rotation.x = Math.PI / 2;
  body.scale.set(0.92, 1, 1.02);
  g.add(body);

  // Chest ruff mane
  const chestRuff = sph(0.38, ruff, 0, 0.98, 0.42, 14, 10);
  chestRuff.scale.set(0.95, 1.05, 0.9);
  g.add(chestRuff);

  // Neck & Sculpted Wolf Head
  const head = new THREE.Group();
  head.position.set(0, 1.15, 0.85);
  g.add(head);
  const skull = sph(0.27, fur, 0, 0, 0, 16, 12);
  skull.scale.set(0.92, 0.9, 1.15);
  head.add(skull);

  const snout = cyl(0.085, 0.14, 0.42, 12, fur, 0, -0.05, 0.34);
  snout.rotation.x = Math.PI / 2;
  head.add(snout);
  head.add(sph(0.055, dark, 0, -0.02, 0.55, 8, 8));

  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.26, 8), fur);
    ear.position.set(s * 0.14, 0.25, -0.05);
    ear.rotation.z = -s * 0.15;
    head.add(ear);

    const eye = sph(0.032, new THREE.MeshBasicMaterial({ color: C(eyeColor) }), s * 0.125, 0.06, 0.2, 8, 6);
    eye.castShadow = false;
    head.add(eye);
  }

  // Fluffy bushy tail
  const tg = new THREE.Group();
  tg.position.set(0, 1.05, -0.72);
  tg.rotation.x = 0.65;
  tg.add(capsule(0.11, 0.52, ruff, 0, 0.12, -0.3, 5, 10).rotateX(Math.PI / 2));
  g.add(tg);

  // 4 Articulated Wolf Legs
  const legs: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  [
    [-0.22, 0.52],
    [0.22, 0.52],
    [-0.22, -0.52],
    [0.22, -0.52],
  ].forEach(([x, z]) => {
    const l = new THREE.Group();
    l.position.set(x, 0.82, z);
    l.add(cyl(0.095, 0.072, 0.42, 10, fur, 0, -0.21, 0));
    const k = new THREE.Group();
    k.position.set(0, -0.42, 0);
    k.add(cyl(0.068, 0.055, 0.38, 10, fur, 0, -0.19, 0));
    k.add(sph(0.065, dark, 0, -0.38, 0.03, 8, 6));
    l.add(k);
    g.add(l);
    legs.push(l);
    knees.push(k);
  });

  g.scale.setScalar(0.62);
  return { g, P: { head, tail: tg, legs, knees } };
}

export function animWolf(P: WolfRig, t: number, amt: number) {
  for (let i = 0; i < 4; i++) {
    const phase = t * 1.15 + (i % 2 ? Math.PI : 0) + (i >= 2 ? 0.6 : 0);
    P.legs[i].rotation.x = Math.sin(phase) * 0.72 * amt;
    P.knees[i].rotation.x = Math.max(0, -Math.cos(phase)) * 0.65 * amt;
  }
  P.tail.rotation.z = Math.sin(t * 0.7) * 0.35;
}

/* ============ AAA Sculpted Horse ============ */
export interface HorseRig {
  neck: THREE.Group;
  head: THREE.Group;
  tail: THREE.Mesh;
  legs: THREE.Group[];
  knees: THREE.Group[];
}

export function buildHorse(): { g: THREE.Group; P: HorseRig } {
  const g = new THREE.Group();
  const hm = clothMat(0x5e3e26, { roughness: 0.68, sheen: 0.35 });
  const dk = clothMat(0x21140c, { roughness: 0.85 });
  const saddleM = leatherMat(0x3a2010);

  // Muscular equine barrel
  const barrel = capsule(0.52, 1.45, hm, 0, 1.65, 0, 10, 18);
  barrel.rotation.x = Math.PI / 2;
  barrel.scale.set(0.9, 1.05, 1.0);
  g.add(barrel);

  // Saddle & brass stirrup trim
  const saddle = cyl(0.54, 0.56, 0.65, 14, saddleM, 0, 1.82, -0.05);
  saddle.rotation.x = Math.PI / 2;
  saddle.scale.set(0.9, 1, 0.55);
  g.add(saddle);

  const neck = new THREE.Group();
  neck.position.set(0, 1.85, 0.98);
  g.add(neck);
  const nk = cyl(0.22, 0.34, 1.08, 14, hm, 0, 0.45, 0.22);
  nk.rotation.x = 0.55;
  neck.add(nk);

  // Flowing mane
  for (let i = 0; i < 6; i++) {
    neck.add(capsule(0.06, 0.18, dk, 0, 0.16 + i * 0.14, -0.08 + i * 0.055, 4, 8).rotateX(0.4));
  }

  const head = new THREE.Group();
  head.position.set(0, 0.96, 0.56);
  neck.add(head);
  const cranium = sph(0.25, hm, 0, -0.02, 0.12, 14, 10);
  cranium.scale.set(0.85, 0.95, 1.25);
  head.add(cranium);
  const muzzle = cyl(0.12, 0.18, 0.62, 12, hm, 0, -0.22, 0.44);
  muzzle.rotation.x = 1.15;
  head.add(muzzle);
  head.add(sph(0.125, dk, 0, -0.34, 0.72, 10, 8));

  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 8), hm);
    e.position.set(s * 0.13, 0.22, -0.02);
    head.add(e);
  }

  const tail = capsule(0.09, 0.95, dk, 0, 1.28, -1.25, 6, 10);
  tail.rotation.x = 0.38;
  g.add(tail);

  const legs: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  [
    [-0.28, 0.88],
    [0.28, 0.88],
    [-0.28, -0.88],
    [0.28, -0.88],
  ].forEach(([x, z]) => {
    const l = new THREE.Group();
    l.position.set(x, 1.36, z);
    l.add(cyl(0.13, 0.095, 0.68, 12, hm, 0, -0.34, 0));
    const k = new THREE.Group();
    k.position.set(0, -0.68, 0);
    k.add(sph(0.088, hm, 0, 0, 0, 10, 8));
    k.add(cyl(0.085, 0.068, 0.6, 12, hm, 0, -0.3, 0));
    k.add(cyl(0.085, 0.1, 0.14, 12, dk, 0, -0.63, 0.02));
    l.add(k);
    g.add(l);
    legs.push(l);
    knees.push(k);
  });

  return { g, P: { neck, head, tail, legs, knees } };
}

/* ============ AAA Medieval Wagon Cart ============ */
export interface CartRig {
  wheels: THREE.Group[];
  lamp: THREE.Group;
}

export function buildCart(): { g: THREE.Group; P: CartRig } {
  const g = new THREE.Group();
  const wd = leatherMat(0x5c3e24, { roughness: 0.78 });
  const wd2 = leatherMat(0x3f2918, { roughness: 0.85 });
  const iron = metalMat(0x32363c, { roughness: 0.45 });

  g.add(box(2.6, 0.2, 4.2, wd, 0, 1.0, 0));
  for (const s of [-1, 1]) {
    g.add(box(0.12, 0.58, 4.2, wd2, s * 1.25, 1.38, 0));
    // Vertical side stakes
    for (const sz of [-1.8, -0.6, 0.6, 1.8]) {
      g.add(box(0.14, 0.72, 0.14, wd2, s * 1.28, 1.44, sz));
    }
  }
  g.add(box(2.6, 0.58, 0.12, wd2, 0, 1.38, -2.05));
  g.add(box(2.6, 0.5, 0.12, wd2, 0, 1.35, 2.05));
  // Straw bed for the sleeping player
  g.add(box(2.2, 0.28, 3.1, clothMat(0xbba24d, { roughness: 0.95 }), 0, 1.24, -0.3));
  // Driver bench
  g.add(box(2.4, 0.48, 0.9, wd, 0, 1.44, 1.6));

  const wheels: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1.4, 1.4]) {
      const w = new THREE.Group();
      w.position.set(sx * 1.45, 0.75, sz);
      // Wooden rim + outer iron tire
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.085, 8, 22), wd2);
      rim.rotation.y = Math.PI / 2;
      rim.castShadow = true;
      w.add(rim);
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.032, 6, 22), iron);
      tire.rotation.y = Math.PI / 2;
      w.add(tire);
      // Hubcap
      w.add(cyl(0.16, 0.16, 0.22, 12, iron, 0, 0, 0).rotateZ(Math.PI / 2));
      for (let i = 0; i < 6; i++) {
        const sp = cyl(0.036, 0.036, 1.38, 8, wd, 0, 0, 0);
        sp.rotation.x = (i * Math.PI) / 6;
        w.add(sp);
      }
      g.add(w);
      wheels.push(w);
    }
  }
  g.add(box(0.2, 0.2, 3, wd2, 0, 0.95, 3.2));
  const lamp = makeTorch();
  lamp.position.set(1.1, 1.9, 1.9);
  lamp.scale.setScalar(0.8);
  g.add(lamp);
  return { g, P: { wheels, lamp } };
}

export function ptext(
  txt: string,
  w: number,
  h: number,
  bg: string,
  fg: string,
  font?: string
): THREE.CanvasTexture {
  const c = mkCanvas(w, h);
  const x = c.getContext('2d')!;
  x.fillStyle = bg;
  x.fillRect(0, 0, w, h);
  x.strokeStyle = '#e8c46a';
  x.lineWidth = 8;
  x.strokeRect(6, 6, w - 12, h - 12);
  x.fillStyle = fg;
  x.font = font || 'bold 50px Cairo,Tahoma,Arial';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.direction = 'rtl';
  x.fillText(txt, w / 2, h / 2 + 4);
  return texFrom(c);
}

export function signMesh(txt: string, w: number, h: number, bg = '#3a2410', fg = '#f3e2b0') {
  const t = ptext(txt, 256, Math.round((256 * h) / w), bg, fg);
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: t, roughness: 0.78 })
  );
}
