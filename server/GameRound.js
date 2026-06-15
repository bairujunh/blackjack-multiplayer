const Deck = require('./Deck');
const { bestValue, isBusted, isBlackjack, isSoft, isPair } = require('./HandCalculator');
const { aiDecide, aiBet, aiShouldHitAgain } = require('./AIPlayer');
const { MIN_BET, ACTION_TIMEOUT } = require('./constants');

class GameRound {
  constructor(room) {
    this.room = room;
    this.deck = new Deck();
    this.dealerHand = [];
    this.dealerScore = null;
    this.activeSeatIdx = -1;
    this.activeHandIdx = 0;
    this.turnTimeout = null;    // 当前玩家回合超时（秒）
    this.turnTimerHandle = null;
    this.phaseTimerHandle = null;
    this._settled = false;
  }

  // ========== 阶段1: 下注 ==========
  startBetting() {
    this.room.phase = 'betting';
    // 清空上局数据
    for (const seat of this.room.seats) {
      seat.hands = [];
      seat.bet = 0;
    }
    // AI自动下注
    for (const seat of this.room.seats) {
      if (seat.type === 'ai' && seat.chips >= MIN_BET) {
        seat.bet = aiBet(seat.chips);
      }
    }
    this.room.message = '💰 请下注，完成后房主点击发牌';
  }

  // 人类玩家下注（下注金额 = 每门金额）
  placeBet(socketId, seatIndex, amount) {
    const seat = this.room.seats[seatIndex];
    if (!seat || seat.playerId !== socketId || seat.type !== 'human') return { error: '这不是你的座位' };
    amount = Math.max(MIN_BET, Math.min(amount, seat.chips));
    seat.bet = amount;
    return { ok: true };
  }

  // ========== 阶段2: 发牌 ==========
  deal() {
    const active = this.room.seats.filter(s => s.type !== 'empty' && s.bet >= MIN_BET);
    if (active.length === 0) return { error: '没有活跃玩家' };

    this.room.phase = 'dealing';
    this.room.roundNumber++;

    // 每座发1手牌
    for (const seat of this.room.seats) {
      if (seat.type === 'empty' || seat.bet < MIN_BET) continue;
      seat.chips -= seat.bet;
      const c1 = this.deck.deal();
      const c2 = this.deck.deal();
      seat.hands = [{
        cards: [c1, c2],
        bet: seat.bet,
        doubled: false, surrendered: false, stood: false,
        isBJ: false, busted: false, result: null,
      }];
    }

    // 庄家
    const d1 = this.deck.deal();
    const d2 = this.deck.deal();
    this.dealerHand = [d1, { ...d2, faceUp: false }];
    this.dealerScore = d1.value === 1 ? 'A (1/11)' : String(d1.value);

    // 检查保险
    if (d1.rank === 'A') {
      this.room.phase = 'insurance';
      this._offerInsurance();
    } else {
      this._checkBlackjack();
    }
    return { ok: true };
  }

  // ========== 阶段3: 保险 ==========
  _offerInsurance() {
    // AI自动拒绝（所有门）
    for (const seat of this.room.seats) {
      if (seat.type === 'ai' && seat.hands.length > 0) {
        for (const hand of seat.hands) {
          hand.insurance = false;
        }
      }
    }
    // 找到所有需要问保险的人类玩家座位
    this._insuranceQueue = [];
    for (let i = 0; i < this.room.seats.length; i++) {
      const seat = this.room.seats[i];
      if (seat.type === 'human' && seat.hands.length > 0) {
        this._insuranceQueue.push(i);
      }
    }
    if (this._insuranceQueue.length === 0) {
      this._checkBlackjack();
      return;
    }
    this._askNextInsurance();
  }

  _askNextInsurance() {
    if (this._insuranceQueue.length === 0) {
      this._checkBlackjack();
      return;
    }
    this.activeSeatIdx = this._insuranceQueue.shift();
    this.room.message = `🛡️ 座位${this.activeSeatIdx+1}，庄家明牌是A，需要买保险吗？（费用=下注额一半）`;
    this._startInsuranceTimer();
    this.room.broadcast(this._getIO());
  }

