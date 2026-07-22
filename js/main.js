// ===== 메인 컨트롤러: 화면 전환, 입력, 게임 루프, HUD =====
let save, run = null, canvas, ctx;
const input = { x: 0, y: 0 };

// ---- 조이스틱 (플로팅) ----
const joy = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 };
const keys = {};

function setupInput() {
  const area = document.getElementById('game-wrap');
  area.addEventListener('pointerdown', e => {
    if (run && !run.paused && !run.over) {
      joy.active = true; joy.id = e.pointerId;
      joy.ox = e.clientX; joy.oy = e.clientY; joy.x = 0; joy.y = 0;
    }
  });
  area.addEventListener('pointermove', e => {
    if (joy.active && e.pointerId === joy.id) {
      const dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
      const len = Math.hypot(dx, dy), max = 46;
      const c = len > max ? max / len : 1;
      joy.x = dx * c / max; joy.y = dy * c / max;
    }
  });
  const end = e => { if (e.pointerId === joy.id) { joy.active = false; joy.x = joy.y = 0; } };
  area.addEventListener('pointerup', end);
  area.addEventListener('pointercancel', end);

  window.addEventListener('keydown', e => {
    keys[e.key.toLowerCase()] = true;
    if (e.key === 'Escape' || e.key.toLowerCase() === 'p') togglePause();
    if (e.key === ' ' && run) { e.preventDefault(); run.castActive(); }
  });
  window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

  document.getElementById('btn-pause').addEventListener('click', togglePause);
  document.getElementById('btn-skill').addEventListener('pointerdown', e => {
    e.stopPropagation();
    if (run) run.castActive();
  });
}

function pollInput() {
  let kx = 0, ky = 0;
  if (keys['a'] || keys['arrowleft']) kx -= 1;
  if (keys['d'] || keys['arrowright']) kx += 1;
  if (keys['w'] || keys['arrowup']) ky -= 1;
  if (keys['s'] || keys['arrowdown']) ky += 1;
  if (kx || ky) { const l = Math.hypot(kx, ky); input.x = kx / l; input.y = ky / l; }
  else { input.x = joy.x; input.y = joy.y; }
}

// ---- 런 시작/종료 ----
function genRunId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function startRun(endless, hardcore) {
  if (run) run.stopBgm && run.stopBgm();
  if (window.primeAutoUseConsumables) window.primeAutoUseConsumables(save);
  const opts = {
    endless,
    hardcore: !!hardcore,
    runId: genRunId(),
    startFloor: 1,
    revives: 0,
    goldCharm: false,
    onChest: onChestOpen,
    onAltar: onAltarOpen,
    onEnd: onRunEnd,
    onHud: updateHud
  };
  const usedConsumables = {};
  // 소모품 적용
  for (const id in save.useConsumables) {
    if (!save.useConsumables[id] || (save.consumables[id] || 0) <= 0) continue;
    usedConsumables[id] = true;
    save.consumables[id]--;
    if (id === 'protein_bar') opts.revives++;
    if (id === 'floor3_pass') opts.startFloor = 3;
    if (id === 'gold_charm') opts.goldCharm = true;
  }
  save.lastUsedConsumables = usedConsumables;
  save.useConsumables = {};
  save.records.runs++;
  saveGame(save);

  run = new Run(save, opts);
  if (window.Auth?.primeLeaderboardRun) window.Auth.primeLeaderboardRun(run);
  window.VersionWatch?.check?.();
  run.syncBgm(true);
  Lobby.hide();
  document.getElementById('game-wrap').style.display = 'block';
  document.getElementById('hud').style.display = 'flex';
  document.getElementById('btn-pause').style.display = 'block';
  const sb = document.getElementById('btn-skill');
  sb.style.display = run.base.active.type === 'none' ? 'none' : 'flex';
}

