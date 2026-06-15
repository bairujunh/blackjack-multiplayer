// 21点游戏常量
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const RANK_VALUES = { 'A': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, 'J': 10, 'Q': 10, 'K': 10 };
const MIN_BET = 10;
const INITIAL_CHIPS = 1000;
const DECKS = 6;
const NUM_SEATS = 6;

// 房间码字符集（排除易混淆字符 0/O/1/I/l）
const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LENGTH = 6;

// 超时配置（毫秒）
const BET_TIMEOUT = 60000;
const INSURANCE_TIMEOUT = 20000;
const ACTION_TIMEOUT = 30000;
const RECONNECT_GRACE = 120000;
const ROOM_IDLE_TIMEOUT = 600000;

module.exports = {
  SUITS, RANKS, RANK_VALUES, MIN_BET, INITIAL_CHIPS, DECKS, NUM_SEATS,
  ROOM_CODE_CHARS, ROOM_CODE_LENGTH,
  BET_TIMEOUT, INSURANCE_TIMEOUT, ACTION_TIMEOUT, RECONNECT_GRACE, ROOM_IDLE_TIMEOUT,
};
