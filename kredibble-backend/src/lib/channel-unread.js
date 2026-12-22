import mongoose from 'mongoose';
import { ChannelMessage, ChannelPost, ChannelRead, CommunityMembership } from '../models/Community.js';

/**
 * The number beside a channel in the app (GOD-T120): announcements and posts by other people since this person last read the channel. A
 * person has read a channel up to the newest item that came on their screen, which the app already reports to count views. Replies are not
 * counted, as on a WhatsApp channel.
 */

/** Remembers that the person has read the channel up to `readAt`; an earlier time never moves it back. */
export const markChannelRead = (channelId, userId, readAt) =>
  ChannelRead.updateOne({ channelId, userId }, { $max: { lastReadAt: readAt } }, { upsert: true });

/**
 * Marks the channel read up to the newest of these items (messages or posts of that channel).
 * @param {{ Model: mongoose.Model, channelId: mongoose.Types.ObjectId, ids: string[], userId: string }} input
 */
export const markReadUpTo = async ({ Model, channelId, ids, userId }) => {
  const newest = await Model.findOne({ _id: { $in: ids }, channelId }).sort({ createdAt: -1 }).select('createdAt').lean();
  if (newest) await markChannelRead(channelId, userId, newest.createdAt);
};

const countSince = async (Model, authorField, channelStarts, userId, extra = {}) => {
  const rows = await Model.aggregate([
    { $match: { $or: channelStarts.map(({ channelId, since }) => ({ channelId, createdAt: { $gt: since } })), [authorField]: { $ne: userId }, ...extra } },
    { $group: { _id: '$channelId', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row.count]));
};

/**
 * How many unread items each channel has for this person. Someone who has not opened a channel yet counts from the moment they joined it (or
 * from its creation, for its creator and members from before memberships existed), so a newcomer does not start with its whole history.
 * @param {Array<{ _id: mongoose.Types.ObjectId, createdAt: Date }>} channels channels the person follows
 * @param {string} userId
 * @returns {Promise<Map<string, number>>} by channel id
 */
export const unreadCounts = async (channels, userId) => {
  if (channels.length === 0) return new Map();
  const me = new mongoose.Types.ObjectId(String(userId));
  const channelId = { $in: channels.map((channel) => channel._id) };
  const [reads, memberships] = await Promise.all([
    ChannelRead.find({ channelId, userId: me }).select('channelId lastReadAt').lean(),
    CommunityMembership.find({ channelId, userId: me, status: 'active' }).select('channelId reviewedAt createdAt').lean(),
  ]);
  const readAt = new Map(reads.map((row) => [String(row.channelId), row.lastReadAt]));
  const joinedAt = new Map(memberships.map((row) => [String(row.channelId), row.reviewedAt ?? row.createdAt]));
  const starts = channels.map((channel) => {
    const id = String(channel._id);
    return { channelId: channel._id, since: readAt.get(id) ?? joinedAt.get(id) ?? channel.createdAt ?? new Date(0) };
  });
  const [messages, posts] = await Promise.all([
    countSince(ChannelMessage, 'senderId', starts, me, { parentId: null }),
    countSince(ChannelPost, 'authorId', starts, me),
  ]);
  return new Map(channels.map(({ _id }) => [String(_id), (messages.get(String(_id)) ?? 0) + (posts.get(String(_id)) ?? 0)]));
};
