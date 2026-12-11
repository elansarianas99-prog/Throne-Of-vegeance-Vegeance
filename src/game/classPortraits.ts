import * as THREE from 'three';
import type { CharacterClassType } from '../types';
import { buildHuman, buildWolf, type HumanOptions } from './characters';

export interface ClassMeta {
  id: CharacterClassType;
  name: string;
  title: string;
  desc: string;
  accent: string;
  strengths: string[];
  weaknesses: string[];
  stats: {
    atk: number;
    def: number;
    spd: number;
    mag: number;
  };
}

export const CLASS_LIST: ClassMeta[] = [
  {
    id: 'swordsman',
    name: 'سيّاف (Swordsman)',
    title: 'فارس النصلين المتوازن',
    desc: 'مبارز رشيق يقاتل بنصلين متوهجين ويجمع بين القوة والثبات والدفاع المتوازن.',
    accent: '#93c5fd',
    strengths: [
      'قوة وثبات كبيران في الاشتباك والضربات السريعة',
      'دفاع متوازن ممتاز في القتال القريب والصدّ المرتد',
    ],
    weaknesses: [
      'ضعيف أمام التعاويذ السحرية الثقيلة',
      'لا يملك دفاعاً فعالاً ضد الهجمات بعيدة المدى',
    ],
    stats: { atk: 84, def: 78, spd: 80, mag: 20 },
  },
  {
    id: 'mage',
    name: 'ساحر (Mage)',
    title: 'سيّد كتاب السحر والعناصر',
    desc: 'يحمل كتاب السحر لجميع العناصر (نار، برق، جليد، ماء، هواء، أرض، شفاء) ويرسم صواعق في السماء بالماوس.',
    accent: '#c084fc',
    strengths: [
      'يمتلك جميع قوى السحر: نار، برق، جليد، ماء، هواء/طيران، أرض، وشفاء',
      'يمكنه رسم صواعق بالماوس في الهواء لتسقط على الأعداء من السماء',
    ],
    weaknesses: [
      'تأخر في تفعيل مهارات النار وبقية التعاويذ، ونقاط خبرته تنقسم على جميع المهارات',
      'يكون ضعيفاً ومكشوفاً أثناء تحضير التعويذة، ونقاط صحته الأصلية قليلة (75)',
    ],
    stats: { atk: 42, def: 28, spd: 64, mag: 98 },
  },
  {
    id: 'archer',
    name: 'قنّاص (Archer)',
    title: 'صيّاد الأسوار والسهام',
    desc: 'مجهز بقوس وسهام بعيدة المدى مع سيف ودرع صغيرين للاشتباك الطارئ، وقادر على تسلق الجدران.',
    accent: '#4ade80',
    strengths: [
      'قوس وسهام بدقة عالية مع سيف ودرع صغيرين للحماية القريبة',
      'يمتلك قدرة التسلق فوق الجدران والأسطح للقنص من الأعلى',
    ],
    weaknesses: [
      'درعه الصغير لا يصمد أمام الضربات الثقيلة المتتالية',
      'تنخفض فعاليته إذا حوصر في مكان ضيق دون مجال للمناورة',
    ],
    stats: { atk: 82, def: 46, spd: 92, mag: 30 },
  },
  {
    id: 'warrior',
    name: 'محارب (Warrior)',
    title: 'عملاق المطرقة الساحقة',
    desc: 'درع حديدي وخوذة بقرون ومطرقة حربية عملاقة تسحق الأرض وتبعثر الصخور حول الخصوم.',
    accent: '#f87171',
    strengths: [
      'أعلى صحة (140) وأقوى درع في المعركة مع مطرقة كبيرة مدمّرة',
      'ضرباته الأرضية تطلق موجة صدمة وتطيح بمجموعات الغوبلين',
    ],
    weaknesses: [
      'بطيء في الحركة والمراوغة بسبب ثقل الدرع والمطرقة الكبيرة',
      'سهل الاستهداف من السحرة والقناصين عن بُعد',
    ],
    stats: { atk: 92, def: 96, spd: 42, mag: 15 },
  },
  {
    id: 'warlock',
    name: 'مشعوذ (Warlock)',
    title: 'سيد الأرواح والظلال',
    desc: 'يستدعي أرواح الأعداء الذين قتلهم، ويصنع درعاً بظله، ويرسم بالماوس جداراً أو سلاحاً من الظل.',
    accent: '#34d399',
    strengths: [
      'يستدعي أرواح القتلى لتقاتل معه، ويصنع درع ظل يحميه من الضرر',
      'يسحب الماوس ليرسم جدار ظل يحجز الأعداء أو سلاح ظل قاطع',
    ],
    weaknesses: [
      'صحة ودفاع جسدي منخفضان إذا نفدت طاقة الظل أو الأرواح',
      'تعاويذه تستهلك المانا بسرعة في المعارك الطويلة',
    ],
    stats: { atk: 58, def: 42, spd: 66, mag: 94 },
  },
  {
    id: 'single_blade',
    name: 'مول السيف الواحد (Single Blade)',
    title: 'أسطورة الضربة القاطعة',
    desc: 'مبارز سريع بسيف واحد وغمد وعصابة رأس يركّز كل روحه في اندفاعة قاطعة تخترق الدروع.',
    accent: '#fbbf24',
    strengths: [
      'أسرع ضربات قريبة المدى واندفاعة سيف خاطفة بضرر حرج عالٍ',
      'يخترق دروع الزعماء والغوبلين العمالقة بسرعة فائقة',
    ],
    weaknesses: [
      'لا يحمل درعاً للحماية، فأي خطأ في التوقيت يكلفه صحة كبيرة',
      'يتعب بسرعة عند محاصرته من أعداد كبيرة دون تغطية',
    ],
    stats: { atk: 95, def: 44, spd: 96, mag: 22 },
  },
  {
    id: 'beast_tamer',
    name: 'مروّض الوحوش (Beast Tamer)',
    title: 'سيد القطيع والشفاء',
    desc: 'يروّض الوحوش الضعيفة باللحم أو العشب، يصفر لها لتلبي في أقل من 10ث، ينتقل لجسدها ويشفيها بسحر عظيم.',
    accent: '#2dd4bf',
    strengths: [
      'يروّض الوحوش باللحم أو العشب، ويستدعيها بالصفير في أقل من 10 ثوانٍ حسب البعد',
      'يمتلك مهارة انتقال الجسد للتحكم بحيواناته مباشرة مع سحر شفاء كبير',
    ],
    weaknesses: [
      'ضرر سلاحه الفردي متوسط مقارنة بالمحارب أو مول السيف الواحد',
      'يعتمد على بقاء وحوشه قريبة وبصحة جيدة للسيطرة على الساحة',
    ],
    stats: { atk: 70, def: 66, spd: 82, mag: 74 },
  },
];

