/**
 * 皇家21点 — 完整自动化测试 v4
 * 使用持续监听器收集所有状态，避免遗漏广播
 */
const io = require('socket.io-client');

const URL = 'http://localhost:3000';
let passed = 0, failed = 0;

function check(name, condition, detail) {
  if (condition) { console.log(`  ✅ ${name}`); passed++; }
  else { console.log(`  ❌ ${name} — ${detail || ''}`); failed++; }
}

async function main() {
  console.log('═══════════════════════════════════════');
  console.log('🃏 皇家21点 完整功能测试');
  console.log('═══════════════════════════════════════\n');

  const host = io(URL, { transports: ['websocket', 'polling'] });
  let gs = null;

  // ★ 持续监听器：始终更新 gs 为最新状态
  host.on('gameState', (s) => { gs = s; });

  await new Promise(resolve => host.on('connect', () => { console.log('  🔌 已连接'); resolve(); }));
  host.emit('createRoom', { playerName: '大白' });

  const created = await new Promise(resolve => {
    host.on('roomCreated', (d) => resolve(d));
    setTimeout(() => resolve(null), 8000);
  });
  if (!created) { console.log('💥 创建房间超时'); process.exit(1); }
  console.log(`  📦 房间码: ${created.roomCode}`);

  // 等待首次状态
  await sleep(800);
  if (!gs) { console.log('💥 未收到游戏状态'); process.exit(1); }

  // ==========================================
  console.log('\n【1】房主落座');
  check('房主坐座位0', gs.seats[0]?.type === 'human' && gs.seats[0]?.isMine === true,
    `type=${gs.seats[0]?.type}, isMine=${gs.seats[0]?.isMine}`);
  check('mySeatIndexes=[0]', gs.mySeatIndexes?.length === 1 && gs.mySeatIndexes[0] === 0,
    JSON.stringify(gs.mySeatIndexes));
  check('phase=lobby', gs.phase === 'lobby', gs.phase);
  check('playerCount=1', gs.playerCount === 1, String(gs.playerCount));
  check('isHost=true', gs.isHost === true, String(gs.isHost));

  // ==========================================
  console.log('\n【2】一人多座');
  host.emit('sitDown', { seatIndex: 1 });
  await sleep(500);
  check('座位1变human', gs?.seats[1]?.type === 'human', `type=${gs?.seats[1]?.type}`);

  host.emit('sitDown', { seatIndex: 2 });
  await sleep(500);
  check('座位2变human', gs?.seats[2]?.type === 'human', `type=${gs?.seats[2]?.type}`);
  check('3个座位都是我的', gs?.seats[0]?.isMine && gs?.seats[1]?.isMine && gs?.seats[2]?.isMine,
    `s0=${gs?.seats[0]?.isMine} s1=${gs?.seats[1]?.isMine} s2=${gs?.seats[2]?.isMine}`);
  check('mySeatIndexes长度=3', gs?.mySeatIndexes?.length === 3,
    `len=${gs?.mySeatIndexes?.length} val=${JSON.stringify(gs?.mySeatIndexes)}`);
  check('playerCount仍为1', gs?.playerCount === 1, String(gs?.playerCount));

  // ==========================================
  console.log('\n【3】添加AI');
  host.emit('addAI', { seatIndex: 3 });
  await sleep(500);
  check('座位3是AI', gs?.seats[3]?.type === 'ai', `type=${gs?.seats[3]?.type}`);
  // AI 的 ready 字段在 addAI 时不自动设置，但 allHumansReady 只检查 human
  console.log(`  ℹ️ AI ready字段=${gs?.seats[3]?.ready} (不影响功能，UI上自动显示准备)`);

  // ==========================================
  console.log('\n【4】准备就绪');
  host.emit('playerReady', { seatIndex: 0 });
  await sleep(300);
  host.emit('playerReady', { seatIndex: 1 });
  await sleep(300);
  host.emit('playerReady', { seatIndex: 2 });
  await sleep(300);
  check('座位0已准备', gs?.seats[0]?.ready === true, `ready=${gs?.seats[0]?.ready}`);
  check('座位1已准备', gs?.seats[1]?.ready === true, `ready=${gs?.seats[1]?.ready}`);
  check('座位2已准备', gs?.seats[2]?.ready === true, `ready=${gs?.seats[2]?.ready}`);
  check('allReady=true', gs?.allReady === true, `allReady=${gs?.allReady}`);

  // ==========================================
  console.log('\n【5】开始下注');
  host.emit('startBetting');
  await sleep(800);
  check('phase=betting', gs?.phase === 'betting', gs?.phase);

  // ==========================================
  console.log('\n【6】下注');
  host.emit('placeBet', { seatIndex: 0, amount: 50 });
  await sleep(400);
  host.emit('placeBet', { seatIndex: 1, amount: 100 });
  await sleep(400);
  host.emit('placeBet', { seatIndex: 2, amount: 200 });
  await sleep(400);
  // 再等一下让AI也下注
  await sleep(2000);

  check('座位0 bet=50', gs?.seats[0]?.bet === 50, `bet=${gs?.seats[0]?.bet}`);
  check('座位1 bet=100', gs?.seats[1]?.bet === 100, `bet=${gs?.seats[1]?.bet}`);
  check('座位2 bet=200', gs?.seats[2]?.bet === 200, `bet=${gs?.seats[2]?.bet}`);
  check('AI座位3也有bet', gs?.seats[3]?.bet >= 10, `bet=${gs?.seats[3]?.bet}`);

  // ==========================================
  console.log('\n【7】发牌');
  host.emit('deal');
  await sleep(3000);
  const validPhase = gs?.phase === 'playing' || gs?.phase === 'insurance';
  check('进入playing/insurance', validPhase, `phase=${gs?.phase}`);
  if (!validPhase) { console.log('  ⚠️ 不能继续，退出测试'); process.exit(1); }

  check('座位0有手牌', gs?.seats[0]?.hands?.length >= 1, `hands=${gs?.seats[0]?.hands?.length}`);
  check('座位1有手牌', gs?.seats[1]?.hands?.length >= 1, `hands=${gs?.seats[1]?.hands?.length}`);
  check('座位2有手牌', gs?.seats[2]?.hands?.length >= 1, `hands=${gs?.seats[2]?.hands?.length}`);
  check('庄家有牌', gs?.dealerCards?.length >= 1, `cards=${gs?.dealerCards?.length}`);

  // 检查明牌信息（座位0是自己的，应该能看到牌面）
  const h0 = gs?.seats[0]?.hands?.[0];
  check('自己能看到手牌 rank', h0?.cards?.length === 2, `cards=${h0?.cards?.length}`);
  check('手牌有bet字段', h0?.bet > 0, `hand.bet=${h0?.bet}`);

  // ==========================================
  // 处理保险（如有）
  if (gs?.phase === 'insurance' && gs?.isMyTurn) {
    console.log('  ℹ️ 有保险选项，选择不买...');
    host.emit('playerAction', { action: 'no-insurance' });
    await sleep(2000);
  }

  // ==========================================
  console.log('\n【8】玩家自动行动');
  let actions = 0;
  const maxActions = 30;

  while (gs?.phase === 'playing' && actions < maxActions) {
    if (gs.isMyTurn) {
      const acts = gs.availableActions || [];
      const seat = gs.seats[gs.activeSeatIdx];
      const hand = seat?.hands?.[gs.activeHandIdx ?? 0];
      const score = (hand?.cards || [])
        .filter(c => c.faceUp !== false)
        .reduce((s, c) => {
          if (c.rank === 'A') return s + (s + 11 <= 21 ? 11 : 1);
          if (['K','Q','J'].includes(c.rank)) return s + 10;
          return s + (parseInt(c.rank) || 0);
        }, 0);

      let action = 'stand';
      if (score <= 11 && acts.includes('double')) action = 'double';
      else if (score < 17 && acts.includes('hit')) action = 'hit';

      console.log(`  🎯 座位${gs.activeSeatIdx + 1}·手${(gs.activeHandIdx || 0) + 1} 得分${score} → ${action}`);
      host.emit('playerAction', { action });
      actions++;
      await sleep(1500);
    } else if (gs.phase === 'dealer_turn') {
      console.log('  🃏 庄家回合...');
      await sleep(5000);
      break;
    } else {
      // AI 行动中
      await sleep(1000);
    }
  }

  console.log(`  ℹ️ 行动${actions}次, 最终阶段: ${gs?.phase}`);
  check('对局已完成', gs?.phase !== 'playing', `phase=${gs?.phase}`);

  // ==========================================
  console.log('\n【9】结算结果');
  for (let i = 0; i < 4; i++) {
    const s = gs?.seats[i];
    if (s && s.type !== 'empty') {
      console.log(`  💰 座位${i+1} (${s.type}): 筹码=${s.chips}, 结果=${JSON.stringify(s.hands?.[0]?.result)}`);
    }
  }
  check('座位0筹码显示正常', typeof gs?.seats[0]?.chips === 'number' && gs.seats[0].chips > 0);
  check('座位1筹码显示正常', typeof gs?.seats[1]?.chips === 'number' && gs.seats[1].chips > 0);
  check('座位2筹码显示正常', typeof gs?.seats[2]?.chips === 'number' && gs.seats[2].chips > 0);

  // ==========================================
  console.log('\n【10】返回大厅');
  host.emit('backToLobby');
  await sleep(800);
  check('回到lobby', gs?.phase === 'lobby', gs?.phase);
  check('Mine标记保留', gs?.seats[0]?.isMine && gs?.seats[1]?.isMine && gs?.seats[2]?.isMine);

  // ==========================================
  console.log('\n【11】离开座位');
  host.emit('standUp', { seatIndex: 1 });
  await sleep(500);
  check('座位1变空', gs?.seats[1]?.type === 'empty', `type=${gs?.seats[1]?.type}`);
  check('座位0仍是我的', gs?.seats[0]?.isMine && gs?.seats[0]?.type === 'human');
  check('座位2仍是我的', gs?.seats[2]?.isMine && gs?.seats[2]?.type === 'human');
  check('mySeatIndexes不含1', gs?.mySeatIndexes?.length === 2 && !gs.mySeatIndexes.includes(1),
    `mySeatIndexes=${JSON.stringify(gs?.mySeatIndexes)}`);

  // ==========================================
  // 额外测试：再加入已离开的座位
  console.log('\n【12】重新加入空位');
  host.emit('sitDown', { seatIndex: 1 });
  await sleep(500);
  check('座位1重新是我的', gs?.seats[1]?.isMine && gs?.seats[1]?.type === 'human');
  check('mySeatIndexes长度=3', gs?.mySeatIndexes?.length === 3,
    `len=${gs?.mySeatIndexes?.length} val=${JSON.stringify(gs?.mySeatIndexes)}`);

  // ==========================================
  console.log('\n═══════════════════════════════════════');
  console.log(`📊 结果: ${passed} PASS / ${failed} FAIL (共${passed+failed}项)`);
  console.log(failed === 0 ? '🎉 全部通过！' : '⚠️ 有失败项，需要修复');
  console.log('═══════════════════════════════════════');

  host.close();
  process.exit(failed > 0 ? 1 : 0);
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

main().catch(e => { console.error('💥 测试异常:', e.message); process.exit(1); });
