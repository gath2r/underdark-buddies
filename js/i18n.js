// ===== Lightweight Korean/English localization =====
// Source text stays Korean; English mode translates visible DOM text after render.
const I18N_LANG_KEY = 'underdark_buddies_lang_v1';
const I18N_LANGS = { ko: '한국어', en: 'English' };

const I18N_EN = {
  '언더다크 버디즈': 'Underdark Buddies',
  '한국어': 'Korean',
  '배경음악 켜기/끄기': 'Toggle music',
  '배경음악 끄기': 'Mute music',
  '배경음악 켜기': 'Play music',
  '출격': 'Sortie',
  '조각': 'Fragments',
  '랜덤 상자': 'Random Box',
  '훈련소': 'Training',
  '유물도감': 'Relic Dex',
  '기록': 'Records',
  '시즌': 'Season',
  '던전 출격': 'Enter Dungeon',
  '무한 모드': 'Endless Mode',
  '하드코어 모드': 'Hardcore Mode',
  '소모품': 'Consumables',
  '자동사용': 'Auto use',
  '오늘 골드 보상 수령 완료': "Today's gold reward claimed",
  '10층 클리어 시 해금': 'Unlocked after clearing Floor 10',
  '시즌2 이벤트가 종료되어 더 이상 조각을 획득할 수 없습니다.': 'The Season 2 event has ended, so fragments can no longer be earned.',
  '시즌2 한정 캐릭터': 'Season 2 Limited Character',
  '강림 완료': 'Unlocked',
  '해금 완료': 'Unlocked',
  '조각을 모두 모으면 강림한다': 'Collect all fragments to unlock',
  '아직 획득한 유물이 없다. 랜덤 상자에서 획득할 수 있다.': 'No relics owned yet. You can get relics from Random Boxes.',
  '미확인 유물': 'Unknown Relic',
  '장착하기': 'Equip',
  '장착 해제': 'Unequip',
  '장착': 'Equipped',
  '장착 (3개 초과)': 'Equip (over 3)',
  '캐릭터 뽑기권 사용': 'Use Character Ticket',
  '보유 초월권': 'Transcend Tokens',
  '훈련소에서 사용': 'Use in Training',
  '잭팟!! 스탯 초월권 획득!!': 'Jackpot! Stat Transcend Token acquired!',
  '캐릭터 뽑기 티켓 획득!': 'Character ticket acquired!',
  '유물도감 완성! 대신 캐릭터 뽑기 티켓 1장을 받았다.': 'Relic Dex complete! You received 1 Character Ticket instead.',
  '골드': 'Gold',
  '신규 대원': 'New Buddy',
  '중복': 'Duplicate',
  '한계 돌파 재료': 'limit-break material',
  '환급': 'refunded',
  '이 캐릭터는 강화할 수 없다. 전 스탯 1 고정 — 오직 실력으로 증명하라.': 'This character cannot be upgraded. All stats are fixed at 1 — prove it with skill alone.',
  '신속은 근접 캐릭터 전용 훈련 — 레벨당 이동속도 +2%, 최대 Lv.4': 'Agility is melee-only training — +2% move speed per level, max Lv.4.',
  '초월: 캡이 찬 스탯의 한계를 S급(50)까지 확장 (초월권 1개 소모)': 'Transcend: raise a capped stat limit up to S rank (50). Costs 1 token.',
  '내 기록': 'My Records',
  '업로드': 'Upload',
  '통산 랭킹': 'All-Time Ranking',
  '로그인 필요': 'Login required',
  '로그인하면 이 기기의 기존 최고기록을 글로벌 리더보드에 한 번에 올릴 수 있어요.': 'Log in to upload this device\'s best records to the global leaderboard at once.',
  '업로드 가능 기록 없음': 'No uploadable records',
  '10층 클리어, 무한모드 최고층, 하드코어 클리어 같은 기록을 달성하면 여기서 바로 올릴 수 있어요.': 'Clear Floor 10, reach a high Endless floor, or clear Hardcore to upload records here.',
  '올릴 수 있는 로컬 기록이 없어요.': 'No local records available to upload.',
  '기록 업로드 실패': 'Record upload failed',
  '기록 업로드 완료': 'Record uploaded',
  '시즌 업로드 대기': 'Season upload waiting',
  '10층 클리어 기록이 생기면 이 시즌에 직접 올릴 수 있어요.': 'When you have a Floor 10 clear time, you can upload it to this season.',
  '올릴 수 있는 10층 클리어 기록이 없어요.': 'No Floor 10 clear record available to upload.',
  '시즌 기록 업로드 실패': 'Season record upload failed',
  '시즌 기록 업로드 완료': 'Season record uploaded',
  '곧 종료': 'Ending soon',
  '불러오는 중…': 'Loading…',
  '불러오기 실패': 'Failed to load',
  '아직 등록된 기록이 없어요.': 'No records yet.',
  '첫 기록의 주인공이 되어보세요.': 'Be the first to set a record.',
  '내 통산 기록': 'My all-time record',
  '순위권 밖': 'outside ranking',
  '이 보드에 등록된 내 기록이 없어요 — 기록 달성 후 자동/업로드로 등록돼요.': 'You have no record on this board yet — records are added automatically or by upload.',
  '현재 시즌': 'Current Season',
  '주간 시즌 랭킹': 'Weekly Season Ranking',
  '10층 최단 클리어': 'Fastest Floor 10 Clear',
  '웹 로그인 후 랭킹 개방': 'Rankings unlock after web login',
  '로그인하면 내 시즌 순위와 기록 업로드를 사용할 수 있어요.': 'Log in to see your season rank and upload records.',
  '명예의 전당': 'Hall of Fame',
  '아직 헌액자 0명입니다. 시즌 1 종료 후 첫 우승자가 여기 새겨집니다.': 'No honorees yet. The first winner will be recorded here after Season 1 ends.',
  '랭킹 불러오는 중…': 'Loading rankings…',
  '시즌 번호는 먼저 표시하고, 랭킹만 받아오는 중이에요.': 'The season number is shown first; rankings are still loading.',
  '오래 걸리면 자동으로 재시도 안내로 전환돼요.': 'If it takes too long, retry guidance will appear automatically.',
  '랭킹 서버 연결 지연': 'Ranking server delayed',
  '시즌 정보는 정상 표시 중이에요. 잠시 후 다시 불러오면 됩니다.': 'Season info is shown normally. Try loading again soon.',
  '다시 불러오기': 'Load again',
  '아직 이번 시즌 기록이 없어요.': 'No records this season yet.',
  '이번 주 첫 10층 클리어로 1등 자리를 차지해보세요.': 'Take first place with this week\'s first Floor 10 clear.',
  '내 시즌 기록': 'My season record',
  '이번 시즌 기록 없음 — 기록 탭의 업로드에서 등록할 수 있어요.': 'No season record yet — upload one from the Records tab.',
  '완료된 시즌 우승자만 누적돼요. 현재 주간 랭킹은 시즌 1부터 시작하고, 명예의 전당은 시즌 0에서 비어 있게 시작합니다.': 'Only winners from completed seasons are stored. Weekly rankings start from Season 1; the Hall of Fame starts empty at Season 0.',
  '헌액자 0명 — 시즌 1 종료 전까지는 시즌 0 상태입니다.': '0 honorees — remains Season 0 until Season 1 ends.',
  '최근 우승': 'Recent win',
  '우승': 'Wins',
  '장기 목표: 연간 최다 우승자는 차기 시즌에 전용 캐릭터로 게임에 헌액될 예정이에요.': 'Long-term goal: the year\'s top winner will be honored as a dedicated character in a future season.',
  '정말 모든 데이터를 초기화할까요?': 'Really reset all data?',

  '게스트 플레이 중': 'Playing as Guest',
  '게스트 저장': 'Guest Save',
  '동기화 중…': 'Syncing…',
  '클라우드 저장됨': 'Cloud saved',
  '클라우드 연결됨': 'Cloud connected',
  '요청 실패': 'Request failed',
  '계정': 'Account',
  '세션 만료 — 다시 로그인 필요': 'Session expired — please log in again',
  '클라우드 불러옴': 'Cloud save loaded',
  '현재 진행도를 클라우드에 저장함': 'Current progress saved to cloud',
  '클라우드 저장 완료': 'Cloud save complete',
  '닉네임 설정': 'Set Nickname',
  '이번 시즌 랭킹에서만 쓰이는 표시 이름이에요. 시즌이 바뀌면 초기화되고, 명예의 전당에는 아이디가 새겨집니다.': 'Display name used only for this season ranking. It resets next season; your ID is recorded in the Hall of Fame.',
  '지금은 아이디로 표시 중': 'Currently displaying your ID',
  '저장 중…': 'Saving…',
  '저장': 'Save',
  '해제 (아이디로 표시)': 'Clear (show ID)',
  '동기화': 'Sync',
  '로그아웃': 'Log out',
  '계정 저장': 'Account Save',
  '아이디/비번 찾기 없음 · 분실 시 복구 불가': 'No ID/password recovery · lost credentials cannot be restored',
  '로그인': 'Log in',
  '회원가입': 'Sign up',
  '아이디': 'Username',
  '영문소문자/숫자/_/-': 'lowercase letters/numbers/_/-',
  '비밀번호': 'Password',
  '기기 저장': 'Device Save',
  '이 버전은 기기에 안전하게 저장돼요. 계정 로그인은 지원하지 않아요.': 'This version saves safely on this device. Account login is not supported here.',

  '일시정지': 'Paused',
  '보물상자!': 'Treasure Chest!',
  '이번 런 한정 보상 — 하나를 선택하세요': 'Run-only reward — choose one',
  '정화의 제단': 'Altar of Purification',
  '업보 1단계를 정화할지 선택하세요': 'Choose whether to purify 1 Karma stage',
  '정화한다': 'Purify',
  '지금은 지나간다': 'Skip for now',
  '던전 정복!': 'Dungeon Conquered!',
  '최종 보스를 쓰러뜨렸다!': 'You defeated the final boss!',
  '무한 모드 종료': 'Endless Mode Ended',
  '탐사 포기': 'Expedition Abandoned',
  '사망...': 'Defeated...',
  '에서 철수했다.': ' and withdrew.',
  '도달': 'Reached',
  '에서 쓰러졌다.': ' and fell.',
  '획득': 'Gained',
  '무한 모드 골드 보상은 하루 1회! 내일 다시': 'Endless gold reward is once per day! Try again tomorrow.',
  '골드는 100% 보존!': 'Gold is fully kept!',
  '업보': 'Karma',
  '단계': 'stage',
  '힘과 어둠이 함께 자란다': 'Power and darkness rise together',
  '계단 개방 — 내려가자!': 'Stairs open — go down!',
  '근접': 'Melee',
  '원거리': 'Ranged',
  '어피니티 불일치: 성능 50%': 'Affinity mismatch: 50% performance',

  '체력': 'HP',
  '방어': 'Defense',
  '근접 공격': 'Melee Attack',
  '원거리 공격': 'Ranged Attack',
  '골드 획득': 'Gold Gain',
  '업보 충전': 'Karma Charge',
  '시야': 'Vision',
  '신속': 'Agility',
  '토미': 'Tommy',
  '속도감 있는 플레이의 활기찬 스타터 토끼.': 'A lively starter rabbit for fast-paced play.',
  '가벼운 발걸음': 'Light Footwork',
  '이동 속도 상시 +10%': 'Move speed always +10%',
  '깡총 대시': 'Hop Dash',
  '바라보는 방향으로 무적 대시': 'Invincible dash in the facing direction',
  '가시': 'Gasi',
  '초보자를 위한 든든한 방어형 고슴도치.': 'A sturdy defensive hedgehog for beginners.',
  '가시 갑옷': 'Spiked Armor',
  '방어 +15%, 접촉 피해의 30% 반사': 'Defense +15%, reflect 30% of contact damage',
  '가시 움츠리기': 'Spiked Curl',
  '3초간 받는 피해 -80%, 주변 밀쳐내고 가시 발사': 'Take 80% less damage for 3 sec, knock back nearby foes and fire spikes',
  '토리': 'Tori',
  '아이템 활용에 능한 보급대원 다람쥐.': 'A squirrel quartermaster skilled at using items.',
  '볼때기 주머니': 'Cheek Pouch',
  '보물상자 선택지 +1개 (4개)': 'Treasure chest choices +1 (4 total)',
  '도토리 투척': 'Acorn Toss',
  '적중한 적 1.5초 기절 + 추가 금화 드롭': 'Stun hit enemy for 1.5 sec + extra gold drop',
  '모리': 'Mori',
  '금화를 싹쓸이하는 자본주의 두더지. 파밍 종결자.': 'A capitalist mole who sweeps up gold. Farming specialist.',
  '알뜰살뜰': 'Penny Pincher',
  '골드 획득 +35%, 최대 체력 -20%': 'Gold gain +35%, max HP -20%',
  '금속 탐지': 'Metal Detector',
  '5초간 모든 상자·금화가 미니맵에 표시': 'Show all chests and gold on the minimap for 5 sec',
  '드라코': 'Draco',
  '어둠이 무서운 유저를 위한 시야 특화 박쥐.': 'A vision-specialized bat for players afraid of the dark.',
  '어둠 속의 눈': 'Eyes in the Dark',
  '랜턴 시야각 +30°, 업보 시야 페널티 완화': 'Lantern angle +30°, reduced Karma vision penalty',
  '초음파 탐색': 'Echolocation',
  '3초간 360° 시야 + 적 전체 슬로우': '360° vision for 3 sec + slow all enemies',
  '로니': 'Roni',
  '상자깡을 사랑하는 도파민 중독 너구리.': 'A dopamine-addicted raccoon who loves opening boxes.',
  '재활용 달인': 'Recycling Master',
  '보물상자 선택지 리롤 (판당 3회)': 'Reroll treasure chest choices (3 per run)',
  '정크 폭탄': 'Junk Bomb',
  '폭발 + 금화를 끌어당기는 자석 블랙홀 생성': 'Explosion + creates a magnetic black hole that pulls gold',
  '네로': 'Nero',
  '어둠 속에서 기습하는 밤의 추적자 흑표범.': 'A black panther night stalker who ambushes from darkness.',
  '야간 사냥꾼': 'Night Hunter',
  '눈치채지 못한 적 첫 타격은 무조건 치명타 (2배)': 'First hit on unaware enemies is always a critical (2x)',
  '그림자 습격': 'Shadow Raid',
  '일직선 돌진 관통 베기. 처치 시 쿨타임 초기화': 'Straight-line piercing slash. Cooldown resets on kill',
  '페니': 'Penny',
  '어둠을 화염으로 태우는 화염 원소 여우.': 'A fire-element fox who burns away the darkness.',
  '잔불 여운': 'Lingering Ember',
  '발사체 명중 지점에 2초간 불바다 생성': 'Creates flames for 2 sec at projectile impact',
  '플레어 서클': 'Flare Circle',
  '전방 부채꼴 화염 방사 + 넉백': 'Cone of fire ahead + knockback',
  '태가': 'Taega',
  '물량을 힘으로 박살 내는 백두산 호랑이.': 'A Baekdu tiger who crushes hordes with raw power.',
  '일격필살': 'One-Shot Strike',
  '근접 범위 1.5배, 처치한 적이 폭발해 연쇄 피해': 'Melee range 1.5x; killed enemies explode for chain damage',
  '사자후': 'Lion\'s Roar',
  '모든 적 3초 기절 + 5초간 공격 속도 2배': 'Stun all enemies for 3 sec + double attack speed for 5 sec',
  '올리': 'Ollie',
  '어두울수록 강해지는 밤의 현자 올빼미.': 'A wise owl who grows stronger in deeper darkness.',
  '리버스 비전': 'Reverse Vision',
  '업보 단계당 원거리 공격 +12.5% (최대 +50%)': 'Ranged attack +12.5% per Karma stage (max +50%)',
  '환영의 깃털': 'Phantom Feather',
  '부메랑 깃털 폭풍 — 경로의 안개를 영구히 밝힘': 'Boomerang feather storm — permanently lights fog on its path',
  '루미': 'Lumi',
  '스스로 빛나는 몸으로 던전을 밝히는 반딧불이.': 'A firefly who lights the dungeon with its own glow.',
  '은은한 발광': 'Gentle Glow',
  '360도 전방위 시야 확보 (대신 시야 반경 -18%)': 'Gain 360° vision (vision radius -18%)',
  '라이트버스트': 'Lightburst',
  '4초간 주변을 밝히고 모든 적을 슬로우 + 어그로': 'Light nearby area for 4 sec, slow all enemies + draw aggro',
  '도치': 'Dochi',
  '가시가 유난히 억센 베테랑 고슴도치.': 'A veteran hedgehog with especially tough spines.',
  '강화 가시 갑옷': 'Reinforced Spiked Armor',
  '가시 응축': 'Spine Condense',
  '핑코': 'Pinko',
  '금화 냄새를 기가 막히게 맡는 욕심쟁이 돼지.': 'A greedy pig with an incredible nose for gold.',
  '돼지 저금통': 'Piggy Bank',
  '트러플 탐지': 'Truffle Sense',
  '돈돈': 'Dondon',
  '돌진 한 방으로 전열을 무너뜨리는 우직한 멧돼지.': 'A stubborn boar who breaks the front line with one charge.',
  '돌격 근성': 'Charging Grit',
  '보어 브레이크': 'Boar Break',
  '전방으로 강하게 돌진하며 경로의 적에게 큰 피해': 'Charge forward hard, dealing heavy damage along the path',
  '보리': 'Bori',
  '붉은 스카프를 맨 파수견 시바견. 하울링으로 같은 방의 적 기척을 미니맵에 새긴다.': 'A Shiba Inu watchdog with a red scarf. Its howl marks enemy presences in the same room on the minimap.',
  '예민한 감각': 'Keen Senses',
  '하울링': 'Howling',
  '같은 방 안의 적 위치를 잠시 미니맵에 표시': 'Briefly reveals enemy positions in the same room on the minimap',
  '레온': 'Leon',
  '위엄 넘치는 포효로 던전을 호령하는 백수의 왕.': 'The king of beasts who rules the dungeon with a majestic roar.',
  '포식자의 기척': 'Predator Presence',
  '백수의 포효': 'Beast King Roar',
  '가장 약한 자': 'The Weakest One',
  '전 스탯 1 고정 · 강화 불가. 리더보드 명예 도전 전용.': 'All stats fixed at 1 · cannot upgrade. For leaderboard honor challenges only.',
  '무(無)': 'Nothingness',
  '아무 것도 없다. 오직 실력뿐.': 'Nothing at all. Only skill.',
  '없음': 'None',
  '기술조차 없다.': 'Not even a skill.',
  '아이기스': 'Aegis',
  '신의 권능을 이어받은 아이기스의 염소. 시즌2 하드코어의 증표 — 정체불명의 조각 10개를 모두 모은 자에게만 강림한다.': 'Aegis, the goat carrying divine power. A Season 2 Hardcore proof — descends only to those who collect all 10 mysterious fragments.',
  '아이기스의 가호': 'Aegis Blessing',
  '신벌의 포효': 'Divine Punishment Roar',
  '정체불명의 조각': 'Mysterious Fragment',
  '읽고 대응해야 하는': 'must-read counterplay',
  '파수꾼': 'Sentinel',
  '폭혼': 'Blast Soul',
  '전쟁고취자': 'War Inspirer',
  '가시덩굴지기': 'Thornkeeper',
  '탐식귀': 'Glutton',
  '결계술사': 'Barrier Mage',
  '거울망령': 'Mirror Wraith',
  '혼돈기사': 'Chaos Knight',
  '화약귀': 'Powder Fiend',
  '녹슨 검': 'Rusty Sword',
  '나무 활': 'Wooden Bow',
  '회피!': 'Dodge!',
  '막힘!': 'Blocked!',
  '급소!': 'Critical!',
  '기절!': 'Stunned!',
  '계단이 열렸다!': 'The stairs opened!',
  '미믹이다!': 'It\'s a mimic!',
  'HP 회복!': 'HP recovered!',
  '최종 보스': 'Final Boss',
  '중간보스': 'Mid-Boss',
  '계단의 수문장': 'Stair Guardian'
};