export function getClassGearOptions(
  classType: CharacterClassType,
  base: Partial<HumanOptions> = {}
): HumanOptions {
  switch (classType) {
    case 'swordsman':
      return {
        ...base,
        cloth: 0x8c1f2b,
        pants: 0x232a3d,
        armor: 0x8f9bb3,
        metal: true,
        hat: 'helm',
        weapon: 'dual_sword',
        swordC: 0xe8eef8,
        swordL: 1.06,
        shield: 0x3b4860,
        shieldScale: 0.9,
        cape: 0x7f1d1d,
      };
    case 'mage':
      return {
        ...base,
        cloth: 0x2b3e99,
        pants: 0x161c46,
        robe: 0x23378f,
        cape: 0x151d52,
        hat: 'witch',
        weapon: 'staff',
        orb: 0xffb53a,
        spellbook: true,
      };
    case 'archer':
      return {
        ...base,
        cloth: 0x2b5c34,
        pants: 0x322518,
        armor: 0x5c4028,
        hairStyle: 'hood',
        hoodC: 0x1f4727,
        weapon: 'bow',
        quiver: true,
        shield: 0x6b4b2a,
        shieldScale: 0.56,
        cape: 0x1c3d22,
      };
    case 'warrior':
      return {
        ...base,
        cloth: 0x6e1a1a,
        pants: 0x26262b,
        armor: 0x7b8394,
        metal: true,
        hat: 'horned',
        weapon: 'hammer',
        shield: 0x7b8394,
        shieldScale: 1.18,
        cape: 0x581212,
      };
    case 'warlock':
      return {
        ...base,
        cloth: 0x1d3a32,
        pants: 0x10201d,
        robe: 0x162d27,
        cape: 0x0e1d19,
        hairStyle: 'hood',
        hoodC: 0x10201d,
        weapon: 'bone_staff',
        orb: 0x3dffa0,
        boneSpikes: true,
      };
    case 'single_blade':
      return {
        ...base,
        cloth: 0x1f283d,
        pants: 0x141926,
        armor: 0x334155,
        metal: true,
        hat: 'headband',
        weapon: 'katana',
        swordC: 0xf4f8ff,
        swordL: 1.24,
        scabbard: true,
        cape: 0x991b1b,
      };
    case 'beast_tamer':
      return {
        ...base,
        cloth: 0x395832,
        pants: 0x3c2c1b,
        armor: 0x6b4c2e,
        hairStyle: 'hood',
        hoodC: 0x2b4525,
        weapon: 'spear',
        quiver: true,
        cape: 0x283e21,
      };
    default:
      return {
        ...base,
        cloth: 0x8c1f2b,
        pants: 0x232a3d,
        armor: 0x8f9bb3,
        metal: true,
        hat: 'helm',
        weapon: 'dual_sword',
        swordC: 0xe8eef8,
        swordL: 1.06,
        shield: 0x3b4860,
        shieldScale: 0.9,
        cape: 0x7f1d1d,
      };
  }
}

