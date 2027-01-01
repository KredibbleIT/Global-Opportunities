import { CommunityMembership } from '../models/Community.js';
import { HirerAccount } from '../models/Profiles.js';
import { User } from '../models/User.js';

/** The name on channels staff create, as the dashboard's "Create channel" stores it. */
export const DESK_OWNER = 'Global Opportunity Desk';
const DELETED_OWNER = 'Deleted account';
const UNKNOWN_OWNER = 'Not recorded';

// The model's default for `owner`. Channels made in the app never set one, so this means "nobody wrote it down", not a name.
const OWNER_NOT_SET = 'Public';

const idOf = (value) => (value ? String(value) : null);

/**
 * Who owns each channel and how many people follow it, for the dashboard. Both are worked out from the records that hold the
 * truth (the creator's account, the active memberships) instead of being copied onto the channel, where they would go stale.
 * One query per kind of record, however many channels there are.
 *
 * - owner: the name written on the channel, otherwise the creator: the company for a hirer, the person for a seeker, the desk
 *   for staff.
 * - memberCount: active members only, the same figure the app shows at the top of the channel.
 *
 * @param {Array<{ _id: unknown, owner?: string, createdBy?: unknown, hirerId?: unknown }>} channels
 * @returns {Promise<Map<string, { owner: string, memberCount: number }>>} by channel id
 */
export const channelSummaries = async (channels) => {
  const unnamed = channels.filter((channel) => !channel.owner || channel.owner === OWNER_NOT_SET);
  const creatorIds = [...new Set(unnamed.map((channel) => idOf(channel.createdBy)).filter(Boolean))];
  const accountIds = [...new Set(unnamed.map((channel) => idOf(channel.hirerId)).filter(Boolean))];

  const [counts, creators, accounts] = await Promise.all([
    CommunityMembership.aggregate([
      { $match: { channelId: { $in: channels.map((channel) => channel._id) }, status: 'active' } },
      { $group: { _id: '$channelId', count: { $sum: 1 } } },
    ]),
    creatorIds.length ? User.find({ _id: { $in: creatorIds } }).select('name role').lean() : [],
    creatorIds.length || accountIds.length
      ? HirerAccount.find({ $or: [{ userId: { $in: creatorIds } }, { _id: { $in: accountIds } }] }).select('userId companyName').lean()
      : [],
  ]);

  const countOf = new Map(counts.map((row) => [String(row._id), row.count]));
  const creatorOf = new Map(creators.map((user) => [String(user._id), user]));
  const companyOfUser = new Map(accounts.map((account) => [idOf(account.userId), account.companyName]));
  const companyOfAccount = new Map(accounts.map((account) => [String(account._id), account.companyName]));

  const ownerOf = (channel) => {
    if (channel.owner && channel.owner !== OWNER_NOT_SET) return channel.owner;
    const creatorId = idOf(channel.createdBy);
    if (!creatorId) return companyOfAccount.get(idOf(channel.hirerId)) || UNKNOWN_OWNER;
    const creator = creatorOf.get(creatorId);
    if (!creator || creator.role === 'deleted') return DELETED_OWNER;
    if (creator.role === 'admin') return DESK_OWNER;
    return (creator.role === 'hirer' && companyOfUser.get(creatorId)) || creator.name || UNKNOWN_OWNER;
  };

  return new Map(channels.map((channel) => [
    String(channel._id),
    { owner: ownerOf(channel), memberCount: countOf.get(String(channel._id)) ?? 0 },
  ]));
};
