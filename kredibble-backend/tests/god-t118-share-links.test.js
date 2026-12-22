import request from 'supertest';
import { app } from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';
import { User } from '../src/models/User.js';
import { Opportunity } from '../src/models/Platform.js';
import { Ambassador, OpportunityEngagement } from '../src/models/AdminPortal.js';
import { calculateLeaderboard } from '../src/routes/admin-api.js';

// GOD-T118 (task sheet, 17 Dec 2026): "sharing an opportunity doesn't generate any referral link". The app asks for a listing's share link;
// an ambassador's carries their code. Opening it credits the ambassador with a referred click and forwards to the listing's page on the
// website, or to its application link when the website does not have it. ALL DATA IS FAKE.
const bearer = (user) => ['Authorization', `Bearer ${signToken(user)}`];
const makeUser = (name) => User.create({
  name, email: `${name.toLowerCase().replace(/\s+/g, '.')}-${Date.now()}-${Math.random()}@example.com`,
  role: 'seeker', passwordHash: 'x', tokenVersion: 1, emailVerified: true,
});
const listing = (fields) => Opportunity.create({
  title: 'Shared Fellowship', type: 'fellowship', company: 'Example Org', location: 'Accra', description: 'About it',
  status: 'published', moderationStatus: 'published', vetted: true, applyUrl: 'https://example.com/apply', ...fields,
});
const PHONE = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/142.0 Mobile Safari/537.36';
const open = (path, userAgent = PHONE) => request(app).get(path).set('User-Agent', userAgent);

describe('GOD-T118: share links', () => {
  let ambassadorUser;
  let ambassador;

  beforeEach(async () => {
    ambassadorUser = await makeUser('Ama Sharer');
    ambassador = await Ambassador.create({ fullName: 'Ama Sharer', email: ambassadorUser.email, linkedUserId: ambassadorUser._id, status: 'active' });
  });

  describe('GET /opportunities/:id/share-link', () => {
    it("gives an ambassador a link with their code, and anyone else the same link without one", async () => {
      const opportunity = await listing();
      const other = await makeUser('Kofi Seeker');

      const mine = await request(app).get(`/api/v1/opportunities/${opportunity._id}/share-link`).set(...bearer(ambassadorUser));
      const theirs = await request(app).get(`/api/v1/opportunities/${opportunity._id}/share-link`).set(...bearer(other));

      expect(mine.statusCode).toBe(200);
      expect(mine.body.data).toEqual({ url: `https://api.test/s/${opportunity._id}?ref=${ambassador.referralCode}`, referral: true });
      expect(theirs.body.data).toEqual({ url: `https://api.test/s/${opportunity._id}`, referral: false });
    });

    it('needs a signed-in person, so an ambassador never loses the credit to an expired session', async () => {
      const opportunity = await listing();
      expect((await request(app).get(`/api/v1/opportunities/${opportunity._id}/share-link`)).statusCode).toBe(401);
    });

    it('is not given for a listing the public cannot see', async () => {
      const pending = await listing({ status: 'draft', moderationStatus: 'pending', vetted: false });
      const res = await request(app).get(`/api/v1/opportunities/${pending._id}/share-link`).set(...bearer(ambassadorUser));
      expect(res.statusCode).toBe(404);
    });
  });

  describe('GET /s/:id', () => {
    it("opens the listing's website page with the code, and counts as the ambassador's referred click", async () => {
      const opportunity = await listing({ wordpressSync: { wordpressId: '8603', status: 'synced' } });

      const res = await open(`/s/${opportunity._id}?ref=${ambassador.referralCode.toLowerCase()}`);

      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe(`https://globalopportunitydesk.com/?p=8603&ref=${ambassador.referralCode}`);
      expect(res.headers['cache-control']).toContain('no-store');
      const [row] = await calculateLeaderboard();
      expect(row.clicks).toBe(1);
      expect((await Opportunity.findById(opportunity._id)).views.website).toBe(1);
    });

    it('opens the application link when the website does not have the listing', async () => {
      const opportunity = await listing();
      const res = await open(`/s/${opportunity._id}?ref=${ambassador.referralCode}`);
      expect(res.headers.location).toBe('https://example.com/apply');
      expect(await OpportunityEngagement.countDocuments({ ambassadorId: ambassador._id })).toBe(1);
    });

    it('counts one person once a day for a listing, however often they open it', async () => {
      const opportunity = await listing();
      const path = `/s/${opportunity._id}?ref=${ambassador.referralCode}`;
      await open(path);
      await open(path);
      expect(await OpportunityEngagement.countDocuments({ ambassadorId: ambassador._id })).toBe(1);
      await open(path, 'Mozilla/5.0 (iPhone; CPU iPhone OS 20_0 like Mac OS X) Safari/605.1.15');
      expect(await OpportunityEngagement.countDocuments({ ambassadorId: ambassador._id })).toBe(2);
    });

    it('does not count the preview a chat app makes of the link, but still forwards it', async () => {
      const opportunity = await listing();
      for (const bot of ['WhatsApp/2.26.10 A', 'facebookexternalhit/1.1', 'TelegramBot (like TwitterBot)', 'Slackbot-LinkExpanding 1.0', '']) {
        const res = await open(`/s/${opportunity._id}?ref=${ambassador.referralCode}`, bot);
        expect(res.statusCode).toBe(302);
      }
      expect(await OpportunityEngagement.countDocuments({})).toBe(0);
    });

    it("counts people using a chat app's own browser or a phone whose name looks like a robot's", async () => {
      const opportunity = await listing();
      const people = [`${PHONE} Telegram-Android/11.3.3 (Samsung SM-A155F; Android 15)`, 'Mozilla/5.0 (Linux; Android 14; CUBOT NOTE 20) Chrome/142.0 Mobile Safari/537.36'];
      for (const person of people) await open(`/s/${opportunity._id}?ref=${ambassador.referralCode}`, person);
      expect(await OpportunityEngagement.countDocuments({ ambassadorId: ambassador._id })).toBe(2);
    });

    it('still opens the listing when the code is wrong or missing, and credits nobody', async () => {
      const opportunity = await listing({ wordpressSync: { wordpressId: '8603', status: 'synced' } });
      const wrong = await open(`/s/${opportunity._id}?ref=GOD-NOPE00`);
      const repeated = await open(`/s/${opportunity._id}?ref=a&ref=b`);
      expect(wrong.headers.location).toBe('https://globalopportunitydesk.com/?p=8603');
      expect(repeated.headers.location).toBe('https://globalopportunitydesk.com/?p=8603');
      expect(await OpportunityEngagement.countDocuments({ ambassadorId: { $exists: true } })).toBe(0);
    });

    it("goes to the website's opportunities when the listing is gone, unpublished or has nowhere safe to go", async () => {
      const pending = await listing({ status: 'draft', moderationStatus: 'pending', vetted: false });
      const unsafe = await listing({ applyUrl: 'javascript:alert(1)' });
      for (const id of ['not-an-id', '507f1f77bcf86cd799439011', pending._id, unsafe._id]) {
        const res = await open(`/s/${id}`);
        expect(res.statusCode).toBe(302);
        expect(res.headers.location).toBe('https://globalopportunitydesk.com/opportunities/');
      }
    });
  });
});
