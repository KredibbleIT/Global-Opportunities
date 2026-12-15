import { useEffect, useSyncExternalStore } from 'react';
import { authStore } from '../constants/authStore';
import { request } from './api';

/**
 * How well the signed-in seeker's CV fits each listing (GET /users/me/matches). The server does the scoring; a listing that does
 * not fit, or any listing when there is no CV, has no score and shows no badge.
 */
export type MatchState = { status: 'no_cv' | 'unreadable' | 'ready'; scores: Record<string, number> };

const NONE: MatchState = { status: 'no_cv', scores: {} };
const STALE_AFTER_MS = 60_000;

let state = NONE;
let owner = '';
let loadedAt = 0;
let loading = false;
const listeners = new Set<() => void>();

const publish = (next: MatchState) => {
  state = next;
  listeners.forEach((listener) => listener());
};

/** Who the scores belong to: the account and the CV it has now, so a new CV is scored again. Empty when there is nothing to score. */
const currentOwner = () => {
  const user = authStore.user;
  const resumeUrl = (user?.seeker as { resumeUrl?: string } | undefined)?.resumeUrl;
  return user?.role === 'seeker' && resumeUrl ? `${user.id}|${resumeUrl}` : '';
};

const load = async () => {
  const askedFor = owner;
  if (!askedFor || loading) return;
  loading = true;
  try {
    const result = await request<MatchState>('/users/me/matches');
    if (askedFor === owner && result?.scores) {
      loadedAt = Date.now();
      publish(result);
    }
  } catch {
    // Keep what is shown; the next screen that asks tries again.
  } finally {
    loading = false;
    if (askedFor !== owner) void load();
  }
};

const sync = () => {
  const next = currentOwner();
  if (next === owner) return;
  owner = next;
  loadedAt = 0;
  publish(NONE);
  void load();
};
authStore.subscribe(sync);
sync();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const read = () => state;

/** The scores, refreshed when a screen opens and they are more than a minute old (new listings get posted). */
export function useMatches(): MatchState {
  const current = useSyncExternalStore(subscribe, read, read);
  useEffect(() => {
    if (Date.now() - loadedAt > STALE_AFTER_MS) void load();
  }, []);
  return current;
}

/** Best match first; listings without a score keep their order, after the scored ones. */
export const byMatch = <T extends { id: string | number }>(items: T[], scores: Record<string, number>): T[] =>
  [...items].sort((a, b) => (scores[String(b.id)] ?? 0) - (scores[String(a.id)] ?? 0));