  buyInsurance(socketId, buy) {
    // 直接检查 activeSeatIdx 的归属，不用 findIndex
    const seat = this.room.seats[this.activeSeatIdx];
    if (!seat || seat.playerId !== socketId || seat.type !== 'human') return;
    if (!seat || seat.hands.length === 0) return;

    if (buy) {
      // 对所有门买保险
      let totalCost = 0;
      for (const hand of seat.hands) {
        const amt = Math.floor(hand.bet / 2);
        if (seat.chips >= amt + totalCost) {
          hand.insurance = true;
          hand.insuranceAmt = amt;
          totalCost += amt;
        }
      }
      if (totalCost > 0) seat.chips -= totalCost;
    } else {
      for (const hand of seat.hands) {
        hand.insurance = false;
      }
    }
    clearTimeout(this.phaseTimerHandle);

    // 问下一个需要保险的玩家
    this._askNextInsurance();
  }

  _startInsuranceTimer() {
    clearTimeout(this.phaseTimerHandle);
    this.phaseTimerHandle = setTimeout(() => {
      // 当前玩家超时 → 自动拒绝所有门，继续问下一个
      const seat = this.room.seats[this.activeSeatIdx];
      if (seat && seat.hands.length > 0) {
        for (const hand of seat.hands) {
          hand.insurance = false;
        }
      }
      this._askNextInsurance();
    }, 20000);
  }

  // ========== 阶段4: 检查庄家Blackjack ==========
  _checkBlackjack() {
    const dTotal = bestValue(this.dealerHand);
    if (dTotal === 21) {
      // 庄家BJ
      this.dealerHand[1].faceUp = true;
      this.room.phase = 'settlement';
      this.room.message = '💥 庄家 Blackjack！';
      this._settle();
      return;
    }

    // 没收保险金（已扣）
    this._startPlayerTurns();
  }

  // ========== 阶段5: 玩家回合 ==========
  _startPlayerTurns() {
    this.room.phase = 'playing';

    // 标记自然BJ
    for (const seat of this.room.seats) {
      if (seat.type === 'empty') continue;
      for (const hand of seat.hands) {
        if (isBlackjack(hand.cards)) {
          hand.stood = true;
          hand.isBJ = true;
        }
      }
    }

    this.activeSeatIdx = this._findNextSeat(-1);
    if (this.activeSeatIdx === -1) {
      this._dealerTurn();
      return;
    }
    this.activeHandIdx = 0;
    this._processCurrentSeat();
    this.room.broadcast(this._getIO());  // 立即通知谁的回合
  }

  _findNextSeat(fromIdx) {
    for (let i = fromIdx + 1; i < this.room.seats.length; i++) {
      const seat = this.room.seats[i];
      if (seat.type === 'empty' || seat.hands.length === 0) continue;
      const allDone = seat.hands.every(h => h.stood || h.surrendered || isBusted(h.cards) || h.isBJ);
      if (!allDone) return i;
    }
    return -1;
  }

  _findNextHand(fromIdx) {
    const seat = this.room.seats[this.activeSeatIdx];
    if (!seat) return -1;
    for (let i = fromIdx + 1; i < seat.hands.length; i++) {
      const h = seat.hands[i];
      if (!h.stood && !h.surrendered && !isBusted(h.cards) && !h.isBJ) return i;
    }
    return -1;
  }

  _processCurrentSeat() {
    const seat = this.room.seats[this.activeSeatIdx];
    if (!seat) { this._advanceTurn(); return; }

    if (seat.type === 'ai') {
      // AI自动行动，快速模拟思考
      setTimeout(() => this._executeAI(), 150 + Math.random() * 200);
    } else {
      // 人类，启动超时计时
      this.room.message = `👆 座位${this.activeSeatIdx+1}，轮到你了！`;
      this._startTurnTimer();
    }
  }