// ---- 설정: BGM on/off ----
// 로비 토글 버튼과 일시정지 오버레이 토글 버튼이 공용으로 사용
function setMusicEnabled(on) {
  save.settings.musicEnabled = on;
  saveGame(save);
  Lobby.setMusicEnabled(on);
  if (run) run.setMusicEnabled(on);
  if (Lobby.el) Lobby.render();
  const pzMusic = document.getElementById('pz-music');
  if (pzMusic) pzMusic.textContent = on ? '🔊 배경음악 끄기' : '🔇 배경음악 켜기';
}
window.setMusicEnabled = setMusicEnabled;

// ---- 일시정지 ----
function togglePause() {
  if (!run || run.over || run.paused) return; // 상자 선택 등 다른 오버레이 중엔 무시
  run.paused = true;
  const ov = document.getElementById('overlay');
  ov.innerHTML = `<div class="panel">
    <h3>⏸ 일시정지</h3>
    <div class="hint">${run.hardcore ? '☠️ 하드코어' : run.endless ? '♾️ 무한 모드' : ''} ${run.floor}F · 🪙 ${run.goldEarned}G · ⏱️ ${Math.floor(run.time / 60)}분 ${Math.floor(run.time % 60)}초</div>
    <button class="choice" id="pz-resume">▶️ 계속하기</button>
    <button class="choice" id="pz-music">${save.settings.musicEnabled ? '🔊 배경음악 끄기' : '🔇 배경음악 켜기'}</button>
    <button class="choice" id="pz-giveup">🏳️ 포기하고 로비로 (골드 보존)</button>
  </div>`;
  ov.style.display = 'flex';
  document.getElementById('pz-resume').onclick = () => {
    ov.style.display = 'none';
    if (run) run.paused = false;
  };
  document.getElementById('pz-music').onclick = () => setMusicEnabled(!save.settings.musicEnabled);
  document.getElementById('pz-giveup').onclick = () => {
    ov.style.display = 'none';
    if (run) { run.paused = false; run.finishRun('giveup'); }
  };
}

function rollChestChoices(r) {
  // 스킬 N-1개 + 무기 1개 (토리 [볼때기 주머니]: 총 4개)
  const total = r.base.chestChoices;
  const pool = floorSkillPool(r.floor).filter(sk => r.skillLv(sk.id) < sk.max);
  const choices = [];
  const recentSkills = r.offerHistory || [];
  const recentWeapons = r.weaponHistory || [];
  const usedCats = new Set();

  const weightedPick = (arr, weightOf) => {
    const weighted = arr.map(item => ({ item, w: Math.max(0.001, weightOf(item)) }));
    const sum = weighted.reduce((acc, cur) => acc + cur.w, 0);
    let roll = Math.random() * sum;
    for (const row of weighted) {
      roll -= row.w;
      if (roll <= 0) return row.item;
    }
    return weighted[weighted.length - 1]?.item || null;
  };

  let skillPool = pool.slice();
  for (let i = 0; i < Math.min(total - 1, skillPool.length); i++) {
    const preferred = skillPool.filter(sk => !usedCats.has(sk.cat));
    const source = preferred.length ? preferred : skillPool;
    const picked = weightedPick(source, sk => {
      const lv = r.skillLv(sk.id);
      const seen = recentSkills.filter(id => id === sk.id).length;
      let w = sk.weight || 1;
      w /= 1 + lv * 1.1;
      if (seen > 0) w /= (seen + 1) * 2.4;
      return w;
    });
    if (!picked) break;
    choices.push({ kind: 'skill', data: picked });
    usedCats.add(picked.cat);
    skillPool = skillPool.filter(sk => sk.id !== picked.id);
  }

  // 층별 무기 풀: 깊이 내려갈수록 상위 배율 무기 등장
  const weapons = floorWeaponPool(r.floor);
  const pickedWeapon = weightedPick(weapons, wp => {
    const seen = recentWeapons.filter(name => name === wp.name).length;
    let w = 1 / ((seen + 1) * (seen + 1));
    if (wp.kind === r.base.affinity) w *= 1.2;
    return w;
  });
  if (pickedWeapon) choices.push({ kind: 'weapon', data: pickedWeapon });

  r.offerHistory = recentSkills.concat(choices.filter(c => c.kind === 'skill').map(c => c.data.id)).slice(-8);
  if (pickedWeapon) r.weaponHistory = recentWeapons.concat([pickedWeapon.name]).slice(-6);
  return choices;
}

