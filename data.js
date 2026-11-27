/* =========================================================
   NEON CORE SURVIVOR v5.0 - Master Data Table (data.js)
   캐릭터 4종 / 무기·패시브 슬롯 / 원소 반응 4종 / 60스테이지 6보스 /
   보스 유물 8종 / 지수 스케일링 / 영구 상점 7종 / 도감 데이터
   ========================================================= */

window.GAME_DATA = (() => {
  const CONFIG = {
    WORLD_SIZE: 3000,
    STAGE_DURATION: 15,         // 15초마다 스테이지 상승
    BOSS_INTERVAL: 10,          // 10스테이지마다 보스 출현
    FINAL_STAGE: 60,            // 60스테이지 최종 보스 격파 시 엔딩
    WAVE_EVENT_INTERVAL: 45,    // 45초마다 웨이브 이벤트
    BOSS_TARGET_FIGHT_SEC: 24,  // 보스 체력 산정 기준(평균 DPS × 24초)
    DPS_WINDOW_SEC: 12,         // 평균 DPS 측정 구간(초)

    WEAPON_SLOTS_BASE: 6,
    PASSIVE_SLOTS_BASE: 6,
    BASE_REROLLS: 3,

    COMBO_MAX: 50,
    COMBO_DURATION: 4.0,
    COMBO_MAX_SPD: 0.15,        // 50콤보 시 이속 +15%
    COMBO_MAX_CDR: 0.12,        // 50콤보 시 공속/쿨감 +12%

    ZOOM_DESKTOP: 0.80,
    ZOOM_MOBILE: 0.70,
    PLAYER_RADIUS: 10,
    PLAYER_BASE_HP: 120,
    PLAYER_BASE_SPEED: 215,
    PLAYER_PICKUP_RADIUS: 68,
    MAX_ENEMIES: 210,
    CURSE_APPEAR_CHANCE: 0.38
  };

  // =========================================================
  // 난이도 설정 (노멀 / 하드) & 시간 비례 지수 스케일링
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
      relicChoices: 2, // 하드 모드: 보스 유물 선택지 감소
      coreMult: 1.65
    }
  };

  function getTimeScaling(elapsedSec, diffId = 'normal') {
    const diff = DIFFICULTIES[diffId] || DIFFICULTIES.normal;
    const min = Math.max(0, elapsedSec / 60);
    return {
      hpMult:  Math.pow(1 + min * 0.45, 1.55) * diff.enemyHpMult,
      dmgMult: Math.pow(1 + min * 0.22, 1.30) * diff.enemyDmgMult,
      spdMult: Math.min(diffId === 'hard' ? 2.15 : 1.95, Math.pow(1 + min * 0.075, 1.20) * diff.enemySpdMult)
    };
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
      unlockText: '해금: 10스테이지 보스 처치',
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
      traitText: '상태이상 피해·지속 +30% · 공격 범위 +15% · 최대 체력 -20',
      stats: { statusMult: 0.30, areaMult: 0.15, maxHpAdd: -20 },
      unlockedByDefault: false,
      unlockText: '해금: 20스테이지 보스 처치 또는 무기 진화 1회',
      unlockCost: 300
    },
    {
      id: 'operator',
      name: '오퍼레이터',
      role: '소환 · 도박',
      icon: '🤖',
      color: '#ffd166',
      startWeaponLabel: '보조 드론 Lv.2 (드론 2기 · 본체 무사격)',
      startUpgrades: { drone: 2 },
      traitText: '쿨타임 -12% · 치명타 +10% · 행운 대폭 증가',
      stats: { cdrAdd: 0.12, critAdd: 0.10, luckAdd: 0.25 },
      unlockedByDefault: false,
      unlockText: '해금: 30스테이지 보스 처치',
      unlockCost: 450
    }
  ];

  const CATEGORY_META = {
    attack:    { label: '공격 무기', css: 'card-attack' },
    summon:    { label: '소환 무기', css: 'card-summon' },
    defense:   { label: '방어 패시브', css: 'card-defense' },
    utility:   { label: '유틸 패시브', css: 'card-utility' },
    status:    { label: '상태이상 코어', css: 'card-status' },
    evolution: { label: '★ 무기 진화', css: 'card-evolution' },
    curse:     { label: '☠ 저주 계약', css: 'card-curse' },
    relic:     { label: '👑 보스 유물', css: 'card-relic' }
  };

  // =========================================================
  // 2. 업그레이드 37종 (무기 슬롯 17종 / 패시브 슬롯 20종)
  // =========================================================
  const UPGRADES = [
    // --- 무기 슬롯 (17종: 공격 14 + 소환 3) ---
    { id: 'pulse', name: '펄스 캐논', icon: '🔫', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '가까운 적에게 고속 에너지 탄환 사격 (레벨당 공격력 +22%, 연사 +12%)' },
    { id: 'orbital', name: '오비탈 블레이드', icon: '🪐', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '플레이어 주위를 고속 회전하며 적을 베는 칼날 소환 (레벨당 개수·피해 증가)' },
    { id: 'chain', name: '체인 라이트닝', icon: '⚡', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '가까운 적에게 연쇄 전격 발사 (레벨당 연쇄 수·피해 증가)' },
    { id: 'homing', name: '호밍 미사일', icon: '🚀', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '적을 자동 추적해 광역 폭발하는 유도 미사일 발사' },
    { id: 'nova', name: '노바 펄스 링', icon: '💥', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '주기적으로 사방에 에너지 파동을 방출해 적을 밀쳐내고 피해' },
    { id: 'frost', name: '프로스트 웨이브', icon: '❄️', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '주변 적에게 냉기(감속)와 피해를 부여 — 기절과 겹치면 [파쇄] 발동' },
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
      desc: '시야 내 무작위 적 머리 위에 강력한 벼락을 내려 광역 피해' },
    { id: 'blackhole', name: '블랙홀', icon: '🌀', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '주변 적들을 한 점으로 끌어모은 뒤 강력한 중력 폭발 발생' },
    { id: 'hazard', name: '화염/독 장판', icon: '☣️', category: 'attack', slotType: 'weapon', maxLv: 5,
      desc: '적 밀집 지역 바닥에 부식·독성 장판을 깔아 지속 피해' },
    { id: 'drone', name: '보조 드론', icon: '🤖', category: 'summon', slotType: 'weapon', maxLv: 5,
      desc: '플레이어를 따라다니며 주변 적을 자동 사격하는 전투 드론 배치' },
    { id: 'turret', name: '터렛 설치', icon: '🗼', category: 'summon', slotType: 'weapon', maxLv: 5,
      desc: '주기적으로 현재 위치에 고속 연사 고정 포대 설치' },
    { id: 'clone', name: '홀로 분신', icon: '👥', category: 'summon', slotType: 'weapon', maxLv: 5,
      desc: '플레이어 뒤를 따르며 플라즈마 탄환을 함께 사격하는 잔상 분신 생성' },

    // --- 패시브 슬롯 (20종: 유틸 7 + 방어 8 + 상태이상 5) ---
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
    { id: 'dash', name: '대시 회피', icon: '💨', category: 'defense', slotType: 'passive', maxLv: 5,
      desc: '[Shift] 액티브 스킬 해금: 짧은 무적 고속 이동 (레벨당 쿨타임 감소)' },
    { id: 'gravity', name: '중력장', icon: '🟣', category: 'defense', slotType: 'passive', maxLv: 5,
      desc: '플레이어 주변에 중력 오라를 전개해 범위 내 적 이동 속도 대폭 감소' },
    { id: 'timestop', name: '시간 정지', icon: '⏳', category: 'defense', slotType: 'passive', maxLv: 5,
      desc: '[E] 궁극기 해금: 몇 초간 모든 적과 탄환 완전 정지 (레벨당 지속↑ 쿨타임↓)' },

    { id: 'st_burn', name: '화상 코어', icon: '🔥', category: 'status', slotType: 'passive', maxLv: 5,
      desc: '모든 공격에 화상(지속 화염 피해) 부여 — 감전·중독과 원소 반응!' },
    { id: 'st_shock', name: '감전 코어', icon: '⚡', category: 'status', slotType: 'passive', maxLv: 5,
      desc: '모든 공격에 감전(주변 전이) 부여 — 화상·표식과 원소 반응!' },
    { id: 'st_poison', name: '중독 코어', icon: '☠️', category: 'status', slotType: 'passive', maxLv: 5,
      desc: '모든 공격에 최대 5중첩 맹독 부여 — 화상과 겹치면 [맹독 연소]!' },
    { id: 'st_mark', name: '표식 코어', icon: '🎯', category: 'status', slotType: 'passive', maxLv: 5,
      desc: '약점 표식 각인(받는 피해 +30~50%) — 감전과 겹치면 [고압 연쇄]!' },
    { id: 'st_stun', name: '기절 코어', icon: '💫', category: 'status', slotType: 'passive', maxLv: 5,
      desc: '적에게 짧은 기절 부여 — 프로스트 냉기와 겹치면 [파쇄]!' }
  ];

  // =========================================================
  // 3. 상태이상 5종(+냉기) & 원소 반응 4종
  // =========================================================
  const STATUS_META = {
    burn:   { name: '화상', color: '#ff6b35', duration: 3.5, icon: '🔥' },
    shock:  { name: '감전', color: '#38bdf8', duration: 3.0, icon: '⚡' },
    poison: { name: '중독', color: '#4ade80', duration: 4.5, maxStacks: 5, icon: '☠️' },
    mark:   { name: '표식', color: '#f472b6', duration: 5.0, icon: '🎯' },
    stun:   { name: '기절', color: '#fde047', duration: 0.9, icon: '💫' },
    slow:   { name: '냉기', color: '#67e8f9', duration: 3.0, icon: '❄️' }
  };

  const REACTIONS = [
    {
      id: 'react_overload',
      name: '과부하 폭발',
      icon: '💥',
      pair: ['burn', 'shock'],
      formula: '🔥 화상 + ⚡ 감전',
      color: '#ff9f1c',
      desc: '화상과 감전이 충돌해 반경 내 강력한 광역 폭발과 넉백을 일으킵니다.'
    },
    {
      id: 'react_combustion',
      name: '맹독 연소',
      icon: '🧪',
      pair: ['burn', 'poison'],
      formula: '🔥 화상 + ☠️ 중독',
      color: '#a3e635',
      desc: '적에게 쌓인 중독 중첩을 한꺼번에 연소시켜 막대한 즉시 폭발 피해를 입힙니다.'
    },
    {
      id: 'react_shatter',
      name: '빙결 파쇄',
      icon: '💎',
      pair: ['slow', 'stun'],
      formula: '❄️ 냉기(프로스트) + 💫 기절',
      color: '#67e8f9',
      desc: '얼어붙은 적에게 기절 충격이 가해지면 몸체가 파쇄되며 최대 체력 비례 추가 피해를 입힙니다.'
    },
    {
      id: 'react_superconduct',
      name: '고압 연쇄',
      icon: '⚡',
      pair: ['shock', 'mark'],
      formula: '⚡ 감전 + 🎯 표식',
      color: '#f472b6',
      desc: '표식이 새겨진 적을 중심으로 주변 적 3명에게 증폭된 고압 전격이 연쇄 방출됩니다.'
    }
  ];

  // =========================================================
  // 4. 무기 진화 8종 (무기 Lv.5 + 짝 패시브 Lv.3, 유물로 완화 가능)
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

  // =========================================================
  // 5. 저주 업그레이드 5종 (슬롯 무제한)
  // =========================================================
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

  // =========================================================
  // 6. 보스 유물 8종 (10~50스테이지 보스 상자 보상 · 슬롯 무제한)
  // =========================================================
  const RELICS = [
    { id: 'relic_reroll', name: '운명의 주사위', icon: '🎲', repeatable: true,
      desc: '레벨업 리롤 횟수 +3 즉시 충전, 행운 +15% 영구 증가' },
    { id: 'relic_wpn_slot', name: '무기 확장 모듈', icon: '⚔️', repeatable: true,
      desc: '무기 슬롯 최대치 +1 확장, 모든 무기 공격력 +10%' },
    { id: 'relic_pas_slot', name: '패시브 확장 모듈', icon: '🧩', repeatable: true,
      desc: '패시브 슬롯 최대치 +1 확장, 모든 쿨타임 -8%' },
    { id: 'relic_revive', name: '불사조 코어', icon: '💖', repeatable: true,
      desc: '부활 횟수 +1 추가 (사망 시 체력 50% 회복 + 초대형 충격파)' },
    { id: 'relic_boss_slayer', name: '거신 학살자', icon: '👑', repeatable: true,
      desc: '보스 및 엘리트 대상 모든 피해 +32% 증가' },
    { id: 'relic_evo_catalyst', name: '진화 촉매', icon: '✨', repeatable: false,
      desc: '모든 무기 진화에 필요한 짝 패시브 레벨 조건 -1 완화 (Lv.2로 진화 가능!)' },
    { id: 'relic_vamp_heart', name: '진홍 심장', icon: '❤️‍🔥', repeatable: true,
      desc: '최대 체력 +45 및 즉시 회복, 적 처치 시 체력 흡수 확률 +6%' },
    { id: 'relic_overdrive', name: '네온 오버드라이브', icon: '🌟', repeatable: true,
      desc: '공격 범위 +20%, 치명타 피해 +35%, 이동 속도 +10%' }
  ];

  // =========================================================
  // 7. 코어 영구 강화 상점 7종 (localStorage 저장)
  // =========================================================
  const META_UPGRADES = [
    { id: 'meta_hp', name: '기초 장갑 강화', icon: '🛡️', maxLv: 5,
      costs: [40, 80, 130, 200, 300],
      desc: '시작 최대 체력 +15 / 레벨' },
    { id: 'meta_dmg', name: '코어 출력 증폭', icon: '⚔️', maxLv: 5,
      costs: [50, 95, 155, 230, 340],
      desc: '모든 무기 공격력 +6% / 레벨' },
    { id: 'meta_spd', name: '추진기 튜닝', icon: '👟', maxLv: 4,
      costs: [40, 85, 145, 220],
      desc: '기본 이동 속도 +5% / 레벨' },
    { id: 'meta_xp', name: '데이터 수집기', icon: '💎', maxLv: 5,
      costs: [45, 90, 150, 225, 320],
      desc: '경험치 획득량 +8% / 레벨' },
    { id: 'meta_reroll', name: '전술 재보급', icon: '🎲', maxLv: 3,
      costs: [70, 150, 260],
      desc: '시작 리롤 횟수 +1 / 레벨' },
    { id: 'meta_core', name: '코어 채굴기', icon: '💠', maxLv: 4,
      costs: [60, 120, 200, 310],
      desc: '런 종료 시 네온 코어 획득량 +15% / 레벨' },
    { id: 'meta_revive', name: '예비 부활 코어', icon: '💖', maxLv: 1,
      costs: [380],
      desc: '매 판 시작 시 자동 부활 1회 기본 보유' }
  ];

  // =========================================================
  // 8. 적 11종 (기본 7 + 후반 특수 적 4) & 웨이브 이벤트 5종
  // =========================================================
  const ENEMIES = {
    basic:    { name: '드론',       r: 10, hp: 26,  spd: 84,  dmg: 10, xp: 6,  color: '#ff3b7f', shape: 'circle' },
    runner:   { name: '러너',       r: 8,  hp: 16,  spd: 146, dmg: 9,  xp: 7,  color: '#ff9f1c', shape: 'triangle' },
    tank:     { name: '탱커',       r: 16, hp: 105, spd: 56,  dmg: 18, xp: 18, color: '#a855f7', shape: 'square' },
    shooter:  { name: '슈터',       r: 11, hp: 42,  spd: 72,  dmg: 12, xp: 14, color: '#00f5d4', shape: 'diamond', shootCd: 2.2 },
    splitter: { name: '슬라임',     r: 14, hp: 64,  spd: 68,  dmg: 14, xp: 15, color: '#80ed99', shape: 'hex', splits: 2, splitType: 'mini', splitInvuln: 0.28 },
    mini:     { name: '미니슬라임', r: 7,  hp: 18,  spd: 126, dmg: 8,  xp: 4,  color: '#c7f9cc', shape: 'circle' },
    elite:    { name: '엘리트',     r: 18, hp: 270, spd: 90,  dmg: 24, xp: 48, color: '#ffd166', shape: 'star', isElite: true, shieldRatio: 0.35 },

    // 후반 특수 적 4종
    charger:  { name: '돌진기',     r: 11, hp: 56,  spd: 88,  dmg: 17, xp: 18, color: '#ff595e', shape: 'arrow',  ai: 'charger',  chargeCd: 3.1 },
    shielder: { name: '실드가디언', r: 15, hp: 92,  spd: 65,  dmg: 18, xp: 26, color: '#38bdf8', shape: 'shield', ai: 'shielder', shieldRatio: 0.90 },
    barrage:  { name: '탄막포격기', r: 13, hp: 78,  spd: 64,  dmg: 15, xp: 28, color: '#f472b6', shape: 'oct',    ai: 'barrage',  shootCd: 2.5 },
    hydra:    { name: '군체분열기', r: 17, hp: 150, spd: 62,  dmg: 20, xp: 34, color: '#a3e635', shape: 'hex',    splits: 3, splitType: 'runner', splitInvuln: 0.35 }
  };

  const WAVE_EVENTS = [
    { id: 'surround',     banner: '⚠ 웨이브 이벤트: 고속 러너 사방 포위망!', minStage: 3,  pattern: 'ring',  enemyType: 'runner',  count: 20 },
    { id: 'elite_squad',  banner: '⚠ 웨이브 이벤트: 정예 엘리트 분대 출현!', minStage: 4,  pattern: 'squad', enemyType: 'elite',   count: 3, escortType: 'shielder', escortCount: 3 },
    { id: 'charger_rush', banner: '⚠ 웨이브 이벤트: 돌진 특공대 기습!',      minStage: 6,  pattern: 'flank', enemyType: 'charger', count: 10 },
    { id: 'barrage_line', banner: '⚠ 웨이브 이벤트: 탄막 포격진 전개!',      minStage: 9,  pattern: 'ring',  enemyType: 'barrage', count: 8 },
    { id: 'hydra_swarm',  banner: '⚠ 웨이브 이벤트: 군체 분열기 대침공!',    minStage: 11, pattern: 'ring',  enemyType: 'hydra',   count: 8 }
  ];

  // =========================================================
  // 9. 60스테이지 6종 고유 보스 (10 / 20 / 30 / 40 / 50 / 60 최종)
  // =========================================================
  const BOSSES = [
    {
      stage: 10, id: 'sentinel', name: 'OMEGA SENTINEL',
      r: 30, baseHp: 1700, spd: 92, dmg: 24, color: '#ff2a85',
      patterns: ['ring', 'telegraph_dash', 'aimed'],
      desc: '원형 탄막과 조준 직선 돌진을 구사하는 선봉 보스'
    },
    {
      stage: 20, id: 'overlord', name: 'CRIMSON OVERLORD',
      r: 34, baseHp: 2800, spd: 82, dmg: 28, color: '#f97316',
      patterns: ['spiral', 'summon', 'ring'],
      desc: '나선 탄막과 증원 소환으로 압박하는 군단장 보스'
    },
    {
      stage: 30, id: 'fortress', name: 'AEGIS FORTRESS',
      r: 36, baseHp: 4200, spd: 70, dmg: 30, color: '#38bdf8',
      shieldRatio: 0.45, hasSatellites: true,
      patterns: ['shield_regen', 'ring', 'aimed'],
      desc: '재생되는 에너지 실드와 회전 위성을 두른 요새 보스'
    },
    {
      stage: 40, id: 'stalker', name: 'PHANTOM STALKER',
      r: 28, baseHp: 5600, spd: 108, dmg: 32, color: '#a855f7',
      patterns: ['blink', 'decoy', 'sniper_beam'],
      desc: '순간이동·분신 교란·고출력 저격 빔을 구사하는 암살 보스'
    },
    {
      stage: 50, id: 'architect', name: 'VOID ARCHITECT',
      r: 34, baseHp: 7400, spd: 88, dmg: 35, color: '#e879f9',
      patterns: ['void_well', 'meteor_zone', 'spiral'],
      desc: '중력 우물과 연쇄 바닥 폭격으로 전장을 지배하는 설계자 보스'
    },
    {
      stage: 60, id: 'eclipse', name: 'ECLIPSE CORE',
      r: 40, baseHp: 11500, spd: 94, dmg: 38, color: '#ffd166',
      isFinal: true, shieldRatio: 0.30,
      patterns: ['rot_laser', 'ring', 'aimed'],
      phase2Patterns: ['rot_laser', 'meteor_zone', 'spiral', 'telegraph_dash'],
      desc: '체력 50% 이하 시 네온 결계를 전개하며 각성하는 60스테이지 최종 보스'
    }
  ];

  // 빠른 조회용 맵
  const CHAR_MAP = Object.fromEntries(CHARACTERS.map(c => [c.id, c]));
  const UPGRADE_MAP = Object.fromEntries(UPGRADES.map(u => [u.id, u]));
  const EVO_MAP = Object.fromEntries(EVOLUTIONS.map(e => [e.id, e]));
  const CURSE_MAP = Object.fromEntries(CURSES.map(c => [c.id, c]));
  const RELIC_MAP = Object.fromEntries(RELICS.map(r => [r.id, r]));
  const META_MAP = Object.fromEntries(META_UPGRADES.map(m => [m.id, m]));
  const REACTION_MAP = Object.fromEntries(REACTIONS.map(r => [r.id, r]));

  // 딜량 미터기용 소스 라벨 조회
  function getDamageSourceLabel(srcId) {
    if (EVO_MAP[srcId]) return `★ ${EVO_MAP[srcId].icon} ${EVO_MAP[srcId].name}`;
    if (UPGRADE_MAP[srcId]) return `${UPGRADE_MAP[srcId].icon} ${UPGRADE_MAP[srcId].name}`;
    if (REACTION_MAP[srcId]) return `⚗️ ${REACTION_MAP[srcId].name}`;
    const extras = {
      shockwave: '💥 충격파 스킬',
      thorns: '🌵 가시 장갑 반사',
      status_burn: '🔥 화상 지속피해',
      status_poison: '☠️ 중독 지속피해',
      status_shock: '⚡ 감전 전이피해'
    };
    return extras[srcId] || srcId;
  }

  // 카드 하단 진화 힌트 (도감 미발견 시 결과 이름 ??? 처리)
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

  // 이미 보유한 무기/패시브의 진화 짝인지 확인 (레벨업 카드 강조용)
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
    getTimeScaling,
    CHARACTERS,
    CHAR_MAP,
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