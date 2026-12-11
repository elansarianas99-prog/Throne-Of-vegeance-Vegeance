export type CharacterRace = 'human' | 'werewolf' | 'vampire' | 'gool' | 'elf';
export type CharacterClassType =
  | 'mage'
  | 'swordsman'
  | 'archer'
  | 'warrior'
  | 'warlock'
  | 'single_blade'
  | 'beast_tamer';
export type MageElement = 'fire' | 'lightning' | 'ice' | 'water' | 'wind' | 'earth' | 'heal';
export type HairStyle = 'short' | 'long' | 'bald' | 'cap';
export type ChapterStep = 'house' | 'city' | 'guild' | 'cart' | 'cave' | 'complete';
export type AuthProviderKind = 'google' | 'local' | 'guest';
export type SceneId = 'stage' | 'house' | 'city' | 'guild' | 'road' | 'cave' | 'deep_cave';
export type QualityPreset = 'auto' | 'high' | 'balanced' | 'compat';
export type PlayMode = 'my_city' | 'multiplayer_room' | 'solo';

export interface CharacterConfig {
  displayName: string;
  surname: string;
  race: CharacterRace;
  age: number;
  classType: CharacterClassType;
  hairStyle: HairStyle;
  hairColor: string;
  skinColor: string;
  tunicColor: string;
  beard: boolean;
  shareFace: boolean;
  faceThumb?: string;
  chapterStep: ChapterStep;
}

export interface AuthSession {
  uid: string;
  provider: AuthProviderKind;
  username: string;
  token?: string;
  email?: string | null;
  profile: CharacterConfig | null;
}

export interface RoomPlayer {
  id: string;
  name: string;
  sceneId: string;
  x: number;
  y: number;
  z: number;
  face: number;
  spd: number;
  state: 'stand' | 'sit' | 'lie';
  appearance: {
    hairStyle: HairStyle;
    hairColor: string;
    skinColor: string;
    tunicColor: string;
    beard: boolean;
    faceThumb?: string;
  };
}

export interface ChatMessage {
  id: string;
  name: string;
  text: string;
  ts: number;
}

export interface NameTagItem {
  id: string;
  name: string;
  x: number;
  y: number;
  bubble?: string;
  isSelf?: boolean;
}

export interface SubtitleState {
  visible: boolean;
  speaker: string;
  text: string;
  hint?: string;
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'goblin' | 'ghoul' | 'bot' | 'friend' | 'beast' | 'tamed' | 'portal' | 'npc' | 'king' | 'guard';
}

export interface RegisteredHero {
  id: string;
  displayName: string;
  surname?: string;
  classType: CharacterClassType;
  hairStyle: HairStyle;
  hairColor: string;
  skinColor: string;
  tunicColor: string;
  beard: boolean;
  faceThumb?: string;
  updatedAt: number;
}

export interface QuestItem {
  id: string;
  title: string;
  desc: string;
  progress: number;
  target: number;
  rewardGold: number;
  rewardXp: number;
  rewardResourceName: string;
  rewardResourceCount: number;
  completed: boolean;
  claimed: boolean;
}

export interface ResourceItem {
  id: string;
  name: string;
  count: number;
  rarity: 'common' | 'rare';
}

export interface HudSnapshot {
  sceneId: SceneId;
  objectiveTitle: string;
  objectiveText: string;
  distanceText: string;
  promptText: string;
  heavyLoad: number | null;
  onlineCount: number;
  roomLabel: string;
  canSkipCutscene: boolean;
  peekPrompt: boolean;
  peekProgress: number;
  inCutscene: boolean;
  eyeOpenness: number; // 0 = closed, 1 = open
  eyeBlur: number; // px
  vignetteAlpha: number;
  letterbox: boolean;
  toastTitle: string;
  toastSub: string;
  inCity: boolean;
  cityIntegrity: number;
  goblinWave: number;
  goblinsAlive: number;
  goblinsSlain: number;
  ghoulsSlain: number;
  monstersSlain: number;
  goldCoins: number;

  // Player Combat & RPG Stats
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  level: number;
  xp: number;
  xpMax: number;
  classType: CharacterClassType;
  playerX: number;
  playerZ: number;
  playerFace: number;
  isGrounded: boolean;
  resources: ResourceItem[];
  quests: QuestItem[];

  // Class-specific live mechanics
  mageElement: MageElement;
  mageElementXp: Record<MageElement, number>;
  mageChanneling: boolean;
  archerClimbing: boolean;
  warlockSouls: number;
  warlockShieldActive: boolean;
  tamerWhistleEta: number | null;
  tamerPossessing: boolean;
  tamedBeastCount: number;
  nearWildBeast: {
    id: number;
    name: string;
    hpPct: number;
    tameable: boolean;
    food: 'لحم' | 'عشب';
  } | null;
  drawMode: 'none' | 'mage_lightning' | 'warlock_shadow';
  minimapEntities: MinimapEntity[];
  botCount: number;
}

export type HudWidgetId =
  | 'minimap'
  | 'vitals'
  | 'objective'
  | 'actions'
  | 'chat'
  | 'joystick';

export interface HudWidgetTransform {
  dx: number;
  dy: number;
  scaleX: number;
  scaleY: number;
}

export type HudLayoutOffsets = Record<HudWidgetId, HudWidgetTransform>;

