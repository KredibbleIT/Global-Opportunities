import request from 'supertest';
import { app } from '../src/app.js';
import { Opportunity } from '../src/models/Platform.js';
import { indexCv, scoreListing } from '../src/lib/cv-match.js';
import { setPdfReader } from '../src/lib/cv-text.js';

// CV match percentages. ALL DATA IS FAKE. Most tests replace the PDF reader with fixed text; one reads a real PDF.

/** A one-page PDF with the given lines of text, built by hand, so the real PDF reader is tested. */
const pdfWith = (lines) => {
  const stream = `BT /F1 12 Tf 50 750 Td 14 TL ${lines.map((line) => `(${line}) Tj T*`).join(' ')} ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => { const at = out.length; out += `${index + 1} 0 obj\n${object}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
};

const CV = 'Data Analyst with 2 years of experience. BSc Statistics, Ghana. Skills: SQL, Excel, Python, Power BI, data visualisation, reporting.';
const dataJob = { title: 'Junior Data Analyst', description: 'Build dashboards and reporting with SQL and Excel.', country: 'Ghana' };
const nursingJob = { title: 'Registered Nurse', description: 'Clinical nursing care on a busy ward.', country: 'Ghana' };

describe('scoring a listing against a CV', () => {
  const cv = indexCv(CV);

  it('scores a fitting listing high and leaves an unrelated one without a score', () => {
    expect(scoreListing(cv, dataJob)).toBeGreaterThanOrEqual(80);
    expect(scoreListing(cv, nursingJob)).toBeNull();
  });

  it('does not count a matching country alone', () => {
    expect(scoreListing(cv, { title: 'Chef', description: 'Cook meals.', country: 'Ghana' })).toBeNull();
  });

  it('scores a senior role lower for someone without the experience', () => {
    const junior = scoreListing(cv, { title: 'Data Analyst', description: 'SQL.' });
    const senior = scoreListing(cv, { title: 'Senior Data Analyst', description: 'SQL.' });
    expect(senior ?? 0).toBeLessThan(junior);
  });
});

describe('GET /users/me/matches', () => {
  afterEach(() => setPdfReader());

  const api = (route) => `/api/v1${route}`;
  const signUp = async () => {
    const res = await request(app).post(api('/auth/register')).send({
      firstName: 'Match', lastName: 'Person', dateOfBirth: '2000-05-01', email: `match-${Date.now()}-${Math.random()}@example.com`, password: 'Str0ngPassword!', role: 'seeker',
    }).expect(201);
    return ['Authorization', `Bearer ${res.body.data.token}`];
  };
  const addCv = async (auth, pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n')) => {
    const file = (await request(app).post(api('/upload?purpose=cvs')).set(...auth).attach('file', pdf, { filename: 'cv.pdf', contentType: 'application/pdf' }).expect(200)).body.data;
    await request(app).patch(api('/users/me/profile')).set(...auth).send({ resumeUrl: file.url }).expect(200);
  };
  const listing = (fields) => Opportunity.create({ type: 'job', company: 'Demo Co', location: 'Accra', vetted: true, moderationStatus: 'approved', ...fields });

  it('needs a signed-in person', async () => {
    await request(app).get(api('/users/me/matches')).expect(401);
  });

  it('gives no scores until a CV is uploaded, then scores only published listings that fit', async () => {
    const fits = await listing(dataJob);
    const unrelated = await listing(nursingJob);
    const hidden = await listing({ ...dataJob, moderationStatus: 'pending' });
    const auth = await signUp();

    const before = await request(app).get(api('/users/me/matches')).set(...auth).expect(200);
    expect(before.body.data).toEqual({ status: 'no_cv', scores: {} });

    setPdfReader(async () => CV);
    await addCv(auth);
    const after = await request(app).get(api('/users/me/matches')).set(...auth).expect(200);
    expect(after.body.data.status).toBe('ready');
    expect(after.body.data.scores[fits.id]).toBeGreaterThanOrEqual(50);
    expect(after.body.data.scores).not.toHaveProperty(unrelated.id);
    expect(after.body.data.scores).not.toHaveProperty(hidden.id);
  });

  it('reads a real PDF and scores from the text in it', async () => {
    const fits = await listing(dataJob);
    const unrelated = await listing(nursingJob);
    const auth = await signUp();
    await addCv(auth, pdfWith(['Data Analyst with 2 years of experience.', 'BSc Statistics, University of Ghana, Accra, Ghana.', 'Skills: SQL, Excel, Python, Power BI, data visualisation, reporting dashboards.']));
    const res = await request(app).get(api('/users/me/matches')).set(...auth).expect(200);
    expect(res.body.data.status).toBe('ready');
    expect(res.body.data.scores[fits.id]).toBeGreaterThanOrEqual(80);
    expect(res.body.data.scores).not.toHaveProperty(unrelated.id);
  });

  it('says so when no text can be read from the CV', async () => {
    const auth = await signUp();
    setPdfReader(async () => '');
    await addCv(auth);
    const res = await request(app).get(api('/users/me/matches')).set(...auth).expect(200);
    expect(res.body.data).toEqual({ status: 'unreadable', scores: {} });
  });
});
