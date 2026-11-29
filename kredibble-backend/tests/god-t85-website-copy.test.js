import fs from 'node:fs';
import { jest } from '@jest/globals';
import request from 'supertest';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { AuditLog, User } from '../src/models/User.js';
import { Opportunity } from '../src/models/Platform.js';
import { signAdminToken } from '../src/middleware/auth.js';
import { appTypeForWebsiteCategory } from '../src/lib/website-categories.js';
import { forgetWebsiteList, htmlToRichText, parseListingPage, uploadMonth } from '../src/lib/website-listing-copy.js';
import { normalizeOpportunityType } from '../src/lib/website-sync.js';
import { descriptionHtml, toWordpressRecord } from '../src/lib/wordpress-payload.js';

// GOD-T85, 28 Nov 2026: the website had 149 live listings and the app one, because the website team posted straight into
// WordPress. The admin can now copy the website's listings into the app once, from the website's public list and pages.

const api = (path) => `/api/v1${path}`;
const adminCookie = (admin) => `kredibble_admin_token=${signAdminToken(admin)}`;
const SITE = 'https://site.example';
const THRIVE_PAGE = fs.readFileSync(new URL('./fixtures/website-listing-thrive.html', import.meta.url), 'utf8');
// A 1×1 PNG.
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c00000000049454e44ae426082', 'hex');

/** A listing page in the plugin's markup (the same template as the Thrive fixture). */
const listingPage = ({ title, org = 'Acme', place, cost, facts = [], body, banner, logo, apply }) => `<!doctype html><html><body>
<div class="god-single">
 ${banner ? `<div class="god-single__banner"><img width="340" height="60" src="${banner}" class="wp-post-image" alt="" /></div>` : ''}
 <div class="god-single__head"><div class="god-single__headmain"><h1 class="god-single__title">${title}</h1>
  <p class="god-single__org">${org}${place ? ` · ${place}` : ''}</p></div>
  <div class="god-single__pills">${cost ? `<span class="god-pill god-pill--cost">${cost}</span>` : ''}</div></div>
 <div class="god-single__section"><h2 class="god-h">Overview</h2><div class="god-single__body">${body}</div></div>
 ${facts.length ? `<div class="god-single__section"><h2 class="god-h">Good to know</h2><ul class="god-facts">${facts.map((fact) => `<li><svg></svg>${fact}</li>`).join('')}</ul></div>` : ''}
 ${place ? `<div class="god-single__section"><h2 class="god-h">Location</h2><p class="god-single__loc"><svg></svg> ${place} </p></div>` : ''}
 ${logo ? `<div class="god-single__section"><div class="god-single__by"><span class="god-logo god-logo--org"><img src="${logo}" alt="" /></span></div></div>` : ''}
 <div class="god-applybar"><div class="god-applybar__inner"><div class="god-applybar__actions">
  <a class="god-btn god-btn--whatsapp" href="https://whatsapp.com/channel/x">WhatsApp</a>
  ${apply ? `<a class="god-btn" href="${apply}">Apply now</a>` : ''}
 </div></div></div>
</div></body></html>`;

