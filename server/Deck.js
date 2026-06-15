const { SUITS, RANKS, RANK_VALUES, DECKS } = require('./constants');

class Deck {
  constructor() {
    this.shoe = [];
    this.usedCards = [];
    this.reset();
  }

  /** 创建6副牌并洗牌 */
  reset() {
    this.shoe = [];
    for (let d = 0; d < DECKS; d++) {
      for (const suit of SUITS) {
        for (const rank of RANKS) {
          this.shoe.push({ suit, rank, value: RANK_VALUES[rank], faceUp: true });
        }
      }
    }
    this.shuffle();
    this.usedCards = [];
  }

  /** Fisher-Yates 洗牌 */
  shuffle() {
    for (let i = this.shoe.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.shoe[i], this.shoe[j]] = [this.shoe[j], this.shoe[i]];
    }
  }

  /** 发一张牌 */
  deal() {
    if (this.shoe.length === 0) {
      // 用过的牌回收并洗牌
      this.shoe = [...this.usedCards];
      this.usedCards = [];
      this.shuffle();
    }
    const card = this.shoe.pop();
    this.usedCards.push(card);
    return { ...card }; // 返回副本
  }

  /** 将指定牌随机插回牌堆 */
  reinsert(cards) {
    const remaining = [];
    for (const card of this.usedCards) {
      if (cards.some(c => c.suit === card.suit && c.rank === card.rank && !card.reinserted)) {
        card.reinserted = true;
        const pos = Math.floor(Math.random() * (this.shoe.length + 1));
        this.shoe.splice(pos, 0, { ...card });
      } else {
        remaining.push(card);
      }
    }
    this.usedCards = remaining;
  }

  /** 每局结束回收所有用过的牌 */
  recycleAll() {
    for (const card of this.usedCards) {
      card.reinserted = false;
      const pos = Math.floor(Math.random() * (this.shoe.length + 1));
      this.shoe.splice(pos, 0, { ...card, faceUp: true });
    }
    this.usedCards = [];
  }
}

module.exports = Deck;
