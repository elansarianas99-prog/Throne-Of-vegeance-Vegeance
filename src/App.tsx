import React, { Component, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  BedDouble,
  Camera,
  Check,
  ChevronDown,
  ClipboardList,
  Coins,
  Copy,
  Crown,
  Eye,
  Flame,
  Gamepad2,
  Heart,
  HelpCircle,
  KeyRound,
  Map as MapIcon,
  Maximize2,
  MessageSquare,
  Minus,
  Monitor,
  Move,
  Package,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  Send,
  Settings,
  Share2,
  Shield,
  SkipForward,
  Skull,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Swords,
  Upload,
  User,
  Users,
  Volume2,
  VolumeX,
  Wand2,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { AU, SFX } from './game/audio';
import { CLASS_LIST, getClassPortraitUrl } from './game/classPortraits';
import { detectDeviceProfile } from './game/deviceProfile';
import { avgColor, photoFaceCanvas, rgbHex, toTinyThumb } from './game/characters';
import { GameEngine } from './game/engine';
import { OfflineAndUpdateBanner, PWAInstallButton } from './pwa/PWABanner';
import {
  cacheFullFaceLocal,
  getCachedFullFaceLocal,
  loginGuestAccount,
  saveCharacterProfile,
} from './services/authClient';
import { MultiplayerClient } from './services/multiplayer';
import type {
  AuthSession,
  ChapterStep,
  CharacterClassType,
  CharacterConfig,
  CharacterRace,
  ChatMessage,
  HairStyle,
  HudLayoutOffsets,
  HudSnapshot,
  HudWidgetId,
  MageElement,
  NameTagItem,
  PlayMode,
  QualityPreset,
  RegisteredHero,
  SubtitleState,
} from './types';

/* ============ Error Boundary ============ */
interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(err: Error): ErrorBoundaryState {
    return { hasError: true, message: err?.message || 'حدث خطأ غير متوقع' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="flex h-full w-full items-center justify-center bg-[#0b0d13] p-6 text-center text-[#f3ede0]"
        >
          <div className="max-w-md rounded-xl border border-[#e8c46a]/30 bg-[#141720] p-6 shadow-2xl">
            <h2 className="font-display mb-2 text-2xl font-bold text-[#e8c46a]">
              تعذّر تشغيل المشهد
            </h2>
            <p className="mb-4 text-sm text-[#c7bfa8]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="cursor-pointer rounded-lg bg-[#e8c46a] px-5 py-2 text-sm font-bold text-[#14110b] transition hover:bg-[#f2d27d]"
            >
              إعادة المحاولة
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/* ============ Defaults & Helpers ============ */
type AppPhase = 'menu' | 'creator' | 'playing' | 'ended';

const DEFAULT_CONFIG: CharacterConfig = {
  displayName: 'قروي فقير',
  surname: 'ابن القرية',
  race: 'human',
  age: 22,
  classType: 'swordsman',
  hairStyle: 'short',
  hairColor: '#2a1a10',
  skinColor: '#d9a679',
  tunicColor: '#7a6a4a',
  beard: false,
  shareFace: true,
  chapterStep: 'house',
};

const VALID_RACES: CharacterRace[] = ['human', 'werewolf', 'vampire', 'gool', 'elf'];
const VALID_CLASSES: CharacterClassType[] = [
  'mage',
  'swordsman',
  'archer',
  'warrior',
  'warlock',
  'single_blade',
  'beast_tamer',
];
const VALID_HAIRS: HairStyle[] = ['short', 'long', 'bald', 'cap'];
const VALID_CHAPTERS: ChapterStep[] = ['house', 'city', 'guild', 'cart', 'cave', 'complete'];

function sanitizeCharacterConfig(raw: unknown): CharacterConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_CONFIG;
  const r = raw as Partial<CharacterConfig>;
  const hexOk = (v: unknown) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
  const ageNum = Number(r.age);
  return {
    displayName:
      typeof r.displayName === 'string' && r.displayName.trim()
        ? r.displayName.trim().slice(0, 20)
        : DEFAULT_CONFIG.displayName,
    surname:
      typeof r.surname === 'string' && r.surname.trim()
        ? r.surname.trim().slice(0, 20)
        : DEFAULT_CONFIG.surname,
    race: VALID_RACES.includes(r.race as CharacterRace) ? (r.race as CharacterRace) : DEFAULT_CONFIG.race,
    age: Number.isFinite(ageNum) && ageNum >= 10 && ageNum <= 999 ? Math.round(ageNum) : DEFAULT_CONFIG.age,
    classType: VALID_CLASSES.includes(r.classType as CharacterClassType)
      ? (r.classType as CharacterClassType)
      : DEFAULT_CONFIG.classType,
    hairStyle: VALID_HAIRS.includes(r.hairStyle as HairStyle)
      ? (r.hairStyle as HairStyle)
      : DEFAULT_CONFIG.hairStyle,
    hairColor: hexOk(r.hairColor) ? String(r.hairColor) : DEFAULT_CONFIG.hairColor,
    skinColor: hexOk(r.skinColor) ? String(r.skinColor) : DEFAULT_CONFIG.skinColor,
    tunicColor: hexOk(r.tunicColor) ? String(r.tunicColor) : DEFAULT_CONFIG.tunicColor,
    beard: typeof r.beard === 'boolean' ? r.beard : DEFAULT_CONFIG.beard,
    shareFace: r.shareFace !== false,
    faceThumb: typeof r.faceThumb === 'string' && r.faceThumb.length <= 16000 ? r.faceThumb : undefined,
    chapterStep: VALID_CHAPTERS.includes(r.chapterStep as ChapterStep)
      ? (r.chapterStep as ChapterStep)
      : DEFAULT_CONFIG.chapterStep,
  };
}

const INITIAL_HUD: HudSnapshot = {
  sceneId: 'stage',
  inCity: false,
  cityIntegrity: 100,
  goblinWave: 0,
  goblinsAlive: 0,
  goblinsSlain: 0,
  ghoulsSlain: 0,
  monstersSlain: 0,
  goldCoins: 0,
  objectiveTitle: '',
  objectiveText: '',
  distanceText: '',
  promptText: '',
  heavyLoad: null,
  onlineCount: 1,
  roomLabel: 'عاصمة اللاعبين',
  canSkipCutscene: false,
  peekPrompt: false,
  peekProgress: 0,
  inCutscene: false,
  eyeOpenness: 1,
  eyeBlur: 0,
  vignetteAlpha: 0,
  letterbox: false,
  toastTitle: '',
  toastSub: '',
  hp: 120,
  maxHp: 120,
  mp: 100,
  maxMp: 100,
  level: 1,
  xp: 0,
  xpMax: 120,
  classType: 'swordsman',
  playerX: 0,
  playerZ: 0,
  playerFace: 0,
  isGrounded: true,
  resources: [],
  quests: [],
  mageElement: 'fire',
  mageElementXp: {
    fire: 0,
    lightning: 0,
    ice: 0,
    water: 0,
    wind: 0,
    earth: 0,
    heal: 0,
  },
  mageChanneling: false,
  archerClimbing: false,
  warlockSouls: 2,
  warlockShieldActive: false,
  tamerWhistleEta: null,
  tamerPossessing: false,
  tamedBeastCount: 1,
  nearWildBeast: null,
  drawMode: 'none',
  minimapEntities: [],
  botCount: 6,
};

const HUD_LAYOUT_KEY = 'atlas_hud_layout_v1';
const MOUSE_SENS_KEY = 'atlas_mouse_sens_v1';

const DEFAULT_HUD_WIDGET = { dx: 0, dy: 0, scaleX: 1, scaleY: 1 };

const DEFAULT_HUD_LAYOUT: HudLayoutOffsets = {
  minimap: { ...DEFAULT_HUD_WIDGET },
  vitals: { ...DEFAULT_HUD_WIDGET },
  objective: { ...DEFAULT_HUD_WIDGET },
  actions: { ...DEFAULT_HUD_WIDGET },
  chat: { ...DEFAULT_HUD_WIDGET },
  joystick: { ...DEFAULT_HUD_WIDGET },
};

const HUD_WIDGET_LABELS: Record<HudWidgetId, string> = {
  minimap: 'الخريطة',
  vitals: 'الصحة والخبرة',
  objective: 'المهمة',
  actions: 'مهارات الشخصية',
  chat: 'الدردشة',
  joystick: 'أزرار التحكم',
};

const MAGE_ELEMENTS: { id: MageElement; label: string; color: string }[] = [
  { id: 'fire', label: 'نار', color: '#f97316' },
  { id: 'lightning', label: 'برق', color: '#38bdf8' },
  { id: 'ice', label: 'جليد', color: '#7dd3fc' },
  { id: 'water', label: 'ماء', color: '#0ea5e9' },
  { id: 'wind', label: 'هواء', color: '#5eead4' },
  { id: 'earth', label: 'أرض', color: '#a3e635' },
  { id: 'heal', label: 'شفاء', color: '#4ade80' },
];

function clampHudScale(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 1;
  return Math.max(0.55, Math.min(1.75, Math.round(n * 100) / 100));
}

function normalizeHudEntry(raw: unknown) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_HUD_WIDGET };
  const r = raw as { dx?: unknown; dy?: unknown; scaleX?: unknown; scaleY?: unknown };
  const dx = Number(r.dx);
  const dy = Number(r.dy);
  return {
    dx: Number.isFinite(dx) ? Math.round(dx) : 0,
    dy: Number.isFinite(dy) ? Math.round(dy) : 0,
    scaleX: clampHudScale(r.scaleX),
    scaleY: clampHudScale(r.scaleY),
  };
}

function loadHudLayout(): HudLayoutOffsets {
  try {
    const raw = localStorage.getItem(HUD_LAYOUT_KEY);
    if (!raw) return DEFAULT_HUD_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<HudLayoutOffsets>;
    return {
      minimap: normalizeHudEntry(parsed.minimap),
      vitals: normalizeHudEntry(parsed.vitals),
      objective: normalizeHudEntry(parsed.objective),
      actions: normalizeHudEntry(parsed.actions),
      chat: normalizeHudEntry(parsed.chat),
      joystick: normalizeHudEntry(parsed.joystick),
    };
  } catch {
    return DEFAULT_HUD_LAYOUT;
  }
}

function saveHudLayout(layout: HudLayoutOffsets) {
  try {
    localStorage.setItem(HUD_LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    // ignore storage errors
  }
}

function loadMouseSensitivity(): number {
  try {
    const raw = Number(localStorage.getItem(MOUSE_SENS_KEY));
    if (Number.isFinite(raw) && raw >= 0.3 && raw <= 2.5) return raw;
  } catch {
    // ignore
  }
  return 1.0;
}

const MY_CITY_CODE_KEY = 'atlas_my_city_code';
const DEFAULT_CITY_CODE = 'PLAYER-HUB';

function normalizeCityCodeRaw(raw: string): string {
  return raw
    .trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .toUpperCase()
    .slice(0, 24);
}

function normalizeCityCode(raw: string): string {
  return normalizeCityCodeRaw(raw) || DEFAULT_CITY_CODE;
}

function generateRandomCityCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `ATLAS-${suffix}`;
}

function getOrCreateMyCityCode(): string {
  try {
    const saved = localStorage.getItem(MY_CITY_CODE_KEY);
    const clean = saved ? normalizeCityCode(saved) : '';
    if (clean) return clean;
    localStorage.setItem(MY_CITY_CODE_KEY, DEFAULT_CITY_CODE);
    return DEFAULT_CITY_CODE;
  } catch {
    return DEFAULT_CITY_CODE;
  }
}

const HAIR_OPTIONS: { id: HairStyle; label: string }[] = [
  { id: 'short', label: 'قصير' },
  { id: 'long', label: 'طويل' },
  { id: 'bald', label: 'أصلع' },
  { id: 'cap', label: 'قبعة' },
];

const CHAPTER_LABELS: { id: ChapterStep; label: string }[] = [
  { id: 'house', label: 'البداية (البيت والقرية)' },
  { id: 'city', label: 'عاصمة اللاعبين' },
  { id: 'guild', label: 'نقابة المغامرين' },
  { id: 'cart', label: 'العربة الليلية' },
  { id: 'cave', label: 'الكهف والخيانة' },
];

const REGISTERED_HEROES_KEY = 'atlas_registered_heroes_v1';

function GameRoot() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const bloodRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCamInputRef = useRef<HTMLInputElement | null>(null);

  const [deviceProfile] = useState(() => detectDeviceProfile());

  const detectDeviceMode = (): 'pc' | 'phone' => {
    if (typeof window === 'undefined') return 'pc';
    const coarse = window.matchMedia?.('(pointer: coarse)')?.matches;
    const uaPhone = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    return coarse || uaPhone || window.innerWidth < 820 ? 'phone' : 'pc';
  };

  const [deviceMode, setDeviceMode] = useState<'pc' | 'phone'>(() => deviceProfile.deviceMode);
  const [qualityPreset, setQualityPreset] = useState<QualityPreset>('auto');
  const [resolvedQualityLabel, setResolvedQualityLabel] = useState<string>(() =>
    deviceProfile.recommendedQuality === 'compat'
      ? 'خفيف للأجهزة القديمة'
      : deviceProfile.recommendedQuality === 'balanced'
      ? 'متوازن'
      : 'عالي AAA'
  );
  const [engineInitError, setEngineInitError] = useState<string | null>(null);
  const manualDeviceOverrideRef = useRef(false);

  const [phase, setPhase] = useState<AppPhase>('menu');
  const [session, setSession] = useState<AuthSession | null>(() => loginGuestAccount(DEFAULT_CONFIG.displayName));
  const [myCityCode, setMyCityCode] = useState<string>(() => getOrCreateMyCityCode());
  const [playMode, setPlayMode] = useState<PlayMode>(() => {
    if (typeof window !== 'undefined') {
      const r = normalizeCityCode(new URLSearchParams(window.location.search).get('room') || '');
      if (r && r !== getOrCreateMyCityCode()) return 'multiplayer_room';
    }
    return 'my_city';
  });
  const [roomCode, setRoomCode] = useState(() => {
    if (typeof window !== 'undefined') {
      const r = normalizeCityCode(new URLSearchParams(window.location.search).get('room') || '');
      if (r) return r;
    }
    return getOrCreateMyCityCode();
  });
  const [copiedLink, setCopiedLink] = useState(false);
  const [portalOpen, setPortalOpen] = useState(false);
  const [portalOwnInput, setPortalOwnInput] = useState(() => getOrCreateMyCityCode());
  const [portalFriendInput, setPortalFriendInput] = useState('');
  const [portalNotice, setPortalNotice] = useState('');
  const selfPlayerIdRef = useRef('p_' + Math.random().toString(36).slice(2, 8));

  // Creator states
  const [config, setConfig] = useState<CharacterConfig>(() => {
    const localSession = loginGuestAccount(DEFAULT_CONFIG.displayName);
    return sanitizeCharacterConfig(localSession.profile);
  });
  const [photoSource, setPhotoSource] = useState<HTMLImageElement | HTMLCanvasElement | null>(null);
  const [crop, setCrop] = useState({ cx: 120, cy: 120, zoom: 1.25 });
  const [cropDragging, setCropDragging] = useState(false);
  const cropLastRef = useRef({ x: 0, y: 0 });
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [startStep, setStartStep] = useState<ChapterStep>(() => {
    const localSession = loginGuestAccount(DEFAULT_CONFIG.displayName);
    const st = sanitizeCharacterConfig(localSession.profile).chapterStep;
    return !st || st === 'complete' ? 'house' : st;
  });

  const [caveChoicesData, setCaveChoicesData] = useState<{
    options: { id: string; label: string }[];
    cb: (id: string) => void;
  } | null>(null);
  const [classSelectorCb, setClassSelectorCb] = useState<((cls: CharacterClassType) => void) | null>(null);

  const [mainMenuTab, setMainMenuTab] = useState<'main' | 'start_game' | 'saved_worlds' | 'settings'>('main');
  const [settingsVolume, setSettingsVolume] = useState(100);
  const [settingsMic, setSettingsMic] = useState(true);
  const [settingsOnline, setSettingsOnline] = useState(true);
  const settingsScrollRef = useRef<HTMLDivElement | null>(null);
  const [sharedRoomReady, setSharedRoomReady] = useState(false);
  const [worldCodeInput, setWorldCodeInput] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const r = new URLSearchParams(window.location.search).get('room') || '';
      if (r.trim()) return r.trim();
    }
    return '';
  });
  const [roomSearchLoading, setRoomSearchLoading] = useState(false);
  const [roomSearchResult, setRoomSearchResult] = useState<{
    query: string;
    found: boolean;
    room: { code: string; playerCount: number; hostName: string | null; players: string[] } | null;
    matches: { code: string; playerCount: number; hostName: string | null; players: string[] }[];
  } | null>(null);

  // Gameplay HUD states
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [subtitle, setSubtitle] = useState<SubtitleState>({
    visible: false,
    speaker: '',
    text: '',
  });
  const [nameTags, setNameTags] = useState<NameTagItem[]>([]);
  const [chatList, setChatList] = useState<ChatMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [chatOpen, setChatOpen] = useState(() => detectDeviceMode() === 'pc');
  const [touchControls, setTouchControls] = useState(() => detectDeviceMode() === 'phone');
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyActiveRef = useRef(false);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [pauseTab, setPauseTab] = useState<'menu' | 'settings'>('menu');
  const [mouseSensitivity, setMouseSensitivity] = useState<number>(() => loadMouseSensitivity());
  const [hudLayout, setHudLayout] = useState<HudLayoutOffsets>(() => loadHudLayout());
  const [customizingHud, setCustomizingHud] = useState(false);
  const [selectedHudWidget, setSelectedHudWidget] = useState<HudWidgetId>('vitals');
  const [wsConnected, setWsConnected] = useState(false);
  const [showQuestBoard, setShowQuestBoard] = useState(false);
  const [showGuildReceptionist, setShowGuildReceptionist] = useState(false);
  const [receptionistTopic, setReceptionistTopic] = useState<
    'resources' | 'quests' | 'sleep' | 'king' | 'bots'
  >('resources');

  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingActiveRef = useRef(false);
  const drawPointsRef = useRef<{ nx: number; ny: number; x: number; y: number }[]>([]);
  const hudDragRef = useRef<{
    mode: 'move' | 'resize';
    id: HudWidgetId;
    startX: number;
    startY: number;
    origDx: number;
    origDy: number;
    origScaleX: number;
    origScaleY: number;
    dirX: 1 | -1;
    dirY: 1 | -1;
    axis: 'both' | 'y';
  } | null>(null);

  const customFaceRef = useRef<HTMLCanvasElement | null>(null);

  /* ============ Browser Title & Responsive Device Adaptation ============ */
  useEffect(() => {
    document.title = 'Throne of Vengeance: Vengeance — الفصل الأول: الخيانة';
  }, []);

  useEffect(() => {
    const onWinResize = () => {
      if (manualDeviceOverrideRef.current) return;
      const detected = detectDeviceMode();
      setDeviceMode(detected);
    };
    window.addEventListener('resize', onWinResize);
    return () => window.removeEventListener('resize', onWinResize);
  }, []);

  useEffect(() => {
    engineRef.current?.setDeviceMode(deviceMode);
    setTouchControls(deviceMode === 'phone');
    setChatOpen(deviceMode === 'pc');
    if (engineRef.current) {
      const q = engineRef.current.getResolvedQuality();
      setResolvedQualityLabel(
        q === 'compat' ? 'خفيف للأجهزة القديمة' : q === 'balanced' ? 'متوازن' : 'عالي AAA'
      );
    }
  }, [deviceMode]);

  useEffect(() => {
    if (!engineRef.current) return;
    const q = engineRef.current.setQualityPreset(qualityPreset);
    setResolvedQualityLabel(
      q === 'compat' ? 'خفيف للأجهزة القديمة' : q === 'balanced' ? 'متوازن' : 'عالي AAA'
    );
  }, [qualityPreset]);

  useEffect(() => {
    AU.setVolume(settingsVolume / 100);
  }, [settingsVolume]);

  useEffect(() => {
    engineRef.current?.setMouseSensitivity(mouseSensitivity);
    try {
      localStorage.setItem(MOUSE_SENS_KEY, String(mouseSensitivity));
    } catch {
      // ignore
    }
  }, [mouseSensitivity]);

  useEffect(() => {
    if (phase === 'menu' || phase === 'creator') {
      engineRef.current?.setStageLayout(phase === 'menu' ? 'menu' : 'creator');
    }
  }, [phase]);

  /* ============ HUD Customizer Pointer Drag & Resize ============ */
  useEffect(() => {
    if (!customizingHud) return;
    const onMove = (e: PointerEvent) => {
      const d = hudDragRef.current;
      if (!d) return;
      const deltaX = e.clientX - d.startX;
      const deltaY = e.clientY - d.startY;
      setHudLayout((prev) => {
        const cur = prev[d.id] || { ...DEFAULT_HUD_WIDGET };
        if (d.mode === 'move') {
          return {
            ...prev,
            [d.id]: {
              ...cur,
              dx: Math.round(d.origDx + deltaX),
              dy: Math.round(d.origDy + deltaY),
            },
          };
        }
        const nextScaleX =
          d.axis === 'y'
            ? cur.scaleX
            : clampHudScale(d.origScaleX + (d.dirX * deltaX) / 160);
        const nextScaleY = clampHudScale(d.origScaleY + (d.dirY * deltaY) / 140);
        return {
          ...prev,
          [d.id]: {
            ...cur,
            scaleX: nextScaleX,
            scaleY: nextScaleY,
          },
        };
      });
    };
    const onUp = () => {
      if (!hudDragRef.current) return;
      hudDragRef.current = null;
      setHudLayout((latest) => {
        saveHudLayout(latest);
        return latest;
      });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [customizingHud]);

  const startHudDrag = (id: HudWidgetId, e: React.PointerEvent) => {
    if (!customizingHud) return;
    e.preventDefault();
    e.stopPropagation();
    setSelectedHudWidget(id);
    const cur = hudLayout[id] || { ...DEFAULT_HUD_WIDGET };
    hudDragRef.current = {
      mode: 'move',
      id,
      startX: e.clientX,
      startY: e.clientY,
      origDx: cur.dx,
      origDy: cur.dy,
      origScaleX: cur.scaleX,
      origScaleY: cur.scaleY,
      dirX: 1,
      dirY: 1,
      axis: 'both',
    };
  };

  const startHudResize = (
    id: HudWidgetId,
    e: React.PointerEvent,
    dirX: 1 | -1,
    dirY: 1 | -1,
    axis: 'both' | 'y' = 'both'
  ) => {
    if (!customizingHud) return;
    e.preventDefault();
    e.stopPropagation();
    setSelectedHudWidget(id);
    const cur = hudLayout[id] || { ...DEFAULT_HUD_WIDGET };
    hudDragRef.current = {
      mode: 'resize',
      id,
      startX: e.clientX,
      startY: e.clientY,
      origDx: cur.dx,
      origDy: cur.dy,
      origScaleX: cur.scaleX,
      origScaleY: cur.scaleY,
      dirX,
      dirY,
      axis,
    };
  };

  const adjustHudScale = (id: HudWidgetId, dScaleX: number, dScaleY: number) => {
    setHudLayout((prev) => {
      const cur = prev[id] || { ...DEFAULT_HUD_WIDGET };
      const next: HudLayoutOffsets = {
        ...prev,
        [id]: {
          ...cur,
          scaleX: clampHudScale(cur.scaleX + dScaleX),
          scaleY: clampHudScale(cur.scaleY + dScaleY),
        },
      };
      saveHudLayout(next);
      return next;
    });
  };

  const renderHudResizeHandles = (id: HudWidgetId, dirX: 1 | -1, dirY: 1 | -1) => {
    if (!customizingHud) return null;
    const isBottomEdge = dirY === 1;
    const isRightCorner = dirX === 1;
    return (
      <>
        {/* Vertical Height Handle (تقصير / تطويل) */}
        <div
          onPointerDown={(e) => startHudResize(id, e, dirX, dirY, 'y')}
          title="اسحب لتقصير أو تطويل القائمة"
          className={`pointer-events-auto absolute left-7 right-7 z-20 flex h-3.5 cursor-ns-resize items-center justify-center rounded-full border border-[#e8c46a] bg-[#0e121e]/95 shadow ${
            isBottomEdge ? '-bottom-2' : '-top-2'
          }`}
        >
          <span className="h-1 w-8 rounded-full bg-[#e8c46a]" />
        </div>
        {/* Corner Free Resize Handle (تصغير / تكبير حر) */}
        <div
          onPointerDown={(e) => startHudResize(id, e, dirX, dirY, 'both')}
          title="اسحب لتغيير حجم القائمة"
          className={`pointer-events-auto absolute z-30 flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#0c1018] bg-cyan-300 text-[#08121a] shadow-lg ${
            isBottomEdge ? '-bottom-2.5' : '-top-2.5'
          } ${isRightCorner ? '-right-2.5' : '-left-2.5'} ${
            (dirX === 1 && dirY === 1) || (dirX === -1 && dirY === -1)
              ? 'cursor-nwse-resize'
              : 'cursor-nesw-resize'
          }`}
        >
          <Maximize2 className="h-3 w-3" />
        </div>
      </>
    );
  };

  /* ============ 2D Tactical Minimap Render ============ */
  useEffect(() => {
    if (phase !== 'playing') return;
    const canvas = minimapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const maxR = cx - 6;
    const scale = hud.inCity ? 0.92 : 1.95;

    ctx.clearRect(0, 0, w, h);

    // Circular radar background
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, maxR + 2, 0, Math.PI * 2);
    ctx.clip();

    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, maxR + 2);
    grad.addColorStop(0, '#131b2b');
    grad.addColorStop(1, '#080c14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Radar concentric rings & crosshair
    ctx.strokeStyle = 'rgba(232, 196, 106, 0.16)';
    ctx.lineWidth = 1;
    for (const r of [maxR * 0.35, maxR * 0.68, maxR]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx, 4);
    ctx.lineTo(cx, h - 4);
    ctx.moveTo(4, cy);
    ctx.lineTo(w - 4, cy);
    ctx.stroke();

    // Entities around player
    for (const ent of hud.minimapEntities) {
      let dx = (ent.x - hud.playerX) * scale;
      let dz = (ent.z - hud.playerZ) * scale;
      const dist = Math.hypot(dx, dz);
      if (dist > maxR - 4) {
        dx = (dx / dist) * (maxR - 4);
        dz = (dz / dist) * (maxR - 4);
      }
      const px = cx + dx;
      const py = cy + dz;
      const colMap: Record<string, string> = {
        goblin: '#ef4444',
        ghoul: '#e11d48',
        bot: '#38bdf8',
        friend: '#34d399',
        beast: '#f59e0b',
        tamed: '#2dd4bf',
        portal: '#c084fc',
        npc: '#facc15',
        king: '#fbbf24',
        guard: '#60a5fa',
      };
      ctx.fillStyle = colMap[ent.kind] || '#e5e7eb';
      if (ent.kind === 'ghoul') {
        ctx.beginPath();
        ctx.moveTo(px, py - 4.2);
        ctx.lineTo(px + 4.2, py);
        ctx.lineTo(px, py + 4.2);
        ctx.lineTo(px - 4.2, py);
        ctx.closePath();
        ctx.fill();
      } else if (ent.kind === 'king') {
        ctx.beginPath();
        ctx.arc(px, py, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(
          px,
          py,
          ent.kind === 'portal'
            ? 4.2
            : ent.kind === 'goblin'
              ? 3.2
              : ent.kind === 'guard'
                ? 2.3
                : 2.9,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    // Player direction arrow at center
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-hud.playerFace);
    ctx.fillStyle = '#fde68a';
    ctx.strokeStyle = '#151109';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(-4.8, -5);
    ctx.lineTo(0, -2.5);
    ctx.lineTo(4.8, -5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    // Compass border & North marker
    ctx.strokeStyle = 'rgba(232, 196, 106, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, maxR + 1, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#e8c46a';
    ctx.font = 'bold 9px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ش', cx, 12);
  }, [phase, hud.inCity, hud.playerX, hud.playerZ, hud.playerFace, hud.minimapEntities]);

  const switchDeviceMode = (mode: 'pc' | 'phone') => {
    manualDeviceOverrideRef.current = true;
    setDeviceMode(mode);
  };

  /* ============ Restore Local Cached Face ============ */
  useEffect(() => {
    let mounted = true;
    const cachedFace = getCachedFullFaceLocal();
    if (cachedFace) {
      const img = new Image();
      img.onload = () => {
        if (!mounted) return;
        setPhotoSource(img);
        setCrop({ cx: img.width / 2, cy: img.height / 2, zoom: 1.2 });
      };
      img.src = cachedFace;
    }

    return () => {
      mounted = false;
    };
  }, []);

  /* ============ Init 3D Engine & Multiplayer ============ */
  useEffect(() => {
    if (!mountRef.current || !bloodRef.current) return;

    const mp = new MultiplayerClient({
      onSnapshot: (players, rId, selfId) => {
        const cleanId = normalizeCityCode(rId);
        engineRef.current?.setSelfNetworkMeta(
          selfId,
          cleanId === myCityCodeRef.current ? `عاصمة اللاعبين: ${cleanId}` : `مدينة: ${cleanId}`
        );
        engineRef.current?.syncRoomPlayers(players);
      },
      onPlayerJoined: (player) => {
        engineRef.current?.upsertRemotePlayer(player);
        try {
          if (typeof navigator !== 'undefined' && navigator.vibrate) {
            navigator.vibrate([300, 150, 300, 150, 400]);
          }
        } catch {
          // ignore
        }
        engineRef.current?.showToast(`انضم صديقك ${player.name}`, 'دخل صديقك إلى عاصمة اللاعبين! يمكنك استدعاء الروبوتات أو اللعب معاً.');
      },
      onPlayerLeft: (id) => {
        engineRef.current?.removeRemotePlayer(id);
      },
      onPlayerState: (u) => {
        engineRef.current?.updateRemoteState(u);
      },
      onChat: (msg) => {
        setChatList((prev) => [...prev.slice(-28), msg]);
        engineRef.current?.showBubble(msg.id, msg.name, msg.text);
      },
      onEmote: (ev) => {
        engineRef.current?.triggerRemoteEmote(ev.id, ev.kind);
      },
      onConnectionChange: (conn) => {
        setWsConnected(conn);
      },
    });
    mpRef.current = mp;

    let engine: GameEngine;
    try {
      engine = new GameEngine(mountRef.current, bloodRef.current, DEFAULT_CONFIG, {
        onHudUpdate: (snap) => setHud(snap),
        onSubtitleUpdate: (sub) => setSubtitle(sub),
        onNameTagsUpdate: (tags) => setNameTags(tags),
        onChapterComplete: () => setPhase('ended'),
        onSaveChapterStep: (step) => {
          setConfig((prev) => {
            const next = { ...prev, chapterStep: step };
            if (sessionRef.current) {
              saveCharacterProfile(sessionRef.current, next).catch(() => {});
            }
            registerHeroToRoster(next, sessionRef.current?.uid).catch(() => {});
            return next;
          });
        },
        onOpenPortal: () => {
          engineRef.current?.setChatFocused(true);
          setPortalOwnInput(myCityCodeRef.current);
          setPortalNotice('');
          setPortalOpen(true);
        },
        onOpenQuestBoard: () => {
          engineRef.current?.setChatFocused(true);
          setShowQuestBoard(true);
        },
        onOpenGuildReceptionist: () => {
          engineRef.current?.setChatFocused(true);
          setReceptionistTopic('resources');
          setShowGuildReceptionist(true);
        },
        onSendAttackEmote: () => {
          if (playModeRef.current !== 'solo') {
            mp.sendEmote('attack');
          }
        },
        onSendNetState: (sceneId, x, y, z, face, spd, state) => {
          if (playModeRef.current !== 'solo') {
            mp.sendState(sceneId, x, y, z, face, spd, state);
          }
        },
        onShowCaveChoices: (options, cb) => {
          setCaveChoicesData({ options, cb });
        },
        onShowClassSelector: (cb) => {
          setClassSelectorCb(() => cb);
        },
      });
    } catch (err) {
      setEngineInitError(
        err instanceof Error
          ? err.message
          : 'تعذّر تهيئة الرسوميات ثلاثية الأبعاد على هذا الجهاز.'
      );
      return () => {
        mp.disconnect();
      };
    }

    engine.setDeviceMode(deviceMode);
    const q = engine.setQualityPreset(qualityPreset);
    setResolvedQualityLabel(
      q === 'compat' ? 'خفيف للأجهزة القديمة' : q === 'balanced' ? 'متوازن' : 'عالي AAA'
    );
    engineRef.current = engine;
    fetchRegisteredHeroes();

    const heroRefreshTimer = window.setInterval(() => {
      fetchRegisteredHeroes();
    }, 45000);

    return () => {
      window.clearInterval(heroRefreshTimer);
      mp.disconnect();
      engine.dispose();
    };
  }, []);

  const fetchRegisteredHeroes = useCallback(async () => {
    try {
      const res = await fetch('/api/heroes');
      if (res.ok) {
        const data = (await res.json()) as { heroes?: RegisteredHero[] };
        if (Array.isArray(data.heroes) && data.heroes.length > 0) {
          try {
            localStorage.setItem(REGISTERED_HEROES_KEY, JSON.stringify(data.heroes));
          } catch {
            // ignore
          }
          engineRef.current?.syncRegisteredHeroes(data.heroes);
          return;
        }
      }
    } catch {
      // fallback to localStorage cache
    }
    try {
      const raw = localStorage.getItem(REGISTERED_HEROES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as RegisteredHero[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          engineRef.current?.syncRegisteredHeroes(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const registerHeroToRoster = useCallback(async (cfg: CharacterConfig, uid?: string) => {
    const cleanName = cfg.displayName.trim();
    if (!cleanName) return;
    const payload: RegisteredHero = {
      id: uid || selfPlayerIdRef.current,
      displayName: cleanName.slice(0, 20),
      surname: cfg.surname?.trim().slice(0, 20) || 'المغامر',
      classType: cfg.classType || 'swordsman',
      hairStyle: cfg.hairStyle,
      hairColor: cfg.hairColor,
      skinColor: cfg.skinColor,
      tunicColor: cfg.tunicColor,
      beard: cfg.beard,
      faceThumb: cfg.shareFace ? cfg.faceThumb : undefined,
      updatedAt: Date.now(),
    };
    try {
      const existingRaw = localStorage.getItem(REGISTERED_HEROES_KEY);
      const existing = existingRaw ? (JSON.parse(existingRaw) as RegisteredHero[]) : [];
      const filtered = Array.isArray(existing)
        ? existing.filter((h) => h.id !== payload.id && h.displayName.toLowerCase() !== payload.displayName.toLowerCase())
        : [];
      const merged = [payload, ...filtered].slice(0, 40);
      localStorage.setItem(REGISTERED_HEROES_KEY, JSON.stringify(merged));
      engineRef.current?.syncRegisteredHeroes(merged);
    } catch {
      // ignore
    }
    try {
      const res = await fetch('/api/heroes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = (await res.json()) as { heroes?: RegisteredHero[] };
        if (Array.isArray(data.heroes) && data.heroes.length > 0) {
          try {
            localStorage.setItem(REGISTERED_HEROES_KEY, JSON.stringify(data.heroes));
          } catch {
            // ignore
          }
          engineRef.current?.syncRegisteredHeroes(data.heroes);
        }
      }
    } catch {
      // offline fallback already saved locally
    }
  }, []);

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const playModeRef = useRef(playMode);
  playModeRef.current = playMode;
  const myCityCodeRef = useRef(myCityCode);
  myCityCodeRef.current = myCityCode;

  /* ============ Cropper & Live 3D Preview Update ============ */
  const refreshFaceFromCrop = useCallback(
    (
      src: HTMLImageElement | HTMLCanvasElement | null,
      cr: { cx: number; cy: number; zoom: number },
      cfg: CharacterConfig
    ) => {
      let generatedFace: HTMLCanvasElement | null = null;
      let nextSkin = cfg.skinColor;
      let nextThumb = cfg.faceThumb;

      if (src) {
        try {
          generatedFace = photoFaceCanvas(src, cr, cfg.skinColor);
          const [r, g, b] = avgColor(generatedFace, 28, 30, 40, 40);
          nextSkin = rgbHex([r, g, b]);
          generatedFace = photoFaceCanvas(src, cr, nextSkin);
          nextThumb = toTinyThumb(generatedFace);
        } catch {
          generatedFace = null;
        }
      }

      customFaceRef.current = generatedFace;

      // Draw cropper UI preview
      const cc = cropCanvasRef.current;
      if (cc) {
        const ctx = cc.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, cc.width, cc.height);
          ctx.fillStyle = '#151822';
          ctx.fillRect(0, 0, cc.width, cc.height);
          if (src) {
            const base = Math.min(src.width, src.height) / cr.zoom;
            const sx = cr.cx - base / 2;
            const sy = cr.cy - base / 2;
            ctx.drawImage(src, sx, sy, base, base, 0, 0, cc.width, cc.height);
          } else {
            ctx.fillStyle = '#9b937f';
            ctx.font = '600 14px Cairo, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('ارفع صورة أو التقط سيلفي', cc.width / 2, cc.height / 2 - 8);
            ctx.font = '400 12px Cairo, sans-serif';
            ctx.fillText('أو ادخل بوجه مرسوم عادي', cc.width / 2, cc.height / 2 + 16);
          }
          // Anatomical 3D Head Template ("القالب") alignment overlay
          ctx.strokeStyle = '#e8c46a';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.ellipse(cc.width / 2, cc.height / 2, cc.width * 0.34, cc.height * 0.41, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([3, 4]);
          ctx.strokeStyle = 'rgba(232, 196, 106, 0.55)';
          ctx.lineWidth = 1.2;
          // Eye line
          ctx.beginPath();
          ctx.moveTo(cc.width * 0.24, cc.height * 0.44);
          ctx.lineTo(cc.width * 0.76, cc.height * 0.44);
          // Center vertical axis & mouth marker
          ctx.moveTo(cc.width * 0.5, cc.height * 0.22);
          ctx.lineTo(cc.width * 0.5, cc.height * 0.78);
          ctx.moveTo(cc.width * 0.4, cc.height * 0.72);
          ctx.lineTo(cc.width * 0.6, cc.height * 0.72);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      const finalCfg: CharacterConfig = {
        ...cfg,
        skinColor: src ? nextSkin : cfg.skinColor,
        faceThumb: nextThumb,
      };
      if (phase === 'creator' || phase === 'menu') {
        try {
          engineRef.current?.updateCreatorPreview(
            finalCfg,
            generatedFace,
            phase === 'menu' ? 'menu' : 'creator'
          );
        } catch (err) {
          console.warn('Creator preview update skipped:', err);
        }
      }
      return finalCfg;
    },
    [phase]
  );

  useEffect(() => {
    refreshFaceFromCrop(photoSource, crop, config);
  }, [photoSource, crop, config.hairStyle, config.hairColor, config.skinColor, config.tunicColor, config.beard, config.displayName, phase, refreshFaceFromCrop]);

  /* ============ Stop Webcam Stream Helper ============ */
  const stopWebcam = useCallback(() => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    if (cameraOpen && videoRef.current && camStreamRef.current) {
      const vid = videoRef.current;
      vid.srcObject = camStreamRef.current;
      vid.play().catch(() => {});
    }
  }, [cameraOpen]);

  useEffect(() => {
    return () => stopWebcam();
  }, [stopWebcam]);

  /* ============ Return to Main Menu ============ */
  const handleReturnToMainMenu = () => {
    mpRef.current?.disconnect();
    setMainMenuTab('main');
    setPhase('menu');
    setPaused(false);
    engineRef.current?.setPaused(false);
    engineRef.current?.updateCreatorPreview(config, customFaceRef.current, 'menu');
  };

  /* ============ Face Photo Upload & Webcam ============ */
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        setPhotoSource(img);
        setCrop({ cx: img.width / 2, cy: img.height / 2, zoom: 1.2 });
        try {
          const c = document.createElement('canvas');
          const scale = Math.min(1, 320 / Math.max(img.width, img.height));
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
          cacheFullFaceLocal(c.toDataURL('image/jpeg', 0.85));
        } catch {
          // ignore
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const openWebcam = async () => {
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'الكاميرا المباشرة محجوبة داخل هذه المعاينة. استعمل زر "كاميرا الهاتف" أو "رفع صورة".'
      );
      return;
    }
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      camStreamRef.current = stream;
      setCameraOpen(true);
    } catch {
      setCameraError(
        'تعذّر تشغيل الكاميرا المباشرة (قد يكون الإذن مرفوضاً أو داخل نافذة مدمجة). جرّب "كاميرا الهاتف" أو "رفع صورة".'
      );
    }
  };

  const captureWebcamPhoto = () => {
    const vid = videoRef.current;
    if (!vid || vid.readyState < 2 || !vid.videoWidth) {
      setCameraError('انتظر لحظة حتى تظهر صورة الكاميرا ثم اضغط التقاط.');
      return;
    }
    const c = document.createElement('canvas');
    c.width = vid.videoWidth;
    c.height = vid.videoHeight;
    const ctx = c.getContext('2d')!;
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(vid, 0, 0, c.width, c.height);
    setPhotoSource(c);
    setCrop({ cx: c.width / 2, cy: c.height / 2, zoom: 1.25 });
    try {
      cacheFullFaceLocal(c.toDataURL('image/jpeg', 0.82));
    } catch {
      // ignore
    }
    stopWebcam();
  };

  const clearPhoto = () => {
    setPhotoSource(null);
    customFaceRef.current = null;
    cacheFullFaceLocal(null);
    setConfig((prev) => ({ ...prev, faceThumb: undefined }));
  };

  /* ============ Start Game & Multiplayer Connection ============ */
  const beginAdventure = async (
    chosenConfig: CharacterConfig,
    step: ChapterStep,
    activeSession: AuthSession | null
  ) => {
    AU.init();
    stopWebcam();
    const finalCfg = refreshFaceFromCrop(photoSource, crop, {
      ...chosenConfig,
      displayName: chosenConfig.displayName.trim() || activeSession?.username || 'قروي',
      chapterStep: step,
    });
    setConfig(finalCfg);

    if (activeSession) {
      saveCharacterProfile(activeSession, finalCfg).catch(() => {});
    }
    registerHeroToRoster(finalCfg, activeSession?.uid).catch(() => {});

    if (playMode !== 'solo') {
      const targetRoom =
        normalizeCityCode(playMode === 'multiplayer_room' ? roomCode : myCityCode) || myCityCode;
      mpRef.current?.connect(
        targetRoom,
        activeSession?.uid || selfPlayerIdRef.current,
        finalCfg,
        step === 'city' || step === 'complete' ? 'city' : 'house',
        0,
        0,
        0,
        0
      );
    } else {
      mpRef.current?.disconnect();
      engineRef.current?.setSelfNetworkMeta('solo', 'عاصمة اللاعبين (فردي)');
    }

    setPortalOpen(false);
    setShowQuestBoard(false);
    setShowGuildReceptionist(false);
    setPaused(false);
    engineRef.current?.setChatFocused(false);
    engineRef.current?.setPaused(false);
    setPhase('playing');
    engineRef.current?.startStoryFrom(step, finalCfg, customFaceRef.current);
  };

  const searchOnlineWorlds = useCallback(async (rawQuery: string) => {
    setRoomSearchLoading(true);
    try {
      const res = await fetch(`/api/rooms/search?code=${encodeURIComponent(rawQuery.trim())}`);
      if (!res.ok) return null;
      const data = await res.json();
      setRoomSearchResult(data);
      return data as {
        query: string;
        found: boolean;
        room: { code: string; playerCount: number; hostName: string | null; players: string[] } | null;
        matches: { code: string; playerCount: number; hostName: string | null; players: string[] }[];
      };
    } catch {
      return null;
    } finally {
      setRoomSearchLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!(mainMenuTab === 'start_game' && sharedRoomReady) && !portalOpen) return;
    const query = portalOpen ? portalFriendInput : worldCodeInput;
    const t = window.setTimeout(() => {
      searchOnlineWorlds(query);
    }, 220);
    return () => window.clearTimeout(t);
  }, [mainMenuTab, sharedRoomReady, portalOpen, worldCodeInput, portalFriendInput, searchOnlineWorlds]);

  const enterSharedWorldByCode = async (rawInput: string) => {
    const code = normalizeCityCodeRaw(rawInput);
    if (code.length < 2) {
      engineRef.current?.showToast('أدخل كود أو اسم العالم', 'اكتب مثلاً City-9999 أو غعهخح (حرفين على الأقل)', 2400);
      return;
    }
    SFX.choice();
    const search = await searchOnlineWorlds(code);
    const activeFound = Boolean(search?.found);
    if (!activeFound) {
      try {
        localStorage.setItem(MY_CITY_CODE_KEY, code);
      } catch {
        // ignore
      }
      setMyCityCode(code);
    }
    setPlayMode(activeFound ? 'multiplayer_room' : 'my_city');
    setRoomCode(code);

    const activeSession = session;
    const step = activeSession?.profile?.chapterStep || 'house';
    const safeStep = step === 'complete' ? 'house' : step;
    const cfgToUse = activeSession?.profile ? sanitizeCharacterConfig(activeSession.profile) : config;

    AU.init();
    setPortalOpen(false);
    setShowQuestBoard(false);
    setShowGuildReceptionist(false);
    setPaused(false);
    engineRef.current?.setChatFocused(false);
    engineRef.current?.setPaused(false);
    setPhase('playing');
    registerHeroToRoster(cfgToUse, activeSession?.uid).catch(() => {});
    engineRef.current?.setSelfNetworkMeta(
      activeSession?.uid || selfPlayerIdRef.current,
      activeFound ? `مدينة: ${code}` : `عاصمة اللاعبين: ${code}`
    );
    mpRef.current?.connect(
      code,
      activeSession?.uid || selfPlayerIdRef.current,
      cfgToUse,
      safeStep === 'city' ? 'city' : 'house',
      0,
      0,
      0,
      0
    );
    engineRef.current?.startStoryFrom(safeStep, cfgToUse, customFaceRef.current);
  };

  const closePortalModal = () => {
    setPortalOpen(false);
    setPortalNotice('');
    engineRef.current?.setChatFocused(false);
  };

  const teleportViaPortal = (rawCode: string, asOwnCity: boolean) => {
    const code = normalizeCityCodeRaw(rawCode);
    if (code.length < 2) {
      setPortalNotice('أدخل اسماً أو كوداً صحيحاً (حرفين على الأقل بالعربية أو الإنجليزية أو أرقام).');
      return;
    }
    AU.init();
    if (asOwnCity) {
      try {
        localStorage.setItem(MY_CITY_CODE_KEY, code);
      } catch {
        // ignore storage quota
      }
      setMyCityCode(code);
      setPortalOwnInput(code);
      setPlayMode('my_city');
      setRoomCode(code);
      engineRef.current?.setSelfNetworkMeta(session?.uid || selfPlayerIdRef.current, `مدينتك: ${code}`);
    } else {
      const isSelf = code === normalizeCityCode(myCityCode);
      setPlayMode(isSelf ? 'my_city' : 'multiplayer_room');
      setRoomCode(code);
      engineRef.current?.setSelfNetworkMeta(
        session?.uid || selfPlayerIdRef.current,
        isSelf ? `مدينتك: ${code}` : `مدينة: ${code}`
      );
    }

    mpRef.current?.connect(
      code,
      session?.uid || selfPlayerIdRef.current,
      config,
      'city',
      10.5,
      0,
      14.8,
      0
    );

    closePortalModal();
    if (asOwnCity) {
      engineRef.current?.teleportToCityArrival(
        `تم تفعيل كود مدينتك: ${code}`,
        'شارك هذا الكود أو الرابط مع صديقك ليدافع معك عن المدينة'
      );
    } else if (code === normalizeCityCode(myCityCode)) {
      engineRef.current?.teleportToCityArrival(`عدت إلى مدينتك: ${code}`, 'الساحة والقلعة تحت حمايتك الآن');
    } else {
      engineRef.current?.teleportToCityArrival(
        `انتقلت عبر البوابة إلى: ${code}`,
        'أنت الآن في مدينة صديقك للدفاع عنها ضد الغوبلين!'
      );
    }
  };

  /* ============ Chat & Audio Controls ============ */
  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatText.trim();
    if (!clean) return;
    if (playMode === 'solo') {
      const msg: ChatMessage = {
        id: 'self',
        name: config.displayName,
        text: clean,
        ts: Date.now(),
      };
      setChatList((prev) => [...prev.slice(-28), msg]);
      engineRef.current?.showBubble('self', config.displayName, clean);
    } else {
      mpRef.current?.sendChat(clean);
    }
    setChatText('');
  };

  const sendEmote = (kind: string) => {
    AU.init();
    if (playMode === 'solo') {
      engineRef.current?.triggerRemoteEmote('self', kind);
    } else {
      mpRef.current?.sendEmote(kind);
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    AU.setEnabled(!next);
  };

  const togglePause = () => {
    const next = !paused;
    setPaused(next);
    if (next) {
      setPauseTab('menu');
      setCustomizingHud(false);
    }
    engineRef.current?.setPaused(next);
  };

  const getInviteUrl = (overrideCode?: string) => {
    const shareOrigin = window.location.origin.replace('://ais-dev-', '://ais-pre-');
    const base = shareOrigin + window.location.pathname;
    const activeCode =
      normalizeCityCode(
        overrideCode || (playMode === 'multiplayer_room' ? roomCode : myCityCode)
      ) || myCityCode;
    return `${base}?room=${encodeURIComponent(activeCode)}`;
  };

  const copyTextSafe = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
      } catch {
        return false;
      }
    }
  };

  const copyInviteLink = async (overrideCode?: string) => {
    const url = getInviteUrl(overrideCode);
    const ok = await copyTextSafe(url);
    SFX.notify();
    setCopiedLink(ok);
    engineRef.current?.showToast('تم نسخ رابط الدعوة!', 'أرسل هذا الرابط لصديقك ليدخل معك فوراً', 2600);
    window.setTimeout(() => setCopiedLink(false), 2600);
  };

  const updateJoystick = (clientX: number, clientY: number, el: HTMLDivElement) => {
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    setJoyKnob({ x: dx, y: dy });
    engineRef.current?.setVirtualMove(dx / maxR, dy / maxR);
  };

  const resetJoystick = () => {
    joyActiveRef.current = false;
    setJoyKnob({ x: 0, y: 0 });
    engineRef.current?.setVirtualMove(0, 0);
  };

  const eyelidPct = Math.max(0, Math.min(50, (1 - hud.eyeOpenness) * 50));

  return (
    <div dir="rtl" className="relative h-full w-full overflow-hidden bg-[#08090d]">
      {/* 3D WebGL Canvas Mount */}
      <div
        ref={mountRef}
        className="absolute inset-0 h-full w-full"
        style={hud.eyeBlur > 0.25 ? { filter: `blur(${hud.eyeBlur.toFixed(1)}px)` } : undefined}
      />

      {/* 2D Blood Splatter Overlay */}
      <canvas
        ref={bloodRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Betrayal Red Vignette */}
      {hud.vignetteAlpha > 0.01 && (
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            background: `radial-gradient(circle, transparent 42%, rgba(135, 8, 12, ${hud.vignetteAlpha}) 100%)`,
          }}
        />
      )}

      {/* Eyelid Curtains (Wake up & Cart half-open eye peek) */}
      {phase === 'playing' && eyelidPct > 0.3 && (
        <>
          <div
            className="pointer-events-none absolute inset-x-0 top-0 bg-black transition-[height] duration-75"
            style={{ height: `${eyelidPct}%` }}
          />
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-black transition-[height] duration-75"
            style={{ height: `${eyelidPct}%` }}
          />
        </>
      )}

      {/* Cinema Letterbox Bars */}
      {phase === 'playing' && hud.letterbox && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 h-11 bg-black/95 transition-all duration-300" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-11 bg-black/95 transition-all duration-300" />
        </>
      )}

      {/* Floating 3D Player/NPC Nameplates & Speech Bubbles */}
      {phase === 'playing' &&
        nameTags.map((tag) => (
          <div
            key={tag.id}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-full text-center"
            style={{ left: `${tag.x}px`, top: `${tag.y}px` }}
          >
            {tag.bubble && (
              <div className="mb-1 max-w-[190px] rounded-lg border border-[#e8c46a]/40 bg-[#12151f]/92 px-2.5 py-1 text-xs font-medium text-[#f5efe2] shadow-lg">
                {tag.bubble}
              </div>
            )}
            <div className="inline-block rounded bg-[#0c0e15]/85 px-2 py-0.5 text-[11px] font-bold text-[#e8c46a] shadow">
              {tag.name}
            </div>
          </div>
        ))}

      {/* WebGL Unsupported Fallback */}
      {engineInitError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08090d]/95 p-6 text-center">
          <div className="max-w-md rounded-2xl border border-[#e8c46a]/35 bg-[#121622] p-6 shadow-2xl">
            <img
              src="/pwa-192x192.png"
              alt="Throne of Vengeance: Vengeance"
              className="mx-auto mb-3 h-16 w-16 rounded-2xl border border-[#e8c46a]/40 object-cover"
            />
            <h2 className="font-display mb-2 text-2xl font-bold text-[#e8c46a]">
              توافق الرسوميات
            </h2>
            <p className="mb-4 text-xs leading-relaxed text-[#d7cfba]">{engineInitError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="cursor-pointer rounded-xl bg-[#e8c46a] px-5 py-2 text-xs font-extrabold text-[#161209]"
            >
              إعادة المحاولة
            </button>
          </div>
        </div>
      )}

      {/* ================= PHASE 1: AAA MAIN MENU (NO ACCOUNT REQUIRED) ================= */}
      {phase === 'menu' && (
        <div
          dir="ltr"
          className="pointer-events-none absolute inset-0 z-30 flex flex-row items-center justify-between gap-2 overflow-hidden p-2.5 sm:p-6"
        >
          {/* Left Side: Main Menu Panel (ابدأ اللعب، العوالم المحفوظة، الإعدادات...) */}
          <div
            dir="rtl"
            className="pointer-events-auto my-auto w-[58%] min-w-[215px] max-w-[420px] sm:w-[355px] md:w-[395px] lg:w-[430px] max-h-[90vh] overflow-y-auto rounded-2xl border border-[#e8c46a]/35 bg-[#11141d]/94 p-3.5 sm:p-6 shadow-2xl backdrop-blur-md"
          >
            <div className="mb-4 text-center">
              <div className="mb-2 flex items-center justify-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Throne of Vengeance: Vengeance"
                  className="h-12 w-12 rounded-xl border border-[#e8c46a]/50 object-cover shadow"
                />
                <div className="text-right">
                  <p className="text-[10px] font-semibold text-[#e8c46a]">الفصل الأول: الخيانة</p>
                  <h1 dir="ltr" className="font-display text-xl font-bold text-[#f7f0df]">
                    Throne of Vengeance: <span className="text-[#e8c46a]">Vengeance</span>
                  </h1>
                </div>
              </div>
              <p className="text-xs text-[#b9b09a]">
                اختر مسارك في عالم الانتقام، بمفردك أو في عالم مشترك مع أصدقائك — ادخل والعب مباشرة بدون حساب.
              </p>
            </div>

            {/* Main Menu Navigation */}
            {mainMenuTab === 'main' && (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => setMainMenuTab('start_game')}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#e8c46a] py-3 text-sm font-extrabold text-[#151109] transition hover:bg-[#f2d27d]"
                >
                  <Play className="h-4 w-4" />
                  <span>ابدأ اللعب</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMainMenuTab('saved_worlds')}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#e8c46a]/40 bg-[#191e2c] py-3 text-sm font-bold text-[#f5e3ac] transition hover:bg-[#22293d]"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>العوالم المحفوظة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMainMenuTab('settings')}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#171b27] py-3 text-sm font-bold text-[#d9d0bc] transition hover:bg-[#202635]"
                >
                  <Gamepad2 className="h-4 w-4" />
                  <span>الإعدادات وتخصيص الشخصية</span>
                </button>
                <div className="pt-1">
                  <PWAInstallButton />
                </div>
              </div>
            )}

            {/* Sub-menu: Start Game (عالم جديد / عالم مشترك + رابط الدعوة لصديقك) */}
            {mainMenuTab === 'start_game' && (
              <div className="space-y-3">
                <div className="text-xs font-bold text-[#e8c46a]">اختر نمط العالم للبدء:</div>
                <button
                  type="button"
                  onClick={() => {
                    SFX.click();
                    setPlayMode('solo');
                    setSharedRoomReady(false);
                    if (session?.profile) {
                      beginAdventure(session.profile, session.profile.chapterStep || 'house', session);
                    } else {
                      beginAdventure(config, 'house', session);
                    }
                  }}
                  className="w-full cursor-pointer rounded-xl border border-[#e8c46a]/40 bg-[#1c2233] p-3 text-right transition hover:bg-[#252f47]"
                >
                  <div className="text-sm font-extrabold text-[#f8e3a3]">عالم جديد (لوحدك - Solo)</div>
                  <div className="text-[11px] text-[#b9b09a]">ابدأ قصتك الفردية كقروي فقير في بداية الفصل الأول.</div>
                </button>

                {!sharedRoomReady ? (
                  <button
                    type="button"
                    onClick={() => {
                      SFX.click();
                      setSharedRoomReady(true);
                      if (!worldCodeInput.trim()) {
                        setWorldCodeInput(myCityCode === DEFAULT_CITY_CODE ? 'City-9999' : myCityCode);
                      }
                    }}
                    className="w-full cursor-pointer rounded-xl border border-cyan-400/40 bg-[#121c2d] p-3 text-right transition hover:bg-[#1a2942]"
                  >
                    <div className="text-sm font-extrabold text-cyan-200">عالم مشترك (أونلاين مع صديقك)</div>
                    <div className="text-[11px] text-[#9eb6cc]">
                      اكتب أي كود بسيط (مثلاً City-9999 أو غعهخح) — اللعبة تبحث عمّن كتبه وتجمعكما معاً في نفس العالم فوراً!
                    </div>
                  </button>
                ) : (
                  <div className="space-y-2.5 rounded-xl border border-cyan-400/45 bg-[#10192b] p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-cyan-200">اكتب كود العالم للبحث والدخول:</span>
                      <button
                        type="button"
                        onClick={() => {
                          SFX.click();
                          setWorldCodeInput(generateRandomCityCode());
                        }}
                        className="flex cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-[#1a243a] px-2 py-1 text-[11px] text-[#e8c46a] hover:bg-[#23314f]"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>اقتراح كود</span>
                      </button>
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        dir="auto"
                        maxLength={24}
                        value={worldCodeInput}
                        onChange={(e) => setWorldCodeInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            searchOnlineWorlds(worldCodeInput);
                          }
                        }}
                        placeholder="مثال: City-9999 أو غعهخح"
                        className="flex-1 rounded-lg border border-cyan-400/35 bg-[#090e18] px-3 py-2 text-center text-sm font-bold text-white outline-none focus:border-cyan-300"
                      />
                      <button
                        type="button"
                        onClick={() => searchOnlineWorlds(worldCodeInput)}
                        title="بحث عن من كتب هذا الكود"
                        className="flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-400/40 bg-[#15243b] px-3 py-2 font-bold text-cyan-200 hover:bg-[#1e3352]"
                      >
                        <Search className="h-3.5 w-3.5" />
                        <span>بحث</span>
                      </button>
                    </div>

                    {/* Live Search Status Banner */}
                    {normalizeCityCodeRaw(worldCodeInput).length >= 2 && (
                      <div
                        className={`rounded-lg border px-2.5 py-2 text-[11px] ${
                          roomSearchResult?.found && roomSearchResult.query === normalizeCityCodeRaw(worldCodeInput)
                            ? 'border-emerald-400/50 bg-emerald-950/45 text-emerald-200'
                            : 'border-amber-400/35 bg-[#19160e] text-[#e6d5a7]'
                        }`}
                      >
                        {roomSearchLoading ? (
                          <span>جاري البحث عن العالم «{normalizeCityCodeRaw(worldCodeInput)}»...</span>
                        ) : roomSearchResult?.found && roomSearchResult.room ? (
                          <div>
                            <div className="font-extrabold text-emerald-300">
                              تم العثور على عالم «{roomSearchResult.room.code}»!
                            </div>
                            <div>
                              يوجد حالياً {roomSearchResult.room.playerCount} لاعب (
                              {roomSearchResult.room.players.join('، ')}) — ستدخل معهم في نفس العالم!
                            </div>
                          </div>
                        ) : (
                          <div>
                            <span className="font-bold text-[#f5dc93]">
                              لا يوجد أحد في «{normalizeCityCodeRaw(worldCodeInput)}» حالياً:
                            </span>{' '}
                            ادخل الآن لفتحه، وأي صديق سيكتب نفس الكود سيجدك ويدخل معك مباشرة!
                          </div>
                        )}
                      </div>
                    )}

                    {/* Active Worlds Quick-Join List */}
                    {roomSearchResult && roomSearchResult.matches.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-bold text-[#9eb6cc]">عوالم مفتوحة حالياً (اضغط للدخول):</div>
                        <div className="flex max-h-20 flex-wrap gap-1.5 overflow-y-auto">
                          {roomSearchResult.matches.map((m) => (
                            <button
                              key={m.code}
                              type="button"
                              onClick={() => enterSharedWorldByCode(m.code)}
                              className="flex cursor-pointer items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-950/50 px-2 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-900/60"
                            >
                              <span>{m.code}</span>
                              <span className="text-[10px] opacity-80">
                                ({m.hostName || 'لاعب'} • {m.playerCount})
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => enterSharedWorldByCode(worldCodeInput)}
                        className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-cyan-400 py-2.5 font-extrabold text-[#06131a] hover:bg-cyan-300"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>
                          {roomSearchResult?.found && roomSearchResult.query === normalizeCityCodeRaw(worldCodeInput)
                            ? 'انضم لنفس العالم الآن'
                            : 'دخول / فتح العالم'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const target = normalizeCityCodeRaw(worldCodeInput) || roomCode;
                          copyInviteLink(target);
                        }}
                        className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#e8c46a]/50 bg-[#1c2336] py-2 font-bold text-[#f8e3a3] hover:bg-[#26314c]"
                      >
                        {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedLink ? 'تم النسخ!' : 'نسخ رابط الدعوة'}</span>
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    SFX.click();
                    setSharedRoomReady(false);
                    setMainMenuTab('main');
                  }}
                  className="w-full cursor-pointer rounded-lg border border-white/10 bg-white/5 py-2 text-xs text-[#c7bfa8]"
                >
                  رجوع للقائمة الرئيسية
                </button>
              </div>
            )}

            {/* Sub-menu: Saved Worlds (العوالم المحفوظة) */}
            {mainMenuTab === 'saved_worlds' && (
              <div className="space-y-3 text-xs">
                <div className="font-bold text-[#e8c46a]">العوالم المحفوظة وآخر نقطة ترسبن:</div>
                <div className="rounded-xl border border-white/10 bg-[#171c2a] p-3">
                  <div className="mb-1 font-bold text-white">
                    {config.displayName} {config.surname}
                  </div>
                  <div className="text-[11px] text-[#b9b09a]">
                    آخر مرحلة محفوظة: <span className="text-[#e8c46a] font-bold">{config.chapterStep || 'house'}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const step = config.chapterStep || 'house';
                    beginAdventure(config, step === 'complete' ? 'house' : step, session);
                  }}
                  className="w-full cursor-pointer rounded-xl bg-[#e8c46a] py-2.5 font-extrabold text-[#151109]"
                >
                  الترسبن ومتابعة اللعب من آخر مكان
                </button>
                <button
                  type="button"
                  onClick={() => setMainMenuTab('main')}
                  className="w-full cursor-pointer rounded-lg border border-white/10 bg-white/5 py-2 text-[#c7bfa8]"
                >
                  رجوع
                </button>
              </div>
            )}

            {/* Sub-menu: Settings (الإعدادات) - قابلة للتمرير بسهولة مع زر نزول مباشر */}
            {mainMenuTab === 'settings' && (
              <div className="space-y-2.5 text-xs text-[#d7cfba]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#e8c46a]">إعدادات اللعبة وتخصيص الشخصية:</span>
                  <button
                    type="button"
                    onClick={() => {
                      settingsScrollRef.current?.scrollBy({ top: 180, behavior: 'smooth' });
                    }}
                    className="flex cursor-pointer items-center gap-1 rounded-md border border-[#e8c46a]/40 bg-[#1b2234] px-2 py-1 text-[11px] font-bold text-[#f5dc93] hover:bg-[#252f47]"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                    <span>انزل للأسفل</span>
                  </button>
                </div>

                <div
                  ref={settingsScrollRef}
                  className="max-h-[48vh] space-y-3 overflow-y-auto pl-1.5 pr-0.5 [scrollbar-color:#e8c46a_#151822] [scrollbar-width:thin]"
                >
                  {/* زر تخصيص وتصميم الشخصية داخل الإعدادات */}
                  <div className="rounded-xl border border-[#e8c46a]/40 bg-[#1b2234] p-3 text-right">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="font-extrabold text-[#f5dc93]">تخصيص وتصميم الشخصية</span>
                      <User className="h-4 w-4 text-[#e8c46a]" />
                    </div>
                    <p className="mb-2 text-[11px] leading-relaxed text-[#b9b09a]">
                      تعديل هوية القروي الفقير: الاسم، النسب، العرق (إنسان، مستذئب، مصاص دماء، غول، إلف)، العمر (20-30)، وتغيير المظهر أو صناعة الوجه من صورتك.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        SFX.click();
                        setPhase('creator');
                      }}
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#e8c46a] py-2 text-xs font-extrabold text-[#151109] transition hover:bg-[#f2d27d]"
                    >
                      <User className="h-3.5 w-3.5" />
                      <span>تعديل واختيار الشخصية (القروي الفقير)</span>
                    </button>
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold">مستوى الصوت ({settingsVolume}%)</label>
                    <input
                      type="range"
                      min={0}
                      max={150}
                      value={settingsVolume}
                      onChange={(e) => {
                        AU.init();
                        setSettingsVolume(Number(e.target.value));
                      }}
                      className="w-full cursor-pointer accent-[#e8c46a]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">
                      حساسية كاميرا الماوس ({mouseSensitivity.toFixed(1)}x)
                    </label>
                    <input
                      type="range"
                      min={0.3}
                      max={2.5}
                      step={0.1}
                      value={mouseSensitivity}
                      onChange={(e) => setMouseSensitivity(Number(e.target.value))}
                      className="w-full cursor-pointer accent-[#e8c46a]"
                    />
                  </div>
                  <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#171c2a] px-3 py-2">
                    <span>تمكين المايك والدردشة الصوتية</span>
                    <input
                      type="checkbox"
                      checked={settingsMic}
                      onChange={(e) => {
                        SFX.click();
                        setSettingsMic(e.target.checked);
                      }}
                      className="accent-[#e8c46a]"
                    />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#171c2a] px-3 py-2">
                    <span>المزامنة عبر الإنترنت والأونلاين</span>
                    <input
                      type="checkbox"
                      checked={settingsOnline}
                      onChange={(e) => {
                        SFX.click();
                        setSettingsOnline(e.target.checked);
                      }}
                      className="accent-[#e8c46a]"
                    />
                  </label>
                  <div>
                    <div className="mb-1 font-semibold text-[#c7bfa8]">جهاز التحكم:</div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          SFX.click();
                          switchDeviceMode('pc');
                        }}
                        className={`flex-1 cursor-pointer rounded-lg border py-1.5 font-bold ${
                          deviceMode === 'pc' ? 'border-[#e8c46a] bg-[#e8c46a]/20 text-[#f8e3a3]' : 'border-white/10'
                        }`}
                      >
                        بيسي (PC)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          SFX.click();
                          switchDeviceMode('phone');
                        }}
                        className={`flex-1 cursor-pointer rounded-lg border py-1.5 font-bold ${
                          deviceMode === 'phone' ? 'border-[#e8c46a] bg-[#e8c46a]/20 text-[#f8e3a3]' : 'border-white/10'
                        }`}
                      >
                        هاتف (Phone)
                      </button>
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 font-semibold text-[#c7bfa8]">جودة الرسوميات:</div>
                    <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          SFX.click();
                          setQualityPreset('high');
                          engineRef.current?.setQualityPreset('high');
                        }}
                        className={`cursor-pointer rounded-lg border py-1.5 font-bold transition ${
                          qualityPreset === 'high' ? 'border-[#e8c46a] bg-[#e8c46a]/25 text-[#f8e3a3]' : 'border-white/10 bg-white/5'
                        }`}
                      >
                        فائقة
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          SFX.click();
                          setQualityPreset('balanced');
                          engineRef.current?.setQualityPreset('balanced');
                        }}
                        className={`cursor-pointer rounded-lg border py-1.5 font-bold transition ${
                          qualityPreset === 'balanced' ? 'border-[#e8c46a] bg-[#e8c46a]/25 text-[#f8e3a3]' : 'border-white/10 bg-white/5'
                        }`}
                      >
                        متوازنة
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          SFX.click();
                          setQualityPreset('compat');
                          engineRef.current?.setQualityPreset('compat');
                        }}
                        className={`cursor-pointer rounded-lg border py-1.5 font-bold transition ${
                          qualityPreset === 'compat' ? 'border-[#e8c46a] bg-[#e8c46a]/25 text-[#f8e3a3]' : 'border-white/10 bg-white/5'
                        }`}
                      >
                        خفيفة
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    SFX.click();
                    setMainMenuTab('main');
                  }}
                  className="w-full cursor-pointer rounded-lg border border-[#e8c46a]/30 bg-white/8 py-2 text-center font-bold text-[#f5dc93] hover:bg-white/12"
                >
                  حفظ والرجوع
                </button>
              </div>
            )}
          </div>

          {/* Right Side: Compact Character Card at bottom-right so 3D character stands unobstructed on the right */}
          <div
            dir="rtl"
            className="pointer-events-auto self-end w-[38%] min-w-[130px] max-w-[245px] rounded-xl border border-[#e8c46a]/35 bg-[#111520]/80 p-2.5 sm:p-3.5 shadow-xl backdrop-blur-md text-right"
          >
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
              <span className="rounded bg-[#e8c46a]/20 px-2 py-0.5 text-[10px] sm:text-[11px] font-extrabold text-[#f8e3a3]">
                قروي فقير
              </span>
              <span className="text-[10px] sm:text-xs font-bold text-[#e8c46a]">الشخصية</span>
            </div>
            <h3 className="font-display truncate text-xs sm:text-base font-bold text-[#f7f0df]">
              {config.displayName} {config.surname}
            </h3>
            <div className="mt-1 flex flex-wrap items-center justify-end gap-1.5 text-[10px] sm:text-xs text-[#b9b09a]">
              <span>العرق: <strong className="text-[#e8c46a]">{config.race}</strong></span>
              <span className="hidden sm:inline">•</span>
              <span>العمر: <strong className="text-[#e8c46a]">{config.age}</strong></span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 border-t border-white/10 pt-1.5 text-[10px] sm:text-[11px] text-[#9b937f]">
              <span className="truncate">
                المسار:{' '}
                <strong className="text-[#f5dc93]">
                  {CLASS_LIST.find((c) => c.id === config.classType)?.name || config.classType}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  SFX.click();
                  setMainMenuTab('settings');
                }}
                className="cursor-pointer font-bold text-[#e8c46a] hover:underline"
              >
                تعديل
              </button>
            </div>
            <p className="mt-1.5 hidden sm:block text-[10px] text-[#7a7261]">
              💡 اسحب لتدوير الشخصية 360°
            </p>
          </div>
        </div>
      )}

      {/* ================= PHASE 2: 3D CHARACTER CREATOR ================= */}
      {phase === 'creator' && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-start gap-3 overflow-y-auto p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Phone spacer so rotating 3D character is clearly visible above panels */}
          <div className="h-44 shrink-0 lg:hidden" />

          {/* Right Panel: Photo & Face Cropper */}
          <div className="pointer-events-auto mx-auto w-full max-w-sm rounded-2xl border border-[#e8c46a]/30 bg-[#10131c]/92 p-4 shadow-2xl lg:mx-0 lg:max-h-[92vh] lg:overflow-y-auto">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Camera className="h-4 w-4 text-[#e8c46a]" />
                <h2 className="font-display text-lg font-bold text-[#f6eedb]">
                  صناعة الوجه من صورتك
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPhase('menu')}
                className="cursor-pointer rounded-lg border border-white/10 px-2.5 py-1 text-xs text-[#c7bfa8] hover:bg-white/5"
              >
                رجوع
              </button>
            </div>

            <div className="mb-3 flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
              />
              <input
                ref={nativeCamInputRef}
                type="file"
                accept="image/*"
                capture="user"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#e8c46a] px-2.5 py-2 text-xs font-extrabold text-[#161209] hover:bg-[#f2d27d]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>رفع صورة</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  deviceMode === 'phone'
                    ? nativeCamInputRef.current?.click()
                    : cameraOpen
                      ? stopWebcam()
                      : openWebcam()
                }
                className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#e8c46a]/45 bg-[#1e2433] px-2.5 py-2 text-xs font-bold text-[#f4df9e] hover:bg-[#283044]"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>
                  {deviceMode === 'phone'
                    ? 'كاميرا الهاتف'
                    : cameraOpen
                      ? 'إغلاق الكاميرا'
                      : 'كاميرا مباشرة'}
                </span>
              </button>
              {photoSource && (
                <button
                  type="button"
                  onClick={clearPhoto}
                  className="cursor-pointer rounded-lg border border-white/15 bg-[#181b25] px-2.5 py-2 text-xs text-[#d1c9b4] hover:bg-white/10"
                >
                  بدون صورة
                </button>
              )}
            </div>

            {cameraError && (
              <div className="mb-2 space-y-1.5 rounded-lg bg-red-950/60 p-2 text-xs text-red-200">
                <p>{cameraError}</p>
                <button
                  type="button"
                  onClick={() => nativeCamInputRef.current?.click()}
                  className="cursor-pointer rounded bg-[#e8c46a] px-2.5 py-1 text-[11px] font-bold text-[#151109]"
                >
                  افتح كاميرا الجهاز البديلة
                </button>
              </div>
            )}

            {cameraOpen ? (
              <div className="mb-3 overflow-hidden rounded-xl border border-[#e8c46a]/40 bg-black">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  onLoadedMetadata={(e) => {
                    e.currentTarget.play().catch(() => {});
                  }}
                  className="h-48 w-full -scale-x-100 object-cover"
                />
                <button
                  type="button"
                  onClick={captureWebcamPhoto}
                  className="w-full cursor-pointer bg-[#e8c46a] py-2 text-xs font-extrabold text-[#151109] hover:bg-[#f2d27d]"
                >
                  التقاط الصورة الآن
                </button>
              </div>
            ) : (
              <div className="mb-3 flex flex-col items-center">
                <canvas
                  ref={cropCanvasRef}
                  width={220}
                  height={220}
                  onPointerDown={(e) => {
                    if (!photoSource) return;
                    setCropDragging(true);
                    cropLastRef.current = { x: e.clientX, y: e.clientY };
                  }}
                  onPointerMove={(e) => {
                    if (!cropDragging || !photoSource) return;
                    const dx = e.clientX - cropLastRef.current.x;
                    const dy = e.clientY - cropLastRef.current.y;
                    cropLastRef.current = { x: e.clientX, y: e.clientY };
                    const speed = Math.min(photoSource.width, photoSource.height) / (220 * crop.zoom);
                    setCrop((prev) => ({
                      ...prev,
                      cx: prev.cx - dx * speed,
                      cy: prev.cy - dy * speed,
                    }));
                  }}
                  onPointerUp={() => setCropDragging(false)}
                  onPointerLeave={() => setCropDragging(false)}
                  className="cursor-grab rounded-xl border border-white/15 bg-[#151822] active:cursor-grabbing"
                />
                {photoSource && (
                  <div className="mt-2 flex w-full items-center gap-2 text-xs text-[#c7bfa8]">
                    <span>تقريب</span>
                    <input
                      type="range"
                      min={0.8}
                      max={3.0}
                      step={0.05}
                      value={crop.zoom}
                      onChange={(e) => setCrop((p) => ({ ...p, zoom: Number(e.target.value) }))}
                      className="flex-1 accent-[#e8c46a]"
                    />
                  </div>
                )}
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#d6ceba]">
              <input
                type="checkbox"
                checked={config.shareFace}
                onChange={(e) => setConfig((p) => ({ ...p, shareFace: e.target.checked }))}
                className="accent-[#e8c46a]"
              />
              <span>إظهار صورة وجهي للاعبين في اللعب الجماعي</span>
            </label>
          </div>

          {/* Left Panel: Appearance & Start */}
          <div className="pointer-events-auto mx-auto mt-1 mb-4 w-full max-w-sm rounded-2xl border border-[#e8c46a]/30 bg-[#10131c]/92 p-4 shadow-2xl lg:mx-0 lg:my-0 lg:max-h-[92vh] lg:overflow-y-auto">
            <div className="mb-3 flex items-center gap-2">
              <User className="h-4 w-4 text-[#e8c46a]" />
              <h2 className="font-display text-lg font-bold text-[#f6eedb]">
                مظهر القروي ونقطة البداية
              </h2>
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-lg border border-[#e8c46a]/30 bg-[#e8c46a]/10 px-3 py-1.5 text-center font-bold text-[#f5dc93]">
                صفتك: قروي فقير يبحث عن الحقيقة والانتقام
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-bold text-[#d5ccb6]">الاسم</label>
                  <input
                    type="text"
                    maxLength={15}
                    value={config.displayName}
                    onChange={(e) => setConfig((p) => ({ ...p, displayName: e.target.value }))}
                    className="w-full rounded-lg border border-white/15 bg-[#0d1018] px-3 py-1.5 text-xs text-white outline-none focus:border-[#e8c46a]"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-[#d5ccb6]">النسب</label>
                  <input
                    type="text"
                    maxLength={15}
                    value={config.surname}
                    onChange={(e) => setConfig((p) => ({ ...p, surname: e.target.value }))}
                    className="w-full rounded-lg border border-white/15 bg-[#0d1018] px-3 py-1.5 text-xs text-white outline-none focus:border-[#e8c46a]"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-bold text-[#d5ccb6]">العرق (السلالة)</label>
                  <select
                    value={config.race}
                    onChange={(e) => setConfig((p) => ({ ...p, race: e.target.value as CharacterRace }))}
                    className="w-full rounded-lg border border-white/15 bg-[#0d1018] px-3 py-1.5 text-xs text-white outline-none focus:border-[#e8c46a]"
                  >
                    <option value="human">إنسان</option>
                    <option value="werewolf">مستذئب</option>
                    <option value="vampire">مصاص دماء</option>
                    <option value="gool">غول</option>
                    <option value="elf">إلف</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-[#d5ccb6]">العمر ({config.age} سنة)</label>
                  <input
                    type="range"
                    min={20}
                    max={30}
                    step={1}
                    value={config.age}
                    onChange={(e) => setConfig((p) => ({ ...p, age: Number(e.target.value) }))}
                    className="w-full accent-[#e8c46a]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-[#d5ccb6]">تصفيفة الشعر</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {HAIR_OPTIONS.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setConfig((p) => ({ ...p, hairStyle: h.id }))}
                      className={`cursor-pointer rounded-lg border py-1.5 font-bold transition ${
                        config.hairStyle === h.id
                          ? 'border-[#e8c46a] bg-[#e8c46a]/20 text-[#f8e3a3]'
                          : 'border-white/10 bg-[#171b27] text-[#b9b09a]'
                      }`}
                    >
                      {h.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col items-center gap-1 rounded-lg border border-white/10 bg-[#171b27] p-2">
                  <span className="text-[#c7bfa8]">الشعر</span>
                  <input
                    type="color"
                    value={config.hairColor}
                    onChange={(e) => setConfig((p) => ({ ...p, hairColor: e.target.value }))}
                    className="h-7 w-12 cursor-pointer rounded border-0 bg-transparent"
                  />
                </label>
                <label className="flex flex-col items-center gap-1 rounded-lg border border-white/10 bg-[#171b27] p-2">
                  <span className="text-[#c7bfa8]">البشرة</span>
                  <input
                    type="color"
                    value={config.skinColor}
                    onChange={(e) => setConfig((p) => ({ ...p, skinColor: e.target.value }))}
                    className="h-7 w-12 cursor-pointer rounded border-0 bg-transparent"
                  />
                </label>
                <label className="flex flex-col items-center gap-1 rounded-lg border border-white/10 bg-[#171b27] p-2">
                  <span className="text-[#c7bfa8]">القميص</span>
                  <input
                    type="color"
                    value={config.tunicColor}
                    onChange={(e) => setConfig((p) => ({ ...p, tunicColor: e.target.value }))}
                    className="h-7 w-12 cursor-pointer rounded border-0 bg-transparent"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#171b27] px-3 py-2">
                <span className="font-bold text-[#d5ccb6]">إضافة لحية</span>
                <input
                  type="checkbox"
                  checked={config.beard}
                  onChange={(e) => setConfig((p) => ({ ...p, beard: e.target.checked }))}
                  className="h-4 w-4 cursor-pointer accent-[#e8c46a]"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-[#d5ccb6]">ابدأ من مشهد:</label>
                <select
                  value={startStep}
                  onChange={(e) => setStartStep(e.target.value as ChapterStep)}
                  className="w-full rounded-lg border border-white/15 bg-[#0d1018] px-3 py-2 text-xs text-white outline-none focus:border-[#e8c46a]"
                >
                  {CHAPTER_LABELS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => beginAdventure(config, startStep, session)}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#e8c46a] py-3 text-sm font-extrabold text-[#161209] shadow-lg transition hover:bg-[#f5d57d]"
              >
                <Sparkles className="h-4 w-4" />
                <span>ادخل عالم <bdi dir="ltr">Throne of Vengeance: Vengeance</bdi></span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= PHASE 3: GAMEPLAY & CINEMATIC HUD ================= */}
      {phase === 'playing' && (
        <div className="pointer-events-none absolute inset-0 z-10">
          {/* HUD Customizer Banner */}
          {customizingHud && (
            <div className="pointer-events-auto absolute top-3 left-1/2 z-40 flex max-w-[95vw] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-2xl border border-[#e8c46a] bg-[#0e121e]/96 px-3.5 py-2 text-xs shadow-2xl">
              <div className="flex items-center gap-1.5">
                <Move className="h-4 w-4 text-[#e8c46a]" />
                <span className="font-extrabold text-[#f8e3a3]">
                  اسحب القوائم أو زواياها • المحدد:{' '}
                  <span className="text-cyan-300">{HUD_WIDGET_LABELS[selectedHudWidget]}</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* Height (تقصير / تطويل) */}
                <div className="flex items-center gap-1 rounded-xl border border-white/15 bg-black/40 px-2 py-1">
                  <span className="text-[11px] font-bold text-[#ded5be]">الطول</span>
                  <button
                    type="button"
                    onClick={() => adjustHudScale(selectedHudWidget, 0, -0.1)}
                    title="تقصير القائمة"
                    className="cursor-pointer rounded bg-white/10 p-1 text-white hover:bg-white/20"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="min-w-[34px] text-center font-mono text-[11px] font-bold text-cyan-200">
                    {Math.round((hudLayout[selectedHudWidget]?.scaleY ?? 1) * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustHudScale(selectedHudWidget, 0, 0.1)}
                    title="تطويل القائمة"
                    className="cursor-pointer rounded bg-white/10 p-1 text-white hover:bg-white/20"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>

                {/* Width (تصغير / توسيع العرض) */}
                <div className="flex items-center gap-1 rounded-xl border border-white/15 bg-black/40 px-2 py-1">
                  <span className="text-[11px] font-bold text-[#ded5be]">العرض</span>
                  <button
                    type="button"
                    onClick={() => adjustHudScale(selectedHudWidget, -0.1, 0)}
                    title="تضييق القائمة"
                    className="cursor-pointer rounded bg-white/10 p-1 text-white hover:bg-white/20"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="min-w-[34px] text-center font-mono text-[11px] font-bold text-amber-200">
                    {Math.round((hudLayout[selectedHudWidget]?.scaleX ?? 1) * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustHudScale(selectedHudWidget, 0.1, 0)}
                    title="توسيع القائمة"
                    className="cursor-pointer rounded bg-white/10 p-1 text-white hover:bg-white/20"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    SFX.click();
                    const next = {
                      ...hudLayout,
                      [selectedHudWidget]: { ...DEFAULT_HUD_WIDGET },
                    };
                    setHudLayout(next);
                    saveHudLayout(next);
                  }}
                  title="إعادة العنصر المحدد"
                  className="cursor-pointer rounded-lg border border-white/20 bg-white/8 px-2 py-1 text-[11px] font-bold text-[#ded5be] hover:bg-white/15"
                >
                  إعادة العنصر
                </button>

                <button
                  type="button"
                  onClick={() => {
                    SFX.click();
                    setHudLayout(DEFAULT_HUD_LAYOUT);
                    saveHudLayout(DEFAULT_HUD_LAYOUT);
                  }}
                  className="cursor-pointer rounded-lg border border-white/20 bg-white/8 px-2.5 py-1 text-[11px] font-bold text-[#ded5be] hover:bg-white/15"
                >
                  إعادة الكل
                </button>

                <button
                  type="button"
                  onClick={() => {
                    SFX.choice();
                    saveHudLayout(hudLayout);
                    setCustomizingHud(false);
                  }}
                  className="cursor-pointer rounded-lg bg-[#e8c46a] px-3 py-1 font-extrabold text-[#151109] hover:bg-[#f2d27d]"
                >
                  حفظ القوائم
                </button>
              </div>
            </div>
          )}

          {/* Top-Right Minimap & Room Controls (Draggable HUD Widget: 'minimap') */}
          <div
            onPointerDown={(e) => startHudDrag('minimap', e)}
            style={{
              transform: `translate(${hudLayout.minimap.dx}px, ${hudLayout.minimap.dy}px) scale(${hudLayout.minimap.scaleX}, ${hudLayout.minimap.scaleY})`,
              transformOrigin: 'top right',
            }}
            className={`pointer-events-auto absolute top-3 right-3 flex flex-col items-end gap-2 ${
              customizingHud
                ? `cursor-move rounded-2xl border-2 border-dashed p-1.5 ${
                    selectedHudWidget === 'minimap'
                      ? 'border-cyan-300 bg-cyan-400/10 shadow-[0_0_18px_rgba(34,211,238,0.3)]'
                      : 'border-[#e8c46a] bg-[#e8c46a]/10'
                  }`
                : ''
            }`}
          >
            {renderHudResizeHandles('minimap', -1, 1)}
            {customizingHud && (
              <span className="rounded bg-[#e8c46a] px-1.5 py-0.5 text-[10px] font-extrabold text-black">
                {HUD_WIDGET_LABELS.minimap}
              </span>
            )}
            <div className="flex items-center gap-1.5">
              <div className={`flex items-center gap-1.5 rounded-xl border border-[#e8c46a]/30 bg-[#0d1017]/88 px-2.5 py-1.5 text-[11px] shadow ${customizingHud ? 'pointer-events-none select-none' : ''}`}>
                <Users className="h-3.5 w-3.5 text-[#e8c46a]" />
                <span className="font-bold text-[#f3e5b8]">{hud.roomLabel}</span>
                {playMode !== 'solo' && (
                  <span className="text-[#b9b09a]">
                    • {hud.onlineCount} {wsConnected ? 'متصل' : '...'}
                  </span>
                )}
              </div>

              {hud.canSkipCutscene && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.skipCurrentCutscene()}
                  className="flex cursor-pointer items-center gap-1 rounded-xl border border-[#e8c46a]/40 bg-[#151a26]/92 px-2.5 py-1.5 text-[11px] font-bold text-[#f3d98a] hover:bg-[#212838]"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  <span>تخطي</span>
                </button>
              )}

              {playMode !== 'solo' && (
                <button
                  type="button"
                  onClick={() => copyInviteLink()}
                  title="نسخ رابط الغرفة لصديقك"
                  className="flex cursor-pointer items-center gap-1 rounded-xl border border-[#e8c46a]/45 bg-[#121723]/92 px-2 py-1.5 text-[11px] font-bold text-[#f8e3a3] shadow hover:bg-[#1c2436]"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5 text-[#e8c46a]" />}
                  <span className="hidden sm:inline">{copiedLink ? 'تم النسخ!' : 'رابط لصديقي'}</span>
                </button>
              )}

              <PWAInstallButton compact />

              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  SFX.click();
                  setCustomizingHud((v) => {
                    if (v) saveHudLayout(hudLayout);
                    return !v;
                  });
                }}
                title="تحريك وتقصير وتطويل القوائم"
                className={`flex cursor-pointer items-center gap-1 rounded-xl border px-2 py-1.5 text-xs font-bold transition ${
                  customizingHud
                    ? 'border-cyan-300 bg-cyan-400/25 text-cyan-200 shadow-lg'
                    : 'border-[#e8c46a]/40 bg-[#0d1017]/88 text-[#f8e3a3] hover:bg-[#191f2d]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{customizingHud ? 'حفظ القوائم' : 'القوائم'}</span>
              </button>

              <button
                type="button"
                onClick={() => setTouchControls((v) => !v)}
                title="أزرار التحكم باللمس للهاتف"
                className={`cursor-pointer rounded-xl border p-1.5 transition ${
                  touchControls
                    ? 'border-[#e8c46a] bg-[#e8c46a]/20 text-[#f5df9c]'
                    : 'border-white/15 bg-[#0d1017]/88 text-[#e8e0cc] hover:bg-[#191f2d]'
                }`}
              >
                <Gamepad2 className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={toggleMute}
                title={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
                className="cursor-pointer rounded-xl border border-white/15 bg-[#0d1017]/88 p-1.5 text-[#e8e0cc] hover:bg-[#191f2d]"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={togglePause}
                title="إعدادات ووقف اللعبة"
                className="flex cursor-pointer items-center gap-1 rounded-xl border border-[#e8c46a]/45 bg-[#141824]/92 px-2.5 py-1.5 text-xs font-bold text-[#f8e3a3] hover:bg-[#1d2335]"
              >
                {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">إيقاف</span>
              </button>
            </div>

            {/* Live Tactical 2D Minimap */}
            <div className={`flex flex-col items-center rounded-2xl border border-[#e8c46a]/40 bg-[#0b0f19]/88 p-2 shadow-2xl backdrop-blur-sm ${customizingHud ? 'pointer-events-none select-none' : ''}`}>
              <div className="mb-1 flex w-full items-center justify-between gap-2 text-[10px] font-bold text-[#e8c46a]">
                <span className="flex items-center gap-1">
                  <MapIcon className="h-3 w-3" />
                  <span>الخريطة</span>
                </span>
                <span className="text-[#9eb6cc]">
                  {hud.inCity ? `روبوتات: ${hud.botCount}` : hud.sceneId}
                </span>
              </div>
              <canvas
                ref={minimapCanvasRef}
                width={124}
                height={124}
                className="rounded-full"
              />
              {hud.inCity && (
                <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5 text-[9px] text-[#c7bfa8]">
                  <span className="flex items-center gap-0.5">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400 ring-1 ring-white" />
                    الملك
                  </span>
                  <span className="flex items-center gap-0.5">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-rose-600" />
                    غوول
                  </span>
                  <span className="flex items-center gap-0.5">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-red-500" />
                    غوبلين
                  </span>
                  <span className="flex items-center gap-0.5">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-sky-400" />
                    روبوت
                  </span>
                  <span className="flex items-center gap-0.5">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-blue-400" />
                    حرس
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Top-Left Vitals (HP / MP / XP / Gold / Resources / Quests) */}
          <div className="pointer-events-none absolute top-3 left-3 flex max-w-[275px] flex-col gap-2">
            {/* Vitals Card (Draggable HUD Widget: 'vitals') */}
            <div
              onPointerDown={(e) => startHudDrag('vitals', e)}
              style={{
                transform: `translate(${hudLayout.vitals.dx}px, ${hudLayout.vitals.dy}px) scale(${hudLayout.vitals.scaleX}, ${hudLayout.vitals.scaleY})`,
                transformOrigin: 'top left',
              }}
              className={`pointer-events-auto relative rounded-2xl border bg-[#0c1018]/90 p-2.5 shadow-xl backdrop-blur-sm ${
                customizingHud
                  ? `cursor-move border-2 border-dashed ${
                      selectedHudWidget === 'vitals'
                        ? 'border-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.3)]'
                        : 'border-[#e8c46a]'
                    }`
                  : 'border-[#e8c46a]/35'
              }`}
            >
              {renderHudResizeHandles('vitals', 1, 1)}
              {customizingHud && (
                <span className="mb-1 inline-block rounded bg-[#e8c46a] px-1.5 py-0.5 text-[10px] font-extrabold text-black">
                  {HUD_WIDGET_LABELS.vitals}
                </span>
              )}
              <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-md bg-[#e8c46a] px-1.5 py-0.5 text-[10px] font-extrabold text-[#151109]">
                    Lv {hud.level}
                  </span>
                  <span className="font-extrabold text-[#f7e7b4]">
                    {CLASS_LIST.find((c) => c.id === hud.classType)?.name || config.displayName}
                  </span>
                </div>
                <span className="flex items-center gap-1 font-extrabold text-amber-300">
                  <Coins className="h-3.5 w-3.5" />
                  <span>{hud.goldCoins}</span>
                </span>
              </div>

              {/* Health Bar */}
              <div className="mb-1.5">
                <div className="mb-0.5 flex justify-between text-[10px] font-bold text-rose-200">
                  <span className="flex items-center gap-1">
                    <Heart className="h-3 w-3 text-rose-400" />
                    <span>الصحة</span>
                  </span>
                  <span>
                    {Math.round(hud.hp)} / {hud.maxHp}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-black/70">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-rose-500 to-red-600 transition-all duration-150"
                    style={{ width: `${Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100))}%` }}
                  />
                </div>
              </div>

              {/* Mana / Stamina Bar */}
              <div className="mb-1.5">
                <div className="mb-0.5 flex justify-between text-[10px] font-bold text-sky-200">
                  <span className="flex items-center gap-1">
                    <Zap className="h-3 w-3 text-sky-400" />
                    <span>الطاقة والمانا</span>
                  </span>
                  <span>
                    {Math.round(hud.mp)} / {hud.maxMp}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/70">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-cyan-400 to-blue-600 transition-all duration-150"
                    style={{ width: `${Math.max(0, Math.min(100, (hud.mp / Math.max(1, hud.maxMp)) * 100))}%` }}
                  />
                </div>
              </div>

              {/* XP Bar */}
              <div>
                <div className="mb-0.5 flex justify-between text-[9px] font-semibold text-[#d9cba2]">
                  <span>الخبرة (XP)</span>
                  <span>
                    {Math.round(hud.xp)} / {hud.xpMax}
                  </span>
                </div>
                <div className="h-1 w-full overflow-hidden rounded-full bg-black/70">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-amber-300 to-yellow-500 transition-all duration-200"
                    style={{ width: `${Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpMax)) * 100))}%` }}
                  />
                </div>
              </div>

              {(hud.inCity || hud.sceneId === 'guild') && (
                <>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-white/10 pt-1.5 text-[10px] text-[#d5ccb6]">
                    <span className="font-bold text-emerald-300">عاصمة اللاعبين: {hud.cityIntegrity}%</span>
                    <span>الموجة {hud.goblinWave}</span>
                    <span className="text-red-300">أعداء: {hud.goblinsAlive}</span>
                  </div>

                  {/* Collected Class Resources Strip */}
                  <div className="mt-1.5 border-t border-white/10 pt-1.5">
                    <div className="mb-1 flex items-center justify-between text-[10px]">
                      <span className="flex items-center gap-1 font-bold text-[#e8c46a]">
                        <Package className="h-3 w-3" />
                        <span>موارد المسلك</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          engineRef.current?.setChatFocused(true);
                          setShowQuestBoard(true);
                        }}
                        className="flex cursor-pointer items-center gap-1 rounded bg-[#e8c46a]/20 px-1.5 py-0.5 text-[10px] font-extrabold text-[#f8e3a3] hover:bg-[#e8c46a]/35"
                      >
                        <ClipboardList className="h-3 w-3" />
                        <span>المهمات ({hud.quests.filter((q) => q.completed && !q.claimed).length || hud.quests.length})</span>
                      </button>
                    </div>
                    {hud.resources.length === 0 ? (
                      <div className="text-[9px] text-[#9b937f]">
                        اهزم الغول أو الوحوش لجمع موارد مسلكك.
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {hud.resources.slice(0, 4).map((r) => (
                          <span
                            key={r.id}
                            className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                              r.rarity === 'rare'
                                ? 'border-purple-400/50 bg-purple-950/60 text-purple-200'
                                : 'border-[#e8c46a]/35 bg-[#161c2b] text-[#f3e3b0]'
                            }`}
                          >
                            {r.name} ×{r.count}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Objective Card (Draggable HUD Widget: 'objective') */}
            {(hud.objectiveTitle || customizingHud) && (
              <div
                onPointerDown={(e) => startHudDrag('objective', e)}
                style={{
                  transform: `translate(${hudLayout.objective.dx}px, ${hudLayout.objective.dy}px) scale(${hudLayout.objective.scaleX}, ${hudLayout.objective.scaleY})`,
                  transformOrigin: 'top left',
                }}
                className={`pointer-events-auto relative rounded-xl border bg-[#0d1017]/88 px-3 py-2 shadow-lg ${
                  customizingHud
                    ? `cursor-move border-2 border-dashed ${
                        selectedHudWidget === 'objective'
                          ? 'border-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.3)]'
                          : 'border-[#e8c46a]'
                      }`
                    : 'border-[#e8c46a]/30'
                }`}
              >
                {renderHudResizeHandles('objective', 1, 1)}
                {customizingHud && (
                  <span className="mb-1 inline-block rounded bg-[#e8c46a] px-1.5 py-0.5 text-[10px] font-extrabold text-black">
                    {HUD_WIDGET_LABELS.objective}
                  </span>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#e8c46a]">
                    {hud.objectiveTitle || 'المهمة الحالية'}
                  </span>
                  {hud.distanceText && (
                    <span className="rounded bg-[#e8c46a]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#f8e3a3]">
                      {hud.distanceText}
                    </span>
                  )}
                </div>
                {hud.objectiveText && (
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[#d7cfba]">{hud.objectiveText}</p>
                )}
              </div>
            )}
          </div>

          {/* Heavy Backpack Load Bar (Cave) */}
          {hud.heavyLoad !== null && (
            <div className="absolute top-24 left-1/2 w-64 -translate-x-1/2 rounded-xl border border-red-500/40 bg-[#140e12]/90 px-3.5 py-2 text-center shadow-lg">
              <div className="mb-1 flex justify-between text-[11px] font-bold text-red-200">
                <span>ثقل الحمولة على ظهرك</span>
                <span>{hud.heavyLoad}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-black/60">
                <div
                  className="h-full bg-gradient-to-l from-red-500 to-amber-500"
                  style={{ width: `${hud.heavyLoad}%` }}
                />
              </div>
            </div>
          )}

          {/* Scene Toast Banner */}
          {hud.toastTitle && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 rounded-xl border border-[#e8c46a]/45 bg-[#0e111a]/92 px-6 py-2.5 text-center shadow-2xl">
              <h3 className="font-display text-xl font-bold text-[#e8c46a]">{hud.toastTitle}</h3>
              <p className="text-xs text-[#ded5be]">{hud.toastSub}</p>
            </div>
          )}

          {/* Interactive Mouse/Touch Drawing Overlay (Mage Sky Lightning / Warlock Shadow Wall & Weapon) */}
          {hud.drawMode !== 'none' && (
            <div className="pointer-events-auto absolute inset-0 z-25 bg-black/25 backdrop-blur-[1px]">
              <div className="pointer-events-none absolute top-16 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-[#e8c46a] bg-[#0e1322]/95 px-4 py-2 text-xs shadow-2xl">
                <Pencil className="h-4 w-4 text-cyan-300" />
                <span className="font-bold text-[#f8e3a3]">
                  {hud.drawMode === 'mage_lightning'
                    ? 'ارسم مسار الصواعق في الهواء بالماوس أو الإصبع ثم ارفع يدك!'
                    : 'ارسم خطاً طويلاً لصنع جدار ظل، أو ضربة قصيرة لاستدعاء سلاح ظل!'}
                </span>
                <button
                  type="button"
                  onClick={() => engineRef.current?.setDrawMode('none')}
                  className="pointer-events-auto cursor-pointer rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/20"
                >
                  إلغاء
                </button>
              </div>
              <canvas
                ref={drawCanvasRef}
                width={typeof window !== 'undefined' ? window.innerWidth : 1280}
                height={typeof window !== 'undefined' ? window.innerHeight : 720}
                onPointerDown={(e) => {
                  const c = drawCanvasRef.current;
                  if (!c) return;
                  const rect = c.getBoundingClientRect();
                  const x = e.clientX - rect.left;
                  const y = e.clientY - rect.top;
                  drawingActiveRef.current = true;
                  drawPointsRef.current = [{ nx: x / rect.width, ny: y / rect.height, x, y }];
                  const ctx = c.getContext('2d');
                  if (ctx) {
                    ctx.clearRect(0, 0, c.width, c.height);
                  }
                }}
                onPointerMove={(e) => {
                  if (!drawingActiveRef.current) return;
                  const c = drawCanvasRef.current;
                  if (!c) return;
                  const rect = c.getBoundingClientRect();
                  const x = e.clientX - rect.left;
                  const y = e.clientY - rect.top;
                  const pts = drawPointsRef.current;
                  pts.push({ nx: x / rect.width, ny: y / rect.height, x, y });
                  const ctx = c.getContext('2d');
                  if (ctx && pts.length > 1) {
                    ctx.strokeStyle = hud.drawMode === 'mage_lightning' ? '#38bdf8' : '#34d399';
                    ctx.shadowColor = hud.drawMode === 'mage_lightning' ? '#7dd3fc' : '#10b981';
                    ctx.shadowBlur = 12;
                    ctx.lineWidth = 4.5;
                    ctx.lineCap = 'round';
                    ctx.lineJoin = 'round';
                    ctx.beginPath();
                    ctx.moveTo(pts[pts.length - 2].x, pts[pts.length - 2].y);
                    ctx.lineTo(x, y);
                    ctx.stroke();
                  }
                }}
                onPointerUp={() => {
                  if (!drawingActiveRef.current) return;
                  drawingActiveRef.current = false;
                  const pts = drawPointsRef.current.map(({ nx, ny }) => ({ nx, ny }));
                  drawPointsRef.current = [];
                  engineRef.current?.submitDrawnStroke(pts);
                }}
                className="h-full w-full touch-none cursor-crosshair"
              />
            </div>
          )}

          {/* Cart Half-Open Eyes Eavesdropping Button */}
          {hud.peekPrompt && (
            <div className="pointer-events-auto absolute bottom-32 left-1/2 -translate-x-1/2 text-center">
              <button
                type="button"
                onPointerDown={() => engineRef.current?.setPeekHolding(true)}
                onPointerUp={() => engineRef.current?.setPeekHolding(false)}
                onPointerLeave={() => engineRef.current?.setPeekHolding(false)}
                className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#e8c46a] bg-[#161a26]/95 px-5 py-2.5 text-sm font-extrabold text-[#f7e2a0] shadow-xl active:scale-95"
              >
                <Eye className="h-4 w-4" />
                <span>اضغط مطوّلاً لفتح عينك قليلاً [مسافة]</span>
              </button>
              <div className="mx-auto mt-1.5 h-1.5 w-44 overflow-hidden rounded-full bg-black/70">
                <div
                  className="h-full bg-[#e8c46a]"
                  style={{ width: `${Math.round(hud.peekProgress * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* [F] Interaction Prompt */}
          {hud.promptText && (
            <div className="pointer-events-auto absolute bottom-28 left-1/2 -translate-x-1/2">
              <button
                type="button"
                onClick={() => engineRef.current?.triggerInteraction()}
                className="cursor-pointer rounded-xl border border-[#e8c46a] bg-[#141824]/95 px-5 py-2.5 text-sm font-extrabold text-[#f8e3a3] shadow-xl transition hover:bg-[#1e2436]"
              >
                [F] {hud.promptText}
              </button>
            </div>
          )}

          {/* Cinematic Subtitles */}
          {subtitle.visible && (
            <div
              onClick={() => engineRef.current?.advanceSubtitle()}
              className="pointer-events-auto absolute bottom-14 left-1/2 w-[92%] max-w-2xl -translate-x-1/2 cursor-pointer rounded-xl border border-[#e8c46a]/35 bg-[#0c0e16]/94 px-5 py-3 text-center shadow-2xl"
            >
              <div className="mb-1 text-xs font-extrabold text-[#e8c46a]">{subtitle.speaker}</div>
              <p className="text-sm font-semibold leading-relaxed text-[#f7f2e6] sm:text-base">
                {subtitle.text}
              </p>
              {subtitle.hint && (
                <div className="mt-1 text-[11px] text-[#9b937f]">{subtitle.hint}</div>
              )}
            </div>
          )}

          {/* Class Abilities & Spellbook Action Bar (Draggable HUD Widget: 'actions') */}
          {!hud.inCutscene && (hud.inCity || customizingHud) && (
            <div
              onPointerDown={(e) => startHudDrag('actions', e)}
              style={{
                transform: `translate(${hudLayout.actions.dx}px, ${hudLayout.actions.dy}px) scale(${hudLayout.actions.scaleX}, ${hudLayout.actions.scaleY})`,
                transformOrigin: 'bottom center',
              }}
              className={`pointer-events-auto absolute bottom-4 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5 ${
                customizingHud
                  ? `cursor-move rounded-2xl border-2 border-dashed p-2 ${
                      selectedHudWidget === 'actions'
                        ? 'border-cyan-300 bg-cyan-400/10 shadow-[0_0_18px_rgba(34,211,238,0.3)]'
                        : 'border-[#e8c46a] bg-[#e8c46a]/10'
                    }`
                  : ''
              }`}
            >
              {renderHudResizeHandles('actions', 1, -1)}
              {customizingHud && (
                <span className="rounded bg-[#e8c46a] px-1.5 py-0.5 text-[10px] font-extrabold text-black">
                  {HUD_WIDGET_LABELS.actions}
                </span>
              )}
              <div className={`flex flex-col items-center gap-1.5 ${customizingHud ? 'pointer-events-none select-none' : ''}`}>

              {/* Mage 7-Element Spellbook Bar */}
              {hud.classType === 'mage' && (
                <div className="flex flex-wrap items-center justify-center gap-1 rounded-xl border border-sky-400/35 bg-[#0c1220]/90 px-2 py-1.5 text-[10px] shadow-xl">
                  {MAGE_ELEMENTS.map((el) => {
                    const active = hud.mageElement === el.id;
                    return (
                      <button
                        key={el.id}
                        type="button"
                        onClick={() => engineRef.current?.setMageElement(el.id)}
                        className={`flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-bold transition ${
                          active
                            ? 'border-white bg-white/15 text-white shadow'
                            : 'border-white/10 bg-black/35 text-[#b9b09a] hover:bg-white/10'
                        }`}
                        style={active ? { borderColor: el.color } : undefined}
                      >
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: el.color }} />
                        <span>{el.label}</span>
                        <span className="text-[9px] opacity-80">({hud.mageElementXp[el.id] || 0})</span>
                      </button>
                    );
                  })}
                  {hud.mageChanneling && (
                    <span className="rounded bg-amber-500/25 px-2 py-0.5 font-extrabold text-amber-200">
                      تحضير التعويذة...
                    </span>
                  )}
                </div>
              )}

              {/* Beast Tamer Wild Beast Tame Banner */}
              {hud.classType === 'beast_tamer' && hud.nearWildBeast && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.tameNearestBeast()}
                  className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-extrabold shadow-lg ${
                    hud.nearWildBeast.tameable
                      ? 'border-emerald-400 bg-emerald-950/90 text-emerald-200 hover:bg-emerald-900'
                      : 'border-amber-400/50 bg-[#1a140d]/90 text-amber-200'
                  }`}
                >
                  <span>
                    [T] {hud.nearWildBeast.name} ({hud.nearWildBeast.hpPct}%) —{' '}
                    {hud.nearWildBeast.tameable
                      ? `أعطِه ${hud.nearWildBeast.food} للترويض!`
                      : 'أضعفه دون 55% أولاً'}
                  </span>
                </button>
              )}

              {/* 3 Main Class Skill Buttons */}
              <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-[#e8c46a]/30 bg-[#0d111a]/90 p-1.5 text-[11px] shadow-2xl">
                {hud.classType === 'mage' && (
                  <>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.triggerClassSkill(1)}
                      className="flex cursor-pointer items-center gap-1 rounded-xl border border-sky-400/45 bg-[#122238] px-3 py-1.5 font-bold text-sky-200 hover:bg-[#19304f]"
                    >
                      <Zap className="h-3.5 w-3.5 text-sky-300" />
                      <span>[1] رسم صاعقة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.triggerClassSkill(2)}
                      className="flex cursor-pointer items-center gap-1 rounded-xl border border-teal-400/45 bg-[#10262b] px-3 py-1.5 font-bold text-teal-200 hover:bg-[#16363d]"
                    >
                      <Wind className="h-3.5 w-3.5 text-teal-300" />
                      <span>[2] طيران</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.triggerClassSkill(3)}
                      className="flex cursor-pointer items-center gap-1 rounded-xl border border-emerald-400/45 bg-[#11261b] px-3 py-1.5 font-bold text-emerald-200 hover:bg-[#183827]"
                    >
                      <Heart className="h-3.5 w-3.5 text-emerald-300" />
                      <span>[3] شفاء</span>
                    </button>
                  </>
                )}

                {hud.classType === 'warlock' && (
                  <>
                    <span className="rounded-lg bg-emerald-950/80 px-2 py-1 font-extrabold text-emerald-300">
                      أرواح: {hud.warlockSouls}
                    </span>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.triggerClassSkill(1)}
                      className="flex cursor-pointer items-center gap-1 rounded-xl border border-emerald-400/45 bg-[#11241c] px-3 py-1.5 font-bold text-emerald-200 hover:bg-[#18362a]"
                    >
                      <Skull className="h-3.5 w-3.5 text-emerald-300" />
                      <span>[1] استدعاء روح</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.triggerClassSkill(2)}
                      className={`flex cursor-pointer items-center gap-1 rounded-xl border px-3 py-1.5 font-bold ${
                        hud.warlockShieldActive
                          ? 'border-emerald-300 bg-emerald-600/35 text-white'
                          : 'border-emerald-400/45 bg-[#11241c] text-emerald-200 hover:bg-[#18362a]'
                      }`}
                    >
                      <Shield className="h-3.5 w-3.5 text-emerald-300" />
                      <span>[2] درع الظل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.triggerClassSkill(3)}
                      className="flex cursor-pointer items-center gap-1 rounded-xl border border-cyan-400/45 bg-[#112028] px-3 py-1.5 font-bold text-cyan-200 hover:bg-[#182e3a]"
                    >
                      <Pencil className="h-3.5 w-3.5 text-cyan-300" />
                      <span>[3] رسم جدار/سلاح ظل</span>
                    </button>
                  </>
                )}

                {hud.classType === 'beast_tamer' && (
                  <>
                    <span className="rounded-lg bg-teal-950/80 px-2 py-1 font-extrabold text-teal-200">
                      رفاق: {hud.tamedBeastCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.triggerClassSkill(1)}
                      className="flex cursor-pointer items-center gap-1 rounded-xl border border-teal-400/45 bg-[#102624] px-3 py-1.5 font-bold text-teal-200 hover:bg-[#183835]"
                    >
                      <Wind className="h-3.5 w-3.5 text-teal-300" />
                      <span>
                        {hud.tamerWhistleEta !== null
                          ? `[1] قادم (${hud.tamerWhistleEta.toFixed(1)}ث)`
                          : '[1] صفارة الاستدعاء'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.triggerClassSkill(2)}
                      className={`flex cursor-pointer items-center gap-1 rounded-xl border px-3 py-1.5 font-bold ${
                        hud.tamerPossessing
                          ? 'border-amber-300 bg-amber-600/35 text-white'
                          : 'border-amber-400/45 bg-[#241c10] text-amber-200 hover:bg-[#332717]'
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                      <span>{hud.tamerPossessing ? '[2] عودة لجسدك' : '[2] انتقال الجسد'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.triggerClassSkill(3)}
                      className="flex cursor-pointer items-center gap-1 rounded-xl border border-emerald-400/45 bg-[#11261b] px-3 py-1.5 font-bold text-emerald-200 hover:bg-[#183827]"
                    >
                      <Heart className="h-3.5 w-3.5 text-emerald-300" />
                      <span>[3] شفاء كبير</span>
                    </button>
                  </>
                )}

                {hud.classType === 'archer' && (
                  <>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.toggleClimb()}
                      className={`flex cursor-pointer items-center gap-1 rounded-xl border px-3 py-1.5 font-bold ${
                        hud.archerClimbing
                          ? 'border-emerald-300 bg-emerald-600/35 text-white'
                          : 'border-emerald-400/45 bg-[#10241b] text-emerald-200 hover:bg-[#173628]'
                      }`}
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>{hud.archerClimbing ? '[C] النزول من التسلق' : '[C] تسلق المرتفعات (+35%)'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.performAttack()}
                      className="flex cursor-pointer items-center gap-1 rounded-xl border border-[#e8c46a]/45 bg-[#1b202e] px-3 py-1.5 font-bold text-[#f8e3a3] hover:bg-[#252c40]"
                    >
                      <Swords className="h-3.5 w-3.5" />
                      <span>[E] سهم / سيف</span>
                    </button>
                  </>
                )}

                {(hud.classType === 'swordsman' ||
                  hud.classType === 'warrior' ||
                  hud.classType === 'single_blade') && (
                  <>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.triggerClassSkill(1)}
                      className="flex cursor-pointer items-center gap-1 rounded-xl border border-amber-400/45 bg-[#241911] px-3 py-1.5 font-bold text-amber-200 hover:bg-[#332318]"
                    >
                      <Flame className="h-3.5 w-3.5 text-amber-300" />
                      <span>
                        {hud.classType === 'warrior'
                          ? '[1] زلزال المطرقة'
                          : hud.classType === 'single_blade'
                            ? '[1] اندفاع الكاتانا'
                            : '[1] دوامة السيفين'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.performAttack()}
                      className="flex cursor-pointer items-center gap-1 rounded-xl border border-red-400/45 bg-[#291317] px-3 py-1.5 font-bold text-rose-200 hover:bg-[#3b1b21]"
                    >
                      <Swords className="h-3.5 w-3.5" />
                      <span>[E] ضربة قتالية</span>
                    </button>
                  </>
                )}
              </div>
              </div>
            </div>
          )}

          {/* Controls Hint (Bottom Right - PC) - Draggable HUD Widget: 'joystick' */}
          {!hud.inCutscene && !touchControls && (
            <div
              onPointerDown={(e) => startHudDrag('joystick', e)}
              style={{
                transform: `translate(${hudLayout.joystick.dx}px, ${hudLayout.joystick.dy}px) scale(${hudLayout.joystick.scaleX}, ${hudLayout.joystick.scaleY})`,
                transformOrigin: 'bottom right',
              }}
              className={`pointer-events-auto absolute right-3 bottom-3 hidden items-center gap-2 sm:flex ${
                customizingHud
                  ? `cursor-move rounded-2xl border-2 border-dashed p-1.5 ${
                      selectedHudWidget === 'joystick'
                        ? 'border-cyan-300 bg-cyan-400/10 shadow-[0_0_18px_rgba(34,211,238,0.3)]'
                        : 'border-[#e8c46a] bg-[#e8c46a]/10'
                    }`
                  : ''
              }`}
            >
              {renderHudResizeHandles('joystick', -1, -1)}
              <div className={`flex items-center gap-2 ${customizingHud ? 'pointer-events-none select-none' : ''}`}>
                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerJump()}
                  className="flex cursor-pointer items-center gap-1 rounded-xl border border-sky-400/55 bg-[#101c2c]/92 px-3 py-2 text-xs font-extrabold text-sky-200 shadow-lg transition hover:bg-[#182c45] active:scale-95"
                >
                  <ArrowUp className="h-4 w-4 text-sky-300" />
                  <span>قفز [Space]</span>
                </button>
                {hud.inCity && (
                  <button
                    type="button"
                    onClick={() => engineRef.current?.performAttack()}
                    className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-red-400/50 bg-[#2a1216]/92 px-3.5 py-2 text-xs font-extrabold text-[#ffd3c9] shadow-lg transition hover:bg-[#3b181e] active:scale-95"
                  >
                    <Swords className="h-4 w-4 text-amber-300" />
                    <span>ضرب [E]</span>
                  </button>
                )}
                <div className="rounded-xl border border-white/10 bg-[#0d1017]/82 px-3 py-2 text-[11px] text-[#b9b09a]">
                  حركة: <span className="font-bold text-[#e8c46a]">WASD</span> • قفز:{' '}
                  <span className="font-bold text-[#e8c46a]">Space</span> • كاميرا:{' '}
                  <span className="font-bold text-[#e8c46a]">الماوس</span> • قتال:{' '}
                  <span className="font-bold text-[#e8c46a]">E / 1-3</span> • تفاعل:{' '}
                  <span className="font-bold text-[#e8c46a]">F</span>
                </div>
              </div>
            </div>
          )}

          {/* Mobile Virtual Touch Joystick, Jump, Sprint & Sword Attack (Bottom Right) - Draggable HUD Widget: 'joystick' */}
          {!hud.inCutscene && touchControls && (
            <div
              onPointerDown={(e) => startHudDrag('joystick', e)}
              style={{
                transform: `translate(${hudLayout.joystick.dx}px, ${hudLayout.joystick.dy}px) scale(${hudLayout.joystick.scaleX}, ${hudLayout.joystick.scaleY})`,
                transformOrigin: 'bottom right',
              }}
              className={`pointer-events-auto absolute right-4 bottom-4 flex items-end gap-2.5 select-none ${
                customizingHud
                  ? `cursor-move rounded-2xl border-2 border-dashed p-2 ${
                      selectedHudWidget === 'joystick'
                        ? 'border-cyan-300 bg-cyan-400/10 shadow-[0_0_18px_rgba(34,211,238,0.3)]'
                        : 'border-[#e8c46a] bg-[#e8c46a]/10'
                    }`
                  : ''
              }`}
            >
              {renderHudResizeHandles('joystick', -1, -1)}
              <div
                onPointerDown={(e) => {
                  if (customizingHud) return;
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  joyActiveRef.current = true;
                  updateJoystick(e.clientX, e.clientY, e.currentTarget);
                }}
                onPointerMove={(e) => {
                  if (customizingHud || !joyActiveRef.current) return;
                  e.stopPropagation();
                  updateJoystick(e.clientX, e.clientY, e.currentTarget);
                }}
                onPointerUp={(e) => {
                  if (customizingHud) return;
                  e.stopPropagation();
                  resetJoystick();
                }}
                onPointerCancel={() => resetJoystick()}
                onTouchStart={(e) => {
                  if (customizingHud || 'PointerEvent' in window || !e.touches[0]) return;
                  e.stopPropagation();
                  joyActiveRef.current = true;
                  updateJoystick(e.touches[0].clientX, e.touches[0].clientY, e.currentTarget);
                }}
                onTouchMove={(e) => {
                  if (customizingHud || 'PointerEvent' in window || !e.touches[0] || !joyActiveRef.current) return;
                  e.stopPropagation();
                  updateJoystick(e.touches[0].clientX, e.touches[0].clientY, e.currentTarget);
                }}
                onTouchEnd={() => {
                  if ('PointerEvent' in window) return;
                  resetJoystick();
                }}
                className="relative flex h-28 w-28 touch-none items-center justify-center rounded-full border-2 border-[#e8c46a]/45 bg-[#0d1018]/75 shadow-xl"
              >
                <div
                  className="h-11 w-11 rounded-full border border-[#f5d57d] bg-[#e8c46a]/80 shadow"
                  style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
                />
              </div>
              <div className="mb-1 flex flex-col items-center gap-2">
                {hud.inCity && (
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      if (customizingHud) return;
                      e.stopPropagation();
                      engineRef.current?.performAttack();
                    }}
                    onTouchStart={(e) => {
                      if (customizingHud || 'PointerEvent' in window) return;
                      e.stopPropagation();
                      engineRef.current?.performAttack();
                    }}
                    className="flex h-14 w-14 touch-none flex-col items-center justify-center rounded-full border-2 border-amber-300/75 bg-[#5a171c]/90 text-[11px] font-extrabold text-[#ffebd1] shadow-xl active:scale-90"
                  >
                    <Swords className="h-4 w-4 text-amber-300" />
                    <span>هجوم</span>
                  </button>
                )}
                <button
                  type="button"
                  onPointerDown={(e) => {
                    if (customizingHud) return;
                    e.stopPropagation();
                    engineRef.current?.triggerJump();
                  }}
                  onTouchStart={(e) => {
                    if (customizingHud || 'PointerEvent' in window) return;
                    e.stopPropagation();
                    engineRef.current?.triggerJump();
                  }}
                  className="flex h-12 w-12 touch-none flex-col items-center justify-center rounded-full border-2 border-sky-400/75 bg-[#0e2238]/92 text-[10px] font-extrabold text-sky-200 shadow-xl active:scale-90"
                >
                  <ArrowUp className="h-4 w-4 text-sky-300" />
                  <span>قفز</span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    if (customizingHud) return;
                    e.stopPropagation();
                    engineRef.current?.setVirtualSprint(true);
                  }}
                  onPointerUp={(e) => {
                    if (customizingHud) return;
                    e.stopPropagation();
                    engineRef.current?.setVirtualSprint(false);
                  }}
                  onPointerLeave={() => engineRef.current?.setVirtualSprint(false)}
                  onTouchStart={(e) => {
                    if (customizingHud || 'PointerEvent' in window) return;
                    e.stopPropagation();
                    engineRef.current?.setVirtualSprint(true);
                  }}
                  onTouchEnd={() => {
                    if ('PointerEvent' in window) return;
                    engineRef.current?.setVirtualSprint(false);
                  }}
                  className="touch-none rounded-full border border-[#e8c46a]/50 bg-[#141926]/85 px-3.5 py-2.5 text-xs font-extrabold text-[#f5df9c] active:scale-95"
                >
                  جري
                </button>
              </div>
            </div>
          )}

          {/* Multiplayer Chat & Quick Emotes (Bottom Left) - Draggable HUD Widget: 'chat' */}
          <div
            onPointerDown={(e) => startHudDrag('chat', e)}
            style={{
              transform: `translate(${hudLayout.chat.dx}px, ${hudLayout.chat.dy}px) scale(${hudLayout.chat.scaleX}, ${hudLayout.chat.scaleY})`,
              transformOrigin: 'bottom left',
            }}
            className={`pointer-events-auto absolute bottom-3 left-3 w-72 ${
              customizingHud
                ? `cursor-move rounded-2xl border-2 border-dashed p-1.5 ${
                    selectedHudWidget === 'chat'
                      ? 'border-cyan-300 bg-cyan-400/10 shadow-[0_0_18px_rgba(34,211,238,0.3)]'
                      : 'border-[#e8c46a] bg-[#e8c46a]/10'
                  }`
                : ''
            }`}
          >
            {renderHudResizeHandles('chat', 1, -1)}
            {customizingHud && (
              <span className="mb-1 inline-block rounded bg-[#e8c46a] px-1.5 py-0.5 text-[10px] font-extrabold text-black">
                {HUD_WIDGET_LABELS.chat}
              </span>
            )}
            <div className={customizingHud ? 'pointer-events-none select-none' : ''}>
            {!chatOpen && !customizingHud ? (
              <button
                type="button"
                onClick={() => setChatOpen(true)}
                className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#e8c46a]/30 bg-[#0d1017]/90 px-3 py-2 text-xs font-bold text-[#e8c46a]"
              >
                <MessageSquare className="h-4 w-4" />
                <span>الدردشة ({chatList.length})</span>
              </button>
            ) : (
              <div className="rounded-xl border border-white/12 bg-[#0d1017]/88 p-2.5 shadow-xl">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-[#e8c46a]">
                  <span className="flex items-center gap-1">
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>دردشة اللاعبين</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => sendEmote('wave')}
                      className="cursor-pointer rounded bg-white/8 px-1.5 py-0.5 text-[10px] text-[#e6dec8] hover:bg-white/15"
                    >
                      تحية
                    </button>
                    <button
                      type="button"
                      onClick={() => sendEmote('cheer')}
                      className="cursor-pointer rounded bg-white/8 px-1.5 py-0.5 text-[10px] text-[#e6dec8] hover:bg-white/15"
                    >
                      هتاف
                    </button>
                    <button
                      type="button"
                      onClick={() => setChatOpen(false)}
                      className="cursor-pointer rounded p-0.5 text-[#9b937f] hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mb-2 max-h-24 space-y-1 overflow-y-auto text-[11px]">
                  {chatList.length === 0 ? (
                    <p className="text-[#857e6d]">رحّب باللاعبين في المدينة أو النقابة...</p>
                  ) : (
                    chatList.map((m, idx) => (
                      <div key={m.ts + '-' + idx} className="leading-snug text-[#e7dfc9]">
                        <span className="font-bold text-[#e8c46a]">{m.name}: </span>
                        <span>{m.text}</span>
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={sendChat} className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={75}
                    value={chatText}
                    onFocus={() => engineRef.current?.setChatFocused(true)}
                    onBlur={() => engineRef.current?.setChatFocused(false)}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder="اكتب رسالة..."
                    className="flex-1 rounded-lg border border-white/12 bg-[#161a26] px-2.5 py-1 text-xs text-white outline-none focus:border-[#e8c46a]"
                  />
                  <button
                    type="submit"
                    className="cursor-pointer rounded-lg bg-[#e8c46a] px-2.5 py-1 text-[#151109] hover:bg-[#f2d27d]"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            )}
            </div>
          </div>

          {/* Teleporter Gate Modal */}
          {portalOpen && (
            <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
              <div className="w-full max-w-md rounded-2xl border border-cyan-400/45 bg-[#0e1320]/96 p-5 shadow-2xl">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-5 w-5 text-cyan-300" />
                    <h2 className="font-display text-xl font-bold text-[#f6eedb]">
                      بوابة الانتقال بين المدن
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={closePortalModal}
                    className="cursor-pointer rounded-lg border border-white/10 p-1.5 text-[#c7bfa8] hover:bg-white/10"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <p className="mb-4 text-xs leading-relaxed text-[#b9c5d8]">
                  اصنع كود مدينتك الخاصة ليدخل أصدقاؤك ويدافعوا معك ضد الغوبلين، أو أدخل كود مدينة صديقك للانتقال إليه فوراً.
                </p>

                {portalNotice && (
                  <div className="mb-3 rounded-lg border border-amber-400/40 bg-amber-950/50 px-3 py-2 text-xs font-semibold text-amber-200">
                    {portalNotice}
                  </div>
                )}

                {/* Section 1: Create / Customize Own City Code */}
                <div className="mb-4 rounded-xl border border-[#e8c46a]/30 bg-[#141a2b] p-3.5">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-extrabold text-[#e8c46a]">اصنع كود مدينتك (عربي أو إنجليزي)</span>
                    <span dir="auto" className="font-bold text-cyan-300">
                      {myCityCode}
                    </span>
                  </div>
                  <div className="mb-2 flex gap-2">
                    <input
                      type="text"
                      dir="auto"
                      maxLength={24}
                      value={portalOwnInput}
                      onChange={(e) => setPortalOwnInput(e.target.value)}
                      placeholder="مثال: City-9999 أو غعهخح"
                      className="flex-1 rounded-lg border border-white/15 bg-[#0b0f19] px-3 py-2 text-center text-sm font-bold text-[#f8e3a3] outline-none focus:border-[#e8c46a]"
                    />
                    <button
                      type="button"
                      onClick={() => setPortalOwnInput(generateRandomCityCode())}
                      title="توليد كود عشوائي"
                      className="cursor-pointer rounded-lg border border-white/15 bg-[#1b2236] px-2.5 text-[#e8c46a] hover:bg-[#242d47]"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => teleportViaPortal(portalOwnInput, true)}
                      className="cursor-pointer rounded-lg bg-[#e8c46a] py-2 font-extrabold text-[#161209] hover:bg-[#f5d57d]"
                    >
                      تفعيل كود مدينتي
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const target = normalizeCityCode(portalOwnInput) || myCityCode;
                        try {
                          await navigator.clipboard.writeText(getInviteUrl(target));
                          setCopiedLink(true);
                          window.setTimeout(() => setCopiedLink(false), 2400);
                        } catch {
                          setCopiedLink(false);
                        }
                      }}
                      className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-[#e8c46a]/40 bg-[#1a2236] py-2 font-bold text-[#f4df9e] hover:bg-[#242f49]"
                    >
                      {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedLink ? 'تم النسخ!' : 'نسخ رابط الدعوة'}</span>
                    </button>
                  </div>
                </div>

                {/* Section 2: Search & Join Friend's City Code */}
                <div className="rounded-xl border border-cyan-400/35 bg-[#11192a] p-3.5">
                  <label className="mb-2 block text-xs font-extrabold text-cyan-300">
                    ابحث بكود صديقك للانضمام لنفس العالم (عربي أو إنجليزي)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      dir="auto"
                      maxLength={24}
                      value={portalFriendInput}
                      onChange={(e) => setPortalFriendInput(e.target.value)}
                      placeholder="مثال: City-9999 أو غعهخح"
                      className="flex-1 rounded-lg border border-cyan-400/25 bg-[#090e18] px-3 py-2 text-center text-sm font-bold text-white outline-none focus:border-cyan-300"
                    />
                    <button
                      type="button"
                      onClick={() => teleportViaPortal(portalFriendInput, false)}
                      className="cursor-pointer rounded-lg bg-cyan-400 px-4 py-2 text-xs font-extrabold text-[#06131a] hover:bg-cyan-300"
                    >
                      انتقال الآن
                    </button>
                  </div>

                  {normalizeCityCodeRaw(portalFriendInput).length >= 2 && (
                    <div className="mt-2 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-[11px]">
                      {roomSearchLoading ? (
                        <span className="text-[#9eb6cc]">جاري البحث عن العالم...</span>
                      ) : roomSearchResult?.found && roomSearchResult.room ? (
                        <span className="font-bold text-emerald-300">
                          تم العثور على «{roomSearchResult.room.code}» — موجود فيه: {roomSearchResult.room.players.join('، ')}
                        </span>
                      ) : (
                        <span className="text-amber-200">
                          لم يُفتح «{normalizeCityCodeRaw(portalFriendInput)}» بعد — اضغط انتقال الآن لفتحه.
                        </span>
                      )}
                    </div>
                  )}

                  {playMode === 'multiplayer_room' && (
                    <button
                      type="button"
                      onClick={() => teleportViaPortal(myCityCode, true)}
                      className="mt-2.5 w-full cursor-pointer rounded-lg border border-white/15 bg-[#161f33] py-2 text-xs font-bold text-[#e6dec8] hover:bg-[#1f2b45]"
                    >
                      العودة إلى عاصمة اللاعبين ({myCityCode})
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Guild Quest Board Modal (سبورة المهمات) */}
          {showQuestBoard && (
            <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/80 p-4">
              <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#e8c46a]/55 bg-[#101522]/98 p-5 shadow-2xl">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ScrollText className="h-5 w-5 text-[#e8c46a]" />
                    <h2 className="font-display text-xl font-bold text-[#f8e3a3]">
                      سبورة المهمات — عاصمة اللاعبين
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuestBoard(false);
                      engineRef.current?.setChatFocused(false);
                    }}
                    className="cursor-pointer rounded-lg border border-white/15 p-1.5 text-[#c7bfa8] hover:bg-white/10"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {(() => {
                  const guide = engineRef.current?.getClassResourceGuide();
                  if (!guide) return null;
                  return (
                    <div className="mb-3 rounded-xl border border-cyan-400/35 bg-[#101d2d] p-3 text-xs">
                      <div className="mb-1 font-extrabold text-cyan-200">
                        موارد مسلكك ({guide.classLabel}) من الغيلان والوحوش:
                      </div>
                      <p className="text-[#c5d4e6]">{guide.tip}</p>
                    </div>
                  );
                })()}

                <div className="space-y-2.5">
                  {hud.quests.map((q) => {
                    const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.target)) * 100));
                    return (
                      <div
                        key={q.id}
                        className="rounded-xl border border-white/12 bg-[#161c2d] p-3 text-xs"
                      >
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="font-extrabold text-[#f7e7b4]">{q.title}</span>
                          <span className="rounded bg-black/45 px-2 py-0.5 font-mono text-[11px] font-bold text-[#e8c46a]">
                            {q.progress} / {q.target}
                          </span>
                        </div>
                        <p className="mb-2 text-[11px] text-[#c7bfa8]">{q.desc}</p>
                        <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-black/60">
                          <div
                            className={`h-full transition-all ${
                              q.completed ? 'bg-emerald-400' : 'bg-[#e8c46a]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold text-[#d5ccb6]">
                            <span className="text-amber-300">+{q.rewardGold} ذهبة</span>
                            <span className="text-sky-300">+{q.rewardXp} خبرة</span>
                            <span className="text-purple-300">
                              +{q.rewardResourceCount} {q.rewardResourceName}
                            </span>
                          </div>
                          {q.claimed ? (
                            <span className="rounded-lg border border-emerald-400/40 bg-emerald-950/60 px-2.5 py-1 text-[11px] font-extrabold text-emerald-300">
                              تم الاستلام ✓
                            </span>
                          ) : q.completed ? (
                            <button
                              type="button"
                              onClick={() => engineRef.current?.claimQuestReward(q.id)}
                              className="cursor-pointer rounded-lg bg-[#e8c46a] px-3 py-1 text-[11px] font-extrabold text-[#161209] hover:bg-[#f5d57d]"
                            >
                              استلام المكافأة
                            </button>
                          ) : (
                            <span className="text-[10px] text-[#8f8876]">قيد الإنجاز</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#e8c46a]/30 bg-[#171c28] px-3 py-2 text-[11px] text-[#d5ccb6]">
                  <span className="flex items-center gap-1.5">
                    <BedDouble className="h-4 w-4 text-[#e8c46a]" />
                    <span>اصعد الدرج داخل النقابة للنوم في الطابق العلوي واستعادة صحتك كاملة!</span>
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Guild Receptionist Interactive Q&A Modal (تتسول مولات النقابة) */}
          {showGuildReceptionist && (
            <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/80 p-4">
              <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#e8c46a]/55 bg-[#111624]/98 p-5 shadow-2xl">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <HelpCircle className="h-5 w-5 text-[#e8c46a]" />
                    <h2 className="font-display text-xl font-bold text-[#f8e3a3]">
                      مولات النقابة (سلمى)
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowGuildReceptionist(false);
                      engineRef.current?.setChatFocused(false);
                    }}
                    className="cursor-pointer rounded-lg border border-white/15 p-1.5 text-[#c7bfa8] hover:bg-white/10"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <p className="mb-3 text-xs text-[#c7bfa8]">
                  أهلاً بك في نقابة <strong className="text-[#f5dc93]">عاصمة اللاعبين</strong>! اختر أي سؤال تريد معرفته:
                </p>

                <div className="mb-3 flex flex-wrap gap-1.5 text-[11px]">
                  {[
                    ['resources', 'موارد الغول والوحوش'],
                    ['quests', 'المهمات والسبورة'],
                    ['sleep', 'النوم فوق النقابة'],
                    ['king', 'الملك وحرس الأبواب'],
                    ['bots', 'روبوتات اللاعبين'],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        SFX.click();
                        setReceptionistTopic(id as 'resources' | 'quests' | 'sleep' | 'king' | 'bots');
                      }}
                      className={`cursor-pointer rounded-lg border px-2.5 py-1.5 font-bold transition ${
                        receptionistTopic === id
                          ? 'border-[#e8c46a] bg-[#e8c46a]/20 text-[#f8e3a3]'
                          : 'border-white/10 bg-[#171d2e] text-[#c7bfa8] hover:bg-[#1e263b]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="rounded-xl border border-[#e8c46a]/35 bg-[#151c2d] p-4 text-xs leading-relaxed text-[#ece4cf]">
                  {receptionistTopic === 'resources' && (() => {
                    const guide = engineRef.current?.getClassResourceGuide();
                    return (
                      <div className="space-y-2">
                        <div className="font-extrabold text-[#e8c46a]">
                          نظام الغنائم والموارد لمسلك ({guide?.classLabel || 'المغامر'}):
                        </div>
                        <p>{guide?.tip}</p>
                        <div className="rounded-lg bg-black/35 p-2.5 text-[11px] text-[#c5d4e6]">
                          <div>• كل غوول أو وحش خارج الأسوار يمنحك: <strong>{guide?.commonName}</strong></div>
                          <div>• الغيلان تسقط دائماً مورداً نادراً لمسلكك: <strong className="text-purple-300">{guide?.rareName}</strong></div>
                          <div>• حصيلتك الآن: غيلان ({hud.ghoulsSlain}) • وحوش ({hud.monstersSlain})</div>
                        </div>
                      </div>
                    );
                  })()}

                  {receptionistTopic === 'quests' && (
                    <div className="space-y-2.5">
                      <div className="font-extrabold text-[#e8c46a]">سبورة المهمات المفتوحة:</div>
                      <p>
                        تقدر تشوف جميع المهمات اليومية ومكافآتها في سبورة المهمات بجانب المدخل أو من هنا مباشرة:
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setShowGuildReceptionist(false);
                          setShowQuestBoard(true);
                        }}
                        className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#e8c46a] px-3.5 py-2 text-xs font-extrabold text-[#161209] hover:bg-[#f2d27d]"
                      >
                        <ScrollText className="h-4 w-4" />
                        <span>افتح سبورة المهمات الآن</span>
                      </button>
                    </div>
                  )}

                  {receptionistTopic === 'sleep' && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 font-extrabold text-[#e8c46a]">
                        <BedDouble className="h-4 w-4" />
                        <span>أسرّة الراحة في الطابق العلوي:</span>
                      </div>
                      <p>
                        اطلع الدرج الموجود داخل النقابة إلى الطابق الثاني! غادي تلقى أسرّة جاهزة، اقترب من أي سرير واضغط <strong>[F]</strong> باش تنعس وتسترجع 100% من صحتك وطاقتك السحرية.
                      </p>
                    </div>
                  )}

                  {receptionistTopic === 'king' && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 font-extrabold text-[#e8c46a]">
                        <Crown className="h-4 w-4" />
                        <span>الملك وحاشيته وجنود البوابات:</span>
                      </div>
                      <p>
                        توسعت المدينة لتصبح <strong>عاصمة اللاعبين</strong>! ستجد <strong>الملك المعظم</strong> بتاجه الذهبي وحاشيته (الوزير، قائد الحرس، مستشار الخزانة، وأمينة المراسم) أمام المنصة الملكية شمال الساحة، وجنود الحراسة يقفون عند جميع المداخل والمخارج الأربع.
                      </p>
                    </div>
                  )}

                  {receptionistTopic === 'bots' && (
                    <div className="space-y-2">
                      <div className="font-extrabold text-[#e8c46a]">شخصيات اللاعبين المسجلين (الروبوتات):</div>
                      <p>
                        أي لاعب كيسجّل سميتو وشخصيتو فهاد اللعبة كيتحفظ بطله تلقائياً، وملي تكون بوحدك أو كتلعب فالمدينة، الروبوتات كيلعبو بشخصيات ذوك اللاعبين بأسمائهم وأسلحتهم وملامحهم الحقيقية! وملي يدخل صاحب الشخصية أونلاين كيتحول التحكم ليه مباشرة.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Pause Menu Overlay (وقف اللعبة / استئناف / إعدادات اللعبة / تخصيص الأزرار) */}
          {paused && (
            <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
              <div className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl border border-[#e8c46a]/35 bg-[#121622] p-5 text-center shadow-2xl">
                <h2 className="font-display mb-3 text-2xl font-bold text-[#e8c46a]">
                  {pauseTab === 'settings' ? 'إعدادات اللعبة' : 'توقّف مؤقت'}
                </h2>

                {pauseTab === 'menu' ? (
                  <>
                    {/* Always-available Friend Invite Link inside Pause Menu */}
                    <div className="mb-3 rounded-xl border border-cyan-400/35 bg-[#0e1624] p-2.5 text-right">
                      <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-cyan-200">
                        <span>رابط اللعب مع صديقك</span>
                        <button
                          type="button"
                          onClick={() => {
                            const fresh = generateRandomCityCode();
                            setMyCityCode(fresh);
                            setRoomCode(fresh);
                            setPlayMode('my_city');
                            SFX.click();
                          }}
                          className="cursor-pointer text-[10px] text-[#e8c46a] hover:underline"
                        >
                          توليد رابط جديد
                        </button>
                      </div>
                      <div
                        dir="ltr"
                        className="mb-2 select-all break-all rounded border border-white/10 bg-black/40 px-2 py-1 font-mono text-[10px] text-cyan-100"
                      >
                        {getInviteUrl()}
                      </div>
                      <button
                        type="button"
                        onClick={() => copyInviteLink()}
                        className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-cyan-400 py-1.5 text-xs font-extrabold text-[#06131a] hover:bg-cyan-300"
                      >
                        {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedLink ? 'تم نسخ الرابط!' : 'نسخ الرابط وإرساله لصديقي'}</span>
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={togglePause}
                        className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#e8c46a] py-2.5 text-sm font-extrabold text-[#161209] hover:bg-[#f2d27d]"
                      >
                        <Play className="h-4 w-4" />
                        <span>استئناف اللعب</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          SFX.click();
                          setPauseTab('settings');
                        }}
                        className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#e8c46a]/40 bg-[#1a2235] py-2.5 text-sm font-bold text-[#f8e3a3] hover:bg-[#232d45]"
                      >
                        <Settings className="h-4 w-4" />
                        <span>إعدادات اللعبة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          SFX.click();
                          setPaused(false);
                          engineRef.current?.setPaused(false);
                          setCustomizingHud(true);
                        }}
                        className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-cyan-400/40 bg-[#121e30] py-2.5 text-sm font-bold text-cyan-200 hover:bg-[#192b45]"
                      >
                        <Move className="h-4 w-4" />
                        <span>تخصيص أماكن الأزرار</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPaused(false);
                          engineRef.current?.setPaused(false);
                          engineRef.current?.enterCityFreeRoam();
                        }}
                        className="w-full cursor-pointer rounded-xl border border-white/15 bg-[#1a2030] py-2.5 text-sm font-bold text-[#f1e7cc]"
                      >
                        الدفاع عن عاصمة اللاعبين
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPaused(false);
                          engineRef.current?.setPaused(false);
                          setPhase('creator');
                          engineRef.current?.updateCreatorPreview(config, customFaceRef.current, 'creator');
                        }}
                        className="w-full cursor-pointer rounded-xl border border-white/15 bg-[#1a2030] py-2.5 text-sm font-bold text-[#f1e7cc]"
                      >
                        العودة لصناعة الشخصية
                      </button>
                      <button
                        type="button"
                        onClick={handleReturnToMainMenu}
                        className="w-full cursor-pointer rounded-xl border border-red-500/30 bg-red-950/40 py-2.5 text-sm font-bold text-red-200"
                      >
                        العودة للقائمة الرئيسية
                      </button>
                      <div className="pt-1">
                        <PWAInstallButton />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="space-y-3 text-right text-xs">
                    <div className="rounded-lg border border-white/10 bg-[#171c2a] px-3 py-2">
                      <label className="mb-1 block font-semibold text-[#d7cfba]">
                        مستوى الصوت ({settingsVolume}%)
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={150}
                        value={settingsVolume}
                        onChange={(e) => {
                          AU.init();
                          setSettingsVolume(Number(e.target.value));
                        }}
                        className="w-full cursor-pointer accent-[#e8c46a]"
                      />
                    </div>

                    <div className="rounded-lg border border-white/10 bg-[#171c2a] px-3 py-2">
                      <label className="mb-1 block font-semibold text-[#d7cfba]">
                        حساسية كاميرا الماوس ({mouseSensitivity.toFixed(1)}x)
                      </label>
                      <input
                        type="range"
                        min={0.3}
                        max={2.5}
                        step={0.1}
                        value={mouseSensitivity}
                        onChange={(e) => setMouseSensitivity(Number(e.target.value))}
                        className="w-full cursor-pointer accent-[#e8c46a]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => switchDeviceMode('pc')}
                        className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg border py-2 font-bold ${
                          deviceMode === 'pc'
                            ? 'border-[#e8c46a] bg-[#e8c46a]/20 text-[#f8e3a3]'
                            : 'border-white/10 bg-[#1a2030] text-[#b9b09a]'
                        }`}
                      >
                        <Monitor className="h-3.5 w-3.5" />
                        <span>وضع البيسي</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => switchDeviceMode('phone')}
                        className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg border py-2 font-bold ${
                          deviceMode === 'phone'
                            ? 'border-[#e8c46a] bg-[#e8c46a]/20 text-[#f8e3a3]'
                            : 'border-white/10 bg-[#1a2030] text-[#b9b09a]'
                        }`}
                      >
                        <Smartphone className="h-3.5 w-3.5" />
                        <span>وضع الهاتف</span>
                      </button>
                    </div>

                    <div>
                      <div className="mb-1 font-semibold text-[#c7bfa8]">جودة الرسوميات ({resolvedQualityLabel}):</div>
                      <div className="grid grid-cols-4 gap-1 text-[10px]">
                        {(
                          [
                            ['auto', 'تلقائي'],
                            ['high', 'AAA'],
                            ['balanced', 'متوازن'],
                            ['compat', 'خفيف'],
                          ] as [QualityPreset, string][]
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setQualityPreset(id)}
                            className={`cursor-pointer rounded-lg border py-1.5 font-bold ${
                              qualityPreset === id
                                ? 'border-[#e8c46a] bg-[#e8c46a]/20 text-[#f8e3a3]'
                                : 'border-white/10 bg-[#1a2030] text-[#b9b09a]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        SFX.click();
                        setPaused(false);
                        engineRef.current?.setPaused(false);
                        setCustomizingHud(true);
                      }}
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-cyan-400/40 bg-[#121e30] py-2.5 text-xs font-bold text-cyan-200 hover:bg-[#192b45]"
                    >
                      <Move className="h-4 w-4" />
                      <span>تخصيص أماكن الأزرار في الشاشة</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        SFX.click();
                        setPauseTab('menu');
                      }}
                      className="w-full cursor-pointer rounded-xl bg-[#e8c46a] py-2.5 text-sm font-extrabold text-[#161209]"
                    >
                      رجوع لقائمة التوقف
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= PHASE 4: CHAPTER 1 ENDING ================= */}
      {phase === 'ended' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#090407]/88 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-red-500/40 bg-[#140d11]/95 p-7 text-center shadow-2xl">
            <p className="mb-1 text-xs font-bold tracking-wider text-red-400">
              <bdi dir="ltr">Throne of Vengeance: Vengeance</bdi> — الفصل الأول
            </p>
            <h2 className="font-display mb-3 text-4xl font-bold text-[#f6e8c3]">
              نهاية الفصل الأول: الخيانة
            </h2>
            <p className="mb-6 text-sm leading-relaxed text-[#d7cbbe]">
              في أعماق الحفرة المظلمة، غدر السيّاف طارق والساحرة مورغانا بك وبمروّض الوحوش كريم الذي
              حاول إنقاذك حتى لحظته الأخيرة. لكن صرختك في العتمة ليست النهاية... بل بداية طريق
              الانتقام في الفصل القادم.
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setPhase('playing');
                  engineRef.current?.enterCityFreeRoam();
                }}
                className="cursor-pointer rounded-xl bg-[#e8c46a] py-3 text-sm font-extrabold text-[#161209] hover:bg-[#f2d27d]"
              >
                التجوال الحر بالمدينة (أونلاين)
              </button>
              <button
                type="button"
                onClick={() => beginAdventure(config, 'house', session)}
                className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#e8c46a]/45 bg-[#201922] py-3 text-sm font-bold text-[#f3dfb0] hover:bg-[#2c222f]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>إعادة الفصل الأول</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setPhase('creator');
                engineRef.current?.updateCreatorPreview(config, customFaceRef.current, 'creator');
              }}
              className="mt-3 w-full cursor-pointer rounded-xl border border-white/15 py-2 text-xs font-bold text-[#c7bfa8] hover:bg-white/5"
            >
              تعديل الشخصية أو اختيار مشهد محدد
            </button>
          </div>
        </div>
      )}

      {/* Cave Choices Modal */}
      {caveChoicesData && (
        <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#e8c46a]/40 bg-[#121622] p-6 text-center shadow-2xl">
            <h3 className="font-display mb-2 text-xl font-bold text-[#e8c46a]">أعماق الكهف: اختر ردّك</h3>
            <p className="mb-4 text-xs text-[#c7bfa8]">العجوز يحتسي الشاي وينتظرك بانتِظارٍ تام...</p>
            <div className="space-y-2.5">
              {caveChoicesData.options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    const cb = caveChoicesData.cb;
                    setCaveChoicesData(null);
                    cb(opt.id);
                  }}
                  className="w-full cursor-pointer rounded-xl border border-[#e8c46a]/40 bg-[#1d2333] px-4 py-3 text-sm font-bold text-[#f8e3a3] transition hover:bg-[#28314a]"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Class Selector Modal with Portraits, Logical Strengths & Weaknesses */}
      {classSelectorCb && (
        <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-black/88 p-3 sm:p-5">
          <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#e8c46a]/55 bg-[#111521] p-5 sm:p-6 text-right shadow-2xl">
            <div className="mb-4 text-center">
              <h3 className="font-display mb-1 text-2xl font-bold text-[#e8c46a]">
                اختر مسارك وقوتك في الانتقام
              </h3>
              <p className="text-xs text-[#c7bfa8]">
                تأمّل صور الشخصيات ومميزات ونقاط ضعف كل مسار قبل أن تختار مصيرك
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {CLASS_LIST.map((cls) => {
                const portrait = getClassPortraitUrl(cls.id);
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => {
                      SFX.choice();
                      const updatedCfg = { ...config, classType: cls.id };
                      setConfig(updatedCfg);
                      if (sessionRef.current) {
                        saveCharacterProfile(sessionRef.current, updatedCfg).catch(() => {});
                      }
                      registerHeroToRoster(updatedCfg, sessionRef.current?.uid).catch(() => {});
                      const cb = classSelectorCb;
                      setClassSelectorCb(null);
                      cb(cls.id);
                    }}
                    className="group flex cursor-pointer flex-col gap-2.5 rounded-xl border border-white/15 bg-[#181f30] p-3.5 text-right transition hover:border-[#e8c46a] hover:bg-[#202940]"
                  >
                    <div className="flex items-start gap-3">
                      <img
                        src={portrait}
                        alt={cls.name}
                        className="h-20 w-20 shrink-0 rounded-xl border-2 border-[#e8c46a]/65 object-cover shadow-lg transition group-hover:scale-105"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-extrabold text-[#f8e3a3]">{cls.name}</div>
                        <div className="mb-1 text-[11px] font-bold" style={{ color: cls.accent }}>
                          {cls.title}
                        </div>
                        <p className="text-[11px] leading-snug text-[#c5bda8]">{cls.desc}</p>
                        {/* Compact Stat Bars */}
                        <div className="mt-2 grid grid-cols-4 gap-1.5 text-[10px] text-[#b9b09a]">
                          <div>
                            <span>هجوم</span>
                            <div className="mt-0.5 h-1 rounded-full bg-black/50">
                              <div className="h-full rounded-full bg-amber-400" style={{ width: `${cls.stats.atk}%` }} />
                            </div>
                          </div>
                          <div>
                            <span>دفاع</span>
                            <div className="mt-0.5 h-1 rounded-full bg-black/50">
                              <div className="h-full rounded-full bg-sky-400" style={{ width: `${cls.stats.def}%` }} />
                            </div>
                          </div>
                          <div>
                            <span>سرعة</span>
                            <div className="mt-0.5 h-1 rounded-full bg-black/50">
                              <div className="h-full rounded-full bg-emerald-400" style={{ width: `${cls.stats.spd}%` }} />
                            </div>
                          </div>
                          <div>
                            <span>سحر</span>
                            <div className="mt-0.5 h-1 rounded-full bg-black/50">
                              <div className="h-full rounded-full bg-purple-400" style={{ width: `${cls.stats.mag}%` }} />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 border-t border-white/10 pt-2 text-[11px]">
                      <div className="rounded-lg bg-emerald-950/35 px-2.5 py-1.5">
                        <div className="mb-0.5 font-extrabold text-emerald-300">المميزات:</div>
                        <ul className="space-y-0.5 text-[#d1fae5]">
                          {cls.strengths.map((s, i) => (
                            <li key={i}>+ {s}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-lg bg-red-950/35 px-2.5 py-1.5">
                        <div className="mb-0.5 font-extrabold text-red-300">نقاط الضعف:</div>
                        <ul className="space-y-0.5 text-[#fee2e2]">
                          {cls.weaknesses.map((w, i) => (
                            <li key={i}>- {w}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <OfflineAndUpdateBanner />
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <GameRoot />
    </AppErrorBoundary>
  );
}
