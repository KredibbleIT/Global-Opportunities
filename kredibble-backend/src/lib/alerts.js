import { Notification } from '../models/Content.js';
import { User } from '../models/User.js';
import { emitToRoom } from '../socket.js';
import logger from './logger.js';
import { sendPushToUsers } from './push.js';
import { notifyUser } from './user-notify.js';

/**
 * Notifications a person can turn off in the app's Manage notifications screen (GOD-T120). The switches were saved on the account
 * (`notificationPreferences.alerts`) but nothing read them. Send through here whenever a notification belongs to one of those switches.
 */

/** Which switch covers community activity: "New posts" for a seeker, "Channel activity" for a hirer. Staff have no such switch. */
export const COMMUNITY_ALERT = Object.freeze({ seeker: 'newPosts', hirer: 'channelActivity' });

const BATCH_SIZE = 500;

/**
 * Sends the same notification to many people, in groups: in each person's list, to their open app, and as a push to those who allow pushes.
 * The caller has already left out anyone who turned the alert off.
 * @param {AsyncIterable<unknown> | Iterable<unknown>} people user ids, or records with an `_id` (a cursor works, so a large audience is never in memory at once)
 * @param {{ title: string, message: string, type: string }} notice
 * @param {object} [data] extra data for the push, such as the channel it is about
 * @returns {Promise<number>} how many people it was sent to
 */
export const sendToMany = async (people, { title, message, type }, data = {}) => {
  const sentAt = new Date();
  let count = 0;
  let batch = [];
  const flush = async () => {
    if (batch.length === 0) return;
    const userIds = batch;
    batch = [];
    const saved = await Notification.insertMany(userIds.map((userId) => ({ title, message, type, audience: 'user', userId, isActive: true, sentAt })), { ordered: false });
    for (const notice of saved) emitToRoom(`user_${notice.userId}`, 'notification', { id: String(notice._id), type, title, message });
    await sendPushToUsers(userIds, { title, body: message, data: { ...data, type } });
    count += userIds.length;
  };
  for await (const person of people) {
    batch.push(person._id ?? person);
    if (batch.length === BATCH_SIZE) await flush();
  }
  await flush();
  return count;
};

/**
 * Notifies one person, unless they turned that alert off. Off means neither the in-app list nor a push. Never throws: what the person is
 * told about has already happened, so a failed notice is logged and must not undo it.
 * @param {unknown} userId
 * @param {string | Record<string, string>} alert the switch's name, or one per role
 * @param {{ title: string, message: string, type?: string, priority?: string }} notice
 * @returns {Promise<boolean>} whether it was sent
 */
export const sendAlert = async (userId, alert, notice) => {
  try {
    if (!userId) return false;
    const user = await User.findById(userId).select('role notificationPreferences.alerts').lean();
    const key = typeof alert === 'string' ? alert : alert[user?.role];
    if (!user || !key || user.notificationPreferences?.alerts?.[key] === false) return false;
    await notifyUser(user._id, notice);
    return true;
  } catch (error) {
    logger.error({ err: error.message, type: notice.type }, 'An alert could not be sent');
    return false;
  }
};
