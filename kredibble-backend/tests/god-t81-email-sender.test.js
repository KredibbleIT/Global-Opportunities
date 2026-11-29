import { jest } from '@jest/globals';

// GOD-T81: emails arrived from "Global Opportunities" (the server's RESEND_FROM_EMAIL won over the code's name) and their
// subjects said "Kredibble". The sender name is now fixed in lib/email.js; only the address comes from the setting.
const mockEnv = {
  appEnv: 'production',
  nodeEnv: 'test',
  resendApiKey: 're_test',
  // what the server template sets (deploy/env/api.env.example before this change)
  resendFromEmail: 'Global Opportunities <verify@globalopportunitydesk.com>',
  emailVerificationCodeTtlMinutes: 10,
  jwtSecret: 'test-secret',
};
const mockSend = jest.fn();

jest.unstable_mockModule('../src/config/env.js', () => ({ env: mockEnv }));
jest.unstable_mockModule('resend', () => ({
  Resend: class {
    constructor() {
      this.emails = { send: mockSend };
    }
  },
}));

const { senderFrom, sendInviteEmail, sendPasswordResetEmail, sendVerificationEmail, SENDER_NAME } = await import('../src/lib/email.js');

describe('GOD-T81: emails come from Global Opportunity Desk, with its name as their title', () => {
  beforeEach(() => {
    mockSend.mockReset();
    mockSend.mockResolvedValue({ data: { id: 'email-1' }, error: null });
  });

  it('keeps only the address from the setting and always uses the desk\'s name', () => {
    expect(senderFrom('Global Opportunities <verify@globalopportunitydesk.com>')).toBe('Global Opportunity Desk <verify@globalopportunitydesk.com>');
    expect(senderFrom('verify@globalopportunitydesk.com')).toBe('Global Opportunity Desk <verify@globalopportunitydesk.com>');
    expect(senderFrom('  "Kredibble" < verify@example.com >  ')).toBe('Global Opportunity Desk <verify@example.com>');
    expect(senderFrom('')).toBe('Global Opportunity Desk <noreply@kredibble.app>');
    expect(senderFrom(undefined)).toBe('Global Opportunity Desk <noreply@kredibble.app>');
    expect(senderFrom('not an address')).toBe('Global Opportunity Desk <noreply@kredibble.app>');
  });

  it('the three emails: the sender, a subject with the desk\'s name, the title at the top, and no Kredibble', async () => {
    await sendVerificationEmail('a@example.com', '123456');
    await sendPasswordResetEmail('a@example.com', '654321', 15);
    await sendInviteEmail('b@example.com', 'Ama', 'https://admin.example/invite/x', '1 Dec 2026');
    const sent = mockSend.mock.calls.map(([email]) => email);
    expect(sent.map((email) => email.subject)).toEqual([
      'Your Global Opportunity Desk verification code',
      'Reset your Global Opportunity Desk password',
      'You are invited to the Global Opportunity Desk team',
    ]);
    for (const email of sent) {
      expect(email.from).toBe('Global Opportunity Desk <verify@globalopportunitydesk.com>');
      expect(email.html).toContain(`>${SENDER_NAME}</p>`);
      expect(`${email.subject} ${email.html}`).not.toMatch(/kredibble/i);
    }
    expect(sent[0].html).toContain('123456');
    expect(sent[1].html).toContain('Enter this code in the Global Opportunity Desk app');
    expect(sent[1].html).toContain('This code expires in 15 minutes.');
  });
});