  // ========== AI 执行 ==========
  _executeAI() {
    const seat = this.room.seats[this.activeSeatIdx];
    if (!seat || seat.type !== 'ai') return;

    const handIdx = this.activeHandIdx;
    const hand = seat.hands[handIdx];
    if (!hand || hand.stood || hand.surrendered || isBusted(hand.cards)) {
      this._advanceTurn(); return;
    }

    try {
      const dealerUp = this.dealerHand[0]?.value || 0;
      const isFirst = hand.cards.length === 2 && !hand.doubled;
      const canDouble = isFirst && seat.chips >= hand.bet;
      const maxHands = 2;
      const canSplit = isFirst && isPair(hand.cards) && seat.hands.length < maxHands && seat.chips >= hand.bet;
      const canSurrender = isFirst;

      const action = aiDecide(hand.cards, dealerUp, canDouble, canSplit, canSurrender);

      switch (action) {
        case 'surrender':
          hand.surrendered = true;
          hand.result = { type: 'surrender', amount: -(hand.bet - Math.floor(hand.bet / 2)) };
          seat.chips += Math.floor(hand.bet / 2);
          break;
        case 'stand':
          hand.stood = true;
          break;
        case 'double':
          seat.chips -= hand.bet;
          hand.bet *= 2; hand.doubled = true;
          hand.cards.push(this.deck.deal());
          if (isBusted(hand.cards)) { hand.result = { type: 'bust', amount: -hand.bet }; hand.busted = true; }
          hand.stood = true;
          break;
        case 'split': {
          seat.chips -= hand.bet;
          const c1 = hand.cards[0], c2 = hand.cards[1];
          hand.cards = [c1, this.deck.deal()];
          hand.isBJ = false; hand.busted = false; hand.result = null;
          if (c1.rank === 'A') hand.stood = true;
          const nh = { cards: [c2, this.deck.deal()], bet: hand.bet, doubled: false, surrendered: false, stood: false, isBJ: false, busted: false, result: null };
          if (c2.rank === 'A') nh.stood = true;
          seat.hands.splice(handIdx + 1, 0, nh); // 插入到当前手后面，不放到最后
          // 继续处理当前手（它现在是分出来的第一手），不advance
          if (!hand.stood) {
            setTimeout(() => this._executeAI(), 150);
            return;
          }
          break;
        }
        case 'hit':
        default:
          hand.cards.push(this.deck.deal());
          if (isBusted(hand.cards)) {
            hand.result = { type: 'bust', amount: -hand.bet }; hand.busted = true; hand.stood = true;
          }
          if (!hand.stood && aiShouldHitAgain(hand.cards, dealerUp)) {
            setTimeout(() => this._executeAI(), 150);
            return; // 继续要牌
          }
          if (!hand.stood) hand.stood = true;
          break;
      }

      this.room.broadcast(this._getIO());
      setTimeout(() => this._advanceTurn(), 150);
    } catch (e) {
      console.error('AI ERROR:', e.message);
      // 出错时强制停牌并继续
      hand.stood = true;
      this.room.broadcast(this._getIO());
      setTimeout(() => this._advanceTurn(), 150);
    }
  }

  // ========== 人类玩家行动 ==========
  playerAction(socketId, action, handIdx) {
    if (this.room.phase === 'insurance') {
      this.buyInsurance(socketId, action === 'insurance');
      return { ok: true };
    }

    // 直接检查 activeSeatIdx 的归属，不用 findIndex
    const seat = this.room.seats[this.activeSeatIdx];
    if (!seat || seat.playerId !== socketId || seat.type !== 'human') return { error: '还没轮到你' };

    const hIdx = handIdx ?? this.activeHandIdx;
    const hand = seat.hands[hIdx];
    if (!hand || hand.stood || hand.surrendered || isBusted(hand.cards)) return { error: '这手牌已结束' };

    const isFirst = hand.cards.length === 2 && !hand.doubled;

    switch (action) {
      case 'surrender':
        if (!isFirst) return { error: '只能第一手投降' };
        hand.surrendered = true;
        hand.result = { type: 'surrender', amount: -(hand.bet - Math.floor(hand.bet / 2)) };
        seat.chips += Math.floor(hand.bet / 2);
        break;
      case 'stand':
        hand.stood = true;
        break;
      case 'hit':
        hand.cards.push(this.deck.deal());
        if (isBusted(hand.cards)) {
          hand.result = { type: 'bust', amount: -hand.bet }; hand.busted = true; hand.stood = true;
        }
        break;
      case 'double':
        if (!isFirst || seat.chips < hand.bet) return { error: '无法双倍下注' };
        seat.chips -= hand.bet; hand.bet *= 2; hand.doubled = true;
        hand.cards.push(this.deck.deal());
        hand.stood = true;
        if (isBusted(hand.cards)) {
          hand.result = { type: 'bust', amount: -hand.bet }; hand.busted = true;
        }
        break;
      case 'split':
        if (!isFirst || !isPair(hand.cards) || seat.hands.length >= 2 || seat.chips < hand.bet) return { error: '无法分牌' };
        seat.chips -= hand.bet;
        const c1 = hand.cards[0], c2 = hand.cards[1];
        hand.cards = [c1, this.deck.deal()]; hand.stood = false; hand.isBJ = false; hand.busted = false; hand.result = null;
        if (c1.rank === 'A') hand.stood = true;
        const nh = { cards: [c2, this.deck.deal()], bet: hand.bet, doubled: false, surrendered: false, stood: false, isBJ: false, busted: false, result: null };
        if (c2.rank === 'A') nh.stood = true;
        seat.hands.splice(hIdx + 1, 0, nh);  // 插入到当前手后面（修复多人分牌）
        break;
      default:
        return { error: '无效操作' };
    }

    clearTimeout(this.turnTimerHandle);
    this.room.broadcast(this._getIO());

    // 如果手牌还没结束（hit后没爆），继续等待
    if (!hand.stood && !hand.busted) {
      this._startTurnTimer();
      return { ok: true };
    }

    // 推进
    setTimeout(() => this._advanceTurn(), 100);
    return { ok: true };
  }

