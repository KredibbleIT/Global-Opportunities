import type { Expert } from './mockExperts';
import { authStore } from './authStore';
import { getSavedItems, toggleSavedItem } from '../lib/api';

export interface SavedOpportunity {
  id: string;
  type: 'jobs' | 'internships' | 'events' | 'grants';
}

/** A profile with nothing filled in yet. Never sample data: a new person sees only what they have entered themselves. */
const blankProfile = (): Expert => ({
  id: '',
  name: '',
  profession: '',
  verified: false,
  website: '',
  location: '',
  country: '',
  city: '',
  email: '',
  phone: '',
  rating: 0,
  image: '',
  bio: '',
  professionalSummary: '',
  technicalSkills: [],
  softSkills: [],
  workExperience: [],
  education: [],
  projects: [],
  certifications: [],
  tools: [],
  experienceLevel: 'Entry Level',
});

/** The server keeps skill lists as JSON text; this reads either that or a real array. */
const toList = (value: unknown): string[] => {
  let list: unknown = value;
  if (typeof value === 'string') {
    try {
      list = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : [];
};

/** A list of objects kept as JSON text (or a real array) on the server: education, work experience, projects. Anything malformed is dropped. */
const toEntries = <T>(value: unknown, isEntry: (entry: Record<string, unknown>) => T | null): T[] => {
  let list: unknown = value;
  if (typeof value === 'string') {
    try {
      list = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
    .map(isEntry)
    .filter((entry): entry is T => entry !== null);
};

const str = (value: unknown) => (typeof value === 'string' ? value : '');

class ProfileStateStore {
  /** The signed-in seeker's own profile (see syncFromAuth). Blank when nobody is signed in. */
  user: Expert = blankProfile();
  saved: SavedOpportunity[] = [];
  private listeners: (() => void)[] = [];

  subscribe(listener: () => void) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  notify() {
    this.listeners.forEach(l => l());
  }

  /**
   * Builds the profile from the signed-in person: the name and email on the account plus what the server holds for their seeker profile.
   * Everything shown comes from the server, so it is the same on every phone. It is cleared when someone else signs in or the person signs
   * out, so nobody sees another person's (or sample) details.
   */
  syncFromAuth() {
    const account = authStore.user;
    if (!account || account.role !== 'seeker') {
      if (this.user.id) {
        this.user = blankProfile();
        this.saved = [];
        this.notify();
      }
      return;
    }
    const seeker = (account.seeker ?? {}) as Record<string, unknown>;
    const text = (value: unknown) => (typeof value === 'string' ? value : '');
    const kept = this.user.id === account.id ? this.user : blankProfile();
    const seekerLists = {
      education: toEntries(seeker.education, (e) => ({ degree: str(e.degree), institution: str(e.institution), duration: str(e.duration) })),
      workExperience: toEntries(seeker.workExperience, (e) => ({ role: str(e.role), company: str(e.company), location: str(e.location), duration: str(e.duration), bullets: toList(e.bullets) })),
      projects: toEntries(seeker.projects, (e) => ({ name: str(e.name), bullets: toList(e.bullets) })),
    };
    const city = text(seeker.city);
    const country = text(seeker.country);
    this.user = {
      ...kept,
      id: account.id,
      name: account.name,
      email: account.email,
      profession: text(seeker.profession),
      phone: text(seeker.phone),
      city,
      country,
      location: [city, country].filter(Boolean).join(', '),
      verified: seeker.verified === true,
      rating: typeof seeker.rating === 'number' ? seeker.rating : 0,
      bio: text(seeker.bio),
      professionalSummary: text(seeker.professionalSummary),
      technicalSkills: toList(seeker.technicalSkills),
      softSkills: toList(seeker.softSkills),
      tools: toList(seeker.tools),
      certifications: toList(seeker.certifications),
      ...seekerLists,
      resumeUrl: str(seeker.resumeUrl) || undefined,
      image: account.avatarUrl ?? '',
    };
    this.notify();
  }

  updateProfile(updatedUser: Partial<Expert>) {
    this.user = { ...this.user, ...updatedUser };
    this.notify();
  }

  /** Reads the saved list from the account, so every bookmark is right from the start, on any phone. False when it could not be read. */
  async loadSaved(): Promise<boolean> {
    const owner = authStore.user?.id;
    if (!owner) return true;
    try {
      const rows = await getSavedItems();
      if (authStore.user?.id !== owner || !Array.isArray(rows)) return true;
      this.saved = rows.map((row: any) => ({
        id: String(row.itemId),
        type: row.itemType === 'opportunities' ? 'jobs' : row.itemType,
      }));
      this.notify();
      return true;
    } catch {
      // Keep what is shown; the Saved screen loads the list again when it opens.
      return false;
    }
  }

  toggleSaved(id: string, type: 'jobs' | 'internships' | 'events' | 'grants') {
    // One item has one id wherever it is shown, so it is matched by id and removed under the name it was saved with.
    const existing = this.saved.filter(item => item.id === id);
    const before = this.saved;
    const added = { id, type };
    this.saved = existing.length > 0 ? this.saved.filter(item => item.id !== id) : [...this.saved, added];
    this.notify();

    if (!authStore.user?.id) return;
    const changes = existing.length > 0 ? existing : [added];
    Promise.all(changes.map(item => toggleSavedItem({ itemId: id, itemType: item.type === 'jobs' ? 'opportunities' : item.type })))
      .catch(() => {
        console.warn('Failed to persist bookmark to server');
        // Show what the account really holds, not what was tapped.
        this.saved = before;
        this.notify();
      });
  }

  isSaved(id: string, _type?: 'jobs' | 'internships' | 'events' | 'grants'): boolean {
    return this.saved.some(item => item.id === id);
  }

  deleteAccount() {
    console.log('Account deleted successfully');
    // Implement state reset or navigation behavior if needed
  }

  logout() {
    console.log('Logged out of account successfully');
  }
}

export const profileStore = new ProfileStateStore();

// Follow the signed-in person: sign-in, a refreshed profile, a new picture and sign-out all update the profile screens.
authStore.subscribe(() => profileStore.syncFromAuth());

// The saved list belongs to one account: load it when someone signs in, forget it when they leave.
let savedFor: string | undefined;
const syncSaved = () => {
  const owner = authStore.user?.id;
  if (owner === savedFor) return;
  savedFor = owner;
  profileStore.saved = [];
  profileStore.notify();
  void profileStore.loadSaved();
};
authStore.subscribe(syncSaved);
syncSaved();
profileStore.syncFromAuth();
