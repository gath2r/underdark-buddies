// ===== 게임 데이터 정의 (기획서 v0.4 + 캐릭터 도감 10종 기반) =====

const TIER_CAP = { C: 10, B: 20, A: 35, S: 50, SPECIAL: 1 };
const TIER_COLOR = { C: '#9fa8b0', B: '#5dbb63', A: '#4f9cf0', S: '#e8b53c', SPECIAL: '#c56cf0' };
const TIER_ORDER = ['C', 'B', 'A', 'S', 'SPECIAL'];

// 등급순(C→B→A→S→SPECIAL)으로 정렬된 캐릭터 목록
function getCharacterRoster() {
  return Object.keys(CHARACTERS)
    .map(id => CHARACTERS[id])
    .sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier));
}
const STAT_KEYS = ['hp', 'def', 'atk_melee', 'atk_ranged', 'gold_find', 'xp_find', 'vision', 'speed'];
const STAT_NAMES = {
  hp: '체력', def: '방어', atk_melee: '근접 공격', atk_ranged: '원거리 공격',
  gold_find: '골드 획득', xp_find: '업보 충전', vision: '시야', speed: '신속'
};

// capTier: SPECIAL 등급(가챠 대상 제외)이면서도 실제 스탯 캡은 S급으로 취급하고 싶을 때 사용
// (예: 시즌 한정 조각 보상 캐릭터 — 가챠 티어 롤에는 절대 등장하지 않되, 강화는 S급과 동일하게 허용)
function statCapForCharacter(char, stat) {
  if (stat === 'speed') return char.affinity === 'melee' ? 4 : 1;
  return TIER_CAP[char.capTier || char.tier];
}

function trainableStatKeys(char) {
  return STAT_KEYS.filter(k => k !== 'speed' || char.affinity === 'melee');
}

