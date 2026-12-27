import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  MAX_ROOM_PEERS,
  MAX_SIGNALING_PAYLOAD_BYTES,
  generateRoomCode,
  isValidPeerId,
  isValidRoomCode,
  sanitizeDeviceKind,
  sanitizeDisplayName,
} from './src/shared/protocol.ts';
import type {
  ClientSignalingMessage,
  PeerInfo,
  ServerSignalingMessage,
} from './src/shared/protocol.ts';
import {
  JoinRateLimiter,
  isValidSpaceToken,
  sanitizeJoinMode,
  validateJoinAccess,
} from './src/shared/roomSecurity.ts';
import { DailyIpHasher, normalizeClientIp } from './src/shared/wifiDiscovery.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

interface RoomMember {
  socket: WebSocket;
  info: PeerInfo;
  isAlive: boolean;
}

interface ActiveRoom {
  spaceId: string;
  roomCode: string;
  locked: boolean;
  members: Map<string, RoomMember>;
}

// Keyed by `space:${spaceId}`
const rooms = new Map<string, ActiveRoom>();
// Active 6-digit code lookup -> roomKey (`space:${spaceId}`)
const codeToRoomKey = new Map<string, string>();
// Same Wi-Fi ephemeral presence keyed by daily-salted IP hash
const wifiGroups = new Map<string, Map<string, RoomMember>>();
const dailyIpHasher = new DailyIpHasher();
const joinRateLimiter = new JoinRateLimiter();

