import { getMobileRefreshToken, getMobileToken, request, saveMobileSession, uploadFile } from '../src/lib/api';
import { socketService } from '../src/lib/socket';

// A sign-in's access token lasts 15 minutes. Requests renewed it by themselves, but uploads and the live connection did not: an upload after
// 15 minutes on one screen failed, and the live connection stayed off. ALL DATA IS FAKE.

type Listener = (value?: unknown) => void;
const mockSockets: { handlers: Record<string, Listener>; connect: jest.Mock; disconnect: jest.Mock; emit: jest.Mock; active: boolean; auth: (cb: (data: { token: string }) => void) => void }[] = [];
jest.mock('socket.io-client', () => ({
  io: (_url: string, options: { auth: (cb: (data: { token: string }) => void) => void }) => {
    const handlers: Record<string, Listener> = {};
    const socket = { handlers, active: true, connect: jest.fn(), disconnect: jest.fn(), emit: jest.fn(), auth: options.auth, on: (event: string, listener: Listener) => { handlers[event] = listener; } };
    mockSockets.push(socket);
    return socket;
  },
}));

const user = { id: 'u1', name: 'Test Person', role: 'seeker' as const, email: 'test@example.com' };
const picture = { uri: 'file:///cache/picture.jpg', name: 'picture.jpg', mimeType: 'image/jpeg' };
const EXPIRED = 'UNAUTHORIZED: authentication token is invalid or expired';
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
const expired = () => reply(401, { error: { message: 'Invalid or expired token' } });
const uploaded = () => reply(200, { data: { url: 'https://api.test/uploads/a.jpg' } });
const renewed = () => reply(200, { data: { token: 'new-access', refreshToken: 'new-refresh' } });

const fetchMock = jest.fn();
const calls = () => fetchMock.mock.calls.map(([url, init]) => ({
  path: new URL(url).pathname.replace(/^\/api\/v1/, ''),
  authorization: init?.headers?.Authorization,
  body: init?.body,
}));
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(async () => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  await saveMobileSession({ user, token: 'old-access', refreshToken: 'old-refresh' } as Parameters<typeof saveMobileSession>[0]);
});

afterEach(() => {
  socketService.disconnect();
  mockSockets.length = 0;
  jest.restoreAllMocks();
});

describe('uploads after the sign-in expired', () => {
  test('renews it and sends the file again, as a new form', async () => {
    fetchMock.mockResolvedValueOnce(expired()).mockResolvedValueOnce(renewed()).mockResolvedValueOnce(uploaded());

    await expect(uploadFile(picture, 'avatars')).resolves.toEqual({ url: 'https://api.test/uploads/a.jpg' });

    const [first, , second] = calls();
    expect(calls().map((call) => call.path)).toEqual(['/upload', '/auth/refresh', '/upload']);
    expect(first.authorization).toBe('Bearer old-access');
    expect(second.authorization).toBe('Bearer new-access');
    expect(second.body).toBeInstanceOf(FormData);
    expect(second.body).not.toBe(first.body);
    expect(await getMobileRefreshToken()).toBe('new-refresh');
  });

  test('sends it once when the sign-in is still good', async () => {
    fetchMock.mockResolvedValueOnce(uploaded());
    await uploadFile(picture, 'avatars');
    expect(calls().map((call) => call.path)).toEqual(['/upload']);
  });

  test('says the session expired when it cannot be renewed', async () => {
    fetchMock.mockResolvedValueOnce(expired()).mockResolvedValueOnce(reply(401, { error: { message: 'refused' } })).mockResolvedValue(reply(200, {}));
    await expect(uploadFile(picture, 'avatars')).rejects.toThrow('Session expired. Please log in again.');
    expect(await getMobileToken()).toBeFalsy();
  });

  test('keeps the sign-in when the server is busy', async () => {
    fetchMock.mockResolvedValueOnce(expired()).mockResolvedValueOnce(reply(503, { error: { message: 'Service unavailable' } }));
    await expect(uploadFile(picture, 'avatars')).rejects.toThrow('Service unavailable');
    expect(await getMobileRefreshToken()).toBe('old-refresh');
  });

  test('still shows why a file was refused, without renewing', async () => {
    fetchMock.mockResolvedValueOnce(reply(413, { error: { message: 'Uploaded file must be 5MB or smaller' } }));
    await expect(uploadFile(picture, 'cvs')).rejects.toThrow('Uploaded file must be 5MB or smaller');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('an upload and a request that expire together renew once', async () => {
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (url.includes('/auth/refresh')) { await settle(); return renewed(); }
      return (init.headers as Record<string, string>).Authorization === 'Bearer new-access' ? uploaded() : expired();
    });
    await Promise.all([uploadFile(picture, 'avatars'), request('/auth/me')]);
    expect(calls().filter((call) => call.path === '/auth/refresh')).toHaveLength(1);
  });
});

describe('the live connection after the sign-in expired', () => {
  test('renews it and reconnects the same connection, so the screens listening to it keep working', async () => {
    await socketService.connect();
    const [socket] = mockSockets;
    fetchMock.mockResolvedValueOnce(renewed());

    socket.handlers.connect_error(new Error(EXPIRED));
    await settle(); await settle();

    expect(socket.connect).toHaveBeenCalledTimes(1);
    expect(mockSockets).toHaveLength(1);
    await expect(new Promise((resolve) => socket.auth(resolve))).resolves.toEqual({ token: 'new-access' });
  });

  test('tries once, not in a loop, and can renew again after it has been connected', async () => {
    await socketService.connect();
    const [socket] = mockSockets;
    fetchMock.mockImplementation(async () => renewed());

    socket.handlers.connect_error(new Error(EXPIRED));
    await settle(); await settle();
    socket.handlers.connect_error(new Error(EXPIRED));
    await settle(); await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    socket.handlers.connect();
    socket.handlers.connect_error(new Error(EXPIRED));
    await settle(); await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test.each(['xhr poll error', 'UNAUTHORIZED: Token revoked due to security event'])('leaves the sign-in alone for "%s"', async (message) => {
    await socketService.connect();
    mockSockets[0].handlers.connect_error(new Error(message));
    await settle(); await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockSockets[0].connect).not.toHaveBeenCalled();
  });

  test('joins the open channels again when the connection comes back, and not the closed ones', async () => {
    await socketService.connect();
    const [socket] = mockSockets;
    const closeChat = socketService.joinChannel('chat');
    const closeThread = socketService.joinChannel('chat'); // a thread of the same channel
    const closeOther = socketService.joinChannel('other');
    socket.handlers.connect();
    expect(socket.emit.mock.calls).toEqual([['join_channel', 'chat'], ['join_channel', 'chat'], ['join_channel', 'other']]); // not twice at the start

    closeOther();
    closeThread();
    socket.emit.mockClear();
    socket.handlers.connect();
    expect(socket.emit.mock.calls).toEqual([['join_channel', 'chat']]);

    closeChat();
    socket.emit.mockClear();
    socket.handlers.connect();
    expect(socket.emit).not.toHaveBeenCalled();
  });

  test('does not reconnect after signing out while it was renewing', async () => {
    await socketService.connect();
    const [socket] = mockSockets;
    fetchMock.mockImplementation(async () => { await settle(); return renewed(); });
    socket.handlers.connect_error(new Error(EXPIRED));
    socketService.disconnect();
    await settle(); await settle(); await settle();
    expect(socket.connect).not.toHaveBeenCalled();
  });
});