// 캐릭터 로스터 — character_profiles.md 도감 10종 + 챌린지 캐릭
const CHARACTERS = {
  tomi: {
    id: 'tomi', name: '토미', emoji: '🐰', tier: 'C', affinity: 'melee', sprite: 'tomi',
    desc: '속도감 있는 플레이의 활기찬 스타터 토끼.',
    passive: { name: '가벼운 발걸음', desc: '이동 속도 상시 +10%', type: 'light_step' },
    active: { name: '깡총 대시', desc: '바라보는 방향으로 무적 대시', cd: 6, type: 'dash' }
  },
  gasi: {
    id: 'gasi', name: '가시', emoji: '🦔', tier: 'C', affinity: 'melee', sprite: 'gasi',
    desc: '초보자를 위한 든든한 방어형 고슴도치.',
    passive: { name: '가시 갑옷', desc: '방어 +15%, 접촉 피해의 30% 반사', type: 'spike_armor' },
    active: { name: '가시 움츠리기', desc: '3초간 받는 피해 -80%, 주변 밀쳐내고 가시 발사', cd: 8, type: 'curl' }
  },
  tori: {
    id: 'tori', name: '토리', emoji: '🐿️', tier: 'C', affinity: 'ranged', sprite: 'tori',
    desc: '아이템 활용에 능한 보급대원 다람쥐.',
    passive: { name: '볼때기 주머니', desc: '보물상자 선택지 +1개 (4개)', type: 'cheek_pouch' },
    active: { name: '도토리 투척', desc: '적중한 적 1.5초 기절 + 추가 금화 드롭', cd: 4, type: 'acorn' }
  },
  mori: {
    id: 'mori', name: '모리', emoji: '🦡', tier: 'B', affinity: 'melee', sprite: 'mori',
    desc: '금화를 싹쓸이하는 자본주의 두더지. 파밍 종결자.',
    passive: { name: '알뜰살뜰', desc: '골드 획득 +35%, 최대 체력 -20%', type: 'greedy' },
    active: { name: '금속 탐지', desc: '5초간 모든 상자·금화가 미니맵에 표시', cd: 10, type: 'detect' }
  },
  draco: {
    id: 'draco', name: '드라코', emoji: '🦇', tier: 'B', affinity: 'ranged', sprite: 'draco',
    desc: '어둠이 무서운 유저를 위한 시야 특화 박쥐.',
    passive: { name: '어둠 속의 눈', desc: '랜턴 시야각 +30°, 업보 시야 페널티 완화', type: 'dark_eyes' },
    active: { name: '초음파 탐색', desc: '3초간 360° 시야 + 적 전체 슬로우', cd: 12, type: 'echo' }
  },
  roni: {
    id: 'roni', name: '로니', emoji: '🦝', tier: 'B', affinity: 'ranged', sprite: 'roni',
    desc: '상자깡을 사랑하는 도파민 중독 너구리.',
    passive: { name: '재활용 달인', desc: '보물상자 선택지 리롤 (판당 3회)', type: 'recycle' },
    active: { name: '정크 폭탄', desc: '폭발 + 금화를 끌어당기는 자석 블랙홀 생성', cd: 7, type: 'junk_bomb' }
  },
  nero: {
    id: 'nero', name: '네로', emoji: '🐈‍⬛', tier: 'A', affinity: 'melee', sprite: 'nero',
    desc: '어둠 속에서 기습하는 밤의 추적자 흑표범.',
    passive: { name: '야간 사냥꾼', desc: '눈치채지 못한 적 첫 타격은 무조건 치명타 (2배)', type: 'night_hunter' },
    active: { name: '그림자 습격', desc: '일직선 돌진 관통 베기. 처치 시 쿨타임 초기화', cd: 8, type: 'shadow_dash' }
  },
  feni: {
    id: 'feni', name: '페니', emoji: '🦊', tier: 'A', affinity: 'ranged', sprite: 'feni',
    desc: '어둠을 화염으로 태우는 화염 원소 여우.',
    passive: { name: '잔불 여운', desc: '발사체 명중 지점에 2초간 불바다 생성', type: 'ember' },
    active: { name: '플레어 서클', desc: '전방 부채꼴 화염 방사 + 넉백', cd: 10, type: 'flare' }
  },
  taiga: {
    id: 'taiga', name: '태가', emoji: '🐯', tier: 'S', affinity: 'melee', sprite: 'taiga',
    desc: '물량을 힘으로 박살 내는 백두산 호랑이.',
    passive: { name: '일격필살', desc: '근접 범위 1.5배, 처치한 적이 폭발해 연쇄 피해', type: 'apex' },
    active: { name: '사자후', desc: '모든 적 3초 기절 + 5초간 공격 속도 2배', cd: 15, type: 'roar' }
  },
  olly: {
    id: 'olly', name: '올리', emoji: '🦉', tier: 'S', affinity: 'ranged', sprite: 'olly',
    desc: '어두울수록 강해지는 밤의 현자 올빼미.',
    passive: { name: '리버스 비전', desc: '업보 단계당 원거리 공격 +12.5% (최대 +50%)', type: 'reverse_vision' },
    active: { name: '환영의 깃털', desc: '부메랑 깃털 폭풍 — 경로의 안개를 영구히 밝힘', cd: 12, type: 'feather' }
  },
  lumi: {
    id: 'lumi', name: '루미', emoji: '✨', tier: 'S', affinity: 'ranged', sprite: 'lumi',
    desc: '스스로 빛나는 몸으로 던전을 밝히는 반딧불이.',
    passive: { name: '은은한 발광', desc: '360도 전방위 시야 확보 (대신 시야 반경 -18%)', type: 'lumi_glow' },
    active: { name: '라이트버스트', desc: '4초간 주변을 밝히고 모든 적을 슬로우 + 어그로', cd: 11, type: 'lumi_flash' }
  },
  dochi: {
    id: 'dochi', name: '도치', emoji: '🦔', tier: 'B', affinity: 'melee', sprite: 'dochi',
    desc: '가시가 유난히 억센 베테랑 고슴도치.',
    passive: { name: '강화 가시 갑옷', desc: '방어 +15%, 접촉 피해의 30% 반사', type: 'spike_armor' },
    active: { name: '가시 응축', desc: '3초간 받는 피해 -80%, 주변 밀쳐내고 가시 발사', cd: 8, type: 'curl' }
  },
  pinko: {
    id: 'pinko', name: '핑코', emoji: '🐷', tier: 'C', affinity: 'melee', sprite: 'pinko',
    desc: '금화 냄새를 기가 막히게 맡는 욕심쟁이 돼지.',
    passive: { name: '돼지 저금통', desc: '골드 획득 +35%, 최대 체력 -20%', type: 'greedy' },
    active: { name: '트러플 탐지', desc: '5초간 모든 상자·금화가 미니맵에 표시', cd: 10, type: 'detect' }
  },
  dondon: {
    id: 'dondon', name: '돈돈', emoji: '🐗', tier: 'A', affinity: 'melee', sprite: 'dondon',
    desc: '돌진 한 방으로 전열을 무너뜨리는 우직한 멧돼지.',
    passive: { name: '돌격 근성', desc: '근접 범위 1.5배, 처치한 적이 폭발해 연쇄 피해', type: 'apex' },
    active: { name: '보어 브레이크', desc: '전방으로 강하게 돌진하며 경로의 적에게 큰 피해', cd: 9, type: 'boar_dash' }
  },
  bori: {
    id: 'bori', name: '보리', emoji: '🐕', tier: 'A', affinity: 'melee', sprite: 'bori',
    desc: '붉은 스카프를 맨 파수견 시바견. 하울링으로 같은 방의 적 기척을 미니맵에 새긴다.',
    passive: { name: '예민한 감각', desc: '눈치채지 못한 적 첫 타격은 무조건 치명타 (2배)', type: 'night_hunter' },
    active: { name: '하울링', desc: '같은 방 안의 적 위치를 잠시 미니맵에 표시', cd: 6, type: 'howl' }
  },
  leon: {
    id: 'leon', name: '레온', emoji: '🦁', tier: 'S', affinity: 'melee', sprite: 'leon',
    desc: '위엄 넘치는 포효로 던전을 호령하는 백수의 왕.',
    passive: { name: '포식자의 기척', desc: '눈치채지 못한 적 첫 타격은 무조건 치명타 (2배)', type: 'night_hunter' },
    active: { name: '백수의 포효', desc: '모든 적 3초 기절 + 5초간 공격 속도 2배', cd: 15, type: 'roar' }
  },
  weakest_one: {
    id: 'weakest_one', name: '가장 약한 자', emoji: '💀', tier: 'SPECIAL', affinity: 'melee', sprite: 'muddy',
    desc: '전 스탯 1 고정 · 강화 불가. 리더보드 명예 도전 전용.',
    passive: { name: '무(無)', desc: '아무 것도 없다. 오직 실력뿐.', type: 'none' },
    active: { name: '없음', desc: '기술조차 없다.', cd: 0, type: 'none' },
    untrainable: true
  },
  // 시즌2 한정 보상 캐릭터 — 정체불명의 조각 10종을 모두 모아야 해금된다 (가챠 티켓 뽑기 풀에는 등장하지 않음).
  // sprite 'karon'은 아틀라스에 이미 포함돼 있으나 어떤 캐릭터도 사용하지 않던 여분 스프라이트를 재사용한 것.
  amaltheia: {
    id: 'amaltheia', name: '아이기스', emoji: '🐐', tier: 'SPECIAL', capTier: 'S', affinity: 'melee', sprite: 'karon',
    desc: '신의 권능을 이어받은 아이기스의 염소. 시즌2 하드코어의 증표 — 정체불명의 조각 10개를 모두 모은 자에게만 강림한다.',
    passive: { name: '아이기스의 가호', desc: '방어 +15%, 접촉 피해의 30% 반사', type: 'spike_armor' },
    active: { name: '신벌의 포효', desc: '모든 적 3초 기절 + 5초간 공격 속도 2배', cd: 15, type: 'roar' },
    season2Exclusive: true
  }
};

// ===== 시즌2 한정 조각 시스템 =====
// 하드코어 10층 클리어(캐릭터 무관) 때마다 1~10 중 완전 랜덤 조각 1개를 획득한다 (중복 보정 없음).
// 10종을 모두 모으면 즉시 시즌2 한정 캐릭터(아이기스)가 해금된다.
// 시즌 종료 시 SEASON2_EVENT_ACTIVE를 false로 바꾸면 신규 조각 획득만 차단되고,
// 이미 모은 조각·이미 해금된 캐릭터는 그대로 유지된다 (복각/재획득 없음).
const SEASON2_EVENT_ACTIVE = true;
const SEASON2_CHAR_ID = 'amaltheia';
const SEASON2_FRAGMENT_COUNT = 10;
const SEASON2_FRAGMENTS = Array.from({ length: SEASON2_FRAGMENT_COUNT }, (_, i) => ({
  id: String(i + 1), name: `정체불명의 조각 ${i + 1}`, icon: '🧩'
}));