function onChestOpen(r) {
  const ov = document.getElementById('overlay');
  const aff = r.base.affinity;
  const show = () => {
    const choices = rollChestChoices(r);
    ov.innerHTML = `<div class="panel">
      <h3>📦 보물상자!</h3>
      <div class="hint">이번 런 한정 보상 — 하나를 선택하세요</div>
      ${choices.map((c, i) => {
        if (c.kind === 'skill') {
          const lv = r.skillLv(c.data.id);
          return `<button class="choice" data-i="${i}"><b>${c.data.name}</b> ${lv > 0 ? `(Lv.${lv}→${lv + 1})` : ''}<br><small>${c.data.desc}</small></button>`;
        }
        const mismatch = c.data.kind !== aff;
        return `<button class="choice" data-i="${i}"><b>${c.data.name}</b> <small>[${c.data.kind === 'melee' ? '근접' : '원거리'} 무기]</small><br>
          <small>공격 배율 x${c.data.mult}${mismatch ? ' — ⚠️ 어피니티 불일치: 성능 50%' : ''}</small><br>
          <small>🗡️ 주무기로 장착 — 기존 주무기(${r.p.weapon.name})는 보조 슬롯으로 이동해 자동으로 함께 공격 (피해 60%)</small></button>`;
      }).join('')}
      ${r.rerollsLeft > 0 ? `<button class="choice reroll" id="chest-reroll">♻️ 리롤 (${r.rerollsLeft}회 남음)</button>` : ''}
    </div>`;
    ov.style.display = 'flex';
    ov.querySelectorAll('.choice:not(.reroll)').forEach(b => b.onclick = () => {
      const c = choices[+b.dataset.i];
      if (c.kind === 'skill') {
        r.p.skills[c.data.id] = (r.p.skills[c.data.id] || 0) + 1;
        // [강골]: 고정 최대 HP — 업보 단계 재계산에서도 유지되도록 flatHp로 누적
        if (c.data.id === 'tough') { r.p.flatHp += 15; r.setKarmaStep(r.p.karmaStep); }
      } else {
        // 새 무기는 주무기로, 기존 주무기는 보조 슬롯으로 (기존 보조는 폐기)
        r.p.subWeapon = r.p.weapon;
        r.p.weapon = { ...c.data };
        r.p.subAtkT = 0;
      }
      ov.style.display = 'none';
      r.paused = false;
    });
    const rb = document.getElementById('chest-reroll');
    if (rb) rb.onclick = () => { r.rerollsLeft--; show(); }; // 로니 [재활용 달인]
  };
  show();
}

function onAltarOpen(r) {
  const ov = document.getElementById('overlay');
  const nextStep = Math.max(0, r.p.karmaStep - 1);
  const sanctuaryLv = r.skillLv('sanctuary');
  const heal = sanctuaryLv > 0 ? Math.round(r.p.maxHp * sanctuaryLv * 0.12 * (r.hardcore ? 0.75 : 1)) : 0;
  ov.innerHTML = `<div class="panel">
    <h3>✨ 정화의 제단</h3>
    <div class="hint">업보 1단계를 정화할지 선택하세요</div>
    <div><b>현재 업보:</b> ${r.p.karmaStep}단계 → ${nextStep}단계</div>
    ${sanctuaryLv > 0 ? `<div><b>성역 각인:</b> 체력 +${heal}, 짧은 무적</div>` : ''}
    <button class="choice" id="altar-use">정화한다</button>
    <button class="choice" id="altar-skip">지금은 지나간다</button>
  </div>`;
  ov.style.display = 'flex';
  document.getElementById('altar-use').onclick = () => {
    r.useAltar();
    ov.style.display = 'none';
    r.paused = false;
  };
  document.getElementById('altar-skip').onclick = () => {
    ov.style.display = 'none';
    r.paused = false;
  };
}

