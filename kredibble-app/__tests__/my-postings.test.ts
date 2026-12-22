import { authStore } from '../src/constants/authStore';
import { isOwnPosting, livePostingCount, loadMyPostings, toPosting } from '../src/lib/my-postings';

const ME = 'user-1';
const reply = (data: unknown, pages = 1) => ({ ok: true, status: 200, json: async () => ({ data, pagination: { pages } }) });

describe('employer posts', () => {
  const originalFetch = global.fetch;
  beforeEach(() => {
    authStore.clearSession();
    authStore.user = { id: ME, name: 'Demo', email: 'demo@example.test', role: 'hirer' };
  });
  afterEach(() => {
    global.fetch = originalFetch;
    authStore.clearSession();
  });

  it('recognises a post by its author or company, whatever shape the owner comes in', () => {
    const owner = { userId: ME, companyId: 'company-1' };
    expect(isOwnPosting({ createdBy: ME }, owner)).toBe(true);
    expect(isOwnPosting({ createdBy: { _id: ME } }, owner)).toBe(true);
    expect(isOwnPosting({ hirerId: ME }, owner)).toBe(true);
    expect(isOwnPosting({ hirerId: 'company-1' }, owner)).toBe(true);
    expect(isOwnPosting({ hirerId: { _id: 'company-9', userId: ME } }, owner)).toBe(true);
    expect(isOwnPosting({ createdBy: 'staff', hirerId: 'company-2' }, owner)).toBe(false);
    expect(isOwnPosting({}, owner)).toBe(false);
  });

  it('claims nothing when the owner is not known', () => {
    expect(isOwnPosting({ createdBy: undefined }, {})).toBe(false);
    expect(isOwnPosting({ createdBy: 'staff' }, {})).toBe(false);
  });

  it('keeps only own posts from every page, and asks for applicants of those only', async () => {
    const asked: string[] = [];
    global.fetch = jest.fn(async (url: any) => {
      const path = String(url);
      asked.push(path);
      if (path.includes('/applicants')) return reply([{ id: 'a1', status: 'Applied' }]);
      return path.includes('page=2') ? reply([{ id: 'mine', title: 'Mine', createdBy: ME }], 2) : reply([{ id: 'other', title: 'Theirs', createdBy: 'staff' }], 2);
    }) as any;

    const posts = await loadMyPostings();
    expect(posts.map((post) => post.id)).toEqual(['mine']);
    expect(posts[0].applicantsCount).toBe(1);
    expect(authStore.opportunities.map((post) => post.id)).toEqual(['mine']);
    expect(asked.filter((path) => path.includes('/applicants'))).toHaveLength(1);
  });

  it('rejects when the posts cannot be loaded, so the screen does not say there are none', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 500, json: async () => ({ error: { message: 'Server error' } }) })) as any;
    await expect(loadMyPostings()).rejects.toThrow();
  });

  it('counts only approved posts as live', () => {
    expect(livePostingCount([{ moderationStatus: 'published' }, { moderationStatus: 'approved' }, { moderationStatus: 'pending' }, { moderationStatus: 'rejected' }, {}])).toBe(2);
  });

  it('keeps every field of the listing for the edit form and invents no location', () => {
    const post = toPosting({ _id: 'x', title: 'Analyst', type: 'scholarship', deadline: '2027-01-01', company: 'Acme' });
    expect(post).toMatchObject({ id: 'x', type: 'scholarship', deadline: '2027-01-01', location: '', initial: 'A' });
  });
});
