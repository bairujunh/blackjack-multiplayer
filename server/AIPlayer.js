const { bestValue, isBusted, isBlackjack, isSoft, isPair } = require('./HandCalculator');
const { MIN_BET } = require('./constants');

/**
 * AI 基本策略决策
 * @returns 'hit'|'stand'|'double'|'split'|'surrender'
 */
function aiDecide(hand, dealerUpValue, canDouble, canSplit, canSurrender) {
  const total = bestValue(hand);
  const soft = isSoft(hand);
  const pair = isPair(hand);

  // 投降策略
  if (canSurrender) {
    if (total === 16 && dealerUpValue >= 9 && dealerUpValue <= 10 && !soft) return 'surrender';
    if (total === 15 && dealerUpValue === 10 && !soft) return 'surrender';
  }

  // 分牌策略
  if (canSplit && pair) {
    const rank = hand[0].rank;
    if (rank === 'A' || rank === '8') return 'split';
    if (rank === '2' || rank === '3') { if (dealerUpValue >= 2 && dealerUpValue <= 7) return 'split'; }
    if (rank === '4') { if (dealerUpValue === 5 || dealerUpValue === 6) return 'split'; }
    if (rank === '6') { if (dealerUpValue >= 2 && dealerUpValue <= 6) return 'split'; }
    if (rank === '7') { if (dealerUpValue >= 2 && dealerUpValue <= 7) return 'split'; }
    if (rank === '9') {
      if (dealerUpValue >= 2 && dealerUpValue <= 6) return 'split';
      if (dealerUpValue === 8 || dealerUpValue === 9) return 'split';
    }
  }

  // 双倍策略
  if (canDouble) {
    if (soft) {
      if (total === 15 || total === 16) { if (dealerUpValue >= 4 && dealerUpValue <= 6) return 'double'; }
      if (total === 17) { if (dealerUpValue >= 3 && dealerUpValue <= 6) return 'double'; }
      if (total === 18) { if (dealerUpValue >= 3 && dealerUpValue <= 6) return 'double'; }
    } else {
      if (total === 9 && dealerUpValue >= 3 && dealerUpValue <= 6) return 'double';
      if (total === 10 && dealerUpValue >= 2 && dealerUpValue <= 9) return 'double';
      if (total === 11 && dealerUpValue >= 2 && dealerUpValue <= 10) return 'double';
    }
  }

  // 停牌策略
  if (soft) {
    if (total >= 19) return 'stand';
    if (total === 18 && (dealerUpValue === 2 || dealerUpValue === 7 || dealerUpValue === 8)) return 'stand';
  } else {
    if (total >= 17) return 'stand';
    if (total >= 13 && dealerUpValue <= 6) return 'stand';
    if (total === 12 && dealerUpValue >= 4 && dealerUpValue <= 6) return 'stand';
  }

  return 'hit';
}

/** AI 下注 10-100 随机 */
function aiBet(chips) {
  const options = [10, 20, 25, 50, 100];
  const maxBet = Math.min(200, chips);
  const valid = options.filter(o => o >= MIN_BET && o <= maxBet);
  if (valid.length === 0) return MIN_BET;
  return valid[Math.floor(Math.random() * valid.length)];
}

/** AI是否需要继续要牌（软17以下继续） */
function aiShouldHitAgain(hand, dealerUpValue) {
  const total = bestValue(hand);
  const soft = isSoft(hand);
  if (isBusted(hand)) return false;
  if (soft && total <= 17) return true;
  if (soft && total === 18 && dealerUpValue >= 9 && dealerUpValue <= 10) return true;
  return false;
}

module.exports = { aiDecide, aiBet, aiShouldHitAgain };
