/* =========================================================
   NEON CORE SURVIVOR v6.4 - Master Data Table (data.js)
   5+5 슬롯 / 10분 60스테이지 템포 / 만렙 보너스 너프·상한 /
   전체 화력 리밸런스 / 상점 3탭 4티어 해금·봉인 / 올 진화 26종
   ========================================================= */

window.GAME_DATA = (() => {
  const CONFIG = {
    WORLD_SIZE: 3000,
    STAGE_DURATION: 10,         // 10초마다 스테이지 상승 (9분 50초에 60스테이지 도달)
    BOSS_INTERVAL: 10,          // 10스테이지마다 보스 출현
    FINAL_STAGE: 60,            // 60스테이지 최종 보스 격파 시 엔딩
    BIOME_STAGES: 12,           // 12스테이지마다 바이옴 전환 (총 5개)
    BIOME_HP_STEP_MULT: 1.45,   // 새 바이옴 진입 시 잡몹 체력 +45% 계단식 점프
    WAVE_EVENT_INTERVAL: 32,    // 32초마다 웨이브 이벤트 (10분 템포 보정)
    FIELD_OBJECT_INTERVAL: 36,  // 36초마다 보급 포드 / 붉은 제단 출현
    BOSS_TARGET_FIGHT_SEC: 24,  // 평균 DPS 연동 보스 체력 기준(초)
    BOSS_DPS_WEIGHT: 0.55,      // 광역 평균 DPS -> 1:1 보스 환산 감쇠 계수
    BOSS_HP_CAP_MULT: 2.4,      // 보스 최대 체력 상한 배수 (baseHp 기준)
    BOSS_SHIELD_REGEN_RATIO: 0.20, // 보스 실드 재생 회복 비율 (20%)
    BOSS_SHIELD_REGEN_MAX: 2,      // 보스 실드 재생 전투당 최대 발동 횟수
    DPS_WINDOW_SEC: 12,
    GLOBAL_DMG_MULT: 0.88,      // v6.4 전역 최종 피해 보정 (-12%)

    WEAPON_SLOTS_BASE: 5,
    PASSIVE_SLOTS_BASE: 5,
    ACTIVE_SKILL_SLOTS: 1,
    BASE_REROLLS: 3,
    BASE_BANISHES: 3,
    MIN_ACTIVE_WEAPONS: 10,
    MIN_ACTIVE_PASSIVES: 10,
    TIER4_SHOP_UNLOCK_REQ: 8,

    // v6.4 만렙 보너스 최대 누적 상한 (무한 인플레이션 차단)
    MAX_BONUS_CAPS: {
      dmgMult: 0.25,        // 공격력 최대 +25% (10회)
      critDmg: 0.40,        // 치명타 피해 최대 +40% (10회)
      reactionDmg: 0.40,    // 원소 반응 피해 최대 +40% (10회)
      maxHpAdd: 100,        // 최대 체력 최대 +100 (13회)
      moveSpeedMult: 0.20,  // 이동 속도 최대 +20% (10회)
      cdrAdd: 0.10,         // 무기 쿨타임 감소 최대 -10% (10회)
      luckAdd: 0.30         // 행운 최대 +30% (10회)
    },

    // 킬 콤보
    COMBO_MAX: 50,
    COMBO_DURATION: 4.0,
    COMBO_MAX_SPD: 0.15,
    COMBO_MAX_CDR: 0.12,

    // 원소 폭주 (피버) & 그레이즈
    FEVER_MAX: 100,
    FEVER_DURATION: 5.5,
    FEVER_REACTION_GAIN: 3.5,
    FEVER_GRAZE_GAIN: 4,
    GRAZE_RADIUS: 42,
    GRAZE_CD_REDUCE: 1.0,

    ZOOM_DESKTOP: 0.80,
    ZOOM_MOBILE: 0.68,
    PLAYER_RADIUS: 10,
    PLAYER_BASE_HP: 120,
    PLAYER_BASE_SPEED: 218,
    PLAYER_PICKUP_RADIUS: 70,
    MAX_ENEMIES: 200,
    CURSE_APPEAR_CHANCE: 0.38,

    // v6.0 3인 협동 멀티플레이 설정
    COOP_MAX_PLAYERS: 3,
    COOP_SCALING: {
      1: { enemyHp: 1.0,  spawnRate: 1.0,  maxEnemies: 1.0,  xpReq: 1.0  },
      2: { enemyHp: 1.65, spawnRate: 1.30, maxEnemies: 1.15, xpReq: 1.45 },
      3: { enemyHp: 2.30, spawnRate: 1.55, maxEnemies: 1.25, xpReq: 1.85 }
    },
    COOP_DOWN_DURATION: 30.0,
    COOP_REVIVE_TIME: 2.5,
    COOP_REVIVE_RADIUS: 68,
    COOP_REVIVE_HP_RATIO: 0.40,
    COOP_MODAL_TIMEOUT: 15.0,
    COOP_PLAYER_COLORS: ['#00f0ff', '#4ade80', '#fb923c'],
    COOP_ALLY_ALPHA: 0.40
  };

  // =========================================================
  // 난이도 설정 & 시간 비례 지수 스케일링
  // =========================================================
  const DIFFICULTIES = {
    normal: {
      id: 'normal',
      name: 'NORMAL',
      enemyHpMult: 1.0,
      enemyDmgMult: 1.0,
      enemySpdMult: 1.0,
      spawnMult: 1.0,
      relicChoices: 3,
      coreMult: 1.0
    },
    hard: {
      id: 'hard',
      name: 'HARD',
      enemyHpMult: 1.38,
      enemyDmgMult: 1.30,
      enemySpdMult: 1.12,
      spawnMult: 1.18,
      relicChoices: 2,
      coreMult: 1.65
    }
  };

  function getBiomeIndexForStage(stage) {
    return Math.min(BIOMES.length - 1, Math.floor((Math.max(1, stage) - 1) / CONFIG.BIOME_STAGES));
  }

  function getTimeScaling(elapsedSec, diffId = 'normal', stage = 1) {
    const diff = DIFFICULTIES[diffId] || DIFFICULTIES.normal;
    const min = Math.max(0, elapsedSec / 60);
    const biomeIdx = getBiomeIndexForStage(stage);
    const biomeHpMult = Math.pow(CONFIG.BIOME_HP_STEP_MULT, biomeIdx);
    return {
      hpMult:     Math.pow(1 + min * 0.54, 1.45) * biomeHpMult * diff.enemyHpMult,
      bossHpMult: Math.pow(1 + min * 0.63, 1.50) * diff.enemyHpMult,
      biomeHpMult,
      dmgMult:    Math.pow(1 + min * 0.33, 1.30) * diff.enemyDmgMult,
      spdMult:    Math.min(diffId === 'hard' ? 2.15 : 1.95, Math.pow(1 + min * 0.112, 1.20) * diff.enemySpdMult)
    };
  }

  function getXpForNextLevel(level) {
    const lv = Math.max(1, level);
    if (lv <= 1) return 32;
    return Math.round(32 + lv * 26 + Math.pow(lv, 1.92) * 5.2);
  }

  // =========================================================
  // 1. 4인 개성 캐릭터 & 해금 조건 (v5.4 4대 역할 태그 리밸런스)
  // =========================================================
  const CHARACTERS = [
    {
      id: 'runner',
      name: '코어 러너',
      role: '투사체 · 기동',
      icon: '⚡',
      color: '#00f0ff',
      startWeaponLabel: '펄스 캐논 Lv.2',
      startUpgrades: { pulse: 2 },
      traitText: '이동속도 +15% · 경험치 +10% · 투사체 피해 +12%',
      stats: { moveSpeedMult: 0.15, xpMult: 0.10, projDmgMult: 0.12 },
      unlockedByDefault: true,
      unlockText: '기본 해금',
      unlockCost: 0
    },
    {
      id: 'aegis',
      name: '이지스',
      role: '근접 · 탱커',
      icon: '🛡️',
      color: '#38bdf8',
      startWeaponLabel: '오비탈 블레이드 Lv.2 (총 없음)',
      startUpgrades: { orbital: 2 },
      traitText: '최대 체력 +50 · 방어력 +15% · 이동속도 -4% · 근접 피해 +15% · 범위 +10%',
      stats: { maxHpAdd: 50, armorDrAdd: 0.15, moveSpeedMult: -0.04, meleeDmgMult: 0.15, areaMult: 0.10 },
      unlockedByDefault: false,
      unlockText: '10스테이지 보스 처치',
      unlockCost: 150
    },
    {
      id: 'arcmage',
      name: '아크 메이지',
      role: '원소 · 범위',
      icon: '🌩️',
      color: '#c084fc',
      startWeaponLabel: '체인 라이트닝 Lv.2',
      startUpgrades: { chain: 2 },
      traitText: '원소·반응 피해 +25% · 범위 +15% · 피버 충전 +15% · 최대 체력 -15',
      stats: { statusMult: 0.25, areaMult: 0.15, feverGainMult: 0.15, maxHpAdd: -15 },
      unlockedByDefault: false,
      unlockText: '20스테이지 보스 또는 진화 1회',
      unlockCost: 300
    },
    {
      id: 'operator',
      name: '오퍼레이터',
      role: '소환 · 전술',
      icon: '🤖',
      color: '#ffd166',
      startWeaponLabel: '보조 드론 Lv.2 (2기 · 본체 무사격)',
      startUpgrades: { drone: 2 },
      traitText: '소환 피해 +20% · 쿨타임 -8% · 치명타 +8% · 행운 증가 · 시작 리롤 +1 / 제외 +1',
      stats: { summonDmgMult: 0.20, cdrAdd: 0.08, critAdd: 0.08, luckAdd: 0.25, rerollAdd: 1, banishAdd: 1 },
      unlockedByDefault: false,
      unlockText: '30스테이지 보스 처치',
      unlockCost: 450
    }
  ];

  // =========================================================
  // 2. 장착형 액티브 스킬 6종 (로비에서 1개 선택 · 원소 연계)
  // =========================================================
  const ACTIVE_SKILLS = [
    {
      id: 'sk_shockwave',
      name: '전격 충격파',
      shortName: '전격파',
      icon: '💥',
      elementLabel: '⚡ 감전 연계 · 탄막 소거',
      cd: 8.5,
      color: '#00f0ff',
      desc: '주변 탄환을 지우고 적을 밀쳐내며 확정 감전을 부여합니다.'
    },
    {
      id: 'sk_cryostop',
      name: '빙결 정지',
      shortName: '빙결정지',
      icon: '⏳',
      elementLabel: '❄️ 냉기 연계 · 시간 정지',
      cd: 16.0,
      color: '#67e8f9',
      desc: '2.6초간 모든 적과 탄환을 멈추고 시야 내 적에게 냉기를 겁니다.'
    },
    {
      id: 'sk_detonate',
      name: '원소 과부하',
      shortName: '원소폭발',
      icon: '☢️',
      elementLabel: '⚗️ 전체 상태이상 즉시 폭발',
      cd: 10.5,
      color: '#ffd166',
      desc: '시야 내 상태이상이 걸린 모든 적을 즉시 폭발시켜 연쇄 반응을 촉발합니다.'
    },
    {
      id: 'sk_napalm',
      name: '네이팜 파동',
      shortName: '네이팜',
      icon: '🔥',
      elementLabel: '🔥 화상 연계 · 용암 장판',
      cd: 9.5,
      color: '#fb923c',
      desc: '주변에 화염 폭발과 지속 화상 장판을 깔아 적을 태워버립니다.'
    },
    {
      id: 'sk_gravity',
      name: '중력 붕괴',
      shortName: '중력붕괴',
      icon: '🌀',
      elementLabel: '💫 기절 + 🎯 표식 연계',
      cd: 11.0,
      color: '#c084fc',
      desc: '주변 적을 한 점으로 끌어모은 뒤 기절과 약점 표식을 동시에 새깁니다.'
    },
    {
      id: 'sk_plague',
      name: '역병 탄막',
      shortName: '역병탄막',
      icon: '☣️',
      elementLabel: '☠️ 맹독 3중첩 관통 발사',
      cd: 8.0,
      color: '#4ade80',
      desc: '사방으로 14발의 관통 독침을 쏘아 적에게 맹독 중첩을 퍼뜨립니다.'
    }
  ];

  // =========================================================
  // 3. 5개 바이옴 (12스테이지마다 전환, 배경 색감 + 환경 기믹)
  // =========================================================
  const BIOMES = [
    {
      id: 'neon_grid',
      name: '네온 그리드',
      shortLabel: '🌐 네온',
      icon: '🌐',
      stageRange: [1, 12],
      bg: '#050814',
      grid: 'rgba(0, 240, 255, 0.07)',
      border: '#ff2a85',
      gimmick: 'none',
      banner: '🌐 1구역: 네온 그리드 진입 (표준 사이버 섹터)'
    },
    {
      id: 'cryo_sector',
      name: '빙결 섹터',
      shortLabel: '❄️ 빙결',
      icon: '❄️',
      stageRange: [13, 24],
      bg: '#04101f',
      grid: 'rgba(103, 232, 249, 0.09)',
      border: '#38bdf8',
      gimmick: 'ice_slide',
      banner: '❄️ 2구역: 빙결 섹터 (미끄러운 빙판 · 빙결 반응 피해 +20%)'
    },
    {
      id: 'volt_foundry',
      name: '고압 발전소',
      shortLabel: '⚡ 발전소',
      icon: '⚡',
      stageRange: [25, 36],
      bg: '#100820',
      grid: 'rgba(250, 204, 21, 0.08)',
      border: '#facc15',
      gimmick: 'volt_strikes',
      banner: '⚡ 3구역: 고압 발전소 (전장 랜덤 낙뢰 · 적에게도 감전 피해!)'
    },
    {
      id: 'toxic_mire',
      name: '부식 늪지',
      shortLabel: '☣️ 늪지',
      icon: '☣️',
      stageRange: [37, 48],
      bg: '#05140b',
      grid: 'rgba(74, 222, 128, 0.08)',
      border: '#4ade80',
      gimmick: 'toxic_mist',
      banner: '☣️ 4구역: 부식 늪지 (독성 안개 지대 생성 · 중독 연쇄 증폭!)'
    },
    {
      id: 'void_eclipse',
      name: '심연의 일식',
      shortLabel: '🌑 심연',
      icon: '🌑',
      stageRange: [49, 999],
      bg: '#150410',
      grid: 'rgba(255, 42, 133, 0.09)',
      border: '#ffd166',
      gimmick: 'gravity_pulse',
      banner: '🌑 최종 구역: 심연의 일식 (중력 왜곡 · 경험치/코어 보너스 +20%)'
    }
  ];

  function getBiomeForStage(stage) {
    return BIOMES[getBiomeIndexForStage(stage)];
  }

  const CATEGORY_META = {
    attack:    { label: '공격 무기', css: 'card-attack' },
    summon:    { label: '소환 무기', css: 'card-summon' },
    defense:   { label: '방어 패시브', css: 'card-defense' },
    utility:   { label: '유틸 패시브', css: 'card-utility' },
    status:    { label: '원소 코어', css: 'card-status' },
    evolution: { label: '★ 무기 진화', css: 'card-evolution' },
    curse:     { label: '☠ 저주 계약', css: 'card-curse' },
    relic:     { label: '👑 특수 유물', css: 'card-relic' },
    max_bonus: { label: '⚡ 만렙 보너스', css: 'card-maxbonus' }
  };

  const TAG_META = {
    melee:      { label: '⚔️ 근접', css: 'tag-melee' },
    summon:     { label: '🤖 소환', css: 'tag-summon' },
    projectile: { label: '🎯 투사체', css: 'tag-projectile' },
    aoe:        { label: '💥 범위', css: 'tag-aoe' },
    fire:       { label: '🔥 화염', css: 'tag-fire' },
    volt:       { label: '⚡ 전격', css: 'tag-volt' },
    ice:        { label: '❄️ 냉기', css: 'tag-ice' },
    poison:     { label: '☠️ 독', css: 'tag-poison' }
  };

  // =========================================================
  // 4. 업그레이드 54종 (무기 26종: 4대 역할 태그 / 패시브 28종 · 4티어 해금)
  // =========================================================
  const UPGRADES = [
    // --- ⚔️ 근접 무기 (5종) ---
    { id: 'orbital', name: '오비탈 블레이드', icon: '🪐', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['melee'],
      desc: '플레이어 주위를 고속 회전하며 적을 베는 칼날 소환 (레벨당 개수·피해 증가)' },
    { id: 'katana', name: '네온 카타나', icon: '⚔️', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['melee'],
      desc: '이동 방향 앞쪽 넓은 부채꼴을 고속으로 베어내고 🎯 표식을 부여합니다.' },
    { id: 'hammer', name: '썬더 해머', icon: '🔨', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 2, unlockCost: 350, tags: ['melee', 'aoe', 'volt'],
      desc: '주변을 강하게 내려찍어 충격파를 일으키고 💫 기절과 ⚡ 감전을 부여합니다.' },
    { id: 'flamer', name: '플라즈마 화염방사기', icon: '🔥', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 1, unlockCost: 180, tags: ['melee', 'aoe', 'fire'],
      desc: '가장 가까운 적 방향으로 근거리 플라즈마 화염을 지속 분사해 🔥 확정 화상을 겁니다.' },
    { id: 'coil', name: '키네틱 코일', icon: '⚡', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 3, unlockCost: 500, tags: ['melee', 'aoe', 'volt'],
      desc: '움직인 거리만큼 전하를 충전한 뒤 사방에 고압 전격 링을 방출해 ⚡ 확정 감전을 겁니다.' },

    // --- 🤖 소환 무기 (6종) ---
    { id: 'drone', name: '보조 드론', icon: '🤖', category: 'summon', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['summon'],
      desc: '플레이어를 따라다니며 주변 적을 자동 사격하는 전투 드론 배치' },
    { id: 'turret', name: '터렛 설치', icon: '🗼', category: 'summon', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['summon'],
      desc: '주기적으로 현재 위치에 고속 연사 고정 포대 설치' },
    { id: 'clone', name: '홀로 분신', icon: '👥', category: 'summon', slotType: 'weapon', maxLv: 5,
      tier: 3, unlockCost: 650, tags: ['summon'],
      desc: '플레이어 뒤를 따르며 플라즈마 탄환을 함께 사격하는 잔상 분신 생성' },
    { id: 'spider', name: '스파이더 봇', icon: '🕷️', category: 'summon', slotType: 'weapon', maxLv: 5,
      tier: 2, unlockCost: 380, tags: ['summon', 'aoe', 'poison'],
      desc: '적을 향해 달려들어 자폭하는 미니 거미 드론을 소환해 ☠️ 맹독을 확산합니다.' },
    { id: 'wisp', name: '프로스트 위습', icon: '❄️', category: 'summon', slotType: 'weapon', maxLv: 5,
      tier: 1, unlockCost: 250, tags: ['summon', 'ice'],
      desc: '주변을 자유롭게 날아다니며 적에게 ❄️ 냉기 광선을 쏘는 정령을 소환합니다.' },
    { id: 'pylon', name: '테슬라 파일런', icon: '⚡', category: 'summon', slotType: 'weapon', maxLv: 5,
      tier: 3, unlockCost: 550, tags: ['summon', 'aoe', 'volt'],
      desc: '바닥에 전격 탑을 설치해 파일런끼리 전격선을 연결, 지나는 적을 ⚡ 감전시킵니다.' },

    // --- 🎯 투사체 무기 (6종) ---
    { id: 'pulse', name: '펄스 캐논', icon: '🔫', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile'],
      desc: '가까운 적에게 고속 에너지 탄환 사격 (레벨당 공격력 +22%, 연사 +12%)' },
    { id: 'homing', name: '호밍 미사일', icon: '🚀', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile', 'aoe'],
      desc: '적을 자동 추적해 광역 폭발하는 유도 미사일 발사' },
    { id: 'shrapnel', name: '분열탄', icon: '🎇', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile'],
      desc: '적이 처치될 때 사방으로 관통 파편 탄환이 튀어 연쇄 피해' },
    { id: 'ricochet', name: '반사탄', icon: '🎱', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 1, unlockCost: 200, tags: ['projectile'],
      desc: '화면 경계와 적 사이를 튕기며 연쇄 타격하는 고탄성 에너지구 발사' },
    { id: 'lance', name: '크림슨 랜스', icon: '🩸', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 4, unlockCost: 1100, tags: ['projectile', 'poison'],
      desc: '발사 시 현재 체력 2.5% 소모(사망 안 함), 초고화력 관통 혈창 (☠️ 맹독 + 처치 시 회복)' },
    { id: 'icicle', name: '아이시클 랜스', icon: '❄️', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 3, unlockCost: 600, tags: ['projectile', 'ice'],
      desc: '고속 관통 빙창을 발사해 ❄️ 냉기를 확정 부여, 이미 냉기 상태인 적에게 추가 피해 +35%' },

    // --- 💥 범위 무기 (9종) ---
    { id: 'chain', name: '체인 라이트닝', icon: '⚡', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe', 'volt'],
      desc: '가까운 적에게 연쇄 전격 발사 (레벨당 연쇄 수·피해 증가, 확률 감전)' },
    { id: 'nova', name: '노바 펄스 링', icon: '💥', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe'],
      desc: '주기적으로 사방에 에너지 파동을 방출해 적을 밀쳐내고 피해' },
    { id: 'frost', name: '프로스트 웨이브', icon: '❄️', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe', 'ice'],
      desc: '주변 적에게 냉기(감속)와 피해 부여 — 기절·감전·화상과 원소 반응!' },
    { id: 'laser', name: '레이저 빔', icon: '🔦', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 4, unlockCost: 900, tags: ['aoe'],
      desc: '가장 가까운 적 방향으로 일정 시간 유지되는 고출력 직선 광선 발사' },
    { id: 'mine', name: '지뢰 / 트랩', icon: '💣', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 1, unlockCost: 220, tags: ['aoe'],
      desc: '이동 경로에 플라즈마 지뢰를 매설해 적이 밟으면 광역 폭발' },
    { id: 'thunder', name: '낙뢰', icon: '🌩️', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 4, unlockCost: 1200, tags: ['aoe', 'volt'],
      desc: '시야 내 무작위 적 머리 위에 강력한 벼락을 내려 광역 피해 + 감전' },
    { id: 'blackhole', name: '블랙홀', icon: '🌀', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 4, unlockCost: 1000, tags: ['aoe'],
      desc: '주변 적들을 한 점으로 끌어모은 뒤 강력한 중력 폭발 발생' },
    { id: 'hazard', name: '화염/독 장판', icon: '☣️', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 2, unlockCost: 420, tags: ['aoe', 'fire', 'poison'],
      desc: '적 밀집 지역 바닥에 독성 장판을 깔아 지속 피해 + 중독 부여' },
    { id: 'trail', name: '네온 트레일', icon: '🔥', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 2, unlockCost: 450, tags: ['aoe', 'fire'],
      desc: '이동 경로 바닥에 화염 잔상을 남겨 🔥 확정 화상 부여 (이동 속도가 빠를수록 피해 최대 +25%)' },

    // --- 패시브 슬롯 (28종: 유틸 14 + 방어 6 + 원소 코어 8) ---
    { id: 'multishot', name: '멀티 샷', icon: '🔱', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile'],
      desc: '펄스 캐논·반사탄·크림슨 랜스·드론 등 모든 투사체 무기 발사 수 증가' },
    { id: 'pierce', name: '관통 탄환', icon: '🏹', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 1, unlockCost: 200, tags: ['projectile'],
      desc: '모든 투사체 관통 횟수 +1, 투사체 속도 +10% 증가' },
    { id: 'crit', name: '치명타 모듈', icon: '🎯', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 4, unlockCost: 850,
      desc: '치명타 확률 +7%, 치명타 피해 배율 +20%' },
    { id: 'magnet', name: '자석 코어', icon: '🧲', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 1, unlockCost: 240,
      desc: '경험치 보석 및 아이템 흡수 범위 +35%' },
    { id: 'booster', name: '부스터 엔진', icon: '🔥', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '이동 속도 +11%, 모든 무기 쿨타임 -5%' },
    { id: 'xpamp', name: '경험치 증폭기', icon: '💎', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '모든 경험치 보석 획득량 +16% 증가' },
    { id: 'luck', name: '행운 모듈', icon: '🍀', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '회복 키트·자석 드롭률 증가, 치명타 확률 +5% 추가' },
    { id: 'sk_haste', name: '스킬 증폭기', icon: '⚡', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 3, unlockCost: 620,
      desc: '장착한 액티브 스킬 쿨타임 -10%, 위력 +20%, 원소 폭주 충전량 +18%' },
    { id: 'cd_accel', name: '쿨타임 가속기', icon: '⏱️', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 3, unlockCost: 580,
      desc: '모든 무기 쿨타임 -7% (최대 -35%), 액티브 스킬 쿨타임 -4% 감소' },

    // --- 신규 태그 특화 패시브 (6종) ---
    { id: 'tag_ballistics', name: '탄도 가속기', icon: '🎯', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile'],
      desc: '투사체 무기 공격력 +12%, 투사체 크기·속도 +10%' },
    { id: 'tag_melee', name: '근접 오버드라이브', icon: '⚔️', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['melee'],
      desc: '근접 무기 공격력 +14%, 범위 +14%, 넉백 강화' },
    { id: 'tag_aoe', name: '광역 공명기', icon: '💥', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe'],
      desc: '범위 무기 크기 +14%, 피해 +10%' },
    { id: 'tag_summon_cmd', name: '군체 지휘관', icon: '🤖', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['summon'],
      desc: '소환 무기 공격력 +15%, 연사·소환 속도 +12%' },
    { id: 'tag_summon_over', name: '소환 과부하 코어', icon: '🔋', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 2, unlockCost: 380, tags: ['summon'],
      desc: '소환 최대 개체수·지속시간(+18%) 증가 + 소환수 치명타 확률 +6%' },
    { id: 'tag_elemental', name: '원소 촉매', icon: '⚗️', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 1, unlockCost: 180, tags: ['fire', 'volt', 'ice', 'poison'],
      desc: '🔥⚡❄️☠️ 원소 무기 피해 +11%, 원소 연쇄 반응 피해 +14%' },

    { id: 'armor', name: '나노 장갑', icon: '🛡️', category: 'defense', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '최대 체력 +25, 받는 피해량 8% 감소 (획득 시 체력 일부 회복)' },
    { id: 'regen', name: '재생 코어', icon: '💚', category: 'defense', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '초당 체력 자동 회복 +1.6/s 증가' },
    { id: 'shield', name: '에너지 실드', icon: '🫧', category: 'defense', slotType: 'passive', maxLv: 5,
      tier: 3, unlockCost: 520,
      desc: '적 피격 1회를 완전 무효화하고 주변을 밀쳐냄 (레벨당 재충전 단축)' },
    { id: 'thorns', name: '가시 장갑', icon: '🌵', category: 'defense', slotType: 'passive', maxLv: 5,
      tier: 3, unlockCost: 540,
      desc: '피격 시 주변 적에게 강력한 반사 충격파 피해' },
    { id: 'vamp', name: '흡혈 탄환', icon: '🩸', category: 'defense', slotType: 'passive', maxLv: 5,
      tier: 4, unlockCost: 1000,
      desc: '적 처치 시 일정 확률로 체력 흡수 회복 (레벨당 확률·회복량 증가)' },
    { id: 'gravity', name: '중력장', icon: '🟣', category: 'defense', slotType: 'passive', maxLv: 5,
      tier: 4, unlockCost: 900,
      desc: '플레이어 주변에 중력 오라를 전개해 범위 내 적 이동 속도 대폭 감소' },

    { id: 'st_burn', name: '화상 코어', icon: '🔥', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 2, unlockCost: 400, tags: ['fire'],
      desc: '공격에 화상 부여 — 감전(과부하) · 중독(맹독연소) · 냉기(융해) 연쇄!' },
    { id: 'st_shock', name: '감전 코어', icon: '⚡', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['volt'],
      desc: '공격에 감전 부여 — 화상(과부하) · 냉기(초전도) · 표식(고압) · 중독(부식)!' },
    { id: 'st_poison', name: '중독 코어', icon: '☠️', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 2, unlockCost: 420, tags: ['poison'],
      desc: '공격에 최대 5중첩 맹독 — 화상(연소) · 표식(신경붕괴) · 감전(부식방전)!' },
    { id: 'st_mark', name: '표식 코어', icon: '🎯', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 1, unlockCost: 220,
      desc: '약점 표식 각인(받는 피해 +30~50%) — 감전(고압연쇄) · 중독(신경붕괴)!' },
    { id: 'st_stun', name: '기절 코어', icon: '💫', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 2, unlockCost: 350,
      desc: '적에게 짧은 기절 부여 — 프로스트 냉기와 겹치면 [빙결 파쇄] 발동!' },
    { id: 'st_slow', name: '냉기 코어', icon: '❄️', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['ice'],
      desc: '모든 직접 타격 시 확률로 ❄️ 냉기(감속) 부여 및 냉기 감속률 추가 강화!' },
    { id: 'chain_reactor', name: '연쇄 반응기', icon: '⚗️', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 4, unlockCost: 1100, tags: ['fire', 'volt', 'ice', 'poison'],
      desc: '원소 반응 피해 +10%, 반응 발동 시 주변 적에게 반응 피해 45% 연쇄 충격파 전파!' }
  ];

  // =========================================================
  // 5. 상태이상 6종 & 원소 연쇄 반응 8종
  // =========================================================
  const STATUS_META = {
    burn:   { name: '화상', color: '#ff6b35', duration: 3.5, icon: '🔥' },
    shock:  { name: '감전', color: '#38bdf8', duration: 3.0, icon: '⚡' },
    poison: { name: '중독', color: '#4ade80', duration: 4.5, maxStacks: 5, icon: '☠️' },
    mark:   { name: '표식', color: '#f472b6', duration: 5.0, icon: '🎯' },
    stun:   { name: '기절', color: '#fde047', duration: 0.9, icon: '💫' },
    slow:   { name: '냉기', color: '#67e8f9', duration: 3.2, icon: '❄️' }
  };

  const REACTIONS = [
    {
      id: 'react_overload',
      name: '과부하 폭발',
      icon: '💥',
      pair: ['burn', 'shock'],
      formula: '🔥 화상 + ⚡ 감전',
      color: '#ff9f1c',
      desc: '강력한 광역 폭발과 넉백을 일으키며 주변 적에게 화상을 전이해 연쇄 폭발을 유도합니다.'
    },
    {
      id: 'react_combustion',
      name: '맹독 연소',
      icon: '🧪',
      pair: ['burn', 'poison'],
      formula: '🔥 화상 + ☠️ 중독',
      color: '#a3e635',
      desc: '쌓인 중독 중첩을 한꺼번에 연소시켜 폭발성 독가스 광역 폭딜을 가합니다.'
    },
    {
      id: 'react_shatter',
      name: '빙결 파쇄',
      icon: '💎',
      pair: ['slow', 'stun'],
      formula: '❄️ 냉기 + 💫 기절',
      color: '#67e8f9',
      desc: '얼어붙은 적을 파쇄해 최대 체력 비례 피해와 6방향 관통 얼음 파편을 방출합니다.'
    },
    {
      id: 'react_superconduct',
      name: '고압 연쇄',
      icon: '⚡',
      pair: ['shock', 'mark'],
      formula: '⚡ 감전 + 🎯 표식',
      color: '#f472b6',
      desc: '표식된 적을 기점으로 주변 4명에게 증폭된 고압 전격과 감전을 연쇄 전이합니다.'
    },
    {
      id: 'react_cryoshock',
      name: '초전도 방전',
      icon: '🧊',
      pair: ['shock', 'slow'],
      formula: '⚡ 감전 + ❄️ 냉기',
      color: '#93c5fd',
      desc: '냉각 전격 파동을 터뜨리고 주변 적에게 [표식]을 각인해 고압 연쇄로 이어집니다.'
    },
    {
      id: 'react_melt',
      name: '열충격 융해',
      icon: '🌡️',
      pair: ['burn', 'slow'],
      formula: '🔥 화상 + ❄️ 냉기',
      color: '#fda4af',
      desc: '극심한 온도차로 융해 폭발을 일으키며 짧은 [기절]을 걸어 빙결 파쇄를 촉발합니다.'
    },
    {
      id: 'react_blight',
      name: '신경 붕괴',
      icon: '🦠',
      pair: ['poison', 'mark'],
      formula: '☠️ 중독 + 🎯 표식',
      color: '#c084fc',
      desc: '약점을 파고드는 치명적 독소 폭발과 함께 주변 적에게 맹독 2중첩을 확산합니다.'
    },
    {
      id: 'react_toxin_volt',
      name: '부식 방전',
      icon: '🔋',
      pair: ['poison', 'shock'],
      formula: '☠️ 중독 + ⚡ 감전',
      color: '#34d399',
      desc: '적의 에너지 실드를 대폭 붕괴시키고 광역 부식 전격 링을 방출합니다.'
    }
  ];

  // =========================================================
  // 6. 무기 진화 26종(올 진화) · 저주 5종 · 보스 유물 8종 · 영구 상점 8종
  // =========================================================
  const EVOLUTIONS = [
    // --- 기존 유지 (7종) ---
    { id: 'evo_cluster', name: '클러스터 미사일', icon: '☄️', weapon: 'homing', weaponReq: 5, passive: 'booster', passiveReq: 3,
      desc: '호밍 미사일이 거대 탄두로 진화! 명중 시 5발의 자탄으로 분열해 초토화합니다.' },
    { id: 'evo_sawstorm', name: '플라즈마 톱날 폭풍', icon: '⚙️', weapon: 'orbital', weaponReq: 5, passive: 'armor', passiveReq: 3,
      desc: '오비탈 블레이드가 이중 궤도의 초고속 톱날 8개로 진화해 적 탄환까지 분쇄합니다.' },
    { id: 'evo_tempest', name: '테슬라 템페스트', icon: '🌩️', weapon: 'chain', weaponReq: 5, passive: 'st_shock', passiveReq: 3,
      desc: '체인 라이트닝이 전장을 휩쓰는 번개 폭풍으로 진화! 10연쇄 + 확정 감전을 일으킵니다.' },
    { id: 'evo_hyperbeam', name: '오메가 하이퍼빔', icon: '🌈', weapon: 'laser', weaponReq: 5, passive: 'crit', passiveReq: 3,
      desc: '레이저 빔이 화면을 가로지르는 초극태 3갈래 하이퍼빔으로 진화해 치명타를 퍼붓습니다.' },
    { id: 'evo_singularity', name: '초거대 특이점', icon: '🕳️', weapon: 'blackhole', weaponReq: 5, passive: 'gravity', passiveReq: 3,
      desc: '블랙홀의 흡인 범위와 지속 시간이 대폭 늘어나고, 종료 시 초대형 초신성 폭발을 일으킵니다.' },
    { id: 'evo_swarm', name: '팬텀 드론 편대', icon: '🛸', weapon: 'drone', weaponReq: 5, passive: 'luck', passiveReq: 3,
      desc: '보조 드론이 정예 5기 편대로 증강되어 고속 플라즈마 연사 및 유도탄을 지원합니다.' },
    { id: 'evo_hellfire', name: '지옥불 역병지대', icon: '🌋', weapon: 'hazard', weaponReq: 5, passive: 'st_burn', passiveReq: 3,
      desc: '화염/독 장판이 초대형 용암 역병지대로 진화해 화상과 중독을 동시에 폭격합니다.' },

    // --- 신규 진화 (9종) ---
    { id: 'evo_minigun', name: '오메가 미니건', icon: '⚡', weapon: 'pulse', weaponReq: 5, passive: 'multishot', passiveReq: 3,
      desc: '펄스 캐논이 초고속 연사 미니건으로 진화! 관통 레이저 탄환 5줄기를 집중 포화합니다.' },
    { id: 'evo_railgun_turret', name: '오토 레일포대', icon: '🏰', weapon: 'turret', weaponReq: 5, passive: 'tag_summon_cmd', passiveReq: 3,
      desc: '터렛이 레이저와 유도탄을 동시 사격하는 중화기 포대(최대 4기)로 진화합니다.' },
    { id: 'evo_moonblade', name: '월광 진공참', icon: '🌙', weapon: 'katana', weaponReq: 5, passive: 'tag_melee', passiveReq: 3,
      desc: '네온 카타나가 360도 전방위 검기 난무로 진화! 확정 표식과 함께 적 탄환까지 베어냅니다.' },
    { id: 'evo_mjolnir', name: '묠니르 스매시', icon: '⚡', weapon: 'hammer', weaponReq: 5, passive: 'st_stun', passiveReq: 3,
      desc: '썬더 해머가 3연속 초대형 지진 충격파와 동시 낙뢰 강타로 진화합니다.' },
    { id: 'evo_inferno', name: '인페르노 브레스', icon: '🐉', weapon: 'flamer', weaponReq: 5, passive: 'tag_elemental', passiveReq: 3,
      desc: '화염방사기가 앞뒤 양방향 푸른 초고온 플라즈마 방사로 진화하며 화상 피해가 2배가 됩니다.' },
    { id: 'evo_voltrunner', name: '볼트 러너', icon: '🌩️', weapon: 'coil', weaponReq: 5, passive: 'shield', passiveReq: 3,
      desc: '이동 중 상시 전격 오라를 전개하고, 충전 완료 시 화면 전체에 연쇄 낙뢰를 방출합니다.' },
    { id: 'evo_venom_swarm', name: '베놈 스웜', icon: '🦂', weapon: 'spider', weaponReq: 5, passive: 'tag_summon_over', passiveReq: 3,
      desc: '거대 여왕 거미 3기가 출격하며, 자폭 지점에 지속 맹독 장판을 생성합니다.' },
    { id: 'evo_blizzard', name: '블리자드 코어', icon: '💎', weapon: 'wisp', weaponReq: 5, passive: 'magnet', passiveReq: 3,
      desc: '프로스트 위습이 3기 편대로 증강되며 광선에 닿은 적에게 연쇄 빙결 파쇄를 일으킵니다.' },
    { id: 'evo_blood_reaper', name: '블러드 리퍼', icon: '🦇', weapon: 'lance', weaponReq: 5, passive: 'vamp', passiveReq: 3,
      desc: '체력 소모가 삭제되고, 적의 체력을 흡수하는 거대 혈창 5연발을 쏟아붓습니다.' },

    // --- v5.3.5 신규 진화 (10종 — 26/26 올 진화 완성) ---
    { id: 'evo_prism', name: '프리즘 캐스케이드', icon: '💎', weapon: 'ricochet', weaponReq: 5, passive: 'pierce', passiveReq: 3,
      desc: '반사탄이 적을 관통하는 3발 프리즘 탄으로 진화! 벽에 튕길 때마다 2갈래 소형 프리즘 탄으로 증식합니다.' },
    { id: 'evo_nova_frag', name: '연쇄 파편', icon: '💥', weapon: 'shrapnel', weaponReq: 5, passive: 'tag_ballistics', passiveReq: 3,
      desc: '적 처치 시 대형 관통 파편 8발 방출! 파편으로 적을 처치하면 2차 소형 파편 4발로 추가 분열합니다.' },
    { id: 'evo_supernova', name: '슈퍼노바 임펄스', icon: '🌟', weapon: 'nova', weaponReq: 5, passive: 'tag_aoe', passiveReq: 3,
      desc: '0.28초 간격의 초대형 2연속 파동을 방출하고, 외곽 파동으로 적 탄환을 소거하며 강하게 밀쳐냅니다.' },
    { id: 'evo_mirror', name: '스킬 미러', icon: '🪞', weapon: 'clone', weaponReq: 5, passive: 'sk_haste', passiveReq: 3,
      desc: '고속 연사 분신 3기 고정! 액티브 스킬 발동 시 분신 3기 위치에서도 45% 위력·반경의 미니 스킬을 동시 시전합니다.' },
    { id: 'evo_fortress', name: '테슬라 요새', icon: '🏰', weapon: 'pylon', weaponReq: 5, passive: 'thorns', passiveReq: 3,
      desc: '최대 4기 파일런의 전격선 폭·피해 2.2배! 파일런 180px 내 피격 시 모든 파일런에서 반사 전격 충격파를 즉시 방출합니다.' },
    { id: 'evo_hunter_mine', name: '헌터 마인', icon: '🎯', weapon: 'mine', weaponReq: 5, passive: 'st_mark', passiveReq: 3,
      desc: '설치된 지뢰가 260px 내 적(표식 보유 적 최우선)을 자가 추적해 폭발하며, 표식 대상에게 +50% 추가 피해를 줍니다.' },
    { id: 'evo_absolute_zero', name: '절대영도', icon: '🧊', weapon: 'frost', weaponReq: 5, passive: 'st_slow', passiveReq: 3,
      desc: '초대형 2중 냉기 파동으로 70% 감속과 45% 확률 0.9초 기절을 동시 부여해 [빙결 파쇄] 연쇄를 유도합니다.' },
    { id: 'evo_storm_judgment', name: '폭풍 심판', icon: '🌩️', weapon: 'thunder', weaponReq: 5, passive: 'chain_reactor', passiveReq: 3,
      desc: '5발 동시 낙뢰 강타 + 확정 감전! 다른 원소 상태이상을 가진 적 타격 시 주변 3기에게 고압 전격 방전을 추가합니다.' },
    { id: 'evo_glacier_lance', name: '글레이셔 배라지', icon: '🔱', weapon: 'icicle', weaponReq: 5, passive: 'cd_accel', passiveReq: 3,
      desc: '초고속 3연발 부채꼴 관통 빙창! 냉기·기절 상태 적 명중 시 1.8배 피해와 함께 빙결 파편 3갈래가 비산합니다.' },
    { id: 'evo_phoenix_wake', name: '피닉스 웨이크', icon: '🐦🔥', weapon: 'trail', weaponReq: 5, passive: 'regen', passiveReq: 3,
      desc: '청백색 불꽃 장판(최대 20개·화상 2배)! 장판 위 적 처치 또는 화상 틱 시 확률적으로 HP +2 회복(초당 최대 +8).' }
  ];

  const CURSES = [
    { id: 'curse_blood', name: '피의 계약', icon: '🩸',
      desc: '모든 무기 공격력 +35%',
      penalty: '적 최대 체력 +22%, 적 공격력 +15%',
      effect: { dmgMult: 0.35, enemyHpMult: 0.22, enemyDmgMult: 0.15 } },
    { id: 'curse_overclock', name: '폭주 오버클럭', icon: '⚡',
      desc: '모든 쿨타임 -15% (무기 + 액티브 스킬)',
      penalty: '적 이동 속도 +20%',
      effect: { cdrAdd: 0.15, enemySpdMult: 0.20 } },
    { id: 'curse_greed', name: '탐욕의 소용돌이', icon: '🌀',
      desc: '경험치 +30%, 행운 +25%, 픽업 범위 +30%',
      penalty: '적 스폰량 +30%, 적 체력 +10%',
      effect: { xpMult: 0.30, luckAdd: 0.25, pickupMult: 0.30, spawnMult: 0.30, enemyHpMult: 0.10 } },
    { id: 'curse_glass', name: '유리 대포', icon: '💎',
      desc: '치명타 확률 +20%, 치명타 피해 +50%',
      penalty: '플레이어 최대 체력 -30%',
      effect: { critAdd: 0.20, critDmgAdd: 0.50, maxHpMult: -0.30 } },
    { id: 'curse_apocalypse', name: '종말의 전주곡', icon: '☄️',
      desc: '모든 피해 +25%, 공격 범위 +28%',
      penalty: '적 체력 +20%, 적 공격력 +20%, 적 스폰량 +20%',
      effect: { dmgMult: 0.25, areaMult: 0.28, enemyHpMult: 0.20, enemyDmgMult: 0.20, spawnMult: 0.20 } },
    { id: 'curse_last_stand', name: '배수진의 각오', icon: '🔥',
      desc: '현재 HP 50% 이하일 때 모든 피해 +45%, 처치 흡혈 확률 +6%',
      penalty: '최대 체력 -20%, 초당 체력 재생 효과 -50%',
      effect: { maxHpMult: -0.20, regenMult: -0.50, lastStandDmg: 0.45, lastStandVamp: 0.06 } }
  ];

  const RELICS = [
    { id: 'relic_wpn_slot', name: '무기 확장 모듈', icon: '⚔️', maxStack: 1,
      desc: '무기 슬롯 +1 확장 (5→6), 모든 무기 공격력 +5%' },
    { id: 'relic_pas_slot', name: '패시브 확장 모듈', icon: '🧩', maxStack: 1,
      desc: '패시브 슬롯 +1 확장 (5→6), 모든 쿨타임 -4%' },
    { id: 'relic_evo_catalyst', name: '진화 촉매', icon: '✨', maxStack: 1,
      desc: '진화 패시브 조건 Lv.3 → Lv.2 완화, 진화 무기 피해 +15%' },
    { id: 'relic_boss_slayer', name: '거신 학살자', icon: '👑', maxStack: 2,
      desc: '보스·엘리트 피해 +25%, 실드 보유 적 추가 피해 +25%' },
    { id: 'relic_overdrive', name: '네온 오버드라이브', icon: '🌟', maxStack: 2,
      desc: '공격 범위 +15%, 원소 반응 피해 +20%, 이동 속도 +8%' },
    { id: 'relic_vamp_heart', name: '진홍 심장', icon: '❤️‍🔥', maxStack: 2,
      desc: '최대 체력 +50(즉시 회복), 받는 피해 -6%, 처치 흡혈 확률 +6%' },
    { id: 'relic_reroll', name: '운명의 주사위', icon: '🎲', maxStack: 2,
      desc: '리롤 +3 · 제외 +2 즉시 충전, 행운 +15%, 치명타 확률 +6%' },
    { id: 'relic_overclock', name: '오버클럭 코어', icon: '⚡', maxStack: 2,
      desc: '액티브 스킬 쿨감 -15% · 위력 +25%, 피버 충전 +30% · 지속 +1.2초' },
    { id: 'relic_resonance', name: '공명 매트릭스', icon: '🧬', maxStack: 1,
      desc: '장착 무기 중 최다 보유 역할 태그 1개당 해당 태그 무기 피해 +7% (5통일 +35% / 6통일 +42%)' }
  ];

  const GOLDEN_SUPPLY_RELIC = {
    id: 'relic_golden_supply',
    name: '황금 보급',
    icon: '👑',
    isFallback: true,
    desc: '모든 무기 공격력 영구 +6% · 체력 100% 즉시 회복 · 액티브 스킬 쿨타임 즉시 초기화'
  };

  const MAX_LEVEL_BONUSES = [
    {
      id: 'max_firepower',
      name: '화력 과충전',
      icon: '⚡',
      desc: '모든 무기 공격력 +2.5% (최대 +25%), 치명타 피해 +4% (최대 +40%) · 상한 시 HP 10% 회복'
    },
    {
      id: 'max_resonance',
      name: '원소 공명',
      icon: '🔥',
      desc: '원소 반응 피해 +4% (최대 +40%), 피버 게이지 즉시 +20%'
    },
    {
      id: 'max_nanorepair',
      name: '나노 수복',
      icon: '💚',
      desc: '최대 체력 +8 (최대 +100), 현재 체력 20% 회복, 액티브 스킬 쿨타임 -30%'
    },
    {
      id: 'max_overdrive',
      name: '기동 과부하',
      icon: '💨',
      desc: '이동 속도 +2% (최대 +20%), 무기 쿨타임 -1% (최대 -10%), 행운 +3% (최대 +30%) · 상한 시 피버 +15%'
    }
  ];

  const SHOP_TIERS = [
    { tier: 0, label: 'Tier 0 · 기본 지급 (무료)', isTier4: false },
    { tier: 1, label: 'Tier 1 · 기초 무장 (💠 180~250)', isTier4: false },
    { tier: 2, label: 'Tier 2 · 전술 특화 (💠 350~450)', isTier4: false },
    { tier: 3, label: 'Tier 3 · 고출력 모듈 (💠 500~650)', isTier4: false },
    { tier: 4, label: 'Tier 4 · 👑 최종 병기 (💠 850~1,200)', isTier4: true }
  ];

  const META_UPGRADES = [
    { id: 'meta_hp', name: '기초 장갑 강화', icon: '🛡️', maxLv: 5,
      costs: [40, 80, 130, 200, 300], desc: '시작 최대 체력 +15 / 레벨' },
    { id: 'meta_dmg', name: '코어 출력 증폭', icon: '⚔️', maxLv: 5,
      costs: [50, 95, 155, 230, 340], desc: '모든 무기 공격력 +6% / 레벨' },
    { id: 'meta_spd', name: '추진기 튜닝', icon: '👟', maxLv: 4,
      costs: [40, 85, 145, 220], desc: '기본 이동 속도 +5% / 레벨' },
    { id: 'meta_xp', name: '데이터 수집기', icon: '💎', maxLv: 5,
      costs: [45, 90, 150, 225, 320], desc: '경험치 획득량 +8% / 레벨' },
    { id: 'meta_reroll', name: '전술 재보급', icon: '🎲', maxLv: 3,
      costs: [70, 150, 260], desc: '시작 리롤 횟수 +1 / 레벨' },
    { id: 'meta_core', name: '코어 채굴기', icon: '💠', maxLv: 4,
      costs: [60, 120, 200, 310], desc: '런 종료 시 네온 코어 획득량 +15% / 레벨' },
    { id: 'meta_revive', name: '예비 부활 코어', icon: '💖', maxLv: 1,
      costs: [380], desc: '매 판 시작 시 자동 부활 1회 기본 보유' },
    { id: 'meta_banish', name: '전술 차단', icon: '🚫', maxLv: 3,
      costs: [120, 260, 480], desc: '시작 제외(Banish) 횟수 +1 / 레벨 (최대 6회)' }
  ];

  // =========================================================
  // 7. 적 11종 · 웨이브 이벤트 5종 · 60스테이지 6보스
  // =========================================================
  const ENEMIES = {
    basic:    { name: '드론',       r: 10, hp: 26,  spd: 84,  dmg: 10, xp: 6,  color: '#ff3b7f', shape: 'circle' },
    runner:   { name: '러너',       r: 8,  hp: 16,  spd: 146, dmg: 9,  xp: 7,  color: '#ff9f1c', shape: 'triangle' },
    tank:     { name: '탱커',       r: 16, hp: 105, spd: 56,  dmg: 18, xp: 18, color: '#a855f7', shape: 'square' },
    shooter:  { name: '슈터',       r: 11, hp: 42,  spd: 72,  dmg: 12, xp: 14, color: '#00f5d4', shape: 'diamond', shootCd: 2.2 },
    splitter: { name: '슬라임',     r: 14, hp: 64,  spd: 68,  dmg: 14, xp: 15, color: '#80ed99', shape: 'hex', splits: 2, splitType: 'mini', splitInvuln: 0.28 },
    mini:     { name: '미니슬라임', r: 7,  hp: 18,  spd: 126, dmg: 8,  xp: 4,  color: '#c7f9cc', shape: 'circle' },
    elite:    { name: '엘리트',     r: 18, hp: 270, spd: 90,  dmg: 24, xp: 48, color: '#ffd166', shape: 'star', isElite: true, shieldRatio: 0.35 },

    charger:  { name: '돌진기',     r: 11, hp: 56,  spd: 88,  dmg: 17, xp: 18, color: '#ff595e', shape: 'arrow',  ai: 'charger',  chargeCd: 3.1 },
    shielder: { name: '실드가디언', r: 15, hp: 92,  spd: 65,  dmg: 18, xp: 26, color: '#38bdf8', shape: 'shield', ai: 'shielder', shieldRatio: 0.90 },
    barrage:  { name: '탄막포격기', r: 13, hp: 78,  spd: 64,  dmg: 15, xp: 28, color: '#f472b6', shape: 'oct',    ai: 'barrage',  shootCd: 2.5 },
    hydra:    { name: '군체분열기', r: 17, hp: 150, spd: 62,  dmg: 20, xp: 34, color: '#a3e635', shape: 'hex',    splits: 3, splitType: 'runner', splitInvuln: 0.35 }
  };

  const WAVE_EVENTS = [
    { id: 'surround',     banner: '⚠ 웨이브: 고속 러너 사방 포위망!', minStage: 3,  pattern: 'ring',  enemyType: 'runner',  count: 20 },
    { id: 'elite_squad',  banner: '⚠ 웨이브: 정예 엘리트 분대 출현!', minStage: 4,  pattern: 'squad', enemyType: 'elite',   count: 3, escortType: 'shielder', escortCount: 3 },
    { id: 'charger_rush', banner: '⚠ 웨이브: 돌진 특공대 기습!',      minStage: 6,  pattern: 'flank', enemyType: 'charger', count: 10 },
    { id: 'barrage_line', banner: '⚠ 웨이브: 탄막 포격진 전개!',      minStage: 9,  pattern: 'ring',  enemyType: 'barrage', count: 8 },
    { id: 'hydra_swarm',  banner: '⚠ 웨이브: 군체 분열기 대침공!',    minStage: 11, pattern: 'ring',  enemyType: 'hydra',   count: 8 }
  ];

  const BOSSES = [
    { stage: 10, id: 'sentinel', name: 'OMEGA SENTINEL', r: 30, baseHp: 1700, spd: 92, dmg: 24, color: '#ff2a85',
      patterns: ['ring', 'telegraph_dash', 'aimed'] },
    { stage: 20, id: 'overlord', name: 'CRIMSON OVERLORD', r: 34, baseHp: 2800, spd: 82, dmg: 28, color: '#f97316',
      patterns: ['spiral', 'summon', 'ring'] },
    { stage: 30, id: 'fortress', name: 'AEGIS FORTRESS', r: 36, baseHp: 4200, spd: 70, dmg: 30, color: '#38bdf8',
      shieldRatio: 0.45, shieldRegenRatio: 0.20, maxShieldRegens: 2, hasSatellites: true, patterns: ['shield_regen', 'ring', 'aimed'] },
    { stage: 40, id: 'stalker', name: 'PHANTOM STALKER', r: 28, baseHp: 5600, spd: 108, dmg: 32, color: '#a855f7',
      patterns: ['blink', 'decoy', 'sniper_beam'] },
    { stage: 50, id: 'architect', name: 'VOID ARCHITECT', r: 34, baseHp: 7400, spd: 88, dmg: 35, color: '#e879f9',
      patterns: ['void_well', 'meteor_zone', 'spiral'] },
    { stage: 60, id: 'eclipse', name: 'ECLIPSE CORE', r: 40, baseHp: 11500, spd: 94, dmg: 38, color: '#ffd166',
      isFinal: true, shieldRatio: 0.30,
      patterns: ['rot_laser', 'ring', 'aimed'],
      phase2Patterns: ['rot_laser', 'meteor_zone', 'spiral', 'telegraph_dash'] }
  ];

  // 빠른 조회 맵
  const CHAR_MAP = Object.fromEntries(CHARACTERS.map(c => [c.id, c]));
  const SKILL_MAP = Object.fromEntries(ACTIVE_SKILLS.map(s => [s.id, s]));
  const UPGRADE_MAP = Object.fromEntries(UPGRADES.map(u => [u.id, u]));
  const EVO_MAP = Object.fromEntries(EVOLUTIONS.map(e => [e.id, e]));
  const CURSE_MAP = Object.fromEntries(CURSES.map(c => [c.id, c]));
  const RELIC_MAP = Object.fromEntries(RELICS.map(r => [r.id, r]));
  const META_MAP = Object.fromEntries(META_UPGRADES.map(m => [m.id, m]));
  const REACTION_MAP = Object.fromEntries(REACTIONS.map(r => [r.id, r]));

  // v6.0 네트워크 스냅샷 압축용 고정 인덱스 테이블
  const NET_TABLES = {
    chars: CHARACTERS.map(c => c.id),
    enemies: [...Object.keys(ENEMIES), 'boss'],
    bulletKinds: [
      'pulse', 'minigun', 'homing', 'cluster', 'shrapnel', 'drone',
      'lance', 'icicle', 'prism', 'plague_needle', 'turret', 'ricochet'
    ],
    ebColors: ['#ff2a85', '#00f5d4', '#f472b6', '#fb7185', '#f97316', '#c084fc', '#ffd166', '#38bdf8'],
    zoneTypes: ['hellfire', 'napalm', 'poison', 'fire_trail', 'phoenix_wake', 'venom_pool', 'blackhole'],
    summonTypes: ['drone', 'wisp', 'spider', 'turret', 'pylon', 'clone', 'orbital', 'mine'],
    fieldObjTypes: ['supply_pod', 'red_altar'],
    pickupTypes: ['heal', 'magnet'],
    hazardTypes: ['meteor', 'sniper', 'void_well', 'rot_laser', 'volt_strike', 'toxic_mist', 'grav_ripple']
  };

  function getSourceTags(srcId) {
    if (!srcId) return [];
    const upg = UPGRADE_MAP[srcId];
    if (upg && upg.tags) return upg.tags;
    const evo = EVO_MAP[srcId];
    if (evo && UPGRADE_MAP[evo.weapon] && UPGRADE_MAP[evo.weapon].tags) {
      return UPGRADE_MAP[evo.weapon].tags;
    }
    return [];
  }

  function getDamageSourceLabel(srcId) {
    if (EVO_MAP[srcId]) return `★ ${EVO_MAP[srcId].icon} ${EVO_MAP[srcId].name}`;
    if (UPGRADE_MAP[srcId]) return `${UPGRADE_MAP[srcId].icon} ${UPGRADE_MAP[srcId].name}`;
    if (REACTION_MAP[srcId]) return `⚗️ ${REACTION_MAP[srcId].name}`;
    if (SKILL_MAP[srcId]) return `${SKILL_MAP[srcId].icon} ${SKILL_MAP[srcId].name}`;
    const extras = {
      thorns: '🌵 가시 장갑 반사',
      status_burn: '🔥 화상 지속피해',
      status_poison: '☠️ 중독 지속피해',
      status_shock: '⚡ 감전 전이피해',
      biome_hazard: '🌍 바이옴 환경 피해'
    };
    return extras[srcId] || srcId;
  }

  function getEvolutionPartnerLabel(upgradeId) {
    const matches = EVOLUTIONS.filter(e => e.weapon === upgradeId || e.passive === upgradeId);
    if (!matches.length) return '';
    return matches.map(e => {
      const partnerId = e.weapon === upgradeId ? e.passive : e.weapon;
      const partner = UPGRADE_MAP[partnerId];
      return `★ 진화 짝: ${partner ? `${partner.icon} ${partner.name}` : partnerId}`;
    }).join(' / ');
  }

  function getEvolutionHint(upgradeId, discoveredEvos = {}) {
    const matches = EVOLUTIONS.filter(e => e.weapon === upgradeId || e.passive === upgradeId);
    if (!matches.length) return '';
    return matches.map(e => {
      const partnerId = e.weapon === upgradeId ? e.passive : e.weapon;
      const partner = UPGRADE_MAP[partnerId];
      const resultName = discoveredEvos[e.id] ? e.name : '???';
      return `★ 진화: + ${partner ? partner.name : partnerId} → ${resultName}`;
    }).join(' / ');
  }

  function isEvolutionPartnerForOwned(upgradeId, ownedUpgrades, ownedEvos) {
    return EVOLUTIONS.some(e => {
      if (ownedEvos[e.id]) return false;
      if (e.weapon === upgradeId && (ownedUpgrades[e.passive] || 0) > 0) return true;
      if (e.passive === upgradeId && (ownedUpgrades[e.weapon] || 0) > 0) return true;
      return false;
    });
  }

  return {
    CONFIG,
    DIFFICULTIES,
    getBiomeIndexForStage,
    getTimeScaling,
    getXpForNextLevel,
    CHARACTERS,
    CHAR_MAP,
    ACTIVE_SKILLS,
    SKILL_MAP,
    BIOMES,
    getBiomeForStage,
    CATEGORY_META,
    TAG_META,
    UPGRADES,
    UPGRADE_MAP,
    STATUS_META,
    REACTIONS,
    REACTION_MAP,
    EVOLUTIONS,
    EVO_MAP,
    CURSES,
    CURSE_MAP,
    RELICS,
    RELIC_MAP,
    GOLDEN_SUPPLY_RELIC,
    MAX_LEVEL_BONUSES,
    SHOP_TIERS,
    META_UPGRADES,
    META_MAP,
    ENEMIES,
    WAVE_EVENTS,
    BOSSES,
    NET_TABLES,
    getSourceTags,
    getDamageSourceLabel,
    getEvolutionHint,
    getEvolutionPartnerLabel,
    isEvolutionPartnerForOwned
  };
})();