// 하드코어 10층 클리어 시 지급할 조각 ID를 1~10 중 완전 랜덤으로 뽑는다.
function rollSeason2Fragment() {
  return SEASON2_FRAGMENTS[(Math.random() * SEASON2_FRAGMENT_COUNT) | 0].id;
}

// fragments(id -> 보유 개수) 객체가 10종을 모두 포함하는지 검사
function season2SetComplete(fragments) {
  return SEASON2_FRAGMENTS.every(f => (fragments && fragments[f.id] || 0) > 0);
}

// 몹 정의 (스프라이트 키, 기본 스탯)
const MOB_TYPES = {
  bat:        { sprite: 'bat', anim: 'fly', hp: 4,  dmg: 3, speed: 46, xp: 2, gold: 1, r: 5, fly: true },
  tiny_zombie:{ sprite: 'tiny_zombie', hp: 6,  dmg: 4, speed: 22, xp: 3, gold: 2, r: 5 },
  skelet:     { sprite: 'skelet', hp: 9,  dmg: 5, speed: 30, xp: 4, gold: 2, r: 6 },
  zombie:     { sprite: 'zombie', idleOnly: true, hp: 14, dmg: 6, speed: 18, xp: 5, gold: 3, r: 6 },
  ice_zombie: { sprite: 'ice_zombie', idleOnly: true, hp: 16, dmg: 7, speed: 24, xp: 6, gold: 3, r: 6 },
  goblin:     { sprite: 'goblin', hp: 12, dmg: 6, speed: 40, xp: 5, gold: 4, r: 5 },
  imp:        { sprite: 'imp', hp: 10, dmg: 7, speed: 44, xp: 6, gold: 4, r: 5 },
  swampy:     { sprite: 'swampy', idleOnly: true, hp: 20, dmg: 8, speed: 20, xp: 7, gold: 4, r: 6 },
  masked_orc: { sprite: 'masked_orc', hp: 24, dmg: 9, speed: 34, xp: 9, gold: 6, r: 7 },
  orc_warrior:{ sprite: 'orc_warrior', hp: 30, dmg: 10, speed: 30, xp: 10, gold: 7, r: 7 },
  big_zombie: { sprite: 'big_zombie', hp: 55, dmg: 12, speed: 16, xp: 16, gold: 10, r: 12, big: true },
  chort:      { sprite: 'chort', hp: 26, dmg: 11, speed: 46, xp: 12, gold: 8, r: 7 }
};

// 층별 몹 스폰 테이블
function floorMobPool(f) {
  if (f <= 2) return ['bat', 'tiny_zombie', 'skelet'];
  if (f === 3) return ['bat', 'tiny_zombie', 'skelet', 'zombie'];
  if (f <= 5) return ['bat', 'skelet', 'zombie', 'goblin'];
  if (f <= 7) return ['skelet', 'zombie', 'ice_zombie', 'goblin', 'imp'];
  if (f <= 9) return ['zombie', 'ice_zombie', 'imp', 'swampy', 'masked_orc', 'chort'];
  return ['ice_zombie', 'imp', 'masked_orc', 'orc_warrior', 'chort', 'big_zombie'];
}

// 층별 중간보스 (계단 수문장)
const MINIBOSSES = ['masked_orc', 'orc_shaman', 'necromancer', 'ogre', 'wogol', 'big_zombie', 'orc_warrior', 'chort', 'ogre'];
const BOSS_DEFS = {
  masked_orc: { sprite: 'masked_orc', hp: 60, dmg: 10, speed: 36, shoot: false },
  orc_shaman: { sprite: 'orc_shaman', hp: 70, dmg: 9, speed: 28, shoot: true },
  necromancer:{ sprite: 'necromancer', idleOnly: true, hp: 90, dmg: 10, speed: 26, shoot: true, summon: 'skelet' },
  ogre:       { sprite: 'ogre', hp: 130, dmg: 14, speed: 24, big: true },
  wogol:      { sprite: 'wogol', hp: 110, dmg: 12, speed: 42 },
  big_zombie: { sprite: 'big_zombie', hp: 170, dmg: 14, speed: 18, big: true },
  orc_warrior:{ sprite: 'orc_warrior', hp: 150, dmg: 13, speed: 34 },
  chort:      { sprite: 'chort', hp: 140, dmg: 14, speed: 48 },
  big_demon:  { sprite: 'big_demon', hp: 420, dmg: 18, speed: 30, big: true, shoot: true, final: true }
};