  // ========== 回合推进 ==========
  _advanceTurn() {
    clearTimeout(this.turnTimerHandle);

    // 检查当前座位是否还有手牌
    const nextHand = this._findNextHand(this.activeHandIdx);
    if (nextHand >= 0) {
      this.activeHandIdx = nextHand;
      this._processCurrentSeat();
      this.room.broadcast(this._getIO());  // 立即通知谁在行动
      return;
    }

    // 下一个座位
    const nextSeat = this._findNextSeat(this.activeSeatIdx);
    if (nextSeat >= 0) {
      this.activeSeatIdx = nextSeat;
      this.activeHandIdx = 0;
      this._processCurrentSeat();
      this.room.broadcast(this._getIO());  // 立即通知谁在行动
      return;
    }

    // 所有玩家完成
    this._dealerTurn();
  }

  // ========== 阶段6: 庄家回合 ==========
  _dealerTurn() {
    this.room.phase = 'dealer_turn';
    this.activeSeatIdx = -1;
    this.activeHandIdx = -1;
    this.dealerHand[1].faceUp = true;
    this.dealerScore = bestValue(this.dealerHand);

    // 所有玩家都爆了/投降了 → 不用补牌
    const allDone = this.room.seats.every(s =>
      s.type === 'empty' || s.hands.length === 0 ||
      s.hands.every(h => h.surrendered || isBusted(h.cards))
    );
    if (allDone) {
      this.room.message = '😅 所有玩家爆牌/投降，庄家不需补牌';
      this.room.phase = 'settlement';
      this._settle();
      return;
    }

    this._dealerDraw();
  }

  _dealerDraw() {
    this.dealerScore = bestValue(this.dealerHand);
    if (this.dealerScore > 21) {
      this.room.message = '💥 庄家爆牌！';
      this.room.phase = 'settlement';
      this._settle();
      return;
    }
    if (this.dealerScore >= 17) {
      this.room.message = `🏦 庄家停牌，${this.dealerScore} 点`;
      this.room.phase = 'settlement';
      this._settle();
      return;
    }
    // 继续要牌
    this.dealerHand.push(this.deck.deal());
    this.room.message = `🏦 庄家要牌 → ${bestValue(this.dealerHand)} 点`;
    this.room.broadcast(this._getIO());
    setTimeout(() => this._dealerDraw(), 300);
  }

