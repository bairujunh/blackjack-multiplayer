/**
 * 手牌计算工具 — 纯函数，无副作用
 */

/** 计算手牌的所有可能点数 */
function handValues(cards) {
  let total = 0, aces = 0;
  for (const c of cards) {
    if (c.rank === 'A') { aces++; total += 1; }
    else { total += c.value; }
  }
  const values = [];
  for (let softAces = 0; softAces <= aces; softAces++) {
    const v = total + softAces * 10;
    if (v <= 21) values.push(v);
  }
  if (values.length === 0) values.push(total);
  return [...new Set(values)].sort((a, b) => a - b);
}

/** 最佳手牌值（≤21取最大，全>21取最小） */
function bestValue(cards) {
  const vals = handValues(cards);
  const valid = vals.filter(v => v <= 21);
  return valid.length > 0 ? Math.max(...valid) : Math.min(...vals);
}

function isBusted(cards) { return bestValue(cards) > 21; }

function isBlackjack(cards) { return cards.length === 2 && bestValue(cards) === 21; }

function isSoft(cards) {
  if (cards.every(c => c.rank !== 'A')) return false;
  const vals = handValues(cards);
  return vals.some(v => v <= 21 && v !== vals[0]);
}

function isPair(cards) {
  return cards.length === 2 && cards[0].rank === cards[1].rank;
}

module.exports = { handValues, bestValue, isBusted, isBlackjack, isSoft, isPair };