// ===== 하드코어 전용 층별 기믹 몹 =====
// 각 층마다 '읽고 대응해야 하는' 기믹 몹이 결정적으로 스폰된다.
// 기믹 실패 피해는 방어 무시 + 최대 HP 비례 — 풀강 캐릭터도 기믹을 무시하면 죽는다.
const HC_GIMMICK_DEFS = {
  // 1F 방향/위치: 정면 방패는 모든 피해 차단, 등 뒤가 약점. 방패에 3번 막히면 반격 파동
  sentinel:   { label: '파수꾼', color: '#8fe0ff', sprite: 'masked_orc', hp: 34, dmg: 9, speed: 30, r: 7, xp: 14, gold: 12 },
  // 2F 히트스톱/폭발 스택: 3번 맞으면 폭발 카운트다운 — 물러서지 않으면 대미지, 주변 적도 휘말린다
  stacker:    { label: '폭혼', color: '#ff9b4a', sprite: 'imp', hp: 26, dmg: 8, speed: 40, r: 6, xp: 14, gold: 12 },
  // 3F 우선순위: 주변 아군을 강화·회복시키며 거리를 벌린다 — 먼저 처치해야 한다
  buffer:     { label: '전쟁고취자', color: '#ffe97a', sprite: 'necromancer', idleOnly: true, hp: 22, dmg: 6, speed: 34, r: 6, xp: 16, gold: 14 },
  // 4F 지형/공간 압박: 플레이어 발밑에 가시밭을 심는다 (예고 원 → 활성화)
  vinekeeper: { label: '가시덩굴지기', color: '#7dffa0', sprite: 'swampy', idleOnly: true, hp: 30, dmg: 8, speed: 22, r: 6, xp: 16, gold: 14 },
  // 5F 자원 압박: 근처에서 골드·업보를 훔치고, 바닥 금화·업보 결정을 먹어 회복/폭주
  drainer:    { label: '탐식귀', color: '#c56cf0', sprite: 'zombie', idleOnly: true, hp: 36, dmg: 8, speed: 26, r: 7, xp: 18, gold: 16 },
  // 6F 조건부 실드: 결계(파랑) 중 무적, 붕괴(노랑) 순간에만 피해 — 결계에 3번 막히면 반격 파동
  warder:     { label: '결계술사', color: '#5db7ff', sprite: 'orc_shaman', hp: 30, dmg: 9, speed: 28, r: 6, xp: 18, gold: 16 },
  // 7F 반사: 반사 태세(은빛) 중 공격하면 피해가 무효화되고 방어 무시 반사 피해가 돌아온다
  mirror:     { label: '거울망령', color: '#dfe6ff', sprite: 'wogol', hp: 34, dmg: 10, speed: 36, r: 6, xp: 20, gold: 18 },
  // 8F 복합: 파수꾼 방패 + 폭혼 스택을 동시에 지닌 정예
  chaos:      { label: '혼돈기사', color: '#ff5d73', sprite: 'orc_warrior', hp: 44, dmg: 11, speed: 32, r: 7, xp: 24, gold: 22, combo: ['sentinel', 'stacker'] },
  // 9F 역이용: 접촉하거나 죽으면 대폭발 — 플레이어도 아프지만 적들에게는 치명적 (유인해 터뜨려라)
  keg:        { label: '화약귀', color: '#ff6b4a', sprite: 'goblin', hp: 20, dmg: 6, speed: 44, r: 6, xp: 14, gold: 14 }
};

// 층별 기믹 몹 스폰 테이블 (하드코어 1~10F)
const HC_FLOOR_GIMMICKS = {
  1: ['sentinel', 'sentinel'],
  2: ['stacker', 'stacker'],
  3: ['buffer', 'buffer'],
  4: ['vinekeeper', 'vinekeeper', 'sentinel'],
  5: ['drainer', 'drainer', 'stacker'],
  6: ['warder', 'warder', 'buffer'],
  7: ['mirror', 'mirror', 'warder'],
  8: ['chaos', 'chaos', 'mirror'],
  9: ['keg', 'keg', 'keg', 'buffer'],
  10: ['sentinel', 'stacker', 'buffer', 'warder', 'mirror', 'keg']
};

// 층 진입 시 HUD에 상시 표시되는 기믹 안내 (기믹은 반드시 읽을 수 있어야 한다)
const HC_FLOOR_HINTS = {
  1: '☠️ 1F 기믹 — 파수꾼: 정면 방패는 못 뚫는다. 등 뒤를 노려라',
  2: '☠️ 2F 기믹 — 폭혼: 3번 때리면 폭발한다. 핍이 차면 물러서라',
  3: '☠️ 3F 기믹 — 전쟁고취자: 아군을 강화한다. 나팔수부터 처치하라',
  4: '☠️ 4F 기믹 — 가시덩굴지기: 발밑에 가시밭을 심는다. 예고 원을 피하라',
  5: '☠️ 5F 기믹 — 탐식귀: 골드·업보를 훔친다. 금화를 먹기 전에 처치하라',
  6: '☠️ 6F 기믹 — 결계술사: 결계가 깨지는 순간(노란빛)에만 공격하라. 이후 보스도 반격 태세를 쓴다',
  7: '☠️ 7F 기믹 — 거울망령: 반사 태세(은빛) 중 공격하면 되돌아온다',
  8: '☠️ 8F 기믹 — 혼돈기사: 방패+폭발 복합. 뒤를 노리되 3타 후 물러서라',
  9: '☠️ 9F 기믹 — 화약귀: 죽으면 대폭발. 적 무리로 유인해 터뜨려라',
  10: '☠️ 10F — 모든 기믹이 뒤섞였다. 보스의 분노 파동(붉은 원)도 조심하라'
};

// ===== 업보(Karma) 시스템 =====
// 단계별: 공격 배율 / 최대 HP 보너스 / 시야 거리 배율 / 시야각 배율 (기준각 대비)
const KARMA_MAX_STEP = 5;
const KARMA_STEPS = [
  { dmg: 1.0, hp: 0,    dist: 1.00, angle: 1.0 },      // 0단계: 재앙 없음
  { dmg: 1.2, hp: 0.15, dist: 0.85, angle: 75 / 90 },  // 1단계: 등불 흔들림
  { dmg: 1.5, hp: 0.30, dist: 0.70, angle: 60 / 90 },  // 2단계: 일반 몹 감지 +20%
  { dmg: 2.0, hp: 0.50, dist: 0.50, angle: 40 / 90 },  // 3단계: 적 접촉 범위 증가
  { dmg: 3.0, hp: 0.80, dist: 0.30, angle: 20 / 90 },  // 4단계: 암적색 안개 + 경고
  { dmg: 5.0, hp: 1.20, dist: 0,    angle: 0 }         // 5단계: 인접 1칸 원형 시야 + 업보의 화신
];
// 각 단계를 올리는 데 필요한 업보 게이지
const KARMA_NEED = [30, 55, 90, 140, 200];
const KARMA_STEP_TEXT = [
  '',
  '업보가 몸에 스며든다...',
  '어둠이 그대를 주시한다',
  '시야가 좁아진다... 하지만 힘이 넘친다',
  '⚠️ 어둠이 그대를 삼키기 직전이다',
  '☠️ 업보의 화신이 깨어났다!!'
];

