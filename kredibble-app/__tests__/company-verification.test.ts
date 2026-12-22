import { authStore } from '../src/constants/authStore';
import { companyState, docStates, loadVerification, receivedCount, requestVerification, sendVerificationDoc, type DocStates } from '../src/lib/company-verification';

jest.mock('expo-file-system', () => ({ File: class { constructor(public uri: string) {} } }));

const ME = 'user-1';
const URL = 'https://files.example.test/doc.pdf';
const KEYS = ['businessReg', 'orgId', 'companyLogo', 'proofOfOrg'] as const;
const all = (state: DocStates['orgId']): DocStates => ({ businessReg: state, orgId: state, companyLogo: state, proofOfOrg: state });
const reply = (data: unknown, status = 200) => ({ ok: status < 400, status, json: async () => (status < 400 ? { data } : { error: { message: 'Not allowed' } }) });

describe('where each document stands', () => {
  it('takes the newest version of each, with the decision staff made', () => {
    const states = docStates([
      { key: 'orgId', status: 'pending', fileName: URL },
      { key: 'orgId', status: 'rejected', fileName: URL },
      { key: 'businessReg', status: 'approved', fileName: URL },
      { key: 'unknown', status: 'approved', fileName: URL },
    ]);
    expect(states).toEqual({ businessReg: 'approved', orgId: 'waiting', companyLogo: 'missing', proofOfOrg: 'missing' });
    expect(receivedCount(states)).toBe(2);
  });

  it('says that a file never arrived when only its name was recorded', () => {
    expect(docStates([{ key: 'orgId', status: 'pending', fileName: 'id-card.docx' }]).orgId).toBe('lost');
  });
});

describe('where the company stands', () => {
  it('is verified only by staff, never because everything was uploaded', () => {
    expect(companyState({ docs: all('waiting'), requested: false })).toBe('ready');
    expect(companyState({ docs: all('waiting'), requested: true })).toBe('review');
    expect(companyState({ docs: all('approved'), requested: true })).toBe('verified');
    expect(companyState({ docs: all('waiting'), requested: true, caseStatus: 'approved' })).toBe('verified');
    expect(companyState({ docs: all('missing'), requested: false, verified: true })).toBe('verified');
  });

  it('asks for what is missing or turned down', () => {
    expect(companyState({ docs: { ...all('waiting'), orgId: 'missing' }, requested: false })).toBe('incomplete');
    expect(companyState({ docs: { ...all('approved'), orgId: 'lost' }, requested: true })).toBe('incomplete');
    expect(companyState({ docs: { ...all('approved'), orgId: 'rejected' }, requested: true })).toBe('rejected');
  });
});

describe('sending', () => {
  const originalFetch = global.fetch;
  let calls: { method: string; path: string; body: any }[] = [];
  const serve = (answer: (method: string, path: string) => ReturnType<typeof reply>) => {
    calls = [];
    global.fetch = jest.fn(async (url: any, init: any = {}) => {
      const method = init.method ?? 'GET';
      const path = String(url).replace(/^.*\/api(\/v1)?/, '');
      calls.push({ method, path, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
      return answer(method, path);
    }) as any;
  };
  beforeEach(() => {
    authStore.setSession('t', { id: ME, name: 'Demo', email: 'demo@example.test', role: 'hirer', hirer: { id: 'h1', companyName: 'Demo Ltd' } });
  });
  afterEach(() => {
    global.fetch = originalFetch;
    authStore.clearSession();
  });

  const file = { uri: 'file:///id.pdf', name: 'id.pdf' };

  it('records nothing when the file did not arrive', async () => {
    serve((_, path) => (path.startsWith('/upload') ? reply(null, 400) : reply({})));
    await expect(sendVerificationDoc('orgId', file)).rejects.toThrow('Not allowed');
    expect(calls.map((call) => call.path)).toEqual(['/upload?purpose=verification-docs']);
    expect(authStore.company?.verified).toBe(false);
  });

  it('records the address of the file once it has arrived', async () => {
    serve((_, path) => reply(path.startsWith('/upload') ? { url: URL } : {}));
    for (const key of KEYS) await sendVerificationDoc(key, file);
    expect(calls.filter((call) => call.path === `/verification/companies/${ME}/documents`).map((call) => [call.body.key, call.body.fileName])).toEqual(KEYS.map((key) => [key, URL]));
    // All four sent does not make a company verified.
    expect(authStore.company?.verified).toBe(false);
  });

  it('asks staff for a review once, and only for this company', async () => {
    serve((method) => reply(method === 'GET' ? [{ id: 'c9', hirerId: 'someone-else', overallStatus: 'approved' }] : {}));
    expect((await loadVerification()).requested).toBe(false);
    await requestVerification();
    expect(calls.filter((call) => call.method === 'POST')).toEqual([expect.objectContaining({ path: '/verification/companies', body: expect.objectContaining({ name: 'Demo Ltd' }) })]);
    expect(calls.filter((call) => call.method === 'GET' && !call.path.includes('/documents')).every((call) => call.path.includes('q=Demo+Ltd'))).toBe(true);

    serve((method) => reply(method === 'GET' ? [{ id: 'c1', hirerId: ME, overallStatus: 'pending' }] : {}));
    await requestVerification();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });
});
