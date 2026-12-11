import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { CharacterConfig } from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function signInWithGoogle(): Promise<User | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    const isTopWindow = typeof window !== 'undefined' && window.self === window.top;
    if (
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment') &&
      isTopWindow
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        'تسجيل Google غير مفعّل على هذا الرابط حالياً. يمكنك استخدام "حساب بدون Google" أو "دخول سريع" بالأسفل.'
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error(
        'المتصفح منع نافذة Google المنبثقة داخل المعاينة. افتح رابط اللعبة في نافذة جديدة أو سجّل بـ "حساب بدون Google".'
      );
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('تم إغلاق نافذة تسجيل الدخول بـ Google قبل إتمام العملية.');
    }
    throw new Error(
      'تعذّر الدخول بحساب Google على هذا المتصفح. جرّب فتح الرابط مباشرة أو استخدم "حساب بدون Google".'
    );
  }
}

export async function checkGoogleRedirectUser(): Promise<User | null> {
  try {
    const res = await getRedirectResult(auth);
    return res?.user || auth.currentUser;
  } catch {
    return auth.currentUser;
  }
}

export async function signOutFirebase(): Promise<void> {
  await fbSignOut(auth);
}

export function subscribeFirebaseAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function loadFirestoreProfile(uid: string): Promise<CharacterConfig | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      displayName: String(d.displayName || 'قروي فقير').slice(0, 20),
      surname: String(d.surname || 'ابن القرية').slice(0, 20),
      race: (['human', 'werewolf', 'vampire', 'gool', 'elf'].includes(d.race) ? d.race : 'human') as CharacterConfig['race'],
      age: typeof d.age === 'number' ? d.age : 22,
      classType: (['mage', 'swordsman', 'archer', 'warrior', 'warlock', 'single_blade', 'beast_tamer'].includes(d.classType) ? d.classType : 'swordsman') as CharacterConfig['classType'],
      hairStyle: (['short', 'long', 'bald', 'cap'].includes(d.hairStyle) ? d.hairStyle : 'short') as CharacterConfig['hairStyle'],
      hairColor: typeof d.hairColor === 'string' ? d.hairColor : '#2a1a10',
      skinColor: typeof d.skinColor === 'string' ? d.skinColor : '#d9a679',
      tunicColor: typeof d.tunicColor === 'string' ? d.tunicColor : '#7a6a4a',
      beard: Boolean(d.beard),
      shareFace: d.shareFace !== false,
      faceThumb: typeof d.faceThumb === 'string' ? d.faceThumb : undefined,
      chapterStep: (['house', 'city', 'guild', 'cart', 'cave', 'complete'].includes(d.chapterStep)
        ? d.chapterStep
        : 'house') as CharacterConfig['chapterStep'],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveFirestoreProfile(
  uid: string,
  config: CharacterConfig
): Promise<void> {
  const path = `users/${uid}`;
  const docRef = doc(db, 'users', uid);
  const safeName = config.displayName.trim().slice(0, 20) || 'مغامر';
  const safeThumb =
    config.faceThumb && config.faceThumb.length <= 8000 ? config.faceThumb : undefined;

  try {
    const existingSnap = await getDoc(docRef);
    const payload: Record<string, unknown> = {
      ownerId: uid,
      displayName: safeName,
      hairStyle: config.hairStyle,
      hairColor: /^#[0-9a-fA-F]{6}$/.test(config.hairColor) ? config.hairColor : '#2a1a10',
      skinColor: /^#[0-9a-fA-F]{6}$/.test(config.skinColor) ? config.skinColor : '#d9a679',
      tunicColor: /^#[0-9a-fA-F]{6}$/.test(config.tunicColor) ? config.tunicColor : '#7a6a4a',
      beard: Boolean(config.beard),
      shareFace: Boolean(config.shareFace),
      chapterStep: config.chapterStep,
      updatedAt: serverTimestamp(),
    };
    if (safeThumb) {
      payload.faceThumb = safeThumb;
    }
    if (!existingSnap.exists()) {
      payload.createdAt = serverTimestamp();
      await setDoc(docRef, payload);
    } else {
      payload.createdAt = existingSnap.data().createdAt || serverTimestamp();
      await setDoc(docRef, payload);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      path
    );
  }
}