function getLanguage() {
  try {
    if (new URLSearchParams(location.search).has('webgames')) return 'en';
    return localStorage.getItem(I18N_LANG_KEY) || 'ko';
  } catch { return 'ko'; }
}

function setLanguage(lang) {
  const next = I18N_LANGS[lang] ? lang : 'ko';
  try { localStorage.setItem(I18N_LANG_KEY, next); } catch {}
  document.documentElement.lang = next;
  if (window.Lobby?.render) window.Lobby.render();
  else window.location.reload();
}

function translateText(input) {
  if (getLanguage() !== 'en' || !input) return input;
  let out = String(input);
  if (I18N_EN[out.trim()]) {
    const leading = out.match(/^\s*/)?.[0] || '';
    const trailing = out.match(/\s*$/)?.[0] || '';
    out = leading + I18N_EN[out.trim()] + trailing;
  } else {
    const keys = Object.keys(I18N_EN).sort((a, b) => b.length - a.length);
    for (const key of keys) out = out.split(key).join(I18N_EN[key]);
  }
  out = out
    .replace(/쿨\s*(\d+)s/g, 'CD $1s')
    .replace(/(\d+)분\s*(\d+)초/g, '$1m $2s')
    .replace(/(\d+)분/g, '$1m')
    .replace(/(\d+)초/g, '$1s')
    .replace(/(\d+)일\s*(\d+)시간/g, '$1d $2h')
    .replace(/(\d+)시간\s*(\d+)분/g, '$1h $2m')
    .replace(/(\d+)시간/g, '$1h')
    .replace(/(\d+)층/g, 'Floor $1')
    .replace(/(\d+)단계/g, 'stage $1')
    .replace(/(\d+)위/g, '#$1')
    .replace(/(\d+)회/g, '$1 times')
    .replace(/(\d+)장/g, '$1')
    .replace(/(\d+)개/g, '$1')
    .replace(/([0-9]+)F/g, 'F$1');
  return out;
}

