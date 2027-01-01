'use strict';

const http = require('http');
const crypto = require('crypto');
const os = require('os');
const QRCode = require('qrcode');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const VIRTUAL_IFACE_RE = /^(lo|virbr|docker|br-|veth|vmnet|vboxnet|tun|tap|tailscale|wg)/i;

function listLanIps() {
  const ifaces = os.networkInterfaces();
  const primary = [];
  const secondary = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (!Array.isArray(addrs)) continue;
    const isVirtual = VIRTUAL_IFACE_RE.test(name);
    for (const a of addrs) {
      if (!a || a.internal || a.family !== 'IPv4') continue;
      if (isVirtual || a.address.startsWith('192.168.122.')) {
        secondary.push({ name, address: a.address });
      } else {
        primary.push({ name, address: a.address });
      }
    }
  }
  return [...primary, ...secondary];
}

function encodeWsFrame(opcode, payloadBuf) {
  const data = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(String(payloadBuf || ''), 'utf8');
  const len = data.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x80 | (opcode & 0x0f), len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeUInt32BE(0, 2);
    header.writeUInt32BE(len, 6);
  }
  return Buffer.concat([header, data]);
}

function sendWsJson(socket, obj) {
  if (!socket || socket.destroyed || !socket.writable) return false;
  try {
    const raw = JSON.stringify(obj);
    if (Buffer.byteLength(raw, 'utf8') > 1950) return false;
    socket.write(encodeWsFrame(0x01, raw));
    return true;
  } catch {
    return false;
  }
}

class CoyoteWsRelay {
  constructor(onEvent) {
    this.onEvent = typeof onEvent === 'function' ? onEvent : () => {};
    this.server = null;
    this.port = 9999;
    this.host = '';
    this.clientId = crypto.randomUUID();
    this.boundSocket = null;
    this.boundTargetId = '';
    this.heartbeatTimer = null;
    this.sockets = new Set();
    this.strength = { a: 0, b: 0, maxA: 200, maxB: 200 };
    this.civet = { connected: false, pressure: 0, edgeState: 0, updatedAt: 0 };
    this.qrUrl = '';
    this.qrDataUrl = '';
  }

  getState() {
    return {
      running: Boolean(this.server),
      bound: Boolean(this.boundSocket && !this.boundSocket.destroyed && this.boundTargetId),
      host: this.host,
      port: this.port,
      ips: listLanIps(),
      clientId: this.clientId,
      targetId: this.boundTargetId,
      qrUrl: this.qrUrl,
      qrDataUrl: this.qrDataUrl,
      strength: { ...this.strength },
      civet: { ...this.civet }
    };
  }

  emitState(extra = {}) {
    this.onEvent({ type: 'state', ...this.getState(), ...extra });
  }

