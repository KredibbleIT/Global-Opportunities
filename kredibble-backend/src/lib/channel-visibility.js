import { CommunityMembership } from '../models/Community.js';
import { evictOutsidersFromChannelRoom } from '../socket.js';

/**
 * Switches a channel between public and private (GOD-T128). A private channel can only be found and read by its members, and joining it needs
 * approval; a public one is open to anyone. Sets the fields only: save the channel, then call `settleVisibilitySwitch`.
 * @param {import('mongoose').Document} channel
 * @param {'public'|'private'|undefined} visibility
 * @param {boolean} [requiresApproval] a choice the caller made; otherwise it follows the new visibility
 * @returns {string|null} "public to private" when it changed, else null
 */
export const switchVisibility = (channel, visibility, requiresApproval) => {
  const previous = channel.visibility;
  if (!visibility || visibility === previous) return null;
  channel.visibility = visibility;
  channel.requiresApproval = requiresApproval ?? visibility === 'private';
  return `${previous} to ${visibility}`;
};

/**
 * Brings the people of a channel in line with its new visibility. Now private: anyone reading along who is not a member is taken out of the live
 * chat. Now open to all: people who were waiting for approval are let in, since nobody has to ask any more.
 */
export const settleVisibilitySwitch = async (channel, reviewerId) => {
  if (channel.visibility === 'private') {
    await evictOutsidersFromChannelRoom(channel);
  } else if (!channel.requiresApproval) {
    await CommunityMembership.updateMany(
      { channelId: channel._id, status: 'pending' },
      { $set: { status: 'active', reviewedBy: reviewerId, reviewedAt: new Date() } },
    );
  }
};
