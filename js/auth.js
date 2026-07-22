const Auth = (() => {
  const SESSION_KEY = 'underdark_buddies_auth_v1';
  const state = {
    session: null,
    busy: false,
    message: '게스트 플레이 중',
    error: '',
    lastSyncAt: null,
  };
  let syncTimer = null;
  let syncInFlight = false;
  let syncPromise = null;
  let queuedSave = null;

  // 앱인토스 .ait 번들은 오프라인으로 배포되어 /api/* 라우트가 없다 — 클라우드 계정
  // 저장은 웹(Vercel) 배포 전용으로 두고, 앱인토스 안에서는 로컬/네이티브 저장만 쓴다.
  function isToss() {
    return !!window.TossBridge?.isToss?.();
  }

  function getSession() {
    if (state.session) return state.session;
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      state.session = raw ? JSON.parse(raw) : null;
    } catch {
      state.session = null;
    }
    return state.session;
  }

  function setSession(session) {
    state.session = session;
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  function clearSession() {
    state.session = null;
    localStorage.removeItem(SESSION_KEY);
  }

  function currentSave() {
    return typeof window.getCurrentSave === 'function' ? window.getCurrentSave() : null;
  }

  function replaceSave(nextSave) {
    if (typeof window.setCurrentSave === 'function') window.setCurrentSave(nextSave);
  }

  function hasActiveRun() {
    return typeof window.getCurrentRun === 'function' && !!window.getCurrentRun();
  }

  function syncLabel() {
    if (!getSession()) return '게스트 저장';
    if (state.busy) return '동기화 중…';
    if (state.error) return state.error;
    if (state.lastSyncAt) return `클라우드 저장됨 · ${state.lastSyncAt}`;
    return state.message || '클라우드 연결됨';
  }

  async function api(path, options = {}) {
    const session = getSession();
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (session?.token) headers.Authorization = `Bearer ${session.token}`;
    const res = await fetch(path, { ...options, headers });
    let data = {};
    try { data = await res.json(); } catch {}
    if (!res.ok || data.ok === false) {
      throw new Error(data.message || data.error || '요청 실패');
    }
    return data;
  }

  async function init() {
    if (isToss()) return;
    const session = getSession();
    if (!session?.token) return;
    try {
      state.busy = true;
      await api('/api/auth/me', { method: 'GET' });
      state.message = `계정 ${session.username}`;
      state.error = '';
    } catch {
      clearSession();
      state.message = '세션 만료 — 다시 로그인 필요';
      state.error = '';
    } finally {
      state.busy = false;
    }
  }

  async function pullOrSeed(localSave) {
    if (isToss() || !getSession()?.token) return localSave;
    state.busy = true;
    state.error = '';
    try {
      const remote = await api('/api/save', { method: 'GET' });
      if (remote.save) {
        replaceSave(remote.save);
        state.message = '클라우드 불러옴';
        state.lastSyncAt = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
        return remote.save;
      }
      await pushNow(localSave);
      state.message = '현재 진행도를 클라우드에 저장함';
      return localSave;
    } catch (err) {
      state.error = err.message;
      return localSave;
    } finally {
      state.busy = false;
      if (window.Lobby?.el && !hasActiveRun()) window.Lobby.render();
    }
  }

  async function pushNow(saveObj) {
    if (!getSession()?.token || !saveObj) return;
    await api('/api/save', { method: 'PUT', body: JSON.stringify({ save: saveObj }) });
    state.error = '';
    state.lastSyncAt = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    state.message = '클라우드 저장 완료';
    window.VersionWatch?.check?.();
  }

  async function flushQueuedSave() {
    if (syncInFlight) return;
    const next = queuedSave;
    queuedSave = null;
    if (!next || !getSession()?.token) return;
    syncInFlight = true;
    state.busy = true;
    try {
      syncPromise = pushNow(next);
      await syncPromise;
    } catch (err) {
      state.error = err.message;
      queuedSave = next;
    } finally {
      syncPromise = null;
      syncInFlight = false;
      state.busy = false;
      if (queuedSave) {
        clearTimeout(syncTimer);
        syncTimer = setTimeout(flushQueuedSave, 1200);
      }
      if (window.Lobby?.el && !hasActiveRun()) window.Lobby.render();
    }
  }

  async function flushNow() {
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    if (syncPromise) {
      try {
        await syncPromise;
      } catch {}
    }
    while (queuedSave && getSession()?.token) {
      const next = queuedSave;
      queuedSave = null;
      syncInFlight = true;
      syncPromise = pushNow(next);
      try {
        await syncPromise;
      } finally {
        syncPromise = null;
        syncInFlight = false;
      }
    }
  }

  function requestSync(saveObj) {
    if (isToss() || !getSession()?.token) return;
    queuedSave = JSON.parse(JSON.stringify(saveObj));
    clearTimeout(syncTimer);
    syncTimer = setTimeout(flushQueuedSave, 900);
  }

  function isLoggedIn() {
    return !isToss() && !!getSession()?.token;
  }

  async function primeLeaderboardRun(run) {
    if (!isLoggedIn() || !run) return null;
    try {
      const data = await api('/api/leaderboard/run', {
        method: 'POST',
        body: JSON.stringify({ action: 'start', charId: run.charId, endless: !!run.endless, hardcore: !!run.hardcore, startFloor: run.startFloor || 1 }),
      });
      run.leaderboardRunToken = data.runToken || '';
      run.leaderboardRunIssuedAt = data.issuedAt || 0;
      return data;
    } catch {
      run.leaderboardRunToken = '';
      return null;
    }
  }


  async function advanceLeaderboardCheckpoint(run, floor) {
    if (!isLoggedIn() || !run?.leaderboardRunToken || !Number.isFinite(floor) || floor <= 1) return null;
    const payload = { action: 'checkpoint', runToken: run.leaderboardRunToken, floor };
    try {
      return await api('/api/leaderboard/run', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    } catch {
      try {
        return await api('/api/leaderboard/run', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      } catch {
        return null;
      }
    }
  }

  // 리더보드 기록 제출 — 서버가 발급한 런 검증 토큰이 함께 있을 때만 반영된다.
  async function submitLeaderboardRun(payload) {
    if (!isLoggedIn()) return null;
    try {
      return await api('/api/leaderboard/run', { method: 'POST', body: JSON.stringify({ ...payload, action: 'submit' }) });
    } catch {
      return null;
    }
  }

  async function fetchLeaderboard(board, limit = 10) {
    if (!isLoggedIn()) return null;
    try {
      return await api(`/api/leaderboard/list?board=${encodeURIComponent(board)}&limit=${limit}`, { method: 'GET' });
    } catch {
      return null;
    }
  }

  async function fetchMyRank(board) {
    if (!isLoggedIn()) return null;
    try {
      return await api(`/api/leaderboard/me?board=${encodeURIComponent(board)}`, { method: 'GET' });
    } catch {
      return null;
    }
  }

  // 주간 시즌 랭킹 + 내 순위 + 명예의 전당을 한 번에 가져온다
  async function fetchSeasonRanking(limit = 10) {
    if (!isLoggedIn()) return null;
    try {
      return await api(`/api/leaderboard/season?limit=${limit}`, { method: 'GET' });
    } catch {
      return null;
    }
  }

  async function submitLeaderboardBackfill(records) {
    if (!isLoggedIn()) return null;
    try {
      return await api('/api/leaderboard/backfill', { method: 'POST', body: JSON.stringify({ records }) });
    } catch {
      return null;
    }
  }

  async function submitSeasonRecord(records) {
    if (!isLoggedIn()) return null;
    try {
      return await api('/api/leaderboard/season-submit', { method: 'POST', body: JSON.stringify({ records }) });
    } catch (err) {
      return { ok: false, message: err.message };
    }
  }

  // 시즌 표시용 닉네임 설정/해제 — 빈 문자열이면 해제되어 아이디로 표시된다.
  // 실패 메시지는 UI에 보여줘야 하므로 에러를 삼키지 않고 { ok:false, message }로 돌려준다.
  async function setSeasonNickname(nickname) {
    if (!isLoggedIn()) return null;
    try {
      return await api('/api/leaderboard/nickname', { method: 'POST', body: JSON.stringify({ nickname }) });
    } catch (err) {
      return { ok: false, message: err.message };
    }
  }

  async function getSeasonNickname() {
    if (!isLoggedIn()) return null;
    try {
      return await api('/api/leaderboard/nickname', { method: 'GET' });
    } catch (err) {
      return { ok: false, message: err.message };
    }
  }

  const NICKNAME_RE = /^[가-힣a-zA-Z0-9_-]{1,12}$/;

  function escapeHtml(v) {
    return String(v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  // 닉네임 설정 모달 — /api/leaderboard/nickname만 쓰므로 시즌 랭킹 서버가 느리거나
  // 죽어 있어도 닉네임 설정은 항상 동작한다.
  function openNicknameModal() {
    if (!isLoggedIn()) return;
    const ov = document.getElementById('overlay');
    if (!ov) return;
    let current = null;
    let busy = false;

    const close = () => { ov.innerHTML = ''; ov.style.display = 'none'; };

    const draw = (status = '', isError = false) => {
      ov.innerHTML = `<div class="panel">
        <h3>🏷️ 닉네임 설정</h3>
        <div class="hint">이번 시즌 랭킹에서만 쓰이는 표시 이름이에요. 시즌이 바뀌면 초기화되고, 명예의 전당에는 아이디가 새겨집니다.</div>
        <div class="auth-note">${current ? `현재 <b>${escapeHtml(current)}</b>(으)로 표시 중` : '지금은 아이디로 표시 중'}</div>
        <input id="nick-modal-input" class="auth-input" maxlength="12" placeholder="한글/영문/숫자/_/- 1~12자" value="${escapeHtml(current || '')}" ${busy ? 'disabled' : ''} />
        ${status ? `<div class="auth-note ${isError ? 'auth-error' : ''}">${escapeHtml(status)}</div>` : ''}
        <button class="choice" id="nick-modal-save" ${busy ? 'disabled' : ''}>${busy ? '저장 중…' : '저장'}</button>
        ${current && !busy ? `<button class="choice" id="nick-modal-clear">해제 (아이디로 표시)</button>` : ''}
        <button class="choice" id="nick-modal-close">닫기</button>
      </div>`;
      ov.style.display = 'flex';

      const closeBtn = ov.querySelector('#nick-modal-close');
      if (closeBtn) closeBtn.onclick = close;
      const saveBtn = ov.querySelector('#nick-modal-save');
      if (saveBtn) saveBtn.onclick = () => submit(ov.querySelector('#nick-modal-input')?.value || '');
      const clearBtn = ov.querySelector('#nick-modal-clear');
      if (clearBtn) clearBtn.onclick = () => submit('');
      const input = ov.querySelector('#nick-modal-input');
      if (input) input.onkeydown = (e) => { if (e.key === 'Enter') submit(input.value); };
    };

    const submit = async (value) => {
      if (busy) return;
      const trimmed = String(value).trim();
      if (trimmed && !NICKNAME_RE.test(trimmed)) {
        draw('닉네임은 1~12자의 한글, 영문, 숫자, _, - 만 가능해요.', true);
        return;
      }
      busy = true;
      draw();
      const data = await setSeasonNickname(trimmed);
      busy = false;
      if (!data?.ok) {
        draw(data?.message || '닉네임 저장 실패', true);
        return;
      }
      current = data.nickname || null;
      draw(data.message || '닉네임 저장 완료');
      // 시즌 랭킹 표시 이름에 바로 반영되도록 캐시된 시즌 데이터를 무효화한다
      if (window.Lobby) {
        window.Lobby.seasonState = null;
        if (window.Lobby.el && window.Lobby.tab === 'season' && !hasActiveRun()) window.Lobby.render();
      }
    };

    draw('현재 닉네임 불러오는 중…');
    getSeasonNickname().then(data => {
      if (data?.ok) {
        current = data.nickname || null;
        draw();
      } else {
        // 조회가 실패해도 저장은 시도할 수 있게 입력은 열어 둔다
        draw('현재 닉네임을 불러오지 못했어요 — 새로 저장은 가능해요.', true);
      }
    });
  }

  async function handleAuth(kind, username, password) {
    state.busy = true;
    state.error = '';
    try {
      const data = await api(`/api/auth/${kind}`, {
        method: 'POST',
        body: JSON.stringify({ username, password, save: currentSave() }),
      });
      setSession({ username: data.username, token: data.token });
      state.message = `계정 ${data.username}`;
      await pullOrSeed(currentSave());
      if (window.Lobby?.el && !hasActiveRun()) window.Lobby.render();
    } catch (err) {
      state.error = err.message;
    } finally {
      state.busy = false;
      if (window.Lobby?.el && !hasActiveRun()) window.Lobby.render();
    }
  }

  function renderPanel() {
    if (isToss()) {
      return `
        <div class="auth-card">
          <div class="auth-title">📱 기기 저장</div>
          <div class="auth-note">이 버전은 기기에 안전하게 저장돼요. 계정 로그인은 지원하지 않아요.</div>
        </div>`;
    }
    const session = getSession();
    if (session?.token) {
      return `
        <div class="auth-card auth-card--ok">
          <div>
            <div class="auth-title">☁️ ${session.username}</div>
            <div class="auth-note">${syncLabel()}</div>
          </div>
          <div class="auth-actions">
            <button class="auth-btn auth-btn--ghost" id="auth-sync">동기화</button>
            <button class="auth-btn auth-btn--ghost" id="auth-nickname">닉네임 설정</button>
            <button class="auth-btn auth-btn--ghost" id="auth-logout">로그아웃</button>
          </div>
        </div>`;
    }
    return `
      <div class="auth-card">
        <div class="auth-title">☁️ 계정 저장</div>
        <div class="auth-note">아이디/비번 찾기 없음 · 분실 시 복구 불가</div>
        <div class="auth-form">
          <input id="auth-username" class="auth-input" maxlength="20" placeholder="아이디 (영문소문자/숫자/_/-)" />
          <input id="auth-password" class="auth-input" type="password" maxlength="72" placeholder="비밀번호" />
        </div>
        <div class="auth-actions auth-actions--stack">
          <button class="auth-btn" id="auth-login">로그인</button>
          <button class="auth-btn auth-btn--ghost" id="auth-signup">회원가입</button>
        </div>
        <div class="auth-note ${state.error ? 'auth-error' : ''}">${state.error || syncLabel()}</div>
      </div>`;
  }

  function bind(root) {
    const loginBtn = root.querySelector('#auth-login');
    const signupBtn = root.querySelector('#auth-signup');
    const syncBtn = root.querySelector('#auth-sync');
    const nicknameBtn = root.querySelector('#auth-nickname');
    const logoutBtn = root.querySelector('#auth-logout');

    if (nicknameBtn) nicknameBtn.onclick = () => openNicknameModal();

    if (loginBtn) loginBtn.onclick = async () => {
      const username = root.querySelector('#auth-username')?.value || '';
      const password = root.querySelector('#auth-password')?.value || '';
      await handleAuth('login', username, password);
    };

    if (signupBtn) signupBtn.onclick = async () => {
      const username = root.querySelector('#auth-username')?.value || '';
      const password = root.querySelector('#auth-password')?.value || '';
      await handleAuth('signup', username, password);
    };

    if (syncBtn) syncBtn.onclick = async () => {
      state.busy = true;
      state.error = '';
      try {
        await pushNow(currentSave());
      } catch (err) {
        state.error = err.message;
      } finally {
        state.busy = false;
        if (window.Lobby?.el && !hasActiveRun()) window.Lobby.render();
      }
    };

    if (logoutBtn) logoutBtn.onclick = () => {
      clearSession();
      state.message = '게스트 플레이 중';
      state.error = '';
      state.lastSyncAt = null;
      if (window.Lobby?.el && !hasActiveRun()) window.Lobby.render();
    };
  }

  return {
    init,
    renderPanel,
    bind,
    pullOrSeed,
    requestSync,
    flushNow,
    isLoggedIn,
    advanceLeaderboardCheckpoint,
    primeLeaderboardRun,
    submitLeaderboardRun,
    fetchLeaderboard,
    fetchMyRank,
    fetchSeasonRanking,
    submitLeaderboardBackfill,
    submitSeasonRecord,
    setSeasonNickname,
    getSeasonNickname,
    openNicknameModal,
  };
})();

window.Auth = Auth;
