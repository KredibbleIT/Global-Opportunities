import { Channel, CommunityMembership } from '../models/Community.js';
import { Notification } from '../models/Content.js';
import { User } from '../models/User.js';
import { emitToRoom } from '../socket.js';
import logger from './logger.js';
import { COMMUNITY_ALERT, sendAlert } from './alerts.js';
import { sendPushToUsers } from './push.js';

/**
 * Tells people about activity in their community channels (GOD-T120): members about a new announcement or post, and an author about a reply.
 * Everyone can turn it off in Manage notifications. It runs after the answer has gone out, and a failure is logged and never undoes a post.
 */

const BATCH_SIZE = 500;
const MAX_NOTICE_LENGTH = 180;
const running = new Set();

const inBackground = (job) => {
  const task = Promise.resolve()
    .then(job)
    .catch((error) => logger.error({ err: error.message }, 'Channel notifications could not be sent'))
    .finally(() => running.delete(task));
  running.add(task);
};

/** Resolves once every channel notification started so far has been sent. For tests. */
export const waitForChannelNotices = async () => {
  while (running.size > 0) await Promise.all([...running]);
};

const shorten = (text) => {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim();
  return line.length > MAX_NOTICE_LENGTH ? `${line.slice(0, MAX_NOTICE_LENGTH - 1).trimEnd()}…` : line;
};

/** Ids of the channel's people who want to hear about it: active members, its creator and older member records, but nobody who was banned. */
const interestedMembers = async (channel, authorId) => {
  const memberships = await CommunityMembership.find({ channelId: channel._id, status: { $in: ['active', 'banned', 'removed'] } }).select('userId status').lean();
  const out = new Set(memberships.filter((row) => row.status !== 'active').map((row) => String(row.userId)));
  const people = [...memberships.filter((row) => row.status === 'active').map((row) => row.userId), ...(channel.memberIds ?? []), channel.createdBy]
    .filter((id) => id && String(id) !== String(authorId) && !out.has(String(id)));
  if (people.length === 0) return [];
  return User.find({
    _id: { $in: people },
    // Staff accounts are left out: they follow the channels in the admin dashboard.
    $or: Object.entries(COMMUNITY_ALERT).map(([role, key]) => ({ role, [`notificationPreferences.alerts.${key}`]: { $ne: false } })),
  }).distinct('_id');
};

/**
 * Tells a channel's members about a new announcement or post.
 * @param {{ channel: object, authorId: unknown, authorName?: string, text?: string }} news
 */
export const announceToMembers = ({ channel, authorId, authorName, text }) => inBackground(async () => {
  const userIds = await interestedMembers(channel, authorId);
  if (userIds.length === 0) return;
  const title = channel.name;
  const message = shorten(`${authorName || 'Someone'}${text?.trim() ? `: ${text}` : ' shared something new'}`);
  const sentAt = new Date();
  for (let start = 0; start < userIds.length; start += BATCH_SIZE) {
    const batch = userIds.slice(start, start + BATCH_SIZE);
    const saved = await Notification.insertMany(batch.map((userId) => ({ title, message, type: 'channel', audience: 'user', userId, isActive: true, sentAt })), { ordered: false });
    for (const notice of saved) emitToRoom(`user_${notice.userId}`, 'notification', { id: String(notice._id), type: 'channel', title, message });
    await sendPushToUsers(batch, { title, body: message, data: { type: 'channel', channelId: String(channel._id) } });
  }
});

/**
 * Tells the author of an announcement or post that someone replied.
 * @param {{ channelId: unknown, authorId: unknown, replierId: unknown, replierName?: string, text: string }} reply
 */
export const announceReply = ({ channelId, authorId, replierId, replierName, text }) => {
  if (!authorId || String(authorId) === String(replierId)) return;
  inBackground(async () => {
    const channel = await Channel.findById(channelId).select('name').lean();
    if (!channel) return;
    await sendAlert(authorId, COMMUNITY_ALERT, { title: channel.name, message: shorten(`${replierName || 'Someone'} replied to you: ${text}`), type: 'channel' });
  });
};