function localizeElement(root) {
  if (getLanguage() !== 'en' || !root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const p = node.parentElement;
      if (!p || ['SCRIPT', 'STYLE', 'TEXTAREA'].includes(p.tagName)) return NodeFilter.FILTER_REJECT;
      if (!/[가-힣]/.test(node.nodeValue)) return NodeFilter.FILTER_SKIP;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(node => { node.nodeValue = translateText(node.nodeValue); });
  root.querySelectorAll?.('[placeholder],[aria-label],[title],[value]').forEach(el => {
    for (const attr of ['placeholder', 'aria-label', 'title', 'value']) {
      const v = el.getAttribute(attr);
      if (v && /[가-힣]/.test(v)) el.setAttribute(attr, translateText(v));
    }
  });
}

function languageSelectHtml() {
  const lang = getLanguage();
  return `<select id="lang-select" class="music-toggle lang-select" aria-label="Language">
    <option value="ko" ${lang === 'ko' ? 'selected' : ''}>한국어</option>
    <option value="en" ${lang === 'en' ? 'selected' : ''}>English</option>
  </select>`;
}

document.documentElement.lang = getLanguage();
if (typeof window !== 'undefined') {
  window.I18N = { getLanguage, setLanguage, translateText, localizeElement, languageSelectHtml };
  document.addEventListener('DOMContentLoaded', () => {
    document.title = translateText(document.title);
    const root = document.body;
    localizeElement(root);
    const mo = new MutationObserver((mutations) => {
      if (getLanguage() !== 'en') return;
      mutations.forEach(m => m.addedNodes.forEach(n => {
        if (n.nodeType === Node.ELEMENT_NODE) localizeElement(n);
        else if (n.nodeType === Node.TEXT_NODE && /[가-힣]/.test(n.nodeValue)) n.nodeValue = translateText(n.nodeValue);
      }));
    });
    mo.observe(root, { childList: true, subtree: true });
  });
}