// 서버가 판단할 수 있도록 원본 런 사실만 보낸다 (어떤 보드를 얼마나 갱신할지는 서버 몫).
// 실패해도 런 종료 UI 흐름을 막지 않도록 await하지 않는다.
function submitLeaderboardRun(result, r) {
  if (!window.Auth) return;
  window.Auth.submitLeaderboardRun({
    result, hardcore: r.hardcore, endless: r.endless, floor: r.floor, timeSec: r.time, charId: r.charId, runToken: r.leaderboardRunToken || '',
  });
}

function onRunEnd(result, r) {
  const s = save;
  // 무한 모드 골드 정산은 하루 1회만 — 당일 이미 수령했으면 이번 런 골드는 지급하지 않는다
  let goldPayout = r.goldEarned;
  let endlessGoldBlocked = false;
  if (r.endless) {
    const today = localDateKey();
    if (s.endlessGoldClaimDate === today) {
      goldPayout = 0;
      endlessGoldBlocked = true;
    } else if (r.goldEarned > 0) {
      s.endlessGoldClaimDate = today;
    }
  }
  s.gold += goldPayout;
  const floorReached = r.floor;
  if (r.hardcore) s.records.hardcoreBestFloor = Math.max(s.records.hardcoreBestFloor, floorReached);
  else if (!r.endless) s.records.bestFloor = Math.max(s.records.bestFloor, floorReached);
  else s.records.bestEndless = Math.max(s.records.bestEndless, floorReached);

  const ov = document.getElementById('overlay');
  if (result === 'clear' && !r.endless) {
    s.endlessUnlocked = true;
    let hcRelicMsg = '';
    let season2Msg = '';
    if (r.hardcore) {
      if (s.records.hardcoreBestTimeSec === 0 || r.time < s.records.hardcoreBestTimeSec) s.records.hardcoreBestTimeSec = r.time;
      s.records.hardcoreClears++;
      // 캐릭터별 하드코어 클리어 S유물 즉시 해금/지급 (중복 방지)
      s.hardcoreCharClears ||= {};
      s.hardcoreCharClears[r.charId] = true;
      const hcRelic = relicForHardcoreChar(r.charId);
      if (hcRelic && !s.relics.includes(hcRelic.id)) {
        s.relics.push(hcRelic.id);
        hcRelicMsg = `<div class="gacha-jackpot relic-new">🗿 하드코어 해금! S등급 유물 <b>${hcRelic.name}</b> 획득!<br><small>${hcRelic.desc}</small></div>`;
      }
      // 시즌2 조각: 캐릭터 무관, 하드코어 10층 클리어마다 1~10 완전 랜덤 1개 지급 (중복 보정 없음).
      // 시즌 종료(SEASON2_EVENT_ACTIVE=false) 또는 이미 캐릭터 해금 완료 시에는 더 지급하지 않는다.
      if (SEASON2_EVENT_ACTIVE && !s.owned[SEASON2_CHAR_ID]) {
        s.season2Fragments ||= {};
        const fragId = rollSeason2Fragment();
        s.season2Fragments[fragId] = (s.season2Fragments[fragId] || 0) + 1;
        const frag = SEASON2_FRAGMENTS.find(f => f.id === fragId);
        season2Msg = `<div class="gacha-good">${frag.icon} ${frag.name} 획득!</div>`;
        if (season2SetComplete(s.season2Fragments)) {
          s.owned[SEASON2_CHAR_ID] = defaultCharState(SEASON2_CHAR_ID);
          const sc = CHARACTERS[SEASON2_CHAR_ID];
          season2Msg += `<div class="gacha-jackpot relic-new">${sc.emoji} 조각 10개 완성! 시즌2 한정 캐릭터 <b>${sc.name}</b> 강림!</div>`;
        }
      }
    } else {
      const seasonId = currentLocalSeasonId();
      if (s.records.bestTimeSec === 0 || r.time < s.records.bestTimeSec) s.records.bestTimeSec = r.time;
      if (s.records.seasonBestTimeSeasonId !== seasonId || s.records.seasonBestTimeSec === 0 || r.time < s.records.seasonBestTimeSec) {
        s.records.seasonBestTimeSeasonId = seasonId;
        s.records.seasonBestTimeSec = r.time;
      }
    }
    if (r.charId === 'weakest_one') {
      s.records.weakestClear = true;
      if (s.records.weakestClearTimeSec === 0 || r.time < s.records.weakestClearTimeSec) s.records.weakestClearTimeSec = r.time;
    }
    saveGame(s);
    submitLeaderboardRun(result, r);
    // 10층 클리어 보상: 뽑기권 or 초월권 선택 (기획서 §5)
    ov.innerHTML = `<div class="panel">
      <h3>🏆 던전 정복!</h3>
      <div>최종 보스를 쓰러뜨렸다! (${Math.floor(r.time / 60)}분 ${Math.floor(r.time % 60)}초)</div>
      <div class="gold-line">🪙 획득 골드 +${r.goldEarned}G</div>
      ${r.charId === 'weakest_one' ? '<div class="gacha-jackpot">💀 최약 캐릭 클리어 달성!! 명예의 전당 등극!</div>' : ''}
      ${hcRelicMsg}
      ${season2Msg}
      <div class="hint">실력 보상을 선택하세요:</div>
      <button class="choice" id="rw-ticket">🎫 캐릭터 뽑기권</button>
      <button class="choice" id="rw-transcend">👑 스탯 초월권</button>
    </div>`;
    ov.style.display = 'flex';
    document.getElementById('rw-ticket').onclick = () => { s.tickets++; saveGame(s); endToLobby(); };
    document.getElementById('rw-transcend').onclick = () => { s.transcendTokens++; saveGame(s); endToLobby(); };
  } else {
    saveGame(s);
    submitLeaderboardRun(result, r);
    const title = result === 'clear' ? '♾️ 무한 모드 종료' : result === 'giveup' ? '🏳️ 탐사 포기' : '💀 사망...';
    const line = result === 'giveup'
      ? floorReached + 'F에서 철수했다.'
      : (r.endless ? '도달: ' + floorReached + 'F' : floorReached + 'F에서 쓰러졌다.');
    const goldLine = endlessGoldBlocked
      ? `<div class="gold-line">🪙 획득 ${r.goldEarned}G → +0G <small>(무한 모드 골드 보상은 하루 1회! 내일 다시)</small></div>`
      : `<div class="gold-line">🪙 골드는 100% 보존! +${goldPayout}G</div>`;
    ov.innerHTML = `<div class="panel">
      <h3>${title}</h3>
      <div>${line}</div>
      ${goldLine}
      <div class="hint">"한 판 더 해서 상자 까자"</div>
      <button class="choice" id="rw-lobby">로비로</button>
      <button class="choice" id="rw-retry">⚔️ 한 판 더!</button>
    </div>`;
    ov.style.display = 'flex';
    document.getElementById('rw-lobby').onclick = endToLobby;
    document.getElementById('rw-retry').onclick = () => {
      ov.style.display = 'none';
      startRun(r.endless, r.hardcore);
    };
  }
}