  async start(opts = {}) {
    const ips = listLanIps();
    const desiredHost = (opts.host && String(opts.host).trim()) || (ips[0]?.address || '127.0.0.1');
    const desiredPort = Math.max(1024, Math.min(65535, Number(opts.port) || 9999));

    if (this.server && this.host === desiredHost && this.port === desiredPort) {
      return this.getState();
    }
    await this.stop();

    this.host = desiredHost;
    this.port = desiredPort;
    this.clientId = crypto.randomUUID();
    this.boundSocket = null;
    this.boundTargetId = '';
    this.strength = { a: 0, b: 0, maxA: 200, maxB: 200 };

    this.server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('OmniDeck Coyote V3 WebSocket Relay');
    });

    this.server.on('upgrade', (req, socket) => this._handleUpgrade(req, socket));

    await new Promise((resolve, reject) => {
      const onErr = (err) => reject(err);
      this.server.once('error', onErr);
      this.server.listen(this.port, '0.0.0.0', () => {
        this.server.removeListener('error', onErr);
        resolve();
      });
    });

    this.qrUrl = `https://www.dungeon-lab.com/app-download.php#DGLAB-SOCKET#ws://${this.host}:${this.port}/${this.clientId}`;
    this.qrDataUrl = await QRCode.toDataURL(this.qrUrl, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M'
    });

    this.heartbeatTimer = setInterval(() => {
      if (this.boundSocket && !this.boundSocket.destroyed && this.boundTargetId) {
        sendWsJson(this.boundSocket, {
          type: 'heartbeat',
          clientId: this.clientId,
          targetId: this.boundTargetId,
          message: '200'
        });
      }
    }, 25000);

    this.emitState();
    return this.getState();
  }

  async stop() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.boundSocket && !this.boundSocket.destroyed) {
      sendWsJson(this.boundSocket, {
        type: 'break',
        clientId: this.clientId,
        targetId: this.boundTargetId,
        message: '209'
      });
    }
    for (const s of this.sockets) {
      try { s.destroy(); } catch { /* ignore */ }
    }
    this.sockets.clear();
    this.boundSocket = null;
    this.boundTargetId = '';
    if (this.server) {
      const srv = this.server;
      this.server = null;
      await new Promise((resolve) => {
        try { srv.close(() => resolve()); } catch { resolve(); }
      });
    }
    this.emitState();
    return this.getState();
  }

  _handleUpgrade(req, socket) {
    const upgrade = String(req.headers.upgrade || '').toLowerCase();
    const wsKey = req.headers['sec-websocket-key'];
    if (upgrade !== 'websocket' || !wsKey) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = crypto.createHash('sha1').update(wsKey + WS_GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    const appId = crypto.randomUUID();
    this.sockets.add(socket);

    // Send initial DG-LAB Socket Control v3 welcome assigning targetId
    sendWsJson(socket, {
      type: 'bind',
      clientId: appId,
      targetId: '',
      message: 'targetId'
    });

    let recvBuf = Buffer.alloc(0);

    socket.on('data', (chunk) => {
      recvBuf = Buffer.concat([recvBuf, chunk]);
      while (recvBuf.length >= 2) {
        const b0 = recvBuf[0];
        const b1 = recvBuf[1];
        const opcode = b0 & 0x0f;
        const masked = (b1 & 0x80) !== 0;
        let payloadLen = b1 & 0x7f;
        let offset = 2;

        if (payloadLen === 126) {
          if (recvBuf.length < 4) return;
          payloadLen = recvBuf.readUInt16BE(2);
          offset = 4;
        } else if (payloadLen === 127) {
          if (recvBuf.length < 10) return;
          payloadLen = recvBuf.readUInt32BE(6);
          offset = 10;
        }

        const maskLen = masked ? 4 : 0;
        if (recvBuf.length < offset + maskLen + payloadLen) return;

        let payload = recvBuf.subarray(offset + maskLen, offset + maskLen + payloadLen);
        if (masked) {
          const mask = recvBuf.subarray(offset, offset + 4);
          const unmasked = Buffer.allocUnsafe(payloadLen);
          for (let i = 0; i < payloadLen; i++) {
            unmasked[i] = payload[i] ^ mask[i & 3];
          }
          payload = unmasked;
        }
        recvBuf = recvBuf.subarray(offset + maskLen + payloadLen);

        if (opcode === 0x08) {
          try { socket.write(encodeWsFrame(0x08, Buffer.alloc(0))); } catch { /* ignore */ }
          socket.end();
          return;
        }
        if (opcode === 0x09) {
          try { socket.write(encodeWsFrame(0x0a, payload)); } catch { /* ignore */ }
          continue;
        }
        if (opcode === 0x01) {
          this._handleMessage(socket, appId, payload.toString('utf8'));
        }
      }
    });

    const cleanup = () => {
      this.sockets.delete(socket);
      if (this.boundSocket === socket) {
        this.boundSocket = null;
        this.boundTargetId = '';
        this.strength = { a: 0, b: 0, maxA: 200, maxB: 200 };
        this.emitState({ reason: 'disconnected' });
      }
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  }

  _handleMessage(socket, appId, text) {
    let msg;
    try { msg = JSON.parse(text); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'bind' && msg.message === 'DGLAB') {
      const reqClient = String(msg.clientId || '');
      const reqTarget = String(msg.targetId || appId);
      if (reqClient !== this.clientId) {
        sendWsJson(socket, { type: 'bind', clientId: reqClient, targetId: reqTarget, message: '401' });
        return;
      }
      this.boundSocket = socket;
      this.boundTargetId = reqTarget;
      sendWsJson(socket, {
        type: 'bind',
        clientId: this.clientId,
        targetId: this.boundTargetId,
        message: '200'
      });
      this.emitState({ reason: 'bound' });
      return;
    }

    if (msg.type === 'heartbeat') {
      sendWsJson(socket, {
        type: 'heartbeat',
        clientId: this.clientId,
        targetId: this.boundTargetId || appId,
        message: '200'
      });
      return;
    }

    if (msg.type === 'msg' && typeof msg.message === 'string') {
      if (msg.message.startsWith('strength-')) {
        const parts = msg.message.slice(9).split('+').map((n) => Number(n));
        if (parts.length >= 4 && parts.every(Number.isFinite)) {
          this.strength = {
            a: parts[0],
            b: parts[1],
            maxA: parts[2],
            maxB: parts[3]
          };
          this.emitState({ reason: 'strength' });
        }
      } else if (msg.message.startsWith('feedback-')) {
        this.onEvent({ type: 'feedback', raw: msg.message, index: Number(msg.message.slice(9)) });
      }
      return;
    }

    // DG-LAB 4.0 V4 Socket Control: devices.snapshot / devices.patch (BMTR_1 Civet)
    if (msg.type === 'devices.snapshot' || msg.type === 'devices.patch') {
      const devices = Array.isArray(msg.devices)
        ? msg.devices
        : (Array.isArray(msg.payload?.devices) ? msg.payload.devices : (msg.device ? [msg.device] : []));
      for (const dev of devices) {
        if (!dev || typeof dev !== 'object') continue;
        const devType = String(dev.deviceType || dev.type || dev.model || '').toUpperCase();
        if (devType === 'BMTR_1' || devType.includes('CIVET') || typeof dev.pressure === 'number') {
          if (typeof dev.connectState === 'string') {
            this.civet.connected = dev.connectState.toLowerCase() === 'connected';
          } else if (typeof dev.connected === 'boolean') {
            this.civet.connected = dev.connected;
          } else {
            this.civet.connected = true;
          }
          if (typeof dev.pressure === 'number' && Number.isFinite(dev.pressure)) {
            this.civet.pressure = dev.pressure;
            this.civet.updatedAt = Date.now();
          }
          const es = dev.edge?.edgeState ?? dev.edgeState;
          if (typeof es === 'number' && Number.isFinite(es)) {
            this.civet.edgeState = es;
          }
          this.onEvent({ type: 'civet', civet: { ...this.civet } });
        }
      }
    }
  }

  sendStrength(channel, value, mode = 2) {
    if (!this.boundSocket || this.boundSocket.destroyed || !this.boundTargetId) return false;
    const ch = channel === 2 || channel === 'B' ? 2 : 1;
    const cap = ch === 1 ? this.strength.maxA : this.strength.maxB;
    const clamped = Math.max(0, Math.min(cap, Math.round(Number(value) || 0)));
    return sendWsJson(this.boundSocket, {
      type: 'msg',
      clientId: this.clientId,
      targetId: this.boundTargetId,
      message: `strength-${ch}+${mode}+${clamped}`
    });
  }

  sendPulse(channel, hexFrames) {
    if (!this.boundSocket || this.boundSocket.destroyed || !this.boundTargetId) return false;
    if (!Array.isArray(hexFrames) || hexFrames.length === 0) return false;
    const ch = channel === 2 || channel === 'B' ? 'B' : 'A';
    return sendWsJson(this.boundSocket, {
      type: 'msg',
      clientId: this.clientId,
      targetId: this.boundTargetId,
      message: `pulse-${ch}:${JSON.stringify(hexFrames)}`
    });
  }

  clearChannel(channel) {
    if (!this.boundSocket || this.boundSocket.destroyed || !this.boundTargetId) return false;
    const ch = channel === 2 || channel === 'B' ? 2 : 1;
    return sendWsJson(this.boundSocket, {
      type: 'msg',
      clientId: this.clientId,
      targetId: this.boundTargetId,
      message: `clear-${ch}`
    });
  }
}

module.exports = { CoyoteWsRelay, listLanIps };
