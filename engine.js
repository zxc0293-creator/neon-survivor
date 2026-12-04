/* =========================================================
   NEON CORE SURVIVOR v7.0 - Visual Polish & Co-op Engine (engine.js)
   36무기·72진화 (Lv.5 강화 대체 A/B 2택) · 전용 23/공용 13 무기 풀 /
   무기 태그 세트 보너스 & 6인 파일럿·멀티플레이 최적화
   ========================================================= */

(() => {
  const {
    CONFIG, DIFFICULTIES, getTimeScaling, getXpForNextLevel,
    CHARACTERS, CHAR_MAP, PILOT_CHALLENGES, SKINS, SKIN_MAP, ACTIVE_SKILLS, SKILL_MAP,
    getBiomeForStage, CATEGORY_META, TAG_META,
    UPGRADES, UPGRADE_MAP, REACTIONS,
    EVOLUTIONS, EVO_MAP, WEAPON_EVO_BRANCHES, TAG_SET_BONUSES,
    ELEMENT_AWAKENINGS, ELEMENT_AWAKENING_MAP,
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
  // PWA 서비스 워커 등록 (최신 업데이트 즉시 확인 & 안전 자동 리로드)
  // =========================================================
  let swReg = null;
  let swReloading = false;
  let pendingSwReload = false;
  let lastSwCheckAt = 0;

  function isInLobbySafeForReload() {
    if (typeof state === 'undefined' || !state) return true;
    return !!(ui && ui.startOverlay && !ui.startOverlay.classList.contains('hidden'));
  }

  function triggerSwUpdateCheck(force = false) {
    if (!swReg || typeof swReg.update !== 'function') return;
    const now = Date.now();
    if (!force && now - lastSwCheckAt < 30000) return;
    lastSwCheckAt = now;
    swReg.update().catch(() => {});
  }

  if ('serviceWorker' in navigator) {
    const hadSwController = !!navigator.serviceWorker.controller;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadSwController || swReloading) return;
      if (isInLobbySafeForReload()) {
        swReloading = true;
        window.location.reload();
      } else {
        pendingSwReload = true;
      }
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          swReg = reg;
          triggerSwUpdateCheck(true);
        })
        .catch(() => {});
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        triggerSwUpdateCheck(false);
      }
    });

    window.addEventListener('pageshow', (e) => {
      if (e.persisted) triggerSwUpdateCheck(true);
    });
  }

  // =========================================================
  // DOM 캐싱
  // =========================================================
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const miniCanvas = document.getElementById('minimapCanvas');
  const miniCtx = miniCanvas.getContext('2d');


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
        cdRing: document.getElementById('cdRingSkill0'),
        cdText: document.getElementById('cdTextSkill0'),
        icon: document.getElementById('iconSkill0'),
        name: document.getElementById('nameSkill0')
      }
    ],

    startOverlay: document.getElementById('startOverlay'),
    lobbyBestScoreBtn: document.getElementById('lobbyBestScoreBtn'),
    lobbyBestScoreText: document.getElementById('lobbyBestScoreText'),
    lobbyBottomNav: document.getElementById('lobbyBottomNav'),
    lobbyTabHome: document.getElementById('lobbyTabHome'),
    lobbyTabPilot: document.getElementById('lobbyTabPilot'),
    lobbyTabSkill: document.getElementById('lobbyTabSkill'),
    lobbyStepCoop: document.getElementById('lobbyStepCoop'),
    lobbyStagePad: document.getElementById('lobbyStagePad'),
    lobbyStageSprite: document.getElementById('lobbyStageSprite'),
    lobbyStageName: document.getElementById('lobbyStageName'),
    lobbyStageLoadout: document.getElementById('lobbyStageLoadout'),
    pilotDetailCard: document.getElementById('pilotDetailCard'),
    skillDetailCard: document.getElementById('skillDetailCard'),
    btnDiffNormal: document.getElementById('btnDiffNormal'),
    btnDiffHard: document.getElementById('btnDiffHard'),
    lobbyDiffDesc: document.getElementById('lobbyDiffDesc'),
    btnFreeWeaponPool: document.getElementById('btnFreeWeaponPool'),
    charGrid: document.getElementById('charGrid'),
    skinGrid: document.getElementById('skinGrid'),
    selectedSkinPill: document.getElementById('selectedSkinPill'),
    skillLoadoutCount: document.getElementById('skillLoadoutCount'),
    skillLoadoutGrid: document.getElementById('skillLoadoutGrid'),
    btnStart: document.getElementById('btnStart'),
    btnContinueRun: document.getElementById('btnContinueRun'),
    btnOpenCoopModal: document.getElementById('btnOpenCoopModal'),
    btnOpenCodex: document.getElementById('btnOpenCodex'),
    btnOpenHelp: document.getElementById('btnOpenHelp'),
    btnOpenSettings: document.getElementById('btnOpenSettings'),

    // 도움말 · 최고 기록 팝업
    helpOverlay: document.getElementById('helpOverlay'),
    helpBestRecordBox: document.getElementById('helpBestRecordBox'),
    btnHelpClose: document.getElementById('btnHelpClose'),
    btnHelpCloseTop: document.getElementById('btnHelpCloseTop'),

    // 로비 설정 모달
    settingsOverlay: document.getElementById('settingsOverlay'),
    btnSettingsCloseTop: document.getElementById('btnSettingsCloseTop'),
    btnSettingsClose: document.getElementById('btnSettingsClose'),
    btnSettingsNetConfig: document.getElementById('btnSettingsNetConfig'),
    btnSettingsForceUpdate: document.getElementById('btnSettingsForceUpdate'),
    btnSetBgm: document.getElementById('btnSetBgm'),
    btnSetSfx: document.getElementById('btnSetSfx'),
    btnSetAmbient: document.getElementById('btnSetAmbient'),
    btnSetAutoMove: document.getElementById('btnSetAutoMove'),
    btnSetTapMove: document.getElementById('btnSetTapMove'),

    // v6.0 협동 멀티 진입 팝업 · 대기실 & 서버 설정 UI
    coopEntryOverlay: document.getElementById('coopEntryOverlay'),
    btnCoopEntryClose: document.getElementById('btnCoopEntryClose'),
    btnCoopEntryCloseTop: document.getElementById('btnCoopEntryCloseTop'),
    btnCreateRoom: document.getElementById('btnCreateRoom'),
    btnNetConfig: document.getElementById('btnNetConfig'),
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
    levelupEquippedBar: document.getElementById('levelupEquippedBar'),
    levelupEquippedDetail: document.getElementById('levelupEquippedDetail'),
    coopLevelupStatus: document.getElementById('coopLevelupStatus'),
    cardContainer: document.getElementById('cardContainer'),
    btnReroll: document.getElementById('btnReroll'),
    rerollCountText: document.getElementById('rerollCountText'),
    btnBanish: document.getElementById('btnBanish'),
    banishCountText: document.getElementById('banishCountText'),
    btnPass: document.getElementById('btnPass'),
    btnAutoLevelUp: document.getElementById('btnAutoLevelUp'),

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
    btnPauseAutoLevelUp: document.getElementById('btnPauseAutoLevelUp'),
    btnPauseTabEquip: document.getElementById('btnPauseTabEquip'),
    btnPauseTabStats: document.getElementById('btnPauseTabStats'),
    pauseTabEquip: document.getElementById('pauseTabEquip'),
    pauseTabStats: document.getElementById('pauseTabStats'),
    pauseDetailStatsTop: document.getElementById('pauseDetailStatsTop'),
    pauseDetailStatsGrid: document.getElementById('pauseDetailStatsGrid'),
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
    pauseConfirmBackdrop: document.getElementById('pauseConfirmBackdrop'),
    pauseConfirmTitle: document.getElementById('pauseConfirmTitle'),
    pauseConfirmDesc: document.getElementById('pauseConfirmDesc'),
    btnPauseConfirmCancel: document.getElementById('btnPauseConfirmCancel'),
    btnPauseConfirmOk: document.getElementById('btnPauseConfirmOk'),

    victoryOverlay: document.getElementById('victoryOverlay'),
    victoryKicker: document.getElementById('victoryKicker'),
    victoryTitle: document.getElementById('victoryTitle'),
    victorySub: document.getElementById('victorySub'),
    victoryUnlockNote: document.getElementById('victoryUnlockNote'),
    victoryScoreBox: document.getElementById('victoryScoreBox'),
    victorySynergyTip: document.getElementById('victorySynergyTip'),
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
    gameoverSynergyTip: document.getElementById('gameoverSynergyTip'),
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
    codexAwakeningSection: document.getElementById('codexAwakeningSection'),
    codexReactionSection: document.getElementById('codexReactionSection'),
    codexEvoGrid: document.getElementById('codexEvoGrid'),
    codexAwakeningGrid: document.getElementById('codexAwakeningGrid'),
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
      pilotChallenges: {},
      hardUnlocked: false,
      freeWeaponPool: false,
      discoveredEvos: {},
      unlockedUpgrades: createDefaultUnlockedUpgrades(),
      bestRecord: null,
      runHistory: [],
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
          if (EVO_MAP[mappedEid] || (ELEMENT_AWAKENING_MAP && ELEMENT_AWAKENING_MAP[mappedEid])) {
            cleanEvos[mappedEid] = true;
          }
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

      const clearedChars = (parsed.clearedChars && typeof parsed.clearedChars === 'object') ? parsed.clearedChars : {};
      const runHistory = Array.isArray(parsed.runHistory) ? parsed.runHistory.slice(0, 10) : [];
      const hasAnyClear = Object.values(clearedChars).some(c => c && (c.normal || c.hard))
        || runHistory.some(r => r && (r.victory || (Number(r.stage) || 0) >= CONFIG.FINAL_STAGE));
      const hardUnlocked = !!(parsed.hardUnlocked || hasAnyClear);

      const nextSave = {
        ...base,
        unlockedChars: mergedChars,
        clearedChars,
        pilotChallenges: (parsed.pilotChallenges && typeof parsed.pilotChallenges === 'object') ? parsed.pilotChallenges : {},
        hardUnlocked,
        freeWeaponPool: !!(hardUnlocked && parsed.freeWeaponPool),
        discoveredEvos: cleanEvos,
        unlockedUpgrades: mergedUnlocked,
        bestRecord: bestRec,
        runHistory,
        selectedChar: selChar,
        selectedSkin: (parsed.selectedSkin && SKIN_MAP && SKIN_MAP[parsed.selectedSkin]) ? parsed.selectedSkin : 'default',
        selectedDiff: parsed.selectedDiff === 'hard' && hardUnlocked ? 'hard' : 'normal',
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

  const RUN_SAVE_KEY = 'neon_survivor_saved_run_v3';

  function saveRunCheckpoint(st) {
    if (!st || st.isCoop || !st.player) return;
    try {
      const p = st.player;
      const snap = {
        v: 3,
        savedAt: Date.now(),
        charId: st.charId,
        diffId: st.diffId,
        skinId: p.skinId || getSelectedSkinId(),
        equippedSkillId: (st.activeSkills && st.activeSkills[0] && st.activeSkills[0].id) || 'sk_shockwave',
        stage: st.stage,
        elapsed: st.elapsed,
        stageElapsed: st.stageElapsed,
        endless: !!st.endless,
        victoryAchieved: !!st.victoryAchieved,
        hiddenBossDefeated: !!st.hiddenBossDefeated,
        lastBossStage: st.lastBossStage || 0,
        bossesDefeated: st.bossesDefeated || 0,
        level: st.level,
        xp: st.xp,
        xpNext: st.xpNext,
        kills: st.kills,
        killsByType: st.killsByType ? { ...st.killsByType } : { normal: 0, elite: 0, boss: 0 },
        hitCount: st.hitCount || 0,
        peakDps: st.peakDps || 0,
        hp: p.hp,
        revives: p.revives || 0,
        rerolls: st.rerolls,
        banishes: st.banishes,
        banishedIds: { ...(st.banishedIds || {}) },
        upgrades: { ...(st.upgrades || {}) },
        evolutions: { ...(st.evolutions || {}) },
        relics: { ...(st.relics || {}) },
        curses: { ...(st.curses || {}) },
        maxBonuses: { ...(st.maxBonuses || {}) },
        maxBonusCount: st.maxBonusCount || 0,
        goldenSupplyCount: st.goldenSupplyCount || 0,
        damageLog: { ...(st.damageLog || {}) },
        autoLevelUp: !!st.autoLevelUp
      };
      localStorage.setItem(RUN_SAVE_KEY, JSON.stringify(snap));
    } catch {
      // ignore
    }
  }

  function loadRunCheckpoint() {
    try {
      const raw = localStorage.getItem(RUN_SAVE_KEY);
      if (!raw) return null;
      const snap = JSON.parse(raw);
      if (!snap || snap.v !== 3 || !CHAR_MAP[snap.charId]) return null;
      return snap;
    } catch {
      return null;
    }
  }

  function clearRunCheckpoint() {
    try {
      localStorage.removeItem(RUN_SAVE_KEY);
    } catch {
      // ignore
    }
  }

  function recordRunHistory(st, scoreVal, isVictory) {
    if (!st) return;
    const localP = getLocalPlayer(st);
    const charId = (localP && localP.charId) || st.charId;
    const weapons = [];
    const elements = [];
    for (const [uid, ulv] of Object.entries(st.upgrades || {})) {
      if (ulv <= 0) continue;
      const u = UPGRADE_MAP[uid];
      if (!u) continue;
      if (u.slotType === 'weapon') weapons.push(uid);
      else if (u.slotType === 'element') elements.push(uid);
    }
    const entry = {
      at: Date.now(),
      charId,
      diffId: st.diffId || 'normal',
      stage: st.stage || 1,
      elapsed: Math.round(st.elapsed || 0),
      kills: st.kills || 0,
      score: Number(scoreVal) || 0,
      victory: !!isVictory,
      curses: Object.keys(st.curses || {}).length,
      weapons,
      elements
    };
    if (!Array.isArray(saveData.runHistory)) saveData.runHistory = [];
    saveData.runHistory.unshift(entry);
    if (saveData.runHistory.length > 10) saveData.runHistory.length = 10;
    persistSave();
  }

  let saveData = loadSave();

  // =========================================================
  // 플레이어 외형 스킨 프리로더 및 썸네일 헬퍼
  // =========================================================
  const skinImages = {};
  let _lastSkinPreviewFrame = -1;
  function renderLobbySkinCanvases(now = performance.now(), force = false) {
    const canvases = document.querySelectorAll('canvas.skin-preview-canvas');
    if (!canvases.length) return;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const animFrame = Math.floor(now / 180) % 4;
    if (!force && animFrame === _lastSkinPreviewFrame) return;
    _lastSkinPreviewFrame = animFrame;

    for (const cv of canvases) {
      const skinId = cv.dataset.skinId;
      const skinDef = SKIN_MAP && SKIN_MAP[skinId];
      const img = skinDef && skinDef.src ? skinImages[skinDef.id] : null;
      if (!skinDef || !img || !img.complete || img.naturalWidth <= 0) continue;

      const rect = cv.getBoundingClientRect();
      const fallbackSize = Number(cv.dataset.size) || 64;
      const cssW = rect.width > 0 ? rect.width : fallbackSize;
      const cssH = rect.height > 0 ? rect.height : fallbackSize;
      const targetW = Math.max(1, Math.round(cssW * dpr));
      const targetH = Math.max(1, Math.round(cssH * dpr));
      if (cv.width !== targetW || cv.height !== targetH) {
        cv.width = targetW;
        cv.height = targetH;
      }

      const animMode = cv.dataset.anim || '0';
      let col = 0;
      if (animMode === '1') {
        col = animFrame;
      } else if (animMode === 'selected') {
        const card = cv.closest('.skin-card');
        col = (card && card.classList.contains('selected')) ? animFrame : 0;
      }

      const cols = skinDef.cols || 4;
      const rows = skinDef.rows || 4;
      const fw = img.naturalWidth / cols;
      const fh = img.naturalHeight / rows;
      const sx = Math.round(col * fw);
      const sy = 0;
      const sw = Math.round(fw);
      const sh = Math.round(fh);
      const dw = Math.round(cv.width);
      const dh = Math.round(cv.height);

      const pctx = cv.getContext('2d');
      if (!pctx) continue;
      pctx.setTransform(1, 0, 0, 1, 0, 0);
      pctx.clearRect(0, 0, dw, dh);
      pctx.imageSmoothingEnabled = false;
      pctx.shadowBlur = 0;
      pctx.shadowColor = 'transparent';
      pctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
    }
  }

  let _skinPreviewRafPending = false;
  function scheduleSkinPreviewRender() {
    if (_skinPreviewRafPending) return;
    _skinPreviewRafPending = true;
    requestAnimationFrame(() => {
      _skinPreviewRafPending = false;
      renderLobbySkinCanvases(performance.now(), true);
    });
  }

  function preloadSkins() {
    if (!Array.isArray(SKINS)) return;
    for (const s of SKINS) {
      if (!s || !s.src) continue;
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => renderLobbySkinCanvases(performance.now(), true);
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
    const size = mini ? 20 : 48;
    const anim = mini ? '0' : 'selected';
    scheduleSkinPreviewRender();
    return `<canvas class="${cls} skin-preview-canvas" data-skin-id="${s.id}" data-size="${size}" data-anim="${anim}" aria-hidden="true"></canvas>`;
  }

  function renderStageVisualHtml(charDef, skinId, mode = 'stage') {
    const c = charDef || CHAR_MAP.runner;
    const s = (SKIN_MAP && SKIN_MAP[skinId]) || (SKIN_MAP && SKIN_MAP.default);
    if (s && s.src) {
      const cls = mode === 'detail' ? 'skin-detail-sprite' : 'skin-stage-sprite';
      const size = mode === 'detail' ? 64 : 128;
      scheduleSkinPreviewRender();
      return `<canvas class="${cls} skin-preview-canvas" data-skin-id="${s.id}" data-size="${size}" data-anim="1" aria-hidden="true"></canvas>`;
    }
    const cls = mode === 'detail' ? 'stage-mecha-emblem detail-size' : 'stage-mecha-emblem';
    return `
      <span class="${cls}" style="--mecha-col:${c.color || '#00f0ff'}">
        <span class="mecha-core-ring"></span>
        <span class="mecha-core-icon">${c.icon || '💠'}</span>
      </span>
    `;
  }

  // =========================================================
  // 전역 런 상태 및 입력
  // =========================================================
  let state = null;
  let lobbyStep = 'home'; // 'home' | 'pilot' | 'skill' | 'coop'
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


  let coopLobbyView = null;
  let coopLocalReady = false;

  const App = (window.GameApp = {
    canvas,
    ctx,
    miniCanvas,
    miniCtx,
    ui,
    saveData,
    loadRunCheckpoint,
    saveRunCheckpoint,
    clearRunCheckpoint,
    skinImages,
    keys,
    drag,
    tapMove,
    autoAi,
    FREE_WEAPON_POOL_MODE,
    isFreeWeaponPoolEnabled: () => !!(saveData.hardUnlocked && saveData.freeWeaponPool),
    get state() { return state; },
    set state(v) { state = v; },
    get lobbyStep() { return lobbyStep; },
    set lobbyStep(v) { lobbyStep = v; },
    get codexTab() { return codexTab; },
    set codexTab(v) { codexTab = v; },
    get codexFilter() { return codexFilter; },
    set codexFilter(v) { codexFilter = v; },
    get currentCards() { return currentCards; },
    set currentCards(v) { currentCards = v; },
    get currentRelics() { return currentRelics; },
    set currentRelics(v) { currentRelics = v; },
    get currentEvoWeaponId() { return currentEvoWeaponId; },
    set currentEvoWeaponId(v) { currentEvoWeaponId = v; },
    get currentEvoBranches() { return currentEvoBranches; },
    set currentEvoBranches(v) { currentEvoBranches = v; },
    get coopEvoContext() { return coopEvoContext; },
    set coopEvoContext(v) { coopEvoContext = v; },
    get localModalLocked() { return localModalLocked; },
    set localModalLocked(v) { localModalLocked = v; },
    get pendingCoopAction() { return pendingCoopAction; },
    set pendingCoopAction(v) { pendingCoopAction = v; },
    get coopLobbyView() { return coopLobbyView; },
    set coopLobbyView(v) { coopLobbyView = v; },
    get coopLocalReady() { return coopLocalReady; },
    set coopLocalReady(v) { coopLocalReady = v; }
  });

  // 확장 모듈 지연 위임 래퍼 (spawner / renderer / ui_hud / ui_levelup / coop_ui)
  const render = (...a) => App.render(...a);
  const renderMinimap = (...a) => App.renderMinimap(...a);
  const spawnEnemy = (...a) => App.spawnEnemy(...a);
  const spawnDeathVisuals = (...a) => App.spawnDeathVisuals(...a);
  const updateFieldObjects = (...a) => App.updateFieldObjects(...a);
  const updateBiomeGimmick = (...a) => App.updateBiomeGimmick(...a);
  const triggerXpAmpLevelBonus = (...a) => App.triggerXpAmpLevelBonus(...a);
  const spawnWave = (...a) => App.spawnWave(...a);
  const spawnBossForStage = (...a) => App.spawnBossForStage(...a);
  const playUiSfx = (...a) => App.playUiSfx(...a);
  const setLobbyStep = (...a) => App.setLobbyStep(...a);
  const toggleEquipSkill = (...a) => App.toggleEquipSkill(...a);
  const renderLobby = (...a) => App.renderLobby(...a);
  const renderCodex = (...a) => App.renderCodex(...a);
  const renderBuildSummary = (...a) => App.renderBuildSummary(...a);
  const renderDamageMeter = (...a) => App.renderDamageMeter(...a);
  const updateHud = (...a) => App.updateHud(...a);
  const getSlotCounts = (...a) => App.getSlotCounts(...a);
  const processPendingLevelUps = (...a) => App.processPendingLevelUps(...a);
  const selectEvoBranch = (...a) => App.selectEvoBranch(...a);
  const rerollCards = (...a) => App.rerollCards(...a);
  const toggleBanishMode = (...a) => App.toggleBanishMode(...a);
  const banishCard = (...a) => App.banishCard(...a);
  const passLevelUp = (...a) => App.passLevelUp(...a);
  const selectCard = (...a) => App.selectCard(...a);
  const openRelicModal = (...a) => App.openRelicModal(...a);
  const openCoopRelicModal = (...a) => App.openCoopRelicModal(...a);
  const selectRelic = (...a) => App.selectRelic(...a);
  const updateCoopPickTimer = (...a) => App.updateCoopPickTimer(...a);
  const renderCoopRoom = (...a) => App.renderCoopRoom(...a);
  const updateCoopClient = (...a) => App.updateCoopClient(...a);
  const setActiveLobbyModeTab = (...a) => App.setActiveLobbyModeTab(...a);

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
      stageElapsed: 0,
      stage: 1,
      biome: getBiomeForStage(1),
      lastBossStage: 0,
      bossesDefeated: 0,
      level: 1,
      xp: 0,
      xpNext: Math.round(getXpForNextLevel(1) * coopScale.xpReq),
      pendingLevelUps: 0,
      pendingEvoQueue: [],
      autoLevelUp: false,
      kills: 0,
      killsByType: { normal: 0, elite: 0, boss: 0 },
      hitCount: 0,
      peakDps: 0,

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
    if (ui.pauseConfirmBackdrop) ui.pauseConfirmBackdrop.classList.add('hidden');
    ui.victoryOverlay.classList.add('hidden');
    ui.gameoverOverlay.classList.add('hidden');
    ui.codexOverlay.classList.add('hidden');
    if (ui.helpOverlay) ui.helpOverlay.classList.add('hidden');
    if (ui.coopEntryOverlay) ui.coopEntryOverlay.classList.add('hidden');
    if (ui.settingsOverlay) ui.settingsOverlay.classList.add('hidden');
    if (ui.netConfigOverlay) ui.netConfigOverlay.classList.add('hidden');
    if (ui.hostDisconnectOverlay) ui.hostDisconnectOverlay.classList.add('hidden');
  }

  const SKILL_ICON_SVG_MAP = {
    sk_shockwave: '<svg class="skill-svg-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke-dasharray="4 3"/><circle cx="12" cy="12" r="4.5"/><path d="M12 2V5M12 19V22M2 12H5M19 12H22"/></svg>',
    sk_cryostop: '<svg class="skill-svg-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2V22M3.5 7L20.5 17M20.5 7L3.5 17"/><path d="M9.5 4.5L12 7L14.5 4.5M9.5 19.5L12 17L14.5 19.5"/></svg>',
    sk_detonate: '<svg class="skill-svg-icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,2.5 14.8,8.5 21.5,9.3 16.4,13.7 17.9,20.3 12,16.8 6.1,20.3 7.6,13.7 2.5,9.3 9.2,8.5"/></svg>',
    sk_napalm: '<svg class="skill-svg-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12.5 2.5C13 6.2 17.5 7.8 17.5 12.6C17.5 16.5 15 20.2 11.8 21.2C8.2 20.5 6.5 17.3 6.5 13.8C6.5 10.9 8.1 8.5 9.6 7C9.5 9.1 10.5 10.4 11.6 10.8C11.3 8.2 11.5 5.2 12.5 2.5Z"/></svg>',
    sk_gravity: '<svg class="skill-svg-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3A9 9 0 0 1 21 12"/><path d="M12 21A9 9 0 0 1 3 12"/><path d="M12 6.5A5.5 5.5 0 0 1 17.5 12"/><path d="M12 17.5A5.5 5.5 0 0 1 6.5 12"/></svg>',
    sk_plague: '<svg class="skill-svg-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="2.2"/><circle cx="12" cy="6.2" r="3.4"/><circle cx="7" cy="15.2" r="3.4"/><circle cx="17" cy="15.2" r="3.4"/></svg>',
    sk_overdrive_burst: '<svg class="skill-svg-icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="13.5,2 4.5,13.5 11.5,13.5 10.5,22 19.5,10.5 12.5,10.5"/></svg>',
    sk_orbital_strike: '<svg class="skill-svg-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2V6M12 18V22M2 12H6M18 12H22"/></svg>'
  };

  function setupSkillBarLabels() {
    if (!state) return;
    const localP = getLocalPlayer(state);
    const skills = (localP && localP.activeSkills) || state.activeSkills || [];
    skills.forEach((sk, idx) => {
      const def = SKILL_MAP[sk.id];
      const slotUi = ui.skillBtns[idx];
      if (!def || !slotUi) return;
      // 로비 스킬 탭과 동일한 아이콘(data.js def.icon)으로 통일
      slotUi.icon.textContent = def.icon;
      slotUi.name.textContent = def.shortName || def.name;
      if (slotUi.btn && def.color) {
        slotUi.btn.style.setProperty('--skill-accent', def.color);
      }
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
    if (ui.pauseConfirmBackdrop) ui.pauseConfirmBackdrop.classList.add('hidden');
    if (ui.pauseOverlay) ui.pauseOverlay.classList.add('hidden');
    if (ui.codexOverlay) ui.codexOverlay.classList.add('hidden');
  }

  function startGame(coopOpts = null, resumeSnap = null) {
    Sound.init();
    Sound.startBgm('normal');
    clearActiveInputs();
    currentCards = [];
    currentRelics = [];
    localModalLocked = false;
    pendingCoopAction = false;
    coopLobbyView = null;

    if (!coopOpts && !resumeSnap) {
      clearRunCheckpoint();
    }
    if (resumeSnap && !coopOpts) {
      if (CHAR_MAP[resumeSnap.charId]) saveData.selectedChar = resumeSnap.charId;
      if (resumeSnap.diffId === 'hard' && saveData.hardUnlocked) saveData.selectedDiff = 'hard';
      else saveData.selectedDiff = 'normal';
      if (resumeSnap.equippedSkillId && SKILL_MAP[resumeSnap.equippedSkillId]) {
        saveData.equippedSkills = [resumeSnap.equippedSkillId];
      }
    }

    state = createInitialState(coopOpts);
    if (resumeSnap && !coopOpts && state.player) {
      const p = state.player;
      state.stage = resumeSnap.stage || 1;
      state.elapsed = resumeSnap.elapsed || 0;
      state.stageElapsed = resumeSnap.stageElapsed || 0;
      state.endless = !!resumeSnap.endless;
      state.victoryAchieved = !!resumeSnap.victoryAchieved;
      state.hiddenBossDefeated = !!resumeSnap.hiddenBossDefeated;
      state.lastBossStage = resumeSnap.lastBossStage || 0;
      state.bossesDefeated = resumeSnap.bossesDefeated || 0;
      state.level = resumeSnap.level || 1;
      state.xp = resumeSnap.xp || 0;
      state.xpNext = resumeSnap.xpNext || getXpForNextLevel(state.level);
      state.kills = resumeSnap.kills || 0;
      state.killsByType = resumeSnap.killsByType ? { ...resumeSnap.killsByType } : { normal: 0, elite: 0, boss: 0 };
      state.hitCount = resumeSnap.hitCount || 0;
      state.peakDps = resumeSnap.peakDps || 0;
      state.rerolls = resumeSnap.rerolls ?? state.rerolls;
      state.banishes = resumeSnap.banishes ?? state.banishes;
      state.banishedIds = { ...(resumeSnap.banishedIds || {}) };
      state.upgrades = { ...(resumeSnap.upgrades || {}) };
      state.evolutions = { ...(resumeSnap.evolutions || {}) };
      state.relics = { ...(resumeSnap.relics || {}) };
      state.curses = { ...(resumeSnap.curses || {}) };
      state.maxBonuses = { ...(resumeSnap.maxBonuses || {}) };
      state.maxBonusCount = resumeSnap.maxBonusCount || 0;
      state.goldenSupplyCount = resumeSnap.goldenSupplyCount || 0;
      state.damageLog = { ...(resumeSnap.damageLog || {}) };
      state.autoLevelUp = !!resumeSnap.autoLevelUp;
      state.biome = getBiomeForStage(state.stage);
      p.upgrades = state.upgrades;
      p.evolutions = state.evolutions;
      p.relics = state.relics;
      p.curses = state.curses;
      p.maxBonuses = state.maxBonuses;
      p.banishedIds = state.banishedIds;
      p.rerolls = state.rerolls;
      p.banishes = state.banishes;
      p.revives = resumeSnap.revives ?? p.revives;
      state.revives = p.revives;
      Combat.recomputeStats(state, p);
      p.hp = clamp(resumeSnap.hp || p.maxHp, 1, p.maxHp);
      p.invuln = 2.0;
    }
    try {
      if (!history.state || !history.state.neonInGame) {
        history.pushState({ neonInGame: true }, '');
      }
    } catch {
      // ignore history API restriction
    }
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
    lobbyStep = 'home';
    setActiveLobbyModeTab('solo');
    renderLobby();
    if (pendingSwReload && !swReloading) {
      swReloading = true;
      window.location.reload();
    }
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
        if (ui.pauseConfirmBackdrop) ui.pauseConfirmBackdrop.classList.add('hidden');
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
      if (ui.pauseConfirmBackdrop) ui.pauseConfirmBackdrop.classList.add('hidden');
      renderBuildSummary(ui.pauseStats, ui.pauseBuild, ui.pauseDetailBox, ui.pauseSlotInfo);
      ui.pauseOverlay.classList.remove('hidden');
    } else if (state.mode === 'paused') {
      if (ui.pauseConfirmBackdrop) ui.pauseConfirmBackdrop.classList.add('hidden');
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
        const healAmt = Math.round(pl.maxHp * 0.35);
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
      // v7.26: 60F 최종 보스 격파 즉시 HARD·자유 무기고 해금 플래그 선저장 (모달 전 이탈/새로고침 유실 방지)
      const localP0 = getLocalPlayer(state);
      const clearCharId = (localP0 && localP0.charId) || state.charId;
      state._newlyUnlockedHard = !saveData.hardUnlocked;
      saveData.hardUnlocked = true;
      if (!saveData.clearedChars[clearCharId]) saveData.clearedChars[clearCharId] = {};
      saveData.clearedChars[clearCharId][state.diffId] = true;
      persistSave();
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
    const newlyUnlockedHard = !!(state._newlyUnlockedHard || !saveData.hardUnlocked);
    state._newlyUnlockedHard = false;
    saveData.hardUnlocked = true;
    if (!saveData.clearedChars[charId]) saveData.clearedChars[charId] = {};
    saveData.clearedChars[charId][state.diffId] = true;
    const curseCnt = Object.keys(state.curses || {}).length;
    saveData.clearedChars[charId].maxCurses = Math.max(saveData.clearedChars[charId].maxCurses || 0, curseCnt);
    if (isHiddenEnding) {
      saveData.clearedChars[charId].hidden80 = true;
    }

    // v7.21 파일럿별 특수 도전 도장 판정
    if (!saveData.pilotChallenges || typeof saveData.pilotChallenges !== 'object') saveData.pilotChallenges = {};
    const chDef = PILOT_CHALLENGES && PILOT_CHALLENGES[charId];
    let newlyClearedChallenge = null;
    if (chDef && !saveData.pilotChallenges[chDef.id]) {
      const ts = (localP && localP.stats && localP.stats.tagSets) || (Combat.calcWeaponTagSets ? Combat.calcWeaponTagSets(state.upgrades || {}) : null);
      const rc = (ts && ts.roleCounts) || {};
      const awCount = Object.keys(state.evolutions || {}).filter(id => ELEMENT_AWAKENING_MAP && ELEMENT_AWAKENING_MAP[id]).length;
      let cleared = false;
      if (chDef.id === 'ch_runner_proj4') cleared = (rc.projectile || 0) >= 4;
      else if (chDef.id === 'ch_aegis_melee4') cleared = (rc.melee || 0) >= 4;
      else if (chDef.id === 'ch_arcmage_aw2') cleared = awCount >= 2;
      else if (chDef.id === 'ch_operator_sum4') cleared = (rc.summon || 0) >= 4;
      else if (chDef.id === 'ch_deadeye_norev') cleared = ((localP && localP.revivesUsed) || 0) === 0;
      else if (chDef.id === 'ch_crimson_curse3') cleared = curseCnt >= 3;
      if (cleared) {
        saveData.pilotChallenges[chDef.id] = true;
        newlyClearedChallenge = chDef;
      }
    }

    clearRunCheckpoint();
    recordRunHistory(state, rec.score, true);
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
      const unlockMsgs = [];
      if (newlyUnlockedHard) unlockMsgs.push('🔥 하드 모드 & 🔓 자유 무기고 해금 완료!');
      if (newlyClearedChallenge) unlockMsgs.push(`🏅 파일럿 도전 달성: ${newlyClearedChallenge.icon} ${newlyClearedChallenge.name}!`);
      if (unlockMsgs.length > 0) {
        ui.victoryUnlockNote.textContent = unlockMsgs.join(' · ');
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
    if (App.renderSynergyTip) App.renderSynergyTip(ui.victorySynergyTip, state);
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
    clearRunCheckpoint();
    const rec = updateBestRecord(state);
    recordRunHistory(state, rec.score, false);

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
    if (App.renderSynergyTip) App.renderSynergyTip(ui.gameoverSynergyTip, state);
    renderBuildSummary(ui.gameoverStats, ui.gameoverBuild, ui.gameoverDetailBox);
    renderCoopMvpBoard(ui.gameoverCoopMvp, ui.gameoverCoopMvpList);
    renderDamageMeter(ui.gameoverDamageMeter);
    ui.gameoverOverlay.classList.remove('hidden');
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

  // v7.26: 장착 무기 최장 유효 사거리 계산 (AUTO 교전 거리 보정용)
  function getMaxEquippedWeaponRange(st, pl) {
    const upg = (pl && pl.upgrades) || (st && st.upgrades) || {};
    const areaM = ((pl && pl.stats && pl.stats.areaMult) || (st && st.stats && st.stats.areaMult) || 1);
    let maxR = 0;
    const rangeTable = {
      orbital: 115, katana: 155, hammer: 175, flamer: 185, coil: 165,
      aegis_bash: 155, blood_whip: 175, blood_scythe: 165, blood_nova: 170,
      lance: 360, frost: 240, trail: 150, hazard: 280, blood_spike: 280,
      drone: 360, turret: 380, clone: 400, wisp: 380, pylon: 300, over_sentinel: 420, crimson_bat: 320,
      pulse: 460, homing: 500, shrapnel: 320, ricochet_disc: 420, icicle: 440,
      arc_boomerang: 360, rail_sniper: 560, photon_crossbow: 520, mark_revolver: 480,
      chain: 380, laser: 440, thunder: 440, blackhole: 360, meteor_strike: 420, ion_cannon: 480
    };
    for (const [id, lv] of Object.entries(upg)) {
      if (!lv || lv <= 0) continue;
      const baseR = rangeTable[id];
      if (baseR) {
        const scaled = baseR <= 200 ? Math.round(baseR * Math.min(1.35, areaM)) : baseR;
        if (scaled > maxR) maxR = scaled;
      }
    }
    return maxR > 0 ? maxR : 320;
  }

  function computeAutoMoveVector(st, pl) {
    if (!st || !pl || pl.downed || pl.eliminated) return { dx: 0, dy: 0 };

    let fx = 0;
    let fy = 0;
    let dangerLevel = 0;
    const px = pl.x;
    const py = pl.y;
    const pr = pl.r || 10;
    const effRange = getMaxEquippedWeaponRange(st, pl);
    const rangeCapNorm = clamp(effRange * 0.72, 95, 210);
    const rangeCapElite = clamp(effRange * 0.80, 115, 245);
    const rangeCapBoss = clamp(effRange * 0.88, 135, 295);

    // 1) 적 회피 (보스/엘리트 가중 + 근접 선회 + 장착 무기 사거리 비율 보정)
    let nearestEnemyDist = Infinity;
    let nearEnemyDx = 0;
    let nearEnemyDy = 0;
    let engageTarget = null;
    let engageDist2 = Infinity;
    const enemies = st.enemies || [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e || e.dead || e.isDecoy) continue;
      const dx = px - e.x;
      const dy = py - e.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < engageDist2) {
        engageDist2 = d2;
        engageTarget = e;
      }
      const avoidR = (e.isBoss ? rangeCapBoss : (e.isElite ? rangeCapElite : rangeCapNorm)) + (e.r || 14);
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
    const strafeRange = Math.min(190, rangeCapNorm + 15);
    if (nearestEnemyDist < strafeRange) {
      // 직진 후퇴로 구석에 몰리지 않도록 접선 선회 성분 혼합
      const strafeDir = ((Math.floor(st.elapsed * 0.45) % 2) === 0) ? 1 : -1;
      const strafeW = (1 - nearestEnemyDist / strafeRange) * 0.95;
      fx += -nearEnemyDy * strafeDir * strafeW;
      fy += nearEnemyDx * strafeDir * strafeW;
    }
    // 위험도가 낮고 최단 적이 최장 무기 사거리 밖에 있으면 교전 거리까지 접근
    if (engageTarget && dangerLevel < 0.65) {
      const ed = Math.sqrt(engageDist2) || 1;
      const desiredDist = Math.max(90, effRange * 0.78);
      if (ed > desiredDist && ed < 720) {
        const pullW = clamp((ed - desiredDist) / 220, 0.25, 1.15);
        fx += ((engageTarget.x - px) / ed) * pullW;
        fy += ((engageTarget.y - py) / ed) * pullW;
      }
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
    if (!App.hasActiveBoss || !App.hasActiveBoss()) {
      state.stageElapsed = (state.stageElapsed || 0) + dt;
    }

    if (state.combo.count > 0) {
      state.combo.timer -= dt;
      if (state.combo.timer <= 0) { state.combo.count = 0; state.combo.timer = 0; }
    }

    if (state.fever.active > 0) {
      const feverDur = state.fever.maxDuration || (localP && localP.stats && localP.stats.feverDuration) || CONFIG.FEVER_DURATION;
      state.fever.active = Math.max(0, state.fever.active - dt);
      state.fever.gauge = (state.fever.active / feverDur) * CONFIG.FEVER_MAX;
    }

    // 스테이지 · 바이옴 전환 · 보스 출현 체크 (보스전 중에는 스테이지 타이머 정지)
    const curAvgDps = Math.round(Combat.getAverageDps(state));
    if (curAvgDps > (state.peakDps || 0)) state.peakDps = curAvgDps;
    const nextStage = Math.floor((state.stageElapsed || 0) / CONFIG.STAGE_DURATION) + 1;
    if (nextStage > state.stage) {
      const cappedStage = (!state.endless && nextStage > CONFIG.FINAL_STAGE) ? CONFIG.FINAL_STAGE : nextStage;
      if (cappedStage > state.stage) {
        state.stage = cappedStage;
        if (!state.isCoop) saveRunCheckpoint(state);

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
        const stunned = !e.isBoss && e.status && e.status.stun > 0;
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
                    r: 4.8, dmg: e.dmg, life: 3.0, color: e.isDecoy ? '#c084fc' : '#ff3b6b',
                    fromSlowed: !!(e.status && e.status.slow > 0)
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
          Combat.addFloatText(state, nearest.x, nearest.y + (nearest.r || 10) + 24, 'MAGNET!', '#38bdf8', 14, true);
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
  // 이벤트 바인딩
  // =========================================================
  function handleResize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    App.dpr = dpr;
    canvas.width = Math.max(1, Math.round(vw * dpr));
    canvas.height = Math.max(1, Math.round(vh * dpr));
    canvas.style.width = `${vw}px`;
    canvas.style.height = `${vh}px`;
    lobbyRenderedOnce = false;
    lastFrozenRenderMode = null;
    renderLobbySkinCanvases(performance.now(), true);
    if (state) {
      state.camera.w = vw;
      state.camera.h = vh;
      state.camera.zoom = vw <= 720 ? CONFIG.ZOOM_MOBILE : CONFIG.ZOOM_DESKTOP;
    }
  }
  window.addEventListener('resize', handleResize);
  handleResize();

  // 모바일 뒤로가기 가드: 인게임 중 popstate 시 로비 이탈 확인 모달 표시
  window.addEventListener('popstate', () => {
    if (!state) return;
    const inGameModes = ['playing', 'paused', 'levelup', 'relic', 'evo_choice', 'coop_levelup', 'coop_relic'];
    if (!inGameModes.includes(state.mode)) return;
    try {
      history.pushState({ neonInGame: true }, '');
    } catch {
      // ignore
    }
    if (state.mode === 'playing') {
      togglePause();
    } else if (ui.pauseOverlay && ui.pauseOverlay.classList.contains('hidden')) {
      ui.pauseOverlay.classList.remove('hidden');
      renderBuildSummary(ui.pauseStats, ui.pauseBuild, ui.pauseDetailBox, ui.pauseSlotInfo);
    }
    openPauseConfirm('lobby');
  });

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
      if (e.code === 'Escape' && ui.pauseConfirmBackdrop && !ui.pauseConfirmBackdrop.classList.contains('hidden')) {
        closePauseConfirm();
        return;
      }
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
      y: clamp(cam.y + (sy - (canvas.height * 0.5 + (cam.offsetY || 0))) / zoom, margin, CONFIG.WORLD_SIZE - margin)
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
    playUiSfx('pickup');
  });
  ui.btnDiffHard.addEventListener('click', () => {
    if (!saveData.hardUnlocked) return;
    saveData.selectedDiff = 'hard';
    persistSave();
    renderLobby();
    playUiSfx('pickup');
  });
  if (ui.btnFreeWeaponPool) {
    ui.btnFreeWeaponPool.addEventListener('click', () => {
      if (!saveData.hardUnlocked) {
        playUiSfx('hit');
        return;
      }
      saveData.freeWeaponPool = !saveData.freeWeaponPool;
      persistSave();
      renderLobby();
      playUiSfx('pickup');
    });
  }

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

  if (ui.lobbyBottomNav) {
    ui.lobbyBottomNav.addEventListener('click', (e) => {
      const btn = e.target.closest('.bottom-nav-btn[data-tab]');
      if (!btn || App.lobbyStep === 'coop') return;
      const target = btn.dataset.tab;
      if (target && target !== App.lobbyStep) {
        setLobbyStep(target);
        playUiSfx('pickup');
      }
    });
  }

  if (ui.lobbyStageLoadout) {
    ui.lobbyStageLoadout.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-goto-tab]');
      if (!chip || App.lobbyStep === 'coop') return;
      const target = chip.dataset.gotoTab;
      if (target) {
        setLobbyStep(target);
        playUiSfx('pickup');
      }
    });
  }

  const openHelpModal = () => {
    if (typeof App.renderHelpModal === 'function') App.renderHelpModal();
    if (ui.helpOverlay) ui.helpOverlay.classList.remove('hidden');
    playUiSfx('pickup');
  };
  const closeHelpModal = () => {
    if (ui.helpOverlay) ui.helpOverlay.classList.add('hidden');
  };
  if (ui.btnOpenHelp) ui.btnOpenHelp.addEventListener('click', openHelpModal);
  if (ui.lobbyBestScoreBtn) ui.lobbyBestScoreBtn.addEventListener('click', openHelpModal);
  if (ui.btnHelpClose) ui.btnHelpClose.addEventListener('click', closeHelpModal);
  if (ui.btnHelpCloseTop) ui.btnHelpCloseTop.addEventListener('click', closeHelpModal);

  if (ui.btnOpenCoopModal && ui.coopEntryOverlay) {
    ui.btnOpenCoopModal.addEventListener('click', () => {
      if (ui.joinRoomError) ui.joinRoomError.classList.add('hidden');
      if (ui.inputRoomCode) ui.inputRoomCode.value = '';
      ui.coopEntryOverlay.classList.remove('hidden');
      playUiSfx('pickup');
    });
  }
  const closeCoopEntryModal = () => {
    if (ui.coopEntryOverlay) ui.coopEntryOverlay.classList.add('hidden');
  };
  if (ui.btnCoopEntryClose) ui.btnCoopEntryClose.addEventListener('click', closeCoopEntryModal);
  if (ui.btnCoopEntryCloseTop) ui.btnCoopEntryCloseTop.addEventListener('click', closeCoopEntryModal);

  ui.btnStart.addEventListener('click', () => startGame());
  if (ui.btnContinueRun) {
    ui.btnContinueRun.addEventListener('click', () => {
      const snap = loadRunCheckpoint();
      if (snap) startGame(null, snap);
      else renderLobby();
    });
  }
  const switchPauseTab = (tabName) => {
    const isStats = tabName === 'stats';
    if (ui.btnPauseTabEquip) {
      ui.btnPauseTabEquip.classList.toggle('active', !isStats);
      ui.btnPauseTabEquip.setAttribute('aria-selected', !isStats ? 'true' : 'false');
    }
    if (ui.btnPauseTabStats) {
      ui.btnPauseTabStats.classList.toggle('active', isStats);
      ui.btnPauseTabStats.setAttribute('aria-selected', isStats ? 'true' : 'false');
    }
    if (ui.pauseTabEquip) ui.pauseTabEquip.classList.toggle('hidden', isStats);
    if (ui.pauseTabStats) ui.pauseTabStats.classList.toggle('hidden', !isStats);
    if (isStats && App.renderPauseDetailStats) App.renderPauseDetailStats();
    playUiSfx('pickup');
  };
  if (ui.btnPauseTabEquip) ui.btnPauseTabEquip.addEventListener('click', () => switchPauseTab('equip'));
  if (ui.btnPauseTabStats) ui.btnPauseTabStats.addEventListener('click', () => switchPauseTab('stats'));

  if (ui.evoCutin) {
    ui.evoCutin.addEventListener('click', () => dismissEvoCutin());
  }

  if (ui.codexTabs) {
    ui.codexTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.codex-tab-btn[data-codex-tab]');
      if (!btn) return;
      const tabVal = btn.dataset.codexTab;
      codexTab = (tabVal === 'reaction' || tabVal === 'awakening') ? tabVal : 'evo';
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

  let pendingPauseConfirmAction = null;

  function closePauseConfirm() {
    pendingPauseConfirmAction = null;
    if (ui.pauseConfirmBackdrop) ui.pauseConfirmBackdrop.classList.add('hidden');
  }

  function openPauseConfirm(actionType) {
    if (!ui.pauseConfirmBackdrop) {
      if (actionType === 'restart') {
        updateBestRecord(state);
        startGame();
      } else {
        returnToLobby();
      }
      return;
    }
    pendingPauseConfirmAction = actionType;
    if (actionType === 'restart') {
      if (ui.pauseConfirmTitle) ui.pauseConfirmTitle.textContent = '게임을 다시 시작할까요?';
      if (ui.pauseConfirmDesc) ui.pauseConfirmDesc.textContent = '현재 진행 중인 빌드가 초기화되고 처음부터 시작합니다.';
      if (ui.btnPauseConfirmOk) ui.btnPauseConfirmOk.textContent = '다시 시작';
    } else {
      if (ui.pauseConfirmTitle) ui.pauseConfirmTitle.textContent = '정말 로비로 나갈까요?';
      if (ui.pauseConfirmDesc) ui.pauseConfirmDesc.textContent = '현재 전투를 종료하고 로비 화면으로 이동합니다.';
      if (ui.btnPauseConfirmOk) ui.btnPauseConfirmOk.textContent = '로비로 이동';
    }
    ui.pauseConfirmBackdrop.classList.remove('hidden');
    playUiSfx('pickup');
  }

  ui.btnResume.addEventListener('click', togglePause);
  ui.btnRestartPause.addEventListener('click', () => openPauseConfirm('restart'));
  ui.btnLobbyPause.addEventListener('click', () => openPauseConfirm('lobby'));
  const handleToggleAutoLevelUp = () => {
    if (!state || state.isCoop) return;
    state.autoLevelUp = !state.autoLevelUp;
    if (App.syncAutoLevelUpButtons) App.syncAutoLevelUpButtons();
    playUiSfx('pickup');
    if (state.autoLevelUp && state.mode === 'levelup' && App.isFullBuildMaxed && App.isFullBuildMaxed()) {
      ui.levelupOverlay.classList.add('hidden');
      App.currentCards = [];
      state.pendingLevelUps = (state.pendingLevelUps || 0) + 1;
      processPendingLevelUps();
    }
  };
  if (ui.btnAutoLevelUp) ui.btnAutoLevelUp.addEventListener('click', handleToggleAutoLevelUp);
  if (ui.btnPauseAutoLevelUp) ui.btnPauseAutoLevelUp.addEventListener('click', handleToggleAutoLevelUp);
  if (ui.btnPauseConfirmCancel) ui.btnPauseConfirmCancel.addEventListener('click', closePauseConfirm);
  if (ui.pauseConfirmBackdrop) {
    ui.pauseConfirmBackdrop.addEventListener('click', (e) => {
      if (e.target === ui.pauseConfirmBackdrop) closePauseConfirm();
    });
  }
  if (ui.btnPauseConfirmOk) {
    ui.btnPauseConfirmOk.addEventListener('click', () => {
      const act = pendingPauseConfirmAction;
      closePauseConfirm();
      if (act === 'restart') {
        updateBestRecord(state);
        startGame();
      } else if (act === 'lobby') {
        returnToLobby();
      }
    });
  }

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
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.textContent = active ? onText : offText;
    };
    const applyPauseChip = (btn, active, label) => {
      if (!btn) return;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.innerHTML = `<span class="pause-toggle-dot"></span><span>${label}</span>`;
    };

    applyPauseChip(ui.btnBgm, bgmEnabledState, 'BGM');
    applyToggleBtn(ui.btnSetBgm, bgmEnabledState, '🎵 BGM 켜짐', '🔇 BGM 꺼짐');
    applyPauseChip(ui.btnSfx, sfxEnabledState, 'SFX');
    applyToggleBtn(ui.btnSetSfx, sfxEnabledState, '🔊 SFX 켜짐', '🔇 SFX 꺼짐');
    applyPauseChip(ui.btnAmbient, ambOn, '이펙트');
    applyToggleBtn(ui.btnSetAmbient, ambOn, '✨ 배경효과 켜짐', '✨ 배경효과 꺼짐');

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
    if (ui.startOverlay) ui.startOverlay.classList.toggle('no-ambient', !ambOn);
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
  if (ui.btnSettingsForceUpdate) {
    ui.btnSettingsForceUpdate.addEventListener('click', async () => {
      const btn = ui.btnSettingsForceUpdate;
      btn.disabled = true;
      btn.textContent = '🔄 최신 버전 확인 중...';
      playUiSfx('pickup');
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister()));
        }
      } catch (_) {}
      swReloading = true;
      window.location.reload();
    });
  }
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


  // 모바일 앱 전환·새로고침·종료 시 입력 초기화 및 진행 중인 런 최고 기록 영구 저장
  const flushBestOnExit = () => {
    clearActiveInputs();
    if (state) updateBestRecord(state);
  };
  window.addEventListener('pagehide', flushBestOnExit);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushBestOnExit();
  });


  Object.assign(App, {
    createDefaultUnlockedUpgrades,
    persistSave,
    getSelectedSkinId,
    renderSkinThumbHtml,
    renderStageVisualHtml,
    formatTime,
    calcRunScore,
    updateBestRecord,
    getLocalPlayer,
    getCoopScale,
    showBanner,
    formatOverclockBadge,
    triggerEvoCutin,
    dismissEvoCutin,
    hideAllGameModals,
    setupSkillBarLabels,
    resetAllPlayerInputsOnHost,
    closePauseIfOpen,
    startGame,
    returnToLobby,
    togglePause,
    handleHostNetEvent,
    openVictoryModal,
    handlePlayerDeath,
    getMoveInput,
    updateCoopLinks,
    triggerSosVisual,
    clearActiveInputs,
    syncSettingsUi
  });

  // =========================================================
  // 초기화 & 프레임 루프 (모든 확장 모듈 로드 이후 부팅)
  // =========================================================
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
      renderLobbySkinCanvases(now, false);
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

  let appBooted = false;
  function bootGameApp() {
    if (appBooted) return;
    if (typeof App.renderLobby !== 'function' || typeof App.render !== 'function') return;
    appBooted = true;
    syncSettingsUi();
    renderLobby();
    lastTime = performance.now();
    requestAnimationFrame(loop);
  }
  // defer 스크립트 실행 시 document.readyState는 이미 'interactive'이며,
  // 후속 defer 모듈(spawner/renderer/ui_hud/ui_levelup/coop_ui) 로드 완료 후 DOMContentLoaded가 발생함
  if (document.readyState === 'complete' && typeof App.renderLobby === 'function' && typeof App.render === 'function') {
    queueMicrotask(bootGameApp);
  } else {
    document.addEventListener('DOMContentLoaded', bootGameApp, { once: true });
    window.addEventListener('load', bootGameApp, { once: true });
  }
})();