// 보물상자 스킬 풀 (그 판 한정)
// 층별로 등장 풀이 달라지고, 같은 계열이 연속 반복되지 않도록 카테고리/층 태그를 부여한다.
// 스택 상한 정책: 공격력/공속/이속 계열은 관대하게, 흡혈은 저상한(2) 유지
const CHEST_SKILLS = [
  // 초반 핵심 공격
  { id: 'power', name: '완력', desc: '공격력 +20%', max: 8, cat: 'attack', minFloor: 1, maxFloor: 5, weight: 1.15 },
  { id: 'haste', name: '공격 가속', desc: '공격 속도 +15%', max: 8, cat: 'attack', minFloor: 1, maxFloor: 5, weight: 1.15 },
  { id: 'close_combat', name: '근접 숙련', desc: '근접 무기 피해 +18%', max: 5, cat: 'attack', minFloor: 1, maxFloor: 6 },
  { id: 'deadeye', name: '명사수', desc: '원거리 무기 피해 +18%', max: 5, cat: 'attack', minFloor: 1, maxFloor: 6 },
  { id: 'purity', name: '청정 의지', desc: '업보 0~1단계일 때 공격력 +12%', max: 4, cat: 'attack', minFloor: 1, maxFloor: 7 },
  { id: 'giant', name: '거인의 팔', desc: '근접 공격 범위 +10%', max: 4, cat: 'attack', minFloor: 2, maxFloor: 7 },

  // 중반 공격 전환점
  { id: 'crit', name: '급소 노리기', desc: '치명타 확률 +10% (피해 2배)', max: 5, cat: 'attack', minFloor: 3, maxFloor: 9 },
  { id: 'pierce', name: '관통 화살', desc: '발사체가 적 1명을 관통', max: 5, cat: 'attack', minFloor: 3, maxFloor: 10 },
  { id: 'multishot', name: '더블 샷', desc: '원거리 발사체 +1 (부채꼴)', max: 4, cat: 'attack', minFloor: 4, maxFloor: 10 },
  { id: 'frost', name: '서리 칼날', desc: '명중한 적 이동 속도 -20% (1.5초)', max: 2, cat: 'attack', minFloor: 3, maxFloor: 9 },
  { id: 'ambush', name: '기습 본능', desc: '체력이 가득 찬 적에게 주는 피해 +25%', max: 4, cat: 'attack', minFloor: 4, maxFloor: 10 },
  { id: 'boss_hunter', name: '거인 사냥꾼', desc: '보스에게 주는 피해 +20%', max: 4, cat: 'attack', minFloor: 4, maxFloor: 10 },

  // 후반 공격 피니셔
  { id: 'blade', name: '회전 칼날', desc: '주위를 도는 칼날 +1', max: 6, cat: 'attack', minFloor: 5, weight: 1.15 },
  { id: 'fire_wall', name: '화염 장벽', desc: '몸 주위 화염 고리 (초당 피해)', max: 5, cat: 'attack', minFloor: 5, weight: 1.15 },
  { id: 'execution', name: '처형자', desc: '체력 50% 이하 적에게 주는 피해 +30%', max: 4, cat: 'attack', minFloor: 6 },
  { id: 'berserk', name: '광전사의 피', desc: '잃은 체력 비례 공격력 증가', max: 4, cat: 'attack', minFloor: 6 },
  { id: 'blade_mastery', name: '칼날 궤도술', desc: '회전 칼날 피해와 궤도 반경 강화', max: 4, cat: 'attack', minFloor: 7 },
  { id: 'inferno', name: '잿불 폭주', desc: '화염 장벽 피해 +30%, 발동 간격 단축', max: 4, cat: 'attack', minFloor: 7 },
  { id: 'longshot', name: '장사정', desc: '발사체 지속시간 증가, 고레벨부터 추가 관통', max: 4, cat: 'attack', minFloor: 6 },
  { id: 'omen', name: '흉조 공명', desc: '업보 3단계 이상일 때 공격력 +10%', max: 5, cat: 'attack', minFloor: 6 },

  // 초반 생존
  { id: 'swift', name: '신속', desc: '이동 속도 +12%', max: 6, cat: 'defense', minFloor: 1, maxFloor: 6 },
  { id: 'tough', name: '강골', desc: '최대 HP +15 및 즉시 회복', max: 6, cat: 'defense', minFloor: 1, maxFloor: 7, weight: 1.1 },
  { id: 'armor', name: '철벽', desc: '방어 +2', max: 5, cat: 'defense', minFloor: 1, maxFloor: 7 },
  { id: 'regen', name: '재생', desc: '초당 HP 0.2 회복', max: 3, cat: 'defense', minFloor: 1, maxFloor: 7 },
  { id: 'dodge', name: '곡예사', desc: '피격 회피 확률 +8%', max: 3, cat: 'defense', minFloor: 2, maxFloor: 8 },
  { id: 'vampire', name: '흡혈', desc: '처치 시 HP 1 회복', max: 2, cat: 'defense', minFloor: 2, maxFloor: 8 },
  { id: 'soul_drain', name: '혼 흡수', desc: '업보 결정 흡수 시 HP 2 회복', max: 4, cat: 'defense', minFloor: 1, maxFloor: 8 },

  // 중후반 생존
  { id: 'thorns', name: '가시 갑주', desc: '접촉 피해의 20% 반사', max: 3, cat: 'defense', minFloor: 3, maxFloor: 10 },
  { id: 'bulwark', name: '방진 태세', desc: '받는 피해 -7%', max: 4, cat: 'defense', minFloor: 4 },
  { id: 'second_wind', name: '세컨드 윈드', desc: '체력 40% 이하일 때 초당 HP 0.6 추가 회복', max: 3, cat: 'defense', minFloor: 4 },
  { id: 'focus_guard', name: '만전 태세', desc: '체력이 가득 차 있으면 받는 피해 -10%', max: 4, cat: 'defense', minFloor: 6 },
  { id: 'sanctuary', name: '성역 각인', desc: '정화의 제단 사용 시 체력 회복 및 짧은 무적', max: 3, cat: 'defense', minFloor: 6 },

  // 초중반 유틸
  { id: 'lantern', name: '랜턴 기름', desc: '이번 런 시야 반경 +1칸', max: 3, cat: 'utility', minFloor: 1, maxFloor: 6 },
  { id: 'farsight', name: '측광 렌즈', desc: '시야 각도 +10°', max: 4, cat: 'utility', minFloor: 1, maxFloor: 8 },
  { id: 'gold_up', name: '황금 감각', desc: '골드 획득 +15%', max: 5, cat: 'utility', minFloor: 1, maxFloor: 9 },
  { id: 'xp_up', name: '업보석', desc: '업보 충전량 +15%', max: 5, cat: 'utility', minFloor: 2, maxFloor: 9 },
  { id: 'magnet', name: '동전 자석', desc: '골드 획득 반경 +40%', max: 3, cat: 'utility', minFloor: 1, maxFloor: 7 },
  { id: 'scavenger', name: '전리품 회수', desc: '골드 획득 시 액티브 쿨타임 0.35초 감소', max: 3, cat: 'utility', minFloor: 3, maxFloor: 10 },
  { id: 'rush', name: '사냥 탄력', desc: '처치 후 잠시 이동 속도 +7%', max: 4, cat: 'utility', minFloor: 4, maxFloor: 10 },

  // 후반 유틸
  { id: 'soul_magnet', name: '혼 끌개', desc: '업보 결정이 근처에서 빨려온다', max: 3, cat: 'utility', minFloor: 5 },
  { id: 'plunder', name: '약탈 감각', desc: '보스 처치 골드 +25%', max: 4, cat: 'utility', minFloor: 6 }
];

