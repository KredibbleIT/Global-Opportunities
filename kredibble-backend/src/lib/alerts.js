import { User } from '../models/User.js';
import logger from './logger.js';
import { notifyUser } from './user-notify.js';

/**
 * Notifications a person can turn off in the app's Manage notifications screen (GOD-T120). The switches were saved on the account
 * (`notificationPreferences.alerts`) but nothing read them. Send through here whenever a notification belongs to one of those switches.
 */

/** Which switch covers community activity: "New posts" for a seeker, "Channel activity" for a hirer. Staff have no such switch. */
export const COMMUNITY_ALERT = Object.freeze({ seeker: 'newPosts', hirer: 'channelActivity' });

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