/** The website's public list, one page, as the plugin answers it. */
const WEBSITE_LIST = {
  items: [
    { id: 8539, title: 'Thrive Capital Summer Fellowship 2027', excerpt: 'Paid fellowship.', org: 'Thrive Capital', deadline: '2026-12-11', apply_url: 'https://fellows.thrivecap.com/', link: `${SITE}/opportunities/thrive/`, image: `${SITE}/wp-content/uploads/2026/11/thrive.png`, types: ['Fellowships'] },
    { id: 8482, title: 'Pan African Journalism Awards 2027', excerpt: 'An award.', org: 'Continental Re', deadline: '2027-01-31', apply_url: 'https://awards.example/apply', link: `${SITE}/opportunities/pan-african/`, image: `${SITE}/wp-content/uploads/2026/10/pan.jpg`, types: ['Award'] },
    { id: 8514, title: 'FES Young Leaders &amp; Friends 2027', excerpt: 'A conference.', org: 'FES', deadline: '', apply_url: 'https://fes.example/apply', link: `${SITE}/opportunities/fes/`, image: `${SITE}/wp-content/uploads/2026/09/fes.png`, types: ['Conference'] },
    { id: 8508, title: 'Precursor Internship', excerpt: 'An internship.', org: 'Precursor', deadline: '2027-02-01', apply_url: 'https://precursor.example', link: `${SITE}/opportunities/precursor/`, image: `${SITE}/wp-content/uploads/2026/11/pre.png`, types: ['Jobs &amp; Internships'] },
    { id: 7001, title: 'ATRIUM Summer School 2027', excerpt: '', org: 'ATRIUM', deadline: '', apply_url: '', link: `${SITE}/opportunities/atrium/`, image: '', types: [] },
    { id: 7002, title: 'Mystery listing', excerpt: '', org: 'Who', deadline: '', apply_url: '', link: `${SITE}/opportunities/mystery/`, image: '', types: ['Hackathon'] },
  ],
  total: 6,
  pages: 1,
};

const PAGES = {
  [`${SITE}/opportunities/pan-african/`]: listingPage({
    title: 'Pan African Journalism Awards 2027',
    org: 'Continental Re',
    body: '<p>Applications are open for the <a href="https://www.google.com/search?q=Pan+(Awards)"><strong>Pan African Awards</strong>,</a> an annual prize.</p><h2>About the awards</h2><p><img src="x.jpg"/>Winners get US$2,000.</p>',
    banner: `${SITE}/wp-content/uploads/2026/10/pan.jpg`,
    apply: 'https://awards.example/apply',
  }),
  [`${SITE}/opportunities/fes/`]: listingPage({
    title: 'FES Young Leaders &amp; Friends 2027',
    org: 'FES',
    place: 'Cameroon',
    cost: 'fully funded',
    facts: ['3 months', 'Hybrid', 'Conference'],
    // the website team repeats the listing's own picture inside the description: no note for that one
    body: `<p>A programme for young leaders.<img class="alignleft" src="${SITE}/wp-content/uploads/2026/09/fes-300x196.png" /></p><ol><li>Apply online</li></ol><ol><li>Attend an interview</li></ol>`,
    banner: `${SITE}/wp-content/uploads/2026/09/fes.png`,
    logo: `${SITE}/wp-content/uploads/2026/09/fes-logo-150x60.png`,
    apply: 'https://fes.example/apply',
  }),
  [`${SITE}/opportunities/precursor/`]: listingPage({
    title: 'Precursor Internship',
    org: 'Precursor',
    body: '<p>Remote and paid.</p>',
    banner: `${SITE}/wp-content/uploads/2026/11/pre.png`,
    apply: 'https://precursor.example',
  }),
};

describe('GOD-T85: website categories in the app', () => {
  it('maps the website names onto the app types the admin edits', () => {
    expect(appTypeForWebsiteCategory('Award')).toBe('grant');
    expect(appTypeForWebsiteCategory('Conference')).toBe('event');
    expect(appTypeForWebsiteCategory('COMPETITION')).toBe('event');
    expect(appTypeForWebsiteCategory('Jobs &amp; Internships')).toBe('job');
    expect(appTypeForWebsiteCategory(' Training & Workshops ')).toBe('training');
    expect(appTypeForWebsiteCategory('Fellowships')).toBe('fellowship');
    expect(appTypeForWebsiteCategory('Hackathon')).toBeUndefined();
    expect(appTypeForWebsiteCategory('')).toBeUndefined();
  });

  it('the website webhook importer accepts them too, and still refuses an unknown category', () => {
    expect(normalizeOpportunityType('Jobs &amp; Internships')).toBe('job');
    expect(normalizeOpportunityType('Award')).toBe('grant');
    expect(normalizeOpportunityType('fellowships')).toBe('fellowships');
    expect(() => normalizeOpportunityType('Hackathon')).toThrow('Unknown opportunity type: Hackathon');
  });
});

