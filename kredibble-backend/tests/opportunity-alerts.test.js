import { jest } from '@jest/globals';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Opportunity } from '../src/models/Platform.js';
import { OpportunityAlertRun, Notification } from '../src/models/Content.js';
import { sendDailyOpportunityAlerts } from '../src/lib/opportunity-alerts.js';
import { EXPO_PUSH_SEND_URL } from '../src/lib/push.js';

// GOD-T120, part 2: the "Job alerts" switch had no notification behind it. It is now "New opportunities": once a day, seekers who have it on
// hear about every listing published since the last alert. ALL DATA IS FAKE.
const at = (time) => new Date(`2026-12-${time}Z`);
const MORNING = at('22T09:00:30');
let serial = 0;
const makeUser = (extra = {}) => User.create({
  name: 'Test Person', email: `alerts-${(serial += 1)}-${Date.now()}@example.com`, role: 'seeker', passwordHash: 'x', emailVerified: true, ...extra,
});
const publish = (title, extra = {}) => Opportunity.create({
  title, type: 'job', company: 'Example Org', location: 'Accra', description: 'About it', status: 'published', moderationStatus: 'published', vetted: true,
  publishedAt: at('21T15:00:00'), ...extra,
});
const noticesOf = (person) => Notification.find({ userId: person._id }).sort({ createdAt: 1 }).lean();

describe('daily opportunity alerts', () => {
  let seeker;
  beforeEach(async () => { seeker = await makeUser(); });

  it('tells a seeker about one new opportunity by name', async () => {
    await publish('Data Analyst');
    await expect(sendDailyOpportunityAlerts({ now: MORNING })).resolves.toMatchObject({ listings: 1, people: 1 });
    expect(await noticesOf(seeker)).toMatchObject([{ type: 'opportunity', title: 'New opportunity: Data Analyst', message: 'Example Org · Accra. Open the app to see it.' }]);
  });

  it('puts several, of any kind, in one summary, newest first', async () => {
    await publish('Data Analyst', { publishedAt: at('21T10:00:00') });
    await publish('Study Abroad Scholarship', { type: 'scholarship', publishedAt: at('21T12:00:00') });
    await publish('Youth Climate Summit', { type: 'event', publishedAt: at('22T08:00:00') });
    await sendDailyOpportunityAlerts({ now: MORNING });
    expect(await noticesOf(seeker)).toMatchObject([{ title: '3 new opportunities', message: 'Youth Climate Summit, Study Abroad Scholarship and 1 more. Open the app to see them.' }]);
  });

  it('sends once a day, even when two servers run it at the same moment, and next day only what is new since', async () => {
    await publish('Data Analyst');
    await Promise.all([sendDailyOpportunityAlerts({ now: MORNING }), sendDailyOpportunityAlerts({ now: MORNING })]);
    await sendDailyOpportunityAlerts({ now: at('22T09:01:30') });
    expect(await noticesOf(seeker)).toHaveLength(1);

    await publish('Published After The Alert', { publishedAt: at('22T11:00:00') });
    await sendDailyOpportunityAlerts({ now: at('22T11:01:00') });
    expect(await noticesOf(seeker)).toHaveLength(1);
    await sendDailyOpportunityAlerts({ now: at('23T09:00:10') });
    expect((await noticesOf(seeker)).map((notice) => notice.title)).toEqual(['New opportunity: Data Analyst', 'New opportunity: Published After The Alert']);
  });

  it('sends nothing on a day without new listings', async () => {
    await publish('Old Job', { publishedAt: at('01T10:00:00') });
    await expect(sendDailyOpportunityAlerts({ now: MORNING })).resolves.toMatchObject({ listings: 0, people: 0 });
    expect(await Notification.countDocuments({})).toBe(0);
  });

  it('leaves out closed listings and postings nobody approved', async () => {
    await publish('Closed Job', { deadline: at('20T00:00:00') });
    await publish('Pending Job', { status: 'draft', moderationStatus: 'pending', vetted: false });
    await sendDailyOpportunityAlerts({ now: MORNING });
    expect(await noticesOf(seeker)).toEqual([]);

    await publish('Closes Today', { deadline: at('23T00:00:00'), publishedAt: at('22T15:00:00') });
    await sendDailyOpportunityAlerts({ now: at('23T09:00:00') });
    expect(await noticesOf(seeker)).toHaveLength(1);
  });

  it('respects the switch, and goes to seekers only', async () => {
    const off = await makeUser({ notificationPreferences: { alerts: { jobAlerts: false } } });
    const hirer = await makeUser({ role: 'hirer' });
    await publish('Data Analyst');
    await sendDailyOpportunityAlerts({ now: MORNING });
    expect(await noticesOf(off)).toEqual([]);
    expect(await noticesOf(hirer)).toEqual([]);
    expect(await noticesOf(seeker)).toHaveLength(1);
  });

  it('waits for the morning, and does not wake people at night when the server was down', async () => {
    await publish('Data Analyst');
    await sendDailyOpportunityAlerts({ now: at('22T08:59:00') });
    await sendDailyOpportunityAlerts({ now: at('22T22:00:00') });
    expect(await noticesOf(seeker)).toEqual([]);
    expect(await OpportunityAlertRun.countDocuments({})).toBe(0);
    await sendDailyOpportunityAlerts({ now: at('22T14:00:00') });
    expect(await noticesOf(seeker)).toHaveLength(1);
  });

  it('after a few missed days it looks back to the last alert, but at most a week', async () => {
    await publish('Before The Last Alert', { publishedAt: at('10T08:00:00') });
    await sendDailyOpportunityAlerts({ now: at('10T09:00:00') });
    await publish('Two Weeks Ago', { publishedAt: at('11T10:00:00') });
    await publish('This Week', { publishedAt: at('19T10:00:00') });
    await sendDailyOpportunityAlerts({ now: at('22T09:00:00') });
    expect((await noticesOf(seeker)).map((notice) => notice.title)).toEqual(['New opportunity: Before The Last Alert', 'New opportunity: This Week']);
  });

  it('pushes to phones that allow it', async () => {
    const realFetch = globalThis.fetch;
    const previousPushEnabled = env.pushEnabled;
    env.pushEnabled = true;
    const fetchMock = jest.fn(async (url, init) => ({ ok: true, status: 200, json: async () => ({ data: JSON.parse(init.body).map((_, index) => ({ status: 'ok', id: `job-${Date.now()}-${index}` })) }) }));
    globalThis.fetch = fetchMock;
    try {
      await User.updateOne({ _id: seeker._id }, { $set: { pushToken: 'ExponentPushToken[seeker]' } });
      await makeUser({ pushToken: 'ExponentPushToken[quiet]', notificationPreferences: { push: false } });
      await publish('Data Analyst');
      await sendDailyOpportunityAlerts({ now: MORNING });
      const sent = fetchMock.mock.calls.filter(([url]) => url === EXPO_PUSH_SEND_URL).flatMap(([, init]) => JSON.parse(init.body));
      expect(sent).toMatchObject([{ to: 'ExponentPushToken[seeker]', title: 'New opportunity: Data Analyst', data: { type: 'opportunity' } }]);
    } finally {
      env.pushEnabled = previousPushEnabled;
      globalThis.fetch = realFetch;
    }
  });
});
