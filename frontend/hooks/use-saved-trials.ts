'use client';

import { useEffect, useCallback, useSyncExternalStore } from 'react';
import { useSession } from 'next-auth/react';
import type { TrialData } from '@/components/TrialCard';

const STORAGE_KEY = 'findmytrial_saved';
// Last signed-in user's saved list, so the Saved page can show it instantly
// on a fresh page load while the session and server request are in flight.
const USER_CACHE_KEY = 'findmytrial_saved_user';
const MAX_SAVED = 50;

export interface SavedTrial {
  nctId: string;
  trial: TrialData;
  savedAt: string;
  notes: string;
}

function readFromStorage(): SavedTrial[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function readUserCache(): { email: string; trials: SavedTrial[] } | null {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.email && Array.isArray(parsed.trials) ? parsed : null;
  } catch {
    return null;
  }
}

function writeUserCache(email: string, trials: SavedTrial[]) {
  try {
    localStorage.setItem(USER_CACHE_KEY, JSON.stringify({ email, trials }));
  } catch {}
}

/** Call on sign-out so the next person on this browser never sees the list. */
export function clearSavedTrialsCache() {
  try {
    localStorage.removeItem(USER_CACHE_KEY);
  } catch {}
}

function writeToStorage(trials: SavedTrial[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trials));
  } catch {
    console.warn('[FindMyTrial] Could not save to localStorage');
  }
}

// ---------------------------------------------------------------------------
// Shared store: every component using useSavedTrials() sees the same list, so
// a save on a TrialCard shows up instantly on the Saved page (and vice versa),
// and the server list is fetched once per user instead of once per card.
// ---------------------------------------------------------------------------

interface StoreState {
  trials: SavedTrial[];
  /** 'local' for signed-out users, the user's email when signed in, null before init. */
  owner: string | null;
  loaded: boolean;
  /** True once the list has been confirmed by the server during this page load. */
  fresh: boolean;
}

const EMPTY: StoreState = { trials: [], owner: null, loaded: false, fresh: false };
let state: StoreState = EMPTY;
const listeners = new Set<() => void>();

// Writes the server hasn't confirmed yet. Applied on top of any server list we
// receive, so a GET that races a POST/DELETE can't undo the user's action.
const pendingSaves = new Map<string, SavedTrial>();
const pendingRemoves = new Set<string>();
let loadingFor: string | null = null;

function setState(next: StoreState) {
  state = next;
  if (next.owner && next.owner !== 'local' && next.loaded) {
    writeUserCache(next.owner, next.trials);
  }
  listeners.forEach(l => l());
}