  // ========== 阶段7: 结算 ==========
  _settle() {
    if (this._settled) return;
    this._settled = true;
    clearTimeout(this.turnTimerHandle);

    const dealerTotal = bestValue(this.dealerHand);
    const dealerBJ = this.dealerHand.length === 2 && dealerTotal === 21;
    const dealerBust = dealerTotal > 21;

    for (const seat of this.room.seats) {
      if (seat.type === 'empty' || seat.hands.length === 0) continue;
      for (const hand of seat.hands) {
        if (hand.result) continue; // 已处理（bust/surrender）

        const playerTotal = bestValue(hand.cards);
        const playerBJ = hand.isBJ || (hand.cards.length === 2 && playerTotal === 21);

        if (hand.surrendered) {
          // already handled
        } else if (playerBJ && !dealerBJ) {
          const win = Math.floor(hand.bet * 1.5);
          seat.chips += hand.bet + win;
          hand.result = { type: 'bj', amount: win };
        } else if (playerBJ && dealerBJ) {
          seat.chips += hand.bet;
          hand.result = { type: 'push', amount: 0 };
        } else if (!playerBJ && dealerBJ) {
          hand.result = { type: 'lose', amount: -hand.bet };
        } else if (hand.busted) {
          // already handled
        } else if (dealerBust) {
          seat.chips += hand.bet * 2;
          hand.result = { type: 'win', amount: hand.bet };
        } else if (playerTotal > dealerTotal) {
          seat.chips += hand.bet * 2;
          hand.result = { type: 'win', amount: hand.bet };
        } else if (playerTotal === dealerTotal) {
          seat.chips += hand.bet;
          hand.result = { type: 'push', amount: 0 };
        } else {
          hand.result = { type: 'lose', amount: -hand.bet };
        }
      }
    }

    // 保险赔付（所有门）
    if (dealerBJ) {
      for (const seat of this.room.seats) {
        for (const hand of seat.hands) {
          if (hand.insurance) {
            const pay = (hand.insuranceAmt || 0) * 2;
            seat.chips += pay + (hand.insuranceAmt || 0);
          }
        }
      }
    }

    // 回收牌
    this.deck.recycleAll();

    // 破产检查
    for (const seat of this.room.seats) {
      if (seat.type !== 'empty' && seat.chips < MIN_BET) {
        if (seat.type === 'human') {
          this.room.message = `😭 ${seat.playerName} 破产了！`;
        }
        seat.type = 'empty';
        seat.playerId = null;
        seat.playerName = null;
      }
    }

    this.room.phase = 'settlement';
    // 保留 dealerData 用于结算显示
    this.room._lastDealerCards = [...this.dealerHand];
    this.room._lastDealerScore = bestValue(this.dealerHand);
    this.room.round = null;
    this.room.clearAllReady();  // 结算时清除准备状态
    this.room.message += ' | 点击「开始下注」进入下一局';

    // 1.5秒后自动回到lobby
    setTimeout(() => {
      if (this.room.phase === 'settlement') {
        this.room.phase = 'lobby';
        this.room.clearAllReady();  // 重置准备状态
        this.room.message = '🔄 本局结束！请准备开始下一局';
        this.room.broadcast(this._getIO());
      }
    }, 1500);

    this.room.broadcast(this._getIO());
  }

  // ========== 工具方法 ==========
  isPlayerTurn(socketId) {
    if (this.room.phase === 'insurance') {
      const seat = this.room.seats[this.activeSeatIdx];
      return seat && seat.playerId === socketId && seat.type === 'human';
    }
    const seat = this.room.seats[this.activeSeatIdx];
    return seat && seat.playerId === socketId && seat.type === 'human' && this.room.phase === 'playing';
  }

  getAvailableActions() {
    const seat = this.room.seats[this.activeSeatIdx];
    if (!seat || !seat.hands[this.activeHandIdx]) return [];
    const hand = seat.hands[this.activeHandIdx];
    const isFirst = hand.cards.length === 2 && !hand.doubled;
    const acts = ['hit', 'stand'];
    if (isFirst) {
      acts.push('surrender');
      if (seat.chips >= hand.bet) {
        acts.push('double');
        if (isPair(hand.cards) && seat.hands.length < 2) acts.push('split');
      }
    }
    return acts;
  }

  _startTurnTimer() {
    clearTimeout(this.turnTimerHandle);
    this.turnTimeout = 30;
    this.turnTimerHandle = setInterval(() => {
      this.turnTimeout--;
      if (this.turnTimeout <= 0) {
        clearTimeout(this.turnTimerHandle);
        // 自动停牌
        const seat = this.room.seats[this.activeSeatIdx];
        if (seat) {
          const hand = seat.hands[this.activeHandIdx];
          if (hand) { hand.stood = true; }
        }
        this.room.message = '⏰ 超时！自动停牌';
        this.room.broadcast(this._getIO());
        setTimeout(() => this._advanceTurn(), 300);
      }
    }, 1000);
  }

  _getIO() {
    // 从room获取io引用（由index.js设置）
    return this.room._io;
  }
}

module.exports = GameRound;
