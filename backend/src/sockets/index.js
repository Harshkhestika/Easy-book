import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';

let ioInstance = null;

export function initSocketServer(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: [env.clientUrl, 'http://localhost:5173', 'http://localhost:5175'],
      credentials: true
    }
  });

  ioInstance.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Authentication required'));

      const payload = jwt.verify(token, env.jwtAccessSecret);
      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        include: {
          branchAssignments: { where: { isCurrent: true } }
        }
      });

      if (!user || !user.isActive || user.tokenVersion !== payload.tokenVersion) {
        return next(new Error('Unauthorized socket session'));
      }

      socket.user = user;
      next();
    } catch {
      next(new Error('Invalid socket token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    const { user } = socket;
    socket.join(`user:${user.id}`);
    socket.join(`company:${user.companyId}`);

    if (user.userType === 'OWNER') {
      socket.join(`company:${user.companyId}:owners`);
    } else {
      for (const assignment of user.branchAssignments) {
        socket.join(`branch:${assignment.branchId}`);
      }
    }

    socket.on('presence:heartbeat', async () => {
      await prisma.user.update({
        where: { id: user.id },
        data: { lastActiveAt: new Date() }
      }).catch(() => {});
    });
  });

  return ioInstance;
}

export function getIO() {
  return ioInstance;
}
