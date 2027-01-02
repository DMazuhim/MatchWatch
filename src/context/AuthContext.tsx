import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  showBrowserNotification,
  subscribeNotifications,
} from '../lib/notifications';
import {
  DEFAULT_LIST_ID,
  syncAllSharedWantToWatch,
  syncPublicProfileStats,
} from '../lib/userActions';
import type {
  Friendship,
  MatchSession,
  NotificationItem,
  PublicProfile,
  UserList,
  UserMediaItem,
  UserProfile,
} from '../types';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  authReady: boolean;
  lists: UserList[];
  mediaItems: UserMediaItem[];
  mediaMap: Map<string, UserMediaItem>;
  wantToWatchItems: UserMediaItem[];
  watchedItems: UserMediaItem[];
  friendships: Friendship[];
  acceptedFriendProfiles: PublicProfile[];
  acceptedFriendUids: string[];
  sharedViewerUids: string[];
  notifications: NotificationItem[];
  unreadNotificationsCount: number;
  syncError: string | null;
  resyncSharedWatchlist: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  createAccountWithEmail: (email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function deriveInitialHandle(user: FirebaseUser): string {
  const emailPrefix = (user.email || 'user').split('@')[0] || 'cine';
  const base = emailPrefix
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 20);
  const suffix = user.uid.slice(0, 4).toLowerCase().replace(/[^a-z0-9]/g, '0');
  const candidate = `${base.length >= 3 ? base : `cine${base}`}_${suffix}`;
  return candidate.slice(0, 32);
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [lists, setLists] = useState<UserList[]>([]);
  const [mediaItems, setMediaItems] = useState<UserMediaItem[]>([]);
  const [mediaLoaded, setMediaLoaded] = useState(false);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [friendsLoaded, setFriendsLoaded] = useState(false);
  const [sessionCoParticipantUids, setSessionCoParticipantUids] = useState<string[]>([]);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);
  const [acceptedFriendProfiles, setAcceptedFriendProfiles] = useState<PublicProfile[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);
  const seenNotifIdsRef = React.useRef<Set<string>>(new Set());
  const notifsInitializedRef = React.useRef(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setMediaLoaded(false);
      setFriendsLoaded(false);
      setSessionsLoaded(false);
      setSyncError(null);
      if (!user) {
        setProfile(null);
        setLists([]);
        setMediaItems([]);
        setFriendships([]);
        setSessionCoParticipantUids([]);
        setAcceptedFriendProfiles([]);
        setNotifications([]);
        seenNotifIdsRef.current = new Set();
        notifsInitializedRef.current = false;
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);

        if (!snap.exists()) {
          const handle = deriveInitialHandle(user);
          const displayName = (user.displayName || user.email?.split('@')[0] || 'Cinéfilo').slice(0, 80);
          const photoURL = (user.photoURL || '').slice(0, 500);

          // Claim handle if free
          const handleRef = doc(db, 'handles', handle);
          const handleSnap = await getDoc(handleRef);
          const finalHandle = handleSnap.exists()
            ? `${handle.slice(0, 25)}_${Date.now().toString(36).slice(-4)}`
            : handle;

          const batch = writeBatch(db);
          batch.set(doc(db, 'handles', finalHandle), {
            uid: user.uid,
            handle: finalHandle,
            createdAt: serverTimestamp(),
          });
          batch.set(userRef, {
            uid: user.uid,
            email: user.email || '',
            displayName,
            handle: finalHandle,
            photoURL,
            streamingIds: [],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'publicProfiles', user.uid), {
            uid: user.uid,
            displayName,
            handle: finalHandle,
            photoURL,
            streamingIds: [],
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'users', user.uid, 'lists', DEFAULT_LIST_ID), {
            id: DEFAULT_LIST_ID,
            ownerId: user.uid,
            name: 'Quero Assistir',
            isDefaultWantToWatch: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        } else {
          // Ensure default Quero Assistir list exists
          const defaultListRef = doc(db, 'users', user.uid, 'lists', DEFAULT_LIST_ID);
          const defaultListSnap = await getDoc(defaultListRef);
          if (!defaultListSnap.exists()) {
            await setDoc(defaultListRef, {
              id: DEFAULT_LIST_ID,
              ownerId: user.uid,
              name: 'Quero Assistir',
              isDefaultWantToWatch: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch (err) {
        console.error('Auth bootstrap error:', err);
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, []);

  // Live listeners when authenticated
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    setMediaLoaded(false);
    setFriendsLoaded(false);
    setSessionsLoaded(false);

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    const unsubLists = onSnapshot(
      collection(db, 'users', uid, 'lists'),
      (snap) => {
        const rows: UserList[] = [];
        snap.forEach((d) => rows.push(d.data() as UserList));
        rows.sort((a, b) => {
          const aTime = a.lastAddedAt?.seconds || a.createdAt?.seconds || 0;
          const bTime = b.lastAddedAt?.seconds || b.createdAt?.seconds || 0;
          if (aTime !== bTime) return bTime - aTime;
          if (a.isDefaultWantToWatch !== b.isDefaultWantToWatch) return a.isDefaultWantToWatch ? -1 : 1;
          return a.name.localeCompare(b.name, 'pt-BR');
        });
        setLists(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/lists`)
    );

    const unsubMedia = onSnapshot(
      collection(db, 'users', uid, 'mediaItems'),
      (snap) => {
        const rows: UserMediaItem[] = [];
        snap.forEach((d) => rows.push(d.data() as UserMediaItem));
        setMediaItems(rows);
        setMediaLoaded(true);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/mediaItems`)
    );

    const unsubFriends = onSnapshot(
      query(collection(db, 'friendships'), where('participantIds', 'array-contains', uid)),
      (snap) => {
        const rows: Friendship[] = [];
        snap.forEach((d) => rows.push({ id: d.id, ...(d.data() as Omit<Friendship, 'id'>) }));
        setFriendships(rows);
        setFriendsLoaded(true);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'friendships')
    );

    const unsubSessions = onSnapshot(
      query(collection(db, 'matchSessions'), where('participantIds', 'array-contains', uid)),
      (snap) => {
        const peerIds = new Set<string>();
        snap.forEach((d) => {
          const sess = d.data() as MatchSession;
          if (sess.status !== 'closed') {
            for (const pid of sess.participantIds || []) {
              if (pid && pid !== uid) peerIds.add(pid);
            }
          }
        });
        setSessionCoParticipantUids(Array.from(peerIds).sort());
        setSessionsLoaded(true);
      },
      (err) => {
        setSessionsLoaded(true);
        handleFirestoreError(err, OperationType.LIST, 'matchSessions');
      }
    );

    const unsubNotifs = subscribeNotifications(uid, (items) => {
      if (notifsInitializedRef.current) {
        for (const item of items) {
          if (!item.read && !seenNotifIdsRef.current.has(item.id)) {
            if (typeof document !== 'undefined' && document.hidden) {
              showBrowserNotification(item.title, item.body);
            }
          }
        }
      } else {
        notifsInitializedRef.current = true;
      }
      seenNotifIdsRef.current = new Set(items.map((i) => i.id));
      setNotifications(items);
    });

    return () => {
      unsubProfile();
      unsubLists();
      unsubMedia();
      unsubFriends();
      unsubSessions();
      unsubNotifs();
    };
  }, [authReady, firebaseUser]);

  const acceptedFriendUids = useMemo(() => {
    if (!firebaseUser) return [];
    return friendships
      .filter((f) => f.status === 'accepted')
      .map((f) => (f.requesterId === firebaseUser.uid ? f.recipientId : f.requesterId));
  }, [friendships, firebaseUser]);

  const sharedViewerUids = useMemo(() => {
    return Array.from(new Set([...acceptedFriendUids, ...sessionCoParticipantUids]));
  }, [acceptedFriendUids, sessionCoParticipantUids]);

  // Fetch public profiles of accepted friends
  useEffect(() => {
    if (!firebaseUser || acceptedFriendUids.length === 0) {
      setAcceptedFriendProfiles([]);
      return;
    }

    let cancelled = false;
    Promise.all(
      acceptedFriendUids.map(async (fid) => {
        try {
          const snap = await getDoc(doc(db, 'publicProfiles', fid));
          return snap.exists() ? (snap.data() as PublicProfile) : null;
        } catch {
          return null;
        }
      })
    ).then((profiles) => {
      if (!cancelled) {
        setAcceptedFriendProfiles(profiles.filter((p): p is PublicProfile => p !== null));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [firebaseUser, acceptedFriendUids]);

  const mediaMap = useMemo(() => {
    const map = new Map<string, UserMediaItem>();
    for (const item of mediaItems) {
      map.set(item.itemKey, item);
    }
    return map;
  }, [mediaItems]);

  const wantToWatchItems = useMemo(
    () => mediaItems.filter((item) => Array.isArray(item.listIds) && item.listIds.length > 0),
    [mediaItems]
  );

  const watchedItems = useMemo(
    () => mediaItems.filter((item) => item.watched),
    [mediaItems]
  );

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const statsSignature = useMemo(
    () =>
      watchedItems
        .map((i) => `${i.itemKey}:${i.watchedEpisodesCount || 0}:${i.runtime || 0}`)
        .sort()
        .join('|'),
    [watchedItems]
  );

  useEffect(() => {
    if (!firebaseUser || !profile || !mediaLoaded) return;
    const timer = setTimeout(() => {
      syncPublicProfileStats(firebaseUser.uid, mediaItems).catch(() => undefined);
    }, 1500);
    return () => clearTimeout(timer);
  }, [firebaseUser?.uid, mediaLoaded, statsSignature]);

  const wantToWatchSignature = useMemo(
    () => wantToWatchItems.map((i) => i.itemKey).sort().join(','),
    [wantToWatchItems]
  );

  const resyncSharedWatchlist = async () => {
    if (!firebaseUser || !profile) return;
    try {
      setSyncError(null);
      await syncAllSharedWantToWatch(
        firebaseUser.uid,
        profile.displayName,
        wantToWatchItems,
        sharedViewerUids
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao sincronizar lista para o Match.';
      setSyncError(msg);
      throw err;
    }
  };

  // Keep sharedWantToWatch synced ONLY after initial media, friends & sessions snapshots arrive
  useEffect(() => {
    if (!firebaseUser || !profile || !mediaLoaded || !friendsLoaded || !sessionsLoaded) return;
    syncAllSharedWantToWatch(
      firebaseUser.uid,
      profile.displayName,
      wantToWatchItems,
      sharedViewerUids
    )
      .then(() => setSyncError(null))
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'Erro ao sincronizar listas para o Match.';
        setSyncError(msg);
      });
  }, [
    firebaseUser?.uid,
    profile?.displayName,
    mediaLoaded,
    friendsLoaded,
    sessionsLoaded,
    sharedViewerUids.join(','),
    wantToWatchSignature,
  ]);

  const signInWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email, password);
  };

  const createAccountWithEmail = async (email: string, password: string) => {
    await createUserWithEmailAndPassword(auth, email, password);
  };

  const sendPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  };

  const logout = async () => {
    await signOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        lists,
        mediaItems,
        mediaMap,
        wantToWatchItems,
        watchedItems,
        friendships,
        acceptedFriendProfiles,
        acceptedFriendUids,
        sharedViewerUids,
        notifications,
        unreadNotificationsCount,
        syncError,
        resyncSharedWatchlist,
        signInWithEmail,
        createAccountWithEmail,
        sendPasswordReset,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
