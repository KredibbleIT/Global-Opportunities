import fs from 'fs';
import path from 'path';
import { HIRER_ALERT_DEFAULTS, SEEKER_ALERT_DEFAULTS } from '../src/lib/alertPreferences';

jest.mock('../src/lib/api', () => ({ getMe: jest.fn(), updateAlertPreferences: jest.fn() }));

// GOD-T120: "They are here but they don't work". A switch in Manage notifications belongs there only once the server sends that notification and
// checks the switch first. These read the server's code, so adding a switch without its notification fails here.
const root = path.join(__dirname, '..');
const server = path.join(root, '../kredibble-backend/src');
const serverCode = [...fs.readdirSync(path.join(server, 'lib')).filter((file) => file.endsWith('.js')).map((file) => `lib/${file}`), 'routes/index.js']
  .map((file) => fs.readFileSync(path.join(server, file), 'utf8'))
  .join('\n');

describe.each([
  ['seeker', SEEKER_ALERT_DEFAULTS, 'src/app/profile/notifications.tsx'],
  ['hirer', HIRER_ALERT_DEFAULTS, 'src/app/hirer-profile/notifications.tsx'],
])('the %s switches in Manage notifications', (_role, defaults, screen) => {
  test.each(Object.keys(defaults))('%s has a notification behind it, and is on the screen', (key) => {
    expect(serverCode).toMatch(new RegExp(`'${key}'|alerts\\.${key}\\b`));
    expect(fs.readFileSync(path.join(root, screen), 'utf8')).toContain(`'${key}'`);
  });
});
