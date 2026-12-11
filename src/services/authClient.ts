import type { AuthSession, CharacterConfig } from '../types';
import {
  checkGoogleRedirectUser,
  loadFirestoreProfile,
  saveFirestoreProfile,
  signInWithGoogle,
  signOutFirebase,
} from './firebase';

const LOCAL_TOKEN_KEY = 'atlas_local_token_v1';
const LOCAL_FACE_CACHE_KEY = 'atlas_local_face_v1';
const GUEST_PROFILE_KEY = 'atlas_guest_profile_v1';

export function cacheFullFaceLocal(dataUrl: string | null) {
  try {
    if (dataUrl) localStorage.setItem(LOCAL_FACE_CACHE_KEY, dataUrl);
    else localStorage.removeItem(LOCAL_FACE_CACHE_KEY);
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedFullFaceLocal(): string | null {
  try {
    return localStorage.getItem(LOCAL_FACE_CACHE_KEY);
  } catch {
    return null;
  }
}

async function sessionFromFirebaseUser(
  user: NonNullable<Awaited<ReturnType<typeof signInWithGoogle>>>
): Promise<AuthSession> {
  let profile: CharacterConfig | null = null;
  try {
    profile = await loadFirestoreProfile(user.uid);
  } catch {
    profile = null;
  }
  return {
    uid: user.uid,
    provider: 'google',
    username: user.displayName || user.email?.split('@')[0] || 'مغامر',
    email: user.email,
    profile,
  };
}

export async function loginGoogleAccount(): Promise<AuthSession | null> {
  const user = await signInWithGoogle();
  if (!user) return null;
  return sessionFromFirebaseUser(user);
}

export async function restoreGoogleRedirectAccount(): Promise<AuthSession | null> {
  const user = await checkGoogleRedirectUser();
  if (!user) return null;
  return sessionFromFirebaseUser(user);
}

export async function registerLocalAccount(
  username: string,
  password: string
): Promise<AuthSession> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'تعذّر إنشاء الحساب');
  try {
    localStorage.setItem(LOCAL_TOKEN_KEY, data.token);
  } catch {
    // ignore
  }
  return {
    uid: data.user.id,
    provider: 'local',
    username: data.user.username,
    token: data.token,
    profile: data.user.profile || null,
  };
}

export async function loginLocalAccount(
  username: string,
  password: string
): Promise<AuthSession> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'تعذّر تسجيل الدخول');
  try {
    localStorage.setItem(LOCAL_TOKEN_KEY, data.token);
  } catch {
    // ignore
  }
  return {
    uid: data.user.id,
    provider: 'local',
    username: data.user.username,
    token: data.token,
    profile: data.user.profile || null,
  };
}

export async function restoreLocalAccount(): Promise<AuthSession | null> {
  let token = '';
  try {
    token = localStorage.getItem(LOCAL_TOKEN_KEY) || '';
  } catch {
    return null;
  }
  if (!token) return null;
  try {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      uid: data.user.id,
      provider: 'local',
      username: data.user.username,
      token,
      profile: data.user.profile || null,
    };
  } catch {
    return null;
  }
}

export function loginGuestAccount(username: string): AuthSession {
  let saved: CharacterConfig | null = null;
  try {
    const raw = localStorage.getItem(GUEST_PROFILE_KEY);
    if (raw) saved = JSON.parse(raw);
  } catch {
    saved = null;
  }
  const clean = username.trim().slice(0, 14) || 'قروي';
  return {
    uid: 'guest_' + Math.random().toString(36).slice(2, 10),
    provider: 'guest',
    username: clean,
    profile: saved,
  };
}

export async function saveCharacterProfile(
  session: AuthSession,
  config: CharacterConfig
): Promise<void> {
  if (session.provider === 'google') {
    await saveFirestoreProfile(session.uid, config);
  } else if (session.provider === 'local' && session.token) {
    const res = await fetch('/api/profile', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify(config),
    });
    if (!res.ok) {
      console.warn('Could not save profile to server');
    }
  } else {
    try {
      localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(config));
    } catch {
      // ignore
    }
  }
}

export async function logoutAccount(session: AuthSession | null): Promise<void> {
  try {
    localStorage.removeItem(LOCAL_TOKEN_KEY);
  } catch {
    // ignore
  }
  if (session?.provider === 'google') {
    await signOutFirebase();
  }
}
