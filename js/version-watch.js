const VersionWatch = (() => {
  const BASELINE_KEY = 'underdark_build_baseline_v1';
  const LAST_CHECK_KEY = 'underdark_build_last_check_v1';
  const LAST_RELOAD_KEY = 'underdark_build_last_reload_v1';
  const CHECK_COOLDOWN_MS = 60 * 1000;
  const RELOAD_GUARD_MS = 5 * 60 * 1000;
  let baseline = null;
  let pendingReload = false;
  let pendingBuild = '';
  let lastSeenBuild = '';
  let bannerEl = null;
  let checking = null;

  function isToss() {
    return !!window.TossBridge?.isToss?.();
  }

  function now() {
    return Date.now();
  }

  function getNumber(key) {
    const raw = localStorage.getItem(key);
    const value = Number(raw || 0);
    return Number.isFinite(value) ? value : 0;
  }

  function setBaseline(build) {
    baseline = build;
    localStorage.setItem(BASELINE_KEY, build);
  }

  function ensureBanner() {
    if (bannerEl) return bannerEl;
    bannerEl = document.createElement('div');
    bannerEl.id = 'version-watch-banner';
    bannerEl.style.cssText = [
      'position:fixed', 'left:12px', 'right:12px', 'bottom:12px', 'z-index:9999',
      'padding:10px 12px', 'border-radius:12px', 'background:rgba(12,18,30,.94)',
      'color:#fff', 'font:12px/1.45 system-ui,sans-serif', 'box-shadow:0 8px 24px rgba(0,0,0,.35)',
      'display:none', 'gap:10px', 'align-items:center', 'justify-content:space-between'
    ].join(';');
    const text = document.createElement('div');
    text.className = 'version-watch-text';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '지금 적용';
    button.style.cssText = 'border:0;border-radius:999px;padding:8px 12px;background:#7c5cff;color:#fff;font-weight:700;cursor:pointer;';
    button.onclick = () => safeReload(lastSeenBuild || pendingBuild || baseline || '', { force: true });
    bannerEl.appendChild(text);
    bannerEl.appendChild(button);
    document.body.appendChild(bannerEl);
    return bannerEl;
  }

  function showBanner(message, immediate = false) {
    const el = ensureBanner();
    el.querySelector('.version-watch-text').textContent = message;
    const btn = el.querySelector('button');
    btn.textContent = immediate ? '새로고침' : '지금 적용';
    el.style.display = 'flex';
  }

  function hideBanner() {
    if (bannerEl) bannerEl.style.display = 'none';
  }

  async function safeReload(nextBuild = '', options = {}) {
    const force = !!options.force;
    const lastReloadAt = getNumber(LAST_RELOAD_KEY);
    if (!force && lastReloadAt && now() - lastReloadAt < RELOAD_GUARD_MS) {
      showBanner('새 버전이 있어요. 버튼을 눌러 새로고침해 주세요.', true);
      return false;
    }
    if (nextBuild) setBaseline(nextBuild);
    try {
      await window.Auth?.flushNow?.();
    } catch {}
    localStorage.setItem(LAST_RELOAD_KEY, String(now()));
    location.reload();
    return true;
  }

  async function handleMismatch(nextBuild) {
    pendingReload = true;
    pendingBuild = nextBuild || pendingBuild || '';
    lastSeenBuild = nextBuild || lastSeenBuild || '';
    if (!window.getCurrentRun?.()) {
      return safeReload(nextBuild);
    }
    showBanner('새 버전이 배포됐어요 — 런 종료 후 자동 적용됩니다.');
    return false;
  }

  async function check(force = false) {
    if (isToss()) return null;
    if (checking) return checking;
    const lastCheckAt = getNumber(LAST_CHECK_KEY);
    if (!force && lastCheckAt && now() - lastCheckAt < CHECK_COOLDOWN_MS) return baseline;
    checking = (async () => {
      localStorage.setItem(LAST_CHECK_KEY, String(now()));
      try {
        const res = await fetch(`/api/version?_=${now()}`, { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        const build = typeof data.build === 'string' ? data.build : '';
        if (build) lastSeenBuild = build;
        if (!build || build === 'dev') return baseline;
        if (!baseline) {
          setBaseline(build);
          return build;
        }
        if (build !== baseline) {
          await handleMismatch(build);
          return build;
        }
        return build;
      } catch {
        return baseline;
      } finally {
        checking = null;
      }
    })();
    return checking;
  }

  async function init() {
    if (isToss()) return;
    baseline = localStorage.getItem(BASELINE_KEY) || null;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
    window.addEventListener('focus', () => check());
    await check(true);
  }

  async function onRunEnd() {
    if (!pendingReload) return false;
    const nextBuild = pendingBuild || lastSeenBuild || '';
    hideBanner();
    const reloaded = await safeReload(nextBuild);
    if (reloaded) {
      pendingReload = false;
      pendingBuild = '';
    }
    return reloaded;
  }

  return { init, check, onRunEnd, safeReload };
})();

window.VersionWatch = VersionWatch;
