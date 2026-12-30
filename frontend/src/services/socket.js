import { io } from 'socket.io-client';
import { API_BASE_URL, getTokens } from './api.js';

let socketInstance = null;

export function getSocket() {
  const { accessToken } = getTokens();
  if (!accessToken) return null;

  if (!socketInstance) {
    const baseUrl = API_BASE_URL.replace(/\/api\/v1\/?$/, '');
    socketInstance = io(baseUrl, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling']
    });
  } else if (socketInstance.auth?.token !== accessToken) {
    socketInstance.auth = { token: accessToken };
    socketInstance.disconnect();
    socketInstance.connect();
  }

  return socketInstance;
}

export function disconnectSocket() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
