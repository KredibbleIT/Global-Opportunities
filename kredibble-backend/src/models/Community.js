import mongoose from 'mongoose';

const channelSchema = new mongoose.Schema({
  hirerId: { type: mongoose.Schema.Types.ObjectId, ref: 'HirerAccount', index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  name: { type: String, required: true, index: true },
  owner: { type: String, default: 'Public' },
  category: { type: String, required: true, index: true },
  followers: String,
  postsCount: { type: Number, default: 0 },
  status: { type: String, default: 'active', index: true },
  avatar: { type: String },
  bio: { type: String },
  visibility: { type: String, enum: ['public', 'private'], default: 'public', index: true },
  // BE-023: stakeholder segments this channel is visible to. 'general'
  // channels are visible to everyone; 'ambassador' channels only to the
  // ambassador segment (plus channel members, the creator and admins).
  // An ambassador always belongs to the general community too, so
  // ['general'] is visible to every signed-in caller.
  segments: { type: [{ type: String, enum: ['general', 'ambassador'] }], default: ['general'], index: true },
  requiresApproval: { type: Boolean, default: false },
  // Channel setting (like WhatsApp's group settings): whether members may reply to new posts. A post can still override it.
  membersCanReply: { type: Boolean, default: true },
  memberIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], // Legacy member records
  pinnedPostId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChannelPost', default: null },
}, { timestamps: true });

// SEC-031: Text index for search on name, category
channelSchema.index({ name: 'text', category: 'text' });
channelSchema.index({ status: 1, createdAt: -1 });
channelSchema.index({ visibility: 1, status: 1 });