function floorSkillPool(f) {
  let pool = CHEST_SKILLS.filter(sk => (sk.minFloor || 1) <= f && (sk.maxFloor || 99) >= f);
  if (pool.length < 10) {
    pool = CHEST_SKILLS.filter(sk => (sk.minFloor || 1) <= f + 1 && (sk.maxFloor || 99) >= f - 1);
  }
  return pool;
}

// 층별 무기 보상 풀 — 깊이 내려갈수록 상위 배율 무기가 등장
const WEAPON_TIERS = [
  { minFloor: 1, weapons: [
    { name: '단검', sprite: 'weapon_knife', kind: 'melee', mult: 1.15 },
    { name: '기사의 검', sprite: 'weapon_knight_sword', kind: 'melee', mult: 1.3 },
    { name: '도끼', sprite: 'weapon_axe', kind: 'melee', mult: 1.35 },
    { name: '청동 장창', sprite: 'weapon_spear', kind: 'melee', mult: 1.28 },
    { name: '사냥 활', sprite: 'weapon_bow', kind: 'ranged', mult: 1.2 },
    { name: '강궁', sprite: 'weapon_bow_2', kind: 'ranged', mult: 1.3 },
    { name: '수습 지팡이', sprite: 'weapon_red_magic_staff', kind: 'ranged', mult: 1.22 }
  ]},
  { minFloor: 4, weapons: [
    { name: '카타나', sprite: 'weapon_katana', kind: 'melee', mult: 1.5 },
    { name: '장창', sprite: 'weapon_spear', kind: 'melee', mult: 1.55 },
    { name: '전투 망치', sprite: 'weapon_hammer', kind: 'melee', mult: 1.6 },
    { name: '백은 검', sprite: 'weapon_regular_sword', kind: 'melee', mult: 1.48 },
    { name: '홍옥 지팡이', sprite: 'weapon_red_magic_staff', kind: 'ranged', mult: 1.55 },
    { name: '주목 장궁', sprite: 'weapon_bow', kind: 'ranged', mult: 1.48 },
    { name: '정예 강궁', sprite: 'weapon_bow_2', kind: 'ranged', mult: 1.5 },
    { name: '사냥꾼의 마법봉', sprite: 'weapon_green_magic_staff', kind: 'ranged', mult: 1.52 }
  ]},
  { minFloor: 7, weapons: [
    { name: '애니메 검', sprite: 'weapon_anime_sword', kind: 'melee', mult: 1.8 },
    { name: '호화로운 검', sprite: 'weapon_lavish_sword', kind: 'melee', mult: 1.9 },
    { name: '학살자 도끼', sprite: 'weapon_axe', kind: 'melee', mult: 1.86 },
    { name: '귀족 장창', sprite: 'weapon_spear', kind: 'melee', mult: 1.82 },
    { name: '비취 지팡이', sprite: 'weapon_green_magic_staff', kind: 'ranged', mult: 1.85 },
    { name: '명궁의 활', sprite: 'weapon_bow', kind: 'ranged', mult: 1.8 },
    { name: '룬 장궁', sprite: 'weapon_bow_2', kind: 'ranged', mult: 1.88 },
    { name: '혈옥 지팡이', sprite: 'weapon_red_magic_staff', kind: 'ranged', mult: 1.9 }
  ]},
  { minFloor: 10, weapons: [
    { name: '황금 검', sprite: 'weapon_golden_sword', kind: 'melee', mult: 2.2 },
    { name: '왕실 대검', sprite: 'weapon_lavish_sword', kind: 'melee', mult: 2.12 },
    { name: '오우거 파쇄 망치', sprite: 'weapon_hammer', kind: 'melee', mult: 2.35 },
    { name: '용골 장창', sprite: 'weapon_spear', kind: 'melee', mult: 2.18 },
    { name: '대마법사 지팡이', sprite: 'weapon_red_magic_staff', kind: 'ranged', mult: 2.3 },
    { name: '비취 폭풍봉', sprite: 'weapon_green_magic_staff', kind: 'ranged', mult: 2.22 },
    { name: '용사냥꾼의 활', sprite: 'weapon_bow_2', kind: 'ranged', mult: 2.2 },
    { name: '성광 장궁', sprite: 'weapon_bow', kind: 'ranged', mult: 2.15 }
  ]}
];

// 현재 층에서 등장 가능한 무기 풀: 현재 티어 전체 + 직전 티어 상위권 일부
function floorWeaponPool(f) {
  let idx = 0;
  for (let i = 0; i < WEAPON_TIERS.length; i++) if (f >= WEAPON_TIERS[i].minFloor) idx = i;
  const pool = WEAPON_TIERS[idx].weapons.slice();
  if (idx > 0) pool.push(...WEAPON_TIERS[idx - 1].weapons.slice(-4));
  if (idx > 1) pool.push(...WEAPON_TIERS[idx - 2].weapons.slice(-2));
  return pool;
}

