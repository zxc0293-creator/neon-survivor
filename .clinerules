# NEON CORE SURVIVOR 코드 수정 및 최적화 규칙

1. 임의 삭제 및 생략 금지
- 기존 무기, 패시브, 보스, UI 코드를 사용자 동의 없이 임의로 삭제하거나 축약(`// ... 기존 코드 생략` 등)하지 마세요.
- 최적화, 리팩토링, 밸런스 개편을 위해 기존 코드나 기능의 삭제·교체가 꼭 필요한 경우에는 **어떤 코드를 왜 삭제하는지 먼저 설명하고 승인을 받은 뒤** 진행하세요.

2. 분할 파일 부분 수정(Diff) 원칙
- 프로젝트는 기능별 모듈 파일 구조로 분리되어 있습니다.
- 수정이 필요한 함수나 데이터 블록만 정확히 찾아 부분 수정하세요.

3. 파일 구조 안내 (전체 검색 금지, 해당 파일만 열 것)
- `data.js`: 캐릭터 6종·스킨 12종·무기 36종·패시브·보스·바이옴·난이도 수치 테이블 (`window.GAME_DATA`)
- `evolutions.js`: 72종 무기 진화 A/B 데이터 테이블 (`window.GAME_DATA` 확장)
- `audio.js`: 바이옴·보스 신스웨이브 BGM 및 효과음 (`window.SoundEngine`)
- `net.js`: Supabase Realtime + 로컬 멀티탭 3인 협동 동기화 (`window.NetClient`)
- `combat.js`: 전투 코어 (`window.CombatSystem`), 2D 공간 해시 그리드, 협동 컨텍스트, 통합 스탯 재계산(`recomputeStats`), 소환수 동기화
- `reactions.js`: 상태이상 6종, 원소 연쇄 반응 8종, 적 피격/사망(`damageEnemy`, `handleEnemyDeath`), 플레이어 피격/부활
- `weapons.js`: 액티브 스킬 8종 + 36무기·72진화 자동 발사 루프(`updateWeapons`, `updateWeaponsSingle`)
- `entities.js`: 플레이어/적 투사체·소환수·오비탈·블랙홀·존·그레이즈·젬/픽업 충돌(`updatePlayerOwnedEntities`, `updateEntities`)
- `enemies.js`: 특수 적 AI, 보스 위험지대 및 6보스 패턴 AI(`updateSpecialEnemyAI`, `updateBossAI`)
- `engine.js`: 게임 코어(`window.GameApp`), DOM 캐시, 영구 저장(`saveData`), 자동이동/터치이동 입력, 메인 루프(`update`, `loop`)
- `spawner.js`: 적/엘리트/웨이브/보스 스폰, 보급 포드·제단, 바이옴 기믹(`spawnWave`, `spawnBossForStage`)
- `renderer.js`: 오프스크린 글로우 캐시, 기체·적·월드 캔버스 렌더링 및 미니맵(`render`, `renderMinimap`)
- `ui_hud.js`: 로비, 도감, 빌드 인스펙터, 딜량 미터기, 인게임 HUD(`renderLobby`, `renderCodex`, `updateHud`)
- `ui_levelup.js`: 레벨업 카드, 진화 A/B 선택, 유물, 리롤/제외/패스, 협동 동시 픽(`buildCardChoices`, `selectCard`)
- `coop_ui.js`: 3인 협동 대기실, 네트워크 이벤트 수신, 클라이언트 보간 루프(`renderCoopRoom`, `updateCoopClient`)
- `index.html`, `style.css`, `sw.js`: 마크업, 사이버 네온 스타일, PWA 캐시 목록(`CORE_ASSETS`)
