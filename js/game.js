// ===== 인게임(런) 엔진 =====
const TS = 16;        // 월드 타일 크기(px)
const ZOOM = 2;       // 화면 확대 배율
const CW = 360, CH = 640; // 캔버스 내부 해상도 (9:16)

let atlasImg = null;
function loadAtlas(cb) {
  atlasImg = new Image();
  atlasImg.onload = cb;
  atlasImg.src = 'data:image/png;base64,' + ATLAS_B64;
}

// MP3 인코더(LAME/lavc)의 gapless 헤더(Xing/Info + delay/padding)를 읽어
// 인코딩 과정에서 앞뒤로 끼어드는 침묵 프레임 샘플 수를 알아낸다.
// 이 값으로 loopStart/loopEnd를 보정해야 <audio loop>보다 더 정확하게 이음매를 없앨 수 있다.
function parseMp3GaplessInfo(arrayBuffer) {
  try {
    const bytes = new Uint8Array(arrayBuffer);
    let p = -1;
    for (let i = 0; i < bytes.length - 4; i++) {
      if (bytes[i] === 0xff && (bytes[i + 1] & 0xe0) === 0xe0) { p = i; break; }
    }
    if (p < 0) return null;
    const b1 = bytes[p + 1], b2 = bytes[p + 2];
    const versionBits = (b1 >> 3) & 0x3; // 3=MPEG1, 2=MPEG2, 0=MPEG2.5
    const sampleRateIdx = (b2 >> 2) & 0x3;
    const ratesByVersion = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
    const sampleRate = (ratesByVersion[versionBits] || ratesByVersion[3])[sampleRateIdx] || 44100;

    const searchEnd = Math.min(bytes.length, p + 200);
    let xIdx = -1;
    for (let i = p; i < searchEnd - 4; i++) {
      if ((bytes[i] === 0x58 && bytes[i + 1] === 0x69 && bytes[i + 2] === 0x6e && bytes[i + 3] === 0x67) || // "Xing"
          (bytes[i] === 0x49 && bytes[i + 1] === 0x6e && bytes[i + 2] === 0x66 && bytes[i + 3] === 0x6f)) { // "Info"
        xIdx = i; break;
      }
    }
    if (xIdx < 0) return { sampleRate, delaySamples: 0, padSamples: 0 };

    let q = xIdx + 4;
    const flags = (bytes[q] << 24 | bytes[q + 1] << 16 | bytes[q + 2] << 8 | bytes[q + 3]) >>> 0; q += 4;
    if (flags & 0x1) q += 4;   // frames
    if (flags & 0x2) q += 4;   // bytes
    if (flags & 0x4) q += 100; // TOC
    if (flags & 0x8) q += 4;   // quality
    q += 9;  // 인코더 식별 문자열 (예: "LAME3.100", "Lavc60.31")
    q += 12; // revision/vbr, lowpass, replaygain peak, radio/audiophile RG, ath flags, bitrate
    const delayPad = (bytes[q] << 16) | (bytes[q + 1] << 8) | bytes[q + 2];
    return { sampleRate, delaySamples: (delayPad >> 12) & 0xfff, padSamples: delayPad & 0xfff };
  } catch (e) {
    return null;
  }
}

class Run {
  constructor(save, opts) {
    this.save = save;
    this.charId = save.selected;
    this.char = CHARACTERS[this.charId];
    this.base = computeStats(save, this.charId);
    this.endless = !!opts.endless;
    this.hardcore = !!opts.hardcore;
    this.runId = opts.runId;
    this.seed = (Math.random() * 1e9) | 0;
    this.startFloor = opts.startFloor || 1;
    this.floor = this.startFloor;
    this.goldEarned = 0;
    this.time = 0;
    this.revives = opts.revives || 0;
    // 밸런스 조정: 무한 모드 골드 수급이 과도해(30층+ 30만G) 획득량을 38%로 축소
    this.goldMultRun = (opts.goldCharm ? 2 : 1) * (this.endless ? 0.38 : 1);
    this.over = false; this.result = null;
    this.paused = false;
    this.cbChest = opts.onChest;   // 상자 선택 UI 콜백
    this.cbAltar = opts.onAltar;   // 정화의 제단 선택 UI 콜백
    this.cbEnd = opts.onEnd;       // 런 종료 콜백
    this.cbHud = opts.onHud;
    // 액티브 스킬 & 캐릭터 고유 상태
    this.active = { cd: 0, def: this.base.active };
    this.rerollsLeft = this.base.rerolls; // 로니: 상자 리롤
    this.firePatches = [];  // 페니: 불바다
    this.magnetZones = [];  // 로니: 자석 블랙홀
    this.curlT = 0;         // 가시: 움츠리기
    this.echoT = 0;         // 드라코: 초음파
    this.detectT = 0;       // 모리: 금속 탐지
    this.howlT = 0;         // 보리: 하울링
    this.rageT = 0;         // 태가: 사자후 광폭화
    this.rushT = 0;         // 사냥 탄력
    this.shakeT = 0;
    this.shakePow = 0;
    this.audioCtx = null;
    // 스타일 A 전투곡: decodeAudioData로 디코딩한 버퍼를 AudioBufferSourceNode로 재생.
    // loopStart/loopEnd로 MP3 인코더 delay/padding을 건너뛰어 <audio loop>보다 이음매 없이 루프한다.
    this.music = { enabled: !!save.settings.musicEnabled, buffer: null, loadPromise: null, source: null, gain: null, loopStart: 0, loopEnd: 0, rate: 1, requestToken: 0 };
    this.heartbeatTimer = null;
    this.offerHistory = [];
    this.weaponHistory = [];
    // 유물 런타임 상태
    this.runKills = 0;         // 불살의 방울: 이번 런 처치 수
    this.ledgerUsed = false;   // 악마의 영혼 계약서: 1회 한정 부활
    this.avatarDelayT = 0;     // 뒤틀린 카르마의 시계: 업보의 화신 소환 지연
    this.compassT = 0;         // 소형 자석 나침반: 제단 화살표 표시 시간
    this.runeBonusPct = 0;     // 태고의 룬 비석: 무시한 HP → 공격력/공속 환산치
    this.initPlayer();
    this.loadFloor(this.floor);
  }

  hasRelic(id) { return (this.save.equippedRelics || []).includes(id); }
  // 불살의 방울: 이번 런에서 한 마리도 처치하지 않은 동안만 활성
  bellActive() { return this.hasRelic('bell_nonviolence') && this.runKills === 0; }

  initPlayer() {
    const b = this.base;
    this.p = {
      x: 0, y: 0, dir: 0, moving: false, animT: 0,
      hp: b.maxHp, maxHp: b.maxHp, flatHp: 0,
      karmaStep: 0, karma: 0, karmaNeed: KARMA_NEED[0],
      atkT: 0, hurtT: 0, flash: 0,
      speed: b.speed, invulnT: 0, dashT: 0, dashDir: 0,
      weapon: b.affinity === 'melee'
        ? { name: '녹슨 검', sprite: 'weapon_regular_sword', kind: 'melee', mult: 1 }
        : { name: '나무 활', sprite: 'weapon_bow', kind: 'ranged', mult: 1 },
      subWeapon: null, subAtkT: 0, // 보조 무기: 자동으로 함께 공격 (피해 60%, 공속 느림)
      skills: {},   // 상자 스킬 스택
      blades: []    // 회전 칼날 각도
    };
  }

  skillLv(id) { return this.p.skills[id] || 0; }

  loadFloor(f) {
    this.floor = f;
    if (f > this.startFloor && window.Auth?.advanceLeaderboardCheckpoint) window.Auth.advanceLeaderboardCheckpoint(this, f);
    this.d = genDungeon(f, this.seed);
    const d = this.d;
    this.p.x = (d.entry.x + 0.5) * TS; this.p.y = (d.entry.y + 0.5) * TS;
    this.mobs = []; this.projs = []; this.eprojs = []; this.fx = []; this.texts = [];
    this.coins = d.coins.map(c => ({ x: (c.x + 0.5) * TS, y: (c.y + 0.5) * TS, v: 1 + ((f / 2) | 0), t: Math.random() * 6 }));
    this.chests = d.chests.map(c => ({ x: (c.x + 0.5) * TS, y: (c.y + 0.5) * TS, opened: false, mimic: Math.random() < 0.08 }));
    this.gems = [];   // 업보 결정 (적 처치 드롭 — 접촉 흡수)
    this.altar = d.altar ? { x: (d.altar.x + 0.5) * TS, y: (d.altar.y + 0.5) * TS, used: false, promptLock: false } : null;
    this.avatar = null;
    this.stairsLocked = true;
    this.swing = null; this.subSwing = null;
    this.firePatches = []; this.magnetZones = [];
    this.hazards = []; this.kegBlasts = []; // 하드코어 기믹: 가시밭 / 화약 대폭발
    this.gimHint = '';
    this.curlT = 0; this.echoT = 0; this.detectT = 0; this.lumiT = 0; this.howlT = 0;
    // 탐사 기록 (미니맵용): 랜턴으로 밝힌 타일만 true
    this.explored = Array.from({ length: d.H }, () => new Array(d.W).fill(false));
    // 일반 몹
    const pool = floorMobPool(Math.min(f, 12));
    const hpScale = 1 + (f - 1) * 0.33 + (this.endless && f > 10 ? (f - 10) * 0.25 : 0);
    const dmgScale = (1 + (f - 1) * 0.18) * (this.hardcore ? 2.0 : 1);
    // 박쥐귀의 카르마 시계: 일반 몬스터 이동속도 +15%
    const mobSpdScale = this.hasRelic('draco_batear_clock') ? 1.15 : 1;
    for (const s of d.mobSpawns) {
      const t = MOB_TYPES[pool[(Math.random() * pool.length) | 0]];
      this.mobs.push(this.makeMob(t, (s.x + 0.5) * TS, (s.y + 0.5) * TS, hpScale, dmgScale, false, mobSpdScale));
    }
    // 하드코어: 기존 스폰 지점에서 추가 샘플링해 총 몹 수를 약 1.7배로
    if (this.hardcore && d.mobSpawns.length) {
      const extra = Math.round(d.mobSpawns.length * 0.7);
      for (let i = 0; i < extra; i++) {
        const s = d.mobSpawns[(Math.random() * d.mobSpawns.length) | 0];
        const t = MOB_TYPES[pool[(Math.random() * pool.length) | 0]];
        this.mobs.push(this.makeMob(t, (s.x + 0.5) * TS, (s.y + 0.5) * TS, hpScale, dmgScale, false, mobSpdScale));
      }
    }
    // 하드코어: 층별 기믹 몹 결정적 스폰 (1~10F)
    if (this.hardcore && HC_FLOOR_GIMMICKS[f] && d.mobSpawns.length) {
      const rngG = mulberry32(((this.seed ^ (f * 2654435761)) >>> 0));
      const usedG = new Set();
      for (const kind of HC_FLOOR_GIMMICKS[f]) {
        let s = d.mobSpawns[(rngG() * d.mobSpawns.length) | 0];
        // 작은 맵에서 기믹몹이 같은 타일에 겹쳐 억까가 되는 것을 방지한다.
        for (let tries = 0; tries < 12 && usedG.has(s.x + ',' + s.y); tries++) {
          s = d.mobSpawns[(rngG() * d.mobSpawns.length) | 0];
        }
        usedG.add(s.x + ',' + s.y);
        this.mobs.push(this.makeGimmickMob(kind, (s.x + 0.5) * TS, (s.y + 0.5) * TS, hpScale, dmgScale));
      }
      this.gimHint = HC_FLOOR_HINTS[f] || '';
      if (this.gimHint) this.texts.push({ x: this.p.x, y: this.p.y - 26, str: this.gimHint, color: '#ffd9a0', t: 3 });
    }
    // 중간보스/최종보스 (계단 수문장)
    const bossKey = (f === 10 && !this.endless) ? 'big_demon' : MINIBOSSES[(f - 1 + this.seed % 3) % MINIBOSSES.length];
    const bd = BOSS_DEFS[bossKey];
    const bossHpScale = hpScale * 1.15 * (this.hardcore ? 1.4 : 1);
    const boss = this.makeMob(bd, (d.stairs.x + 0.5) * TS, (d.stairs.y + 0.5) * TS, bossHpScale, dmgScale, true);
    boss.name = bossKey; boss.final = !!bd.final;
    // 하드코어 보스 기믹 [분노 파동]: 예고 원(붉은 점선) 후 폭발 — 원 밖으로 나가면 회피
    if (this.hardcore) { boss.hcRing = true; boss.ringCd = 3; boss.ringT = 0; }
    // 하드코어 6F+ 보스 기믹 [반격 태세]: 몹 기믹으로 학습한 뒤 보스가 출제한다.
    // 짧은 반격창 동안 공격하면 피해가 무효화되고 반격 피해, 공격하지 않으면 보스가 짧게 경직된다.
    if (this.hardcore && f >= 6) { boss.hcCounter = true; boss.counterCd = boss.final ? 5.5 : 7; boss.counterT = 0; boss.counterHit = false; }
    this.mobs.push(boss);
    this.boss = boss;
    // 업보 5단계로 층을 내려오면 화신이 다시 쫓아온다 (뒤틀린 카르마의 시계로 지연 중이면 대기)
    if (this.p && this.p.karmaStep >= KARMA_MAX_STEP && !(this.avatarDelayT > 0)) this.spawnAvatar();
    // 소형 자석 나침반: 층 시작 시 제단 방향을 3초간 표시
    this.compassT = (this.hasRelic('pocket_compass') && this.altar) ? 3 : 0;
  }

  makeMob(t, x, y, hpS, dmgS, isBoss, spdS = 1) {
    return {
      x, y, hp: t.hp * hpS, maxHp: t.hp * hpS, dmg: t.dmg * dmgS,
      speed: t.speed * spdS, sprite: t.sprite, anim: t.anim || null, idleOnly: !!t.idleOnly,
      xp: t.xp || 20, gold: t.gold || 12, r: t.r || (t.big ? 12 : 6),
      big: !!t.big, fly: !!t.fly, boss: isBoss, shoot: !!t.shoot, summon: t.summon,
      atkCd: 0, shootCd: 2, sumCd: 4, animT: Math.random() * 4, wanderT: 0, wa: Math.random() * 6.28,
      dir: 1, flash: 0, aggro: false
    };
  }

  // ---- 하드코어 층별 기믹 몹 ----
  gimHas(m, k) { return m.gim === k || (Array.isArray(m.combo) && m.combo.includes(k)); }

  makeGimmickMob(kind, x, y, hpS, dmgS) {
    const def = HC_GIMMICK_DEFS[kind];
    const m = this.makeMob(def, x, y, hpS * 1.3, dmgS, false);
    m.gim = kind; m.gimLabel = def.label; m.gimColor = def.color;
    if (def.combo) m.combo = def.combo.slice();
    m.faceA = Math.random() * Math.PI * 2;  // sentinel: 방패 방향
    m.stacks = 0; m.armT = 0;               // stacker: 폭발 스택
    m.pulseCd = 2.5;                        // buffer: 고취 주기
    m.plantCd = 2;                          // vinekeeper: 가시밭 주기
    m.eaten = 0;                            // drainer: 먹은 자원 수
    m.phaseT = 3.2; m.shielded = this.gimHas(m, 'warder'); // warder: 결계 사이클
    m.mirrorT = 2; m.mirrorOn = false;      // mirror: 반사 태세 사이클
    m.blockedHits = 0;                      // 방패/결계에 막힌 타수 (3회 → 반격 파동)
    return m;
  }

  // 반격 파동 예고 시작 (파수꾼 방패 3회 / 결계 3회 강타 시)
  startNova(m, pct) {
    if (m.novaT > 0) return;
    m.novaT = 0.7; m.novaPct = pct; m.novaR = 52;
    this.addText(m.x, m.y - 24, '⚠️ 반격 파동!', '#ff5d73');
    this.playSfx('hurt', { volume: 0.04 });
  }

