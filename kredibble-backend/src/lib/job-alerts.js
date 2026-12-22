import { JobAlertRun } from '../models/Content.js';
import { Opportunity } from '../models/Platform.js';
import { User } from '../models/User.js';
import { sendToMany } from './alerts.js';
import { OPPORTUNITY_CATEGORIES } from './opportunity-categories.js';

/**
 * The daily "Job alerts" notification (Manage notifications in the app): one summary a day of the jobs and internships published since the
 * last one, to every seeker who has the switch on. Nothing is sent on a day without new jobs.
 */

/** What counts as a job here: the types of the app's Jobs & Internships category. */
const JOB_TYPES = OPPORTUNITY_CATEGORIES.find((category) => category.key === 'jobs').types;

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
  if (await JobAlertRun.exists({ _id: day })) return null;
  const previous = await JobAlertRun.findOne({ _id: { $lt: day } }).sort({ _id: -1 }).lean();
  const since = new Date(Math.max(previous?.until?.getTime() ?? now.getTime() - DAY_MS, now.getTime() - MAX_LOOK_BACK_MS));
  try {
    await JobAlertRun.create({ _id: day, since, until: now });
    return { since };
  } catch (error) {
    if (error?.code === DUPLICATE_KEY) return null;
    throw error;
  }
};

const startOfDay = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

const findNewJobs = (since, until) => Opportunity.find({
  type: { $in: JOB_TYPES },
  vetted: true,
  moderationStatus: { $in: ['published', 'approved'] },
  publishedAt: { $gt: since, $lte: until },
  // A deadline is stored as the start of its day, and the job is open until that day ends.
  $or: [{ deadline: null }, { deadline: { $gte: startOfDay(until) } }],
}).sort({ publishedAt: -1 }).select('title company location').lean();

/** The notification's words. */
const summarise = (jobs) => {
  if (jobs.length === 1) {
    const [job] = jobs;
    return { title: `New job: ${job.title}`, message: `${[job.company, job.location].filter(Boolean).join(' · ')}. Open the app to see it.` };
  }
  const named = jobs.slice(0, 2).map((job) => job.title);
  const rest = jobs.length - named.length;
  const list = rest > 0 ? `${named.join(', ')} and ${rest} more` : named.join(' and ');
  return { title: `${jobs.length} new jobs and internships`, message: `${list}. Open the app to see them.` };
};

/**
 * Sends today's job alert if it is due. Every API instance calls this each minute (server.js); the day is claimed before anything is sent, so
 * nobody hears twice. If the server stops half-way, the people not reached yet miss that day's alert rather than others getting it again.
 * @param {{ now?: Date }} [options]
 * @returns {Promise<{ jobs: number, people: number }>}
 */
export async function sendDailyJobAlerts({ now = new Date() } = {}) {
  const nothing = { jobs: 0, people: 0 };
  const hour = now.getUTCHours();
  if (hour < SEND_FROM_HOUR || hour >= SEND_UNTIL_HOUR) return nothing;
  const claimed = await claimToday(now);
  if (!claimed) return nothing;

  const jobs = await findNewJobs(claimed.since, now);
  if (jobs.length === 0) return nothing;
  const seekers = User.find({ role: 'seeker', 'notificationPreferences.alerts.jobAlerts': { $ne: false } }).select('_id').lean().cursor();
  const people = await sendToMany(seekers, { ...summarise(jobs), type: 'opportunity' });
  await JobAlertRun.updateOne({ _id: now.toISOString().slice(0, 10) }, { $set: { jobs: jobs.length, people } });
  return { jobs: jobs.length, people };
}
