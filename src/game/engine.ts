import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AU, SFX } from './audio';
import {
  detectDeviceProfile,
  resolveQualityPreset,
  type DeviceProfile,
  type ResolvedQuality,
} from './deviceProfile';
import {
  Actor,
  animWolf,
  buildHorse,
  buildHuman,
  buildCart,
  buildWolf,
  canvasFromDataUrl,
  faceCanvas,
  screamify,
  walkAnim,
  type CartRig,
  type HorseRig,
  type WolfRig,
} from './characters';
import { C, TAU, clamp, lerp, lerpAng, rand, sleep } from './math';
import {
  CITY_R,
  PIT,
  ROYAL,
  addOb,
  buildAllWorlds,
  cityH,
  collideInScene,
  faceTo,
  roadZ,
  winMatShared,
  type GameScene,
} from './world';
import { getClassGearOptions } from './classPortraits';
import { GoblinEnemy, type EnemyKind } from './goblins';
import type {
  ChapterStep,
  CharacterClassType,
  CharacterConfig,
  HudSnapshot,
  MageElement,
  MinimapEntity,
  NameTagItem,
  QualityPreset,
  QuestItem,
  RegisteredHero,
  ResourceItem,
  RoomPlayer,
  SceneId,
  SubtitleState,
} from '../types';

interface AiHeroBot {
  id: string;
  heroName: string;
  actor: Actor;
  classType: CharacterClassType;
  name: string;
  isFriendBot: boolean;
  attackCd: number;
  roamTimer: number;
  roamTarget: { x: number; z: number } | null;
  bubble: string;
  bubbleUntil: number;
}

interface WildBeastEntry {
  id: number;
  name: string;
  food: 'لحم' | 'عشب';
  g: THREE.Group;
  P: WolfRig;
  pos: THREE.Vector3;
  face: number;
  walk: number;
  hp: number;
  maxHp: number;
  hpFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
  attackCd: number;
  wanderTarget: { x: number; z: number } | null;
}

interface TamedBeastEntry {
  id: number;
  name: string;
  g: THREE.Group;
  P: WolfRig;
  pos: THREE.Vector3;
  face: number;
  walk: number;
  hp: number;
  maxHp: number;
  attackCd: number;
}

interface ShadowSpiritEntry {
  g: THREE.Group;
  pos: THREE.Vector3;
  face: number;
  ttl: number;
  attackCd: number;
}

interface ShadowWallEntry {
  mesh: THREE.Mesh;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  ttl: number;
}

interface ProjectileEntry {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  dmg: number;
  col: number;
  aoe: number;
  slow?: boolean;
  fromPlayer?: boolean;
}

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  grav: number;
}

interface RemotePlayerEntry {
  data: RoomPlayer;
  actor: Actor | null;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetFace: number;
  spd: number;
  state: 'stand' | 'sit' | 'lie';
  bubble: string;
  bubbleUntil: number;
  faceApplied?: string;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onSubtitleUpdate: (sub: SubtitleState) => void;
  onNameTagsUpdate: (tags: NameTagItem[]) => void;
  onChapterComplete: () => void;
  onSaveChapterStep: (step: ChapterStep) => void;
  onOpenPortal: () => void;
  onOpenQuestBoard?: () => void;
  onOpenGuildReceptionist?: () => void;
  onSendAttackEmote?: () => void;
  onShowCaveChoices?: (options: { id: string; label: string }[], cb: (id: string) => void) => void;
  onShowClassSelector?: (cb: (cls: CharacterClassType) => void) => void;
  onSendNetState: (
    sceneId: string,
    x: number,
    y: number,
    z: number,
    face: number,
    spd: number,
    state: 'stand' | 'sit' | 'lie'
  ) => void;
}

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const info = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    return /SwiftShader|llvmpipe|Software|ANGLE \(.*SwiftShader/i.test(info);
  } catch {
    return false;
  }
}

export class GameEngine {
  private container: HTMLElement;
  private bloodCanvas: HTMLCanvasElement;
  private cb: EngineCallbacks;

  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private root: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremEnv: THREE.WebGLRenderTarget | null = null;
  private deviceProfile: DeviceProfile;
  private qualityPreset: QualityPreset = 'auto';
  private resolvedQuality: ResolvedQuality = 'high';
  private maxTextureSize = 4096;
  private isWebGL2 = true;
  private isSoftwareGl = false;
  private disposed = false;

  // Sky & global lights
  private skyMat: THREE.ShaderMaterial;
  private sunDisc: THREE.Mesh;
  private moonDisc: THREE.Mesh;
  private stars: THREE.Points;
  private hemi: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private skyGroup: THREE.Group;

  // Worlds
  private scenes: Record<string, GameScene>;
  private cityDoors: { home: { x: number; z: number }; guild: { x: number; z: number } };
  private curScene: GameScene;

  // Player & Stage preview
  private player: Actor | null = null;
  private playerConfig: CharacterConfig;
  private customFaceCanvas: HTMLCanvasElement | null = null;
  private normalFaceCanvas: HTMLCanvasElement | null = null;
  private screamFaceCanvas: HTMLCanvasElement | null = null;
  private playerHasPack = false;
  private selfBubble = '';
  private selfBubbleUntil = 0;

  // Party companions & vehicles
  private party: {
    swordsman: Actor;
    sorceress: Actor;
    tamer: Actor;
    wolf: { g: THREE.Group; P: WolfRig; pos: THREE.Vector3; face: number; walk: number };
    horse: { g: THREE.Group; P: HorseRig };
    cart: { g: THREE.Group; P: CartRig };
  } | null = null;
  private hermit: Actor | null = null;
  private deepCaveStage: 'none' | 'crawl_room1' | 'crawl_to_room2' | 'cutscene' = 'none';
  private deepCaveEpoch = 0;
  private guildMembersAdded = false;
  private guildNpcTalkers: Actor[] = [];
  private aiBots: AiHeroBot[] = [];
  private beacon: THREE.Group;

  // Multiplayer remotes
  private selfId = '';
  private roomLabel = 'عالم مفتوح';
  private onlineCount = 1;
  private remotes = new Map<string, RemotePlayerEntry>();
  private lastNetSync = 0;

  // Particles & City Defense Goblins
  private particles: Particle[] = [];
  private partGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private goblins: GoblinEnemy[] = [];
  private nextGoblinId = 1;
  private cityIntegrity = 100;
  private goblinWave = 0;
  private goblinsSlain = 0;
  private ghoulsSlain = 0;
  private monstersSlain = 0;
  private goldCoins = 0;
  private attackCd = 0;
  private nextWaveCooldown = 0;
  private registeredHeroes: RegisteredHero[] = [];
  private wildBeastRespawns: number[] = [];
  private resourceCounts = new Map<string, ResourceItem>();
  private quests: QuestItem[] = [
    {
      id: 'q_goblins',
      title: 'حماية بوابات عاصمة اللاعبين',
      desc: 'اهزم 5 من الغوبلين والغيلان المغيرة حول البوابات والساحة.',
      progress: 0,
      target: 5,
      rewardGold: 90,
      rewardXp: 130,
      rewardResourceName: 'مورد مسلكك الأساسي',
      rewardResourceCount: 3,
      completed: false,
      claimed: false,
    },
    {
      id: 'q_ghouls',
      title: 'صيد الغيلان الليلية (غوول)',
      desc: 'اقضِ على 2 من الغيلان الشريرة (الغوول) واغنم مواردها النادرة.',
      progress: 0,
      target: 2,
      rewardGold: 160,
      rewardXp: 210,
      rewardResourceName: 'مورد غوول نادر',
      rewardResourceCount: 2,
      completed: false,
      claimed: false,
    },
    {
      id: 'q_monsters',
      title: 'تمشيط البراري والوحوش',
      desc: 'اصطد أو روّض 3 وحوش أو غيلان في أطراف عاصمة اللاعبين.',
      progress: 0,
      target: 3,
      rewardGold: 120,
      rewardXp: 160,
      rewardResourceName: 'مورد مسلكك الأساسي',
      rewardResourceCount: 3,
      completed: false,
      claimed: false,
    },
    {
      id: 'q_king',
      title: 'المثول أمام الملك وحاشيته',
      desc: 'توجّه نحو البلاط الملكي شمالي الساحة الكبرى وتحدّث إلى الملك المعظم.',
      progress: 0,
      target: 1,
      rewardGold: 100,
      rewardXp: 110,
      rewardResourceName: 'مورد مسلكك النادر',
      rewardResourceCount: 1,
      completed: false,
      claimed: false,
    },
  ];

  // Jump Physics
  private jumpY = 0;
  private jumpVel = 0;
  private isGrounded = true;
  private beastJumpY = 0;
  private beastJumpVel = 0;

  // RPG Vitals & All-Class Combat State
  private hp = 120;
  private maxHp = 120;
  private mp = 100;
  private maxMp = 100;
  private level = 1;
  private xp = 0;
  private xpMax = 120;
  private mageElement: MageElement = 'fire';
  private mageElementXp: Record<MageElement, number> = {
    fire: 0,
    lightning: 0,
    ice: 0,
    water: 0,
    wind: 0,
    earth: 0,
    heal: 0,
  };
  private mageChanneling = false;
  private windFlightUntil = 0;
  private archerClimbing = false;
  private climbHeight = 0;
  private warlockSouls = 2;
  private warlockShieldUntil = 0;
  private warlockShieldMesh: THREE.Mesh | null = null;
  private shadowSpirits: ShadowSpiritEntry[] = [];
  private shadowWalls: ShadowWallEntry[] = [];
  private wildBeasts: WildBeastEntry[] = [];
  private tamedBeasts: TamedBeastEntry[] = [];
  private tamerWhistleUntil = 0;
  private tamerWhistleEtaTotal = 0;
  private tamerPossessing = false;
  private drawMode: 'none' | 'mage_lightning' | 'warlock_shadow' = 'none';
  private projectiles: ProjectileEntry[] = [];
  private transientVfx: { mesh: THREE.Object3D; ttl: number; maxTtl: number; grow?: number }[] = [];

  // Camera & Input state
  private keys: Record<string, boolean> = {};
  private virtualMove = { x: 0, z: 0 };
  private virtualSprint = false;
  private deviceMode: 'pc' | 'phone' = 'pc';
  private mouseSensitivity = 1.0;
  private lastMouseCamAt = 0;
  private hoverLookReady = false;
  private lastHoverX = 0;
  private lastHoverY = 0;
  private camYaw = 0;
  private camPitch = 0.25;
  private camDist = 6.2;
  private camPos = new THREE.Vector3(0, 3, 6);
  private camLook = new THREE.Vector3(0, 1.5, 0);
  private camShake = 0;
  private camOverride = false;
  private pointerDown = false;
  private pointerMoved = false;
  private pointerButton = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private chatFocused = false;
  private paused = false;

  // Story & HUD state
  private storyEpoch = 0;
  private inCutscene = false;
  private canSkipCutscene = false;
  private subResolver: (() => void) | null = null;
  private peekPrompt = false;
  private peekHolding = false;
  private peekProgress = 0;
  private eyeOpenness = 1;
  private eyeBlur = 0;
  private vignetteAlpha = 0;
  private letterbox = false;
  private heavyLoad: number | null = null;
  private objectiveTitle = '';
  private objectiveText = '';
  private waypointPos: { x: number; z: number } | null = null;
  private toastTitle = '';
  private toastSub = '';
  private toastUntil = 0;
  private activeZone: { label: string; fn: () => void } | null = null;
  private pitTriggered = false;
  private cartProgress = 0;
  private cartRunning = false;
  private cartSway = 0;
  private stepTimer = 0;
  private breathTimer = 0;
  private stageMode = true;
  private stageLayout: 'menu' | 'creator' = 'menu';

  // Loop & reusable vectors
  private rafId = 0;
  private softTimer = 0;
  private lastTime = performance.now();
  private hudEmitAt = 0;
  private tagEmitAt = 0;
  private lastHudJson = '';
  private lastTagsJson = '';
  private elapsed = 0;
  private readonly _v1 = new THREE.Vector3();
  private readonly _v2 = new THREE.Vector3();
  private readonly _v3 = new THREE.Vector3();
  private readonly _c1 = new THREE.Color();
  private readonly _c2 = new THREE.Color();