describe('GOD-T85: a website description in the admin\'s formatting', () => {
  it('keeps paragraphs, line breaks, bold, italic, headings, links and lists', () => {
    const { text, unsupported } = htmlToRichText(
      '<p>Intro with <em>care</em>.</p><p><strong>Benefits:</strong><br />You get:</p><ul><li>A salary</li><li><b>A stipend</b> </li></ul>'
      + '<h2>About</h2><h3>Detail</h3><p>See <a href="https://example.org/page">the site</a> or <a href="javascript:alert(1)">this</a>.</p>',
    );
    expect(text).toBe('Intro with *care*.\n\n**Benefits:**\nYou get:\n\n- A salary\n- **A stipend**\n\n# About\n\n## Detail\n\nSee [the site](https://example.org/page) or this.');
    expect(unsupported).toEqual([]);
  });

  it('joins numbered steps the website splits into one list per step, and encodes brackets in link addresses', () => {
    const { text } = htmlToRichText('<p>How to apply</p><ol><li>One</li></ol> <ol><li>Two</li></ol><ol><li>Three</li></ol><p>Then <a href="https://g.example/search?q=FES+(2027)">search</a>.</p>');
    expect(text).toBe('How to apply\n\n1. One\n2. Two\n3. Three\n\nThen [search](https://g.example/search?q=FES+%282027%29).');
    // and the website gets one list back, not three
    expect(descriptionHtml(text)).toContain('<ol><li>One</li><li>Two</li><li>Three</li></ol>');
  });

  it('lists the pictures in a description instead of keeping them', () => {
    expect(htmlToRichText('<p>Intro<img src="https://site.example/wp-content/uploads/2026/11/pan-300x196.jpg" /> more</p>')).toEqual({
      text: 'Intro more',
      unsupported: [],
      images: ['https://site.example/wp-content/uploads/2026/11/pan-300x196.jpg'],
    });
  });

  it('keeps marks in the text as text, reports content the app cannot show, and drops scripts', () => {
    const { text, unsupported } = htmlToRichText('<p>2 * 3 = 6 [note]</p><p>- not a list</p><table><tr><td>Cell</td></tr></table><script>alert(1)</script><p>&amp; done&nbsp;&#8217;</p>');
    expect(text).toBe('2 \\* 3 = 6 \\[note\\]\n\n\\- not a list\n\nCell\n\n& done ’');
    expect(unsupported).toEqual(['script', 'table']);
  });
});

describe('GOD-T85: reading a listing page', () => {
  it('reads the real Thrive page', () => {
    const page = parseListingPage(THRIVE_PAGE);
    expect(page).toMatchObject({
      title: 'Thrive Capital Summer Fellowship 2027',
      organization: 'Thrive Capital',
      location: 'New York or San Francisco',
      cost: 'Paid Internship',
      duration: '8 to 10 weeks',
      format: 'online',
      bannerUrl: 'https://globalopportunitydesk.com/wp-content/uploads/2026/11/1cadc10351032c01d449c4c965b5b2cc.png',
      logoUrl: 'https://globalopportunitydesk.com/wp-content/uploads/2026/11/71b27983d56c9c3ee63dd778b5f35944-150x60.png',
      applyUrl: 'https://fellows.thrivecap.com/',
    });
    const { text } = htmlToRichText(page.descriptionHtml);
    expect(text).toMatch(/^The Thrive Capital Summer Fellowship 2027 is a paid summer opportunity/);
    expect(text).toContain('- A US$40,000 education stipend to help cover junior year education costs.');
    expect(text).toContain('6. Review your application and submit it through the official website.');
  });

  it('refuses a page with no listing on it', () => {
    expect(() => parseListingPage('<html><body>Not found</body></html>')).toThrow('The page has no listing on it');
  });

  it('dates a listing by the month its picture was uploaded', () => {
    expect(uploadMonth(`${SITE}/wp-content/uploads/2026/10/pan.jpg`)?.toISOString()).toBe('2026-10-01T12:00:00.000Z');
    expect(uploadMonth('https://elsewhere.example/pan.jpg')).toBeUndefined();
    expect(uploadMonth(undefined)).toBeUndefined();
  });
});

