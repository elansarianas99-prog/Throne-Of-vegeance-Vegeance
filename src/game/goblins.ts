import * as THREE from 'three';
import {
  capsule,
  clothMat,
  cyl,
  leatherMat,
  mat,
  metalMat,
  signMesh,
  sph,
} from './characters';
import { C, lerpAng } from './math';

export interface TeleporterGateVisual {
  group: THREE.Group;
  ringOuter: THREE.Mesh;
  ringInner: THREE.Mesh;
  vortex: THREE.Mesh;
  light: THREE.PointLight;
}

export function buildTeleporterGate(x: number, z: number, groundY: number, faceAngle: number): TeleporterGateVisual {
  const group = new THREE.Group();
  group.position.set(x, groundY, z);
  group.rotation.y = faceAngle;

  const obsidian = mat(0x282b34, { roughness: 0.55, metalness: 0.25 });
  const stone = mat(0x525663, { roughness: 0.72, metalness: 0.1 });
  const gold = metalMat(0xdcb455);

  // Stepped dais
  group.add(cyl(3.2, 3.6, 0.28, 8, stone, 0, 0.14, 0));
  group.add(cyl(2.4, 2.7, 0.22, 8, obsidian, 0, 0.36, 0));

  const baseRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.35, 0.06, 10, 32),
    gold
  );
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.48;
  group.add(baseRing);

  // Runic pillars
  for (const sx of [-1.75, 1.75]) {
    group.add(cyl(0.42, 0.54, 4.4, 8, obsidian, sx, 2.55, 0));
    group.add(cyl(0.58, 0.58, 0.34, 8, gold, sx, 0.65, 0));
    group.add(cyl(0.55, 0.46, 0.38, 8, gold, sx, 4.78, 0));

    // Glowing rune crystal on pillar cap
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshBasicMaterial({ color: C(0x4cf0ff) })
    );
    gem.position.set(sx, 5.25, 0);
    group.add(gem);
  }

  // Portal arch
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(1.78, 0.32, 10, 24, Math.PI),
    obsidian
  );
  arch.position.set(0, 4.55, 0);
  group.add(arch);

  const archGold = new THREE.Mesh(
    new THREE.TorusGeometry(1.78, 0.09, 8, 28, Math.PI),
    gold
  );
  archGold.position.set(0, 4.55, 0);
  group.add(archGold);

  // Swirling arcane rings
  const ringOuter = new THREE.Mesh(
    new THREE.TorusGeometry(1.52, 0.055, 10, 40),
    new THREE.MeshBasicMaterial({ color: C(0x3ad8ff), transparent: true, opacity: 0.92 })
  );
  ringOuter.position.set(0, 2.95, 0);
  group.add(ringOuter);

  const ringInner = new THREE.Mesh(
    new THREE.TorusGeometry(1.16, 0.04, 8, 36),
    new THREE.MeshBasicMaterial({ color: C(0xf5cf6b), transparent: true, opacity: 0.85 })
  );
  ringInner.position.set(0, 2.95, 0);
  group.add(ringInner);

  // Central luminous portal vortex
  const vortex = new THREE.Mesh(
    new THREE.CircleGeometry(1.42, 32),
    new THREE.MeshBasicMaterial({
      color: C(0x28b8ff),
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  vortex.position.set(0, 2.95, 0);
  group.add(vortex);

  const light = new THREE.PointLight(C(0x45dcff), 2.4, 24, 1.5);
  light.position.set(0, 3.1, 0.6);
  group.add(light);

  const sign = signMesh('بوابة الانتقال — عاصمة اللاعبين', 3.9, 1.15, '#131b2c', '#6ff0ff');
  sign.position.set(0, 6.45, 0);
  group.add(sign);

  return { group, ringOuter, ringInner, vortex, light };
}

export interface GoblinRig {
  g: THREE.Group;
  hip: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  hpBarFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
  skinMat: THREE.MeshPhysicalMaterial;
}

export type EnemyKind = 'raider' | 'brute' | 'ghoul';

export function buildGoblinRig(kind: EnemyKind): GoblinRig {
  const isBrute = kind === 'brute';
  const isGhoul = kind === 'ghoul';
  const scale = isGhoul ? 1.32 : isBrute ? 1.18 : 0.86;
  const g = new THREE.Group();
  g.scale.setScalar(scale);

  const skinMat = new THREE.MeshPhysicalMaterial({
    color: C(isGhoul ? 0x5c475a : isBrute ? 0x3b5f2b : 0x4f7a32),
    roughness: isGhoul ? 0.48 : 0.62,
    metalness: isGhoul ? 0.12 : 0.04,
    sheen: 0.3,
    sheenColor: new THREE.Color(isGhoul ? 0xd946ef : 0x9be060),
  });
  const leather = leatherMat(isGhoul ? 0x2a141c : isBrute ? 0x3a2016 : 0x4d311d);
  const rag = clothMat(isGhoul ? 0x3a1018 : isBrute ? 0x562020 : 0x3d3326);
  const iron = metalMat(0x7c8088);

  const hip = new THREE.Group();
  hip.position.set(0, 0.72, 0);
  g.add(hip);

  // Legs + Knees
  const legL = new THREE.Group();
  const legR = new THREE.Group();
  const kneeL = new THREE.Group();
  const kneeR = new THREE.Group();

  (
    [
      [legL, kneeL, -0.14],
      [legR, kneeR, 0.14],
    ] as [THREE.Group, THREE.Group, number][]
  ).forEach(([leg, knee, sx]) => {
    leg.position.set(sx, 0, 0);
    leg.add(capsule(0.085, 0.24, skinMat, 0, -0.17, 0, 4, 10));
    knee.position.set(0, -0.34, 0);
    knee.add(capsule(0.072, 0.24, leather, 0, -0.17, 0, 4, 10));
    const foot = capsule(0.065, 0.11, skinMat, 0, -0.34, 0.04, 4, 10);
    foot.rotation.x = Math.PI / 2;
    knee.add(foot);
    leg.add(knee);
    hip.add(leg);
  });

  // Loincloth
  hip.add(cyl(0.21, 0.24, 0.22, 10, rag, 0, -0.04, 0));

  // Hunched Muscular Torso
  const torso = new THREE.Group();
  torso.position.set(0, 0.06, 0);
  torso.rotation.x = 0.22;
  hip.add(torso);

  const chest = capsule(0.22, 0.3, skinMat, 0, 0.26, 0, 6, 12);
  chest.scale.set(1.12, 1, 0.92);
  torso.add(chest);

  const strap = cyl(0.23, 0.21, 0.26, 10, leather, 0, 0.24, 0);
  torso.add(strap);

  // Head & Pointed Goblin Ears
  const head = new THREE.Group();
  head.position.set(0, 0.54, 0.08);
  torso.add(head);

  const skull = sph(0.23, skinMat, 0, 0.16, 0, 18, 14);
  skull.scale.set(1.04, 0.96, 1.08);
  head.add(skull);

  // Hooked nose & protruding jaw
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 8), skinMat);
  nose.rotation.x = Math.PI / 2 + 0.18;
  nose.position.set(0, 0.16, 0.25);
  head.add(nose);

  const jaw = sph(0.14, skinMat, 0, 0.04, 0.12, 12, 10);
  jaw.scale.set(1.05, 0.65, 0.9);
  head.add(jaw);

  // Pointed ears
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.34, 8), skinMat);
    ear.position.set(sx * 0.26, 0.19, -0.02);
    ear.rotation.z = -sx * 1.15;
    ear.rotation.y = -sx * 0.25;
    head.add(ear);
  }

  // Fierce glowing eyes (ghouls glow crimson)
  const eyeMat = new THREE.MeshBasicMaterial({
    color: C(isGhoul ? 0xff1e42 : isBrute ? 0xff4520 : 0xffdf30),
  });
  for (const sx of [-1, 1]) {
    const eye = sph(isGhoul ? 0.044 : 0.036, eyeMat, sx * 0.085, 0.2, 0.2, 8, 6);
    head.add(eye);
    if (isGhoul) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.34, 8), mat(0x22161b));
      horn.position.set(sx * 0.14, 0.36, -0.02);
      horn.rotation.z = -sx * 0.42;
      horn.rotation.x = -0.22;
      head.add(horn);
    }
  }

  // Arms + Wicked Weapon / Ghoul Claws
  const armL = new THREE.Group();
  const armR = new THREE.Group();
  armL.position.set(-0.29, 0.42, 0.02);
  armR.position.set(0.29, 0.42, 0.02);

  armL.add(capsule(0.072, 0.34, skinMat, 0, -0.2, 0, 4, 10));
  armL.add(sph(0.095, leather, 0, 0, 0, 10, 8));
  armR.add(capsule(0.072, 0.34, skinMat, 0, -0.2, 0, 4, 10));
  armR.add(sph(0.1, leather, 0, 0, 0, 10, 8));

  if (isGhoul) {
    const clawMat = metalMat(0xcbd5e1);
    for (const arm of [armL, armR]) {
      for (const cx of [-0.04, 0, 0.04]) {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.32, 6), clawMat);
        claw.rotation.x = Math.PI / 2 + 0.25;
        claw.position.set(cx, -0.44, 0.16);
        arm.add(claw);
      }
    }
  } else if (isBrute) {
    // Spiked War Club
    const handle = cyl(0.035, 0.028, 0.85, 8, leather, 0, -0.45, 0.22);
    handle.rotation.x = Math.PI / 2 - 0.35;
    armR.add(handle);
    const clubHead = cyl(0.11, 0.06, 0.36, 8, iron, 0, -0.58, 0.48);
    clubHead.rotation.x = Math.PI / 2 - 0.35;
    armR.add(clubHead);
  } else {
    // Jagged Goblin Cleaver
    const hilt = cyl(0.024, 0.024, 0.2, 8, leather, 0, -0.42, 0.14);
    hilt.rotation.x = Math.PI / 2;
    armR.add(hilt);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.56), iron);
    blade.position.set(0, -0.42, 0.44);
    armR.add(blade);
  }

  torso.add(armL, armR);

  // Floating 3D HP bar
  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.set(0, 1.85, 0);
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.84, 0.11),
    new THREE.MeshBasicMaterial({ color: 0x150c0c, side: THREE.DoubleSide })
  );
  const hpBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.78, 0.07),
    new THREE.MeshBasicMaterial({ color: C(0xef4444), side: THREE.DoubleSide })
  );
  hpBarFill.position.z = 0.008;
  hpBarGroup.add(bg, hpBarFill);
  g.add(hpBarGroup);

  return {
    g,
    hip,
    torso,
    head,
    armL,
    armR,
    legL,
    legR,
    kneeL,
    kneeR,
    hpBarFill,
    hpBarGroup,
    skinMat,
  };
}