const portraitCache = new Map<CharacterClassType, string>();
let renderedAll3D = false;

function compositeStudioFrame(
  fgCanvas: HTMLCanvasElement | null,
  cls: ClassMeta
): string {
  const S = 220;
  const out = document.createElement('canvas');
  out.width = S;
  out.height = S;
  const ctx = out.getContext('2d');
  if (!ctx) return '';

  // Rich radial backdrop
  const bg = ctx.createRadialGradient(S * 0.5, S * 0.42, 14, S * 0.5, S * 0.5, S * 0.72);
  bg.addColorStop(0, cls.accent + '44');
  bg.addColorStop(0.55, '#131a2c');
  bg.addColorStop(1, '#080b13');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // Subtle arcane ring behind character
  ctx.strokeStyle = cls.accent + '66';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(S * 0.5, S * 0.48, S * 0.36, 0, Math.PI * 2);
  ctx.stroke();

  if (fgCanvas) {
    ctx.drawImage(fgCanvas, 0, 0, S, S);
  }

  // Bottom vignette & ornate gold border
  const grad = ctx.createLinearGradient(0, S * 0.72, 0, S);
  grad.addColorStop(0, 'rgba(8,11,19,0)');
  grad.addColorStop(1, 'rgba(8,11,19,0.85)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  ctx.strokeStyle = '#e8c46a';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, S - 4, S - 4);
  ctx.strokeStyle = cls.accent + '99';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(7, 7, S - 14, S - 14);

  return out.toDataURL('image/png');
}

function renderAll3DPortraitsOnce() {
  if (renderedAll3D || typeof document === 'undefined') return;
  renderedAll3D = true;

  try {
    const S = 220;
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(S, S);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 30);

    scene.add(new THREE.HemisphereLight(0xe5eeff, 0x2d241b, 1.15));
    const key = new THREE.DirectionalLight(0xfff1d6, 2.0);
    key.position.set(2.4, 3.6, 3.4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x74b4ff, 1.35);
    rim.position.set(-3.0, 2.4, -2.5);
    scene.add(rim);

    for (const cls of CLASS_LIST) {
      const stage = new THREE.Group();
      const opts = getClassGearOptions(cls.id, {
        skin: cls.id === 'warlock' ? 0xcab0bc : 0xd9a679,
        hair: cls.id === 'mage' ? 0xd9d4e8 : 0x1d140e,
        beard: cls.id === 'mage' || cls.id === 'beast_tamer' || cls.id === 'warrior',
      });
      const built = buildHuman(opts);
      built.g.rotation.y = cls.id === 'archer' ? -0.34 : 0.28;

      // Dynamic studio pose per class so signature gear stands out in frame
      if (cls.id === 'swordsman') {
        built.P.armR.rotation.set(-0.95, 0, -0.32);
        built.P.armL.rotation.set(-0.75, 0, 0.35);
      } else if (cls.id === 'mage') {
        built.P.armR.rotation.set(-1.1, 0, -0.22);
        built.P.armL.rotation.set(-0.72, 0, 0.25);
      } else if (cls.id === 'archer') {
        built.P.armL.rotation.set(-1.05, 0.35, 0.25);
        built.P.armR.rotation.set(-0.45, 0, -0.2);
      } else if (cls.id === 'warrior') {
        built.P.armR.rotation.set(-1.25, 0, -0.35);
      } else if (cls.id === 'warlock') {
        built.P.armR.rotation.set(-1.05, 0, -0.28);
      } else if (cls.id === 'single_blade') {
        built.P.armR.rotation.set(-0.95, 0.35, -0.35);
      } else if (cls.id === 'beast_tamer') {
        built.P.armR.rotation.set(-0.8, 0, -0.2);
        const wolf = buildWolf(0x6b665c, 0xfde047);
        wolf.g.position.set(-0.62, 0.28, -0.15);
        wolf.g.rotation.y = 0.25;
        wolf.g.scale.setScalar(0.68);
        stage.add(wolf.g);
      }

      stage.add(built.g);
      scene.add(stage);

      cam.position.set(0.18, 1.56, 2.35);
      cam.lookAt(cls.id === 'beast_tamer' ? -0.12 : 0.02, 1.34, 0);
      renderer.render(scene, cam);

      portraitCache.set(cls.id, compositeStudioFrame(renderer.domElement, cls));
      scene.remove(stage);
    }

    renderer.dispose();
  } catch {
    // Fallback handled lazily inside getClassPortraitUrl
  }
}

export function getClassPortraitUrl(id: CharacterClassType): string {
  if (!renderedAll3D) {
    renderAll3DPortraitsOnce();
  }
  const cached = portraitCache.get(id);
  if (cached) return cached;
  if (typeof document === 'undefined') return '';

  const cls = CLASS_LIST.find((c) => c.id === id) || CLASS_LIST[0];
  const url = compositeStudioFrame(null, cls);
  portraitCache.set(id, url);
  return url;
}
