import { unreadLabel } from '../src/lib/channel-unread';

// GOD-T120: the number beside a channel. The server sends it for channels the person follows.
describe('unreadLabel', () => {
  it('shows the number, and 99+ when it would not fit', () => {
    expect(unreadLabel(1)).toBe('1');
    expect(unreadLabel(99)).toBe('99');
    expect(unreadLabel(100)).toBe('99+');
  });

  it('shows nothing when there is nothing new, or the server sent no number', () => {
    expect(unreadLabel(0)).toBeNull();
    expect(unreadLabel(undefined)).toBeNull();
    expect(unreadLabel(-1)).toBeNull();
    expect(unreadLabel('3' as unknown as number)).toBeNull();
  });
});