function generateSpaceToken(): string {
  return `spc_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
}

function allocateUnusedRoomCode(preferredCode: string): string {
  if (!codeToRoomKey.has(preferredCode)) {
    return preferredCode;
  }
  for (let i = 0; i < 40; i++) {
    const candidate = generateRoomCode();
    if (!codeToRoomKey.has(candidate)) {
      return candidate;
    }
  }
  return preferredCode;
}

function sendJson(socket: WebSocket, payload: ServerSignalingMessage): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

function broadcastToRoom(
  roomKey: string,
  payload: ServerSignalingMessage,
  excludePeerId?: string
): void {
  const room = rooms.get(roomKey);
  if (!room) return;
  for (const [peerId, member] of room.members.entries()) {
    if (peerId === excludePeerId) continue;
    sendJson(member.socket, payload);
  }
}

function removeFromRoom(roomKey: string, peerId: string, expectedSocket?: WebSocket): void {
  const room = rooms.get(roomKey);
  if (!room) return;
  const current = room.members.get(peerId);
  if (!current) return;
  if (expectedSocket && current.socket !== expectedSocket) return;
  room.members.delete(peerId);
  broadcastToRoom(roomKey, { type: 'peer-left', peerId });
  if (room.members.size === 0) {
    rooms.delete(roomKey);
    if (codeToRoomKey.get(room.roomCode) === roomKey) {
      codeToRoomKey.delete(room.roomCode);
    }
  }
}

function broadcastWifiGroup(wifiHash: string): void {
  const group = wifiGroups.get(wifiHash);
  if (!group) return;
  const entries = Array.from(group.entries());
  for (const [selfId, member] of entries) {
    const others: PeerInfo[] = [];
    for (const [otherId, otherMember] of entries) {
      if (otherId !== selfId) {
        others.push(otherMember.info);
      }
    }
    sendJson(member.socket, {
      type: 'wifi-peers',
      peers: others,
    });
  }
}

function removeFromWifiGroup(
  wifiHash: string,
  peerId: string,
  expectedSocket?: WebSocket
): void {
  const group = wifiGroups.get(wifiHash);
  if (!group) return;
  const current = group.get(peerId);
  if (!current) return;
  if (expectedSocket && current.socket !== expectedSocket) return;
  group.delete(peerId);
  if (group.size === 0) {
    wifiGroups.delete(wifiHash);
  } else {
    broadcastWifiGroup(wifiHash);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Lightweight health endpoint (no file storage or upload endpoints)
  app.get('/api/health', (_req, res) => {
    let activePeers = 0;
    for (const room of rooms.values()) activePeers += room.members.size;
    res.json({
      ok: true,
      rooms: rooms.size,
      peers: activePeers,
    });
  });

  // Explicitly block any unexpected upload attempts
  app.post('/api/*', (_req, res) => {
    res.status(404).json({ error: 'TRIYUGA SHARE transfers files directly between devices.' });
  });

  const httpServer = http.createServer(app);

  // Ephemeral WebSocket signaling server on /ws — strictly 64 KB max payload
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: MAX_SIGNALING_PAYLOAD_BYTES,
  });

  const heartbeatInterval = setInterval(() => {
    for (const [roomKey, room] of rooms.entries()) {
      for (const [peerId, member] of room.members.entries()) {
        if (!member.isAlive) {
          try {
            member.socket.terminate();
          } catch {
            // ignore close errors
          }
          removeFromRoom(roomKey, peerId, member.socket);
          continue;
        }
        member.isAlive = false;
        try {
          member.socket.ping();
        } catch {
          removeFromRoom(roomKey, peerId, member.socket);
        }
      }
    }
    for (const [wifiHash, group] of wifiGroups.entries()) {
      for (const [peerId, member] of group.entries()) {
        if (!member.isAlive) {
          try {
            member.socket.terminate();
          } catch {
            // ignore
          }
          removeFromWifiGroup(wifiHash, peerId, member.socket);
          continue;
        }
        member.isAlive = false;
        try {
          member.socket.ping();
        } catch {
          removeFromWifiGroup(wifiHash, peerId, member.socket);
        }
      }
    }
  }, 25000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  wss.on('connection', (socket, req) => {
    const clientIp = normalizeClientIp(
      req.headers['x-forwarded-for'],
      req.socket.remoteAddress
    );
    const socketWifiHash = dailyIpHasher.hashIp(clientIp);

    let currentRoomKey: string | null = null;
    let currentPeerId: string | null = null;
    let currentWifiPeerId: string | null = null;
    let currentWifiHash: string | null = null;
    let messageWindowStart = Date.now();
    let messageCount = 0;

    socket.on('pong', () => {
      if (currentRoomKey && currentPeerId) {
        const member = rooms.get(currentRoomKey)?.members.get(currentPeerId);
        if (member && member.socket === socket) {
          member.isAlive = true;
        }
      }
      if (currentWifiHash && currentWifiPeerId) {
        const wifiMember = wifiGroups.get(currentWifiHash)?.get(currentWifiPeerId);
        if (wifiMember && wifiMember.socket === socket) {
          wifiMember.isAlive = true;
        }
      }
    });

    socket.on('message', (rawData, isBinary) => {
      // Strictly reject binary payloads: file bytes must never hit the server.
      if (isBinary) {
        sendJson(socket, {
          type: 'error',
          code: 'INVALID_MESSAGE',
          message: 'Unsupported message format.',
        });
        return;
      }

      // Simple per-connection rate guard against flooding
      const now = Date.now();
      if (now - messageWindowStart > 1000) {
        messageWindowStart = now;
        messageCount = 0;
      }
      messageCount += 1;
      if (messageCount > 120) {
        sendJson(socket, {
          type: 'error',
          code: 'RATE_LIMIT',
          message: 'Too many requests right now. Please wait a moment.',
        });
        return;
      }

      let message: ClientSignalingMessage;
      try {
        message = JSON.parse(rawData.toString('utf8')) as ClientSignalingMessage;
      } catch {
        sendJson(socket, {
          type: 'error',
          code: 'INVALID_MESSAGE',
          message: 'Could not read that request.',
        });
        return;
      }

      if (!message || typeof message.type !== 'string') {
        sendJson(socket, {
          type: 'error',
          code: 'INVALID_MESSAGE',
          message: 'Incomplete request.',
        });
        return;
      }

      if (message.type === 'ping') {
        if (currentRoomKey && currentPeerId) {
          const member = rooms.get(currentRoomKey)?.members.get(currentPeerId);
          if (member && member.socket === socket) member.isAlive = true;
        }
        if (currentWifiHash && currentWifiPeerId) {
          const wifiMember = wifiGroups.get(currentWifiHash)?.get(currentWifiPeerId);
          if (wifiMember && wifiMember.socket === socket) wifiMember.isAlive = true;
        }
        sendJson(socket, { type: 'pong' });
        return;
      }

      if (message.type === 'wifi-presence') {
        if (!isValidPeerId(message.peerId)) return;
        const hash = socketWifiHash;
        if (!hash) {
          sendJson(socket, { type: 'wifi-peers', peers: [] });
          return;
        }

        if (!message.enabled) {
          if (currentWifiHash && currentWifiPeerId) {
            removeFromWifiGroup(currentWifiHash, currentWifiPeerId, socket);
          }
          currentWifiHash = null;
          currentWifiPeerId = null;
          sendJson(socket, { type: 'wifi-peers', peers: [] });
          return;
        }

        const displayName = sanitizeDisplayName(message.displayName || 'Device');
        const deviceKind = sanitizeDeviceKind(message.deviceKind);

        if (currentWifiHash && currentWifiPeerId && currentWifiHash !== hash) {
          removeFromWifiGroup(currentWifiHash, currentWifiPeerId, socket);
        }

        let group = wifiGroups.get(hash);
        if (!group) {
          group = new Map<string, RoomMember>();
          wifiGroups.set(hash, group);
        }

        const existingWifiPeer = group.get(message.peerId);
        if (!existingWifiPeer && group.size >= MAX_ROOM_PEERS) {
          sendJson(socket, { type: 'wifi-peers', peers: [] });
          return;
        }

        const peerInfo: PeerInfo = {
          peerId: message.peerId,
          displayName,
          deviceKind,
          joinedAt: existingWifiPeer ? existingWifiPeer.info.joinedAt : Date.now(),
        };

        group.set(message.peerId, { socket, info: peerInfo, isAlive: true });
        currentWifiHash = hash;
        currentWifiPeerId = message.peerId;
        broadcastWifiGroup(hash);
        return;
      }

      if (message.type === 'join') {
        const trimmedCode =
          typeof message.roomCode === 'string' ? message.roomCode.trim() : '';
        const peerId = typeof message.peerId === 'string' ? message.peerId : '';
        const requestedMode = sanitizeJoinMode(message.mode);

        let lookupRoomKey: string | undefined;
        let lookupRoom: ActiveRoom | undefined;
        if (requestedMode === 'reconnect' && isValidSpaceToken(message.spaceId)) {
          lookupRoomKey = `space:${message.spaceId}`;
          lookupRoom = rooms.get(lookupRoomKey);
          if (!lookupRoom && isValidRoomCode(trimmedCode)) {
            const byCodeKey = codeToRoomKey.get(trimmedCode);
            if (byCodeKey && rooms.has(byCodeKey)) {
              lookupRoomKey = byCodeKey;
              lookupRoom = rooms.get(byCodeKey);
            }
          }
        } else if (isValidRoomCode(trimmedCode)) {
          const byCodeKey = codeToRoomKey.get(trimmedCode);
          if (byCodeKey && rooms.has(byCodeKey)) {
            lookupRoomKey = byCodeKey;
            lookupRoom = rooms.get(byCodeKey);
          }
        }

        const validation = validateJoinAccess({
          mode: requestedMode,
          roomCode: trimmedCode,
          spaceId: message.spaceId,
          peerId,
          clientIp,
          existingRoom: lookupRoom
            ? {
                locked: lookupRoom.locked,
                memberCount: lookupRoom.members.size,
                hasMember: Boolean(peerId && lookupRoom.members.has(peerId)),
              }
            : null,
          rateLimiter: joinRateLimiter,
          nowMs: now,
        });

        if (!validation.ok) {
          if (validation.recordFailure) {
            joinRateLimiter.recordFailure(clientIp, now);
          }
          sendJson(socket, {
            type: 'error',
            code: validation.code,
            message: validation.message,
          });
          return;
        }

        const displayName = sanitizeDisplayName(message.displayName || 'Device');
        const deviceKind = sanitizeDeviceKind(message.deviceKind);

        // Leave previous room if switching
        if (currentRoomKey && currentPeerId) {
          const prevRoom = rooms.get(currentRoomKey);
          const sameRoomTarget =
            prevRoom &&
            ((isValidSpaceToken(message.spaceId) && prevRoom.spaceId === message.spaceId) ||
              (!isValidSpaceToken(message.spaceId) && prevRoom.roomCode === trimmedCode)) &&
            currentPeerId === peerId;
          if (!sameRoomTarget) {
            removeFromRoom(currentRoomKey, currentPeerId, socket);
          }
        }

        let targetRoomKey: string;
        let resolvedSpaceId: string;
        let resolvedRoomCode = trimmedCode;

        if (validation.effectiveMode === 'create') {
          resolvedSpaceId =
            isValidSpaceToken(message.spaceId) && !rooms.has(`space:${message.spaceId}`)
              ? message.spaceId
              : generateSpaceToken();
          resolvedRoomCode = allocateUnusedRoomCode(trimmedCode);
          targetRoomKey = `space:${resolvedSpaceId}`;
        } else if (validation.effectiveMode === 'reconnect') {
          if (lookupRoom && lookupRoomKey) {
            targetRoomKey = lookupRoomKey;
            resolvedSpaceId = lookupRoom.spaceId;
            resolvedRoomCode = lookupRoom.roomCode;
          } else {
            resolvedSpaceId = message.spaceId as string;
            resolvedRoomCode = allocateUnusedRoomCode(trimmedCode);
            targetRoomKey = `space:${resolvedSpaceId}`;
          }
        } else {
          // Strict join: lookupRoom was already validated non-empty and unlocked
          targetRoomKey = lookupRoomKey!;
          resolvedSpaceId = lookupRoom!.spaceId;
          resolvedRoomCode = lookupRoom!.roomCode;
        }

        let room = rooms.get(targetRoomKey);
        if (!room) {
          room = {
            spaceId: resolvedSpaceId,
            roomCode: resolvedRoomCode,
            locked: false,
            members: new Map<string, RoomMember>(),
          };
          rooms.set(targetRoomKey, room);
        }
        codeToRoomKey.set(room.roomCode, targetRoomKey);

        const existingSamePeer = room.members.get(peerId);
        if (!existingSamePeer && room.members.size >= MAX_ROOM_PEERS) {
          sendJson(socket, {
            type: 'error',
            code: 'ROOM_FULL',
            message: `This room already has ${MAX_ROOM_PEERS} connected devices.`,
          });
          return;
        }

        if (existingSamePeer && existingSamePeer.socket !== socket) {
          try {
            existingSamePeer.socket.close(4000, 'Reconnected from another tab');
          } catch {
            // ignore
          }
        }

        const selfInfo: PeerInfo = {
          peerId,
          displayName,
          deviceKind,
          joinedAt: existingSamePeer ? existingSamePeer.info.joinedAt : Date.now(),
        };

        const otherPeers: PeerInfo[] = [];
        for (const [otherId, member] of room.members.entries()) {
          if (otherId === peerId) continue;
          otherPeers.push(member.info);
        }

        room.members.set(peerId, { socket, info: selfInfo, isAlive: true });
        currentRoomKey = targetRoomKey;
        currentPeerId = peerId;

        sendJson(socket, {
          type: 'joined',
          roomCode: room.roomCode,
          spaceId: room.spaceId,
          locked: room.locked,
          self: selfInfo,
          peers: otherPeers,
        });

        broadcastToRoom(
          targetRoomKey,
          existingSamePeer
            ? { type: 'peer-updated', peer: selfInfo }
            : { type: 'peer-joined', peer: selfInfo },
          peerId
        );
        return;
      }

      if (message.type === 'set-room-lock') {
        if (!currentRoomKey || !currentPeerId) return;
        const room = rooms.get(currentRoomKey);
        if (!room) return;
        const member = room.members.get(currentPeerId);
        if (!member || member.socket !== socket) return;
        if (typeof message.locked !== 'boolean') return;

        room.locked = message.locked;
        broadcastToRoom(currentRoomKey, {
          type: 'room-lock-changed',
          locked: room.locked,
          byPeerId: currentPeerId,
        });
        return;
      }

      if (message.type === 'rename') {
        const cleanName = sanitizeDisplayName(message.displayName || 'Device');
        if (currentRoomKey && currentPeerId) {
          const member = rooms.get(currentRoomKey)?.members.get(currentPeerId);
          if (member && member.socket === socket) {
            member.info = {
              ...member.info,
              displayName: cleanName,
            };
            broadcastToRoom(currentRoomKey, { type: 'peer-updated', peer: member.info });
          }
        }
        if (currentWifiHash && currentWifiPeerId) {
          const wifiMember = wifiGroups.get(currentWifiHash)?.get(currentWifiPeerId);
          if (wifiMember && wifiMember.socket === socket) {
            wifiMember.info = {
              ...wifiMember.info,
              displayName: cleanName,
            };
            broadcastWifiGroup(currentWifiHash);
          }
        }
        return;
      }

      if (message.type === 'leave') {
        if (currentRoomKey && currentPeerId) {
          removeFromRoom(currentRoomKey, currentPeerId, socket);
          currentRoomKey = null;
          currentPeerId = null;
        }
        return;
      }

      if (message.type === 'offer' || message.type === 'answer' || message.type === 'ice-candidate') {
        const scope = message.scope === 'wifi' ? 'wifi' : 'room';
        let fromPeerId: string | null = null;
        let target: RoomMember | undefined;

        if (scope === 'wifi') {
          if (!currentWifiHash || !currentWifiPeerId) return;
          const group = wifiGroups.get(currentWifiHash);
          if (!group || message.targetPeerId === currentWifiPeerId) return;
          fromPeerId = currentWifiPeerId;
          target = group.get(message.targetPeerId);
        } else {
          if (!currentRoomKey || !currentPeerId) return;
          const room = rooms.get(currentRoomKey);
          if (!room || message.targetPeerId === currentPeerId) return;
          fromPeerId = currentPeerId;
          target = room.members.get(message.targetPeerId);
        }

        if (!target || !fromPeerId) return;

        if (message.type === 'offer') {
          sendJson(target.socket, {
            type: 'offer',
            fromPeerId,
            sdp: message.sdp,
            scope,
          });
        } else if (message.type === 'answer') {
          sendJson(target.socket, {
            type: 'answer',
            fromPeerId,
            sdp: message.sdp,
            scope,
          });
        } else {
          sendJson(target.socket, {
            type: 'ice-candidate',
            fromPeerId,
            candidate: message.candidate,
            scope,
          });
        }
      }
    });

    socket.on('close', () => {
      if (currentRoomKey && currentPeerId) {
        removeFromRoom(currentRoomKey, currentPeerId, socket);
        currentRoomKey = null;
        currentPeerId = null;
      }
      if (currentWifiHash && currentWifiPeerId) {
        removeFromWifiGroup(currentWifiHash, currentWifiPeerId, socket);
        currentWifiHash = null;
        currentWifiPeerId = null;
      }
    });

    socket.on('error', () => {
      if (currentRoomKey && currentPeerId) {
        removeFromRoom(currentRoomKey, currentPeerId, socket);
        currentRoomKey = null;
        currentPeerId = null;
      }
      if (currentWifiHash && currentWifiPeerId) {
        removeFromWifiGroup(currentWifiHash, currentWifiPeerId, socket);
        currentWifiHash = null;
        currentWifiPeerId = null;
      }
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`TRIYUGA SHARE server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TRIYUGA SHARE server:', err);
  process.exit(1);
});
