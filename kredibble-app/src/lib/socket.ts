import { io, Socket } from 'socket.io-client';
import { getMobileToken, renewSession } from './api';

// The socket server is the same origin as the API, minus the /api or /api/v1 path.
const SOCKET_URL = process.env.EXPO_PUBLIC_API_URL
  ? process.env.EXPO_PUBLIC_API_URL.replace(/\/api(\/v\d+)?\/?$/, '')
  : 'http://localhost:4000';

/** The server's answer when the access token is too old (kredibble-backend/src/socket.js). A revoked session reads differently. */
const isExpiredSession = (error: Error) => error.message === 'UNAUTHORIZED: authentication token is invalid or expired';

class SocketService {
  public socket: Socket | null = null;
  /** The channels open on screen, one entry per screen (a chat and one of its threads can be open together). */
  private openChannels = new Set<{ channelId: string }>();

  // SEC-004: the server rejects unauthenticated handshakes, so the session token
  // has to be supplied here. connect() is now async because reading it means
  // awaiting expo-secure-store.
  async connect() {
    // A socket the server turned away (an old or expired token, e.g. after logging out and back in as someone else) stops retrying by itself,
    // so only a live or still-retrying one is reused; otherwise it is replaced with a fresh one that carries the current token.
    if (this.socket?.active) return;
    this.socket?.disconnect();
    this.socket = null;

    const token = await getMobileToken();
    if (!token) {
      console.warn('Socket connect skipped: no session token');
      return;
    }

    const socket = io(SOCKET_URL, {
      transports: ['websocket'],
      auth: (cb: (data: { token: string }) => void) => {
        getMobileToken().then((current) => cb({ token: current || '' }));
      },
    });

    this.socket = socket;

    // The access token lasts 15 minutes, so a connection that drops after that is turned away when it comes back, and socket.io does not
    // retry by itself then. The session is renewed once and the same connection reopened: the screens listening to it stay attached.
    let renewalTried = false;
    let connectedBefore = false;
    const reconnectRenewed = async () => {
      try {
        const token = await renewSession();
        if (token && this.socket === socket) socket.connect();
      } catch (error) {
        console.warn('Live connection could not renew the session:', error instanceof Error ? error.message : error);
      }
    };

    socket.on('connect', () => {
      renewalTried = false;
      // The server forgets which channels a connection joined when it drops. The first time, the joins are already waiting to be sent.
      if (connectedBefore) new Set([...this.openChannels].map((open) => open.channelId)).forEach((channelId) => socket.emit('join_channel', channelId));
      connectedBefore = true;
      console.log('Connected to socket server:', socket.id);
    });

    socket.on('connect_error', (error) => {
      if (isExpiredSession(error) && !renewalTried) {
        renewalTried = true;
        void reconnectRenewed();
        return;
      }
      console.warn('Socket connect failed:', error.message);
    });

    socket.on('disconnect', () => {
      console.log('Disconnected from socket server');
    });
  }

  /**
   * Joins a channel, so its new messages arrive live, and joins it again whenever the connection comes back. Call it after connect().
   * Returns a function for when the screen closes: the channel is then no longer joined again.
   */
  joinChannel(channelId: string): () => void {
    const open = { channelId };
    this.openChannels.add(open);
    this.socket?.emit('join_channel', channelId);
    return () => { this.openChannels.delete(open); };
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }
}

export const socketService = new SocketService();
