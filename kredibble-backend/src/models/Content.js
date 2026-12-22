import mongoose from 'mongoose';

const articleSchema = new mongoose.Schema({
  category: { type: String, required: true, index: true },
  title: { type: String, required: true, index: true },
  duration: String,
  summary: { type: String, required: true },
  content: { type: String, required: true },
  // GOD-T73: an article is a draft, published, or scheduled to publish itself at publishAt. A scheduled article is shown in the
  // app once publishAt has passed (articleReadScope), and the minute job (lib/article-scheduler.js) then marks it published.
  status: { type: String, enum: ['draft', 'scheduled', 'published'], default: 'draft', index: true },
  publishAt: { type: Date, default: null },
  bannerImage: String,
}, { timestamps: true });

articleSchema.pre('validate', function requirePublishTime() {
  if (this.status === 'scheduled' && !this.publishAt) {
    this.invalidate('publishAt', 'A scheduled article needs a date and time to publish.');
  }
});

articleSchema.index({ status: 1, publishAt: 1 });

// SEC-031: Text index for search on title, category
articleSchema.index({ title: 'text', category: 'text' });

const notificationSchema = new mongoose.Schema({
  title: { type: String, required: true, index: true },
  message: { type: String, required: true, index: true },
  audience: { type: String, required: true, index: true }, // e.g. seekers, hirers, all, both
  type: { type: String, default: 'general' },
  priority: { type: String, default: 'normal' },
  status: { type: String, enum: ['sent', 'scheduled', 'cancelled'], default: 'sent', index: true },
  scheduledFor: { type: Date, index: true },
  isActive: { type: Boolean, default: true, index: true },
  sentAt: { type: Date, default: Date.now, index: true },
  // Per-user notifications (for example an ambassador decision). Broadcasts leave this empty.
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  readAt: Date,
}, { timestamps: true });

// SEC-031: Compound index for notifications
notificationSchema.index({ createdAt: -1 });
notificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ status: 1, scheduledFor: 1 });
notificationSchema.index({ audience: 1, status: 1, sentAt: -1 });

// Who has read an admin broadcast. A broadcast belongs to a whole audience, so each person's "read" is its own row
// (a personal notification keeps using its own `readAt`).
const notificationReadSchema = new mongoose.Schema({
  notificationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Notification', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  readAt: { type: Date, default: Date.now },
}, { timestamps: false });
notificationReadSchema.index({ userId: 1, notificationId: 1 }, { unique: true });
notificationReadSchema.index({ notificationId: 1 });

export const NotificationRead = mongoose.model('NotificationRead', notificationReadSchema);
export const Article = mongoose.model('Article', articleSchema);
export const Notification = mongoose.model('Notification', notificationSchema);

// One row per day the "New opportunities" alert ran (its id is the day, YYYY-MM-DD), so it is sent once a day and the next one knows where to look back to.
const opportunityAlertRunSchema = new mongoose.Schema({
  _id: String,
  since: { type: Date, required: true },
  until: { type: Date, required: true },
  listings: { type: Number, default: 0 },
  people: { type: Number, default: 0 },
}, { timestamps: true });
export const OpportunityAlertRun = mongoose.model('OpportunityAlertRun', opportunityAlertRunSchema);

// SEC-138: one row per push Expo accepted. Expo reports whether the phone
// actually took it ("receipt") only later, so lib/push.js reads receipts for
// rows older than 15 minutes and deletes them. Expo keeps receipts for a day;
// rows nobody could check expire then.
const pushTicketSchema = new mongoose.Schema({
  ticketId: { type: String, required: true, unique: true },
  token: { type: String, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 },
});

export const PushTicket = mongoose.model('PushTicket', pushTicketSchema);

// BE-022: ingested news store (Insight Ghana, The African Journal).
// `externalId` (`<source>:<wordpressId>`) is stable across ingests so
// re-runs update instead of duplicating. `hidden` is staff-only and never
// overwritten by ingest (an admin hide decision always wins).
export const NEWS_SOURCES = Object.freeze(['insight_ghana', 'african_journal']);
// Articles the desk writes itself in the admin dashboard. They are never ingested, so they are not in NEWS_SOURCES.
export const OWN_NEWS_SOURCE = 'kredibble';
export const NEWS_FEED_SOURCES = Object.freeze([...NEWS_SOURCES, OWN_NEWS_SOURCE]);

const newsItemSchema = new mongoose.Schema({
  externalId: { type: String, required: true, unique: true, index: true },
  source: { type: String, required: true, enum: NEWS_FEED_SOURCES, index: true },
  title: { type: String, required: true, index: true },
  summary: { type: String, default: '' },
  content: { type: String, default: '' },
  link: { type: String, default: '' },
  imageUrl: { type: String, default: null },
  publishedAt: { type: Date, index: true },
  hidden: { type: Boolean, default: false, index: true },
  hiddenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  hiddenAt: { type: Date, default: null },
  lastSeenAt: { type: Date, default: Date.now },
}, { timestamps: true });

newsItemSchema.index({ source: 1, publishedAt: -1 });
newsItemSchema.index({ hidden: 1, publishedAt: -1 });

export const NewsItem = mongoose.model('NewsItem', newsItemSchema);
