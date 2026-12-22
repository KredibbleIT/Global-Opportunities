import { OpportunityAlertRun } from '../models/Content.js';
import { Opportunity } from '../models/Platform.js';
import { User } from '../models/User.js';
import { sendToMany } from './alerts.js';

/**
 * The daily "New opportunities" notification (Manage notifications in the app): one summary a day of everything published since the last one,
 * to every seeker who has the switch on. Nothing is sent on a day without new listings. The switch used to be called "Job alerts", so it is
 * still saved as `jobAlerts` and the choices people already made are kept.
 */

// Ghana is on UTC all year. The day's alert goes out from 9:00; if the server was down then, it still goes out later that day, but not at night.
const SEND_FROM_HOUR = 9;
const SEND_UNTIL_HOUR = 20;

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_LOOK_BACK_MS = 7 * DAY_MS;
const DUPLICATE_KEY = 11000;

/**
 * Claims today's alert. The day is the record's id, so when several API instances try at once the database lets only one of them create it.
 * @returns {Promise<{ since: Date } | null>} what to look back to, or null when today's alert was already claimed
 */
const claimToday = async (now) => {
  const day = now.toISOString().slice(0, 10);
  if (await OpportunityAlertRun.exists({ _id: day })) return null;
  const previous = await OpportunityAlertRun.findOne({ _id: { $lt: day } }).sort({ _id: -1 }).lean();
  const since = new Date(Math.max(previous?.until?.getTime() ?? now.getTime() - DAY_MS, now.getTime() - MAX_LOOK_BACK_MS));
  try {
    await OpportunityAlertRun.create({ _id: day, since, until: now });
    return { since };
  } catch (error) {
    if (error?.code === DUPLICATE_KEY) return null;
    throw error;
  }
};

const startOfDay = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

const findNewListings = (since, until) => Opportunity.find({
  vetted: true,
  moderationStatus: { $in: ['published', 'approved'] },
  publishedAt: { $gt: since, $lte: until },
  // A deadline is stored as the start of its day, and the listing is open until that day ends.
  $or: [{ deadline: null }, { deadline: { $gte: startOfDay(until) } }],
}).sort({ publishedAt: -1 }).select('title company location').lean();

/** The notification's words. */
const summarise = (listings) => {
  if (listings.length === 1) {
    const [listing] = listings;
    return { title: `New opportunity: ${listing.title}`, message: `${[listing.company, listing.location].filter(Boolean).join(' · ')}. Open the app to see it.` };
  }
  const named = listings.slice(0, 2).map((listing) => listing.title);
  const rest = listings.length - named.length;
  const list = rest > 0 ? `${named.join(', ')} and ${rest} more` : named.join(' and ');
  return { title: `${listings.length} new opportunities`, message: `${list}. Open the app to see them.` };
};

/**
 * Sends today's alert if it is due. Every API instance calls this each minute (server.js); the day is claimed before anything is sent, so
 * nobody hears twice. If the server stops half-way, the people not reached yet miss that day's alert rather than others getting it again.
 * @param {{ now?: Date }} [options]
 * @returns {Promise<{ listings: number, people: number }>}
 */
export async function sendDailyOpportunityAlerts({ now = new Date() } = {}) {
  const nothing = { listings: 0, people: 0 };
  const hour = now.getUTCHours();
  if (hour < SEND_FROM_HOUR || hour >= SEND_UNTIL_HOUR) return nothing;
  const claimed = await claimToday(now);
  if (!claimed) return nothing;

  const listings = await findNewListings(claimed.since, now);
  if (listings.length === 0) return nothing;
  const seekers = User.find({ role: 'seeker', 'notificationPreferences.alerts.jobAlerts': { $ne: false } }).select('_id').lean().cursor();
  const people = await sendToMany(seekers, { ...summarise(listings), type: 'opportunity' });
  await OpportunityAlertRun.updateOne({ _id: now.toISOString().slice(0, 10) }, { $set: { listings: listings.length, people } });
  return { listings: listings.length, people };
}