// 로비 유물 (영구) — GDD 추가 사양: 유물 등급 체계 및 유물 15종
// 등급: D(낡은/Worn) < C(평범한/Common) < B(정교한/Refined) < A(심연의/Abyssal) < S(초월적인/Ancient)
const RELIC_TIER_ORDER = ['D', 'C', 'B', 'A', 'S'];
const RELIC_TIER_LABEL = { D: '낡은', C: '평범한', B: '정교한', A: '심연의', S: '초월적인' };
const RELIC_TIER_COLOR = { D: '#8a8f98', C: '#5dbb63', B: '#4f9cf0', A: '#9b5de5', S: '#e8b53c' };
const RELIC_MAX_EQUIP = 3;

const RELICS = [
  // [D] 낡은 유물
  { id: 'worn_battery', tier: 'D', name: '낡은 건전지', icon: '🔋', desc: '게임 시작 후 최초 3분간 시야 거리 +15% (이후 원래대로)' },
  { id: 'rusty_pocketknife', tier: 'D', name: '낡은 주머니칼', icon: '🔪', desc: '기본 근접·원거리 공격력 +5%' },
  { id: 'tattered_backpack', tier: 'D', name: '찢어진 배낭', icon: '🎒', desc: '골드 획득 시 10% 확률로 +1G 추가 적립' },
  { id: 'cracked_monocle', tier: 'D', name: '금 간 외눈 렌즈', icon: '🧐', desc: '기본 시야 거리 +8%' },
  { id: 'patched_kneepad', tier: 'D', name: '덧댄 무릎보호대', icon: '🦵', desc: '최대 HP +6' },
  { id: 'chipped_magnet', tier: 'D', name: '깨진 자철석', icon: '🧲', desc: '골드 자석 범위 +25%' },
  { id: 'soot_charm', tier: 'D', name: '그을린 부적', icon: '🪬', desc: '업보 획득량 -5%' },
  // [C] 평범한 유물
  { id: 'mil_lantern', tier: 'C', name: '군용 손전등', icon: '🔦', desc: '기본 시야각 +15°' },
  { id: 'leather_runners', tier: 'C', name: '가죽 달리기 슈즈', icon: '👟', desc: '이동 속도 +8%' },
  { id: 'sturdy_strap', tier: 'C', name: '튼튼한 가죽끈', icon: '🎗️', desc: '피격 시 경직 지속시간 -50%' },
  // [B] 정교한 유물
  { id: 'miners_dynamite', tier: 'B', name: '탐광용 다이너마이트', icon: '🧨', desc: '액티브 스킬 시전 시 정면 2칸 이내 부술 수 있는 벽 즉시 파괴' },
  { id: 'purifying_coin', tier: 'B', name: '정화의 은화', icon: '🪙', desc: '업보 획득량 -15%' },
  { id: 'pocket_compass', tier: 'B', name: '소형 자석 나침반', icon: '🧭', desc: '매 층 시작 시 3초간 정화의 제단 방향 화살표 표시' },
  // [A] 심연의 유물
  { id: 'void_blindfold', tier: 'A', name: '맹인의 검은 안대', icon: '🖤', desc: '시야 거리·각도 각각 -30%, 대신 모든 피해 +35%' },
  { id: 'bell_nonviolence', tier: 'A', name: '불살의 방울', icon: '🔔', desc: '적을 1명도 처치하지 않은 동안 이동속도 +20%, 자석 범위 +100% (첫 처치 시 이번 판 한정 영구 소멸)' },
  { id: 'demonic_ledger', tier: 'A', name: '악마의 영혼 계약서', icon: '📜', desc: '사망 시 이번 판 골드의 50%를 소각하고 HP 1로 1회 부활' },
  // [S] 초월적인 유물 — 랜덤 상자로는 절대 나오지 않는다. 지정된 캐릭터로 하드코어 10층을 클리어하면 즉시 해금/지급된다.
  { id: 'tomi_mooncarrot_medal', tier: 'S', name: '달빛 당근 메달', icon: '🥕', desc: '이동 속도 +6%, 깡총 대시 쿨타임 -20%', story: '토미가 무너진 토끼 굴 끝에서 찾아낸 달빛 당근. 겁먹은 발끝에도 다시 뛰어오를 용기를 심어준다.', hcChar: 'tomi' },
  { id: 'gasi_iron_spine', tier: 'S', name: '강철 가시 심장', icon: '🦔', desc: '방어 +1, 접촉 피해 반사 +15%', story: '가시는 동료를 지키다 부러진 가시들을 모아 심장갑옷으로 벼렸다. 맞을수록 더 날카롭게 되돌려준다.', hcChar: 'gasi' },
  { id: 'tori_ancestor_acorn', tier: 'S', name: '선조의 첫 도토리', icon: '🌰', desc: '보물상자 선택지 +1, 도토리 투척 피해 +40%', story: '토리는 오래된 보급대장의 도토리를 물려받았다. 작은 선택 하나가 원정 전체의 생존로가 된다는 기록이 새겨져 있다.', hcChar: 'tori' },
  { id: 'mori_greedsoul_bag', tier: 'S', name: '탐욕의 영혼 가방', icon: '💰', desc: 'HP가 낮을수록 골드 획득량 증가, 업보 5단계 골드 환금 배율 2.5배', story: '모리는 죽은 탐험가들의 금화를 꿰매 만든 가방을 얻었다. 가방은 주인의 욕심과 공포를 먹고 금화를 토해낸다.', hcChar: 'mori' },
  { id: 'draco_batear_clock', tier: 'S', name: '박쥐귀의 카르마 시계', icon: '⏰', desc: '업보의 화신 출현 60초 지연, 업보 시야 페널티 추가 완화. 대신 일반 몬스터 이동속도 +15%', story: '드라코는 어둠 속에서 화신의 발소리를 먼저 듣는다. 낡은 시계는 그 소리를 늦추지만, 던전의 잡몹들까지 예민하게 깨운다.', hcChar: 'draco' },
  { id: 'roni_junk_king_crown', tier: 'S', name: '고철왕의 왕관', icon: '👑', desc: '상자 리롤 +2회, 정크 폭탄 자석장 지속 +1초', story: '로니가 버려진 톱니와 병뚜껑으로 만든 왕관. 쓸모없는 쓰레기더미 속에서 한 번 더 쓸 만한 선택지를 끄집어낸다.', hcChar: 'roni' },
  { id: 'nero_eclipse_claw', tier: 'S', name: '월식의 검은 발톱', icon: '🌘', desc: '눈치채지 못한 적 첫 타격 치명타가 2.5배로 강화', story: '네로는 완전한 월식 아래에서 그림자와 발톱을 맞바꿨다. 적이 눈치채기 전, 밤이 먼저 목덜미를 베어낸다.', hcChar: 'nero' },
  { id: 'feni_eternal_ember', tier: 'S', name: '꺼지지 않는 잔불', icon: '🔥', desc: '화염 장판 지속 +1초, 화염 피해 +25%', story: '페니는 던전의 검은 안개를 태우다 꺼지지 않는 작은 불씨를 품었다. 그 불은 적이 물러난 자리까지 계속 핥는다.', hcChar: 'feni' },
  { id: 'taiga_sangun_roarstone', tier: 'S', name: '산군의 포효석', icon: '🗿', desc: '처치 폭발 범위 +25%, 폭발 피해 +20%. 대신 최대 HP -10%', story: '태가는 백두산 산군의 포효가 새겨진 바위를 깨워냈다. 살점을 단단히 하는 힘을 버리고, 발톱 끝에 산의 울림을 모은다.', hcChar: 'taiga' },
  { id: 'olly_midnight_quill', tier: 'S', name: '자정의 예언깃', icon: '🪶', desc: '업보 단계당 원거리 공격 보너스가 +15%(최대 +60%)로 강화', story: '올리는 어둠이 가장 짙은 자정에 미래를 적는 깃털을 얻었다. 시야가 줄수록 다음 사격의 궤적은 또렷해진다.', hcChar: 'olly' },
  { id: 'lumi_first_lantern', tier: 'S', name: '첫 반딧불 등불', icon: '🏮', desc: '360도 시야 페널티 완화: 시야 반경 감소가 -18%에서 -8%로 감소', story: '루미는 처음으로 스스로 빛을 냈던 껍질을 등불에 담았다. 작은 빛은 더 멀리, 더 둥글게 어둠을 밀어낸다.', hcChar: 'lumi' },
  { id: 'dochi_bristle_core', tier: 'S', name: '억센 가시핵', icon: '🪡', desc: '방어 +1, 접촉 피해 반사 +15%', story: '도치는 수많은 원정에서 부러지지 않고 남은 가시 하나를 핵으로 삼았다. 노련한 방어는 공격보다 먼저 적을 찌른다.', hcChar: 'dochi' },
  { id: 'pinko_gold_truffle', tier: 'S', name: '황금 트러플', icon: '🍄', desc: '골드 획득 +20%, 금속 탐지 지속 +2초', story: '핑코가 평생 맡아온 금화 냄새 끝에서 찾아낸 황금 버섯. 냄새를 따라가면 언제나 반짝이는 것이 묻혀 있다.', hcChar: 'pinko' },
  { id: 'dondon_boar_totem', tier: 'S', name: '멧돼지 돌진 토템', icon: '🐗', desc: '근접 공격 +10%, 보어 브레이크 피해 +35%', story: '돈돈은 돌벽에 새겨진 멧돼지 토템 앞에서 멈추지 않는 법을 배웠다. 한 번 달리면 전열은 길이 된다.', hcChar: 'dondon' },
  { id: 'leon_beast_king_mane', tier: 'S', name: '백수왕의 갈기', icon: '🦁', desc: '사자후 지속 +1초, 포효 중 받는 피해 -20%', story: '레온의 갈기는 왕의 명령을 기억한다. 포효가 울리는 동안 던전의 발톱도 잠시 고개를 숙인다.', hcChar: 'leon' },
  { id: 'weakest_empty_crown', tier: 'S', name: '빈 왕관', icon: '◌', desc: '아무 효과 없음. 가장 약한 자로 하드코어를 증명한 순수 명예의 증표', story: '가장 약한 자가 왕관을 집었지만, 왕관은 아무 힘도 주지 않았다. 그래서 이 승리는 온전히 플레이어의 것이다.', hcChar: 'weakest_one' },
  { id: 'amaltheia_aegis_shard', tier: 'S', name: '아이기스의 방패 조각', icon: '🛡️', desc: '방어 +2, 접촉 피해 반사 +10%', story: '아이기스의 염소가 신의 방패에서 떨어진 조각을 품었다. 작은 파편만으로도 어둠의 이빨은 쉽게 박히지 않는다.', hcChar: 'amaltheia' }
];