  constructor(
    container: HTMLElement,
    bloodCanvas: HTMLCanvasElement,
    initialConfig: CharacterConfig,
    cb: EngineCallbacks
  ) {
    this.container = container;
    this.bloodCanvas = bloodCanvas;
    this.playerConfig = { ...initialConfig };
    this.cb = cb;

    this.deviceProfile = detectDeviceProfile();
    this.deviceMode = this.deviceProfile.deviceMode;
    const preferLite = this.deviceProfile.isLowSpec;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !preferLite,
        powerPreference: preferLite ? 'low-power' : 'high-performance',
        failIfMajorPerformanceCaveat: false,
      });
    } catch {
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: false,
          failIfMajorPerformanceCaveat: false,
          precision: 'mediump',
        });
      } catch {
        throw new Error(
          'تعذّر تشغيل الرسوميات ثلاثية الأبعاد (WebGL) على هذا المتصفح. جرّب تحديث Chrome أو تفعيل تسريع العتاد.'
        );
      }
    }
    this.renderer = renderer;
    this.isSoftwareGl = detectSoftwareWebGL(this.renderer);
    this.isWebGL2 = this.renderer.capabilities.isWebGL2;
    this.maxTextureSize = this.renderer.capabilities.maxTextureSize || 2048;
    this.resolvedQuality = resolveQualityPreset(
      this.qualityPreset,
      this.deviceProfile,
      this.isSoftwareGl,
      this.isWebGL2,
      this.maxTextureSize
    );

    const initW = Math.max(1, container.clientWidth || window.innerWidth || 1280);
    const initH = Math.max(1, container.clientHeight || window.innerHeight || 720);
    this.renderer.setSize(initW, initH);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.root = new THREE.Scene();
    this.root.fog = new THREE.FogExp2(0x8aa8c8, 0.004);

    if (this.resolvedQuality !== 'compat' && !this.isSoftwareGl) {
      try {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.pmremEnv = pmrem.fromScene(new RoomEnvironment(), 0.04);
        pmrem.dispose();
      } catch {
        this.pmremEnv = null;
      }
    }

    this.camera = new THREE.PerspectiveCamera(
      this.deviceMode === 'phone' ? 62 : 54,
      initW / initH,
      0.1,
      900
    );

    if (!this.isSoftwareGl && this.isWebGL2 && this.resolvedQuality !== 'compat') {
      try {
        this.composer = new EffectComposer(this.renderer);
        this.composer.addPass(new RenderPass(this.root, this.camera));
        this.bloomPass = new UnrealBloomPass(
          new THREE.Vector2(initW, initH),
          0.36,
          0.42,
          0.82
        );
        this.composer.addPass(this.bloomPass);
        this.composer.addPass(new OutputPass());
      } catch {
        this.composer = null;
        this.bloomPass = null;
      }
    }

    // Sky dome
    this.skyGroup = new THREE.Group();
    this.root.add(this.skyGroup);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x2d5894) },
        uBot: { value: new THREE.Color(0xc5d8eb) },
        uSun: { value: new THREE.Vector3(0.4, 0.5, 0.3) },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop, uBot, uSun;
        varying vec3 vPos;
        void main() {
          float h = clamp(vPos.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uBot, uTop, pow(clamp(vPos.y, 0.0, 1.0), 0.55));
          float sd = max(dot(normalize(vPos), normalize(uSun)), 0.0);
          col += vec3(1.0, 0.8, 0.55) * pow(sd, 14.0) * 0.35;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(520, 24, 14), this.skyMat);
    this.skyGroup.add(skyMesh);

    this.sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(14, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffe4a0 })
    );
    this.skyGroup.add(this.sunDisc);

    this.moonDisc = new THREE.Mesh(
      new THREE.SphereGeometry(11, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xdce6f5 })
    );
    this.skyGroup.add(this.moonDisc);

    const starPos = new Float32Array(320 * 3);
    for (let i = 0; i < 320; i++) {
      const th = Math.random() * TAU;
      const ph = Math.acos(Math.random() * 0.85 + 0.12);
      const r = 460;
      starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      starPos[i * 3 + 1] = r * Math.cos(ph);
      starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, transparent: true, opacity: 0.7 })
    );
    this.skyGroup.add(this.stars);

    this.hemi = new THREE.HemisphereLight(0xd9e8ff, 0x524432, 0.92);
    this.root.add(this.hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff4db, 1.65);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 220;
    const sc = 75;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.root.add(this.sunLight);
    this.root.add(this.sunLight.target);

    // Cool AAA rim backlight for sculpted silhouette & metallic separation
    this.rimLight = new THREE.DirectionalLight(0x92bfff, 0.72);
    this.rimLight.position.set(-40, 28, -50);
    this.root.add(this.rimLight);

    // Build all worlds
    const built = buildAllWorlds(this.root, {
      onEnterGuild: () => this.enterGuildFromCity(),
      onEnterHouse: () => this.enterHouseFromCity(),
      onExitHouse: () => this.exitHouseToCity(),
      onExitGuild: () => this.exitGuildToCity(),
      onOpenPortal: () => this.cb.onOpenPortal(),
      onOpenQuestBoard: () => this.cb.onOpenQuestBoard?.(),
      onSleepInGuild: () => this.sleepInGuild(),
      onTalkKing: () => this.markKingVisited(),
      onTalkNpc: (actor, name, lines) => this.talkToCityNpc(actor, name, lines),
    });
    this.scenes = built.scenes;
    this.cityDoors = built.cityDoors;

    // Glowing objective beacon for city
    this.beacon = new THREE.Group();
    const beamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.9, 26, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xe8c46a,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beamMesh.position.y = 13;
    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.6, 20),
      new THREE.MeshBasicMaterial({
        color: 0xf4d47c,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7,
      })
    );
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.12;
    this.beacon.add(beamMesh, ringMesh);
    this.beacon.visible = false;
    this.scenes.city.g.add(this.beacon);

    this.curScene = this.scenes.stage;
    this.curScene.g.visible = true;
    this.applyEnvironment(this.curScene);

    this.buildPartyMembers();
    this.rebuildPlayer(this.playerConfig, null, false);
    this.applyQualitySettings();

    this.bindEvents();
    this.resizeBloodCanvas();
    this.scheduleLoop();
  }

  /* ============ Party Creation ============ */
  private buildPartyMembers() {
    const guildSc = this.scenes.guild;
    const roadSc = this.scenes.road;

    const swordsman = new Actor(
      buildHuman({
        skin: 0xd6a47a,
        cloth: 0x8a1e1e,
        pants: 0x35353a,
        armor: 0x9aa0a8,
        metal: true,
        hat: 'helm',
        weapon: 'sword',
        swordC: 0xdce4ee,
        swordL: 1.25,
        shield: 0x454f5e,
        cape: 0x6f1616,
      }),
      -7.4,
      -3.8,
      guildSc
    );
    swordsman.name = 'طارق (السيّاف)';

    const sorceress = new Actor(
      buildHuman({
        skin: 0xebd1ba,
        cloth: 0x4b2170,
        pants: 0x26123b,
        robe: 0x3c175e,
        cape: 0x2a0f44,
        hat: 'witch',
        weapon: 'staff',
        orb: 0xc95aff,
        hairStyle: 'long',
        hair: 0x1a1320,
      }),
      -4.6,
      -3.8,
      guildSc
    );
    sorceress.name = 'مورغانا (الساحرة)';

    const tamer = new Actor(
      buildHuman({
        skin: 0xc99668,
        cloth: 0x395832,
        pants: 0x3c2c1b,
        hairStyle: 'hood',
        hoodC: 0x2b4525,
        beard: true,
        pack: true,
        weapon: 'spear',
      }),
      -6.0,
      -6.3,
      guildSc
    );
    tamer.name = 'كريم (مروّض الوحوش)';

    const wolfBuilt = buildWolf();
    const wolf = {
      g: wolfBuilt.g,
      P: wolfBuilt.P,
      pos: new THREE.Vector3(-4.0, 0, -6.4),
      face: 0.4,
      walk: 0,
    };
    wolf.g.position.copy(wolf.pos);
    wolf.g.rotation.y = wolf.face;
    guildSc.g.add(wolf.g);

    // Guild Receptionist behind counter (مولات النقابة)
    const keeper = new Actor(
      buildHuman({
        skin: 0xe3b893,
        cloth: 0x7c2d12,
        pants: 0x3b1d12,
        robe: 0x6b2128,
        hair: 0x241410,
        hairStyle: 'long',
      }),
      -3,
      -9.3,
      guildSc
    );
    keeper.name = 'مولات النقابة (سلمى)';
    keeper.face = 0;
    addOb(-3, -9.3, 0.7, guildSc);
    guildSc.ints.push({
      x: -3,
      z: -7.1,
      r: 3.4,
      label: 'اسأل مولات النقابة (سلمى) أو افتح المهمات',
      fn: () => this.cb.onOpenGuildReceptionist?.(),
    });

    // Two guild patrons at updated side tables (clear of East staircase)
    const p1 = new Actor(
      buildHuman({ skin: 0xc99a6a, cloth: 0x4a5a7a, hairStyle: 'short' }),
      1.2,
      -3.7,
      guildSc
    );
    p1.setState('sit');
    p1.face = Math.PI;
    const p2 = new Actor(
      buildHuman({ skin: 0xe0b088, cloth: 0x7a4a32, hairStyle: 'cap', beard: true }),
      -2.2,
      6.0,
      guildSc
    );
    p2.setState('sit');
    p2.face = Math.PI;
    this.guildNpcTalkers.push(keeper, p1, p2);

    // Cart & Horse on road scene
    const horse = buildHorse();
    const cart = buildCart();
    roadSc.g.add(horse.g);
    roadSc.g.add(cart.g);

    this.party = { swordsman, sorceress, tamer, wolf, horse, cart };

    // AI Bots controlling Heroes & Friend characters in both Solo & Multiplayer
    this.spawnCityBots();
    this.spawnWildBeastsInCity();
    this.ensureTamerStarterWolf();

    // Old Man (العجوز) in Deep Cave Chamber 2 sitting on carved chair with tea & staff
    const hermitActor = new Actor(
      buildHuman({
        skin: 0xd9b89c,
        cloth: 0x3b2c4a,
        pants: 0x22192d,
        robe: 0x2d203b,
        cape: 0x20152b,
        hairStyle: 'long',
        hair: 0xdce0e8,
        beard: true,
        weapon: 'staff',
        orb: 0xf5c84c,
      }),
      1.9,
      -16.8,
      this.scenes.deep_cave
    );
    hermitActor.name = 'العجوز';
    hermitActor.setState('sit');
    hermitActor.place(1.9, -16.8, faceTo(1.9, -16.8, -1.7, -16.4), 0.12);
    this.hermit = hermitActor;
  }

  private movePartyToScene(targetSc: GameScene) {
    if (!this.party) return;
    const { swordsman, sorceress, tamer, wolf } = this.party;
    for (const a of [swordsman, sorceress, tamer]) {
      if (a.sc !== targetSc) {
        a.sc.acts = a.sc.acts.filter((x) => x !== a);
        a.sc = targetSc;
        targetSc.g.add(a.root);
        targetSc.acts.push(a);
      }
      a.setState('stand');
      a.target = null;
      a.onArrive = null;
      a.P.busy = false;
      a.sy = 0;
    }
    if (wolf.g.parent !== targetSc.g) {
      targetSc.g.add(wolf.g);
    }
    wolf.g.rotation.set(0, wolf.face, 0);
  }

  private spawnCityBots() {
    if (this.aiBots.length > 0) return;
    if (this.registeredHeroes.length > 0) {
      this.syncRegisteredHeroes(this.registeredHeroes);
      return;
    }
    const fallbackHeroes: RegisteredHero[] = [
      { id: 'bot_tariq', displayName: 'طارق الأطلسي', classType: 'swordsman', hairStyle: 'short', hairColor: '#1f1610', skinColor: '#d6a47a', tunicColor: '#29487a', beard: true, updatedAt: 1 },
      { id: 'bot_karim', displayName: 'كريم المروّض', classType: 'beast_tamer', hairStyle: 'short', hairColor: '#4a3220', skinColor: '#c99668', tunicColor: '#395832', beard: true, updatedAt: 2 },
      { id: 'bot_morgana', displayName: 'ليلى الشهباء', classType: 'mage', hairStyle: 'long', hairColor: '#3a1a28', skinColor: '#ebd1ba', tunicColor: '#4b2170', beard: false, updatedAt: 3 },
      { id: 'bot_warrior', displayName: 'حمزة الجبار', classType: 'warrior', hairStyle: 'bald', hairColor: '#1a1a1a', skinColor: '#c48d62', tunicColor: '#7a2c24', beard: true, updatedAt: 4 },
      { id: 'bot_archer', displayName: 'يوسف الصياد', classType: 'archer', hairStyle: 'cap', hairColor: '#2a1a10', skinColor: '#cfa074', tunicColor: '#2f5d3a', beard: false, updatedAt: 5 },
      { id: 'bot_warlock', displayName: 'سلمى الشفق', classType: 'warlock', hairStyle: 'long', hairColor: '#1a1524', skinColor: '#d2b4c4', tunicColor: '#301d4a', beard: false, updatedAt: 6 },
    ];
    this.syncRegisteredHeroes(fallbackHeroes);
  }

  public syncRegisteredHeroes(heroes: RegisteredHero[]) {
    this.registeredHeroes = heroes;
    const citySc = this.scenes.city;
    // Clear existing bots cleanly
    for (const bot of this.aiBots) {
      bot.actor.sc.g.remove(bot.actor.root);
      bot.actor.sc.acts = bot.actor.sc.acts.filter((a) => a !== bot.actor);
    }
    this.aiBots = [];

    const selfName = (this.playerConfig?.displayName || '').trim().toLowerCase();
    // Exclude active player's own duplicate unless fewer than 2 heroes exist
    const filtered = heroes.filter((h) => h.displayName.trim().toLowerCase() !== selfName);
    const chosen = (filtered.length > 0 ? filtered : heroes).slice(0, 14);

    chosen.forEach((hero, idx) => {
      const angle = (idx / Math.max(1, chosen.length)) * TAU + 0.35;
      const dist = 16 + (idx % 4) * 32;
      const sx = Math.cos(angle) * dist;
      const sz = Math.sin(angle) * dist;
      const actor = new Actor(
        buildHuman(
          getClassGearOptions(hero.classType, {
            skin: hero.skinColor || '#d9a679',
            hair: hero.hairColor || '#2a1a10',
            hairStyle: hero.hairStyle || 'short',
            cloth: hero.tunicColor || '#7a6a4a',
            beard: hero.beard,
          })
        ),
        sx,
        sz,
        citySc
      );
      if (hero.faceThumb) {
        canvasFromDataUrl(hero.faceThumb)
          .then((canvas) => {
            if (!this.disposed) {
              actor.P.faceTex.image = canvas;
              actor.P.faceTex.needsUpdate = true;
            }
          })
          .catch(() => {});
      }
      const label = `${hero.displayName} [روبوت]`;
      actor.name = label;
      const isFriendBot = idx < 4;
      this.aiBots.push({
        id: `reg_${hero.id}_${idx}`,
        heroName: hero.displayName,
        actor,
        classType: hero.classType,
        name: label,
        isFriendBot,
        attackCd: 0.4 + Math.random() * 0.6,
        roamTimer: Math.random() * 3,
        roamTarget: null,
        bubble: isFriendBot
          ? `شخصية ${hero.displayName} تقاتل معك بالذكاء الاصطناعي!`
          : 'أحرس شوارع وبوابات عاصمة اللاعبين!',
        bubbleUntil: 0,
      });
    });
  }

  private spawnWildMonsterOne(idx: number, outsideGate = false) {
    const citySc = this.scenes.city;
    const templates: { name: string; food: 'لحم' | 'عشب'; fur: number; eye: number }[] = [
      { name: 'ذئب البراري', food: 'لحم', fur: 0x6b665c, eye: 0xfde047 },
      { name: 'ذئب الأطلس الرمادي', food: 'لحم', fur: 0x8a857b, eye: 0x7ef2ff },
      { name: 'أيل الجبل البري', food: 'عشب', fur: 0x8b5e3c, eye: 0xa3e635 },
      { name: 'ذئب الظلال', food: 'لحم', fur: 0x3b3834, eye: 0xff8a3d },
      { name: 'وحش الغابة الشرقية', food: 'لحم', fur: 0x4f3d30, eye: 0xf43f5e },
      { name: 'ضبع الأسوار', food: 'لحم', fur: 0x5c5346, eye: 0xf97316 },
    ];
    const s = templates[idx % templates.length];
    const ang = (idx / 6) * TAU + Math.random() * 0.6;
    const dist = outsideGate ? CITY_R + 14 + Math.random() * 24 : 38 + (idx % 3) * 38 + Math.random() * 16;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const built = buildWolf(s.fur, s.eye);
    const hpBarGroup = new THREE.Group();
    hpBarGroup.position.set(0, 2.15, 0);
    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x151210, side: THREE.DoubleSide })
    );
    const hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.88, 0.08),
      new THREE.MeshBasicMaterial({ color: C(0x34d399), side: THREE.DoubleSide })
    );
    hpFill.position.z = 0.01;
    hpBarGroup.add(bg, hpFill);
    built.g.add(hpBarGroup);
    const y = citySc.h(x, z);
    built.g.position.set(x, y, z);
    citySc.g.add(built.g);
    this.wildBeasts.push({
      id: 100 + idx + Math.floor(Math.random() * 10000),
      name: s.name,
      food: s.food,
      g: built.g,
      P: built.P,
      pos: new THREE.Vector3(x, y, z),
      face: Math.random() * TAU,
      walk: Math.random() * 5,
      hp: 100,
      maxHp: 100,
      hpFill,
      hpBarGroup,
      attackCd: 0,
      wanderTarget: null,
    });
  }

  private spawnWildBeastsInCity() {
    if (this.wildBeasts.length > 0) return;
    for (let i = 0; i < 6; i++) {
      this.spawnWildMonsterOne(i, i >= 4);
    }
  }

  private ensureTamerStarterWolf() {
    if (this.tamedBeasts.length > 0) return;
    const citySc = this.scenes.city;
    const built = buildWolf(0x6b665c, 0xfde047);
    const y = citySc.h(3, 14);
    built.g.position.set(3, y, 14);
    built.g.visible = false;
    citySc.g.add(built.g);
    this.tamedBeasts.push({
      id: 1,
      name: 'ذيب (رفيقك)',
      g: built.g,
      P: built.P,
      pos: new THREE.Vector3(3, y, 14),
      face: 0,
      walk: 0,
      hp: 130,
      maxHp: 130,
      attackCd: 0,
    });
  }

  /* ============ Events & Lifecycle ============ */
  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    AU.init();
    this.keys[e.code] = true;

    if (e.code === 'KeyF') {
      if (this.activeZone && !this.inCutscene) {
        SFX.click();
        this.activeZone.fn();
      }
    } else if (e.code === 'KeyE') {
      if (!this.inCutscene && !this.stageMode && this.curScene.id === 'city') {
        this.performAttack();
      }
    } else if (e.code === 'Digit1') {
      this.triggerClassSkill(1);
    } else if (e.code === 'Digit2') {
      this.triggerClassSkill(2);
    } else if (e.code === 'Digit3') {
      this.triggerClassSkill(3);
    } else if (e.code === 'KeyC') {
      if (this.playerConfig.classType === 'archer' && !this.inCutscene && !this.stageMode) {
        this.toggleClimb();
      }
    } else if (e.code === 'KeyT') {
      if (this.playerConfig.classType === 'beast_tamer' && !this.inCutscene && !this.stageMode) {
        this.tameNearestBeast();
      }
    } else if (e.code === 'Space') {
      if (this.peekPrompt) {
        this.peekHolding = true;
      } else if (this.subResolver) {
        e.preventDefault();
        this.advanceSubtitle();
      } else if (!this.inCutscene && !this.stageMode && !this.paused && !this.chatFocused) {
        e.preventDefault();
        this.triggerJump();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
    if (e.code === 'Space') {
      this.peekHolding = false;
    }
  };

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private releasePointerLockSafe() {
    try {
      if (typeof document !== 'undefined' && document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // ignore
    }
  }

  private onPointerDown = (e: PointerEvent) => {
    AU.init();
    if (this.drawMode !== 'none') return;
    this.pointerDown = true;
    this.pointerMoved = false;
    this.pointerButton = e.button;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (
      this.deviceMode === 'pc' &&
      !this.stageMode &&
      !this.inCutscene &&
      !this.paused &&
      !this.chatFocused &&
      e.target === this.renderer.domElement &&
      e.button === 0
    ) {
      try {
        const res = this.renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // Fallback hover/drag camera stays active seamlessly inside iframes
      }
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.drawMode !== 'none') return;
    const locked = typeof document !== 'undefined' && document.pointerLockElement === this.renderer.domElement;
    if (locked) {
      if (!this.camOverride && !this.paused && !this.stageMode && !this.inCutscene) {
        this.camYaw -= e.movementX * 0.0042 * this.mouseSensitivity;
        this.camPitch = clamp(this.camPitch + e.movementY * 0.0036 * this.mouseSensitivity, -0.35, 1.05);
        this.lastMouseCamAt = performance.now();
      }
      return;
    }

    if (!this.pointerDown) {
      if (
        this.deviceMode === 'pc' &&
        !this.stageMode &&
        !this.inCutscene &&
        !this.paused &&
        !this.chatFocused &&
        !this.camOverride &&
        e.target === this.renderer.domElement
      ) {
        if (!this.hoverLookReady) {
          this.hoverLookReady = true;
          this.lastHoverX = e.clientX;
          this.lastHoverY = e.clientY;
          return;
        }
        const hdx = e.clientX - this.lastHoverX;
        const hdy = e.clientY - this.lastHoverY;
        this.lastHoverX = e.clientX;
        this.lastHoverY = e.clientY;
        if (Math.abs(hdx) + Math.abs(hdy) < 120) {
          this.camYaw -= hdx * 0.004 * this.mouseSensitivity;
          this.camPitch = clamp(this.camPitch + hdy * 0.0033 * this.mouseSensitivity, -0.35, 1.05);
          this.lastMouseCamAt = performance.now();
        }
      } else {
        this.hoverLookReady = false;
      }
      return;
    }

    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (Math.abs(dx) + Math.abs(dy) > 2) this.pointerMoved = true;
    if (this.stageMode && this.player) {
      this.player.face += dx * 0.01;
      return;
    }
    if (!this.camOverride) {
      this.camYaw -= dx * 0.0055 * this.mouseSensitivity;
      this.camPitch = clamp(this.camPitch + dy * 0.0045 * this.mouseSensitivity, -0.32, 1.0);
      this.lastMouseCamAt = performance.now();
    }
  };

  private onPointerUp = (e?: PointerEvent) => {
    if (this.drawMode !== 'none') {
      this.pointerDown = false;
      return;
    }
    if (this.pointerDown && !this.pointerMoved) {
      const btn = typeof e?.button === 'number' ? e.button : this.pointerButton;
      if (btn === 0) {
        if (this.subResolver && !this.peekPrompt) {
          this.advanceSubtitle();
        } else if (!this.inCutscene && !this.stageMode && this.curScene.id === 'city') {
          this.performAttack();
        }
      }
    }
    this.pointerDown = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.stageMode || this.camOverride) return;
    this.camDist = clamp(this.camDist + e.deltaY * 0.0035, 2.8, 11.5);
  };

  private onResize = () => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth || 1);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight || 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.bloomPass?.resolution.set(w, h);
    this.resizeBloodCanvas();
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private onContextRestored = () => {
    this.onResize();
  };

  private onTouchStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) return;
    AU.init();
    this.pointerDown = true;
    this.pointerMoved = false;
    this.lastPointerX = e.touches[0].clientX;
    this.lastPointerY = e.touches[0].clientY;
  };

  private onTouchMove = (e: TouchEvent) => {
    if (!this.pointerDown || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - this.lastPointerX;
    const dy = e.touches[0].clientY - this.lastPointerY;
    this.lastPointerX = e.touches[0].clientX;
    this.lastPointerY = e.touches[0].clientY;
    if (Math.abs(dx) + Math.abs(dy) > 2) this.pointerMoved = true;
    if (this.stageMode && this.player) {
      this.player.face += dx * 0.01;
      return;
    }
    if (!this.camOverride) {
      this.camYaw -= dx * 0.006;
      this.camPitch = clamp(this.camPitch + dy * 0.005, -0.35, 1.05);
    }
  };

  private onTouchEnd = () => {
    if (this.pointerDown && !this.pointerMoved && this.subResolver && !this.peekPrompt) {
      this.advanceSubtitle();
    }
    this.pointerDown = false;
  };

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    const dom = this.renderer.domElement;
    const hasPointer =
      typeof window !== 'undefined' &&
      typeof (window as unknown as { PointerEvent?: unknown }).PointerEvent === 'function';
    if (hasPointer) {
      dom.addEventListener('pointerdown', this.onPointerDown);
      window.addEventListener('pointermove', this.onPointerMove);
      window.addEventListener('pointerup', this.onPointerUp);
    } else {
      dom.addEventListener('touchstart', this.onTouchStart, { passive: true });
      window.addEventListener('touchmove', this.onTouchMove, { passive: true });
      window.addEventListener('touchend', this.onTouchEnd);
    }
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  private resizeBloodCanvas() {
    this.bloodCanvas.width = this.container.clientWidth || window.innerWidth;
    this.bloodCanvas.height = this.container.clientHeight || window.innerHeight;
  }

  public dispose() {
    this.disposed = true;
    this.storyEpoch++;
    this.releasePointerLockSafe();
    if (this.rafId) cancelAnimationFrame(this.rafId);
    if (this.softTimer) clearTimeout(this.softTimer);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('touchmove', this.onTouchMove);
    window.removeEventListener('touchend', this.onTouchEnd);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('touchstart', this.onTouchStart);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.pmremEnv?.dispose();
    this.composer?.dispose();
    this.partGeo.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }

  /* ============ Public Controls for UI ============ */
  public setPaused(p: boolean) {
    this.paused = p;
    if (p) this.releasePointerLockSafe();
  }

  public setChatFocused(f: boolean) {
    this.chatFocused = f;
    if (f) this.releasePointerLockSafe();
  }

  public setMouseSensitivity(v: number) {
    this.mouseSensitivity = clamp(v, 0.3, 2.5);
  }

  public setMageElement(el: MageElement) {
    this.mageElement = el;
    SFX.click();
    const labels: Record<MageElement, string> = {
      fire: 'عنصر النار',
      lightning: 'عنصر البرق',
      ice: 'عنصر الجليد',
      water: 'عنصر الماء',
      wind: 'عنصر الهواء والطيران',
      earth: 'عنصر الأرض',
      heal: 'سحر الشفاء',
    };
    this.showToast(`كتاب السحر: ${labels[el]}`, 'تم تفعيل التعويذة المختارة', 1600);
  }

  public setDrawMode(mode: 'none' | 'mage_lightning' | 'warlock_shadow') {
    this.drawMode = mode;
    if (mode !== 'none') {
      this.releasePointerLockSafe();
    }
  }

  public toggleClimb() {
    if (this.playerConfig.classType !== 'archer' || !this.player || this.curScene.id !== 'city') return;
    this.archerClimbing = !this.archerClimbing;
    SFX.click();
    if (this.archerClimbing) {
      this.showToast('وضع التسلق مفعّل', 'تحرك للأعلى أو اضغط [C] للهبوط — ضرر السهام +35% من المرتفعات!', 2200);
    }
  }

  public tameNearestBeast() {
    if (this.playerConfig.classType !== 'beast_tamer' || !this.player || this.curScene.id !== 'city') return;
    const found = this.findNearestWildBeast();
    if (!found) {
      this.showToast('لا يوجد وحش بري قريب', 'اقترب من الذئب أو الأيل البري وأضعف صحته أقل من 50%', 2000);
      return;
    }
    if (found.hp / found.maxHp > 0.55) {
      this.showToast(`${found.name} لا يزال قوياً!`, 'أضعفه أولاً بالضرب حتى تنخفض صحته دون 50% ثم قدّم له ' + found.food, 2300);
      return;
    }
    // Tame!
    this.wildBeasts = this.wildBeasts.filter((w) => w.id !== found.id);
    found.hpBarGroup.visible = false;
    this.tamedBeasts.push({
      id: found.id,
      name: `${found.name} (مروّض)`,
      g: found.g,
      P: found.P,
      pos: found.pos.clone(),
      face: found.face,
      walk: found.walk,
      hp: found.maxHp,
      maxHp: found.maxHp,
      attackCd: 0,
    });
    this.wildBeastRespawns.push(performance.now() + 12000);
    this.monstersSlain++;
    this.incrementQuestProgress('q_monsters', 1);
    this.awardClassResources(this.playerConfig.classType, 'beast');
    SFX.heal();
    this.grantXp(45);
    this.emitParticles(found.pos.x, found.pos.y + 1.0, found.pos.z, 0x34d399, 28, 4.2, 0.2);
    this.showToast(`تم ترويض ${found.name} بنجاح!`, `قدّمت له (${found.food}) فأصبح رفيقك المخلص ونلت موارد المروّض`, 3000);
  }

  public submitDrawnStroke(points: { nx: number; ny: number }[]) {
    const mode = this.drawMode;
    this.drawMode = 'none';
    if (!this.player || this.curScene.id !== 'city' || points.length < 2) return;

    const ray = new THREE.Raycaster();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.player.pos.y);
    const worldPts: THREE.Vector3[] = [];
    for (const pt of points) {
      const ndc = new THREE.Vector2(pt.nx * 2 - 1, -(pt.ny * 2 - 1));
      ray.setFromCamera(ndc, this.camera);
      const hit = new THREE.Vector3();
      if (ray.ray.intersectPlane(groundPlane, hit)) {
        const dx = hit.x - this.player.pos.x;
        const dz = hit.z - this.player.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 38) {
          hit.x = this.player.pos.x + (dx / d) * 38;
          hit.z = this.player.pos.z + (dz / d) * 38;
        }
        hit.y = this.curScene.h(hit.x, hit.z);
        worldPts.push(hit);
      }
    }
    if (worldPts.length === 0) return;

    if (mode === 'mage_lightning') {
      if (this.mp < 24) {
        this.showToast('المانا غير كافية!', 'تحتاج 24 نقطة مانا لرسم الصواعق', 1800);
        return;
      }
      this.mp = Math.max(0, this.mp - 24);
      this.mageChanneling = true;
      window.setTimeout(() => {
        if (this.disposed) return;
        this.mageChanneling = false;
        const step = Math.max(1, Math.floor(worldPts.length / 5));
        for (let i = 0; i < worldPts.length; i += step) {
          this.spawnSkyLightning(worldPts[i].x, worldPts[i].z, 76);
        }
        this.addMageSchoolXp('lightning', 32);
      }, 450);
      this.showToast('رسم الصواعق في السماء!', 'تنزل الصواعق من السحب نحو المسار المرسوم...', 1800);
    } else if (mode === 'warlock_shadow') {
      if (this.mp < 22) {
        this.showToast('طاقة الظل غير كافية!', 'تحتاج 22 مانا لرسم جدار أو سلاح الظل', 1800);
        return;
      }
      this.mp = Math.max(0, this.mp - 22);
      const p0 = worldPts[0];
      const p1 = worldPts[worldPts.length - 1];
      const span = p0.distanceTo(p1);
      if (span >= 3.0) {
        // Draw a physical Shadow Wall barrier that blocks & damages goblins
        const midX = (p0.x + p1.x) * 0.5;
        const midZ = (p0.z + p1.z) * 0.5;
        const wallY = this.curScene.h(midX, midZ);
        const ang = Math.atan2(p1.x - p0.x, p1.z - p0.z);
        const wallMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.65, 2.7, Math.min(14, span)),
          new THREE.MeshBasicMaterial({ color: C(0x164a3b), transparent: true, opacity: 0.78 })
        );
        wallMesh.position.set(midX, wallY + 1.35, midZ);
        wallMesh.rotation.y = ang;
        this.curScene.g.add(wallMesh);
        this.shadowWalls.push({ mesh: wallMesh, x1: p0.x, z1: p0.z, x2: p1.x, z2: p1.z, ttl: 14 });
        SFX.shadow();
        this.emitParticles(midX, wallY + 1.2, midZ, 0x3dffa0, 26, 4.0, 0.2);
        this.showToast('جدار الظل مرسوم!', 'جدار الظل يصد الغوبلين ويمزق من يقترب منه لـ 14ث', 2200);
      } else {
        // Draw a devastating giant Shadow Weapon blade strike
        const target = p1;
        const swordMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.16, 4.8),
          new THREE.MeshBasicMaterial({ color: C(0x3dffa0), transparent: true, opacity: 0.9 })
        );
        const ty = this.curScene.h(target.x, target.z) + 1.2;
        swordMesh.position.set(target.x, ty, target.z);
        swordMesh.rotation.y = this.player.face;
        this.curScene.g.add(swordMesh);
        this.transientVfx.push({ mesh: swordMesh, ttl: 0.55, maxTtl: 0.55, grow: 1.4 });
        SFX.shadow();
        SFX.katana();
        this.damageGoblinsInRadius(target.x, target.z, 4.8, 74, 0x3dffa0);
        this.showToast('سلاح الظل القاطع!', 'استدعيت نصلاً ظلامياً سحق الغوبلين!', 2000);
      }
    }
  }

  public triggerClassSkill(slot: 1 | 2 | 3) {
    if (!this.player || this.inCutscene || this.stageMode || this.curScene.id !== 'city') return;
    const cls = this.playerConfig.classType;
    const now = performance.now();

    if (cls === 'mage') {
      if (slot === 1) {
        this.setDrawMode(this.drawMode === 'mage_lightning' ? 'none' : 'mage_lightning');
      } else if (slot === 2) {
        // Wind Flight boost
        if (this.mp < 18) return;
        this.mp -= 18;
        this.windFlightUntil = now + 3800;
        this.addMageSchoolXp('wind', 24);
        SFX.levitate();
        this.emitParticles(this.player.pos.x, this.player.pos.y + 0.5, this.player.pos.z, 0x7fe8c8, 22, 3.6, -0.4);
        this.showToast('طيران الرياح!', 'تحلق في الهواء بسرعة عالية لـ 3.8ث', 1800);
      } else if (slot === 3) {
        // Heal spell
        if (this.mp < 20) return;
        this.mp -= 20;
        this.hp = Math.min(this.maxHp, this.hp + 34);
        this.addMageSchoolXp('heal', 26);
        SFX.heal();
        this.emitParticles(this.player.pos.x, this.player.pos.y + 1.1, this.player.pos.z, 0x4ade80, 22, 3.0, -0.35);
      }
      return;
    }

    if (cls === 'warlock') {
      if (slot === 1) {
        if (this.warlockSouls <= 0 && this.mp < 20) {
          this.showToast('لا توجد أرواح كافية!', 'اقتل الغوبلين لجمع الأرواح ثم استدعِ جيش الظل', 2000);
          return;
        }
        if (this.warlockSouls > 0) this.warlockSouls--;
        else this.mp -= 20;
        this.summonShadowSpirit();
      } else if (slot === 2) {
        if (this.mp < 16) return;
        this.mp -= 16;
        this.warlockShieldUntil = now + 8500;
        SFX.shadow();
        this.emitParticles(this.player.pos.x, this.player.pos.y + 1.1, this.player.pos.z, 0x3dffa0, 20, 3.2, 0.2);
        this.showToast('درع الظل!', 'تحيط بك هالة ظل تمتص 65% من الضرر لـ 8.5ث', 2000);
      } else if (slot === 3) {
        this.setDrawMode(this.drawMode === 'warlock_shadow' ? 'none' : 'warlock_shadow');
      }
      return;
    }

    if (cls === 'beast_tamer') {
      if (slot === 1) {
        // Whistle summoning all tamed beasts in < 10 seconds based on distance!
        let maxDist = 4;
        for (const b of this.tamedBeasts) {
          maxDist = Math.max(maxDist, Math.hypot(b.pos.x - this.player.pos.x, b.pos.z - this.player.pos.z));
        }
        const eta = clamp(maxDist / 11, 1.2, 9.2);
        this.tamerWhistleEtaTotal = eta;
        this.tamerWhistleUntil = now + eta * 1000;
        SFX.whistle();
        SFX.horn();
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.5, 0.85, 24),
          new THREE.MeshBasicMaterial({ color: C(0x2dd4bf), side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(this.player.pos.x, this.player.pos.y + 0.25, this.player.pos.z);
        this.curScene.g.add(ring);
        this.transientVfx.push({ mesh: ring, ttl: 0.75, maxTtl: 0.75, grow: 7.5 });
        this.showToast(`صفارة الاستدعاء!`, `الوحوش تلبي نداءك خلال ${eta.toFixed(1)} ثانية`, 2200);
      } else if (slot === 2) {
        this.tamerPossessing = !this.tamerPossessing;
        SFX.shadow();
        this.showToast(
          this.tamerPossessing ? 'انتقال الجسد للوحش!' : 'العودة لجسدك',
          this.tamerPossessing ? 'أنت الآن تتحكم بالذئب مباشرة — اضغط للعض والقفز!' : 'استعدت التحكم بشخصية المروّض',
          2200
        );
      } else if (slot === 3) {
        if (this.mp < 24) {
          this.showToast('المانا غير كافية!', 'تحتاج 24 مانا لسحر الشفاء الكبير', 1800);
          return;
        }
        this.mp -= 24;
        this.hp = Math.min(this.maxHp, this.hp + 58);
        for (const b of this.tamedBeasts) b.hp = b.maxHp;
        SFX.heal();
        this.emitParticles(this.player.pos.x, this.player.pos.y + 1.2, this.player.pos.z, 0x34d399, 34, 4.2, -0.35);
        this.showToast('سحر الشفاء الكبير!', 'استعدت +58 صحة وشُفيت جميع حيواناتك بالكامل', 2200);
      }
      return;
    }

    if (cls === 'warrior') {
      if (this.mp < 18) return;
      this.mp -= 18;
      this.animateEmote(this.player, 'attack');
      SFX.hammer();
      this.camShake = Math.max(this.camShake, 0.85);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.1, 0.14, 8, 24),
        new THREE.MeshBasicMaterial({ color: C(0xf87171), transparent: true, opacity: 0.85 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(this.player.pos.x, this.player.pos.y + 0.2, this.player.pos.z);
      this.curScene.g.add(ring);
      this.transientVfx.push({ mesh: ring, ttl: 0.5, maxTtl: 0.5, grow: 5.5 });
      this.emitParticles(this.player.pos.x, this.player.pos.y + 0.4, this.player.pos.z, 0x9ca3af, 26, 6.2, 1.8);
      this.damageGoblinsInRadius(this.player.pos.x, this.player.pos.z, 6.8, 72, 0xf87171);
      return;
    }

    if (cls === 'archer') {
      this.toggleClimb();
      return;
    }

    // Swordsman & Single Blade special dash/whirlwind
    if (this.mp < 15) return;
    this.mp -= 15;
    this.animateEmote(this.player, 'attack');
    if (cls === 'single_blade') {
      SFX.katana();
      const fx = Math.sin(this.player.face);
      const fz = Math.cos(this.player.face);
      this.player.pos.x += fx * 4.5;
      this.player.pos.z += fz * 4.5;
      collideInScene(this.player.pos, 0.52, this.curScene);
      this.damageGoblinsInRadius(this.player.pos.x, this.player.pos.z, 4.6, 80, 0xfbbf24);
    } else {
      SFX.slash();
      this.damageGoblinsInRadius(this.player.pos.x, this.player.pos.z, 5.2, 65, 0x6fe3ff);
    }
  }

  public setPeekHolding(holding: boolean) {
    AU.init();
    this.peekHolding = holding;
  }

  public setVirtualMove(x: number, z: number) {
    this.virtualMove.x = clamp(x, -1, 1);
    this.virtualMove.z = clamp(z, -1, 1);
  }

  public setVirtualSprint(s: boolean) {
    this.virtualSprint = s;
  }

  public setDeviceMode(mode: 'pc' | 'phone') {
    this.deviceMode = mode;
    this.camera.fov = mode === 'phone' ? 62 : 56;
    this.camera.updateProjectionMatrix();
    this.applyQualitySettings();
  }

  public setQualityPreset(preset: QualityPreset): ResolvedQuality {
    this.qualityPreset = preset;
    this.resolvedQuality = resolveQualityPreset(
      preset,
      this.deviceProfile,
      this.isSoftwareGl,
      this.isWebGL2,
      this.maxTextureSize
    );
    this.applyQualitySettings();
    return this.resolvedQuality;
  }

  public getResolvedQuality(): ResolvedQuality {
    return this.resolvedQuality;
  }

  private applyQualitySettings() {
    const q = this.resolvedQuality;
    const rawDpr = window.devicePixelRatio || 1;
    const dpr =
      this.isSoftwareGl || q === 'compat'
        ? 1
        : q === 'balanced'
        ? Math.min(rawDpr, 1.35)
        : Math.min(rawDpr, this.deviceMode === 'phone' ? 1.5 : 1.85);
    this.renderer.setPixelRatio(dpr);

    const w = Math.max(1, this.container.clientWidth || window.innerWidth || 1);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight || 1);
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.bloomPass?.resolution.set(w, h);

    const enableShadows = !this.isSoftwareGl && q !== 'compat' && !this.curScene?.indoor;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && q !== 'compat';
    this.sunLight.castShadow = enableShadows;
    if (enableShadows) {
      const sz = q === 'high' && this.deviceMode === 'pc' ? 2048 : 1024;
      if (this.sunLight.shadow.mapSize.x !== sz) {
        this.sunLight.shadow.mapSize.set(sz, sz);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    if (q === 'compat' || this.isSoftwareGl) {
      this.root.environment = null;
    } else {
      if (!this.pmremEnv) {
        try {
          const pmrem = new THREE.PMREMGenerator(this.renderer);
          this.pmremEnv = pmrem.fromScene(new RoomEnvironment(), 0.04);
          pmrem.dispose();
        } catch {
          this.pmremEnv = null;
        }
      }
      this.root.environment = this.pmremEnv?.texture ?? null;
      (this.root as THREE.Scene & { environmentIntensity?: number }).environmentIntensity =
        q === 'high' ? 0.34 : 0.22;
    }

    if (this.bloomPass) {
      this.bloomPass.strength = q === 'high' ? 0.32 : 0.18;
    }
  }

  public triggerInteraction() {
    AU.init();
    if (this.activeZone && !this.inCutscene) {
      SFX.click();
      this.activeZone.fn();
    }
  }

  public advanceSubtitle() {
    if (this.subResolver) {
      const fn = this.subResolver;
      this.subResolver = null;
      fn();
    }
  }

  public skipCurrentCutscene() {
    this.storyEpoch++;
    this.subResolver = null;
    this.inCutscene = false;
    this.canSkipCutscene = false;
    this.letterbox = false;
    this.camOverride = false;
    this.peekPrompt = false;
    this.peekHolding = false;
    this.eyeOpenness = 1;
    this.eyeBlur = 0;
    this.vignetteAlpha = 0;
    this.cartRunning = false;
    this.clearBlood();
    this.cb.onSubtitleUpdate({ visible: false, speaker: '', text: '' });

    if (this.curScene.id === 'house') {
      if (this.player) {
        this.player.setState('stand');
        this.player.place(-1.4, -1.6, 0);
      }
      this.objectiveTitle = 'اخرج من بيتك';
      this.objectiveText = 'اتجه نحو الباب الأمامي واضغط [F] للخروج إلى المدينة.';
      this.waypointPos = { x: 0, z: 2.1 };
    } else if (this.curScene.id === 'guild') {
      this.finishGuildToCart();
    } else if (this.curScene.id === 'road') {
      this.startCaveSequence();
    } else if (this.curScene.id === 'cave') {
      this.deepCaveEpoch = this.storyEpoch;
      this.runDeepCaveEncounter(this.storyEpoch);
    } else if (this.curScene.id === 'deep_cave') {
      this.deepCaveStage = 'cutscene';
      this.runChamber2OldManCutscene(this.storyEpoch);
    }
  }

  public setStageLayout(layout: 'menu' | 'creator') {
    this.stageLayout = layout;
  }

  public updateCreatorPreview(
    config: CharacterConfig,
    customFace: HTMLCanvasElement | null,
    layout?: 'menu' | 'creator'
  ) {
    this.stageMode = true;
    if (layout) this.stageLayout = layout;
    this.storyEpoch++;
    this.inCutscene = false;
    this.camOverride = false;
    this.letterbox = false;
    this.eyeOpenness = 1;
    this.eyeBlur = 0;
    this.vignetteAlpha = 0;
    this.heavyLoad = null;
    this.clearBlood();
    this.switchScene('stage');
    this.rebuildPlayer(config, customFace, false);
    if (this.player) {
      this.player.place(0, 0, 0, 0.33);
    }
  }

  public startStoryFrom(
    step: ChapterStep,
    config: CharacterConfig,
    customFace: HTMLCanvasElement | null
  ) {
    this.stageMode = false;
    this.playerConfig = { ...config };
    this.customFaceCanvas = customFace;
    this.storyEpoch++;
    this.clearBlood();
    this.cb.onSubtitleUpdate({ visible: false, speaker: '', text: '' });

    if (step === 'city') {
      this.enterCityAtDoor('home');
      return;
    }
    if (step === 'guild') {
      this.enterGuildFromCity();
      return;
    }
    if (step === 'cart') {
      this.startCartSequence();
      return;
    }
    if (step === 'cave') {
      this.startCaveSequence();
      return;
    }
    if (step === 'complete') {
      this.enterCityFreeRoam();
      return;
    }
    // Default: start Chapter 1 from waking up in house
    this.startHouseWakeup();
  }

  public enterCityFreeRoam() {
    this.stageMode = false;
    this.storyEpoch++;
    this.inCutscene = false;
    this.canSkipCutscene = false;
    this.camOverride = false;
    this.letterbox = false;
    this.peekPrompt = false;
    this.heavyLoad = null;
    this.eyeOpenness = 1;
    this.eyeBlur = 0;
    this.vignetteAlpha = 0;
    this.cartRunning = false;
    this.archerClimbing = false;
    this.climbHeight = 0;
    this.tamerPossessing = false;
    this.drawMode = 'none';
    this.clearBlood();
    this.cb.onSubtitleUpdate({ visible: false, speaker: '', text: '' });

    this.playerConfig.chapterStep = 'complete';
    this.switchScene('city');
    this.rebuildPlayer(this.playerConfig, this.customFaceCanvas, false);
    this.syncClassVitals();
    if (this.player) {
      this.player.setState('stand');
      this.player.place(0, 12, 0);
    }
    this.camYaw = 0;
    this.camPitch = 0.28;
    this.camDist = 6.5;
    this.waypointPos = null;
    this.beacon.visible = false;
    this.objectiveTitle = 'احمِ عاصمة اللاعبين مع رفاقك الروبوتات';
    this.objectiveText = 'اقفز بـ [Space]، تحدّث إلى الملك والبوابات، واصطد الغيلان والوحوش لموارد مسلكك!';
    this.showToast('عاصمة اللاعبين', 'أهلاً بك في العاصمة الموسّعة — الملك والبوابات الأربع والنقابة في انتظارك');
    if (this.goblins.filter((g) => !g.dead).length === 0) {
      this.spawnGoblinWave();
    }
    AU.mode = 'calm';
  }

  public triggerJump() {
    if (!this.player || this.inCutscene || this.stageMode || this.paused || this.chatFocused) return;
    if (this.playerConfig.classType === 'beast_tamer' && this.tamerPossessing && this.tamedBeasts.length > 0) {
      if (this.beastJumpY <= 0.06 && this.beastJumpVel <= 0) {
        this.beastJumpVel = 9.2;
        SFX.jump();
        const b = this.tamedBeasts[0];
        this.emitParticles(b.pos.x, b.pos.y + 0.1, b.pos.z, 0xcbd5e1, 8, 2.2, 1.5);
      }
      return;
    }
    if (this.isGrounded || this.jumpY <= 0.06) {
      this.jumpVel = 9.4;
      this.isGrounded = false;
      SFX.jump();
      this.emitParticles(this.player.pos.x, this.player.pos.y + 0.08, this.player.pos.z, 0xd6d3d1, 8, 2.0, 1.4);
    }
  }

  public async sleepInGuild() {
    if (this.inCutscene) return;
    this.inCutscene = true;
    SFX.sleep();
    await this.tween(700, (t) => {
      this.eyeOpenness = lerp(1, 0.04, t);
      this.eyeBlur = lerp(0, 10, t);
    });
    this.hp = this.maxHp;
    this.mp = this.maxMp;
    await sleep(450);
    await this.tween(700, (t) => {
      this.eyeOpenness = lerp(0.04, 1, t);
      this.eyeBlur = lerp(10, 0, t);
    });
    this.inCutscene = false;
    SFX.heal();
    this.showToast('استراحة هانئة في الطابق العلوي', 'استعدت صحتك وطاقتك السحرية بالكامل (100%)', 3200);
  }

  public markKingVisited() {
    this.incrementQuestProgress('q_king', 1);
  }

  public claimQuestReward(questId: string) {
    const q = this.quests.find((x) => x.id === questId);
    if (!q || !q.completed || q.claimed) return;
    q.claimed = true;
    this.goldCoins += q.rewardGold;
    this.grantXp(q.rewardXp);
    const meta = this.getClassResourceMeta(this.playerConfig.classType);
    const isRare = questId === 'q_ghouls' || questId === 'q_king';
    this.addResource(
      isRare ? meta.rareId : meta.commonId,
      isRare ? meta.rareName : meta.commonName,
      q.rewardResourceCount,
      isRare ? 'rare' : 'common'
    );
    SFX.coin();
    SFX.levelUp();
    this.showToast(`استلمت مكافأة: ${q.title}`, `+${q.rewardGold} ذهبة و +${q.rewardResourceCount} ${isRare ? meta.rareName : meta.commonName}`, 3200);
  }

  public getClassResourceGuide(): { classLabel: string; commonName: string; rareName: string; tip: string } {
    const cls = this.playerConfig.classType;
    const m = this.getClassResourceMeta(cls);
    return {
      classLabel: m.classLabel,
      commonName: m.commonName,
      rareName: m.rareName,
      tip: `كل غوول أو وحش تهزمه يمنح مسلك (${m.classLabel}) موارد (${m.commonName}) وموارد نادرة (${m.rareName}).`,
    };
  }

  public teleportToCityArrival(title: string, subtitle: string) {
    if (this.curScene.id !== 'city') {
      this.enterCityFreeRoam();
    }
    if (this.player) {
      this.player.setState('stand');
      this.player.place(10.5, 14.8, 0);
    }
    this.camYaw = 0;
    this.camPitch = 0.28;
    SFX.click();
    this.emitParticles(10.5, cityH(10.5, 14.8) + 1.5, 14.8, 0x4ae8ff, 34, 4.5, 0.2);
    this.showToast(title, subtitle, 3800);
  }

  public spawnGoblinWave() {
    if (this.curScene.id !== 'city') return;
    this.goblinWave++;
    const count = Math.min(12, 5 + this.goblinWave);
    const citySc = this.scenes.city;
    const gateAngles = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
    for (let i = 0; i < count; i++) {
      const baseAngle = gateAngles[i % gateAngles.length];
      const ang = baseAngle + (Math.random() - 0.5) * 0.45;
      const dist = i < 4 ? 52 + Math.random() * 45 : 110 + Math.random() * 115;
      const gx = Math.cos(ang) * dist;
      const gz = Math.sin(ang) * dist;
      const kind: EnemyKind =
        i % 3 === 0 ? 'ghoul' : i === 1 && this.goblinWave >= 2 ? 'brute' : 'raider';
      const g = new GoblinEnemy(this.nextGoblinId++, kind, gx, citySc.h(gx, gz), gz, citySc.g);
      this.goblins.push(g);
    }
    this.nextWaveCooldown = 0;
    SFX.horn();
    this.showToast(`هجوم الغيلان والغوبلين — الموجة ${this.goblinWave}`, `${count} عدواً (منهم غوول) يقتربون عبر بوابات عاصمة اللاعبين!`, 3600);
  }

  private getBaseMaxHp(cls: CharacterClassType): number {
    switch (cls) {
      case 'mage':
        return 75;
      case 'warrior':
        return 140;
      case 'swordsman':
        return 120;
      case 'beast_tamer':
        return 110;
      case 'archer':
      case 'single_blade':
        return 95;
      case 'warlock':
        return 90;
      default:
        return 120;
    }
  }

  private syncClassVitals() {
    this.maxHp = this.getBaseMaxHp(this.playerConfig.classType) + (this.level - 1) * 8;
    this.hp = Math.min(this.hp, this.maxHp);
    if (this.hp <= 0) this.hp = this.maxHp;
    this.maxMp = this.playerConfig.classType === 'mage' || this.playerConfig.classType === 'warlock' ? 130 : 100;
    this.mp = Math.min(this.mp, this.maxMp);
  }

  private addMageSchoolXp(school: MageElement, rawXp: number) {
    // Mage weakness: XP splits evenly across ALL 7 elemental schools!
    const schools: MageElement[] = ['fire', 'lightning', 'ice', 'water', 'wind', 'earth', 'heal'];
    const split = Math.max(1, Math.round(rawXp / schools.length));
    for (const s of schools) {
      this.mageElementXp[s] += split;
    }
    this.mageElementXp[school] += 1;
  }

  private grantXp(amount: number) {
    this.xp += amount;
    if (this.playerConfig.classType === 'mage') {
      this.addMageSchoolXp(this.mageElement, amount);
    }
    while (this.xp >= this.xpMax) {
      this.xp -= this.xpMax;
      this.level++;
      this.xpMax = Math.round(this.xpMax * 1.25);
      this.syncClassVitals();
      this.hp = this.maxHp;
      this.mp = this.maxMp;
      SFX.levelUp();
      this.showToast(`ترقية للمستوى ${this.level}!`, 'زادت قوتك وصحتك القصوى', 2400);
    }
  }

  private getClassResourceMeta(cls: CharacterClassType) {
    switch (cls) {
      case 'swordsman':
        return { classLabel: 'السيّاف', commonId: 'steel_ingot', commonName: 'فولاذ مصقول', rareId: 'royal_crest', rareName: 'وسام الفارس الذهبي' };
      case 'mage':
        return { classLabel: 'الساحر', commonId: 'mana_shard', commonName: 'شظايا المانا', rareId: 'arcane_heart', rareName: 'قلب غوول سحري' };
      case 'archer':
        return { classLabel: 'القنّاص', commonId: 'hawk_feather', commonName: 'ريش الصقر', rareId: 'shadow_sinew', rareName: 'وتر غوول مرن' };
      case 'warrior':
        return { classLabel: 'المحارب', commonId: 'titan_iron', commonName: 'حديد الجبابرة', rareId: 'ghoul_marrow', rareName: 'نخاع غوول صلب' };
      case 'warlock':
        return { classLabel: 'المشعوذ', commonId: 'soul_ash', commonName: 'رماد الأرواح', rareId: 'cursed_ectoplasm', rareName: 'جوهر غوول ملعون' };
      case 'single_blade':
        return { classLabel: 'مول السيف الواحد', commonId: 'moon_steel', commonName: 'معدن الهلال', rareId: 'crimson_fang', rareName: 'ناب غوول قاطع' };
      case 'beast_tamer':
      default:
        return { classLabel: 'مروّض الوحوش', commonId: 'beast_herb', commonName: 'عشب الترويض ولحم طازج', rareId: 'alpha_essence', rareName: 'روح وحش ألفا' };
    }
  }

  private addResource(id: string, name: string, count: number, rarity: 'common' | 'rare') {
    const existing = this.resourceCounts.get(id);
    if (existing) {
      existing.count += count;
    } else {
      this.resourceCounts.set(id, { id, name, count, rarity });
    }
  }

  private incrementQuestProgress(questId: string, delta: number) {
    const q = this.quests.find((item) => item.id === questId);
    if (!q || q.completed) return;
    q.progress = Math.min(q.target, q.progress + delta);
    if (q.progress >= q.target) {
      q.completed = true;
      this.showToast(`اكتملت مهمة: ${q.title}!`, 'افتح سبورة المهمات في النقابة لاستلام مكافأتك', 3200);
    }
  }

  private awardClassResources(cls: CharacterClassType, killKind: EnemyKind | 'beast') {
    const m = this.getClassResourceMeta(cls);
    if (killKind === 'ghoul') {
      this.addResource(m.commonId, m.commonName, 2, 'common');
      this.addResource(m.rareId, m.rareName, 1, 'rare');
      this.showToast(`موارد قتل الغوول (${m.classLabel})!`, `+2 ${m.commonName} و +1 ${m.rareName}`, 2400);
    } else if (killKind === 'beast') {
      this.addResource(m.commonId, m.commonName, 1, 'common');
      if (Math.random() < 0.6) {
        this.addResource(m.rareId, m.rareName, 1, 'rare');
        this.showToast(`موارد صيد الوحش (${m.classLabel})!`, `+1 ${m.commonName} و +1 ${m.rareName}`, 2200);
      } else {
        this.showToast(`موارد صيد الوحش (${m.classLabel})!`, `+1 ${m.commonName}`, 2000);
      }
    } else if (killKind === 'brute') {
      this.addResource(m.commonId, m.commonName, 2, 'common');
      this.addResource(m.rareId, m.rareName, 1, 'rare');
    } else {
      this.addResource(m.commonId, m.commonName, 1, 'common');
    }
  }

  private onEnemyKilled(x: number, y: number, z: number, kind: EnemyKind | 'beast') {
    if (kind === 'ghoul') {
      this.ghoulsSlain++;
      this.monstersSlain++;
      this.goblinsSlain++;
      this.goldCoins += 55;
      this.incrementQuestProgress('q_ghouls', 1);
      this.incrementQuestProgress('q_monsters', 1);
      this.incrementQuestProgress('q_goblins', 1);
    } else if (kind === 'beast') {
      this.monstersSlain++;
      this.goldCoins += 32;
      this.incrementQuestProgress('q_monsters', 1);
    } else {
      this.goblinsSlain++;
      this.goldCoins += kind === 'brute' ? 35 : 15;
      this.incrementQuestProgress('q_goblins', 1);
    }
    this.awardClassResources(this.playerConfig.classType, kind);
    this.cityIntegrity = Math.min(100, this.cityIntegrity + 3);
    this.warlockSouls = Math.min(12, this.warlockSouls + 1);
    SFX.goblinDie();
    SFX.coin();
    this.grantXp(kind === 'ghoul' ? 68 : kind === 'brute' ? 48 : kind === 'beast' ? 38 : 22);
    this.emitParticles(x, y + 0.9, z, kind === 'ghoul' ? 0xd946ef : 0xf5cf6b, 14, 3.2, 4.0);
  }

  private hitWildBeast(wb: WildBeastEntry, dmg: number) {
    const isTamer = this.playerConfig.classType === 'beast_tamer';
    // Give Beast Tamer a gentle pause around 15% HP on first weak hit so [T] taming isn't accidentally skipped; a follow-up strike kills it for monster resources
    if (isTamer && wb.hp > 22) {
      wb.hp = Math.max(15, wb.hp - Math.round(dmg * 0.65));
    } else {
      wb.hp = Math.max(0, wb.hp - Math.round(dmg * 0.78));
    }
    const r = Math.max(0.01, wb.hp / wb.maxHp);
    wb.hpFill.scale.x = r;
    wb.hpFill.position.x = -(1 - r) * 0.44;
    this.emitParticles(wb.pos.x, wb.pos.y + 0.8, wb.pos.z, 0xf59e0b, 8, 3.0, 2.0);
    if (wb.hp <= 0) {
      wb.g.parent?.remove(wb.g);
      this.wildBeasts = this.wildBeasts.filter((w) => w.id !== wb.id);
      this.wildBeastRespawns.push(performance.now() + 10000);
      this.onEnemyKilled(wb.pos.x, wb.pos.y, wb.pos.z, 'beast');
    }
  }

  private damageGoblinsInRadius(cx: number, cz: number, radius: number, dmg: number, vfxCol: number) {
    let hitAny = false;
    for (const gob of this.goblins) {
      if (gob.dead) continue;
      const dx = gob.pos.x - cx;
      const dz = gob.pos.z - cz;
      const dist = Math.hypot(dx, dz);
      if (dist <= radius) {
        gob.takeDamage(dmg, (dx / Math.max(dist, 0.1)) * 1.4, (dz / Math.max(dist, 0.1)) * 1.4);
        this.emitParticles(gob.pos.x, gob.pos.y + 1.0, gob.pos.z, vfxCol, 14, 4.2, 5.5);
        hitAny = true;
        if (gob.dead) this.onEnemyKilled(gob.pos.x, gob.pos.y, gob.pos.z, gob.kind);
      }
    }
    // Damage/slay wild monsters (or weaken for Beast Tamer)
    for (const wb of [...this.wildBeasts]) {
      const dx = wb.pos.x - cx;
      const dz = wb.pos.z - cz;
      const dist = Math.hypot(dx, dz);
      if (dist <= radius) {
        this.hitWildBeast(wb, dmg);
        hitAny = true;
      }
    }
    if (hitAny) {
      SFX.stab();
      this.camShake = Math.max(this.camShake, 0.35);
    }
  }

  private spawnSkyLightning(tx: number, tz: number, dmg: number) {
    const ty = this.curScene.h(tx, tz);
    const boltGroup = new THREE.Group();
    const matL = new THREE.MeshBasicMaterial({ color: C(0xa5f3fc) });
    let curX = tx + (Math.random() - 0.5) * 1.8;
    let curZ = tz + (Math.random() - 0.5) * 1.8;
    for (let seg = 0; seg < 6; seg++) {
      const y0 = ty + (6 - seg) * 2.4;
      const y1 = ty + (5 - seg) * 2.4;
      const nx = seg === 5 ? tx : tx + (Math.random() - 0.5) * 1.6;
      const nz = seg === 5 ? tz : tz + (Math.random() - 0.5) * 1.6;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 2.6, 6), matL);
      beam.position.set((curX + nx) * 0.5, (y0 + y1) * 0.5, (curZ + nz) * 0.5);
      beam.rotation.z = Math.atan2(curX - nx, 2.4);
      beam.rotation.x = Math.atan2(nz - curZ, 2.4);
      boltGroup.add(beam);
      curX = nx;
      curZ = nz;
    }
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 2.8, 20),
      new THREE.MeshBasicMaterial({ color: C(0x8a6bff), side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(tx, ty + 0.15, tz);
    boltGroup.add(ring);
    this.curScene.g.add(boltGroup);
    this.transientVfx.push({ mesh: boltGroup, ttl: 0.38, maxTtl: 0.38 });
    SFX.thunder();
    this.camShake = Math.max(this.camShake, 0.45);
    this.damageGoblinsInRadius(tx, tz, 4.4, dmg, 0xfff27a);
  }

  private summonShadowSpirit() {
    if (!this.player || this.curScene.id !== 'city') return;
    if (this.shadowSpirits.length >= 4) {
      const old = this.shadowSpirits.shift()!;
      old.g.parent?.remove(old.g);
    }
    const g = new THREE.Group();
    const darkM = new THREE.MeshLambertMaterial({ color: C(0x07120e), transparent: true, opacity: 0.92 });
    const greenM = new THREE.MeshBasicMaterial({ color: C(0x3dffa0) });
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.35, 10), darkM);
    body.position.y = 0.72;
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), darkM);
    head.position.y = 1.48;
    g.add(head);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), greenM);
      eye.position.set(sx * 0.055, 1.5, 0.13);
      g.add(eye);
    }
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.85, 0.03), greenM);
    blade.position.set(0.32, 0.95, 0.25);
    blade.rotation.x = 0.65;
    g.add(blade);
    const px = this.player.pos.x + (Math.random() - 0.5) * 2.5;
    const pz = this.player.pos.z + (Math.random() - 0.5) * 2.5;
    const py = this.curScene.h(px, pz);
    g.position.set(px, py, pz);
    this.curScene.g.add(g);
    this.shadowSpirits.push({ g, pos: new THREE.Vector3(px, py, pz), face: 0, ttl: 24, attackCd: 0 });
    SFX.shadow();
    this.emitParticles(px, py + 1.0, pz, 0x3dffa0, 18, 3.2, 0.2);
    this.showToast('استدعاء روح مقاتلة!', `تقوم الروح المستدعاة بمهاجمة الغوبلين (متبقي أرواح: ${this.warlockSouls})`, 2000);
  }

  private spawnProjectile(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    speed: number,
    dmg: number,
    col: number,
    aoe = 2.2,
    slow = false
  ) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(slow ? 0.18 : 0.22, 10, 8),
      new THREE.MeshBasicMaterial({ color: C(col) })
    );
    mesh.position.set(x, y, z);
    this.curScene.g.add(mesh);
    this.projectiles.push({
      mesh,
      vx: dirX * speed,
      vy: 0,
      vz: dirZ * speed,
      life: 1.5,
      dmg,
      col,
      aoe,
      slow,
      fromPlayer: true,
    });
  }

  public performAttack() {
    if (!this.player || this.inCutscene || this.stageMode || this.attackCd > 0) return;

    // If Beast Tamer is possessing his wolf, bite directly from the beast!
    if (this.playerConfig.classType === 'beast_tamer' && this.tamerPossessing && this.tamedBeasts.length > 0) {
      const beast = this.tamedBeasts[0];
      this.attackCd = 0.36;
      SFX.growl();
      const fx = Math.sin(beast.face);
      const fz = Math.cos(beast.face);
      beast.pos.x += fx * 1.4;
      beast.pos.z += fz * 1.4;
      this.emitParticles(beast.pos.x + fx, beast.pos.y + 0.8, beast.pos.z + fz, 0x34d399, 14, 3.6, 1.5);
      this.damageGoblinsInRadius(beast.pos.x + fx * 1.2, beast.pos.z + fz * 1.2, 3.4, 58, 0x34d399);
      return;
    }

    const cls = this.playerConfig.classType;
    this.attackCd = cls === 'single_blade' ? 0.26 : cls === 'warrior' ? 0.56 : cls === 'mage' ? 0.72 : 0.38;
    this.animateEmote(this.player, 'attack');
    this.cb.onSendAttackEmote?.();

    const fwdX = Math.sin(this.player.face);
    const fwdZ = Math.cos(this.player.face);
    const px = this.player.pos.x;
    const pz = this.player.pos.z;
    const py = this.player.pos.y + 1.25;

    // Mage spells have a genuine cast-delay windup where Mage is vulnerable (1.4x damage taken)
    if (cls === 'mage') {
      const el = this.mageElement;
      if (this.mageChanneling) return;
      if (el === 'heal') {
        this.hp = Math.min(this.maxHp, this.hp + 26);
        this.addMageSchoolXp('heal', 20);
        SFX.heal();
        this.emitParticles(px, py, pz, 0x4ade80, 20, 3.2, -0.4);
        return;
      }
      if (el === 'wind') {
        this.windFlightUntil = performance.now() + 2600;
        this.addMageSchoolXp('wind', 18);
        SFX.levitate();
        this.spawnProjectile(px + fwdX * 0.9, py, pz + fwdZ * 0.9, fwdX, fwdZ, 20, 40, 0x7fe8c8, 3.2, false);
        return;
      }
      this.mageChanneling = true;
      SFX.magic();
      this.emitParticles(px + fwdX * 0.6, py + 0.4, pz + fwdZ * 0.6, el === 'fire' ? 0xff6a1a : 0x7ef2ff, 10, 2.2, 0.2);
      const delayMs = el === 'fire' ? 620 : 480;
      window.setTimeout(() => {
        if (this.disposed || !this.player) return;
        this.mageChanneling = false;
        const fx = Math.sin(this.player.face);
        const fz = Math.cos(this.player.face);
        const sx = this.player.pos.x + fx * 0.9;
        const sy = this.player.pos.y + 1.3;
        const sz = this.player.pos.z + fz * 0.9;
        if (el === 'lightning') {
          this.spawnSkyLightning(this.player.pos.x + fx * 8, this.player.pos.z + fz * 8, 66);
        } else {
          const cols: Record<MageElement, number> = {
            fire: 0xff5a14,
            lightning: 0xfff27a,
            ice: 0x8fdcff,
            water: 0x2f9bff,
            wind: 0x7fe8c8,
            earth: 0xc79a63,
            heal: 0x4ade80,
          };
          if (el === 'fire') SFX.fireball();
          else if (el === 'ice' || el === 'water') SFX.ice();
          else if (el === 'earth') SFX.hammer();
          else SFX.magic();
          this.spawnProjectile(sx, sy, sz, fx, fz, 22, el === 'fire' ? 68 : 54, cols[el], el === 'fire' ? 3.8 : 2.8, el === 'ice');
        }
        this.addMageSchoolXp(el, 22);
      }, delayMs);
      return;
    }

    if (cls === 'archer') {
      const climbMul = this.climbHeight > 0.6 ? 1.35 : 1.0;
      // If enemy very close, quick shortsword slash; otherwise fire fast arrow!
      const nearGob = this.goblins.some((g) => !g.dead && Math.hypot(g.pos.x - px, g.pos.z - pz) < 2.5);
      if (nearGob) {
        SFX.slash();
        this.damageGoblinsInRadius(px + fwdX * 1.4, pz + fwdZ * 1.4, 2.8, 34, 0xd8dee6);
      } else {
        SFX.bow();
        this.spawnProjectile(px + fwdX * 0.8, py, pz + fwdZ * 0.8, fwdX, fwdZ, 30, Math.round(48 * climbMul), 0x4ade80, 2.0, false);
      }
      return;
    }

    if (cls === 'warlock') {
      SFX.shadow();
      this.spawnProjectile(px + fwdX * 0.8, py, pz + fwdZ * 0.8, fwdX, fwdZ, 21, 52, 0x3dffa0, 2.6, false);
      return;
    }

    if (cls === 'warrior') SFX.hammer();
    else if (cls === 'single_blade') SFX.katana();
    else SFX.slash();

    const range = cls === 'warrior' ? 4.8 : 4.2;
    const dmg = cls === 'warrior' || cls === 'single_blade' ? 58 : cls === 'swordsman' ? 52 : 42;
    const slashCol = cls === 'warrior' ? 0xf87171 : cls === 'single_blade' ? 0xfbbf24 : 0x6fe3ff;
    this.emitParticles(px + fwdX * 1.6, py, pz + fwdZ * 1.6, slashCol, 10, 3.4, 1.5);

    let hitAny = false;
    for (const gob of this.goblins) {
      if (gob.dead) continue;
      const dx = gob.pos.x - px;
      const dz = gob.pos.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist <= range) {
        const dot = (dx * fwdX + dz * fwdZ) / Math.max(dist, 0.01);
        if (dot > -0.15 || dist < 1.8) {
          gob.takeDamage(dmg, (dx / Math.max(dist, 0.1)) * 1.15, (dz / Math.max(dist, 0.1)) * 1.15);
          this.emitParticles(gob.pos.x, gob.pos.y + 1.0, gob.pos.z, 0xc82020, 14, 3.8, 7.5);
          hitAny = true;
          if (gob.dead) {
            this.onEnemyKilled(gob.pos.x, gob.pos.y, gob.pos.z, gob.kind);
          }
        }
      }
    }
    // Allow melee hits to weaken or slay wild monsters for resources
    for (const wb of [...this.wildBeasts]) {
      const dx = wb.pos.x - px;
      const dz = wb.pos.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist <= range + 0.5) {
        this.hitWildBeast(wb, dmg);
        hitAny = true;
      }
    }
    if (hitAny) {
      SFX.stab();
      this.camShake = Math.max(this.camShake, 0.35);
    }
  }

  /* ============ Player Model Builder ============ */
  public rebuildPlayer(
    config: CharacterConfig,
    customFace: HTMLCanvasElement | null,
    withPack: boolean
  ) {
    this.playerConfig = { ...config };
    this.customFaceCanvas = customFace;
    this.playerHasPack = withPack;
    this.syncClassVitals();

    const oldPos = this.player ? this.player.pos.clone() : new THREE.Vector3(0, 0, 0);
    const oldFace = this.player ? this.player.face : 0;
    const oldState = this.player ? this.player.state : 'stand';

    if (this.player) {
      this.player.sc.g.remove(this.player.root);
      this.player.sc.acts = this.player.sc.acts.filter((a) => a !== this.player);
    }

    const baseFace =
      customFace ||
      faceCanvas(config.skinColor, {
        hair: config.hairColor,
        beard: config.beard,
      });
    this.normalFaceCanvas = baseFace;
    this.screamFaceCanvas = screamify(baseFace);

    const equipClassGear =
      this.curScene?.id === 'city' &&
      (config.chapterStep === 'complete' || config.classType !== 'swordsman');

    const baseHuman = {
      skin: config.skinColor,
      cloth: config.tunicColor,
      pants: 0x3b2d21,
      hair: config.hairColor,
      hairStyle: config.hairStyle,
      capC: 0x5c4028,
      beard: config.beard,
      face: baseFace,
      pack: withPack,
    };

    const humanOpts = equipClassGear
      ? getClassGearOptions(config.classType, {
          skin: config.skinColor,
          hair: config.hairColor,
          beard: config.beard,
          face: baseFace,
          pack: withPack,
        })
      : {
          ...baseHuman,
          weapon: this.curScene?.id === 'city' ? ('sword' as const) : undefined,
        };

    const built = buildHuman(humanOpts);
    this.player = new Actor(built, oldPos.x, oldPos.z, this.curScene);
    this.player.name = config.displayName;
    this.player.face = oldFace;
    this.player.pos.y = oldPos.y;
    if (oldState !== 'dead') {
      this.player.setState(oldState);
    }
    this.player.apply(0);
  }

  private setPlayerScreamFace(screaming: boolean) {
    if (!this.player) return;
    const canvas = screaming ? this.screamFaceCanvas : this.normalFaceCanvas;
    if (!canvas) return;
    this.player.P.faceTex.image = canvas;
    this.player.P.faceTex.needsUpdate = true;
  }

  /* ============ Multiplayer Sync ============ */
  public setSelfNetworkMeta(selfId: string, roomLabel: string) {
    this.selfId = selfId;
    this.roomLabel = roomLabel;
  }

  public syncRoomPlayers(players: RoomPlayer[]) {
    const activeIds = new Set<string>();
    for (const p of players) {
      if (p.id === this.selfId) continue;
      activeIds.add(p.id);
      this.upsertRemotePlayer(p);
    }
    for (const [id, entry] of this.remotes.entries()) {
      if (!activeIds.has(id)) {
        if (entry.actor) {
          entry.actor.sc.g.remove(entry.actor.root);
          entry.actor.sc.acts = entry.actor.sc.acts.filter((a) => a !== entry.actor);
        }
        this.remotes.delete(id);
      }
    }
    this.onlineCount = 1 + this.remotes.size;
  }

  public upsertRemotePlayer(p: RoomPlayer) {
    if (p.id === this.selfId) return;
    let entry = this.remotes.get(p.id);
    if (!entry) {
      entry = {
        data: p,
        actor: null,
        targetX: p.x,
        targetY: p.y,
        targetZ: p.z,
        targetFace: p.face,
        spd: p.spd,
        state: p.state,
        bubble: '',
        bubbleUntil: 0,
      };
      this.remotes.set(p.id, entry);
    } else {
      entry.data = p;
    }
    this.ensureRemoteActorInScene(entry);
    this.onlineCount = 1 + this.remotes.size;
  }

  public removeRemotePlayer(id: string) {
    const entry = this.remotes.get(id);
    if (!entry) return;
    const friendName = entry.data.name;
    const ap = entry.data.appearance;
    if (entry.actor) {
      entry.actor.sc.g.remove(entry.actor.root);
      entry.actor.sc.acts = entry.actor.sc.acts.filter((a) => a !== entry.actor);
    }
    this.remotes.delete(id);
    this.onlineCount = 1 + this.remotes.size;

    // When a friend leaves or isn't manually controlling, an AI Friend Bot takes over their character!
    if (!this.aiBots.some((b) => b.id === `friend_${id}`)) {
      const classes: CharacterClassType[] = ['swordsman', 'archer', 'mage', 'warrior', 'beast_tamer'];
      const picked = classes[this.aiBots.length % classes.length];
      const actor = new Actor(
        buildHuman(
          getClassGearOptions(picked, {
            skin: ap?.skinColor || '#d9a679',
            hair: ap?.hairColor || '#2a1a10',
            beard: ap?.beard,
          })
        ),
        entry.targetX || 8,
        entry.targetZ || 10,
        this.scenes.city
      );
      actor.name = `${friendName} [صديقك - روبوت]`;
      this.aiBots.push({
        id: `friend_${id}`,
        heroName: friendName,
        actor,
        classType: picked,
        name: actor.name,
        isFriendBot: true,
        attackCd: 0.4,
        roamTimer: 0,
        roamTarget: null,
        bubble: 'الروبوت يتابع القتال بشخصية صديقك!',
        bubbleUntil: performance.now() + 3500,
      });
    }
  }

  public updateRemoteState(u: {
    id: string;
    sceneId: string;
    x: number;
    y: number;
    z: number;
    face: number;
    spd: number;
    state: 'stand' | 'sit' | 'lie';
  }) {
    const entry = this.remotes.get(u.id);
    if (!entry) return;
    const prevScene = entry.data.sceneId;
    entry.data.sceneId = u.sceneId;
    entry.targetX = u.x;
    entry.targetY = u.y;
    entry.targetZ = u.z;
    entry.targetFace = u.face;
    entry.spd = u.spd;
    entry.state = u.state;
    if (prevScene !== u.sceneId) {
      this.ensureRemoteActorInScene(entry);
    }
  }

  public showBubble(playerId: string, name: string, text: string) {
    const now = performance.now();
    if (playerId === this.selfId || name === this.playerConfig.displayName) {
      this.selfBubble = text;
      this.selfBubbleUntil = now + 5200;
    }
    const entry = this.remotes.get(playerId);
    if (entry) {
      entry.bubble = text;
      entry.bubbleUntil = now + 5200;
    }
  }

  public triggerRemoteEmote(playerId: string, kind: string) {
    if (playerId === this.selfId && this.player) {
      this.animateEmote(this.player, kind);
      return;
    }
    const entry = this.remotes.get(playerId);
    if (entry?.actor) {
      this.animateEmote(entry.actor, kind);
    }
  }

  private animateEmote(actor: Actor, kind: string) {
    actor.P.busy = true;
    if (kind === 'attack') {
      actor.P.armR.rotation.x = -1.9;
      actor.P.armR.rotation.z = -0.35;
      actor.P.forearmR.rotation.x = -0.45;
      actor.P.torso.rotation.y = -0.32;
      window.setTimeout(() => {
        if (this.disposed) return;
        actor.P.armR.rotation.x = -0.45;
        actor.P.armR.rotation.z = 0.25;
        actor.P.torso.rotation.y = 0.35;
      }, 110);
      window.setTimeout(() => {
        if (this.disposed) return;
        actor.P.busy = false;
        actor.P.armR.rotation.set(0, 0, -0.08);
        actor.P.forearmR.rotation.set(-0.18, 0, 0);
        actor.P.torso.rotation.y = 0;
      }, 360);
      return;
    }
    if (kind === 'wave') {
      actor.P.armR.rotation.x = -2.4;
      actor.P.armR.rotation.z = -0.35;
    } else if (kind === 'cheer') {
      actor.P.armR.rotation.x = -2.8;
      actor.P.armL.rotation.x = -2.8;
    } else if (kind === 'kneel') {
      actor.setState('sit');
    }
    window.setTimeout(() => {
      if (this.disposed) return;
      actor.P.busy = false;
      actor.P.armR.rotation.set(0, 0, 0);
      actor.P.armL.rotation.set(0, 0, 0);
      if (kind === 'kneel') actor.setState('stand');
    }, 1500);
  }

  private ensureRemoteActorInScene(entry: RemotePlayerEntry) {
    const shouldShow =
      !this.stageMode &&
      entry.data.sceneId === this.curScene.id &&
      ['city', 'guild', 'house'].includes(this.curScene.id);

    if (!shouldShow) {
      if (entry.actor) {
        entry.actor.sc.g.remove(entry.actor.root);
        entry.actor.sc.acts = entry.actor.sc.acts.filter((a) => a !== entry.actor);
        entry.actor = null;
      }
      return;
    }

    if (!entry.actor) {
      const ap = entry.data.appearance;
      const built = buildHuman({
        skin: ap.skinColor || '#d9a679',
        cloth: ap.tunicColor || '#7a6a4a',
        pants: 0x3b2d21,
        hair: ap.hairColor || '#2a1a10',
        hairStyle: ap.hairStyle || 'short',
        beard: ap.beard,
      });
      const actor = new Actor(built, entry.targetX, entry.targetZ, this.curScene);
      actor.name = entry.data.name;
      actor.face = entry.targetFace;
      actor.pos.y = entry.targetY;
      actor.setState(entry.state);
      entry.actor = actor;

      if (ap.faceThumb && entry.faceApplied !== ap.faceThumb) {
        const thumbUrl = ap.faceThumb;
        entry.faceApplied = thumbUrl;
        canvasFromDataUrl(thumbUrl)
          .then((canvas) => {
            if (!this.disposed && entry.actor) {
              entry.actor.P.faceTex.image = canvas;
              entry.actor.P.faceTex.needsUpdate = true;
            }
          })
          .catch(() => {});
      }
    }
  }

  /* ============ Scene Switching & Environment ============ */
  private switchScene(id: SceneId) {
    if (this.curScene) {
      this.curScene.g.visible = false;
      if (this.player) {
        this.curScene.g.remove(this.player.root);
        this.curScene.acts = this.curScene.acts.filter((a) => a !== this.player);
      }
    }
    this.curScene = this.scenes[id];
    this.curScene.g.visible = true;
    this.applyEnvironment(this.curScene);

    if (this.player) {
      this.player.sc = this.curScene;
      this.curScene.g.add(this.player.root);
      this.curScene.acts.push(this.player);
    }

    for (const entry of this.remotes.values()) {
      this.ensureRemoteActorInScene(entry);
    }
    this.activeZone = null;
    AU.amb = this.curScene.amb;
  }

  private applyEnvironment(sc: GameScene) {
    const tod = sc.env.tod;
    const night = clamp((tod - 0.52) * 3.5, 0, 1);
    const dusk = clamp(1 - Math.abs(tod - 0.56) * 5, 0, 1);

    const topDay = this._c1.set(0x2d5894);
    const topNight = this._c2.set(0x060b18);
    topDay.lerp(topNight, night);
    if (dusk > 0) topDay.lerp(new THREE.Color(0x5a3052), dusk * 0.55);

    this.skyMat.uniforms.uTop.value.copy(topDay);
    const botCol = new THREE.Color(0xc5d8eb)
      .lerp(new THREE.Color(0xe68452), dusk * 0.7)
      .lerp(new THREE.Color(0x101829), night);
    this.skyMat.uniforms.uBot.value.copy(botCol);

    if (this.root.fog instanceof THREE.FogExp2) {
      this.root.fog.color.copy(botCol);
      this.root.fog.density = sc.env.fog;
    }

    const sunAngle = (tod - 0.25) * TAU;
    const sx = Math.cos(sunAngle) * 140;
    const sy = Math.sin(sunAngle) * 140;
    const sz = -60;
    this.sunDisc.position.set(sx * 2.5, sy * 2.5, sz * 2.5);
    this.sunDisc.visible = sy > -20;
    this.moonDisc.position.set(-sx * 2.5, Math.abs(sy) * 1.4 + 80, -sz * 2.5);
    this.moonDisc.visible = night > 0.25;
    (this.stars.material as THREE.PointsMaterial).opacity = night * 0.9;
    this.stars.visible = night > 0.2 && !sc.indoor;
    this.skyGroup.visible = !sc.indoor;

    this.skyMat.uniforms.uSun.value.set(sx, Math.max(sy, 10), sz).normalize();

    this.hemi.intensity = (0.85 - night * 0.55) * sc.env.hemiMul;
    this.sunLight.intensity = (1.55 - night * 1.1) * sc.env.sunMul;
    this.sunLight.visible = !sc.indoor;
    this.sunLight.castShadow = !sc.indoor && !this.isSoftwareGl && this.resolvedQuality !== 'compat';
    this.sunLight.color.setHex(night > 0.5 ? 0x9ab4e8 : dusk > 0.3 ? 0xffa878 : 0xfff1d6);
    this.sunLight.position.set(
      sx * 0.5,
      Math.max(Math.abs(sy) * 0.5, 24),
      sz * 0.5
    );

    if (winMatShared) {
      winMatShared.emissiveIntensity = night > 0.35 ? 1.15 : 0.12;
    }
  }

  /* ============ Story Beats & Cutscenes ============ */
  public showToast(title: string, sub: string, durationMs = 3400) {
    this.toastTitle = title;
    this.toastSub = sub;
    this.toastUntil = performance.now() + durationMs;
  }

  private say(speaker: string, text: string, ms = 4200, hint = 'اضغط [مسافة] أو انقر للمتابعة'): Promise<void> {
    const epoch = this.storyEpoch;
    return new Promise((resolve) => {
      this.cb.onSubtitleUpdate({ visible: true, speaker, text, hint });
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        this.subResolver = null;
        window.clearTimeout(timer);
        if (this.storyEpoch === epoch) {
          this.cb.onSubtitleUpdate({ visible: false, speaker: '', text: '' });
        }
        resolve();
      };
      this.subResolver = finish;
      const timer = window.setTimeout(finish, ms);
    });
  }

  private async tween(ms: number, fn: (t: number) => void, ease: 'linear' | 'smooth' | 'out' = 'smooth') {
    const epoch = this.storyEpoch;
    const start = performance.now();
    while (performance.now() - start < ms) {
      if (this.storyEpoch !== epoch || this.disposed) return;
      const raw = clamp((performance.now() - start) / ms, 0, 1);
      const t =
        ease === 'linear'
          ? raw
          : ease === 'out'
            ? 1 - Math.pow(1 - raw, 3)
            : raw < 0.5
              ? 4 * raw * raw * raw
              : 1 - Math.pow(-2 * raw + 2, 3) / 2;
      fn(t);
      await sleep(16);
    }
    if (this.storyEpoch === epoch && !this.disposed) fn(1);
  }

  /* 1. Wake up in Villager House */
  private async startHouseWakeup() {
    const epoch = this.storyEpoch;
    this.cb.onSaveChapterStep('house');
    this.switchScene('house');
    this.rebuildPlayer(this.playerConfig, this.customFaceCanvas, false);
    if (!this.player) return;

    this.inCutscene = true;
    this.canSkipCutscene = true;
    this.camOverride = true;
    this.letterbox = true;
    this.heavyLoad = null;
    this.beacon.visible = false;
    this.waypointPos = { x: 0, z: 2.1 };
    AU.mode = 'calm';

    this.player.place(-2.6, -2.2, 0.7, 0.72);
    this.player.setState('lie');
    this.eyeOpenness = 0;
    this.eyeBlur = 14;
    this.camPos.set(-2.35, 1.85, -1.6);
    this.camLook.set(0.6, 1.35, -0.5);

    await sleep(450);
    if (this.storyEpoch !== epoch) return;
    SFX.rooster();

    // Eyelids flutter open smoothly with dawn light
    await this.tween(950, (t) => {
      this.eyeOpenness = lerp(0, 0.38, t);
      this.eyeBlur = lerp(14, 8, t);
    });
    if (this.storyEpoch !== epoch) return;
    await sleep(260);
    await this.tween(480, (t) => {
      this.eyeOpenness = lerp(0.38, 0.14, t);
    });
    if (this.storyEpoch !== epoch) return;
    await this.tween(1100, (t) => {
      this.eyeOpenness = lerp(0.14, 1, t);
      this.eyeBlur = lerp(8, 0, t);
    });
    if (this.storyEpoch !== epoch) return;

    SFX.chirp();
    // Sit up on bed edge first, look around, then stand up cleanly
    this.player.setState('sit');
    this.player.place(-2.2, -1.8, 0.25, 0.42);
    this.player.P.busy = true;
    await this.tween(850, (t) => {
      this.player!.P.torso.rotation.x = lerp(0.5, 0.04, t);
      this.player!.P.head.rotation.y = Math.sin(t * Math.PI) * 0.45;
      this.player!.P.armR.rotation.x = lerp(-0.5, -1.35, t);
      this.player!.P.forearmR.rotation.x = lerp(-0.5, -1.2, t);
      this.camPos.set(lerp(-2.35, -1.1, t), lerp(1.85, 2.05, t), lerp(-1.6, 0.2, t));
      this.camLook.set(lerp(0.6, -2.0, t), lerp(1.35, 1.25, t), lerp(-0.5, -1.7, t));
    });
    if (this.storyEpoch !== epoch) return;

    this.player.P.busy = false;
    this.player.setState('stand');
    this.player.place(-1.4, -1.7, 0.4, 0);
    await this.tween(850, (t) => {
      this.camPos.set(lerp(-1.1, -1.3, t), lerp(2.05, 2.15, t), lerp(0.2, 0.85, t));
      this.camLook.set(lerp(-2.0, -1.4, t), lerp(1.25, 1.48, t), lerp(-1.7, -1.7, t));
    });
    if (this.storyEpoch !== epoch) return;

    this.showToast('الفصل الأول: الخيانة', 'أنت مجرد قروي بسيط في أطراف المدينة');
    await this.say(
      this.playerConfig.displayName,
      'صباحٌ جديد... لقد حان الوقت لمغادرة البيت والبحث عن عمل في نقابة المغامرين.',
      4400
    );
    if (this.storyEpoch !== epoch) return;

    this.inCutscene = false;
    this.canSkipCutscene = false;
    this.camOverride = false;
    this.letterbox = false;
    this.camYaw = Math.PI;
    this.camPitch = 0.25;
    this.objectiveTitle = 'اخرج من بيتك';
    this.objectiveText = 'اتجه إلى الباب الأمامي واضغط [F] للخروج إلى المدينة القروسطية.';
  }

  private enterHouseFromCity() {
    this.switchScene('house');
    this.rebuildPlayer(this.playerConfig, this.customFaceCanvas, false);
    if (this.player) {
      this.player.setState('stand');
      this.player.place(0, 1.8, Math.PI, 0);
    }
    this.camYaw = Math.PI;
    this.beacon.visible = false;
    this.waypointPos = { x: 0, z: 2.1 };
    SFX.door();
  }

  private exitHouseToCity() {
    SFX.door();
    this.enterCityAtDoor('home');
  }

  /* 2. Medieval City */
  private enterCityAtDoor(which: 'home' | 'guild') {
    this.switchScene('city');
    this.rebuildPlayer(this.playerConfig, this.customFaceCanvas, false);
    const door = which === 'guild' ? this.cityDoors.guild : this.cityDoors.home;
    const face = which === 'guild' ? faceTo(door.x, door.z, 0, 0) : faceTo(door.x, door.z, 0, 0);
    if (this.player) {
      this.player.setState('stand');
      this.player.place(door.x, door.z, face);
    }
    this.camYaw = face + Math.PI;
    this.camPitch = 0.26;
    this.camDist = 6.5;

    const gDoor = this.cityDoors.guild;
    this.waypointPos = { x: gDoor.x, z: gDoor.z };
    this.beacon.position.set(gDoor.x, cityH(gDoor.x, gDoor.z), gDoor.z);
    this.beacon.visible = true;

    this.objectiveTitle = 'استكشف عاصمة اللاعبين أو زر النقابة والملك';
    this.objectiveText = 'اقفز بـ [Space]، تحدّث إلى الملك والبوابات، وافتح سبورة المهمات في النقابة!';
    this.cb.onSaveChapterStep('city');
    AU.mode = 'calm';

    if (which === 'home') {
      this.showToast('عاصمة اللاعبين', 'أهلاً بك في عاصمة اللاعبين! اخرج من البوابات الأربع لمواجهة الغيلان والوحوش');
    }
    if (this.goblins.filter((g) => !g.dead).length === 0) {
      this.spawnGoblinWave();
    }
  }

  private async talkToCityNpc(actor: Actor, name: string, lines: string[]) {
    if (this.inCutscene) return;
    this.inCutscene = true;
    const oldFace = actor.face;
    if (this.player) {
      actor.face = faceTo(actor.pos.x, actor.pos.z, this.player.pos.x, this.player.pos.z);
    }
    AU.mumble(0.9, 155, 0.045);
    for (const line of lines) {
      await this.say(name, line, 4000);
    }
    actor.face = oldFace;
    this.inCutscene = false;
  }

  /* 3. Guild Hall & Party Recruitment */
  private enterGuildFromCity() {
    SFX.door();
    this.switchScene('guild');
    this.rebuildPlayer(this.playerConfig, this.customFaceCanvas, false);
    this.movePartyToScene(this.scenes.guild);

    if (this.party) {
      this.party.swordsman.place(-7.4, -3.8, 0.7);
      this.party.sorceress.place(-4.6, -3.8, -0.7);
      this.party.tamer.place(-6.0, -6.3, 0);
      this.party.wolf.pos.set(-4.0, 0, -6.4);
      this.party.wolf.face = -0.5;
      this.party.wolf.g.position.copy(this.party.wolf.pos);
    }

    if (!this.guildMembersAdded) {
      this.guildMembersAdded = true;
      this.scenes.guild.ints.push({
        x: -6,
        z: -4.6,
        r: 4.0,
        label: 'انضم إلى فرقة المغامرين (السيّاف • الساحرة • مروّض الوحوش)',
        fn: () => this.playGuildRecruitmentCutscene(),
      });
    }

    if (this.player) {
      this.player.setState('stand');
      this.player.place(0, 6.8, Math.PI, 0);
    }
    this.camYaw = 0;
    this.camPitch = 0.24;
    this.camDist = 6.2;
    this.beacon.visible = false;
    this.waypointPos = { x: -6, z: -4.6 };
    this.objectiveTitle = 'انضم إلى فرقتك في النقابة';
    this.objectiveText = 'اقترب من طاولة السيّاف والساحرة ومروّض الوحوش واضغط [F].';
    this.cb.onSaveChapterStep('guild');
    AU.mode = 'guild';
    this.showToast('نقابة المغامرين', 'ابحث عن رفاق الرحلة عند الطاولة اليسرى');
  }

  private exitGuildToCity() {
    SFX.door();
    this.enterCityAtDoor('guild');
  }

  private async playGuildRecruitmentCutscene() {
    if (!this.party || !this.player) return;
    const epoch = this.storyEpoch;
    this.inCutscene = true;
    this.canSkipCutscene = true;
    this.camOverride = true;
    this.letterbox = true;
    this.waypointPos = null;

    await Promise.race([
      this.player.goto(-6.0, -2.5, 2.6),
      sleep(2600),
    ]);
    if (this.storyEpoch !== epoch) return;
    this.player.target = null;
    this.player.onArrive = null;
    this.player.place(-6.0, -2.5, Math.PI);
    this.player.face = Math.PI;
    const { swordsman, sorceress, tamer, wolf } = this.party;
    swordsman.face = faceTo(swordsman.pos.x, swordsman.pos.z, this.player.pos.x, this.player.pos.z);
    sorceress.face = faceTo(sorceress.pos.x, sorceress.pos.z, this.player.pos.x, this.player.pos.z);
    tamer.face = faceTo(tamer.pos.x, tamer.pos.z, this.player.pos.x, this.player.pos.z);

    this.camPos.set(-1.9, 2.75, -0.35);
    this.camLook.set(-6.0, 1.5, -4.6);

    AU.mumble(1.1, 115, 0.05);
    swordsman.P.busy = true;
    swordsman.P.armR.rotation.x = -0.85;
    swordsman.P.forearmR.rotation.x = -0.55;
    swordsman.P.torso.rotation.x = 0.08;
    await this.say(
      'طارق (السيّاف)',
      'مرحباً بك! فرقتنا مكتملة تقريباً: أنا السيّاف طارق، وهذه الساحرة مورغانا، وذاك كريم مروّض الوحوش.',
      4800
    );
    swordsman.P.busy = false;
    swordsman.P.torso.rotation.x = 0;
    if (this.storyEpoch !== epoch) return;

    await this.tween(750, (t) => {
      this.camPos.set(lerp(-1.9, -2.85, t), lerp(2.75, 2.35, t), lerp(-0.35, -6.1, t));
      this.camLook.set(lerp(-6.0, sorceress.pos.x, t), 1.55, lerp(-4.6, sorceress.pos.z, t));
    });
    if (this.storyEpoch !== epoch) return;

    AU.mumble(1.0, 220, 0.05);
    sorceress.P.busy = true;
    sorceress.P.armR.rotation.x = -1.15;
    sorceress.P.forearmR.rotation.x = -0.45;
    this.emitParticles(sorceress.pos.x, sorceress.pos.y + 1.9, sorceress.pos.z, 0xc84aff, 16, 2.2, 0.08);
    await this.say(
      'مورغانا (الساحرة)',
      'لدينا مهمة سهلة في كهف الجبل الأسود... كل ما نحتاجه منك هو مساعدتنا في حمل الإمدادات الثقيلة.',
      4800
    );
    sorceress.P.busy = false;
    if (this.storyEpoch !== epoch) return;

    await this.tween(750, (t) => {
      this.camPos.set(lerp(-2.85, -8.1, t), 2.25, lerp(-6.1, -3.6, t));
      this.camLook.set(lerp(sorceress.pos.x, tamer.pos.x, t), 1.5, lerp(sorceress.pos.z, tamer.pos.z, t));
    });
    if (this.storyEpoch !== epoch) return;

    AU.mumble(0.95, 130, 0.05);
    tamer.P.busy = true;
    tamer.P.armL.rotation.x = -0.45;
    tamer.P.forearmL.rotation.x = -0.6;
    wolf.P.tail.rotation.z = 0.45;
    await this.say(
      'كريم (مروّض الوحوش)',
      'لا تقلق يا صاحبي، ذئبي ذيب يشم الخطر عن بُعد... وسنبقى متّحدين طوال الطريق.',
      4500
    );
    tamer.P.busy = false;
    if (this.storyEpoch !== epoch) return;

    await this.tween(600, (t) => {
      this.camPos.set(lerp(-8.1, -4.4, t), 2.35, lerp(-3.6, -1.6, t));
      this.camLook.set(lerp(tamer.pos.x, swordsman.pos.x, t), 1.55, lerp(tamer.pos.z, swordsman.pos.z, t));
    });
    if (this.storyEpoch !== epoch) return;

    AU.mumble(0.9, 112, 0.05);
    await this.say(
      'طارق (السيّاف)',
      'ممتاز! سنغادر المدينة بعربة الخيل مع حلول الليل. استرح أنت في مؤخرة العربة أثناء السير.',
      4500
    );
    if (this.storyEpoch !== epoch) return;

    await this.tween(750, (t) => {
      this.eyeOpenness = 1 - t;
    });
    if (this.storyEpoch !== epoch) return;

    this.finishGuildToCart();
  }

  private finishGuildToCart() {
    this.startCartSequence();
  }

  /* 4. Night Cart Ride & Half-Open Eyes Eavesdropping */
  private async startCartSequence() {
    if (!this.party) return;
    const epoch = this.storyEpoch;
    this.cb.onSaveChapterStep('cart');
    this.switchScene('road');
    this.rebuildPlayer(this.playerConfig, this.customFaceCanvas, false);
    this.movePartyToScene(this.scenes.road);

    this.inCutscene = true;
    this.canSkipCutscene = true;
    this.camOverride = true;
    this.letterbox = true;
    this.cartProgress = 12;
    this.cartRunning = true;
    this.peekPrompt = false;
    this.peekHolding = false;
    this.peekProgress = 0;
    this.eyeOpenness = 0.04;
    this.eyeBlur = 9;
    this.heavyLoad = null;
    this.waypointPos = null;
    AU.mode = 'tense';

    const { swordsman, sorceress, tamer, wolf } = this.party;
    swordsman.setState('sit');
    sorceress.setState('sit');
    tamer.setState('sit');
    if (this.player) this.player.setState('lie');
    wolf.pos.set(0, 0, roadZ(12) + 3.2);

    this.objectiveTitle = 'الرحلة الليلية بالعربة';
    this.objectiveText = 'استمع لهمس رفاقك وأنت تتظاهر بالنوم...';
    this.showToast('منتصف الليل — طريق الغابة', 'أصوات عجلات العربة تحيط بك');

    await sleep(900);
    if (this.storyEpoch !== epoch) return;

    // Enable half-open eyes peek prompt
    this.peekPrompt = true;
    this.objectiveText = 'اضغط مطوّلاً على [مسافة] أو زر "افتح عينك قليلاً" لتراهم بنصف عين!';

    SFX.creak();
    AU.heartbeat(3, 0.72);
    AU.mumble(1.1, 108, 0.035);
    await this.say(
      'طارق (همساً خافتاً)',
      'اسكتي قليلاً... انظري إن كان القروي قد غطّ في النوم. غداً عند مدخل الكهف سنحمّله الصندوق الثقيل.',
      5200,
      'اضغط مطوّلاً على [مسافة] للتصنّت بنصف عين، أو انقر للمتابعة'
    );
    if (this.storyEpoch !== epoch) return;

    // Gently open slit slightly even if player didn't press, so story remains readable
    if (!this.peekHolding) {
      this.eyeOpenness = 0.34;
      this.eyeBlur = 4;
    }

    SFX.creak();
    AU.mumble(1.0, 210, 0.035);
    AU.heartbeat(4, 0.56);
    await this.say(
      'مورغانا (همساً)',
      'وبمجرد أن يقترب من حافة الحفرة العميقة... سينزلق بثقله ولن يخرج منها أبداً! ماذا عن مروّض الوحوش؟',
      5400,
      'استمر بالاستماع...'
    );
    if (this.storyEpoch !== epoch) return;

    AU.mumble(1.1, 105, 0.04);
    AU.heartbeat(5, 0.44);
    await this.say(
      'طارق (ببرود قاتل)',
      'كريم عاطفي أكثر من اللازم... إذا حاول إنقاذه أو فتح فمه، فسيذوق طعم نصلي في الظلام!',
      5200
    );
    if (this.storyEpoch !== epoch) return;

    await this.say(
      this.playerConfig.displayName,
      '(في نفسك) يا إلهي... إنهم يخططون للتخلص مني داخل الكهف! قلبي يكاد يتوقف!',
      4200
    );
    if (this.storyEpoch !== epoch) return;

    this.peekPrompt = false;
    this.peekHolding = false;
    await this.tween(800, (t) => {
      this.eyeOpenness = lerp(this.eyeOpenness, 0, t);
    });
    if (this.storyEpoch !== epoch) return;

    this.cartRunning = false;
    this.startCaveSequence();
  }

  /* 5. Cave Heavy Load, Slip in Pit, Bloody Betrayal, Hysterical Scream */
  private async startCaveSequence() {
    if (!this.party) return;
    const epoch = this.storyEpoch;
    this.cb.onSaveChapterStep('cave');
    this.switchScene('cave');
    this.rebuildPlayer(this.playerConfig, this.customFaceCanvas, true);
    this.movePartyToScene(this.scenes.cave);

    this.inCutscene = false;
    this.canSkipCutscene = false;
    this.camOverride = false;
    this.letterbox = false;
    this.pitTriggered = false;
    this.peekPrompt = false;
    this.peekHolding = false;
    this.eyeOpenness = 1;
    this.eyeBlur = 0;
    this.vignetteAlpha = 0.14;
    this.heavyLoad = 94;
    this.clearBlood();
    AU.mode = 'tense';

    const { swordsman, sorceress, tamer, wolf } = this.party;
    swordsman.place(-2.4, -22, Math.PI);
    sorceress.place(2.2, -23, Math.PI);
    tamer.place(-2.6, 12, Math.PI);
    wolf.pos.set(-4.0, 0, 14);
    wolf.face = Math.PI;
    wolf.g.position.set(wolf.pos.x, this.curScene.h(wolf.pos.x, wolf.pos.z), wolf.pos.z);

    if (this.player) {
      this.player.setState('stand');
      this.player.place(0.5, 24, Math.PI);
    }
    this.camYaw = 0;
    this.camPitch = 0.24;
    this.camDist = 5.4;

    this.waypointPos = { x: PIT.x, z: PIT.z + PIT.r + 2 };
    this.objectiveTitle = 'امشِ بالحمولة الثقيلة';
    this.objectiveText = 'الحقيبة ثقيلة جداً على ظهرك... سر للأمام نحو رفاقك عند حافة الكهف.';
    this.showToast('مدخل الكهف المظلم', 'تحمّل ثقل الحمولة وتقدّم بحذر');

    // Tamer walks gently near you at first
    tamer.goto(-2.0, 0, 1.5);
    await this.say(
      'طارق (بصوت زائف)',
      'تقدّم بسرعة بالحمولة أيها القروي! بقيت خطوات قليلة قبل أن نصل إلى مدخل الكهف!',
      4500
    );
    if (this.storyEpoch !== epoch) return;
  }

  private async playCaveBetrayalCutscene() {
    if (this.pitTriggered || !this.party || !this.player) return;
    this.pitTriggered = true;
    const epoch = this.storyEpoch;

    this.inCutscene = true;
    this.canSkipCutscene = true;
    this.camOverride = true;
    this.letterbox = true;
    this.waypointPos = null;
    AU.mode = 'horror';

    const { swordsman, sorceress, tamer, wolf } = this.party;

    // 1. Ground crumbles & player slips and tumbles into the dark pit!
    SFX.crumble();
    this.camShake = 0.55;
    this.emitParticles(this.player.pos.x, this.player.pos.y + 0.3, this.player.pos.z, 0x6a5a44, 30, 5.4, 1.5);
    this.say(this.playerConfig.displayName, 'الحجارة تنهار تحت قدميّ!! لاااا!!', 2600);

    const sx = this.player.pos.x;
    const sz = this.player.pos.z;
    const sy = this.player.pos.y;
    const pitBottomY = this.curScene.h(PIT.x, PIT.z);

    this.player.P.busy = true;
    await this.tween(1450, (t) => {
      const ease = t * t;
      this.player!.pos.x = lerp(sx, PIT.x + 0.35, ease);
      this.player!.pos.z = lerp(sz, PIT.z + 1.15, ease);
      this.player!.pos.y = lerp(sy, pitBottomY, ease);
      this.player!.g.rotation.x = lerp(0, -1.15, ease);
      this.player!.g.rotation.z = lerp(0, 0.38, ease);
      this.player!.P.armL.rotation.x = -1.9 + Math.sin(t * 14) * 0.4;
      this.player!.P.armR.rotation.x = -1.9 - Math.sin(t * 14) * 0.4;
      this.player!.P.kneeL.rotation.x = 0.85;
      this.player!.P.kneeR.rotation.x = 0.55;
      this.camPos.set(
        this.player!.pos.x + 1.3,
        this.player!.pos.y + 3.0,
        this.player!.pos.z + 4.3
      );
      this.camLook.set(this.player!.pos.x, this.player!.pos.y + 1.0, this.player!.pos.z);
    }, 'linear');
    if (this.storyEpoch !== epoch) return;

    SFX.thud();
    this.camShake = 0.9;
    this.heavyLoad = null;
    this.player.P.busy = false;
    this.player.setState('sit');
    this.player.face = faceTo(this.player.pos.x, this.player.pos.z, PIT.x, PIT.z + PIT.r);

    // 2. Beast Tamer rushes to the pit rim with his Wolf & drops to one knee to rescue you!
    const rimX = PIT.x - 0.5;
    const rimZ = PIT.z + PIT.r - 1.4;
    tamer.goto(rimX, rimZ, 4.9);
    wolf.pos.set(rimX - 2.2, this.curScene.h(rimX - 2.2, rimZ + 0.6), rimZ + 0.6);

    await this.tween(1450, (t) => {
      wolf.pos.x = lerp(wolf.pos.x, rimX - 1.4, 0.08);
      wolf.pos.z = lerp(wolf.pos.z, rimZ + 0.4, 0.08);
      wolf.pos.y = this.curScene.h(wolf.pos.x, wolf.pos.z);
      wolf.walk += 0.28;
      animWolf(wolf.P, wolf.walk, 1);
      wolf.g.position.copy(wolf.pos);

      this.camPos.set(
        lerp(this.player!.pos.x + 1.3, PIT.x + 1.9, t),
        lerp(pitBottomY + 3.0, pitBottomY + 2.2, t),
        lerp(this.player!.pos.z + 4.3, PIT.z - 2.4, t)
      );
      this.camLook.set(rimX, this.curScene.h(rimX, rimZ) + 1.3, rimZ);
    });
    if (this.storyEpoch !== epoch) return;

    tamer.place(rimX, rimZ, faceTo(rimX, rimZ, PIT.x, PIT.z));
    tamer.setState('kneel');
    tamer.P.busy = true;
    tamer.P.armR.rotation.x = -1.65;
    tamer.P.forearmR.rotation.x = -0.15;
    tamer.P.armL.rotation.x = -0.85;
    AU.mumble(1.0, 125, 0.05);
    await this.say(
      'كريم (مروّض الوحوش)',
      'تمسّك! لن أتركك تموت هنا! مدّ يدك إليّ وسأسحبك مع ذيب للأعلى!',
      3800
    );
    if (this.storyEpoch !== epoch) return;

    // 3. Sorceress casts an arcane projectile bolt that blasts the Wolf!
    sorceress.place(rimX + 3.8, rimZ + 2.1, faceTo(rimX + 3.8, rimZ + 2.1, wolf.pos.x, wolf.pos.z));
    swordsman.place(rimX + 1.1, rimZ + 4.4, faceTo(rimX + 1.1, rimZ + 4.4, rimX, rimZ));

    sorceress.P.busy = true;
    sorceress.P.armR.rotation.x = -1.85;
    sorceress.P.forearmR.rotation.x = -0.2;
    SFX.magic();

    const bolt = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xdd6bff })
    );
    const startBolt = new THREE.Vector3(sorceress.pos.x - 0.3, sorceress.pos.y + 1.8, sorceress.pos.z - 0.3);
    const endBolt = new THREE.Vector3(wolf.pos.x, wolf.pos.y + 0.6, wolf.pos.z);
    this.curScene.g.add(bolt);
    await this.tween(320, (t) => {
      bolt.position.lerpVectors(startBolt, endBolt, t);
      bolt.scale.setScalar(1 + Math.sin(t * Math.PI) * 0.6);
    }, 'linear');
    this.curScene.g.remove(bolt);

    this.emitParticles(wolf.pos.x, wolf.pos.y + 0.7, wolf.pos.z, 0xc84aff, 34, 7.2, 1.4);
    SFX.yelp();
    SFX.growl();
    this.camShake = 0.55;
    wolf.g.rotation.z = Math.PI / 2;
    wolf.pos.x -= 2.3;
    wolf.g.position.copy(wolf.pos);
    sorceress.P.busy = false;

    await this.say('مورغانا (الساحرة)', 'ابتعد أيها الوحش اللعين! حان وقت إنهاء هذه المهزلة!', 2900);
    if (this.storyEpoch !== epoch) return;

    // 4. Swordsman stalks behind kneeling Beast Tamer and executes a brutal 2-stage lunge & stab!
    await swordsman.goto(rimX + 0.55, rimZ + 1.05, 4.6);
    if (this.storyEpoch !== epoch) return;
    swordsman.face = faceTo(swordsman.pos.x, swordsman.pos.z, tamer.pos.x, tamer.pos.z);

    swordsman.P.busy = true;
    // Windup: torso twists back, sword raised overhead
    await this.tween(280, (t) => {
      swordsman.P.torso.rotation.x = lerp(0, -0.25, t);
      swordsman.P.torso.rotation.y = lerp(0, -0.35, t);
      swordsman.P.armR.rotation.x = lerp(-0.3, -2.65, t);
      swordsman.P.forearmR.rotation.x = lerp(-0.2, -0.75, t);
    }, 'out');
    // Lunge & Thrust straight down into Karim!
    const stabStartX = swordsman.pos.x;
    const stabStartZ = swordsman.pos.z;
    await this.tween(160, (t) => {
      swordsman.pos.x = lerp(stabStartX, tamer.pos.x + 0.25, t * 0.45);
      swordsman.pos.z = lerp(stabStartZ, tamer.pos.z + 0.55, t * 0.45);
      swordsman.P.torso.rotation.x = lerp(-0.25, 0.36, t);
      swordsman.P.torso.rotation.y = lerp(-0.35, 0.2, t);
      swordsman.P.armR.rotation.x = lerp(-2.65, 0.25, t);
      swordsman.P.forearmR.rotation.x = lerp(-0.75, -0.05, t);
    }, 'linear');
    if (this.storyEpoch !== epoch) return;

    // IMPACT: Stab + Crimson Blood Spray + 2D Screen Blood Splatter!
    SFX.stab();
    this.camShake = 1.35;
    this.vignetteAlpha = 0.82;
    this.splatBlood(30);
    this.emitParticles(tamer.pos.x, tamer.pos.y + 1.15, tamer.pos.z, 0x9b0a0a, 62, 7.6, 1.8);
    this.emitParticles(tamer.pos.x, tamer.pos.y + 1.05, tamer.pos.z, 0xd81818, 34, 5.8, 1.4);

    // Expanding dark blood pool on ground
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(1.55, 22),
      new THREE.MeshBasicMaterial({ color: 0x5c0307, transparent: true, opacity: 0.92 })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.scale.setScalar(0.2);
    pool.position.set(tamer.pos.x, this.curScene.h(tamer.pos.x, tamer.pos.z) + 0.08, tamer.pos.z);
    this.curScene.g.add(pool);
    this.tween(700, (t) => {
      pool.scale.setScalar(lerp(0.2, 1.05, t));
    }, 'out');

    await sleep(340);
    if (this.storyEpoch !== epoch) return;
    SFX.thud();
    tamer.P.busy = false;
    tamer.setState('dead');
    // As Karim dies, he tumbles down near you toward the dark pit edge
    const kStartX = tamer.pos.x;
    const kStartZ = tamer.pos.z;
    const kStartY = tamer.pos.y;
    const kEndX = PIT.x - 1.15;
    const kEndZ = PIT.z + 1.85;
    const kEndY = this.curScene.h(kEndX, kEndZ);
    await this.tween(750, (t) => {
      const e = t * t;
      tamer.pos.x = lerp(kStartX, kEndX, e);
      tamer.pos.z = lerp(kStartZ, kEndZ, e);
      tamer.pos.y = lerp(kStartY, kEndY, e);
      tamer.g.rotation.z = lerp(0.18, 0.72, e);
      tamer.apply(0);
    }, 'linear');
    if (this.storyEpoch !== epoch) return;

    swordsman.P.torso.rotation.set(0, 0, 0);
    swordsman.P.busy = false;

    await this.say('طارق (بدم بارد)', 'انتهى أمر هذا الأحمق... لن يرى أحدكما نور الشمس بعد اليوم!', 3600);
    if (this.storyEpoch !== epoch) return;

    // Traitors turn and walk into the glowing red cave
    swordsman.goto(-1, -64, 2.3);
    sorceress.goto(1.5, -64, 2.3);

    // 5. Dramatic close-up swirling onto the Player's sculpted 3D Face -> Hysterical Screaming!
    this.setPlayerScreamFace(true);
    this.player.P.busy = true;
    this.player.P.armL.rotation.x = -2.25;
    this.player.P.armR.rotation.x = -2.25;
    this.player.P.forearmL.rotation.x = -0.65;
    this.player.P.forearmR.rotation.x = -0.65;
    this.player.P.head.rotation.x = -0.34;
    this.player.P.torso.rotation.x = -0.14;

    AU.scream(3.2);
    AU.heartbeat(7, 0.34);
    this.splatBlood(14);
    this.camShake = 1.15;

    const headWorld = this._v1.set(
      this.player.pos.x,
      this.player.pos.y + 1.48,
      this.player.pos.z
    );
    this.say(
      this.playerConfig.displayName,
      'لااااااا!! كريم!! أيها الخونة القتلة!! لااااااا!!',
      3800
    );

    await this.tween(3400, (t) => {
      const ang = this.player!.face + lerp(0.42, -0.42, t);
      const dist = lerp(2.75, 1.45, t);
      this.camPos.set(
        headWorld.x + Math.sin(ang) * dist,
        headWorld.y + 0.28 + Math.sin(t * 28) * 0.06,
        headWorld.z + Math.cos(ang) * dist
      );
      this.camLook.set(headWorld.x, headWorld.y + 0.02, headWorld.z);
      this.player!.P.armL.rotation.z = Math.sin(t * 34) * 0.35;
      this.player!.P.armR.rotation.z = -Math.sin(t * 34) * 0.35;
      this.player!.P.head.rotation.y = Math.sin(t * 30) * 0.24;
      this.camShake = 0.68 * (1 - t * 0.35);
    }, 'linear');
    if (this.storyEpoch !== epoch) return;

    // Eyes slowly shut in the darkness of the pit
    await this.tween(1050, (t) => {
      this.eyeOpenness = 1 - t;
      this.eyeBlur = lerp(0, 12, t);
    });
    if (this.storyEpoch !== epoch) return;

    this.player.P.busy = false;
    this.deepCaveEpoch = epoch;
    await this.runDeepCaveEncounter(epoch);
  }

  private async runDeepCaveEncounter(epoch: number) {
    if (!this.player) return;
    this.switchScene('deep_cave');
    this.rebuildPlayer(this.playerConfig, this.customFaceCanvas, false);
    this.setPlayerScreamFace(false);
    this.clearBlood();

    this.inCutscene = true;
    this.canSkipCutscene = true;
    this.camOverride = true;
    this.letterbox = true;
    this.heavyLoad = null;
    this.vignetteAlpha = 0.34;
    this.deepCaveStage = 'crawl_room1';
    AU.mode = 'horror';
    AU.amb = 'cave';

    this.player.setState('crawl');
    this.player.place(0, 14.5, Math.PI, 0);
    this.camYaw = 0;
    this.camPitch = 0.14;
    this.camDist = 3.5;

    this.camPos.set(0.7, 0.85, 16.5);
    this.camLook.set(0, 0.45, 12.2);

    // Wake up inside Chamber 1 (تتفييق وتتلق راسك فالحجرة الأولى)
    await this.tween(900, (t) => {
      this.eyeOpenness = lerp(0, 0.42, t);
      this.eyeBlur = lerp(12, 6, t);
    });
    if (this.storyEpoch !== epoch) return;
    await sleep(220);
    await this.tween(420, (t) => {
      this.eyeOpenness = lerp(0.42, 0.18, t);
    });
    if (this.storyEpoch !== epoch) return;
    await this.tween(950, (t) => {
      this.eyeOpenness = lerp(0.18, 1, t);
      this.eyeBlur = lerp(6, 0, t);
    });
    if (this.storyEpoch !== epoch) return;

    SFX.breath();
    this.showToast('أعماق الكهف — الحجرة الأولى', 'تستيقظ مصاباً ولا تستطيع سوى الزحف');
    await this.say(
      this.playerConfig.displayName,
      'آه... يدي معوجة ورجلي مكسورة! أنا داخل حجرة مظلمة في الكهف... يجب أن أزحف للخروج منها!',
      4200
    );
    if (this.storyEpoch !== epoch) return;

    // Hand control to player to crawl out of Chamber 1
    this.inCutscene = false;
    this.camOverride = false;
    this.letterbox = false;
    this.waypointPos = { x: 0, z: 4.2 };
    this.objectiveTitle = 'ازحف للخروج من الحجرة الأولى';
    this.objectiveText = 'تحرّك للأمام (W أو عصا التحكم) لتزحف وتخرج من باب هذه الحجرة الحجرية.';
  }

  private async onExitChamber1(epoch: number) {
    if (!this.player || this.storyEpoch !== epoch) return;
    this.deepCaveStage = 'crawl_to_room2';
    this.inCutscene = true;
    this.camOverride = true;
    this.letterbox = true;

    SFX.drip();
    // Pan forward down the tunnel to reveal the glowing second chamber ahead!
    const px = this.player.pos.x;
    const pz = this.player.pos.z;
    await this.tween(1100, (t) => {
      this.camPos.set(lerp(px, 0, t), lerp(1.1, 1.35, t), lerp(pz + 2.8, pz + 1.8, t));
      this.camLook.set(0, 1.1, lerp(pz - 3, -15.5, t));
    });
    if (this.storyEpoch !== epoch) return;

    this.showToast('حجرة ثانية بالأمام!', 'ضوء دافئ يلمع في عمق الكهف — ازحف حتى تدخل إليها');
    await this.say(
      this.playerConfig.displayName,
      'هناك حجرة أخرى مضيئة في الأمام! سأواصل الزحف حتى أدخل إليها...',
      3600
    );
    if (this.storyEpoch !== epoch) return;

    this.inCutscene = false;
    this.camOverride = false;
    this.letterbox = false;
    this.waypointPos = { x: 0, z: -11.5 };
    this.objectiveTitle = 'ازحف حتى تدخل الحجرة الثانية';
    this.objectiveText = 'واصل الزحف عبر الممر حتى تدخل إلى الحجرة الثانية المضيئة.';
  }

  private async runChamber2OldManCutscene(epoch: number) {
    if (!this.player || this.storyEpoch !== epoch) return;
    this.deepCaveStage = 'cutscene';
    this.inCutscene = true;
    this.canSkipCutscene = false;
    this.camOverride = true;
    this.letterbox = true;
    this.waypointPos = null;
    this.player.spd = 0;
    AU.mode = 'mystic';

    if (this.hermit) {
      this.hermit.setState('sit');
      this.hermit.place(1.9, -16.8, faceTo(1.9, -16.8, -1.7, -16.4), 0.12);
    }

    // Camera looks into Chamber 2 showing the Old Man seated with tea & empty chair
    await this.tween(1100, (t) => {
      this.camPos.set(
        lerp(this.player!.pos.x, -3.2, t),
        lerp(1.2, 2.0, t),
        lerp(this.player!.pos.z + 2.6, -12.6, t)
      );
      this.camLook.set(lerp(0, 0.7, t), 1.1, lerp(-14, -16.6, t));
    });
    if (this.storyEpoch !== epoch) return;

    SFX.sip();
    AU.mumble(1.0, 96, 0.045);
    this.showToast('أعماق الكهف — الحجرة الثانية', 'تجد عجوزاً يحتسي الشاي أمام كرسيٍّ فارغ لك');
    await this.say(
      'العجوز (يحتسي الشاي بهدوء)',
      'كنت تنتسناك من زمان يا ولدي... لا تزحف على الحجر البارد، سأرفعك بسحري إلى الكرسي.',
      4400
    );
    if (this.storyEpoch !== epoch) return;

    // 1. Old Man raises his magic staff & levitates the player through the air onto the chair! (تيطيرك العجوز بالسحر ديالو للكرسي)
    if (this.hermit) {
      this.hermit.P.busy = true;
      this.hermit.P.armR.rotation.x = -1.75;
      this.hermit.P.forearmR.rotation.x = -0.35;
    }
    SFX.levitate();
    this.showToast('سحر الرفع والتحليق', 'العجوز يرفعك بسحره الذهبي ويُجلسك على الكرسي...');

    const startX = this.player.pos.x;
    const startY = this.player.pos.y;
    const startZ = this.player.pos.z;
    const chairX = -1.7;
    const chairZ = -16.4;
    const chairFace = faceTo(chairX, chairZ, 1.9, -16.8);

    this.player.P.busy = true;
    await this.tween(2400, (t) => {
      const arc = Math.sin(t * Math.PI) * 1.45;
      this.player!.pos.x = lerp(startX, chairX, t);
      this.player!.pos.z = lerp(startZ, chairZ, t);
      this.player!.pos.y = lerp(startY, 0.12, t) + arc;
      this.player!.face = lerpAng(Math.PI, chairFace, t);
      this.player!.g.rotation.x = lerp(Math.PI / 2 - 0.14, 0, Math.min(1, t * 1.15));
      this.player!.g.position.y = lerp(0.28, -0.45, t);
      this.player!.P.legL.rotation.x = lerp(0.15, -1.42, t);
      this.player!.P.legR.rotation.x = lerp(0.22, -1.42, t);
      this.player!.P.kneeL.rotation.x = lerp(0.45, 1.42, t);
      this.player!.P.kneeR.rotation.x = lerp(0.18, 1.42, t);
      this.player!.P.head.rotation.x = lerp(-0.92, 0, t);
      this.player!.apply(0);

      if (Math.random() < 0.45) {
        this.emitParticles(
          this.player!.pos.x + (Math.random() - 0.5) * 0.7,
          this.player!.pos.y + 0.4,
          this.player!.pos.z + (Math.random() - 0.5) * 0.7,
          Math.random() < 0.5 ? 0xf5d46b : 0x5eead4,
          2,
          1.4,
          -0.25
        );
      }

      this.camPos.set(lerp(-3.2, -3.5, t), lerp(2.0, 2.25, t), lerp(-12.6, -14.2, t));
      this.camLook.set(this.player!.pos.x, this.player!.pos.y + 0.85, this.player!.pos.z);
    }, 'smooth');
    if (this.storyEpoch !== epoch) return;

    this.player.P.busy = false;
    this.player.setState('sit');
    this.player.place(chairX, chairZ, chairFace, 0.12);
    if (this.hermit) {
      this.hermit.P.busy = false;
      this.hermit.P.armR.rotation.x = -0.55;
      this.hermit.P.forearmR.rotation.x = -0.55;
    }

    // 2. Old Man heals the player's broken leg and twisted arm (وتيشافييك)
    SFX.heal();
    this.showToast('جلسة الشفاء العجيبة', 'العجوز يداوي يدك المعوجة ورجلك المكسورة بسحره...');
    for (let burst = 0; burst < 3; burst++) {
      this.emitParticles(this.player.pos.x, this.player.pos.y + 0.9, this.player.pos.z, 0xf7d86a, 24, 3.2, -0.35);
    }

    await this.tween(3200, (t) => {
      this.vignetteAlpha = lerp(0.34, 0, t);
      if (Math.random() < 0.35) {
        this.emitParticles(
          this.player!.pos.x + (Math.random() - 0.5) * 0.5,
          this.player!.pos.y + 0.5,
          this.player!.pos.z + (Math.random() - 0.5) * 0.5,
          0xffe58f,
          1,
          1.2,
          -0.4
        );
      }
      this.camPos.set(lerp(-3.5, -2.75, t), lerp(2.25, 1.58, t), lerp(-14.2, -15.35, t));
      this.camLook.set(lerp(this.player!.pos.x, 1.85, t), lerp(0.95, 1.25, t), lerp(this.player!.pos.z, -16.75, t));
    }, 'out');
    if (this.storyEpoch !== epoch) return;

    this.vignetteAlpha = 0;
    this.showToast('تعافي كامل', 'شُفيت يدك ورجلك تماماً! انظر إلى العجوز واسأله');

    // 3. Look face-to-face at the Old Man and ask him! (ومن بعد تتشووف فييه وتتسولوو)
    this.camPos.set(-2.75, 1.58, -15.35);
    this.camLook.set(1.85, 1.25, -16.75);

    let choiceId = '1';
    if (this.cb.onShowCaveChoices) {
      await new Promise<void>((resolve) => {
        this.cb.onShowCaveChoices!(
          [
            { id: '1', label: 'فين أنا وشكون انته؟' },
            { id: '2', label: 'فيناهو صاحبي وعلاش معالجتيه؟' },
            { id: '3', label: 'كيفاش قدرتي تطيرني وتداويني بسحرك؟' },
          ],
          (id) => {
            SFX.choice();
            choiceId = id;
            resolve();
          }
        );
      });
    }
    if (this.storyEpoch !== epoch) return;

    AU.mumble(1.1, 98, 0.045);
    if (choiceId === '1') {
      await this.say(
        'العجوز',
        'أنت في معبد الأرواح المنسية بقلب الجبل... وأنا حارس الحكاية القديمة التي لم تنتهِ بعد.',
        4600
      );
    } else if (choiceId === '2') {
      await this.say(
        'العجوز (يبتسم ويتحول إلى روح كريم)',
        'تسال عن صاحبك؟ أنا روح كريم الذي رافق أباك... تنكرت في هذه الهيئة العجوز لأختبر قلبك.',
        5200
      );
      await this.say(
        'كريم (الروح)',
        'لقد عشتَ مع جدتك المريضة، ووالداك ضحيا بروحيهما من أجلك أنت وحدك... والآن حان وقت اختيار مسارك.',
        5200
      );
    } else {
      await this.say(
        'العجوز (يبتسم بحكمة)',
        'السحر الذي شفاك ورفعك هو إرث دمك القديم... والآن بعد أن عُوفيت، اختر مسار قوتك لتنتقم من الخونة!',
        5000
      );
    }
    if (this.storyEpoch !== epoch) return;

    let chosenClass: CharacterClassType = 'swordsman';
    if (this.cb.onShowClassSelector) {
      await new Promise<void>((resolve) => {
        this.cb.onShowClassSelector!((cls) => {
          SFX.choice();
          chosenClass = cls;
          resolve();
        });
      });
    }
    if (this.storyEpoch !== epoch) return;

    this.playerConfig.classType = chosenClass;
    this.player.P.busy = false;
    this.inCutscene = false;
    this.canSkipCutscene = false;
    this.deepCaveStage = 'none';
    this.cb.onSaveChapterStep('complete');
    this.cb.onChapterComplete();
  }

  /* ============ Blood & 3D Particles ============ */
  private emitParticles(
    x: number,
    y: number,
    z: number,
    col: number,
    n: number,
    spd: number,
    grav = 1.2
  ) {
    for (let i = 0; i < n; i++) {
      if (this.particles.length > 180) {
        const old = this.particles.shift()!;
        old.mesh.parent?.remove(old.mesh);
      }
      const mesh = new THREE.Mesh(
        this.partGeo,
        new THREE.MeshBasicMaterial({ color: C(col) })
      );
      mesh.position.set(x, y, z);
      mesh.scale.setScalar(rand(0.5, 1.5));
      this.curScene.g.add(mesh);
      const a = Math.random() * TAU;
      const sp = rand(0.3, 1) * spd;
      this.particles.push({
        mesh,
        vx: Math.cos(a) * sp,
        vy: rand(0.4, 1.4) * spd,
        vz: Math.sin(a) * sp,
        life: 0,
        maxLife: rand(0.6, 1.5),
        grav,
      });
    }
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.mesh.parent?.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 9.8 * p.grav * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const scale = (1 - p.life / p.maxLife) * 1.1;
      p.mesh.scale.setScalar(Math.max(0.05, scale));
    }
  }

  private splatBlood(count: number) {
    const ctx = this.bloodCanvas.getContext('2d');
    if (!ctx) return;
    const w = this.bloodCanvas.width;
    const h = this.bloodCanvas.height;
    for (let i = 0; i < count; i++) {
      const edgeBias = Math.random() < 0.72;
      const cx = edgeBias
        ? Math.random() < 0.5
          ? rand(0, w * 0.34)
          : rand(w * 0.66, w)
        : rand(w * 0.2, w * 0.8);
      const cy = edgeBias
        ? Math.random() < 0.5
          ? rand(0, h * 0.35)
          : rand(h * 0.65, h)
        : rand(h * 0.2, h * 0.8);
      const r = rand(14, 54);
      ctx.fillStyle = `rgba(${Math.round(rand(110, 175))}, ${Math.round(rand(4, 18))}, ${Math.round(rand(8, 22))}, ${rand(0.45, 0.82)})`;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.fill();
      for (let d = 0; d < 6; d++) {
        const a = Math.random() * TAU;
        const dist = rand(r * 0.8, r * 2.4);
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, rand(3, 12), 0, TAU);
        ctx.fill();
      }
      // Drip
      ctx.fillRect(cx - 2, cy, rand(2, 5), rand(28, 95));
    }
  }

  private clearBlood() {
    const ctx = this.bloodCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, this.bloodCanvas.width, this.bloodCanvas.height);
  }

  /* ============ Main Frame Loop ============ */
  private afterDraw(cb: () => void) {
    try {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush?.();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.softTimer = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.softTimer = window.setTimeout(cb, 80);
        }
      };
      this.softTimer = window.setTimeout(poll, 5);
    } catch {
      this.softTimer = window.setTimeout(cb, 80);
    }
  }

  private scheduleLoop() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.rafId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick() {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    if (!this.paused) {
      try {
        this.elapsed += dt;
        this.update(dt, now);
      } catch (err) {
        console.warn('Game update skipped frame after error:', err);
      }
      const usePost =
        !this.isSoftwareGl &&
        this.composer &&
        (this.resolvedQuality === 'high' ||
          (this.resolvedQuality === 'balanced' && this.deviceMode === 'pc'));
      if (usePost && this.composer) {
        try {
          this.composer.render();
        } catch (err) {
          console.warn('Post-processing disabled after GPU render error:', err);
          this.composer = null;
          try {
            this.renderer.render(this.root, this.camera);
          } catch {
            // ignore transient context loss
          }
        }
      } else {
        try {
          this.renderer.render(this.root, this.camera);
        } catch {
          // ignore transient context loss
        }
      }
    }
    this.scheduleLoop();
  }

  private update(dt: number, now: number) {
    // Stage character creator preview
    if (this.stageMode) {
      if (this.curScene.fires) {
        this.curScene.fires.forEach((f, idx) => {
          f.scale.set(
            1 + Math.sin(this.elapsed * 14 + idx) * 0.14,
            1 + Math.cos(this.elapsed * 18 + idx) * 0.22,
            1
          );
        });
      }
      if (this.player) {
        if (!this.pointerDown) this.player.face += dt * 0.42;
        this.player.apply(dt);
      }
      if (this.stageLayout === 'menu') {
        // Main Menu: 3D character ALWAYS stands clearly on the right, menu on the left
        if (this.camera.aspect < 1.05) {
          this.camera.position.set(-0.08, 1.62, 4.45);
          this.camera.lookAt(-0.74, 1.16, 0);
        } else {
          this.camera.position.set(-0.08, 1.66, 3.85);
          this.camera.lookAt(-1.42, 1.15, 0);
        }
      } else if (this.deviceMode === 'phone') {
        this.camera.position.set(0, 1.9, 4.15);
        this.camera.lookAt(0, 1.38, 0);
      } else {
        // Character creator: center character between side panels
        this.camera.position.set(0, 1.72, 3.65);
        this.camera.lookAt(0, 1.28, 0);
      }
      this.emitHudThrottled(now);
      return;
    }

    // Update flickering fires & cave red pulse
    if (this.curScene.fires) {
      this.curScene.fires.forEach((f, idx) => {
        f.scale.set(
          1 + Math.sin(this.elapsed * 14 + idx) * 0.14,
          1 + Math.cos(this.elapsed * 18 + idx) * 0.22,
          1
        );
      });
    }
    if (this.curScene.fireL) {
      this.curScene.fireL.intensity = 1.7 + Math.sin(this.elapsed * 15) * 0.3;
    }
    if (this.curScene.caveGlow) {
      this.curScene.caveGlow.intensity = 2.1 + Math.sin(this.elapsed * 3.5) * 0.5;
    }

    // Update all actors in active scene
    for (const a of this.curScene.acts) {
      if (a === this.player) continue;
      a.update(dt);
    }

    // Update remote multiplayer actors smoothly
    for (const entry of this.remotes.values()) {
      if (!entry.actor || entry.data.sceneId !== this.curScene.id) continue;
      const a = entry.actor;
      const k = 1 - Math.exp(-10 * dt);
      a.pos.x = lerp(a.pos.x, entry.targetX, k);
      a.pos.y = lerp(a.pos.y, entry.targetY, k);
      a.pos.z = lerp(a.pos.z, entry.targetZ, k);
      a.face = lerpAng(a.face, entry.targetFace, k);
      a.spd = entry.spd;
      if (a.state !== entry.state) a.setState(entry.state);
      a.apply(dt);
    }

    // Update cart ride scene
    if (this.curScene.id === 'road' && this.party && this.cartRunning) {
      this.updateCartRide(dt);
    }

    // Update player movement when not in cutscene (or animate goto during cutscene!)
    if (this.player && !this.inCutscene) {
      this.updatePlayerControl(dt);
    } else if (this.player) {
      if (this.player.target) {
        this.player.update(dt);
      } else {
        this.player.apply(dt);
      }
    }

    // Half-open eye peek logic during cart cutscene
    if (this.peekPrompt) {
      const targetOpen = this.peekHolding ? 0.44 : 0.08;
      const targetBlur = this.peekHolding ? 2.5 : 8;
      this.eyeOpenness = lerp(this.eyeOpenness, targetOpen, 1 - Math.exp(-7 * dt));
      this.eyeBlur = lerp(this.eyeBlur, targetBlur, 1 - Math.exp(-7 * dt));
      this.peekProgress = clamp((this.eyeOpenness - 0.08) / 0.36, 0, 1);
    }

    // Cave pit proximity check
    if (this.curScene.id === 'cave' && !this.pitTriggered && this.player) {
      const dPit = Math.hypot(this.player.pos.x - PIT.x, this.player.pos.z - PIT.z);
      if (dPit < PIT.r + 3.2 || this.player.pos.z < PIT.z + PIT.r + 2.6) {
        this.playCaveBetrayalCutscene();
      }
    }

    // Deep Cave chamber-to-chamber crawling progression
    if (this.curScene.id === 'deep_cave' && !this.inCutscene && this.player) {
      if (this.deepCaveStage === 'crawl_room1' && this.player.pos.z <= 4.6) {
        this.onExitChamber1(this.deepCaveEpoch);
      } else if (this.deepCaveStage === 'crawl_to_room2' && this.player.pos.z <= -10.2) {
        this.runChamber2OldManCutscene(this.deepCaveEpoch);
      }
    }

    // Interactive zones
    this.activeZone = null;
    if (this.player && !this.inCutscene) {
      let bestDist = Infinity;
      for (const z of this.curScene.ints) {
        const d = Math.hypot(this.player.pos.x - z.x, this.player.pos.z - z.z);
        if (d < z.r && d < bestDist) {
          bestDist = d;
          this.activeZone = { label: z.label, fn: z.fn };
        }
      }
    }

    // Teleporter Gate animation, Combat, AI Hero/Friend Bots, Wild/Tamed Beasts & Spells in City
    if (this.curScene.id === 'city') {
      if (this.curScene.portal) {
        const p = this.curScene.portal;
        p.ringOuter.rotation.z += dt * 1.1;
        p.ringInner.rotation.z -= dt * 1.8;
        p.vortex.scale.setScalar(0.95 + Math.sin(this.elapsed * 3.2) * 0.05);
        p.light.intensity = 2.2 + Math.sin(this.elapsed * 5.2) * 0.5;
      }

      if (this.attackCd > 0) this.attackCd = Math.max(0, this.attackCd - dt);
      this.mp = Math.min(this.maxMp, this.mp + 5.8 * dt);
      this.hp = Math.min(this.maxHp, this.hp + 1.1 * dt);

      // Update Warlock Shadow Shield aura visual
      if (this.player && this.warlockShieldUntil > now) {
        if (!this.warlockShieldMesh) {
          this.warlockShieldMesh = new THREE.Mesh(
            new THREE.SphereGeometry(1.15, 16, 12),
            new THREE.MeshBasicMaterial({ color: C(0x3dffa0), transparent: true, opacity: 0.22, wireframe: true })
          );
          this.curScene.g.add(this.warlockShieldMesh);
        }
        this.warlockShieldMesh.visible = true;
        this.warlockShieldMesh.position.set(this.player.pos.x, this.player.pos.y + 1.0, this.player.pos.z);
        this.warlockShieldMesh.rotation.y += dt * 1.5;
      } else if (this.warlockShieldMesh) {
        this.warlockShieldMesh.visible = false;
      }

      // Update Transient VFX
      for (let i = this.transientVfx.length - 1; i >= 0; i--) {
        const v = this.transientVfx[i];
        v.ttl -= dt;
        if (v.grow) {
          const p = 1 - Math.max(0, v.ttl) / v.maxTtl;
          v.mesh.scale.setScalar(1 + p * v.grow);
        }
        if (v.ttl <= 0) {
          v.mesh.parent?.remove(v.mesh);
          this.transientVfx.splice(i, 1);
        }
      }

      // Update Projectiles
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        pr.life -= dt;
        pr.mesh.position.x += pr.vx * dt;
        pr.mesh.position.y += pr.vy * dt;
        pr.mesh.position.z += pr.vz * dt;
        let hit = pr.life <= 0;
        for (const gob of this.goblins) {
          if (gob.dead) continue;
          const d = Math.hypot(gob.pos.x - pr.mesh.position.x, gob.pos.z - pr.mesh.position.z);
          if (d < 1.8) {
            if (pr.slow) gob.speed = Math.max(1.8, gob.speed * 0.65);
            this.damageGoblinsInRadius(pr.mesh.position.x, pr.mesh.position.z, pr.aoe, pr.dmg, pr.col);
            hit = true;
            break;
          }
        }
        if (hit) {
          pr.mesh.parent?.remove(pr.mesh);
          this.projectiles.splice(i, 1);
        }
      }

      // Update Shadow Walls (blocking & damaging goblins)
      for (let i = this.shadowWalls.length - 1; i >= 0; i--) {
        const w = this.shadowWalls[i];
        w.ttl -= dt;
        const mx = (w.x1 + w.x2) * 0.5;
        const mz = (w.z1 + w.z2) * 0.5;
        for (const gob of this.goblins) {
          if (gob.dead) continue;
          const d = Math.hypot(gob.pos.x - mx, gob.pos.z - mz);
          if (d < 3.4) {
            gob.takeDamage(18 * dt * 4, ((gob.pos.x - mx) / Math.max(d, 0.2)) * 0.45, ((gob.pos.z - mz) / Math.max(d, 0.2)) * 0.45);
            if (gob.dead) this.onEnemyKilled(gob.pos.x, gob.pos.y, gob.pos.z, gob.kind);
          }
        }
        if (w.ttl <= 0) {
          w.mesh.parent?.remove(w.mesh);
          this.shadowWalls.splice(i, 1);
        }
      }

      // Update Warlock Summoned Shadow Spirits
      for (let i = this.shadowSpirits.length - 1; i >= 0; i--) {
        const sp = this.shadowSpirits[i];
        sp.ttl -= dt;
        if (sp.attackCd > 0) sp.attackCd -= dt;
        const nearest = this.findNearestGoblin(sp.pos.x, sp.pos.z);
        if (nearest) {
          const dx = nearest.pos.x - sp.pos.x;
          const dz = nearest.pos.z - sp.pos.z;
          const d = Math.hypot(dx, dz);
          sp.face = lerpAng(sp.face, Math.atan2(dx, dz), 10 * dt);
          if (d > 1.8) {
            sp.pos.x += (dx / d) * 6.5 * dt;
            sp.pos.z += (dz / d) * 6.5 * dt;
          } else if (sp.attackCd <= 0) {
            sp.attackCd = 0.75;
            nearest.takeDamage(34, (dx / Math.max(d, 0.1)) * 0.8, (dz / Math.max(d, 0.1)) * 0.8);
            this.emitParticles(nearest.pos.x, nearest.pos.y + 0.9, nearest.pos.z, 0x3dffa0, 8, 2.5, 0.4);
            if (nearest.dead) this.onEnemyKilled(nearest.pos.x, nearest.pos.y, nearest.pos.z, nearest.kind);
          }
        } else if (this.player) {
          const dx = this.player.pos.x - sp.pos.x;
          const dz = this.player.pos.z - sp.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > 3.2) {
            sp.pos.x += (dx / d) * 5.2 * dt;
            sp.pos.z += (dz / d) * 5.2 * dt;
          }
        }
        sp.pos.y = this.curScene.h(sp.pos.x, sp.pos.z) + Math.sin(this.elapsed * 4 + i) * 0.15;
        sp.g.position.copy(sp.pos);
        sp.g.rotation.y = sp.face;
        if (sp.ttl <= 0) {
          sp.g.parent?.remove(sp.g);
          this.shadowSpirits.splice(i, 1);
        }
      }

      // Respawn defeated/tamed wild monsters periodically
      for (let i = this.wildBeastRespawns.length - 1; i >= 0; i--) {
        if (now >= this.wildBeastRespawns[i]) {
          this.wildBeastRespawns.splice(i, 1);
          this.spawnWildMonsterOne(Math.floor(Math.random() * 6), true);
        }
      }

      // Update Wild Beasts (for Beast Tamer to weaken & tame with Meat/Herb)
      for (const wb of this.wildBeasts) {
        if (wb.attackCd > 0) wb.attackCd -= dt;
        if (!wb.wanderTarget || Math.hypot(wb.pos.x - wb.wanderTarget.x, wb.pos.z - wb.wanderTarget.z) < 2) {
          wb.wanderTarget = {
            x: wb.pos.x + (Math.random() - 0.5) * 18,
            z: wb.pos.z + (Math.random() - 0.5) * 18,
          };
        }
        const dx = wb.wanderTarget.x - wb.pos.x;
        const dz = wb.wanderTarget.z - wb.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.5) {
          wb.pos.x += (dx / d) * 2.4 * dt;
          wb.pos.z += (dz / d) * 2.4 * dt;
          wb.face = lerpAng(wb.face, Math.atan2(dx, dz), 6 * dt);
          wb.walk += dt * 5;
          animWolf(wb.P, wb.walk, 0.8);
        }
        wb.pos.y = this.curScene.h(wb.pos.x, wb.pos.z);
        wb.g.position.copy(wb.pos);
        wb.g.rotation.y = wb.face;
        wb.hpBarGroup.lookAt(this.camera.position);
      }

      // Update Tamed Beasts (follow Beast Tamer / respond to Whistle <10s / Body Transfer control / attack Goblins)
      const isTamer = this.playerConfig.classType === 'beast_tamer';
      const whistling = now < this.tamerWhistleUntil;
      for (let idx = 0; idx < this.tamedBeasts.length; idx++) {
        const tb = this.tamedBeasts[idx];
        tb.g.visible = isTamer;
        if (!isTamer) continue;
        if (tb.attackCd > 0) tb.attackCd -= dt;

        // Index 0 can be directly controlled via Body Transfer!
        if (idx === 0 && this.tamerPossessing) {
          tb.pos.y = this.curScene.h(tb.pos.x, tb.pos.z);
          tb.g.position.copy(tb.pos);
          tb.g.rotation.y = tb.face;
          continue;
        }

        const nearestGob = !whistling ? this.findNearestGoblin(tb.pos.x, tb.pos.z, 18) : null;
        if (nearestGob && this.player) {
          const dx = nearestGob.pos.x - tb.pos.x;
          const dz = nearestGob.pos.z - tb.pos.z;
          const d = Math.hypot(dx, dz);
          tb.face = lerpAng(tb.face, Math.atan2(dx, dz), 10 * dt);
          if (d > 1.7) {
            tb.pos.x += (dx / d) * 7.8 * dt;
            tb.pos.z += (dz / d) * 7.8 * dt;
            tb.walk += dt * 9;
            animWolf(tb.P, tb.walk, 1);
          } else if (tb.attackCd <= 0) {
            tb.attackCd = 0.8;
            SFX.growl();
            nearestGob.takeDamage(34, (dx / Math.max(d, 0.1)) * 0.9, (dz / Math.max(d, 0.1)) * 0.9);
            this.emitParticles(nearestGob.pos.x, nearestGob.pos.y + 0.8, nearestGob.pos.z, 0x34d399, 8, 2.8, 2.0);
            if (nearestGob.dead) this.onEnemyKilled(nearestGob.pos.x, nearestGob.pos.y, nearestGob.pos.z, nearestGob.kind);
          }
        } else if (this.player) {
          const goalX = this.player.pos.x + Math.cos(idx * 2.1) * 2.4;
          const goalZ = this.player.pos.z + Math.sin(idx * 2.1) * 2.4;
          const dx = goalX - tb.pos.x;
          const dz = goalZ - tb.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > 1.2) {
            const spd = whistling ? Math.max(11, d / Math.max(0.4, (this.tamerWhistleUntil - now) / 1000)) : 6.4;
            tb.pos.x += (dx / d) * Math.min(d, spd * dt);
            tb.pos.z += (dz / d) * Math.min(d, spd * dt);
            tb.face = lerpAng(tb.face, Math.atan2(dx, dz), 9 * dt);
            tb.walk += dt * spd * 1.4;
            animWolf(tb.P, tb.walk, 1);
          } else {
            animWolf(tb.P, this.elapsed, 0.1);
          }
        }
        if (idx === 0 && this.tamerPossessing) {
          tb.pos.y = this.curScene.h(tb.pos.x, tb.pos.z) + this.beastJumpY;
        } else {
          tb.pos.y = this.curScene.h(tb.pos.x, tb.pos.z);
        }
        tb.g.position.copy(tb.pos);
        tb.g.rotation.y = tb.face;
      }

      if (this.player && !this.inCutscene) {
        let aliveCount = 0;
        for (let i = this.goblins.length - 1; i >= 0; i--) {
          const gob = this.goblins[i];
          const res = gob.update(
            dt,
            this.player.pos.x,
            this.player.pos.z,
            this.curScene.h,
            this.camera.position
          );
          if (gob.dead) {
            if (gob.deathTimer > 2.4) {
              this.curScene.g.remove(gob.rig.g);
              this.goblins.splice(i, 1);
            }
          } else {
            aliveCount++;
            if (res.attackedPlayer) {
              SFX.hurt();
              SFX.stab();
              this.camShake = Math.max(this.camShake, 0.35);
              let rawDmg = gob.kind === 'ghoul' ? 19 : gob.kind === 'brute' ? 14 : 8;
              const cls = this.playerConfig.classType;
              if (cls === 'warrior') rawDmg *= 0.6;
              else if (cls === 'swordsman') rawDmg *= 0.78;
              else if (cls === 'mage' && this.mageChanneling) rawDmg *= 1.4;
              else if (cls === 'warlock' && this.warlockShieldUntil > now) rawDmg *= 0.35;
              else if (this.climbHeight > 1.2) rawDmg *= 0.25;
              this.hp = Math.max(0, this.hp - Math.round(rawDmg));
              this.cityIntegrity = Math.max(0, this.cityIntegrity - 1);
              if (this.hp <= 0) {
                this.hp = this.maxHp;
                this.mp = this.maxMp;
                this.player.place(0, 12, 0);
                this.climbHeight = 0;
                this.archerClimbing = false;
                this.showToast('استعدت عافيتك!', 'عدت إلى بئر الساحة بصحة كاملة', 2400);
              }
            } else if (res.breachedPlaza) {
              this.cityIntegrity = Math.max(0, this.cityIntegrity - 2);
            }
          }
        }

        if (aliveCount === 0 && this.goblinWave > 0) {
          this.nextWaveCooldown += dt;
          if (this.nextWaveCooldown > 14) {
            this.spawnGoblinWave();
          }
        }
      }

      // Update AI Hero Bots & Friend Bots in City (works in BOTH Solo and Multiplayer!)
      this.updateCityBots(dt, now);
    }

    // Beacon pulse
    if (this.beacon.visible) {
      this.beacon.rotation.y += dt * 0.9;
    }

    // Update particles
    this.updateParticles(dt);

    // Update camera
    this.updateCamera(dt);

    // Network sync (~15 Hz)
    if (this.player && now - this.lastNetSync > 66) {
      this.lastNetSync = now;
      const netState: 'stand' | 'sit' | 'lie' =
        this.player.state === 'dead' || this.player.state === 'crawl'
          ? 'lie'
          : this.player.state === 'kneel'
          ? 'sit'
          : this.player.state;
      this.cb.onSendNetState(
        this.curScene.id,
        Number(this.player.pos.x.toFixed(2)),
        Number(this.player.pos.y.toFixed(2)),
        Number(this.player.pos.z.toFixed(2)),
        Number(this.player.face.toFixed(2)),
        Number(this.player.spd.toFixed(2)),
        netState
      );
    }

    this.emitHudThrottled(now);
    this.emitNameTagsThrottled(now);
  }

  private findNearestGoblin(x: number, z: number, maxDist = Infinity): GoblinEnemy | null {
    let best: GoblinEnemy | null = null;
    let bestD = maxDist;
    for (const g of this.goblins) {
      if (g.dead) continue;
      const d = Math.hypot(g.pos.x - x, g.pos.z - z);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    return best;
  }

  private findNearestWildBeast(): WildBeastEntry | null {
    if (!this.player) return null;
    let best: WildBeastEntry | null = null;
    let bestD = 7.5;
    for (const wb of this.wildBeasts) {
      const d = Math.hypot(wb.pos.x - this.player.pos.x, wb.pos.z - this.player.pos.z);
      if (d < bestD) {
        bestD = d;
        best = wb;
      }
    }
    return best;
  }

  private isBotLiveControlled(bot: AiHeroBot): boolean {
    const targetName = bot.heroName.trim().toLowerCase();
    for (const rem of this.remotes.values()) {
      if (rem.data.name.trim().toLowerCase() === targetName) return true;
    }
    return false;
  }

  private updateCityBots(dt: number, now: number) {
    for (const bot of this.aiBots) {
      if (bot.actor.sc !== this.curScene) continue;
      const liveControlled = this.isBotLiveControlled(bot);
      bot.actor.root.visible = !liveControlled;
      if (liveControlled) continue;

      if (bot.attackCd > 0) bot.attackCd -= dt;
      bot.roamTimer -= dt;

      const nearest = this.findNearestGoblin(bot.actor.pos.x, bot.actor.pos.z, 130);
      const attackRange =
        bot.classType === 'archer'
          ? 11.5
          : bot.classType === 'mage' || bot.classType === 'warlock'
          ? 9.0
          : 3.1;

      if (nearest) {
        const dx = nearest.pos.x - bot.actor.pos.x;
        const dz = nearest.pos.z - bot.actor.pos.z;
        const d = Math.hypot(dx, dz);
        bot.actor.face = lerpAng(bot.actor.face, Math.atan2(dx, dz), 9 * dt);
        if (d > attackRange * 0.85) {
          bot.actor.goto(nearest.pos.x - (dx / Math.max(d, 0.1)) * (attackRange * 0.7), nearest.pos.z - (dz / Math.max(d, 0.1)) * (attackRange * 0.7), 5.6);
        } else {
          bot.actor.target = null;
          bot.actor.spd = 0;
          if (bot.attackCd <= 0) {
            bot.attackCd = bot.classType === 'warrior' ? 1.15 : 0.85;
            this.animateEmote(bot.actor, 'attack');
            const vfxCol =
              bot.classType === 'mage'
                ? 0xb07bff
                : bot.classType === 'warlock'
                ? 0x3dffa0
                : bot.classType === 'archer'
                ? 0x4ade80
                : bot.classType === 'warrior'
                ? 0xf87171
                : 0x00e5ff;
            if (attackRange > 5) {
              this.spawnProjectile(
                bot.actor.pos.x,
                bot.actor.pos.y + 1.2,
                bot.actor.pos.z,
                dx / Math.max(d, 0.1),
                dz / Math.max(d, 0.1),
                22,
                28,
                vfxCol,
                2.2
              );
            } else {
              nearest.takeDamage(32, (dx / Math.max(d, 0.1)) * 0.7, (dz / Math.max(d, 0.1)) * 0.7);
              this.emitParticles(nearest.pos.x, nearest.pos.y + 1, nearest.pos.z, vfxCol, 8, 3.0);
              if (nearest.dead) this.onEnemyKilled(nearest.pos.x, nearest.pos.y, nearest.pos.z, nearest.kind);
            }
            if (Math.random() < 0.2) {
              bot.bubble =
                nearest.kind === 'ghoul'
                  ? 'نهاجم الغوول لحماية عاصمة اللاعبين!'
                  : bot.isFriendBot
                  ? 'روبوت: نهاجم العدو معاً!'
                  : 'تم رصد عدو — جاري الاشتباك!';
              bot.bubbleUntil = now + 2800;
            }
          }
        }
      } else if (bot.roamTimer <= 0) {
        bot.roamTimer = 3.5 + Math.random() * 4;
        const anchorX = this.player && bot.isFriendBot ? this.player.pos.x : 0;
        const anchorZ = this.player && bot.isFriendBot ? this.player.pos.z : 0;
        const spread = bot.isFriendBot ? 26 : CITY_R * 0.65;
        const tx = clamp(anchorX + (Math.random() - 0.5) * spread * 2, -CITY_R + 20, CITY_R - 20);
        const tz = clamp(anchorZ + (Math.random() - 0.5) * spread * 2, -CITY_R + 20, CITY_R - 20);
        bot.actor.goto(tx, tz, 3.8);
        // Support heal from mage/tamer friend bots
        if ((bot.classType === 'mage' || bot.classType === 'beast_tamer') && this.hp < this.maxHp * 0.85) {
          this.hp = Math.min(this.maxHp, this.hp + 10);
          bot.bubble = 'سحر شفاء لك يا صديقي!';
          bot.bubbleUntil = now + 2600;
        }
      }
    }
  }

  private updateCartRide(dt: number) {
    if (!this.party || !this.player) return;
    this.cartProgress += dt * 7.2;
    this.cartSway += dt * 7.0;
    const x = this.cartProgress;
    const z = roadZ(x);
    const xNext = x + 0.6;
    const zNext = roadZ(xNext);
    const yaw = Math.atan2(xNext - x, zNext - z);
    const bump = Math.sin(this.cartSway) * 0.04;

    const { cart, horse, swordsman, sorceress, tamer, wolf } = this.party;
    cart.g.position.set(x, bump, z);
    cart.g.rotation.y = yaw;
    cart.P.wheels.forEach((w) => {
      w.rotation.x += dt * 4.8;
    });
    if (cart.P.lamp.userData.L) {
      (cart.P.lamp.userData.L as THREE.PointLight).intensity =
        1.5 + Math.sin(this.elapsed * 18) * 0.25;
    }

    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    // Horse in front of cart with articulated knee stride
    horse.g.position.set(x + fwdX * 5.2, 0, z + fwdZ * 5.2);
    horse.g.rotation.y = yaw;
    horse.P.legs.forEach((l, i) => {
      const ph = this.elapsed * 8.5 + (i % 2 ? Math.PI : 0);
      l.rotation.x = Math.sin(ph) * 0.55;
      horse.P.knees[i].rotation.x = Math.max(0, -Math.cos(ph)) * 0.58;
    });
    horse.P.neck.rotation.x = Math.sin(this.elapsed * 4.2) * 0.09;
    cart.P.lamp.rotation.z = Math.sin(this.cartSway * 1.1) * 0.09;

    // Riders & conspiratorial whispering glances
    swordsman.place(x + fwdX * 1.45 - rightX * 0.55, z + fwdZ * 1.45 - rightZ * 0.55, yaw, 1.42 + bump);
    sorceress.place(x + fwdX * 1.45 + rightX * 0.55, z + fwdZ * 1.45 + rightZ * 0.55, yaw, 1.42 + bump);
    swordsman.P.head.rotation.y = -0.35 + Math.sin(this.elapsed * 1.9) * 0.15;
    sorceress.P.head.rotation.y = 0.42 + Math.cos(this.elapsed * 1.7) * 0.15;
    tamer.place(x - fwdX * 1.55 + rightX * 0.65, z - fwdZ * 1.55 + rightZ * 0.65, yaw + Math.PI, 1.28 + bump);
    this.player.place(x - fwdX * 0.45, z - fwdZ * 0.45, yaw, 1.24 + bump);

    // Wolf trots beside cart
    const wx = x - fwdX * 2.2 + rightX * 3.1;
    const wz = z - fwdZ * 2.2 + rightZ * 3.1;
    wolf.pos.set(wx, 0, wz);
    wolf.face = yaw;
    wolf.walk += dt * 7;
    animWolf(wolf.P, wolf.walk, 1);
    wolf.g.position.copy(wolf.pos);
    wolf.g.rotation.y = yaw;

    // Player POV from cart straw looking toward traitors whispering at front
    this.camPos.set(
      this.player.pos.x - fwdX * 0.55,
      this.player.pos.y + 0.68,
      this.player.pos.z - fwdZ * 0.55
    );
    this.camLook.set(
      x + fwdX * 1.6,
      1.95 + bump,
      z + fwdZ * 1.6
    );
  }

  private updatePlayerControl(dt: number) {
    if (!this.player) return;
    if (this.chatFocused) {
      this.player.spd *= 0.8;
      this.player.apply(dt);
      return;
    }

    let ix = this.virtualMove.x;
    let iz = this.virtualMove.z;
    if (this.keys.KeyW || this.keys.ArrowUp) iz -= 1;
    if (this.keys.KeyS || this.keys.ArrowDown) iz += 1;
    if (this.keys.KeyA || this.keys.ArrowLeft) ix -= 1;
    if (this.keys.KeyD || this.keys.ArrowRight) ix += 1;

    const len = Math.hypot(ix, iz);
    const now = performance.now();

    // Beast Tamer Body Transfer: control Wolf directly (with jump)!
    if (this.playerConfig.classType === 'beast_tamer' && this.tamerPossessing && this.tamedBeasts.length > 0) {
      const beast = this.tamedBeasts[0];
      if (this.beastJumpY > 0 || this.beastJumpVel > 0) {
        this.beastJumpVel -= 24 * dt;
        this.beastJumpY += this.beastJumpVel * dt;
        if (this.beastJumpY <= 0) {
          this.beastJumpY = 0;
          this.beastJumpVel = 0;
        }
      }
      if (len > 0.08) {
        if (len > 1) {
          ix /= len;
          iz /= len;
        }
        const sin = Math.sin(this.camYaw);
        const cos = Math.cos(this.camYaw);
        const wx = ix * cos + iz * sin;
        const wz = -ix * sin + iz * cos;
        const spd = 10.6;
        beast.pos.x += wx * spd * dt;
        beast.pos.z += wz * spd * dt;
        collideInScene(beast.pos, 0.55, this.curScene);
        beast.face = lerpAng(beast.face, Math.atan2(wx, wz), 1 - Math.exp(-12 * dt));
        beast.walk += dt * 11;
        animWolf(beast.P, beast.walk, 1);
      } else {
        animWolf(beast.P, this.elapsed, 0.15);
      }
      beast.pos.y = this.curScene.h(beast.pos.x, beast.pos.z) + this.beastJumpY;
      beast.g.position.copy(beast.pos);
      this.player.spd = 0;
      this.player.apply(dt);
      return;
    }

    // Vertical Jump physics
    if (!this.isGrounded || this.jumpY > 0 || this.jumpVel > 0) {
      this.jumpVel -= 24 * dt;
      this.jumpY += this.jumpVel * dt;
      if (this.jumpY <= 0) {
        this.jumpY = 0;
        this.jumpVel = 0;
        this.isGrounded = true;
      }
    }

    // Wind flight hover & Archer wall climbing elevation
    const flying = this.playerConfig.classType === 'mage' && now < this.windFlightUntil;
    if (flying) {
      this.climbHeight = lerp(this.climbHeight, 3.8, 5 * dt);
    } else if (this.playerConfig.classType === 'archer' && this.archerClimbing) {
      this.climbHeight = clamp(this.climbHeight + (len > 0.08 ? 4.2 : 1.5) * dt, 0, 9.5);
    } else if (this.climbHeight > 0.01) {
      this.climbHeight = Math.max(0, this.climbHeight - 8.5 * dt);
    }

    if (len > 0.08) {
      if (len > 1) {
        ix /= len;
        iz /= len;
      }
      const sin = Math.sin(this.camYaw);
      const cos = Math.cos(this.camYaw);
      const wx = ix * cos + iz * sin;
      const wz = -ix * sin + iz * cos;

      const isCrawling = this.player.state === 'crawl';
      const sprint = !isCrawling && (this.keys.ShiftLeft || this.keys.ShiftRight || this.virtualSprint);
      const spdMul =
        this.playerConfig.classType === 'archer' || this.playerConfig.classType === 'single_blade'
          ? 1.14
          : this.playerConfig.classType === 'warrior'
          ? 0.84
          : this.mageChanneling
          ? 0.65
          : 1.0;
      const baseSpd = isCrawling
        ? 2.15
        : this.playerHasPack
        ? 2.45
        : (sprint ? 9.4 : 6.2) * spdMul * (flying ? 1.35 : 1.0);

      this.player.pos.x += wx * baseSpd * dt;
      this.player.pos.z += wz * baseSpd * dt;
      if (this.climbHeight < 2.2) {
        collideInScene(this.player.pos, 0.52, this.curScene);
      }
      this.player.pos.y = this.curScene.h(this.player.pos.x, this.player.pos.z) + this.climbHeight + this.jumpY;

      this.player.face = lerpAng(
        this.player.face,
        Math.atan2(wx, wz),
        1 - Math.exp(-12 * dt)
      );
      this.player.spd = baseSpd;

      this.stepTimer += dt * (isCrawling ? 1.85 : this.playerHasPack ? 2.2 : sprint ? 3.5 : 2.7);
      if (this.stepTimer > 1) {
        this.stepTimer = 0;
        if (isCrawling) {
          SFX.crawl();
        } else if (this.climbHeight < 0.4 && this.isGrounded) {
          SFX.step();
        }
      }
      if (this.playerHasPack) {
        this.breathTimer += dt;
        if (this.breathTimer > 1.75) {
          this.breathTimer = 0;
          SFX.breath();
        }
      }
    } else {
      this.player.spd = 0;
      this.player.pos.y = this.curScene.h(this.player.pos.x, this.player.pos.z) + this.climbHeight + this.jumpY;
    }

    this.player.apply(dt);
    // Mid-air jump limb pose
    if (this.jumpY > 0.14 && !this.player.P.busy && this.player.state === 'stand') {
      this.player.P.legL.rotation.x = -0.45;
      this.player.P.kneeL.rotation.x = 0.78;
      this.player.P.legR.rotation.x = 0.25;
      this.player.P.kneeR.rotation.x = 0.45;
      this.player.P.armL.rotation.z = 0.42;
      this.player.P.armR.rotation.z = -0.42;
    }
  }

  private updateCamera(dt: number) {
    if (!this.camOverride && this.player) {
      // On Phone (without recent mouse move) auto-follow; on PC the mouse freely controls 3D camera yaw & pitch!
      const recentMouse = performance.now() - this.lastMouseCamAt < 4000;
      if (this.deviceMode !== 'pc' && !recentMouse && !this.pointerDown && !this.inCutscene && this.player.spd > 0.25) {
        const desiredYaw = this.player.face + Math.PI;
        this.camYaw = lerpAng(this.camYaw, desiredYaw, 1 - Math.exp(-2.6 * dt));
      }

      const possessing =
        this.playerConfig.classType === 'beast_tamer' &&
        this.tamerPossessing &&
        this.tamedBeasts.length > 0;
      const focusPos = possessing ? this.tamedBeasts[0].pos : this.player.pos;

      const isCrawling = !possessing && this.player.state === 'crawl';
      const targetX = focusPos.x;
      const targetY = focusPos.y + (possessing ? 0.95 : isCrawling ? 0.72 : 1.55);
      const targetZ = focusPos.z;

      const dist = isCrawling
        ? Math.min(this.camDist, 3.4)
        : this.curScene.indoor
        ? Math.min(this.camDist, 3.8)
        : this.camDist;
      const horiz = Math.cos(this.camPitch) * dist;
      const desiredX = targetX + Math.sin(this.camYaw) * horiz;
      const desiredY = targetY + Math.sin(this.camPitch) * dist + (isCrawling ? 0.2 : 0.35);
      const desiredZ = targetZ + Math.cos(this.camYaw) * horiz;

      const minGroundY = this.curScene.h(desiredX, desiredZ) + 0.55;
      const k = 1 - Math.exp(-12 * dt);
      this.camPos.x = lerp(this.camPos.x, desiredX, k);
      this.camPos.y = lerp(this.camPos.y, Math.max(desiredY, minGroundY), k);
      this.camPos.z = lerp(this.camPos.z, desiredZ, k);

      this.camLook.x = lerp(this.camLook.x, targetX, k);
      this.camLook.y = lerp(this.camLook.y, targetY, k);
      this.camLook.z = lerp(this.camLook.z, targetZ, k);
    }

    this.camera.position.copy(this.camPos);
    if (this.camShake > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.camShake * 0.25;
      this.camera.position.y += (Math.random() - 0.5) * this.camShake * 0.25;
      this.camera.position.z += (Math.random() - 0.5) * this.camShake * 0.25;
      this.camShake *= Math.exp(-4.5 * dt);
    }
    this.camera.lookAt(this.camLook);
  }

  /* ============ UI Throttled Emitters ============ */
  private emitHudThrottled(now: number) {
    if (now - this.hudEmitAt < 85) return;
    this.hudEmitAt = now;

    let distanceText = '';
    if (this.waypointPos && this.player && !this.stageMode) {
      const d = Math.round(
        Math.hypot(this.player.pos.x - this.waypointPos.x, this.player.pos.z - this.waypointPos.z)
      );
      distanceText = `${d} م`;
    }

    const toastActive = now < this.toastUntil;
    const wbNear = this.findNearestWildBeast();
    const whistleLeft =
      this.tamerWhistleUntil > now
        ? Number(((this.tamerWhistleUntil - now) / 1000).toFixed(1))
        : null;

    const minimapEntities: MinimapEntity[] = [];
    if (this.curScene.id === 'city' && !this.stageMode) {
      for (const g of this.goblins) {
        if (!g.dead) {
          minimapEntities.push({
            x: g.pos.x,
            z: g.pos.z,
            kind: g.kind === 'ghoul' ? 'ghoul' : 'goblin',
          });
        }
      }
      for (const b of this.aiBots) {
        if (this.isBotLiveControlled(b)) continue;
        minimapEntities.push({
          x: b.actor.pos.x,
          z: b.actor.pos.z,
          kind: b.isFriendBot ? 'friend' : 'bot',
        });
      }
      for (const rem of this.remotes.values()) {
        if (rem.data.sceneId === 'city') {
          minimapEntities.push({ x: rem.targetX, z: rem.targetZ, kind: 'friend' });
        }
      }
      for (const wb of this.wildBeasts) {
        minimapEntities.push({ x: wb.pos.x, z: wb.pos.z, kind: 'beast' });
      }
      if (this.playerConfig.classType === 'beast_tamer') {
        for (const tb of this.tamedBeasts) {
          minimapEntities.push({ x: tb.pos.x, z: tb.pos.z, kind: 'tamed' });
        }
      }
      if (this.curScene.kingPos) {
        minimapEntities.push({ x: this.curScene.kingPos.x, z: this.curScene.kingPos.z, kind: 'king' });
      }
      if (this.curScene.guards) {
        for (const gd of this.curScene.guards) {
          minimapEntities.push({ x: gd.x, z: gd.z, kind: 'guard' });
        }
      }
      minimapEntities.push({ x: 10.5, z: 14.8, kind: 'portal' });
    }

    const snap: HudSnapshot = {
      sceneId: (this.curScene.id as SceneId) || 'city',
      objectiveTitle: this.objectiveTitle,
      objectiveText: this.objectiveText,
      distanceText,
      promptText: this.activeZone && !this.inCutscene ? this.activeZone.label : '',
      heavyLoad: this.heavyLoad,
      onlineCount: this.onlineCount,
      roomLabel: this.roomLabel,
      canSkipCutscene: this.canSkipCutscene && this.inCutscene,
      peekPrompt: this.peekPrompt,
      peekProgress: this.peekProgress,
      inCutscene: this.inCutscene,
      eyeOpenness: this.eyeOpenness,
      eyeBlur: this.eyeBlur,
      vignetteAlpha: this.vignetteAlpha,
      letterbox: this.letterbox,
      toastTitle: toastActive ? this.toastTitle : '',
      toastSub: toastActive ? this.toastSub : '',
      inCity: this.curScene.id === 'city' && !this.stageMode,
      cityIntegrity: this.cityIntegrity,
      goblinWave: this.goblinWave,
      goblinsAlive: this.goblins.filter((g) => !g.dead).length,
      goblinsSlain: this.goblinsSlain,
      ghoulsSlain: this.ghoulsSlain,
      monstersSlain: this.monstersSlain,
      goldCoins: this.goldCoins,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      mp: Math.round(this.mp),
      maxMp: this.maxMp,
      level: this.level,
      xp: this.xp,
      xpMax: this.xpMax,
      classType: this.playerConfig.classType,
      playerX: this.player ? Number(this.player.pos.x.toFixed(1)) : 0,
      playerZ: this.player ? Number(this.player.pos.z.toFixed(1)) : 0,
      playerFace: this.player ? Number(this.player.face.toFixed(2)) : 0,
      isGrounded: this.isGrounded && this.beastJumpY <= 0.05,
      resources: Array.from(this.resourceCounts.values()),
      quests: this.quests.map((q) => ({ ...q })),
      mageElement: this.mageElement,
      mageElementXp: { ...this.mageElementXp },
      mageChanneling: this.mageChanneling,
      archerClimbing: this.archerClimbing || this.climbHeight > 0.3,
      warlockSouls: this.warlockSouls,
      warlockShieldActive: this.warlockShieldUntil > now,
      tamerWhistleEta: whistleLeft,
      tamerPossessing: this.tamerPossessing,
      tamedBeastCount: this.tamedBeasts.length,
      nearWildBeast: wbNear
        ? {
            id: wbNear.id,
            name: wbNear.name,
            hpPct: Math.round((wbNear.hp / wbNear.maxHp) * 100),
            tameable: wbNear.hp / wbNear.maxHp <= 0.55,
            food: wbNear.food,
          }
        : null,
      drawMode: this.drawMode,
      minimapEntities,
      botCount: this.aiBots.filter((b) => !this.isBotLiveControlled(b)).length,
    };
    const json = JSON.stringify(snap);
    if (json !== this.lastHudJson) {
      this.lastHudJson = json;
      this.cb.onHudUpdate(snap);
    }
  }

  private emitNameTagsThrottled(now: number) {
    if (now - this.tagEmitAt < 50) return;
    this.tagEmitAt = now;

    if (this.stageMode) {
      this.cb.onNameTagsUpdate([]);
      return;
    }

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const tags: NameTagItem[] = [];

    const projectHead = (
      id: string,
      name: string,
      x: number,
      y: number,
      z: number,
      bubble: string,
      isSelf = false
    ) => {
      this._v2.set(x, y + 2.3, z);
      this._v3.copy(this._v2).project(this.camera);
      if (this._v3.z < -1 || this._v3.z > 1) return;
      const sx = (this._v3.x * 0.5 + 0.5) * w;
      const sy = (-this._v3.y * 0.5 + 0.5) * h;
      if (sx < -60 || sx > w + 60 || sy < -40 || sy > h + 40) return;
      tags.push({ id, name, x: sx, y: sy, bubble: bubble || undefined, isSelf });
    };

    if (this.player && this.selfBubble && now < this.selfBubbleUntil) {
      projectHead(
        'self',
        this.playerConfig.displayName,
        this.player.pos.x,
        this.player.pos.y,
        this.player.pos.z,
        this.selfBubble,
        true
      );
    }

    for (const [id, entry] of this.remotes.entries()) {
      if (!entry.actor || entry.data.sceneId !== this.curScene.id) continue;
      const dist = this.player
        ? Math.hypot(
            entry.actor.pos.x - this.player.pos.x,
            entry.actor.pos.z - this.player.pos.z
          )
        : 0;
      if (dist > 75) continue;
      const bub = now < entry.bubbleUntil ? entry.bubble : '';
      projectHead(
        id,
        entry.data.name,
        entry.actor.pos.x,
        entry.actor.pos.y,
        entry.actor.pos.z,
        bub
      );
    }

    // Also show party names inside guild & cave for clarity
    if (this.party && (this.curScene.id === 'guild' || this.curScene.id === 'cave')) {
      for (const member of [this.party.swordsman, this.party.sorceress, this.party.tamer]) {
        if (member.state === 'dead') continue;
        projectHead(
          member.name,
          member.name,
          member.pos.x,
          member.pos.y,
          member.pos.z,
          ''
        );
      }
    }

    // Show AI Hero & Friend Bots in City
    if (this.curScene.id === 'city') {
      for (const bot of this.aiBots) {
        if (this.isBotLiveControlled(bot)) continue;
        const dist = this.player
          ? Math.hypot(bot.actor.pos.x - this.player.pos.x, bot.actor.pos.z - this.player.pos.z)
          : 0;
        if (dist > 65) continue;
        const bub = now < bot.bubbleUntil ? bot.bubble : '';
        projectHead(
          bot.id,
          bot.name,
          bot.actor.pos.x,
          bot.actor.pos.y,
          bot.actor.pos.z,
          bub
        );
      }
    }

    // Show Old Man name in deep cave
    if (this.hermit && this.curScene.id === 'deep_cave') {
      projectHead(
        'hermit',
        this.hermit.name,
        this.hermit.pos.x,
        this.hermit.pos.y,
        this.hermit.pos.z,
        ''
      );
    }

    const tagsJson = JSON.stringify(tags.map((t) => [t.id, Math.round(t.x), Math.round(t.y), t.bubble]));
    if (tagsJson !== this.lastTagsJson) {
      this.lastTagsJson = tagsJson;
      this.cb.onNameTagsUpdate(tags);
    }
  }
}
