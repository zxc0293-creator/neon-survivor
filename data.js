/* =========================================================
   NEON CORE SURVIVOR v6.991 - Master Data Table (data.js)
   6인 파일럿 × 6슬롯 (36무기·36패시브·36진화 · 파일럿 추천 빌드 태그) /
   보스 적응형 장갑 & 다중 페이즈(60F 2페이즈 · 80F 히든 3페이즈) /
   체력 150·100 & 방어력 리밸런싱 / 경험치 증폭기 과충전 리워크
   ========================================================= */

window.GAME_DATA = (() => {
  const CONFIG = {
    WORLD_SIZE: 3000,
    STAGE_DURATION: 12,         // 12초마다 스테이지 상승 (11분 48초에 60스테이지 도달)
    BOSS_INTERVAL: 10,          // 10스테이지마다 보스 출현
    FINAL_STAGE: 60,            // 60스테이지 최종 보스 격파 시 엔딩
    HIDDEN_BOSS_STAGE: 80,      // 무한모드 80스테이지 히든 최종 보스 (3페이즈)
    BIOME_STAGES: 12,           // 12스테이지마다 바이옴 전환 (총 5개)
    BIOME_HP_STEP_MULT: 1.30,   // 새 바이옴 진입 시 잡몹 체력 +30% 계단식 점프
    WAVE_EVENT_INTERVAL: 38,    // 38초마다 웨이브 이벤트 (12분 템포 보정)
    FIELD_OBJECT_INTERVAL: 42,  // 42초마다 보급 포드 / 붉은 제단 출현
    BOSS_TARGET_FIGHT_SEC: 34,  // 평균 DPS 연동 보스 체력 기준(초)
    BOSS_DPS_WEIGHT: 0.88,      // 광역 평균 DPS -> 1:1 보스 환산 계수
    BOSS_HP_CAP_MULT: 7.5,      // 보스 최대 체력 상한 배수 (baseHp 기준)
    BOSS_ARMOR_BASE: 0.18,      // 10스테이지 보스 기본 피해 경감 (18%)
    BOSS_ARMOR_PER_10ST: 0.045, // 10스테이지마다 보스 장갑 +4.5%
    BOSS_ARMOR_CAP: 0.48,       // 보스 기본 피해 경감 상한 (48%)
    BOSS_BURST_CAP_RATIO: 0.075,   // 1초당 최대체력 7.5% 초과 폭딜 시 소프트 감쇠
    BOSS_BURST_OVERFLOW_MULT: 0.30,// 초과 폭딜 효율 30%
    BOSS_SHIELD_REGEN_RATIO: 0.20, // 보스 실드 재생 회복 비율 (20%)
    BOSS_SHIELD_REGEN_MAX: 2,      // 보스 실드 재생 전투당 최대 발동 횟수
    DPS_WINDOW_SEC: 12,
    GLOBAL_DMG_MULT: 1.00,      // v6.81 노-메타 표준 전역 피해 기준치 (1.00)

    WEAPON_SLOTS_BASE: 5,
    PASSIVE_SLOTS_BASE: 5,
    ACTIVE_SKILL_SLOTS: 1,
    BASE_REROLLS: 5,
    BASE_BANISHES: 5,
    BASE_REVIVES: 1,

    // v6.991 만렙 보너스 최대 누적 상한 (단일 효과 기준)
    MAX_BONUS_CAPS: {
      dmgMult: 0.40,        // 공격력 최대 +40% (10회)
      critDmg: 0.40,        // (호환 유지)
      reactionDmg: 0.60,    // 원소 반응 피해 최대 +60% (10회)
      maxHpAdd: 60,         // 최대 체력 최대 +60 (10회 · v6.991 너프)
      moveSpeedMult: 0.35,  // 이동 속도 최대 +35% (10회)
      cdrAdd: 0.10,         // (호환 유지)
      luckAdd: 0.30         // (호환 유지)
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
    GRAZE_CD_REDUCE: 0.65,

    ZOOM_DESKTOP: 0.80,
    ZOOM_MOBILE: 0.68,
    PLAYER_RADIUS: 10,
    PLAYER_BASE_HP: 100,
    PLAYER_BASE_ARMOR: 0.08,
    PLAYER_BASE_SPEED: 236,
    PLAYER_PICKUP_RADIUS: 70,
    MAX_ENEMIES: 200,
    CURSE_APPEAR_CHANCE: 0.38,

    // v6.0~6.61 3인 협동 멀티플레이 설정
    COOP_MAX_PLAYERS: 3,
    COOP_SCALING: {
      1: { enemyHp: 1.0,  spawnRate: 1.0,  maxEnemies: 1.0,  xpReq: 1.0  },
      2: { enemyHp: 1.75, spawnRate: 1.30, maxEnemies: 1.15, xpReq: 1.45 },
      3: { enemyHp: 2.50, spawnRate: 1.55, maxEnemies: 1.25, xpReq: 1.85 }
    },
    COOP_LINK_RADIUS: 240,
    COOP_LINK_CDR_BONUS: 0.07,
    COOP_LINK_FEVER_BONUS: 0.12,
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
      scoreMult: 1.0
    },
    hard: {
      id: 'hard',
      name: 'HARD',
      enemyHpMult: 1.38,
      enemyDmgMult: 1.32,
      enemySpdMult: 1.12,
      spawnMult: 1.20,
      relicChoices: 2,
      scoreMult: 1.75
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
      hpMult:     Math.pow(1 + min * 0.44, 1.38) * biomeHpMult * diff.enemyHpMult,
      bossHpMult: Math.pow(1 + min * 0.52, 1.40) * diff.enemyHpMult,
      biomeHpMult,
      dmgMult:    Math.pow(1 + min * 0.30, 1.22) * diff.enemyDmgMult,
      spdMult:    Math.min(diffId === 'hard' ? 2.05 : 1.90, Math.pow(1 + min * 0.090, 1.16) * diff.enemySpdMult)
    };
  }

  function getXpForNextLevel(level) {
    const lv = Math.max(1, level);
    if (lv <= 1) return 28;
    return Math.round(28 + lv * 22 + Math.pow(lv, 1.88) * 4.5);
  }

  // =========================================================
  // 1. 6인 개성 캐릭터 (v6.85 전원 기본 해금)
  // =========================================================
  const CHARACTERS = [
    {
      id: 'runner',
      name: '코어 러너',
      shortName: '러너',
      role: '투사체 · 기동',
      icon: '⚡',
      color: '#00f0ff',
      startWeaponLabel: '펄스 캐논 Lv.2',
      startUpgrades: { pulse: 2 },
      traitText: '이동속도 +15% · 경험치 +10% · 투사체 피해 +12%',
      stats: { moveSpeedMult: 0.15, xpMult: 0.10, projDmgMult: 0.12 },
      unlockedByDefault: true,
      unlockText: '기본 해금'
    },
    {
      id: 'aegis',
      name: '이지스',
      shortName: '이지스',
      role: '근접 · 뱅가드',
      icon: '🛡️',
      color: '#38bdf8',
      startWeaponLabel: '이지스 배시 Lv.2 (자동 조준 방패 충격파 · 탄환 패링)',
      startUpgrades: { aegis_bash: 2 },
      traitText: '기본 체력 150 (+50) · 방어력 +25% · 이동속도 +8% · 근접 피해 +30% · 근접 범위 +20% · 근접 흡혈',
      stats: { maxHpAdd: 50, armorDrAdd: 0.25, moveSpeedMult: 0.08, meleeDmgMult: 0.30, meleeAreaMult: 0.20, meleeLeech: 1 },
      unlockedByDefault: true,
      unlockText: '기본 해금'
    },
    {
      id: 'arcmage',
      name: '아크 메이지',
      shortName: '메이지',
      role: '원소 · 범위',
      icon: '🌩️',
      color: '#c084fc',
      startWeaponLabel: '체인 라이트닝 Lv.2',
      startUpgrades: { chain: 2 },
      traitText: '원소·반응 피해 +25% · 범위 +15% · 피버 충전 +15%',
      stats: { statusMult: 0.25, areaMult: 0.15, feverGainMult: 0.15 },
      unlockedByDefault: true,
      unlockText: '기본 해금'
    },
    {
      id: 'operator',
      name: '오퍼레이터',
      shortName: '오퍼레이터',
      role: '소환 · 전술',
      icon: '🤖',
      color: '#ffd166',
      startWeaponLabel: '보조 드론 Lv.2 (2기 · 본체 무사격)',
      startUpgrades: { drone: 2 },
      traitText: '소환 피해 +20% · 쿨타임 -8% · 치명타 +8% · 행운 증가 · 시작 리롤 +1 / 제외 +1',
      stats: { summonDmgMult: 0.20, cdrAdd: 0.08, critAdd: 0.08, luckAdd: 0.25, rerollAdd: 1, banishAdd: 1 },
      unlockedByDefault: true,
      unlockText: '기본 해금'
    },
    {
      id: 'deadeye',
      name: '데드아이',
      shortName: '데드아이',
      role: '저격 · 보스 킬러',
      icon: '🎯',
      color: '#34d399',
      startWeaponLabel: '레일 저격총 Lv.2 (보스·고체력 우선 고치명 관통)',
      startUpgrades: { rail_sniper: 2 },
      traitText: '치명타 +15% · 치명 피해 +35% · 보스·실드 피해 +20% · 쿨타임 -10% · 치명 표식 · 치명 처치 쿨감',
      stats: {
        critAdd: 0.15,
        critDmgAdd: 0.35,
        bossDmgMultAdd: 0.20,
        shieldDmgMultAdd: 0.20,
        cdrAdd: 0.10,
        critMark: 1,
        critKillCdr: 1
      },
      unlockedByDefault: true,
      unlockText: '기본 해금'
    },
    {
      id: 'crimson',
      name: '크림슨',
      shortName: '크림슨',
      role: '광전사 · 흡혈',
      icon: '🩸',
      color: '#f43f5e',
      startWeaponLabel: '크림슨 랜스 Lv.2 (HP 소모 관통 혈창 · 처치 회복 · ☠️ 맹독)',
      startUpgrades: { lance: 2 },
      traitText: '이속 +6% · 처치 흡혈 +8% · 잃은 체력 비례 광폭화 (공격력 최대 +45% · 쿨타임 -18%)',
      stats: {
        moveSpeedMult: 0.06,
        vampBonusAdd: 0.08,
        berserkScale: 1
      },
      unlockedByDefault: true,
      unlockText: '기본 해금'
    }
  ];

  // =========================================================
  // 1-2. 플레이어 외형 스킨 8종 (기본 메카 + 픽셀 스프라이트 7종 · 전원 즉시 선택 가능)
  // =========================================================
  const SKINS = [
    {
      id: 'default',
      name: '기본 메카',
      sub: '파일럿 고유 외형',
      icon: '💠',
      src: null,
      accent: '#00f0ff'
    },
    {
      id: 'musashi',
      name: '무사시',
      sub: '붉은 야수의 투지',
      src: 'assets/skins/musashi.png',
      cols: 4,
      rows: 4,
      drawSize: 36,
      accent: '#ef4444'
    },
    {
      id: 'nabi',
      name: '나비',
      sub: '오드아이 삼색냥',
      src: 'assets/skins/nabi.png',
      cols: 4,
      rows: 4,
      drawSize: 34,
      accent: '#f59e0b'
    },
    {
      id: 'jin',
      name: '진',
      sub: '시크한 고등어냥',
      src: 'assets/skins/jin.png',
      cols: 4,
      rows: 4,
      drawSize: 34,
      accent: '#94a3b8'
    },
    {
      id: 'tourguide',
      name: '데스가이드',
      sub: '마계 투어 가이드',
      src: 'assets/skins/tourguide.png',
      cols: 4,
      rows: 4,
      drawSize: 36,
      accent: '#e11d48'
    },
    {
      id: 'jiyun',
      name: '지윤',
      sub: '네온 코어 오퍼레이터',
      src: 'assets/skins/jiyun.png',
      cols: 4,
      rows: 4,
      drawSize: 36,
      accent: '#38bdf8'
    },
    {
      id: 'eunha',
      name: '은하',
      sub: '열혈 고글 파일럿',
      src: 'assets/skins/eunha.png',
      cols: 4,
      rows: 4,
      drawSize: 36,
      accent: '#fb923c'
    },
    {
      id: 'harin',
      name: '하린',
      sub: '네온 캣 트윈테일',
      src: 'assets/skins/harin.png',
      cols: 4,
      rows: 4,
      drawSize: 36,
      accent: '#ec4899'
    }
  ];

  // =========================================================
  // 2. 장착형 액티브 스킬 8종 (v6.90 확장 · 생존/버프/극딜/보스 특화)
  // =========================================================
  const ACTIVE_SKILLS = [
    {
      id: 'sk_shockwave',
      name: '전격 방벽',
      shortName: '전격방벽',
      icon: '💥',
      elementLabel: '🛡️ 0.9초 무적 · 전 화면 탄막 소거',
      cd: 9.0,
      color: '#00f0ff',
      desc: '화면 전체 적 탄환 소거 · 0.9초 무적 & 이속 +35% · 보스 실드 2.5배 + ⚡ 감전'
    },
    {
      id: 'sk_cryostop',
      name: '빙결 정지',
      shortName: '빙결정지',
      icon: '⏳',
      elementLabel: '❄️ 시간 정지 2.6초 · 냉기 + 약점 표식',
      cd: 13.5,
      color: '#67e8f9',
      desc: '2.6초간 모든 적과 탄환을 완전 정지하고 시야 전체에 ❄️ 냉기 + 🎯 약점 표식(+25%)을 부여합니다.'
    },
    {
      id: 'sk_detonate',
      name: '원소 과부하',
      shortName: '원소폭발',
      icon: '☢️',
      elementLabel: '⚗️ 체력 비례 연쇄 폭딜 · 근거리 탄막 소거',
      cd: 10.0,
      color: '#ffd166',
      desc: '주변 탄환 소거 + 시야 내 적 즉시 원소 기폭(최대 체력 비례 피해) + 피버 대량 충전!'
    },
    {
      id: 'sk_napalm',
      name: '네이팜 돌진',
      shortName: '네이팜',
      icon: '🔥',
      elementLabel: '🔥 0.8초 무적 돌진 · 용암 장판 5개',
      cd: 9.0,
      color: '#fb923c',
      desc: '이동 방향으로 0.8초 무적 급가속 돌진! 경로 탄환 소각 + 고화력 용암 장판 투하'
    },
    {
      id: 'sk_gravity',
      name: '중력 붕괴',
      shortName: '중력붕괴',
      icon: '🌀',
      elementLabel: '🕳️ 3초 탄막 흡수 블랙홀 · 보스 표식',
      cd: 11.5,
      color: '#c084fc',
      desc: '3초간 적과 탄환을 빨아들이는 특이점 소환! 보스도 50% 감속 + 약점 표식(+50%)'
    },
    {
      id: 'sk_plague',
      name: '역병 폭주',
      shortName: '역병폭주',
      icon: '☣️',
      elementLabel: '☠️ 보스 유도 12발 · 4초 흡혈 버프',
      cd: 8.5,
      color: '#4ade80',
      desc: '보스 우선 유도 맹독탄 12발(즉시 5중첩) + 4초간 맹독 처치·타격 시 체력 흡수!'
    },
    {
      id: 'sk_overdrive_burst',
      name: '오버드라이브 각성',
      shortName: '오버각성',
      icon: '⚔️',
      elementLabel: '⚡ 3.8초 치명+35% · 쿨감-35% · 탄막 방출',
      cd: 13.0,
      color: '#f43f5e',
      desc: '주변 탄환을 밀어내고 3.8초간 치명타 +35% · 무기 쿨타임 -35% · 이동속도 +25% 폭주!'
    },
    {
      id: 'sk_orbital_strike',
      name: '궤도 폭격',
      shortName: '궤도폭격',
      icon: '🛰️',
      elementLabel: '☄️ 보스·밀집 3연속 이온 폭격 · 화상+표식',
      cd: 12.0,
      color: '#38bdf8',
      desc: '보스·엘리트 우선 3연속 고출력 궤도 레이저 폭격! 실드 2.5배 · 🔥 화상 + 🎯 표식 · 탄환 소각'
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
      banner: '🌑 최종 구역: 심연의 일식 (중력 왜곡 · 경험치/점수 보너스 +20%)'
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
  // 4. 업그레이드 72종 (무기 36종 / 패시브 36종 · 6인 × 6슬롯 올 진화 완성)
  // =========================================================
  const UPGRADES = [
    // --- ⚔️ 근접 무기 (8종 · 근접 치명+10% · 실드 파괴+30%) ---
    { id: 'orbital', name: '오비탈 블레이드', icon: '🪐', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['melee'],
      desc: '넓은 고속 회전 칼날 · Lv.3+ 적 탄환 40% 분쇄 · 강한 넉백' },
    { id: 'katana', name: '네온 카타나', icon: '⚔️', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['melee'],
      desc: '자동 조준 광폭 베기(직격 1.35배) + 관통 검기 파동 · 탄환 베기 · 🎯 표식' },
    { id: 'hammer', name: '썬더 해머', icon: '🔨', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['melee', 'aoe', 'volt'],
      desc: '고속 직선 지진 균열 + 끝점 충격파 폭발 · 💫 기절 · ⚡ 감전' },
    { id: 'flamer', name: '플라즈마 화염방사기', icon: '🔥', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['melee', 'aoe', 'fire'],
      desc: '광폭 화염 방사 · 탄환 소각 · 화상 적 +35% 추가 피해 · 🔥 화상' },
    { id: 'coil', name: '키네틱 코일', icon: '⚡', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['melee', 'aoe', 'volt'],
      desc: '이동·시간 충전 → 고압 전격 링 + 1.5초 이속 +18% · ⚡ 감전' },
    { id: 'aegis_bash', name: '이지스 배시', icon: '🛡️', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['melee', 'aoe'],
      desc: '자동 조준 방패 충격파 · 체력 비례 피해 · 탄환 패링 + 임시 방벽' },
    { id: 'plasma_whip', name: '플라즈마 채찍', icon: '⛓️', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['melee', 'aoe'],
      desc: '좌우 양방향 광폭 채찍 연타 · 탄환 분쇄 · 경험치 자석 펄스' },
    { id: 'blood_scythe', name: '혈광 낫', icon: '🩸', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['melee', 'aoe'],
      desc: '240° 붉은 낫 광폭 참격 · 잃은 체력 비례 최대 +45% · 탄환 베기 · 처치 회복' },

    // --- 🤖 소환 무기 (8종) ---
    { id: 'drone', name: '보조 드론', icon: '🤖', category: 'summon', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['summon'],
      desc: '주변 적을 자동 사격하는 전투 드론 소환' },
    { id: 'turret', name: '터렛 설치', icon: '🗼', category: 'summon', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['summon'],
      desc: '현재 위치에 고속 연사 고정 포대 설치' },
    { id: 'clone', name: '홀로 분신', icon: '👥', category: 'summon', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['summon'],
      desc: '뒤를 따르며 탄환을 함께 쏘는 잔상 분신' },
    { id: 'spider', name: '스파이더 봇', icon: '🕷️', category: 'summon', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['summon', 'aoe', 'poison'],
      desc: '적에게 달려들어 자폭하는 거미 드론 · ☠️ 맹독' },
    { id: 'wisp', name: '프로스트 위습', icon: '❄️', category: 'summon', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['summon', 'ice'],
      desc: '주변을 날며 냉기 광선을 쏘는 정령 · ❄️ 냉기' },
    { id: 'pylon', name: '테슬라 파일런', icon: '⚡', category: 'summon', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['summon', 'aoe', 'volt'],
      desc: '전격 탑 설치 → 파일런 간 전격선 연결 · ⚡ 감전' },
    { id: 'over_sentinel', name: '오버 센티널', icon: '🛰️', category: 'summon', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['summon', 'volt'],
      desc: '전격 빔 사격 + 피버 게이지 충전 부유 포탑 · ⚡ 감전' },
    { id: 'crimson_bat', name: '블러드 서번트', icon: '🦇', category: 'summon', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['summon', 'poison'],
      desc: '적을 추격해 물어뜯고 ☠️ 맹독 + 체력을 흡수하는 붉은 소환수' },

    // --- 🎯 투사체 무기 (9종) ---
    { id: 'pulse', name: '펄스 캐논', icon: '🔫', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile'],
      desc: '가장 가까운 적에게 고속 에너지 탄환 사격' },
    { id: 'homing', name: '호밍 미사일', icon: '🚀', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile', 'aoe'],
      desc: '자동 추적 광역 폭발 유도 미사일 발사' },
    { id: 'shrapnel', name: '분열탄', icon: '🎇', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile'],
      desc: '적 처치 · 보스 8타마다 관통 파편 비산' },
    { id: 'ignis', name: '이그니스 캐논', icon: '🔥', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile', 'fire'],
      desc: '직선 화염탄 · 명중 시 화염 폭발 · 🔥 화상' },
    { id: 'lance', name: '크림슨 랜스', icon: '🩸', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile', 'poison'],
      desc: 'HP 소모 고화력 관통 혈창 · 처치 시 회복 · ☠️ 맹독' },
    { id: 'icicle', name: '아이시클 랜스', icon: '❄️', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile', 'ice'],
      desc: '관통 빙창 · ❄️ 냉기 (냉기 적 +35% 추가 피해)' },
    { id: 'arc_boomerang', name: '아크 부메랑', icon: '🪃', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile', 'aoe'],
      desc: '적을 무한 관통해 날아갔다 돌아오는 왕복 부메랑' },
    { id: 'rail_sniper', name: '레일 저격총', icon: '🎯', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile'],
      desc: '보스·고체력 적 우선 초고속 관통 저격 (치명타 +45%)' },
    { id: 'photon_crossbow', name: '포톤 석궁', icon: '🏹', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile'],
      desc: '보스·표식 우선 2연발 광속 화살(치명 +20%) · 치명 시 3방향 광파 분열' },

    // --- 💥 범위 무기 (11종) ---
    { id: 'chain', name: '체인 라이트닝', icon: '⚡', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe', 'volt'],
      desc: '가까운 적에게 연쇄 전격 방전 · ⚡ 감전' },
    { id: 'nova', name: '노바 펄스 링', icon: '💥', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe'],
      desc: '고속 사방 에너지 파동 · 강한 넉백 · Lv.3+ 적 탄환 35% 소거' },
    { id: 'frost', name: '프로스트 웨이브', icon: '❄️', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe', 'ice'],
      desc: '전방 넓은 냉기 부채꼴 파동 · ❄️ 냉기(감속)' },
    { id: 'laser', name: '레이저 빔', icon: '🔦', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe'],
      desc: '적을 추적 회전하는 고출력 광선 · 실드 피해 +25%' },
    { id: 'mine', name: '지뢰 / 트랩', icon: '💣', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe'],
      desc: '지뢰 매설 · 💫 기절 폭발 · Lv.3+ 근접 흡착 유도 · Lv.4+ 2개 동시 설치' },
    { id: 'thunder', name: '낙뢰', icon: '🌩️', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe', 'volt'],
      desc: '시야 내 적 머리 위 고화력 벼락 강타 · ⚡ 감전' },
    { id: 'blackhole', name: '블랙홀', icon: '🌀', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe'],
      desc: '주변 적을 한 점으로 흡인 후 중력 폭발' },
    { id: 'hazard', name: '독성 장판', icon: '☣️', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe', 'poison'],
      desc: '적 밀집 지역 바닥에 독 장판 생성 · ☠️ 중독' },
    { id: 'trail', name: '네온 트레일', icon: '🔥', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe', 'fire'],
      desc: '이동 경로 바닥에 화염 장판 생성 · 🔥 화상' },
    { id: 'meteor_strike', name: '메테오 스트라이크', icon: '☄️', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe', 'fire'],
      desc: '적 머리 위 화염 유성 낙하 · 광역 폭발 · 🔥 화상' },
    { id: 'ion_cannon', name: '이온 캐논', icon: '🛰️', category: 'attack', slotType: 'weapon', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe', 'volt'],
      desc: '보스·고체력 적 머리 위 궤도 이온 포격 · 실드 파괴 +50% · 🎯 표식 · ⚡ 감전' },

    // --- 패시브 슬롯 (36종: 단일 핵심 효과 · 직관적 1줄 표기) ---
    { id: 'multishot', name: '멀티 샷', icon: '🔱', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile'],
      desc: '투사체 발사 수 +1' },
    { id: 'pierce', name: '관통 탄환', icon: '🏹', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile'],
      desc: '투사체 관통 횟수 +1' },
    { id: 'power_core', name: '코어 출력기', icon: '💪', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '모든 무기 공격력 +12%' },
    { id: 'crit', name: '치명타 모듈', icon: '🎯', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '치명타 확률 +10%' },
    { id: 'crit_dmg', name: '치명 증폭기', icon: '💢', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '치명타 피해 +35%' },
    { id: 'magnet', name: '자석 코어', icon: '🧲', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '아이템 흡수 범위 +35%' },
    { id: 'booster', name: '부스터 엔진', icon: '👟', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '이동 속도 +14%' },
    { id: 'xpamp', name: '경험치 증폭기', icon: '💎', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '경험치 +18% · 레벨업 시 HP 회복(+4~12%) & 6초간 공격력 +10~26% 과충전' },
    { id: 'luck', name: '행운 모듈', icon: '🍀', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '치명타 +3% · 회복·자석 드롭률 대폭 증가' },
    { id: 'sk_haste', name: '스킬 증폭기', icon: '⚡', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '액티브 스킬 쿨타임 -15% · 위력 +25%' },
    { id: 'overdrive_core', name: '오버드라이브 코어', icon: '🌟', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '피버 충전 속도 +30% · 지속시간 +0.8초' },
    { id: 'cd_accel', name: '쿨타임 가속기', icon: '⏱️', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '모든 무기 쿨타임 -9%' },

    // --- 역할·원소 특화 패시브 (6종 · 단일 효과 압축) ---
    { id: 'tag_ballistics', name: '탄도 가속기', icon: '🎯', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile'],
      desc: '투사체 무기 공격력 +18%' },
    { id: 'tag_melee', name: '근접 오버드라이브', icon: '⚔️', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['melee'],
      desc: '근접 공격력 +22% · 근접 범위 +12% · 근접 넉백 +15%' },
    { id: 'tag_aoe', name: '광역 공명기', icon: '💥', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['aoe'],
      desc: '모든 공격 범위 +18%' },
    { id: 'tag_summon_cmd', name: '군체 지휘관', icon: '🤖', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['summon'],
      desc: '소환 무기 공격력 +22%' },
    { id: 'tag_summon_over', name: '소환 과부하 코어', icon: '🔋', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['summon'],
      desc: '소환 개체수 증가 · 지속시간 +25%' },
    { id: 'tag_elemental', name: '원소 촉매', icon: '⚗️', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['fire', 'volt', 'ice', 'poison'],
      desc: '원소 연쇄 반응 피해 +24%' },

    // --- 방어 패시브 (7종) ---
    { id: 'vitality', name: '체력 코어', icon: '❤️', category: 'defense', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '최대 체력 +15 (즉시 회복)' },
    { id: 'armor', name: '나노 장갑', icon: '🛡️', category: 'defense', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '받는 피해 -12%' },
    { id: 'regen', name: '재생 코어', icon: '💚', category: 'defense', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '초당 체력 회복 +0.8 · 최대 체력 +0.4%' },
    { id: 'shield', name: '에너지 실드', icon: '🫧', category: 'defense', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '피격 1회 완전 무효화 (레벨당 재충전 단축)' },
    { id: 'thorns', name: '가시 장갑', icon: '🌵', category: 'defense', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '피격·실드 방어 시 반사 충격파 · 그레이즈 시 50% 미니 충격파' },
    { id: 'vamp', name: '흡혈 탄환', icon: '🩸', category: 'defense', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '적 처치 시 확률로 체력 흡수 회복' },
    { id: 'gravity', name: '중력장', icon: '🟣', category: 'defense', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '주변 적 이동속도 대폭 감속 · 범위 내 적 탄환 속도 -25~40% 감속' },
    { id: 'blood_frenzy', name: '광전사 코어', icon: '🔥', category: 'defense', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '잃은 체력 비례 공격력 최대 +12% · 치명타 최대 +3% (레벨당)' },

    // --- v6.90 정밀·회피·처형 특화 패시브 (3종) ---
    { id: 'tag_precision', name: '정밀 조준경', icon: '🔭', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['projectile'],
      desc: '보스·엘리트·실드 피해 +14% · 투사체 속도 +10%' },
    { id: 'evasion_thruster', name: '위상 회피기', icon: '💨', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '그레이즈 범위 +16% · 그레이즈 시 2.5초간 공격력 +8%' },
    { id: 'execute_module', name: '처형 모듈', icon: '💀', category: 'utility', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '체력 40% 이하 적 피해 +14% · 처치 시 액티브 쿨타임 단축' },

    // --- 원소 코어 (7종) ---
    { id: 'st_burn', name: '화상 코어', icon: '🔥', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['fire'],
      desc: '타격 시 🔥 화상 부여 (과부하·연소·융해)' },
    { id: 'st_shock', name: '감전 코어', icon: '⚡', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['volt'],
      desc: '타격 시 ⚡ 감전 부여 (과부하·초전도·고압)' },
    { id: 'st_poison', name: '중독 코어', icon: '☠️', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['poison'],
      desc: '타격 시 ☠️ 맹독 부여 (최대 5중첩)' },
    { id: 'st_mark', name: '표식 코어', icon: '🎯', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '타격 시 🎯 약점 표식 (받는 피해 +30~50%)' },
    { id: 'st_stun', name: '기절 코어', icon: '💫', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0,
      desc: '타격 시 💫 기절 부여 (냉기와 빙결 파쇄)' },
    { id: 'st_slow', name: '냉기 코어', icon: '❄️', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['ice'],
      desc: '타격 시 ❄️ 냉기(감속) 부여 · 감속률 강화' },
    { id: 'chain_reactor', name: '연쇄 반응기', icon: '⚗️', category: 'status', slotType: 'passive', maxLv: 5,
      tier: 0, unlockCost: 0, tags: ['fire', 'volt', 'ice', 'poison'],
      desc: '원소 반응 시 주변 1~3기에게 55% 연쇄 폭발 전파 (레벨당 전파 수 ↑)' }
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
  // 6. 무기 진화 31종(올 진화) · 저주 6종 · 보스 유물 9종
  // =========================================================
  const EVOLUTIONS = [
    // --- 기존 유지 (7종) ---
    { id: 'evo_cluster', name: '클러스터 미사일', icon: '☄️', weapon: 'homing', weaponReq: 5, passive: 'booster', passiveReq: 3,
      desc: '거대 탄두로 진화 · 명중 시 5발 자탄 분열 폭발' },
    { id: 'evo_sawstorm', name: '플라즈마 톱날 폭풍', icon: '⚙️', weapon: 'orbital', weaponReq: 5, passive: 'armor', passiveReq: 3,
      desc: '광폭 이중 궤도 초고속 톱날 8개 · 100% 탄환 분쇄 · 고화력 연타' },
    { id: 'evo_tempest', name: '테슬라 템페스트', icon: '🌩️', weapon: 'chain', weaponReq: 5, passive: 'st_shock', passiveReq: 3,
      desc: '10연쇄 초광역 번개 폭풍 · ⚡ 확정 감전' },
    { id: 'evo_hyperbeam', name: '오메가 하이퍼빔', icon: '🌈', weapon: 'laser', weaponReq: 5, passive: 'crit', passiveReq: 3,
      desc: '3갈래 초극태 관통 하이퍼빔 · 고치명타 폭격' },
    { id: 'evo_singularity', name: '초거대 특이점', icon: '🕳️', weapon: 'blackhole', weaponReq: 5, passive: 'gravity', passiveReq: 3,
      desc: '초대형 흡인 블랙홀 · 종료 시 초신성 대폭발' },
    { id: 'evo_swarm', name: '팬텀 드론 편대', icon: '🛸', weapon: 'drone', weaponReq: 5, passive: 'luck', passiveReq: 3,
      desc: '정예 드론 5기 편대 · 고속 연사 + 유도탄 지원' },
    { id: 'evo_hellfire', name: '지옥불 역병지대', icon: '🌋', weapon: 'hazard', weaponReq: 5, passive: 'st_burn', passiveReq: 3,
      desc: '초대형 용암 역병지대 · 🔥 화상 + ☠️ 중독 동시 폭격' },

    // --- 진화 (9종) ---
    { id: 'evo_minigun', name: '오메가 미니건', icon: '⚡', weapon: 'pulse', weaponReq: 5, passive: 'multishot', passiveReq: 3,
      desc: '초고속 관통 미니건 · 5줄기 집중 포화' },
    { id: 'evo_railgun_turret', name: '오토 레일포대', icon: '🏰', weapon: 'turret', weaponReq: 5, passive: 'tag_summon_cmd', passiveReq: 3,
      desc: '레이저·유도탄 동시 사격 중화기 포대 (최대 4기)' },
    { id: 'evo_moonblade', name: '월광 진공참', icon: '🌙', weapon: 'katana', weaponReq: 5, passive: 'tag_melee', passiveReq: 3,
      desc: '360° 이중 월광참 + 4방향 관통 월광 검기 · 탄환 완전 베기 · 🎯 표식' },
    { id: 'evo_mjolnir', name: '묠니르 스매시', icon: '⚡', weapon: 'hammer', weaponReq: 5, passive: 'st_stun', passiveReq: 3,
      desc: '고속 3갈래 초대형 지진 균열 + 경로 3낙뢰 · 보스·실드 1.4배' },
    { id: 'evo_inferno', name: '인페르노 브레스', icon: '🐉', weapon: 'flamer', weaponReq: 5, passive: 'tag_elemental', passiveReq: 3,
      desc: '양방향 초광폭 푸른 플라즈마 · 탄환 소각 · 화상 2배 + 화상 적 +35%' },
    { id: 'evo_voltrunner', name: '볼트 러너', icon: '🌩️', weapon: 'coil', weaponReq: 5, passive: 'shield', passiveReq: 3,
      desc: '광역 상시 전격 오라 + 15연쇄 낙뢰 + 방전 시 탄환 소거 · 이속 버프' },
    { id: 'evo_venom_swarm', name: '베놈 스웜', icon: '🦂', weapon: 'spider', weaponReq: 5, passive: 'st_poison', passiveReq: 3,
      desc: '여왕 거미 3기 출격 · 자폭 지점 맹독 장판 생성' },
    { id: 'evo_blizzard', name: '블리자드 코어', icon: '💎', weapon: 'wisp', weaponReq: 5, passive: 'tag_summon_over', passiveReq: 3,
      desc: '위습 3기 편대 · 광선 명중 시 연쇄 빙결 파쇄' },
    { id: 'evo_blood_reaper', name: '블러드 리퍼', icon: '🦇', weapon: 'lance', weaponReq: 5, passive: 'vamp', passiveReq: 3,
      desc: 'HP 소모 삭제 · 거대 흡혈 혈창 5연발' },

    // --- 진화 (10종) ---
    { id: 'evo_solar_flare', name: '솔라 플레어', icon: '☀️', weapon: 'ignis', weaponReq: 5, passive: 'pierce', passiveReq: 3,
      desc: '관통마다 화염 폭발 + 불장판 생성 · 🔥 화상 2배' },
    { id: 'evo_nova_frag', name: '연쇄 파편', icon: '💥', weapon: 'shrapnel', weaponReq: 5, passive: 'tag_ballistics', passiveReq: 3,
      desc: '처치 · 보스 5타마다 대형 파편 8발 → 2차 연쇄 분열' },
    { id: 'evo_supernova', name: '슈퍼노바 임펄스', icon: '🌟', weapon: 'nova', weaponReq: 5, passive: 'tag_aoe', passiveReq: 3,
      desc: '초대형 2연속 파동 · 외곽 파동으로 적 탄환 소거' },
    { id: 'evo_mirror', name: '스킬 미러', icon: '🪞', weapon: 'clone', weaponReq: 5, passive: 'sk_haste', passiveReq: 3,
      desc: '분신 3기 고정 · 액티브 스킬 발동 시 분신도 동시 시전' },
    { id: 'evo_fortress', name: '테슬라 요새', icon: '🏰', weapon: 'pylon', weaponReq: 5, passive: 'thorns', passiveReq: 3,
      desc: '파일런 4기 전격선 2.2배 · 피격·실드 시 전체 반사 충격파' },
    { id: 'evo_hunter_mine', name: '헌터 마인', icon: '🎯', weapon: 'mine', weaponReq: 5, passive: 'st_mark', passiveReq: 3,
      desc: '적 자동 추적 폭발 지뢰 · 표식 적 +50% 추가 피해' },
    { id: 'evo_absolute_zero', name: '절대영도', icon: '🧊', weapon: 'frost', weaponReq: 5, passive: 'st_slow', passiveReq: 3,
      desc: '전방위 2중 냉기 파동 · 70% 감속 + 확률 기절 파쇄' },
    { id: 'evo_storm_judgment', name: '폭풍 심판', icon: '🌩️', weapon: 'thunder', weaponReq: 5, passive: 'chain_reactor', passiveReq: 3,
      desc: '5발 동시 낙뢰 강타 · 상태이상 적 타격 시 3연쇄 방전' },
    { id: 'evo_glacier_lance', name: '글레이셔 배라지', icon: '🔱', weapon: 'icicle', weaponReq: 5, passive: 'cd_accel', passiveReq: 3,
      desc: '초고속 3연발 관통 빙창 · 냉기/기절 적 1.8배 + 파편' },
    { id: 'evo_phoenix_wake', name: '피닉스 웨이크', icon: '🐦🔥', weapon: 'trail', weaponReq: 5, passive: 'regen', passiveReq: 3,
      desc: '청백 불꽃 장판 20개(화상 2배) · 장판 위 처치/틱 시 회복' },

    // --- v6.5~6.7 신규 진화 (5종 — 31/31 올 진화 완성) ---
    { id: 'evo_titan_aegis', name: '타이탄 방벽', icon: '🛡️', weapon: 'aegis_bash', weaponReq: 5, passive: 'vitality', passiveReq: 3,
      desc: '360° 황금 방패 파동 · 탄환 패링 증폭 · 최대 체력 75% 피해 · 타격 회복' },
    { id: 'evo_omega_chakram', name: '오메가 차크람', icon: '🌀', weapon: 'arc_boomerang', weaponReq: 5, passive: 'power_core', passiveReq: 3,
      desc: '거대 황금 차크람 3개 투척 · 정점 0.8초 고속 회전 다단 히트' },
    { id: 'evo_rail_cannon', name: '오메가 레일캐논', icon: '☄️', weapon: 'rail_sniper', weaponReq: 5, passive: 'crit_dmg', passiveReq: 3,
      desc: '100% 확정 치명타 전장 관통 레일 빔 · 처치 시 쿨타임 40% 반환' },
    { id: 'evo_hyper_sentinel', name: '하이퍼 세라핌', icon: '🌟', weapon: 'over_sentinel', weaponReq: 5, passive: 'overdrive_core', passiveReq: 3,
      desc: '정예 센티널 3기 편대 · 피버 중 전장 광역 초전도 낙뢰 지원' },
    { id: 'evo_armageddon', name: '아마겟돈 폴', icon: '☄️', weapon: 'meteor_strike', weaponReq: 5, passive: 'magnet', passiveReq: 3,
      desc: '초대형 유성 4발 폭격 + 용암 장판 생성 · 🔥 화상 2배' },

    // --- v6.90 신규 진화 (5종 — 36/36/36 6인 풀 빌드 완성) ---
    { id: 'evo_astral_lash', name: '아스트랄 래시', icon: '🌌', weapon: 'plasma_whip', weaponReq: 5, passive: 'evasion_thruster', passiveReq: 3,
      desc: '사방 4방향 성간 채찍 폭풍 · 탄환 100% 분쇄 · 발동마다 광역 경험치 자동 흡인' },
    { id: 'evo_crimson_eclipse', name: '크림슨 이클립스', icon: '🌑', weapon: 'blood_scythe', weaponReq: 5, passive: 'blood_frenzy', passiveReq: 3,
      desc: '360° 거대 혈월 이중 낫 참격 + 4방향 흡혈 검기 파동 · 잃은 체력 비례 최대 +75% 폭주' },
    { id: 'evo_starlight_bow', name: '스타라이트 볼트', icon: '✨', weapon: 'photon_crossbow', weaponReq: 5, passive: 'tag_precision', passiveReq: 3,
      desc: '5연발 고치명 광속 화살 · 표식 적 명중 시 연쇄 천공 폭발 + 관통 광파' },
    { id: 'evo_orbital_judgment', name: '오비탈 저지먼트', icon: '☄️', weapon: 'ion_cannon', weaponReq: 5, passive: 'xpamp', passiveReq: 3,
      desc: '3연속 초대형 궤도 이온 빔 폭격 · 실드 2배 · 착탄 약점 표식(+50%) · 치명타 +45%' },
    { id: 'evo_vampire_swarm', name: '뱀파이어 로드 편대', icon: '🧛', weapon: 'crimson_bat', weaponReq: 5, passive: 'execute_module', passiveReq: 3,
      desc: '정예 흡혈 박쥐 6기 편대 · 관통 물어뜯기 · ☠️ 맹독 2중첩 · 저체력 처형 + 상시 흡혈' }
  ];

  const CURSES = [
    { id: 'curse_blood', name: '피의 계약', icon: '🩸',
      desc: '모든 무기 공격력 +35%',
      penalty: '적 체력 +22% · 적 공격력 +15%',
      effect: { dmgMult: 0.35, enemyHpMult: 0.22, enemyDmgMult: 0.15 } },
    { id: 'curse_overclock', name: '폭주 오버클럭', icon: '⚡',
      desc: '모든 쿨타임 -15%',
      penalty: '적 이동 속도 +20%',
      effect: { cdrAdd: 0.15, enemySpdMult: 0.20 } },
    { id: 'curse_greed', name: '탐욕의 소용돌이', icon: '🌀',
      desc: '경험치 +35% · 픽업 범위 +35%',
      penalty: '적 스폰량 +30% · 적 체력 +10%',
      effect: { xpMult: 0.35, pickupMult: 0.35, spawnMult: 0.30, enemyHpMult: 0.10 } },
    { id: 'curse_glass', name: '유리 대포', icon: '💎',
      desc: '치명타 확률 +20% · 치명타 피해 +50%',
      penalty: '최대 체력 -30%',
      effect: { critAdd: 0.20, critDmgAdd: 0.50, maxHpMult: -0.30 } },
    { id: 'curse_apocalypse', name: '종말의 전주곡', icon: '☄️',
      desc: '모든 피해 +25% · 공격 범위 +28%',
      penalty: '적 체력·공격력·스폰량 +20%',
      effect: { dmgMult: 0.25, areaMult: 0.28, enemyHpMult: 0.20, enemyDmgMult: 0.20, spawnMult: 0.20 } },
    { id: 'curse_last_stand', name: '배수진의 각오', icon: '🔥',
      desc: 'HP 50% 이하일 때 모든 피해 +45% · 흡혈 +6%',
      penalty: '최대 체력 -20% · 재생 -50%',
      effect: { maxHpMult: -0.20, regenMult: -0.50, lastStandDmg: 0.45, lastStandVamp: 0.06 } }
  ];

  const RELICS = [
    { id: 'relic_wpn_slot', name: '무기 확장 모듈', icon: '⚔️', maxStack: 1,
      desc: '무기 슬롯 +1 확장 (5→6)' },
    { id: 'relic_pas_slot', name: '패시브 확장 모듈', icon: '🧩', maxStack: 1,
      desc: '패시브 슬롯 +1 확장 (5→6)' },
    { id: 'relic_evo_catalyst', name: '진화 촉매', icon: '✨', maxStack: 1,
      desc: '진화 조건 1레벨 완화 · 진화 피해 +18%' },
    { id: 'relic_boss_slayer', name: '거신 학살자', icon: '👑', maxStack: 1,
      desc: '보스·엘리트·실드 피해 +38%' },
    { id: 'relic_overdrive', name: '네온 오버드라이브', icon: '🌟', maxStack: 1,
      desc: '공격 범위 +26% · 원소 반응 피해 +32%' },
    { id: 'relic_vamp_heart', name: '진홍 심장', icon: '❤️‍🔥', maxStack: 1,
      desc: '최대 체력 +30 (즉시 회복) · 처치 흡혈 +10%' },
    { id: 'relic_reroll', name: '운명의 주사위', icon: '🎲', maxStack: 1,
      desc: '리롤 +5 · 제외 +3 즉시 충전' },
    { id: 'relic_overclock', name: '오버클럭 코어', icon: '⚡', maxStack: 1,
      desc: '액티브 쿨감 -24% · 피버 충전 +45%' },
    { id: 'relic_resonance', name: '공명 매트릭스', icon: '🧬', maxStack: 1,
      desc: '최다 보유 무기 태그 1개당 해당 태그 피해 +8%' },
    { id: 'relic_chrono_edge', name: '크로노 엣지', icon: '⏱️', maxStack: 1,
      desc: '모든 무기 쿨타임 -14% · 치명타 +12% · 치명 피해 +30%' },
    { id: 'relic_aegis_core', name: '불굴의 방벽', icon: '🛡️', maxStack: 1,
      desc: '받는 피해 -20% · 부활 +1 · 에너지 실드 재충전 속도 +30%' },
    { id: 'relic_prismatic', name: '프리즘 코어', icon: '💎', maxStack: 1,
      desc: '상태이상 지속 +30% · 원소 연쇄 폭발 +1기 추가 전파' }
  ];

  const GOLDEN_SUPPLY_RELIC = {
    id: 'relic_golden_supply',
    name: '황금 보급',
    icon: '👑',
    isFallback: true,
    desc: '공격력 +8% · 체력 100% 회복 · 스킬 쿨타임 초기화'
  };

  const MAX_LEVEL_BONUSES = [
    {
      id: 'max_firepower',
      name: '화력 과충전',
      icon: '⚡',
      desc: '모든 무기 공격력 +4% (최대 +40%)'
    },
    {
      id: 'max_resonance',
      name: '원소 공명',
      icon: '🔥',
      desc: '원소 반응 피해 +6% (최대 +60%)'
    },
    {
      id: 'max_nanorepair',
      name: '나노 수복',
      icon: '💚',
      desc: '최대 체력 +6 (최대 +60) · 체력 25% 즉시 회복'
    },
    {
      id: 'max_overdrive',
      name: '기동 가속',
      icon: '💨',
      desc: '이동 속도 +3.5% (최대 +35%)'
    }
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
    { stage: 10, id: 'sentinel', name: 'OMEGA SENTINEL', r: 30, baseHp: 2000, spd: 92, dmg: 24, color: '#ff2a85',
      patterns: ['ring', 'telegraph_dash', 'aimed'] },
    { stage: 20, id: 'overlord', name: 'CRIMSON OVERLORD', r: 34, baseHp: 3600, spd: 82, dmg: 28, color: '#f97316',
      patterns: ['spiral', 'summon', 'ring'] },
    { stage: 30, id: 'fortress', name: 'AEGIS FORTRESS', r: 36, baseHp: 5800, spd: 70, dmg: 30, color: '#38bdf8',
      shieldRatio: 0.45, shieldRegenRatio: 0.20, maxShieldRegens: 2, hasSatellites: true, patterns: ['shield_regen', 'ring', 'aimed'] },
    { stage: 40, id: 'stalker', name: 'PHANTOM STALKER', r: 28, baseHp: 8200, spd: 108, dmg: 32, color: '#a855f7',
      patterns: ['blink', 'decoy', 'sniper_beam'] },
    { stage: 50, id: 'architect', name: 'VOID ARCHITECT', r: 34, baseHp: 11200, spd: 88, dmg: 35, color: '#e879f9',
      patterns: ['void_well', 'meteor_zone', 'spiral'] },
    { stage: 60, id: 'eclipse', name: 'ECLIPSE CORE', r: 40, baseHp: 13500, spd: 94, dmg: 38, color: '#ffd166',
      isFinal: true, maxPhase: 2, shieldRatio: 0.30,
      phaseHpMults: [1.0, 1.25],
      phaseShieldRatios: [0.30, 0.30],
      phaseColors: ['#ffd166', '#ff2a85'],
      patterns: ['rot_laser', 'ring', 'aimed'],
      phase2Patterns: ['rot_laser', 'meteor_zone', 'spiral', 'telegraph_dash'] }
  ];

  // v6.991 무한모드 80스테이지 히든 최종 보스 (진짜 3페이즈)
  const HIDDEN_BOSS = {
    stage: 80,
    id: 'omega_zero',
    name: 'OMEGA ZERO // SINGULARITY',
    r: 44,
    baseHp: 22000,
    spd: 98,
    dmg: 44,
    color: '#c084fc',
    isHidden: true,
    maxPhase: 3,
    shieldRatio: 0.35,
    phaseHpMults: [1.0, 1.20, 1.35],
    phaseShieldRatios: [0.35, 0.30, 0.35],
    phaseColors: ['#c084fc', '#ff2a85', '#00f0ff'],
    hasSatellites: true,
    satelliteCount: 4,
    patterns: ['sniper_beam', 'void_well', 'ring', 'spiral'],
    phase2Patterns: ['rot_laser', 'meteor_zone', 'blink', 'telegraph_dash', 'spiral'],
    phase3Patterns: ['rot_laser', 'cross_sniper', 'meteor_zone', 'void_well', 'ring', 'telegraph_dash']
  };

  // 빠른 조회 맵
  const CHAR_MAP = Object.fromEntries(CHARACTERS.map(c => [c.id, c]));
  const SKIN_MAP = Object.fromEntries(SKINS.map(s => [s.id, s]));
  const SKILL_MAP = Object.fromEntries(ACTIVE_SKILLS.map(s => [s.id, s]));
  const UPGRADE_MAP = Object.fromEntries(UPGRADES.map(u => [u.id, u]));
  const EVO_MAP = Object.fromEntries(EVOLUTIONS.map(e => [e.id, e]));
  const CURSE_MAP = Object.fromEntries(CURSES.map(c => [c.id, c]));
  const RELIC_MAP = Object.fromEntries(RELICS.map(r => [r.id, r]));
  const REACTION_MAP = Object.fromEntries(REACTIONS.map(r => [r.id, r]));

  // v6.95 6인 파일럿 × 6슬롯 추천 시그니처 빌드 매핑 (자유 조합 가능 · 카드 추천 뱃지 표시용)
  const CHAR_REC_BUILDS = {
    runner:   { weapons: ['pulse', 'homing', 'shrapnel', 'ignis', 'arc_boomerang', 'plasma_whip'],
                passives: ['multishot', 'booster', 'tag_ballistics', 'pierce', 'power_core', 'evasion_thruster'] },
    aegis:    { weapons: ['aegis_bash', 'orbital', 'katana', 'hammer', 'flamer', 'coil'],
                passives: ['vitality', 'armor', 'tag_melee', 'st_stun', 'tag_elemental', 'shield'] },
    arcmage:  { weapons: ['chain', 'thunder', 'frost', 'hazard', 'nova', 'blackhole'],
                passives: ['st_shock', 'chain_reactor', 'st_slow', 'st_burn', 'tag_aoe', 'gravity'] },
    operator: { weapons: ['drone', 'turret', 'clone', 'wisp', 'pylon', 'over_sentinel'],
                passives: ['luck', 'tag_summon_cmd', 'sk_haste', 'tag_summon_over', 'thorns', 'overdrive_core'] },
    deadeye:  { weapons: ['rail_sniper', 'photon_crossbow', 'ion_cannon', 'laser', 'icicle', 'mine'],
                passives: ['crit_dmg', 'tag_precision', 'xpamp', 'crit', 'cd_accel', 'st_mark'] },
    crimson:  { weapons: ['lance', 'blood_scythe', 'crimson_bat', 'spider', 'trail', 'meteor_strike'],
                passives: ['vamp', 'blood_frenzy', 'execute_module', 'st_poison', 'regen', 'magnet'] }
  };
  for (const [cid, rec] of Object.entries(CHAR_REC_BUILDS)) {
    for (const wid of rec.weapons) if (UPGRADE_MAP[wid]) UPGRADE_MAP[wid].recChar = cid;
    for (const pid of rec.passives) if (UPGRADE_MAP[pid]) UPGRADE_MAP[pid].recChar = cid;
  }

  // v6.7 네트워크 스냅샷 압축용 고정 인덱스 테이블
  const NET_TABLES = {
    chars: CHARACTERS.map(c => c.id),
    skins: SKINS.map(s => s.id),
    enemies: [...Object.keys(ENEMIES), 'boss'],
    bulletKinds: [
      'pulse', 'minigun', 'homing', 'cluster', 'shrapnel', 'drone',
      'lance', 'icicle', 'solar_flare', 'plague_needle', 'turret', 'ignis',
      'boomerang', 'rail', 'katana_wave', 'photon_arrow', 'blood_wave'
    ],
    ebColors: ['#ff2a85', '#ff3b6b', '#f472b6', '#fb7185', '#f97316', '#c084fc', '#ffd166', '#ff4d8d', '#00f5d4', '#38bdf8'],
    zoneTypes: ['hellfire', 'napalm', 'poison', 'hazard', 'fire_trail', 'phoenix_wake', 'venom_pool', 'blackhole', 'ignis_pool'],
    summonTypes: ['drone', 'wisp', 'spider', 'turret', 'pylon', 'clone', 'orbital', 'mine', 'sentinel', 'bat'],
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

  function getEvolutionHint(upgradeId, discoveredEvos = {}, ownedUpgrades = null, evoDiscount = 0) {
    const matches = EVOLUTIONS.filter(e => e.weapon === upgradeId || e.passive === upgradeId);
    if (!matches.length) return '';
    const disc = evoDiscount || 0;
    return matches.map(e => {
      const isWeapon = e.weapon === upgradeId;
      const partnerId = isWeapon ? e.passive : e.weapon;
      const partner = UPGRADE_MAP[partnerId];
      const resultName = discoveredEvos[e.id] ? e.name : '???';
      const selfLabel = isWeapon ? '이 무기' : '이 패시브';
      const selfReq = Math.max(1, (isWeapon ? (e.weaponReq || 5) : (e.passiveReq || 3)) - disc);
      const curSelfLv = ownedUpgrades ? (ownedUpgrades[upgradeId] || 0) : 0;
      const selfProg = ownedUpgrades
        ? (curSelfLv >= selfReq ? `${selfLabel} ✓Lv.${curSelfLv}/${selfReq} 달성` : `${selfLabel} Lv.${curSelfLv}/${selfReq} 필요`)
        : `${selfLabel} Lv.${selfReq} 필요`;
      const partnerName = partner ? `${partner.icon} ${partner.name}` : partnerId;
      const partnerOwned = ownedUpgrades ? ((ownedUpgrades[partnerId] || 0) > 0 ? '보유' : '미보유') : '';
      const partnerPart = partnerOwned ? `짝: ${partnerName}(${partnerOwned})` : `짝: ${partnerName}`;
      return `★ ${resultName} · ${selfProg} · ${partnerPart}`;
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
    CHAR_REC_BUILDS,
    SKINS,
    SKIN_MAP,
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
    ENEMIES,
    WAVE_EVENTS,
    BOSSES,
    HIDDEN_BOSS,
    NET_TABLES,
    getSourceTags,
    getDamageSourceLabel,
    getEvolutionHint,
    getEvolutionPartnerLabel,
    isEvolutionPartnerForOwned
  };
})();