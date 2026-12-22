import { applicantSummary, forgetApplicantProfiles, loadApplicantProfiles, readApplicantProfiles } from '../src/lib/applicant-profiles';
import { authStore } from '../src/constants/authStore';
import { getApplicants, type PublicExpert } from '../src/lib/api';

const profile = (extra: Partial<PublicExpert> = {}): PublicExpert => ({
  id: 'p1', name: 'Ama Demo', profession: 'Data Analyst', verified: false, city: 'Accra', country: 'Ghana', location: 'Accra, Ghana',
  bio: '', technicalSkills: [], rating: 0, ratingCount: 0, contact: {}, ...extra,
});
const reply = (data: unknown, extra: object = {}) => ({ ok: true, status: 200, json: async () => ({ data, ...extra }) });

describe('what an applicant card says', () => {
  it('uses the profile, because an application carries no name of its own', () => {
    expect(applicantSummary({ id: '1' }, profile({ university: 'Demo University' }))).toEqual({
      name: 'Ama Demo', detail: 'Data Analyst · Demo University', image: undefined, verified: false,
    });
    expect(applicantSummary({ id: '1' }, profile()).detail).toBe('Data Analyst · Accra, Ghana');
    // What the server puts there when the person has not said.
    expect(applicantSummary({ id: '1' }, profile({ profession: 'Opportunity Seeker', location: '' })).detail).toBe('');
  });

  it('calls someone verified only when the server does', () => {
    expect(applicantSummary({ id: '1' }, profile()).verified).toBe(false);
    expect(applicantSummary({ id: '1' }, undefined).verified).toBe(false);
    expect(applicantSummary({ id: '1' }, null).verified).toBe(false);
    expect(applicantSummary({ id: '1' }, profile({ verified: true })).verified).toBe(true);
  });

  it('says when a profile is loading or could not be read', () => {
    expect(applicantSummary({ id: '1' }, undefined).name).toBe('Loading…');
    expect(applicantSummary({ id: '1', name: 'Kofi' }, undefined).name).toBe('Kofi');
    expect(applicantSummary({ id: '1' }, null)).toMatchObject({ name: 'Applicant', detail: 'We could not load this profile.' });
  });
});

describe('reading profiles', () => {
  const originalFetch = global.fetch;
  beforeEach(forgetApplicantProfiles);
  afterEach(() => { global.fetch = originalFetch; });

  it('reads each once, and asks again only for one that failed', async () => {
    const asked: string[] = [];
    let broken = true;
    global.fetch = jest.fn(async (url: any) => {
      const id = String(url).split('/').pop() as string;
      asked.push(id);
      return id === 'b' && broken ? { ok: false, status: 500, json: async () => ({ error: { message: 'x' } }) } : reply(profile({ id }));
    }) as any;
    await loadApplicantProfiles(['a', 'b']);
    expect(readApplicantProfiles()).toMatchObject({ a: { id: 'a' }, b: null });
    broken = false;
    await loadApplicantProfiles(['a', 'b']);
    expect(asked).toEqual(['a', 'b', 'b']);
    expect(readApplicantProfiles().b).toMatchObject({ id: 'b' });
  });

  it('forgets them when someone else signs in', async () => {
    global.fetch = jest.fn(async () => reply(profile())) as any;
    await loadApplicantProfiles(['a']);
    authStore.setSession('t', { id: 'someone-else', name: 'X', email: 'x@example.test', role: 'hirer' });
    expect(readApplicantProfiles()).toEqual({});
    authStore.clearSession();
  });

  it('reads every applicant of a post, not only the first page', async () => {
    global.fetch = jest.fn(async (url: any) =>
      String(url).includes('page=2') ? reply([{ id: 'late' }], { pagination: { pages: 2 } }) : reply([{ id: 'first' }], { pagination: { pages: 2 } })) as any;
    expect((await getApplicants('post')).map((applicant) => applicant.id)).toEqual(['first', 'late']);
  });
});
