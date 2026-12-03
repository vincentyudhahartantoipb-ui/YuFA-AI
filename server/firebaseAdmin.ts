import fs from 'fs';
import path from 'path';
import { cert, getApp, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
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

function parseServiceAccountFromEnv(): (ServiceAccount & { project_id?: string }) | null {
  let raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  if (
    (raw.startsWith("'") && raw.endsWith("'")) ||
    (raw.startsWith('"') && raw.endsWith('"'))
  ) {
    raw = raw.slice(1, -1).trim();
  }
  try {
    const parsed = JSON.parse(raw) as ServiceAccount & {
      private_key?: string;
      project_id?: string;
    };
    if (typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return parsed;
  } catch (err) {
    console.warn('[YuFA Firebase Admin] FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON:', err);
    return null;
  }
}

export function getAdminApp() {
  if (getApps().length) return getApp();
  const cfg = loadFirebaseAppletConfig();
  const serviceAccount = parseServiceAccountFromEnv();
  if (serviceAccount) {
    if (serviceAccount.project_id && serviceAccount.project_id !== cfg.projectId) {
      console.warn(
        `[YuFA Firebase Admin] Service Account project_id (${serviceAccount.project_id}) differs from firebase-applet-config projectId (${cfg.projectId}).`
      );
    }
    return initializeApp({
      credential: cert(serviceAccount),
      projectId: cfg.projectId,
    });
  }
  return initializeApp({ projectId: cfg.projectId });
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