// 하드코어 클리어 해금 유물 조회 (charId -> relic | null)
function relicForHardcoreChar(charId) {
  return RELICS.find(r => r.hcChar === charId) || null;
}
// 유물 -> 해금 조건 캐릭터 이름 표시용
function hardcoreUnlockHint(relic) {
  if (!relic || !relic.hcChar) return null;
  const c = CHARACTERS[relic.hcChar];
  return c ? `☠️ 하드코어 모드 10층을 ${c.name}로 클리어하면 즉시 획득` : null;
}

// 소모품 (1회용)
const CONSUMABLES = [
  { id: 'protein_bar', name: '비상용 단백질 바', desc: '사망 시 1회 부활 (HP 50%)' },
  { id: 'floor3_pass', name: '3층 패스권', desc: '던전을 3층부터 시작' },
  { id: 'gold_charm', name: '황금 부적', desc: '이번 런 골드 획득 2배' }
];

const GACHA_COST = 100;
// 가챠 확률 테이블 (기획서: 초월권 <1% 잭팟)
const GACHA_TABLE = [
  { type: 'transcend', p: 0.008 },
  { type: 'ticket',    p: 0.12 },
  { type: 'relic',     p: 0.08 },
  { type: 'consumable',p: 0.25 },
  { type: 'gold',      p: 1.0 }
];
const TICKET_TIER_W = [['C', 50], ['B', 30], ['A', 15], ['S', 5]];
// 유물 상자 내부 티어 가중치: 등급이 높을수록 덜 나오도록 D>C>B>A 차등 적용 (S는 가챠 풀 제외, 하드코어 전용)
const RELIC_GACHA_TIER_W = [['D', 40], ['C', 27], ['B', 18], ['A', 10]];

// 훈련소 강화 비용
function trainCost(level) { return Math.floor(20 + level * level * 3.5); }
