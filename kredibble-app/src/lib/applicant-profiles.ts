import { useEffect, useSyncExternalStore } from 'react';
import { authStore } from '../constants/authStore';
import { getApplicantProfile, type PublicExpert } from './api';

/** An applicant's profile: undefined while it loads, null when it could not be read. */
export type ApplicantProfile = PublicExpert | null | undefined;

type ApplicantRecord = { id: string; name?: string };

// Profiles read since the app opened, by application id. The server limits how many requests a person may make, so each is read once.
let profiles: Record<string, PublicExpert | null> = {};
const asked = new Set<string>();
const listeners = new Set<() => void>();
const publish = (id: string, profile: PublicExpert | null) => {
  profiles = { ...profiles, [id]: profile };
  listeners.forEach((listener) => listener());
};

/** Reads the profiles of these applicants that have not been read yet. One that fails is asked for again the next time it is needed. */
export async function loadApplicantProfiles(ids: string[]): Promise<void> {
  await Promise.all(
    ids.filter((id) => id && !asked.has(id)).map(async (id) => {
      asked.add(id);
      try {
        publish(id, await getApplicantProfile(id));
      } catch {
        asked.delete(id);
        publish(id, null);
      }
    }),
  );
}

/** Forgets every profile. */
export function forgetApplicantProfiles(): void {
  profiles = {};
  asked.clear();
  listeners.forEach((listener) => listener());
}

// The profiles belong to the employer who may read them: forget them when that person signs out.
let owner = authStore.user?.id;
authStore.subscribe(() => {
  if (authStore.user?.id === owner) return;
  owner = authStore.user?.id;
  forgetApplicantProfiles();
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export const readApplicantProfiles = () => profiles;

/** The profiles of the applicants on screen, by application id. */
export function useApplicantProfiles(ids: string[]): Record<string, ApplicantProfile> {
  const current = useSyncExternalStore(subscribe, readApplicantProfiles, readApplicantProfiles);
  const key = ids.join(',');
  useEffect(() => {
    void loadApplicantProfiles(key ? key.split(',') : []);
  }, [key]);
  return current;
}

/** Text the server fills in for a person who has not said (see profile-completion.js there); it says nothing about them. */
const PLACEHOLDER = /^(not specified|opportunity seeker|n\/a|-)$/i;

/**
 * What an applicant's card says: only what the person's own profile holds. An application carries no name, job or photo of its own, and nobody
 * is called verified unless the server says so.
 */
export function applicantSummary(applicant: ApplicantRecord, profile: ApplicantProfile): { name: string; detail: string; image?: string; verified: boolean } {
  const name = profile?.name?.trim() || applicant.name?.trim() || (profile === undefined ? 'Loading…' : 'Applicant');
  if (profile === null) return { name, detail: 'We could not load this profile.', verified: false };
  return {
    name,
    detail: [profile?.profession, profile?.university || profile?.location].map((part) => part?.trim() ?? '').filter((part) => part && !PLACEHOLDER.test(part)).join(' · '),
    image: profile?.image,
    verified: profile?.verified === true,
  };
}
