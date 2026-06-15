const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const { GameRoom, generateRoomCode } = require('./GameRoom');
const GameRound = require('./GameRound');
const { MIN_BET } = require('./constants');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  connectionStateRecovery: { maxDisconnection: 120 },
  pingTimeout: 60000,
  pingInterval: 25000,
});

// 静态文件服务
app.use(express.static(path.join(__dirname, '..', 'public')));

// 首页
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// 游戏页（直接访问 /game）
app.get('/game', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'game.html'));
});

// ========== 全局状态 ==========
const rooms = new Map();       // roomCode -> GameRoom
const socketRooms = new Map(); // socketId -> roomCode

// ========== 工具函数 ==========
function getRoomBySocket(socketId) {
  const code = socketRooms.get(socketId);
  return code ? rooms.get(code) : null;
}

function broadcastRoom(room) {
  room._io = io;
  room.broadcast(io);
}

// ========== Socket.io 事件 ==========
io.on('connection', (socket) => {
  console.log(`🔌 连接: ${socket.id}`);

  // --- 创建房间 ---
  socket.on('createRoom', ({ playerName }) => {
    const name = (playerName || '玩家').trim().slice(0, 12) || '玩家';
    const code = generateRoomCode(rooms);
    const room = new GameRoom(code, socket.id, name);
    room._io = io;
    room.addPlayer(socket.id, name);
    room.sitDown(socket.id, 0); // 房主自动坐1号位
    rooms.set(code, room);
    socketRooms.set(socket.id, code);
    socket.join(code);

    console.log(`🏠 房间 ${code} 由 ${name} 创建`);
    broadcastRoom(room);
    socket.emit('roomCreated', { roomCode: code, playerName: name });
  });

  // --- 加入房间 ---
  socket.on('joinRoom', ({ roomCode, playerName }) => {
    const code = (roomCode || '').toUpperCase().trim();
    const name = (playerName || '玩家').trim().slice(0, 12) || '玩家';
    const room = rooms.get(code);

    if (!room) {
      socket.emit('error', { message: '房间不存在，请检查房间码' });
      return;
    }
    if (room.phase !== 'lobby' && room.phase !== 'settlement') {
      socket.emit('error', { message: '游戏正在进行中，请等待下一局' });
      return;
    }
    // 检查是否已有此玩家的重连
    const existingPlayerId = [...room.players.keys()].find(
      pid => room.players.get(pid).name === name && !room.players.get(pid).connected
    );
    if (existingPlayerId) {
      room.setPlayerReconnected(existingPlayerId, socket.id);
    }

    room.addPlayer(socket.id, name);
    // 自动坐到第一个空位
    const firstEmpty = room.seats.findIndex(s => s.type === 'empty');
    if (firstEmpty >= 0) room.sitDown(socket.id, firstEmpty);
    socketRooms.set(socket.id, code);
    socket.join(code);

    console.log(`👤 ${name} 加入房间 ${code}`);
    broadcastRoom(room);
    socket.emit('roomJoined', { roomCode: code, playerName: name });
  });

  // --- 坐下 ---
  socket.on('sitDown', ({ seatIndex }) => {
    const room = getRoomBySocket(socket.id);
    if (!room) return;
    const result = room.sitDown(socket.id, seatIndex);
    if (result.error) {
      socket.emit('error', { message: result.error });
      return;
    }
    broadcastRoom(room);
  });

  // --- 站起（指定座位） ---
  socket.on('standUp', ({ seatIndex }) => {
    const room = getRoomBySocket(socket.id);
    if (!room) return;
    const result = room.standUp(socket.id, seatIndex);
    if (result?.error) { socket.emit('error', { message: result.error }); return; }
    broadcastRoom(room);
  });

  // --- 加AI（任何人都可以） ---
  socket.on('addAI', ({ seatIndex }) => {
    const room = getRoomBySocket(socket.id);
    if (!room) return;
    const result = room.addAI(seatIndex);
    if (result.error) { socket.emit('error', { message: result.error }); return; }
    broadcastRoom(room);
  });

  // --- 移除AI（仅房主） ---
  socket.on('removeAI', ({ seatIndex }) => {
    const room = getRoomBySocket(socket.id);
    if (!room) return;
    const result = room.removeAI(seatIndex, socket.id);
    if (result.error) { socket.emit('error', { message: result.error }); return; }
    broadcastRoom(room);
  });

  // --- 下注（指定座位） ---
  socket.on('placeBet', ({ seatIndex, amount }) => {
    const room = getRoomBySocket(socket.id);
    if (!room || !room.round) return;
    const result = room.round.placeBet(socket.id, seatIndex, amount);
    if (result?.error) {
      socket.emit('error', { message: result.error });
      return;
    }
    broadcastRoom(room);
  });

  // --- 发牌（仅房主） ---
  socket.on('deal', () => {
    const room = getRoomBySocket(socket.id);
    if (!room) return;
    if (!room.isHost(socket.id) && room.phase !== 'betting') {
      socket.emit('error', { message: '只有房主可以发牌' });
      return;
    }
    if (room.phase !== 'betting') {
      socket.emit('error', { message: '当前不是下注阶段' });
      return;
    }

    room.round = new GameRound(room);
    room.round._getIO = () => io;
    const result = room.round.deal();
    if (result?.error) {
      socket.emit('error', { message: result.error });
      return;
    }
    room._io = io;
    broadcastRoom(room);
  });

  // --- 玩家行动 ---
  socket.on('playerAction', ({ action, handIdx }) => {
    const room = getRoomBySocket(socket.id);
    if (!room || !room.round) return;
    const result = room.round.playerAction(socket.id, action, handIdx);
    if (result?.error) {
      socket.emit('error', { message: result.error });
      return;
    }
    broadcastRoom(room);
  });

  // --- 开始下注（新一局） ---
  socket.on('startBetting', () => {
    const room = getRoomBySocket(socket.id);
    if (!room) return;
    if (!room.isHost(socket.id)) {
      socket.emit('error', { message: '只有房主可以开始新一局' });
      return;
    }
    // 检查是否所有人类玩家已准备
    if (room.anyHumanNotReady()) {
      socket.emit('error', { message: '还有玩家未准备，请等待所有人准备就绪' });
      return;
    }

    // 清掉上一局的round引用
    room.clearAllReady();  // 开始后清除准备状态
    room.round = new GameRound(room);
    room.round._getIO = () => io;
    room.round.startBetting();
    room._io = io;
    broadcastRoom(room);
  });

  // --- 玩家准备（指定座位） ---
  socket.on('playerReady', ({ seatIndex }) => {
    const room = getRoomBySocket(socket.id);
    if (!room) return;
    if (room.phase !== 'lobby') {
      socket.emit('error', { message: '当前阶段不能切换准备状态' });
      return;
    }
    const result = room.toggleReady(socket.id, seatIndex);
    if (result.error) {
      socket.emit('error', { message: result.error });
      return;
    }
    broadcastRoom(room);
  });

  // --- 返回大厅 ---
  socket.on('backToLobby', () => {
    const room = getRoomBySocket(socket.id);
    if (!room) return;
    if (!room.isHost(socket.id)) {
      socket.emit('error', { message: '只有房主可以执行此操作' });
      return;
    }
    room.phase = 'lobby';
    room.round = null;
    room.clearAllReady();
    for (const seat of room.seats) {
      seat.hands = [];
      seat.bet = 0;
    }
    room.message = '已返回大厅';
    broadcastRoom(room);
  });

  // --- 断线处理 ---
  socket.on('disconnect', () => {
    console.log(`🔌 断线: ${socket.id}`);
    const room = getRoomBySocket(socket.id);
    if (!room) return;

    room.setPlayerDisconnected(socket.id);

    // 2分钟缓冲期后移除
    setTimeout(() => {
      const p = room.players.get(socket.id);
      if (p && !p.connected) {
        room.removePlayer(socket.id);
        socketRooms.delete(socket.id);
        broadcastRoom(room);

        // 清理空房间
        if (room.players.size === 0) {
          rooms.delete(room.code);
          console.log(`🗑️ 房间 ${room.code} 已清理`);
        }
      }
    }, 120000);

    broadcastRoom(room);
  });
});

// ========== 启动 ==========
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🃏 皇家21点服务器已启动: http://localhost:${PORT}`);
});