// Show the cached list straight away; the server copy replaces it when it arrives.
function primeFromCache() {
  if (state.owner !== null) return;
  const cached = readUserCache();
  if (cached) {
    state = { trials: cached.trials, owner: cached.email, loaded: true, fresh: false };
    listeners.forEach(l => l());
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function applyPending(trials: SavedTrial[]): SavedTrial[] {
  const result = trials.filter(t => !pendingRemoves.has(t.nctId));
  pendingSaves.forEach((t, id) => {
    if (!result.some(r => r.nctId === id)) result.unshift(t);
  });
  return result;
}

function loadLocal() {
  clearSavedTrialsCache();
  setState({ trials: readFromStorage(), owner: 'local', loaded: true, fresh: true });
}

async function loadServer(email: string, force = false) {
  if (!force && (loadingFor === email || (state.owner === email && state.fresh))) return;
  loadingFor = email;
  if (state.owner !== email) {
    state = { trials: [], owner: email, loaded: false, fresh: false };
    listeners.forEach(l => l());
  }
  try {
    const res = await fetch('/api/user/saved', { cache: 'no-store' });
    const data = await res.json();
    if (state.owner !== email) return; // user changed while loading
    if (!Array.isArray(data)) throw new Error(JSON.stringify(data));
    const trials: SavedTrial[] = data.map((d: any) => ({
      nctId: d.nctId,
      trial: d.trialData,
      savedAt: typeof d.savedAt === 'string' ? d.savedAt : new Date(d.savedAt).toISOString(),
      notes: d.notes ?? '',
    }));
    setState({ trials: applyPending(trials), owner: email, loaded: true, fresh: true });
  } catch (err) {
    console.warn('[FindMyTrial] Could not load saved trials', err);
    if (state.owner === email) setState({ ...state, loaded: true });
  } finally {
    if (loadingFor === email) loadingFor = null;
  }
}

export function useSavedTrials() {
  const { data: session, status } = useSession();
  const email = session?.user?.email ?? null;
  const current = useSyncExternalStore(subscribe, () => state, () => EMPTY);

  // Load once per user (keyed on email, not the session object, which changes
  // identity whenever next-auth refetches the session).
  useEffect(() => {
    primeFromCache();
    if (status === 'loading') return;
    if (email) loadServer(email);
    else if (state.owner !== 'local') loadLocal();
  }, [email, status]);

  // Sync across browser tabs (signed-out users only)
  useEffect(() => {
    if (email) return;
    function handleStorageEvent(e: StorageEvent) {
      if (e.key === STORAGE_KEY) loadLocal();
    }
    window.addEventListener('storage', handleStorageEvent);
    return () => window.removeEventListener('storage', handleStorageEvent);
  }, [email]);

  const save = useCallback((nctId: string, trial: TrialData) => {
    const list = email ? state.trials : readFromStorage();
    if (list.some(s => s.nctId === nctId)) return false; // already saved
    if (list.length >= MAX_SAVED) return false;          // limit reached

    const entry: SavedTrial = { nctId, trial, savedAt: new Date().toISOString(), notes: '' };
    const updated = [entry, ...list];

    if (!email) {
      writeToStorage(updated);
      setState({ trials: updated, owner: 'local', loaded: true, fresh: true });
      return true;
    }

    pendingRemoves.delete(nctId);
    pendingSaves.set(nctId, entry);
    setState({ ...state, trials: updated });

    fetch('/api/user/saved', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nctId, trialData: trial }),
    })
      .then(res => {
        if (!res.ok) throw new Error(`Save failed (${res.status})`);
      })
      .catch(err => {
        console.error('[FindMyTrial]', err);
        // Roll back so the UI doesn't claim it's saved when it isn't.
        if (state.owner === email) {
          setState({ ...state, trials: state.trials.filter(s => s.nctId !== nctId) });
        }
      })
      .finally(() => {
        if (pendingSaves.get(nctId) === entry) pendingSaves.delete(nctId);
      });
    return true;
  }, [email]);

  const remove = useCallback((nctId: string) => {
    if (!email) {
      const updated = readFromStorage().filter(s => s.nctId !== nctId);
      writeToStorage(updated);
      setState({ trials: updated, owner: 'local', loaded: true, fresh: true });
      return;
    }

    const removed = state.trials.find(s => s.nctId === nctId);
    pendingSaves.delete(nctId);
    pendingRemoves.add(nctId);
    setState({ ...state, trials: state.trials.filter(s => s.nctId !== nctId) });

    fetch(`/api/user/saved?nctId=${encodeURIComponent(nctId)}`, { method: 'DELETE' })
      .then(res => {
        if (!res.ok) throw new Error(`Remove failed (${res.status})`);
      })
      .catch(err => {
        console.error('[FindMyTrial]', err);
        if (removed && state.owner === email && !state.trials.some(s => s.nctId === nctId)) {
          setState({ ...state, trials: [removed, ...state.trials] });
        }
      })
      .finally(() => pendingRemoves.delete(nctId));
  }, [email]);

  // While the session is still loading, trust the cached list. Once it has
  // loaded, only show a list that belongs to the current user.
  const ownerMatches = status === 'loading'
    ? current.owner !== null
    : current.owner === (email ?? 'local');
  const isLoaded = current.loaded && ownerMatches;
  const savedTrials = ownerMatches ? current.trials : [];

  const isSaved = useCallback(
    (nctId: string) => savedTrials.some(s => s.nctId === nctId),
    [savedTrials]
  );

  return { savedTrials, save, remove, isSaved, isLoaded };
}
