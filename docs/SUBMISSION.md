# NAN2026 사전과제 제출 안내

프로젝트: 언더다크 버디즈 (Underdark Buddies) — HTML5 픽셀 탄막 로그라이트
경로: `/home/soopkon/agents/projects/loglike`

## 제출물 체크리스트

| # | 제출물 | 상태 | 경로 / 방법 |
|---|--------|------|-------------|
| 1 | Playable web/app build + source | ✅ 완료 | Play: https://loglike.vercel.app / Source: https://github.com/gath2r/underdark-buddies |
| 2 | 30~60초 실제 플레이 영상 | ❌ 미제작 | 로비 → 캐릭터 선택 → 던전 출격 → 전투/스킬 사용 → (가능하면) 계단/보스 장면까지 녹화. 화면 비율 9:16 세로 권장 |
| 3 | 게임 소개 PDF | ✅ PDF 생성 필요/완료 대상 | `docs/GAME_INTRO.md` → `docs/GAME_INTRO.pdf` |
| 4 | AI 활용 기술 문서 PDF | ✅ PDF 생성 필요/완료 대상 | `docs/AI_USAGE.md` → `docs/AI_USAGE.pdf` |
| 5 | 팀 역할 문서 (팀 제출 시) | ⬜ 팀 여부 확인 필요 | 솔로 제출이면 불필요. 팀이라면 별도 `docs/TEAM_ROLES.md` 작성 필요 (본 작업 범위 밖 — 팀 구성 확정 후 요청 시 작성) |

## 각 항목 상세

### 1. Playable build + source
- 배포 플레이 링크: https://loglike.vercel.app
- 공개 소스 링크: https://github.com/gath2r/underdark-buddies
- 이 레포 자체가 소스입니다. 별도 빌드 스텝 없이 정적 파일(`index.html` + `js/` + `assets/`)로 실행됩니다.
- 클라우드 저장/인증(`api/`, `lib/`)은 Vercel 배포 환경이 없어도 게임 플레이 자체는 로컬에서 가능합니다 (localStorage 기반 저장으로 폴백).
- 제출용 zip 생성 시 반드시 `.env`, `.env.example`, `.env.production.local`, `node_modules/`, `.vercel/` 는 제외하세요 (`.gitignore`에 이미 `.env*`, `.vercel` 등록되어 있어 git 기준 배포라면 자동 제외됨).

### 2. 플레이 영상
- 아직 제작되지 않았습니다. 화면 녹화 도구로 30~60초 분량, 핵심 루프(조이스틱 이동 → 자동 공격 → 스킬 사용 → 상자/성장)가 드러나도록 촬영을 권장합니다.

### 3. 게임 소개 PDF
- 원고: `docs/GAME_INTRO.md`. `README.md`, `character_profiles.md`와 내용을 맞춰 작성했습니다.
- PDF 변환은 마크다운 → PDF 변환 도구(예: Pandoc, 브라우저 인쇄) 사용 권장.

### 4. AI 활용 기술 문서 PDF
- 원고: `docs/AI_USAGE.md`. 실제 제출 가능한 형태로 AI 활용 도구, 활용 범위, 사람 검수 항목을 정리했습니다.

### 5. 팀 역할 문서
- 솔로 프로젝트인지 팀 프로젝트인지에 따라 필요 여부가 갈립니다. 팀이라면 역할 분담(기획/코드/아트/사운드/QA 등)을 정리한 문서가 별도로 필요합니다.

## 시크릿 관련 확인 사항
- 이번 작업(문서 준비)에서는 `.env`, `.env.production.local` 등 시크릿 파일의 내용을 읽거나 문서에 포함하지 않았습니다.
- `.gitignore`에 `.env*`가 이미 등록되어 있어 git 기반 소스 제출 시 자동 제외됩니다. 다만 **zip으로 직접 압축**해서 제출할 경우 `.gitignore`가 자동 적용되지 않으므로, 압축 전 `.env*` 파일이 포함되지 않았는지 수동으로 다시 확인하세요.
