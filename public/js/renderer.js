// ==================== 客户端渲染器 ====================

/** 渲染卡牌 HTML */
function renderCard(card, small = false) {
  if (!card || !card.faceUp || card.rank === '?') {
    const sz = small ? ' small' : '';
    return `<div class="card back${sz}"><span class="rank">?</span><span class="suit">?</span></div>`;
  }
  const color = (card.suit === '♥' || card.suit === '♦') ? 'red' : 'black';
  const sz = small ? ' small' : '';
  return `<div class="card ${color}${sz}"><span class="rank">${card.rank}</span><span class="suit">${card.suit}</span></div>`;
}

/** 渲染多张卡牌 */
function renderCards(cards, small = false) {
  if (!cards || cards.length === 0) return '';
  return cards.map(c => renderCard(c, small)).join('');
}

/** 渲染 N 张牌背 */
function renderCardBacks(count, small = false) {
  if (count <= 0) return '';
  const sz = small ? ' small' : '';
  let html = '';
  for (let i = 0; i < count; i++) {
    html += `<div class="card back${sz}"><span class="rank">?</span><span class="suit">?</span></div>`;
  }
  return html;
}

/** 渲染庄家区 */
function renderDealer(dealerCards, dealerScore, phase) {
  document.getElementById('dealerCards').innerHTML = renderCards(dealerCards);
  const el = document.getElementById('dealerScore');
  if (dealerScore) {
    el.textContent = typeof dealerScore === 'string' ? dealerScore : `得分：${dealerScore}`;
    el.style.display = 'inline-block';
  } else {
    el.style.display = 'none';
  }
}

/** 渲染所有座位 */
function renderSeats(seats, activeSeatIdx, activeHandIdx, isMyTurn, phase) {
  const container = document.getElementById('seatsContainer');
  let html = '<div class="seat-row">';
  for (let i = 0; i < 3; i++) html += renderSeat(seats[i], i, activeSeatIdx, activeHandIdx, phase);
  html += '</div><div class="seat-row">';
  for (let i = 3; i < 6; i++) html += renderSeat(seats[i], i, activeSeatIdx, activeHandIdx, phase);
  html += '</div>';
  container.innerHTML = html;

  // 绑定点击事件
  for (let i = 0; i < 6; i++) {
    const el = document.getElementById(`seat-${i}`);
    if (el && (phase === 'lobby' || phase === 'settlement')) {
      el.onclick = () => handleSeatClick(seats[i], i);
    }
  }
}

/** 渲染单个座位 */
function renderSeat(seat, idx, activeIdx, activeHandIdx, phase) {
  let cls = 'seat';
  if (seat.type === 'empty') cls += ' empty';
  else if (seat.type === 'human') cls += ' human' + (seat.isMine ? ' seat-mine' : '');
  else cls += ' ai';
  if (activeIdx === idx && phase === 'playing') cls += ' active-turn';

  let inner = '';

  // 徽章
  if (seat.type === 'human') {
    const mineTag = seat.isMine ? ' ⭐' : '';
    inner += `<div class="seat-badge human">👤 玩家${mineTag}</div>`;
  } else if (seat.type === 'ai') {
    inner += '<div class="seat-badge ai">🤖 AI</div>';
  } else {
    inner += '<div class="seat-badge empty-badge">⚪ 空位</div>';
  }

  inner += `<div class="seat-name">${seat.playerName || '座位 ' + (idx + 1)}</div>`;

  // 手牌
  if (seat.hands && seat.hands.length > 0) {
    if (seat.hands.length === 1) {
      const h = seat.hands[0];
      if (h.cards) {
        inner += `<div class="seat-cards-area">${renderCards(h.cards)}</div>`;
        inner += `<div class="seat-info">${handInfoText(h)}</div>`;
      } else if (h.cardCount !== undefined) {
        inner += `<div class="seat-cards-area">${renderCardBacks(h.cardCount)}</div>`;
        inner += `<div class="seat-info">${handInfoText(h)}</div>`;
      }
      if (h.result) inner += renderResult(h.result);
    } else {
      // 多手（分牌后）
      for (let hi = 0; hi < seat.hands.length; hi++) {
        const h = seat.hands[hi];
        const marker = (activeIdx === idx && activeHandIdx === hi) ? ' ◀' : '';
        inner += `<div style="font-size:9px;color:#999;margin-top:1px;">第${hi+1}手${marker}</div>`;
        if (h.cards) {
          inner += `<div class="seat-cards-area">${renderCards(h.cards, true)}</div>`;
        } else {
          inner += `<div class="seat-cards-area">${renderCardBacks(h.cardCount || 0, true)}</div>`;
        }
        inner += `<div class="seat-info">${handInfoText(h)} | 🎯${h.bet}</div>`;
        if (h.result) inner += renderResult(h.result);
      }
    }
  }

  // 筹码（只有自己能看）
  if (seat.chips !== null && seat.chips !== undefined) {
    inner += `<div class="seat-chips-display">💰 <b>${seat.chips}</b> 筹码</div>`;
  }

  // 下注
  if (seat.bet > 0 && seat.hands && seat.hands.length === 0) {
    inner += `<div class="seat-bet-display">🎯 下注 <span class="amount">${seat.bet}</span></div>`;
  }

  // 准备状态（lobby/settlement 阶段显示）
  if ((phase === 'lobby' || phase === 'settlement') && seat.type !== 'empty') {
    if (seat.type === 'ai') {
      inner += `<div class="seat-ready ready-done">🤖 自动准备</div>`;
    } else if (seat.ready) {
      inner += `<div class="seat-ready ready-done">✅ 已准备</div>`;
    } else {
      inner += `<div class="seat-ready ready-wait">⏳ 未准备</div>`;
    }
  }

  return `<div class="${cls}" id="seat-${idx}">${inner}</div>`;
}

