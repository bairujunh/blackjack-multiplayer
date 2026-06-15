const { NUM_SEATS, ROOM_CODE_CHARS, ROOM_CODE_LENGTH, INITIAL_CHIPS, RECONNECT_GRACE } = require('./constants');

class GameRoom {
  constructor(code, hostSocketId, hostName) {
    this.code = code;
    this.hostSocketId = hostSocketId;
    this.phase = 'lobby';      // lobby | betting | dealing | insurance | playing | dealer_turn | settlement
    this.players = new Map();  // socketId -> { name, connected, joinedAt }
    this.seats = Array.from({ length: NUM_SEATS }, () => ({
      type: 'empty',           // 'empty' | 'human' | 'ai'
      playerId: null,          // socketId
      playerName: null,
      chips: INITIAL_CHIPS,
      bet: 0,
      hands: [],
      ready: false,            // 准备状态（每局重置）
    }));
    this.round = null;         // GameRound 实例（仅在局中有效）
    this.roundNumber = 0;
    this.message = '等待玩家加入…';
    this.createdAt = Date.now();
    this.lastActivity = Date.now();
  }

  // ========== 玩家管理 ==========

  addPlayer(socketId, name) {
    this.players.set(socketId, { name, connected: true, joinedAt: Date.now() });
    this.lastActivity = Date.now();
  }

  removePlayer(socketId) {
    // 把该玩家的所有座位清空
    for (const seat of this.seats) {
      if (seat.playerId === socketId) {
        if (this.phase === 'lobby') {
          seat.type = 'empty';
          seat.playerId = null;
          seat.playerName = null;
          seat.chips = INITIAL_CHIPS;
        } else {
          // 游戏中离开 → 转为AI
          seat.type = 'ai';
          seat.playerId = null;
          seat.playerName = (this.players.get(socketId)?.name || 'AI') + '(AI)';
        }
      }
    }
    this.players.delete(socketId);
    // 转移房主
    if (socketId === this.hostSocketId) {
      const others = [...this.players.keys()];
      this.hostSocketId = others.length > 0 ? others[0] : null;
    }
    this.lastActivity = Date.now();
  }

  setPlayerDisconnected(socketId) {
    const p = this.players.get(socketId);
    if (p) { p.connected = false; p.disconnectedAt = Date.now(); }
  }

  setPlayerReconnected(socketId, newSocketId) {
    const p = this.players.get(socketId);
    if (p) { p.connected = true; delete p.disconnectedAt; }
    this.lastActivity = Date.now();
  }

  // ========== 座位管理 ==========

  sitDown(socketId, seatIndex) {
    if (this.phase !== 'lobby') return { error: '游戏已开始，无法加入' };
    if (seatIndex < 0 || seatIndex >= NUM_SEATS) return { error: '无效的座位' };
    const seat = this.seats[seatIndex];
    if (seat.type === 'human') return { error: '该座位已有玩家' };

    // 允许一人多座，不再自动清除旧座位
    const player = this.players.get(socketId);
    seat.type = 'human';
    seat.playerId = socketId;
    seat.playerName = player?.name || '玩家';
    seat.chips = INITIAL_CHIPS;
    seat.bet = 0;
    seat.hands = [];
    seat.ready = false;         // 新坐下需重新准备
    this.lastActivity = Date.now();
    return { ok: true };
  }

  standUp(socketId, seatIndex) {
    if (this.phase !== 'lobby') return { error: '游戏已开始，无法离开' };
    if (seatIndex === undefined || seatIndex === null) return { error: '请指定座位' };
    const seat = this.seats[seatIndex];
    if (!seat || seat.playerId !== socketId) return { error: '这不是你的座位' };
    seat.type = 'empty';
    seat.playerId = null;
    seat.playerName = null;
    seat.chips = INITIAL_CHIPS;
    seat.bet = 0;
    this.lastActivity = Date.now();
    return { ok: true };
  }

  // 加AI到空位（任何人都可以）
  addAI(seatIndex) {
    if (this.phase !== 'lobby') return { error: '游戏已开始' };
    const seat = this.seats[seatIndex];
    if (seat.type !== 'empty') return { error: '该座位不可用' };
    seat.type = 'ai';
    seat.playerId = null;
    seat.playerName = `AI-${seatIndex + 1}`;
    seat.chips = INITIAL_CHIPS;
    this.lastActivity = Date.now();
    return { ok: true };
  }

  // 移除AI（仅房主）
  removeAI(seatIndex, socketId) {
    if (this.phase !== 'lobby') return { error: '游戏已开始' };
    if (!this.isHost(socketId)) return { error: '只有房主可以移除AI' };
    const seat = this.seats[seatIndex];
    if (seat.type !== 'ai') return { error: '该座位不是AI' };
    seat.type = 'empty';
    seat.playerId = null;
    seat.playerName = null;
    seat.chips = INITIAL_CHIPS;
    this.lastActivity = Date.now();
    return { ok: true };
  }

