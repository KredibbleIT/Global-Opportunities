import { byMatch } from '../src/lib/matches';
import { authStore } from '../src/constants/authStore';
import { request } from '../src/lib/api';

jest.mock('../src/lib/api', () => ({ request: jest.fn(async () => ({ status: 'ready', scores: { b: 90 } })) }));
jest.mock('../src/constants/authStore', () => {
  let listener = () => {};
  const store: any = {
    user: null,
    subscribe: (next: () => void) => { listener = next; return () => {}; },
    change: (user: unknown) => { store.user = user; listener(); },
  };
  return { authStore: store };
});

const change = (user: unknown) => (authStore as any).change(user);

describe('CV match scores', () => {
  it('asks the server only for a seeker who has a CV', () => {
    change({ id: '1', role: 'seeker', seeker: {} });
    change({ id: '2', role: 'hirer' });
    expect(request).not.toHaveBeenCalled();
    change({ id: '1', role: 'seeker', seeker: { resumeUrl: 'cv.pdf' } });
    expect(request).toHaveBeenCalledWith('/users/me/matches');
  });

  it('puts the best match first and leaves unscored listings in their order', () => {
    expect(byMatch([{ id: 'a' }, { id: 'b' }, { id: 'c' }], { b: 90, c: 60 }).map((item) => item.id)).toEqual(['b', 'c', 'a']);
  });
});