describe('GOD-T85: copying the website\'s listings into the app', () => {
  let savedBase;
  let fetchSpy;
  let admin;

  /** Stand-in website: the public list, the pages above, and a PNG for any upload. Anything else fails the test. */
  const website = () => fetchSpy.mockImplementation(async (url, options = {}) => {
    const address = String(url);
    if ((options.method || 'GET') !== 'GET') throw new Error(`The copy must not send to the website: ${options.method} ${address}`);
    if (address.startsWith(`${SITE}/wp-json/god/v1/opportunities`)) return new Response(JSON.stringify(WEBSITE_LIST), { status: 200 });
    if (PAGES[address]) return new Response(PAGES[address], { status: 200, headers: { 'Content-Type': 'text/html' } });
    if (address.startsWith(`${SITE}/wp-content/uploads/`)) {
      // the logo exists only at the size the page shows
      if (address.endsWith('/fes-logo.png')) return new Response('not found', { status: 404 });
      return new Response(PNG, { status: 200, headers: { 'Content-Type': 'image/png' } });
    }
    throw new Error(`unexpected request ${address}`);
  });

  beforeEach(async () => {
    forgetWebsiteList();
    savedBase = env.wordpressSyncBaseUrl;
    env.wordpressSyncBaseUrl = `${SITE}/wp-json/god/v1/admin`;
    fetchSpy = jest.spyOn(globalThis, 'fetch');
    website();
    admin = await User.create({ name: 'Ada Admin', email: 'ada@example.com', role: 'admin', passwordHash: 'x' });
    // Thrive is in the app already (it was posted from the admin and pushed to the website as post 8539).
    await Opportunity.create({ title: 'Thrive Capital Summer Fellowship 2027', type: 'fellowship', company: 'Thrive Capital', location: 'New York', description: 'x', status: 'published', vetted: true, wordpressSync: { wordpressId: '8539', status: 'synced' } });
  });

  afterEach(() => {
    env.wordpressSyncBaseUrl = savedBase;
    fetchSpy.mockRestore();
  });

  it('previews: what the website has, what is in the app, what it would copy and what it skips, without writing anything', async () => {
    const res = await request(app).get(api('/admin/sync/website-copy')).set('Cookie', adminCookie(admin));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ website: 6, inApp: 1 });
    expect(res.body.data.toCopy).toEqual([
      { wordpressId: '8482', title: 'Pan African Journalism Awards 2027', websiteCategory: 'Award', appType: 'grant' },
      { wordpressId: '8514', title: 'FES Young Leaders & Friends 2027', websiteCategory: 'Conference', appType: 'event' },
      { wordpressId: '8508', title: 'Precursor Internship', websiteCategory: 'Jobs & Internships', appType: 'job' },
    ]);
    expect(res.body.data.skipped).toEqual([
      { wordpressId: '7001', title: 'ATRIUM Summer School 2027', reason: 'It has no category on the website.' },
      { wordpressId: '7002', title: 'Mystery listing', reason: 'The app has no type for the website category "Hackathon".' },
    ]);
    expect(await Opportunity.countDocuments()).toBe(1);
  });

  it('copies in batches: published and vetted, linked to the website post, pictures stored, dated by the picture; nothing sent to the website', async () => {
    const first = await request(app).post(api('/admin/sync/website-copy')).set('Cookie', adminCookie(admin)).send({ limit: 2 });
    expect(first.status).toBe(200);
    expect(first.body.data.copied.map((entry) => entry.wordpressId)).toEqual(['8482', '8514']);
    expect(first.body.data).toMatchObject({ failed: [], remaining: 1, skipped: 2 });
    expect(first.body.data.copied[0].notes).toEqual(['Its description shows a picture the app cannot show (x.jpg); the website keeps it until the listing is saved in the admin.']);
    expect(first.body.data.copied[1].notes).toEqual([]); // its only description picture is its own banner

    const second = await request(app).post(api('/admin/sync/website-copy')).set('Cookie', adminCookie(admin)).send({});
    expect(second.body.data.copied.map((entry) => entry.wordpressId)).toEqual(['8508']);
    expect(second.body.data.remaining).toBe(0);

    // Running it again copies nothing: every listing is linked by its website id.
    const third = await request(app).post(api('/admin/sync/website-copy')).set('Cookie', adminCookie(admin)).send({});
    expect(third.body.data.copied).toEqual([]);
    expect(await Opportunity.countDocuments()).toBe(4);

    const award = await Opportunity.findOne({ 'wordpressSync.wordpressId': '8482' }).lean();
    expect(award).toMatchObject({
      title: 'Pan African Journalism Awards 2027',
      type: 'grant',
      company: 'Continental Re',
      location: 'Online',
      status: 'published',
      moderationStatus: 'published',
      vetted: true,
      applyUrl: 'https://awards.example/apply',
      wordpressSync: { wordpressId: '8482', status: 'synced', websiteCategory: 'Award', websiteCategoryType: 'grant' },
    });
    expect(String(award.createdBy)).toBe(String(admin._id));
    expect(String(award.vettedBy)).toBe(String(admin._id));
    expect(award.publishedAt.toISOString()).toBe('2026-10-01T12:00:00.000Z');
    expect(award.deadline.toISOString()).toBe('2027-01-31T00:00:00.000Z');
    expect(award.description).toBe('Applications are open for the [**Pan African Awards**,](https://www.google.com/search?q=Pan+%28Awards%29) an annual prize.\n\n# About the awards\n\nWinners get US$2,000.');
    expect(award.imageUrl).toMatch(/^https:\/\/api\.test\/uploads\/kredibble\/admin\/listing-image\/[0-9a-f]{32}\.png$/);
    expect(award.logoUrl).toBeUndefined();

    const conference = await Opportunity.findOne({ 'wordpressSync.wordpressId': '8514' }).lean();
    expect(conference).toMatchObject({ type: 'event', location: 'Cameroon', costLabel: 'fully funded', durationLabel: '3 months', format: 'hybrid', title: 'FES Young Leaders & Friends 2027' });
    expect(conference.description).toBe('A programme for young leaders.\n\n1. Apply online\n2. Attend an interview');
    expect(conference.logoUrl).toMatch(/\/listing-image\/[0-9a-f]{32}\.png$/); // the original size was missing, so the page's size
    expect(conference.closesAt).toBeUndefined();

    // The website's list was read once for the whole run, not once a batch.
    expect(fetchSpy.mock.calls.filter(([url]) => String(url).includes('/god/v1/opportunities'))).toHaveLength(1);
    // Nothing went to the website: only GETs (the stand-in throws on anything else) and no push recorded.
    expect(fetchSpy.mock.calls.every(([, options = {}]) => (options.method || 'GET') === 'GET')).toBe(true);
    const audits = await AuditLog.find({ action: 'website_sync.listing_copy' }).lean();
    expect(audits).toHaveLength(3);
    expect(audits[0].metadata).toMatchObject({ copied: 2, failed: 0, wordpressIds: ['8482', '8514'] });
  });

  it('a later save from the admin keeps the website category while the type is unchanged', () => {
    const copied = { title: 'Awards', type: 'grant', status: 'published', vetted: true, wordpressSync: { websiteCategory: 'Award', websiteCategoryType: 'grant' } };
    expect(toWordpressRecord('opportunities', copied).opportunityType).toBe('Award');
    expect(toWordpressRecord('opportunities', { ...copied, type: 'scholarship' }).opportunityType).toBe('Scholarships');
    expect(toWordpressRecord('opportunities', { ...copied, wordpressSync: {} }).opportunityType).toBe('Grants');
  });

  it('reports a listing whose page cannot be read, and the next batch can leave it out', async () => {
    fetchSpy.mockImplementation(async (url) => {
      const address = String(url);
      if (address.startsWith(`${SITE}/wp-json/god/v1/opportunities`)) return new Response(JSON.stringify(WEBSITE_LIST), { status: 200 });
      if (address === `${SITE}/opportunities/pan-african/`) return new Response('gone', { status: 404 });
      if (PAGES[address]) return new Response(PAGES[address], { status: 200 });
      return new Response(PNG, { status: 200 });
    });
    const res = await request(app).post(api('/admin/sync/website-copy')).set('Cookie', adminCookie(admin)).send({ limit: 1 });
    expect(res.body.data.copied).toEqual([]);
    expect(res.body.data.failed).toEqual([{ wordpressId: '8482', title: 'Pan African Journalism Awards 2027', reason: `The website answered 404 for ${SITE}/opportunities/pan-african/` }]);
    const next = await request(app).post(api('/admin/sync/website-copy')).set('Cookie', adminCookie(admin)).send({ exclude: ['8482'] });
    expect(next.body.data.copied.map((entry) => entry.wordpressId)).toEqual(['8514', '8508']);
    expect(next.body.data.remaining).toBe(0);
  });

  it('tries a slow page once more before giving up on it', async () => {
    let precursorAsked = 0;
    fetchSpy.mockImplementation(async (url) => {
      const address = String(url);
      if (address.startsWith(`${SITE}/wp-json/god/v1/opportunities`)) return new Response(JSON.stringify(WEBSITE_LIST), { status: 200 });
      if (address === `${SITE}/opportunities/precursor/`) {
        precursorAsked += 1;
        if (precursorAsked === 1) return new Response('busy', { status: 502 });
      }
      if (PAGES[address]) return new Response(PAGES[address], { status: 200 });
      return new Response(PNG, { status: 200 });
    });
    const res = await request(app).post(api('/admin/sync/website-copy')).set('Cookie', adminCookie(admin)).send({});
    expect(res.body.data.failed).toEqual([]);
    expect(res.body.data.copied.map((entry) => entry.wordpressId)).toEqual(['8482', '8514', '8508']);
    expect(precursorAsked).toBe(2);
  });

  it('refuses a page or picture that is not on the website', async () => {
    const list = { ...WEBSITE_LIST, items: [{ ...WEBSITE_LIST.items[1], link: 'https://evil.example/page' }] };
    fetchSpy.mockImplementation(async (url) => {
      if (String(url).startsWith(`${SITE}/wp-json/god/v1/opportunities`)) return new Response(JSON.stringify(list), { status: 200 });
      throw new Error(`unexpected request ${url}`);
    });
    const res = await request(app).post(api('/admin/sync/website-copy')).set('Cookie', adminCookie(admin)).send({});
    expect(res.body.data.failed).toEqual([{ wordpressId: '8482', title: 'Pan African Journalism Awards 2027', reason: 'Its page is not on the website' }]);
    expect(fetchSpy.mock.calls.map(([url]) => String(url))).not.toContain('https://evil.example/page');
  });

  it('says when the website is not connected, and validates the batch', async () => {
    env.wordpressSyncBaseUrl = '';
    const res = await request(app).get(api('/admin/sync/website-copy')).set('Cookie', adminCookie(admin));
    expect(res.status).toBe(503);
    expect(res.body.error.message).toMatch(/not connected/);
    env.wordpressSyncBaseUrl = `${SITE}/wp-json/god/v1/admin`;
    const bad = await request(app).post(api('/admin/sync/website-copy')).set('Cookie', adminCookie(admin)).send({ limit: 500, exclude: ['$where'] });
    expect(bad.status).toBe(400);
  });

  it('is for admins only', async () => {
    const res = await request(app).get(api('/admin/sync/website-copy'));
    expect(res.status).toBe(401);
  });
});
