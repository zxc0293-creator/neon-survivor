/* =========================================================
   NEON CORE SURVIVOR v5.2.6 - Master Data Table (data.js)
   모바일 최적화 / 장착 스킬 6종 / 원소 연쇄 반응 8종 /
   5개 바이옴 / 필드 포드·제단 / 그레이즈·피버 / 60스테이지 6보스
   ========================================================= */

window.GAME_DATA = (() => {
  const CONFIG = {
    WORLD_SIZE: 3000,
    STAGE_DURATION: 15,         // 15초마다 스테이지 상승
    BOSS_INTERVAL: 10,          // 10스테이지마다 보스 출현
    FINAL_STAGE: 60,            // 60스테이지 최종 보스 격파 시 엔딩
    BIOME_STAGES: 12,           // 12스테이지마다 바이옴 전환 (총 5개)
    BIOME_HP_STEP_MULT: 1.45,   // 새 바이옴 진입 시 잡몹 체력 +45% 계단식 점프
    WAVE_EVENT_INTERVAL: 45,    // 45초마다 웨이브 이벤트
    FIELD_OBJECT_INTERVAL: 52,  // 52초마다 보급 포드 / 붉은 제단 출현
    BOSS_TARGET_FIGHT_SEC: 24,  // 평균 DPS 연동 보스 체력 기준(초)
    BOSS_DPS_WEIGHT: 0.55,      // 광역 평균 DPS -> 1:1 보스 환산 감쇠 계수
    BOSS_HP_CAP_MULT: 2.4,      // 보스 최대 체력 상한 배수 (baseHp 기준)
    BOSS_SHIELD_REGEN_RATIO: 0.20, // 보스 실드 재생 회복 비율 (20%)
    BOSS_SHIELD_REGEN_MAX: 2,      // 보스 실드 재생 전투당 최대 발동 횟수
    AUTO_OVERCHARGE_DMG: 0.04,  // 만렙 자동 오버차지 공격력 +4%
    AUTO_OVERCHARGE_HP: 0.15,   // 만렙 자동 오버차지 최대 체력 +15%
    DPS_WINDOW_SEC: 12,

    WEAPON_SLOTS_BASE: 6,
    PASSIVE_SLOTS_BASE: 6,
    ACTIVE_SKILL_SLOTS: 2,
    BASE_REROLLS: 3,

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
    CURSE_APPEAR_CHANCE: 0.38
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
      hpMult:     Math.pow(1 + min * 0.36, 1.45) * biomeHpMult * diff.enemyHpMult,
      bossHpMult: Math.pow(1 + min * 0.42, 1.50) * diff.enemyHpMult,
      biomeHpMult,
      dmgMult:    Math.pow(1 + min * 0.22, 1.30) * diff.enemyDmgMult,
      spdMult:    Math.min(diffId === 'hard' ? 2.15 : 1.95, Math.pow(1 + min * 0.075, 1.20) * diff.enemySpdMult)
    };
  }

  function getXpForNextLevel(level) {
    const lv = Math.max(1, level);
    if (lv <= 1) return 30;
    return Math.round(30 + lv * 24 + Math.pow(lv, 1.72) * 5.8);
  }

  // =========================================================
  // 1. 4인 개성 캐릭터 & 해금 조건
  // =========================================================
  const CHARACTERS = [
    {
      id: 'runner',
      name: '코어 러너',
      role: '기동 슈터',
      icon: '⚡',
      color: '#00f0ff',
      startWeaponLabel: '펄스 캐논 Lv.1',
      startUpgrades: { pulse: 1 },
      traitText: '이동속도 +15% · 경험치 획득 +10%',
      stats: { moveSpeedMult: 0.15, xpMult: 0.10 },
      unlockedByDefault: true,
      unlockText: '기본 해금',
      unlockCost: 0
    },
    {
      id: 'aegis',
      name: '이지스',
      role: '근접 탱커',
      icon: '🛡️',
      color: '#38bdf8',
      startWeaponLabel: '오비탈 블레이드 Lv.2 (총 없음)',
      startUpgrades: { orbital: 2 },
      traitText: '최대 체력 +50 · 방어력 +12% · 이동속도 -6%',
      stats: { maxHpAdd: 50, armorDrAdd: 0.12, moveSpeedMult: -0.06 },
      unlockedByDefault: false,
      unlockText: '10스테이지 보스 처치',
      unlockCost: 150
    },
    {
      id: 'arcmage',
      name: '아크 메이지',
      role: '원소 · 상태이상',
      icon: '🌩️',
      color: '#c084fc',
      startWeaponLabel: '체인 라이트닝 Lv.2',
      startUpgrades: { chain: 2 },
      traitText: '원소·상태이상 피해 +30% · 범위 +15% · 최대 체력 -20',
      stats: { statusMult: 0.30, areaMult: 0.15, maxHpAdd: -20 },
      unlockedByDefault: false,
      unlockText: '20스테이지 보스 또는 진화 1회',
      unlockCost: 300
    },
    {
      id: 'operator',
      name: '오퍼레이터',
      role: '소환 · 도박',
      icon: '🤖',
      color: '#ffd166',
      startWeaponLabel: '보조 드론 Lv.2 (2기 · 본체 무사격)',
      startUpgrades: { drone: 2 },
      traitText: '쿨타임 -12% · 치명타 +10% · 행운 대폭 증가',
      stats: { cdrAdd: 0.12, critAdd: 0.10, luckAdd: 0.25 },
      unlockedByDefault: false,
      unlockText: '30스테이지 보스 처치',
      unlockCost: 450
    }
  ];

  // =========================================================
  // 2. 장착형 액티브 스킬 6종 (로비에서 2개 선택 · 원소 연계)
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
    relic:     { label: '👑 특수 유물', css: 'card-relic' }
  };

  // =========================================================
  // 4. 업그레이드 36종 (무기 17종 / 패시브 19종 — 대시 제거, 스킬 증폭기 추가)
  // =========================================================
  const UPGRADES = [
    // --- 무기 슬롯 (17종: 공격 14 + 소환 3) ---
    { id: 'pulse', name: '펄스 캐논', icon: '🔫', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '가까운 적에게 고속 에너지 탄환 사격 (레벨당 공격력 +22%, 연사 +12%)' },
    { id: 'orbital', name: '오비탈 블레이드', icon: '🪐', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '플레이어 주위를 고속 회전하며 적을 베는 칼날 소환 (레벨당 개수·피해 증가)' },
    { id: 'chain', name: '체인 라이트닝', icon: '⚡', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '가까운 적에게 연쇄 전격 발사 (레벨당 연쇄 수·피해 증가, 낮은 확률 감전)' },
    { id: 'homing', name: '호밍 미사일', icon: '🚀', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '적을 자동 추적해 광역 폭발하는 유도 미사일 발사' },
    { id: 'nova', name: '노바 펄스 링', icon: '💥', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '주기적으로 사방에 에너지 파동을 방출해 적을 밀쳐내고 피해' },
    { id: 'frost', name: '프로스트 웨이브', icon: '❄️', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '주변 적에게 냉기(감속)와 피해 부여 — 기절·감전·화상과 원소 반응!' },
    { id: 'boomerang', name: '부메랑', icon: '🪃', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '적을 관통해 날아갔다가 되돌아오며 두 번 타격하는 에너지 부메랑' },
    { id: 'laser', name: '레이저 빔', icon: '🔦', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '가장 가까운 적 방향으로 일정 시간 유지되는 고출력 직선 광선 발사' },
    { id: 'mine', name: '지뢰 / 트랩', icon: '💣', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '이동 경로에 플라즈마 지뢰를 매설해 적이 밟으면 광역 폭발' },
    { id: 'shrapnel', name: '분열탄', icon: '🎇', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '적이 처치될 때 사방으로 관통 파편 탄환이 튀어 연쇄 피해' },
    { id: 'ricochet', name: '반사탄', icon: '🎱', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '화면 경계와 적 사이를 튕기며 연쇄 타격하는 고탄성 에너지구 발사' },
    { id: 'thunder', name: '낙뢰', icon: '🌩️', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '시야 내 무작위 적 머리 위에 강력한 벼락을 내려 광역 피해 + 감전' },
    { id: 'blackhole', name: '블랙홀', icon: '🌀', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '주변 적들을 한 점으로 끌어모은 뒤 강력한 중력 폭발 발생' },
    { id: 'hazard', name: '화염/독 장판', icon: '☣️', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '적 밀집 지역 바닥에 독성 장판을 깔아 지속 피해 + 중독 부여' },
    { id: 'drone', name: '보조 드론', icon: '🤖', category: 'summon', slotType: 'weapon', maxLv: 5,
      desc: '플레이어를 따라다니며 주변 적을 자동 사격하는 전투 드론 배치' },
    { id: 'turret', name: '터렛 설치', icon: '🗼', category: 'summon', slotType: 'weapon', maxLv: 5,
      desc: '주기적으로 현재 위치에 고속 연사 고정 포대 설치' },
    { id: 'clone', name: '홀로 분신', icon: '👥', category: 'summon', slotType: 'weapon', maxLv: 5,
      desc: '플레이어 뒤를 따르며 플라즈마 탄환을 함께 사격하는 잔상 분신 생성' },

    // --- 패시브 슬롯 (19종: 유틸 8 + 방어 6 + 원소 코어 5) ---
    { id: 'multishot', name: '멀티 샷', icon: '🔱', category: 'utility', slotType: 'passive', maxLv: 5,
      desc: '펄스 캐논·반사탄·부메랑·드론 등 모든 투사체 무기 발사 수 증가' },
    { id: 'pierce', name: '관통 탄환', icon: '🏹', category: 'utility', slotType: 'passive', maxLv: 5,
      desc: '모든 투사체 관통 횟수 +1, 투사체 속도 +10% 증가' },
    { id: 'crit', name: '치명타 모듈', icon: '🎯', category: 'utility', slotType: 'passive', maxLv: 5,
      desc: '치명타 확률 +7%, 치명타 피해 배율 +20%' },
    { id: 'magnet', name: '자석 코어', icon: '🧲', category: 'utility', slotType: 'passive', maxLv: 5,
      desc: '경험치 보석 및 아이템 흡수 범위 +35%' },
    { id: 'booster', name: '부스터 엔진', icon: '🔥', category: 'utility', slotType: 'passive', maxLv: 5,
      desc: '이동 속도 +11%, 모든 무기 쿨타임 -5%' },
    { id: 'xpamp', name: '경험치 증폭기', icon: '💎', category: 'utility', slotType: 'passive', maxLv: 5,
      desc: '모든 경험치 보석 획득량 +22% 증가' },
    { id: 'luck', name: '행운 모듈', icon: '🍀', category: 'utility', slotType: 'passive', maxLv: 5,
      desc: '회복 키트·자석 드롭률 증가, 치명타 확률 +5% 추가' },
    { id: 'sk_haste', name: '스킬 증폭기', icon: '⚡', category: 'utility', slotType: 'passive', maxLv: 5,
      desc: '장착한 액티브 스킬 쿨타임 -10%, 위력 +20%, 원소 폭주 충전량 +18%' },

    { id: 'armor', name: '나노 장갑', icon: '🛡️', category: 'defense', slotType: 'passive', maxLv: 5,
      desc: '최대 체력 +25, 받는 피해량 8% 감소 (획득 시 체력 일부 회복)' },
    { id: 'regen', name: '재생 코어', icon: '💚', category: 'defense', slotType: 'passive', maxLv: 5,
      desc: '초당 체력 자동 회복 +1.6/s 증가' },
    { id: 'shield', name: '에너지 실드', icon: '🫧', category: 'defense', slotType: 'passive', maxLv: 5,
      desc: '적 피격 1회를 완전 무효화하고 주변을 밀쳐냄 (레벨당 재충전 단축)' },
    { id: 'thorns', name: '가시 장갑', icon: '🌵', category: 'defense', slotType: 'passive', maxLv: 5,
      desc: '피격 시 주변 적에게 강력한 반사 충격파 피해' },
    { id: 'vamp', name: '흡혈 탄환', icon: '🩸', category: 'defense', slotType: 'passive', maxLv: 5,
      desc: '적 처치 시 일정 확률로 체력 흡수 회복 (레벨당 확률·회복량 증가)' },
    { id: 'gravity', name: '중력장', icon: '🟣', category: 'defense', slotType: 'passive', maxLv: 5,
      desc: '플레이어 주변에 중력 오라를 전개해 범위 내 적 이동 속도 대폭 감소' },

    { id: 'st_burn', name: '화상 코어', icon: '🔥', category: 'status', slotType: 'passive', maxLv: 5,
      desc: '공격에 화상 부여 — 감전(과부하) · 중독(맹독연소) · 냉기(융해) 연쇄!' },
    { id: 'st_shock', name: '감전 코어', icon: '⚡', category: 'status', slotType: 'passive', maxLv: 5,
      desc: '공격에 감전 부여 — 화상(과부하) · 냉기(초전도) · 표식(고압) · 중독(부식)!' },
    { id: 'st_poison', name: '중독 코어', icon: '☠️', category: 'status', slotType: 'passive', maxLv: 5,
      desc: '공격에 최대 5중첩 맹독 — 화상(연소) · 표식(신경붕괴) · 감전(부식방전)!' },
    { id: 'st_mark', name: '표식 코어', icon: '🎯', category: 'status', slotType: 'passive', maxLv: 5,
      desc: '약점 표식 각인(받는 피해 +30~50%) — 감전(고압연쇄) · 중독(신경붕괴)!' },
    { id: 'st_stun', name: '기절 코어', icon: '💫', category: 'status', slotType: 'passive', maxLv: 5,
      desc: '적에게 짧은 기절 부여 — 프로스트 냉기와 겹치면 [빙결 파쇄] 발동!' }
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
  // 6. 무기 진화 8종 · 저주 5종 · 보스 유물 8종 · 영구 상점 7종
  // =========================================================
  const EVOLUTIONS = [
    { id: 'evo_cluster', name: '클러스터 미사일', icon: '☄️', weapon: 'homing', weaponReq: 5, passive: 'booster', passiveReq: 3,
      desc: '호밍 미사일이 거대 탄두로 진화! 명중 시 5발의 자탄으로 분열해 초토화합니다.' },
    { id: 'evo_sawstorm', name: '플라즈마 톱날 폭풍', icon: '⚙️', weapon: 'orbital', weaponReq: 5, passive: 'armor', passiveReq: 3,
      desc: '오비탈 블레이드가 이중 궤도의 초고속 톱날 8개로 진화해 적 탄환까지 분쇄합니다.' },
    { id: 'evo_tempest', name: '테슬라 템페스트', icon: '🌩️', weapon: 'chain', weaponReq: 5, passive: 'st_shock', passiveReq: 3,
      desc: '체인 라이트닝이 전장을 휩쓰는 번개 폭풍으로 진화! 10연쇄 + 확정 감전을 일으킵니다.' },
    { id: 'evo_hyperbeam', name: '오메가 하이퍼빔', icon: '🌈', weapon: 'laser', weaponReq: 5, passive: 'crit', passiveReq: 3,
      desc: '레이저 빔이 화면을 가로지르는 초극태 3갈래 하이퍼빔으로 진화해 치명타를 퍼붓습니다.' },
    { id: 'evo_chakram', name: '인피니티 차크람', icon: '💠', weapon: 'boomerang', weaponReq: 5, passive: 'magnet', passiveReq: 3,
      desc: '부메랑이 고속 회전하는 대형 차크람 4개로 진화해 사방의 적을 갈아버립니다.' },
    { id: 'evo_singularity', name: '초거대 특이점', icon: '🕳️', weapon: 'blackhole', weaponReq: 5, passive: 'gravity', passiveReq: 3,
      desc: '블랙홀의 흡인 범위와 지속 시간이 대폭 늘어나고, 종료 시 초대형 초신성 폭발을 일으킵니다.' },
    { id: 'evo_swarm', name: '팬텀 드론 편대', icon: '🛸', weapon: 'drone', weaponReq: 5, passive: 'luck', passiveReq: 3,
      desc: '보조 드론이 정예 5기 편대로 증강되어 고속 플라즈마 연사 및 유도탄을 지원합니다.' },
    { id: 'evo_hellfire', name: '지옥불 역병지대', icon: '🌋', weapon: 'hazard', weaponReq: 5, passive: 'st_burn', passiveReq: 3,
      desc: '화염/독 장판이 초대형 용암 역병지대로 진화해 화상과 중독을 동시에 폭격합니다.' }
  ];

  const CURSES = [
    { id: 'curse_blood', name: '피의 계약', icon: '🩸', desc: '모든 무기 공격력 +35%', penalty: '적 최대 체력 +25%',
      effect: { dmgMult: 0.35, enemyHpMult: 0.25 } },
    { id: 'curse_overclock', name: '폭주 오버클럭', icon: '⚡', desc: '공격 속도 & 쿨타임 가속 +22%', penalty: '적 이동 속도 +18%',
      effect: { cdrAdd: 0.22, enemySpdMult: 0.18 } },
    { id: 'curse_greed', name: '탐욕의 소용돌이', icon: '👁️', desc: '경험치 획득 +45%, 아이템 드롭률 대폭 증가', penalty: '적 출현량 +35%',
      effect: { xpMult: 0.45, luckAdd: 0.25, spawnMult: 0.35 } },
    { id: 'curse_glass', name: '유리 대포', icon: '💀', desc: '치명타 확률 +20%, 치명타 피해 +70%', penalty: '플레이어 최대 체력 -25%',
      effect: { critAdd: 0.20, critDmgAdd: 0.70, maxHpMult: -0.25 } },
    { id: 'curse_apocalypse', name: '종말의 전주곡', icon: '🔥', desc: '공격 범위 +25%, 모든 피해 +25%', penalty: '적 공격력 +25%, 적 체력 +15%',
      effect: { areaMult: 0.25, dmgMult: 0.25, enemyDmgMult: 0.25, enemyHpMult: 0.15 } }
  ];

  const RELICS = [
    { id: 'relic_reroll', name: '운명의 주사위', icon: '🎲', repeatable: true,
      desc: '레벨업 리롤 +3 즉시 충전, 행운 +15% 영구 증가' },
    { id: 'relic_wpn_slot', name: '무기 확장 모듈', icon: '⚔️', repeatable: true,
      desc: '무기 슬롯 최대치 +1 확장, 모든 무기 공격력 +10%' },
    { id: 'relic_pas_slot', name: '패시브 확장 모듈', icon: '🧩', repeatable: true,
      desc: '패시브 슬롯 최대치 +1 확장, 모든 쿨타임 -8%' },
    { id: 'relic_revive', name: '불사조 코어', icon: '💖', repeatable: true,
      desc: '부활 횟수 +1 추가 (사망 시 체력 50% 회복 + 초대형 충격파)' },
    { id: 'relic_boss_slayer', name: '거신 학살자', icon: '👑', repeatable: true,
      desc: '보스 및 엘리트 대상 모든 피해 +32% 증가' },
    { id: 'relic_evo_catalyst', name: '진화 촉매', icon: '✨', repeatable: false,
      desc: '모든 무기 진화에 필요한 짝 패시브 조건 -1 완화 (Lv.2로 진화!)' },
    { id: 'relic_vamp_heart', name: '진홍 심장', icon: '❤️‍🔥', repeatable: true,
      desc: '최대 체력 +45 및 즉시 회복, 적 처치 시 체력 흡수 확률 +6%' },
    { id: 'relic_overdrive', name: '네온 오버드라이브', icon: '🌟', repeatable: true,
      desc: '공격 범위 +20%, 원소 반응 피해 +25%, 이동 속도 +10%' }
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
      costs: [380], desc: '매 판 시작 시 자동 부활 1회 기본 보유' }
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
    META_UPGRADES,
    META_MAP,
    ENEMIES,
    WAVE_EVENTS,
    BOSSES,
    getDamageSourceLabel,
    getEvolutionHint,
    isEvolutionPartnerForOwned
  };
})();