function endToLobby() {
  document.getElementById('overlay').style.display = 'none';
  document.getElementById('game-wrap').style.display = 'none';
  document.getElementById('hud').style.display = 'none';
  document.getElementById('btn-pause').style.display = 'none';
  document.getElementById('btn-skill').style.display = 'none';
  if (run) run.stopBgm && run.stopBgm();
  run = null;
  Lobby.show();
  window.VersionWatch?.onRunEnd?.();
}

// ---- HUD ----
function updateHud(r) {
  const p = r.p;
  const step = p.karmaStep;
  const hpPct = Math.max(0, p.hp / p.maxHp * 100);
  const karmaPct = step >= KARMA_MAX_STEP ? 100 : Math.min(100, p.karma / p.karmaNeed * 100);
  let karmaHtml = '';
  if (step >= 3) {
    karmaHtml = `<div class="cap-warn danger karma-high">${step >= 5
      ? '☠️ 업보 5단계 — 업보의 화신이 그대를 쫓는다! 제단을 찾아라!'
      : '🌑 업보 ' + step + '단계 — 어둠이 짙어진다 (공격 x' + KARMA_STEPS[step].dmg + ')'}</div>`;
  } else if (step > 0) {
    karmaHtml = `<div class="cap-warn">🔮 업보 ${step}단계 — 힘과 어둠이 함께 자란다</div>`;
  }
  document.getElementById('hud').innerHTML = `
    <div class="hud-row">
      <span class="floor-tag">${r.hardcore ? '☠️' : r.endless ? '♾️' : ''}${r.floor}F</span>
      <div class="bars">
        <div class="bar hp"><div style="width:${hpPct}%"></div><span>${Math.ceil(p.hp)}/${p.maxHp}</span></div>
        <div class="bar karma"><div style="width:${karmaPct}%"></div><span>업보 ${step}단계${step >= KARMA_MAX_STEP ? ' MAX' : ''}</span></div>
      </div>
      <span class="gold-tag">🪙${r.goldEarned}</span>
    </div>
    <div class="weapon-line" style="font-size:10px;opacity:.8;text-align:center">⚔️ ${p.weapon.name} x${p.weapon.mult}${p.subWeapon ? ` · 보조: ${p.subWeapon.name} x${p.subWeapon.mult}` : ''}</div>
    ${karmaHtml}
    ${r.hardcore && r.gimHint ? `<div class="cap-warn" style="font-size:11px;color:#ffd9a0">${r.gimHint}</div>` : ''}
    ${r.stairsLocked ? '' : '<div class="stairs-open">🔓 계단 개방 — 내려가자!</div>'}`;

  // 액티브 스킬 버튼 쿨타임 표시
  const sb = document.getElementById('btn-skill');
  if (sb && r.base.active.type !== 'none') {
    const cd = Math.max(0, r.active.cd);
    const ready = cd <= 0;
    if (sb.dataset.ready !== String(ready) || !ready) {
      sb.dataset.ready = String(ready);
      sb.classList.toggle('ready', ready);
      sb.innerHTML = ready
        ? `<span class="sk-icon">✨</span><span class="sk-name">${r.base.active.name}</span>`
        : `<span class="sk-cd">${Math.ceil(cd)}</span>`;
    }
  }
}