  // 하드코어 기믹 실패 피해: 방어 무시 + 최대 HP 비례.
  // 한 번은 아프고, 반복하면 죽는다 — 단 회피/움츠리기/무적 프레임 대응은 유효
  hurtPlayerGimmick(pct, label) {
    const p = this.p;
    if (p.hurtT > 0 || p.invulnT > 0) return;
    if (Math.random() < this.skillLv('dodge') * 0.08) {
      p.hurtT = 0.3;
      this.addText(p.x, p.y - 12, '회피!', '#8fe0ff');
      return;
    }
    let dmg = Math.max(4, p.maxHp * pct);
    if (this.curlT > 0) dmg *= 0.35; // 가시 [가시 움츠리기]
    dmg = Math.round(dmg);
    p.hp -= dmg; p.hurtT = 0.3; p.flash = 0.3;
    this.fx.push({ x: p.x, y: p.y, kind: 'impact', t: 0.16, player: true });
    this.playSfx('hurt', { volume: 0.06 });
    this.addShake(7, 0.18);
    this.addText(p.x, p.y - 12, '-' + dmg + (label ? ' (' + label + ')' : ''), '#ff5d73');
    this.checkPlayerDeath();
  }

  // 기믹 몹 피격 판정: 차단이면 0, 아니면 (보정된) 피해량 반환
  gimmickOnDamaged(m, dmg) {
    const p = this.p;
    // [파수꾼] 정면 ±63°는 방패로 완전 차단, 등 뒤(±51° 밖)는 급소 1.5배
    if (this.gimHas(m, 'sentinel')) {
      let da = Math.atan2(p.y - m.y, p.x - m.x) - m.faceA;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) < 1.1) {
        m.flash = 0.12;
        this.addText(m.x, m.y - 16, '🛡️ 막힘!', '#8fe0ff');
        this.playSfx('swordHit', { volume: 0.02 });
        if (++m.blockedHits >= 3) { m.blockedHits = 0; this.startNova(m, 0.32); }
        return 0;
      }
      if (Math.abs(da) > 2.2) { dmg *= 1.5; this.addText(m.x, m.y - 22, '급소!', '#ffe97a'); }
    }
    // [결계술사] 결계 전개 중 무적 — 강타 3회 시 반격 파동
    if (this.gimHas(m, 'warder') && m.shielded) {
      m.flash = 0.12;
      this.addText(m.x, m.y - 16, '🔵 결계!', '#5db7ff');
      if (++m.blockedHits >= 3) { m.blockedHits = 0; this.startNova(m, 0.35); }
      return 0;
    }
    // [거울망령] 반사 태세 중: 피해 무효 + 방어 무시 반사 (0.5초 쿨)
    if (this.gimHas(m, 'mirror') && m.mirrorOn) {
      m.flash = 0.12;
      if (!(m.reflectCd > 0)) {
        m.reflectCd = 0.5;
        this.addText(m.x, m.y - 16, '⚡ 반사!', '#dfe6ff');
        this.hurtPlayerGimmick(0.22, '거울망령의 반사');
      }
      return 0;
    }
    // [폭혼] 피격 스택 3 → 폭발 카운트다운
    if (this.gimHas(m, 'stacker') && !(m.armT > 0)) {
      m.stacks = (m.stacks || 0) + 1;
      if (m.stacks >= 3) {
        m.armT = 0.9;
        this.addText(m.x, m.y - 20, '💥 폭발 임박!', '#ff9b4a');
        this.playSfx('hurt', { volume: 0.04 });
      }
    }
    return dmg;
  }

  // 기믹 몹 상태 갱신 (기절 여부와 무관하게 매 프레임)
  updateGimmickMob(m, dt) {
    const p = this.p;
    m.reflectCd = (m.reflectCd || 0) - dt;
    // 반격 파동 카운트다운 (파수꾼/결계술사 공용)
    if (m.novaT > 0) {
      m.novaT -= dt;
      if (m.novaT <= 0) {
        this.fx.push({ x: m.x, y: m.y, kind: 'boom', t: 0.3 });
        this.addShake(4, 0.18);
        if (Math.hypot(p.x - m.x, p.y - m.y) < m.novaR) this.hurtPlayerGimmick(m.novaPct, '반격 파동');
      }
    }
    // [파수꾼] 방패가 플레이어를 향해 천천히 회전 — 방패보다 빠르게 돌아 등을 노려라
    if (this.gimHas(m, 'sentinel')) {
      const target = Math.atan2(p.y - m.y, p.x - m.x);
      m.faceA = this.rotateTowards(m.faceA, target, (m.aggro ? 1.5 : 0.6) * dt);
    }
    // [폭혼] 폭발: 플레이어는 비례 피해, 주변 적도 휘말린다 (역이용 가능)
    if (this.gimHas(m, 'stacker') && m.armT > 0) {
      m.armT -= dt;
      if (m.armT <= 0) {
        m.stacks = 0;
        this.fx.push({ x: m.x, y: m.y, kind: 'boom', t: 0.3 });
        this.addShake(5, 0.2);
        if (Math.hypot(p.x - m.x, p.y - m.y) < 46) this.hurtPlayerGimmick(0.4, '폭혼 폭발');
        for (const o of this.mobs) {
          if (o.dead || o === m) continue;
          if (Math.hypot(o.x - m.x, o.y - m.y) < 46 + o.r) this.damageMob(o, o.maxHp * 0.5);
        }
      }
    }
    // [전쟁고취자] 주기적으로 주변 아군 강화 + 회복
    if (this.gimHas(m, 'buffer')) {
      m.pulseFx = (m.pulseFx || 0) - dt;
      m.pulseCd -= dt;
      if (m.pulseCd <= 0 && m.aggro) {
        m.pulseCd = 4;
        let n = 0;
        for (const o of this.mobs) {
          if (o.dead || o === m || o.avatar) continue;
          if (Math.hypot(o.x - m.x, o.y - m.y) < TS * 5) {
            o.buffT = 4;
            o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.08);
            n++;
          }
        }
        if (n) {
          m.pulseFx = 0.6;
          this.fx.push({ x: m.x, y: m.y, kind: 'echo', t: 0.5 });
          this.addText(m.x, m.y - 18, '🎺 고취! 아군 강화', '#ffe97a');
        }
      }
    }
    // [가시덩굴지기] 플레이어 발밑에 가시밭 예고 → 활성화
    if (this.gimHas(m, 'vinekeeper') && m.aggro) {
      m.plantCd -= dt;
      if (m.plantCd <= 0) {
        m.plantCd = 3.5;
        if (this.hazards.length < 8) {
          const a = Math.random() * Math.PI * 2, r = Math.random() * 30;
          const hx = p.x + Math.cos(a) * r, hy = p.y + Math.sin(a) * r;
          if (!this.wallAt(hx, hy)) {
            this.hazards.push({ x: hx, y: hy, r: 20, warnT: 1.1, activeT: 4.5, hitCd: 0 });
            this.addText(hx, hy - 8, '🌿 가시!', '#7dffa0');
          }
        }
      }
    }
    // [탐식귀] 근처 플레이어의 골드·업보 흡수 + 바닥 자원 포식
    if (this.gimHas(m, 'drainer')) {
      if (Math.hypot(p.x - m.x, p.y - m.y) < TS * 3.2) {
        m.drainTick = (m.drainTick || 0) - dt;
        if (m.drainTick <= 0) {
          m.drainTick = 1;
          const stealG = Math.min(this.goldEarned, 3);
          if (p.karma > 0) p.karma = Math.max(0, p.karma - 6);
          if (stealG > 0) { this.goldEarned -= stealG; m.stolen = (m.stolen || 0) + stealG; }
          this.addText(p.x, p.y - 14, '💜 자원을 빼앗기는 중!', '#c56cf0');
        }
      }
      const eat = (x, y) => Math.hypot(x - m.x, y - m.y) < m.r + 6;
      for (const c of this.coins) {
        if (!c.got && eat(c.x, c.y)) {
          c.got = true; m.eaten++;
          m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.06);
          this.addText(m.x, m.y - 14, '😈 금화 포식!', '#c56cf0');
        }
      }
      for (const g of this.gems) {
        if (!g.got && eat(g.x, g.y)) {
          g.got = true; m.eaten++;
          m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.08);
          this.addText(m.x, m.y - 14, '😈 업보 포식!', '#c56cf0');
        }
      }
      if (m.eaten >= 3 && !m.enraged) {
        m.enraged = true; m.dmg *= 1.5; m.speed *= 1.25;
        this.addText(m.x, m.y - 22, '⚠️ 탐식귀 폭주!', '#ff5d73');
      }
    }
    // [결계술사] 결계 전개(3.2초) ↔ 붕괴(1.8초) 사이클
    if (this.gimHas(m, 'warder')) {
      m.phaseT -= dt;
      if (m.phaseT <= 0) {
        m.shielded = !m.shielded;
        m.phaseT = m.shielded ? 3.2 : 1.8;
        m.blockedHits = 0;
        this.addText(m.x, m.y - 18, m.shielded ? '🔵 결계 전개' : '💛 결계 붕괴 — 지금!', m.shielded ? '#5db7ff' : '#ffe97a');
      }
    }
    // [거울망령] 반사 태세(2.4초) ↔ 해제(2초) 사이클
    if (this.gimHas(m, 'mirror')) {
      m.mirrorT -= dt;
      if (m.mirrorT <= 0) {
        m.mirrorOn = !m.mirrorOn;
        m.mirrorT = m.mirrorOn ? 2.4 : 2;
        this.addText(m.x, m.y - 18, m.mirrorOn ? '🪞 반사 태세!' : '🪞 반사 해제', '#dfe6ff');
      }
    }
    // [화약귀] 접촉 시 즉시 자폭 시퀀스 (killMob에서 도화선 점화)
    if (this.gimHas(m, 'keg') && Math.hypot(p.x - m.x, p.y - m.y) < m.r + 9) {
      this.killMob(m);
    }
  }

  // 하드코어 보스 [분노 파동]: 예고 원 표시 후 폭발 — 원 밖이면 무피해
  updateBossRing(m, dt) {
    if (!m.aggro) return;
    if (m.ringT > 0) {
      m.ringT -= dt;
      if (m.ringT <= 0) {
        this.fx.push({ x: m.x, y: m.y, kind: 'boom', t: 0.3 });
        this.addShake(5, 0.2);
        if (Math.hypot(this.p.x - m.x, this.p.y - m.y) < m.ringR) {
          this.hurtPlayerGimmick(m.final ? 0.38 : 0.33, '분노 파동');
        }
      }
      return;
    }
    m.ringCd -= dt;
    if (m.ringCd <= 0 && Math.hypot(this.p.x - m.x, this.p.y - m.y) < TS * 7) {
      m.ringCd = m.final ? 5 : 6.5;
      m.ringT = 1.15;
      m.ringR = m.final ? 78 : 62;
      this.addText(m.x, m.y - 26, '⚠️ 분노 파동 — 원 밖으로!', '#ff5d73');
      this.playSfx('hurt', { volume: 0.04 });
    }
  }

  // 하드코어 6F+ 보스 [반격 태세]: 짧은 은빛 방패 창. 공격하면 반격, 참으면 보스 경직.
  updateBossCounter(m, dt) {
    if (!m.aggro) return;
    if (m.counterT > 0) {
      m.counterT -= dt;
      if (m.counterT <= 0) {
        if (!m.counterHit && !m.dead) {
          m.stunT = Math.max(m.stunT || 0, m.final ? 0.7 : 0.9);
          this.addText(m.x, m.y - 26, '반격 실패 — 지금!', '#ffe97a');
          this.fx.push({ x: m.x, y: m.y, kind: 'echo', t: 0.35 });
        }
        m.counterCd = m.final ? 5.5 : 7;
        m.counterHit = false;
      }
      return;
    }
    if (m.ringT > 0 || m.stunT > 0) return;
    m.counterCd -= dt;
    if (m.counterCd <= 0 && Math.hypot(this.p.x - m.x, this.p.y - m.y) < TS * 6.5) {
      m.counterT = m.final ? 1.0 : 1.15;
      m.counterHit = false;
      this.addText(m.x, m.y - 30, '🛡️ 반격 태세 — 때리지 마!', '#dfe6ff');
      this.playSfx('hurt', { volume: 0.035 });
    }
  }

  isWall(tx, ty) {
    const d = this.d;
    if (tx < 0 || ty < 0 || tx >= d.W || ty >= d.H) return true;
    return d.grid[ty][tx] === 0 || d.grid[ty][tx] === 2;
  }
  wallAt(x, y) { return this.isWall((x / TS) | 0, (y / TS) | 0); }

  // 탐광용 다이너마이트: 시전자 정면 range칸 이내의 부술 수 있는 벽(grid===2)을 즉시 파괴
  breakWallsAhead(range) {
    const p = this.p, d = this.d;
    const px = p.x / TS, py = p.y / TS;
    const fx = Math.cos(p.dir), fy = Math.sin(p.dir);
    const r = range + 0.5;
    const j0 = Math.max(0, Math.floor(py - r)), j1 = Math.min(d.H - 1, Math.ceil(py + r));
    const i0 = Math.max(0, Math.floor(px - r)), i1 = Math.min(d.W - 1, Math.ceil(px + r));
    let broke = false;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (d.grid[j][i] !== 2) continue;
      const tdx = (i + 0.5) - px, tdy = (j + 0.5) - py;
      if (Math.hypot(tdx, tdy) > r) continue;
      if (tdx * fx + tdy * fy <= 0) continue; // 정면 방향만
      d.grid[j][i] = 1;
      this.fx.push({ x: (i + 0.5) * TS, y: (j + 0.5) * TS, kind: 'poof', t: 0.3 });
      broke = true;
    }
    if (broke) { this.addShake(2.5, 0.15); this.playSfx('dash', { volume: 0.05 }); }
  }

  los(x1, y1, x2, y2) {
    // 타일 단위 브레젠험 시선 체크
    let tx1 = (x1 / TS) | 0, ty1 = (y1 / TS) | 0, tx2 = (x2 / TS) | 0, ty2 = (y2 / TS) | 0;
    const dx = Math.abs(tx2 - tx1), dy = Math.abs(ty2 - ty1);
    const sx = tx1 < tx2 ? 1 : -1, sy = ty1 < ty2 ? 1 : -1;
    let err = dx - dy;
    while (!(tx1 === tx2 && ty1 === ty2)) {
      if (this.isWall(tx1, ty1)) return false;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; tx1 += sx; }
      if (e2 < dx) { err += dx; ty1 += sy; }
    }
    return true;
  }

  moveEntity(e, vx, vy, dt) {
    const r = 4;
    let nx = e.x + vx * dt;
    if (!this.wallAt(nx - r, e.y - r) && !this.wallAt(nx + r, e.y - r) && !this.wallAt(nx - r, e.y + r) && !this.wallAt(nx + r, e.y + r)) e.x = nx;
    let ny = e.y + vy * dt;
    if (!this.wallAt(e.x - r, ny - r) && !this.wallAt(e.x + r, ny - r) && !this.wallAt(e.x - r, ny + r) && !this.wallAt(e.x + r, ny + r)) e.y = ny;
  }

  rotateTowards(curr, target, maxStep) {
    let diff = Math.atan2(Math.sin(target - curr), Math.cos(target - curr));
    if (Math.abs(diff) <= maxStep) return target;
    return curr + Math.sign(diff) * maxStep;
  }

  currentMoveSpeed() {
    let spd = this.p.speed * (1 + this.skillLv('swift') * 0.12);
    if (this.rushT > 0) spd *= 1 + this.skillLv('rush') * 0.07;
    if (this.curlT > 0) spd *= 0.5;
    if (this.bellActive()) spd *= 1.2; // 불살의 방울
    return spd;
  }

  ensureAudio() {
    if (typeof window === 'undefined') return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!this.audioCtx) {
      this.audioCtx = new AC();
      // 노이즈 버퍼: 금속 타격/화살 충격 등 비주기적 효과음의 재료
      const len = Math.floor(this.audioCtx.sampleRate * 0.3);
      const buf = this.audioCtx.createBuffer(1, len, this.audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    if (this.audioCtx.state === 'suspended') this.audioCtx.resume().catch(() => {});
    return this.audioCtx;
  }

  // 스타일 A: 업보 0~4단계 동안 재생되는 유일한 곡, 단계마다 점점 배속된다
  ensureMusic() {
    if (typeof window === 'undefined') return null;
    if (this.music.buffer || this.music.loadPromise) return this.music.loadPromise;
    const ctx = this.ensureAudio();
    if (!ctx) return null;
    this.music.loadPromise = fetch('audio/bgm-karma.mp3?v=20260705t')
      .then(res => res.arrayBuffer())
      .then(raw => {
        const info = parseMp3GaplessInfo(raw) || { sampleRate: 44100, delaySamples: 0, padSamples: 0 };
        return ctx.decodeAudioData(raw.slice(0)).then(buffer => {
          // 576(LAME 인코더 delay) + 528(모든 MP3 디코더 공통 필터뱅크 delay) 만큼 앞부분을 건너뛰고,
          // padding에서도 동일한 528을 뺀 만큼 끝부분을 잘라야 원본 파형의 진짜 루프 지점과 맞는다.
          const startTrim = (info.delaySamples + 528) / info.sampleRate;
          const endTrim = Math.max(0, info.padSamples - 528) / info.sampleRate;
          this.music.buffer = buffer;
          this.music.loopStart = Math.min(startTrim, buffer.duration * 0.5);
          this.music.loopEnd = Math.max(this.music.loopStart + 0.1, buffer.duration - endTrim);
        });
      })
      .catch(() => {});
    return this.music.loadPromise;
  }

  playMusicSource() {
    const ctx = this.audioCtx, buffer = this.music.buffer;
    if (!ctx || !buffer) return;
    this.stopMusicSource();
    if (!this.music.gain) {
      this.music.gain = ctx.createGain();
      this.music.gain.gain.value = 0.12;
      this.music.gain.connect(ctx.destination);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = this.music.loopStart;
    src.loopEnd = this.music.loopEnd;
    src.playbackRate.value = this.music.rate;
    src.connect(this.music.gain);
    src.start(0, this.music.loopStart);
    this.music.source = src;
  }

  stopMusicSource() {
    if (!this.music.source) return;
    try { this.music.source.stop(); } catch (e) {}
    this.music.source.disconnect();
    this.music.source = null;
  }

  syncBgm(force = false) {
    if (!this.music?.enabled) return;
    const step = this.p ? this.p.karmaStep : 0;
    if (step >= KARMA_MAX_STEP) {
      // 5단계: 노래를 끄고 심장 박동 소리만 들리게 한다
      this.stopMusicSource();
      this.startHeartbeat();
      return;
    }
    this.stopHeartbeat();
    this.music.rate = 1 + Math.min(step, 4) * 0.2; // 0단계 1.0배, 1단계 1.2배 ... 4단계 1.8배
    if (!this.music.buffer) {
      const token = ++this.music.requestToken;
      this.ensureMusic()?.then(() => {
        if (token !== this.music.requestToken) return;
        if (!this.music.buffer || !this.music.enabled) return;
        if ((this.p ? this.p.karmaStep : 0) >= KARMA_MAX_STEP) return;
        if (!this.music.source) this.playMusicSource();
      });
      return;
    }
    // playbackRate는 AudioParam이라 재생 중에도 끊김 없이 실시간으로 바뀐다 (재시작 불필요)
    if (this.music.source) this.music.source.playbackRate.value = this.music.rate;
    if (force || !this.music.source) this.playMusicSource();
  }

  startHeartbeat() {
    if (this.heartbeatTimer) return;
    const beat = () => {
      const ctx = this.ensureAudio();
      if (ctx) {
        const t0 = ctx.currentTime;
        const thump = (delay, freq, vol) => {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t0 + delay);
          osc.frequency.exponentialRampToValueAtTime(freq * 0.6, t0 + delay + 0.12);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t0 + delay);
          g.gain.exponentialRampToValueAtTime(vol, t0 + delay + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + 0.16);
          osc.connect(g); g.connect(ctx.destination);
          osc.start(t0 + delay); osc.stop(t0 + delay + 0.18);
        };
        thump(0, 68, 0.35);    // 쿵 (lub)
        thump(0.14, 55, 0.28); // 쿵 (dub)
      }
      this.heartbeatTimer = setTimeout(beat, 820);
    };
    beat();
  }

  stopHeartbeat() {
    if (this.heartbeatTimer) { clearTimeout(this.heartbeatTimer); this.heartbeatTimer = null; }
  }

  stopBgm() {
    this.music.requestToken += 1;
    this.stopHeartbeat();
    this.stopMusicSource();
  }

  // 설정 화면/일시정지 오버레이의 BGM on-off 토글에서 호출
  setMusicEnabled(v) {
    this.music.enabled = v;
    if (v) this.syncBgm(true);
    else this.stopBgm();
  }

  playSfx(kind, opts = {}) {
    const ctx = this.ensureAudio();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const volume = opts.volume ?? 0.05;

    const noiseBurst = ({ delay = 0, duration, freq, freqEnd, Q = 1, vol }) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = Q;
      filter.frequency.setValueAtTime(freq, t0 + delay);
      if (freqEnd !== undefined) filter.frequency.exponentialRampToValueAtTime(freqEnd, t0 + delay + duration);
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t0 + delay);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + duration);
      src.connect(filter); filter.connect(g); g.connect(ctx.destination);
      src.start(t0 + delay); src.stop(t0 + delay + duration);
    };

    const tone = ({ delay = 0, freq, freqEnd, duration, type = 'sine', vol }) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0 + delay);
      if (freqEnd !== undefined) osc.frequency.exponentialRampToValueAtTime(freqEnd, t0 + delay + duration);
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t0 + delay);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + duration);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t0 + delay); osc.stop(t0 + delay + duration);
    };

    if (kind === 'swordSwing') {
      // 근접 스윙: 칼날이 공기를 가르는 하강 노이즈
      noiseBurst({ duration: 0.1, freq: 5200, freqEnd: 1400, Q: 0.9, vol: volume });
    } else if (kind === 'swordHit') {
      // 근접 명중: 금속 타격 노이즈 + 짧게 울리는 금속성 배음
      noiseBurst({ duration: 0.05, freq: 3200, freqEnd: 900, Q: 1.4, vol: volume * 1.1 });
      tone({ freq: 2400, freqEnd: 1800, duration: 0.09, type: 'triangle', vol: volume * 0.55 });
      tone({ delay: 0.005, freq: 3600, freqEnd: 2600, duration: 0.07, type: 'sine', vol: volume * 0.35 });
    } else if (kind === 'shoot') {
      // 원거리 발사: 활시위를 놓는 트웽 + 바람 노이즈
      tone({ freq: 900, freqEnd: 180, duration: 0.09, type: 'sawtooth', vol: volume * 0.8 });
      noiseBurst({ duration: 0.07, freq: 2600, freqEnd: 700, Q: 1.1, vol: volume * 0.6 });
    } else if (kind === 'arrowHit') {
      // 원거리 명중: 화살이 박히는 둔탁한 저음 충격
      noiseBurst({ duration: 0.07, freq: 1400, freqEnd: 350, Q: 1.6, vol: volume });
      tone({ freq: 180, freqEnd: 90, duration: 0.07, type: 'sine', vol: volume * 0.6 });
    } else if (kind === 'hurt') {
      [180, 110].forEach((freq, i) => tone({ delay: i * 0.015, freq, duration: 0.12, type: 'square', vol: volume }));
    } else if (kind === 'dash') {
      [320, 720].forEach((freq, i) => tone({ delay: i * 0.015, freq, duration: 0.09, type: 'triangle', vol: volume }));
    } else if (kind === 'chest') {
      [480, 680, 920].forEach((freq, i) => tone({ delay: i * 0.015, freq, duration: 0.14, type: 'triangle', vol: volume }));
    } else {
      [420, 260].forEach((freq, i) => tone({ delay: i * 0.015, freq, duration: 0.09, type: 'square', vol: volume }));
    }
  }

  addShake(pow, dur = 0.12) {
    this.shakePow = Math.max(this.shakePow, pow);
    this.shakeT = Math.max(this.shakeT, dur);
  }

  addText(x, y, str, color) {
    this.texts.push({ x, y, str, color: color || '#fff', t: 1 });
  }

  // ---- 업보(Karma) 시야 ----
  // 단계별 시야 거리·각도 페널티 (드라코 [어둠 속의 눈]: 페널티 절반 완화)
  // 하드코어: 기믹(방패 방향·스택·오라·예고 원)을 읽을 수 있도록 시야를 크게 넓힌다
  applyHardcoreVision(v) {
    if (!this.hardcore) return v;
    v.visR *= 1.45;
    v.halfAngle = Math.min(Math.PI, v.halfAngle * 1.35);
    v.rearR *= 1.4;
    return v;
  }

  getVision() {
    const p = this.p, ease = this.base.karmaEase;
    if (this.lumiT > 0) {
      return this.applyHardcoreVision({ visR: this.base.visionR * 1.9 * TS, halfAngle: Math.PI, circular: true, rearR: this.base.visionR * 0.9 * TS });
    }
    if (p.karmaStep >= KARMA_MAX_STEP) {
      // 5단계: 인접 1칸만 보이는 원형 시야
      return this.applyHardcoreVision({ visR: TS * (ease ? 2.2 : 1.6), halfAngle: Math.PI, circular: true, rearR: TS * 1.2 });
    }
    const ks = KARMA_STEPS[p.karmaStep];
    let dist = ks.dist, angM = ks.angle;
    // 낡은 건전지: 런 시작 후 3분간 기본 시야 거리 +15%
    if (this.hasRelic('worn_battery') && this.time < 180) dist *= 1.15;
    if (ease) { dist += (1 - dist) * 0.5; angM += (1 - angM) * 0.5; }
    if (this.hasRelic('draco_batear_clock')) { dist += (1 - dist) * 0.25; angM += (1 - angM) * 0.25; }
    angM *= 1 + this.skillLv('farsight') * 0.111;
    // 1단계부터 등불이 미세하게 흔들린다
    const flicker = p.karmaStep >= 1
      ? 1 + Math.sin(this.time * 11 + Math.sin(this.time * 4.7) * 2) * (0.012 + p.karmaStep * 0.012) : 1;
    return this.applyHardcoreVision({
      visR: this.base.visionR * (1 + this.skillLv('lantern') * 0.22) * dist * flicker * TS,
      halfAngle: this.base.visionAngle * angM / 2,
      circular: !!this.base.circularVision,
      rearR: TS * 1.9 * Math.max(0.4, dist)
    });
  }

  // 업보 단계 적용: 공격/HP 보너스 재계산, 화신 소환·소멸
  setKarmaStep(n) {
    const p = this.p;
    p.karmaStep = Math.max(0, Math.min(KARMA_MAX_STEP, n));
    const prevMax = p.maxHp;
    let newMax = Math.round(this.base.maxHp * (1 + KARMA_STEPS[p.karmaStep].hp)) + p.flatHp;
    this.runeBonusPct = 0;
    p.maxHp = newMax;
    if (p.maxHp > prevMax) p.hp = Math.min(p.maxHp, p.hp + (p.maxHp - prevMax));
    else p.hp = Math.min(p.hp, p.maxHp);
    p.karmaNeed = KARMA_NEED[Math.min(p.karmaStep, KARMA_NEED.length - 1)];
    if (p.karmaStep >= KARMA_MAX_STEP) {
      // 박쥐귀의 카르마 시계: 화신 소환을 60초 지연
      if (this.hasRelic('draco_batear_clock') && !(this.avatar && !this.avatar.dead)) {
        if (this.avatarDelayT <= 0) this.avatarDelayT = 60;
      } else {
        this.spawnAvatar();
      }
    } else {
      this.avatarDelayT = 0;
      if (this.avatar && !this.avatar.dead) { this.avatar.dead = true; this.avatar = null; }
    }
    this.syncBgm();
  }

  // 업보 결정 흡수 (접촉 시에만 — 흡수는 선택)
  absorbKarma(v) {
    const p = this.p;
    if (p.karmaStep >= KARMA_MAX_STEP) {
      // 5단계 포화: 흡수한 업보는 보너스 금화로 환금 (탐욕의 영혼 가방: 배율 2.5배)
      const g = this.gainGold(v * (this.hasRelic('mori_greedsoul_bag') ? 2.5 : 2));
      this.addText(p.x, p.y - 10, '업보→금화 +' + g + 'G', '#ffe97a');
      return;
    }
    const amt = v * this.base.karmaMult * (1 + this.skillLv('xp_up') * 0.15); // [업보석]
    p.karma += amt;
    if (this.skillLv('soul_drain') > 0) p.hp = Math.min(p.maxHp, p.hp + this.skillLv('soul_drain') * 2);
    this.addText(p.x, p.y - 10, '+' + Math.round(amt) + ' 업보', '#e0335a');
    while (p.karma >= p.karmaNeed && p.karmaStep < KARMA_MAX_STEP) {
      p.karma -= p.karmaNeed;
      this.setKarmaStep(p.karmaStep + 1);
      this.addText(p.x, p.y - 20, '🔮 업보 ' + p.karmaStep + '단계!', '#c56cf0');
      this.addText(p.x, p.y - 30, KARMA_STEP_TEXT[p.karmaStep], p.karmaStep >= 4 ? '#ff5d73' : '#c56cf0');
    }
    if (p.karmaStep >= KARMA_MAX_STEP) p.karma = 0;
  }

  // ---- 업보의 화신: 5단계에서 즉시 출현하는 불멸의 추적자 ----
  spawnAvatar() {
    if (this.avatar && !this.avatar.dead) return;
    const p = this.p, d = this.d;
    if (!d) return;
    // 화면 밖 랜덤 바닥 타일에서 출현: 플레이어와 최소 거리를 두되,
    // BFS로 플레이어와 연결된(추적 가능한) 타일만 후보로 삼는다 (계단 타일 제외)
    const ptx = (p.x / TS) | 0, pty = (p.y / TS) | 0;
    // 플레이어 타일 기준 BFS — 각 바닥 타일까지의 보행 거리
    const bfs = new Int16Array(d.W * d.H).fill(-1);
    const q = [ptx + pty * d.W]; bfs[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
      const cur = q[h], cx = cur % d.W, cy = (cur / d.W) | 0;
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + ox, ny = cy + oy;
        if (nx < 0 || ny < 0 || nx >= d.W || ny >= d.H) continue;
        const ni = nx + ny * d.W;
        if (bfs[ni] >= 0 || this.isWall(nx, ny)) continue;
        bfs[ni] = bfs[cur] + 1; q.push(ni);
      }
    }
    const pick = (minE, maxWalk) => {
      const cand = [];
      for (let j = 0; j < d.H; j++) for (let i = 0; i < d.W; i++) {
        const w = bfs[i + j * d.W];
        if (w <= 0 || w > maxWalk) continue; // 도달 불가 or 너무 먼 타일 제외 (0 = 플레이어 타일)
        if (i === d.stairs.x && j === d.stairs.y) continue;
        if (Math.hypot(i - ptx, j - pty) < minE) continue;
        cand.push({ x: i, y: j });
      }
      return cand.length ? cand[(Math.random() * cand.length) | 0] : null;
    };
    // 1순위: 직선 10타일 이상(세로 화면 밖) + 보행 30타일 이내 → 2순위: 6타일 이상 → 3순위: 연결된 아무 타일
    const c = pick(10, 30) || pick(6, 60) || pick(1, 9999);
    let sx, sy;
    if (c) { sx = c.x; sy = c.y; }
    else { sx = d.entry.x; sy = d.entry.y; } // 최후 수단: 입구 타일
    const m = this.makeMob(
      { sprite: 'big_demon', hp: 999999, dmg: 8 + this.floor * 2, speed: 52, big: true, r: 12 },
      (sx + 0.5) * TS, (sy + 0.5) * TS, 1, 1, false);
    m.avatar = true; m.aggro = true;
    this.mobs.push(m);
    this.avatar = m;
    this.addText(p.x, p.y - 26, '☠️ 업보의 화신이 그대를 쫓는다!', '#ff5d73');
  }

  gainGold(v) {
    let greedRisk = 1;
    if (this.hasRelic('mori_greedsoul_bag') && this.p) greedRisk += Math.max(0, 1 - this.p.hp / Math.max(1, this.p.maxHp)) * 0.5;
    let g = Math.max(1, Math.round(v * this.base.goldMult * this.goldMultRun * (1 + this.skillLv('gold_up') * 0.15) * greedRisk)); // [황금 감각]
    // 찢어진 배낭: 골드 획득 시 10% 확률로 +1G
    if (this.hasRelic('tattered_backpack') && Math.random() < 0.1) g += 1;
    this.goldEarned += g;
    return g;
  }

  playerAtk(w) {
    const p = this.p, b = this.base;
    w = w || p.weapon;
    const affMatch = w.kind === b.affinity;
    const baseDmg = w.kind === 'melee' ? b.atkMelee : b.atkRanged;
    // 업보 단계별 공격 배율 (1.0 → 5.0)
    let dmg = baseDmg * w.mult * (affMatch ? 1 : 0.5) * KARMA_STEPS[p.karmaStep].dmg;
    dmg *= 1 + this.skillLv('power') * 0.2;
    if (w.kind === 'melee') dmg *= 1 + this.skillLv('close_combat') * 0.18;
    if (w.kind === 'ranged') dmg *= 1 + this.skillLv('deadeye') * 0.18;
    if (p.karmaStep <= 1) dmg *= 1 + this.skillLv('purity') * 0.12;
    if (p.karmaStep >= 3) dmg *= 1 + this.skillLv('omen') * 0.1;
    dmg *= 1 + (1 - p.hp / Math.max(1, p.maxHp)) * this.skillLv('berserk') * 0.22;
    // [급소 노리기]: 스택당 치명타 확률 +10%, 피해 2배
    if (Math.random() < this.skillLv('crit') * 0.1) dmg *= 2;
    dmg *= 1 + this.runeBonusPct;
    // 올리 [리버스 비전]: 업보 단계당 원거리 공격 +12.5% (최대 +50%)
    if (b.passive === 'reverse_vision' && w.kind === 'ranged') {
      const stepBonus = this.hasRelic('olly_midnight_quill') ? 0.15 : 0.125;
      const capBonus = this.hasRelic('olly_midnight_quill') ? 0.6 : 0.5;
      dmg *= 1 + Math.min(capBonus, p.karmaStep * stepBonus);
    }
    return dmg;
  }

  atkInterval(w) {
    w = w || this.p.weapon;
    let iv = w.kind === 'melee' ? 0.78 : 0.7;
    iv /= (1 + this.skillLv('haste') * 0.15);
    iv /= (1 + this.runeBonusPct);
    if (this.rageT > 0) iv *= 0.5; // 태가 [사자후] 광폭화
    return iv;
  }

  // 무기 1회 발동 — 주무기/보조 무기 공용 (보조: 피해 60%, 근접 범위 85%)
  fireWeapon(w, isSub) {
    const p = this.p, b = this.base;
    const dmg = this.playerAtk(w) * (isSub ? 0.6 : 1);
    if (w.kind === 'melee') {
      const range = TS * 1.75 * (b.passive === 'reach' ? 1.15 : 1)
        * (1 + this.skillLv('giant') * 0.1) * (isSub ? 0.85 : 1);
      const sw = { t: 0.22, dur: 0.22, dmg, range, hits: new Set(), sub: !!isSub };
      if (isSub) this.subSwing = sw; else this.swing = sw;
      this.fx.push({ x: p.x, y: p.y, kind: 'slash', dir: p.dir, t: 0.16, range });
      this.playSfx('swordSwing', { volume: isSub ? 0.028 : 0.04 });
    } else {
      const shots = 1 + this.skillLv('multishot');
      const spread = 0.22;
      this.fx.push({ x: p.x, y: p.y, kind: 'muzzle', dir: p.dir, t: 0.08 });
      this.playSfx('shoot', { volume: isSub ? 0.03 : 0.045 });
      for (let i = 0; i < shots; i++) {
        const a = p.dir + (i - (shots - 1) / 2) * spread;
        const spd = 210 * (b.passive === 'focus' ? 1.2 : 1);
        const longshot = this.skillLv('longshot');
        this.projs.push({
          x: p.x, y: p.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
          dmg,
          knockback: 10,
          pierce: this.skillLv('pierce') + (b.passive === 'hawkeye' ? 1 : 0) + Math.floor(longshot / 3),
          t: 1.6 + longshot * 0.25,
          sprite: w.sprite.includes('staff') ? 'bolt' : 'weapon_arrow', dir: a
        });
      }
    }
  }

  damageMob(m, dmg, kx, ky, kind = 'melee') {
    // 업보의 화신은 불멸 — 피해 무효
    if (m.avatar) {
      m.flash = 0.12;
      if (!(m.hintCd > 0)) { m.hintCd = 1.2; this.addText(m.x, m.y - 18, '업보의 화신은 쓰러지지 않는다', '#c56cf0'); }
      return;
    }
    // 하드코어 6F+ 보스 반격 태세: 피해 무효 + 방어 무시 반격. 참으면 updateBossCounter에서 경직 보상.
    if (m.hcCounter && m.counterT > 0) {
      m.flash = 0.12;
      if (!m.counterHit) {
        m.counterHit = true;
        this.addText(m.x, m.y - 20, '⚡ 보스 반격!', '#dfe6ff');
        this.fx.push({ x: m.x, y: m.y, kind: 'boom', t: 0.22 });
        this.addShake(5, 0.16);
        this.hurtPlayerGimmick(m.final ? 0.3 : 0.24, '보스 반격');
      } else {
        this.addText(m.x, m.y - 16, '🛡️ 반격 중!', '#dfe6ff');
      }
      return;
    }
    // 하드코어 기믹 몹: 방패/결계/반사 판정 (0 = 완전 차단)
    if (m.gim) {
      dmg = this.gimmickOnDamaged(m, dmg);
      if (dmg <= 0) return;
    }
    dmg *= this.base.dmgMult || 1;
    // 네로 [야간 사냥꾼]: 눈치채지 못한 적 첫 타격은 치명타 2배
    if (this.base.passive === 'night_hunter' && !m.aggro) {
      dmg *= this.hasRelic('nero_eclipse_claw') ? 2.5 : 2;
      this.addText(m.x, m.y - 18, '치명타!', '#ffe97a');
    }
    if (m.hp >= m.maxHp - 0.01) dmg *= 1 + this.skillLv('ambush') * 0.25;
    if (m.hp <= m.maxHp * 0.5) dmg *= 1 + this.skillLv('execution') * 0.3;
    if (m.boss) dmg *= 1 + this.skillLv('boss_hunter') * 0.2;
    m.hp -= dmg; m.flash = 0.12; m.aggro = true;
    this.fx.push({ x: m.x, y: m.y, kind: 'impact', t: 0.14 });
    this.playSfx(kind === 'ranged' ? 'arrowHit' : 'swordHit', { volume: m.boss ? 0.05 : 0.03 });
    this.addShake(m.boss ? 3.5 : 1.6, m.boss ? 0.16 : 0.08);
    // [서리 칼날]: 명중한 적 슬로우
    if (this.skillLv('frost') > 0) m.slowT = 1.5;
    // 넉백: 벽 충돌 검사를 거쳐 이동 (벽 통과 방지)
    if (kx !== undefined) this.moveEntity(m, kx, ky, 1);
    this.addText(m.x, m.y - 10, Math.round(dmg), '#ffd0d0');
    if (m.hp <= 0) this.killMob(m);
  }

  killMob(m) {
    if (m.dead) return;
    m.dead = true;
    // 하드코어 [화약귀]: 죽으면 도화선 점화 → 대폭발 (적들에게 치명적 — 유인해 역이용 가능)
    if (m.gim && this.gimHas(m, 'keg')) {
      this.kegBlasts.push({ x: m.x, y: m.y, fuse: 0.7 });
      this.addText(m.x, m.y - 16, '💣 도화선 점화!', '#ff9b4a');
      this.playSfx('hurt', { volume: 0.04 });
    }
    // 하드코어 [탐식귀]: 빼앗긴 골드를 이자 붙여 회수
    if (m.stolen > 0) {
      const back = Math.round(m.stolen * 1.5);
      this.goldEarned += back;
      this.addText(m.x, m.y - 24, '💰 빼앗긴 골드 회수 +' + back + 'G', '#ffe97a');
    }
    if (!m.avatar) this.runKills++; // 불살의 방울: 첫 처치 시 이번 판 한정 영구 소멸
    // 업보 결정 드롭 — 즉시 획득이 아니라 접촉해야 흡수 (흡수는 선택)
    this.gems.push({ x: m.x, y: m.y, v: m.xp, t: Math.random() * 6, big: !!m.boss });
    // 토리 [도토리 투척]: 기절 중 처치 시 추가 금화
    const g = this.gainGold(m.gold * (m.bonusGold ? 1.6 : 1) * (m.boss ? 1 + this.skillLv('plunder') * 0.25 : 1));
    this.addText(m.x, m.y - 6, '+' + g + 'G', '#ffe97a');
    this.fx.push({ x: m.x, y: m.y, kind: 'poof', t: 0.35 });
    // 태가 [일격필살]: 처치한 적이 폭발해 주변에 연쇄 피해
    if (this.base.passive === 'apex') {
      this.fx.push({ x: m.x, y: m.y, kind: 'boom', t: 0.3 });
      for (const o of this.mobs) {
        if (o.dead || o === m) continue;
        const boomR = (this.hasRelic('taiga_sangun_roarstone') ? 37.5 : 30) + o.r;
        const boomDmg = m.maxHp * (this.hasRelic('taiga_sangun_roarstone') ? 0.30 : 0.25);
        if (Math.hypot(o.x - m.x, o.y - m.y) < boomR) this.damageMob(o, boomDmg);
      }
    }
    if (this.skillLv('vampire') > 0) this.p.hp = Math.min(this.p.maxHp, this.p.hp + this.skillLv('vampire'));
    if (this.skillLv('rush') > 0) this.rushT = 2.5;
    // 네로 [그림자 습격]: 습격으로 처치 시 쿨타임 초기화
    if (m.byShadowDash && this.base.active.type === 'shadow_dash') {
      this.active.cd = 0;
      this.addText(this.p.x, this.p.y - 20, '그림자 습격 초기화!', '#c56cf0');
    }
    if (m === this.boss) {
      this.stairsLocked = false;
      this.addText(this.d.stairs.x * TS, this.d.stairs.y * TS - 20, '계단이 열렸다!', '#8fe0ff');
      if (m.final) this.finishRun('clear');
    }
  }

  hurtPlayer(rawDmg, attacker) {
    const p = this.p, b = this.base;
    if (p.hurtT > 0 || p.invulnT > 0) return; // 토미 [깡총 대시]: 무적
    // [곡예사]: 스택당 피격 회피 확률 +8%
    if (Math.random() < this.skillLv('dodge') * 0.08) {
      p.hurtT = 0.3;
      this.addText(p.x, p.y - 12, '회피!', '#8fe0ff');
      return;
    }
    let dmg = Math.max(1, rawDmg - b.def - this.skillLv('armor') * 2); // [철벽]: 방어 +2/스택
    dmg *= Math.max(0.2, 1 - this.skillLv('bulwark') * 0.07);
    if (p.hp >= p.maxHp - 0.01) dmg *= Math.max(0.2, 1 - this.skillLv('focus_guard') * 0.1);
    if (this.curlT > 0) dmg *= 0.2; // 가시 [가시 움츠리기]: 받는 피해 -80%
    // 가시 [가시 갑옷] + [가시 갑주]: 접촉 피해 반사
    const reflect = (b.reflect || 0) + this.skillLv('thorns') * 0.2;
    if (reflect > 0 && attacker && !attacker.dead) {
      this.damageMob(attacker, Math.max(1, dmg * reflect));
    }
    p.hp -= dmg; p.hurtT = 0.18 * (this.hasRelic('sturdy_strap') ? 0.5 : 1); p.flash = 0.25;
    this.fx.push({ x: p.x, y: p.y, kind: 'impact', t: 0.16, player: true });
    this.playSfx('hurt', { volume: 0.055 });
    this.addShake(Math.min(7, 1.5 + dmg * 0.25), 0.12);
    this.addText(p.x, p.y - 12, '-' + Math.round(dmg), '#ff6b6b');
    this.checkPlayerDeath();
  }

  // 사망 판정 (부활 수단 소모 포함) — 일반 피격/기믹 피해 공용
  checkPlayerDeath() {
    const p = this.p;
    if (p.hp > 0) return;
    if (this.revives > 0) {
      this.revives--; p.hp = p.maxHp * 0.5;
      this.addText(p.x, p.y - 18, '단백질 바의 힘으로 부활!', '#8fe0ff');
    } else if (this.hasRelic('demonic_ledger') && !this.ledgerUsed) {
      this.ledgerUsed = true;
      const burn = Math.floor(this.goldEarned * 0.5);
      this.goldEarned -= burn;
      p.hp = 1; p.invulnT = 0.6;
      this.addText(p.x, p.y - 18, '💀 악마의 계약 — 골드 ' + burn + 'G 소각, 부활!', '#ff5d73');
    } else this.finishRun('death');
  }

  useAltar() {
    const p = this.p;
    if (!this.altar || this.altar.used || p.karmaStep <= 0) return false;
    const ax = this.altar.x, ay = this.altar.y;
    this.altar.used = true;
    this.setKarmaStep(p.karmaStep - 1);
    p.karma = 0;
    if (this.skillLv('sanctuary') > 0) {
      const heal = Math.round(p.maxHp * this.skillLv('sanctuary') * 0.12 * (this.hardcore ? 0.75 : 1));
      p.hp = Math.min(p.maxHp, p.hp + heal);
      p.invulnT = Math.max(p.invulnT, 0.6 + this.skillLv('sanctuary') * 0.2);
      this.addText(p.x, p.y - 28, '+' + heal + ' HP', '#5dff6a');
    }
    this.addText(p.x, p.y - 16, '✨ 업보가 정화되었다 (' + p.karmaStep + '단계)', '#8fe0ff');
    for (const m of this.mobs) {
      if (m.dead) continue;
      const mdx = m.x - ax, mdy = m.y - ay, md = Math.hypot(mdx, mdy);
      if (md < TS * 5) this.moveEntity(m, mdx / Math.max(1, md) * 44, mdy / Math.max(1, md) * 44, 1);
    }
    this.fx.push({ x: ax, y: ay, kind: 'echo', t: 0.7 });
    return true;
  }

  finishRun(result) {
    if (this.over) return;
    this.over = true; this.result = result;
    this.stopBgm();
    this.cbEnd && this.cbEnd(result, this);
  }

  // ---- 로니 [정크 폭탄] 폭발 ----
  explodeBomb(pr) {
    this.fx.push({ x: pr.x, y: pr.y, kind: 'boom', t: 0.3 });
    for (const m of this.mobs) {
      if (m.dead) continue;
      if (Math.hypot(m.x - pr.x, m.y - pr.y) < 30 + m.r) this.damageMob(m, this.base.atkRanged * 1.2, undefined, undefined, 'ranged');
    }
    this.magnetZones.push({ x: pr.x, y: pr.y, t: this.hasRelic('roni_junk_king_crown') ? 3.5 : 2.5 });
  }

  // ---- 액티브 전용기술 발동 ----
  castActive() {
    if (this.paused || this.over || this.active.cd > 0) return false;
    const p = this.p, b = this.base, type = b.active.type;
    if (type === 'none') return false;
    this.active.cd = b.active.cd * (this.hasRelic('tomi_mooncarrot_medal') && type === 'dash' ? 0.8 : 1);
    // 탐광용 다이너마이트: 액티브 시전 시 정면 2칸 이내 부술 수 있는 벽 파괴
    if (this.hasRelic('miners_dynamite')) this.breakWallsAhead(2);
    switch (type) {
      case 'dash': // 토미 [깡총 대시]
        p.dashT = 0.16; p.dashDir = p.dir; p.invulnT = 0.3;
        this.fx.push({ x: p.x, y: p.y, kind: 'poof', t: 0.25 });
        this.playSfx('dash', { volume: 0.045 });
        break;
      case 'boar_dash': { // 돈돈 [보어 브레이크]
        const sx = p.x, sy = p.y;
        const dashLen = 104, step = 8;
        let traveled = 0;
        let lastX = p.x, lastY = p.y;
        for (let i = 0; i < dashLen / step; i++) {
          const ox = p.x, oy = p.y;
          this.moveEntity(p, Math.cos(p.dir) * step, Math.sin(p.dir) * step, 1);
          if (Math.hypot(p.x - ox, p.y - oy) < step * 0.45) break;
          lastX = p.x; lastY = p.y; traveled += step;
        }
        p.x = lastX; p.y = lastY;
        p.invulnT = 0.22;
        this.playSfx('dash', { volume: 0.055 });
        for (const m of this.mobs) {
          if (m.dead) continue;
          const t = Math.max(0, Math.min(1, ((m.x - sx) * (p.x - sx) + (m.y - sy) * (p.y - sy)) / Math.max(1, traveled * traveled)));
          const cx = sx + (p.x - sx) * t, cy = sy + (p.y - sy) * t;
          if (Math.hypot(m.x - cx, m.y - cy) < m.r + 10) {
            const dx = m.x - cx, dy = m.y - cy, dist = Math.hypot(dx, dy) || 1;
            this.damageMob(m, b.atkMelee * (this.hasRelic('dondon_boar_totem') ? 2.3 : 1.7), dx / dist * 16, dy / dist * 16);
          }
        }
        this.fx.push({ x: sx, y: sy, kind: 'dashline', x2: p.x, y2: p.y, t: 0.28 });
        break;
      }
      case 'curl': { // 가시 [가시 움츠리기]
        this.curlT = 3;
        for (const m of this.mobs) {
          if (m.dead) continue;
          const dx = m.x - p.x, dy = m.y - p.y, dist = Math.hypot(dx, dy);
          if (dist < 50) this.moveEntity(m, dx / Math.max(1, dist) * 24, dy / Math.max(1, dist) * 24, 1);
        }
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4;
          this.projs.push({ x: p.x, y: p.y, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170,
            dmg: b.atkMelee * 0.8, pierce: 0, t: 0.9, sprite: 'weapon_arrow', dir: a });
        }
        break;
      }
      case 'acorn': // 토리 [도토리 투척]
        this.projs.push({ x: p.x, y: p.y, vx: Math.cos(p.dir) * 190, vy: Math.sin(p.dir) * 190,
          dmg: b.atkRanged * (this.hasRelic('tori_ancestor_acorn') ? 0.84 : 0.6), stun: 1.5, pierce: 0, t: 1.4, sprite: 'bolt', dir: p.dir });
        break;
      case 'detect': // 모리 [금속 탐지]
        this.detectT = this.hasRelic('pinko_gold_truffle') ? 7 : 5;
        this.addText(p.x, p.y - 16, '💰 금속 반응 감지!', '#ffe97a');
        break;
      case 'echo': // 드라코 [초음파 탐색]
        this.echoT = 3;
        this.fx.push({ x: p.x, y: p.y, kind: 'echo', t: 0.7 });
        break;
      case 'howl': // 보리 [하울링]
        this.howlT = 5;
        this.fx.push({ x: p.x, y: p.y, kind: 'echo', t: 0.75 });
        this.addText(p.x, p.y - 16, '🐕 하울링!', '#ffb37a');
        break;
      case 'lumi_flash': // 루미 [라이트버스트]
        this.lumiT = 4;
        this.fx.push({ x: p.x, y: p.y, kind: 'echo', t: 0.9 });
        for (const m of this.mobs) {
          if (m.dead) continue;
          m.slowT = Math.max(m.slowT || 0, 4);
          m.aggro = true;
        }
        this.addText(p.x, p.y - 18, '✨ 전장이 환해졌다!', '#8fe0ff');
        break;
      case 'junk_bomb': // 로니 [정크 폭탄]
        this.projs.push({ x: p.x, y: p.y, vx: Math.cos(p.dir) * 150, vy: Math.sin(p.dir) * 150,
          dmg: 0, bomb: true, pierce: 0, t: 2, sprite: 'bolt', dir: p.dir });
        break;
      case 'shadow_dash': { // 네로 [그림자 습격]
        const sx = p.x, sy = p.y;
        const dashLen = 90, step = 6;
        let traveled = 0;
        let lastX = p.x, lastY = p.y;
        for (let i = 0; i < dashLen / step; i++) {
          const ox = p.x, oy = p.y;
          this.moveEntity(p, Math.cos(p.dir) * step, Math.sin(p.dir) * step, 1);
          if (Math.hypot(p.x - ox, p.y - oy) < step * 0.4) break;
          lastX = p.x; lastY = p.y; traveled += step;
        }
        p.x = lastX; p.y = lastY;
        p.invulnT = 0.25;
        this.playSfx('dash', { volume: 0.05 });
        for (const m of this.mobs) {
          if (m.dead) continue;
          // 돌진 경로(선분)와의 거리 판정
          const t = Math.max(0, Math.min(1, ((m.x - sx) * (p.x - sx) + (m.y - sy) * (p.y - sy)) / Math.max(1, traveled * traveled)));
          const cx = sx + (p.x - sx) * t, cy = sy + (p.y - sy) * t;
          if (Math.hypot(m.x - cx, m.y - cy) < m.r + 8) {
            m.byShadowDash = true;
            this.damageMob(m, b.atkMelee * 1.5);
            m.byShadowDash = false;
          }
        }
        this.fx.push({ x: sx, y: sy, kind: 'dashline', x2: p.x, y2: p.y, t: 0.25 });
        break;
      }
      case 'flare': { // 페니 [플레어 서클]
        for (const m of this.mobs) {
          if (m.dead) continue;
          const dx = m.x - p.x, dy = m.y - p.y, dist = Math.hypot(dx, dy);
          if (dist < 70 + m.r) {
            let da = Math.atan2(dy, dx) - p.dir;
            da = Math.atan2(Math.sin(da), Math.cos(da));
            if (Math.abs(da) < 1.05) {
              this.damageMob(m, b.atkRanged * 2, dx / Math.max(1, dist) * 14, dy / Math.max(1, dist) * 14, 'ranged');
              this.firePatches.push({ x: m.x, y: m.y, t: this.hasRelic('feni_eternal_ember') ? 3 : 2 });
            }
          }
        }
        this.fx.push({ x: p.x, y: p.y, kind: 'flare', dir: p.dir, t: 0.35 });
        break;
      }
      case 'roar': // 태가 [사자후]
        for (const m of this.mobs) {
          if (m.dead) continue;
          if (Math.hypot(m.x - p.x, m.y - p.y) < 200) { m.stunT = 3; m.aggro = true; }
        }
        this.rageT = this.hasRelic('leon_beast_king_mane') ? 6 : 5;
        this.fx.push({ x: p.x, y: p.y, kind: 'echo', t: 0.7 });
        this.addText(p.x, p.y - 20, '어흥!!!', '#ffe97a');
        break;
      case 'feather': // 올리 [환영의 깃털]
        this.projs.push({ x: p.x, y: p.y, vx: Math.cos(p.dir) * 200, vy: Math.sin(p.dir) * 200,
          dmg: b.atkRanged * (this.hasRelic('olly_midnight_quill') ? 1.45 : 1.2), boom: true, pierce: 999, t: 5, sprite: 'feather', dir: p.dir, hitSet: new Set() });
        break;
    }
    return true;
  }

  update(dt, input) {
    if (this.paused || this.over) return;
    this.time += dt;
    const p = this.p, b = this.base;

    // ---- 플레이어 이동 ----
    let mx = input.x, my = input.y;
    const mlen = Math.hypot(mx, my);
    p.moving = mlen > 0.12;
    if (p.moving) {
      mx /= Math.max(1, mlen); my /= Math.max(1, mlen);
      const newDir = Math.atan2(my, mx);
      const moveSpd = this.currentMoveSpeed();
      if (b.affinity === 'ranged') p.dir = newDir;
      else {
        // 근접 회전 속도는 기본 이동속도 기준으로 고정 — 신속(swift) 버프로 몸이 과회전하지 않도록 moveSpd(버프 포함)를 쓰지 않음
        let turnRate = 2.9 + p.speed * 0.024;
        // 공격 발동 직전/직후 짧은 순간엔 방향 추종을 살짝 눌러 과도한 회전 흔들림을 줄임
        const iv = this.atkInterval(p.weapon);
        if (p.atkT > iv - 0.12 || p.atkT < 0.08) turnRate *= 0.55;
        p.dir = this.rotateTowards(p.dir, newDir, turnRate * dt);
      }
      this.moveEntity(p, mx * moveSpd, my * moveSpd, dt);
    }
    // 토미 [깡총 대시]: 대시 중 고속 이동
    if (p.dashT > 0) {
      p.dashT -= dt;
      this.moveEntity(p, Math.cos(p.dashDir) * 340, Math.sin(p.dashDir) * 340, dt);
    }
    p.animT += dt; p.atkT -= dt; p.hurtT -= dt; p.flash -= dt; p.invulnT -= dt;
    this.active.cd -= dt;
    this.curlT -= dt; this.echoT -= dt; this.detectT -= dt; this.lumiT -= dt; this.howlT -= dt; this.rageT -= dt; this.rushT -= dt;
    this.compassT -= dt;
    if (this.avatarDelayT > 0) {
      this.avatarDelayT -= dt;
      if (this.avatarDelayT <= 0) { this.avatarDelayT = 0; this.spawnAvatar(); }
    }

    // [재생]: 스택당 초당 HP 0.2 회복 (너프)
    if (this.skillLv('regen') > 0) p.hp = Math.min(p.maxHp, p.hp + this.skillLv('regen') * 0.2 * dt);
    if (p.hp <= p.maxHp * 0.4 && this.skillLv('second_wind') > 0) p.hp = Math.min(p.maxHp, p.hp + this.skillLv('second_wind') * 0.6 * dt);

    // ---- 자동 공격 (정면 방향) ----
    if (p.atkT <= 0) {
      p.atkT = this.atkInterval(p.weapon);
      this.fireWeapon(p.weapon, false);
    }
    // ---- 보조 무기 자동 공격 (피해 60%, 공속 1.6배 느림) ----
    if (p.subWeapon) {
      p.subAtkT -= dt;
      if (p.subAtkT <= 0) {
        p.subAtkT = this.atkInterval(p.subWeapon) * 1.6;
        this.fireWeapon(p.subWeapon, true);
      }
    }

    // ---- 근접 스윙 판정 (활성 프레임 동안 스윕 — 주무기/보조 공용) ----
    // 관대한 판정: 각도 ±72° + 적 반경 + 여유 6px, 밀착 시엔 각도 손실 없이 판정 유지
    for (const sw of [this.swing, this.subSwing]) {
      if (!sw || sw.t <= 0) continue;
      sw.t -= dt;
      for (const m of this.mobs) {
        if (m.dead || sw.hits.has(m)) continue;
        const dx = m.x - p.x, dy = m.y - p.y, dist = Math.hypot(dx, dy);
        const hitReach = sw.range + m.r + 6;
        const pointBlankReach = m.r + 12 + (sw.sub ? 0 : 1.5);
        if (dist < hitReach) {
          let da = Math.atan2(dy, dx) - p.dir;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          if (dist < pointBlankReach || Math.abs(da) < 1.08) {
            sw.hits.add(m);
            this.damageMob(m, sw.dmg, dx / Math.max(1, dist) * 2, dy / Math.max(1, dist) * 2);
          }
        }
      }
    }

    // ---- 회전 칼날 ----
    const bladeN = this.skillLv('blade');
    if (bladeN > 0) {
      this.bladeAngle = (this.bladeAngle || 0) + dt * 3.2;
      const bladeRadius = 22 + this.skillLv('blade_mastery') * 4;
      const bladeDmg = this.playerAtk() * 0.4 * (1 + this.skillLv('blade_mastery') * 0.35);
      for (let i = 0; i < bladeN; i++) {
        const a = this.bladeAngle + i * Math.PI * 2 / bladeN;
        const bx = p.x + Math.cos(a) * bladeRadius, by = p.y + Math.sin(a) * bladeRadius;
        for (const m of this.mobs) {
          if (m.dead || m.bladeCd > 0) continue;
          if (Math.hypot(m.x - bx, m.y - by) < m.r + 5) {
            this.damageMob(m, bladeDmg);
            m.bladeCd = 0.4;
          }
        }
      }
    }
    // ---- 화염 장벽 ----
    const fw = this.skillLv('fire_wall');
    if (fw > 0) {
      this.fireT = (this.fireT || 0) - dt;
      if (this.fireT <= 0) {
        this.fireT = 0.5 / (1 + this.skillLv('inferno') * 0.08);
        const fireDmgMult = this.hasRelic('feni_eternal_ember') ? 1.25 : 1;
        for (const m of this.mobs) {
          if (m.dead) continue;
          if (Math.hypot(m.x - p.x, m.y - p.y) < 26 + m.r) this.damageMob(m, this.playerAtk() * 0.25 * fw * (1 + this.skillLv('inferno') * 0.3) * fireDmgMult);
        }
      }
    }

    // ---- 페니 [잔불 여운]: 불바다 ----
    for (const fp of this.firePatches) {
      fp.t -= dt; fp.tick = (fp.tick || 0) - dt;
      if (fp.tick <= 0) {
        fp.tick = 0.4;
        const fireDmgMult = this.hasRelic('feni_eternal_ember') ? 1.25 : 1;
        for (const m of this.mobs) {
          if (m.dead) continue;
          if (Math.hypot(m.x - fp.x, m.y - fp.y) < 14 + m.r) this.damageMob(m, this.base.atkRanged * 0.3 * fireDmgMult, undefined, undefined, 'ranged');
        }
      }
    }
    this.firePatches = this.firePatches.filter(fp => fp.t > 0);

    // ---- 로니 [정크 폭탄]: 자석 블랙홀 ----
    for (const mz of this.magnetZones) {
      mz.t -= dt;
      for (const c of this.coins) {
        const dx = mz.x - c.x, dy = mz.y - c.y, dist = Math.hypot(dx, dy);
        if (dist < 90 && dist > 4) { c.x += dx / dist * 180 * dt; c.y += dy / dist * 180 * dt; }
      }
    }
    this.magnetZones = this.magnetZones.filter(mz => mz.t > 0);

    // ---- 하드코어 [가시덩굴지기]: 가시밭 (예고 → 활성) ----
    for (const h of this.hazards) {
      if (h.warnT > 0) { h.warnT -= dt; continue; }
      h.activeT -= dt; h.hitCd -= dt;
      if (h.hitCd <= 0 && Math.hypot(p.x - h.x, p.y - h.y) < h.r) {
        h.hitCd = 0.8;
        this.hurtPlayerGimmick(0.24, '가시밭');
      }
    }
    this.hazards = this.hazards.filter(h => h.warnT > 0 || h.activeT > 0);

    // ---- 하드코어 [화약귀]: 도화선 → 대폭발 ----
    for (const kb of this.kegBlasts) {
      kb.fuse -= dt;
      if (kb.fuse <= 0) {
        this.fx.push({ x: kb.x, y: kb.y, kind: 'boom', t: 0.3 });
        this.addShake(6, 0.22);
        if (Math.hypot(p.x - kb.x, p.y - kb.y) < 52) this.hurtPlayerGimmick(0.3, '화약 폭발');
        for (const o of this.mobs) {
          if (o.dead) continue;
          if (Math.hypot(o.x - kb.x, o.y - kb.y) < 52 + o.r) {
            this.damageMob(o, o.boss ? o.maxHp * 0.22 : o.maxHp * 1.1);
          }
        }
      }
    }
    this.kegBlasts = this.kegBlasts.filter(kb => kb.fuse > 0);

    // ---- 발사체 ----
    for (const pr of this.projs) {
      // 올리 [환영의 깃털]: 부메랑 — 나갔다가 돌아오며 경로의 안개를 영구히 밝힘
      if (pr.boom) {
        if (!pr.returning) {
          pr.traveled = (pr.traveled || 0) + Math.hypot(pr.vx, pr.vy) * dt;
          if (pr.traveled > 120 || this.wallAt(pr.x + pr.vx * dt, pr.y + pr.vy * dt)) {
            pr.returning = true;
            if (pr.hitSet) pr.hitSet.clear(); // 돌아오는 길에 재타격 1회 허용
          }
        } else {
          const dx = p.x - pr.x, dy = p.y - pr.y, dist = Math.hypot(dx, dy);
          if (dist < 10) { pr.t = 0; continue; }
          const spd = 240;
          pr.vx = dx / dist * spd; pr.vy = dy / dist * spd;
        }
        // 경로 안개 영구 해제
        const tx = (pr.x / TS) | 0, ty = (pr.y / TS) | 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          if (this.explored[ty + j] && this.explored[ty + j][tx + i] !== undefined) this.explored[ty + j][tx + i] = true;
        }
      }
      pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.t -= dt;
      if (!pr.boom && this.wallAt(pr.x, pr.y)) {
        // 로니 [정크 폭탄]: 벽이나 수명에서 폭발
        if (pr.bomb) this.explodeBomb(pr);
        pr.t = 0; continue;
      }
      if (pr.bomb) {
        pr.traveled = (pr.traveled || 0) + Math.hypot(pr.vx, pr.vy) * dt;
        if (pr.traveled > 60) { this.explodeBomb(pr); pr.t = 0; continue; }
      }
      for (const m of this.mobs) {
        if (m.dead || (pr.hitSet && pr.hitSet.has(m))) continue;
        if (Math.hypot(m.x - pr.x, m.y - pr.y) < m.r + 5) {
          const pspd = Math.hypot(pr.vx, pr.vy) || 1;
          const kb = pr.knockback || 0;
          this.damageMob(m, pr.dmg, pr.vx / pspd * kb, pr.vy / pspd * kb, 'ranged');
          (pr.hitSet = pr.hitSet || new Set()).add(m);
          // 토리 [도토리]: 기절 + 보너스 골드 마킹
          if (pr.stun) { m.stunT = pr.stun; m.bonusGold = true; this.addText(m.x, m.y - 16, '기절!', '#ffe97a'); }
          // 페니 [잔불 여운]: 명중 지점 불바다
          if (this.base.passive === 'ember' && !pr.stun && !pr.bomb) this.firePatches.push({ x: pr.x, y: pr.y, t: 2 });
          if (pr.bomb) { this.explodeBomb(pr); pr.t = 0; break; }
          if (pr.pierce > 0) pr.pierce--; else { pr.t = 0; break; }
        }
      }
    }
    this.projs = this.projs.filter(pr => pr.t > 0);

    for (const ep of this.eprojs) {
      ep.x += ep.vx * dt; ep.y += ep.vy * dt; ep.t -= dt;
      if (this.wallAt(ep.x, ep.y)) { ep.t = 0; continue; }
      if (Math.hypot(p.x - ep.x, p.y - ep.y) < 6) { this.hurtPlayer(ep.dmg); ep.t = 0; }
    }
    this.eprojs = this.eprojs.filter(ep => ep.t > 0);

    // ---- 몹 AI ----
    for (const m of this.mobs) {
      if (m.dead) continue;
      m.animT += dt; m.flash -= dt; m.atkCd -= dt; m.bladeCd = (m.bladeCd || 0) - dt; m.hintCd = (m.hintCd || 0) - dt;
      if (m.buffT > 0) m.buffT -= dt; // [전쟁고취자] 강화 지속시간
      // 하드코어 기믹 상태·보스 분노/반격 패턴은 기절 여부와 무관하게 진행
      if (m.gim) { this.updateGimmickMob(m, dt); if (m.dead) continue; }
      if (m.hcRing) this.updateBossRing(m, dt);
      if (m.hcCounter) this.updateBossCounter(m, dt);
      // 기절 (토리 도토리 / 태가 사자후) — 업보의 화신은 기절 무시
      if (m.stunT > 0) { m.stunT -= dt; if (!m.avatar) continue; }
      if (m.slowT > 0) m.slowT -= dt; // [서리 칼날] 슬로우
      const dx = p.x - m.x, dy = p.y - m.y, dist = Math.hypot(dx, dy);
      // 업보 2단계+: 일반 몹 감지 범위 +20%
      const aggroR = (m.boss ? TS * 7 : TS * 5.5) * (!m.boss && p.karmaStep >= 2 ? 1.2 : 1);
      if (!m.aggro && dist < aggroR && this.los(m.x, m.y, p.x, p.y)) m.aggro = true;
      if (m.aggro && dist > TS * 16 && !m.avatar) m.aggro = false; // 화신은 절대 추적을 멈추지 않는다

      if (m.aggro) {
        m.dir = dx > 0 ? 1 : -1;
        // 드라코 [초음파 탐색] / 루미 [라이트버스트] / [서리 칼날]: 슬로우
        const activeSlow = this.echoT > 0 ? 0.5 : (this.lumiT > 0 ? 0.7 : 1);
        const frostSlow = (m.slowT > 0 && this.skillLv('frost') > 0) ? 1 - this.skillLv('frost') * 0.2 : 1;
        const slow = activeSlow * frostSlow;
        let vx = dx / dist * m.speed * slow, vy = dy / dist * m.speed * slow;
        // [전쟁고취자] 강화: 이동속도 +25% / [전쟁고취자] 본인: 거리를 벌린다 (우선순위 압박)
        if (m.buffT > 0) { vx *= 1.25; vy *= 1.25; }
        if (m.gim === 'buffer' && dist < TS * 4) { vx = -vx * 0.8; vy = -vy * 0.8; }
        if (m.fly) { // 박쥐: 파닥파닥 지그재그
          const w = Math.sin(m.animT * 6 + m.wa) * m.speed * 0.7;
          vx += -dy / dist * w; vy += dx / dist * w;
        }
        // 플레이어/적 충돌 반경을 같이 써서 '한 대 맞고 멈추는' 데드존 제거
        const reach = m.r + 4 + (p.karmaStep >= 3 ? 5.5 : 3.5);
        if (dist > reach - 0.5) this.moveEntity(m, vx, vy, dt);
        // 접촉 피해
        if (dist < reach && m.atkCd <= 0) { m.atkCd = 0.8; this.hurtPlayer(m.dmg * (m.buffT > 0 ? 1.5 : 1), m); }
        // 원거리 보스
        if (m.shoot) {
          m.shootCd -= dt;
          if (m.shootCd <= 0 && dist < TS * 9 && this.los(m.x, m.y, p.x, p.y)) {
            m.shootCd = 1.7;
            const a = Math.atan2(dy, dx);
            this.eprojs.push({ x: m.x, y: m.y - 6, vx: Math.cos(a) * 95, vy: Math.sin(a) * 95, dmg: m.dmg * 0.8, t: 3 });
          }
        }
        // 소환 보스
        if (m.summon) {
          m.sumCd -= dt;
          const minions = this.mobs.filter(o => !o.dead && o.summoned).length;
          if (m.sumCd <= 0 && minions < 4) {
            m.sumCd = 5;
            const t = MOB_TYPES[m.summon];
            const nm = this.makeMob(t, m.x + (Math.random() * 40 - 20), m.y + (Math.random() * 40 - 20), 1 + this.floor * 0.2, 1, false);
            nm.summoned = true; nm.aggro = true;
            this.mobs.push(nm);
            this.addText(m.x, m.y - 16, '소환!', '#c56cf0');
          }
        }
      } else {
        // 배회
        m.wanderT -= dt;
        if (m.wanderT <= 0) { m.wanderT = 1 + Math.random() * 2; m.wa = Math.random() * Math.PI * 2; }
        this.moveEntity(m, Math.cos(m.wa) * m.speed * 0.3, Math.sin(m.wa) * m.speed * 0.3, dt);
        m.dir = Math.cos(m.wa) > 0 ? 1 : -1;
      }
    }
    this.mobs = this.mobs.filter(m => !m.dead);

    // ---- 코인 ----
    for (const c of this.coins) {
      c.t += dt;
      const dx = p.x - c.x, dy = p.y - c.y, dist = Math.hypot(dx, dy);
      const magnetR = b.magnetR * (1 + this.skillLv('magnet') * 0.4) * (this.bellActive() ? 2 : 1); // [동전 자석] · 불살의 방울: 자석 범위 +100%
      if (dist < magnetR) { c.x += dx / Math.max(1, dist) * 130 * dt; c.y += dy / Math.max(1, dist) * 130 * dt; }
      if (dist < 8) {
        c.got = true;
        const g = this.gainGold(c.v);
        if (this.skillLv('scavenger') > 0) this.active.cd = Math.max(0, this.active.cd - this.skillLv('scavenger') * 0.35);
        this.addText(p.x, p.y - 10, '+' + g + 'G', '#ffe97a');
      }
    }
    this.coins = this.coins.filter(c => !c.got);

    // ---- 업보 결정 (접촉 흡수 — 피해서 지나갈 수 있다) ----
    for (const g of this.gems) {
      g.t += dt;
      const dx = p.x - g.x, dy = p.y - g.y, dist = Math.hypot(dx, dy);
      const gemMagnet = (g.big ? 18 : 14) + this.skillLv('soul_magnet') * 14;
      if (this.skillLv('soul_magnet') > 0 && dist < gemMagnet && dist > 2) {
        g.x += dx / dist * (80 + this.skillLv('soul_magnet') * 25) * dt;
        g.y += dy / dist * (80 + this.skillLv('soul_magnet') * 25) * dt;
      }
      if (dist < (g.big ? 12 : 9)) {
        g.got = true;
        this.absorbKarma(g.v);
      }
    }
    this.gems = this.gems.filter(g => !g.got);

    // ---- 정화의 제단: 접근 시 사용 여부 선택 ----
    if (this.altar && !this.altar.used && p.karmaStep > 0) {
      const ax = this.altar.x, ay = this.altar.y;
      const altarDist = Math.hypot(p.x - ax, p.y - ay);
      if (altarDist >= 18) this.altar.promptLock = false;
      if (altarDist < 14 && !this.altar.promptLock) {
        this.altar.promptLock = true;
        if (this.cbAltar) {
          this.paused = true;
          this.cbAltar(this);
        } else {
          this.useAltar();
        }
      }
    }

    // ---- 상자 ----
    for (const ch of this.chests) {
      if (ch.opened) continue;
      if (Math.hypot(p.x - ch.x, p.y - ch.y) < 12) {
        ch.opened = true;
        if (ch.mimic) {
          this.addText(ch.x, ch.y - 12, '미믹이다!', '#ff6b6b');
          this.playSfx('hurt', { volume: 0.05 });
          const t = MOB_TYPES[floorMobPool(this.floor)[0]];
          const mm = this.makeMob({ ...t, hp: t.hp * 2.5, sprite: 'chest_mimic', dmg: t.dmg + 2, speed: 50 }, ch.x, ch.y, 1 + this.floor * 0.3, 1, false);
          mm.aggro = true; this.mobs.push(mm);
        } else {
          this.paused = true;
          this.playSfx('chest', { volume: 0.05 });
          this.fx.push({ x: ch.x, y: ch.y, kind: 'boom', t: 0.22 });
          this.cbChest && this.cbChest(this);
        }
      }
    }

    // ---- 계단 ----
    const st = this.d.stairs;
    if (!this.stairsLocked && Math.hypot(p.x - (st.x + 0.5) * TS, p.y - (st.y + 0.5) * TS) < 10) {
      if (this.floor >= 10 && !this.endless) {
        // 10층 클리어는 보스 처치 시점에 처리됨 (여기 도달 = 무한 진행 아님)
        this.finishRun('clear');
      } else {
        this.loadFloor(this.floor + 1);
        // 층 하강 보상: 최대 HP의 30% 회복
        const heal = Math.round(p.maxHp * 0.3);
        p.hp = Math.min(p.maxHp, p.hp + heal);
        this.addText(p.x, p.y - 14, this.floor + 'F', '#8fe0ff');
        this.addText(p.x, p.y - 24, '+' + heal + ' HP 회복!', '#5dff6a');
      }
    }

    // ---- 이펙트/텍스트 ----
    for (const t of this.texts) { t.t -= dt; t.y -= 18 * dt; }
    this.texts = this.texts.filter(t => t.t > 0);
    for (const f of this.fx) f.t -= dt;
    this.fx = this.fx.filter(f => f.t > 0);
    this.shakeT = Math.max(0, this.shakeT - dt);
    if (this.shakeT <= 0) this.shakePow *= 0.82;

    this.cbHud && this.cbHud(this);
  }

  // ============ 렌더링 ============
  render(ctx) {
    const p = this.p, d = this.d;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0b0b12';
    ctx.fillRect(0, 0, CW, CH);

    const shake = this.shakeT > 0 ? this.shakePow : 0;
    const camX = Math.round(p.x * ZOOM - CW / 2 + (shake ? (Math.random() - 0.5) * shake * 2 : 0));
    const camY = Math.round(p.y * ZOOM - CH / 2 + (shake ? (Math.random() - 0.5) * shake * 2 : 0));
    const spr = (key, wx, wy, flip, alpha) => {
      const fr = ATLAS_MAP[key]; if (!fr) return;
      const [sx, sy, sw, sh] = fr;
      const dx = Math.round(wx * ZOOM - camX - sw * ZOOM / 2), dy = Math.round(wy * ZOOM - camY - sh * ZOOM + 8);
      ctx.save();
      if (alpha !== undefined) ctx.globalAlpha = alpha;
      if (flip) {
        ctx.translate(dx + sw * ZOOM, dy); ctx.scale(-1, 1);
        ctx.drawImage(atlasImg, sx, sy, sw, sh, 0, 0, sw * ZOOM, sh * ZOOM);
      } else {
        ctx.drawImage(atlasImg, sx, sy, sw, sh, dx, dy, sw * ZOOM, sh * ZOOM);
      }
      ctx.restore();
    };
    const tile = (key, tx, ty) => {
      const fr = ATLAS_MAP[key]; if (!fr) return;
      const [sx, sy, sw, sh] = fr;
      ctx.drawImage(atlasImg, sx, sy, sw, sh, tx * TS * ZOOM - camX, ty * TS * ZOOM - camY - (sh - 16) * ZOOM, sw * ZOOM, sh * ZOOM);
    };

    // 보이는 타일 범위
    const tx0 = Math.max(0, ((camX / ZOOM / TS) | 0) - 1), ty0 = Math.max(0, ((camY / ZOOM / TS) | 0) - 2);
    const tx1 = Math.min(d.W - 1, tx0 + (CW / ZOOM / TS | 0) + 3), ty1 = Math.min(d.H - 1, ty0 + (CH / ZOOM / TS | 0) + 4);

    for (let j = ty0; j <= ty1; j++) for (let i = tx0; i <= tx1; i++) {
      const gv = d.grid[j][i];
      if (gv === 1) {
        tile('floor_' + d.floorVariant[j][i], i, j);
      } else {
        const below = j + 1 < d.H && d.grid[j + 1][i] === 1;
        if (below) tile('wall_mid', i, j);
        else {
          const nearFloor = (j > 0 && d.grid[j - 1][i] === 1) || (i > 0 && d.grid[j][i - 1] === 1) || (i + 1 < d.W && d.grid[j][i + 1] === 1);
          if (nearFloor) tile('wall_top_mid', i, j);
          else { ctx.fillStyle = '#08080e'; ctx.fillRect(i * TS * ZOOM - camX, j * TS * ZOOM - camY, TS * ZOOM, TS * ZOOM); }
        }
        // 부술 수 있는 벽: 균열 표시로 구분
        if (gv === 2) {
          const wx = i * TS * ZOOM - camX, wy = j * TS * ZOOM - camY;
          ctx.strokeStyle = 'rgba(200,150,60,.65)'; ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(wx + 4, wy + TS * ZOOM - 4); ctx.lineTo(wx + TS * ZOOM / 2, wy + TS * ZOOM / 2); ctx.lineTo(wx + TS * ZOOM - 5, wy + 6);
          ctx.stroke();
        }
      }
    }

    // 계단
    tile(this.stairsLocked ? 'floor_ladder' : 'floor_stairs', d.stairs.x, d.stairs.y);

    // 가시성 판정 함수 (엔티티 표시용) — 업보 단계별 시야
    const v = this._vis = this.getVision();
    const visible = (x, y) => {
      const dx = x - p.x, dy = y - p.y, dist = Math.hypot(dx, dy);
      if (dist < v.rearR) return true;
      if (this.echoT > 0) return dist < v.visR * 1.3; // 드라코 초음파: 360° + 벽 관통 감지
      if (dist > v.visR + 8) return false;
      if (!v.circular) {
        let da = Math.atan2(dy, dx) - p.dir;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        if (Math.abs(da) > v.halfAngle + 0.15) return false;
      }
      return this.los(p.x, p.y, x, y);
    };

    // 코인
    for (const c of this.coins) if (visible(c.x, c.y)) spr('coin_' + (((c.t * 8) | 0) % 4), c.x, c.y + 4);
    // 업보 결정 (암적색 마름모)
    for (const g of this.gems) {
      if (!visible(g.x, g.y)) continue;
      const gx = g.x * ZOOM - camX, gy = g.y * ZOOM - camY + Math.sin(g.t * 4) * 2;
      const s = g.big ? 1.7 : 1;
      ctx.save();
      ctx.translate(gx, gy);
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 12 * s);
      glow.addColorStop(0, 'rgba(200,30,70,' + (0.35 + Math.sin(g.t * 5) * 0.12) + ')');
      glow.addColorStop(1, 'rgba(120,0,30,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, 12 * s, 0, 7); ctx.fill();
      ctx.fillStyle = '#8e0f2c';
      ctx.beginPath(); ctx.moveTo(0, -7 * s); ctx.lineTo(5 * s, 0); ctx.lineTo(0, 7 * s); ctx.lineTo(-5 * s, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e0335a';
      ctx.beginPath(); ctx.moveTo(0, -4 * s); ctx.lineTo(2.8 * s, 0); ctx.lineTo(0, 4 * s); ctx.lineTo(-2.8 * s, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // 상자
    for (const ch of this.chests) if (visible(ch.x, ch.y)) spr(ch.opened ? 'chest_empty_2' : 'chest_full_0', ch.x, ch.y + 4);
    // 정화의 제단
    if (this.altar && !this.altar.used && visible(this.altar.x, this.altar.y)) {
      const ax = this.altar.x * ZOOM - camX, ay = this.altar.y * ZOOM - camY;
      ctx.fillStyle = '#3a3f52'; ctx.fillRect(ax - 9, ay - 2, 18, 6);
      ctx.fillStyle = '#565d78'; ctx.fillRect(ax - 6, ay - 9, 12, 8);
      const lg = ctx.createLinearGradient(ax, ay - 48, ax, ay - 6);
      lg.addColorStop(0, 'rgba(140,230,255,0)');
      lg.addColorStop(1, 'rgba(140,230,255,' + (0.35 + Math.sin(this.time * 3) * 0.12) + ')');
      ctx.fillStyle = lg; ctx.fillRect(ax - 5, ay - 48, 10, 42);
      ctx.fillStyle = '#bff2ff';
      ctx.beginPath(); ctx.arc(ax, ay - 13, 3 + Math.sin(this.time * 5), 0, 7); ctx.fill();
    }

    // 불바다 (페니)
    for (const fp of this.firePatches) {
      const g = ctx.createRadialGradient(fp.x * ZOOM - camX, fp.y * ZOOM - camY, 2, fp.x * ZOOM - camX, fp.y * ZOOM - camY, 15 * ZOOM);
      g.addColorStop(0, 'rgba(255,180,60,' + (0.55 * Math.min(1, fp.t)) + ')');
      g.addColorStop(1, 'rgba(255,60,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(fp.x * ZOOM - camX, fp.y * ZOOM - camY, 15 * ZOOM, 0, 7); ctx.fill();
    }
    // 자석 블랙홀 (로니)
    for (const mz of this.magnetZones) {
      ctx.strokeStyle = 'rgba(180,120,255,' + (0.6 * Math.min(1, mz.t)) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(mz.x * ZOOM - camX, mz.y * ZOOM - camY, (10 + Math.sin(this.time * 8) * 3) * ZOOM, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(60,20,90,0.5)';
      ctx.beginPath(); ctx.arc(mz.x * ZOOM - camX, mz.y * ZOOM - camY, 5 * ZOOM, 0, 7); ctx.fill();
    }

    // 가시밭 (하드코어): 예고 = 초록 점선 원, 활성 = 채워진 가시 원
    for (const h of this.hazards) {
      const hx = h.x * ZOOM - camX, hy = h.y * ZOOM - camY;
      if (h.warnT > 0) {
        ctx.strokeStyle = 'rgba(125,255,160,' + (0.45 + Math.sin(this.time * 12) * 0.3) + ')';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.arc(hx, hy, h.r * ZOOM, 0, 7); ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = 'rgba(60,180,90,0.3)';
        ctx.beginPath(); ctx.arc(hx, hy, h.r * ZOOM, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(125,255,160,0.75)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 6; i++) {
          const a = i * Math.PI / 3 + h.x;
          const sx1 = hx + Math.cos(a) * h.r * ZOOM * 0.35, sy1 = hy + Math.sin(a) * h.r * ZOOM * 0.35;
          ctx.beginPath();
          ctx.moveTo(sx1, sy1);
          ctx.lineTo(hx + Math.cos(a) * h.r * ZOOM * 0.8, hy + Math.sin(a) * h.r * ZOOM * 0.8);
          ctx.stroke();
        }
      }
    }

    // 엔티티 (y 정렬)
    const ents = [...this.mobs.map(m => ({ y: m.y, draw: () => this.drawMob(ctx, spr, camX, camY, m) })),
      { y: p.y, draw: () => this.drawPlayer(ctx, spr, camX, camY) }];
    ents.sort((a, b) => a.y - b.y);
    for (const e of ents) {
      if (e.draw === undefined) continue;
      e.draw();
    }

    // 기절 표시 (노란 별)
    ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center';
    for (const m of this.mobs) {
      if (m.dead || !(m.stunT > 0)) continue;
      ctx.fillStyle = '#ffe97a';
      const wob = Math.sin(this.time * 10) * 3;
      ctx.fillText('✦', m.x * ZOOM - camX + wob, m.y * ZOOM - camY - 34);
    }

    // 발사체
    for (const pr of this.projs) {
      if (pr.sprite === 'feather') {
        ctx.save();
        ctx.translate(pr.x * ZOOM - camX, pr.y * ZOOM - camY);
        ctx.rotate(this.time * 12);
        ctx.fillStyle = '#ffe9a0';
        ctx.beginPath(); ctx.ellipse(0, 0, 10, 4, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff8e0';
        ctx.beginPath(); ctx.ellipse(0, 0, 5, 2, 0, 0, 7); ctx.fill();
        ctx.restore();
        continue;
      }
      if (pr.bomb) {
        ctx.fillStyle = '#b088ff';
        ctx.beginPath(); ctx.arc(pr.x * ZOOM - camX, pr.y * ZOOM - camY, 6, 0, 7); ctx.fill();
        ctx.fillStyle = '#4a2a60';
        ctx.beginPath(); ctx.arc(pr.x * ZOOM - camX, pr.y * ZOOM - camY, 3, 0, 7); ctx.fill();
        continue;
      }
      if (pr.sprite === 'bolt') {
        ctx.fillStyle = '#8fe0ff';
        ctx.beginPath(); ctx.arc(pr.x * ZOOM - camX, pr.y * ZOOM - camY, 4, 0, 7); ctx.fill();
      } else {
        const fr = ATLAS_MAP['weapon_arrow'];
        ctx.save();
        ctx.translate(pr.x * ZOOM - camX, pr.y * ZOOM - camY);
        ctx.rotate(pr.dir + Math.PI / 2);
        ctx.drawImage(atlasImg, fr[0], fr[1], fr[2], fr[3], -fr[2], -fr[3], fr[2] * ZOOM, fr[3] * ZOOM);
        ctx.restore();
      }
    }
    for (const ep of this.eprojs) {
      ctx.fillStyle = '#e86ba0';
      ctx.beginPath(); ctx.arc(ep.x * ZOOM - camX, ep.y * ZOOM - camY, 5, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffd9ec';
      ctx.beginPath(); ctx.arc(ep.x * ZOOM - camX, ep.y * ZOOM - camY, 2, 0, 7); ctx.fill();
    }

    // 화염 장벽/회전 칼날 시각화
    if (this.skillLv('fire_wall') > 0) {
      ctx.strokeStyle = 'rgba(255,120,40,0.55)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(p.x * ZOOM - camX, p.y * ZOOM - camY, 26 * ZOOM * 0.9, 0, 7); ctx.stroke();
    }
    const bladeN = this.skillLv('blade');
    for (let i = 0; i < bladeN; i++) {
      const a = (this.bladeAngle || 0) + i * Math.PI * 2 / bladeN;
      const fr = ATLAS_MAP['weapon_knife'];
      ctx.save();
      ctx.translate((p.x + Math.cos(a) * 22) * ZOOM - camX, (p.y + Math.sin(a) * 22) * ZOOM - camY);
      ctx.rotate(a + 2.2);
      ctx.drawImage(atlasImg, fr[0], fr[1], fr[2], fr[3], -fr[2], -fr[3], fr[2] * ZOOM, fr[3] * ZOOM);
      ctx.restore();
    }

    // 근접 스윙 이펙트: 판정과 동일한 반경·각도로, 현재 방향을 따라 그림
    // 보조 무기 스윙은 푸른빛으로 구분
    for (const sw of [this.swing, this.subSwing]) {
      if (!sw || sw.t <= 0) continue;
      const prog = 1 - sw.t / sw.dur; // 0→1 진행도
      const tone = sw.sub ? '140,200,255' : '255,255,255';
      ctx.save();
      ctx.translate(p.x * ZOOM - camX, p.y * ZOOM - camY);
      ctx.rotate(p.dir);
      const a0 = -1.25, a1 = -1.25 + 2.5 * Math.min(1, prog * 1.4); // 휘두르는 궤적
      ctx.fillStyle = 'rgba(' + tone + ',' + (0.28 * (sw.t / sw.dur) + 0.06) + ')';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, sw.range * ZOOM, a0, a1);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(' + tone + ',' + (sw.t / sw.dur * 0.85) + ')';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, sw.range * ZOOM * 0.92, a0, a1); ctx.stroke();
      ctx.restore();
    }

    // 이펙트
    for (const f of this.fx) {
      if (f.kind === 'poof') {
        ctx.fillStyle = 'rgba(200,200,220,' + f.t + ')';
        ctx.beginPath(); ctx.arc(f.x * ZOOM - camX, f.y * ZOOM - camY, (0.4 - f.t) * 40 + 6, 0, 7); ctx.fill();
      } else if (f.kind === 'impact') {
        const a = Math.max(0, f.t / 0.16);
        ctx.strokeStyle = f.player ? 'rgba(255,90,90,' + a + ')' : 'rgba(255,240,170,' + a + ')';
        ctx.lineWidth = f.player ? 4 : 3;
        ctx.beginPath(); ctx.arc(f.x * ZOOM - camX, f.y * ZOOM - camY, (0.16 - f.t) * 90 + 8, 0, 7); ctx.stroke();
      } else if (f.kind === 'muzzle') {
        ctx.save();
        ctx.translate(f.x * ZOOM - camX, f.y * ZOOM - camY);
        ctx.rotate(f.dir);
        ctx.fillStyle = 'rgba(255,232,155,' + (f.t / 0.08) + ')';
        ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(28, -7); ctx.lineTo(22, 0); ctx.lineTo(28, 7); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else if (f.kind === 'slash') {
        ctx.save();
        ctx.translate(f.x * ZOOM - camX, f.y * ZOOM - camY);
        ctx.rotate(f.dir);
        ctx.strokeStyle = 'rgba(255,255,255,' + (f.t / 0.16 * 0.8) + ')';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(0, 0, Math.min(f.range * ZOOM, 60), -0.7, 0.7); ctx.stroke();
        ctx.restore();
      } else if (f.kind === 'boom') {
        ctx.strokeStyle = 'rgba(255,150,60,' + (f.t / 0.3) + ')';
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(f.x * ZOOM - camX, f.y * ZOOM - camY, (0.3 - f.t) * 180 + 8, 0, 7); ctx.stroke();
      } else if (f.kind === 'echo') {
        ctx.strokeStyle = 'rgba(140,220,255,' + (f.t / 0.7 * 0.8) + ')';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(f.x * ZOOM - camX, f.y * ZOOM - camY, (0.7 - f.t) * 500 + 10, 0, 7); ctx.stroke();
      } else if (f.kind === 'dashline') {
        ctx.strokeStyle = 'rgba(197,108,240,' + (f.t / 0.25) + ')';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(f.x * ZOOM - camX, f.y * ZOOM - camY);
        ctx.lineTo(f.x2 * ZOOM - camX, f.y2 * ZOOM - camY);
        ctx.stroke();
      } else if (f.kind === 'flare') {
        ctx.save();
        ctx.translate(this.p.x * ZOOM - camX, this.p.y * ZOOM - camY);
        ctx.rotate(f.dir);
        const g = ctx.createRadialGradient(0, 0, 5, 0, 0, 70 * ZOOM);
        g.addColorStop(0, 'rgba(255,220,120,' + (f.t / 0.35 * 0.9) + ')');
        g.addColorStop(1, 'rgba(255,60,10,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 70 * ZOOM, -1.05, 1.05); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }

    // ===== 어둠 & 랜턴 =====
    this.renderDarkness(ctx, camX, camY, v);

    // 업보 4단계+: 암적색 안개 비네트
    if (p.karmaStep >= 4) {
      const vg = ctx.createRadialGradient(CW / 2, CH / 2, CH * 0.15, CW / 2, CH / 2, CH * 0.62);
      vg.addColorStop(0, 'rgba(60,0,12,0)');
      vg.addColorStop(1, 'rgba(60,0,12,' + (0.42 + Math.sin(this.time * 2) * 0.08) + ')');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, CW, CH);
    }
    // 업보의 화신: 어둠 너머에서도 존재감이 드러난다 (붉은 기운)
    if (this.avatar && !this.avatar.dead) {
      const ax = this.avatar.x * ZOOM - camX, ay = this.avatar.y * ZOOM - camY - 14;
      if (ax > -50 && ax < CW + 50 && ay > -50 && ay < CH + 50) {
        const ag = ctx.createRadialGradient(ax, ay, 2, ax, ay, 36);
        ag.addColorStop(0, 'rgba(255,40,70,' + (0.45 + Math.sin(this.time * 6) * 0.18) + ')');
        ag.addColorStop(1, 'rgba(120,0,20,0)');
        ctx.fillStyle = ag;
        ctx.beginPath(); ctx.arc(ax, ay, 36, 0, 7); ctx.fill();
      }
    }

    // 하드코어 보스 [분노 파동] 예고 원: 어둠 위에 그려 항상 읽히게 한다
    for (const m of this.mobs) {
      if (m.dead || !(m.ringT > 0)) continue;
      const bx = m.x * ZOOM - camX, by = m.y * ZOOM - camY;
      const prog = 1 - m.ringT / 1.15;
      ctx.fillStyle = 'rgba(255,45,85,' + (0.08 + prog * 0.16) + ')';
      ctx.beginPath(); ctx.arc(bx, by, m.ringR * ZOOM, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,45,85,' + (0.4 + prog * 0.5) + ')';
      ctx.lineWidth = 3 + prog * 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.arc(bx, by, m.ringR * ZOOM, 0, 7); ctx.stroke();
      ctx.setLineDash([]);
    }
    // 하드코어 6F+ 보스 [반격 태세] 예고 방패: 어둠 위에 그려 항상 읽히게 한다
    for (const m of this.mobs) {
      if (m.dead || !(m.counterT > 0)) continue;
      const bx = m.x * ZOOM - camX, by = m.y * ZOOM - camY - 8;
      const total = m.final ? 1.0 : 1.15;
      const pulse = 0.5 + Math.sin(this.time * 18) * 0.25;
      const prog = Math.max(0, Math.min(1, m.counterT / total));
      ctx.fillStyle = 'rgba(210,230,255,' + (0.1 + pulse * 0.12) + ')';
      ctx.beginPath(); ctx.arc(bx, by, (22 + 8 * prog) * ZOOM, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(223,230,255,' + (0.55 + pulse * 0.35) + ')';
      ctx.lineWidth = 3;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.arc(bx, by, (22 + 8 * prog) * ZOOM, 0, 7); ctx.stroke();
      ctx.setLineDash([]);
    }
    // 하드코어 [화약귀] 도화선: 폭발 범위 점멸 표시 (어둠 위)
    for (const kb of this.kegBlasts) {
      const kx = kb.x * ZOOM - camX, ky = kb.y * ZOOM - camY;
      ctx.strokeStyle = 'rgba(255,120,50,' + (0.55 + Math.sin(this.time * 22) * 0.35) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(kx, ky, 52 * ZOOM, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(255,120,50,0.12)';
      ctx.beginPath(); ctx.arc(kx, ky, 52 * ZOOM, 0, 7); ctx.fill();
    }

    // 소형 자석 나침반: 층 시작 3초간 정화의 제단 방향을 화면 가장자리에 표시
    if (this.compassT > 0 && this.altar && !this.altar.used) {
      const ang = Math.atan2(this.altar.y - p.y, this.altar.x - p.x);
      const ccx = CW / 2, ccy = CH / 2, edge = Math.min(CW, CH) / 2 - 26;
      const cax = ccx + Math.cos(ang) * edge, cay = ccy + Math.sin(ang) * edge;
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.compassT);
      ctx.translate(cax, cay); ctx.rotate(ang);
      ctx.fillStyle = '#7ae0ff';
      ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-6, -6); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // ===== 미니맵 (우측 상단, 탐사한 곳만) =====
    this.renderMinimap(ctx);

    // 플로팅 텍스트 (어둠 위에)
    ctx.font = 'bold 13px monospace'; ctx.textAlign = 'center';
    for (const t of this.texts) {
      ctx.globalAlpha = Math.min(1, t.t * 2);
      ctx.fillStyle = '#000'; ctx.fillText(t.str, t.x * ZOOM - camX + 1, t.y * ZOOM - camY + 1);
      ctx.fillStyle = t.color; ctx.fillText(t.str, t.x * ZOOM - camX, t.y * ZOOM - camY);
    }
    ctx.globalAlpha = 1;

    // 보스 HP 바
    if (this.boss && !this.boss.dead && this.boss.aggro) {
      const b = this.boss;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(40, 84, CW - 80, 12);
      ctx.fillStyle = '#c0392b'; ctx.fillRect(42, 86, (CW - 84) * Math.max(0, b.hp / b.maxHp), 8);
      ctx.fillStyle = '#fff'; ctx.font = '10px monospace'; ctx.textAlign = 'center';
      ctx.fillText((b.final ? '👹 최종 보스' : '중간보스') + ' — 계단의 수문장', CW / 2, 80);
    }
  }

  drawMob(ctx, spr, camX, camY, m) {
    const p = this.p;
    // 가시성: 랜턴 안에서만 보임 (업보의 화신은 항상 보인다)
    const v = this._vis || this.getVision();
    const dx = m.x - p.x, dy = m.y - p.y, dist = Math.hypot(dx, dy);
    let vis = !!m.avatar;
    if (dist < v.rearR) vis = true;
    else if (this.echoT > 0) vis = vis || dist < v.visR * 1.3;
    else if (!vis && dist <= v.visR + 8) {
      if (v.circular) vis = this.los(p.x, p.y, m.x, m.y);
      else {
        let da = Math.atan2(dy, dx) - p.dir;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        if (Math.abs(da) <= v.halfAngle + 0.15) vis = this.los(p.x, p.y, m.x, m.y);
      }
    }
    if (!vis) return;
    // 업보의 화신: 암적색 오라로 구분
    if (m.avatar) {
      const px = m.x * ZOOM - camX, py = m.y * ZOOM - camY - 10;
      const ag = ctx.createRadialGradient(px, py, 4, px, py, 22 * ZOOM);
      ag.addColorStop(0, 'rgba(150,10,40,0.5)');
      ag.addColorStop(1, 'rgba(80,0,20,0)');
      ctx.fillStyle = ag;
      ctx.beginPath(); ctx.arc(px, py, 22 * ZOOM, 0, 7); ctx.fill();
    }
    let key;
    if (m.anim === 'fly') key = 'bat_fly_' + (((m.animT * 10) | 0) % 5);
    else if (m.sprite === 'chest_mimic') key = 'chest_mimic_' + (((m.animT * 6) | 0) % 3);
    else if (m.idleOnly) key = m.sprite + '_idle_' + (((m.animT * 6) | 0) % 4);
    else key = m.sprite + (m.aggro ? '_run_' : '_idle_') + (((m.animT * 8) | 0) % 4);
    // [전쟁고취자] 강화 상태: 발밑 금빛 링
    if (m.buffT > 0) {
      const px = m.x * ZOOM - camX, py = m.y * ZOOM - camY + 4;
      ctx.strokeStyle = 'rgba(255,233,122,' + (0.4 + Math.sin(this.time * 9) * 0.2) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(px, py, 12, 5, 0, 0, 7); ctx.stroke();
    }
    spr(key, m.x, m.y, m.dir < 0, m.flash > 0 ? 0.5 : 1);
    if (m.gim) this.drawGimmickOverlay(ctx, camX, camY, m);
  }

  // 기믹 몹 텔레그래프: 라벨 + 상태별 오라/방패/스택 핍 — 기믹은 반드시 눈에 보여야 한다
  drawGimmickOverlay(ctx, camX, camY, m) {
    const px = m.x * ZOOM - camX, py = m.y * ZOOM - camY;
    // 이름 라벨
    ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
    ctx.fillStyle = '#000'; ctx.fillText(m.gimLabel, px + 1, py - 41);
    ctx.fillStyle = m.gimColor; ctx.fillText(m.gimLabel, px, py - 42);
    // [파수꾼] 정면 방패 호 (차단 각도와 동일)
    if (this.gimHas(m, 'sentinel')) {
      ctx.strokeStyle = 'rgba(143,224,255,0.9)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(px, py - 10, 17, m.faceA - 1.1, m.faceA + 1.1); ctx.stroke();
    }
    // [폭혼] 스택 핍 + 폭발 카운트다운 원
    if (this.gimHas(m, 'stacker')) {
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i < (m.stacks || 0) ? '#ff9b4a' : 'rgba(255,255,255,0.25)';
        ctx.beginPath(); ctx.arc(px - 8 + i * 8, py - 34, 3, 0, 7); ctx.fill();
      }
      if (m.armT > 0) {
        ctx.strokeStyle = 'rgba(255,155,74,' + (0.5 + Math.sin(this.time * 20) * 0.35) + ')';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(px, py - 10, 46 * ZOOM * (1 - m.armT / 0.9 * 0.5), 0, 7); ctx.stroke();
      }
    }
    // [전쟁고취자] 고취 범위 오라
    if (this.gimHas(m, 'buffer')) {
      ctx.strokeStyle = 'rgba(255,233,122,' + (m.pulseFx > 0 ? 0.7 : 0.22) + ')';
      ctx.lineWidth = m.pulseFx > 0 ? 3 : 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.arc(px, py - 10, TS * 5 * ZOOM * (m.pulseFx > 0 ? 1 - m.pulseFx : 1), 0, 7); ctx.stroke();
      ctx.setLineDash([]);
    }
    // [탐식귀] 흡수 오라 (폭주 시 붉게)
    if (this.gimHas(m, 'drainer')) {
      ctx.strokeStyle = m.enraged ? 'rgba(255,93,115,0.5)' : 'rgba(197,108,240,0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 5]);
      ctx.beginPath(); ctx.arc(px, py - 10, TS * 3.2 * ZOOM, 0, 7); ctx.stroke();
      ctx.setLineDash([]);
    }
    // [결계술사] 결계 버블(파랑) / 붕괴 직전 점멸(노랑)
    if (this.gimHas(m, 'warder')) {
      if (m.shielded) {
        ctx.strokeStyle = 'rgba(93,183,255,0.85)';
        ctx.fillStyle = 'rgba(93,183,255,0.14)';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(px, py - 10, 20, 0, 7); ctx.fill(); ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(255,233,122,' + (0.5 + Math.sin(this.time * 16) * 0.4) + ')';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(px, py - 10, 20, 0, 7); ctx.stroke();
      }
    }
    // [거울망령] 반사 태세: 은빛 회전 마름모
    if (this.gimHas(m, 'mirror') && m.mirrorOn) {
      ctx.strokeStyle = 'rgba(223,230,255,' + (0.6 + Math.sin(this.time * 12) * 0.3) + ')';
      ctx.lineWidth = 2.5;
      ctx.save();
      ctx.translate(px, py - 10);
      ctx.rotate(this.time * 2);
      ctx.beginPath();
      ctx.moveTo(0, -20); ctx.lineTo(20, 0); ctx.lineTo(0, 20); ctx.lineTo(-20, 0);
      ctx.closePath(); ctx.stroke();
      ctx.restore();
    }
    // [화약귀] 폭발 반경 상시 표시 + 불꽃
    if (this.gimHas(m, 'keg')) {
      ctx.strokeStyle = 'rgba(255,107,74,0.28)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 5]);
      ctx.beginPath(); ctx.arc(px, py - 10, 52 * ZOOM, 0, 7); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,180,60,' + (0.6 + Math.sin(this.time * 18) * 0.35) + ')';
      ctx.beginPath(); ctx.arc(px + 6, py - 32, 2.5, 0, 7); ctx.fill();
    }
    // 반격 파동 예고 (파수꾼/결계술사)
    if (m.novaT > 0) {
      const prog = 1 - m.novaT / 0.7;
      ctx.strokeStyle = 'rgba(255,93,115,' + (0.5 + Math.sin(this.time * 18) * 0.3) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(px, py - 10, m.novaR * ZOOM * (0.4 + prog * 0.6), 0, 7); ctx.stroke();
    }
  }

  drawPlayer(ctx, spr, camX, camY) {
    const p = this.p;
    const facingLeft = Math.cos(p.dir) < 0;
    let key;
    const sp = this.char.sprite;
    if (p.flash > 0 && ATLAS_MAP[sp + '_hit_0']) key = sp + '_hit_0';
    else if (sp === 'muddy') key = 'muddy_idle_' + (((p.animT * 6) | 0) % 4);
    else key = sp + (p.moving ? '_run_' : '_idle_') + (((p.animT * 8) | 0) % 4);
    spr(key, p.x, p.y, facingLeft, p.hurtT > 0 && ((p.animT * 12) | 0) % 2 === 0 ? 0.4 : 1);
    // 가시 [가시 움츠리기]: 보호막 표시
    if (this.curlT > 0) {
      ctx.strokeStyle = 'rgba(180,190,210,' + (0.4 + Math.sin(this.time * 10) * 0.2) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x * ZOOM - camX, p.y * ZOOM - camY - 8, 26, 0, 7); ctx.stroke();
    }
    // 태가 [사자후]: 광폭화 표시
    if (this.rageT > 0) {
      ctx.strokeStyle = 'rgba(255,120,40,' + (0.3 + Math.sin(this.time * 14) * 0.15) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x * ZOOM - camX, p.y * ZOOM - camY - 8, 30, 0, 7); ctx.stroke();
    }
    // 무기 표시
    if (p.weapon.kind === 'melee') {
      const fr = ATLAS_MAP[p.weapon.sprite];
      if (fr) {
        const swing = Math.max(0, p.atkT) / this.atkInterval();
        ctx.save();
        ctx.translate(p.x * ZOOM - camX, p.y * ZOOM - camY - 6);
        ctx.rotate(p.dir + Math.PI / 2 + (0.5 - swing) * 2.4);
        ctx.drawImage(atlasImg, fr[0], fr[1], fr[2], fr[3], 6, -fr[3] * 2, fr[2] * ZOOM, fr[3] * ZOOM);
        ctx.restore();
      }
    }
  }

  renderMinimap(ctx) {
    const d = this.d, p = this.p;
    if (!this._mini) {
      this._mini = document.createElement('canvas');
      this._mini.width = d.W; this._mini.height = d.H;
    }
    const mc = this._mini.getContext('2d');
    mc.clearRect(0, 0, d.W, d.H);
    for (let j = 0; j < d.H; j++) for (let i = 0; i < d.W; i++) {
      if (!this.explored[j][i]) continue;
      mc.fillStyle = d.grid[j][i] === 1 ? 'rgba(215,215,235,0.9)' : 'rgba(95,95,130,0.9)';
      mc.fillRect(i, j, 1, 1);
    }
    // 계단 (탐사한 경우만)
    const st = d.stairs;
    if (this.explored[st.y][st.x]) {
      mc.fillStyle = this.stairsLocked ? '#e0a030' : '#3ae0f0';
      mc.fillRect(st.x - 0.5, st.y - 0.5, 2, 2);
    }
    // 미개봉 상자 (탐사한 경우만 — 모리 [금속 탐지] 중에는 전부)
    const detect = this.detectT > 0;
    for (const ch of this.chests) {
      if (ch.opened) continue;
      const tx = (ch.x / TS) | 0, ty = (ch.y / TS) | 0;
      if (detect || this.explored[ty][tx]) { mc.fillStyle = '#ffe97a'; mc.fillRect(tx - 0.5, ty - 0.5, 1.6, 1.6); }
    }
    // 금속 탐지: 바닥 금화도 표시
    if (detect) {
      mc.fillStyle = '#ffd24a';
      for (const c of this.coins) {
        mc.fillRect((c.x / TS) | 0, (c.y / TS) | 0, 1, 1);
      }
    }
    // 하울링: 같은 방 안의 적 위치를 표시 (전체 맵이 아닌 플레이어가 있는 방으로 한정)
    if (this.howlT > 0) {
      const ptx = (p.x / TS) | 0, pty = (p.y / TS) | 0;
      const room = d.rooms.find(r => ptx >= r.x && ptx < r.x + r.w && pty >= r.y && pty < r.y + r.h);
      if (room) {
        mc.fillStyle = '#ff5050';
        for (const m of this.mobs) {
          if (m.dead) continue;
          const mtx = (m.x / TS) | 0, mty = (m.y / TS) | 0;
          if (mtx >= room.x && mtx < room.x + room.w && mty >= room.y && mty < room.y + room.h) {
            mc.fillRect(mtx - 0.5, mty - 0.5, 1.6, 1.6);
          }
        }
      }
    }
    // 정화의 제단 (탐사한 경우만)
    if (this.altar && !this.altar.used) {
      const tx = (this.altar.x / TS) | 0, ty = (this.altar.y / TS) | 0;
      if (this.explored[ty][tx]) { mc.fillStyle = '#7ae0ff'; mc.fillRect(tx - 0.5, ty - 0.5, 1.6, 1.6); }
    }
    // 업보의 화신 (항상 표시 — 경고)
    if (this.avatar && !this.avatar.dead) {
      mc.fillStyle = '#ff2d55';
      mc.fillRect((this.avatar.x / TS) - 1, (this.avatar.y / TS) - 1, 2, 2);
    }
    // 플레이어
    mc.fillStyle = '#5dff6a';
    mc.fillRect((p.x / TS) - 1, (p.y / TS) - 1, 2, 2);

    const size = 100;
    const mx = CW - size - 8, my = 104;
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#0a0a14';
    ctx.fillRect(mx - 3, my - 3, size + 6, size + 6);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this._mini, mx, my, size, size);
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.strokeRect(mx - 2.5, my - 2.5, size + 5, size + 5);
    ctx.restore();
  }

  renderDarkness(ctx, camX, camY, v) {
    const p = this.p;
    const visR = v.visR, rearR = v.rearR;
    // 5단계(원형 시야) 또는 드라코 초음파 중에는 360°
    const circular = v.circular || this.echoT > 0;
    if (!this._dark) { this._dark = document.createElement('canvas'); this._dark.width = CW; this._dark.height = CH; }
    const dc = this._dark.getContext('2d');
    dc.globalCompositeOperation = 'source-over';
    dc.clearRect(0, 0, CW, CH);
    // 업보가 깊을수록 어둠에 핏빛이 스민다
    dc.fillStyle = p.karmaStep >= 3 ? 'rgba(14,3,8,0.982)' : 'rgba(4,4,10,0.978)';
    dc.fillRect(0, 0, CW, CH);

    const px = p.x * ZOOM - camX, py = p.y * ZOOM - camY;
    const R = visR * ZOOM;

    // 시야 폴리곤: 레이캐스트 (+ 밝힌 타일을 탐사 기록에 마킹)
    const rays = 100;
    const pts = [];
    const halfA = v.halfAngle;
    const d = this.d, ex = this.explored;
    ex[(p.y / TS) | 0][(p.x / TS) | 0] = true;
    for (let i = 0; i <= rays; i++) {
      const a = (i / rays) * Math.PI * 2;
      const da = Math.atan2(Math.sin(a - p.dir), Math.cos(a - p.dir));
      const inCone = circular || Math.abs(da) <= halfA + 0.1;
      const step = TS / 2;
      let dist = 0, hit = R;
      const ca = Math.cos(a), sa = Math.sin(a);
      while (dist < R / ZOOM) {
        dist += step / 2;
        const wx = p.x + ca * dist, wy = p.y + sa * dist;
        const lit = inCone || dist < rearR;
        if (lit) {
          const tx = (wx / TS) | 0, ty = (wy / TS) | 0;
          if (ty >= 0 && ty < d.H && tx >= 0 && tx < d.W) ex[ty][tx] = true;
        }
        if (this.wallAt(wx, wy)) { hit = (dist + 6) * ZOOM; break; }
      }
      pts.push([px + ca * Math.min(hit, R), py + sa * Math.min(hit, R)]);
    }

    dc.globalCompositeOperation = 'destination-out';
    dc.save();
    dc.beginPath();
    dc.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts) dc.lineTo(x, y);
    dc.closePath();
    dc.clip();

    // 정면 부채꼴 광원 (5단계·드라코 초음파 중에는 360°)
    const g = dc.createRadialGradient(px, py, 6, px, py, R);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    dc.fillStyle = g;
    dc.beginPath();
    dc.moveTo(px, py);
    if (circular) dc.arc(px, py, R, 0, Math.PI * 2);
    else dc.arc(px, py, R, p.dir - halfA, p.dir + halfA);
    dc.closePath();
    dc.fill();

    // 후방 잔광
    const g2 = dc.createRadialGradient(px, py, 2, px, py, rearR * ZOOM);
    g2.addColorStop(0, 'rgba(255,255,255,0.75)');
    g2.addColorStop(1, 'rgba(255,255,255,0)');
    dc.fillStyle = g2;
    dc.beginPath(); dc.arc(px, py, rearR * ZOOM, 0, 7); dc.fill();
    dc.restore();

    // 랜턴 색감 오버레이
    ctx.drawImage(this._dark, 0, 0);
    // 은은한 비네트 + 빛 톤 (업보 3단계+: 핏빛으로 물든다)
    const warm = ctx.createRadialGradient(px, py, 4, px, py, R * 0.9);
    warm.addColorStop(0, p.karmaStep >= 3 ? 'rgba(255,80,70,0.12)' : 'rgba(255,200,110,0.10)');
    warm.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, CW, CH);
  }
}
