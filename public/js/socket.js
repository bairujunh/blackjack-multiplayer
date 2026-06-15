// ==================== Socket.io 通信层 ====================
const socket = io();

let clientName = '';
let roomCode = '';
let isHost = false;
let state = null;  // 最新服务端状态

// ========== 初始化 ==========
function initClient(action, name, code) {
  clientName = name;
  roomCode = code;

  if (action === 'create') {
    showWaiting('正在创建房间…');
    socket.emit('createRoom', { playerName: name });
  } else if (action === 'join') {
    showWaiting('正在加入房间…');
    socket.emit('joinRoom', { roomCode: code, playerName: name });
  }
}

// ========== 服务端事件处理 ==========
socket.on('roomCreated', ({ roomCode: code, playerName }) => {
  roomCode = code;
  isHost = true;
  hideWaiting();
  document.getElementById('roomCode').textContent = code;
  document.getElementById('hostBadge').style.display = 'inline';
  sessionStorage.setItem('bjCode', code);
});

socket.on('roomJoined', ({ roomCode: code, playerName }) => {
  roomCode = code;
  hideWaiting();
  document.getElementById('roomCode').textContent = code;
});

socket.on('gameState', (newState) => {
  state = newState;
  renderAll(state);
  updateTopBar(state);
});

socket.on('error', ({ message }) => {
  hideWaiting();
  alert('⚠️ ' + message);
});

socket.on('disconnect', () => {
  showWaiting('连接断开，正在重连…');
});

// ========== 发送事件 ==========
function sitDown(seatIndex) {
  socket.emit('sitDown', { seatIndex });
}

function standUp(seatIndex) {
  socket.emit('standUp', { seatIndex });
}

function addAI(seatIndex) {
  socket.emit('addAI', { seatIndex });
}

function removeAI(seatIndex) {
  socket.emit('removeAI', { seatIndex });
}

let _placeBetTimer = null;
function placeBet(amount, seatIndex) {
  // 防抖：快速点击时只发最后一次（300ms内）
  clearTimeout(_placeBetTimer);
  _placeBetTimer = setTimeout(() => {
    socket.emit('placeBet', { seatIndex, amount });
  }, 150);
}

function sendReady(seatIndex) {
  socket.emit('playerReady', { seatIndex });
}

function dealCards() {
  socket.emit('deal');
}

function startBetting() {
  socket.emit('startBetting');
}

function backToLobby() {
  socket.emit('backToLobby');
}

function playerAction(action, handIdx) {
  socket.emit('playerAction', { action, handIdx });
}

function leaveRoom() {
  if (confirm('确定要离开房间吗？')) {
    sessionStorage.clear();
    window.location.href = '/';
  }
}

function copyRoomLink() {
  const url = window.location.origin + '?code=' + roomCode;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(url).then(() => {
      showToast('✅ 链接已复制！发给朋友吧');
    });
  } else {
    prompt('复制此链接发给朋友：', url);
  }
}

// ========== UI 辅助 ==========
function updateTopBar(s) {
  document.getElementById('roomCode').textContent = s.roomCode;
  document.getElementById('playerCount').textContent = `👤 ${s.playerCount}人`;
  document.getElementById('hostBadge').style.display = s.isHost ? 'inline' : 'none';
  isHost = s.isHost;
  if (s.roundNumber > 0) {
    document.getElementById('roundInfo').textContent = `第${s.roundNumber}局`;
  } else {
    document.getElementById('roundInfo').textContent = '';
  }
}

function showWaiting(msg) {
  let el = document.querySelector('.waiting-overlay');
  if (!el) {
    el = document.createElement('div');
    el.className = 'waiting-overlay';
    el.innerHTML = '<div class="spinner"></div><div class="msg"></div>';
    document.body.appendChild(el);
  }
  el.querySelector('.msg').textContent = msg;
  el.style.display = 'flex';
}

function hideWaiting() {
  const el = document.querySelector('.waiting-overlay');
  if (el) el.style.display = 'none';
}

function showToast(msg) {
  const t = document.createElement('div');
  t.style.cssText = 'position:fixed;bottom:30px;left:50%;transform:translateX(-50%);background:#333;color:#fff;padding:10px 24px;border-radius:20px;font-size:14px;z-index:200;box-shadow:0 4px 20px rgba(0,0,0,.5);';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2000);
}
