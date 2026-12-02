import fs from 'fs';
import path from 'path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

let cachedConfig: FirebaseAppletConfig | null = null;

export function loadFirebaseAppletConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  cachedConfig = JSON.parse(raw) as FirebaseAppletConfig;
  return cachedConfig;
}

export function getAdminApp() {
  const cfg = loadFirebaseAppletConfig();
  return getApps().length ? getApp() : initializeApp({ projectId: cfg.projectId });
}

export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  const app = getAdminApp();
  return getAuth(app).verifyIdToken(idToken);
}

let cachedDb: Firestore | null = null;

export function getAdminFirestore(): Firestore {
  if (cachedDb) return cachedDb;
  const cfg = loadFirebaseAppletConfig();
  const app = getAdminApp();
  const dbId = cfg.firestoreDatabaseId;
  if (dbId && dbId !== '(default)') {
    cachedDb = getFirestore(app, dbId);
  } else {
    cachedDb = getFirestore(app);
  }
  return cachedDb;
}