export class GoblinEnemy {
  id: number;
  kind: EnemyKind;
  rig: GoblinRig;
  pos: THREE.Vector3;
  face: number;
  hp: number;
  maxHp: number;
  dead = false;
  deathTimer = 0;
  hitFlash = 0;
  attackCd = 0;
  swingAnim = 0;
  walk = Math.random() * 6;
  speed: number;

  constructor(
    id: number,
    kind: EnemyKind,
    x: number,
    y: number,
    z: number,
    parent: THREE.Group
  ) {
    this.id = id;
    this.kind = kind;
    this.rig = buildGoblinRig(kind);
    this.pos = new THREE.Vector3(x, y, z);
    this.face = Math.atan2(-x, -z);
    this.maxHp = kind === 'ghoul' ? 210 : kind === 'brute' ? 140 : 80;
    this.hp = this.maxHp;
    this.speed = kind === 'ghoul' ? 3.8 : kind === 'brute' ? 3.2 : 4.3;
    this.rig.g.position.copy(this.pos);
    parent.add(this.rig.g);
  }

  takeDamage(dmg: number, knockX: number, knockZ: number) {
    if (this.dead) return;
    this.hp = Math.max(0, this.hp - dmg);
    this.hitFlash = 0.22;
    const knockMul = this.kind === 'ghoul' ? 0.35 : this.kind === 'brute' ? 0.5 : 1.0;
    this.pos.x += knockX * knockMul;
    this.pos.z += knockZ * knockMul;
    const ratio = Math.max(0.001, this.hp / this.maxHp);
    this.rig.hpBarFill.scale.x = ratio;
    this.rig.hpBarFill.position.x = -(1 - ratio) * 0.39;
    if (this.hp <= 0) {
      this.dead = true;
      this.rig.hpBarGroup.visible = false;
    }
  }