/** 手牌信息文本 */
function handInfoText(h) {
  if (h.surrendered) return '🤝 投降';
  if (h.busted) return '💥 爆牌';
  if (h.isBJ) return '🃏 <b style="color:#ffd54f">Blackjack!</b>';
  if (h.doubled) return '⚡ 双倍';
  if (h.stood) return '✋ 停牌';
  return '';
}

/** 渲染结果标签 */
function renderResult(result) {
  if (!result) return '';
  let cls = 'seat-result ', text = '';
  switch (result.type) {
    case 'win': cls += 'win'; text = `+${result.amount}`; break;
    case 'lose': cls += 'lose'; text = `${result.amount}`; break;
    case 'push': cls += 'push'; text = '平局'; break;
    case 'bj': cls += 'bj'; text = `BJ! +${result.amount}`; break;
    case 'bust': cls += 'lose'; text = `💥${result.amount}`; break;
    case 'surrender': cls += 'lose'; text = `🤝${result.amount}`; break;
  }
  return `<div class="${cls}">${text}</div>`;
}

/** 渲染控制面板 */
function renderControls(s) {
  const area = document.getElementById('controlsArea');
  let html = '';

  if (s.phase === 'lobby' || s.phase === 'settlement' || s.phase === 'betting') {
    if (s.phase === 'lobby') {
      const myIdxs = s.mySeatIndexes || [];
      const humanSeats = s.seats.filter(se => se.type === 'human');
      const readyCount = s.seats.filter(se => se.type === 'human' && se.ready).length;
      const aiCount = s.seats.filter(se => se.type === 'ai').length;

      html += '<div class="setup-panel">';
      html += '<div class="setup-hint">👆 点击空位选择「自己坐」或「AI托管」</div>';

      // 准备状态汇总
      if (humanSeats.length > 0) {
        const allReady = readyCount === humanSeats.length;
        html += `<div class="ready-summary ${allReady ? 'all-ready' : ''}">`;
        html += `✅ 已准备：${readyCount}/${humanSeats.length}`;
        if (aiCount > 0) html += ` | 🤖 AI：${aiCount}位（自动准备）`;
        html += '</div>';
      } else if (aiCount > 0) {
        html += `<div class="ready-summary all-ready">🤖 ${aiCount}位AI已就绪</div>`;
      } else {
        html += '<div class="ready-summary">👤 等待玩家加入…</div>';
      }

      // 每个自己的座位：准备按钮
      if (myIdxs.length > 0) {
        html += '<div class="my-seats-section">';
        html += `<div class="my-seats-title">⭐ 我的座位（${myIdxs.length}个）</div>`;
        for (const si of myIdxs) {
          const mySeat = s.seats[si];
          if (!mySeat || mySeat.type !== 'human') continue;
          html += `<div class="my-seat-row">`;
          html += `<span class="my-seat-label">💺 座位${si + 1}</span>`;
          // 准备按钮
          if (mySeat.ready) {
            html += `<button class="btn-ready ready-yes" onclick="sendReady(${si})">✅ 已准备</button>`;
          } else {
            html += `<button class="btn-ready ready-no" onclick="sendReady(${si})">✋ 准备</button>`;
          }
          // 离开按钮
          html += `<button class="btn-leave-seat" onclick="standUp(${si})" title="离开此座位">🚪</button>`;
          html += '</div>';
        }
        html += '</div>';
      }

      // 房主：开始下注按钮
      if (s.isHost) {
        const activeCount = s.seats.filter(se => se.type !== 'empty').length;
        if (s.allReady && activeCount > 0) {
          html += '<button class="btn-primary" onclick="startBetting()">💰 开始下注</button>';
        } else {
          html += '<button class="btn-primary disabled" disabled>⏳ 等待玩家准备…</button>';
        }
      } else {
        html += '<div style="color:#888;font-size:13px;">等待房主开始游戏…</div>';
      }
      html += '</div>';
    } else if (s.phase === 'betting') {
      html += '<div class="bet-panel">';
      const myIdxs = s.mySeatIndexes || [];
      if (myIdxs.length > 0) {
        for (const si of myIdxs) {
          const mySeat = s.seats[si];
          if (!mySeat || mySeat.type !== 'human') continue;
          const betVal = mySeat.bet || 10;
          html += `<div class="bet-seat-row">`;
          html += `<span class="bet-seat-label">💺 座位${si + 1}</span>`;
          html += `<button class="btn-bet" onclick="adjustBet(-50, ${si})">-50</button>`;
          html += `<button class="btn-bet" onclick="adjustBet(-10, ${si})">-10</button>`;
          html += `<input type="number" id="betInput-${si}" value="${betVal}" min="10" onchange="updateBet(${si})">`;
          html += `<button class="btn-bet" onclick="adjustBet(10, ${si})">+10</button>`;
          html += `<button class="btn-bet" onclick="adjustBet(50, ${si})">+50</button>`;
          html += `<button class="btn-bet" onclick="adjustBet(100, ${si})">+100</button>`;
          html += `<span class="balance">💰 ${mySeat.chips ?? '?'}</span>`;
          html += `</div>`;
        }
      } else {
        html += '<div style="color:#ff8a80;font-size:14px;margin:10px 0;">⚠️ 你还未落座，无法下注！</div>';
      }
      const aiSeats = s.seats.filter(se => se.type === 'ai' && se.bet > 0);
      if (aiSeats.length > 0) {
        html += '<div class="ai-bets">';
        html += aiSeats.map(se => {
          return `🤖 ${se.playerName}: <b style="color:#f0d78c">${se.bet}</b>`;
        }).join(' | ');
        html += '</div>';
      }
      if (s.isHost) {
        html += '<button class="btn-primary" onclick="dealCards()">🃏 发牌</button>';
      } else {
        html += '<div style="color:#888;font-size:13px;">等待房主发牌…</div>';
      }
      html += '</div>';
    } else if (s.phase === 'settlement') {
      html += '<div class="setup-panel">';
      html += '<div class="setup-hint">🏁 本局已结算 · 即将返回大厅</div>';
      html += '<div style="color:#888;font-size:13px;">返回大厅后可准备下一局</div>';
      if (s.isHost) {
        html += ' <button class="btn-secondary" onclick="backToLobby()">🔙 返回大厅</button>';
      }
      html += '</div>';
    }
  } else if (s.phase === 'insurance' && s.isMyTurn) {
    html += '<div class="action-panel">';
    const seat = s.seats[s.activeSeatIdx];
    const perHand = seat ? Math.floor((seat.bet || 0) / 2) : 0;
    html += `<div class="insurance-info">💺 座位${s.activeSeatIdx + 1} · 保险费用 ${perHand} 筹码</div>`;
    html += `<button class="btn-insurance" onclick="playerAction('insurance')">🛡️ 买保险（${perHand} 筹码）</button>`;
    html += `<button class="btn-secondary" onclick="playerAction('no-insurance')">❌ 不买</button>`;
    html += '</div>';
  } else if (s.phase === 'playing' && s.isMyTurn) {
    html += '<div class="action-panel">';
    html += `<span class="player-label">💺 座位${s.activeSeatIdx + 1} · 🎯 轮到你了！</span>`;
    const acts = s.availableActions || [];
    if (acts.includes('surrender')) html += '<button class="btn-surrender" onclick="playerAction(\'surrender\')">🤝 投降</button>';
    if (acts.includes('stand')) html += '<button class="btn-stand" onclick="playerAction(\'stand\')">✋ 停牌</button>';
    if (acts.includes('hit')) html += '<button class="btn-hit" onclick="playerAction(\'hit\')">🃏 要牌</button>';
    if (acts.includes('double')) html += '<button class="btn-double" onclick="playerAction(\'double\')">⚡ 双倍</button>';
    if (acts.includes('split')) html += '<button class="btn-split" onclick="playerAction(\'split\')">✂️ 分牌</button>';
    if (s.turnTimeLeft !== null && s.turnTimeLeft !== undefined) {
      html += ` <span style="font-size:12px;color:#ff8a80;">⏰ ${s.turnTimeLeft}s</span>`;
    }
    html += '</div>';
  } else if (s.phase === 'playing' && !s.isMyTurn) {
    html += '<div style="text-align:center;color:#888;font-size:13px;">等待其他玩家行动…</div>';
  } else if (s.phase === 'dealing' || s.phase === 'dealer_turn') {
    html += '<div style="text-align:center;color:#888;font-size:13px;">庄家操作中…</div>';
  }

  // 消息栏
  html += `<div class="message-bar">${s.message || ''}</div>`;

  area.innerHTML = html;
}

