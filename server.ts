import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.join(__dirname, '.data');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json');
const HEROES_FILE = path.join(DATA_DIR, 'heroes.json');
const TOKEN_SECRET = process.env.AUTH_SECRET || crypto.createHash('sha256').update(__dirname + '-atlas-saga-secret').digest('hex');

interface RegisteredHeroRecord {
  id: string;
  displayName: string;
  surname?: string;
  classType: 'mage' | 'swordsman' | 'archer' | 'warrior' | 'warlock' | 'single_blade' | 'beast_tamer';
  hairStyle: 'short' | 'long' | 'bald' | 'cap';
  hairColor: string;
  skinColor: string;
  tunicColor: string;
  beard: boolean;
  faceThumb?: string;
  updatedAt: number;
}

interface SavedProfile {
  displayName: string;
  hairStyle: 'short' | 'long' | 'bald' | 'cap';
  hairColor: string;
  skinColor: string;
  tunicColor: string;
  beard: boolean;
  shareFace: boolean;
  faceThumb?: string;
  chapterStep: 'creator' | 'house' | 'city' | 'guild' | 'cart' | 'cave' | 'complete';
}

interface LocalAccount {
  id: string;
  username: string;
  usernameLower: string;
  salt: string;
  hash: string;
  createdAt: string;
  profile: SavedProfile | null;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadAccounts(): LocalAccount[] {
  ensureDataDir();
  if (!fs.existsSync(ACCOUNTS_FILE)) return [];
  try {
    const raw = fs.readFileSync(ACCOUNTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAccounts(list: LocalAccount[]) {
  ensureDataDir();
  fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(list, null, 2), 'utf8');
}

const VALID_CLASSES = ['mage', 'swordsman', 'archer', 'warrior', 'warlock', 'single_blade', 'beast_tamer'] as const;
const VALID_HAIRS = ['short', 'long', 'bald', 'cap'] as const;

const STARTER_HEROES: RegisteredHeroRecord[] = [
  {
    id: 'seed_hero_tariq',
    displayName: 'طارق الأطلسي',
    surname: 'سيف الفجر',
    classType: 'swordsman',
    hairStyle: 'short',
    hairColor: '#1f1610',
    skinColor: '#d9a679',
    tunicColor: '#29487a',
    beard: true,
    updatedAt: 1700000001000,
  },
  {
    id: 'seed_hero_layla',
    displayName: 'ليلى الشهباء',
    surname: 'ساحرة الرعد',
    classType: 'mage',
    hairStyle: 'long',
    hairColor: '#3a1a28',
    skinColor: '#e3b996',
    tunicColor: '#4c2b7a',
    beard: false,
    updatedAt: 1700000002000,
  },
  {
    id: 'seed_hero_youssef',
    displayName: 'يوسف الصياد',
    surname: 'عين الصقر',
    classType: 'archer',
    hairStyle: 'cap',
    hairColor: '#2a1a10',
    skinColor: '#c99668',
    tunicColor: '#2f5d3a',
    beard: false,
    updatedAt: 1700000003000,
  },
  {
    id: 'seed_hero_hamza',
    displayName: 'حمزة الجبار',
    surname: 'مطرقة الأطلس',
    classType: 'warrior',
    hairStyle: 'bald',
    hairColor: '#1a1a1a',
    skinColor: '#b9855a',
    tunicColor: '#7a2c24',
    beard: true,
    updatedAt: 1700000004000,
  },
  {
    id: 'seed_hero_salma',
    displayName: 'سلمى الشفق',
    surname: 'حارسة الظلال',
    classType: 'warlock',
    hairStyle: 'long',
    hairColor: '#1a1524',
    skinColor: '#e0b48d',
    tunicColor: '#301d4a',
    beard: false,
    updatedAt: 1700000005000,
  },
  {
    id: 'seed_hero_amin',
    displayName: 'أمين الذئب',
    surname: 'مروض الوحوش',
    classType: 'beast_tamer',
    hairStyle: 'short',
    hairColor: '#4a3220',
    skinColor: '#d4a072',
    tunicColor: '#5c4a2e',
    beard: true,
    updatedAt: 1700000006000,
  },
];

function sanitizeHero(raw: unknown): RegisteredHeroRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const hexOk = (v: unknown) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
  const displayName = typeof r.displayName === 'string' ? r.displayName.trim().slice(0, 20) : '';
  if (!displayName) return null;
  const rawId = typeof r.id === 'string' ? r.id.trim().replace(/[^\w.-]/g, '').slice(0, 64) : '';
  const id = rawId || 'hero_' + crypto.createHash('md5').update(displayName.toLowerCase()).digest('hex').slice(0, 12);
  const surname = typeof r.surname === 'string' ? r.surname.trim().slice(0, 24) : undefined;
  return {
    id,
    displayName,
    surname: surname || undefined,
    classType: VALID_CLASSES.includes(String(r.classType) as RegisteredHeroRecord['classType'])
      ? (r.classType as RegisteredHeroRecord['classType'])
      : 'swordsman',
    hairStyle: VALID_HAIRS.includes(String(r.hairStyle) as RegisteredHeroRecord['hairStyle'])
      ? (r.hairStyle as RegisteredHeroRecord['hairStyle'])
      : 'short',
    hairColor: hexOk(r.hairColor) ? String(r.hairColor) : '#2a1a10',
    skinColor: hexOk(r.skinColor) ? String(r.skinColor) : '#d9a679',
    tunicColor: hexOk(r.tunicColor) ? String(r.tunicColor) : '#7a6a4a',
    beard: Boolean(r.beard),
    faceThumb: typeof r.faceThumb === 'string' && r.faceThumb.length <= 8000 ? r.faceThumb : undefined,
    updatedAt: Number(r.updatedAt) || Date.now(),
  };
}

function loadHeroes(): RegisteredHeroRecord[] {
  ensureDataDir();
  if (!fs.existsSync(HEROES_FILE)) {
    fs.writeFileSync(HEROES_FILE, JSON.stringify(STARTER_HEROES, null, 2), 'utf8');
    return [...STARTER_HEROES];
  }
  try {
    const raw = fs.readFileSync(HEROES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return [...STARTER_HEROES];
    return parsed.map(sanitizeHero).filter((x): x is RegisteredHeroRecord => x !== null).slice(0, 40);
  } catch {
    return [...STARTER_HEROES];
  }
}

function saveHeroes(list: RegisteredHeroRecord[]) {
  ensureDataDir();
  fs.writeFileSync(HEROES_FILE, JSON.stringify(list.slice(0, 40), null, 2), 'utf8');
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function signToken(payload: { id: string; username: string }): string {
  const body = Buffer.from(JSON.stringify({ ...payload, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: string): { id: string; username: string } | null {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof parsed.id === 'string' && typeof parsed.username === 'string') {
      return { id: parsed.id, username: parsed.username };
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizeProfile(raw: unknown): SavedProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const validHair = ['short', 'long', 'bald', 'cap'];
  const validStep = ['creator', 'house', 'city', 'guild', 'cart', 'cave', 'complete'];
  const hexOk = (v: unknown) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
  const displayName = typeof p.displayName === 'string' ? p.displayName.trim().slice(0, 20) : '';
  if (!displayName) return null;
  return {
    displayName,
    hairStyle: validHair.includes(String(p.hairStyle)) ? (p.hairStyle as SavedProfile['hairStyle']) : 'short',
    hairColor: hexOk(p.hairColor) ? String(p.hairColor) : '#2a1a10',
    skinColor: hexOk(p.skinColor) ? String(p.skinColor) : '#d9a679',
    tunicColor: hexOk(p.tunicColor) ? String(p.tunicColor) : '#7a6a4a',
    beard: Boolean(p.beard),
    shareFace: p.shareFace !== false,
    faceThumb: typeof p.faceThumb === 'string' && p.faceThumb.length <= 8000 ? p.faceThumb : undefined,
    chapterStep: validStep.includes(String(p.chapterStep)) ? (p.chapterStep as SavedProfile['chapterStep']) : 'house',
  };
}

/* ============ Real-time Multiplayer Rooms ============ */
interface PlayerAppearance {
  hairStyle: 'short' | 'long' | 'bald' | 'cap';
  hairColor: string;
  skinColor: string;
  tunicColor: string;
  beard: boolean;
  faceThumb?: string;
}

interface RoomPlayer {
  id: string;
  name: string;
  sceneId: string;
  x: number;
  y: number;
  z: number;
  face: number;
  spd: number;
  state: 'stand' | 'sit' | 'lie';
  appearance: PlayerAppearance;
}

interface ClientConn {
  ws: WebSocket;
  playerId: string;
  roomId: string;
}

const rooms = new Map<string, Map<string, { player: RoomPlayer; ws: WebSocket }>>();
const connections = new Map<WebSocket, ClientConn>();

function sanitizeRoomIdRaw(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .toUpperCase()
    .slice(0, 24);
}

function sanitizeRoomId(raw: unknown): string {
  return sanitizeRoomIdRaw(raw) || 'ATLAS1';
}

function broadcastToRoom(roomId: string, msgObj: unknown, exceptId?: string) {
  const room = rooms.get(roomId);
  if (!room) return;
  const payload = JSON.stringify(msgObj);
  for (const [pid, entry] of room.entries()) {
    if (exceptId && pid === exceptId) continue;
    if (entry.ws.readyState === WebSocket.OPEN) {
      entry.ws.send(payload);
    }
  }
}

function removeFromRoom(ws: WebSocket) {
  const conn = connections.get(ws);
  if (!conn) return;
  connections.delete(ws);
  const room = rooms.get(conn.roomId);
  if (!room) return;
  room.delete(conn.playerId);
  broadcastToRoom(conn.roomId, { type: 'player:left', id: conn.playerId });
  if (room.size === 0) {
    rooms.delete(conn.roomId);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    let totalOnline = 0;
    for (const r of rooms.values()) totalOnline += r.size;
    res.json({ ok: true, online: totalOnline, rooms: rooms.size });
  });

  // Registered heroes roster for AI bots in عاصمة اللاعبين
  app.get('/api/heroes', (_req, res) => {
    const heroes = loadHeroes().sort((a, b) => b.updatedAt - a.updatedAt);
    res.json({ heroes });
  });

  app.post('/api/heroes', (req, res) => {
    const hero = sanitizeHero({ ...req.body, updatedAt: Date.now() });
    if (!hero) {
      res.status(400).json({ error: 'بيانات البطل غير صالحة' });
      return;
    }
    const heroes = loadHeroes();
    const nameKey = hero.displayName.toLowerCase();
    const existingIdx = heroes.findIndex((h) => h.id === hero.id || h.displayName.toLowerCase() === nameKey);
    if (existingIdx >= 0) {
      heroes[existingIdx] = hero;
    } else {
      heroes.unshift(hero);
    }
    const sorted = heroes.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 40);
    saveHeroes(sorted);
    res.json({ ok: true, hero, heroes: sorted });
  });

  // Search active online worlds by any custom Arabic/English/numeric code
  app.get('/api/rooms/search', (req, res) => {
    const query = sanitizeRoomIdRaw(req.query.code);
    const toRoomSummary = (code: string, roomMap: Map<string, { player: RoomPlayer; ws: WebSocket }>) => {
      const names = Array.from(roomMap.values()).map((e) => e.player.name);
      return {
        code,
        playerCount: roomMap.size,
        hostName: names[0] || null,
        players: names.slice(0, 5),
      };
    };

    const exactMap = query ? rooms.get(query) : undefined;
    const exact = exactMap && exactMap.size > 0 ? toRoomSummary(query, exactMap) : null;

    const matches: ReturnType<typeof toRoomSummary>[] = [];
    for (const [code, roomMap] of rooms.entries()) {
      if (roomMap.size === 0) continue;
      if (!query || code === query || code.includes(query)) {
        matches.push(toRoomSummary(code, roomMap));
      }
      if (matches.length >= 8) break;
    }

    res.json({
      query,
      found: !!exact,
      room: exact,
      matches,
    });
  });

  // Register non-Google account
  app.post('/api/auth/register', (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (username.length < 2 || username.length > 20) {
      res.status(400).json({ error: 'يجب أن يكون اسم المستخدم بين حرفين و20 حرفاً.' });
      return;
    }
    if (password.length < 4 || password.length > 64) {
      res.status(400).json({ error: 'يجب أن تكون كلمة المرور 4 أحرف على الأقل.' });
      return;
    }
    const accounts = loadAccounts();
    const lower = username.toLowerCase();
    if (accounts.some((a) => a.usernameLower === lower)) {
      res.status(409).json({ error: 'هذا الاسم مستعمل بالفعل، اختر اسماً آخر أو سجّل الدخول.' });
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const account: LocalAccount = {
      id: 'local_' + crypto.randomBytes(8).toString('hex'),
      username,
      usernameLower: lower,
      salt,
      hash: hashPassword(password, salt),
      createdAt: new Date().toISOString(),
      profile: null,
    };
    accounts.push(account);
    saveAccounts(accounts);
    const token = signToken({ id: account.id, username: account.username });
    res.json({
      token,
      user: { id: account.id, username: account.username, profile: account.profile },
    });
  });

  // Login non-Google account
  app.post('/api/auth/login', (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!username || !password) {
      res.status(400).json({ error: 'أدخل اسم المستخدم وكلمة المرور.' });
      return;
    }
    const accounts = loadAccounts();
    const account = accounts.find((a) => a.usernameLower === username.toLowerCase());
    if (!account) {
      res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' });
      return;
    }
    const candidate = hashPassword(password, account.salt);
    const aBuf = Buffer.from(candidate, 'hex');
    const bBuf = Buffer.from(account.hash, 'hex');
    if (aBuf.length !== bBuf.length || !crypto.timingSafeEqual(aBuf, bBuf)) {
      res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' });
      return;
    }
    const token = signToken({ id: account.id, username: account.username });
    res.json({
      token,
      user: { id: account.id, username: account.username, profile: account.profile },
    });
  });

  // Current non-Google session
  app.get('/api/auth/me', (req, res) => {
    const authHdr = req.headers.authorization || '';
    const token = authHdr.startsWith('Bearer ') ? authHdr.slice(7) : '';
    const decoded = verifyToken(token);
    if (!decoded) {
      res.status(401).json({ error: 'جلسة غير صالحة' });
      return;
    }
    const accounts = loadAccounts();
    const account = accounts.find((a) => a.id === decoded.id);
    if (!account) {
      res.status(404).json({ error: 'الحساب غير موجود' });
      return;
    }
    res.json({ user: { id: account.id, username: account.username, profile: account.profile } });
  });

  // Save profile for non-Google account
  app.put('/api/profile', (req, res) => {
    const authHdr = req.headers.authorization || '';
    const token = authHdr.startsWith('Bearer ') ? authHdr.slice(7) : '';
    const decoded = verifyToken(token);
    if (!decoded) {
      res.status(401).json({ error: 'غير مصرح' });
      return;
    }
    const sanitized = sanitizeProfile(req.body);
    if (!sanitized) {
      res.status(400).json({ error: 'بيانات الشخصية غير صالحة' });
      return;
    }
    const accounts = loadAccounts();
    const idx = accounts.findIndex((a) => a.id === decoded.id);
    if (idx === -1) {
      res.status(404).json({ error: 'الحساب غير موجود' });
      return;
    }
    accounts[idx].profile = sanitized;
    saveAccounts(accounts);
    res.json({ ok: true, profile: sanitized });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    try {
      const pathname = new URL(req.url || '/', 'http://localhost').pathname;
      if (pathname === '/ws') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      } else if (process.env.DISABLE_HMR === 'true') {
        socket.destroy();
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      if (msg.type === 'join') {
        removeFromRoom(ws);
        const roomId = sanitizeRoomId(msg.roomId);
        const playerId =
          typeof msg.playerId === 'string' && msg.playerId.trim()
            ? msg.playerId.trim().slice(0, 64)
            : 'p_' + crypto.randomBytes(6).toString('hex');
        const name = typeof msg.name === 'string' ? msg.name.trim().slice(0, 20) || 'مغامر' : 'مغامر';
        const appRaw = (msg.appearance && typeof msg.appearance === 'object' ? msg.appearance : {}) as Record<string, unknown>;
        const player: RoomPlayer = {
          id: playerId,
          name,
          sceneId: typeof msg.sceneId === 'string' ? msg.sceneId.slice(0, 16) : 'house',
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
          face: Number(msg.face) || 0,
          spd: 0,
          state: 'stand',
          appearance: {
            hairStyle: ['short', 'long', 'bald', 'cap'].includes(String(appRaw.hairStyle))
              ? (appRaw.hairStyle as PlayerAppearance['hairStyle'])
              : 'short',
            hairColor: typeof appRaw.hairColor === 'string' ? appRaw.hairColor.slice(0, 7) : '#2a1a10',
            skinColor: typeof appRaw.skinColor === 'string' ? appRaw.skinColor.slice(0, 7) : '#d9a679',
            tunicColor: typeof appRaw.tunicColor === 'string' ? appRaw.tunicColor.slice(0, 7) : '#7a6a4a',
            beard: Boolean(appRaw.beard),
            faceThumb:
              typeof appRaw.faceThumb === 'string' && appRaw.faceThumb.length <= 8000
                ? appRaw.faceThumb
                : undefined,
          },
        };

        let room = rooms.get(roomId);
        if (!room) {
          room = new Map();
          rooms.set(roomId, room);
        }
        room.set(playerId, { player, ws });
        connections.set(ws, { ws, playerId, roomId });

        const snapshot = Array.from(room.values())
          .map((e) => e.player)
          .filter((p) => p.id !== playerId);

        ws.send(JSON.stringify({ type: 'room:snapshot', roomId, selfId: playerId, players: snapshot }));
        broadcastToRoom(roomId, { type: 'player:joined', player }, playerId);
        return;
      }

      const conn = connections.get(ws);
      if (!conn) return;
      const room = rooms.get(conn.roomId);
      const entry = room?.get(conn.playerId);
      if (!entry) return;

      if (msg.type === 'state') {
        entry.player.sceneId = typeof msg.sceneId === 'string' ? msg.sceneId.slice(0, 16) : entry.player.sceneId;
        entry.player.x = Number(msg.x) || 0;
        entry.player.y = Number(msg.y) || 0;
        entry.player.z = Number(msg.z) || 0;
        entry.player.face = Number(msg.face) || 0;
        entry.player.spd = Number(msg.spd) || 0;
        entry.player.state = ['stand', 'sit', 'lie'].includes(String(msg.state))
          ? (msg.state as RoomPlayer['state'])
          : 'stand';

        broadcastToRoom(
          conn.roomId,
          {
            type: 'player:state',
            id: conn.playerId,
            sceneId: entry.player.sceneId,
            x: entry.player.x,
            y: entry.player.y,
            z: entry.player.z,
            face: entry.player.face,
            spd: entry.player.spd,
            state: entry.player.state,
          },
          conn.playerId
        );
      } else if (msg.type === 'chat') {
        const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 80) : '';
        if (!text) return;
        broadcastToRoom(conn.roomId, {
          type: 'chat:message',
          id: conn.playerId,
          name: entry.player.name,
          text,
          ts: Date.now(),
        });
      } else if (msg.type === 'emote') {
        const kind = typeof msg.kind === 'string' ? msg.kind.slice(0, 16) : 'wave';
        broadcastToRoom(conn.roomId, {
          type: 'player:emote',
          id: conn.playerId,
          name: entry.player.name,
          kind,
        });
      }
    });

    ws.on('close', () => removeFromRoom(ws));
    ws.on('error', () => removeFromRoom(ws));
  });

  // Vite in dev, static dist in prod
  const distDir = path.join(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (base === 'sw.js' || base === 'index.html' || base === 'manifest.webmanifest') {
            res.setHeader('Cache-Control', 'no-store, max-age=0');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.get('/sw.js', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      res.send(`
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
`);
    });
    const disableHmr = process.env.DISABLE_HMR === 'true';
    if (disableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(disableHmr ? { hmr: false, ws: false } : { ws: { server } }),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Throne of Vengeance: Vengeance server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
