/* =========================================================
   NEON CORE SURVIVOR v7.0 - Visual Polish & Co-op Engine (engine.js)
   36무기·72진화 (Lv.5 강화 대체 A/B 2택) · 전용 23/공용 13 무기 풀 /
   무기 태그 세트 보너스 & 6인 파일럿·멀티플레이 최적화
   ========================================================= */

(() => {
  const {
    CONFIG, DIFFICULTIES, getTimeScaling, getXpForNextLevel,
    CHARACTERS, CHAR_MAP, SKINS, SKIN_MAP, ACTIVE_SKILLS, SKILL_MAP,
    getBiomeForStage, CATEGORY_META, TAG_META,
    UPGRADES, UPGRADE_MAP, REACTIONS,
    EVOLUTIONS, EVO_MAP, WEAPON_EVO_BRANCHES, TAG_SET_BONUSES,
    getWeaponEvoBranches, getActiveWeaponEvo, hasWeaponEvolved,
    CURSES, CURSE_MAP,
    RELICS, RELIC_MAP, GOLDEN_SUPPLY_RELIC,
    MAX_LEVEL_BONUSES,
    ENEMIES, WAVE_EVENTS, BOSSES, HIDDEN_BOSS, NET_TABLES,
    getSourceTags, getDamageSourceLabel, getEvolutionHint,
    getEvolutionPartnerLabel, isEvolutionPartnerForOwned
  } = window.GAME_DATA;

  const Sound = window.SoundEngine;
  const Combat = window.CombatSystem;
  const Net = window.NetClient || null;
  const { clamp, distSq } = Combat;

  // =========================================================
  // PWA 서비스 워커 등록 (최신 업데이트 즉시 확인)
  // =========================================================
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js')
        .then((reg) => {
          if (reg && typeof reg.update === 'function') reg.update().catch(() => {});
        })
        .catch(() => {});
    });
  }

  // =========================================================
  // DOM 캐싱
  // =========================================================
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const miniCanvas = document.getElementById('minimapCanvas');
  const miniCtx = miniCanvas.getContext('2d');

  // 오프스크린 사전 렌더 화염 글로우 스프라이트 (프레임당 createRadialGradient 제거) & Zero-GC 버퍼
  function makeRadialGlowSprite(stops) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const gctx = c.getContext('2d');
    const grd = gctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    for (const [off, col] of stops) grd.addColorStop(off, col);
    gctx.fillStyle = grd;
    gctx.fillRect(0, 0, 64, 64);
    return c;
  }
  const _flamePuffNormal = makeRadialGlowSprite([
    [0.0, 'rgba(254, 249, 195, 0.94)'],
    [0.42, 'rgba(249, 115, 22, 0.62)'],
    [1.0, 'rgba(220, 38, 38, 0.0)']
  ]);
  const _flamePuffEvo = makeRadialGlowSprite([
    [0.0, 'rgba(240, 249, 255, 0.92)'],
    [0.42, 'rgba(56, 189, 248, 0.58)'],
    [1.0, 'rgba(99, 102, 241, 0.0)']
  ]);
  const _glowZonePhoenix = makeRadialGlowSprite([
    [0.0, 'rgba(255, 255, 255, 0.82)'],
    [0.35, 'rgba(56, 189, 248, 0.62)'],
    [0.75, 'rgba(2, 132, 199, 0.34)'],
    [1.0, 'rgba(30, 64, 175, 0.0)']
  ]);
  const _glowZoneIgnis = makeRadialGlowSprite([
    [0.0, 'rgba(254, 249, 195, 0.84)'],
    [0.38, 'rgba(249, 115, 22, 0.64)'],
    [0.78, 'rgba(220, 38, 38, 0.36)'],
    [1.0, 'rgba(153, 27, 27, 0.0)']
  ]);
  const _glowZoneFire = makeRadialGlowSprite([
    [0.0, 'rgba(254, 249, 195, 0.86)'],
    [0.35, 'rgba(251, 146, 60, 0.66)'],
    [0.75, 'rgba(239, 68, 68, 0.38)'],
    [1.0, 'rgba(185, 28, 28, 0.0)']
  ]);
  const _glowZoneBlood = makeRadialGlowSprite([
    [0.0, 'rgba(244, 63, 94, 0.46)'],
    [0.55, 'rgba(190, 18, 60, 0.34)'],
    [1.0, 'rgba(136, 19, 55, 0.0)']
  ]);
  const _glowZoneStorm = makeRadialGlowSprite([
    [0.0, 'rgba(103, 232, 249, 0.34)'],
    [0.65, 'rgba(250, 204, 21, 0.24)'],
    [1.0, 'rgba(56, 189, 248, 0.0)']
  ]);
  const _glowZoneFrost = makeRadialGlowSprite([
    [0.0, 'rgba(165, 243, 252, 0.38)'],
    [0.7, 'rgba(56, 189, 248, 0.22)'],
    [1.0, 'rgba(14, 165, 233, 0.0)']
  ]);
  const _glowZoneBlight = makeRadialGlowSprite([
    [0.0, 'rgba(163, 230, 53, 0.42)'],
    [0.65, 'rgba(74, 222, 128, 0.25)'],
    [1.0, 'rgba(22, 163, 74, 0.0)']
  ]);
  const _glowVoidWell = makeRadialGlowSprite([
    [0.0, 'rgba(0, 0, 0, 0.92)'],
    [0.35, 'rgba(232, 121, 249, 0.45)'],
    [1.0, 'rgba(232, 121, 249, 0.0)']
  ]);
  const _glowBlackholeBase = makeRadialGlowSprite([
    [0.0, 'rgba(0, 0, 0, 1.0)'],
    [0.25, 'rgba(139, 92, 246, 0.45)'],
    [1.0, 'rgba(139, 92, 246, 0.0)']
  ]);
  const _glowBlackholeEvo = makeRadialGlowSprite([
    [0.0, 'rgba(0, 0, 0, 1.0)'],
    [0.25, 'rgba(232, 121, 249, 0.55)'],
    [1.0, 'rgba(139, 92, 246, 0.0)']
  ]);
  const _glowChest = makeRadialGlowSprite([
    [0.0, 'rgba(255, 209, 102, 0.7)'],
    [1.0, 'rgba(255, 209, 102, 0.0)']
  ]);
  const _playerAuraCache = Object.create(null);
  function getPlayerAuraSprite(hex) {
    let sp = _playerAuraCache[hex];
    if (!sp) {
      sp = makeRadialGlowSprite([
        [0.0, `${hex}88`],
        [0.55, `${hex}28`],
        [1.0, 'rgba(0, 240, 255, 0)']
      ]);
      _playerAuraCache[hex] = sp;
    }
    return sp;
  }
  const _fontCache = Object.create(null);
  function getFloatFont(sz) {
    return _fontCache[sz] || (_fontCache[sz] = `900 ${sz}px sans-serif`);
  }
  const _bindGroupsBuf = new Map();
  const _statusDotBuf = new Array(6);

  const ui = {
    feverFrame: document.getElementById('feverFrame'),
    lowHpFrame: document.getElementById('lowHpFrame'),
    evoCutin: document.getElementById('evoCutin'),
    evoCutinIcon: document.getElementById('evoCutinIcon'),
    evoCutinName: document.getElementById('evoCutinName'),
    evoCutinDesc: document.getElementById('evoCutinDesc'),
    evoCutinCta: document.getElementById('evoCutinCta'),

    hud: document.getElementById('hud'),
    levelText: document.getElementById('levelText'),
    stageText: document.getElementById('stageText'),
    timerText: document.getElementById('timerText'),
    biomePill: document.getElementById('biomePill'),
    modeBadge: document.getElementById('modeBadge'),
    hpWrap: document.getElementById('hpWrap'),
    hpFill: document.getElementById('hpFill'),
    hpText: document.getElementById('hpText'),
    shieldIndicator: document.getElementById('shieldIndicator'),
    reviveIndicator: document.getElementById('reviveIndicator'),
    xpFill: document.getElementById('xpFill'),
    xpText: document.getElementById('xpText'),
    feverWrap: document.getElementById('feverWrap'),
    feverFill: document.getElementById('feverFill'),
    feverText: document.getElementById('feverText'),
    killText: document.getElementById('killText'),
    runScoreText: document.getElementById('runScoreText'),
    comboInline: document.getElementById('comboInline'),
    comboCount: document.getElementById('comboCount'),
    curseBadge: document.getElementById('curseBadge'),
    curseCount: document.getElementById('curseCount'),
    autoMoveBadge: document.getElementById('autoMoveBadge'),
    tapMoveBadge: document.getElementById('tapMoveBadge'),
    coopTeamHud: document.getElementById('coopTeamHud'),
    btnPause: document.getElementById('btnPause'),

    bossHud: document.getElementById('bossHud'),
    bossTag: document.getElementById('bossTag'),
    bossName: document.getElementById('bossName'),
    bossHpFill: document.getElementById('bossHpFill'),
    bossShieldFill: document.getElementById('bossShieldFill'),
    bossHpText: document.getElementById('bossHpText'),
    alertBanner: document.getElementById('alertBanner'),

    skillBtns: [
      {
        btn: document.getElementById('skillBtn0'),
        cd: document.getElementById('cdSkill0'),
        cdText: document.getElementById('cdTextSkill0'),
        icon: document.getElementById('iconSkill0'),
        name: document.getElementById('nameSkill0')
      }
    ],

    startOverlay: document.getElementById('startOverlay'),
    lobbyBestScoreText: document.getElementById('lobbyBestScoreText'),
    lobbyStepper: document.getElementById('lobbyStepper'),
    lobbyStepChar: document.getElementById('lobbyStepChar'),
    lobbyStepSkill: document.getElementById('lobbyStepSkill'),
    lobbyStepCoop: document.getElementById('lobbyStepCoop'),
    selectedCharBanner: document.getElementById('selectedCharBanner'),
    btnDiffNormal: document.getElementById('btnDiffNormal'),
    btnDiffHard: document.getElementById('btnDiffHard'),
    charGrid: document.getElementById('charGrid'),
    skinGrid: document.getElementById('skinGrid'),
    selectedSkinPill: document.getElementById('selectedSkinPill'),
    skillLoadoutCount: document.getElementById('skillLoadoutCount'),
    skillLoadoutGrid: document.getElementById('skillLoadoutGrid'),
    bestRecordBox: document.getElementById('bestRecordBox'),
    bestScoreText: document.getElementById('bestScoreText'),
    bestStageText: document.getElementById('bestStageText'),
    bestTimeText: document.getElementById('bestTimeText'),
    bestKillText: document.getElementById('bestKillText'),
    btnNextToSkill: document.getElementById('btnNextToSkill'),
    btnBackToChar: document.getElementById('btnBackToChar'),
    btnStart: document.getElementById('btnStart'),
    btnOpenCodex: document.getElementById('btnOpenCodex'),
    btnOpenSettings: document.getElementById('btnOpenSettings'),

    // 로비 설정 모달
    settingsOverlay: document.getElementById('settingsOverlay'),
    btnSettingsCloseTop: document.getElementById('btnSettingsCloseTop'),
    btnSettingsClose: document.getElementById('btnSettingsClose'),
    btnSetBgm: document.getElementById('btnSetBgm'),
    btnSetSfx: document.getElementById('btnSetSfx'),
    btnSetAmbient: document.getElementById('btnSetAmbient'),
    btnSetAutoMove: document.getElementById('btnSetAutoMove'),
    btnSetTapMove: document.getElementById('btnSetTapMove'),

    // v6.0 협동 멀티 로비 & 서버 설정 UI
    btnModeSolo: document.getElementById('btnModeSolo'),
    btnCreateRoom: document.getElementById('btnCreateRoom'),
    btnJoinRoomToggle: document.getElementById('btnJoinRoomToggle'),
    btnNetConfig: document.getElementById('btnNetConfig'),
    joinRoomBar: document.getElementById('joinRoomBar'),
    inputRoomCode: document.getElementById('inputRoomCode'),
    btnJoinRoomConfirm: document.getElementById('btnJoinRoomConfirm'),
    joinRoomError: document.getElementById('joinRoomError'),
    coopRoomCodeText: document.getElementById('coopRoomCodeText'),
    btnCopyRoomCode: document.getElementById('btnCopyRoomCode'),
    coopNetBadge: document.getElementById('coopNetBadge'),
    coopDiffNormal: document.getElementById('coopDiffNormal'),
    coopDiffHard: document.getElementById('coopDiffHard'),
    coopDiffReadonly: document.getElementById('coopDiffReadonly'),
    coopSlotsGrid: document.getElementById('coopSlotsGrid'),
    coopCharStrip: document.getElementById('coopCharStrip'),
    coopSkinStrip: document.getElementById('coopSkinStrip'),
    coopSkillStrip: document.getElementById('coopSkillStrip'),
    coopStatusNote: document.getElementById('coopStatusNote'),
    btnCoopReady: document.getElementById('btnCoopReady'),
    btnCoopStart: document.getElementById('btnCoopStart'),
    btnCoopLeave: document.getElementById('btnCoopLeave'),

    netConfigOverlay: document.getElementById('netConfigOverlay'),
    inputSupaUrl: document.getElementById('inputSupaUrl'),
    inputSupaKey: document.getElementById('inputSupaKey'),
    netConfigStatus: document.getElementById('netConfigStatus'),
    btnNetConfigSave: document.getElementById('btnNetConfigSave'),
    btnNetConfigClear: document.getElementById('btnNetConfigClear'),
    btnNetConfigClose: document.getElementById('btnNetConfigClose'),

    hostDisconnectOverlay: document.getElementById('hostDisconnectOverlay'),
    hostDiscReason: document.getElementById('hostDiscReason'),
    hostDiscScoreBox: document.getElementById('hostDiscScoreBox'),
    btnHostDiscLobby: document.getElementById('btnHostDiscLobby'),

    levelupOverlay: document.getElementById('levelupOverlay'),
    levelupTitle: document.getElementById('levelupTitle'),
    levelupSub: document.getElementById('levelupSub'),
    levelupSlotInfo: document.getElementById('levelupSlotInfo'),
    coopLevelupStatus: document.getElementById('coopLevelupStatus'),
    cardContainer: document.getElementById('cardContainer'),
    btnReroll: document.getElementById('btnReroll'),
    rerollCountText: document.getElementById('rerollCountText'),
    btnBanish: document.getElementById('btnBanish'),
    banishCountText: document.getElementById('banishCountText'),
    btnPass: document.getElementById('btnPass'),

    relicOverlay: document.getElementById('relicOverlay'),
    coopRelicStatus: document.getElementById('coopRelicStatus'),
    relicContainer: document.getElementById('relicContainer'),

    evoChoiceOverlay: document.getElementById('evoChoiceOverlay'),
    evoChoiceTitle: document.getElementById('evoChoiceTitle'),
    coopEvoStatus: document.getElementById('coopEvoStatus'),
    evoChoiceCompare: document.getElementById('evoChoiceCompare'),
    evoChoiceQueueInfo: document.getElementById('evoChoiceQueueInfo'),
    evoChoiceContainer: document.getElementById('evoChoiceContainer'),

    pauseOverlay: document.getElementById('pauseOverlay'),
    pauseModeNote: document.getElementById('pauseModeNote'),
    btnBgm: document.getElementById('btnBgm'),
    btnSfx: document.getElementById('btnSfx'),
    btnAmbient: document.getElementById('btnAmbient'),
    pauseStats: document.getElementById('pauseStats'),
    pauseTagSetsWrap: document.getElementById('pauseTagSetsWrap'),
    pauseTagSets: document.getElementById('pauseTagSets'),
    pauseSlotInfo: document.getElementById('pauseSlotInfo'),
    pauseBuild: document.getElementById('pauseBuild'),
    pauseDetailBox: document.getElementById('pauseDetailBox'),
    btnResume: document.getElementById('btnResume'),
    btnPauseCodex: document.getElementById('btnPauseCodex'),
    btnRestartPause: document.getElementById('btnRestartPause'),
    btnLobbyPause: document.getElementById('btnLobbyPause'),

    victoryOverlay: document.getElementById('victoryOverlay'),
    victoryKicker: document.getElementById('victoryKicker'),
    victoryTitle: document.getElementById('victoryTitle'),
    victorySub: document.getElementById('victorySub'),
    victoryUnlockNote: document.getElementById('victoryUnlockNote'),
    victoryScoreBox: document.getElementById('victoryScoreBox'),
    victoryStats: document.getElementById('victoryStats'),
    victoryCoopMvp: document.getElementById('victoryCoopMvp'),
    victoryCoopMvpList: document.getElementById('victoryCoopMvpList'),
    victoryDamageMeter: document.getElementById('victoryDamageMeter'),
    victoryBuild: document.getElementById('victoryBuild'),
    victoryDetailBox: document.getElementById('victoryDetailBox'),
    btnEndless: document.getElementById('btnEndless'),
    btnLobbyVictory: document.getElementById('btnLobbyVictory'),

    gameoverOverlay: document.getElementById('gameoverOverlay'),
    gameoverScoreBox: document.getElementById('gameoverScoreBox'),
    gameoverStats: document.getElementById('gameoverStats'),
    gameoverCoopMvp: document.getElementById('gameoverCoopMvp'),
    gameoverCoopMvpList: document.getElementById('gameoverCoopMvpList'),
    gameoverDamageMeter: document.getElementById('gameoverDamageMeter'),
    gameoverBuild: document.getElementById('gameoverBuild'),
    gameoverDetailBox: document.getElementById('gameoverDetailBox'),
    btnRestartOver: document.getElementById('btnRestartOver'),
    btnLobbyOver: document.getElementById('btnLobbyOver'),

    codexOverlay: document.getElementById('codexOverlay'),
    codexProgress: document.getElementById('codexProgress'),
    codexProgressFill: document.getElementById('codexProgressFill'),
    codexTabs: document.getElementById('codexTabs'),
    codexFilterBar: document.getElementById('codexFilterBar'),
    codexEvoSection: document.getElementById('codexEvoSection'),
    codexReactionSection: document.getElementById('codexReactionSection'),
    codexEvoGrid: document.getElementById('codexEvoGrid'),
    codexReactionGrid: document.getElementById('codexReactionGrid'),
    btnCodexClose: document.getElementById('btnCodexClose'),
    btnCodexCloseTop: document.getElementById('btnCodexCloseTop')
  };

  // =========================================================
  // 영구 저장 데이터 (localStorage) — v6.81 노-메타 & 최고 점수 기반
  // =========================================================
  const SAVE_KEY = 'neon_core_survivor_save_v5';

  function createDefaultUnlockedUpgrades() {
    const map = {};
    for (const u of UPGRADES) {
      map[u.id] = true;
    }
    return map;
  }

  function createDefaultUnlockedChars() {
    const map = {};
    for (const c of CHARACTERS) {
      map[c.id] = true;
    }
    return map;
  }

  function createDefaultSave() {
    return {
      unlockedChars: createDefaultUnlockedChars(),
      clearedChars: {},
      hardUnlocked: false,
      discoveredEvos: {},
      unlockedUpgrades: createDefaultUnlockedUpgrades(),
      bestRecord: null,
      selectedChar: 'runner',
      selectedSkin: 'default',
      selectedDiff: 'normal',
      equippedSkills: ['sk_shockwave'],
      ambientEnabled: true,
      autoMoveEnabled: false,
      tapMoveEnabled: false
    };
  }

  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return createDefaultSave();
      const parsed = JSON.parse(raw);
      const base = createDefaultSave();
      let eq = Array.isArray(parsed.equippedSkills)
        ? parsed.equippedSkills.filter(id => SKILL_MAP[id])
        : base.equippedSkills;
      if (eq.length === 0) eq = ['sk_shockwave'];

      const mergedUnlocked = createDefaultUnlockedUpgrades();
      const mergedChars = createDefaultUnlockedChars();

      // 구 진화 ID -> v7.0 신규 진화 도감 자동 승계
      const EVO_MIGRATION_MAP = {
        evo_prism: 'evo_cyber_ricochet',
        evo_solar_flare: 'evo_cyber_ricochet',
        evo_hunter_mine: 'evo_death_magnum',
        evo_astral_lash: 'evo_crimson_chains',
        evo_supernova: 'evo_crimson_cataclysm',
        evo_venom_swarm: 'evo_hemorrhage_domain',
        evo_hyperbeam: 'evo_rotary_laser'
      };
      const cleanEvos = {};
      if (parsed.discoveredEvos && typeof parsed.discoveredEvos === 'object') {
        for (const [eid, known] of Object.entries(parsed.discoveredEvos)) {
          if (!known) continue;
          const mappedEid = EVO_MIGRATION_MAP[eid] || eid;
          if (EVO_MAP[mappedEid]) cleanEvos[mappedEid] = true;
        }
      }

      // 구버전 최고 기록에 score 필드가 없거나 비정상(NaN 등)일 경우 안전 보정
      let bestRec = parsed.bestRecord && typeof parsed.bestRecord === 'object' ? { ...parsed.bestRecord } : null;
      if (bestRec) {
        if (!Number.isFinite(Number(bestRec.score))) {
          bestRec.score = Math.round(
            (bestRec.kills || 0) * 10
            + Math.max(0, (bestRec.stage || 1) - 1) * 300
            + Math.floor(bestRec.elapsed || 0) * 5
            + ((bestRec.stage || 1) >= CONFIG.FINAL_STAGE ? 15000 : 0)
          );
        } else {
          bestRec.score = Math.max(0, Math.round(Number(bestRec.score)));
        }
        bestRec.stage = Math.max(1, Math.round(Number(bestRec.stage) || 1));
        bestRec.maxStage = Math.max(bestRec.stage, Math.round(Number(bestRec.maxStage) || 1));
        bestRec.elapsed = Math.max(0, Number(bestRec.elapsed) || 0);
        bestRec.kills = Math.max(0, Math.round(Number(bestRec.kills) || 0));
      }

      const selChar = (parsed.selectedChar && CHAR_MAP[parsed.selectedChar]) ? parsed.selectedChar : 'runner';

      const nextSave = {
        ...base,
        unlockedChars: mergedChars,
        clearedChars: parsed.clearedChars || {},
        hardUnlocked: !!parsed.hardUnlocked,
        discoveredEvos: cleanEvos,
        unlockedUpgrades: mergedUnlocked,
        bestRecord: bestRec,
        selectedChar: selChar,
        selectedSkin: (parsed.selectedSkin && SKIN_MAP && SKIN_MAP[parsed.selectedSkin]) ? parsed.selectedSkin : 'default',
        selectedDiff: parsed.selectedDiff === 'hard' && parsed.hardUnlocked ? 'hard' : 'normal',
        equippedSkills: eq.slice(0, CONFIG.ACTIVE_SKILL_SLOTS),
        ambientEnabled: parsed.ambientEnabled !== false,
        autoMoveEnabled: !!parsed.autoMoveEnabled,
        tapMoveEnabled: !!parsed.tapMoveEnabled
      };
      return nextSave;
    } catch {
      return createDefaultSave();
    }
  }

  function persistSave() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
    } catch {
      // ignore
    }
  }

  let saveData = loadSave();

  // =========================================================
  // 플레이어 외형 스킨 프리로더 및 썸네일 헬퍼
  // =========================================================
  const skinImages = {};
  function preloadSkins() {
    if (!Array.isArray(SKINS)) return;
    for (const s of SKINS) {
      if (!s || !s.src) continue;
      const img = new Image();
      img.decoding = 'async';
      img.src = s.src;
      skinImages[s.id] = img;
    }
  }
  preloadSkins();

  function getSelectedSkinId() {
    return (saveData.selectedSkin && SKIN_MAP && SKIN_MAP[saveData.selectedSkin])
      ? saveData.selectedSkin
      : 'default';
  }

  function renderSkinThumbHtml(skinId, mini = false) {
    const s = (SKIN_MAP && SKIN_MAP[skinId]) || (SKIN_MAP && SKIN_MAP.default);
    if (!s || !s.src) {
      return mini ? `<span>${(s && s.icon) || '💠'}</span>` : `<span class="skin-icon-thumb">${(s && s.icon) || '💠'}</span>`;
    }
    const cls = mini ? 'skin-mini-thumb' : 'skin-sprite-thumb';
    return `<span class="${cls}" style="background-image:url('${s.src}')"></span>`;
  }

  // =========================================================
  // 전역 런 상태 및 입력
  // =========================================================
  let state = null;
  let lobbyStep = 'char'; // 'char' | 'skill' | 'coop'
  let codexTab = 'evo';   // 'evo' | 'reaction'
  let codexFilter = 'all'; // 'all' | 'known' | 'unknown'
  let currentCards = [];
  let currentRelics = [];
  let currentEvoWeaponId = null;
  let currentEvoBranches = [];
  let coopEvoContext = null;
  const FREE_WEAPON_POOL_MODE = false; // 추후 전체 36무기 자유 모드 토글 확장용
  let bannerTimer = null;
  let cutinTimer = null;
  let cutinUnlockAt = 0;
  let lobbyRenderedOnce = false;
  let lastFrozenRenderMode = null;

  const keys = {};
  const drag = {
    active: false,
    pointerId: null,
    startX: 0, startY: 0,
    currX: 0, currY: 0,
    dx: 0, dy: 0
  };
  const tapMove = {
    active: false,
    holding: false,
    pointerId: null,
    x: 0,
    y: 0
  };
  const autoAi = {
    dx: 0,
    dy: 0,
    wanderAngle: 0
  };
  let bgmEnabledState = true;
  let sfxEnabledState = true;

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function calcRunScore(st) {
    if (!st) return 0;
    const diff = DIFFICULTIES[st.diffId] || DIFFICULTIES.normal;
    // 49스테이지(심연의 일식) 이상 도달 시 영구 1.20x 보너스 유지 (무한모드 전환 시 점수 하락 방지)
    const biomeBonus = ((st.stage || 1) >= 49 || (st.biome && st.biome.gimmick === 'gravity_pulse')) ? 1.20 : 1.0;
    const raw = (st.kills || 0) * 10
      + Math.max(0, (st.stage || 1) - 1) * 300
      + (st.bossesDefeated || 0) * 2500
      + Math.floor(st.elapsed || 0) * 5
      + (st.victoryAchieved ? 15000 : 0)
      + (st.hiddenBossDefeated ? 50000 : 0);
    return Math.max(0, Math.round(raw * (diff.scoreMult || 1.0) * biomeBonus));
  }

  function updateBestRecord(st) {
    if (!st) return { score: 0, isNewBest: false };
    const rawScore = calcRunScore(st);
    const score = Number.isFinite(rawScore) ? rawScore : 0;
    const prev = saveData.bestRecord;
    const prevScore = (prev && Number.isFinite(Number(prev.score))) ? Number(prev.score) : -1;
    const prevMaxStage = (prev && Number.isFinite(Number(prev.maxStage || prev.stage))) ? Number(prev.maxStage || prev.stage) : 0;
    const curStage = Math.max(1, Math.round(st.stage || 1));
    const nextMaxStage = Math.max(prevMaxStage, curStage);

    const better = !prev ||
      score > prevScore ||
      (score === prevScore && curStage > (prev.stage || 0)) ||
      (score === prevScore && curStage === (prev.stage || 0) && (st.elapsed || 0) > (prev.elapsed || 0));

    if (better && score > 0) {
      saveData.bestRecord = {
        score,
        stage: curStage,
        maxStage: nextMaxStage,
        elapsed: st.elapsed || 0,
        kills: st.kills || 0
      };
      st.runBeatBest = true;
      persistSave();
      return { score, isNewBest: true };
    }
    if (prev && nextMaxStage > prevMaxStage) {
      prev.maxStage = nextMaxStage;
      persistSave();
    }
    return { score, isNewBest: !!st.runBeatBest };
  }

  // 바이옴별 극저대비 배경 입자 풀 생성 (탄환 시인성 최우선 · 24개)
  function createAmbientParticles() {
    const list = [];
    for (let i = 0; i < 24; i++) {
      list.push({
        u: Math.random(),
        v: Math.random(),
        size: 1.8 + Math.random() * 1.8,
        speed: 0.25 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        parallax: 0.16 + Math.random() * 0.22
      });
    }
    return list;
  }

  // =========================================================
  // 로비 · 1단계 파일럿 선택 -> 2단계 액티브 스킬 1슬롯 장착 · 상점 · 도감
  // =========================================================
  function playUiSfx(name) {
    try {
      Sound.play(name);
    } catch {
      // ignore audio errors during UI interaction
    }
  }

  function syncLobbyStepper() {
    if (!ui.lobbyStepper) return;
    ui.lobbyStepper.classList.toggle('hidden', lobbyStep === 'coop');
    ui.lobbyStepper.querySelectorAll('.stepper-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.step === lobbyStep);
    });
  }

  function setLobbyStep(step) {
    lobbyStep = step === 'skill' ? 'skill' : (step === 'coop' ? 'coop' : 'char');
    if (ui.lobbyStepChar) ui.lobbyStepChar.classList.toggle('hidden', lobbyStep !== 'char');
    if (ui.lobbyStepSkill) ui.lobbyStepSkill.classList.toggle('hidden', lobbyStep !== 'skill');
    if (ui.lobbyStepCoop) ui.lobbyStepCoop.classList.toggle('hidden', lobbyStep !== 'coop');
    syncLobbyStepper();
    if (lobbyStep === 'skill') {
      renderSelectedCharBanner();
      renderSkillLoadout();
    } else if (lobbyStep === 'coop') {
      renderCoopRoom();
    }
    const startModal = ui.startOverlay && ui.startOverlay.querySelector('.start-modal');
    if (startModal) {
      startModal.scrollTop = 0;
      startModal.querySelectorAll('.modal-scroll-body').forEach(el => { el.scrollTop = 0; });
    }
  }

  function renderSelectedCharBanner() {
    if (!ui.selectedCharBanner) return;
    const charId = saveData.unlockedChars[saveData.selectedChar] ? saveData.selectedChar : 'runner';
    const c = CHAR_MAP[charId] || CHAR_MAP.runner;
    const skinId = getSelectedSkinId();
    const skDef = (SKIN_MAP && SKIN_MAP[skinId]) || { id: 'default', name: '기본 메카', icon: '💠' };
    const isHard = saveData.hardUnlocked && saveData.selectedDiff === 'hard';
    ui.selectedCharBanner.innerHTML = `
      <div class="selected-char-main">
        <span class="selected-char-icon">${c.icon}</span>
        <div class="selected-char-meta">
          <div class="selected-char-name">${c.name} · ${c.role}<span class="selected-char-skin-pill">${renderSkinThumbHtml(skDef.id, true)}${skDef.name}</span></div>
          <div class="selected-char-sub">${c.startWeaponLabel}</div>
        </div>
      </div>
      <span class="selected-char-diff ${isHard ? 'hard' : ''}">${isHard ? '🔥 HARD' : '⚡ NORMAL'}</span>
    `;
  }

  function toggleEquipSkill(skillId) {
    if (!SKILL_MAP[skillId]) return;
    saveData.equippedSkills = [skillId];
    persistSave();
    renderSkillLoadout();
    playUiSfx('pickup');
  }

  function renderSkillLoadout() {
    if (!ui.skillLoadoutGrid) return;
    const rawId = Array.isArray(saveData.equippedSkills) ? saveData.equippedSkills[0] : null;
    const equippedId = SKILL_MAP[rawId] ? rawId : ACTIVE_SKILLS[0].id;
    if (!Array.isArray(saveData.equippedSkills) || saveData.equippedSkills.length !== 1 || saveData.equippedSkills[0] !== equippedId) {
      saveData.equippedSkills = [equippedId];
      persistSave();
    }

    if (ui.skillLoadoutCount) {
      ui.skillLoadoutCount.textContent = `1 / ${CONFIG.ACTIVE_SKILL_SLOTS} 장착`;
    }
    ui.skillLoadoutGrid.innerHTML = '';

    for (const sk of ACTIVE_SKILLS) {
      const equipped = sk.id === equippedId;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `loadout-card ${equipped ? 'equipped' : ''}`;
      card.dataset.skillId = sk.id;
      card.setAttribute('aria-pressed', equipped ? 'true' : 'false');
      card.innerHTML = `
        <div class="loadout-top">
          <span class="loadout-name">${sk.icon} ${sk.name}</span>
          ${equipped ? '<span class="loadout-slot-tag">✓ 장착됨</span>' : ''}
        </div>
        <div class="loadout-elem">${sk.elementLabel} · ${sk.cd}s</div>
        <div class="loadout-desc">${sk.desc}</div>
      `;
      ui.skillLoadoutGrid.appendChild(card);
    }
  }

  function renderLobby() {
    const bestScore = (saveData.bestRecord && Number.isFinite(Number(saveData.bestRecord.score))) ? Number(saveData.bestRecord.score) : 0;
    if (ui.lobbyBestScoreText) ui.lobbyBestScoreText.textContent = bestScore.toLocaleString();

    const hardOn = !!saveData.hardUnlocked;
    ui.btnDiffNormal.classList.toggle('active', saveData.selectedDiff === 'normal');
    ui.btnDiffHard.classList.toggle('locked', !hardOn);
    ui.btnDiffHard.classList.toggle('hard-active', hardOn && saveData.selectedDiff === 'hard');
    ui.btnDiffHard.textContent = hardOn
      ? '🔥 HARD (적 강화 · 유물 2택 · 점수 +75%)'
      : '🔒 HARD (60스테이지 클리어)';

    if (!CHAR_MAP[saveData.selectedChar]) {
      saveData.selectedChar = 'runner';
    }

    ui.charGrid.innerHTML = '';
    for (const c of CHARACTERS) {
      const selected = saveData.selectedChar === c.id;
      const clr = saveData.clearedChars[c.id] || {};

      const card = document.createElement('button');
      card.type = 'button';
      card.setAttribute('aria-pressed', selected ? 'true' : 'false');
      card.className = `char-card ${selected ? 'selected' : ''}`;
      card.dataset.charId = c.id;
      card.style.setProperty('--char-accent', c.color);

      let badgeHtml = '';
      if (clr.hard) badgeHtml = '<span class="char-badge hard">👑 HARD</span>';
      else if (clr.normal) badgeHtml = '<span class="char-badge">★ CLEAR</span>';

      card.innerHTML = `
        <div class="char-top">
          <div class="char-title-wrap">
            <span class="char-icon">${c.icon}</span>
            <div>
              <div class="char-name">${c.name}</div>
              <div class="char-role">${c.role}</div>
            </div>
          </div>
          ${badgeHtml}
        </div>
        <div class="char-weapon">${c.startWeaponLabel}</div>
        <div class="char-trait">${c.traitText}</div>
      `;

      ui.charGrid.appendChild(card);
    }

    // 스킨 선택 그리드 (기본 메카 + 픽셀 스킨 4종 · 무료 즉시 선택)
    const curSkinId = getSelectedSkinId();
    const curSkinDef = (SKIN_MAP && SKIN_MAP[curSkinId]) || { name: '기본 메카' };
    if (ui.selectedSkinPill) {
      ui.selectedSkinPill.textContent = `장착: ${curSkinDef.name}`;
    }
    if (ui.skinGrid && Array.isArray(SKINS)) {
      ui.skinGrid.innerHTML = '';
      for (const s of SKINS) {
        const selected = s.id === curSkinId;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `skin-card ${selected ? 'selected' : ''}`;
        card.dataset.skinId = s.id;
        card.setAttribute('aria-pressed', selected ? 'true' : 'false');
        card.innerHTML = `
          ${selected ? '<span class="skin-check-badge">✓</span>' : ''}
          <div class="skin-preview">${renderSkinThumbHtml(s.id, false)}</div>
          <div class="skin-name">${s.name}</div>
          <div class="skin-sub">${s.sub || ''}</div>
        `;
        ui.skinGrid.appendChild(card);
      }
    }

    if (ui.lobbyStepChar) ui.lobbyStepChar.classList.toggle('hidden', lobbyStep !== 'char');
    if (ui.lobbyStepSkill) ui.lobbyStepSkill.classList.toggle('hidden', lobbyStep !== 'skill');
    if (ui.lobbyStepCoop) ui.lobbyStepCoop.classList.toggle('hidden', lobbyStep !== 'coop');
    syncLobbyStepper();
    renderSelectedCharBanner();
    renderSkillLoadout();

    if (saveData.bestRecord) {
      ui.bestRecordBox.classList.remove('hidden');
      const dispScore = Number.isFinite(Number(saveData.bestRecord.score)) ? Number(saveData.bestRecord.score) : 0;
      const dispStage = Math.max(saveData.bestRecord.stage || 1, saveData.bestRecord.maxStage || 0);
      if (ui.bestScoreText) ui.bestScoreText.textContent = `${dispScore.toLocaleString()}점`;
      ui.bestStageText.textContent = `STAGE ${dispStage}`;
      ui.bestTimeText.textContent = formatTime(saveData.bestRecord.elapsed || 0);
      ui.bestKillText.textContent = (saveData.bestRecord.kills || 0).toLocaleString();
    } else {
      ui.bestRecordBox.classList.add('hidden');
    }
  }

  function renderCodex() {
    const discCount = EVOLUTIONS.filter(e => saveData.discoveredEvos[e.id]).length;
    const pct = EVOLUTIONS.length > 0 ? Math.round((discCount / EVOLUTIONS.length) * 100) : 0;
    ui.codexProgress.textContent = `진화 ${discCount} / ${EVOLUTIONS.length}`;
    if (ui.codexProgressFill) ui.codexProgressFill.style.width = `${pct}%`;

    if (ui.codexTabs) {
      ui.codexTabs.querySelectorAll('.codex-tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.codexTab === codexTab);
        if (btn.dataset.codexTab === 'evo') btn.textContent = `★ 무기 진화 (${EVOLUTIONS.length})`;
      });
    }
    const evoHeading = ui.codexEvoSection && ui.codexEvoSection.querySelector('h3');
    if (evoHeading) evoHeading.textContent = `★ 무기 진화 ${EVOLUTIONS.length}종`;
    if (ui.codexFilterBar) {
      ui.codexFilterBar.classList.toggle('hidden', codexTab !== 'evo');
      ui.codexFilterBar.querySelectorAll('.filter-chip').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.codexFilter === codexFilter);
      });
    }
    if (ui.codexEvoSection) ui.codexEvoSection.classList.toggle('hidden', codexTab !== 'evo');
    if (ui.codexReactionSection) ui.codexReactionSection.classList.toggle('hidden', codexTab !== 'reaction');

    ui.codexEvoGrid.innerHTML = '';
    const filteredEvos = EVOLUTIONS.filter(e => {
      const known = !!saveData.discoveredEvos[e.id];
      if (codexFilter === 'known') return known;
      if (codexFilter === 'unknown') return !known;
      return true;
    });

    if (!filteredEvos.length) {
      ui.codexEvoGrid.innerHTML = '<div class="codex-empty-note">해당 조건에 맞는 진화 항목이 없습니다.</div>';
    } else {
      for (const e of filteredEvos) {
        const known = !!saveData.discoveredEvos[e.id];
        const w = UPGRADE_MAP[e.weapon];
        const card = document.createElement('div');
        card.className = `codex-card ${known ? '' : 'unknown'}`;
        const ownerCh = w && w.owner ? CHAR_MAP[w.owner] : null;
        const ownerBadge = ownerCh
          ? `<span class="tag-pill tag-rec-other" style="--rec-col:${ownerCh.color}">${ownerCh.icon} ${ownerCh.shortName || ownerCh.name} 전용</span>`
          : '<span class="tag-pill">🌐 공용</span>';
        const routeCls = e.branch === 'B' ? ' route-b' : '';
        const routeBadge = `<span class="codex-route-badge${routeCls}">루트 ${e.branch || 'A'}</span>`;
        const roleTagBadge = e.roleTag ? `<span class="tag-pill">${e.roleTag}</span>` : '';
        card.innerHTML = `
          <div class="codex-head">${routeBadge}${known ? `${e.icon} ${e.name}` : '❓ ???'} ${roleTagBadge} ${ownerBadge}</div>
          <div class="codex-formula">${w ? `${w.icon} ${w.name}` : e.weapon} Lv.${e.weaponReq || 5} 도달 시 A/B 2택 진화</div>
          <div class="codex-desc">${known ? e.desc : '해당 무기를 Lv.5(촉매 시 Lv.4)까지 강화해 루트를 선택하면 도감에 해금됩니다.'}</div>
        `;
        ui.codexEvoGrid.appendChild(card);
      }
    }

    ui.codexReactionGrid.innerHTML = '';
    for (const r of REACTIONS) {
      const card = document.createElement('div');
      card.className = 'codex-card reaction';
      card.innerHTML = `
        <div class="codex-head">${r.icon} ${r.name}</div>
        <div class="codex-formula">${r.formula}</div>
        <div class="codex-desc">${r.desc}</div>
      `;
      ui.codexReactionGrid.appendChild(card);
    }
  }

  // =========================================================
  // 런 상태 초기화 (v6.0 players[] 배열 기반)
  // =========================================================
  function getLocalPlayer(st = state) {
    if (!st) return null;
    if (Array.isArray(st.players) && st.players.length > 0) {
      return st.players[st.localPlayerId || 0] || st.players[0];
    }
    return st.player || null;
  }

  function getCoopScale(st = state) {
    if (!st || !st.isCoop) return CONFIG.COOP_SCALING[1];
    const cnt = clamp(Combat.getActivePlayers(st).length, 1, CONFIG.COOP_MAX_PLAYERS);
    return CONFIG.COOP_SCALING[cnt] || CONFIG.COOP_SCALING[1];
  }

  function createPlayer(slotId, loadout = {}) {
    const half = CONFIG.WORLD_SIZE / 2;
    const charId = CHAR_MAP[loadout.charId] ? loadout.charId : 'runner';
    const charDef = CHAR_MAP[charId] || CHAR_MAP.runner;
    const skinId = (SKIN_MAP && SKIN_MAP[loadout.skinId]) ? loadout.skinId : 'default';
    const rawSkill = Array.isArray(loadout.equippedSkills) ? loadout.equippedSkills[0] : loadout.skillId;
    const skillDef = SKILL_MAP[rawSkill] || ACTIVE_SKILLS[0];
    const activeSkills = [{ id: skillDef.id, cd: 0, maxCd: skillDef.cd }];

    const offsetAngle = (Math.PI * 2 * slotId) / 3;
    const spawnOffset = loadout.isCoop ? 42 : 0;
    const slotColor = CONFIG.COOP_PLAYER_COLORS[slotId] || charDef.color;

    return {
      id: slotId,
      tag: `P${slotId + 1}`,
      name: loadout.name || `P${slotId + 1}`,
      slotColor,
      charId,
      skinId,
      animTime: 0,
      animDir: 0,
      metaUpgrades: {},
      unlockedUpgrades: createDefaultUnlockedUpgrades(),
      disabledUpgrades: {},

      x: half + Math.cos(offsetAngle) * spawnOffset,
      y: half + Math.sin(offsetAngle) * spawnOffset,
      vx: 0, vy: 0,
      r: CONFIG.PLAYER_RADIUS,
      hp: CONFIG.PLAYER_BASE_HP,
      maxHp: CONFIG.PLAYER_BASE_HP,
      color: charDef.color,
      invuln: 0,
      facingX: 1, facingY: 0,
      shieldUnlocked: false,
      shieldReady: false,
      shieldCd: 0,
      shieldMaxCd: 13,
      revives: CONFIG.BASE_REVIVES ?? 1,
      trail: [],
      visualTrail: [],
      trailTick: 0,

      // v6.5 협동 상태 & SOS 핑 + 액티브 단기 버프
      downed: false,
      downTimer: 0,
      reviveProgress: 0,
      revivingCount: 0,
      sosPingTimer: 0,
      sosCd: 0,
      skillSpeedTimer: 0,
      coilSpeedTimer: 0,
      bashGuardTimer: 0,
      skillDashTimer: 0,
      plagueLeechTimer: 0,
      overdriveBurstTimer: 0,
      grazeBoostTimer: 0,
      xpOverchargeTimer: 0,
      eliminated: false,
      disconnected: false,
      input: { dx: 0, dy: 0, pendingSkill: null },
      lastInputSeq: 0,
      lastInputCt: 0,
      lastInputRecvAt: 0,

      // 플레이어별 독립 빌드 & 소환수
      activeSkills,
      upgrades: { ...(charDef.startUpgrades || { pulse: 1 }) },
      evolutions: {},
      overclocks: {},
      curses: {},
      relics: {},
      stats: {},
      timers: { pulse: 0.15, chain: 0.25 },
      maxBonuses: {
        dmgMult: 0,
        critDmg: 0,
        reactionDmg: 0,
        maxHpAdd: 0,
        moveSpeedMult: 0,
        cdrAdd: 0,
        luckAdd: 0
      },
      maxBonusCount: 0,
      goldenSupplyCount: 0,
      rerolls: CONFIG.BASE_REROLLS + ((charDef.stats && charDef.stats.rerollAdd) || 0),
      banishes: CONFIG.BASE_BANISHES + ((charDef.stats && charDef.stats.banishAdd) || 0),
      banishedIds: {},
      banishMode: false,
      orbitalAngle: 0,
      kineticDist: 0,
      trailDist: 0,
      phoenixHealBudget: 8,
      drones: [],
      wisps: [],
      sentinels: [],
      bats: [],
      clones: [],
      orbitals: [],
      pylons: [],
      pendingSlams: [],
      pendingNovas: [],
      pendingFrosts: [],
      pendingMeteors: [],
      pendingRevolvers: [],
      damageLog: {},
      kills: 0,
      revivesDone: 0,
      coopLinked: false
    };
  }

  function createInitialState(coopOpts = null) {
    const half = CONFIG.WORLD_SIZE / 2;
    const isMobile = window.innerWidth <= 720;
    const isCoop = !!(coopOpts && coopOpts.isCoop);
    const isHost = !isCoop || !!(coopOpts && coopOpts.isHost);
    const localPlayerId = isCoop ? (coopOpts.localPlayerId || 0) : 0;

    const diffId = isCoop
      ? (DIFFICULTIES[coopOpts.diffId] ? coopOpts.diffId : 'normal')
      : (saveData.hardUnlocked && saveData.selectedDiff === 'hard' ? 'hard' : 'normal');

    let players;
    if (isCoop && Array.isArray(coopOpts.roster) && coopOpts.roster.length > 0) {
      players = coopOpts.roster.map((entry, idx) => createPlayer(entry.slot ?? idx, {
        charId: entry.charId,
        skinId: entry.skinId || 'default',
        equippedSkills: [entry.skillId],
        name: entry.name || `P${(entry.slot ?? idx) + 1}`,
        isCoop: true
      }));
    } else {
      const charId = CHAR_MAP[saveData.selectedChar] ? saveData.selectedChar : 'runner';
      players = [createPlayer(0, {
        charId,
        skinId: getSelectedSkinId(),
        equippedSkills: saveData.equippedSkills,
        name: 'P1',
        isCoop: false
      })];
    }

    const localP = players.find(p => p.id === localPlayerId) || players[0];
    const coopScale = isCoop
      ? (CONFIG.COOP_SCALING[clamp(players.length, 1, CONFIG.COOP_MAX_PLAYERS)] || CONFIG.COOP_SCALING[1])
      : CONFIG.COOP_SCALING[1];

    const st = {
      mode: 'playing',
      isCoop,
      isHost,
      roomCode: isCoop ? (coopOpts.roomCode || '') : '',
      localPlayerId: localP.id,
      players,
      player: localP,
      _boundPlayer: null,
      nextEntityId: 1,

      charId: localP.charId,
      diffId,
      metaUpgrades: localP.metaUpgrades,
      endless: false,
      victoryAchieved: false,
      victoryPendingTimer: 0,
      hiddenBossDefeated: false,
      hiddenEndingPendingTimer: 0,

      elapsed: 0,
      stage: 1,
      biome: getBiomeForStage(1),
      lastBossStage: 0,
      bossesDefeated: 0,
      level: 1,
      xp: 0,
      xpNext: Math.round(getXpForNextLevel(1) * coopScale.xpReq),
      pendingLevelUps: 0,
      pendingEvoQueue: [],
      kills: 0,

      rerolls: localP.rerolls,
      banishes: localP.banishes,
      banishedIds: localP.banishedIds,
      banishMode: false,
      kineticDist: 0,
      trailDist: 0,
      phoenixHealBudget: 8,
      combo: { count: 0, timer: 0 },
      fever: { gauge: 0, active: 0 },
      timeStopTimer: 0,
      hitstop: 0,
      hitstopCd: 0,
      slowMo: null,
      screenFlash: null,

      spawnTimer: 0.4,
      eliteTimer: 18,
      waveEventTimer: CONFIG.WAVE_EVENT_INTERVAL,
      waveEventIndex: 0,
      fieldObjTimer: 22,
      biomeGimmickTimer: 4.0,
      orbitalAngle: 0,
      maxBonuses: localP.maxBonuses,
      maxBonusCount: 0,
      goldenSupplyCount: 0,

      damageLog: {},
      dpsEvents: [],
      teamWorldMods: { enemyHpMult: 1.0, enemySpdMult: 1.0, enemyDmgMult: 1.0, spawnMult: (DIFFICULTIES[diffId] || DIFFICULTIES.normal).spawnMult },

      coopPick: null,
      spectatePlayerId: null,

      camera: {
        x: localP.x || half, y: localP.y || half,
        w: window.innerWidth, h: window.innerHeight,
        zoom: isMobile ? CONFIG.ZOOM_MOBILE : CONFIG.ZOOM_DESKTOP,
        shake: 0
      },

      activeSkills: localP.activeSkills,
      upgrades: localP.upgrades,
      evolutions: localP.evolutions,
      overclocks: localP.overclocks,
      curses: localP.curses,
      relics: localP.relics,
      stats: localP.stats,
      timers: localP.timers,

      enemies: [],
      bullets: [],
      eBullets: [],
      gems: [],
      pickups: [],
      chests: [],
      fieldObjects: [],
      biomeHazards: [],
      bossHazards: [],
      bossArena: null,
      drones: localP.drones,
      wisps: localP.wisps,
      sentinels: localP.sentinels,
      bats: localP.bats,
      pylons: localP.pylons,
      pendingSlams: localP.pendingSlams,
      pendingNovas: localP.pendingNovas,
      pendingFrosts: localP.pendingFrosts,
      pendingMeteors: localP.pendingMeteors,
      pendingRevolvers: localP.pendingRevolvers,
      turrets: [],
      clones: localP.clones,
      orbitals: localP.orbitals,
      beams: [],
      blackholes: [],
      zones: [],
      particles: [],
      decals: [],
      ambientParticles: createAmbientParticles(),
      floatTexts: [],
      effects: [],
      coopMvpData: null,
      _hudCache: {},

      callbacks: {
        onBossDefeated: handleBossDefeated,
        onBossPhase2: handleBossPhase2,
        onBossPhaseChange: handleBossPhaseChange,
        onPlayerDeath: handlePlayerDeath,
        onFeverStart: handleFeverStart,
        onAltarCleared: handleAltarCleared,
        onPlayerDowned: handlePlayerDowned,
        onPlayerRevived: handlePlayerRevived,
        onPlayerEliminated: handlePlayerEliminated,
        onNetEvent: handleHostNetEvent,
        onNetFx: (eff) => { if (Net && Net.queueFx) Net.queueFx(eff); },
        onNetReaction: (x, y, id) => { if (Net && Net.queueReaction) Net.queueReaction(x, y, id); }
      }
    };

    for (const pl of st.players) {
      Combat.recomputeStats(st, pl);
      pl.hp = pl.maxHp;
    }
    Combat.bindPlayerContext(st, localP);
    return st;
  }

  // =========================================================
  // 알림 배너 / 진화 컷인 / 화면 전환
  // =========================================================
  function showBanner(text, type = '') {
    ui.alertBanner.textContent = text;
    ui.alertBanner.className = `alert-banner ${type}`;
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => {
      ui.alertBanner.classList.add('hidden');
    }, 2800);
  }

  function formatOverclockBadge() {
    return '';
  }

  function triggerEvoCutin(evoDef, pauseUntilClick = false) {
    ui.evoCutinIcon.textContent = evoDef.icon;
    ui.evoCutinName.textContent = evoDef.name;
    ui.evoCutinDesc.textContent = evoDef.desc;
    if (ui.evoCutinCta) {
      ui.evoCutinCta.classList.toggle('hidden', !pauseUntilClick);
    }
    ui.evoCutin.classList.toggle('hold-mode', !!pauseUntilClick);
    ui.evoCutin.classList.remove('hidden');

    const box = ui.evoCutin.querySelector('.evo-cutin-box');
    const flash = ui.evoCutin.querySelector('.evo-cutin-flash');
    if (box) { box.style.animation = 'none'; void box.offsetWidth; box.style.animation = ''; }
    if (flash) { flash.style.animation = 'none'; void flash.offsetWidth; flash.style.animation = ''; }

    if (cutinTimer) { clearTimeout(cutinTimer); cutinTimer = null; }
    cutinUnlockAt = performance.now() + 260;

    if (pauseUntilClick && state && !state.isCoop) {
      state.mode = 'evo_cutin';
      clearActiveInputs();
    } else {
      cutinTimer = setTimeout(() => {
        ui.evoCutin.classList.add('hidden');
        ui.evoCutin.classList.remove('hold-mode');
        cutinTimer = null;
      }, 1750);
    }
  }

  function dismissEvoCutin(force = false) {
    if (!ui.evoCutin || ui.evoCutin.classList.contains('hidden')) return;
    if (!force && performance.now() < cutinUnlockAt) return;
    if (cutinTimer) { clearTimeout(cutinTimer); cutinTimer = null; }
    ui.evoCutin.classList.add('hidden');
    ui.evoCutin.classList.remove('hold-mode');
    if (state && state.mode === 'evo_cutin') {
      if (state.player) {
        state.player.invuln = Math.max(state.player.invuln || 0, 0.60);
      }
      clearActiveInputs();
      Sound.play('pickup');
      processPendingLevelUps();
      updateHud();
    }
  }

  function hideAllGameModals() {
    if (cutinTimer) { clearTimeout(cutinTimer); cutinTimer = null; }
    if (ui.evoCutin) { ui.evoCutin.classList.add('hidden'); ui.evoCutin.classList.remove('hold-mode'); }
    ui.startOverlay.classList.add('hidden');
    ui.levelupOverlay.classList.add('hidden');
    ui.relicOverlay.classList.add('hidden');
    if (ui.evoChoiceOverlay) ui.evoChoiceOverlay.classList.add('hidden');
    currentEvoWeaponId = null;
    currentEvoBranches = [];
    coopEvoContext = null;
    ui.pauseOverlay.classList.add('hidden');
    ui.victoryOverlay.classList.add('hidden');
    ui.gameoverOverlay.classList.add('hidden');
    ui.codexOverlay.classList.add('hidden');
    if (ui.settingsOverlay) ui.settingsOverlay.classList.add('hidden');
    if (ui.netConfigOverlay) ui.netConfigOverlay.classList.add('hidden');
    if (ui.hostDisconnectOverlay) ui.hostDisconnectOverlay.classList.add('hidden');
  }

  function setupSkillBarLabels() {
    if (!state) return;
    const localP = getLocalPlayer(state);
    const skills = (localP && localP.activeSkills) || state.activeSkills || [];
    skills.forEach((sk, idx) => {
      const def = SKILL_MAP[sk.id];
      const slotUi = ui.skillBtns[idx];
      if (!def || !slotUi) return;
      slotUi.icon.textContent = def.icon;
      slotUi.name.textContent = def.shortName || def.name;
    });
  }

  let localModalLocked = false;
  let pendingCoopAction = false;

  function resetAllPlayerInputsOnHost() {
    if (!state || !state.isHost || !Array.isArray(state.players)) return;
    for (const pl of state.players) {
      if (pl && pl.input) { pl.input.dx = 0; pl.input.dy = 0; }
    }
  }

  function closePauseIfOpen() {
    if (ui.pauseOverlay) ui.pauseOverlay.classList.add('hidden');
    if (ui.codexOverlay) ui.codexOverlay.classList.add('hidden');
  }

  function startGame(coopOpts = null) {
    Sound.init();
    Sound.startBgm('normal');
    clearActiveInputs();
    currentCards = [];
    currentRelics = [];
    localModalLocked = false;
    pendingCoopAction = false;
    coopLobbyView = null;

    state = createInitialState(coopOpts);
    Sound.setBiome(state.biome.id);
    Sound.setFever(false);
    hideAllGameModals();
    ui.hud.classList.remove('hidden', 'has-boss');
    ui.feverFrame.classList.add('hidden');
    if (ui.lowHpFrame) ui.lowHpFrame.classList.add('hidden');
    if (ui.hpWrap) ui.hpWrap.classList.remove('low');
    if (ui.skillBtns[0] && ui.skillBtns[0].cdText) ui.skillBtns[0].cdText.classList.add('hidden');
    if (ui.coopTeamHud) ui.coopTeamHud.classList.toggle('hidden', !state.isCoop);
    if (ui.coopLevelupStatus) ui.coopLevelupStatus.classList.add('hidden');
    if (ui.coopRelicStatus) ui.coopRelicStatus.classList.add('hidden');
    setupSkillBarLabels();
    syncSettingsUi();

    const localP = getLocalPlayer(state);
    const charDef = CHAR_MAP[(localP && localP.charId) || state.charId];
    const diffTag = state.diffId === 'hard' ? '[HARD] ' : '';
    const coopTag = state.isCoop ? `[협동 ${state.players.length}인 · ${localP.tag}] ` : '';
    showBanner(`${coopTag}${diffTag}${charDef.icon} ${charDef.name} 출격!`, '');
    updateHud();
  }

  function returnToLobby() {
    if (state) {
      updateBestRecord(state);
    }
    if (Net && Net.getState().connected) {
      Net.leaveRoom(false);
    }
    clearActiveInputs();
    currentCards = [];
    currentRelics = [];
    localModalLocked = false;
    pendingCoopAction = false;
    coopLobbyView = null;
    if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
    if (ui.alertBanner) ui.alertBanner.classList.add('hidden');
    state = null;
    Sound.stopBgm();
    Sound.setFever(false);
    hideAllGameModals();
    ui.hud.classList.add('hidden');
    ui.hud.classList.remove('has-boss');
    ui.feverFrame.classList.add('hidden');
    if (ui.lowHpFrame) ui.lowHpFrame.classList.add('hidden');
    if (ui.hpWrap) ui.hpWrap.classList.remove('low');
    if (ui.coopTeamHud) ui.coopTeamHud.classList.add('hidden');
    ui.startOverlay.classList.remove('hidden');
    lobbyStep = 'char';
    setActiveLobbyModeTab('solo');
    renderLobby();
  }

  function togglePause() {
    if (!state) return;
    if (state.isCoop) {
      // 3인 협동 중에는 전투(playing) 상태일 때만 빌드 인스펙터/사운드 오버레이 토글
      const opening = ui.pauseOverlay.classList.contains('hidden');
      if (opening) {
        if (state.mode !== 'playing') return;
        Combat.bindPlayerContext(state, getLocalPlayer(state));
        renderBuildSummary(ui.pauseStats, ui.pauseBuild, ui.pauseDetailBox, ui.pauseSlotInfo);
        if (ui.pauseModeNote) {
          ui.pauseModeNote.textContent = '⚡ 협동 실시간 진행 중 (전투는 멈추지 않습니다)';
          ui.pauseModeNote.classList.remove('hidden');
        }
        if (ui.btnRestartPause) ui.btnRestartPause.classList.add('hidden');
        ui.pauseOverlay.classList.remove('hidden');
      } else {
        ui.codexOverlay.classList.add('hidden');
        ui.pauseOverlay.classList.add('hidden');
      }
      return;
    }

    if (ui.pauseModeNote) ui.pauseModeNote.classList.add('hidden');
    if (ui.btnRestartPause) ui.btnRestartPause.classList.remove('hidden');

    if (state.mode === 'playing') {
      clearActiveInputs();
      state.mode = 'paused';
      renderBuildSummary(ui.pauseStats, ui.pauseBuild, ui.pauseDetailBox, ui.pauseSlotInfo);
      ui.pauseOverlay.classList.remove('hidden');
    } else if (state.mode === 'paused') {
      ui.codexOverlay.classList.add('hidden');
      state.mode = 'playing';
      ui.pauseOverlay.classList.add('hidden');
    }
  }

  function handleFeverStart() {
    showBanner('⚡ 원소 폭주 OVERDRIVE 발동! (공격력·공속·이속 대폭 상승)', 'evo');
    if (state && state.isCoop && state.isHost) {
      handleHostNetEvent({ t: 'banner', msg: '⚡ 원소 폭주 OVERDRIVE 발동! (팀 전체 강화)', kind: 'evo' });
    }
  }

  function handlePlayerDowned(p) {
    if (p) p.sosPingTimer = 3.0;
    Sound.play('sos');
    showBanner(`🆘 ${p.tag} 다운! 원 안에서 동료가 부활시켜 주세요 (30초)`, 'boss');
  }

  function handlePlayerRevived(p) {
    showBanner(`💚 ${p.tag} 부활 완료! (HP 40%)`, 'evo');
  }

  function handlePlayerEliminated(p) {
    showBanner(`💀 ${p.tag} 탈락 (관전 전환 · 보스 격파 시 복귀)`, 'boss');
  }

  function handleHostNetEvent(evt) {
    if (!state || !state.isCoop || !state.isHost) return;
    if (window.NetClient && typeof window.NetClient.sendEvent === 'function') {
      window.NetClient.sendEvent(evt);
    }
  }

  function handleAltarCleared() {
    showBanner('👑 붉은 제단 토벌 완료! 황금 유물 상자가 떨어졌습니다!', 'evo');
    if (state && state.isCoop && state.isHost) {
      handleHostNetEvent({ t: 'banner', msg: '👑 붉은 제단 토벌 완료! 황금 유물 상자가 떨어졌습니다!', kind: 'evo' });
    }
  }

  function handleBossPhase2(boss) {
    handleBossPhaseChange(boss, 2);
  }

  function handleBossPhaseChange(boss, phase) {
    const isP3 = phase >= 3;
    const msg = isP3
      ? `🔥 ${boss.name} 최종 3페이즈 각성! 심연 결계 수축 · 초신성 폭주!`
      : (state && state.isCoop
        ? `⚠ ${boss.name} 2페이즈 각성! 결계 전개 · 전원 결계 내부 소환!`
        : `⚠ ${boss.name} 2페이즈 각성! 네온 결계 전개!`);
    showBanner(msg, 'boss');
    if (state && state.isCoop && state.isHost) {
      handleHostNetEvent({ t: 'boss_p2', phase, name: boss.name, msg });
    }
  }

  function handleBossDefeated(boss) {
    if (!state) return;
    state.bossesDefeated++;
    const activePlayers = Combat.getActivePlayers(state);
    for (const pl of activePlayers) {
      if (pl.eliminated || pl.downed) {
        pl.eliminated = false;
        pl.downed = false;
        pl.downTimer = 0;
        pl.reviveProgress = 0;
        pl.hp = Math.max(1, Math.round(pl.maxHp * CONFIG.COOP_REVIVE_HP_RATIO));
        pl.invuln = 2.5;
        pl.x = boss.x + (Math.random() - 0.5) * 80;
        pl.y = boss.y + (Math.random() - 0.5) * 80;
      } else {
        const healAmt = Math.round(pl.maxHp * 0.25);
        pl.hp = Math.min(pl.maxHp, pl.hp + healAmt);
      }
    }

    const otherBoss = state.enemies.some(e => e.isBoss && !e.dead && e !== boss);
    if (!otherBoss) {
      Sound.setBgmMode('normal');
      state.spawnTimer = Math.max(state.spawnTimer, 1.2);
    }

    const bStage = boss.bossStage || state.stage;

    if (boss.isHiddenBoss && !state.hiddenBossDefeated) {
      state.hiddenBossDefeated = true;
      state.hiddenEndingPendingTimer = 1.65;
      for (const pl of activePlayers) pl.invuln = Math.max(pl.invuln || 0, 3.0);
      updateBestRecord(state);
      showBanner('👑 HIDDEN BOSS OMEGA ZERO 격파! TRUE ENDING 달성! (+50,000점)', 'evo');
      if (state.isCoop && state.isHost) {
        handleHostNetEvent({ t: 'boss_def', stage: bStage, name: boss.name, isFinal: 1, isHidden: 1 });
      }
      return;
    }

    if (boss.isFinal && !state.victoryAchieved) {
      state.victoryAchieved = true;
      state.victoryPendingTimer = 1.45;
      for (const pl of activePlayers) pl.invuln = Math.max(pl.invuln || 0, 2.5);
      updateBestRecord(state);
      showBanner('🏆 ECLIPSE CORE 격파! 미션 완료!', 'evo');
      if (state.isCoop && state.isHost) {
        handleHostNetEvent({ t: 'boss_def', stage: bStage, name: boss.name, isFinal: 1 });
      }
      return;
    }

    updateBestRecord(state);
    showBanner(`🏆 ${boss.name} 격파! 떨어진 유물 상자를 주우세요!`, 'evo');
    if (state.isCoop && state.isHost) {
      handleHostNetEvent({ t: 'boss_def', stage: bStage, name: boss.name, isFinal: 0 });
    }
  }

  function buildCoopEndPayload() {
    const teamStats = state.players.map(pl => {
      const dmgEntries = Object.entries(pl.damageLog || {});
      const totalDmg = dmgEntries.reduce((acc, [, v]) => acc + (v || 0), 0);
      return {
        id: pl.id,
        tag: pl.tag,
        charId: pl.charId,
        skinId: pl.skinId || 'default',
        slotColor: pl.slotColor || CONFIG.COOP_PLAYER_COLORS[pl.id] || '#00f0ff',
        totalDmg: Math.round(totalDmg),
        kills: pl.kills || 0,
        revivesDone: pl.revivesDone || 0,
        disconnected: !!pl.disconnected
      };
    });
    const byP = {};
    for (const pl of state.players) {
      const topDmg = Object.entries(pl.damageLog || {})
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
      byP[pl.id] = {
        dmg: Object.fromEntries(topDmg),
        upg: { ...(pl.upgrades || {}) },
        evo: { ...(pl.evolutions || {}) },
        oc: { ...(pl.overclocks || {}) },
        rel: { ...(pl.relics || {}) },
        cur: { ...(pl.curses || {}) },
        mb: { ...(pl.maxBonuses || {}) },
        gs: pl.goldenSupplyCount || 0
      };
    }
    return { teamStats, byP };
  }

  function renderCoopMvpBoard(sectionEl, listEl) {
    if (!sectionEl || !listEl) return;
    if (!state || !state.isCoop) {
      sectionEl.classList.add('hidden');
      return;
    }
    const stats = Array.isArray(state.coopMvpData) && state.coopMvpData.length > 0
      ? state.coopMvpData
      : buildCoopEndPayload().teamStats;
    if (!stats.length) {
      sectionEl.classList.add('hidden');
      return;
    }
    sectionEl.classList.remove('hidden');
    const sorted = [...stats].sort((a, b) => (b.totalDmg - a.totalDmg) || (b.kills - a.kills));
    const totalTeamDmg = Math.max(1, sorted.reduce((acc, s) => acc + (s.totalDmg || 0), 0));
    const mvpId = sorted[0].id;

    listEl.innerHTML = sorted.map(s => {
      const ch = CHAR_MAP[s.charId] || CHAR_MAP.runner;
      const pct = Math.round(((s.totalDmg || 0) / totalTeamDmg) * 100);
      const isMvp = s.id === mvpId && (s.totalDmg || 0) > 0;
      const isMe = s.id === state.localPlayerId;
      return `
        <div class="coop-mvp-card ${isMvp ? 'is-mvp' : ''}" style="border-color:${isMvp ? 'var(--gold)' : s.slotColor}">
          <div class="coop-mvp-head">
            <span class="coop-mvp-who">
              <strong style="color:${s.slotColor}">${s.tag}${isMe ? ' (나)' : ''}</strong>
              ${renderSkinThumbHtml(s.skinId || 'default', true)}
              <span>${ch.icon} ${ch.name}</span>
            </span>
            ${isMvp ? '<span class="coop-mvp-badge">👑 MVP</span>' : (s.disconnected ? '<span class="coop-ready-pill">이탈</span>' : '')}
          </div>
          <div class="coop-mvp-stats">
            <span>⚔️ 딜량 <strong>${(s.totalDmg || 0).toLocaleString()}</strong> (${pct}%)</span>
            <span>💀 <strong>${(s.kills || 0).toLocaleString()}</strong> · 💚 부활 <strong>${s.revivesDone || 0}</strong></span>
          </div>
          <div class="coop-mvp-bar-bg">
            <div class="coop-mvp-bar-fill" style="width:${Math.max(4, pct)}%;background:${isMvp ? 'linear-gradient(90deg,#ffd166,#fb923c)' : s.slotColor}"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  function openVictoryModal(isHiddenEnding = false) {
    if (!state || state.mode === 'victory') return;
    closePauseIfOpen();
    clearActiveInputs();
    state.mode = 'victory';
    state.victoryPendingTimer = 0;
    state.hiddenEndingPendingTimer = 0;
    if (state.isCoop && Net && Net.endMatch) Net.endMatch();
    ui.feverFrame.classList.add('hidden');
    Sound.play('evolution');
    const rec = updateBestRecord(state);

    if (state.isCoop && state.isHost) {
      const endData = buildCoopEndPayload();
      state.coopMvpData = endData.teamStats;
      handleHostNetEvent({
        t: 'end_vic',
        stage: state.stage,
        elapsed: state.elapsed,
        kills: state.kills,
        bosses: state.bossesDefeated,
        isHiddenEnding: isHiddenEnding ? 1 : 0,
        teamStats: endData.teamStats,
        byP: endData.byP
      });
    }

    const localP = getLocalPlayer(state);
    const charId = (localP && localP.charId) || state.charId;
    const charDef = CHAR_MAP[charId];
    const newlyUnlockedHard = !saveData.hardUnlocked;
    saveData.hardUnlocked = true;
    if (!saveData.clearedChars[charId]) saveData.clearedChars[charId] = {};
    saveData.clearedChars[charId][state.diffId] = true;
    if (isHiddenEnding) {
      saveData.clearedChars[charId].hidden80 = true;
    }
    persistSave();

    const vicModal = ui.victoryOverlay && ui.victoryOverlay.querySelector('.victory-modal');
    if (vicModal) vicModal.classList.toggle('true-ending', !!isHiddenEnding);

    if (isHiddenEnding) {
      if (ui.victoryKicker) ui.victoryKicker.textContent = '👑 TRUE ENDING // 80 STAGE HIDDEN CLEAR 👑';
      if (ui.victoryTitle) ui.victoryTitle.textContent = 'OMEGA ZERO DESTROYED!';
      ui.victorySub.textContent = `${charDef.icon} ${charDef.name} (${DIFFICULTIES[state.diffId].name})로 무한모드 80스테이지 히든 최종 보스를 완전 격파했습니다!`;
      ui.victoryUnlockNote.textContent = '👑 네온 코어의 진정한 지배자! 히든 최종 보스 클리어 보너스 +50,000점!';
      ui.victoryUnlockNote.classList.remove('hidden');
      if (ui.btnEndless) {
        ui.btnEndless.textContent = '♾ 81+ 무한 모드 계속하기';
        ui.btnEndless.classList.toggle('hidden', !!state.isCoop);
      }
    } else {
      if (ui.victoryKicker) ui.victoryKicker.textContent = '★ MISSION COMPLETE // 60 STAGE CLEAR ★';
      if (ui.victoryTitle) ui.victoryTitle.textContent = 'ECLIPSE CORE DESTROYED!';
      ui.victorySub.textContent = `${charDef.icon} ${charDef.name} (${DIFFICULTIES[state.diffId].name})로 60스테이지를 돌파했습니다!`;
      if (newlyUnlockedHard) {
        ui.victoryUnlockNote.textContent = '🔥 하드 모드(HARD MODE) 해금 완료!';
        ui.victoryUnlockNote.classList.remove('hidden');
      } else {
        ui.victoryUnlockNote.classList.add('hidden');
      }
      if (ui.btnEndless) {
        ui.btnEndless.textContent = '♾ 무한 모드 계속하기 (80F 히든 보스 도전)';
        ui.btnEndless.classList.toggle('hidden', !!state.isCoop);
      }
    }

    const bestSc = (saveData.bestRecord && saveData.bestRecord.score) || rec.score;
    if (ui.victoryScoreBox) {
      ui.victoryScoreBox.innerHTML = rec.isNewBest
        ? `🏆 최종 점수: <strong>${rec.score.toLocaleString()}</strong> <span class="new-best-pill">✨ NEW BEST!</span>`
        : `🏆 최종 점수: <strong>${rec.score.toLocaleString()}</strong> (최고 ${bestSc.toLocaleString()})`;
    }
    Combat.bindPlayerContext(state, localP);
    renderBuildSummary(ui.victoryStats, ui.victoryBuild, ui.victoryDetailBox);
    renderCoopMvpBoard(ui.victoryCoopMvp, ui.victoryCoopMvpList);
    renderDamageMeter(ui.victoryDamageMeter);
    ui.victoryOverlay.classList.remove('hidden');
  }

  function continueEndlessMode() {
    if (!state) return;
    state.endless = true;
    state.victoryPendingTimer = 0;
    state.hiddenEndingPendingTimer = 0;
    state.spawnTimer = 0.35;
    state.mode = 'playing';
    ui.victoryOverlay.classList.add('hidden');
    Sound.setBgmMode('normal');
    showBanner(
      state.hiddenBossDefeated
        ? '♾ 81+ 초월 무한 모드 진입! 최고 기록에 도전하세요!'
        : '♾ 무한 모드 진입! 80스테이지 히든 최종 보스에 도전하세요!',
      'wave'
    );
    updateHud();
  }

  function handlePlayerDeath() {
    if (!state || state.mode === 'gameover') return;
    state.mode = 'gameover';
    if (state.isCoop && Net && Net.endMatch) Net.endMatch();
    ui.feverFrame.classList.add('hidden');
    Sound.stopBgm();
    Sound.play('gameover');
    const rec = updateBestRecord(state);

    if (state.isCoop && state.isHost) {
      const endData = buildCoopEndPayload();
      state.coopMvpData = endData.teamStats;
      handleHostNetEvent({
        t: 'end_over',
        stage: state.stage,
        elapsed: state.elapsed,
        kills: state.kills,
        bosses: state.bossesDefeated,
        teamStats: endData.teamStats,
        byP: endData.byP
      });
    }

    if (ui.btnRestartOver) ui.btnRestartOver.classList.toggle('hidden', !!state.isCoop);
    const bestSc = (saveData.bestRecord && saveData.bestRecord.score) || rec.score;
    if (ui.gameoverScoreBox) {
      ui.gameoverScoreBox.innerHTML = rec.isNewBest
        ? `🏆 최종 점수: <strong>${rec.score.toLocaleString()}</strong> <span class="new-best-pill">✨ NEW BEST!</span>`
        : `🏆 최종 점수: <strong>${rec.score.toLocaleString()}</strong> (최고 ${bestSc.toLocaleString()})`;
    }
    Combat.bindPlayerContext(state, getLocalPlayer(state));
    renderBuildSummary(ui.gameoverStats, ui.gameoverBuild, ui.gameoverDetailBox);
    renderCoopMvpBoard(ui.gameoverCoopMvp, ui.gameoverCoopMvpList);
    renderDamageMeter(ui.gameoverDamageMeter);
    ui.gameoverOverlay.classList.remove('hidden');
  }

  // =========================================================
  // 모바일 기준 모듈 탭 상세 보기
  // =========================================================
  function renderModuleDetail(detailEl, item) {
    if (!detailEl) return;
    if (!item) {
      detailEl.classList.add('hidden');
      detailEl.innerHTML = '';
      return;
    }

    detailEl.classList.remove('hidden');
    detailEl.innerHTML = `
      <div class="detail-head">
        <span class="detail-title">${item.icon} ${item.title}</span>
        <span class="detail-tag">${item.tag}</span>
      </div>
      <div class="detail-desc">${item.desc}</div>
      ${item.hint ? `<div class="detail-hint">${item.hint}</div>` : ''}
      ${item.penalty ? `<div class="detail-penalty">⚠ 패널티: ${item.penalty}</div>` : ''}
    `;
  }

  function renderBuildSummary(statsEl, buildEl, detailEl, slotInfoEl = null) {
    const st = state;
    const s = st.stats;
    const avgDps = Math.round(Combat.getAverageDps(st));
    statsEl.innerHTML = `
      <div class="stat-box"><div class="stat-label">스테이지 / 바이옴</div><div class="stat-value">ST.${st.stage} ${st.biome.icon}</div></div>
      <div class="stat-box"><div class="stat-label">생존 시간</div><div class="stat-value">${formatTime(st.elapsed)}</div></div>
      <div class="stat-box"><div class="stat-label">총 처치</div><div class="stat-value">${st.kills.toLocaleString()}</div></div>
      <div class="stat-box"><div class="stat-label">레벨</div><div class="stat-value">LV. ${st.level}</div></div>
      <div class="stat-box"><div class="stat-label">평균 DPS</div><div class="stat-value">${avgDps.toLocaleString()}</div></div>
      <div class="stat-box"><div class="stat-label">공격 / 치명 / 방어</div><div class="stat-value">${Math.round(s.dmgMult * 100)}% / ${Math.round(s.critChance * 100)}% / ${Math.round((s.armorDr || 0) * 100)}%</div></div>
    `;

    if (slotInfoEl) {
      const { weapons, passives } = getSlotCounts();
      slotInfoEl.innerHTML = `<span class="slot-weapon">⚔️ 무기 ${weapons}/${s.weaponSlots}</span><span class="slot-sep">·</span><span class="slot-passive">🧩 패시브 ${passives}/${s.passiveSlots}</span>`;
    }

    if (statsEl === ui.pauseStats && ui.pauseTagSetsWrap && ui.pauseTagSets) {
      const ts = s.tagSets || (Combat.calcWeaponTagSets ? Combat.calcWeaponTagSets(st.upgrades) : null);
      const chips = [];
      if (ts) {
        for (const r of (ts.activeRoles || [])) {
          chips.push({
            name: `${r.icon} ${r.name} ${r.count}세트`,
            desc: r.tier.label,
            high: r.count >= 4
          });
        }
        for (const el of (ts.activeElements || [])) {
          chips.push({
            name: `${el.icon} ${el.name} ${el.count}세트`,
            desc: el.tier.label,
            high: el.count >= 3
          });
        }
        if (ts.activeFusion) {
          chips.push({
            name: `${ts.activeFusion.icon} ${ts.activeFusion.name} ${ts.activeFusion.count}종`,
            desc: ts.activeFusion.tier.label,
            high: ts.activeFusion.count >= 3
          });
        }
      }
      if (chips.length > 0) {
        ui.pauseTagSetsWrap.classList.remove('hidden');
        ui.pauseTagSets.innerHTML = chips.map(c =>
          `<div class="tag-set-chip${c.high ? ' tier-high' : ''}"><span class="tag-set-chip-name">${c.name}</span><span class="tag-set-chip-desc">${c.desc}</span></div>`
        ).join('');
      } else {
        ui.pauseTagSetsWrap.classList.add('hidden');
        ui.pauseTagSets.innerHTML = '';
      }
    }

    const items = [];

    for (const sk of st.activeSkills) {
      const def = SKILL_MAP[sk.id];
      if (!def) continue;
      items.push({
        key: `skill_${def.id}`,
        css: 'skill',
        label: `${def.icon} ${def.name}`,
        icon: def.icon,
        title: def.name,
        tag: `장착 스킬 · ${sk.maxCd.toFixed(1)}s`,
        desc: `${def.elementLabel} — ${def.desc}`
      });
    }

    for (const evoId of Object.keys(st.evolutions)) {
      const e = EVO_MAP[evoId];
      if (!e) continue;
      const w = UPGRADE_MAP[e.weapon];
      const oc = (st.overclocks && st.overclocks[e.weapon]) || null;
      const ocTag = formatOverclockBadge(oc);
      items.push({
        key: `evo_${e.id}`,
        css: 'evo',
        label: `★ ${e.icon} ${e.name}${ocTag ? ` [${ocTag}]` : ''}`,
        icon: e.icon,
        title: `${e.name}${ocTag ? ` (${ocTag})` : ''}`,
        tag: ocTag ? `★ 진화 · ${ocTag}` : '★ 무기 진화',
        desc: e.desc,
        hint: `기반 무기: ${w ? `${w.icon} ${w.name}` : e.weapon}${ocTag ? ` · 오버클럭: ${ocTag}` : ''}`
      });
    }

    for (const [rid, cnt] of Object.entries(st.relics)) {
      const r = RELIC_MAP[rid];
      if (!r || cnt <= 0) continue;
      let extraHint = '';
      if (rid === 'relic_resonance' && s.resonanceCount > 0 && s.resonanceTags && s.resonanceTags.length > 0) {
        const tagLabels = s.resonanceTags.map(t => (TAG_META[t] ? TAG_META[t].label : t)).join(' / ');
        extraHint = `현재 공명: ${tagLabels} x${s.resonanceCount} (+${Math.round(s.resonanceBonus * 100)}%)`;
      }
      items.push({
        key: `relic_${r.id}`,
        css: 'relic',
        label: `👑 ${r.icon} ${r.name}${cnt > 1 ? ` x${cnt}` : ''}`,
        icon: r.icon,
        title: `${r.name}${cnt > 1 ? ` (x${cnt})` : ''}`,
        tag: '특수 유물',
        desc: r.desc,
        hint: extraHint
      });
    }

    if ((st.goldenSupplyCount || 0) > 0) {
      items.push({
        key: 'relic_golden_supply',
        css: 'evo',
        label: `👑 황금 보급 x${st.goldenSupplyCount}`,
        icon: '👑',
        title: `황금 보급 (x${st.goldenSupplyCount})`,
        tag: '유물 상한 보상',
        desc: `모든 무기 공격력 영구 +${st.goldenSupplyCount * 8}%`
      });
    }

    const mb = st.maxBonuses || {};
    const mbList = [
      { id: 'max_firepower', icon: '⚡', name: '화력 과충전', val: Math.round((mb.dmgMult || 0) * 100), unit: '%', desc: `모든 무기 공격력 영구 +${Math.round((mb.dmgMult || 0) * 100)}%` },
      { id: 'max_resonance', icon: '🔥', name: '원소 공명', val: Math.round((mb.reactionDmg || 0) * 100), unit: '%', desc: `원소 반응 피해 영구 +${Math.round((mb.reactionDmg || 0) * 100)}%` },
      { id: 'max_nanorepair', icon: '💚', name: '나노 수복', val: Math.round(mb.maxHpAdd || 0), unit: ' HP', desc: `최대 체력 영구 +${Math.round(mb.maxHpAdd || 0)}` },
      { id: 'max_overdrive', icon: '💨', name: '기동 가속', val: Math.round((mb.moveSpeedMult || 0) * 1000) / 10, unit: '%', desc: `이동 속도 영구 +${Math.round((mb.moveSpeedMult || 0) * 1000) / 10}%` }
    ];
    for (const mbi of mbList) {
      if (mbi.val <= 0) continue;
      items.push({
        key: `mb_${mbi.id}`,
        css: 'evo',
        label: `${mbi.icon} ${mbi.name} +${mbi.val}${mbi.unit}`,
        icon: mbi.icon,
        title: mbi.name,
        tag: '만렙 영구 보너스',
        desc: mbi.desc
      });
    }

    const ownedUpgrades = Object.entries(st.upgrades)
      .map(([uid, lv]) => ({ u: UPGRADE_MAP[uid], lv }))
      .filter(({ u, lv }) => u && lv > 0)
      .sort((a, b) => (a.u.slotType === 'weapon' ? 0 : 1) - (b.u.slotType === 'weapon' ? 0 : 1));

    for (const { u, lv } of ownedUpgrades) {
      const cat = CATEGORY_META[u.category];
      const ownerCh = u.owner && CHAR_MAP[u.owner] ? CHAR_MAP[u.owner] : null;
      const exclBadge = ownerCh ? ` · ★ ${ownerCh.shortName || ownerCh.name} 전용` : '';
      items.push({
        key: `upg_${u.id}`,
        css: u.slotType === 'weapon' ? 'weapon' : 'passive',
        label: `${u.icon} ${u.name} Lv.${lv}${ownerCh ? ' [전용]' : ''}`,
        icon: u.icon,
        title: `${u.name} (Lv.${lv}/${u.maxLv})`,
        tag: `${cat ? cat.label : '모듈'}${exclBadge}`,
        desc: u.desc,
        hint: getEvolutionHint(u.id, saveData.discoveredEvos, st.upgrades, s.evoPassiveDiscount || 0, st.evolutions)
      });
    }

    for (const cid of Object.keys(st.curses)) {
      const c = CURSE_MAP[cid];
      if (!c) continue;
      let curseHint = '';
      if (cid === 'curse_last_stand') {
        const active = st.player.hp <= st.player.maxHp * 0.5;
        curseHint = active ? '🔥 현재 발동 중! (모든 피해 +45% · 흡혈 +6%)' : '현재 대기 중 (HP 50% 이하 시 발동)';
      }
      items.push({
        key: `curse_${c.id}`,
        css: 'curse',
        label: `☠ ${c.icon} ${c.name}`,
        icon: c.icon,
        title: c.name,
        tag: '저주 계약',
        desc: c.desc,
        hint: curseHint,
        penalty: c.penalty
      });
    }

    buildEl.innerHTML = '';
    renderModuleDetail(detailEl, null);

    if (!items.length) {
      buildEl.innerHTML = '<span style="color:#8fa3c7;font-size:12px;">장착된 모듈이 없습니다.</span>';
      return;
    }

    let selectedKey = null;
    items.forEach(item => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `build-chip ${item.css}`;
      chip.textContent = item.label;
      chip.addEventListener('click', () => {
        buildEl.querySelectorAll('.build-chip').forEach(c => c.classList.remove('selected'));
        if (selectedKey === item.key) {
          selectedKey = null;
          renderModuleDetail(detailEl, null);
        } else {
          selectedKey = item.key;
          chip.classList.add('selected');
          renderModuleDetail(detailEl, item);
        }
      });
      buildEl.appendChild(chip);
    });
  }

  function renderDamageMeter(container) {
    const localP = getLocalPlayer(state);
    const logObj = (state.isCoop && localP && localP.damageLog && Object.keys(localP.damageLog).length > 0)
      ? localP.damageLog
      : state.damageLog;
    const entries = Object.entries(logObj || {})
      .filter(([, dmg]) => dmg > 0)
      .sort((a, b) => b[1] - a[1]);

    if (!entries.length) {
      container.innerHTML = '<span style="color:#8fa3c7;font-size:12px;">기록된 피해 데이터가 없습니다.</span>';
      return;
    }

    const total = entries.reduce((acc, [, v]) => acc + v, 0);
    const maxVal = entries[0][1];

    container.innerHTML = entries.slice(0, 10).map(([srcId, val], idx) => {
      const pct = ((val / total) * 100).toFixed(1);
      const barW = Math.max(4, Math.round((val / maxVal) * 100));
      const rankCls = idx < 3 ? `rank-${idx + 1}` : '';
      const barCls = EVO_MAP[srcId]
        ? 'dmg-evo'
        : (srcId.startsWith('react_') || (window.GAME_DATA.REACTION_MAP && window.GAME_DATA.REACTION_MAP[srcId])
          ? 'dmg-react'
          : (srcId.startsWith('status_') || srcId === 'burn' || srcId === 'poison' || srcId === 'shock' ? 'dmg-status' : ''));
      return `
        <div class="dmg-row">
          <div class="dmg-row-head">
            <span class="dmg-row-label"><span class="dmg-rank ${rankCls}">#${idx + 1}</span><span>${getDamageSourceLabel(srcId)}</span></span>
            <span class="dmg-row-val">${val.toLocaleString()} (${pct}%)</span>
          </div>
          <div class="dmg-bar-bg">
            <div class="dmg-bar-fill ${barCls}" style="width:${barW}%"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  // =========================================================
  // 레벨업 · 진화 · 저주 · 유물 선택 모달
  // =========================================================
  function getSlotCounts() {
    let weapons = 0;
    let passives = 0;
    for (const [id, lv] of Object.entries(state.upgrades)) {
      if (lv <= 0) continue;
      const u = UPGRADE_MAP[id];
      if (!u) continue;
      if (u.slotType === 'weapon') weapons++;
      else passives++;
    }
    return { weapons, passives };
  }

  function getWeaponEvoReqLv(weaponId, st = state) {
    const branches = getWeaponEvoBranches(weaponId);
    if (!branches || !branches.length) return 99;
    const disc = (st && st.stats && st.stats.evoPassiveDiscount) || 0;
    return Math.max(1, (branches[0].weaponReq || 5) - disc);
  }

  function isWeaponEvolvedForState(weaponId, st = state) {
    if (!st || !st.evolutions) return false;
    return hasWeaponEvolved(st.evolutions, weaponId);
  }

  function getReadyEvoWeaponsForCatalyst(st = state) {
    if (!st || !st.upgrades) return [];
    const list = [];
    for (const [wid, lv] of Object.entries(st.upgrades)) {
      if (lv <= 0) continue;
      const u = UPGRADE_MAP[wid];
      if (!u || u.slotType !== 'weapon') continue;
      const branches = getWeaponEvoBranches(wid);
      if (!branches || !branches.length) continue;
      if (isWeaponEvolvedForState(wid, st)) continue;
      if (lv >= getWeaponEvoReqLv(wid, st)) {
        list.push(wid);
      }
    }
    return list;
  }

  function isUpgradeMaxedForState(u, st = state) {
    if (!u || !st) return true;
    const curLv = (st.upgrades && st.upgrades[u.id]) || 0;
    if (curLv >= u.maxLv) return true;
    if (u.slotType === 'weapon') {
      if (isWeaponEvolvedForState(u.id, st)) return true;
    }
    return false;
  }

  // v7.0 전용(무기 23 + 패시브 6)/공용(무기 13 + 패시브 26) 풀 단일 필터 함수
  function isUpgradeAvailableInPool(u, st = state) {
    if (!u) return false;
    if (FREE_WEAPON_POOL_MODE && u.slotType === 'weapon') return true;
    if (!u.owner) return true;
    const curCharId = st && ((st.player && st.player.charId) || st.charId);
    return u.owner === curCharId;
  }

  function isFullBuildMaxed() {
    const { weapons, passives } = getSlotCounts();
    const wFull = weapons >= state.stats.weaponSlots;
    const pFull = passives >= state.stats.passiveSlots;
    const banished = state.banishedIds || {};
    const hasUpgradeable = UPGRADES.some(u => {
      if (banished[u.id]) return false;
      if (!isUpgradeAvailableInPool(u)) return false;
      const curLv = state.upgrades[u.id] || 0;
      if (isUpgradeMaxedForState(u, state)) return false;
      if (curLv === 0) {
        if (u.slotType === 'weapon' && wFull) return false;
        if (u.slotType === 'passive' && pFull) return false;
      }
      return true;
    });
    return !hasUpgradeable;
  }

  function applyMaxLevelBonus(bonusDef) {
    if (!state.maxBonuses) {
      state.maxBonuses = { dmgMult: 0, critDmg: 0, reactionDmg: 0, maxHpAdd: 0, moveSpeedMult: 0, cdrAdd: 0, luckAdd: 0 };
    }
    const mb = state.maxBonuses;
    const caps = CONFIG.MAX_BONUS_CAPS || {
      dmgMult: 0.40, critDmg: 0.40, reactionDmg: 0.60,
      maxHpAdd: 10, moveSpeedMult: 0.35, cdrAdd: 0.10, luckAdd: 0.30
    };
    state.maxBonusCount = (state.maxBonusCount || 0) + 1;

    if (bonusDef.id === 'max_firepower') {
      const wasCapped = (mb.dmgMult || 0) >= caps.dmgMult - 1e-6;
      mb.dmgMult = Math.min(caps.dmgMult, (mb.dmgMult || 0) + 0.04);
      Combat.recomputeStats(state);
      if (wasCapped) {
        const heal = Math.round(state.player.maxHp * 0.15);
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
      }
    } else if (bonusDef.id === 'max_resonance') {
      mb.reactionDmg = Math.min(caps.reactionDmg, (mb.reactionDmg || 0) + 0.06);
      Combat.recomputeStats(state);
      Combat.addFever(state, 15, true);
    } else if (bonusDef.id === 'max_nanorepair') {
      mb.maxHpAdd = Math.min(caps.maxHpAdd, (mb.maxHpAdd || 0) + 1);
      Combat.recomputeStats(state);
      const heal = Math.round(state.player.maxHp * 0.25);
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
    } else if (bonusDef.id === 'max_overdrive') {
      const wasCapped = (mb.moveSpeedMult || 0) >= caps.moveSpeedMult - 1e-6;
      mb.moveSpeedMult = Math.min(caps.moveSpeedMult, (mb.moveSpeedMult || 0) + 0.035);
      Combat.recomputeStats(state);
      if (wasCapped) {
        Combat.addFever(state, 15, true);
      }
    }

    Sound.play('pickup');
    Combat.addEffect(state, {
      type: 'shockwave',
      x: state.player.x, y: state.player.y,
      r: 14, maxR: 135,
      color: '#ffd166', life: 0.34, maxLife: 0.34
    });
    Combat.addFloatText(
      state,
      state.player.x,
      state.player.y - 26,
      `${bonusDef.icon} ${bonusDef.name}!`,
      '#ffd166',
      14,
      true
    );
  }

  function processPendingLevelUps() {
    if (state && !state.isCoop && state.pendingEvoQueue && state.pendingEvoQueue.length > 0) {
      openNextEvoChoiceModal();
      return;
    }
    if (state.pendingLevelUps > 0) {
      if (state.isCoop) openCoopLevelUpModal();
      else openLevelUpModal();
    } else {
      state.mode = 'playing';
    }
  }

  function renderEvoChoiceModal(weaponId, queueRemaining = 1, isCoopInline = false) {
    if (!ui.evoChoiceOverlay || !ui.evoChoiceContainer) return;
    const wDef = UPGRADE_MAP[weaponId];
    const branches = getWeaponEvoBranches(weaponId);
    currentEvoWeaponId = weaponId;
    currentEvoBranches = branches;

    if (ui.evoChoiceTitle) {
      ui.evoChoiceTitle.textContent = wDef
        ? `${wDef.icon} ${wDef.name} 진화 루트 선택`
        : '무기 진화 루트 선택';
    }
    if (ui.evoChoiceCompare) {
      const cmp = (branches[0] && branches[0].compare) || '루트 A vs 루트 B';
      ui.evoChoiceCompare.textContent = `⚔️ ${cmp}`;
    }
    if (ui.evoChoiceQueueInfo) {
      if (queueRemaining > 1) {
        ui.evoChoiceQueueInfo.textContent = `✨ 연속 진화 대기: ${queueRemaining}개 남음`;
        ui.evoChoiceQueueInfo.classList.remove('hidden');
      } else {
        ui.evoChoiceQueueInfo.classList.add('hidden');
      }
    }
    if (ui.coopEvoStatus) {
      if (isCoopInline && state && state.isCoop) {
        if (state.isHost && state.coopPick) {
          const actCnt = Combat.getActivePlayers(state).length;
          const doneCnt = Combat.getActivePlayers(state).filter(pl => state.coopPick.doneIds[pl.id]).length;
          updateCoopPickStatusBanner(ui.coopEvoStatus, doneCnt, actCnt, Math.ceil(state.coopPick.timer), false);
        } else {
          ui.coopEvoStatus.classList.remove('hidden');
        }
      } else {
        ui.coopEvoStatus.classList.add('hidden');
      }
    }

    ui.evoChoiceContainer.innerHTML = '';
    branches.forEach((evo, idx) => {
      const isB = evo.branch === 'B' || idx === 1;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `evo-branch-card ${isB ? 'branch-b' : 'branch-a'}`;
      btn.innerHTML = `
        <div class="evo-branch-top">
          <span class="evo-route-pill">ROUTE ${evo.branch || (isB ? 'B' : 'A')}</span>
          <span class="evo-role-pill">${evo.roleTag || '특화'}</span>
        </div>
        <div class="evo-branch-head">
          <span class="evo-branch-icon">${evo.icon}</span>
          <span class="evo-branch-name">${evo.name}</span>
        </div>
        <div class="evo-branch-summary">${formatCardDescHtml(evo.summary || evo.desc)}</div>
        <div class="evo-branch-desc">${formatCardDescHtml(evo.desc)}</div>
        <div class="evo-branch-cta">
          <span>★ 선택 즉시 진화 완료 (MAX)</span>
          <span class="kbd-hint">${idx + 1}</span>
        </div>
      `;
      btn.addEventListener('click', () => selectEvoBranch(idx));
      ui.evoChoiceContainer.appendChild(btn);
    });

    ui.evoChoiceOverlay.classList.remove('hidden');
  }

  function openNextEvoChoiceModal() {
    if (!state || !state.pendingEvoQueue || state.pendingEvoQueue.length === 0) {
      processPendingLevelUps();
      return;
    }
    // 이미 진화된 무기는 건너뜀
    while (state.pendingEvoQueue.length > 0 && isWeaponEvolvedForState(state.pendingEvoQueue[0], state)) {
      state.pendingEvoQueue.shift();
    }
    if (state.pendingEvoQueue.length === 0) {
      processPendingLevelUps();
      return;
    }
    closePauseIfOpen();
    clearActiveInputs();
    localModalLocked = false;
    state.mode = 'evo_choice';
    const wid = state.pendingEvoQueue[0];
    Sound.play('evolution');
    renderEvoChoiceModal(wid, state.pendingEvoQueue.length, false);
  }

  function selectEvoBranch(branchIdx) {
    if (!state || !currentEvoBranches || !currentEvoBranches.length) return;
    const chosen = currentEvoBranches[branchIdx] || currentEvoBranches[0];
    if (!chosen) return;

    // 1) 협동 모드 인라인 A/B 2택 처리
    if (coopEvoContext && (state.mode === 'coop_levelup' || state.mode === 'coop_relic')) {
      const ctx = coopEvoContext;
      const wid = ctx.queue.shift();
      ctx.picks[wid] = chosen.id;

      if (ctx.queue.length > 0) {
        Sound.play('pickup');
        renderEvoChoiceModal(ctx.queue[0], ctx.queue.length, true);
        return;
      }

      // 모든 협동 진화 2택 완료 -> 호스트에 전송
      coopEvoContext = null;
      currentEvoWeaponId = null;
      currentEvoBranches = [];
      if (ui.evoChoiceOverlay) ui.evoChoiceOverlay.classList.add('hidden');

      if (ctx.kind === 'levelup') {
        if (state.isHost) {
          handleHostCoopLevelUpAction(state.localPlayerId, 'pick', ctx.cardIdx, chosen.id);
        } else if (Net) {
          state.upgrades[wid] = getWeaponEvoReqLv(wid, state);
          state.evolutions[chosen.id] = true;
          saveData.discoveredEvos[chosen.id] = true;
          persistSave();
          Net.sendEvent({ t: 'lu_act', id: state.localPlayerId, act: 'pick', idx: ctx.cardIdx, evoId: chosen.id });
          disableLocalModalWaiting(ui.cardContainer);
        }
      } else if (ctx.kind === 'relic') {
        if (state.isHost) {
          handleHostCoopRelicPick(state.localPlayerId, ctx.relicIdx, ctx.picks);
        } else if (Net) {
          state.relics.relic_evo_catalyst = (state.relics.relic_evo_catalyst || 0) + 1;
          for (const [, evoId] of Object.entries(ctx.picks)) {
            state.evolutions[evoId] = true;
            saveData.discoveredEvos[evoId] = true;
          }
          persistSave();
          Net.sendEvent({ t: 'rel_pick', id: state.localPlayerId, idx: ctx.relicIdx, evoPicks: ctx.picks });
          disableLocalModalWaiting(ui.relicContainer);
        }
      }
      return;
    }

    // 2) 솔로 모드 A/B 2택 확정
    if (state.mode !== 'evo_choice') return;
    const wid = state.pendingEvoQueue && state.pendingEvoQueue.shift();
    if (wid) {
      const reqLv = getWeaponEvoReqLv(wid, state);
      state.upgrades[wid] = Math.max(state.upgrades[wid] || 0, reqLv);
    }
    state.evolutions[chosen.id] = true;
    saveData.discoveredEvos[chosen.id] = true;
    persistSave();

    currentEvoWeaponId = null;
    currentEvoBranches = [];
    if (ui.evoChoiceOverlay) ui.evoChoiceOverlay.classList.add('hidden');

    Sound.play('evolution');
    Combat.recomputeStats(state);
    triggerEvoCutin(chosen, true);
    updateHud();
  }

  function buildCardChoices() {
    const choices = [];
    const baseSlots = 4;
    const { weapons, passives } = getSlotCounts();
    const wFull = weapons >= state.stats.weaponSlots;
    const pFull = passives >= state.stats.passiveSlots;

    const banished = state.banishedIds || {};
    const pool = UPGRADES.filter(u => {
      if (banished[u.id]) return false;
      if (!isUpgradeAvailableInPool(u, state)) return false;
      if (isUpgradeMaxedForState(u, state)) return false;
      const curLv = state.upgrades[u.id] || 0;
      if (curLv === 0) {
        if (u.slotType === 'weapon' && wFull) return false;
        if (u.slotType === 'passive' && pFull) return false;
      }
      return true;
    });

    // v7.0 가중 랜덤 추첨: 현재 파일럿 전용 무기·패시브 등장 가중치 2.0배 + 보유/진화 직전 보정
    const curCharId = (state.player && state.player.charId) || state.charId;
    const weighted = pool.map(u => {
      let w = 1.0;
      const curLv = state.upgrades[u.id] || 0;
      if (u.owner && u.owner === curCharId) w *= 2.0;
      if (u.slotType === 'weapon') {
        const branches = getWeaponEvoBranches(u.id);
        if (branches.length > 0 && !isWeaponEvolvedForState(u.id, state) && curLv + 1 >= getWeaponEvoReqLv(u.id, state)) {
          w *= 1.75;
        }
      }
      if (curLv > 0) w *= 1.25;
      return { u, w };
    });

    const remain = weighted.slice();
    while (choices.length < baseSlots && remain.length > 0) {
      let totalW = 0;
      for (let i = 0; i < remain.length; i++) totalW += remain[i].w;
      let r = Math.random() * totalW;
      let pickIdx = remain.length - 1;
      for (let i = 0; i < remain.length; i++) {
        r -= remain[i].w;
        if (r <= 0) { pickIdx = i; break; }
      }
      choices.push({ kind: 'upgrade', data: remain[pickIdx].u });
      remain.splice(pickIdx, 1);
    }

    // 만렙 도달 시 MAX_LEVEL_BONUSES 4종 중 랜덤 선택지 출력 (경험치 증폭기 보너스 반영)
    if (choices.length === 0) {
      const bonusPool = [...MAX_LEVEL_BONUSES];
      for (let i = bonusPool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bonusPool[i], bonusPool[j]] = [bonusPool[j], bonusPool[i]];
      }
      for (const b of bonusPool.slice(0, Math.min(bonusPool.length, baseSlots))) {
        choices.push({ kind: 'max_bonus', data: b });
      }
    }

    const availCurses = CURSES.filter(c => !state.curses[c.id] && !banished[c.id]);
    if (state.level >= 2 && availCurses.length > 0 && Math.random() < CONFIG.CURSE_APPEAR_CHANCE) {
      const pick = availCurses[Math.floor(Math.random() * availCurses.length)];
      choices.push({ kind: 'curse', data: pick });
    }

    return choices;
  }

  function renderTagPillsHtml(tags, ownerCharId = null) {
    const pills = [];
    if (tags && tags.length) {
      for (const t of tags) {
        const tm = TAG_META[t];
        if (tm) pills.push(`<span class="tag-pill ${tm.css}">${tm.label}</span>`);
      }
    }
    if (ownerCharId && CHAR_MAP[ownerCharId]) {
      const ch = CHAR_MAP[ownerCharId];
      pills.push(`<span class="tag-pill tag-owner-exclusive" style="--rec-col:${ch.color}">★ ${ch.icon} ${ch.shortName || ch.name} 전용</span>`);
    }
    if (!pills.length) return '';
    return `<div class="card-tags">${pills.join('')}</div>`;
  }

  function formatCardDescHtml(text) {
    if (!text) return '';
    return String(text).replace(/([+-]\d+(?:\.\d+)?%?(?:초|발|기|개)?|\d+(?:\.\d+)?배|\d+→\d+)/g, '<span class="stat-num">$1</span>');
  }

  function renderLevelPipsHtml(curLv, maxLv) {
    if (!maxLv || maxLv <= 1) return '';
    let html = '<span class="lvl-pips" aria-hidden="true">';
    for (let i = 1; i <= maxLv; i++) {
      const cls = i <= curLv ? 'filled' : (i === curLv + 1 ? 'next' : '');
      html += `<span class="lvl-pip ${cls}"></span>`;
    }
    html += '</span>';
    return html;
  }

  function renderLevelUpCards() {
    const { weapons, passives } = getSlotCounts();
    ui.levelupSlotInfo.innerHTML = `<span class="slot-weapon">⚔️ 무기 ${weapons}/${state.stats.weaponSlots}</span><span class="slot-sep">·</span><span class="slot-passive">🧩 패시브 ${passives}/${state.stats.passiveSlots}</span>`;
    ui.rerollCountText.textContent = state.rerolls;
    ui.btnReroll.disabled = localModalLocked || state.rerolls <= 0;

    const hasBanishable = currentCards.some(c => c.kind === 'upgrade' || c.kind === 'curse');
    if (state.banishMode && (state.banishes <= 0 || !hasBanishable)) {
      state.banishMode = false;
    }
    if (ui.banishCountText) ui.banishCountText.textContent = state.banishes;
    if (ui.btnBanish) {
      ui.btnBanish.disabled = localModalLocked || state.banishes <= 0 || !hasBanishable;
      ui.btnBanish.classList.toggle('active', !!state.banishMode);
    }
    const levelupFooter = ui.levelupOverlay && ui.levelupOverlay.querySelector('.levelup-footer');
    if (levelupFooter) levelupFooter.classList.remove('hidden');

    ui.cardContainer.classList.toggle('banish-mode', !!state.banishMode);
    const levelupModal = ui.levelupOverlay && ui.levelupOverlay.querySelector('.levelup-modal');
    if (levelupModal) levelupModal.classList.toggle('is-banish', !!state.banishMode);

    const hasEvoReadyCard = currentCards.some(c => {
      if (c.kind !== 'upgrade' || !c.data || c.data.slotType !== 'weapon') return false;
      const branches = getWeaponEvoBranches(c.data.id);
      if (!branches.length || isWeaponEvolvedForState(c.data.id, state)) return false;
      return ((state.upgrades[c.data.id] || 0) + 1) >= getWeaponEvoReqLv(c.data.id, state);
    });

    if (state.banishMode) {
      ui.levelupSub.textContent = '🚫 제외할 카드를 탭하세요! (이번 런에서 다시 등장하지 않습니다)';
    } else if (hasEvoReadyCard) {
      ui.levelupSub.textContent = '⚡ 진화 가능 무기가 있습니다! 선택 시 A/B 고유 2택 진화 창이 열립니다!';
    } else if (currentCards.some(c => c.kind === 'max_bonus')) {
      ui.levelupSub.textContent = '★ 만렙 달성! 영구 강화 보너스를 선택하세요';
    } else {
      ui.levelupSub.textContent = '장착할 모듈을 탭하세요';
    }

    ui.cardContainer.innerHTML = '';
    currentCards.forEach((item, idx) => {
      const btn = document.createElement('button');
      let meta, lvlText, pipsHtml = '', hintText = '', isEvoReady = false, tagsHtml = '';
      let cardIcon = item.data.icon;
      let cardTitle = item.data.name;
      let cardDesc = item.data.desc;
      let extraCardCss = '';
      const isBanishable = item.kind === 'upgrade' || item.kind === 'curse';

      if (item.kind === 'curse') {
        meta = CATEGORY_META.curse;
        lvlText = '슬롯 무제한';
        hintText = `⚠ ${item.data.penalty}`;
      } else if (item.kind === 'max_bonus') {
        meta = CATEGORY_META.max_bonus;
        const mb = state.maxBonuses || {};
        const caps = CONFIG.MAX_BONUS_CAPS || {};
        if (item.data.id === 'max_firepower') {
          const cur = Math.round((mb.dmgMult || 0) * 100);
          const cap = Math.round((caps.dmgMult || 0.40) * 100);
          lvlText = cur >= cap ? 'MAX CAP' : `+${cur}% / ${cap}%`;
        } else if (item.data.id === 'max_resonance') {
          const cur = Math.round((mb.reactionDmg || 0) * 100);
          const cap = Math.round((caps.reactionDmg || 0.60) * 100);
          lvlText = cur >= cap ? 'MAX CAP' : `+${cur}% / ${cap}%`;
        } else if (item.data.id === 'max_nanorepair') {
          const cur = Math.round(mb.maxHpAdd || 0);
          const cap = caps.maxHpAdd || 10;
          lvlText = cur >= cap ? 'MAX CAP' : `+${cur} / ${cap} HP`;
        } else if (item.data.id === 'max_overdrive') {
          const cur = Math.round((mb.moveSpeedMult || 0) * 1000) / 10;
          const cap = Math.round((caps.moveSpeedMult || 0.35) * 100);
          lvlText = cur >= cap ? 'MAX CAP' : `+${cur}% / ${cap}%`;
        } else {
          lvlText = 'MAX BONUS';
        }
      } else {
        meta = CATEGORY_META[item.data.category] || CATEGORY_META.attack;
        const cur = state.upgrades[item.data.id] || 0;
        const isWeapon = item.data.slotType === 'weapon';
        const branches = isWeapon ? getWeaponEvoBranches(item.data.id) : [];
        const reqLv = isWeapon ? getWeaponEvoReqLv(item.data.id, state) : item.data.maxLv;
        isEvoReady = !!(isWeapon && branches.length > 0 && !isWeaponEvolvedForState(item.data.id, state) && (cur + 1 >= reqLv));
        if (isEvoReady) {
          meta = CATEGORY_META.evolution;
          extraCardCss = ' card-evo-ready';
          lvlText = '⚡ 진화 가능';
          pipsHtml = renderLevelPipsHtml(cur, reqLv);
          const names = branches.map(e => (saveData.discoveredEvos[e.id] ? `${e.icon} ${e.name}` : '???')).join(' vs ');
          hintText = `⚡ 선택 시 A/B 2택 진화 (${names})`;
        } else {
          lvlText = cur === 0 ? 'NEW' : `Lv.${cur} → ${cur + 1}`;
          pipsHtml = renderLevelPipsHtml(cur, isWeapon ? reqLv : item.data.maxLv);
        }
        const baseTags = isWeapon ? (item.data.tags || []).slice(0, 3) : [];
        tagsHtml = renderTagPillsHtml(baseTags, item.data.owner || null);
        if (isWeapon) {
          const progHtml = renderTagSetProgressHtml(item.data.id, state.upgrades);
          if (progHtml) tagsHtml += progHtml;
        }
      }

      btn.className = `upgrade-card ${meta.css}${extraCardCss}${isBanishable ? ' banishable' : ''}`;
      btn.innerHTML = `
        <div class="card-top">
          <span class="card-type">${meta.label}</span>
          <span class="card-top-right">
            <span class="card-lvl">${state.banishMode && isBanishable ? '🚫 클릭 시 제외' : lvlText}</span>
            ${state.banishMode && isBanishable ? '' : pipsHtml}
            <span class="kbd-hint card-kbd">${idx + 1}</span>
          </span>
        </div>
        <div class="card-head-inline">
          <span class="card-icon">${cardIcon}</span>
          <span class="card-title">${cardTitle}</span>
          ${tagsHtml}
        </div>
        <div class="card-desc">${formatCardDescHtml(cardDesc)}</div>
        ${hintText ? `<div class="card-hint${isEvoReady ? ' evo-ready' : ''}">${hintText}</div>` : ''}
      `;
      btn.addEventListener('click', () => (state.banishMode ? banishCard(idx) : selectCard(idx)));
      ui.cardContainer.appendChild(btn);
    });
  }

  function renderTagSetProgressHtml(weaponId, upgradesObj) {
    if (!Combat.calcWeaponTagSets || !TAG_SET_BONUSES) return '';
    const wDef = UPGRADE_MAP[weaponId];
    if (!wDef || wDef.slotType !== 'weapon') return '';
    if ((upgradesObj[weaponId] || 0) > 0) return ''; // 이미 보유한 무기의 레벨업은 세트 카운트가 변하지 않음
    const cur = Combat.calcWeaponTagSets(upgradesObj);
    const pills = [];

    const roleId = wDef.primaryRole || (wDef.tags && wDef.tags.find(t => TAG_SET_BONUSES.roles && TAG_SET_BONUSES.roles[t]));
    if (roleId && TAG_SET_BONUSES.roles && TAG_SET_BONUSES.roles[roleId]) {
      const rDef = TAG_SET_BONUSES.roles[roleId];
      const before = (cur.roleCounts && cur.roleCounts[roleId]) || 0;
      const after = before + 1;
      const hitTier = rDef.tiers.some(t => t.count === after);
      pills.push(`<span class="tag-set-prog${hitTier ? ' triggers-tier' : ''}">${rDef.icon} ${rDef.name} ${before}→${after}</span>`);
    }

    const elemKeys = ['fire', 'ice', 'volt', 'poison'];
    let addsNewElem = false;
    for (const ek of elemKeys) {
      if (wDef.tags && wDef.tags.includes(ek) && TAG_SET_BONUSES.elements && TAG_SET_BONUSES.elements[ek]) {
        const eDef = TAG_SET_BONUSES.elements[ek];
        const before = (cur.elemCounts && cur.elemCounts[ek]) || 0;
        const after = before + 1;
        if (before === 0) addsNewElem = true;
        const hitTier = eDef.tiers.some(t => t.count === after);
        pills.push(`<span class="tag-set-prog${hitTier ? ' triggers-tier' : ''}">${eDef.icon} ${eDef.name} ${before}→${after}</span>`);
      }
    }

    if (addsNewElem && TAG_SET_BONUSES.fusion) {
      const beforeF = cur.distinctElems || 0;
      const afterF = beforeF + 1;
      const hitTier = TAG_SET_BONUSES.fusion.tiers.some(t => t.count === afterF);
      pills.push(`<span class="tag-set-prog${hitTier ? ' triggers-tier' : ''}">⚗️ 융합 ${beforeF}→${afterF}</span>`);
    }

    return pills.length ? `<div class="tag-set-prog-row">${pills.join('')}</div>` : '';
  }

  function openLevelUpModal() {
    closePauseIfOpen();
    clearActiveInputs();
    localModalLocked = false;
    state.mode = 'levelup';
    state.banishMode = false;
    state.pendingLevelUps = Math.max(0, state.pendingLevelUps - 1);
    currentCards = buildCardChoices();

    Sound.play('levelup');
    ui.levelupTitle.textContent = `LEVEL UP! (LV.${state.level})`;
    if (ui.coopLevelupStatus) ui.coopLevelupStatus.classList.add('hidden');
    renderLevelUpCards();
    ui.levelupOverlay.classList.remove('hidden');
  }

  // =========================================================
  // 3인 협동 동시 레벨업 & 동시 유물 선택 (15초 타임아웃 자동선택)
  // =========================================================
  const MAX_BONUS_MAP = Object.fromEntries(MAX_LEVEL_BONUSES.map(b => [b.id, b]));

  function serializeCards(cards) {
    return (cards || []).map(item => ({ k: item.kind, id: item.data.id }));
  }

  function deserializeCards(rawList) {
    const out = [];
    for (const r of (rawList || [])) {
      let data = null;
      if (r.k === 'curse') data = CURSE_MAP[r.id];
      else if (r.k === 'max_bonus') data = MAX_BONUS_MAP[r.id];
      else data = UPGRADE_MAP[r.id];
      if (data) out.push({ kind: r.k, data });
    }
    return out;
  }

  function serializeRelics(relics) {
    return (relics || []).map(r => r.id);
  }

  function deserializeRelics(ids) {
    return (ids || []).map(id => (id === 'relic_golden_supply' ? GOLDEN_SUPPLY_RELIC : RELIC_MAP[id])).filter(Boolean);
  }

  function updateCoopPickStatusBanner(el, done, total, sec, localDone) {
    if (!el) return;
    el.classList.remove('hidden');
    el.textContent = localDone
      ? `✓ 선택 완료 (${done}/${total}) · 다른 동료 대기 중 (${Math.max(0, sec)}s)`
      : `선택 완료 ${done}/${total} · 남은 시간 ${Math.max(0, sec)}s (초과 시 1번 자동 선택)`;
  }

  function buildCoopPlayerSyncMap() {
    const map = {};
    for (const pl of Combat.getActivePlayers(state)) {
      map[pl.id] = {
        upg: { ...pl.upgrades },
        evo: { ...pl.evolutions },
        rel: { ...pl.relics },
        cur: { ...(pl.curses || {}) },
        mb: { ...(pl.maxBonuses || {}) },
        r: pl.rerolls,
        b: pl.banishes,
        gs: pl.goldenSupplyCount || 0,
        rev: pl.revives || 0
      };
    }
    return map;
  }

  function applyCardChoiceForPlayer(pl, item, isLocalViewer, chosenEvoId = null) {
    if (!pl || !item) return null;
    let evolvedDef = null;
    Combat.withPlayerContext(state, pl, () => {
      if (item.kind === 'curse') {
        state.curses[item.data.id] = true;
        if (isLocalViewer) {
          Sound.play('curse');
          showBanner(`☠ 저주 체결: ${item.data.name}`, 'boss');
        }
        Combat.recomputeStats(state, pl);
      } else if (item.kind === 'max_bonus') {
        applyMaxLevelBonus(item.data);
      } else {
        const id = item.data.id;
        state.upgrades[id] = (state.upgrades[id] || 0) + 1;
        const branches = item.data.slotType === 'weapon' ? getWeaponEvoBranches(id) : [];
        const reqLv = branches.length > 0 ? getWeaponEvoReqLv(id, state) : 99;
        if (branches.length > 0 && !isWeaponEvolvedForState(id, state) && state.upgrades[id] >= reqLv) {
          const evoDef = (chosenEvoId && branches.find(b => b.id === chosenEvoId)) || branches[0];
          state.evolutions[evoDef.id] = true;
          evolvedDef = evoDef;
          if (isLocalViewer) {
            saveData.discoveredEvos[evoDef.id] = true;
            persistSave();
            Sound.play('evolution');
            triggerEvoCutin(evoDef, false);
          }
        } else if (isLocalViewer) {
          Sound.play('pickup');
        }
        Combat.recomputeStats(state, pl);
      }
    });
    return evolvedDef;
  }

  function applyRelicChoiceForPlayer(pl, r, isLocalViewer, evoPicks = null) {
    if (!pl || !r) return [];
    const evolvedList = [];
    Combat.withPlayerContext(state, pl, () => {
      if (r.id === 'relic_golden_supply') {
        state.goldenSupplyCount = (state.goldenSupplyCount || 0) + 1;
        Combat.recomputeStats(state, pl);
        pl.hp = pl.maxHp;
        if (pl.activeSkills) {
          for (const sk of pl.activeSkills) sk.cd = 0;
        }
        if (isLocalViewer) {
          Sound.play('evolution');
          showBanner('👑 황금 보급! 공격력 +8% · 체력 100% 회복 · 스킬 쿨 초기화!', 'evo');
        }
      } else {
        state.relics[r.id] = (state.relics[r.id] || 0) + 1;
        if (r.id === 'relic_reroll') {
          state.rerolls += 5;
          state.banishes += 3;
        }
        if (r.id === 'relic_aegis_core') {
          pl.revives = (pl.revives || 0) + 1;
          if (pl.id === state.localPlayerId) state.revives = (state.revives || 0) + 1;
        }
        Combat.recomputeStats(state, pl);
        if (r.id === 'relic_evo_catalyst') {
          const readyWeapons = getReadyEvoWeaponsForCatalyst(state);
          for (const wid of readyWeapons) {
            const branches = getWeaponEvoBranches(wid);
            if (!branches.length) continue;
            const pickedId = evoPicks && evoPicks[wid];
            const evoDef = (pickedId && branches.find(b => b.id === pickedId)) || branches[0];
            state.evolutions[evoDef.id] = true;
            evolvedList.push(evoDef);
            if (isLocalViewer) {
              saveData.discoveredEvos[evoDef.id] = true;
            }
          }
          if (evolvedList.length > 0) {
            Combat.recomputeStats(state, pl);
            if (isLocalViewer) {
              persistSave();
              Sound.play('evolution');
              triggerEvoCutin(evolvedList[evolvedList.length - 1], false);
            }
          }
        }
        if (isLocalViewer) {
          Sound.play('pickup');
          showBanner(`👑 유물 획득: ${r.icon} ${r.name}!`, 'evo');
        }
      }
    });
    return evolvedList;
  }

  function openCoopLevelUpModal() {
    if (!state || !state.isHost) return;
    closePauseIfOpen();
    clearActiveInputs();
    resetAllPlayerInputsOnHost();
    localModalLocked = false;
    state.mode = 'coop_levelup';
    state.pendingLevelUps = Math.max(0, state.pendingLevelUps - 1);
    const active = Combat.getActivePlayers(state);
    const cardsByPlayer = {};
    const wireByPlayer = {};

    for (const pl of active) {
      Combat.withPlayerContext(state, pl, () => {
        state.banishMode = false;
        const cards = buildCardChoices();
        cardsByPlayer[pl.id] = cards;
        const { weapons, passives } = getSlotCounts();
        wireByPlayer[pl.id] = {
          c: serializeCards(cards),
          r: pl.rerolls,
          b: pl.banishes,
          w: weapons,
          ws: pl.stats.weaponSlots,
          pa: passives,
          ps: pl.stats.passiveSlots,
          upg: { ...pl.upgrades },
          evo: { ...pl.evolutions },
          cur: { ...(pl.curses || {}) },
          oc: { ...(pl.overclocks || {}) },
          mb: { ...(pl.maxBonuses || {}) }
        };
      });
    }

    state.coopPick = {
      kind: 'levelup',
      timer: CONFIG.COOP_MODAL_TIMEOUT,
      lastSecSent: Math.ceil(CONFIG.COOP_MODAL_TIMEOUT),
      doneIds: {},
      cardsByPlayer
    };

    handleHostNetEvent({
      t: 'lu_open',
      lv: state.level,
      byP: wireByPlayer,
      total: active.length,
      sec: Math.ceil(CONFIG.COOP_MODAL_TIMEOUT)
    });

    const localP = getLocalPlayer(state);
    Combat.bindPlayerContext(state, localP);
    currentCards = cardsByPlayer[localP.id] || [];
    Sound.play('levelup');
    ui.levelupTitle.textContent = `LEVEL UP! (LV.${state.level})`;
    updateCoopPickStatusBanner(ui.coopLevelupStatus, 0, active.length, Math.ceil(CONFIG.COOP_MODAL_TIMEOUT), false);
    renderLevelUpCards();
    ui.levelupOverlay.classList.remove('hidden');
  }

  function openCoopRelicModal() {
    if (!state || !state.isHost) return;
    closePauseIfOpen();
    clearActiveInputs();
    resetAllPlayerInputsOnHost();
    localModalLocked = false;
    state.mode = 'coop_relic';
    const diff = DIFFICULTIES[state.diffId] || DIFFICULTIES.normal;
    const active = Combat.getActivePlayers(state);
    const relicsByPlayer = {};
    const wireByPlayer = {};

    for (const pl of active) {
      const pool = RELICS.filter(r => (pl.relics[r.id] || 0) < (r.maxStack || 1));
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const list = pool.length > 0 ? pool.slice(0, diff.relicChoices) : [GOLDEN_SUPPLY_RELIC];
      relicsByPlayer[pl.id] = list;
      wireByPlayer[pl.id] = { ids: serializeRelics(list), owned: { ...pl.relics }, upg: { ...pl.upgrades }, evo: { ...pl.evolutions } };
    }

    state.coopPick = {
      kind: 'relic',
      timer: CONFIG.COOP_MODAL_TIMEOUT,
      lastSecSent: Math.ceil(CONFIG.COOP_MODAL_TIMEOUT),
      doneIds: {},
      relicsByPlayer
    };

    handleHostNetEvent({
      t: 'rel_open',
      byP: wireByPlayer,
      total: active.length,
      sec: Math.ceil(CONFIG.COOP_MODAL_TIMEOUT)
    });

    const localP = getLocalPlayer(state);
    Combat.bindPlayerContext(state, localP);
    currentRelics = relicsByPlayer[localP.id] || [];
    Sound.play('evolution');
    updateCoopPickStatusBanner(ui.coopRelicStatus, 0, active.length, Math.ceil(CONFIG.COOP_MODAL_TIMEOUT), false);
    renderRelicCards();
    ui.relicOverlay.classList.remove('hidden');
  }

  function checkAndFinishCoopPick() {
    if (!state || !state.isHost || !state.coopPick) return;
    const active = Combat.getActivePlayers(state);
    const cp = state.coopPick;
    const doneCount = active.filter(p => cp.doneIds[p.id]).length;
    const sec = Math.ceil(cp.timer);

    if (cp.kind === 'levelup') {
      handleHostNetEvent({ t: 'lu_stat', done: doneCount, total: active.length, sec });
      updateCoopPickStatusBanner(ui.coopLevelupStatus, doneCount, active.length, sec, !!cp.doneIds[state.localPlayerId]);
    } else {
      handleHostNetEvent({ t: 'rel_stat', done: doneCount, total: active.length, sec });
      updateCoopPickStatusBanner(ui.coopRelicStatus, doneCount, active.length, sec, !!cp.doneIds[state.localPlayerId]);
    }
    if (coopEvoContext && ui.coopEvoStatus) {
      updateCoopPickStatusBanner(ui.coopEvoStatus, doneCount, active.length, sec, !!cp.doneIds[state.localPlayerId]);
    }

    if (doneCount >= active.length) {
      const finishedKind = cp.kind;
      const syncByP = buildCoopPlayerSyncMap();
      state.coopPick = null;
      currentCards = [];
      currentRelics = [];
      localModalLocked = false;
      ui.levelupOverlay.classList.add('hidden');
      ui.relicOverlay.classList.add('hidden');
      if (ui.evoChoiceOverlay) ui.evoChoiceOverlay.classList.add('hidden');
      coopEvoContext = null;
      currentEvoWeaponId = null;
      currentEvoBranches = [];
      handleHostNetEvent({ t: finishedKind === 'levelup' ? 'lu_done' : 'rel_done', byP: syncByP });
      Combat.bindPlayerContext(state, getLocalPlayer(state));

      if (state.pendingLevelUps > 0) processPendingLevelUps();
      else state.mode = 'playing';
      updateHud();
    }
  }

  function handleHostCoopLevelUpAction(playerId, act, idx, chosenEvoId = null) {
    if (!state || !state.isHost || state.mode !== 'coop_levelup' || !state.coopPick) return;
    const cp = state.coopPick;
    if (cp.doneIds[playerId]) return;
    const pl = Combat.getPlayerById(state, playerId);
    if (!pl || pl.disconnected) return;
    const isLocal = pl.id === state.localPlayerId;

    if (act === 'reroll') {
      if (pl.rerolls <= 0) return;
      Combat.withPlayerContext(state, pl, () => {
        state.rerolls--;
        state.banishMode = false;
        const nextCards = buildCardChoices();
        cp.cardsByPlayer[pl.id] = nextCards;
        if (isLocal) {
          currentCards = nextCards;
          Sound.play('shoot');
          renderLevelUpCards();
        } else {
          handleHostNetEvent({ t: 'lu_cards', id: pl.id, c: serializeCards(nextCards), r: state.rerolls, b: state.banishes });
        }
      });
      return;
    }

    if (act === 'banish') {
      const cards = cp.cardsByPlayer[pl.id] || [];
      const item = cards[idx];
      if (!item || pl.banishes <= 0 || (item.kind !== 'upgrade' && item.kind !== 'curse')) return;
      Combat.withPlayerContext(state, pl, () => {
        state.banishedIds[item.data.id] = true;
        state.banishes--;
        state.banishMode = false;
        const nextCards = buildCardChoices();
        cp.cardsByPlayer[pl.id] = nextCards;
        if (isLocal) {
          currentCards = nextCards;
          Sound.play('curse');
          showBanner(`🚫 제외됨: ${item.data.icon} ${item.data.name} (이번 런 미등장)`, '');
          renderLevelUpCards();
        } else {
          handleHostNetEvent({ t: 'lu_cards', id: pl.id, c: serializeCards(nextCards), r: state.rerolls, b: state.banishes });
        }
      });
      return;
    }

    if (act === 'pass') {
      const heal = Math.round(pl.maxHp * 0.10);
      pl.hp = Math.min(pl.maxHp, pl.hp + heal);
      if (isLocal) Sound.play('pickup');
      Combat.addFloatText(state, pl.x, pl.y - 20, `PASS +${heal}`, '#4ade80', 14);
      cp.doneIds[pl.id] = true;
      if (isLocal) disableLocalModalWaiting(ui.cardContainer);
      checkAndFinishCoopPick();
      return;
    }

    if (act === 'pick') {
      const cards = cp.cardsByPlayer[pl.id] || [];
      const item = cards[idx] || cards[0];
      if (item) {
        const evolvedDef = applyCardChoiceForPlayer(pl, item, isLocal, chosenEvoId);
        if (!isLocal && evolvedDef) {
          handleHostNetEvent({
            t: 'evo_cutin',
            id: pl.id,
            evoId: evolvedDef.id
          });
        }
      }
      cp.doneIds[pl.id] = true;
      if (isLocal) disableLocalModalWaiting(ui.cardContainer);
      checkAndFinishCoopPick();
    }
  }

  function handleHostCoopRelicPick(playerId, idx, evoPicks = null) {
    if (!state || !state.isHost || state.mode !== 'coop_relic' || !state.coopPick) return;
    const cp = state.coopPick;
    if (cp.doneIds[playerId]) return;
    const pl = Combat.getPlayerById(state, playerId);
    if (!pl || pl.disconnected) return;
    const list = cp.relicsByPlayer[pl.id] || [];
    const r = list[idx] || list[0];
    if (r) {
      const evolvedList = applyRelicChoiceForPlayer(pl, r, pl.id === state.localPlayerId, evoPicks);
      if (pl.id !== state.localPlayerId && evolvedList && evolvedList.length > 0) {
        handleHostNetEvent({
          t: 'evo_cutin',
          id: pl.id,
          evoId: evolvedList[evolvedList.length - 1].id
        });
      }
    }
    cp.doneIds[pl.id] = true;
    if (pl.id === state.localPlayerId) disableLocalModalWaiting(ui.relicContainer);
    checkAndFinishCoopPick();
  }

  function disableLocalModalWaiting(container) {
    localModalLocked = true;
    if (!container) return;
    container.querySelectorAll('button').forEach(b => { b.disabled = true; b.style.opacity = '0.45'; });
    if (ui.btnReroll) ui.btnReroll.disabled = true;
    if (ui.btnBanish) ui.btnBanish.disabled = true;
    if (ui.btnPass) ui.btnPass.disabled = true;
  }

  function updateCoopPickTimer(dt) {
    if (!state || !state.isHost || !state.coopPick) return;
    const cp = state.coopPick;
    cp.timer -= dt;
    const sec = Math.max(0, Math.ceil(cp.timer));
    const active = Combat.getActivePlayers(state);
    const doneCount = active.filter(p => cp.doneIds[p.id]).length;

    if (sec !== cp.lastSecSent) {
      cp.lastSecSent = sec;
      if (cp.kind === 'levelup') {
        handleHostNetEvent({ t: 'lu_stat', done: doneCount, total: active.length, sec });
        updateCoopPickStatusBanner(ui.coopLevelupStatus, doneCount, active.length, sec, !!cp.doneIds[state.localPlayerId]);
      } else {
        handleHostNetEvent({ t: 'rel_stat', done: doneCount, total: active.length, sec });
        updateCoopPickStatusBanner(ui.coopRelicStatus, doneCount, active.length, sec, !!cp.doneIds[state.localPlayerId]);
      }
      if (coopEvoContext && ui.coopEvoStatus) {
        updateCoopPickStatusBanner(ui.coopEvoStatus, doneCount, active.length, sec, !!cp.doneIds[state.localPlayerId]);
      }
    }

    if (cp.timer <= 0) {
      for (const pl of active) {
        if (cp.doneIds[pl.id]) continue;
        if (cp.kind === 'levelup') handleHostCoopLevelUpAction(pl.id, 'pick', 0);
        else handleHostCoopRelicPick(pl.id, 0);
        if (!state.coopPick) break;
      }
    }
  }

  function rerollCards() {
    if (!state || localModalLocked || pendingCoopAction) return;
    if (state.mode === 'coop_levelup') {
      if (state.rerolls <= 0) return;
      if (state.isHost) handleHostCoopLevelUpAction(state.localPlayerId, 'reroll', 0);
      else if (Net) {
        pendingCoopAction = true;
        if (ui.btnReroll) ui.btnReroll.disabled = true;
        if (ui.btnBanish) ui.btnBanish.disabled = true;
        Net.sendEvent({ t: 'lu_act', id: state.localPlayerId, act: 'reroll', idx: 0 });
      }
      return;
    }
    if (state.mode !== 'levelup' || state.rerolls <= 0) return;
    state.rerolls--;
    state.banishMode = false;
    Sound.play('shoot');
    currentCards = buildCardChoices();
    renderLevelUpCards();
  }

  function toggleBanishMode() {
    if (!state || localModalLocked || (state.mode !== 'levelup' && state.mode !== 'coop_levelup')) return;
    if (!state.banishMode && state.banishes <= 0) return;
    state.banishMode = !state.banishMode;
    Sound.play('pickup');
    renderLevelUpCards();
  }

  function banishCard(index) {
    if (!state || localModalLocked || pendingCoopAction || !state.banishMode || state.banishes <= 0) return;
    const item = currentCards[index];
    if (!item || (item.kind !== 'upgrade' && item.kind !== 'curse')) return;
    if (state.mode === 'coop_levelup') {
      state.banishMode = false;
      if (state.isHost) handleHostCoopLevelUpAction(state.localPlayerId, 'banish', index);
      else if (Net) {
        pendingCoopAction = true;
        if (ui.btnReroll) ui.btnReroll.disabled = true;
        if (ui.btnBanish) ui.btnBanish.disabled = true;
        Net.sendEvent({ t: 'lu_act', id: state.localPlayerId, act: 'banish', idx: index });
      }
      return;
    }
    if (state.mode !== 'levelup') return;

    state.banishedIds[item.data.id] = true;
    state.banishes--;
    state.banishMode = false;
    Sound.play('curse');
    showBanner(`🚫 제외됨: ${item.data.icon} ${item.data.name} (이번 런 미등장)`, '');

    currentCards = buildCardChoices();
    renderLevelUpCards();
  }

  function passLevelUp() {
    if (!state || localModalLocked) return;
    if (state.mode === 'coop_levelup') {
      if (state.isHost) handleHostCoopLevelUpAction(state.localPlayerId, 'pass', 0);
      else if (Net) {
        Net.sendEvent({ t: 'lu_act', id: state.localPlayerId, act: 'pass', idx: 0 });
        disableLocalModalWaiting(ui.cardContainer);
      }
      return;
    }
    if (state.mode !== 'levelup') return;
    const heal = Math.round(state.player.maxHp * 0.10);
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
    Sound.play('pickup');
    Combat.addFloatText(state, state.player.x, state.player.y - 20, `PASS +${heal}`, '#4ade80', 14);

    ui.levelupOverlay.classList.add('hidden');
    currentCards = [];
    if (state.pendingLevelUps > 0) processPendingLevelUps();
    else state.mode = 'playing';
    updateHud();
  }

  function selectCard(index) {
    if (!state || localModalLocked) return;
    if (state.mode === 'coop_levelup') {
      const picked = currentCards[index];
      if (!picked) return;
      if (picked.kind === 'upgrade' && picked.data.slotType === 'weapon') {
        const wid = picked.data.id;
        const branches = getWeaponEvoBranches(wid);
        const curLv = state.upgrades[wid] || 0;
        const reqLv = getWeaponEvoReqLv(wid, state);
        if (branches.length > 0 && !isWeaponEvolvedForState(wid, state) && curLv + 1 >= reqLv) {
          coopEvoContext = { kind: 'levelup', cardIdx: index, queue: [wid], picks: {} };
          Sound.play('evolution');
          renderEvoChoiceModal(wid, 1, true);
          return;
        }
      }
      if (state.isHost) handleHostCoopLevelUpAction(state.localPlayerId, 'pick', index);
      else if (Net) {
        if (picked.kind === 'upgrade') {
          state.upgrades[picked.data.id] = (state.upgrades[picked.data.id] || 0) + 1;
        } else if (picked.kind === 'curse') {
          state.curses[picked.data.id] = true;
        }
        Sound.play('pickup');
        Net.sendEvent({ t: 'lu_act', id: state.localPlayerId, act: 'pick', idx: index });
        disableLocalModalWaiting(ui.cardContainer);
      }
      return;
    }
    if (state.mode !== 'levelup') return;
    const item = currentCards[index];
    if (!item) return;

    if (item.kind === 'curse') {
      state.curses[item.data.id] = true;
      Sound.play('curse');
      showBanner(`☠ 저주 체결: ${item.data.name}`, 'boss');
      Combat.recomputeStats(state);
    } else if (item.kind === 'max_bonus') {
      applyMaxLevelBonus(item.data);
    } else {
      const id = item.data.id;
      const isWeapon = item.data.slotType === 'weapon';
      const branches = isWeapon ? getWeaponEvoBranches(id) : [];
      const curLv = state.upgrades[id] || 0;
      const reqLv = branches.length > 0 ? getWeaponEvoReqLv(id, state) : 99;
      // v7.0 Lv.5(촉매 시 Lv.4) 강화 대체 규칙: 일반 스탯 상승 대신 A/B 진화 2택 팝업 실행
      if (branches.length > 0 && !isWeaponEvolvedForState(id, state) && curLv + 1 >= reqLv) {
        state.upgrades[id] = reqLv;
        if (!state.pendingEvoQueue) state.pendingEvoQueue = [];
        if (!state.pendingEvoQueue.includes(id)) state.pendingEvoQueue.push(id);
        ui.levelupOverlay.classList.add('hidden');
        currentCards = [];
        openNextEvoChoiceModal();
        updateHud();
        return;
      }
      state.upgrades[id] = curLv + 1;
      Sound.play('pickup');
      Combat.recomputeStats(state);
    }

    ui.levelupOverlay.classList.add('hidden');
    currentCards = [];

    processPendingLevelUps();
    updateHud();
  }

  function renderRelicCards() {
    ui.relicContainer.innerHTML = '';
    currentRelics.forEach((r, idx) => {
      const isFallback = !!r.isFallback;
      const owned = state.relics[r.id] || 0;
      const maxS = r.maxStack || 1;
      const btn = document.createElement('button');
      btn.className = `upgrade-card ${isFallback ? 'card-golden' : 'card-relic'}`;
      btn.innerHTML = `
        <div class="card-top">
          <span class="card-type">${isFallback ? '👑 상한 대체 보상' : '👑 특수 유물'}</span>
          <span class="card-top-right">
            <span class="card-lvl">${isFallback ? 'MAX FALLBACK' : (maxS === 1 ? '고유 유물' : (owned > 0 ? `보유 ${owned}/${maxS}` : `최대 ${maxS}중첩`))}</span>
            <span class="kbd-hint card-kbd">${idx + 1}</span>
          </span>
        </div>
        <div class="card-head-inline">
          <span class="card-icon">${r.icon}</span>
          <span class="card-title">${r.name}</span>
        </div>
        <div class="card-desc">${formatCardDescHtml(r.desc)}</div>
      `;
      btn.addEventListener('click', () => selectRelic(idx));
      ui.relicContainer.appendChild(btn);
    });
  }

  function openRelicModal() {
    closePauseIfOpen();
    clearActiveInputs();
    localModalLocked = false;
    state.mode = 'relic';
    const diff = DIFFICULTIES[state.diffId] || DIFFICULTIES.normal;
    const pool = RELICS.filter(r => (state.relics[r.id] || 0) < (r.maxStack || 1));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    currentRelics = pool.length > 0 ? pool.slice(0, diff.relicChoices) : [GOLDEN_SUPPLY_RELIC];

    Sound.play('evolution');
    if (ui.coopRelicStatus) ui.coopRelicStatus.classList.add('hidden');
    renderRelicCards();
    ui.relicOverlay.classList.remove('hidden');
  }

  function selectRelic(index) {
    if (!state || localModalLocked) return;
    if (state.mode === 'coop_relic') {
      const picked = currentRelics[index];
      if (!picked) return;
      if (picked.id === 'relic_evo_catalyst') {
        // 촉매 획득 시 이미 보유 중인 Lv.4 미진화 무기 즉시 A/B 2택 큐
        const readyWeapons = [];
        for (const [wid, lv] of Object.entries(state.upgrades || {})) {
          if (lv < 4) continue;
          const u = UPGRADE_MAP[wid];
          if (!u || u.slotType !== 'weapon') continue;
          if (getWeaponEvoBranches(wid).length > 0 && !isWeaponEvolvedForState(wid, state)) {
            readyWeapons.push(wid);
          }
        }
        if (readyWeapons.length > 0) {
          coopEvoContext = { kind: 'relic', relicIdx: index, queue: readyWeapons, picks: {} };
          Sound.play('evolution');
          renderEvoChoiceModal(readyWeapons[0], readyWeapons.length, true);
          return;
        }
      }
      if (state.isHost) handleHostCoopRelicPick(state.localPlayerId, index);
      else if (Net) {
        if (picked.id !== 'relic_golden_supply') {
          state.relics[picked.id] = (state.relics[picked.id] || 0) + 1;
        }
        Sound.play('pickup');
        Net.sendEvent({ t: 'rel_pick', id: state.localPlayerId, idx: index });
        disableLocalModalWaiting(ui.relicContainer);
      }
      return;
    }
    if (state.mode !== 'relic') return;
    const r = currentRelics[index];
    if (!r) return;

    if (r.id === 'relic_golden_supply') {
      state.goldenSupplyCount = (state.goldenSupplyCount || 0) + 1;
      Combat.recomputeStats(state);
      state.player.hp = state.player.maxHp;
      if (state.activeSkills) {
        for (const sk of state.activeSkills) sk.cd = 0;
      }
      Sound.play('evolution');
      showBanner('👑 황금 보급! 공격력 +8% · 체력 100% 회복 · 스킬 쿨 초기화!', 'evo');
    } else {
      state.relics[r.id] = (state.relics[r.id] || 0) + 1;
      if (r.id === 'relic_reroll') {
        state.rerolls += 5;
        state.banishes += 3;
      }
      if (r.id === 'relic_aegis_core') {
        if (state.player) {
          state.player.revives = (state.player.revives || 0) + 1;
          state.revives = state.player.revives;
        } else {
          state.revives = (state.revives || 0) + 1;
        }
      }

      Combat.recomputeStats(state);

      // ✨ 진화 촉매 획득 시점 큐 처리: 보유 중인 Lv.4 미진화 무기 즉시 A/B 진화 2택 연속 실행
      if (r.id === 'relic_evo_catalyst') {
        const readyWeapons = getReadyEvoWeaponsForCatalyst(state);
        if (!state.pendingEvoQueue) state.pendingEvoQueue = [];
        for (const wid of readyWeapons) {
          if (!state.pendingEvoQueue.includes(wid)) state.pendingEvoQueue.push(wid);
        }
      }

      Sound.play('pickup');
      showBanner(`👑 유물 획득: ${r.icon} ${r.name}!`, 'evo');
    }

    ui.relicOverlay.classList.add('hidden');
    currentRelics = [];

    processPendingLevelUps();
    updateHud();
  }

  // =========================================================
  // 지수 스폰 · 웨이브 · 6보스 · 필드 포드/제단 · 바이옴 기믹
  // =========================================================
  function pickSpawnPos(minDist = 580, maxDist = 860, opts = {}) {
    const alive = Combat.getAlivePlayers(state);
    const p = alive.length > 0 ? alive[Math.floor(Math.random() * alive.length)] : getLocalPlayer(state);
    const allowFront = !!(opts && opts.allowFront);

    let effMin = minDist;
    let effMax = maxDist;
    if (!allowFront && state && state.camera && state.camera.zoom > 0) {
      const halfW = (state.camera.w / state.camera.zoom) * 0.5;
      const halfH = (state.camera.h / state.camera.zoom) * 0.5;
      const viewDiag = Math.hypot(halfW, halfH);
      effMin = Math.max(minDist, Math.min(720, Math.round(viewDiag * 0.82)));
      effMax = Math.max(maxDist, effMin + 240);
    }

    const speed = Math.hypot(p.vx || 0, p.vy || 0);
    const avoidFront = !allowFront && speed > 18;
    const moveAngle = avoidFront ? Math.atan2(p.vy, p.vx) : 0;
    const FRONT_EXCLUDE_HALF = (55 * Math.PI) / 180; // 전방 ±55° (총 110°) 스폰 제외
    const arcSpan = Math.PI * 2 - FRONT_EXCLUDE_HALF * 2;
    const safeMinTarget = Math.min(effMin * 0.85, 510);
    const safeMinOther = 420;

    let bestPos = null;
    let bestScore = -1;

    for (let attempt = 0; attempt < 8; attempt++) {
      const angle = avoidFront
        ? (moveAngle + FRONT_EXCLUDE_HALF + Math.random() * arcSpan)
        : (Math.random() * Math.PI * 2);
      const dist = effMin + Math.random() * (effMax - effMin);
      const cx = clamp(p.x + Math.cos(angle) * dist, 42, CONFIG.WORLD_SIZE - 42);
      const cy = clamp(p.y + Math.sin(angle) * dist, 42, CONFIG.WORLD_SIZE - 42);

      // 모든 생존 플레이어와의 최소 거리 및 경계 클램프 후 전방 침범 검증
      let minPlayerD = Infinity;
      let valid = true;
      for (let i = 0; i < alive.length; i++) {
        const pl = alive[i];
        const d = Math.hypot(cx - pl.x, cy - pl.y);
        if (d < minPlayerD) minPlayerD = d;
        const reqD = pl === p ? safeMinTarget : safeMinOther;
        if (d < reqD) valid = false;
      }
      if (valid && avoidFront) {
        let diff = Math.atan2(cy - p.y, cx - p.x) - moveAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) < FRONT_EXCLUDE_HALF * 0.85) valid = false;
      }

      if (valid) return { x: cx, y: cy };
      if (minPlayerD > bestScore) {
        bestScore = minPlayerD;
        bestPos = { x: cx, y: cy };
      }
    }

    return bestPos || {
      x: clamp(p.x - (p.facingX || 1) * effMin, 42, CONFIG.WORLD_SIZE - 42),
      y: clamp(p.y - (p.facingY || 0) * effMin, 42, CONFIG.WORLD_SIZE - 42)
    };
  }

  function spawnEnemy(typeKey, forcePos = null, extraFlags = {}) {
    const coopSc = getCoopScale(state);
    const maxCap = Math.round(CONFIG.MAX_ENEMIES * coopSc.maxEnemies);
    if (!extraFlags.ignoreCap && state.enemies.length >= maxCap) return null;
    const def = ENEMIES[typeKey] || ENEMIES.basic;
    const pos = forcePos || pickSpawnPos();
    const scale = getTimeScaling(state.elapsed, state.diffId, state.stage);
    const worldMods = state.teamWorldMods || state.stats;

    const hp = Math.round(def.hp * scale.hpMult * worldMods.enemyHpMult * coopSc.enemyHp);
    const shield = def.shieldRatio ? Math.round(hp * def.shieldRatio) : 0;

    const e = {
      eid: (state.nextEntityId = (state.nextEntityId || 1) + 1),
      type: typeKey,
      x: pos.x, y: pos.y,
      r: def.r, hp, maxHp: hp, shield, maxShield: shield,
      spd: def.spd * scale.spdMult * worldMods.enemySpdMult,
      dmg: Math.round(def.dmg * scale.dmgMult * worldMods.enemyDmgMult),
      xp: Math.round(def.xp * 1.05) + Math.floor(state.stage * 0.45),
      color: def.color, shape: def.shape, ai: def.ai || null,
      isElite: !!def.isElite,
      shootCd: def.shootCd ? def.shootCd * (0.65 + Math.random() * 0.6) : 0,
      chargeCd: def.chargeCd ? def.chargeCd * (0.6 + Math.random() * 0.6) : 0,
      hitFlash: 0, hitScale: 1, orbCd: 0, invulnTimer: 0,
      status: {}, reactCd: {},
      ...extraFlags
    };
    state.enemies.push(e);
    return e;
  }

  function spawnDeathVisuals(e) {
    // 바닥 네온 그을음 데칼
    if (state.decals.length >= 28) state.decals.shift();
    state.decals.push({
      x: e.x, y: e.y,
      r: e.isBoss ? e.r * 1.9 : e.r * 1.15,
      color: e.color,
      life: e.isBoss ? 6.5 : 2.8,
      maxLife: e.isBoss ? 6.5 : 2.8,
      isBoss: !!e.isBoss
    });

    // 회전하는 기하학 파편 추가
    if (state.particles.length < 260) {
      const shardCount = e.isBoss ? 14 : (e.isElite ? 6 : 3);
      for (let k = 0; k < shardCount; k++) {
        const a = Math.random() * Math.PI * 2;
        const sp = (e.isBoss ? 120 : 80) + Math.random() * 140;
        state.particles.push({
          x: e.x, y: e.y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          r: e.isBoss ? 5.5 : 3.4,
          color: k % 2 === 0 ? e.color : '#ffffff',
          shape: 'shard',
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 14,
          life: 0.35 + Math.random() * 0.25,
          maxLife: 0.60
        });
      }
    }
  }

  function spawnFieldObject() {
    if (state.fieldObjects.length >= 2) return;
    const isAltar = state.stage >= 5 && Math.random() < 0.36;
    const pos = pickSpawnPos(440, 680, { allowFront: true });
    state.fieldObjects.push({
      type: isAltar ? 'red_altar' : 'supply_pod',
      x: pos.x, y: pos.y,
      r: 56,
      progress: 0,
      required: isAltar ? 2.0 : 3.0,
      life: 48
    });
    const foMsg = isAltar
      ? '🔴 붉은 오버클럭 제단 출현! (엘리트 토벌 시 유물 보상)'
      : '📡 보급 포드 투하! 원 안에서 3초 해킹 시 대량 보상!';
    const foKind = isAltar ? 'boss' : '';
    showBanner(foMsg, foKind);
    if (state.isCoop && state.isHost) {
      handleHostNetEvent({ t: 'banner', msg: foMsg, kind: foKind });
    }
  }

  function triggerXpAmpLevelBonus() {
    if (!state) return;
    const alive = Combat.getAlivePlayers(state);
    for (const pl of alive) {
      const st = pl.stats || {};
      const dmgBoost = st.xpOverchargeDmg || 0;
      const spdBoost = st.xpOverchargeSpd || 0;
      if (dmgBoost <= 0 && spdBoost <= 0) continue;
      pl.xpOverchargeTimer = 6.0;
      Combat.addEffect(state, {
        type: 'ring', x: pl.x, y: pl.y, r: 14, maxR: 88,
        color: '#38bdf8', life: 0.34, maxLife: 0.34
      });
      const label = `💎 OVERCHARGE ATK+${Math.round(dmgBoost * 100)}% · SPD+${Math.round(spdBoost * 100)}%`;
      Combat.addFloatText(state, pl.x, pl.y - 24, label, '#7dd3fc', 13, true, { ownerId: pl.id });
    }
  }

  function updateFieldObjects(dt) {
    const alive = Combat.getAlivePlayers(state);
    for (let i = state.fieldObjects.length - 1; i >= 0; i--) {
      const fo = state.fieldObjects[i];
      fo.life -= dt;
      if (fo.life <= 0) {
        state.fieldObjects.splice(i, 1);
        continue;
      }

      let insideCount = 0;
      for (let pi = 0; pi < alive.length; pi++) {
        if (distSq(alive[pi].x, alive[pi].y, fo.x, fo.y) <= fo.r * fo.r) insideCount++;
      }
      if (insideCount > 0) {
        fo.progress += dt * (insideCount >= 2 ? 1.5 : 1.0);
        if (fo.progress >= fo.required) {
          state.fieldObjects.splice(i, 1);
          if (fo.type === 'supply_pod') {
            for (const pl of alive) {
              const heal = Math.round(pl.maxHp * 0.30);
              pl.hp = Math.min(pl.maxHp, pl.hp + heal);
            }
            for (const g of state.gems) g.magnetized = true;
            state.level++;
            state.pendingLevelUps++;
            triggerXpAmpLevelBonus();
            Sound.play('evolution');
            Combat.addEffect(state, { type: 'shockwave', x: fo.x, y: fo.y, r: 16, maxR: 180, color: '#00f0ff', life: 0.4, maxLife: 0.4 });
            const msg = '📡 보급 포드 해킹 완료! 체력 회복 + 전체 자석 + 무료 강화!';
            showBanner(msg, 'evo');
            if (state.isCoop && state.isHost) handleHostNetEvent({ t: 'banner', msg, kind: 'evo' });
          } else {
            Sound.play('boss');
            Combat.addEffect(state, { type: 'shockwave', x: fo.x, y: fo.y, r: 16, maxR: 220, color: '#ff3b5c', life: 0.45, maxLife: 0.45 });
            for (let k = 0; k < 2; k++) {
              const a = (Math.PI * 2 * k) / 2;
              spawnEnemy('elite', { x: clamp(fo.x + Math.cos(a) * 140, 40, CONFIG.WORLD_SIZE - 40), y: clamp(fo.y + Math.sin(a) * 140, 40, CONFIG.WORLD_SIZE - 40) }, { altarElite: true, ignoreCap: true });
            }
            for (let k = 0; k < 2; k++) {
              const a = (Math.PI * 2 * k) / 2 + Math.PI * 0.5;
              spawnEnemy('shielder', { x: clamp(fo.x + Math.cos(a) * 120, 40, CONFIG.WORLD_SIZE - 40), y: clamp(fo.y + Math.sin(a) * 120, 40, CONFIG.WORLD_SIZE - 40) }, { ignoreCap: true });
            }
            const msg = '🔴 붉은 제단 각성! 소환된 엘리트를 모두 처치하면 유물 획득!';
            showBanner(msg, 'boss');
            if (state.isCoop && state.isHost) handleHostNetEvent({ t: 'banner', msg, kind: 'boss' });
          }
        }
      } else if (fo.progress > 0) {
        fo.progress = Math.max(0, fo.progress - dt * 0.5);
      }
    }
  }

  function updateBiomeGimmick(dt, timeStopped) {
    if (timeStopped) return;
    const g = state.biome.gimmick;
    const alive = Combat.getAlivePlayers(state);
    if (!alive.length) return;
    const pickTarget = () => alive[Math.floor(Math.random() * alive.length)];

    if (g === 'volt_strikes') {
      state.biomeGimmickTimer -= dt;
      if (state.biomeGimmickTimer <= 0) {
        state.biomeGimmickTimer = 3.8;
        const tp = pickTarget();
        const a = Math.random() * Math.PI * 2;
        const d = 60 + Math.random() * 190;
        state.biomeHazards.push({
          type: 'volt_strike',
          x: clamp(tp.x + Math.cos(a) * d, 50, CONFIG.WORLD_SIZE - 50),
          y: clamp(tp.y + Math.sin(a) * d, 50, CONFIG.WORLD_SIZE - 50),
          r: 64, telegraph: 1.15, maxTelegraph: 1.15, life: 1.35
        });
      }
    } else if (g === 'toxic_mist') {
      state.biomeGimmickTimer -= dt;
      if (state.biomeGimmickTimer <= 0) {
        state.biomeGimmickTimer = 5.4;
        const tp = pickTarget();
        const a = Math.random() * Math.PI * 2;
        const d = 100 + Math.random() * 240;
        state.biomeHazards.push({
          type: 'toxic_mist',
          x: clamp(tp.x + Math.cos(a) * d, 70, CONFIG.WORLD_SIZE - 70),
          y: clamp(tp.y + Math.sin(a) * d, 70, CONFIG.WORLD_SIZE - 70),
          r: 95, tickTimer: 0, life: 7.2, maxLife: 7.2
        });
      }
    } else if (g === 'gravity_pulse') {
      state.biomeGimmickTimer -= dt;
      if (state.biomeGimmickTimer <= 0) {
        state.biomeGimmickTimer = 6.5;
        const tp = pickTarget();
        const a = Math.random() * Math.PI * 2;
        const d = 110 + Math.random() * 150;
        state.biomeHazards.push({
          type: 'grav_ripple',
          x: clamp(tp.x + Math.cos(a) * d, 80, CONFIG.WORLD_SIZE - 80),
          y: clamp(tp.y + Math.sin(a) * d, 80, CONFIG.WORLD_SIZE - 80),
          r: 170, life: 3.4, maxLife: 3.4
        });
      }
    }

    for (let i = state.biomeHazards.length - 1; i >= 0; i--) {
      const hz = state.biomeHazards[i];
      hz.life -= dt;
      if (hz.life <= 0) { state.biomeHazards.splice(i, 1); continue; }

      if (hz.type === 'volt_strike') {
        hz.telegraph -= dt;
        if (hz.telegraph <= 0 && !hz.detonated) {
          hz.detonated = true;
          hz.life = 0.22;
          Sound.play('thunder');
          Combat.addEffect(state, { type: 'thunder', x: hz.x, y: hz.y, r: hz.r, life: 0.28, maxLife: 0.28 });
          for (const pl of alive) {
            if (distSq(pl.x, pl.y, hz.x, hz.y) <= (hz.r + pl.r) * (hz.r + pl.r)) {
              Combat.damagePlayer(state, 16 + state.stage * 0.4, pl);
            }
          }
          Combat.forEachEnemyNear(state, hz.x, hz.y, hz.r, (e) => {
            if (distSq(hz.x, hz.y, e.x, e.y) <= hz.r * hz.r) {
              Combat.damageEnemy(state, e, 55 + state.level * 5, {
                source: 'biome_hazard', color: '#facc15',
                forceStatus: 'shock', statusExtra: { dmg: 18 * state.stats.dmgMult }
              });
            }
          });
        }
      } else if (hz.type === 'toxic_mist') {
        hz.tickTimer -= dt;
        if (hz.tickTimer <= 0) {
          hz.tickTimer = 0.55;
          for (const pl of alive) {
            if (distSq(pl.x, pl.y, hz.x, hz.y) <= hz.r * hz.r) {
              Combat.damagePlayer(state, 6 + state.stage * 0.15, pl);
            }
          }
          Combat.forEachEnemyNear(state, hz.x, hz.y, hz.r, (e) => {
            if (distSq(hz.x, hz.y, e.x, e.y) <= hz.r * hz.r) {
              Combat.applyStatus(state, e, 'poison', 3.5, { dps: 12 * state.stats.dmgMult });
            }
          });
        }
      } else if (hz.type === 'grav_ripple') {
        for (const pl of alive) {
          const d2 = distSq(pl.x, pl.y, hz.x, hz.y);
          if (d2 <= hz.r * hz.r) {
            const d = Math.sqrt(d2) || 1;
            pl.x = clamp(pl.x + ((hz.x - pl.x) / d) * 62 * dt, pl.r + 8, CONFIG.WORLD_SIZE - pl.r - 8);
            pl.y = clamp(pl.y + ((hz.y - pl.y) / d) * 62 * dt, pl.r + 8, CONFIG.WORLD_SIZE - pl.r - 8);
          }
        }
        const hr2 = hz.r * hz.r;
        Combat.forEachEnemyNear(state, hz.x, hz.y, hz.r, (e) => {
          if (!e.isBoss) {
            const d2 = distSq(hz.x, hz.y, e.x, e.y);
            if (d2 <= hr2) {
              const d = Math.sqrt(d2) || 1;
              e.x += ((hz.x - e.x) / d) * 80 * dt;
              e.y += ((hz.y - e.y) / d) * 80 * dt;
            }
          }
        });
      }
    }
  }

  function triggerWaveEvent() {
    const eligible = WAVE_EVENTS.filter(ev => state.stage >= ev.minStage);
    if (!eligible.length) return;

    const ev = eligible[state.waveEventIndex % eligible.length];
    state.waveEventIndex++;
    showBanner(ev.banner, 'wave');
    Sound.play('boss');
    if (state.isCoop && state.isHost) {
      handleHostNetEvent({ t: 'banner', msg: ev.banner, kind: 'wave' });
    }

    const aliveWave = Combat.getAlivePlayers(state);
    const p = aliveWave.length > 0 ? aliveWave[Math.floor(Math.random() * aliveWave.length)] : state.player;
    const count = ev.count + Math.floor(state.stage / 15) * 2;

    if (ev.pattern === 'ring') {
      const moving = Math.hypot(p.vx || 0, p.vy || 0) > 18;
      const moveA = moving ? Math.atan2(p.vy, p.vx) : 0;
      const frontGap = (40 * Math.PI) / 180; // 이동 전방 ±40° 탈출구 개방
      const span = moving ? (Math.PI * 2 - frontGap * 2) : Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const frac = moving ? (count > 1 ? i / (count - 1) : 0.5) : (i / count);
        const a = moving ? (moveA + frontGap + frac * span) : (frac * Math.PI * 2);
        const r = 640 + (i % 2) * 40;
        spawnEnemy(ev.enemyType, {
          x: clamp(p.x + Math.cos(a) * r, 36, CONFIG.WORLD_SIZE - 36),
          y: clamp(p.y + Math.sin(a) * r, 36, CONFIG.WORLD_SIZE - 36)
        });
      }
    } else if (ev.pattern === 'flank') {
      const baseA = Math.hypot(p.vx || 0, p.vy || 0) > 18
        ? Math.atan2(p.vy, p.vx)
        : Math.atan2(p.facingY || 0, p.facingX || 1);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        const a = baseA + side * (Math.PI * 0.58 + (Math.random() - 0.5) * 0.55);
        spawnEnemy(ev.enemyType, {
          x: clamp(p.x + Math.cos(a) * 650, 36, CONFIG.WORLD_SIZE - 36),
          y: clamp(p.y + Math.sin(a) * 650, 36, CONFIG.WORLD_SIZE - 36)
        });
      }
    } else if (ev.pattern === 'squad') {
      const sqPos = pickSpawnPos(600, 740);
      const cx = clamp(sqPos.x, 80, CONFIG.WORLD_SIZE - 80);
      const cy = clamp(sqPos.y, 80, CONFIG.WORLD_SIZE - 80);
      const sqCount = Math.min(6, count);
      for (let i = 0; i < sqCount; i++) {
        const a = (Math.PI * 2 * i) / sqCount;
        spawnEnemy(ev.enemyType, { x: cx + Math.cos(a) * 34, y: cy + Math.sin(a) * 34 });
      }
      if (ev.escortType) {
        for (let i = 0; i < (ev.escortCount || 2); i++) {
          const a = (Math.PI * 2 * i) / (ev.escortCount || 2) + 0.5;
          spawnEnemy(ev.escortType, { x: cx + Math.cos(a) * 68, y: cy + Math.sin(a) * 68 });
        }
      }
    }
  }

  function hasActiveBoss() {
    return state.enemies.some(e => e.isBoss && !e.dead);
  }

  function spawnWave(dt) {
    // 보스전 1:1 집중 모드: 보스 생존 중 일반 잡몹·엘리트·웨이브·신규 필드 오브젝트 리스폰 정지
    if (hasActiveBoss()) return;

    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      const coopSc = getCoopScale(state);
      const worldMods = state.teamWorldMods || state.stats;
      const baseInterval = Math.max(0.24, 0.94 - state.stage * 0.017);
      state.spawnTimer = baseInterval / (worldMods.spawnMult * coopSc.spawnRate);

      const batch = Math.min(5, 1 + Math.floor(state.stage / 9));
      const st = state.stage;
      // 스테이지 해금 적 기반 가중치 풀 (초반 특정 몹 80~90% 독점 버그 해결)
      const weights = [
        ['basic', st < 4 ? 42 : (st < 9 ? 22 : 12)],
        ...(st >= 2 ? [['runner', st < 5 ? 26 : 14]] : []),
        ...(st >= 3 ? [['tank', 13]] : []),
        ...(st >= 4 ? [['shooter', 13]] : []),
        ...(st >= 5 ? [['charger', 12]] : []),
        ...(st >= 6 ? [['splitter', 11]] : []),
        ...(st >= 7 ? [['shielder', 12]] : []),
        ...(st >= 9 ? [['barrage', 11]] : []),
        ...(st >= 11 ? [['hydra', 11]] : [])
      ];
      let totalW = 0;
      for (let wi = 0; wi < weights.length; wi++) totalW += weights[wi][1];
      for (let i = 0; i < batch; i++) {
        let r = Math.random() * totalW;
        let type = 'basic';
        for (let wi = 0; wi < weights.length; wi++) {
          r -= weights[wi][1];
          if (r <= 0) { type = weights[wi][0]; break; }
        }
        spawnEnemy(type);
      }
    }

    state.eliteTimer -= dt;
    if (state.eliteTimer <= 0) {
      state.eliteTimer = Math.max(12, 22 - state.stage * 0.18);
      spawnEnemy('elite');
    }

    state.waveEventTimer -= dt;
    if (state.waveEventTimer <= 0) {
      state.waveEventTimer = CONFIG.WAVE_EVENT_INTERVAL;
      triggerWaveEvent();
    }

    state.fieldObjTimer -= dt;
    if (state.fieldObjTimer <= 0) {
      state.fieldObjTimer = CONFIG.FIELD_OBJECT_INTERVAL;
      spawnFieldObject();
    }
  }

  function spawnBossForStage(stageNum) {
    const isHidden = !!(state.endless && stageNum === (CONFIG.HIDDEN_BOSS_STAGE || 80) && HIDDEN_BOSS);
    const idx = Math.floor(stageNum / CONFIG.BOSS_INTERVAL) - 1;
    const def = isHidden ? HIDDEN_BOSS : BOSSES[idx % BOSSES.length];
    const loopTier = isHidden ? 1 : (Math.floor(idx / BOSSES.length) + 1);
    const tierSuffix = (!isHidden && loopTier > 1) ? ` Mk.${loopTier}` : '';
    const pos = pickSpawnPos(480, 620, { allowFront: true });

    const scale = getTimeScaling(state.elapsed, state.diffId, state.stage);
    const coopSc = getCoopScale(state);
    const worldMods = state.teamWorldMods || state.stats;
    // v7.2 밸런스: 엔드리스 70층+ 보스가 순환 첫 보스(센티넬 2,700 × 1.42)로 급락해 60층 최종 보스(21,500)의 1/10이 되던 문제 → 순환 최종 보스 HP 기준 +18%/구간 바닥값 보장
    const tierBaseHp = def.baseHp * Math.pow(1.42, loopTier - 1);
    const lastBossDef = BOSSES[BOSSES.length - 1];
    const endlessFloorHp = (!isHidden && loopTier >= 2) ? lastBossDef.baseHp * (1 + 0.18 * (idx - (BOSSES.length - 1))) : 0;
    const baseHp = Math.round(Math.max(tierBaseHp, endlessFloorHp) * (0.75 + scale.bossHpMult * 0.45) * worldMods.enemyHpMult * coopSc.enemyHp);

    const avgDps = Combat.getAverageDps(state);
    const maxPhase = def.maxPhase || 1;
    // 다중 페이즈 보스는 페이즈별 HP 리필을 고려해 1페이즈 기준 시간 조정
    const dpsTargetSec = isHidden
      ? CONFIG.BOSS_TARGET_FIGHT_SEC * 0.72
      : (def.isFinal && stageNum === CONFIG.FINAL_STAGE
        ? CONFIG.BOSS_TARGET_FIGHT_SEC * 0.78
        : CONFIG.BOSS_TARGET_FIGHT_SEC);
    const dpsHp = Math.round(avgDps * CONFIG.BOSS_DPS_WEIGHT * dpsTargetSec * (state.diffId === 'hard' ? 1.25 : 1.0));
    const maxHpCap = Math.round(baseHp * CONFIG.BOSS_HP_CAP_MULT);
    const finalHp = clamp(Math.max(baseHp, dpsHp), baseHp, maxHpCap);
    const initShieldRatio = Array.isArray(def.phaseShieldRatios) ? (def.phaseShieldRatios[0] || 0) : (def.shieldRatio || 0);
    const shield = initShieldRatio > 0 ? Math.round(finalHp * initShieldRatio) : 0;

    // v6.991 보스 전용 적응형 장갑 & 폭딜 소프트 감쇠 수치
    const stageTier = Math.max(0, Math.floor(stageNum / CONFIG.BOSS_INTERVAL) - 1);
    const rawBossArmor = (CONFIG.BOSS_ARMOR_BASE ?? 0.18) + stageTier * (CONFIG.BOSS_ARMOR_PER_10ST ?? 0.045);
    const bossArmor = isHidden
      ? (CONFIG.BOSS_ARMOR_CAP ?? 0.48)
      : Math.min(CONFIG.BOSS_ARMOR_CAP ?? 0.48, rawBossArmor);
    const burstCapRatio = isHidden ? 0.060 : (def.isFinal ? 0.065 : (CONFIG.BOSS_BURST_CAP_RATIO ?? 0.075));

    const boss = {
      eid: (state.nextEntityId = (state.nextEntityId || 1) + 1),
      type: 'boss',
      isBoss: true,
      isFinal: !!def.isFinal && stageNum === CONFIG.FINAL_STAGE,
      isHiddenBoss: isHidden,
      bossStage: stageNum,
      name: `${def.name}${tierSuffix}`,
      x: pos.x, y: pos.y, r: def.r,
      hp: finalHp, maxHp: finalHp, shield, maxShield: shield,
      phase: 1,
      maxPhase,
      phaseBaseHp: finalHp,
      phaseHpMults: def.phaseHpMults ? [...def.phaseHpMults] : [1.0],
      phaseShieldRatios: def.phaseShieldRatios ? [...def.phaseShieldRatios] : [initShieldRatio],
      phaseColors: def.phaseColors ? [...def.phaseColors] : null,
      bossArmor,
      burstCapRatio,
      shieldRegenCount: 0,
      shieldRegenRatio: def.shieldRegenRatio ?? CONFIG.BOSS_SHIELD_REGEN_RATIO,
      maxShieldRegens: def.maxShieldRegens ?? CONFIG.BOSS_SHIELD_REGEN_MAX,
      spd: def.spd * Math.min(1.5, scale.spdMult) * worldMods.enemySpdMult,
      dmg: Math.round(def.dmg * (0.75 + scale.dmgMult * 0.35) * worldMods.enemyDmgMult),
      xp: isHidden ? 1500 : (240 + idx * 110),
      color: def.color,
      hasSatellites: !!def.hasSatellites,
      satelliteCount: def.satelliteCount || 4,
      satellites: [],
      patterns: [...def.patterns],
      phase2Patterns: def.phase2Patterns ? [...def.phase2Patterns] : null,
      phase3Patterns: def.phase3Patterns ? [...def.phase3Patterns] : null,
      phase2: false,
      phase3: false,
      patternIdx: 0, patternCd: 1.5,
      hitFlash: 0, hitScale: 1, orbCd: 0,
      status: {}, reactCd: {}
    };

    state.enemies.push(boss);
    state.bossIntroArrowTimer = isHidden ? 3.0 : 2.2;
    Sound.setBgmMode('boss');
    Sound.play('boss');
    state.camera.shake = isHidden ? 26 : (boss.isFinal ? 20 : 14);
    const bossBanner = isHidden
      ? `☠ HIDDEN FINAL BOSS // ${boss.name} 강림! (3 PHASE) ☠`
      : (boss.isFinal
        ? `⚠ FINAL BOSS // ${boss.name} 강림! (2 PHASE) ⚠`
        : `⚠ STAGE ${stageNum} BOSS // ${boss.name} 출현!`);
    showBanner(bossBanner, 'boss');
    if (state.isCoop && state.isHost) {
      handleHostNetEvent({ t: 'boss_spawn', name: boss.name, stage: stageNum, isFinal: (boss.isFinal || isHidden) ? 1 : 0, isHidden: isHidden ? 1 : 0, msg: bossBanner });
    }
  }

  // =========================================================
  // 메인 업데이트 루프 · 자동 이동(AUTO) AI & 터치 위치 이동
  // =========================================================
  function distToSegmentInfo(px, py, x1, y1, x2, y2) {
    const abx = x2 - x1;
    const aby = y2 - y1;
    const ab2 = abx * abx + aby * aby;
    if (ab2 <= 1e-6) {
      return { dx: px - x1, dy: py - y1, d: Math.hypot(px - x1, py - y1) };
    }
    const t = clamp(((px - x1) * abx + (py - y1) * aby) / ab2, 0, 1);
    const cx = x1 + abx * t;
    const cy = y1 + aby * t;
    const dx = px - cx;
    const dy = py - cy;
    return { dx, dy, d: Math.hypot(dx, dy) };
  }

  function computeAutoMoveVector(st, pl) {
    if (!st || !pl || pl.downed || pl.eliminated) return { dx: 0, dy: 0 };

    let fx = 0;
    let fy = 0;
    let dangerLevel = 0;
    const px = pl.x;
    const py = pl.y;
    const pr = pl.r || 10;

    // 1) 적 회피 (보스/엘리트 가중 + 근접 선회)
    let nearestEnemyDist = Infinity;
    let nearEnemyDx = 0;
    let nearEnemyDy = 0;
    const enemies = st.enemies || [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e || e.dead || e.isDecoy) continue;
      const dx = px - e.x;
      const dy = py - e.y;
      const d2 = dx * dx + dy * dy;
      const avoidR = (e.isBoss ? 310 : (e.isElite ? 245 : 210)) + (e.r || 14);
      if (d2 >= avoidR * avoidR) continue;
      const d = Math.sqrt(d2) || 1;
      const t = 1 - d / avoidR;
      const w = (e.isBoss ? 4.4 : (e.isElite ? 2.6 : 1.7)) * (t * t + 0.25 * t);
      const nx = dx / d;
      const ny = dy / d;
      fx += nx * w;
      fy += ny * w;
      dangerLevel = Math.max(dangerLevel, t * (e.isBoss ? 1.5 : 1.0));
      if (d < nearestEnemyDist) {
        nearestEnemyDist = d;
        nearEnemyDx = nx;
        nearEnemyDy = ny;
      }
    }
    if (nearestEnemyDist < 190) {
      // 직진 후퇴로 구석에 몰리지 않도록 접선 선회 성분 혼합
      const strafeDir = ((Math.floor(st.elapsed * 0.45) % 2) === 0) ? 1 : -1;
      const strafeW = (1 - nearestEnemyDist / 190) * 0.95;
      fx += -nearEnemyDy * strafeDir * strafeW;
      fy += nearEnemyDx * strafeDir * strafeW;
    }

    // 2) 적 탄막 회피 (측면 직교 회피 우선)
    const eBullets = st.eBullets || [];
    for (let i = 0; i < eBullets.length; i++) {
      const b = eBullets[i];
      if (!b) continue;
      const rx = px - b.x;
      const ry = py - b.y;
      const d2 = rx * rx + ry * ry;
      if (d2 > 225 * 225) continue;
      const bvx = b.vx || 0;
      const bvy = b.vy || 0;
      const bSpd = Math.hypot(bvx, bvy);
      if (bSpd > 8) {
        const bnx = bvx / bSpd;
        const bny = bvy / bSpd;
        const forward = rx * bnx + ry * bny;
        if (forward > -15 && forward < bSpd * 0.55 + 50) {
          const cross = rx * bny - ry * bnx;
          const perpDist = Math.abs(cross);
          const safeCorridor = (b.r || 6) + pr + 42;
          if (perpDist < safeCorridor) {
            const side = cross >= 0 ? 1 : -1;
            const urgency = (1 - perpDist / safeCorridor) * 3.8;
            fx += (bny * side + (rx / (Math.sqrt(d2) || 1)) * 0.35) * urgency;
            fy += (-bnx * side + (ry / (Math.sqrt(d2) || 1)) * 0.35) * urgency;
            dangerLevel = Math.max(dangerLevel, 1.35);
            continue;
          }
        }
      }
      const d = Math.sqrt(d2) || 1;
      if (d < 95) {
        const u = (1 - d / 95) * 2.2;
        fx += (rx / d) * u;
        fy += (ry / d) * u;
        dangerLevel = Math.max(dangerLevel, 1.0);
      }
    }

    // 3) 바이옴 환경 위험 장판 회피
    const bHazards = st.biomeHazards || [];
    for (let i = 0; i < bHazards.length; i++) {
      const hz = bHazards[i];
      if (!hz) continue;
      const safeR = (hz.r || 80) + 42;
      const dx = px - hz.x;
      const dy = py - hz.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < safeR * safeR) {
        const d = Math.sqrt(d2) || 1;
        const w = (1 - d / safeR) * 4.5 + 1.0;
        fx += (dx / d) * w;
        fy += (dy / d) * w;
        dangerLevel = Math.max(dangerLevel, 1.35);
      }
    }

    // 4) 보스 위험 패턴 (메테오, 공허 우물, 저격 빔, 회전 레이저) 회피
    const bossHazards = st.bossHazards || [];
    for (let i = 0; i < bossHazards.length; i++) {
      const hz = bossHazards[i];
      if (!hz) continue;
      if (hz.type === 'meteor' || hz.type === 'void_well') {
        const safeR = (hz.r || 70) + 46;
        const dx = px - hz.x;
        const dy = py - hz.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < safeR * safeR) {
          const d = Math.sqrt(d2) || 1;
          const w = (1 - d / safeR) * 5.2 + 1.4;
          fx += (dx / d) * w;
          fy += (dy / d) * w;
          dangerLevel = Math.max(dangerLevel, 1.5);
        }
      } else if (hz.type === 'sniper') {
        const seg = distToSegmentInfo(px, py, hz.x1, hz.y1, hz.x2, hz.y2);
        const safeW = 62;
        if (seg.d < safeW) {
          let nx = seg.dx;
          let ny = seg.dy;
          if (seg.d < 1) {
            const ang = Math.atan2(hz.y2 - hz.y1, hz.x2 - hz.x1) + Math.PI * 0.5;
            nx = Math.cos(ang);
            ny = Math.sin(ang);
          } else {
            nx /= seg.d;
            ny /= seg.d;
          }
          const w = (1 - seg.d / safeW) * 5.5 + 1.6;
          fx += nx * w;
          fy += ny * w;
          dangerLevel = Math.max(dangerLevel, 1.6);
        }
      } else if (hz.type === 'rot_laser') {
        const arms = hz.arms || 4;
        const len = hz.len || 560;
        const hx = hz.x;
        const hy = hz.y;
        for (let k = 0; k < arms; k++) {
          const a = (hz.angle || 0) + (Math.PI * 2 * k) / arms;
          const seg = distToSegmentInfo(px, py, hx, hy, hx + Math.cos(a) * len, hy + Math.sin(a) * len);
          if (seg.d < 54) {
            const nx = seg.d > 1 ? seg.dx / seg.d : -Math.sin(a);
            const ny = seg.d > 1 ? seg.dy / seg.d : Math.cos(a);
            const w = (1 - seg.d / 54) * 5.2 + 1.5;
            fx += nx * w;
            fy += ny * w;
            dangerLevel = Math.max(dangerLevel, 1.6);
          }
        }
      }
    }

    // 5) 월드 경계 & 보스 결계 내부 유지
    const wallMargin = 260;
    const worldSize = CONFIG.WORLD_SIZE;
    if (px < wallMargin) fx += ((wallMargin - px) / wallMargin) * 3.2;
    else if (px > worldSize - wallMargin) fx -= ((px - (worldSize - wallMargin)) / wallMargin) * 3.2;
    if (py < wallMargin) fy += ((wallMargin - py) / wallMargin) * 3.2;
    else if (py > worldSize - wallMargin) fy -= ((py - (worldSize - wallMargin)) / wallMargin) * 3.2;

    if (st.bossArena && st.bossArena.active) {
      const ar = st.bossArena;
      const adx = ar.x - px;
      const ady = ar.y - py;
      const ad = Math.hypot(adx, ady) || 1;
      const safeArenaR = Math.max(120, (ar.r || 420) - 90);
      if (ad > safeArenaR) {
        const push = Math.min(4.8, ((ad - safeArenaR) / 90) * 3.4);
        fx += (adx / ad) * push;
        fy += (ady / ad) * push;
      }
    }

    // 6) 수집·파밍 목표 추적 (위험도가 낮을수록 우선 추적)
    let goalX = null;
    let goalY = null;
    let goalWeight = 0;
    const needHeal = (pl.hp / Math.max(1, pl.maxHp)) < 0.76;

    // 6-a) 회복/자석 픽업
    const pickups = st.pickups || [];
    let bestPickupD2 = 540 * 540;
    for (let i = 0; i < pickups.length; i++) {
      const pk = pickups[i];
      if (!pk) continue;
      if (pk.type === 'heal' && !needHeal && (pl.hp / Math.max(1, pl.maxHp)) > 0.96) continue;
      const d2 = distSq(px, py, pk.x, pk.y);
      const priorityMult = (pk.type === 'heal' && needHeal) ? 0.45 : (pk.type === 'magnet' ? 0.65 : 1.0);
      if (d2 * priorityMult < bestPickupD2) {
        bestPickupD2 = d2 * priorityMult;
        goalX = pk.x;
        goalY = pk.y;
        goalWeight = (pk.type === 'heal' && needHeal) ? 1.85 : 1.45;
      }
    }

    // 6-b) 보물 상자
    const chests = st.chests || [];
    if (goalX === null) {
      let bestChestD2 = 680 * 680;
      for (let i = 0; i < chests.length; i++) {
        const ch = chests[i];
        if (!ch) continue;
        const d2 = distSq(px, py, ch.x, ch.y);
        if (d2 < bestChestD2) {
          bestChestD2 = d2;
          goalX = ch.x;
          goalY = ch.y;
          goalWeight = 1.35;
        }
      }
    }

    // 6-c) 보급 포드 해킹
    const fieldObjs = st.fieldObjects || [];
    if (goalX === null) {
      let bestPodD2 = 560 * 560;
      for (let i = 0; i < fieldObjs.length; i++) {
        const fo = fieldObjs[i];
        if (!fo || fo.type !== 'supply_pod') continue;
        const d2 = distSq(px, py, fo.x, fo.y);
        if (d2 < bestPodD2) {
          bestPodD2 = d2;
          goalX = fo.x;
          goalY = fo.y;
          goalWeight = 1.2;
        }
      }
    }

    // 6-d) 가장 가까운 미수집 경험치 젬
    const gems = st.gems || [];
    if (goalX === null && gems.length > 0) {
      let bestGemD2 = 460 * 460;
      for (let i = 0; i < gems.length; i++) {
        const g = gems[i];
        if (!g || g.magnetized) continue;
        const d2 = distSq(px, py, g.x, g.y);
        if (d2 < bestGemD2) {
          bestGemD2 = d2;
          goalX = g.x;
          goalY = g.y;
          goalWeight = 1.05;
        }
      }
    }

    // 6-e) 목표가 없으면 맵 중앙 부근 완만한 순찰
    if (goalX === null) {
      autoAi.wanderAngle = (autoAi.wanderAngle + 0.014) % (Math.PI * 2);
      const center = worldSize * 0.5;
      const toCenterD = Math.hypot(center - px, center - py);
      if (toCenterD > 650) {
        goalX = center;
        goalY = center;
        goalWeight = 0.85;
      } else {
        goalX = px + Math.cos(autoAi.wanderAngle) * 140;
        goalY = py + Math.sin(autoAi.wanderAngle) * 140;
        goalWeight = 0.72;
      }
    }

    if (goalX !== null) {
      const gx = goalX - px;
      const gy = goalY - py;
      const gd = Math.hypot(gx, gy) || 1;
      const seekScale = dangerLevel > 0.9 ? 0.35 : (dangerLevel > 0.45 ? 0.68 : 1.0);
      fx += (gx / gd) * goalWeight * seekScale;
      fy += (gy / gd) * goalWeight * seekScale;
    }

    const fLen = Math.hypot(fx, fy);
    if (fLen < 1e-4) {
      return { dx: autoAi.dx, dy: autoAi.dy };
    }
    const tx = fx / fLen;
    const ty = fy / fLen;
    const blend = dangerLevel > 0.8 ? 0.52 : 0.24;
    const sx = autoAi.dx + (tx - autoAi.dx) * blend;
    const sy = autoAi.dy + (ty - autoAi.dy) * blend;
    const sLen = Math.hypot(sx, sy) || 1;
    autoAi.dx = sx / sLen;
    autoAi.dy = sy / sLen;
    return { dx: autoAi.dx, dy: autoAi.dy };
  }

  function getMoveInput() {
    let dx = 0;
    let dy = 0;
    if (keys.KeyW || keys.ArrowUp) dy -= 1;
    if (keys.KeyS || keys.ArrowDown) dy += 1;
    if (keys.KeyA || keys.ArrowLeft) dx -= 1;
    if (keys.KeyD || keys.ArrowRight) dx += 1;

    if (dx !== 0 || dy !== 0) {
      if (tapMove.active) {
        tapMove.active = false;
        tapMove.holding = false;
      }
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      return { dx, dy };
    }

    const localP = getLocalPlayer(state);
    if (saveData.tapMoveEnabled && tapMove.active && localP && !localP.downed && !localP.eliminated) {
      const vx = tapMove.x - localP.x;
      const vy = tapMove.y - localP.y;
      const dist = Math.hypot(vx, vy);
      if (dist > 10) {
        const scale = dist < 26 ? Math.max(0.35, dist / 26) : 1;
        return { dx: (vx / dist) * scale, dy: (vy / dist) * scale };
      }
      if (!tapMove.holding) {
        tapMove.active = false;
      } else {
        return { dx: 0, dy: 0 };
      }
    }

    if (!saveData.tapMoveEnabled && drag.active) {
      dx = drag.dx;
      dy = drag.dy;
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      return { dx, dy };
    }

    if (saveData.autoMoveEnabled && state && state.mode === 'playing' && localP && !localP.downed && !localP.eliminated) {
      return computeAutoMoveVector(state, localP);
    }

    return { dx: 0, dy: 0 };
  }

  function updateCoopLinks() {
    if (!state || !state.players) return;
    if (!state.isCoop) {
      for (let i = 0; i < state.players.length; i++) {
        if (state.players[i]) state.players[i].coopLinked = false;
      }
      return;
    }
    const linkR = CONFIG.COOP_LINK_RADIUS || 240;
    const linkR2 = linkR * linkR;
    const alive = Combat.getAlivePlayers(state);
    for (let i = 0; i < state.players.length; i++) {
      if (state.players[i]) state.players[i].coopLinked = false;
    }
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        if (distSq(alive[i].x, alive[i].y, alive[j].x, alive[j].y) <= linkR2) {
          alive[i].coopLinked = true;
          alive[j].coopLinked = true;
        }
      }
    }
  }

  function update(rawDt) {
    if (!state || state.mode !== 'playing') return;

    if (state.screenFlash) {
      state.screenFlash.alpha -= rawDt * 1.4;
      if (state.screenFlash.alpha <= 0) state.screenFlash = null;
    }

    if (state.victoryPendingTimer > 0) {
      state.victoryPendingTimer -= rawDt;
      if (state.victoryPendingTimer <= 0) {
        state.victoryPendingTimer = 0;
        openVictoryModal(false);
        return;
      }
    }

    if (state.hiddenEndingPendingTimer > 0) {
      state.hiddenEndingPendingTimer -= rawDt;
      if (state.hiddenEndingPendingTimer <= 0) {
        state.hiddenEndingPendingTimer = 0;
        openVictoryModal(true);
        return;
      }
    }

    if (state.hitstop > 0) {
      state.hitstop -= rawDt;
      return;
    }

    let timeScale = 1.0;
    if (state.slowMo) {
      state.slowMo.timer -= rawDt;
      timeScale = state.slowMo.scale;
      if (state.slowMo.timer <= 0) state.slowMo = null;
    }

    const dt = rawDt * timeScale;
    const localP = getLocalPlayer(state);
    state.elapsed += dt;

    if (state.combo.count > 0) {
      state.combo.timer -= dt;
      if (state.combo.timer <= 0) { state.combo.count = 0; state.combo.timer = 0; }
    }

    if (state.fever.active > 0) {
      const feverDur = state.fever.maxDuration || (localP && localP.stats && localP.stats.feverDuration) || CONFIG.FEVER_DURATION;
      state.fever.active = Math.max(0, state.fever.active - dt);
      state.fever.gauge = (state.fever.active / feverDur) * CONFIG.FEVER_MAX;
    }

    // 스테이지 · 바이옴 전환 · 보스 출현 체크
    const nextStage = Math.floor(state.elapsed / CONFIG.STAGE_DURATION) + 1;
    if (nextStage > state.stage) {
      const cappedStage = (!state.endless && nextStage > CONFIG.FINAL_STAGE) ? CONFIG.FINAL_STAGE : nextStage;
      if (cappedStage > state.stage) {
        state.stage = cappedStage;

        const nextBiome = getBiomeForStage(state.stage);
        if (nextBiome.id !== state.biome.id) {
          state.biome = nextBiome;
          Sound.setBiome(nextBiome.id);
          state.biomeHazards = [];
          state.biomeGimmickTimer = 3.0;
          showBanner(nextBiome.banner, 'biome');
          if (state.isCoop && state.isHost) {
            handleHostNetEvent({ t: 'biome', idx: window.GAME_DATA.getBiomeIndexForStage(state.stage), banner: nextBiome.banner });
          }
        }

        if (state.stage % CONFIG.BOSS_INTERVAL === 0 && state.lastBossStage < state.stage) {
          state.lastBossStage = state.stage;
          spawnBossForStage(state.stage);
        } else if (nextBiome.id === state.biome.id && (state.stage - 1) % CONFIG.BIOME_STAGES !== 0) {
          showBanner(`STAGE ${state.stage}`, '');
        }
      }
    }

    const activePlayers = Combat.getActivePlayers(state);
    if ((state.bossIntroArrowTimer || 0) > 0) {
      state.bossIntroArrowTimer = Math.max(0, state.bossIntroArrowTimer - dt);
    }
    for (let pi = 0; pi < activePlayers.length; pi++) {
      const pl = activePlayers[pi];
      if ((pl.sosPingTimer || 0) > 0) pl.sosPingTimer = Math.max(0, pl.sosPingTimer - dt);
      if ((pl.sosCd || 0) > 0) pl.sosCd = Math.max(0, pl.sosCd - dt);
      if (pl.activeSkills) {
        for (const sk of pl.activeSkills) {
          if (sk.cd > 0) sk.cd = Math.max(0, sk.cd - dt);
        }
      }
    }
    if (state.timeStopTimer > 0) {
      state.timeStopTimer = Math.max(0, state.timeStopTimer - dt);
    }
    const timeStopped = state.timeStopTimer > 0;

    // 모든 활성 플레이어 이동 · 원격 입력 처리 · 네온 추진 잔상 기록
    const comboSpd = 1 + Combat.getComboBuffs(state).spdBonus;
    const feverSpd = state.fever.active > 0 ? 1.18 : 1.0;
    const localMove = getMoveInput();

    for (let pi = 0; pi < activePlayers.length; pi++) {
      const pl = activePlayers[pi];
      if (pl.invuln > 0) pl.invuln -= dt;

      if (pl.downed || pl.eliminated) {
        pl.vx = 0;
        pl.vy = 0;
      } else {
        let dx = 0, dy = 0;
        if (pl.id === state.localPlayerId) {
          dx = localMove.dx;
          dy = localMove.dy;
        } else if (pl.input) {
          dx = clamp(pl.input.dx || 0, -1, 1);
          dy = clamp(pl.input.dy || 0, -1, 1);
          if (pl.input.pendingSkill !== null && pl.input.pendingSkill !== undefined) {
            const skSlot = pl.input.pendingSkill;
            pl.input.pendingSkill = null;
            Combat.triggerActiveSkill(state, skSlot, pl);
          }
        }

        if (dx !== 0 || dy !== 0) {
          const len = Math.hypot(dx, dy) || 1;
          pl.facingX = dx / len;
          pl.facingY = dy / len;
        }

        const bloodAuraSpd = (pl.evolutions && pl.evolutions.evo_blood_aura)
          ? (1 + clamp(Math.max(0, (pl.maxHp || CONFIG.PLAYER_BASE_HP) - pl.hp) / Math.max(1, pl.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1) * 0.25)
          : 1.0;
        const pMoveSpd = ((pl.stats && pl.stats.moveSpeed) || CONFIG.PLAYER_BASE_SPEED)
          * ((pl.skillSpeedTimer || 0) > 0 ? 1.35 : 1.0)
          * ((pl.coilSpeedTimer || 0) > 0 ? 1.18 : 1.0)
          * ((pl.magnetSpeedTimer || 0) > 0 ? 1.22 : 1.0)
          * ((pl.overdriveBurstTimer || 0) > 0 ? 1.25 : 1.0)
          * ((pl.xpOverchargeTimer || 0) > 0 && (pl.stats && pl.stats.xpOverchargeSpd || 0) > 0 ? (1 + pl.stats.xpOverchargeSpd) : 1.0)
          * ((pl.grazeBoostTimer || 0) > 0 && (pl.stats && pl.stats.grazeSpeedBonus || 0) > 0 ? (1 + pl.stats.grazeSpeedBonus) : 1.0)
          * bloodAuraSpd;
        pl._effMoveSpd = pMoveSpd * comboSpd;
        const targetVx = dx * pMoveSpd * comboSpd * feverSpd;
        const targetVy = dy * pMoveSpd * comboSpd * feverSpd;

        if (state.biome.gimmick === 'ice_slide') {
          const smooth = Math.min(1, dt * 5.2);
          pl.vx += (targetVx - pl.vx) * smooth;
          pl.vy += (targetVy - pl.vy) * smooth;
        } else {
          pl.vx = targetVx;
          pl.vy = targetVy;
        }

        const prevX = pl.x;
        const prevY = pl.y;
        pl.x = clamp(pl.x + pl.vx * dt, pl.r + 8, CONFIG.WORLD_SIZE - pl.r - 8);
        pl.y = clamp(pl.y + pl.vy * dt, pl.r + 8, CONFIG.WORLD_SIZE - pl.r - 8);
        const movedDist = Math.hypot(pl.x - prevX, pl.y - prevY);
        if (movedDist > 0.35) {
          pl.animTime = (pl.animTime || 0) + dt * 8.5;
        } else {
          pl.animTime = 0;
        }
        if ((pl.upgrades.coil || 0) > 0) {
          pl.kineticDist = (pl.kineticDist || 0) + movedDist;
          if (state._boundPlayer === pl) state.kineticDist = pl.kineticDist;
        }
        if ((pl.upgrades.trail || 0) > 0) {
          pl.trailDist = (pl.trailDist || 0) + movedDist;
          if (state._boundPlayer === pl) state.trailDist = pl.trailDist;
        }
      }

      // 플레이어 시각 추진 잔상 업데이트
      const speedMag = Math.hypot(pl.vx, pl.vy);
      pl.trailTick = (pl.trailTick || 0) - dt;
      if (speedMag > 25 && pl.trailTick <= 0 && !pl.downed && !pl.eliminated) {
        pl.trailTick = state.fever.active > 0 ? 0.022 : 0.036;
        pl.visualTrail.push({
          x: pl.x, y: pl.y,
          angle: Math.atan2(pl.facingY, pl.facingX),
          life: state.fever.active > 0 ? 0.34 : 0.22,
          maxLife: state.fever.active > 0 ? 0.34 : 0.22,
          fever: state.fever.active > 0
        });
        if (pl.visualTrail.length > 14) pl.visualTrail.shift();
      }
      for (let i = pl.visualTrail.length - 1; i >= 0; i--) {
        pl.visualTrail[i].life -= dt;
        if (pl.visualTrail[i].life <= 0) pl.visualTrail.splice(i, 1);
      }
    }

    // 카메라 추적 (탈락 시 생존 동료 자동 관전)
    let camTarget = localP;
    if (localP && localP.eliminated) {
      const aliveForCam = Combat.getAlivePlayers(state);
      if (aliveForCam.length > 0) {
        camTarget = aliveForCam.find(a => a.id === state.spectatePlayerId) || aliveForCam[0];
        state.spectatePlayerId = camTarget.id;
      }
    }
    const cam = state.camera;
    if (camTarget) {
      cam.x += (camTarget.x - cam.x) * Math.min(1, dt * 10);
      cam.y += (camTarget.y - cam.y) * Math.min(1, dt * 10);
    }
    if (cam.shake > 0) cam.shake = Math.max(0, cam.shake - rawDt * 28);

    // 바이옴 배경 시차 입자 업데이트
    const gmk = state.biome.gimmick;
    for (const ap of state.ambientParticles) {
      if (gmk === 'ice_slide') {
        ap.u = (ap.u - dt * 0.08 * ap.speed + 1) % 1;
        ap.v = (ap.v + dt * 0.14 * ap.speed) % 1;
      } else if (gmk === 'toxic_mist') {
        ap.v = (ap.v - dt * 0.06 * ap.speed + 1) % 1;
        ap.u = (ap.u + Math.sin(state.elapsed * 2 + ap.phase) * dt * 0.015 + 1) % 1;
      } else if (gmk === 'volt_strikes') {
        ap.phase += dt * 7 * ap.speed;
      } else if (gmk === 'gravity_pulse') {
        ap.u = (ap.u + Math.cos(state.elapsed * 0.6 + ap.phase) * dt * 0.04 + 1) % 1;
        ap.v = (ap.v + Math.sin(state.elapsed * 0.6 + ap.phase) * dt * 0.04 + 1) % 1;
      } else {
        ap.v = (ap.v + dt * 0.03 * ap.speed) % 1;
      }
    }

    if (!timeStopped && state.victoryPendingTimer <= 0 && state.hiddenEndingPendingTimer <= 0) {
      spawnWave(dt);
    }

    updateFieldObjects(dt);
    updateBiomeGimmick(dt, timeStopped);
    updateCoopLinks();

    Combat.updateWeapons(state, dt);
    Combat.updateEntities(state, dt, timeStopped);
    Combat.updateStatuses(state, dt);
    if (state.isCoop) {
      Combat.updateDownAndRevive(state, dt);
    }

    const aliveNow = Combat.getAlivePlayers(state);
    const gravAuras = [];
    for (let pi = 0; pi < aliveNow.length; pi++) {
      const pl = aliveNow[pi];
      const gLv = pl.upgrades.gravity || 0;
      const pArea = (pl.stats && pl.stats.areaMult) || 1;
      if (gLv > 0) {
        gravAuras.push({
          x: pl.x, y: pl.y,
          r2: Math.pow((115 + gLv * 22) * pArea, 2),
          factor: Math.max(0.32, 0.72 - gLv * 0.08)
        });
      }
      // v6.995 테슬라 요새 리워크: 파일런 주위 150px 적 감속 중력장
      if (pl.evolutions && pl.evolutions.evo_fortress && pl.pylons && pl.pylons.length > 0) {
        const fortR2 = Math.pow(150 * pArea, 2);
        for (let pyi = 0; pyi < pl.pylons.length; pyi++) {
          const py = pl.pylons[pyi];
          gravAuras.push({ x: py.x, y: py.y, r2: fortR2, factor: 0.58 });
        }
      }
    }
    const maxCoreSlowLv = aliveNow.reduce((mx, pl) => Math.max(mx, pl.upgrades.st_slow || 0), 0);
    state._activeBoss = null;

    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const e = state.enemies[i];
      if (e.dead) {
        if (!e.isDecoy) spawnDeathVisuals(e);
        const last = state.enemies.length - 1;
        if (i < last) state.enemies[i] = state.enemies[last];
        state.enemies.pop();
        continue;
      }
      if (e.isBoss) state._activeBoss = e;
      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.orbCd > 0) e.orbCd -= dt;
      if ((e._dashHitCd || 0) > 0) e._dashHitCd = Math.max(0, e._dashHitCd - dt);
      if ((e.napalmSlow || 0) > 0) e.napalmSlow = Math.max(0, e.napalmSlow - dt);
      if ((e.hitScale || 1) > 1) e.hitScale = Math.max(1, e.hitScale - dt * 2.8);

      if ((e.invulnTimer || 0) > 0) {
        e.invulnTimer = Math.max(0, e.invulnTimer - dt);
        if (e.ejectVx || e.ejectVy) {
          e.x = clamp(e.x + e.ejectVx * dt, e.r + 8, CONFIG.WORLD_SIZE - e.r - 8);
          e.y = clamp(e.y + e.ejectVy * dt, e.r + 8, CONFIG.WORLD_SIZE - e.r - 8);
          e.ejectVx *= 0.9;
          e.ejectVy *= 0.9;
        }
      }

      if (!timeStopped) {
        const stunned = e.status && e.status.stun > 0;
        if (!stunned) {
          let spdMult = 1.0;
          if (e.status && e.status.slow > 0) {
            const baseSlowMult = e.status.slowMult || 0.45;
            if (maxCoreSlowLv > 0) {
              const coreSlowMult = 0.45 - maxCoreSlowLv * 0.035;
              spdMult *= Math.max(0.25, Math.min(baseSlowMult, coreSlowMult));
            } else {
              spdMult *= Math.max(0.25, baseSlowMult);
            }
          }
          if ((e.napalmSlow || 0) > 0) {
            spdMult *= 0.70;
          }
          for (let gi = 0; gi < gravAuras.length; gi++) {
            const ga = gravAuras[gi];
            if (distSq(ga.x, ga.y, e.x, e.y) <= ga.r2) {
              spdMult *= e.isBoss ? (0.7 + ga.factor * 0.3) : ga.factor;
              break;
            }
          }

          let handled = false;
          if (e.isBoss) handled = Combat.updateBossAI(state, e, dt);
          else if (e.ai === 'charger' || e.ai === 'barrage') handled = Combat.updateSpecialEnemyAI(state, e, dt, spdMult);

          if (!handled) {
            const tgt = Combat.findNearestAlivePlayer(state, e.x, e.y);
            if (tgt) {
              const dx = tgt.x - e.x;
              const dy = tgt.y - e.y;
              const distP = Math.hypot(dx, dy) || 1;
              const ux = dx / distP;
              const uy = dy / distP;

              if (e.type === 'shooter') {
                if (distP > 220) {
                  e.x += ux * e.spd * spdMult * dt;
                  e.y += uy * e.spd * spdMult * dt;
                }
                e.shootCd -= dt;
                if (e.shootCd <= 0 && distP < 490 && state.eBullets.length < 220) {
                  e.shootCd = e.isDecoy ? 1.8 : 2.3;
                  state.eBullets.push({
                    x: e.x, y: e.y, vx: ux * 240, vy: uy * 240,
                    r: 4.8, dmg: e.dmg, life: 3.0, color: e.isDecoy ? '#c084fc' : '#ff3b6b'
                  });
                }
              } else {
                e.x += ux * e.spd * spdMult * dt;
                e.y += uy * e.spd * spdMult * dt;
              }

              e.x = clamp(e.x, e.r + 8, CONFIG.WORLD_SIZE - e.r - 8);
              e.y = clamp(e.y, e.r + 8, CONFIG.WORLD_SIZE - e.r - 8);
            }
          }
        }
      }

      for (let pi = 0; pi < aliveNow.length; pi++) {
        const pl = aliveNow[pi];
        if (pl.downed || pl.eliminated || pl.disconnected) continue;
        const rr = pl.r + e.r - 2;
        if (distSq(pl.x, pl.y, e.x, e.y) <= rr * rr) {
          Combat.damagePlayer(state, e.dmg, pl);
        }
      }
    }

    // 적 뭉침 방지
    for (let i = 0; i < state.enemies.length; i++) {
      const a = state.enemies[i];
      for (let j = i + 1; j < Math.min(state.enemies.length, i + 10); j++) {
        const b = state.enemies[j];
        const minDist = a.r + b.r;
        const d2 = distSq(a.x, a.y, b.x, b.y);
        if (d2 > 0 && d2 < minDist * minDist) {
          const d = Math.sqrt(d2);
          const push = (minDist - d) * 0.25;
          const nx = (b.x - a.x) / d;
          const ny = (b.y - a.y) / d;
          if (!a.isBoss) {
            a.x = clamp(a.x - nx * push, a.r + 8, CONFIG.WORLD_SIZE - a.r - 8);
            a.y = clamp(a.y - ny * push, a.r + 8, CONFIG.WORLD_SIZE - a.r - 8);
          }
          if (!b.isBoss) {
            b.x = clamp(b.x + nx * push, b.r + 8, CONFIG.WORLD_SIZE - b.r - 8);
            b.y = clamp(b.y + ny * push, b.r + 8, CONFIG.WORLD_SIZE - b.r - 8);
          }
        }
      }
    }

    // 유물 상자 획득 (협동 모드: 1명 획득 시 전원 유물 모달 오픈)
    for (let i = state.chests.length - 1; i >= 0; i--) {
      const ch = state.chests[i];
      ch.bob = (ch.bob || 0) + dt * 5;
      for (let pi = 0; pi < aliveNow.length; pi++) {
        const pl = aliveNow[pi];
        if (pl.downed || pl.eliminated) continue;
        const rr = pl.r + ch.r + 12;
        if (distSq(pl.x, pl.y, ch.x, ch.y) <= rr * rr) {
          state.chests.splice(i, 1);
          Combat.bindPlayerContext(state, localP);
          if (state.isCoop) openCoopRelicModal();
          else openRelicModal();
          return;
        }
      }
    }

    // 경험치 보석 (팀 공유 XP · 가장 가까운 생존 플레이어로 자석 흡인)
    const biomeXpMult = state.biome.gimmick === 'gravity_pulse' ? 1.20 : 1.0;
    const coopScaleNow = getCoopScale(state);
    for (let i = state.gems.length - 1; i >= 0; i--) {
      const g = state.gems[i];
      let nearest = null;
      let nearestD2 = Infinity;
      for (let pi = 0; pi < aliveNow.length; pi++) {
        const pl = aliveNow[pi];
        if (pl.downed || pl.eliminated) continue;
        const d2 = distSq(pl.x, pl.y, g.x, g.y);
        if (d2 < nearestD2) {
          nearestD2 = d2;
          nearest = pl;
        }
      }
      if (!nearest) continue;
      const pickR = (nearest.stats && nearest.stats.pickupRadius) || CONFIG.PLAYER_PICKUP_RADIUS;
      if (g.magnetized || nearestD2 <= pickR * pickR) {
        g.magnetized = true;
        const d = Math.sqrt(nearestD2) || 1;
        g.x += ((nearest.x - g.x) / d) * 490 * dt;
        g.y += ((nearest.y - g.y) / d) * 490 * dt;
      }
      if (nearestD2 <= (nearest.r + g.r + 8) * (nearest.r + g.r + 8)) {
        const xpMult = (nearest.stats && nearest.stats.xpMult) || 1.0;
        state.xp += g.xp * xpMult * biomeXpMult;
        Sound.play('xp');
        const lastG = state.gems.length - 1;
        if (i < lastG) state.gems[i] = state.gems[lastG];
        state.gems.pop();

        while (state.xp >= state.xpNext) {
          state.xp -= state.xpNext;
          state.level++;
          state.xpNext = Math.round(getXpForNextLevel(state.level) * coopScaleNow.xpReq);
          state.pendingLevelUps++;
          triggerXpAmpLevelBonus();
        }
      }
    }

    // 픽업 아이템
    for (let i = state.pickups.length - 1; i >= 0; i--) {
      const pk = state.pickups[i];
      let nearest = null;
      let nearestD2 = Infinity;
      for (let pi = 0; pi < aliveNow.length; pi++) {
        const pl = aliveNow[pi];
        if (pl.downed || pl.eliminated) continue;
        const d2 = distSq(pl.x, pl.y, pk.x, pk.y);
        if (d2 < nearestD2) {
          nearestD2 = d2;
          nearest = pl;
        }
      }
      if (!nearest) continue;
      const pickR = (nearest.stats && nearest.stats.pickupRadius) || CONFIG.PLAYER_PICKUP_RADIUS;
      if (nearestD2 <= (pickR * 0.72) * (pickR * 0.72)) {
        const d = Math.sqrt(nearestD2) || 1;
        pk.x += ((nearest.x - pk.x) / d) * 370 * dt;
        pk.y += ((nearest.y - pk.y) / d) * 370 * dt;
      }
      if (nearestD2 <= (nearest.r + pk.r + 6) * (nearest.r + pk.r + 6)) {
        Sound.play('pickup');
        if (pk.type === 'heal') {
          const amt = Math.round(nearest.maxHp * 0.26);
          nearest.hp = Math.min(nearest.maxHp, nearest.hp + amt);
          Combat.addFloatText(state, nearest.x, nearest.y - 20, `HP +${amt}`, '#4ade80', 14);
        } else if (pk.type === 'magnet') {
          for (const g of state.gems) g.magnetized = true;
          Combat.addFloatText(state, nearest.x, nearest.y - 20, 'MAGNET!', '#38bdf8', 15, true);
        }
        state.pickups.splice(i, 1);
      }
    }

    // 로컬 플레이어 컨텍스트 복원
    Combat.bindPlayerContext(state, localP);

    // 데칼 · 파티클 · 이펙트 · 텍스트 (swap-and-pop O(1) 제거)
    const swapPopArr = (arr, idx) => { const last = arr.length - 1; if (idx < last) arr[idx] = arr[last]; arr.pop(); };
    for (let i = state.decals.length - 1; i >= 0; i--) {
      state.decals[i].life -= dt;
      if (state.decals[i].life <= 0) swapPopArr(state.decals, i);
    }
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.93;
      pt.vy *= 0.93;
      if (pt.vrot) pt.rot += pt.vrot * dt;
      if (pt.life <= 0) swapPopArr(state.particles, i);
    }
    for (let i = state.effects.length - 1; i >= 0; i--) {
      state.effects[i].life -= dt;
      if (state.effects[i].life <= 0) swapPopArr(state.effects, i);
    }
    for (let i = state.floatTexts.length - 1; i >= 0; i--) {
      const ft = state.floatTexts[i];
      ft.life -= dt;
      ft.y -= (ft.isCrit ? 34 : 26) * dt;
      if (ft.life <= 0) swapPopArr(state.floatTexts, i);
    }

    if (state.pendingLevelUps > 0 && state.mode === 'playing' && !state.victoryPendingTimer) {
      processPendingLevelUps();
    }

    updateHud(false);
  }

  // =========================================================
  // 초슬림 모바일 HUD 업데이트
  // =========================================================
  function updateHud(force = true) {
    if (!state) return;
    if (!force) {
      const nowMs = performance.now();
      if (state._lastHudAt && nowMs - state._lastHudAt < 48) return;
      state._lastHudAt = nowMs;
    }
    const p = state.player;
    const hc = state._hudCache || (state._hudCache = {});
    const setTxt = (key, el, val) => {
      if (hc[key] !== val) { hc[key] = val; el.textContent = val; }
    };
    const setW = (key, el, pctVal) => {
      const ratio = Math.round(pctVal * 10) / 1000;
      if (hc[key] !== ratio) { hc[key] = ratio; el.style.transform = `scaleX(${ratio})`; }
    };
    const setCls = (key, el, cls) => {
      if (hc[key] !== cls) { hc[key] = cls; el.className = cls; }
    };
    const setHidden = (key, el, hid) => {
      const b = !!hid;
      if (hc[key] !== b) { hc[key] = b; el.classList.toggle('hidden', b); }
    };

    setTxt('lv', ui.levelText, String(state.level));
    setTxt('st', ui.stageText, state.endless ? `${state.stage}∞` : `${state.stage}/${CONFIG.FINAL_STAGE}`);
    setTxt('tm', ui.timerText, formatTime(state.elapsed));
    setTxt('bm', ui.biomePill, state.biome.shortLabel);
    if (hc.klNum !== state.kills) {
      hc.klNum = state.kills;
      ui.killText.textContent = state.kills.toLocaleString();
    }
    const curRunScore = calcRunScore(state);
    if (ui.runScoreText && hc.scNum !== curRunScore) {
      hc.scNum = curRunScore;
      ui.runScoreText.textContent = curRunScore.toLocaleString();
    }

    if (state.endless) {
      setTxt('mbT', ui.modeBadge, '∞');
      setCls('mbC', ui.modeBadge, 'badge mode-badge endless');
    } else if (state.diffId === 'hard') {
      setTxt('mbT', ui.modeBadge, 'HARD');
      setCls('mbC', ui.modeBadge, 'badge mode-badge');
    } else {
      setCls('mbC', ui.modeBadge, 'badge mode-badge hidden');
    }

    const safeMaxHp = Math.max(1, p.maxHp || 1);
    const hpPct = clamp((p.hp / safeMaxHp) * 100, 0, 100);
    setW('hpW', ui.hpFill, hpPct);
    setTxt('hpT', ui.hpText, `${Math.ceil(p.hp)} / ${p.maxHp}`);
    const isLowHp = hpPct <= 28 && p.hp > 0 && !p.downed && !p.eliminated;
    if (hc.lowHp !== isLowHp) {
      hc.lowHp = isLowHp;
      if (ui.lowHpFrame) ui.lowHpFrame.classList.toggle('hidden', !isLowHp);
      if (ui.hpWrap) ui.hpWrap.classList.toggle('low', isLowHp);
    }
    setHidden('shH', ui.shieldIndicator, !p.shieldReady);
    setHidden('rvH', ui.reviveIndicator, (p.revives || 0) <= 0);
    if ((p.revives || 0) > 0) setTxt('rvT', ui.reviveIndicator, `💖${p.revives}`);

    const xpPct = clamp((state.xp / Math.max(1, state.xpNext)) * 100, 0, 100);
    setW('xpW', ui.xpFill, xpPct);
    setTxt('xpT', ui.xpText, `XP ${Math.floor(xpPct)}%`);

    const fvPct = clamp((state.fever.gauge / CONFIG.FEVER_MAX) * 100, 0, 100);
    const fvActive = state.fever.active > 0;
    setW('fvW', ui.feverFill, fvPct);
    if (hc.fvAct !== fvActive) {
      hc.fvAct = fvActive;
      Sound.setFever(fvActive);
      ui.feverWrap.classList.toggle('active', fvActive);
      ui.feverFrame.classList.toggle('hidden', !fvActive);
    }
    setTxt('fvT', ui.feverText, fvActive
      ? `⚡ OVERDRIVE ${state.fever.active.toFixed(1)}s`
      : `⚡ OVERDRIVE ${Math.floor(fvPct)}%`);

    const showCombo = state.combo.count >= 2;
    setHidden('cbH', ui.comboInline, !showCombo);
    if (showCombo) setTxt('cbT', ui.comboCount, String(state.combo.count));

    let curseNum = 0;
    for (const _ck in state.curses) { if (state.curses[_ck]) curseNum++; }
    setHidden('cuH', ui.curseBadge, curseNum === 0);
    setTxt('cuT', ui.curseCount, String(curseNum));

    const activeBoss = (state._activeBoss && !state._activeBoss.dead)
      ? state._activeBoss
      : (state._activeBoss = state.enemies.find(e => e.isBoss && !e.dead) || null);
    const hasBoss = !!activeBoss;
    if (hc.hasBoss !== hasBoss) {
      hc.hasBoss = hasBoss;
      ui.hud.classList.toggle('has-boss', hasBoss);
    }
    if (activeBoss) {
      setHidden('bsH', ui.bossHud, false);
      const bPhase = activeBoss.phase || (activeBoss.phase3 ? 3 : (activeBoss.phase2 ? 2 : 1));
      const bMaxPhase = activeBoss.maxPhase || (activeBoss.isHiddenBoss ? 3 : (activeBoss.isFinal ? 2 : 1));
      if (hc.bsP2 !== (bPhase === 2)) {
        hc.bsP2 = (bPhase === 2);
        ui.bossHud.classList.toggle('phase2', hc.bsP2);
      }
      if (hc.bsP3 !== (bPhase >= 3)) {
        hc.bsP3 = (bPhase >= 3);
        ui.bossHud.classList.toggle('phase3', hc.bsP3);
      }
      let tagStr = 'BOSS';
      if (activeBoss.isHiddenBoss) {
        tagStr = bPhase >= 3 ? '🔥 FINAL PHASE 3/3' : (bPhase === 2 ? '⚠ HIDDEN PHASE 2/3' : '☠ HIDDEN BOSS · 1/3');
      } else if (bMaxPhase > 1) {
        tagStr = bPhase >= 2 ? `⚠ FINAL PHASE ${bPhase}/${bMaxPhase}` : `FINAL BOSS · 1/${bMaxPhase}`;
      } else if (activeBoss.isFinal) {
        tagStr = 'FINAL BOSS';
      }
      setTxt('bsTag', ui.bossTag, tagStr);
      setTxt('bsNm', ui.bossName, activeBoss.name);
      setW('bsHpW', ui.bossHpFill, clamp((activeBoss.hp / Math.max(1, activeBoss.maxHp)) * 100, 0, 100));
      const sPct = activeBoss.maxShield > 0 ? clamp(((activeBoss.shield || 0) / activeBoss.maxShield) * 100, 0, 100) : 0;
      setW('bsShW', ui.bossShieldFill, sPct);
      const shieldTxt = (activeBoss.shield || 0) > 0 ? ` (+🛡${Math.ceil(activeBoss.shield)})` : '';
      setTxt('bsHpT', ui.bossHpText, `${Math.max(0, Math.ceil(activeBoss.hp)).toLocaleString()} / ${activeBoss.maxHp.toLocaleString()}${shieldTxt}`);
    } else {
      setHidden('bsH', ui.bossHud, true);
    }

    const localSkills = (p && p.activeSkills) || state.activeSkills || [];
    const showSosBtn = !!(state.isCoop && p && p.downed && !p.eliminated);
    localSkills.forEach((sk, idx) => {
      const slotUi = ui.skillBtns[idx];
      if (!slotUi) return;
      if (idx === 0 && showSosBtn) {
        const sosCd = p.sosCd || 0;
        setCls(`skC${idx}`, slotUi.btn, sosCd > 0 ? 'skill-btn sos-mode cooldown' : 'skill-btn sos-mode ready');
        const sosScale = Math.round(Math.min(1, sosCd / 2.5) * 1000) / 1000;
        if (hc[`skH${idx}`] !== sosScale) { hc[`skH${idx}`] = sosScale; slotUi.cd.style.transform = `scaleY(${sosScale})`; }
        if (slotUi.cdText) setHidden(`skCTH${idx}`, slotUi.cdText, true);
        if (slotUi.icon.textContent !== '🆘') slotUi.icon.textContent = '🆘';
        const rem = Math.ceil(p.downTimer || 0);
        setTxt(`skN${idx}`, slotUi.name, sosCd > 0 ? `신호 전송 (${rem}s)` : `구조 요청 (${rem}s)`);
        state._wasSosBtn = true;
        return;
      }
      if (idx === 0 && state._wasSosBtn) {
        state._wasSosBtn = false;
        delete hc[`skN${idx}`];
        setupSkillBarLabels();
      }
      if (sk.cd > 0) {
        hc[`skWasCd${idx}`] = true;
        setCls(`skC${idx}`, slotUi.btn, 'skill-btn cooldown');
        const cdScale = Math.round(Math.min(1, sk.cd / Math.max(0.1, sk.maxCd)) * 1000) / 1000;
        if (hc[`skH${idx}`] !== cdScale) { hc[`skH${idx}`] = cdScale; slotUi.cd.style.transform = `scaleY(${cdScale})`; }
        if (slotUi.cdText) {
          setHidden(`skCTH${idx}`, slotUi.cdText, false);
          const cdLabel = sk.cd >= 10 ? `${Math.ceil(sk.cd)}s` : `${sk.cd.toFixed(1)}s`;
          setTxt(`skCT${idx}`, slotUi.cdText, cdLabel);
        }
      } else {
        const justReady = !!hc[`skWasCd${idx}`];
        hc[`skWasCd${idx}`] = false;
        setCls(`skC${idx}`, slotUi.btn, 'skill-btn ready');
        if (hc[`skH${idx}`] !== 0) { hc[`skH${idx}`] = 0; slotUi.cd.style.transform = 'scaleY(0)'; }
        if (slotUi.cdText) setHidden(`skCTH${idx}`, slotUi.cdText, true);
        if (justReady) {
          slotUi.btn.classList.remove('just-ready');
          requestAnimationFrame(() => slotUi.btn.classList.add('just-ready'));
        }
      }
    });

    if (ui.coopTeamHud) {
      if (state.isCoop) {
        setHidden('ctH', ui.coopTeamHud, false);
        const nextHtml = state.players.map(pl => {
          if (pl.disconnected) {
            return `<span class="coop-chip offline">${pl.tag} 이탈</span>`;
          }
          const pct = Math.round(clamp((pl.hp / Math.max(1, pl.maxHp)) * 100, 0, 100));
          const stTxt = pl.eliminated ? '💀관전' : (pl.downed ? `🆘${Math.ceil(pl.downTimer || 0)}s` : `${pct}%${pl.coopLinked ? ' 🔗' : ''}`);
          const cls = pl.eliminated ? 'elim' : (pl.downed ? 'down' : (pl.coopLinked ? 'linked' : ''));
          const meMark = pl.id === state.localPlayerId ? '★' : '';
          return `<span class="coop-chip ${cls}" style="border-color:${pl.slotColor}"><strong style="color:${pl.slotColor}">${meMark}${pl.tag}</strong> ${stTxt}</span>`;
        }).join('');
        if (state._lastCoopHudHtml !== nextHtml) {
          state._lastCoopHudHtml = nextHtml;
          ui.coopTeamHud.innerHTML = nextHtml;
        }
      } else {
        setHidden('ctH', ui.coopTeamHud, true);
      }
    }
  }

  // =========================================================
  // 다층 네온 렌더링 헬퍼 (캐릭터 4인 / 적·보스 / 바이옴 입자)
  // =========================================================
  function drawPolygon(cx, cy, r, sides, rot = 0) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (Math.PI * 2 * i) / sides;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function renderAmbientParticles(w, h) {
    if (saveData.ambientEnabled === false) return;
    const gmk = state.biome.gimmick;
    const cam = state.camera;
    ctx.save();
    for (const ap of state.ambientParticles) {
      const sx = (((ap.u * w - cam.x * ap.parallax * 0.22) % w) + w) % w;
      const sy = (((ap.v * h - cam.y * ap.parallax * 0.22) % h) + h) % h;

      if (gmk === 'ice_slide') {
        // 빙결 섹터: 탄환과 혼동 없는 옅은 대각선 서리 빗금 (/)
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.11)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx - 5, sy + 5);
        ctx.lineTo(sx + 5, sy - 5);
        ctx.stroke();
      } else if (gmk === 'volt_strikes') {
        // 고압 발전소: 극미세 번개 꺾임선
        const blink = Math.sin(ap.phase);
        if (blink > 0.55) {
          ctx.strokeStyle = `rgba(250, 204, 21, ${(blink - 0.55) * 0.28})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx - 4, sy - 3);
          ctx.lineTo(sx, sy);
          ctx.lineTo(sx + 4, sy - 2);
          ctx.stroke();
        }
      } else if (gmk === 'toxic_mist') {
        // 부식 늪지: 탄환과 스케일이 완전히 다른 대형 흐린 안개 링
        const r = 18 + ap.size * 4;
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.055)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (gmk === 'gravity_pulse') {
        // 심연의 일식: 원형 점 대신 옅은 십자 성운 마커 (+)
        const tw = 0.05 + 0.06 * Math.abs(Math.sin(state.elapsed * 1.4 + ap.phase));
        ctx.strokeStyle = ap.phase > 3.1 ? `rgba(255, 209, 102, ${tw})` : `rgba(244, 114, 182, ${tw})`;
        ctx.lineWidth = 1;
        const arm = 3.2;
        ctx.beginPath();
        ctx.moveTo(sx - arm, sy);
        ctx.lineTo(sx + arm, sy);
        ctx.moveTo(sx, sy - arm);
        ctx.lineTo(sx, sy + arm);
        ctx.stroke();
      } else {
        // 네온 그리드: 파란별/원형 제거 -> 극저대비 미세 회청색 십자 (+) 데이터 마커
        const tw = 0.045 + 0.055 * Math.abs(Math.sin(state.elapsed * 1.3 + ap.phase));
        ctx.strokeStyle = `rgba(148, 163, 184, ${tw})`;
        ctx.lineWidth = 1;
        const arm = 2.6;
        ctx.beginPath();
        ctx.moveTo(sx - arm, sy);
        ctx.lineTo(sx + arm, sy);
        ctx.moveTo(sx, sy - arm);
        ctx.lineTo(sx, sy + arm);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawPlayerCore(p) {
    if (!p || p.disconnected || p.eliminated) return;
    const t = state.elapsed;
    const pCharId = p.charId || state.charId;

    // 다운 상태: 부활 판정 원(68px) + 30초 카운트다운 + 부활 진행 호
    if (p.downed) {
      const revR = CONFIG.COOP_REVIVE_RADIUS;
      const revRatio = clamp((p.reviveProgress || 0) / CONFIG.COOP_REVIVE_TIME, 0, 1);
      const downRatio = clamp((p.downTimer || 0) / CONFIG.COOP_DOWN_DURATION, 0, 1);
      const boost2x = (p.revivingCount || 0) >= 2;
      const pulse = 0.55 + 0.35 * Math.sin(t * 7);

      ctx.save();
      ctx.fillStyle = revRatio > 0 ? 'rgba(74, 222, 128, 0.14)' : `rgba(255, 59, 92, ${0.10 * pulse})`;
      ctx.strokeStyle = boost2x ? '#ffd166' : (revRatio > 0 ? '#4ade80' : '#ff3b5c');
      ctx.lineWidth = boost2x ? 3 : 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, revR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      // 남은 다운 시간 외곽 링
      ctx.strokeStyle = 'rgba(255, 59, 92, 0.78)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * downRatio);
      ctx.stroke();

      // 부활 진행 원호
      if (revRatio > 0) {
        ctx.strokeStyle = boost2x ? '#ffd166' : '#4ade80';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, revR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * revRatio);
        ctx.stroke();
      }

      // 다운 코어 마크
      ctx.fillStyle = '#2b0914';
      ctx.strokeStyle = '#ff3b5c';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('🆘', p.x, p.y + 0.5);

      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = boost2x ? '#ffd166' : (revRatio > 0 ? '#4ade80' : '#ff8fa3');
      const label = revRatio > 0
        ? `${p.tag} 부활 ${Math.round(revRatio * 100)}%${boost2x ? ' (2x!)' : ''}`
        : `${p.tag} DOWN ${Math.ceil(p.downTimer || 0)}s`;
      ctx.fillText(label, p.x, p.y - p.r - 22);

      // SOS 구조 요청 발신 중: 이중 확산 레이더 링 + 살려주세요 강조 라벨
      if ((p.sosPingTimer || 0) > 0) {
        const wave = (t * 1.9) % 1;
        const sosR = revR * (0.65 + wave * 1.35);
        ctx.strokeStyle = `rgba(255, 209, 102, ${(1 - wave) * 0.92})`;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, sosR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.font = '900 13px sans-serif';
        ctx.fillStyle = Math.floor(t * 8) % 2 === 0 ? '#ffd166' : '#ffffff';
        ctx.fillText('🆘 살려주세요!', p.x, p.y - p.r - 38);
      }
      ctx.restore();
      return;
    }

    const feverOn = state.fever.active > 0;
    const skinDef = SKIN_MAP && SKIN_MAP[p.skinId];
    const isCustomSkin = !!(p.skinId && p.skinId !== 'default' && skinDef && skinDef.src);
    const skinAccent = isCustomSkin && skinDef.accent ? skinDef.accent : null;
    const pCol = feverOn ? '#ffd166' : (skinAccent || p.color || '#00f0ff');
    const faceAngle = Math.atan2(p.facingY || 0, p.facingX || 1);

    // 1) 추진 잔상(네온 트레일 · 커스텀 스킨 전용 accent 컬러 잔상)
    for (const tr of p.visualTrail) {
      const a = clamp(tr.life / tr.maxLife, 0, 1);
      ctx.save();
      ctx.translate(tr.x, tr.y);
      ctx.globalAlpha = a * (tr.fever ? 0.44 : (isCustomSkin ? 0.34 : 0.26));
      ctx.fillStyle = tr.fever ? '#ffd166' : pCol;
      if (isCustomSkin) {
        ctx.beginPath();
        ctx.arc(0, 0, p.r * 0.68 * a, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.globalAlpha = a * 0.28;
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        ctx.rotate(tr.angle);
        ctx.beginPath();
        ctx.moveTo(p.r * 0.9, 0);
        ctx.lineTo(-p.r * 1.1, -p.r * 0.65);
        ctx.lineTo(-p.r * 0.5, 0);
        ctx.lineTo(-p.r * 1.1, p.r * 0.65);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    const blink = p.invuln > 0 && Math.floor(t * 22) % 2 === 0;
    if (blink) return;

    // 2) 외곽 네온 오라 (사전 베이킹 글로우 스프라이트로 createRadialGradient 제거)
    const auraR = p.r * (feverOn ? 3.5 : (isCustomSkin ? 3.0 : 2.7));
    ctx.drawImage(getPlayerAuraSprite(pCol), p.x - auraR, p.y - auraR, auraR * 2, auraR * 2);

    // 2-1) 크림슨 전용 저체력 혈광 폭주 오라 링 (기본 메카·스킨 공통 표시)
    const crimsonBerserk = pCharId === 'crimson'
      ? Math.min(1, Math.max(0, (p.maxHp - p.hp) / Math.max(1, p.maxHp)) / 0.70)
      : 0;
    if (crimsonBerserk > 0.08) {
      const pulse = 0.5 + 0.5 * Math.sin(t * (6 + crimsonBerserk * 10));
      const bR = p.r + 7 + crimsonBerserk * 7 + pulse * 3;
      ctx.save();
      ctx.strokeStyle = `rgba(244, 63, 94, ${0.28 + crimsonBerserk * 0.55})`;
      ctx.lineWidth = 1.6 + crimsonBerserk * 1.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, bR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2-2) 오버드라이브 각성(sk_overdrive_burst) 활성화 시 네온 폭주 링
    if ((p.overdriveBurstTimer || 0) > 0) {
      const obPulse = 0.5 + 0.5 * Math.sin(t * 16);
      ctx.save();
      ctx.strokeStyle = `rgba(244, 63, 94, ${0.55 + obPulse * 0.4})`;
      ctx.lineWidth = 2.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 12 + obPulse * 4, t * 5, t * 5 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 3) 6인 캐릭터 전용 메카 실루엣 또는 장착 스킨 픽셀 스프라이트
    ctx.save();
    ctx.translate(p.x, p.y);

    const skinImg = skinDef && skinDef.src ? skinImages[skinDef.id] : null;
    if (skinDef && skinImg && skinImg.complete && skinImg.naturalWidth > 0) {
      // 탄막 회피용 중심 히트박스 가이드 링 (스킨 accent 컬러 연동 · 피격 반지름 p.r = 10px)
      ctx.strokeStyle = feverOn ? 'rgba(255, 209, 102, 0.80)' : `${pCol}99`;
      ctx.fillStyle = feverOn ? 'rgba(255, 209, 102, 0.14)' : `${pCol}1a`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 스킨 전용 회전 네온 액센트 아크 2조각
      ctx.strokeStyle = `${pCol}bb`;
      ctx.lineWidth = 1.6;
      const arcA = t * 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, p.r + 5.5, arcA, arcA + 0.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, p.r + 5.5, arcA + Math.PI, arcA + Math.PI + 0.9);
      ctx.stroke();

      // 4방향 행 결정 (0=DOWN, 1=UP, 2=LEFT, 3=RIGHT)
      const fx = p.facingX || 0;
      const fy = p.facingY || 0;
      let row = p.animDir || 0;
      if (Math.abs(fx) > 0.01 || Math.abs(fy) > 0.01) {
        row = Math.abs(fx) >= Math.abs(fy) ? (fx < 0 ? 2 : 3) : (fy < 0 ? 1 : 0);
        p.animDir = row;
      }
      const cols = skinDef.cols || 4;
      const rows = skinDef.rows || 4;
      const col = (p.animTime || 0) > 0 ? (Math.floor(p.animTime) % cols) : 0;
      const fw = skinImg.naturalWidth / cols;
      const fh = skinImg.naturalHeight / rows;
      const drawSize = skinDef.drawSize || 34;

      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        skinImg,
        col * fw, row * fh, fw, fh,
        -drawSize / 2, -drawSize / 2 - 2, drawSize, drawSize
      );
    } else if (pCharId === 'aegis') {
      // 이지스: 두꺼운 육각 장갑 + 주위 회전 아머 아크 3조각
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 3; i++) {
        const sa = t * 1.8 + (Math.PI * 2 * i) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, p.r + 5.5, sa, sa + 1.05);
        ctx.stroke();
      }
      ctx.fillStyle = '#0c1c36';
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2.6;
      drawPolygon(0, 0, p.r + 1.5, 6, Math.PI / 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      drawPolygon(0, 0, p.r * 0.48, 6, Math.PI / 6);
      ctx.fill();
    } else if (pCharId === 'arcmage') {
      // 아크 메이지: 회전 룬 링 + 3개 부유 오브 + 다이아 코어
      ctx.strokeStyle = `${pCol}99`;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, p.r + 6, t * 2.2, t * 2.2 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      for (let i = 0; i < 3; i++) {
        const oa = -t * 3.1 + (Math.PI * 2 * i) / 3;
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(Math.cos(oa) * (p.r + 6), Math.sin(oa) * (p.r + 6), 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#1b0f33';
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2.3;
      drawPolygon(0, 0, p.r + 2, 4, t * 1.2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, p.r * 0.42, 0, Math.PI * 2);
      ctx.fill();
    } else if (pCharId === 'operator') {
      // 오퍼레이터: 전술 코어 + 양쪽 드론 안테나 + 스캔 펄스
      const scanR = p.r + ((t * 22) % 14);
      const scanA = 1 - ((t * 22) % 14) / 14;
      ctx.strokeStyle = `rgba(255, 209, 102, ${scanA * 0.45})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, scanR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(faceAngle);
      // 좌우 안테나
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, -p.r); ctx.lineTo(-10, -p.r - 5);
      ctx.moveTo(-4, p.r); ctx.lineTo(-10, p.r + 5);
      ctx.stroke();

      ctx.fillStyle = '#1f1908';
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2.4;
      drawPolygon(0, 0, p.r + 1, 8, Math.PI / 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
    } else if (pCharId === 'deadeye') {
      // 데드아이: 회전 조준경 레티클 + 전방 레이저 가이드 + 장신 레일건 스텔스 기체
      const retR = p.r + 6.5;
      ctx.strokeStyle = `${pCol}aa`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, retR, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const ra = t * 1.4 + (Math.PI * i) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ra) * (retR - 2.5), Math.sin(ra) * (retR - 2.5));
        ctx.lineTo(Math.cos(ra) * (retR + 3.5), Math.sin(ra) * (retR + 3.5));
        ctx.stroke();
      }

      ctx.rotate(faceAngle);
      // 전방 얇은 레이저 조준선
      ctx.strokeStyle = `${pCol}66`;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(p.r + 8, 0);
      ctx.lineTo(p.r + 28, 0);
      ctx.stroke();
      ctx.setLineDash([]);

      // 스텔스 삼각 섀시 + 전방 레일 포신
      ctx.fillStyle = '#06261d';
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(p.r + 8, 0);
      ctx.lineTo(2, -3.2);
      ctx.lineTo(-p.r * 0.85, -p.r - 1.5);
      ctx.lineTo(-p.r * 0.45, 0);
      ctx.lineTo(-p.r * 0.85, p.r + 1.5);
      ctx.lineTo(2, 3.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 조준 코어
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(2.5, 0, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (pCharId === 'crimson') {
      // 크림슨: 양옆 혈광 블레이드 윙 + 역삼각 광전사 코어
      ctx.rotate(faceAngle);
      // 좌우 낫 형상 블레이드 윙
      ctx.strokeStyle = crimsonBerserk > 0.35 ? '#fb7185' : pCol;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-2, -p.r * 0.55);
      ctx.quadraticCurveTo(p.r * 0.65, -p.r - 5, p.r + 5, -p.r * 0.38);
      ctx.moveTo(-2, p.r * 0.55);
      ctx.quadraticCurveTo(p.r * 0.65, p.r + 5, p.r + 5, p.r * 0.38);
      ctx.stroke();

      // 광전사 코어 섀시
      ctx.fillStyle = '#2a0714';
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.moveTo(p.r + 3.5, 0);
      ctx.lineTo(-p.r * 0.55, -p.r * 0.95);
      ctx.lineTo(-p.r * 1.05, 0);
      ctx.lineTo(-p.r * 0.55, p.r * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 맥동하는 혈광 코어
      const coreR = 3.0 + crimsonBerserk * 1.4;
      ctx.fillStyle = crimsonBerserk > 0.4 ? '#ffe4e6' : '#fda4af';
      ctx.beginPath();
      ctx.arc(0.5, 0, coreR, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 코어 러너: 날렵한 네온 전투기 날개 + 후방 부스터 불꽃
      ctx.rotate(faceAngle);
      const speedMag = Math.hypot(p.vx, p.vy);
      if (speedMag > 20) {
        const flameLen = (8 + Math.sin(t * 45) * 3) * (feverOn ? 1.4 : 1);
        ctx.fillStyle = feverOn ? '#ffd166' : '#ff2a85';
        ctx.beginPath();
        ctx.moveTo(-p.r * 0.7, -3.5);
        ctx.lineTo(-p.r - flameLen, 0);
        ctx.lineTo(-p.r * 0.7, 3.5);
        ctx.closePath();
        ctx.fill();
      }

      // 주 날개 섀시
      ctx.fillStyle = '#071b2e';
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(p.r + 4, 0);
      ctx.lineTo(-p.r * 0.85, -p.r - 2);
      ctx.lineTo(-p.r * 0.35, 0);
      ctx.lineTo(-p.r * 0.85, p.r + 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 빛나는 콕핏 코어
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(2, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 에너지 실드 보호막
    if (p.shieldReady) {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 협동 모드 식별 태그(P1/P2/P3) & 미니 체력바 (커스텀 스킨 착용 시 머리 겹침 방지 +6px 상향)
    if (state.isCoop) {
      const slotCol = p.slotColor || CONFIG.COOP_PLAYER_COLORS[p.id] || '#00f0ff';
      const hpRatio = clamp(p.hp / Math.max(1, p.maxHp), 0, 1);
      const yLift = isCustomSkin ? 6 : 0;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillStyle = slotCol;
      ctx.fillText(p.id === state.localPlayerId ? `${p.tag} (나)` : p.tag, p.x, p.y - p.r - 12 - yLift);

      const bw = 30;
      const bh = 3.5;
      const bx = p.x - bw / 2;
      const by = p.y - p.r - 10 - yLift;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = hpRatio > 0.35 ? slotCol : '#ff3b5c';
      ctx.fillRect(bx, by, bw * hpRatio, bh);
      ctx.restore();
    }
  }

  function drawEnemyEntity(e, p) {
    const t = state.elapsed;
    const rDraw = e.r * (e.hitScale || 1);
    const faceA = (e.chargeWindup || 0) > 0 ? e.chargeAngle : Math.atan2(p.y - e.y, p.x - e.x);

    // 돌진 예고선
    if ((e.chargeWindup || 0) > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 59, 92, 0.85)';
      ctx.lineWidth = e.isBoss ? 5 : 2.4;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x + Math.cos(e.chargeAngle) * (e.isBoss ? 350 : 250), e.y + Math.sin(e.chargeAngle) * (e.isBoss ? 350 : 250));
      ctx.stroke();
      ctx.restore();
    }

    // 이지스 포트리스 회전 위성
    if (e.hasSatellites && e.satellites) {
      for (const sat of e.satellites) {
        ctx.fillStyle = '#0c2744';
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 2;
        drawPolygon(sat.x, sat.y, sat.r, 4, t * 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(sat.x, sat.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const hasInvulnAlpha = (e.invulnTimer || 0) > 0;
    if (hasInvulnAlpha) ctx.globalAlpha = 0.52;
    const mainCol = e.hitFlash > 0 ? '#ffffff' : e.color;

    if (e.isBoss) {
      const bPhase = e.phase || (e.phase3 ? 3 : (e.phase2 ? 2 : 1));
      // 보스: 이중/삼중 역회전 기하학 링 + 다층 코어 + 2·3페이즈 각성 오라
      if (bPhase >= 3) {
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.72)';
        ctx.lineWidth = 3.5;
        drawPolygon(e.x, e.y, rDraw + 22 + Math.sin(t * 14) * 4, 8, t * 1.9);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 209, 102, 0.65)';
        ctx.lineWidth = 2.5;
        drawPolygon(e.x, e.y, rDraw + 14 + Math.cos(t * 11) * 3, 6, -t * 2.1);
        ctx.stroke();
      } else if (bPhase >= 2) {
        ctx.strokeStyle = 'rgba(255, 42, 133, 0.55)';
        ctx.lineWidth = 3;
        drawPolygon(e.x, e.y, rDraw + 14 + Math.sin(t * 10) * 3, 6, -t * 1.4);
        ctx.stroke();
      }
      ctx.strokeStyle = `${mainCol}88`;
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.arc(e.x, e.y, rDraw + 8, t * 1.2, t * 1.2 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 외부 장갑
      ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : '#14081f';
      ctx.strokeStyle = mainCol;
      ctx.lineWidth = 3.5;
      const outerSides = e.isHiddenBoss ? 12 : (e.isFinal ? 10 : 8);
      drawPolygon(e.x, e.y, rDraw, outerSides, t * (bPhase >= 3 ? 2.1 : (bPhase >= 2 ? 1.5 : 0.75)));
      ctx.fill();
      ctx.stroke();

      // 중간 회전 프레임
      ctx.fillStyle = mainCol;
      drawPolygon(e.x, e.y, rDraw * 0.66, e.isHiddenBoss ? 6 : (e.isFinal ? 5 : 4), -t * (bPhase >= 3 ? 2.2 : 1.3));
      ctx.fill();

      // 맥동하는 코어 눈
      ctx.fillStyle = bPhase >= 3 ? '#ffd166' : (bPhase >= 2 ? '#ff2a85' : '#ffffff');
      ctx.beginPath();
      ctx.arc(e.x, e.y, rDraw * (0.28 + Math.sin(t * 7) * 0.04), 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 일반·특수·엘리트 적: 어두운 섀시 + 네온 외곽선 + 빛나는 중심 코어
      ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : '#11162a';
      ctx.strokeStyle = e.altarElite ? '#ff3b5c' : mainCol;
      ctx.lineWidth = e.isElite ? 2.8 : 2.1;

      if (e.shape === 'triangle' || e.shape === 'arrow') {
        // 돌진기 부스터 불꽃
        if (e.ai === 'charger' && ((e.chargeDash || 0) > 0 || (e.chargeWindup || 0) > 0)) {
          ctx.fillStyle = '#ff9f1c';
          ctx.beginPath();
          ctx.arc(e.x - Math.cos(faceA) * (rDraw + 4), e.y - Math.sin(faceA) * (rDraw + 4), 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : '#11162a';
        }
        drawPolygon(e.x, e.y, rDraw + 2, 3, faceA);
        ctx.fill();
        ctx.stroke();
      } else if (e.shape === 'square') {
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(t * 0.4);
        ctx.fillRect(-rDraw, -rDraw, rDraw * 2, rDraw * 2);
        ctx.strokeRect(-rDraw, -rDraw, rDraw * 2, rDraw * 2);
        ctx.restore();
      } else if (e.shape === 'diamond') {
        drawPolygon(e.x, e.y, rDraw + 2, 4, faceA);
        ctx.fill();
        ctx.stroke();
      } else if (e.shape === 'shield') {
        drawPolygon(e.x, e.y, rDraw + 1, 6, Math.PI / 6);
        ctx.fill();
        ctx.stroke();
      } else if (e.shape === 'oct') {
        drawPolygon(e.x, e.y, rDraw + 1, 8, t * 0.9);
        ctx.fill();
        ctx.stroke();
        // 탄막포격기 회전 십자 포탑
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        const pa = t * 2.2;
        ctx.moveTo(e.x + Math.cos(pa) * rDraw * 0.85, e.y + Math.sin(pa) * rDraw * 0.85);
        ctx.lineTo(e.x - Math.cos(pa) * rDraw * 0.85, e.y - Math.sin(pa) * rDraw * 0.85);
        ctx.moveTo(e.x - Math.sin(pa) * rDraw * 0.85, e.y + Math.cos(pa) * rDraw * 0.85);
        ctx.lineTo(e.x + Math.sin(pa) * rDraw * 0.85, e.y - Math.cos(pa) * rDraw * 0.85);
        ctx.stroke();
      } else if (e.shape === 'hex' || e.shape === 'star') {
        drawPolygon(e.x, e.y, rDraw + 1, e.shape === 'star' ? 5 : 6, t * 1.4);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(e.x, e.y, rDraw, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // 내부 발광 코어 (눈)
      ctx.fillStyle = mainCol;
      ctx.beginPath();
      ctx.arc(e.x, e.y, Math.max(2.6, rDraw * 0.42), 0, Math.PI * 2);
      ctx.fill();
      if (e.isElite) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(e.x, e.y, rDraw * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 적 에너지 실드 버블
    if ((e.shield || 0) > 0) {
      ctx.strokeStyle = '#38bdf8';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = e.isBoss ? 3.5 : 2.0;
      if (e.shape === 'shield') {
        drawPolygon(e.x, e.y, rDraw + 6, 6, Math.PI / 6);
      } else {
        ctx.beginPath();
        ctx.arc(e.x, e.y, rDraw + 5, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();
    }

    // 상태이상 점 (Zero-GC 재사용 버퍼)
    if (e.status) {
      let dn = 0;
      const st = e.status;
      if (st.burn && st.burn.time > 0) _statusDotBuf[dn++] = '#ff6b35';
      if (st.shock && st.shock.time > 0) _statusDotBuf[dn++] = '#38bdf8';
      if (st.poison && st.poison.time > 0) _statusDotBuf[dn++] = '#4ade80';
      if (st.mark && st.mark.time > 0) _statusDotBuf[dn++] = '#f472b6';
      if (st.stun && st.stun > 0) _statusDotBuf[dn++] = '#fde047';
      if (st.slow && st.slow > 0) _statusDotBuf[dn++] = '#67e8f9';
      if (dn > 0) {
        const start = e.x - ((dn - 1) * 6) / 2;
        const dy = e.y - e.r - 8;
        for (let idx = 0; idx < dn; idx++) {
          ctx.fillStyle = _statusDotBuf[idx];
          ctx.beginPath();
          ctx.arc(start + idx * 6, dy, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 중형·실드·엘리트 체력바
    if (!e.isBoss && (e.hp < e.maxHp || (e.shield || 0) > 0) && (e.isElite || e.type === 'tank' || e.type === 'shielder' || e.type === 'hydra')) {
      const bw = e.r * 2.2;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(e.x - bw / 2, e.y + e.r + 5, bw, 4);
      ctx.fillStyle = e.color;
      ctx.fillRect(e.x - bw / 2, e.y + e.r + 5, bw * clamp(e.hp / e.maxHp, 0, 1), 4);
      if ((e.shield || 0) > 0 && e.maxShield > 0) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(e.x - bw / 2, e.y + e.r + 5, bw * clamp(e.shield / e.maxShield, 0, 1), 2);
      }
    }
    if (hasInvulnAlpha) ctx.globalAlpha = 1;
  }

  // =========================================================
  // 메인 캔버스 렌더링 & 미니맵
  // =========================================================
  function render() {
    const w = canvas.width;
    const h = canvas.height;
    const bgCol = state && state.biome ? state.biome.bg : '#050814';
    ctx.fillStyle = bgCol;
    ctx.fillRect(0, 0, w, h);

    if (!state) return;

    // 0) 바이옴 시차 배경 입자
    renderAmbientParticles(w, h);

    const cam = state.camera;
    const p = state.player;
    const biome = state.biome;
    const shakeX = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake : 0;
    const shakeY = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake : 0;

    ctx.save();
    ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // 1) 바이옴 그리드 & 월드 경계
    const halfW = (w / cam.zoom) * 0.5 + 80;
    const halfH = (h / cam.zoom) * 0.5 + 80;
    const gridStep = 80;
    const startX = Math.max(0, Math.floor((cam.x - halfW) / gridStep) * gridStep);
    const endX = Math.min(CONFIG.WORLD_SIZE, Math.ceil((cam.x + halfW) / gridStep) * gridStep);
    const startY = Math.max(0, Math.floor((cam.y - halfH) / gridStep) * gridStep);
    const endY = Math.min(CONFIG.WORLD_SIZE, Math.ceil((cam.y + halfH) / gridStep) * gridStep);

    ctx.strokeStyle = biome.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += gridStep) { ctx.moveTo(x, startY); ctx.lineTo(x, endY); }
    for (let y = startY; y <= endY; y += gridStep) { ctx.moveTo(startX, y); ctx.lineTo(endX, y); }
    ctx.stroke();

    ctx.strokeStyle = biome.border;
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, CONFIG.WORLD_SIZE, CONFIG.WORLD_SIZE);

    // 1-b) 적 처치 바닥 네온 그을음(데칼)
    for (const dc of state.decals) {
      if (Math.abs(dc.x - cam.x) > halfW || Math.abs(dc.y - cam.y) > halfH) continue;
      const a = clamp(dc.life / dc.maxLife, 0, 1);
      ctx.globalAlpha = a * (dc.isBoss ? 0.34 : 0.22);
      ctx.fillStyle = dc.color;
      ctx.beginPath();
      ctx.arc(dc.x, dc.y, dc.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = dc.color;
      ctx.lineWidth = dc.isBoss ? 2.5 : 1.2;
      ctx.beginPath();
      ctx.arc(dc.x, dc.y, dc.r * 1.25, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 최종 보스 2페이즈 네온 결계
    if (state.bossArena && state.bossArena.active) {
      const ar = state.bossArena;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 42, 133, ${0.65 + 0.3 * Math.sin(state.elapsed * 8)})`;
      ctx.lineWidth = 6;
      ctx.setLineDash([18, 10]);
      ctx.beginPath();
      ctx.arc(ar.x, ar.y, ar.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2) 바이옴 환경 기믹 (뷰포트 컬링)
    for (const hz of state.biomeHazards) {
      if (Math.abs(hz.x - cam.x) > halfW + (hz.r || 120) || Math.abs(hz.y - cam.y) > halfH + (hz.r || 120)) continue;
      if (hz.type === 'volt_strike') {
        const prog = 1 - clamp(hz.telegraph / hz.maxTelegraph, 0, 1);
        ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(250, 204, 21, 0.30)';
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r * prog, 0, Math.PI * 2);
        ctx.fill();
      } else if (hz.type === 'toxic_mist') {
        const alpha = Math.min(1, hz.life / 1.2) * 0.24;
        ctx.fillStyle = `rgba(74, 222, 128, ${alpha})`;
        ctx.strokeStyle = `rgba(74, 222, 128, ${alpha * 2.2})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (hz.type === 'grav_ripple') {
        const alpha = Math.min(1, hz.life / 0.8) * 0.35;
        ctx.strokeStyle = `rgba(232, 121, 249, ${alpha})`;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 3) 필드 오브젝트 (보급 포드 & 붉은 제단 · 뷰포트 컬링)
    if (state.fieldObjects.length > 0) {
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }
    for (const fo of state.fieldObjects) {
      if (Math.abs(fo.x - cam.x) > halfW + fo.r || Math.abs(fo.y - cam.y) > halfH + fo.r) continue;
      const isAltar = fo.type === 'red_altar';
      const col = isAltar ? '#ff3b5c' : '#00f0ff';
      const ratio = clamp(fo.progress / fo.required, 0, 1);

      ctx.fillStyle = isAltar ? 'rgba(255, 59, 92, 0.12)' : 'rgba(0, 240, 255, 0.10)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(fo.x, fo.y, fo.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      if (ratio > 0) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(fo.x, fo.y, fo.r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
        ctx.stroke();
      }

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(fo.x, fo.y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(isAltar ? '🔴' : '📡', fo.x, fo.y + 1);
    }

    // 4) 바닥 장판 (사전 베이킹 글로우 스프라이트 + 가산 화염 존 1패스 배칭 · 동료 40% 반투명 · 뷰포트 컬링)
    const allyAlpha = (ownerId) => (state.isCoop && ownerId !== undefined && ownerId !== state.localPlayerId ? CONFIG.COOP_ALLY_ALPHA : 1.0);
    let hasLighterFireZones = false;
    for (const z of state.zones) {
      if (Math.abs(z.x - cam.x) > halfW + z.r || Math.abs(z.y - cam.y) > halfH + z.r) continue;
      if (z.type === 'phoenix_wake' || z.type === 'fire_trail' || z.type === 'ignis_pool' || z.type === 'ignition_trail') {
        hasLighterFireZones = true;
        continue;
      }
      const fade = Math.min(1, z.life / 0.8);
      const aMul = allyAlpha(z.ownerId);
      ctx.globalAlpha = aMul;
      if (z.type === 'blood_pool') {
        const bpPulse = 0.94 + Math.sin((state.elapsed || 0) * 9 + z.x * 0.04) * 0.06;
        const bpR = Math.max(12, z.r * bpPulse);
        ctx.globalAlpha = aMul * fade;
        ctx.drawImage(_glowZoneBlood, z.x - bpR, z.y - bpR, bpR * 2, bpR * 2);
        ctx.globalAlpha = aMul;
        ctx.strokeStyle = `rgba(251, 113, 133, ${fade * 0.65})`;
        ctx.lineWidth = 2.0;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(z.x, z.y, bpR * 0.92, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (z.type === 'thunder_anvil' || z.type === 'storm_cloud') {
        const pulseR = z.r * (0.95 + Math.sin(state.elapsed * 12 + z.x) * 0.05);
        ctx.globalAlpha = aMul * fade;
        ctx.drawImage(_glowZoneStorm, z.x - pulseR, z.y - pulseR, pulseR * 2, pulseR * 2);
        ctx.globalAlpha = aMul;
        ctx.strokeStyle = `rgba(253, 224, 71, ${fade * 0.72})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(z.x, z.y, pulseR * 0.94, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (z.type === 'permafrost') {
        ctx.globalAlpha = aMul * fade;
        ctx.drawImage(_glowZoneFrost, z.x - z.r, z.y - z.r, z.r * 2, z.r * 2);
        ctx.globalAlpha = aMul;
        ctx.strokeStyle = `rgba(186, 230, 253, ${fade * 0.65})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (z.type === 'blight_cloud') {
        ctx.globalAlpha = aMul * fade;
        ctx.drawImage(_glowZoneBlight, z.x - z.r, z.y - z.r, z.r * 2, z.r * 2);
        ctx.globalAlpha = aMul;
        ctx.strokeStyle = `rgba(190, 242, 100, ${fade * 0.62})`;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (z.type === 'slag_mine') {
        const armPulse = 0.85 + Math.sin(state.elapsed * 16 + z.x) * 0.15;
        ctx.fillStyle = `rgba(249, 115, 22, ${fade * 0.32})`;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r * 0.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(253, 224, 71, ${fade * 0.90})`;
        ctx.strokeStyle = `rgba(251, 146, 60, ${fade})`;
        ctx.lineWidth = 2;
        drawPolygon(z.x, z.y, 10 * armPulse, 6, state.elapsed * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        const alpha = fade * 0.28;
        const isFire = z.type === 'hellfire' || z.type === 'napalm';
        ctx.fillStyle = isFire ? `rgba(255, 87, 34, ${alpha})` : `rgba(132, 204, 22, ${alpha})`;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isFire ? 'rgba(255, 160, 60, 0.55)' : 'rgba(163, 230, 53, 0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    if (hasLighterFireZones) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const z of state.zones) {
        if (z.type !== 'phoenix_wake' && z.type !== 'fire_trail' && z.type !== 'ignis_pool' && z.type !== 'ignition_trail') continue;
        if (Math.abs(z.x - cam.x) > halfW + z.r || Math.abs(z.y - cam.y) > halfH + z.r) continue;
        const fade = Math.min(1, z.life / 0.8);
        const aMul = allyAlpha(z.ownerId);
        const isPhoenix = z.type === 'phoenix_wake';
        const isPool = z.type === 'ignis_pool';
        const flTime = (state.elapsed || 0) * 14 + z.x * 0.05 + z.y * 0.03;
        const pulse = 0.92 + Math.sin(flTime * 0.85) * 0.08;
        const rad = Math.max(10, z.r * pulse);

        ctx.globalAlpha = aMul * fade;
        const fireSprite = isPhoenix ? _glowZonePhoenix : (isPool ? _glowZoneIgnis : _glowZoneFire);
        ctx.drawImage(fireSprite, z.x - rad, z.y - rad, rad * 2, rad * 2);

        ctx.globalAlpha = aMul;
        const tongueCnt = isPhoenix ? 5 : 4;
        ctx.fillStyle = isPhoenix
          ? `rgba(186, 230, 253, ${fade * 0.65})`
          : `rgba(253, 224, 71, ${fade * 0.68})`;
        for (let ti = 0; ti < tongueCnt; ti++) {
          const ang = (Math.PI * 2 * ti) / tongueCnt + Math.sin(flTime * 0.4 + ti) * 0.35;
          const distOff = rad * (0.18 + (ti % 2) * 0.22);
          const bx = z.x + Math.cos(ang) * distOff;
          const by = z.y + Math.sin(ang) * distOff;
          const sway = Math.sin(flTime + ti * 1.9) * (rad * 0.16);
          const fh = rad * (0.42 + 0.20 * Math.abs(Math.sin(flTime * 1.15 + ti * 2.3)));
          const fw = rad * 0.20;

          ctx.beginPath();
          ctx.moveTo(bx - fw, by + fw * 0.3);
          ctx.quadraticCurveTo(bx - fw * 0.4 + sway * 0.5, by - fh * 0.55, bx + sway, by - fh);
          ctx.quadraticCurveTo(bx + fw * 0.4 + sway * 0.5, by - fh * 0.55, bx + fw, by + fw * 0.3);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // 5) 보스 특수 위험 지대 (뷰포트 컬링)
    for (const hz of state.bossHazards) {
      if (hz.type !== 'sniper' && (Math.abs(hz.x - cam.x) > halfW + (hz.r || hz.len || 180) || Math.abs(hz.y - cam.y) > halfH + (hz.r || hz.len || 180))) continue;
      if (hz.type === 'meteor') {
        const prog = 1 - clamp(hz.telegraph / hz.maxTelegraph, 0, 1);
        ctx.fillStyle = 'rgba(255, 42, 133, 0.14)';
        ctx.strokeStyle = 'rgba(255, 42, 133, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 42, 133, 0.34)';
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r * prog, 0, Math.PI * 2);
        ctx.fill();
      } else if (hz.type === 'sniper') {
        ctx.save();
        if (!hz.fired) {
          ctx.strokeStyle = 'rgba(255, 59, 92, 0.72)';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([10, 8]);
          ctx.beginPath();
          ctx.moveTo(hz.x1, hz.y1);
          ctx.lineTo(hz.x2, hz.y2);
          ctx.stroke();
        } else {
          ctx.strokeStyle = '#ff2a85';
          ctx.lineWidth = 24;
          ctx.beginPath();
          ctx.moveTo(hz.x1, hz.y1);
          ctx.lineTo(hz.x2, hz.y2);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 9;
          ctx.beginPath();
          ctx.moveTo(hz.x1, hz.y1);
          ctx.lineTo(hz.x2, hz.y2);
          ctx.stroke();
        }
        ctx.restore();
      } else if (hz.type === 'void_well') {
        ctx.drawImage(_glowVoidWell, hz.x - hz.r, hz.y - hz.r, hz.r * 2, hz.r * 2);
      } else if (hz.type === 'rot_laser') {
        ctx.save();
        for (let arm = 0; arm < hz.arms; arm++) {
          const a = hz.angle + (Math.PI * 2 * arm) / hz.arms;
          const x2 = hz.x + Math.cos(a) * hz.len;
          const y2 = hz.y + Math.sin(a) * hz.len;
          if (hz.telegraph > 0) {
            ctx.strokeStyle = 'rgba(255, 209, 102, 0.65)';
            ctx.lineWidth = 2.5;
            ctx.setLineDash([10, 8]);
            ctx.beginPath();
            ctx.moveTo(hz.x, hz.y);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          } else {
            ctx.setLineDash([]);
            ctx.strokeStyle = 'rgba(255, 42, 133, 0.85)';
            ctx.lineWidth = 18;
            ctx.beginPath();
            ctx.moveTo(hz.x, hz.y);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.strokeStyle = '#fff5cc';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.moveTo(hz.x, hz.y);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }

    // 6) 블랙홀 & 중력장 오라 (동료 40% 반투명 · 뷰포트 컬링)
    for (const bh of state.blackholes) {
      if (Math.abs(bh.x - cam.x) > halfW + bh.pullR || Math.abs(bh.y - cam.y) > halfH + bh.pullR) continue;
      ctx.globalAlpha = allyAlpha(bh.ownerId);
      ctx.drawImage(bh.isEvo ? _glowBlackholeEvo : _glowBlackholeBase, bh.x - bh.pullR, bh.y - bh.pullR, bh.pullR * 2, bh.pullR * 2);

      ctx.fillStyle = '#090314';
      ctx.strokeStyle = bh.isEvo ? '#fde047' : '#c084fc';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bh.x, bh.y, bh.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const renderPlayers = Combat.getActivePlayers(state);
    for (const pl of renderPlayers) {
      if (pl.downed || pl.eliminated) continue;
      const gravLv = (pl.upgrades && pl.upgrades.gravity) || 0;
      if (gravLv > 0) {
        ctx.save();
        ctx.globalAlpha = allyAlpha(pl.id);
        const gr = (115 + gravLv * 22) * ((pl.stats && pl.stats.areaMult) || 1);
        ctx.fillStyle = 'rgba(168, 85, 247, 0.08)';
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.34)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(pl.x, pl.y, gr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    // 7) 경험치 보석(반짝임), 픽업(맥동 링), 유물 상자
    for (const g of state.gems) {
      if (Math.abs(g.x - cam.x) > halfW || Math.abs(g.y - cam.y) > halfH) continue;
      ctx.fillStyle = g.color;
      ctx.beginPath();
      ctx.moveTo(g.x, g.y - g.r);
      ctx.lineTo(g.x + g.r * 0.8, g.y);
      ctx.lineTo(g.x, g.y + g.r);
      ctx.lineTo(g.x - g.r * 0.8, g.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(g.x - 1, g.y - g.r * 0.45, 2, 2);
    }

    if (state.pickups.length > 0) {
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }
    for (const pk of state.pickups) {
      if (Math.abs(pk.x - cam.x) > halfW + 28 || Math.abs(pk.y - cam.y) > halfH + 28) continue;
      const col = pk.type === 'heal' ? '#22c55e' : '#38bdf8';
      const pulseR = pk.r + 3 + Math.sin(state.elapsed * 6) * 2.5;
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pk.x, pk.y, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(pk.x, pk.y, pk.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(pk.type === 'heal' ? '+' : 'M', pk.x, pk.y + 0.5);
    }

    if (state.chests.length > 0) {
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }
    for (const ch of state.chests) {
      if (Math.abs(ch.x - cam.x) > halfW + 56 || Math.abs(ch.y - cam.y) > halfH + 56) continue;
      const yOff = Math.sin(ch.bob || 0) * 4;
      ctx.drawImage(_glowChest, ch.x - 44, ch.y + yOff - 44, 88, 88);

      ctx.fillStyle = '#d97706';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.5;
      ctx.fillRect(ch.x - 14, ch.y - 12 + yOff, 28, 24);
      ctx.strokeRect(ch.x - 14, ch.y - 12 + yOff, 28, 24);
      ctx.fillText('👑', ch.x, ch.y + yOff + 1);
    }

    // 8) 터렛, 테슬라 파일런/요새, 레이저 빔 (동료 40% 반투명 · 뷰포트 컬링)
    // 테슬라 파일런 / 테슬라 요새 & 전격 연결선 (플레이어별 독립 렌더)
    for (const pl of renderPlayers) {
      const pPylons = pl.pylons;
      if (!pPylons || !pPylons.length) continue;
      const isFortress = !!(pl.evolutions && pl.evolutions.evo_fortress) || pPylons.some(py => py.isEvo);
      const pAlpha = allyAlpha(pl.id);
      ctx.save();
      ctx.globalAlpha = pAlpha;
      for (let i = 0; i < pPylons.length; i++) {
        for (let j = i + 1; j < pPylons.length; j++) {
          const a = pPylons[i];
          const b = pPylons[j];
          if (Math.max(a.x, b.x) < cam.x - halfW - 40 || Math.min(a.x, b.x) > cam.x + halfW + 40 ||
              Math.max(a.y, b.y) < cam.y - halfH - 40 || Math.min(a.y, b.y) > cam.y + halfH + 40) continue;
          const maxR = Math.max(a.linkR || 260, b.linkR || 260);
          if (distSq(a.x, a.y, b.x, b.y) <= maxR * maxR) {
            ctx.strokeStyle = isFortress ? 'rgba(56, 189, 248, 0.85)' : 'rgba(250, 204, 21, 0.78)';
            ctx.lineWidth = isFortress ? 7.0 : 3.2;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            const segs = 5;
            for (let s = 1; s < segs; s++) {
              const frac = s / segs;
              ctx.lineTo(
                a.x + (b.x - a.x) * frac + (Math.random() - 0.5) * (isFortress ? 14 : 10),
                a.y + (b.y - a.y) * frac + (Math.random() - 0.5) * (isFortress ? 14 : 10)
              );
            }
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
            ctx.strokeStyle = isFortress ? '#fef08a' : '#ffffff';
            ctx.lineWidth = isFortress ? 2.4 : 1.2;
            ctx.stroke();
          }
        }
      }
      const isTether = !!(pl.evolutions && pl.evolutions.evo_arc_tether);
      for (const py of pPylons) {
        if (isTether && distSq(pl.x, pl.y, py.x, py.y) <= 420 * 420 &&
            !(Math.max(pl.x, py.x) < cam.x - halfW - 20 || Math.min(pl.x, py.x) > cam.x + halfW + 20 ||
              Math.max(pl.y, py.y) < cam.y - halfH - 20 || Math.min(pl.y, py.y) > cam.y + halfH + 20)) {
          ctx.strokeStyle = '#67e8f9';
          ctx.lineWidth = 4.5;
          ctx.globalAlpha = 0.72 * pAlpha;
          ctx.beginPath();
          ctx.moveTo(pl.x, pl.y);
          ctx.lineTo(py.x, py.y);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.globalAlpha = pAlpha;
        }
        const padPy = isFortress ? 185 : 32;
        if (Math.abs(py.x - cam.x) > halfW + padPy || Math.abs(py.y - cam.y) > halfH + padPy) continue;
        if (isFortress) {
          const fortSlowR = 150 * ((pl.stats && pl.stats.areaMult) || 1);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.055)';
          ctx.strokeStyle = 'rgba(103, 232, 249, 0.30)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.arc(py.x, py.y, fortSlowR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.fillStyle = isFortress ? '#1e1b4b' : '#1b1605';
        ctx.strokeStyle = isFortress ? '#fde047' : '#facc15';
        ctx.lineWidth = isFortress ? 2.8 : 2.2;
        drawPolygon(py.x, py.y, py.r || 10, isFortress ? 6 : 4, Math.PI / 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isFortress ? '#67e8f9' : '#fef08a';
        ctx.beginPath();
        ctx.arc(py.x, py.y, isFortress ? 5.2 : 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const tr of state.turrets) {
      if (Math.abs(tr.x - cam.x) > halfW + 40 || Math.abs(tr.y - cam.y) > halfH + 40) continue;
      ctx.save();
      ctx.globalAlpha = allyAlpha(tr.ownerId);
      if (tr.isTacticalBeacon) {
        const bRad = tr.buffRadius || 185;
        ctx.fillStyle = 'rgba(52, 211, 153, 0.05)';
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.25)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, bRad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = tr.isTacticalBeacon ? '#052e16' : (tr.isEvo ? '#2b1904' : '#10224f');
      ctx.strokeStyle = tr.isTacticalBeacon ? '#34d399' : (tr.isEvo ? '#ffd166' : '#60a5fa');
      ctx.lineWidth = (tr.isEvo || tr.isTacticalBeacon) ? 2.6 : 2;
      drawPolygon(tr.x, tr.y, (tr.isEvo || tr.isTacticalBeacon) ? 13 : 11, 6, 0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = tr.isTacticalBeacon ? '#6ee7b7' : (tr.isEvo ? '#fde047' : '#93c5fd');
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, (tr.isEvo || tr.isTacticalBeacon) ? 4.8 : 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const bm of state.beams) {
      if (Math.max(bm.x1, bm.x2) < cam.x - halfW - 50 || Math.min(bm.x1, bm.x2) > cam.x + halfW + 50 ||
          Math.max(bm.y1, bm.y2) < cam.y - halfH - 50 || Math.min(bm.y1, bm.y2) > cam.y + halfH + 50) continue;
      const ratio = bm.life / bm.maxLife;
      const bAlpha = allyAlpha(bm.ownerId);
      ctx.save();
      ctx.globalAlpha = bm.color ? bAlpha * (0.4 + ratio * 0.5) : bAlpha;
      ctx.lineCap = 'round';
      ctx.strokeStyle = bm.color || (bm.isEvo ? `rgba(253, 224, 71, ${0.4 + ratio * 0.5})` : `rgba(244, 63, 94, ${0.35 + ratio * 0.5})`);
      ctx.lineWidth = bm.width * (0.7 + ratio * 0.4);
      ctx.beginPath();
      ctx.moveTo(bm.x1, bm.y1);
      ctx.lineTo(bm.x2, bm.y2);
      ctx.stroke();
      ctx.globalAlpha = bAlpha;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = bm.width * 0.35;
      ctx.beginPath();
      ctx.moveTo(bm.x1, bm.y1);
      ctx.lineTo(bm.x2, bm.y2);
      ctx.stroke();
      ctx.restore();
    }

    // 9) 다층 디자인 적 & 보스
    for (const e of state.enemies) {
      if (Math.abs(e.x - cam.x) > halfW + 65 || Math.abs(e.y - cam.y) > halfH + 65) continue;
      drawEnemyEntity(e, p);
    }

    // 9-b) 🪝 블러드 바인더(evo_blood_binder) 결박 사슬 링크 렌더링 (_bindGroupsBuf 재사용 + 단일 stroke 배칭)
    if ((state._hasActiveBinds || state.isCoop) && state.enemies.length > 1) {
      for (const arr of _bindGroupsBuf.values()) arr.length = 0;
      const nowRenderT = state.elapsed || 0;
      let anyActiveBind = false;
      for (let ei = 0; ei < state.enemies.length; ei++) {
        const e = state.enemies[ei];
        if (!e.dead && e.bindGroupId && (e.bindUntil || 0) > nowRenderT) {
          let arr = _bindGroupsBuf.get(e.bindGroupId);
          if (!arr) { arr = []; _bindGroupsBuf.set(e.bindGroupId, arr); }
          arr.push(e);
          anyActiveBind = true;
        }
      }
      if (anyActiveBind) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 42, 133, 0.72)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        for (const grp of _bindGroupsBuf.values()) {
          if (grp.length < 2) continue;
          const root = grp[0];
          for (let gi = 1; gi < grp.length; gi++) {
            const targetE = grp[gi];
            if (Math.max(root.x, targetE.x) < cam.x - halfW - 40 || Math.min(root.x, targetE.x) > cam.x + halfW + 40 ||
                Math.max(root.y, targetE.y) < cam.y - halfH - 40 || Math.min(root.y, targetE.y) > cam.y + halfH + 40) continue;
            ctx.moveTo(root.x, root.y);
            ctx.lineTo(targetE.x, targetE.y);
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else if (!state.isCoop) {
        state._hasActiveBinds = false;
      }
    }

    // 10) 모든 플레이어별 분신/드론/위습/오비탈 & 플레이어 코어
    // 10-a) 협동 근접 팀워크 오라 (CO-OP LINK · 240px 이내 생존 동료 간 에너지 링크)
    if (state.isCoop && renderPlayers.length > 1) {
      const linkR = CONFIG.COOP_LINK_RADIUS || 240;
      const linkR2 = linkR * linkR;
      ctx.save();
      for (let i = 0; i < renderPlayers.length; i++) {
        const a = renderPlayers[i];
        if (!a || a.downed || a.eliminated || a.disconnected) continue;
        for (let j = i + 1; j < renderPlayers.length; j++) {
          const b = renderPlayers[j];
          if (!b || b.downed || b.eliminated || b.disconnected) continue;
          const d2 = distSq(a.x, a.y, b.x, b.y);
          if (d2 <= linkR2) {
            const strength = 1 - Math.sqrt(d2) / linkR;
            ctx.strokeStyle = state.fever.active > 0
              ? `rgba(255, 209, 102, ${0.28 + strength * 0.32})`
              : `rgba(0, 240, 255, ${0.24 + strength * 0.28})`;
            ctx.lineWidth = 2.0;
            ctx.setLineDash([7, 6]);
            ctx.lineDashOffset = -state.elapsed * 32;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    for (const pl of renderPlayers) {
      if (pl.eliminated || pl.disconnected) continue;
      const aMul = allyAlpha(pl.id);
      if (!pl.downed) {
        ctx.save();
        ctx.globalAlpha = aMul;

        const isMirrorEvo = !!(pl.evolutions && pl.evolutions.evo_mirror);
        for (const cl of (pl.clones || [])) {
          if (isMirrorEvo || cl.isEvo) {
            ctx.strokeStyle = 'rgba(103, 232, 249, 0.75)';
            ctx.lineWidth = 1.8;
            drawPolygon(cl.x, cl.y, pl.r * 1.25, 4, -state.elapsed * 2.5);
            ctx.stroke();
          }
          ctx.fillStyle = (isMirrorEvo || cl.isEvo) ? 'rgba(240, 171, 252, 0.52)' : 'rgba(168, 85, 247, 0.45)';
          ctx.strokeStyle = (isMirrorEvo || cl.isEvo) ? '#67e8f9' : '#d8b4fe';
          ctx.lineWidth = (isMirrorEvo || cl.isEvo) ? 2.1 : 1.6;
          drawPolygon(cl.x, cl.y, pl.r * 0.9, 4, state.elapsed * 2);
          ctx.fill();
          ctx.stroke();
        }

        const isSwarm = !!(pl.evolutions && pl.evolutions.evo_swarm);
        for (const d of (pl.drones || [])) {
          const evoD = isSwarm || d.isEvo;
          ctx.fillStyle = '#18102b';
          ctx.strokeStyle = evoD ? '#ffd166' : '#c084fc';
          ctx.lineWidth = 2;
          drawPolygon(d.x, d.y, 7, 4, (d.angle || 0) * 2.5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(d.x, d.y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }

        const isBliz = !!(pl.evolutions && pl.evolutions.evo_blizzard);
        for (const w of (pl.wisps || [])) {
          const evoW = isBliz || w.isEvo;
          ctx.fillStyle = evoW ? 'rgba(165, 243, 252, 0.30)' : 'rgba(103, 232, 249, 0.22)';
          ctx.strokeStyle = evoW ? '#ffffff' : '#67e8f9';
          ctx.lineWidth = 2;
          drawPolygon(w.x, w.y, evoW ? 9.5 : 7, 6, state.elapsed * 3.2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(w.x, w.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }

        // 🛰️ 오버 센티널 / 하이퍼 세라핌 렌더링
        const isSeraph = !!(pl.evolutions && pl.evolutions.evo_hyper_sentinel);
        for (const sn of (pl.sentinels || [])) {
          const evoS = isSeraph || sn.isEvo;
          ctx.fillStyle = evoS ? 'rgba(255, 209, 102, 0.32)' : 'rgba(250, 204, 21, 0.24)';
          ctx.strokeStyle = evoS ? '#fff5cc' : '#facc15';
          ctx.lineWidth = evoS ? 2.4 : 1.9;
          drawPolygon(sn.x, sn.y, evoS ? 10 : 7.8, 3, (sn.angle || 0) * 2.2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = evoS ? '#fde047' : '#ffffff';
          ctx.beginPath();
          ctx.arc(sn.x, sn.y, evoS ? 3.4 : 2.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // 🦇 블러드 서번트 / 🧛 뱀파이어 로드 편대 / 👹 블러드 베히모스 렌더링
        const isVampLord = !!(pl.evolutions && pl.evolutions.evo_vampire_swarm);
        const isBehemothPl = !!(pl.evolutions && pl.evolutions.evo_blood_behemoth);
        for (const bt of (pl.bats || [])) {
          if (bt.isBehemoth || isBehemothPl) {
            ctx.save();
            ctx.translate(bt.x, bt.y);
            ctx.rotate(Math.sin(state.elapsed * 5) * 0.14);
            ctx.fillStyle = 'rgba(225, 29, 72, 0.35)';
            ctx.beginPath();
            ctx.arc(0, 0, 26, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#be123c';
            ctx.strokeStyle = '#fda4af';
            ctx.lineWidth = 2.6;
            drawPolygon(0, 0, 18, 6, 0);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#ffe4e6';
            drawPolygon(0, 0, 7.5, 3, -Math.PI / 2);
            ctx.fill();
            ctx.restore();
            continue;
          }
          const evoB = isVampLord || bt.isEvo;
          const flap = Math.sin(state.elapsed * 18 + (bt.angle || 0)) * (evoB ? 5.5 : 4.2);
          ctx.save();
          ctx.translate(bt.x, bt.y);
          ctx.fillStyle = evoB ? '#ff2a85' : '#f43f5e';
          ctx.strokeStyle = evoB ? '#ffe4e6' : '#fda4af';
          ctx.lineWidth = evoB ? 1.8 : 1.4;
          ctx.beginPath();
          ctx.moveTo(0, -3);
          ctx.lineTo(evoB ? 10 : 7.5, -2 + flap);
          ctx.lineTo(3, 3);
          ctx.lineTo(0, 4.5);
          ctx.lineTo(-3, 3);
          ctx.lineTo(evoB ? -10 : -7.5, -2 + flap);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        const pOrbs = pl.orbitals || [];
        if (pOrbs.length > 0 && pl.upgrades && (pl.upgrades.orbital || 0) > 0) {
          const orbLv = pl.upgrades.orbital || 0;
          const isEvo = !!(pl.evolutions && pl.evolutions.evo_sawstorm);
          const orbArea = (pl.stats && pl.stats.areaMult) || 1;
          const orbMeleeArea = (pl.stats && pl.stats.meleeAreaMult) || 1;
          const orbScale = Math.min(1.35, 1 + Math.max(0, orbArea - 1) * 0.5 + Math.max(0, orbMeleeArea - 1));
          const dist1 = (isEvo ? 64 : (58 + orbLv * 4)) * orbScale;
          ctx.strokeStyle = isEvo ? 'rgba(255, 209, 102, 0.16)' : 'rgba(0, 240, 255, 0.14)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(pl.x, pl.y, dist1, 0, Math.PI * 2);
          ctx.stroke();
          if (isEvo) {
            ctx.beginPath();
            ctx.arc(pl.x, pl.y, 102 * orbScale, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        for (const orb of pOrbs) {
          ctx.fillStyle = orb.isEvo ? '#ffd166' : '#00f0ff';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          drawPolygon(orb.x, orb.y, orb.r || 8.5, orb.isEvo ? 6 : 4, (orb.angle || 0) * 5);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      drawPlayerCore(pl);
    }

    // 11) 탄환 (속도선 꼬리 + 혈창 / 빙창 / 프리즘 / 미니건 + 발광 코어 · 동료 40% 반투명 · 뷰포트 컬링)
    for (const b of state.bullets) {
      if (Math.abs(b.x - cam.x) > halfW + 40 || Math.abs(b.y - cam.y) > halfH + 40) continue;
      const col = b.color || '#00f0ff';
      const bAlpha = allyAlpha(b.ownerId);
      ctx.globalAlpha = bAlpha;
      if (b.kind === 'lance' || b.kind === 'icicle') {
        ctx.save();
        const ang = Math.atan2(b.vy, b.vx);
        const isIcicle = b.kind === 'icicle';
        const len = isIcicle ? (b.isGlacierShard ? 14 : (b.isEvo ? 32 : 24)) : (b.isEvo ? 36 : 26);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(len * 0.65, 0);
        ctx.lineTo(-len * 0.55, -b.r * 0.72);
        ctx.lineTo(-len * 0.35, 0);
        ctx.lineTo(-len * 0.55, b.r * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = isIcicle ? '#ffffff' : '#ffe4e6';
        ctx.fillRect(-len * 0.25, -1.6, len * 0.7, 3.2);
        ctx.restore();
      } else if (b.kind === 'katana_wave' || b.kind === 'blood_wave') {
        ctx.save();
        const ang = Math.atan2(b.vy, b.vx);
        const rad = Math.max(12, b.r || 16);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.strokeStyle = col;
        ctx.lineWidth = b.isEvo ? 7 : 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-rad * 0.35, 0, rad, -1.05, 1.05);
        ctx.stroke();
        ctx.strokeStyle = b.kind === 'blood_wave' ? '#ffe4e6' : '#ffffff';
        ctx.lineWidth = b.isEvo ? 2.8 : 2.0;
        ctx.stroke();
        ctx.restore();
      } else if (b.kind === 'photon_arrow') {
        ctx.save();
        const ang = Math.atan2(b.vy, b.vx);
        const len = b.isEvo ? 24 : 18;
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.strokeStyle = col;
        ctx.lineWidth = b.isEvo ? 4.2 : 3.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-len * 0.65, 0);
        ctx.lineTo(len * 0.55, 0);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(len * 0.72, 0);
        ctx.lineTo(len * 0.15, -3.5);
        ctx.lineTo(len * 0.15, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (b.kind === 'boomerang' || b.kind === 'soul_scythe') {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(state.elapsed * (b.isEvo ? 18 : 13));
        ctx.strokeStyle = col;
        ctx.lineWidth = b.isEvo ? 4.2 : 3.2;
        ctx.lineCap = 'round';
        if (b.isEvo) {
          ctx.beginPath();
          ctx.arc(0, 0, b.r * 0.85, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          drawPolygon(0, 0, b.r * 0.52, 4, 0);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, b.r * 0.9, -1.1, 1.1);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, b.r * 0.9, -0.75, 0.75);
          ctx.stroke();
        }
        ctx.restore();
      } else if (b.kind === 'rail') {
        ctx.save();
        const ang = Math.atan2(b.vy, b.vx);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.strokeStyle = col;
        ctx.lineWidth = 5.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-28, 0);
        ctx.lineTo(14, 0);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-20, 0);
        ctx.lineTo(14, 0);
        ctx.stroke();
        ctx.restore();
      } else if (b.kind === 'ricochet') {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(state.elapsed * (b.isEvo ? 22 : 16));
        ctx.fillStyle = b.isEvo ? 'rgba(103, 232, 249, 0.28)' : 'rgba(0, 240, 255, 0.22)';
        ctx.strokeStyle = b.isEvo ? '#67e8f9' : '#00f0ff';
        ctx.lineWidth = b.isEvo ? 3.2 : 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, b.r * 1.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        drawPolygon(0, 0, b.r * 0.72, b.isEvo ? 4 : 3, 0);
        ctx.stroke();
        ctx.restore();
      } else if (b.kind === 'revolver') {
        ctx.save();
        const ang = Math.atan2(b.vy, b.vx);
        const isFin = !!b.isFinisher;
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.strokeStyle = isFin ? '#fde047' : col;
        ctx.lineWidth = isFin ? 5.2 : 3.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(isFin ? -26 : -18, 0);
        ctx.lineTo(isFin ? 12 : 9, 0);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = isFin ? 2.2 : 1.4;
        ctx.beginPath();
        ctx.moveTo(isFin ? -16 : -10, 0);
        ctx.lineTo(isFin ? 12 : 9, 0);
        ctx.stroke();
        if (isFin) {
          ctx.fillStyle = '#fef08a';
          drawPolygon(10, 0, 5.2, 4, 0);
          ctx.fill();
        }
        ctx.restore();
      } else if (b.kind === 'solar_javelin') {
        ctx.save();
        const ang = Math.atan2(b.vy, b.vx);
        const len = Math.max(38, b.r * 3.2);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, b.r * 1.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = Math.max(5, b.r * 0.65);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-len * 0.7, 0);
        ctx.lineTo(len * 0.6, 0);
        ctx.stroke();
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.moveTo(len * 0.85, 0);
        ctx.lineTo(len * 0.15, -b.r * 0.65);
        ctx.lineTo(len * 0.15, b.r * 0.65);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (b.kind === 'reflected') {
        ctx.fillStyle = '#fef08a';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.2;
        drawPolygon(b.x, b.y, b.r * 1.25, 4, state.elapsed * 12);
        ctx.fill();
        ctx.stroke();
      } else if (b.kind === 'ignis' || b.kind === 'solar_flare') {
        const isSolar = b.kind === 'solar_flare';
        ctx.strokeStyle = isSolar ? '#fb923c' : '#f97316';
        ctx.globalAlpha = bAlpha * 0.68;
        ctx.lineWidth = Math.max(3, b.r * (isSolar ? 1.65 : 1.35));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - b.vx * (isSolar ? 0.050 : 0.036), b.y - b.vy * (isSolar ? 0.050 : 0.036));
        ctx.stroke();
        ctx.globalAlpha = bAlpha;

        if (isSolar) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r * 1.38, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = isSolar ? '#fde047' : '#fb923c';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 0.55, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const tailScale = b.kind === 'homing' || b.kind === 'cluster' ? 0.042 : (b.kind === 'minigun' ? 0.036 : 0.026);
        ctx.strokeStyle = col;
        ctx.globalAlpha = bAlpha * 0.55;
        ctx.lineWidth = Math.max(2, b.r * 1.3);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - b.vx * tailScale, b.y - b.vy * tailScale);
        ctx.stroke();
        ctx.globalAlpha = bAlpha;

        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    for (const eb of state.eBullets) {
      if (Math.abs(eb.x - cam.x) > halfW + 30 || Math.abs(eb.y - cam.y) > halfH + 30) continue;
      const col = eb.color || '#ff2a85';
      // 고대비 위험 탄환: 옅은 붉은 헤일로 + 짙은 검붉은 외곽 링 + 밝은 코어 + 흰 중심점
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.r * 1.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.fillStyle = col;
      ctx.strokeStyle = '#1a0410';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.r + 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, Math.max(1.8, eb.r * 0.42), 0, Math.PI * 2);
      ctx.fill();
    }

    // 12) 시각 이펙트 (동료 무기 이펙트 40% 반투명 · 뷰포트 컬링)
    for (const ef of state.effects) {
      if (ef.x !== undefined && ef.x1 === undefined && !ef.points) {
        const pad = Math.max(ef.maxR || ef.r || 60, 80);
        const padY = ef.type === 'ion_beam' ? 400 : (ef.type === 'meteor_drop' ? 300 : (ef.type === 'thunder' ? 280 : pad));
        if (Math.abs(ef.x - cam.x) > halfW + pad || Math.abs(ef.y - cam.y) > halfH + padY) continue;
      } else if (ef.x1 !== undefined) {
        if (Math.max(ef.x1, ef.x2) < cam.x - halfW - 60 || Math.min(ef.x1, ef.x2) > cam.x + halfW + 60 ||
            Math.max(ef.y1, ef.y2) < cam.y - halfH - 60 || Math.min(ef.y1, ef.y2) > cam.y + halfH + 60) continue;
      }
      const progress = 1 - ef.life / ef.maxLife;
      const alpha = clamp(ef.life / ef.maxLife, 0, 1) * allyAlpha(ef.ownerId);

      if (ef.type === 'lightning' && ef.points) {
        ctx.save();
        ctx.strokeStyle = ef.color || '#38bdf8';
        ctx.globalAlpha = alpha;
        ctx.lineWidth = (ef.width || 2.5) * 1.8;
        ctx.beginPath();
        ef.points.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x + (Math.random() - 0.5) * 10, pt.y + (Math.random() - 0.5) * 10);
        });
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = (ef.width || 2.5) * 0.6;
        ctx.stroke();
        ctx.restore();
      } else if (ef.type === 'thunder') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(ef.x, ef.y - 260);
        ctx.lineTo(ef.x - 10, ef.y - 120);
        ctx.lineTo(ef.x + 8, ef.y - 50);
        ctx.lineTo(ef.x, ef.y);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = 'rgba(254, 240, 138, 0.30)';
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (ef.type === 'whip_lash') {
        ctx.save();
        ctx.globalAlpha = alpha;
        const mx = (ef.x1 + ef.x2) * 0.5;
        const my = (ef.y1 + ef.y2) * 0.5;
        const dx = ef.x2 - ef.x1;
        const dy = ef.y2 - ef.y1;
        const dlen = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / dlen;
        const ny = dx / dlen;
        const bend = Math.sin(progress * Math.PI) * (ef.isEvo ? 22 : 15);
        ctx.strokeStyle = ef.color || '#00f0ff';
        ctx.lineWidth = (ef.isEvo ? 12 : 8) * (1 - progress * 0.35);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ef.x1, ef.y1);
        ctx.quadraticCurveTo(mx + nx * bend, my + ny * bend, ef.x2, ef.y2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = ef.isEvo ? 4.2 : 2.6;
        ctx.stroke();
        ctx.restore();
      } else if (ef.type === 'ion_beam') {
        ctx.save();
        ctx.globalAlpha = alpha;
        const bw = (ef.isEvo ? 46 : 30) * (1 - progress * 0.45);
        ctx.fillStyle = ef.color === '#fde047' ? 'rgba(253, 224, 71, 0.32)' : 'rgba(56, 189, 248, 0.32)';
        ctx.fillRect(ef.x - bw * 0.5, ef.y - 380, bw, 380);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ef.x - bw * 0.18, ef.y - 380, bw * 0.36, 380);
        ctx.strokeStyle = ef.color || '#38bdf8';
        ctx.lineWidth = ef.isEvo ? 4 : 2.8;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.r * (0.45 + progress * 0.6), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (ef.type === 'slash') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ef.color || '#00f0ff';
        ctx.lineWidth = ef.isEvo ? 11 : 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.r * (0.82 + progress * 0.22), ef.angle - ef.arc, ef.angle + ef.arc);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = ef.isEvo ? 4 : 2.5;
        ctx.stroke();
        ctx.restore();
      } else if (ef.type === 'flame_cone') {
        const R = Math.max(24, ef.r || 120);
        if (Math.abs(ef.x - cam.x) > halfW + R + 40 || Math.abs(ef.y - cam.y) > halfH + R + 40) continue;
        const halfA = ef.arc || 0.42;
        const isEvo = !!ef.isEvo;
        const flT = (state.elapsed || 0) * 26 + (ef.angle || 0) * 3.7;
        const visAlpha = clamp(alpha * 1.15, 0, 1);
        const puffSprite = isEvo ? _flamePuffEvo : _flamePuffNormal;

        ctx.save();
        ctx.translate(ef.x, ef.y);
        ctx.rotate(ef.angle || 0);
        ctx.globalCompositeOperation = 'lighter';

        // 1) 외곽 일렁이는 화염 본체 (단색 레이어 + 사전 렌더 글로우 스프라이트로 createRadialGradient 10회/프레임 제거)
        ctx.globalAlpha = visAlpha * 0.48;
        ctx.fillStyle = isEvo ? '#0ea5e9' : '#ea580c';
        ctx.beginPath();
        ctx.moveTo(8, -4);
        const tongues = 7;
        for (let k = 0; k <= tongues * 2; k++) {
          const u = k / (tongues * 2);
          const a = -halfA + u * halfA * 2;
          const isTip = (k % 2 === 1);
          const wave = Math.sin(flT + k * 2.15 + progress * 5.0);
          const edgeFade = 1 - Math.abs(u - 0.5) * 0.36;
          const lenMult = (isTip ? (0.94 + wave * 0.11) : (0.72 + wave * 0.08)) * edgeFade;
          const rad = R * lenMult;
          ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.lineTo(8, 4);
        ctx.closePath();
        ctx.fill();

        // 2) 사전 렌더된 라디얼 글로우 화염구 7개 (Zero-allocation drawImage)
        const puffCount = 7;
        for (let pi = 0; pi < puffCount; pi++) {
          const frac = (pi + 0.35 + progress * 0.9) / (puffCount + 0.25);
          if (frac <= 0.02 || frac >= 1.02) continue;
          const lane = ((pi % 3) - 1) * 0.55 + Math.sin(flT * 0.65 + pi * 2.4) * 0.24;
          const pa = clamp(lane, -0.92, 0.92) * halfA;
          const pd = 14 + frac * (R - 18);
          const px = Math.cos(pa) * pd;
          const py = Math.sin(pa) * pd;
          const pr = Math.max(9, (0.14 + frac * 0.27) * R * Math.sin(halfA) * 1.15);
          ctx.globalAlpha = Math.sin(clamp(frac, 0, 1) * Math.PI) * visAlpha * 0.82;
          ctx.drawImage(puffSprite, px - pr, py - pr, pr * 2, pr * 2);
        }

        // 3) 노즐 직후 고온 백열 코어 제트
        const coreR = R * 0.50;
        const coreArc = halfA * 0.50;
        ctx.globalAlpha = visAlpha * 0.78;
        ctx.fillStyle = isEvo ? '#e0f2fe' : '#fef08a';
        ctx.beginPath();
        ctx.moveTo(6, -2.5);
        for (let ck = 0; ck <= 8; ck++) {
          const cu = ck / 8;
          const ca = -coreArc + cu * coreArc * 2;
          const cw = (ck % 2 === 1 ? 1.0 : 0.78) + Math.sin(flT * 1.3 + ck * 1.9) * 0.09;
          const cr = coreR * cw * (1 - Math.abs(cu - 0.5) * 0.3);
          ctx.lineTo(Math.cos(ca) * cr, Math.sin(ca) * cr);
        }
        ctx.lineTo(6, 2.5);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      } else if (ef.type === 'frost_cone') {
        const waveR = ef.r * (0.25 + progress * 0.75);
        ctx.save();
        ctx.globalAlpha = alpha * 0.34;
        ctx.fillStyle = ef.color || '#67e8f9';
        ctx.beginPath();
        ctx.moveTo(ef.x, ef.y);
        ctx.arc(ef.x, ef.y, waveR, ef.angle - ef.arc, ef.angle + ef.arc);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = alpha * 0.90;
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, waveR, ef.angle - ef.arc, ef.angle + ef.arc);
        ctx.stroke();
        ctx.restore();
      } else if (ef.type === 'quake_line') {
        const dx = ef.x2 - ef.x1;
        const dy = ef.y2 - ef.y1;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const curFrac = Math.min(1, 0.35 + progress * 1.15);
        const ex = ef.x1 + dx * curFrac;
        const ey = ef.y1 + dy * curFrac;
        ctx.save();
        ctx.globalAlpha = alpha * 0.28;
        ctx.strokeStyle = ef.color || '#38bdf8';
        ctx.lineWidth = Math.max(18, (ef.r || 26) * 2);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ef.x1, ef.y1);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ef.isEvo ? '#fde047' : '#7dd3fc';
        ctx.lineWidth = ef.isEvo ? 7.5 : 5.0;
        ctx.beginPath();
        ctx.moveTo(ef.x1, ef.y1);
        const segs = 7;
        for (let s = 1; s < segs; s++) {
          const f = (s / segs) * curFrac;
          const jag = (s % 2 === 0 ? 1 : -1) * (ef.isEvo ? 11 : 7);
          ctx.lineTo(ef.x1 + dx * f + nx * jag, ef.y1 + dy * f + ny * jag);
        }
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = ef.isEvo ? 2.8 : 1.8;
        ctx.stroke();
        ctx.restore();
      } else if (ef.type === 'meteor_drop') {
        const dropFrac = clamp(progress, 0, 1);
        const startX = ef.x + 155;
        const startY = ef.y - 285;
        const curX = startX + (ef.x - startX) * dropFrac;
        const curY = startY + (ef.y - startY) * dropFrac;
        ctx.save();
        // 착탄 예정 지점 화염 링
        ctx.globalAlpha = (0.35 + dropFrac * 0.55) * allyAlpha(ef.ownerId);
        ctx.strokeStyle = ef.isEvo ? '#fde047' : '#fb923c';
        ctx.lineWidth = ef.isEvo ? 2.6 : 1.8;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.r * (0.45 + dropFrac * 0.55), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        // 사선 유성 꼬리 + 본체
        ctx.globalAlpha = allyAlpha(ef.ownerId);
        ctx.strokeStyle = ef.isEvo ? '#fde047' : '#fb923c';
        ctx.lineWidth = ef.isEvo ? 13 : 8.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(curX, curY);
        ctx.lineTo(curX + 46, curY - 84);
        ctx.stroke();
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.arc(curX, curY, ef.isEvo ? 11 : 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (ef.type === 'blood_spike') {
        const spikeProg = clamp(progress * 2.2, 0, 1);
        const rad = ef.r || 60;
        ctx.save();
        ctx.globalAlpha = alpha * 0.88;
        ctx.fillStyle = ef.isEvo ? 'rgba(244, 63, 94, 0.24)' : 'rgba(225, 29, 72, 0.20)';
        ctx.strokeStyle = ef.color || '#f43f5e';
        ctx.lineWidth = ef.isEvo ? 3.2 : 2.2;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, rad * (0.4 + 0.6 * spikeProg), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 중앙 및 좌우 3개의 핏빛 결정 가시 솟구침
        const spikeCount = ef.isEvo ? 5 : 3;
        for (let si = 0; si < spikeCount; si++) {
          const offsetFrac = spikeCount === 3 ? (si - 1) * 0.36 : ((si - 2) * 0.26);
          const sx = ef.x + rad * offsetFrac;
          const sy = ef.y + Math.abs(offsetFrac) * rad * 0.22;
          const sh = rad * (0.72 - Math.abs(offsetFrac) * 0.35) * spikeProg;
          const sw = Math.max(5, rad * 0.14);
          ctx.fillStyle = si === Math.floor(spikeCount / 2) ? '#ffe4e6' : (ef.color || '#f43f5e');
          ctx.strokeStyle = '#9f1239';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(sx - sw, sy + 4);
          ctx.lineTo(sx + offsetFrac * 14, sy - sh);
          ctx.lineTo(sx + sw, sy + 4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      } else if (ef.type === 'frost_beam') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ef.color || '#67e8f9';
        ctx.lineWidth = ef.isEvo ? 7 : 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ef.x1, ef.y1);
        ctx.lineTo(ef.x2, ef.y2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = ef.isEvo ? 2.4 : 1.5;
        ctx.stroke();
        ctx.restore();
      } else {
        const curR = ef.r + (ef.maxR - ef.r) * progress;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ef.color || '#00f0ff';
        ctx.lineWidth = (ef.type === 'shockwave' || ef.type === 'slam') ? 5.5 : 3;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, curR, 0, Math.PI * 2);
        ctx.stroke();
        if (ef.type === 'explosion' || ef.type === 'frost' || ef.type === 'slam') {
          ctx.fillStyle = ef.color;
          ctx.globalAlpha = alpha * 0.22;
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 13) 파티클 (원형 스파크 + 회전 기하학 파편) & 데미지 텍스트 (뷰포트 컬링)
    for (const pt of state.particles) {
      if (Math.abs(pt.x - cam.x) > halfW + 24 || Math.abs(pt.y - cam.y) > halfH + 24) continue;
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      if (pt.shape === 'shard') {
        drawPolygon(pt.x, pt.y, pt.r, 3, pt.rot || 0);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ft of state.floatTexts) {
      // 협동 모드: 동료의 일반 데미지 숫자는 숨겨 내 탄막 회피 시야 확보
      if (state.isCoop && ft.isNormalDmg && ft.ownerId !== state.localPlayerId) continue;
      if (Math.abs(ft.x - cam.x) > halfW + 60 || Math.abs(ft.y - cam.y) > halfH + 40) continue;
      const ratio = clamp(ft.life / ft.maxLife, 0, 1);
      const pop = ft.isCrit ? (1 + Math.sin(ratio * Math.PI) * 0.35) : 1;
      ctx.globalAlpha = ratio;
      ctx.font = getFloatFont(Math.round(ft.size * pop));
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // 14) 화면 밖 주요 목표 방향 화살표 (Zero-allocation)
    for (let ci = 0; ci < state.chests.length; ci++) {
      const ch = state.chests[ci];
      if (Math.abs(ch.x - cam.x) > halfW - 55 || Math.abs(ch.y - cam.y) > halfH - 55) {
        const a = Math.atan2(ch.y - p.y, ch.x - p.x);
        ctx.fillStyle = '#ffd166';
        drawPolygon(p.x + Math.cos(a) * 105, p.y + Math.sin(a) * 105, 8.5, 3, a);
        ctx.fill();
      }
    }
    for (let fi = 0; fi < state.fieldObjects.length; fi++) {
      const fo = state.fieldObjects[fi];
      if (Math.abs(fo.x - cam.x) > halfW - 55 || Math.abs(fo.y - cam.y) > halfH - 55) {
        const a = Math.atan2(fo.y - p.y, fo.x - p.x);
        ctx.fillStyle = fo.type === 'red_altar' ? '#ff3b5c' : '#00f0ff';
        drawPolygon(p.x + Math.cos(a) * 105, p.y + Math.sin(a) * 105, 8.5, 3, a);
        ctx.fill();
      }
    }

    // 14-a) 보스 출현 직후 2.2초 플레이어 주변 방향 가이드 화살촉
    if ((state.bossIntroArrowTimer || 0) > 0 && p && !p.downed && !p.eliminated) {
      const introBoss = (state._activeBoss && !state._activeBoss.dead) ? state._activeBoss : state.enemies.find(e => e.isBoss && !e.dead);
      if (introBoss) {
        const ba = Math.atan2(introBoss.y - p.y, introBoss.x - p.x);
        const pulse = 0.65 + 0.35 * Math.sin(state.elapsed * 16);
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.fillStyle = introBoss.isFinal ? '#ffd166' : '#ff2a85';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        drawPolygon(p.x + Math.cos(ba) * 88, p.y + Math.sin(ba) * 88, 12.5, 3, ba);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 14-b-0) 테스트용 터치/클릭 이동 목표 지점 네온 타겟 & 경로 표시 (월드 좌표계)
    if (saveData.tapMoveEnabled && tapMove.active && state.mode === 'playing' && p && !p.downed && !p.eliminated) {
      const tx = tapMove.x;
      const ty = tapMove.y;
      const pulse = (state.elapsed * 2.2) % 1;
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.34)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = `rgba(0, 240, 255, ${(1 - pulse) * 0.78})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tx, ty, 8 + pulse * 18, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(0, 240, 255, 0.9)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(tx, ty, 7, 0, Math.PI * 2);
      ctx.moveTo(tx - 11, ty); ctx.lineTo(tx - 4, ty);
      ctx.moveTo(tx + 4, ty); ctx.lineTo(tx + 11, ty);
      ctx.moveTo(tx, ty - 11); ctx.lineTo(tx, ty - 4);
      ctx.moveTo(tx, ty + 4); ctx.lineTo(tx, ty + 11);
      ctx.stroke();

      ctx.fillStyle = '#a5f3fc';
      ctx.beginPath();
      ctx.arc(tx, ty, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();

    // 14-b) 협동 모드 화면 밖 동료 가장자리 화살표 (P1/P2/P3 색상 · 체력바 · 다운 & SOS 강조)
    if (state.isCoop) {
      const marginX = Math.max(42, w * 0.06);
      const marginY = Math.max(66, h * 0.10);
      const maxDx = w / 2 - marginX;
      const maxDy = h / 2 - marginY;
      for (const ally of renderPlayers) {
        if (ally.id === state.localPlayerId || ally.disconnected || ally.eliminated) continue;
        const sx = (ally.x - cam.x) * cam.zoom + w / 2;
        const sy = (ally.y - cam.y) * cam.zoom + h / 2;
        if (sx >= 24 && sx <= w - 24 && sy >= 24 && sy <= h - 24) continue;

        const vx = sx - w / 2;
        const vy = sy - h / 2;
        const ang = Math.atan2(vy, vx);
        const scaleEdge = Math.min(
          Math.abs(vx) > 0.001 ? maxDx / Math.abs(vx) : Infinity,
          Math.abs(vy) > 0.001 ? maxDy / Math.abs(vy) : Infinity
        );
        const ex = w / 2 + vx * scaleEdge;
        const ey = h / 2 + vy * scaleEdge;
        const isSos = ally.downed && (ally.sosPingTimer || 0) > 0;
        const col = ally.downed ? (isSos ? '#ffd166' : '#ff3b5c') : (ally.slotColor || CONFIG.COOP_PLAYER_COLORS[ally.id] || '#4ade80');
        const blinkDown = ally.downed && Math.floor(state.elapsed * (isSos ? 10 : 6)) % 2 === 0;
        const badgeR = isSos ? 21 : (ally.downed ? 18 : 14);

        ctx.save();
        if (isSos) {
          const wave = (state.elapsed * 2.2) % 1;
          ctx.strokeStyle = `rgba(255, 59, 92, ${(1 - wave) * 0.9})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(ex, ey, badgeR + wave * 24, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.globalAlpha = blinkDown ? 0.68 : 0.98;
        ctx.fillStyle = isSos ? '#ff3b5c' : col;
        drawPolygon(ex + Math.cos(ang) * (badgeR + 6), ey + Math.sin(ang) * (badgeR + 6), isSos ? 9.5 : 7.5, 3, ang);
        ctx.fill();

        ctx.fillStyle = ally.downed ? 'rgba(58, 10, 22, 0.94)' : 'rgba(5, 8, 20, 0.85)';
        ctx.strokeStyle = col;
        ctx.lineWidth = isSos ? 2.6 : (ally.downed ? 2.2 : 1.6);
        ctx.beginPath();
        ctx.arc(ex, ey, badgeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = isSos ? '900 10.5px sans-serif' : 'bold 10px sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(ally.downed ? `🆘${Math.ceil(ally.downTimer || 0)}` : ally.tag, ex, ey - 2);

        if (isSos) {
          const distM = Math.round(Math.hypot(ally.x - p.x, ally.y - p.y) / 10);
          ctx.font = '900 10px sans-serif';
          ctx.fillStyle = '#ffd166';
          ctx.fillText(`살려줘! ${ally.tag} ${distM}m`, ex, ey + badgeR + 11);
        } else {
          const hpPct = clamp(ally.hp / Math.max(1, ally.maxHp), 0, 1);
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.fillRect(ex - 10, ey + 6, 20, 3);
          ctx.fillStyle = ally.downed ? '#ff3b5c' : col;
          ctx.fillRect(ex - 10, ey + 6, 20 * hpPct, 3);
        }
        ctx.restore();
      }
    }

    // 14-c) 화면 밖 보스 방향 표시기 (☠ 대형 경고 화살표 + 거리 표시)
    const activeBosses = state.enemies.filter(e => e.isBoss && !e.dead);
    if (activeBosses.length > 0 && p) {
      const marginX = Math.max(46, w * 0.06);
      const topSafe = Math.max(152, h * 0.17);
      const botSafe = Math.max(92, h * 0.12);
      const cxScreen = w / 2;
      const cyScreen = (topSafe + (h - botSafe)) / 2;
      const maxDx = w / 2 - marginX;
      const maxDy = Math.max(40, (h - botSafe - topSafe) / 2);

      for (const boss of activeBosses) {
        const sx = (boss.x - cam.x) * cam.zoom + w / 2;
        const sy = (boss.y - cam.y) * cam.zoom + h / 2;
        if (sx >= 26 && sx <= w - 26 && sy >= 26 && sy <= h - 26) continue;

        const vx = sx - cxScreen;
        const vy = sy - cyScreen;
        const ang = Math.atan2(vy, vx);
        const scaleEdge = Math.min(
          Math.abs(vx) > 0.001 ? maxDx / Math.abs(vx) : Infinity,
          Math.abs(vy) > 0.001 ? maxDy / Math.abs(vy) : Infinity
        );
        const ex = cxScreen + vx * scaleEdge;
        const ey = cyScreen + vy * scaleEdge;
        const col = (boss.isFinal || boss.phase2) ? '#ffd166' : '#ff2a85';
        const pulse = 0.72 + 0.28 * Math.sin(state.elapsed * 9);
        const distM = Math.max(1, Math.round(Math.hypot(boss.x - p.x, boss.y - p.y) / 10));

        ctx.save();
        // 맥동 링
        const wave = (state.elapsed * 1.6) % 1;
        ctx.strokeStyle = boss.isFinal ? `rgba(255, 209, 102, ${(1 - wave) * 0.85})` : `rgba(255, 42, 133, ${(1 - wave) * 0.85})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(ex, ey, 19 + wave * 16, 0, Math.PI * 2);
        ctx.stroke();

        // 방향 화살촉
        ctx.globalAlpha = pulse;
        ctx.fillStyle = col;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        drawPolygon(ex + Math.cos(ang) * 25, ey + Math.sin(ang) * 25, 10, 3, ang);
        ctx.fill();
        ctx.stroke();

        // 보스 배지 원
        ctx.globalAlpha = 0.96;
        ctx.fillStyle = 'rgba(28, 6, 22, 0.92)';
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(ex, ey, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 13px sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(boss.isFinal ? '👑' : '☠️', ex, ey - 3);

        ctx.font = '900 9px sans-serif';
        ctx.fillStyle = col;
        ctx.fillText(`${distM}m`, ex, ey + 9);
        ctx.restore();
      }
    }

    // 시간 정지 & 화면 플래시
    if (state.timeStopTimer > 0) {
      ctx.fillStyle = 'rgba(103, 232, 249, 0.14)';
      ctx.fillRect(0, 0, w, h);
    }
    if (state.screenFlash && state.screenFlash.alpha > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(state.screenFlash.alpha, 0, 0.75);
      ctx.fillStyle = state.screenFlash.color;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // 모바일 가상 조이스틱
    if (drag.active && !saveData.tapMoveEnabled && state.mode === 'playing') {
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.30)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(drag.startX, drag.startY, 42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(0, 240, 255, 0.50)';
      ctx.beginPath();
      ctx.arc(drag.startX + drag.dx * 34, drag.startY + drag.dy * 34, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 미니맵 15fps 쓰로틀링 (플레이 중에만 4프레임당 1회 갱신 · 일시정지/모달 중 60fps 낭비 차단)
    if (state.mode === 'playing') {
      state._miniTick = ((state._miniTick || 0) + 1) & 3;
      if (state._miniTick === 1) renderMinimap();
    }
  }

  function renderMinimap() {
    const mw = miniCanvas.width;
    const mh = miniCanvas.height;
    const scale = mw / CONFIG.WORLD_SIZE;

    miniCtx.fillStyle = 'rgba(4, 8, 20, 0.88)';
    miniCtx.fillRect(0, 0, mw, mh);

    for (const e of state.enemies) {
      if (e.dead || e.isDecoy) continue;
      miniCtx.fillStyle = e.isBoss ? '#ff2a85' : (e.isElite ? '#ffd166' : 'rgba(255, 80, 120, 0.7)');
      const sz = e.isBoss ? 4.8 : (e.isElite ? 2.8 : 1.5);
      miniCtx.fillRect(e.x * scale - sz / 2, e.y * scale - sz / 2, sz, sz);
      if (e.isBoss) {
        const bWave = (state.elapsed * 2.2) % 1;
        miniCtx.strokeStyle = `rgba(255, 42, 133, ${1 - bWave})`;
        miniCtx.lineWidth = 1.4;
        miniCtx.beginPath();
        miniCtx.arc(e.x * scale, e.y * scale, 4 + bWave * 7, 0, Math.PI * 2);
        miniCtx.stroke();
      }
    }

    for (const fo of state.fieldObjects) {
      miniCtx.fillStyle = fo.type === 'red_altar' ? '#ff3b5c' : '#00f0ff';
      miniCtx.fillRect(fo.x * scale - 2.6, fo.y * scale - 2.6, 5.2, 5.2);
    }

    for (const ch of state.chests) {
      miniCtx.fillStyle = '#ffd166';
      miniCtx.fillRect(ch.x * scale - 2.8, ch.y * scale - 2.8, 5.6, 5.6);
    }

    const activeMini = Combat.getActivePlayers(state);
    for (const pl of activeMini) {
      if (pl.eliminated || pl.disconnected) continue;
      const isMe = pl.id === state.localPlayerId;
      miniCtx.fillStyle = pl.downed
        ? (Math.floor(state.elapsed * 6) % 2 === 0 ? '#ff3b5c' : '#ffffff')
        : (state.isCoop ? (pl.slotColor || CONFIG.COOP_PLAYER_COLORS[pl.id] || '#00f0ff') : (pl.color || '#00f0ff'));
      miniCtx.beginPath();
      miniCtx.arc(pl.x * scale, pl.y * scale, isMe ? 3.0 : 2.5, 0, Math.PI * 2);
      miniCtx.fill();
      if (isMe && state.isCoop) {
        miniCtx.strokeStyle = '#ffffff';
        miniCtx.lineWidth = 1;
        miniCtx.stroke();
      }
      if (pl.downed && (pl.sosPingTimer || 0) > 0) {
        const sWave = (state.elapsed * 2.6) % 1;
        miniCtx.strokeStyle = `rgba(255, 209, 102, ${1 - sWave})`;
        miniCtx.lineWidth = 1.6;
        miniCtx.beginPath();
        miniCtx.arc(pl.x * scale, pl.y * scale, 3 + sWave * 11, 0, Math.PI * 2);
        miniCtx.stroke();
      }
    }

    const cam = state.camera;
    const vw = (cam.w / cam.zoom) * scale;
    const vh = (cam.h / cam.zoom) * scale;
    miniCtx.strokeStyle = 'rgba(0, 240, 255, 0.42)';
    miniCtx.lineWidth = 1;
    miniCtx.strokeRect(cam.x * scale - vw / 2, cam.y * scale - vh / 2, vw, vh);
  }

  // =========================================================
  // 이벤트 바인딩
  // =========================================================
  function handleResize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    lobbyRenderedOnce = false;
    lastFrozenRenderMode = null;
    if (state) {
      state.camera.w = canvas.width;
      state.camera.h = canvas.height;
      state.camera.zoom = window.innerWidth <= 720 ? CONFIG.ZOOM_MOBILE : CONFIG.ZOOM_DESKTOP;
    }
  }
  window.addEventListener('resize', handleResize);
  handleResize();

  function triggerSosVisual(targetPlayer, remSec = null) {
    if (!state || !targetPlayer) return;
    targetPlayer.sosPingTimer = 3.2;
    Sound.play('sos');
    Combat.addEffect(state, {
      type: 'shockwave', x: targetPlayer.x, y: targetPlayer.y,
      r: 18, maxR: 210, color: '#ff3b5c', life: 0.50, maxLife: 0.50,
      ownerId: targetPlayer.id, _localOnly: true
    });
    Combat.addEffect(state, {
      type: 'ring', x: targetPlayer.x, y: targetPlayer.y,
      r: 22, maxR: 150, color: '#ffd166', life: 0.42, maxLife: 0.42,
      ownerId: targetPlayer.id, _localOnly: true
    });
    Combat.addFloatText(state, targetPlayer.x, targetPlayer.y - 34, `🆘 ${targetPlayer.tag} 살려주세요!`, '#ffd166', 15, true, { ownerId: state.localPlayerId });
    const sec = remSec !== null ? remSec : Math.ceil(targetPlayer.downTimer || 0);
    showBanner(`🆘 ${targetPlayer.tag} 구조 요청! (${sec}초 남음 · 원 안에서 부활)`, 'boss');
  }

  function triggerLocalSos() {
    if (!state || state.mode !== 'playing' || !state.isCoop) return;
    const localP = getLocalPlayer(state);
    if (!localP || !localP.downed || localP.eliminated) return;
    if ((localP.sosCd || 0) > 0) return;
    localP.sosCd = 2.5;
    const rem = Math.ceil(localP.downTimer || 0);
    if (state.isHost) {
      triggerSosVisual(localP, rem);
      handleHostNetEvent({ t: 'p_sos', id: localP.id, x: Math.round(localP.x), y: Math.round(localP.y), rem });
    } else if (Net) {
      triggerSosVisual(localP, rem);
      Net.sendEvent({ t: 'p_sos', id: state.localPlayerId });
    }
  }

  function triggerLocalSkill(slotIndex = 0) {
    if (!state || state.mode !== 'playing') return;
    const localP = getLocalPlayer(state);
    if (state.isCoop && localP && localP.downed && !localP.eliminated) {
      triggerLocalSos();
      return;
    }
    if (state.isCoop && !state.isHost) {
      if (!localP || localP.downed || localP.eliminated) return;
      const sk = localP.activeSkills && localP.activeSkills[slotIndex];
      if (sk && sk.cd > 0) return;
      if (Net) {
        const mv = getMoveInput();
        Net.sendInput(mv.dx, mv.dy, slotIndex);
      }
      // v6.3: 참가자 스킬 버튼 즉시 로컬 반응 피드백 (실제 데미지·쿨다운은 방장 확정)
      const def = sk && SKILL_MAP[sk.id];
      Sound.play(sk && sk.id === 'sk_cryostop' ? 'timestop' : 'shockwave');
      Combat.addEffect(state, {
        type: 'ring', x: localP.x, y: localP.y, r: 14, maxR: 130,
        color: (def && def.color) || '#00f0ff', life: 0.24, maxLife: 0.24,
        ownerId: localP.id, _localOnly: true
      });
      if (sk) sk.cd = Math.max(sk.cd, 0.25);
      return;
    }
    Combat.triggerActiveSkill(state, slotIndex, getLocalPlayer(state));
  }

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (!state) return;

    if (state.mode === 'evo_cutin') {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        dismissEvoCutin();
      }
      return;
    }
    if (state.mode === 'evo_choice' || (coopEvoContext && ui.evoChoiceOverlay && !ui.evoChoiceOverlay.classList.contains('hidden'))) {
      if (e.code === 'Digit1') selectEvoBranch(0);
      else if (e.code === 'Digit2') selectEvoBranch(1);
      return;
    }
    if (state.mode === 'levelup' || state.mode === 'coop_levelup') {
      if (localModalLocked) return;
      if (e.code === 'Digit1') (state.banishMode ? banishCard(0) : selectCard(0));
      else if (e.code === 'Digit2') (state.banishMode ? banishCard(1) : selectCard(1));
      else if (e.code === 'Digit3') (state.banishMode ? banishCard(2) : selectCard(2));
      else if (e.code === 'Digit4') (state.banishMode ? banishCard(3) : selectCard(3));
      else if (e.code === 'Digit5') (state.banishMode ? banishCard(4) : selectCard(4));
      else if (e.code === 'Digit6') (state.banishMode ? banishCard(5) : selectCard(5));
      else if (e.code === 'KeyR') rerollCards();
      else if (e.code === 'KeyB') toggleBanishMode();
      return;
    }
    if (state.mode === 'relic' || state.mode === 'coop_relic') {
      if (localModalLocked) return;
      if (e.code === 'Digit1') selectRelic(0);
      else if (e.code === 'Digit2') selectRelic(1);
      else if (e.code === 'Digit3') selectRelic(2);
      return;
    }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (e.code === 'Escape' && ui.settingsOverlay && !ui.settingsOverlay.classList.contains('hidden')) {
        ui.settingsOverlay.classList.add('hidden');
        return;
      }
      togglePause();
      return;
    }
    if (state.mode !== 'playing') return;

    if (e.code === 'Space') {
      e.preventDefault();
      triggerLocalSkill(0);
    }
  });

  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function screenToWorld(clientX, clientY) {
    if (!state || !state.camera) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? (canvas.width / rect.width) : 1;
    const scaleY = rect.height > 0 ? (canvas.height / rect.height) : 1;
    const sx = (clientX - rect.left) * scaleX;
    const sy = (clientY - rect.top) * scaleY;
    const cam = state.camera;
    const zoom = cam.zoom || 1;
    const margin = 18;
    return {
      x: clamp(cam.x + (sx - canvas.width * 0.5) / zoom, margin, CONFIG.WORLD_SIZE - margin),
      y: clamp(cam.y + (sy - canvas.height * 0.5) / zoom, margin, CONFIG.WORLD_SIZE - margin)
    };
  }

  function clearActiveInputs() {
    for (const k of Object.keys(keys)) keys[k] = false;
    drag.active = false;
    drag.pointerId = null;
    drag.dx = 0;
    drag.dy = 0;
    tapMove.active = false;
    tapMove.holding = false;
    tapMove.pointerId = null;
    autoAi.dx = 0;
    autoAi.dy = 0;
  }
  window.addEventListener('blur', clearActiveInputs);

  canvas.addEventListener('pointerdown', (e) => {
    if (!state || state.mode !== 'playing') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (saveData.tapMoveEnabled) {
      const wp = screenToWorld(e.clientX, e.clientY);
      if (wp) {
        tapMove.active = true;
        tapMove.holding = true;
        tapMove.pointerId = e.pointerId;
        tapMove.x = wp.x;
        tapMove.y = wp.y;
      }
      drag.active = false;
      drag.dx = 0;
      drag.dy = 0;
      return;
    }

    drag.active = true;
    drag.pointerId = e.pointerId;
    drag.startX = e.clientX;
    drag.startY = e.clientY;
    drag.currX = e.clientX;
    drag.currY = e.clientY;
    drag.dx = 0;
    drag.dy = 0;
  });

  window.addEventListener('pointermove', (e) => {
    if (saveData.tapMoveEnabled) {
      if (!tapMove.holding || e.pointerId !== tapMove.pointerId) return;
      const wp = screenToWorld(e.clientX, e.clientY);
      if (wp) {
        tapMove.x = wp.x;
        tapMove.y = wp.y;
      }
      return;
    }
    if (!drag.active || e.pointerId !== drag.pointerId) return;
    drag.currX = e.clientX;
    drag.currY = e.clientY;
    const vx = drag.currX - drag.startX;
    const vy = drag.currY - drag.startY;
    const dist = Math.hypot(vx, vy);
    const maxR = 42;
    if (dist > 4) {
      const ratio = Math.min(1, dist / maxR);
      drag.dx = (vx / dist) * ratio;
      drag.dy = (vy / dist) * ratio;
    } else {
      drag.dx = 0;
      drag.dy = 0;
    }
  });

  function endDrag(e) {
    if (tapMove.holding && e.pointerId === tapMove.pointerId) {
      tapMove.holding = false;
      tapMove.pointerId = null;
    }
    if (drag.active && e.pointerId === drag.pointerId) {
      drag.active = false;
      drag.pointerId = null;
      drag.dx = 0;
      drag.dy = 0;
    }
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  ui.btnDiffNormal.addEventListener('click', () => {
    saveData.selectedDiff = 'normal';
    persistSave();
    renderLobby();
  });
  ui.btnDiffHard.addEventListener('click', () => {
    if (!saveData.hardUnlocked) return;
    saveData.selectedDiff = 'hard';
    persistSave();
    renderLobby();
  });

  if (ui.charGrid) {
    ui.charGrid.addEventListener('click', (e) => {
      const card = e.target.closest('.char-card[data-char-id]');
      if (!card) return;
      const charId = card.dataset.charId;
      if (!CHAR_MAP[charId]) return;
      saveData.selectedChar = charId;
      persistSave();
      renderLobby();
      playUiSfx('pickup');
    });
  }

  if (ui.skinGrid) {
    ui.skinGrid.addEventListener('click', (e) => {
      const card = e.target.closest('.skin-card[data-skin-id]');
      if (!card) return;
      const sid = card.dataset.skinId;
      if (!SKIN_MAP || !SKIN_MAP[sid]) return;
      saveData.selectedSkin = sid;
      persistSave();
      renderLobby();
      playUiSfx('pickup');
    });
  }

  if (ui.skillLoadoutGrid) {
    ui.skillLoadoutGrid.addEventListener('click', (e) => {
      const card = e.target.closest('.loadout-card[data-skill-id]');
      if (!card) return;
      toggleEquipSkill(card.dataset.skillId);
    });
  }

  if (ui.lobbyStepper) {
    ui.lobbyStepper.addEventListener('click', (e) => {
      const btn = e.target.closest('.stepper-item[data-step]');
      if (!btn || lobbyStep === 'coop') return;
      const target = btn.dataset.step === 'skill' ? 'skill' : 'char';
      if (target !== lobbyStep) {
        setLobbyStep(target);
        playUiSfx('pickup');
      }
    });
  }

  if (ui.btnNextToSkill) {
    ui.btnNextToSkill.addEventListener('click', () => {
      setLobbyStep('skill');
      playUiSfx('pickup');
    });
  }
  if (ui.btnBackToChar) {
    ui.btnBackToChar.addEventListener('click', () => {
      setLobbyStep('char');
      playUiSfx('pickup');
    });
  }
  ui.btnStart.addEventListener('click', () => startGame());

  if (ui.evoCutin) {
    ui.evoCutin.addEventListener('click', () => dismissEvoCutin());
  }

  if (ui.codexTabs) {
    ui.codexTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.codex-tab-btn[data-codex-tab]');
      if (!btn) return;
      codexTab = btn.dataset.codexTab === 'reaction' ? 'reaction' : 'evo';
      const body = ui.codexOverlay && ui.codexOverlay.querySelector('.modal-scroll-body');
      if (body) body.scrollTop = 0;
      playUiSfx('pickup');
      renderCodex();
    });
  }
  if (ui.codexFilterBar) {
    ui.codexFilterBar.addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-chip[data-codex-filter]');
      if (!btn) return;
      codexFilter = btn.dataset.codexFilter || 'all';
      playUiSfx('pickup');
      renderCodex();
    });
  }
  ui.btnOpenCodex.addEventListener('click', () => { codexTab = 'evo'; codexFilter = 'all'; renderCodex(); ui.codexOverlay.classList.remove('hidden'); });
  ui.btnPauseCodex.addEventListener('click', () => { codexTab = 'evo'; codexFilter = 'all'; renderCodex(); ui.codexOverlay.classList.remove('hidden'); });
  ui.btnCodexClose.addEventListener('click', () => ui.codexOverlay.classList.add('hidden'));
  if (ui.btnCodexCloseTop) ui.btnCodexCloseTop.addEventListener('click', () => ui.codexOverlay.classList.add('hidden'));

  ui.btnReroll.addEventListener('click', rerollCards);
  if (ui.btnBanish) ui.btnBanish.addEventListener('click', toggleBanishMode);
  ui.btnPass.addEventListener('click', passLevelUp);

  ui.btnResume.addEventListener('click', togglePause);
  ui.btnRestartPause.addEventListener('click', () => { updateBestRecord(state); startGame(); });
  ui.btnLobbyPause.addEventListener('click', returnToLobby);

  ui.btnEndless.addEventListener('click', continueEndlessMode);
  ui.btnLobbyVictory.addEventListener('click', returnToLobby);

  ui.btnRestartOver.addEventListener('click', () => { if (state) updateBestRecord(state); startGame(); });
  ui.btnLobbyOver.addEventListener('click', returnToLobby);
  ui.btnPause.addEventListener('click', togglePause);

  function syncSettingsUi() {
    const ambOn = saveData.ambientEnabled !== false;
    const autoOn = !!saveData.autoMoveEnabled;
    const tapOn = !!saveData.tapMoveEnabled;

    const applyToggleBtn = (btn, active, onText, offText) => {
      if (!btn) return;
      btn.classList.toggle('active', active);
      btn.textContent = active ? onText : offText;
    };

    applyToggleBtn(ui.btnBgm, bgmEnabledState, '🎵 BGM 켜짐', '🔇 BGM 꺼짐');
    applyToggleBtn(ui.btnSetBgm, bgmEnabledState, '🎵 BGM 켜짐', '🔇 BGM 꺼짐');
    applyToggleBtn(ui.btnSfx, sfxEnabledState, '🔊 SFX 켜짐', '🔇 SFX 꺼짐');
    applyToggleBtn(ui.btnSetSfx, sfxEnabledState, '🔊 SFX 켜짐', '🔇 SFX 꺼짐');
    applyToggleBtn(ui.btnAmbient, ambOn, '✨ 배경 효과 켜짐', '✨ 배경 효과 꺼짐');
    applyToggleBtn(ui.btnSetAmbient, ambOn, '✨ 배경 효과 켜짐', '✨ 배경 효과 꺼짐');

    if (ui.btnSetAutoMove) {
      ui.btnSetAutoMove.classList.toggle('active', autoOn);
      ui.btnSetAutoMove.textContent = autoOn ? 'ON' : 'OFF';
      ui.btnSetAutoMove.setAttribute('aria-pressed', autoOn ? 'true' : 'false');
    }
    if (ui.btnSetTapMove) {
      ui.btnSetTapMove.classList.toggle('active', tapOn);
      ui.btnSetTapMove.textContent = tapOn ? 'ON' : 'OFF';
      ui.btnSetTapMove.setAttribute('aria-pressed', tapOn ? 'true' : 'false');
    }

    if (ui.autoMoveBadge) ui.autoMoveBadge.classList.toggle('hidden', !autoOn);
    if (ui.tapMoveBadge) ui.tapMoveBadge.classList.toggle('hidden', !tapOn);
  }

  function handleBgmToggle() {
    bgmEnabledState = Sound.toggleBgm();
    syncSettingsUi();
  }

  function handleSfxToggle() {
    sfxEnabledState = Sound.toggleSfx();
    syncSettingsUi();
  }

  function handleAmbientToggle() {
    saveData.ambientEnabled = saveData.ambientEnabled === false;
    persistSave();
    syncSettingsUi();
    playUiSfx('pickup');
  }

  ui.btnBgm.addEventListener('click', handleBgmToggle);
  if (ui.btnSetBgm) ui.btnSetBgm.addEventListener('click', handleBgmToggle);

  ui.btnSfx.addEventListener('click', handleSfxToggle);
  if (ui.btnSetSfx) ui.btnSetSfx.addEventListener('click', handleSfxToggle);

  if (ui.btnAmbient) ui.btnAmbient.addEventListener('click', handleAmbientToggle);
  if (ui.btnSetAmbient) ui.btnSetAmbient.addEventListener('click', handleAmbientToggle);

  if (ui.btnOpenSettings && ui.settingsOverlay) {
    ui.btnOpenSettings.addEventListener('click', () => {
      syncSettingsUi();
      ui.settingsOverlay.classList.remove('hidden');
      playUiSfx('pickup');
    });
  }
  const closeSettingsModal = () => {
    if (ui.settingsOverlay) ui.settingsOverlay.classList.add('hidden');
  };
  if (ui.btnSettingsClose) ui.btnSettingsClose.addEventListener('click', closeSettingsModal);
  if (ui.btnSettingsCloseTop) ui.btnSettingsCloseTop.addEventListener('click', closeSettingsModal);

  if (ui.btnSetAutoMove) {
    ui.btnSetAutoMove.addEventListener('click', () => {
      saveData.autoMoveEnabled = !saveData.autoMoveEnabled;
      persistSave();
      syncSettingsUi();
      playUiSfx('pickup');
    });
  }
  if (ui.btnSetTapMove) {
    ui.btnSetTapMove.addEventListener('click', () => {
      saveData.tapMoveEnabled = !saveData.tapMoveEnabled;
      if (!saveData.tapMoveEnabled) {
        tapMove.active = false;
        tapMove.holding = false;
        tapMove.pointerId = null;
      }
      persistSave();
      syncSettingsUi();
      playUiSfx('pickup');
    });
  }
  syncSettingsUi();

  if (ui.skillBtns[0] && ui.skillBtns[0].btn) {
    const primarySkillBtn = ui.skillBtns[0].btn;
    let lastSkillPointerDown = 0;
    primarySkillBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      lastSkillPointerDown = performance.now();
      triggerLocalSkill(0);
    });
    primarySkillBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (performance.now() - lastSkillPointerDown < 380) return;
      triggerLocalSkill(0);
    });
  }

  // =========================================================
  // v6.0 3인 협동 로비 대기실 · 네트워크 이벤트 · 클라이언트 보간 루프
  // =========================================================
  let coopLobbyView = null;
  let coopLocalReady = false;

  function buildLocalNetProfile() {
    const charId = CHAR_MAP[saveData.selectedChar] ? saveData.selectedChar : 'runner';
    const skinId = getSelectedSkinId();
    const skillId = (saveData.equippedSkills && saveData.equippedSkills[0]) || ACTIVE_SKILLS[0].id;
    const diffId = saveData.hardUnlocked && saveData.selectedDiff === 'hard' ? 'hard' : 'normal';
    return {
      charId,
      skinId,
      skillId,
      diffId,
      metaUpgrades: {},
      unlockedUpgrades: createDefaultUnlockedUpgrades(),
      disabledUpgrades: {}
    };
  }

  function renderCoopRoom() {
    if (!ui.lobbyStepCoop || !Net) return;
    const ns = coopLobbyView || Net.getState();
    if (!ns || !ns.roomCode) return;

    if (ui.coopRoomCodeText) ui.coopRoomCodeText.textContent = ns.roomCode;
    if (ui.coopNetBadge) {
      ui.coopNetBadge.textContent = ns.transport === 'supabase'
        ? '🌐 Supabase 실시간 (5G/LTE)'
        : '🧪 로컬 3탭 테스트 모드';
      ui.coopNetBadge.className = `coop-net-badge ${ns.transport === 'supabase' ? 'supa' : 'local'}`;
    }

    // 난이도 영역 (방장만 전환 가능)
    const hardUnlocked = !!saveData.hardUnlocked;
    if (ui.coopDiffNormal && ui.coopDiffHard && ui.coopDiffReadonly) {
      ui.coopDiffNormal.classList.toggle('hidden', !ns.isHost);
      ui.coopDiffHard.classList.toggle('hidden', !ns.isHost);
      ui.coopDiffReadonly.classList.toggle('hidden', !!ns.isHost);
      ui.coopDiffNormal.classList.toggle('active', ns.diffId !== 'hard');
      ui.coopDiffHard.classList.toggle('locked', !hardUnlocked);
      ui.coopDiffHard.classList.toggle('hard-active', hardUnlocked && ns.diffId === 'hard');
      ui.coopDiffReadonly.textContent = ns.diffId === 'hard' ? '🔥 난이도: HARD (방장 설정)' : '⚡ 난이도: NORMAL (방장 설정)';
    }

    // 3칸 플레이어 슬롯 카드
    if (ui.coopSlotsGrid) {
      const slots = ns.slots || [null, null, null];
      ui.coopSlotsGrid.innerHTML = [0, 1, 2].map(idx => {
        const s = slots[idx];
        const col = CONFIG.COOP_PLAYER_COLORS[idx] || '#00f0ff';
        const isMe = s && idx === ns.localSlot;
        if (!s) {
          return `
            <div class="coop-slot empty">
              <div class="coop-slot-tag" style="color:${col}">P${idx + 1}</div>
              <div class="coop-slot-empty">빈 슬롯 · 참가 대기 중</div>
            </div>
          `;
        }
        const ch = CHAR_MAP[s.charId] || CHAR_MAP.runner;
        const skSkin = (SKIN_MAP && SKIN_MAP[s.skinId]) || (SKIN_MAP && SKIN_MAP.default) || { id: 'default', name: '기본 메카', icon: '💠' };
        const sk = SKILL_MAP[s.skillId] || ACTIVE_SKILLS[0];
        const readyTag = s.isHost
          ? '<span class="coop-ready-pill host">👑 방장</span>'
          : (s.ready ? '<span class="coop-ready-pill ready">✓ READY</span>' : '<span class="coop-ready-pill">대기 중</span>');
        return `
          <div class="coop-slot filled ${isMe ? 'is-me' : ''}" style="border-color:${col}">
            <div class="coop-slot-head">
              <span class="coop-slot-tag" style="color:${col}">P${idx + 1}${isMe ? ' (나)' : ''}</span>
              ${readyTag}
            </div>
            <div class="coop-slot-pilot">${ch.icon} <strong>${ch.name}</strong></div>
            <div class="coop-slot-skin">${renderSkinThumbHtml(skSkin.id, true)}<span>${skSkin.name}</span></div>
            <div class="coop-slot-skill">${sk.icon} ${sk.shortName || sk.name}</div>
          </div>
        `;
      }).join('');
    }

    // 내 파일럿 / 스킨 / 액티브 스킬 빠른 선택 스트립
    const curChar = saveData.unlockedChars[saveData.selectedChar] ? saveData.selectedChar : 'runner';
    const curSkin = getSelectedSkinId();
    const curSkill = (saveData.equippedSkills && saveData.equippedSkills[0]) || ACTIVE_SKILLS[0].id;
    if (ui.coopCharStrip) {
      ui.coopCharStrip.innerHTML = CHARACTERS.map(c => {
        const unlocked = !!saveData.unlockedChars[c.id];
        const active = c.id === curChar;
        return `<button type="button" class="coop-pick-chip ${active ? 'active' : ''} ${unlocked ? '' : 'locked'}" data-coop-char="${c.id}" ${unlocked ? '' : 'disabled'}>${c.icon} ${c.name}</button>`;
      }).join('');
    }
    if (ui.coopSkinStrip && Array.isArray(SKINS)) {
      ui.coopSkinStrip.innerHTML = SKINS.map(s => {
        const active = s.id === curSkin;
        return `<button type="button" class="coop-pick-chip skin-chip ${active ? 'active' : ''}" data-coop-skin="${s.id}">${renderSkinThumbHtml(s.id, true)}<span>${s.name}</span></button>`;
      }).join('');
    }
    if (ui.coopSkillStrip) {
      ui.coopSkillStrip.innerHTML = ACTIVE_SKILLS.map(sk => {
        const active = sk.id === curSkill;
        return `<button type="button" class="coop-pick-chip ${active ? 'active' : ''}" data-coop-skill="${sk.id}">${sk.icon} ${sk.shortName || sk.name}</button>`;
      }).join('');
    }

    // 버튼 상태
    const filledSlots = (ns.slots || []).filter(Boolean);
    const guests = filledSlots.filter(s => !s.isHost);
    const allGuestsReady = guests.every(s => s.ready);
    if (ui.btnCoopStart) {
      ui.btnCoopStart.classList.toggle('hidden', !ns.isHost);
      ui.btnCoopStart.disabled = !allGuestsReady;
      ui.btnCoopStart.textContent = filledSlots.length <= 1
        ? '🚀 1인 테스트 출격 (또는 친구 대기)'
        : (allGuestsReady ? `🚀 ${filledSlots.length}인 협동 출격!` : '⏳ 참가자 준비 완료 대기 중...');
    }
    if (ui.btnCoopReady) {
      ui.btnCoopReady.classList.toggle('hidden', !!ns.isHost);
      ui.btnCoopReady.textContent = coopLocalReady ? '✓ 준비 완료 (취소)' : '⚡ 준비 완료';
      ui.btnCoopReady.classList.toggle('active', coopLocalReady);
    }
  }

  function handleCoopNetEvent(evt) {
    if (!state || !evt || !evt.t) return;

    // 1) 방장이 클라이언트 액션을 수신하는 분기
    if (state.isHost) {
      if (evt.t === 'lu_act') {
        handleHostCoopLevelUpAction(evt.id, evt.act, evt.idx, evt.evoId || null);
      } else if (evt.t === 'rel_pick') {
        handleHostCoopRelicPick(evt.id, evt.idx, evt.evoPicks || null);
      } else if (evt.t === 'p_sos') {
        const pl = state.players.find(p => p.id === evt.id);
        if (pl && pl.downed && !pl.eliminated && (pl.sosCd || 0) <= 0) {
          pl.sosCd = 2.0;
          const rem = Math.ceil(pl.downTimer || 0);
          triggerSosVisual(pl, rem);
          handleHostNetEvent({ t: 'p_sos', id: pl.id, x: Math.round(pl.x), y: Math.round(pl.y), rem });
        }
      }
      return;
    }

    // 2) 참가자(Client)가 방장의 단발 이벤트를 수신하는 분기
    if (evt.t === 'fx' && evt.ef) {
      const ef = { ...evt.ef, _localOnly: true };
      Combat.addEffect(state, ef);
      const localP = getLocalPlayer(state);
      const isNear = !localP || ef.x === undefined || distSq(localP.x, localP.y, ef.x, ef.y) < 520 * 520;
      if (isNear) {
        if (ef.type === 'thunder' || ef.type === 'lightning') Sound.play('thunder');
        else if (ef.type === 'shockwave') Sound.play('shockwave');
        else if (ef.type === 'explosion') Sound.play('explosion');
      }
    } else if (evt.t === 'react') {
      const rDef = window.GAME_DATA.REACTION_MAP && window.GAME_DATA.REACTION_MAP[evt.id];
      const col = (rDef && rDef.color) || '#ffd166';
      Combat.spawnParticles(state, evt.x, evt.y, col, 9, 175);
      Combat.addFloatText(state, evt.x, evt.y - 16, (rDef && rDef.name) || 'REACTION!', col, 14, true, { ownerId: state.localPlayerId });
      Sound.play('explosion');
    } else if (evt.t === 'kill') {
      spawnDeathVisuals({ x: evt.x, y: evt.y, color: evt.c || '#ff3b7f', r: evt.r || 10, isBoss: !!evt.b, isElite: !!evt.el });
      if (evt.b) Sound.play('explosion');
    } else if (evt.t === 'boss_spawn') {
      state.bossIntroArrowTimer = evt.isHidden ? 3.0 : 2.2;
      Sound.setBgmMode('boss');
      Sound.play('boss');
      state.camera.shake = evt.isHidden ? 26 : (evt.isFinal ? 20 : 14);
      showBanner(evt.msg || `⚠ BOSS // ${evt.name} 출현!`, 'boss');
    } else if (evt.t === 'boss_p2') {
      const isP3 = (evt.phase || 2) >= 3;
      state.screenFlash = { color: isP3 ? '#00f0ff' : '#ff2a85', alpha: isP3 ? 0.65 : 0.55 };
      state.camera.shake = isP3 ? 26 : 20;
      Sound.play('boss');
      showBanner(evt.msg || (isP3 ? `🔥 ${evt.name} 최종 3페이즈 각성!` : `⚠ ${evt.name} 2페이즈 결계 전개!`), 'boss');
    } else if (evt.t === 'boss_def') {
      state.bossesDefeated++;
      const otherBossAlive = state.enemies.some(e => e.isBoss && !e.dead);
      if (!otherBossAlive) Sound.setBgmMode('normal');
      Sound.play('evolution');
      showBanner(
        evt.isHidden
          ? '👑 HIDDEN BOSS OMEGA ZERO 격파! TRUE ENDING 달성!'
          : (evt.isFinal ? '🏆 ECLIPSE CORE 격파! 미션 완료!' : `🏆 ${evt.name} 격파! 유물 상자를 주우세요!`),
        'evo'
      );
    } else if (evt.t === 'biome') {
      const bm = window.GAME_DATA.BIOMES[evt.idx];
      if (bm) {
        state.biome = bm;
        Sound.setBiome(bm.id);
      }
      showBanner(evt.banner || (bm && bm.banner) || '', 'biome');
    } else if (evt.t === 'banner') {
      showBanner(evt.msg || '', evt.kind || '');
    } else if (evt.t === 'p_down') {
      const downedP = state.players.find(pl => pl.id === evt.id);
      if (downedP) downedP.sosPingTimer = 3.0;
      Sound.play('sos');
      showBanner(`🆘 P${evt.id + 1} 다운! 원 안에서 동료가 부활시켜 주세요!`, 'boss');
    } else if (evt.t === 'p_sos') {
      if (evt.id !== state.localPlayerId) {
        const sosP = state.players.find(pl => pl.id === evt.id);
        if (sosP) {
          if (evt.x !== undefined) sosP.x = evt.x;
          if (evt.y !== undefined) sosP.y = evt.y;
          triggerSosVisual(sosP, evt.rem ?? Math.ceil(sosP.downTimer || 0));
        }
      }
    } else if (evt.t === 'p_rev') {
      Sound.play('evolution');
      Combat.addEffect(state, { type: 'shockwave', x: evt.x, y: evt.y, r: 16, maxR: 200, color: '#4ade80', life: 0.42, maxLife: 0.42, _localOnly: true });
      showBanner(`💚 P${evt.id + 1} 부활 완료!`, 'evo');
    } else if (evt.t === 'p_elim') {
      showBanner(`💀 P${evt.id + 1} 탈락 (관전 전환 · 보스 처치 시 복귀)`, 'boss');
    } else if (evt.t === 'p_left') {
      showBanner(`⚠ P${evt.id + 1} 이탈 · 남은 ${evt.remain}인 기준으로 난이도 조정!`, 'wave');
    } else if (evt.t === 'evo_cutin' && evt.id === state.localPlayerId) {
      const evoDef = EVO_MAP[evt.evoId];
      if (evoDef) {
        saveData.discoveredEvos[evoDef.id] = true;
        persistSave();
        Sound.play('evolution');
        triggerEvoCutin(evoDef, false);
      }
    } else if (evt.t === 'lu_open') {
      closePauseIfOpen();
      clearActiveInputs();
      localModalLocked = false;
      pendingCoopAction = false;
      state.mode = 'coop_levelup';
      state.level = evt.lv || state.level;
      const mine = evt.byP && evt.byP[state.localPlayerId];
      if (mine) {
        const localP = getLocalPlayer(state);
        if (localP) {
          localP.rerolls = mine.r;
          localP.banishes = mine.b;
          if (mine.upg) { localP.upgrades = { ...mine.upg }; state.upgrades = localP.upgrades; }
          if (mine.evo) { localP.evolutions = { ...mine.evo }; state.evolutions = localP.evolutions; }
          if (mine.cur) { localP.curses = { ...mine.cur }; state.curses = localP.curses; }
          if (mine.mb) { localP.maxBonuses = { ...mine.mb }; state.maxBonuses = localP.maxBonuses; }
          Combat.bindPlayerContext(state, localP);
          Combat.recomputeStats(state, localP);
          if (mine.ws && localP.stats) localP.stats.weaponSlots = mine.ws;
          if (mine.ps && localP.stats) localP.stats.passiveSlots = mine.ps;
        }
        state.rerolls = mine.r;
        state.banishes = mine.b;
        state.banishMode = false;
        currentCards = deserializeCards(mine.c);
      }
      Sound.play('levelup');
      ui.levelupTitle.textContent = `LEVEL UP! (LV.${state.level})`;
      updateCoopPickStatusBanner(ui.coopLevelupStatus, 0, evt.total || 2, evt.sec || 15, false);
      renderLevelUpCards();
      ui.levelupOverlay.classList.remove('hidden');
    } else if (evt.t === 'lu_cards' && evt.id === state.localPlayerId) {
      pendingCoopAction = false;
      const localP = getLocalPlayer(state);
      if (localP) { localP.rerolls = evt.r; localP.banishes = evt.b; }
      state.rerolls = evt.r;
      state.banishes = evt.b;
      state.banishMode = false;
      currentCards = deserializeCards(evt.c);
      Sound.play('shoot');
      renderLevelUpCards();
    } else if (evt.t === 'lu_stat') {
      updateCoopPickStatusBanner(ui.coopLevelupStatus, evt.done, evt.total, evt.sec, localModalLocked);
      if (coopEvoContext && ui.coopEvoStatus) {
        updateCoopPickStatusBanner(ui.coopEvoStatus, evt.done, evt.total, evt.sec, localModalLocked);
      }
    } else if (evt.t === 'lu_done' || evt.t === 'rel_done') {
      if (evt.byP) {
        const localP = getLocalPlayer(state);
        for (const [pidStr, sync] of Object.entries(evt.byP)) {
          const pid = Number(pidStr);
          const targetP = Combat.getPlayerById(state, pid);
          if (!targetP || !sync) continue;
          if (sync.upg) targetP.upgrades = { ...sync.upg };
          if (sync.evo) targetP.evolutions = { ...sync.evo };
          if (sync.rel) targetP.relics = { ...sync.rel };
          if (sync.cur) targetP.curses = { ...sync.cur };
          if (sync.mb) targetP.maxBonuses = { ...sync.mb };
          if (sync.r !== undefined) targetP.rerolls = sync.r;
          if (sync.b !== undefined) targetP.banishes = sync.b;
          if (sync.gs !== undefined) targetP.goldenSupplyCount = sync.gs;
          if (sync.rev !== undefined) targetP.revives = sync.rev;
          if (targetP === localP) {
            state.upgrades = targetP.upgrades;
            state.evolutions = targetP.evolutions;
            state.relics = targetP.relics;
            state.curses = targetP.curses;
            state.maxBonuses = targetP.maxBonuses;
            if (sync.r !== undefined) state.rerolls = sync.r;
            if (sync.b !== undefined) state.banishes = sync.b;
            if (sync.gs !== undefined) state.goldenSupplyCount = sync.gs;
          }
          Combat.recomputeStats(state, targetP);
        }
        if (localP) Combat.bindPlayerContext(state, localP);
      }
      ui.levelupOverlay.classList.add('hidden');
      ui.relicOverlay.classList.add('hidden');
      if (ui.evoChoiceOverlay) ui.evoChoiceOverlay.classList.add('hidden');
      coopEvoContext = null;
      currentEvoWeaponId = null;
      currentEvoBranches = [];
      currentCards = [];
      currentRelics = [];
      localModalLocked = false;
      pendingCoopAction = false;
      state.mode = 'playing';
      updateHud();
    } else if (evt.t === 'rel_open') {
      closePauseIfOpen();
      clearActiveInputs();
      localModalLocked = false;
      pendingCoopAction = false;
      state.mode = 'coop_relic';
      const mine = evt.byP && evt.byP[state.localPlayerId];
      if (mine) {
        const localP = getLocalPlayer(state);
        if (localP) {
          if (mine.owned) localP.relics = { ...mine.owned };
          if (mine.upg) { localP.upgrades = { ...mine.upg }; state.upgrades = localP.upgrades; }
          if (mine.evo) { localP.evolutions = { ...mine.evo }; state.evolutions = localP.evolutions; }
          Combat.bindPlayerContext(state, localP);
        }
        currentRelics = deserializeRelics(mine.ids);
      }
      Sound.play('evolution');
      updateCoopPickStatusBanner(ui.coopRelicStatus, 0, evt.total || 2, evt.sec || 15, false);
      renderRelicCards();
      ui.relicOverlay.classList.remove('hidden');
    } else if (evt.t === 'rel_stat') {
      updateCoopPickStatusBanner(ui.coopRelicStatus, evt.done, evt.total, evt.sec, localModalLocked);
      if (coopEvoContext && ui.coopEvoStatus) {
        updateCoopPickStatusBanner(ui.coopEvoStatus, evt.done, evt.total, evt.sec, localModalLocked);
      }
    } else if (evt.t === 'end_vic' || evt.t === 'end_over') {
      if (Net && Net.endMatch) Net.endMatch();
      state.stage = evt.stage || state.stage;
      state.biome = getBiomeForStage(state.stage);
      state.elapsed = evt.elapsed || state.elapsed;
      state.kills = evt.kills || state.kills;
      state.bossesDefeated = evt.bosses || state.bossesDefeated;
      if (Array.isArray(evt.teamStats)) state.coopMvpData = evt.teamStats;
      const mineEnd = evt.byP && evt.byP[state.localPlayerId];
      const localP = getLocalPlayer(state);
      if (mineEnd && localP) {
        if (mineEnd.dmg) { localP.damageLog = { ...mineEnd.dmg }; state.damageLog = localP.damageLog; }
        if (mineEnd.upg) { localP.upgrades = { ...mineEnd.upg }; state.upgrades = localP.upgrades; }
        if (mineEnd.evo) { localP.evolutions = { ...mineEnd.evo }; state.evolutions = localP.evolutions; }
        if (mineEnd.oc) { localP.overclocks = { ...mineEnd.oc }; state.overclocks = localP.overclocks; }
        if (mineEnd.rel) { localP.relics = { ...mineEnd.rel }; state.relics = localP.relics; }
        if (mineEnd.cur) { localP.curses = { ...mineEnd.cur }; state.curses = localP.curses; }
        if (mineEnd.mb) { localP.maxBonuses = { ...mineEnd.mb }; state.maxBonuses = localP.maxBonuses; }
        if (mineEnd.gs !== undefined) { localP.goldenSupplyCount = mineEnd.gs; state.goldenSupplyCount = mineEnd.gs; }
        Combat.recomputeStats(state, localP);
      }
      if (evt.t === 'end_vic') {
        state.victoryAchieved = true;
        if (evt.isHiddenEnding) state.hiddenBossDefeated = true;
        openVictoryModal(!!evt.isHiddenEnding);
      } else {
        handlePlayerDeath();
      }
    }
  }

  function handleHostPeerLeft(leftSlot) {
    if (!state || !state.isCoop || !state.isHost) return;
    const pl = Combat.getPlayerById(state, leftSlot);
    if (!pl || pl.disconnected) return;
    pl.disconnected = true;
    pl.downed = false;
    pl.drones = [];
    pl.wisps = [];
    pl.sentinels = [];
    pl.bats = [];
    pl.clones = [];
    pl.orbitals = [];
    pl.pylons = [];
    const filterLeftOwner = (arr) => {
      if (!arr) return;
      for (let i = arr.length - 1; i >= 0; i--) {
        if (arr[i] && arr[i].ownerId === leftSlot) arr.splice(i, 1);
      }
    };
    filterLeftOwner(state.turrets);
    filterLeftOwner(state.zones);
    filterLeftOwner(state.blackholes);
    filterLeftOwner(state.beams);
    Combat.recomputeTeamWorldMods(state);
    const remain = Combat.getActivePlayers(state).length;
    showBanner(`⚠ ${pl.tag} 이탈 · 남은 ${remain}인 기준으로 난이도 하향 조정!`, 'wave');
    handleHostNetEvent({ t: 'p_left', id: leftSlot, remain });

    if (state.mode === 'coop_levelup' || state.mode === 'coop_relic') {
      checkAndFinishCoopPick();
    }
    if (Combat.getAlivePlayers(state).length === 0) {
      handlePlayerDeath();
    }
  }

  function handleHostDisconnected(reason, wasInMatch) {
    if (!wasInMatch) {
      coopLobbyView = null;
      lobbyStep = 'char';
      renderLobby();
      if (ui.joinRoomError) {
        ui.joinRoomError.textContent = reason || '방장이 방을 종료했습니다.';
        ui.joinRoomError.classList.remove('hidden');
      }
      return;
    }

    let rec = { score: 0, isNewBest: false };
    if (state) {
      rec = updateBestRecord(state);
    }
    state = null;
    Sound.stopBgm();
    hideAllGameModals();
    ui.hud.classList.add('hidden');
    ui.hud.classList.remove('has-boss');
    ui.feverFrame.classList.add('hidden');
    if (ui.lowHpFrame) ui.lowHpFrame.classList.add('hidden');
    if (ui.hpWrap) ui.hpWrap.classList.remove('low');
    if (ui.coopTeamHud) ui.coopTeamHud.classList.add('hidden');

    if (ui.hostDisconnectOverlay) {
      if (ui.hostDiscReason) ui.hostDiscReason.textContent = reason || '방장과의 연결이 끊어졌습니다.';
      if (ui.hostDiscScoreBox) {
        const bestSc = (saveData.bestRecord && saveData.bestRecord.score) || rec.score;
        ui.hostDiscScoreBox.innerHTML = rec.isNewBest
          ? `🏆 최종 점수: <strong>${rec.score.toLocaleString()}</strong> <span class="new-best-pill">✨ NEW BEST!</span>`
          : `🏆 최종 점수: <strong>${rec.score.toLocaleString()}</strong> (최고 ${bestSc.toLocaleString()})`;
      }
      ui.hostDisconnectOverlay.classList.remove('hidden');
    } else {
      returnToLobby();
    }
  }

  function updateCoopClient(rawDt, nowMs) {
    if (!state || !Net) return;

    if (state.mode !== 'playing') {
      updateHud();
      return;
    }
    const mv = getMoveInput();
    Net.sendInput(mv.dx, mv.dy, null);
    Net.stepClientInterpolation(state, rawDt, mv);

    if (state.screenFlash) {
      state.screenFlash.alpha -= rawDt * 1.4;
      if (state.screenFlash.alpha <= 0) state.screenFlash = null;
    }

    const localP = getLocalPlayer(state);
    let camTarget = localP;
    if (localP && localP.eliminated) {
      const aliveForCam = Combat.getAlivePlayers(state);
      if (aliveForCam.length > 0) camTarget = aliveForCam[0];
    }
    const cam = state.camera;
    if (camTarget) {
      cam.x += (camTarget.x - cam.x) * Math.min(1, rawDt * 16);
      cam.y += (camTarget.y - cam.y) * Math.min(1, rawDt * 16);
    }
    if (cam.shake > 0) cam.shake = Math.max(0, cam.shake - rawDt * 28);

    // 클라이언트 로컬 전용 시각 업데이트 (트레일·배경입자·데칼·파티클·이펙트·텍스트)
    const dt = rawDt;
    if ((state.bossIntroArrowTimer || 0) > 0) {
      state.bossIntroArrowTimer = Math.max(0, state.bossIntroArrowTimer - dt);
    }
    for (const pl of state.players) {
      if (!pl) continue;
      if ((pl.sosPingTimer || 0) > 0) pl.sosPingTimer = Math.max(0, pl.sosPingTimer - dt);
      if ((pl.sosCd || 0) > 0) pl.sosCd = Math.max(0, pl.sosCd - dt);
      if (pl.disconnected || pl.eliminated || pl.downed) continue;
      const stepDist = pl._prevAnimX !== undefined
        ? Math.hypot(pl.x - pl._prevAnimX, pl.y - pl._prevAnimY)
        : 0;
      pl._prevAnimX = pl.x;
      pl._prevAnimY = pl.y;
      const spd = Math.hypot(pl.vx, pl.vy);
      if (spd > 15 || stepDist > 0.35) {
        pl.animTime = (pl.animTime || 0) + dt * 8.5;
      } else {
        pl.animTime = 0;
      }
      pl.trailTick = (pl.trailTick || 0) - dt;
      if (spd > 25 && pl.trailTick <= 0) {
        pl.trailTick = state.fever.active > 0 ? 0.025 : 0.04;
        pl.visualTrail.push({
          x: pl.x, y: pl.y,
          angle: Math.atan2(pl.facingY || 0, pl.facingX || 1),
          life: 0.22, maxLife: 0.22, fever: state.fever.active > 0
        });
        if (pl.visualTrail.length > 10) pl.visualTrail.shift();
      }
      for (let i = pl.visualTrail.length - 1; i >= 0; i--) {
        pl.visualTrail[i].life -= dt;
        if (pl.visualTrail[i].life <= 0) pl.visualTrail.splice(i, 1);
      }
    }

    const gmk = state.biome ? state.biome.gimmick : 'none';
    for (const ap of state.ambientParticles) {
      if (gmk === 'ice_slide') { ap.u = (ap.u - dt * 0.08 * ap.speed + 1) % 1; ap.v = (ap.v + dt * 0.14 * ap.speed) % 1; }
      else if (gmk === 'toxic_mist') { ap.v = (ap.v - dt * 0.06 * ap.speed + 1) % 1; }
      else if (gmk === 'volt_strikes') { ap.phase += dt * 7 * ap.speed; }
      else if (gmk === 'gravity_pulse') { ap.phase += dt * 5 * ap.speed; ap.u = (ap.u + dt * 0.04 * ap.speed) % 1; }
      else { ap.v = (ap.v + dt * 0.03 * ap.speed) % 1; }
    }
    for (let i = state.decals.length - 1; i >= 0; i--) {
      state.decals[i].life -= dt;
      if (state.decals[i].life <= 0) state.decals.splice(i, 1);
    }
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.vx *= 0.93; pt.vy *= 0.93;
      if (pt.vrot) pt.rot += pt.vrot * dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.effects.length - 1; i >= 0; i--) {
      state.effects[i].life -= dt;
      if (state.effects[i].life <= 0) state.effects.splice(i, 1);
    }
    for (let i = state.floatTexts.length - 1; i >= 0; i--) {
      const ft = state.floatTexts[i];
      ft.life -= dt;
      ft.y -= (ft.isCrit ? 34 : 26) * dt;
      if (ft.life <= 0) state.floatTexts.splice(i, 1);
    }

    if (localP) Combat.bindPlayerContext(state, localP);
    updateCoopLinks();
    updateHud(false);
  }

  if (Net) {
    Net.setHandlers({
      onLobbyChange: (view) => {
        coopLobbyView = view;
        if (lobbyStep === 'coop') renderCoopRoom();
      },
      onGameStart: (payload) => {
        const ns = Net.getState();
        startGame({
          isCoop: true,
          isHost: false,
          roomCode: payload.roomCode || ns.roomCode,
          diffId: payload.diffId || 'normal',
          localPlayerId: ns.localSlot,
          roster: payload.roster || []
        });
      },
      onClientInput: (slotId, dx, dy, skillSlot, seq, clientTs) => {
        if (!state || !state.isHost) return;
        const pl = Combat.getPlayerById(state, slotId);
        if (!pl || pl.disconnected) return;
        const isStale = seq > 0 && seq <= (pl.lastInputSeq || 0);
        if (!isStale) {
          pl.input.dx = dx;
          pl.input.dy = dy;
          if (seq) pl.lastInputSeq = seq;
          if (clientTs) {
            pl.lastInputCt = clientTs;
            pl.lastInputRecvAt = performance.now();
          }
        }
        if (skillSlot !== null && skillSlot !== undefined) {
          pl.input.pendingSkill = skillSlot;
        }
      },
      onSnapshotModeSync: (hostMode) => {
        if (!state || state.isHost) return;
        if (hostMode === 0 && (state.mode === 'coop_levelup' || state.mode === 'coop_relic')) {
          ui.levelupOverlay.classList.add('hidden');
          ui.relicOverlay.classList.add('hidden');
          if (ui.evoChoiceOverlay) ui.evoChoiceOverlay.classList.add('hidden');
          coopEvoContext = null;
          currentEvoWeaponId = null;
          currentEvoBranches = [];
          currentCards = [];
          currentRelics = [];
          localModalLocked = false;
          pendingCoopAction = false;
          state.mode = 'playing';
          updateHud();
        }
      },
      onEvent: handleCoopNetEvent,
      onPeerLeft: handleHostPeerLeft,
      onHostDisconnected: handleHostDisconnected,
      onLocalEnemyRemoved: (deadEnemy) => {
        if (!state || !deadEnemy) return;
        const localP = getLocalPlayer(state);
        if (!localP || distSq(localP.x, localP.y, deadEnemy.x, deadEnemy.y) <= 720 * 720) {
          spawnDeathVisuals(deadEnemy);
          if (deadEnemy.isBoss) Sound.play('explosion');
        }
      },
      onSnapshotFx: (ef) => {
        if (!state || !ef) return;
        Combat.addEffect(state, ef);
        const localP = getLocalPlayer(state);
        const isNear = !localP || ef.x === undefined || distSq(localP.x, localP.y, ef.x, ef.y) < 520 * 520;
        if (isNear) {
          if (ef.type === 'thunder' || ef.type === 'lightning') Sound.play('thunder');
          else if (ef.type === 'shockwave') Sound.play('shockwave');
          else if (ef.type === 'explosion') Sound.play('explosion');
        }
      },
      onSnapshotReaction: (x, y, reactId) => {
        if (!state) return;
        const rDef = window.GAME_DATA.REACTION_MAP && window.GAME_DATA.REACTION_MAP[reactId];
        const col = (rDef && rDef.color) || '#ffd166';
        Combat.spawnParticles(state, x, y, col, 8, 170);
        Combat.addFloatText(state, x, y - 16, (rDef && rDef.name) || 'REACTION!', col, 14, true, { ownerId: state.localPlayerId });
        const localP = getLocalPlayer(state);
        if (!localP || distSq(localP.x, localP.y, x, y) < 560 * 560) Sound.play('explosion');
      },
      onStatusChange: (msg, level) => {
        if (ui.coopStatusNote) {
          ui.coopStatusNote.textContent = msg;
          ui.coopStatusNote.className = `coop-status-note ${level || 'info'}`;
        }
      }
    });
  }

  function setActiveLobbyModeTab(mode) {
    if (ui.btnModeSolo) ui.btnModeSolo.classList.toggle('active', mode === 'solo');
    if (ui.btnCreateRoom) ui.btnCreateRoom.classList.toggle('active', mode === 'create');
    if (ui.btnJoinRoomToggle) ui.btnJoinRoomToggle.classList.toggle('active', mode === 'join');
  }

  // 협동 로비 & 서버 설정 버튼 이벤트 바인딩
  if (ui.btnModeSolo) {
    ui.btnModeSolo.addEventListener('click', () => {
      if (ui.joinRoomBar) ui.joinRoomBar.classList.add('hidden');
      if (Net && Net.getState().connected) Net.leaveRoom(false);
      setActiveLobbyModeTab('solo');
      setLobbyStep('char');
      playUiSfx('pickup');
    });
  }
  if (ui.btnCreateRoom) {
    ui.btnCreateRoom.addEventListener('click', async () => {
      if (!Net) return;
      playUiSfx('pickup');
      if (ui.joinRoomBar) ui.joinRoomBar.classList.add('hidden');
      coopLocalReady = true;
      ui.btnCreateRoom.disabled = true;
      const res = await Net.createRoom(buildLocalNetProfile());
      ui.btnCreateRoom.disabled = false;
      if (res && res.ok) {
        setActiveLobbyModeTab('create');
        setLobbyStep('coop');
      } else if (ui.joinRoomError) {
        ui.joinRoomError.textContent = '방 생성 실패: Supabase 설정 또는 네트워크를 확인하세요.';
        ui.joinRoomError.classList.remove('hidden');
      }
    });
  }
  if (ui.btnJoinRoomToggle) {
    ui.btnJoinRoomToggle.addEventListener('click', () => {
      if (!ui.joinRoomBar) return;
      ui.joinRoomBar.classList.toggle('hidden');
      const openingJoin = !ui.joinRoomBar.classList.contains('hidden');
      setActiveLobbyModeTab(openingJoin ? 'join' : (lobbyStep === 'coop' ? 'create' : 'solo'));
      if (ui.joinRoomError) ui.joinRoomError.classList.add('hidden');
      if (openingJoin && ui.inputRoomCode) {
        ui.inputRoomCode.value = '';
        ui.inputRoomCode.focus();
      }
      playUiSfx('pickup');
    });
  }
  if (ui.btnJoinRoomConfirm) {
    ui.btnJoinRoomConfirm.addEventListener('click', async () => {
      if (!Net || !ui.inputRoomCode) return;
      const code = ui.inputRoomCode.value.trim().toUpperCase();
      if (ui.joinRoomError) ui.joinRoomError.classList.add('hidden');
      ui.btnJoinRoomConfirm.disabled = true;
      ui.btnJoinRoomConfirm.textContent = '연결 중...';
      coopLocalReady = false;
      const res = await Net.joinRoom(code, buildLocalNetProfile());
      ui.btnJoinRoomConfirm.disabled = false;
      ui.btnJoinRoomConfirm.textContent = '입장';
      if (res && res.ok) {
        if (ui.joinRoomBar) ui.joinRoomBar.classList.add('hidden');
        setLobbyStep('coop');
        playUiSfx('evolution');
      } else if (ui.joinRoomError) {
        const msgMap = {
          INVALID_CODE: '4자리 방 코드를 입력하세요.',
          ROOM_FULL: '정원이 가득 찼습니다 (최대 3인).',
          IN_PROGRESS: '이미 게임이 진행 중인 방입니다.',
          VERSION_MISMATCH: '방장과 게임 버전이 다릅니다. 새로고침(F5) 후 다시 입장하세요.',
          ROOM_NOT_FOUND: '방을 찾을 수 없습니다. 코드와 서버 설정을 확인하세요.',
          CONNECT_FAILED: 'Supabase 서버 연결에 실패했습니다.'
        };
        ui.joinRoomError.textContent = msgMap[res && res.reason] || '방 입장에 실패했습니다.';
        ui.joinRoomError.classList.remove('hidden');
        playUiSfx('hurt');
      }
    });
  }
  if (ui.btnCopyRoomCode) {
    ui.btnCopyRoomCode.addEventListener('click', () => {
      const code = ui.coopRoomCodeText ? ui.coopRoomCodeText.textContent.trim() : '';
      if (!code) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).catch(() => {});
      }
      ui.btnCopyRoomCode.textContent = '✓ 복사됨';
      playUiSfx('pickup');
      setTimeout(() => { ui.btnCopyRoomCode.textContent = '📋 복사'; }, 1200);
    });
  }
  if (ui.coopDiffNormal) {
    ui.coopDiffNormal.addEventListener('click', () => {
      if (!Net) return;
      saveData.selectedDiff = 'normal';
      persistSave();
      Net.updateLocalLobby({ diffId: 'normal' });
    });
  }
  if (ui.coopDiffHard) {
    ui.coopDiffHard.addEventListener('click', () => {
      if (!Net || !saveData.hardUnlocked) return;
      saveData.selectedDiff = 'hard';
      persistSave();
      Net.updateLocalLobby({ diffId: 'hard' });
    });
  }
  if (ui.coopCharStrip) {
    ui.coopCharStrip.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-coop-char]');
      if (!btn || btn.disabled) return;
      const cid = btn.dataset.coopChar;
      if (!saveData.unlockedChars[cid]) return;
      saveData.selectedChar = cid;
      persistSave();
      if (Net) Net.updateLocalLobby({ charId: cid });
      renderCoopRoom();
      playUiSfx('pickup');
    });
  }
  if (ui.coopSkinStrip) {
    ui.coopSkinStrip.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-coop-skin]');
      if (!btn) return;
      const sid = btn.dataset.coopSkin;
      if (!SKIN_MAP || !SKIN_MAP[sid]) return;
      saveData.selectedSkin = sid;
      persistSave();
      if (Net) Net.updateLocalLobby({ skinId: sid });
      renderCoopRoom();
      playUiSfx('pickup');
    });
  }
  if (ui.coopSkillStrip) {
    ui.coopSkillStrip.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-coop-skill]');
      if (!btn) return;
      const sid = btn.dataset.coopSkill;
      if (!SKILL_MAP[sid]) return;
      saveData.equippedSkills = [sid];
      persistSave();
      if (Net) Net.updateLocalLobby({ skillId: sid });
      renderCoopRoom();
      playUiSfx('pickup');
    });
  }
  if (ui.btnCoopReady) {
    ui.btnCoopReady.addEventListener('click', () => {
      coopLocalReady = !coopLocalReady;
      if (Net) Net.updateLocalLobby({ ready: coopLocalReady });
      renderCoopRoom();
      playUiSfx('pickup');
    });
  }
  if (ui.btnCoopStart) {
    ui.btnCoopStart.addEventListener('click', () => {
      if (!Net) return;
      const started = Net.startMatchAsHost();
      if (!started) return;
      startGame({
        isCoop: true,
        isHost: true,
        roomCode: started.roomCode,
        diffId: started.diffId,
        localPlayerId: 0,
        roster: started.roster
      });
    });
  }
  if (ui.btnCoopLeave) {
    ui.btnCoopLeave.addEventListener('click', async () => {
      if (Net) await Net.leaveRoom(false);
      coopLobbyView = null;
      setActiveLobbyModeTab('solo');
      setLobbyStep('char');
      playUiSfx('pickup');
    });
  }
  if (ui.btnHostDiscLobby) {
    ui.btnHostDiscLobby.addEventListener('click', returnToLobby);
  }

  // Supabase 서버 설정 모달
  if (ui.btnNetConfig && ui.netConfigOverlay) {
    ui.btnNetConfig.addEventListener('click', () => {
      if (Net) {
        const cfg = Net.loadSupabaseConfig();
        if (ui.inputSupaUrl) ui.inputSupaUrl.value = cfg.url || '';
        if (ui.inputSupaKey) ui.inputSupaKey.value = cfg.key || '';
        if (ui.netConfigStatus) {
          ui.netConfigStatus.textContent = Net.isSupabaseConfigured()
            ? '✓ 현재 Supabase Realtime 서버 연결 가능 상태입니다.'
            : '미설정 상태 (미설정 시 같은 브라우저 탭 간 로컬 테스트 모드로 동작합니다)';
        }
      }
      ui.netConfigOverlay.classList.remove('hidden');
      playUiSfx('pickup');
    });
  }
  if (ui.btnNetConfigSave) {
    ui.btnNetConfigSave.addEventListener('click', () => {
      if (!Net) return;
      Net.saveSupabaseConfig(ui.inputSupaUrl.value, ui.inputSupaKey.value);
      if (ui.netConfigStatus) {
        ui.netConfigStatus.textContent = Net.isSupabaseConfigured()
          ? '✓ 저장 완료! 이제 5G/LTE 원격 3인 협동이 활성화됩니다.'
          : '⚠ URL(https://...)과 anon key를 모두 확인해 주세요.';
      }
      playUiSfx('evolution');
    });
  }
  if (ui.btnNetConfigClear) {
    ui.btnNetConfigClear.addEventListener('click', () => {
      if (!Net) return;
      Net.saveSupabaseConfig('', '');
      const cfg = Net.loadSupabaseConfig();
      if (ui.inputSupaUrl) ui.inputSupaUrl.value = cfg.url || '';
      if (ui.inputSupaKey) ui.inputSupaKey.value = cfg.key || '';
      if (ui.netConfigStatus) {
        ui.netConfigStatus.textContent = Net.isSupabaseConfigured()
          ? '✓ 기본 Supabase Realtime 서버 설정으로 복원되었습니다.'
          : '초기화됨 (로컬 멀티탭 테스트 모드)';
      }
      playUiSfx('pickup');
    });
  }
  if (ui.btnNetConfigClose) {
    ui.btnNetConfigClose.addEventListener('click', () => ui.netConfigOverlay.classList.add('hidden'));
  }

  // 모바일 앱 전환·새로고침·종료 시 입력 초기화 및 진행 중인 런 최고 기록 영구 저장
  const flushBestOnExit = () => {
    clearActiveInputs();
    if (state) updateBestRecord(state);
  };
  window.addEventListener('pagehide', flushBestOnExit);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushBestOnExit();
  });

  // =========================================================
  // 초기화 & 프레임 루프
  // =========================================================
  renderLobby();

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (!state) {
      lastFrozenRenderMode = null;
      if (!lobbyRenderedOnce) {
        lobbyRenderedOnce = true;
        render();
      }
      requestAnimationFrame(loop);
      return;
    }
    lobbyRenderedOnce = false;

    if (state.isCoop && !state.isHost) {
      updateCoopClient(dt, now);
    } else {
      update(dt);
      if (state && state.isCoop && state.isHost) {
        if (state.mode === 'playing' && Net) {
          Net.sendSnapshotIfDue(state);
        } else if (state.mode === 'coop_levelup' || state.mode === 'coop_relic') {
          updateCoopPickTimer(dt);
        }
      }
    }
    if (state.mode === 'playing') {
      lastFrozenRenderMode = null;
      render();
    } else if (lastFrozenRenderMode !== state.mode) {
      lastFrozenRenderMode = state.mode;
      render();
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();