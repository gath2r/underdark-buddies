// ===== 로비 UI (DOM 기반) =====
// 주간 시즌 랭킹(floor10_time)은 최상위 시즌랭킹 탭, 아래 보드들은 기록탭의 통산 랭킹 스위처에서 노출
const LEADERBOARD_BOARDS = [
  { id: 'floor10_time', label: '⏱️ 10층 최단클리어 기록', format: 'time' },
  { id: 'endless_floor', label: '♾️ 무한모드 최고층', format: 'floor' },
  { id: 'hardcore_floor10_time', label: '☠️ 하드코어 10층 최단클리어 시간', format: 'time' },
  { id: 'hardcore_clears', label: '🔁 하드코어 클리어 횟수', format: 'count' },
  { id: 'weakest_floor10_time', label: '💀 가장 약한 자 10층 클리어 최단시간', format: 'time' },
];

const Lobby = {
  el: null, save: null, tab: 'sortie', recordView: 'local', relicPick: null, leaderboard: {}, leaderboardMe: {}, lbBoard: LEADERBOARD_BOARDS[0].id, seasonState: null,
  uploadState: { busy: false, error: '', message: '' }, seasonUploadState: { busy: false, error: '', message: '' },
  music: { primary: null, secondary: null, activeKey: 'primary', enabled: true, unlockBound: false, monitorId: null, fadeId: null, restarting: false, volume: 0.07, overlapSec: 0.45, session: 0, retryAt: 0 },

  init(save, onStart) {
    this.save = save;
    this.onStart = onStart;
    this.el = document.getElementById('lobby');
    this.music.enabled = !!save.settings.musicEnabled;
    this.render();
    this.playBgm();
  },

  createBgmTrack() {
    const el = new Audio('audio/lobby-bgm.ogg');
    el.loop = false;
    el.preload = 'auto';
    el.volume = 0;
    return el;
  },

  activeBgm() {
    return this.music[this.music.activeKey] || null;
  },

  standbyBgm() {
    return this.music[this.music.activeKey === 'primary' ? 'secondary' : 'primary'] || null;
  },

  ensureBgm() {
    if (typeof window === 'undefined' || !this.music.enabled) return null;
    if (!this.music.primary) this.music.primary = this.createBgmTrack();
    if (!this.music.secondary) this.music.secondary = this.createBgmTrack();
    if (!this.music.unlockBound) {
      const unlock = () => {
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
        this.playBgm();
      };
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('keydown', unlock);
      this.music.unlockBound = true;
    }
    return this.activeBgm();
  },

  crossfadeBgm(current, next) {
    const session = this.music.session;
    const stepMs = 40;
    const steps = Math.max(1, Math.round((this.music.overlapSec * 1000) / stepMs));
    let tick = 0;
    next.pause();
    next.currentTime = 0;
    next.volume = 0;
    next.play().then(() => {
      if (session !== this.music.session || !this.music.monitorId || !this.el || this.el.style.display === 'none') {
        next.pause();
        next.currentTime = 0;
        next.volume = 0;
        this.music.restarting = false;
        return;
      }
      this.music.retryAt = 0;
      this.music.fadeId = window.setInterval(() => {
        tick += 1;
        const ratio = Math.min(1, tick / steps);
        current.volume = this.music.volume * (1 - ratio);
        next.volume = this.music.volume * ratio;
        if (ratio >= 1) {
          window.clearInterval(this.music.fadeId);
          this.music.fadeId = null;
          current.pause();
          current.currentTime = 0;
          current.volume = 0;
          next.volume = this.music.volume;
          this.music.activeKey = this.music.activeKey === 'primary' ? 'secondary' : 'primary';
          this.music.restarting = false;
        }
      }, stepMs);
    }).catch(() => {
      next.pause();
      next.currentTime = 0;
      next.volume = 0;
      this.music.retryAt = Date.now() + 1000;
      this.music.restarting = false;
    });
  },

  syncLoopBgm() {
    if (this.music.monitorId || typeof window === 'undefined') return;
    this.music.monitorId = window.setInterval(() => {
      if (!this.el || this.el.style.display === 'none') return;
      const current = this.activeBgm();
      const next = this.standbyBgm();
      if (!current || !next || this.music.restarting || !Number.isFinite(current.duration) || current.duration <= 0) return;
      if (Date.now() < this.music.retryAt) return;
      const remaining = current.duration - current.currentTime;
      if (remaining > this.music.overlapSec) return;
      this.music.restarting = true;
      this.crossfadeBgm(current, next);
    }, 120);
  },

  playBgm() {
    const el = this.ensureBgm();
    if (!el) return;
    this.syncLoopBgm();
    if (el.currentTime > 0 && !el.paused) return;
    el.volume = this.music.volume;
    el.play().catch(() => {});
  },

  stopBgm() {
    this.music.session += 1;
    this.music.retryAt = 0;
    if (this.music.monitorId) {
      clearInterval(this.music.monitorId);
      this.music.monitorId = null;
    }
    if (this.music.fadeId) {
      clearInterval(this.music.fadeId);
      this.music.fadeId = null;
    }
    this.music.restarting = false;
    ['primary', 'secondary'].forEach((key) => {
      const el = this.music[key];
      if (!el) return;
      el.pause();
      el.currentTime = 0;
      el.volume = 0;
    });
    this.music.activeKey = 'primary';
  },

  show() { this.el.style.display = 'flex'; this.render(); this.playBgm(); },
  hide() { this.stopBgm(); this.el.style.display = 'none'; },

  // 설정 토글에서 호출 — 로비가 보이는 중일 때만 실제로 재생 상태를 바꾼다
  setMusicEnabled(v) {
    this.music.enabled = v;
    if (!v) this.stopBgm();
    else if (this.el && this.el.style.display !== 'none') this.playBgm();
  },

  spriteCss(spriteId) {
    const key = (spriteId === 'muddy') ? 'muddy_idle_0' : spriteId + '_idle_0';
    const fr = ATLAS_MAP[key];
    if (!fr) return '';
    const s = 3;
    return `width:${fr[2] * s}px;height:${fr[3] * s}px;background:url(data:image/png;base64,${ATLAS_B64}) no-repeat -${fr[0] * s}px -${fr[1] * s}px;background-size:${512 * s}px auto;image-rendering:pixelated;`;
  },

  season2FragmentCount() {
    const frags = this.save.season2Fragments || {};
    return SEASON2_FRAGMENTS.filter(f => (frags[f.id] || 0) > 0).length;
  },

  season2TabLabel() {
    return '🧩 조각';
  },

  render() {
    const s = this.save;
    const ch = CHARACTERS[s.selected];
    const tabs = [['sortie', '⚔️ 출격'], ['season2', this.season2TabLabel()], ['gacha', '🎁 랜덤 상자'], ['train', '🏋️ 훈련소'], ['relics', '📜 유물도감'], ['record', '📒 기록']];
    if (!window.TossBridge?.isToss?.()) tabs.push(['season', '🏆 시즌']);
    let html = `
      <div class="lobby-head">
        <div class="title">언더다크 버디즈</div>
        <div class="head-right">
          ${window.I18N ? window.I18N.languageSelectHtml() : ''}
          <button id="btn-music" class="music-toggle" aria-label="배경음악 켜기/끄기">${s.settings.musicEnabled ? '🔊' : '🔇'}</button>
          <div class="gold">🪙 ${s.gold.toLocaleString()} G</div>
        </div>
      </div>
      ${window.Auth && !new URLSearchParams(location.search).has('webgames') ? window.Auth.renderPanel() : ''}
      <div class="tabs">${tabs.map(([id, nm]) =>
        `<button class="tab ${this.tab === id ? 'on' : ''}" data-tab="${id}">${nm}</button>`).join('')}
      </div>
      <div class="tab-body">`;

    if (this.tab === 'sortie') html += this.renderSortie();
    else if (this.tab === 'season2') html += this.renderSeason2Tab();
    else if (this.tab === 'gacha') html += this.renderGacha();
    else if (this.tab === 'train') html += this.renderTrain();
    else if (this.tab === 'relics') html += this.renderRelicDex();
    else if (this.tab === 'season') html += this.renderSeasonRanking();
    else html += this.renderRecord();

    html += '</div>';
    this.el.innerHTML = html;

    // 이벤트 바인딩
    this.el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
      this.tab = b.dataset.tab;
      // 시즌랭킹 탭에 들어올 때마다 최신 시즌 데이터를 다시 가져온다
      if (this.tab === 'season') this.seasonState = null;
      this.render();
    });
    this.el.querySelectorAll('[data-record-view]').forEach(b => b.onclick = () => {
      this.recordView = b.dataset.recordView;
      this.render();
    });
    this.el.querySelectorAll('[data-lb-board]').forEach(b => b.onclick = () => { this.lbBoard = b.dataset.lbBoard; this.render(); });
    this.el.querySelectorAll('[data-select]').forEach(b => b.onclick = () => {
      s.selected = b.dataset.select; saveGame(s); this.render();
    });
    const musicBtn = this.el.querySelector('#btn-music');
    if (musicBtn) musicBtn.onclick = () => window.setMusicEnabled(!s.settings.musicEnabled);
    const langSelect = this.el.querySelector('#lang-select');
    if (langSelect) langSelect.onchange = () => window.I18N?.setLanguage(langSelect.value);
    window.I18N?.localizeElement(this.el);
    const startBtn = this.el.querySelector('#btn-start');
    if (startBtn) startBtn.onclick = () => this.onStart(false);
    const endlessBtn = this.el.querySelector('#btn-endless');
    if (endlessBtn) endlessBtn.onclick = () => this.onStart(true);
    const hardcoreBtn = this.el.querySelector('#btn-hardcore');
    if (hardcoreBtn) hardcoreBtn.onclick = () => this.confirmHardcore();
    const gachaBtn = this.el.querySelector('#btn-gacha');
    if (gachaBtn) gachaBtn.onclick = () => this.rollGacha();
    const ticketBtn = this.el.querySelector('#btn-ticket');
    if (ticketBtn) ticketBtn.onclick = () => this.useTicket();
    this.el.querySelectorAll('[data-train]').forEach(b => b.onclick = () => {
      const [cid, stat] = b.dataset.train.split('|');
      this.train(cid, stat);
    });
    this.el.querySelectorAll('[data-transcend]').forEach(b => b.onclick = () => {
      const [cid, stat] = b.dataset.transcend.split('|');
      this.transcend(cid, stat);
    });
    this.el.querySelectorAll('[data-use]').forEach(b => b.onclick = () => {
      const id = b.dataset.use;
      s.useConsumables[id] = !s.useConsumables[id];
      saveGame(s); this.render();
    });
    this.el.querySelectorAll('[data-auto-use]').forEach(input => input.onchange = () => {
      const id = input.dataset.autoUse;
      s.autoUseConsumables ||= {};
      s.autoUseConsumables[id] = input.checked;
      if (input.checked && s.lastUsedConsumables?.[id] && (s.consumables[id] || 0) > 0) s.useConsumables[id] = true;
      saveGame(s); this.render();
    });
    this.el.querySelectorAll('[data-relic-pick]').forEach(b => b.onclick = () => {
      const id = b.dataset.relicPick;
      this.relicPick = (this.relicPick === id) ? null : id;
      this.render();
    });
    this.el.querySelectorAll('[data-relic-equip]').forEach(b => b.onclick = (e) => {
      e.stopPropagation();
      this.toggleRelicEquip(b.dataset.relicEquip);
    });
    const resetBtn = this.el.querySelector('#btn-reset');
    if (resetBtn) resetBtn.onclick = async () => {
      if (confirm('정말 모든 데이터를 초기화할까요?')) {
        const fresh = defaultSave();
        saveGame(fresh);
        if (window.setCurrentSave) window.setCurrentSave(fresh);
        if (window.Auth && localStorage.getItem('underdark_buddies_auth_v1')) {
          try { await fetch('/api/save', { method: 'DELETE', headers: { Authorization: `Bearer ${JSON.parse(localStorage.getItem('underdark_buddies_auth_v1')).token}` } }); } catch {}
        }
        location.reload();
      }
    };
    const uploadBtn = this.el.querySelector('#btn-upload-records');
    if (uploadBtn) uploadBtn.onclick = () => this.uploadLocalRecords();
    const seasonRetryBtn = this.el.querySelector('#btn-season-retry');
    if (seasonRetryBtn) seasonRetryBtn.onclick = () => { this.seasonState = null; this.render(); };
    const seasonUploadBtn = this.el.querySelector('#btn-season-upload');
    if (seasonUploadBtn) seasonUploadBtn.onclick = () => this.uploadSeasonRecord();
    if (window.Auth) window.Auth.bind(this.el);
  },

  confirmHardcore() {
    const ov = document.getElementById('overlay');
    ov.innerHTML = `<div class="panel">
      <h3>☠️ 하드코어 모드</h3>
      <div class="hint">몹 증가 · 적 피해 대폭 증가 · 제단 회복 약화</div>
      <div>정말 도전하시겠습니까?</div>
      <button class="choice" id="hc-cancel">취소</button>
      <button class="choice" id="hc-confirm">도전 시작</button>
    </div>`;
    ov.style.display = 'flex';
    document.getElementById('hc-cancel').onclick = () => { ov.style.display = 'none'; };
    document.getElementById('hc-confirm').onclick = () => {
      ov.style.display = 'none';
      this.onStart(false, true);
    };
  },

  renderSeason2Silhouette(owned) {
    const c = CHARACTERS[SEASON2_CHAR_ID];
    return `<div class="season2-silhouette ${owned ? 'unlocked' : 'shadow'}">
      <div class="sprite" style="${this.spriteCss(c.sprite)}"></div>
      <div class="season2-silhouette-nm">${owned ? `${c.emoji} ${c.name}` : '???'}</div>
      <div class="season2-silhouette-tag">${owned ? '✅ 해금 완료' : '🔒 조각을 모두 모으면 강림한다'}</div>
    </div>`;
  },

  renderSeason2Tab() {
    const s = this.save;
    s.season2Fragments ||= {};
    const frags = s.season2Fragments;
    const owned = !!s.owned[SEASON2_CHAR_ID];
    const got = this.season2FragmentCount();
    if (got === 0 && !owned) {
      return `<div class="relic-panel season2-panel season2-locked">
        <div class="relic-panel-head">🧩 시즌2 조각 <b>0</b>/${SEASON2_FRAGMENT_COUNT}</div>
        <div class="hint">하드코어 모드 10층을 클리어하면 정체불명의 조각을 얻을 수 있다. 첫 조각을 얻기 전까지는 무엇인지 알 수 없다...</div>
      </div>${this.renderSeason2Silhouette(false)}`;
    }
    const closedNote = SEASON2_EVENT_ACTIVE ? '' : '<div class="hint">시즌2 이벤트가 종료되어 더 이상 조각을 획득할 수 없습니다.</div>';
    const headHtml = owned
      ? `<div class="relic-panel-head">${CHARACTERS[SEASON2_CHAR_ID].emoji} 시즌2 한정 캐릭터 <b>${CHARACTERS[SEASON2_CHAR_ID].name}</b> 강림 완료!</div>`
      : `<div class="relic-panel-head">🧩 시즌2 조각 <b>${got}</b>/${SEASON2_FRAGMENT_COUNT} <small style="font-weight:400;color:var(--muted)">— 하드코어 모드 10층 클리어 시 캐릭터 무관 랜덤 1개 획득</small></div>`;
    let html = `<div class="relic-panel season2-panel">
      ${headHtml}
      <div class="relic-tiles">${SEASON2_FRAGMENTS.map(f => {
        const cnt = frags[f.id] || 0;
        return `<div class="relic-tile ${cnt > 0 ? 'equipped' : ''}">
          <span class="relic-icon">${cnt > 0 ? f.icon : '❔'}</span>
          <span class="relic-nm">${f.id}${cnt > 1 ? ` x${cnt}` : ''}</span>
        </div>`;
      }).join('')}</div>
      ${closedNote}
    </div>`;
    html += this.renderSeason2Silhouette(owned);
    return html;
  },

  renderSortie() {
    const s = this.save;
    if (window.primeAutoUseConsumables) window.primeAutoUseConsumables(s);
    let html = '<div class="char-grid">';
    for (const c of getCharacterRoster()) {
      const id = c.id;
      const owned = !!s.owned[id];
      if (c.season2Exclusive && !owned) continue;
      const sel = s.selected === id;
      html += `<div class="char-card ${sel ? 'sel' : ''} ${owned ? '' : 'locked'}" ${owned ? `data-select="${id}"` : ''}>
        <div class="tier" style="color:${TIER_COLOR[c.tier]}">${c.tier}</div>
        <div class="sprite" style="${this.spriteCss(c.sprite)}"></div>
        <div class="nm">${owned ? (c.emoji || '') + ' ' + c.name : '???'}</div>
        <div class="aff">${c.affinity === 'melee' ? '🗡️근접' : '🏹원거리'}</div>
      </div>`;
    }
    html += '</div>';
    const c = CHARACTERS[s.selected];
    const st = computeStats(s, s.selected);
    html += `<div class="char-info">
      <b>${c.emoji || ''} ${c.name}</b> <span style="color:${TIER_COLOR[c.tier]}">[${c.tier}]</span> — ${c.desc}<br>
      <span class="passive">✨ ${c.passive.name}: ${c.passive.desc}</span><br>
      ${c.active && c.active.type !== 'none' ? `<span class="active-skill">⚡ ${c.active.name} (쿨 ${c.active.cd}초): ${c.active.desc}</span><br>` : ''}
      <span class="stat-line">HP ${st.maxHp} · 방어 ${st.def.toFixed(1)} · 근접 ${st.atkMelee.toFixed(1)} · 원거리 ${st.atkRanged.toFixed(1)} · 골드 x${st.goldMult.toFixed(2)} · 시야 ${st.visionR.toFixed(1)}칸</span>
    </div>`;
    const hcRelic = relicForHardcoreChar(s.selected);
    if (hcRelic) {
      const got = s.relics.includes(hcRelic.id);
      html += `<div class="hint" style="color:${RELIC_TIER_COLOR.S}">${got
        ? `✅ [S] ${hcRelic.name} 획득 완료`
        : `🔒 [S] ${hcRelic.name} — 하드코어 모드 10층 클리어 시 즉시 획득`}</div>`;
    }
    // 소모품 선택
    const consumHtml = CONSUMABLES.filter(cd => (s.consumables[cd.id] || 0) > 0).map(cd => {
      const on = s.useConsumables[cd.id];
      const autoOn = !!s.autoUseConsumables?.[cd.id];
      return `<div class="consum-card ${on ? 'on' : ''}">
        <button class="consum ${on ? 'on' : ''}" data-use="${cd.id}">${cd.name} x${s.consumables[cd.id]} ${on ? '✔' : ''}</button>
        <label class="consum-auto"><input type="checkbox" data-auto-use="${cd.id}" ${autoOn ? 'checked' : ''}> 자동사용</label>
      </div>`;
    }).join('');
    if (consumHtml) html += `<div class="consum-row"><span>소모품:</span>${consumHtml}</div>`;
    // 유물칸
    html += this.renderRelicSlot();
    html += `<button id="btn-start" class="big-btn">⚔️ 던전 출격</button>`;
    if (s.endlessUnlocked) {
      const endlessGoldClaimed = s.endlessGoldClaimDate === localDateKey();
      html += `<button id="btn-endless" class="big-btn endless">♾️ 무한 모드${endlessGoldClaimed ? ' <small>(오늘 골드 보상 수령 완료)</small>' : ''}</button>`;
    } else html += `<div class="hint">♾️ 무한 모드: 10층 클리어 시 해금</div>`;
    html += `<button id="btn-hardcore" class="big-btn hardcore">☠️ 하드코어 모드</button>`;
    return html;
  },

  toggleRelicEquip(id) {
    const s = this.save;
    s.equippedRelics ||= [];
    const idx = s.equippedRelics.indexOf(id);
    if (idx >= 0) {
      s.equippedRelics.splice(idx, 1);
    } else {
      if (!s.relics.includes(id) || s.equippedRelics.length >= RELIC_MAX_EQUIP) return;
      s.equippedRelics.push(id);
    }
    saveGame(s);
    this.render();
  },

  renderRelicSlot() {
    const s = this.save;
    s.equippedRelics ||= [];
    let html = `<div class="relic-panel">
      <div class="relic-panel-head">🎯 장착 유물 <b>${s.equippedRelics.length}</b>/${RELIC_MAX_EQUIP} · 보유 <b>${s.relics.length}</b>/${RELICS.length}</div>`;
    if (s.relics.length) {
      html += '<div class="relic-tiles">' + s.relics.map(id => {
        const r = RELICS.find(x => x.id === id);
        const open = this.relicPick === id;
        const equipped = s.equippedRelics.includes(id);
        return `<div class="relic-tile ${open ? 'open' : ''} ${equipped ? 'equipped' : ''}" data-relic-pick="${id}">
          <span class="relic-tier-badge" style="color:${RELIC_TIER_COLOR[r.tier]}">${r.tier}</span>
          <span class="relic-icon">${r.icon || '♾️'}</span>
          <span class="relic-nm">${r.name}</span>
          ${equipped ? '<span class="relic-equipped-tag">✅ 장착중</span>' : ''}
          ${open ? `<span class="relic-desc">${r.desc}</span>
            <button class="relic-equip-btn ${equipped ? 'off' : ''}" data-relic-equip="${id}">${equipped ? '장착 해제' : (s.equippedRelics.length >= RELIC_MAX_EQUIP ? '장착 (3개 초과)' : '장착하기')}</button>` : ''}
        </div>`;
      }).join('') + '</div>';
    } else {
      html += '<div class="hint">아직 획득한 유물이 없다. 랜덤 상자에서 획득할 수 있다.</div>';
    }
    html += '</div>';
    return html;
  },

  renderRelicDex() {
    const s = this.save;
    let html = `<div class="relic-dex-head">📜 유물도감 <b>${s.relics.length}</b> / ${RELICS.length}</div>`;
    for (const tier of RELIC_TIER_ORDER) {
      const tierRelics = RELICS.filter(r => r.tier === tier);
      if (!tierRelics.length) continue;
      html += `<div class="relic-tier-head" style="color:${RELIC_TIER_COLOR[tier]}">[${tier}] ${RELIC_TIER_LABEL[tier]} 유물</div>
        <div class="relic-dex-grid">${tierRelics.map(r => {
          const has = s.relics.includes(r.id);
          if (has) {
            return `<div class="relic-dex-card got">
              <div class="relic-icon">${r.icon || '♾️'}</div>
              <div class="relic-nm">${r.name}</div>
              <div class="relic-desc">${r.desc}</div>
              ${r.story ? `<div class="relic-desc" style="margin-top:6px;color:var(--muted)">📖 ${r.story}</div>` : ''}
            </div>`;
          }
          const hint = hardcoreUnlockHint(r);
          return `<div class="relic-dex-card locked">
            <div class="relic-icon">❔</div>
            <div class="relic-nm">???</div>
            <div class="relic-desc">${hint ? hint : '미확인 유물'}</div>
          </div>`;
        }).join('')}</div>`;
    }
    return html;
  },

  renderGacha() {
    const s = this.save;
    let html = `<div class="gacha-box">
      <div class="gacha-art">📦</div>
      <div>로비 랜덤 상자 — 무엇이 나올까?</div>
      <div class="gacha-odds">티켓 12% · 유물 8% (내부확률 D&gt;C&gt;B&gt;A) · 소모품 25% · <b style="color:#c56cf0">초월권 0.8%</b> · 나머지 골드</div>
      <button id="btn-gacha" class="big-btn" ${s.gold < GACHA_COST ? 'disabled' : ''}>🪙 ${GACHA_COST} G — 상자 열기</button>
    </div>`;
    if (s.tickets > 0) html += `<button id="btn-ticket" class="big-btn ticket">🎫 캐릭터 뽑기권 사용 (${s.tickets}장)</button>`;
    if (s.transcendTokens > 0) html += `<div class="hint" style="color:#c56cf0">👑 보유 초월권: ${s.transcendTokens}개 — 훈련소에서 사용</div>`;
    html += `<div id="gacha-result"></div>`;
    return html;
  },

  rollGacha() {
    const s = this.save;
    if (s.gold < GACHA_COST) return;
    s.gold -= GACHA_COST;
    const r = Math.random();
    let acc = 0, got = null, msg = '';
    for (const e of GACHA_TABLE) {
      acc += e.p;
      if (r < acc) { got = e.type; break; }
    }
    if (got === 'transcend') {
      s.transcendTokens++;
      msg = `<div class="gacha-jackpot">👑 잭팟!! 스탯 초월권 획득!!</div>`;
    } else if (got === 'ticket') {
      s.tickets++;
      msg = `<div class="gacha-good">🎫 캐릭터 뽑기 티켓 획득!</div>`;
    } else if (got === 'relic') {
      // S등급 유물은 랜덤 상자 풀에서 제외 — 지정 캐릭터 하드코어 클리어로만 획득 가능
      // 티어 가중치(D>C>B>A)로 먼저 티어를 뽑고, 그 안에서 미보유 유물을 균등 선택. 다 털린 티어는 후보에서 빼고 재정규화.
      const tierWeights = RELIC_GACHA_TIER_W.filter(([t]) => RELICS.some(x => x.tier === t && !s.relics.includes(x.id)));
      if (tierWeights.length) {
        const total = tierWeights.reduce((a, [, w]) => a + w, 0);
        let tr = Math.random() * total, tier = tierWeights[tierWeights.length - 1][0];
        for (const [t, w] of tierWeights) { tr -= w; if (tr < 0) { tier = t; break; } }
        const pool = RELICS.filter(x => x.tier === tier && !s.relics.includes(x.id));
        const rl = pool[(Math.random() * pool.length) | 0];
        s.relics.push(rl.id);
        msg = `<div class="gacha-good relic-new">
          <div class="relic-new-icon">${rl.icon || '♾️'}</div>
          <div class="relic-new-tag">✨ NEW RELIC</div>
          <b>${rl.name}</b><br><small>${rl.desc}</small>
        </div>`;
      } else {
        s.tickets++;
        msg = `<div class="gacha-good">📜 유물도감 완성! 대신 캐릭터 뽑기 티켓 1장을 받았다.</div>`;
      }
    } else if (got === 'consumable') {
      const cd = CONSUMABLES[(Math.random() * CONSUMABLES.length) | 0];
      s.consumables[cd.id] = (s.consumables[cd.id] || 0) + 1;
      msg = `<div class="gacha-normal">🧪 ${cd.name} 획득<br><small>${cd.desc}</small></div>`;
    } else {
      const g = 10 + ((Math.random() * 50) | 0);
      s.gold += g;
      msg = `<div class="gacha-normal">🪙 골드 ${g}G</div>`;
    }
    saveGame(s);
    this.render();
    document.getElementById('gacha-result').innerHTML = msg;
  },

  useTicket() {
    const s = this.save;
    if (s.tickets <= 0) return;
    s.tickets--;
    // 티어 가중 롤
    const total = TICKET_TIER_W.reduce((a, [, w]) => a + w, 0);
    let r = Math.random() * total, tier = 'C';
    for (const [t, w] of TICKET_TIER_W) { r -= w; if (r < 0) { tier = t; break; } }
    const pool = Object.values(CHARACTERS).filter(c => c.tier === tier);
    const c = pool[(Math.random() * pool.length) | 0];
    let msg;
    if (s.owned[c.id]) {
      // 중복 → 한계 돌파 재료: 골드 환급으로 단순화
      s.gold += 120;
      msg = `<div class="gacha-normal">${c.name} [${tier}] 중복! → 한계 돌파 재료 120G 환급</div>`;
    } else {
      s.owned[c.id] = defaultCharState(c.id);
      msg = `<div class="gacha-jackpot">🎉 신규 대원: <b style="color:${TIER_COLOR[tier]}">${c.name} [${tier}]</b>!</div>`;
    }
    saveGame(s);
    this.render();
    const el = document.getElementById('gacha-result');
    if (el) el.innerHTML = msg;
  },

  renderTrain() {
    const s = this.save;
    const cid = s.selected;
    const c = CHARACTERS[cid];
    const cs = s.owned[cid];
    let html = `<div class="train-head">
      <div class="sprite" style="${this.spriteCss(c.sprite)}"></div>
      <div><b>${c.name}</b> <span style="color:${TIER_COLOR[c.tier]}">[${c.tier}]</span><br>
      <small>등급 캡: Lv.${TIER_CAP[c.capTier || c.tier]}${s.transcendTokens > 0 ? ` · 👑 초월권 ${s.transcendTokens}개` : ''}</small></div>
    </div>`;
    if (c.untrainable) {
      return html + `<div class="hint">이 캐릭터는 강화할 수 없다. 전 스탯 1 고정 — 오직 실력으로 증명하라.</div>`;
    }
    html += '<div class="train-list">';
    for (const k of trainableStatKeys(c)) {
      const st = cs.stats[k];
      const cost = trainCost(st.level);
      const maxed = st.level >= st.cap;
      const canT = k !== 'speed' && !st.transcended && s.transcendTokens > 0 && TIER_CAP[c.capTier || c.tier] < TIER_CAP.S;
      html += `<div class="train-row">
        <span class="tn">${STAT_NAMES[k]}</span>
        <span class="tl">Lv.${st.level}/${st.cap}${st.transcended ? '👑' : ''}</span>
        <button class="train-btn" data-train="${cid}|${k}" ${maxed || s.gold < cost ? 'disabled' : ''}>
          ${maxed ? 'MAX' : cost + 'G'}</button>
        ${maxed && canT ? `<button class="transcend-btn" data-transcend="${cid}|${k}">👑초월</button>` : ''}
      </div>`;
    }
    html += '</div><div class="hint">👟 신속은 근접 캐릭터 전용 훈련 — 레벨당 이동속도 +2%, 최대 Lv.4</div><div class="hint">👑 초월: 캡이 찬 스탯의 한계를 S급(50)까지 확장 (초월권 1개 소모)</div>';
    return html;
  },

  train(cid, stat) {
    const s = this.save;
    const st = s.owned[cid].stats[stat];
    const cost = trainCost(st.level);
    if (st.level >= st.cap || s.gold < cost) return;
    s.gold -= cost; st.level++;
    saveGame(s); this.render();
  },

  transcend(cid, stat) {
    const s = this.save;
    const st = s.owned[cid].stats[stat];
    if (s.transcendTokens <= 0 || st.transcended) return;
    s.transcendTokens--;
    st.transcended = true;
    st.cap = TIER_CAP.S;
    saveGame(s); this.render();
  },

  getUploadableRecords() {
    const r = this.save.records || {};
    const records = {
      bestEndless: Number.isInteger(r.bestEndless) ? r.bestEndless : 0,
      bestTimeSec: Number.isFinite(r.bestTimeSec) ? r.bestTimeSec : 0,
      seasonBestTimeSec: r.seasonBestTimeSeasonId === currentLocalSeasonId() && Number.isFinite(r.seasonBestTimeSec) ? r.seasonBestTimeSec : 0,
      seasonBestTimeSeasonId: typeof r.seasonBestTimeSeasonId === 'string' ? r.seasonBestTimeSeasonId : '',
      hardcoreBestTimeSec: Number.isFinite(r.hardcoreBestTimeSec) ? r.hardcoreBestTimeSec : 0,
      hardcoreClears: Number.isInteger(r.hardcoreClears) ? r.hardcoreClears : 0,
      weakestClear: !!r.weakestClear,
      weakestClearTimeSec: Number.isFinite(r.weakestClearTimeSec) ? r.weakestClearTimeSec : 0,
    };
    const boards = [];
    if (records.bestTimeSec > 0) boards.push('floor10_time');
    if (records.bestEndless > 0) boards.push('endless_floor');
    if (records.hardcoreBestTimeSec > 0) boards.push('hardcore_floor10_time');
    if (records.hardcoreClears > 0) boards.push('hardcore_clears');
    if (records.weakestClear && records.weakestClearTimeSec > 0) boards.push('weakest_floor10_time');
    return { records, boards };
  },

  getRecordViews() {
    const views = [{ id: 'local', label: '📒 내 기록' }];
    if (!window.TossBridge?.isToss?.()) {
      const uploadableCount = this.getUploadableRecords().boards.length;
      views.push({ id: 'upload', label: '☁️ 업로드', badge: uploadableCount > 0 ? String(uploadableCount) : '' });
      views.push({ id: 'leaderboard', label: '🏅 통산 랭킹' });
    }
    return views;
  },

  renderRecordHero() {
    const r = this.save.records || {};
    const uploadable = this.getUploadableRecords().boards.length;
    return `<div class="record-hero">
      <div class="record-hero-copy">
        <div class="record-eyebrow">SHADOW ARCHIVE</div>
        <div class="record-hero-title">기록 보관소</div>
        <div class="record-hero-desc">로컬 최고기록, 업로드 대기중인 업적, 기록별 통산 랭킹을 탭별로 분리해 한눈에 보이게 정리했어요.</div>
      </div>
      <div class="record-hero-metrics">
        <div class="metric-chip">
          <span class="metric-label">최고 층</span>
          <b>${r.bestFloor || 0}F</b>
        </div>
        <div class="metric-chip">
          <span class="metric-label">업로드 대기</span>
          <b>${uploadable}개</b>
        </div>
        <div class="metric-chip">
          <span class="metric-label">무한 최고</span>
          <b>${r.bestEndless > 0 ? r.bestEndless + 'F' : '—'}</b>
        </div>
      </div>
    </div>`;
  },

  renderRecordUpload() {
    if (window.TossBridge?.isToss?.()) return '';
    const loggedIn = window.Auth?.isLoggedIn?.();
    const { boards } = this.getUploadableRecords();
    const statusText = this.uploadState.error || this.uploadState.message;
    const statusClass = this.uploadState.error ? 'auth-error' : 'hint';

    let actionHtml = '';
    if (!loggedIn) {
      actionHtml = `<div class="hint-card">
        <b>로그인 필요</b>
        <div class="hint">로그인하면 이 기기의 기존 최고기록을 글로벌 리더보드에 한 번에 올릴 수 있어요.</div>
      </div>`;
    } else if (!boards.length) {
      actionHtml = `<div class="hint-card">
        <b>업로드 가능 기록 없음</b>
        <div class="hint">10층 클리어, 무한모드 최고층, 하드코어 클리어 같은 기록을 달성하면 여기서 바로 올릴 수 있어요.</div>
      </div>`;
    } else {
      const labels = boards.map((boardId) => {
        const board = LEADERBOARD_BOARDS.find((item) => item.id === boardId);
        return board ? board.label : boardId;
      });
      actionHtml = `<div class="upload-card upload-card--ready">
        <div>
          <div class="upload-title">업로드 준비 완료</div>
          <div class="hint">이 기기의 로컬 최고기록 ${boards.length}개 보드를 서버에 반영합니다.</div>
        </div>
        <button class="consum upload-btn" id="btn-upload-records">${this.uploadState.busy ? '업로드 중…' : '☁️ 기록 올리기'}</button>
      </div>
      <div class="record-chip-row">${labels.map((label) => `<span class="record-chip">${label}</span>`).join('')}</div>`;
    }

    return `<div class="section-card section-card--upload">
      <div class="rec-section-title">☁️ 기록 업로드</div>
      <div class="hint" style="margin-bottom:10px">보안 강화를 위해 로컬 최고기록 일괄 업로드는 종료되었습니다. 신규 런 기록만 검증 후 반영됩니다.</div>
      ${actionHtml}
      ${statusText ? `<div class="${statusClass}" style="margin-top:10px">${statusText}</div>` : ''}
    </div>`;
  },

  async uploadLocalRecords() {
    if (this.uploadState.busy || !window.Auth?.submitLeaderboardBackfill) return;
    const { records, boards } = this.getUploadableRecords();
    if (!boards.length) {
      this.uploadState = { busy: false, error: '', message: '일괄 업로드 기능은 종료되었습니다.' };
      this.render();
      return;
    }

    this.uploadState = { busy: true, error: '', message: '' };
    this.render();

    const data = await window.Auth.submitLeaderboardBackfill(records);
    if (!data?.ok) {
      this.uploadState = { busy: false, error: data?.message || '기록 업로드 실패', message: '' };
      this.render();
      return;
    }

    this.uploadState = { busy: false, error: '', message: data.message || '기록 업로드 완료' };
    for (const boardId of data.uploadedBoards || boards) {
      delete this.leaderboard[boardId];
      delete this.leaderboardMe[boardId];
    }
    this.render();
  },

  renderSeasonUploadCard() {
    const { records } = this.getUploadableRecords();
    const bestTime = Number(records.seasonBestTimeSec || 0);
    const careerBestTime = Number(records.bestTimeSec || 0);
    const statusText = this.seasonUploadState.error || this.seasonUploadState.message;
    const statusClass = this.seasonUploadState.error ? 'auth-note auth-error' : 'auth-note';
    if (!window.Auth?.isLoggedIn?.()) return '';
    if (!bestTime) {
      const staleHint = careerBestTime > 0
        ? '기존 10층 기록은 이전 시즌 기록이라 현재 시즌 랭킹에는 올릴 수 없어요. 이번 시즌에 다시 클리어하면 업로드됩니다.'
        : '10층 클리어 기록이 생기면 이 시즌에 직접 올릴 수 있어요.';
      return `<div class="upload-card">
        <div>
          <div class="upload-title">시즌 업로드 대기</div>
          <div class="hint">${staleHint}</div>
        </div>
      </div>`;
    }
    return `<div class="upload-card upload-card--ready" style="margin-top:12px">
      <div>
        <div class="upload-title">시즌 업로드 준비 완료</div>
        <div class="hint">로컬 10층 최단기록 <b>${this.fmtSeasonTime(bestTime)}</b>을 현재 시즌 랭킹에 올립니다.</div>
      </div>
      <button class="consum upload-btn" id="btn-season-upload">${this.seasonUploadState.busy ? '업로드 중…' : '☁️ 시즌 기록 올리기'}</button>
      ${statusText ? `<div class="${statusClass}" style="margin-top:10px; width:100%">${statusText}</div>` : ''}
    </div>`;
  },

  async uploadSeasonRecord() {
    if (this.seasonUploadState.busy || !window.Auth?.submitSeasonRecord) return;
    const { records } = this.getUploadableRecords();
    if (!records.seasonBestTimeSec) {
      this.seasonUploadState = { busy: false, error: '', message: '현재 시즌에 올릴 수 있는 10층 클리어 기록이 없어요.' };
      this.render();
      return;
    }

    this.seasonUploadState = { busy: true, error: '', message: '' };
    this.render();

    const data = await window.Auth.submitSeasonRecord(records);
    if (!data?.ok) {
      this.seasonUploadState = { busy: false, error: data?.message || '시즌 기록 업로드 실패', message: '' };
      this.render();
      return;
    }

    this.seasonUploadState = { busy: false, error: '', message: data.message || '시즌 기록 업로드 완료' };
    this.seasonState = null;
    this.render();
  },

  renderRecord() {
    const r = this.save.records || {};
    const fmtTime = sec => sec > 0 ? Math.floor(sec / 60) + '분 ' + Math.floor(sec % 60) + '초' : '—';
    const views = this.getRecordViews();
    if (!views.some((view) => view.id === this.recordView)) this.recordView = views[0].id;

    let body = '';
    if (this.recordView === 'local') {
      body = `<div class="section-card section-card--stats">
        <div class="rec-section-title">📒 로컬 기록</div>
        <div class="stat-grid">
          <div class="stat-card"><span>총 출격</span><b>${r.runs}</b><small>누적 플레이 횟수</small></div>
          <div class="stat-card"><span>최고 도달 층</span><b>${r.bestFloor}F</b><small>일반 모드 포함</small></div>
          <div class="stat-card"><span>무한 최고</span><b>${r.bestEndless > 0 ? r.bestEndless + 'F' : '—'}</b><small>엔드리스 최고 기록</small></div>
          <div class="stat-card"><span>하드코어 최고층</span><b>${r.hardcoreBestFloor > 0 ? r.hardcoreBestFloor + 'F' : '—'}</b><small>위험한 도전의 끝</small></div>
          <div class="stat-card"><span>10층 최단</span><b>${fmtTime(r.bestTimeSec)}</b><small>정규 클리어 타임</small></div>
          <div class="stat-card"><span>하드코어 최단</span><b>${fmtTime(r.hardcoreBestTimeSec)}</b><small>하드코어 클리어 타임</small></div>
          <div class="stat-card"><span>하드코어 클리어</span><b>${r.hardcoreClears}</b><small>누적 클리어 횟수</small></div>
          <div class="stat-card"><span>가장 약한 자</span><b>${r.weakestClear ? fmtTime(r.weakestClearTimeSec) : '미달성'}</b><small>${r.weakestClear ? '특수 업적 달성' : '아직 미달성'}</small></div>
        </div>
        <div class="record-footer-row">
          <div class="hint">기록은 기본적으로 이 기기에 저장됩니다.</div>
          <button class="consum danger-btn" id="btn-reset">🗑️ 데이터 초기화</button>
        </div>
      </div>`;
    } else if (this.recordView === 'upload') {
      body = this.renderRecordUpload();
    } else {
      body = this.renderCareerLeaderboard();
    }

    return `<div class="record-shell">
      ${this.renderRecordHero()}
      <div class="record-subtabs">${views.map((view) => `<button class="record-subtab ${this.recordView === view.id ? 'on' : ''}" data-record-view="${view.id}">${view.label}${view.badge ? `<span class="subtab-badge">${view.badge}</span>` : ''}</button>`).join('')}</div>
      <div class="record-stack">${body}</div>
    </div>`;
  },

  fmtSeasonTime(v) {
    return v == null ? '—' : Math.floor(v / 60) + '분 ' + Math.floor(v % 60) + '초';
  },

  fmtSeasonRemaining(endsAt) {
    const ms = Number(endsAt) - Date.now();
    if (!Number.isFinite(ms) || ms <= 0) return '곧 종료';
    const totalHours = Math.floor(ms / 3600000);
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;
    const minutes = Math.floor((ms % 3600000) / 60000);
    if (days > 0) return `${days}일 ${hours}시간 남음`;
    if (totalHours > 0) return `${hours}시간 ${minutes}분 남음`;
    return `${Math.max(1, Math.floor(ms / 60000))}분 남음`;
  },

  fmtBoardValue(format, v) {
    if (v == null) return '—';
    if (format === 'time') return this.fmtSeasonTime(v);
    if (format === 'floor') return `${v}F`;
    return `${v}회`;
  },

  // 통산 랭킹 — 기록탭 보드별 스위처 (시즌과 무관한 계정 통산 최고기록)
  renderCareerLeaderboard() {
    if (window.TossBridge?.isToss?.()) {
      return `<div class="section-card"><div class="rec-section-title">🏅 통산 랭킹</div><div class="hint">앱인토스 모드에서는 랭킹을 숨겨요.</div></div>`;
    }
    if (!window.Auth?.isLoggedIn?.()) {
      return `<div class="section-card">
        <div class="rec-section-title">🏅 통산 랭킹</div>
        <div class="hint-card">
          <b>웹 로그인 후 개방</b>
          <div class="hint">웹에서 계정으로 로그인하면 기록별 통산 랭킹과 내 순위를 확인할 수 있어요.</div>
        </div>
      </div>`;
    }

    const board = LEADERBOARD_BOARDS.find((item) => item.id === this.lbBoard) || LEADERBOARD_BOARDS[0];
    if (!this.leaderboard[board.id]) this.loadLeaderboard(board.id);
    if (!this.leaderboardMe[board.id]) this.loadMyRank(board.id);

    const switcher = `<div class="board-switcher" style="margin-top:12px">${LEADERBOARD_BOARDS.map((item) =>
      `<button class="record-chip ${item.id === board.id ? 'on' : ''}" data-lb-board="${item.id}">${item.label}</button>`).join('')}</div>`;

    const lb = this.leaderboard[board.id];
    let listHtml = '';
    if (!lb || lb.loading) {
      listHtml = `<div class="hint" style="margin-top:12px">불러오는 중…</div>`;
    } else if (lb.error) {
      listHtml = `<div class="hint" style="margin-top:12px">불러오기 실패</div>`;
    } else if (!lb.entries.length) {
      listHtml = `<div class="hint-card" style="margin-top:12px"><b>아직 등록된 기록이 없어요.</b><div class="hint">첫 기록의 주인공이 되어보세요.</div></div>`;
    } else {
      listHtml = `<div class="leaderboard-list">${lb.entries.slice(0, 10).map((e, i) => {
        const tierClass = i === 0 ? 'top1' : i === 1 ? 'top2' : i === 2 ? 'top3' : '';
        return `<div class="leaderboard-row ${tierClass}">
          <div class="rank-pill">#${i + 1}</div>
          <div class="leaderboard-copy"><div class="leaderboard-name">${e.username}</div><div class="hint">${board.label}</div></div>
          <b>${this.fmtBoardValue(board.format, e.value)}</b>
        </div>`;
      }).join('')}</div>`;
    }

    const mine = this.leaderboardMe[board.id];
    let mineHtml = '';
    if (mine && !mine.loading && !mine.error && mine.value != null) {
      mineHtml = `<div class="my-rank-banner">내 통산 기록 <b>${this.fmtBoardValue(board.format, mine.value)}</b>${mine.rank ? ` · ${mine.rank}위` : ' · 순위권 밖'}</div>`;
    } else if (mine && !mine.loading) {
      mineHtml = `<div class="my-rank-banner">이 보드에 등록된 내 기록이 없어요 — 기록 달성 후 자동/업로드로 등록돼요.</div>`;
    }

    return `<div class="section-card section-card--leaderboard">
      <div class="rec-section-title">🏅 통산 랭킹 — ${board.label}</div>
      <div class="hint">시즌과 무관하게 계정 통산 최고기록으로 집계돼요. 이번 주 경쟁은 👑 시즌랭킹 탭에서 확인하세요.</div>
      ${switcher}
      ${listHtml}
      ${mineHtml}
    </div>`;
  },

  currentSeasonMeta() {
    return currentLocalSeasonMeta();

  },

  renderSeasonHeader(state = {}) {
    const meta = this.currentSeasonMeta();
    const seasonId = state.seasonId || meta.seasonId;
    const seasonNumber = Number(String(seasonId).replace(/^S/, '')) || meta.seasonNumber;
    const endsAt = state.endsAt || meta.endsAt;
    return `<div class="season-banner">
      <b>현재 시즌 ${seasonNumber}</b>
      <span>${seasonId} · ⏳ ${this.fmtSeasonRemaining(endsAt)}</span>
    </div>`;
  },

  currentHallSeasonNumber(state = {}) {
    const meta = this.currentSeasonMeta();
    const seasonId = state.seasonId || meta.seasonId;
    const seasonNumber = Number(String(seasonId).replace(/^S/, '')) || meta.seasonNumber;
    return Math.max(0, seasonNumber - 1);
  },

  escapeHtml(v) {
    return String(v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  },

  renderSeasonRanking() {
    if (window.TossBridge?.isToss?.()) {
      return `<div class="section-card"><div class="rec-section-title">🏆 시즌 랭킹</div><div class="hint">앱인토스 모드에서는 시즌 랭킹을 숨겨요.</div></div>`;
    }

    const state = this.seasonState;
    const header = this.renderSeasonHeader(state || {});
    const hallSeasonNumber = this.currentHallSeasonNumber(state || {});
    const intro = `<div class="hint">이번 주 10층 클리어 시간만 시즌 순위에 반영돼요. 시즌 기록만 매주 초기화되고 계정·성장·통산 기록은 유지됩니다.</div>`;
    const upload = this.renderSeasonUploadCard();

    if (!window.Auth?.isLoggedIn?.()) {
      return `<div class="section-card section-card--leaderboard">
        <div class="rec-section-title">🏆 주간 시즌 랭킹 — ⏱️ 10층 최단 클리어</div>
        ${header}
        ${intro}
        <div class="hint-card" style="margin-top:12px">
          <b>웹 로그인 후 랭킹 개방</b>
          <div class="hint">로그인하면 내 시즌 순위와 기록 업로드를 사용할 수 있어요.</div>
        </div>
        <div class="hint-card" style="margin-top:12px">
          <b>명예의 전당 시즌 ${hallSeasonNumber}</b>
          <div class="hint">아직 헌액자 0명입니다. 시즌 1 종료 후 첫 우승자가 여기 새겨집니다.</div>
        </div>
      </div>`;
    }

    if (!state) {
      this.loadSeasonRanking();
      return `<div class="section-card section-card--leaderboard">
        <div class="rec-section-title">🏆 주간 시즌 랭킹 — ⏱️ 10층 최단 클리어</div>
        ${header}
        ${intro}
        ${upload}
        <div class="hint-card" style="margin-top:12px"><b>랭킹 불러오는 중…</b><div class="hint">시즌 번호는 먼저 표시하고, 랭킹만 받아오는 중이에요.</div></div>
      </div>`;
    }
    if (state.loading) {
      return `<div class="section-card section-card--leaderboard">
        <div class="rec-section-title">🏆 주간 시즌 랭킹 — ⏱️ 10층 최단 클리어</div>
        ${header}
        ${intro}
        ${upload}
        <div class="hint-card" style="margin-top:12px"><b>랭킹 불러오는 중…</b><div class="hint">오래 걸리면 자동으로 재시도 안내로 전환돼요.</div></div>
      </div>`;
    }
    if (state.error) {
      return `<div class="section-card section-card--leaderboard">
        <div class="rec-section-title">🏆 주간 시즌 랭킹 — ⏱️ 10층 최단 클리어</div>
        ${header}
        ${intro}
        ${upload}
        <div class="hint-card" style="margin-top:12px"><b>랭킹 서버 연결 지연</b><div class="hint">시즌 정보는 정상 표시 중이에요. 잠시 후 다시 불러오면 됩니다.</div></div>
        <button class="choice" id="btn-season-retry">다시 불러오기</button>
      </div>`;
    }

    let html = `<div class="section-card section-card--leaderboard">
      <div class="rec-section-title">🏆 주간 시즌 랭킹 — ⏱️ 10층 최단 클리어</div>
      ${this.renderSeasonHeader(state)}
      ${intro}
      ${upload}`;

    if (!state.entries.length) {
      html += `<div class="hint-card" style="margin-top:12px"><b>아직 이번 시즌 기록이 없어요.</b><div class="hint">이번 주 첫 10층 클리어로 1등 자리를 차지해보세요.</div></div>`;
    } else {
      html += `<div class="leaderboard-list">${state.entries.slice(0, 10).map((e, i) => {
        const tierClass = i === 0 ? 'top1' : i === 1 ? 'top2' : i === 2 ? 'top3' : '';
        // 시즌 랭킹은 닉네임 우선 표시(없으면 아이디). 닉네임이 있으면 시즌 랭킹에서는 아이디를 숨긴다.
        const displayName = this.escapeHtml(e.nickname || e.username);
        const subHint = `시즌 ${Number(String(state.seasonId).replace(/^S/, '')) || state.seasonId}`;
        return `<div class="leaderboard-row ${tierClass}">
          <div class="rank-pill">#${i + 1}</div>
          <div class="leaderboard-copy"><div class="leaderboard-name">${displayName}</div><div class="hint">${subHint}</div></div>
          <b>${this.fmtSeasonTime(e.value)}</b>
        </div>`;
      }).join('')}</div>`;
    }

    const mine = state.me;
    if (mine && mine.value != null) {
      html += `<div class="my-rank-banner">내 시즌 기록 <b>${this.fmtSeasonTime(mine.value)}</b>${mine.rank ? ` · ${mine.rank}위` : ' · 순위권 밖'}</div>`;
    } else {
      html += `<div class="my-rank-banner">이번 시즌 기록 없음 — 기록 탭의 업로드에서 등록할 수 있어요.</div>`;
    }
    html += '</div>';

    html += `<div class="section-card">
      <div class="rec-section-title">👑 명예의 전당 — 시즌 ${hallSeasonNumber}</div>
      <div class="hint">완료된 시즌 우승자만 누적돼요. 현재 주간 랭킹은 시즌 1부터 시작하고, 명예의 전당은 시즌 0에서 비어 있게 시작합니다.</div>`;
    const hall = state.hall || [];
    if (!hall.length) {
      html += `<div class="hint-card" style="margin-top:12px"><b>명예의 전당 시즌 ${hallSeasonNumber}</b><div class="hint">헌액자 0명 — 시즌 1 종료 전까지는 시즌 0 상태입니다.</div></div>`;
    } else {
      html += `<div class="leaderboard-list">${hall.slice(0, 10).map((e, i) => {
        const tierClass = i === 0 ? 'top1' : i === 1 ? 'top2' : i === 2 ? 'top3' : '';
        return `<div class="leaderboard-row ${tierClass}">
          <div class="rank-pill">#${i + 1}</div>
          <div class="leaderboard-copy"><div class="leaderboard-name">${this.escapeHtml(e.username)}</div><div class="hint">최근 우승 ${this.escapeHtml(e.lastSeasonId || '—')}</div></div>
          <b>우승 ${e.wins}회</b>
        </div>`;
      }).join('')}</div>`;
    }
    html += `<div class="hint" style="margin-top:12px">🎖️ 장기 목표: 연간 최다 우승자는 차기 시즌에 전용 캐릭터로 게임에 헌액될 예정이에요.</div>
    </div>
    <div class="hint">♾️ 무한 · ☠️ 하드코어 · 💀 가장 약한 자 기록은 기록 탭의 통산 랭킹과 추후 시즌 베네핏으로 계속 활용됩니다.</div>`;
    return html;
  },

  async loadSeasonRanking() {
    const meta = this.currentSeasonMeta();
    this.seasonState = { loading: true, seasonId: meta.seasonId, endsAt: meta.endsAt };
    try {
      const timeout = new Promise(resolve => setTimeout(() => resolve(null), 5000));
      const data = await Promise.race([window.Auth.fetchSeasonRanking(10), timeout]);
      this.seasonState = data
        ? { loading: false, seasonId: data.seasonId || meta.seasonId, endsAt: data.endsAt || meta.endsAt, entries: data.entries || [], me: data.me || null, myNickname: data.myNickname || null, hall: data.hall || [] }
        : { loading: false, error: true, seasonId: meta.seasonId, endsAt: meta.endsAt };
    } catch {
      this.seasonState = { loading: false, error: true, seasonId: meta.seasonId, endsAt: meta.endsAt };
    }
    if (this.el && this.tab === 'season') this.render();
  },

  async loadLeaderboard(boardId) {
    this.leaderboard[boardId] = { loading: true, entries: [] };
    const data = await window.Auth.fetchLeaderboard(boardId, 10);
    this.leaderboard[boardId] = data
      ? { loading: false, entries: data.entries || [] }
      : { loading: false, entries: [], error: true };
    if (this.el && this.tab === 'record') this.render();
  },

  async loadMyRank(boardId) {
    this.leaderboardMe[boardId] = { loading: true };
    const data = await window.Auth.fetchMyRank(boardId);
    this.leaderboardMe[boardId] = data
      ? { loading: false, value: data.value, rank: data.rank }
      : { loading: false, error: true };
    if (this.el && this.tab === 'record') this.render();
  }
};

window.Lobby = Lobby;