// ---- 루프 ----
let lastT = 0;
function loop(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000);
  lastT = t;
  if (run) {
    pollInput();
    run.update(dt, input);
    if (run) run.render(ctx);
    // 조이스틱 시각화
    if (joy.active) {
      const wrap = document.getElementById('game-wrap');
      const rect = wrap.getBoundingClientRect();
      const sx = (joy.ox - rect.left) / rect.width * CW;
      const sy = (joy.oy - rect.top) / rect.height * CH;
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx, sy, 40, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(sx + joy.x * 34, sy + joy.y * 34, 16, 0, 7); ctx.fill();
    }
  }
  requestAnimationFrame(loop);
}

// ---- 부팅 ----
window.addEventListener('load', async () => {
  window.TossBridge?.lockPortrait?.();
  save = loadSave();
  const tossSave = await hydrateFromToss();
  if (tossSave) { save = tossSave; saveGame(save, { skipRemote: true }); }
  window.getCurrentSave = () => save;
  window.setCurrentSave = next => {
    save = normalizeSave(next);
    saveGame(save, { skipRemote: true });
    Lobby.setMusicEnabled(!!save.settings.musicEnabled);
    if (Lobby.el) { Lobby.save = save; Lobby.render(); }
  };
  window.getCurrentRun = () => run;
  canvas = document.getElementById('game');
  canvas.width = CW; canvas.height = CH;
  ctx = canvas.getContext('2d');
  setupInput();
  if (window.Auth) {
    await window.Auth.init();
    await window.VersionWatch?.init?.();
    save = normalizeSave(await window.Auth.pullOrSeed(save));
    saveGame(save, { skipRemote: true });
  }
  loadAtlas(() => {
    Lobby.init(save, startRun);
    requestAnimationFrame(loop);
  });
});
