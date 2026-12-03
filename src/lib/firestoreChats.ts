import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AdaptationStyle,
  AiLevelId,
  AiMode,
  ChatMessage,
  ChatThread,
  FeedbackState,
  SourceLink,
  ThemePreference,
  UserProfile,
} from '../types';

function tsToMs(val: unknown, fallbackMs: number): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof (val as { toMillis?: () => number })?.toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return fallbackMs;
}

export function generateSafeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function generateOrderedMessageId(role: 'user' | 'assistant'): string {
  const tsPart = Date.now().toString(36).padStart(9, '0');
  const rolePart = role === 'user' ? '0' : '1';
  const randPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${tsPart}_${rolePart}_${randPart}`;
}

export function deriveAutoChatTitle(firstMessage: string): string {
  const cleaned = firstMessage.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Percakapan Baru';
  if (cleaned.length <= 52) return cleaned;
  return `${cleaned.slice(0, 49).trimEnd()}...`;
}

const VALID_ADAPTATION_STYLES = new Set<AdaptationStyle>([
  'balanced',
  'empathetic',
  'concise',
  'analytical',
  'creative',
]);

export async function getUserProfileDoc(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    const exp = d.planExpiresAt instanceof Timestamp ? d.planExpiresAt.toDate().toISOString() : null;

    const styleCandidate: AdaptationStyle =
      typeof d.adaptationStyle === 'string' &&
      VALID_ADAPTATION_STYLES.has(d.adaptationStyle as AdaptationStyle)
        ? (d.adaptationStyle as AdaptationStyle)
        : 'balanced';

    return {
      uid: String(d.uid ?? uid),
      email: String(d.email ?? ''),
      photoURL: String(d.photoURL ?? ''),
      nickname: String(d.nickname ?? ''),
      birthDate: String(d.birthDate ?? ''),
      gender: d.gender ?? 'Memilih tidak menyebutkan',
      personality: String(d.personality ?? ''),
      themePreference: (d.themePreference ?? 'system') as ThemePreference,
      adaptationEnabled: typeof d.adaptationEnabled === 'boolean' ? d.adaptationEnabled : true,
      adaptationStyle: styleCandidate,
      adaptationFocus: typeof d.adaptationFocus === 'string' ? d.adaptationFocus : '',
      learnFromChat: typeof d.learnFromChat === 'boolean' ? d.learnFromChat : true,
      plan: d.plan ?? 'Basic',
      planExpiresAt: exp,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createOnboardingProfileDoc(params: {
  uid: string;
  email: string;
  photoURL: string;
  nickname: string;
  birthDate: string;
  gender: UserProfile['gender'];
  personality: string;
  themePreference: ThemePreference;
}): Promise<void> {
  const path = `users/${params.uid}`;
  try {
    await setDoc(doc(db, 'users', params.uid), {
      uid: params.uid,
      email: params.email.slice(0, 254),
      photoURL: params.photoURL.slice(0, 1000),
      nickname: params.nickname.trim().slice(0, 50),
      birthDate: params.birthDate,
      gender: params.gender,
      personality: params.personality.trim().slice(0, 200),
      themePreference: params.themePreference,
      plan: 'Basic',
      planExpiresAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProfileFieldsDoc(
  uid: string,
  patch: Partial<
    Pick<
      UserProfile,
      | 'nickname'
      | 'photoURL'
      | 'birthDate'
      | 'gender'
      | 'personality'
      | 'themePreference'
      | 'adaptationEnabled'
      | 'adaptationStyle'
      | 'adaptationFocus'
      | 'learnFromChat'
    >
  >
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.nickname !== undefined) payload.nickname = patch.nickname.trim().slice(0, 50);
  if (patch.photoURL !== undefined) {
    const cleanPhoto = patch.photoURL.trim();
    if (cleanPhoto.length <= 1000) {
      payload.photoURL = cleanPhoto;
    }
  }
  if (patch.birthDate !== undefined) payload.birthDate = patch.birthDate;
  if (patch.gender !== undefined) payload.gender = patch.gender;
  if (patch.personality !== undefined) payload.personality = patch.personality.trim().slice(0, 200);
  if (patch.themePreference !== undefined) payload.themePreference = patch.themePreference;

  // Adaptation settings and oversized gallery data-URL photos are persisted via /api/profile/sync
  if (Object.keys(payload).length <= 1) {
    return;
  }

  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeUserChats(
  uid: string,
  onData: (chats: ChatThread[]) => void
): Unsubscribe {
  const path = 'chats';
  const q = query(collection(db, 'chats'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const snapshotNow = Date.now();
      const list: ChatThread[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: String(data.id ?? d.id),
            userId: String(data.userId ?? uid),
            title: String(data.title ?? 'Percakapan'),
            lastMode: (data.lastMode === 'galaxy' ? 'galaxy' : 'earth') as AiMode,
            lastLevel: Number(data.lastLevel ?? 1) as AiLevelId,
            createdAtMs: tsToMs(data.createdAt, snapshotNow),
            updatedAtMs: tsToMs(data.updatedAt, snapshotNow),
          };
        })
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeChatMessages(
  uid: string,
  chatId: string,
  onData: (messages: ChatMessage[]) => void
): Unsubscribe {
  const path = `chats/${chatId}/messages`;
  const q = query(
    collection(db, 'chats', chatId, 'messages'),
    where('userId', '==', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const snapshotNow = Date.now();
      const list: ChatMessage[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: String(data.id ?? d.id),
            chatId: String(data.chatId ?? chatId),
            userId: String(data.userId ?? uid),
            role: (data.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
            content: String(data.content ?? ''),
            mode: (data.mode === 'galaxy' ? 'galaxy' : 'earth') as AiMode,
            level: Number(data.level ?? 1) as AiLevelId,
            feedback: (data.feedback ?? 'none') as FeedbackState,
            sources: Array.isArray(data.sources) ? (data.sources as SourceLink[]) : [],
            createdAtMs: tsToMs(data.createdAt, snapshotNow),
            updatedAtMs: tsToMs(data.updatedAt, snapshotNow),
          };
        })
        .sort((a, b) => {
          const timeDiff = a.createdAtMs - b.createdAtMs;
          if (timeDiff !== 0) return timeDiff;
          if (a.role !== b.role) return a.role === 'user' ? -1 : 1;
          return a.id.localeCompare(b.id);
        });
      onData(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

// Efficient single writeBatch per completed turn
export async function commitChatTurnBatch(params: {
  uid: string;
  chatId: string;
  isNewChat: boolean;
  chatTitle: string;
  mode: AiMode;
  level: AiLevelId;
  userMessage: { id: string; content: string };
  assistantMessage: { id: string; content: string; sources: SourceLink[] };
}): Promise<void> {
  const path = `chats/${params.chatId}/messages`;
  try {
    const batch = writeBatch(db);
    const chatRef = doc(db, 'chats', params.chatId);

    if (params.isNewChat) {
      batch.set(chatRef, {
        id: params.chatId,
        userId: params.uid,
        title: params.chatTitle.slice(0, 120),
        lastMode: params.mode,
        lastLevel: params.level,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(chatRef, {
        lastMode: params.mode,
        lastLevel: params.level,
        updatedAt: serverTimestamp(),
      });
    }

    const userMsgRef = doc(db, 'chats', params.chatId, 'messages', params.userMessage.id);
    batch.set(userMsgRef, {
      id: params.userMessage.id,
      chatId: params.chatId,
      userId: params.uid,
      role: 'user',
      content: params.userMessage.content.slice(0, 60000),
      mode: params.mode,
      level: params.level,
      feedback: 'none',
      sources: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const assistantMsgRef = doc(
      db,
      'chats',
      params.chatId,
      'messages',
      params.assistantMessage.id
    );
    batch.set(assistantMsgRef, {
      id: params.assistantMessage.id,
      chatId: params.chatId,
      userId: params.uid,
      role: 'assistant',
      content: params.assistantMessage.content.slice(0, 60000),
      mode: params.mode,
      level: params.level,
      feedback: 'none',
      sources: params.assistantMessage.sources.slice(0, 20),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateMessageFeedbackDoc(
  chatId: string,
  messageId: string,
  feedback: FeedbackState
): Promise<void> {
  const path = `chats/${chatId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'chats', chatId, 'messages', messageId), {
      feedback,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateRegeneratedTurnBatch(params: {
  chatId: string;
  mode: AiMode;
  level: AiLevelId;
  editedUserMessage?: { id: string; content: string };
  assistantMessage: { id: string; content: string; sources: SourceLink[] };
}): Promise<void> {
  const path = `chats/${params.chatId}/messages/${params.assistantMessage.id}`;
  try {
    const batch = writeBatch(db);
    if (params.editedUserMessage) {
      batch.update(doc(db, 'chats', params.chatId, 'messages', params.editedUserMessage.id), {
        content: params.editedUserMessage.content.slice(0, 60000),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, 'chats', params.chatId, 'messages', params.assistantMessage.id), {
      content: params.assistantMessage.content.slice(0, 60000),
      mode: params.mode,
      level: params.level,
      sources: params.assistantMessage.sources.slice(0, 20),
      feedback: 'none',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'chats', params.chatId), {
      lastMode: params.mode,
      lastLevel: params.level,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function renameChatDoc(chatId: string, newTitle: string): Promise<void> {
  const path = `chats/${chatId}`;
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      title: newTitle.trim().slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteChatWithMessagesDoc(uid: string, chatId: string): Promise<void> {
  const path = `chats/${chatId}`;
  try {
    const msgsQuery = query(
      collection(db, 'chats', chatId, 'messages'),
      where('userId', '==', uid)
    );
    const msgsSnap = await getDocs(msgsQuery);
    const batch = writeBatch(db);
    msgsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'chats', chatId));
    await batch.commit();
  } catch {
    // Fallback if subcollection empty or single delete
    try {
      await deleteDoc(doc(db, 'chats', chatId));
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.DELETE, path);
    }
  }
}

export async function deleteAllUserDataClient(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    const chatsQuery = query(collection(db, 'chats'), where('userId', '==', uid));
    const chatsSnap = await getDocs(chatsQuery);
    const refsToDelete = [];

    for (const chatDoc of chatsSnap.docs) {
      const msgsQuery = query(
        collection(db, 'chats', chatDoc.id, 'messages'),
        where('userId', '==', uid)
      );
      const msgsSnap = await getDocs(msgsQuery);
      for (const msgDoc of msgsSnap.docs) {
        refsToDelete.push(msgDoc.ref);
      }
      refsToDelete.push(chatDoc.ref);
    }

    refsToDelete.push(doc(db, 'users', uid));

    const chunkSize = 400;
    for (let i = 0; i < refsToDelete.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const ref of refsToDelete.slice(i, i + chunkSize)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
