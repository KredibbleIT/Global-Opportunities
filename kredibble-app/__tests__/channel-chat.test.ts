import { dayLabel, followersLabel, nextChannelReaction, withDayDividers, withMyReaction } from '../src/lib/channel-chat';
import type { ChatMessage } from '../src/lib/api';

// The channel screen, WhatsApp-channel style: date dividers, reactions that change on screen straight away, and the follower line.
const now = new Date(2026, 11, 15, 22, 0);
const post = (id: string, createdAt: Date, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id, channelId: 'c1', parentId: null, allowReplies: true, replyCount: 0, senderId: 'u1', senderName: 'Staging Admin',
  senderRole: 'admin', body: 'Hi', createdAt: createdAt.toISOString(), ...extra,
});

describe('channel screen', () => {
  it('labels days as Today, Yesterday, a date, and a date with the year', () => {
    expect(dayLabel(new Date(2026, 11, 15, 8, 0).toISOString(), now)).toBe('Today');
    expect(dayLabel(new Date(2026, 11, 14, 23, 59).toISOString(), now)).toBe('Yesterday');
    expect(dayLabel(new Date(2026, 11, 2, 10, 0).toISOString(), now)).toBe('2 Dec');
    expect(dayLabel(new Date(2025, 0, 9, 10, 0).toISOString(), now)).toBe('9 Jan 2025');
    expect(dayLabel('not a date', now)).toBe('');
  });

  it('puts one divider before the first post of each day', () => {
    const rows = withDayDividers([
      post('a', new Date(2026, 11, 14, 9)), post('b', new Date(2026, 11, 14, 18)), post('c', new Date(2026, 11, 15, 10)),
    ], now);
    expect(rows.map((row) => (row.kind === 'day' ? row.label : row.post.id))).toEqual(['Yesterday', 'a', 'b', 'Today', 'c']);
    expect(withDayDividers([], now)).toEqual([]);
  });

  it('adds, changes and takes back the reader\'s reaction before the server answers', () => {
    const start = { reactions: [{ emoji: '👍', count: 2 }], myReaction: null as string | null };
    const added = withMyReaction(start, '❤️');
    expect(added).toEqual({ reactions: [{ emoji: '👍', count: 2 }, { emoji: '❤️', count: 1 }], myReaction: '❤️' });
    const changed = withMyReaction(added, '👍');
    expect(changed).toEqual({ reactions: [{ emoji: '👍', count: 3 }], myReaction: '👍' });
    expect(withMyReaction(changed, null)).toEqual({ reactions: [{ emoji: '👍', count: 2 }], myReaction: null });
    expect(withMyReaction({ myReaction: null }, '🎉')).toEqual({ reactions: [{ emoji: '🎉', count: 1 }], myReaction: '🎉' });
  });

  it('tapping your own reaction takes it back; another one replaces it', () => {
    expect(nextChannelReaction({ myReaction: '👍' }, '👍')).toBeNull();
    expect(nextChannelReaction({ myReaction: '👍' }, '🙏')).toBe('🙏');
    expect(nextChannelReaction({ myReaction: null }, '💡')).toBe('💡');
  });

  it('says how many people follow the channel', () => {
    expect(followersLabel(1)).toBe('1 follower');
    expect(followersLabel(850)).toBe('850 followers');
    expect(followersLabel(1200)).toBe('1.2k followers');
    expect(followersLabel(undefined)).toBe('');
  });
});
