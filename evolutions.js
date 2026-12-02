/* =========================================================
   NEON CORE SURVIVOR v7.0 - Weapon Evolutions Master (evolutions.js)
   36무기 · 72진화 (Lv.5 강화 대체 고유 A/B 2택 분기)
   data.js 로드 직후 실행되어 window.GAME_DATA에 진화 테이블을 주입합니다.
   ========================================================= */

(() => {
  const GD = window.GAME_DATA;
  if (!GD) {
    console.error('[evolutions.js] window.GAME_DATA가 로드되지 않았습니다.');
    return;
  }

  const EVOLUTIONS_DATA = [
    // =========================================================
    // ⚡ 1. 코어 러너 계열 (전용 3 · 공용 3 -> 12진화)
    // =========================================================
    {
      id: 'evo_minigun', weapon: 'pulse', branch: 'A', weaponReq: 5,
      name: '오메가 미니건', icon: '⚡', roleTag: '단일 집중',
      compare: '단일 집중 vs 군집 탄막',
      summary: '초고속 관통 5줄기 집중 포화',
      desc: '초고속 관통 미니건 · 5줄기 집중 포화로 전방 표적을 압도합니다.'
    },
    {
      id: 'evo_flux_splitter', weapon: 'pulse', branch: 'B', weaponReq: 5,
      name: '플럭스 스플리터', icon: '💠', roleTag: '군집 탄막',
      compare: '단일 집중 vs 군집 탄막',
      summary: '관통 시 2갈래 유도 분열 (최대 3회)',
      desc: '적 관통 시 에너지탄이 2갈래로 분열(최대 3회)하며 분열탄이 약한 유도로 군집을 소탕합니다.'
    },

    {
      id: 'evo_cyber_ricochet', weapon: 'ricochet_disc', branch: 'A', weaponReq: 5,
      name: '팬텀 리코셰', icon: '💿', roleTag: '다발 속도',
      compare: '다발 속도 vs 단일 성장',
      summary: '3발 고속 7회 도탄(+12%) · 그레이즈 4방향 폭사',
      desc: '3발 고속 도탄 원반(7회 도탄 · 도탄당 +12%) · 그레이즈 시 4방향 추가 도탄 폭사!'
    },
    {
      id: 'evo_overload_disc', weapon: 'ricochet_disc', branch: 'B', weaponReq: 5,
      name: '오버로드 디스크', icon: '💿', roleTag: '단일 성장',
      compare: '다발 속도 vs 단일 성장',
      summary: '거대 원반 1개 · 도탄당 크기 +10%·피해 +15% · 10회째 대폭발',
      desc: '거대 원반 1개가 적 사이를 최대 10회 도탄하며 크기 +10%·피해 +15%씩 증폭, 10회째 초대형 폭발!'
    },

    {
      id: 'evo_omega_chakram', weapon: 'arc_boomerang', branch: 'A', weaponReq: 5,
      name: '오메가 차크람', icon: '🌀', roleTag: '거점 분쇄',
      compare: '거점 분쇄 vs 파밍·몰이',
      summary: '거대 차크람 3개 · 정점 0.8초 고속 회전 다단 히트',
      desc: '거대 황금 차크람 3개 투척 · 정점에서 0.8초간 고속 회전하며 적을 갈아버립니다.'
    },
    {
      id: 'evo_magnet_disc', weapon: 'arc_boomerang', branch: 'B', weaponReq: 5,
      name: '마그넷 차크람', icon: '🧲', roleTag: '파밍·몰이',
      compare: '거점 분쇄 vs 파밍·몰이',
      summary: '경로 적·경험치 젬 흡인 · 복귀 시 충격파 + 이속 버프',
      desc: '비행·귀환 경로의 적과 경험치 젬을 끌어당기며, 복귀 시 충격파와 이동 속도 버프를 발동합니다.'
    },

    {
      id: 'evo_cluster', weapon: 'homing', branch: 'A', weaponReq: 5,
      name: '클러스터 미사일', icon: '☄️', roleTag: '광역 폭파',
      compare: '광역 폭파 vs 단일 극딜',
      summary: '거대 탄두 명중 시 5발 자탄 분열 폭발',
      desc: '거대 탄두로 진화 · 명중 시 5발의 자탄으로 분열해 광역 연쇄 폭발을 일으킵니다.'
    },
    {
      id: 'evo_lockon_swarm', weapon: 'homing', branch: 'B', weaponReq: 5,
      name: '스웜 락온 포드', icon: '🎯', roleTag: '단일 극딜',
      compare: '광역 폭파 vs 단일 극딜',
      summary: '고체력 12연사 집중 락온(+10%/타) · 처치 시 잔탄 전이',
      desc: '보스·고체력 적에게 12연사 락온 집중 포격(연속 명중당 +10%) · 처치 시 남은 미사일이 즉시 전이!'
    },

    {
      id: 'evo_nova_frag', weapon: 'shrapnel', branch: 'A', weaponReq: 5,
      name: '연쇄 파편', icon: '💥', roleTag: '즉발 비산',
      compare: '즉발 비산 vs 지역 장악',
      summary: '처치·보스 5타마다 대형 파편 8발 → 2차 연쇄 분열',
      desc: '적 처치 또는 보스·엘리트 5타마다 대형 파편 8발이 비산하고 2차 연쇄 분열을 일으킵니다.'
    },
    {
      id: 'evo_slag_minefield', weapon: 'shrapnel', branch: 'B', weaponReq: 5,
      name: '슬래그 마인필드', icon: '🧨', roleTag: '지역 장악',
      compare: '즉발 비산 vs 지역 장악',
      summary: '처치·보스 5타마다 파편 지뢰 6개 3초 부유 → 접촉 폭발',
      desc: '적 처치 또는 보스·엘리트 5타마다 파편 지뢰 6개를 3초간 살포해 접촉 시 고화력 폭발을 일으킵니다.'
    },

    {
      id: 'evo_phoenix_wake', weapon: 'trail', branch: 'A', weaponReq: 5,
      name: '피닉스 웨이크', icon: '🐦🔥', roleTag: '생존·지속',
      compare: '생존·지속 vs 기동 폭딜',
      summary: '청백 불꽃 장판 20개(화상 2배) · 처치/틱 시 회복',
      desc: '청백 불꽃 장판 20개(화상 2배)를 전개하고 장판 위 처치/틱 시 체력을 회복합니다.'
    },
    {
      id: 'evo_ignition_trail', weapon: 'trail', branch: 'B', weaponReq: 5,
      name: '이그니션 트레일', icon: '🔥', roleTag: '기동 폭딜',
      compare: '생존·지속 vs 기동 폭딜',
      summary: '0.8초 뒤 연쇄 폭발(이속 비례 2배) · 그레이즈 전체 기폭',
      desc: '설치한 화염 장판이 0.8초 뒤 이속 비례 2배 피해로 연쇄 폭발하며, 그레이즈 시 모든 장판을 즉시 기폭합니다.'
    },

    // =========================================================
    // 🛡️ 2. 이지스 계열 (전용 4 · 공용 2 -> 12진화)
    // =========================================================
    {
      id: 'evo_titan_aegis', weapon: 'aegis_bash', branch: 'A', weaponReq: 5,
      name: '타이탄 방벽', icon: '🛡️', roleTag: '전방위 수비',
      compare: '전방위 수비 vs 카운터 반사',
      summary: '360° 황금 방패 파동 · 최대 체력 비례 피해 · 기절 · 회복',
      desc: '360° 근접 황금 방패 파동 · 최대 체력 비례 피해 · 기절 · 타격 시 체력 회복.'
    },
    {
      id: 'evo_reactive_fortress', weapon: 'aegis_bash', branch: 'B', weaponReq: 5,
      name: '리액티브 포트리스', icon: '🛡️', roleTag: '카운터 반사',
      compare: '전방위 수비 vs 카운터 반사',
      summary: '피격(실드 포함) 40% 저장(상한 150% HP) → 장거리 강타 + 탄환 반사',
      desc: '받은 피해(실드 방어 포함)의 40%를 저장(최대 HP 150% 상한)해 장거리 강타로 방출하고 적 탄환을 반사합니다.'
    },

    {
      id: 'evo_mjolnir', weapon: 'hammer', branch: 'A', weaponReq: 5,
      name: '묠니르 스매시', icon: '⚡', roleTag: '직선 화력',
      compare: '직선 화력 vs 전방위 CC',
      summary: '3갈래 직선 지진 균열 + 경로 3낙뢰 · 보스·실드 1.4배',
      desc: '3갈래 직선 지진 균열과 경로 3낙뢰를 내려치며 보스·실드에게 1.4배 피해를 가합니다.'
    },
    {
      id: 'evo_thunder_anvil', weapon: 'hammer', branch: 'B', weaponReq: 5,
      name: '썬더 앤빌', icon: '🔨', roleTag: '전방위 CC',
      compare: '직선 화력 vs 전방위 CC',
      summary: '원형 대충격파 + 3초 감속 전격 지대 · 기절 적 감전 2배',
      desc: '전방위 원형 대충격파 후 3초간 감속 전격 지대를 남겨 기절한 적에게 2배 감전 피해를 가합니다.'
    },

    {
      id: 'evo_sawstorm', weapon: 'orbital', branch: 'A', weaponReq: 5,
      name: '플라즈마 톱날 폭풍', icon: '⚙️', roleTag: '초근접 철벽',
      compare: '초근접 철벽 vs 근·중거리',
      summary: '이중 궤도 고속 톱날 8개 · 100% 탄환 분쇄',
      desc: '이중 궤도 고속 톱날 8개가 100% 탄환을 분쇄하며 초근접 적을 갈아버립니다.'
    },
    {
      id: 'evo_orbital_burst', weapon: 'orbital', branch: 'B', weaponReq: 5,
      name: '오비탈 버스트', icon: '🪐', roleTag: '근·중거리',
      compare: '초근접 철벽 vs 근·중거리',
      summary: '톱날 6개 회전 → 4초마다 사방 확장·투척 후 귀환(치명 +30%)',
      desc: '톱날 6개가 회전하다 4초마다 사방으로 크게 확장 투척된 뒤 귀환합니다(확장 중 치명타 +30%).'
    },

    {
      id: 'evo_moonblade', weapon: 'katana', branch: 'A', weaponReq: 5,
      name: '월광 진공참', icon: '🌙', roleTag: '광역 난무',
      compare: '광역 난무 vs 고체력 암살',
      summary: '360° 이중 월광참 + 4방향 짧은 관통 검기 · 표식',
      desc: '360° 이중 월광참과 4방향 관통 월광 검기를 날리며 🎯 약점 표식을 새깁니다.'
    },
    {
      id: 'evo_iaido_flash', weapon: 'katana', branch: 'B', weaponReq: 5,
      name: '잔월 일섬', icon: '⚡', roleTag: '고체력 암살',
      compare: '광역 난무 vs 고체력 암살',
      summary: '고체력·표식 십자 3연참 · 표식 확정 치명 · 처치 쿨 35% 반환',
      desc: '고체력·표식 적을 관통하는 십자 3연참(표식 적 확정 치명) · 처치 시 쿨 35% 반환(회당 1회·하한 35%) + 잔여 전이.'
    },

    {
      id: 'evo_voltrunner', weapon: 'coil', branch: 'A', weaponReq: 5,
      name: '볼트 러너', icon: '🌩️', roleTag: '기동·지속',
      compare: '기동·지속 vs 축적 EMP',
      summary: '상시 전격 오라 + 8연쇄 낙뢰 · 방전 시 이속 버프',
      desc: '상시 전격 오라와 8연쇄 낙뢰를 방출하며 방전 시 이동 속도 버프를 획득합니다.'
    },
    {
      id: 'evo_emp_capacitor', weapon: 'coil', branch: 'B', weaponReq: 5,
      name: 'EMP 캐패시터', icon: '🔋', roleTag: '축적 EMP',
      compare: '기동·지속 vs 축적 EMP',
      summary: '3단계 충전 풀방전 초대형 EMP (탄환 소거·2초 기절·실드 회복)',
      desc: '3단계 충전 후 풀방전 시 초대형 EMP를 터뜨려 적 탄환 소거 · 2초 기절 · 에너지 실드 재충전을 가속합니다.'
    },

    {
      id: 'evo_inferno', weapon: 'flamer', branch: 'A', weaponReq: 5,
      name: '인페르노 브레스', icon: '🐉', roleTag: '지속 방사',
      compare: '지속 방사 vs 화상 기폭',
      summary: '양방향 연속 푸른 플라즈마 · 화상 2배 · 피격/실드 시 360° 반사',
      desc: '양방향 고온 푸른 플라즈마 연속 방사(화상 2배) · 피격 또는 실드 방어 시 360° 화염 반사 폭풍 발동!'
    },
    {
      id: 'evo_flash_over', weapon: 'flamer', branch: 'B', weaponReq: 5,
      name: '플래시 오버', icon: '💥', roleTag: '화상 기폭',
      compare: '지속 방사 vs 화상 기폭',
      summary: '고압 연속 화염 · 화상 누적 시 스택 소모 대폭발 확산',
      desc: '고압 화염 스트림을 연속 방사해 화상 중첩을 쌓고, 누적 적 타격 시 스택을 소모해 화염 대폭발을 확산시킵니다.'
    },

    // =========================================================
    // 🌩️ 3. 아크 메이지 계열 (전용 3 · 공용 3 -> 12진화)
    // =========================================================
    {
      id: 'evo_tempest', weapon: 'chain', branch: 'A', weaponReq: 5,
      name: '테슬라 템페스트', icon: '🌩️', roleTag: '광역 확산',
      compare: '광역 확산 vs 소수 강타',
      summary: '10연쇄 초광역 번개 + 감전 적 타격 시 소형 방전 폭발',
      desc: '10연쇄 초광역 번개 폭풍이 감전을 퍼뜨리며, 이미 감전된 적 타격 시 소형 방전 폭발을 일으킵니다.'
    },
    {
      id: 'evo_overcharge_arc', weapon: 'chain', branch: 'B', weaponReq: 5,
      name: '오버차지 아크', icon: '⚡', roleTag: '소수 강타',
      compare: '광역 확산 vs 소수 강타',
      summary: '4연쇄 왕복 튕김(+35%/타) + 막타 폭발 · 처치 시 잔여 전이',
      desc: '고체력·소수 적 사이를 4회 왕복 튕기며 타격당 +35% 증폭 후 막타 폭발! 대상 처치 시 잔여 연쇄가 즉시 전이됩니다.'
    },

    {
      id: 'evo_singularity', weapon: 'blackhole', branch: 'A', weaponReq: 5,
      name: '초거대 특이점', icon: '🕳️', roleTag: '고정 폭파',
      compare: '고정 폭파 vs 이동 흡수',
      summary: '초대형 1점 흡인 블랙홀 · 종료 시 초신성 대폭발',
      desc: '초대형 1점 흡인 블랙홀로 적을 끌어모은 뒤 종료 시 초신성 대폭발을 일으킵니다.'
    },
    {
      id: 'evo_twin_quasar', weapon: 'blackhole', branch: 'B', weaponReq: 5,
      name: '쌍성 퀘이사', icon: '🌌', roleTag: '이동 흡수',
      compare: '고정 폭파 vs 이동 흡수',
      summary: '소형 블랙홀 2기 공전 추적 · 경로 적 흡인 + 탄환 흡수',
      desc: '소형 블랙홀 2개가 서로 공전하며 적을 추적 이동하고 경로의 적 흡인 및 적 탄환을 흡수합니다.'
    },

    {
      id: 'evo_storm_judgment', weapon: 'thunder', branch: 'A', weaponReq: 5,
      name: '폭풍 심판', icon: '🌩️', roleTag: '즉발 폭격',
      compare: '즉발 폭격 vs 추적 구역',
      summary: '5발 동시 즉발 낙뢰 · 상태이상 적 타격 시 3연쇄 방전',
      desc: '5발 동시 즉발 낙뢰를 내리꽂고, 상태이상 적 타격 시 주변으로 3연쇄 방전을 전파합니다.'
    },
    {
      id: 'evo_storm_cloud', weapon: 'thunder', branch: 'B', weaponReq: 5,
      name: '스톰 클라우드', icon: '⛈️', roleTag: '추적 구역',
      compare: '즉발 폭격 vs 추적 구역',
      summary: '적 밀집 지점 6초 추적 뇌운 · 초당 낙뢰 2회 + 감전 장판',
      desc: '적 밀집 지점을 6초간 추적하는 뇌운을 소환해 초당 2회 낙뢰와 지면 감전 장판을 생성합니다.'
    },

    {
      id: 'evo_absolute_zero', weapon: 'frost', branch: 'A', weaponReq: 5,
      name: '절대영도', icon: '🧊', roleTag: '광역 파동',
      compare: '광역 파동 vs 지형·파쇄',
      summary: '전방위 2중 냉기 파동 · 70% 감속 + 확률 기절 파쇄',
      desc: '전방위 2중 냉기 파동으로 70% 강력 감속과 확률 기절 파쇄를 발동합니다.'
    },
    {
      id: 'evo_permafrost_field', weapon: 'frost', branch: 'B', weaponReq: 5,
      name: '퍼머프로스트 필드', icon: '❄️', roleTag: '지형·파쇄',
      compare: '광역 파동 vs 지형·파쇄',
      summary: '전방 빙판 지대 7초(감속 40%) · 냉기 적 처치 시 파쇄 폭발',
      desc: '전방에 7초 지속 빙판 지대를 전개(감속 40% · 냉기 중첩)하고 냉기 적 처치 시 파쇄 폭발을 일으킵니다.'
    },

    {
      id: 'evo_hellfire', weapon: 'hazard', branch: 'A', weaponReq: 5,
      name: '지옥불 역병지대', icon: '🌋', roleTag: '고정 이중원소',
      compare: '고정 이중원소 vs 이동·방깎',
      summary: '초대형 용암 역병지대 · 화상 + 중독 동시 폭격',
      desc: '초대형 용암 역병지대를 설치해 🔥 화상과 ☠️ 중독을 동시에 폭격합니다.'
    },
    {
      id: 'evo_blight_cloud', weapon: 'hazard', branch: 'B', weaponReq: 5,
      name: '블라이트 클라우드', icon: '☣️', roleTag: '이동·방깎',
      compare: '고정 이중원소 vs 이동·방깎',
      summary: '적 밀집 추적 독 구름(받피증 +30% 부식) · 처치 시 분열',
      desc: '적 밀집 지역을 추적하는 독 구름(받는 피해 +30% 부식)을 생성하고 중독 적 처치 시 구름이 분열합니다.'
    },

    {
      id: 'evo_armageddon', weapon: 'meteor_strike', branch: 'A', weaponReq: 5,
      name: '아마겟돈 폴', icon: '☄️', roleTag: '대형 한방',
      compare: '대형 한방 vs 융단 폭격',
      summary: '초대형 유성 4발 + 용암 장판 · 화상 2배 · 타 원소 즉시 기폭',
      desc: '초대형 유성 4발과 용암 장판을 투하하며 착탄 적의 타 원소 상태이상을 즉시 연쇄 기폭합니다.'
    },
    {
      id: 'evo_starfall_rain', weapon: 'meteor_strike', branch: 'B', weaponReq: 5,
      name: '스타폴 샤워', icon: '🌠', roleTag: '융단 폭격',
      compare: '대형 한방 vs 융단 폭격',
      summary: '쿨 단축 · 3초간 소형 화염 유성 12~14발 융단 폭격 + 피버 충전',
      desc: '쿨타임을 대폭 단축하고 3초간 시야 전체에 소형 화염 유성 12~14발을 쏟아부으며 피버를 충전합니다.'
    },

    // =========================================================
    // 🤖 4. 오퍼레이터 계열 (전용 4 · 공용 2 -> 12진화)
    // =========================================================
    {
      id: 'evo_swarm', weapon: 'drone', branch: 'A', weaponReq: 5,
      name: '팬텀 드론 편대', icon: '🛸', roleTag: '공격 물량',
      compare: '공격 물량 vs 호위·생존',
      summary: '정예 드론 5기 편대 · 고속 연사 + 5발마다 유도 미사일',
      desc: '정예 드론 5기 편대가 고속 연사하며 각 드론 5발마다 유도 미사일을 일제 사격합니다.'
    },
    {
      id: 'evo_guardian_drone', weapon: 'drone', branch: 'B', weaponReq: 5,
      name: '가디언 드론 어레이', icon: '🛠️', roleTag: '호위·생존',
      compare: '공격 물량 vs 호위·생존',
      summary: '방어 드론 3기 선회 · 근접 요격 + 탄환 파괴 · 실드 충전',
      desc: '방어 드론 3기가 주위를 선회하며 근접 적 요격 및 적 탄환을 파괴하고, 누적 요격마다 방벽/실드를 충전합니다.'
    },

    {
      id: 'evo_mirror', weapon: 'clone', branch: 'A', weaponReq: 5,
      name: '스킬 미러', icon: '🪞', roleTag: '스킬 복제',
      compare: '스킬 복제 vs 유인·자폭',
      summary: '분신 3기 고정 · 액티브 스킬 발동 시 분신도 동시 시전',
      desc: '분신 3기를 상시 전개하며 액티브 스킬 발동 시 분신 위치에서도 미니 스킬을 동시 시전합니다.'
    },
    {
      id: 'evo_phantom_decoy', weapon: 'clone', branch: 'B', weaponReq: 5,
      name: '팬텀 데코이', icon: '💥', roleTag: '유인·자폭',
      compare: '스킬 복제 vs 유인·자폭',
      summary: '주변 적 약한 흡인 미끼 분신 2기 · 종료 시 대형 자폭 + 표식',
      desc: '주변 적을 약하게 끌어당기는 미끼 분신 2기를 배치하고, 만료/파괴 시 대형 자폭과 약점 표식을 부여합니다.'
    },

    {
      id: 'evo_hyper_sentinel', weapon: 'over_sentinel', branch: 'A', weaponReq: 5,
      name: '하이퍼 세라핌', icon: '🌟', roleTag: '피버 화력',
      compare: '피버 화력 vs 피버 엔진',
      summary: '정예 센티널 3기 · 피버 중 전장 광역 초전도 낙뢰 지원',
      desc: '정예 센티널 3기 편대가 피버 발동 중 전장에 광역 초전도 낙뢰를 지원 사격합니다.'
    },
    {
      id: 'evo_fever_reactor', weapon: 'over_sentinel', branch: 'B', weaponReq: 5,
      name: '피버 리액터', icon: '🔋', roleTag: '피버 엔진',
      compare: '피버 화력 vs 피버 엔진',
      summary: '지휘 센티널 1기 · 피버 충전 2.5배 · 피버 시 전 무기 쿨 50% 감소',
      desc: '지휘 센티널 1기가 피버 충전을 2.5배로 가속하고, 피버 진입 시 전 무기 남은 쿨 50% 감소(내부 쿨 10초) + 지속 +2.5초!'
    },

    {
      id: 'evo_railgun_turret', weapon: 'turret', branch: 'A', weaponReq: 5,
      name: '오토 레일포대', icon: '🏰', roleTag: '자동 화력',
      compare: '자동 화력 vs 거점 버프',
      summary: '레이저·유도탄 동시 사격 중화기 포대 (최대 4기)',
      desc: '레이저와 유도탄을 동시 사격하는 중화기 포대를 최대 4기까지 설치합니다.'
    },
    {
      id: 'evo_tactical_beacon', weapon: 'turret', branch: 'B', weaponReq: 5,
      name: '전술 거점 포대', icon: '🗼', roleTag: '거점 버프',
      compare: '자동 화력 vs 거점 버프',
      summary: '전술 포대 2기 · 반경 내 모든 무기 공속 +25% · 받피감 20% + 넉백',
      desc: '전술 거점 포대 2기를 설치해 범위 내 아군의 모든 무기 공속 +25% · 받는 피해 -20% 및 주기적 근접 넉백을 제공합니다.'
    },

    {
      id: 'evo_blizzard', weapon: 'wisp', branch: 'A', weaponReq: 5,
      name: '블리자드 코어', icon: '💎', roleTag: '원거리 편대',
      compare: '원거리 편대 vs 빙결 장막',
      summary: '위습 3기 편대 · 냉기 광선 명중 시 연쇄 빙결 파쇄',
      desc: '위습 3기 편대가 냉기 광선을 발사해 명중 시 연쇄 빙결 파쇄를 일으킵니다.'
    },
    {
      id: 'evo_aurora_wisp', weapon: 'wisp', branch: 'B', weaponReq: 5,
      name: '오로라 위습', icon: '🌌', roleTag: '빙결 장막',
      compare: '원거리 편대 vs 빙결 장막',
      summary: '거대 위습 1기 공전 · 광범위 냉기 오라(감속 55%) + 중첩 파쇄',
      desc: '거대 오로라 위습 1기가 공전하며 광범위 상시 냉기 오라(감속 55%)를 전개하고 중첩 시 자동 파쇄 폭발!'
    },

    {
      id: 'evo_fortress', weapon: 'pylon', branch: 'A', weaponReq: 5,
      name: '테슬라 요새', icon: '🏰', roleTag: '수비 진지',
      compare: '수비 진지 vs 능동 절단',
      summary: '파일런 4기 전격선 2.2배 · 주변 150px 적·탄환 감속 진지',
      desc: '파일런 4기의 전격선 위력 2.2배 및 주변 150px 적·탄환 감속 중력 진지를 전개합니다.'
    },
    {
      id: 'evo_arc_tether', weapon: 'pylon', branch: 'B', weaponReq: 5,
      name: '아크 테더 타워', icon: '⚡', roleTag: '능동 절단',
      compare: '수비 진지 vs 능동 절단',
      summary: '파일런↔플레이어 420px 전격선 절단(0.25초 틱) + 6연쇄 낙뢰',
      desc: '420px 내 파일런과 플레이어 사이에 고압 전격선을 연결해 스치는 적을 절단(0.25초 틱)하고 6연쇄 낙뢰를 발사합니다.'
    },

    // =========================================================
    // 🎯 5. 데드아이 계열 (전용 3 · 공용 3 -> 12진화)
    // =========================================================
    {
      id: 'evo_rail_cannon', weapon: 'rail_sniper', branch: 'A', weaponReq: 5,
      name: '오메가 레일캐논', icon: '☄️', roleTag: '처치 순환',
      compare: '처치 순환 vs 보스 3점사',
      summary: '순간 100% 치명 푸른 전격 레일 빔 + 충격 폭발 · 처치 시 쿨 40% 반환',
      desc: '초고속 푸른 전격 레일 빔을 순간 발사해 경로 전체를 100% 확정 치명타로 관통·폭발시키며, 처치 시 쿨타임 40%를 반환합니다.'
    },
    {
      id: 'evo_triple_repeater', weapon: 'rail_sniper', branch: 'B', weaponReq: 5,
      name: '트리플 리피터', icon: '🔭', roleTag: '보스 3점사',
      compare: '처치 순환 vs 보스 3점사',
      summary: '고체력 우선 관통 3점사 · 2발 +30%, 3발 +70% + 실드 관통',
      desc: '고체력 적에게 고속 관통 레일탄 3점사! 연속 명중 시 2발째 +30%, 3발째 +70% 증폭 및 실드 관통 피해.'
    },

    {
      id: 'evo_orbital_judgment', weapon: 'ion_cannon', branch: 'A', weaponReq: 5,
      name: '오비탈 저지먼트', icon: '☄️', roleTag: '단일 집중',
      compare: '단일 집중 vs 다수 동시',
      summary: '고체력 적 3연속 초대형 궤도 빔 · 실드 2배 · 약점 표식(+50%)',
      desc: '고체력 적에게 3연속 초대형 궤도 빔을 폭격(실드 2배 · 약점 표식 +50% · 치명타 +45%).'
    },
    {
      id: 'evo_satellite_barrage', weapon: 'ion_cannon', branch: 'B', weaponReq: 5,
      name: '새틀라이트 배러지', icon: '🛰️', roleTag: '다수 동시',
      compare: '단일 집중 vs 다수 동시',
      summary: '표식·고체력 최대 8기 동시 이온탄 낙하 · 실드 파괴 + 감전',
      desc: '표식 및 고체력 적 최대 8기 머리 위에 동시 이온탄을 낙하시켜 실드를 파괴하고 감전을 부여합니다.'
    },

    {
      id: 'evo_death_magnum', weapon: 'mark_revolver', branch: 'A', weaponReq: 5,
      name: '데스 마크 매그넘', icon: '🔫', roleTag: '보스 처형',
      compare: '보스 처형 vs 군집 연쇄',
      summary: '보스·표식 6연발 팬닝 · 표식 확정 치명 + 6발째 약점 폭발',
      desc: '보스·표식 우선 6연발 초고속 팬닝 · 표식 적 100% 치명타 + 6발째 약점 폭발(보스 1.5배)!'
    },
    {
      id: 'evo_killchain_revolver', weapon: 'mark_revolver', branch: 'B', weaponReq: 5,
      name: '킬 체인 리볼버', icon: '🔫', roleTag: '군집 연쇄',
      compare: '보스 처형 vs 군집 연쇄',
      summary: '전방 집중 4연발(+멀티샷) · 처치 시 주변 2기 자동 유도 연쇄탄 + 쿨 50% 반환',
      desc: '가장 가까운 위협 방향으로 고속 관통탄 4발(+멀티샷)을 집중 사격! 적 처치(또는 보스 3타) 시 주변 2기에게 자동 유도 연쇄탄이 전이되며 쿨타임 50%를 반환합니다.'
    },

    {
      id: 'evo_starlight_bow', weapon: 'photon_crossbow', branch: 'A', weaponReq: 5,
      name: '스타라이트 볼트', icon: '✨', roleTag: '다발 연계',
      compare: '다발 연계 vs 관통 성장',
      summary: '5연발 고치명 화살 · 표식 적 명중 시 천공 폭발 + 관통 광파',
      desc: '5연발 고치명 광속 화살 · 표식 적 명중 시 연쇄 천공 폭발과 관통 광파를 방출합니다.'
    },
    {
      id: 'evo_solar_javelin', weapon: 'photon_crossbow', branch: 'B', weaponReq: 5,
      name: '솔라 재블린', icon: '🏹', roleTag: '관통 성장',
      compare: '다발 연계 vs 관통 성장',
      summary: '초대형 단발 광자 창 · 무한 관통당 크기·피해 +15% + 화상',
      desc: '초대형 단발 광자 창을 투척해 무한 관통하며, 관통할 때마다 크기와 피해가 +15%씩 증폭되고 화상을 부여합니다.'
    },

    {
      id: 'evo_rotary_laser', weapon: 'laser', branch: 'A', weaponReq: 5,
      name: '로터리 레이저 어레이', icon: '🌐', roleTag: '교차 스윕',
      compare: '교차 스윕 vs 단일 멜팅',
      summary: '전방 2갈래 초고출력 레이저 저속 교차 스윕 · 실드 +25%',
      desc: '가장 가까운 위협 방향을 중심으로 2갈래 초고출력 네온 레이저가 좌우 ±50°를 저속 교차 스윕하며 전방의 적을 확실히 절단합니다(실드 피해 +25%).'
    },
    {
      id: 'evo_prism_focus', weapon: 'laser', branch: 'B', weaponReq: 5,
      name: '프리즘 포커스', icon: '🔬', roleTag: '단일 멜팅',
      compare: '회전 광역 vs 단일 멜팅',
      summary: '고체력 1기 집중 조사(최대 2.5배) · 처치 시 배율 절반 전이',
      desc: '고체력 적 1기에게 고밀도 레이저를 집중 조사해 지속 비례 피해 최대 2.5배 · 처치 시 배율 절반을 유지해 즉시 전이!'
    },

    {
      id: 'evo_glacier_lance', weapon: 'icicle', branch: 'A', weaponReq: 5,
      name: '글레이셔 배라지', icon: '🔱', roleTag: '고속 연사',
      compare: '고속 연사 vs 축적 폭파',
      summary: '초고속 3연발 관통 빙창 · 냉기/기절 1.8배 + 4방향 파편',
      desc: '초고속 3연발 관통 빙창을 발사하며 냉기/기절 적 1.8배 피해 및 명중마다 4방향 얼음 파편을 비산합니다.'
    },
    {
      id: 'evo_frost_impale', weapon: 'icicle', branch: 'B', weaponReq: 5,
      name: '서리 박제 창', icon: '🧊', roleTag: '축적 폭파',
      compare: '고속 연사 vs 축적 폭파',
      summary: '빙창 박혀 잔류(최대 5개) · 5개 누적/처치 시 파쇄 대폭발',
      desc: '빙창이 적의 몸에 박혀 잔류(최대 5개)하며, 5개 누적 또는 대상 처치 시 박힌 수에 비례해 파쇄 대폭발!'
    },

    // =========================================================
    // 🩸 6. 크림슨 계열 (전용 6 · 전체 독점 -> 12진화)
    // =========================================================
    {
      id: 'evo_blood_reaper', weapon: 'lance', branch: 'A', weaponReq: 5,
      name: '블러드 리퍼', icon: '🔱', roleTag: '자해 폭딜',
      compare: '자해 폭딜 vs 오버실드',
      summary: 'HP 4% 소모(20% 안전선) · 혈창 5연발 · 잃은 체력 비례 +65%',
      desc: 'HP 4% 소모(20% 안전선) · 거대 혈창 5연발 · 잃은 체력 비례 최대 +65% 폭딜 및 저체력 흡혈.'
    },
    {
      id: 'evo_scarlet_drain', weapon: 'lance', branch: 'B', weaponReq: 5,
      name: '스칼렛 드레인', icon: '💉', roleTag: '오버실드',
      compare: '자해 폭딜 vs 오버실드',
      summary: 'HP 소모 삭제 · 혈창 3연발 · 타격 흡혈 + 초과 회복 방벽 전환',
      desc: 'HP 소모 없이 관통 혈창 3연발! 타격 시 체력을 흡수하고 최대 체력 초과 회복량을 임시 혈액 방벽으로 전환합니다.'
    },

    {
      id: 'evo_crimson_eclipse', weapon: 'blood_scythe', branch: 'A', weaponReq: 5,
      name: '크림슨 이클립스', icon: '🌑', roleTag: '근접 광역',
      compare: '근접 광역 vs 투척·처형',
      summary: '360° 혈월 이중 참격 + 4방향 흡혈 검기 · 잃은 체력 +75% · ⚡ 감전',
      desc: '360° 혈월 이중 낫 참격과 4방향 흡혈 검기를 날리며 잃은 체력 비례 최대 +75% 폭딜과 ⚡ 감전을 가합니다.'
    },
    {
      id: 'evo_soul_harvester', weapon: 'blood_scythe', branch: 'B', weaponReq: 5,
      name: '소울 하베스터', icon: '🪓', roleTag: '투척·처형',
      compare: '근접 광역 vs 투척·처형',
      summary: '거대 낫 투척·회전 복귀 · HP 20% 이하 즉결 처형(보스 +45%) · ⚡ 감전',
      desc: '거대 낫을 전방에 투척해 회전 복귀시키며 HP 20% 이하 일반 적(엘리트 10%) 즉결 처형 · 보스 +45% 피해 · ⚡ 감전 + 회복.'
    },

    {
      id: 'evo_vampire_swarm', weapon: 'crimson_bat', branch: 'A', weaponReq: 5,
      name: '뱀파이어 로드 편대', icon: '🧛', roleTag: '물량 흡혈',
      compare: '물량 흡혈 vs 탱커 소환',
      summary: '정예 흡혈 박쥐 6기 · 관통 물어뜯기 · 맹독 2중첩 · 흡혈',
      desc: '정예 흡혈 박쥐 6기 편대가 적을 관통 물어뜯으며 ☠️ 맹독 2중첩과 상시 흡혈을 제공합니다.'
    },
    {
      id: 'evo_blood_behemoth', weapon: 'crimson_bat', branch: 'B', weaponReq: 5,
      name: '블러드 베히모스', icon: '🦇', roleTag: '탱커 소환',
      compare: '물량 흡혈 vs 탱커 소환',
      summary: '거대 혈마수 1기 · 돌진 광역 할퀴기 + 주인 피해 25% 흡수',
      desc: '거대 혈마수 1기를 소환해 적에게 돌진 광역 할퀴기를 가하고, 주인이 받는 피해의 25%를 대신 흡수합니다.'
    },

    {
      id: 'evo_crimson_chains', weapon: 'blood_whip', branch: 'A', weaponReq: 5,
      name: '선혈 역병 사슬', icon: '⛓️', roleTag: '자해 채찍',
      compare: '자해 채찍 vs 결박·공유',
      summary: 'HP 3% 소모(20% 안전선) 자동 조준 3갈래 광역 사슬 · 맹독 2중첩',
      desc: 'HP 3% 소모(20% 안전선) 가장 가까운 적 방향으로 3갈래 광역 사슬 강타 · ☠️ 맹독 2중첩 · 잃은 체력 비례 +60% · 처치 회복.'
    },
    {
      id: 'evo_blood_binder', weapon: 'blood_whip', branch: 'B', weaponReq: 5,
      name: '블러드 바인더', icon: '🪝', roleTag: '결박·공유',
      compare: '자해 채찍 vs 결박·공유',
      summary: 'HP 소모 삭제 · 6기 결박(감속 60%·1초 기절) + 피해 35% 공유',
      desc: 'HP 소모 없이 최인접 적 중심 6기를 선혈 사슬로 결박(감속 60% · 1초 기절)하고 서로 받는 피해의 35%를 공유!'
    },

    {
      id: 'evo_crimson_cataclysm', weapon: 'blood_nova', branch: 'A', weaponReq: 5,
      name: '선혈 대재앙', icon: '🫀', roleTag: '자해 폭파',
      compare: '자해 폭파 vs 지속 오라',
      summary: 'HP 5% 소모(20% 안전선) 2연속 화염 대폭발 · 저체력 반경 +25% · 🔥 화상',
      desc: 'HP 5% 소모(20% 안전선) 2연속 핏빛 화염 대폭발(🔥 화상) · HP 50% 이하 시 반경 +25% & ☠️ 맹독 3중첩!'
    },
    {
      id: 'evo_blood_aura', weapon: 'blood_nova', branch: 'B', weaponReq: 5,
      name: '혈류 공명 오라', icon: '🩸', roleTag: '지속 오라',
      compare: '자해 폭파 vs 지속 오라',
      summary: 'HP 소모 삭제 · 상시 핏빛 오라(🔥 화상+흡혈) · 저체력 공·이속 +25%',
      desc: 'HP 소모 삭제 · 상시 핏빛 오라로 주변 적에게 지속 화염 피해(🔥 화상)와 흡혈을 가하며, 잃은 체력 비례 공속·이속 최대 +25%!'
    },

    {
      id: 'evo_hemorrhage_domain', weapon: 'blood_spike', branch: 'A', weaponReq: 5,
      name: '선혈 지배 영역', icon: '🩸', roleTag: '지역 장악',
      compare: '지역 장악 vs 추적 극딜',
      summary: '적 밀집 구역 선혈 장판 → 3초간 가시 3연속 분출 · 🔥 화상 · ☠️ 맹독',
      desc: '적 밀집 구역에 광역 선혈 장판을 전개해 3초간 가시를 3연속 분출하며 🔥 화상과 ☠️ 맹독을 부여합니다.'
    },
    {
      id: 'evo_crimson_stalker', weapon: 'blood_spike', branch: 'B', weaponReq: 5,
      name: '피의 추적 가시', icon: '🥀', roleTag: '추적 극딜',
      compare: '지역 장악 vs 추적 극딜',
      summary: '맹독·고체력 적 3초 추적 대형 혈창 5연속 분출 · 🔥 화상 · ☠️ 맹독',
      desc: '맹독·고체력 적을 3초간 추적하며 발밑에 대형 혈창을 5연속 분출(🔥 화상·☠️ 맹독)하고, 처치 시 잔여 횟수가 인접 적으로 전이!'
    }
  ];

  // data.js에서 노출한 동일 참조(EVOLUTIONS, EVO_MAP, WEAPON_EVO_BRANCHES)를 인플레이스 채우기
  GD.EVOLUTIONS.length = 0;
  for (const key of Object.keys(GD.EVO_MAP)) delete GD.EVO_MAP[key];
  for (const key of Object.keys(GD.WEAPON_EVO_BRANCHES)) delete GD.WEAPON_EVO_BRANCHES[key];

  for (const evo of EVOLUTIONS_DATA) {
    GD.EVOLUTIONS.push(evo);
    GD.EVO_MAP[evo.id] = evo;
    if (!GD.WEAPON_EVO_BRANCHES[evo.weapon]) GD.WEAPON_EVO_BRANCHES[evo.weapon] = [];
    GD.WEAPON_EVO_BRANCHES[evo.weapon].push(evo);
  }

  GD.getWeaponEvoBranches = function getWeaponEvoBranches(weaponId) {
    return GD.WEAPON_EVO_BRANCHES[weaponId] || [];
  };

  GD.getActiveWeaponEvo = function getActiveWeaponEvo(evolutionsObj, weaponId) {
    if (!evolutionsObj || !weaponId) return null;
    const branches = GD.WEAPON_EVO_BRANCHES[weaponId];
    if (!branches) return null;
    for (let i = 0; i < branches.length; i++) {
      if (evolutionsObj[branches[i].id]) return branches[i];
    }
    return null;
  };

  GD.hasWeaponEvolved = function hasWeaponEvolved(evolutionsObj, weaponId) {
    return !!GD.getActiveWeaponEvo(evolutionsObj, weaponId);
  };

  // =========================================================
  // v3.0 4대 원소 코어 Lv.5 A/B 각성 (8종)
  // =========================================================
  const ELEMENT_AWAKENINGS_DATA = [
    {
      id: 'aw_burn_inferno', weapon: 'st_burn', branch: 'A', weaponReq: 5, isAwakening: true,
      name: '인페르노 확산', icon: '🔥', roleTag: '광역 · 확산',
      compare: '확산·장판 vs 폭딜·기폭',
      summary: '화상 지속 +35% · 화상 피해 +30% · 처치 시 화상 전파 + 소형 불장판 생성',
      desc: '화상 지속시간과 피해가 크게 증가하며, 화상 상태 적 처치 시 주변 3기에게 화상을 전파하고 소형 불장판을 생성합니다.'
    },
    {
      id: 'aw_burn_thermal', weapon: 'st_burn', branch: 'B', weaponReq: 5, isAwakening: true,
      name: '서멀 기폭', icon: '💥', roleTag: '폭딜 · 보스',
      compare: '확산·장판 vs 폭딜·기폭',
      summary: '화상 원소 반응 시 추가 고열 폭발 · 보스/엘리트 화상 피해 2배',
      desc: '화상이 포함된 원소 반응 발동 시 추가 고열 폭발을 일으키고, 보스 및 엘리트에게 가하는 화상 지속 피해가 2배로 증폭됩니다.'
    },
    {
      id: 'aw_slow_glacier', weapon: 'st_slow', branch: 'A', weaponReq: 5, isAwakening: true,
      name: '빙하 장막', icon: '🧊', roleTag: '제어 · 감속',
      compare: '감속 극대화 vs 치명·파쇄',
      summary: '냉기 감속 극대화 (+18%) · 냉기 적 이동·탄환 속도 추가 감속',
      desc: '냉기 감속 효과가 극대화되고, 냉기에 걸린 적의 이동 속도와 발사 탄환 속도를 추가로 크게 늦춥니다.'
    },
    {
      id: 'aw_slow_shatter', weapon: 'st_slow', branch: 'B', weaponReq: 5, isAwakening: true,
      name: '프로스트 섀터', icon: '💎', roleTag: '치명 · 파쇄',
      compare: '감속 극대화 vs 치명·파쇄',
      summary: '냉기 적 치명타 +18% · 피해 +16% · 처치/기절 시 얼음 파쇄 폭발',
      desc: '냉기 상태 적에게 치명타 확률과 피해가 크게 오르며, 냉기 적을 처치하거나 기절시키면 주변에 얼음 파쇄 폭발을 일으킵니다.'
    },
    {
      id: 'aw_shock_arc', weapon: 'st_shock', branch: 'A', weaponReq: 5, isAwakening: true,
      name: '연쇄 고압선', icon: '🌩️', roleTag: '광역 · 연쇄',
      compare: '연쇄 방전 vs 취약·실드파괴',
      summary: '감전 적 타격 시 주변 2~3기 연쇄 방전 (내부 쿨 0.3초)',
      desc: '감전된 적을 타격하면 0.3초마다 주변 2~3기에게 고압 연쇄 전격이 튀어 광역 화력을 극대화합니다.'
    },
    {
      id: 'aw_shock_vuln', weapon: 'st_shock', branch: 'B', weaponReq: 5, isAwakening: true,
      name: '과전압 취약', icon: '⚡', roleTag: '보스 · 취약',
      compare: '연쇄 방전 vs 취약·실드파괴',
      summary: '감전 적 받는 모든 피해 +20% · 실드 파괴력 +45%',
      desc: '감전 상태의 적이 받는 모든 피해가 20% 증가하며, 에너지 실드에 대한 파괴력이 45% 강화됩니다.'
    },
    {
      id: 'aw_poison_plague', weapon: 'st_poison', branch: 'A', weaponReq: 5, isAwakening: true,
      name: '역병 전염', icon: '☣️', roleTag: '확산 · 중첩',
      compare: '최대 8중첩·전이 vs 즉발 대폭발',
      summary: '맹독 최대 중첩 확장 (5→8) · 처치 시 맹독 중첩 인접 전이',
      desc: '맹독 최대 중첩이 8까지 확장되며, 중독된 적 처치 시 보유 중첩의 절반 이상을 주변 적들에게 전이합니다.'
    },
    {
      id: 'aw_poison_burst', weapon: 'st_poison', branch: 'B', weaponReq: 5, isAwakening: true,
      name: '신경 부식', icon: '🧪', roleTag: '폭딜 · 기폭',
      compare: '최대 8중첩·전이 vs 즉발 대폭발',
      summary: '맹독 최대 중첩 도달 시 절반 소모해 즉발 독성 대폭발',
      desc: '적의 맹독이 최대 중첩에 도달하면 즉시 중첩의 절반을 소모해 강력한 광역 독성 대폭발을 일으킵니다.'
    }
  ];

  GD.ELEMENT_AWAKENINGS.length = 0;
  for (const key of Object.keys(GD.ELEMENT_AWAKENING_MAP)) delete GD.ELEMENT_AWAKENING_MAP[key];
  for (const key of Object.keys(GD.ELEMENT_AWAKENING_BRANCHES)) delete GD.ELEMENT_AWAKENING_BRANCHES[key];

  for (const aw of ELEMENT_AWAKENINGS_DATA) {
    GD.ELEMENT_AWAKENINGS.push(aw);
    GD.ELEMENT_AWAKENING_MAP[aw.id] = aw;
    if (!GD.ELEMENT_AWAKENING_BRANCHES[aw.weapon]) GD.ELEMENT_AWAKENING_BRANCHES[aw.weapon] = [];
    GD.ELEMENT_AWAKENING_BRANCHES[aw.weapon].push(aw);
  }

  GD.getEvoOrAwakeningBranches = function getEvoOrAwakeningBranches(id) {
    return GD.WEAPON_EVO_BRANCHES[id] || GD.ELEMENT_AWAKENING_BRANCHES[id] || [];
  };

  GD.getActiveAwakening = function getActiveAwakening(evolutionsObj, coreId) {
    if (!evolutionsObj || !coreId) return null;
    const branches = GD.ELEMENT_AWAKENING_BRANCHES[coreId];
    if (!branches) return null;
    for (let i = 0; i < branches.length; i++) {
      if (evolutionsObj[branches[i].id]) return branches[i];
    }
    return null;
  };
})();