/** 总渲染入口 */
function renderAll(s) {
  renderDealer(s.dealerCards, s.dealerScore, s.phase);
  renderSeats(s.seats, s.activeSeatIdx, s.activeHandIdx, s.isMyTurn, s.phase);
  renderControls(s);
}

// ========== 座位点击处理 ==========
function handleSeatClick(seat, idx) {
  const myIdxs = state?.mySeatIndexes || [];
  const isMySeat = myIdxs.includes(idx) && seat.type === 'human';

  if (isMySeat) {
    // 点自己 → 离开此座位
    standUp(idx);
  } else if (seat.type === 'empty') {
    // 空位 → 弹出选择：自己坐 还是 AI托管
    showSeatPopup(idx);
  } else if (state?.isHost && seat.type === 'ai') {
    // 房主点AI → 移除AI
    removeAI(idx);
  }
  // 其他人/非房主点AI → 无反应
}

// ========== 空位选择弹窗 ==========
function showSeatPopup(seatIndex) {
  // 移除旧弹窗
  const old = document.querySelector('.seat-popup-overlay');
  if (old) old.remove();

  const overlay = document.createElement('div');
  overlay.className = 'seat-popup-overlay';
  overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

  overlay.innerHTML = `
    <div class="seat-popup">
      <div class="seat-popup-title">座位 ${seatIndex + 1} · 选择操作</div>
      <div class="seat-popup-btns">
        <button class="btn-popup sit" id="popup-sit-${seatIndex}">
          <span class="popup-icon">🪑</span>
          <span class="popup-label">自己坐</span>
          <span class="popup-desc">手动操作，参与对局</span>
        </button>
        <button class="btn-popup ai" id="popup-ai-${seatIndex}">
          <span class="popup-icon">🤖</span>
          <span class="popup-label">AI 托管</span>
          <span class="popup-desc">自动打牌，自动准备</span>
        </button>
      </div>
      <button class="btn-popup-cancel" onclick="this.closest('.seat-popup-overlay').remove()">取消</button>
    </div>
  `;

  document.body.appendChild(overlay);

  // 绑定事件
  document.getElementById(`popup-sit-${seatIndex}`).onclick = () => {
    overlay.remove();
    sitDown(seatIndex);
  };
  document.getElementById(`popup-ai-${seatIndex}`).onclick = () => {
    overlay.remove();
    addAI(seatIndex);
  };
}

// ========== 下注交互 ==========
function adjustBet(amount, seatIndex) {
  const input = document.getElementById(`betInput-${seatIndex}`);
  if (!input) return;
  let val = (parseInt(input.value) || 10) + amount;
  val = Math.max(10, val);
  input.value = val;
  placeBet(val, seatIndex);
}

function updateBet(seatIndex) {
  const input = document.getElementById(`betInput-${seatIndex}`);
  if (!input) return;
  const val = Math.max(10, parseInt(input.value) || 10);
  input.value = val;
  placeBet(val, seatIndex);
}

// ========== URL 参数处理 ==========
(function checkUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const urlCode = params.get('code');
  if (urlCode) {
    sessionStorage.setItem('bjCode', urlCode.toUpperCase());
    sessionStorage.setItem('bjAction', 'join');
    if (!sessionStorage.getItem('bjName')) {
      sessionStorage.setItem('bjName', prompt('请输入你的昵称：') || '玩家');
    }
    // 去掉查询参数重新加载
    window.history.replaceState({}, '', '/game');
    window.location.reload();
  }
})();