  update(
    dt: number,
    targetX: number,
    targetZ: number,
    groundY: (x: number, z: number) => number,
    camPos: THREE.Vector3
  ): { attackedPlayer: boolean; breachedPlaza: boolean } {
    let attackedPlayer = false;
    let breachedPlaza = false;

    if (this.dead) {
      this.deathTimer += dt;
      this.rig.g.rotation.x = Math.min(Math.PI / 2, this.deathTimer * 5);
      this.rig.g.position.y = groundY(this.pos.x, this.pos.z) + 0.16;
      return { attackedPlayer, breachedPlaza };
    }

    if (this.hitFlash > 0) {
      this.hitFlash -= dt;
      this.rig.skinMat.emissive.setHex(0xff3030);
      this.rig.skinMat.emissiveIntensity = 0.65;
    } else {
      this.rig.skinMat.emissiveIntensity = 0;
    }

    if (this.attackCd > 0) this.attackCd -= dt;
    if (this.swingAnim > 0) this.swingAnim = Math.max(0, this.swingAnim - dt * 4);

    // Move toward target (player if nearby, otherwise center plaza / gate)
    const dPlayer = Math.hypot(targetX - this.pos.x, targetZ - this.pos.z);
    const destX = dPlayer < 32 ? targetX : 0;
    const destZ = dPlayer < 32 ? targetZ : 0;
    const dx = destX - this.pos.x;
    const dz = destZ - this.pos.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 1.75) {
      const step = Math.min(this.speed * dt, dist);
      this.pos.x += (dx / dist) * step;
      this.pos.z += (dz / dist) * step;
      this.face = lerpAng(this.face, Math.atan2(dx, dz), 1 - Math.exp(-8 * dt));
      this.walk += dt * this.speed * 2.4;
      const s = Math.sin(this.walk);
      const c = Math.cos(this.walk);
      this.rig.legL.rotation.x = s * 0.72;
      this.rig.legR.rotation.x = -s * 0.72;
      this.rig.kneeL.rotation.x = Math.max(0, -c) * 0.65;
      this.rig.kneeR.rotation.x = Math.max(0, c) * 0.65;
      this.rig.armL.rotation.x = -s * 0.55;
      if (this.swingAnim <= 0) this.rig.armR.rotation.x = s * 0.55 - 0.35;
      this.rig.hip.position.y = 0.72 + Math.abs(c) * 0.04;
    } else {
      if (dPlayer <= 2.4 && this.attackCd <= 0) {
        this.attackCd = 1.45;
        this.swingAnim = 1;
        attackedPlayer = true;
      } else if (Math.hypot(this.pos.x, this.pos.z) < 6 && this.attackCd <= 0) {
        this.attackCd = 2.0;
        this.swingAnim = 1;
        breachedPlaza = true;
      }
    }

    if (this.swingAnim > 0) {
      this.rig.armR.rotation.x = -1.6 * Math.sin(this.swingAnim * Math.PI);
    }

    this.pos.y = groundY(this.pos.x, this.pos.z);
    this.rig.g.position.copy(this.pos);
    this.rig.g.rotation.y = this.face;
    this.rig.hpBarGroup.lookAt(camPos);

    return { attackedPlayer, breachedPlaza };
  }
}
