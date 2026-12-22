import mongoose from 'mongoose';
import { ChannelMessage, ChannelMessageReaction, ChannelMessageView } from '../models/Community.js';
import { emitToRoom } from '../socket.js';
import { POST_REACTIONS } from './channel-posts.js';
import { markReadUpTo } from './channel-unread.js';

/**
 * Reactions and views on channel announcements, as on a WhatsApp channel. Everyone who can read the channel sees each announcement's
 * reaction totals and view count; each person has one reaction per announcement and counts once as a viewer. Replies have neither.
 */

const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));

const sortReactions = (reactions) =>
  reactions.sort((a, b) => b.count - a.count || POST_REACTIONS.indexOf(a.emoji) - POST_REACTIONS.indexOf(b.emoji));

/**
 * Reaction totals for a set of messages, and which one the caller picked.
 * @param {Array<string|mongoose.Types.ObjectId>} messageIds
 * @param {string} [userId] - the signed-in caller, if any
 * @returns {Promise<Map<string, { reactions: Array<{ emoji: string, count: number }>, myReaction: string|null }>>}
 */
export async function messageReactionSummaries(messageIds, userId) {
  const ids = messageIds.map(toObjectId);
  const [totals, mine] = await Promise.all([
    ChannelMessageReaction.aggregate([
      { $match: { messageId: { $in: ids } } },
      { $group: { _id: { messageId: '$messageId', emoji: '$emoji' }, count: { $sum: 1 } } },
    ]),
    userId ? ChannelMessageReaction.find({ messageId: { $in: ids }, userId }).select('messageId emoji').lean() : [],
  ]);
  const summaries = new Map(ids.map((id) => [String(id), { reactions: [], myReaction: null }]));
  for (const row of totals) summaries.get(String(row._id.messageId))?.reactions.push({ emoji: row._id.emoji, count: row.count });
  for (const summary of summaries.values()) sortReactions(summary.reactions);
  for (const row of mine) summaries.get(String(row.messageId)).myReaction = row.emoji;
  return summaries;
}

/**
 * Adds reaction totals and the caller's reaction to chat messages (client objects with `id`).
 * @param {object[]} messages
 * @param {string} [userId]
 */
export async function withMessageEngagement(messages, userId) {
  if (messages.length === 0) return messages;
  const summaries = await messageReactionSummaries(messages.map((message) => message.id), userId);
  return messages.map((message) => ({ ...message, ...summaries.get(String(message.id)) }));
}

/**
 * Sets the caller's reaction on an announcement (replacing the one they had), or removes it when `emoji` is null. Everyone in the
 * channel gets the new totals over the socket (`chat_message_reactions`), without anyone's own choice.
 * @returns {Promise<{ reactions: Array<{ emoji: string, count: number }>, myReaction: string|null }>}
 */
export async function setMessageReaction({ message, userId, emoji }) {
  if (emoji) {
    await ChannelMessageReaction.updateOne(
      { messageId: message._id, userId },
      { $set: { emoji }, $setOnInsert: { channelId: message.channelId } },
      { upsert: true },
    );
  } else {
    await ChannelMessageReaction.deleteOne({ messageId: message._id, userId });
  }
  const summary = (await messageReactionSummaries([message._id], userId)).get(String(message._id));
  emitToRoom(`channel_${message.channelId}`, 'chat_message_reactions', {
    channelId: String(message.channelId),
    messageId: String(message._id),
    reactions: summary.reactions,
  });
  return summary;
}

/**
 * Records that the caller saw these announcements. Each person counts once per announcement, and the sender seeing their own does not.
 * The channel is then read up to the newest of them (GOD-T120).
 * @param {{ channelId: mongoose.Types.ObjectId, messageIds: string[], userId: string }} input
 * @returns {Promise<number>} how many new views were counted
 */
export async function recordMessageViews({ channelId, messageIds, userId }) {
  await markReadUpTo({ Model: ChannelMessage, channelId, ids: messageIds, userId });
  const messages = await ChannelMessage.find({ _id: { $in: messageIds }, channelId, parentId: null, senderId: { $ne: userId } }).select('_id').lean();
  if (messages.length === 0) return 0;
  const result = await ChannelMessageView.bulkWrite(
    messages.map((message) => ({
      updateOne: { filter: { messageId: message._id, userId }, update: { $setOnInsert: { messageId: message._id, userId } }, upsert: true },
    })),
    { ordered: false },
  );
  const indexes = Object.keys(result.upsertedIds ?? {}).map(Number);
  if (indexes.length > 0) {
    // upsertedIds are keyed by the position of the operation, which is the position of its message.
    await ChannelMessage.updateMany({ _id: { $in: indexes.map((index) => messages[index]._id) } }, { $inc: { viewCount: 1 } });
  }
  return indexes.length;
}

/** Finds an announcement (a top-level message) of a channel, or null. */
export const findAnnouncement = (channelId, messageId) => ChannelMessage.findOne({ _id: messageId, channelId, parentId: null });
