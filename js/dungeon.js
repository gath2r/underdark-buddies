// ===== 절차적 던전 생성 =====
// 0 = 벽, 1 = 바닥, 2 = 부술 수 있는 벽 (유물 '탐광용 다이너마이트'로 파괴 가능, 파괴 전까지는 일반 벽처럼 막힘)
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function genDungeon(floorNum, seed) {
  const rng = mulberry32(seed + floorNum * 7919);
  const W = 42, H = 42;
  const grid = Array.from({ length: H }, () => new Array(W).fill(0));
  const rooms = [];
  const roomCount = 9 + Math.floor(rng() * 4);

  for (let attempt = 0; attempt < 220 && rooms.length < roomCount; attempt++) {
    const w = 5 + Math.floor(rng() * 5);
    const h = 5 + Math.floor(rng() * 5);
    const x = 1 + Math.floor(rng() * (W - w - 2));
    const y = 1 + Math.floor(rng() * (H - h - 2));
    let ok = true;
    for (const r of rooms) {
      if (x < r.x + r.w + 1 && x + w + 1 > r.x && y < r.y + r.h + 1 && y + h + 1 > r.y) { ok = false; break; }
    }
    if (!ok) continue;
    rooms.push({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) });
  }
  for (const r of rooms)
    for (let j = r.y; j < r.y + r.h; j++)
      for (let i = r.x; i < r.x + r.w; i++) grid[j][i] = 1;

  // 복도: 각 방을 이전 방 중 가장 가까운 방과 L자 연결
  const carveH = (x1, x2, y) => { for (let i = Math.min(x1, x2); i <= Math.max(x1, x2); i++) { grid[y][i] = 1; grid[y + 1] && rng() < 0.6 && (grid[y + 1][i] = grid[y + 1][i] || 0); } };
  const carveV = (y1, y2, x) => { for (let j = Math.min(y1, y2); j <= Math.max(y1, y2); j++) grid[j][x] = 1; };
  for (let i = 1; i < rooms.length; i++) {
    let best = 0, bd = 1e9;
    for (let j = 0; j < i; j++) {
      const d = Math.abs(rooms[i].cx - rooms[j].cx) + Math.abs(rooms[i].cy - rooms[j].cy);
      if (d < bd) { bd = d; best = j; }
    }
    const a = rooms[i], b = rooms[best];
    if (rng() < 0.5) { carveH(a.cx, b.cx, a.cy); carveV(a.cy, b.cy, b.cx); }
    else { carveV(a.cy, b.cy, a.cx); carveH(a.cx, b.cx, b.cy); }
  }

  // 입구 = 방0 중심, 계단 = 입구에서 가장 먼 방
  const entry = { x: rooms[0].cx, y: rooms[0].cy };
  let stairRoom = rooms[0], bd = -1;
  for (const r of rooms) {
    const d = (r.cx - entry.x) ** 2 + (r.cy - entry.y) ** 2;
    if (d > bd) { bd = d; stairRoom = r; }
  }
  const stairs = { x: stairRoom.cx, y: stairRoom.cy };

  // 부술 수 있는 벽: 방/복도에 인접한 얇은 벽 타일 일부를 breakable(2)로 표시
  {
    const cand = [];
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
      if (grid[j][i] !== 0) continue;
      let floorN = 0;
      if (grid[j - 1][i] === 1) floorN++;
      if (grid[j + 1][i] === 1) floorN++;
      if (grid[j][i - 1] === 1) floorN++;
      if (grid[j][i + 1] === 1) floorN++;
      if (floorN >= 1 && floorN <= 2) cand.push({ x: i, y: j });
    }
    const shuffledCand = cand.slice().sort(() => rng() - 0.5);
    const breakN = Math.min(shuffledCand.length, 5 + Math.floor(rng() * 4));
    for (let i = 0; i < breakN; i++) { const c = shuffledCand[i]; grid[c.y][c.x] = 2; }
  }

  // 바닥 타일 무작위 배열 인덱스 사전 계산
  const floorVariant = Array.from({ length: H }, () => new Array(W).fill(1));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const r = rng();
    floorVariant[j][i] = r < 0.75 ? 1 : 1 + Math.floor(rng() * 8);
  }

  // 상자 배치: 입구·계단 방 제외 방들 중 3~5개
  const chests = [];
  const otherRooms = rooms.filter(r => r !== rooms[0] && r !== stairRoom);
  const chestN = Math.min(otherRooms.length, 3 + Math.floor(rng() * 3));
  const shuffled = otherRooms.slice().sort(() => rng() - 0.5);
  for (let i = 0; i < chestN; i++) {
    const r = shuffled[i];
    chests.push({ x: r.x + 1 + Math.floor(rng() * (r.w - 2)), y: r.y + 1 + Math.floor(rng() * (r.h - 2)) });
  }

  // 몹 스폰 지점 (입구 근처 제외)
  const mobSpawns = [];
  const mobN = 14 + floorNum * 3;
  for (let t = 0; t < mobN * 8 && mobSpawns.length < mobN; t++) {
    const x = 1 + Math.floor(rng() * (W - 2)), y = 1 + Math.floor(rng() * (H - 2));
    if (grid[y][x] !== 1) continue;
    if ((x - entry.x) ** 2 + (y - entry.y) ** 2 < 64) continue;
    mobSpawns.push({ x, y });
  }

  // 바닥 금화
  const coins = [];
  for (let t = 0; t < 200 && coins.length < 10 + floorNum; t++) {
    const x = 1 + Math.floor(rng() * (W - 2)), y = 1 + Math.floor(rng() * (H - 2));
    if (grid[y][x] === 1 && !(x === entry.x && y === entry.y)) coins.push({ x, y });
  }

  // 정화의 제단: 층당 정확히 1개 — 벽에 붙었거나 막다른 곳 성향의 바닥 타일
  let altar = null;
  {
    const cand = [];
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
      if (grid[j][i] !== 1) continue;
      if (i === entry.x && j === entry.y) continue;
      if (i === stairs.x && j === stairs.y) continue;
      if (chests.some(c => c.x === i && c.y === j)) continue;
      let walls = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (di === 0 && dj === 0) continue;
        if (grid[j + dj][i + di] !== 1) walls++;
      }
      if (walls >= 3) cand.push({ x: i, y: j, walls });
    }
    if (cand.length) {
      // 벽이 많은(막다른) 곳 우선 — 상위 후보 중 무작위
      cand.sort((a, b) => b.walls - a.walls);
      const top = cand.slice(0, Math.min(12, cand.length));
      const pick = top[Math.floor(rng() * top.length)];
      altar = { x: pick.x, y: pick.y };
    } else {
      // 폴백: 입구·계단이 아닌 아무 바닥 타일
      for (let t = 0; t < 400 && !altar; t++) {
        const x = 1 + Math.floor(rng() * (W - 2)), y = 1 + Math.floor(rng() * (H - 2));
        if (grid[y][x] === 1 && !(x === entry.x && y === entry.y) && !(x === stairs.x && y === stairs.y)) altar = { x, y };
      }
    }
  }

  return { W, H, grid, rooms, entry, stairs, chests, mobSpawns, coins, altar, floorVariant, rng };
}