const communityMembershipSchema = new mongoose.Schema({
  channelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Channel', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  role: { type: String, enum: ['member', 'admin'], default: 'member' },
  status: { type: String, enum: ['pending', 'active', 'removed', 'banned'], default: 'pending', index: true },
  application: {
    message: String,
    answers: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
  bannedReason: String,
}, { timestamps: true });

communityMembershipSchema.index({ channelId: 1, userId: 1 }, { unique: true });

const channelPostSchema = new mongoose.Schema({
  channelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Channel', required: true, index: true },
  authorName: { type: String, required: true, index: true },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  // GOD-T89: a post with pictures or a video can go without text.
  body: { type: String, required() { return !(this.images?.length || this.bannerImage || this.videoUrl); }, default: '' },
  title: { type: String, index: true },
  bannerImage: { type: String },
  // GOD-T89: up to four pictures the author uploaded (POST /upload?purpose=post-images), and a video link (YouTube, Vimeo or a file).
  images: { type: [String], default: [] },
  videoUrl: { type: String },
  link: { type: String },
  linkText: { type: String },
  hasRespondButton: { type: Boolean, default: false },
  // Old field, never written by people any more: reactions live in ChannelPostReaction (one per person per post).
  reactions: { type: mongoose.Schema.Types.Mixed, default: [] },
  // GOD-T89: kept on the post so the feed shows them without counting. Views count each signed-in person once.
  viewCount: { type: Number, default: 0 },
  responseCount: { type: Number, default: 0 },
  date: String,
  flagged: { type: Boolean, default: false },
  pinnedAt: { type: Date, default: null },
  pinnedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

// SEC-031: Text index for search on title, body
channelPostSchema.index({ title: 'text', body: 'text' });
channelPostSchema.index({ channelId: 1, createdAt: -1 });
channelPostSchema.index({ channelId: 1, flagged: 1, createdAt: -1 });
channelPostSchema.index({ flagged: 1, createdAt: -1 });

// GOD-T89: what people do with a feed post. One reaction and one view per person per post; responses are the post's replies.
const channelPostReactionSchema = new mongoose.Schema({
  postId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChannelPost', required: true },
  channelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Channel', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  emoji: { type: String, required: true },
}, { timestamps: true });
channelPostReactionSchema.index({ postId: 1, userId: 1 }, { unique: true });

const channelPostViewSchema = new mongoose.Schema({
  postId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChannelPost', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
}, { timestamps: true });
channelPostViewSchema.index({ postId: 1, userId: 1 }, { unique: true });

const channelPostResponseSchema = new mongoose.Schema({
  postId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChannelPost', required: true },
  channelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Channel', required: true },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  authorName: { type: String, required: true },
  body: { type: String, required: true, maxlength: 1000 },
}, { timestamps: true });
channelPostResponseSchema.index({ postId: 1, createdAt: 1 });

// A deleted post takes its reactions, views and responses with it, whichever route deleted it (admin, owner or the generic API).
channelPostSchema.post('findOneAndDelete', async (post) => {
  if (!post) return;
  await Promise.all([
    mongoose.model('ChannelPostReaction').deleteMany({ postId: post._id }),
    mongoose.model('ChannelPostView').deleteMany({ postId: post._id }),
    mongoose.model('ChannelPostResponse').deleteMany({ postId: post._id }),
  ]);
});

// A persisted group-chat message (distinct from ChannelPost, which is a feed post).
const channelMessageSchema = new mongoose.Schema({
  channelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Channel', required: true, index: true },
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  senderName: { type: String, required: true },
  senderRole: { type: String, enum: ['seeker', 'hirer', 'admin'], required: true },
  // A picture post may have no text (the text is then its caption, which can be empty).
  body: { type: String, required() { return !this.imageUrl; }, default: '', maxlength: 2000 },
  imageUrl: { type: String, maxlength: 500 },
  // null = an announcement; otherwise the announcement this message replies to.
  parentId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChannelMessage', default: null, index: true },
  allowReplies: { type: Boolean, default: false },
  // Kept on the message so the channel shows it without counting. Each member counts once; the sender's own views do not count.
  viewCount: { type: Number, default: 0 },
}, { timestamps: true });
channelMessageSchema.index({ channelId: 1, createdAt: -1 });

// What members do with a channel announcement, as on a WhatsApp channel: one reaction and one view per person per message.
const channelMessageReactionSchema = new mongoose.Schema({
  messageId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChannelMessage', required: true },
  channelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Channel', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  emoji: { type: String, required: true },
}, { timestamps: true });
channelMessageReactionSchema.index({ messageId: 1, userId: 1 }, { unique: true });

const channelMessageViewSchema = new mongoose.Schema({
  messageId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChannelMessage', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
}, { timestamps: true });
channelMessageViewSchema.index({ messageId: 1, userId: 1 }, { unique: true });

// A deleted message takes its reactions and views with it.
channelMessageSchema.post('findOneAndDelete', async (message) => {
  if (!message) return;
  await Promise.all([
    mongoose.model('ChannelMessageReaction').deleteMany({ messageId: message._id }),
    mongoose.model('ChannelMessageView').deleteMany({ messageId: message._id }),
  ]);
});

// How far each person has read a channel (GOD-T120), for the number beside it in the app.
const channelReadSchema = new mongoose.Schema({
  channelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Channel', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  lastReadAt: { type: Date, required: true },
}, { timestamps: true });
channelReadSchema.index({ userId: 1, channelId: 1 }, { unique: true });

const reportSchema = new mongoose.Schema({
  targetType: { type: String, required: true, index: true }, // e.g. post, profile
  targetLabel: { type: String, index: true },
  reporterName: { type: String, index: true },
  reason: { type: String, required: true, index: true },
  details: { type: String, index: true },
  date: String,
  status: { type: String, default: 'open', index: true },
  linkedChannelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Channel', index: true },
}, { timestamps: true });

// SEC-031: Text index for search on reason, details
reportSchema.index({ reason: 'text', details: 'text' });

export const Channel = mongoose.model('Channel', channelSchema);
export const ChannelPost = mongoose.model('ChannelPost', channelPostSchema);
export const ChannelPostReaction = mongoose.model('ChannelPostReaction', channelPostReactionSchema);
export const ChannelPostView = mongoose.model('ChannelPostView', channelPostViewSchema);
export const ChannelPostResponse = mongoose.model('ChannelPostResponse', channelPostResponseSchema);
export const ChannelMessage = mongoose.model('ChannelMessage', channelMessageSchema);
export const ChannelMessageReaction = mongoose.model('ChannelMessageReaction', channelMessageReactionSchema);
export const ChannelMessageView = mongoose.model('ChannelMessageView', channelMessageViewSchema);
export const ChannelRead = mongoose.model('ChannelRead', channelReadSchema);
export const CommunityMembership = mongoose.model('CommunityMembership', communityMembershipSchema);
export const Report = mongoose.model('Report', reportSchema);