  // ========== 准备状态 ==========

  toggleReady(socketId, seatIndex) {
    if (seatIndex === undefined || seatIndex === null) return { error: '请指定座位' };
    const seat = this.seats[seatIndex];
    if (!seat || seat.playerId !== socketId || seat.type !== 'human') return { error: '这不是你的座位' };
    seat.ready = !seat.ready;
    this.lastActivity = Date.now();
    return { ok: true, ready: seat.ready };
  }

  clearAllReady() {
    for (const seat of this.seats) {
      seat.ready = false;
    }
  }

  allHumansReady() {
    const humans = this.seats.filter(s => s.type === 'human');
    if (humans.length === 0) return true;  // 没有人类玩家也算准备好
    return humans.every(s => s.ready);
  }

  anyHumanNotReady() {
    return !this.allHumansReady();
  }

  // ========== 辅助方法 ==========

  getActiveSeats() {
    return this.seats
      .map((s, i) => ({ ...s, index: i }))
      .filter(s => s.type === 'human' || s.type === 'ai');
  }

  getHumanPlayerCount() {
    return this.seats.filter(s => s.type === 'human').length;
  }

  getActiveCount() {
    return this.seats.filter(s => s.type !== 'empty').length;
  }

  isHost(socketId) {
    return socketId === this.hostSocketId;
  }

  isPlayerTurn(socketId) {
    if (!this.round) return false;
    return this.round.isPlayerTurn(socketId);
  }

  // ========== getClientView — 核心安全过滤 ==========
  getClientView(socketId) {
    const isSettlement = this.phase === 'settlement';
    const isDealerTurn = this.phase === 'dealer_turn';

    // 收集该玩家的所有座位索引
    const mySeatIndexes = [];
    for (let i = 0; i < this.seats.length; i++) {
      if (this.seats[i].playerId === socketId && this.seats[i].type === 'human') {
        mySeatIndexes.push(i);
      }
    }

    return {
      phase: this.phase,
      roomCode: this.code,
      roundNumber: this.roundNumber,
      isHost: this.isHost(socketId),
      mySeatIndex: mySeatIndexes.length > 0 ? mySeatIndexes[0] : -1,  // 兼容旧代码，第一个座位
      mySeatIndexes,           // 新增：所有自己座位的数组
      message: this.message,
      playerCount: this.players.size,
      allReady: this.allHumansReady(),   // 是否全部人类玩家已准备

      seats: this.seats.map((seat, idx) => {
        const isMine = seat.playerId === socketId && seat.type === 'human';
        return {
          index: idx,
          type: seat.type,
          playerName: seat.playerName,
          isMine,              // 新增：前端可直接判断是否自己
          chips: isMine ? seat.chips : null,
          bet: seat.bet,
          ready: seat.ready,
          hands: (isMine || isSettlement)
            ? seat.hands.map(h => ({
                cards: h.cards,
                bet: h.bet,
                isBJ: h.isBJ || false,
                doubled: h.doubled || false,
                surrendered: h.surrendered || false,
                stood: h.stood || false,
                busted: h.busted || false,
                result: h.result || null,
              }))
            : seat.hands.map(h => ({
                cardCount: h.cards.length,
                bet: h.bet,
                doubled: h.doubled || false,
                surrendered: h.surrendered || false,
                stood: h.stood || false,
                busted: h.busted || false,
                isBJ: h.isBJ || false,
                result: isSettlement ? h.result : null,
              })),
        };
      }),

      dealerCards: (isSettlement || isDealerTurn)
        ? (this.round?.dealerHand || this._lastDealerCards || [])
        : (this.round?.dealerHand || []).map((c, i) => i === 0 ? c : { suit: '?', rank: '?', value: 0, faceUp: false }),

      dealerScore: (isSettlement || isDealerTurn)
        ? (this.round ? this.round.dealerScore : this._lastDealerScore)
        : (this.round?.dealerHand?.length > 0 ? `明牌: ${this.round.dealerHand[0].value === 1 ? 'A' : this.round.dealerHand[0].value}` : null),

      activeSeatIdx: this.round?.activeSeatIdx ?? -1,
      activeHandIdx: this.round?.activeHandIdx ?? -1,
      isMyTurn: this.isPlayerTurn(socketId),
      availableActions: this.isPlayerTurn(socketId) ? this.round?.getAvailableActions() : [],
      turnTimeLeft: this.round?.turnTimeout ?? null,
    };
  }

  // 广播给所有玩家
  broadcast(io) {
    for (const [socketId] of this.players) {
      io.to(socketId).emit('gameState', this.getClientView(socketId));
    }
  }

  isExpired() {
    return this.phase === 'lobby' && this.players.size === 0
      && (Date.now() - this.lastActivity > 600000);
  }
}

// 生成唯一房间码
function generateRoomCode(existingCodes) {
  let code;
  do {
    code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
    }
  } while (existingCodes.has(code));
  return code;
}

module.exports = { GameRoom, generateRoomCode };
