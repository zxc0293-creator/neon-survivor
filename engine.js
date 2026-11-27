/* =========================================================
   NEON CORE SURVIVOR v5.2 - Master Engine & Renderer (engine.js)
   모바일 최적화 HUD / 모듈 탭 상세보기 / 장착 스킬 2슬롯 /
   5개 바이옴 & 기믹 / 필드 포드·제단 / 피버·그레이즈 / PWA
   ========================================================= */

(() => {
  const {
    CONFIG, DIFFICULTIES, getTimeScaling,
    CHARACTERS, CHAR_MAP, ACTIVE_SKILLS, SKILL_MAP,
    BIOMES, getBiomeForStage, CATEGORY_META,
    UPGRADES, UPGRADE_MAP, REACTIONS,
    EVOLUTIONS, EVO_MAP, CURSES, CURSE_MAP,
    RELICS, RELIC_MAP, META_UPGRADES,
    ENEMIES, WAVE_EVENTS, BOSSES,
    getDamageSourceLabel, getEvolutionHint, isEvolutionPartnerForOwned
  } = window.GAME_DATA;

  const Sound = window.SoundEngine;
  const Combat = window.CombatSystem;
  const { clamp, distSq } = Combat;

  // =========================================================
  // PWA 서비스 워커 등록
  // =========================================================
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  // =========================================================
  // DOM 캐싱
  // =========================================================
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const miniCanvas = document.getElementById('minimapCanvas');
  const miniCtx = miniCanvas.getContext('2d');

  const ui = {
    feverFrame: document.getElementById('feverFrame'),
    evoCutin: document.getElementById('evoCutin'),
    evoCutinIcon: document.getElementById('evoCutinIcon'),
    evoCutinName: document.getElementById('evoCutinName'),
    evoCutinDesc: document.getElementById('evoCutinDesc'),

    hud: document.getElementById('hud'),
    levelText: document.getElementById('levelText'),
    stageText: document.getElementById('stageText'),
    timerText: document.getElementById('timerText'),
    biomePill: document.getElementById('biomePill'),
    modeBadge: document.getElementById('modeBadge'),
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
    runCoreText: document.getElementById('runCoreText'),
    comboInline: document.getElementById('comboInline'),
    comboCount: document.getElementById('comboCount'),
    curseBadge: document.getElementById('curseBadge'),
    curseCount: document.getElementById('curseCount'),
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
        icon: document.getElementById('iconSkill0'),
        name: document.getElementById('nameSkill0')
      },
      {
        btn: document.getElementById('skillBtn1'),
        cd: document.getElementById('cdSkill1'),
        icon: document.getElementById('iconSkill1'),
        name: document.getElementById('nameSkill1')
      }
    ],

    startOverlay: document.getElementById('startOverlay'),
    lobbyCoreText: document.getElementById('lobbyCoreText'),
    btnDiffNormal: document.getElementById('btnDiffNormal'),
    btnDiffHard: document.getElementById('btnDiffHard'),
    charGrid: document.getElementById('charGrid'),
    skillLoadoutCount: document.getElementById('skillLoadoutCount'),
    skillLoadoutGrid: document.getElementById('skillLoadoutGrid'),
    bestRecordBox: document.getElementById('bestRecordBox'),
    bestStageText: document.getElementById('bestStageText'),
    bestTimeText: document.getElementById('bestTimeText'),
    bestKillText: document.getElementById('bestKillText'),
    btnStart: document.getElementById('btnStart'),
    btnOpenShop: document.getElementById('btnOpenShop'),
    btnOpenCodex: document.getElementById('btnOpenCodex'),

    levelupOverlay: document.getElementById('levelupOverlay'),
    levelupTitle: document.getElementById('levelupTitle'),
    levelupSub: document.getElementById('levelupSub'),
    levelupSlotInfo: document.getElementById('levelupSlotInfo'),
    cardContainer: document.getElementById('cardContainer'),
    btnReroll: document.getElementById('btnReroll'),
    rerollCountText: document.getElementById('rerollCountText'),
    btnPass: document.getElementById('btnPass'),

    relicOverlay: document.getElementById('relicOverlay'),
    relicContainer: document.getElementById('relicContainer'),

    pauseOverlay: document.getElementById('pauseOverlay'),
    btnBgm: document.getElementById('btnBgm'),
    btnSfx: document.getElementById('btnSfx'),
    pauseStats: document.getElementById('pauseStats'),
    pauseBuild: document.getElementById('pauseBuild'),
    pauseDetailBox: document.getElementById('pauseDetailBox'),
    btnResume: document.getElementById('btnResume'),
    btnPauseCodex: document.getElementById('btnPauseCodex'),
    btnRestartPause: document.getElementById('btnRestartPause'),
    btnLobbyPause: document.getElementById('btnLobbyPause'),

    victoryOverlay: document.getElementById('victoryOverlay'),
    victorySub: document.getElementById('victorySub'),
    victoryUnlockNote: document.getElementById('victoryUnlockNote'),
    victoryCoresEarned: document.getElementById('victoryCoresEarned'),
    victoryStats: document.getElementById('victoryStats'),
    victoryDamageMeter: document.getElementById('victoryDamageMeter'),
    victoryBuild: document.getElementById('victoryBuild'),
    victoryDetailBox: document.getElementById('victoryDetailBox'),
    btnEndless: document.getElementById('btnEndless'),
    btnLobbyVictory: document.getElementById('btnLobbyVictory'),

    gameoverOverlay: document.getElementById('gameoverOverlay'),
    gameoverCoresEarned: document.getElementById('gameoverCoresEarned'),
    gameoverStats: document.getElementById('gameoverStats'),
    gameoverDamageMeter: document.getElementById('gameoverDamageMeter'),
    gameoverBuild: document.getElementById('gameoverBuild'),
    gameoverDetailBox: document.getElementById('gameoverDetailBox'),
    btnRestartOver: document.getElementById('btnRestartOver'),
    btnLobbyOver: document.getElementById('btnLobbyOver'),

    shopOverlay: document.getElementById('shopOverlay'),
    shopCoreText: document.getElementById('shopCoreText'),
    shopGrid: document.getElementById('shopGrid'),
    btnShopReset: document.getElementById('btnShopReset'),
    btnShopClose: document.getElementById('btnShopClose'),

    codexOverlay: document.getElementById('codexOverlay'),
    codexProgress: document.getElementById('codexProgress'),
    codexEvoGrid: document.getElementById('codexEvoGrid'),
    codexReactionGrid: document.getElementById('codexReactionGrid'),
    btnCodexClose: document.getElementById('btnCodexClose')
  };

  // =========================================================
  // 영구 저장 데이터 (v5.0 데이터 자동 이어받기)
  // =========================================================
  const SAVE_KEY = 'neon_core_survivor_save_v5';

  function createDefaultSave() {
    return {
      cores: 0,
      metaUpgrades: {},
      unlockedChars: { runner: true },
      clearedChars: {},
      hardUnlocked: false,
      discoveredEvos: {},
      bestRecord: null,
      selectedChar: 'runner',
      selectedDiff: 'normal',
      equippedSkills: ['sk_shockwave', 'sk_cryostop']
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
      if (eq.length === 0) eq = ['sk_shockwave', 'sk_cryostop'];
      if (eq.length === 1) {
        const fallback = ACTIVE_SKILLS.find(s => s.id !== eq[0]);
        if (fallback) eq.push(fallback.id);
      }
      return {
        ...base,
        ...parsed,
        unlockedChars: { runner: true, ...(parsed.unlockedChars || {}) },
        metaUpgrades: parsed.metaUpgrades || {},
        clearedChars: parsed.clearedChars || {},
        discoveredEvos: parsed.discoveredEvos || {},
        equippedSkills: eq.slice(0, CONFIG.ACTIVE_SKILL_SLOTS)
      };
    } catch {
      return createDefaultSave();
    }
  }

  function persistSave() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
    } catch {
      // ignore storage errors
    }
  }

  let saveData = loadSave();

  // =========================================================
  // 전역 런 상태 및 입력
  // =========================================================
  let state = null;
  let currentCards = [];
  let currentRelics = [];
  let bannerTimer = null;
  let cutinTimer = null;

  const keys = {};
  const drag = {
    active: false,
    pointerId: null,
    startX: 0, startY: 0,
    currX: 0, currY: 0,
    dx: 0, dy: 0
  };

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function calcTotalRunCores(st) {
    const diff = DIFFICULTIES[st.diffId] || DIFFICULTIES.normal;
    const metaMult = 1 + (saveData.metaUpgrades.meta_core || 0) * 0.15;
    const biomeBonus = st.biome && st.biome.gimmick === 'gravity_pulse' ? 1.20 : 1.0;
    const raw = Math.floor(st.kills * 0.22)
      + (st.stage - 1) * 3
      + st.bossesDefeated * 28
      + (st.victoryAchieved ? 120 : 0);
    return Math.max(0, Math.round(raw * diff.coreMult * metaMult * biomeBonus));
  }

  function bankRunCores(st) {
    if (!st) return 0;
    const total = calcTotalRunCores(st);
    const delta = Math.max(0, total - (st.bankedCores || 0));
    if (delta > 0) {
      saveData.cores += delta;
      st.bankedCores = total;
      persistSave();
    }
    return delta;
  }

  function updateBestRecord(st) {
    const prev = saveData.bestRecord;
    const better = !prev ||
      st.stage > prev.stage ||
      (st.stage === prev.stage && st.elapsed > prev.elapsed);
    if (better) {
      saveData.bestRecord = { stage: st.stage, elapsed: st.elapsed, kills: st.kills };
      persistSave();
    }
  }

  // =========================================================
  // 로비 · 캐릭터 선택 · 액티브 스킬 2슬롯 장착 · 상점 · 도감
  // =========================================================
  function toggleEquipSkill(skillId) {
    const eq = [...saveData.equippedSkills];
    const idx = eq.indexOf(skillId);
    if (idx !== -1) {
      if (eq.length > 1) {
        eq.splice(idx, 1);
      }
    } else {
      if (eq.length >= CONFIG.ACTIVE_SKILL_SLOTS) {
        eq.shift();
      }
      eq.push(skillId);
    }
    saveData.equippedSkills = eq;
    persistSave();
    Sound.play('pickup');
    renderSkillLoadout();
  }

  function renderSkillLoadout() {
    const eq = saveData.equippedSkills;
    ui.skillLoadoutCount.textContent = `${eq.length} / ${CONFIG.ACTIVE_SKILL_SLOTS} 장착`;
    ui.skillLoadoutGrid.innerHTML = '';

    for (const sk of ACTIVE_SKILLS) {
      const slotIdx = eq.indexOf(sk.id);
      const equipped = slotIdx !== -1;

      const card = document.createElement('div');
      card.className = `loadout-card ${equipped ? 'equipped' : ''}`;
      card.innerHTML = `
        <div class="loadout-top">
          <span class="loadout-name">${sk.icon} ${sk.name}</span>
          ${equipped ? `<span class="loadout-slot-tag">슬롯 ${slotIdx + 1}</span>` : ''}
        </div>
        <div class="loadout-elem">${sk.elementLabel} · ${sk.cd}s</div>
        <div class="loadout-desc">${sk.desc}</div>
      `;
      card.addEventListener('click', () => toggleEquipSkill(sk.id));
      ui.skillLoadoutGrid.appendChild(card);
    }
  }

  function renderLobby() {
    ui.lobbyCoreText.textContent = saveData.cores.toLocaleString();

    const hardOn = !!saveData.hardUnlocked;
    ui.btnDiffNormal.classList.toggle('active', saveData.selectedDiff === 'normal');
    ui.btnDiffHard.classList.toggle('locked', !hardOn);
    ui.btnDiffHard.classList.toggle('hard-active', hardOn && saveData.selectedDiff === 'hard');
    ui.btnDiffHard.textContent = hardOn
      ? '🔥 HARD (적 강화 · 유물 2택 · 코어 +65%)'
      : '🔒 HARD (60스테이지 클리어)';

    if (!saveData.unlockedChars[saveData.selectedChar]) {
      saveData.selectedChar = 'runner';
    }

    ui.charGrid.innerHTML = '';
    for (const c of CHARACTERS) {
      const unlocked = !!saveData.unlockedChars[c.id];
      const selected = unlocked && saveData.selectedChar === c.id;
      const clr = saveData.clearedChars[c.id] || {};

      const card = document.createElement('div');
      card.className = `char-card ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;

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
        ${!unlocked ? `
          <div class="char-lock-box">
            <span class="char-lock-note">🔒 ${c.unlockText}</span>
            <button class="char-unlock-btn" data-unlock="${c.id}">💠 ${c.unlockCost} 즉시 해금</button>
          </div>
        ` : ''}
      `;

      if (unlocked) {
        card.addEventListener('click', () => {
          saveData.selectedChar = c.id;
          persistSave();
          renderLobby();
        });
      } else {
        const unlockBtn = card.querySelector('.char-unlock-btn');
        if (unlockBtn) {
          unlockBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (saveData.cores >= c.unlockCost) {
              saveData.cores -= c.unlockCost;
              saveData.unlockedChars[c.id] = true;
              saveData.selectedChar = c.id;
              persistSave();
              Sound.play('evolution');
              renderLobby();
            } else {
              Sound.play('hurt');
              unlockBtn.textContent = `코어 부족 (${c.unlockCost})`;
              setTimeout(() => renderLobby(), 900);
            }
          });
        }
      }
      ui.charGrid.appendChild(card);
    }

    renderSkillLoadout();

    if (saveData.bestRecord) {
      ui.bestRecordBox.classList.remove('hidden');
      ui.bestStageText.textContent = `STAGE ${saveData.bestRecord.stage}`;
      ui.bestTimeText.textContent = formatTime(saveData.bestRecord.elapsed);
      ui.bestKillText.textContent = saveData.bestRecord.kills.toLocaleString();
    } else {
      ui.bestRecordBox.classList.add('hidden');
    }
  }

  function renderShop() {
    ui.shopCoreText.textContent = saveData.cores.toLocaleString();
    ui.shopGrid.innerHTML = '';

    for (const m of META_UPGRADES) {
      const lv = saveData.metaUpgrades[m.id] || 0;
      const isMax = lv >= m.maxLv;
      const cost = isMax ? 0 : m.costs[lv];
      const canBuy = !isMax && saveData.cores >= cost;

      const el = document.createElement('div');
      el.className = 'shop-item';
      el.innerHTML = `
        <div>
          <div class="shop-item-head">
            <span class="shop-item-name">${m.icon} ${m.name}</span>
            <span class="shop-item-lv">Lv.${lv} / ${m.maxLv}</span>
          </div>
          <div class="shop-item-desc">${m.desc}</div>
        </div>
        <button class="shop-buy-btn ${isMax ? 'maxed' : ''}" ${isMax || !canBuy ? 'disabled' : ''}>
          ${isMax ? 'MAX 완료' : `💠 ${cost} 코어로 강화`}
        </button>
      `;

      if (!isMax) {
        el.querySelector('.shop-buy-btn').addEventListener('click', () => {
          if (saveData.cores < cost) return;
          saveData.cores -= cost;
          saveData.metaUpgrades[m.id] = lv + 1;
          persistSave();
          Sound.play('pickup');
          renderShop();
          renderLobby();
        });
      }
      ui.shopGrid.appendChild(el);
    }
  }

  function resetShopUpgrades() {
    let refund = 0;
    for (const m of META_UPGRADES) {
      const lv = saveData.metaUpgrades[m.id] || 0;
      for (let i = 0; i < lv; i++) refund += m.costs[i] || 0;
    }
    if (refund <= 0) return;
    saveData.cores += refund;
    saveData.metaUpgrades = {};
    persistSave();
    Sound.play('pickup');
    renderShop();
    renderLobby();
  }

  function renderCodex() {
    const discCount = EVOLUTIONS.filter(e => saveData.discoveredEvos[e.id]).length;
    ui.codexProgress.textContent = `진화 ${discCount} / ${EVOLUTIONS.length}`;

    ui.codexEvoGrid.innerHTML = '';
    for (const e of EVOLUTIONS) {
      const known = !!saveData.discoveredEvos[e.id];
      const w = UPGRADE_MAP[e.weapon];
      const p = UPGRADE_MAP[e.passive];
      const card = document.createElement('div');
      card.className = `codex-card ${known ? '' : 'unknown'}`;
      card.innerHTML = `
        <div class="codex-head">${known ? `${e.icon} ${e.name}` : '❓ ???'}</div>
        <div class="codex-formula">${w.icon} ${w.name} Lv.5 + ${p.icon} ${p.name} Lv.3</div>
        <div class="codex-desc">${known ? e.desc : '해당 조합을 게임 내에서 완성하면 도감에 해금됩니다.'}</div>
      `;
      ui.codexEvoGrid.appendChild(card);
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
  // 런 상태 초기화
  // =========================================================
  function createInitialState() {
    const half = CONFIG.WORLD_SIZE / 2;
    const isMobile = window.innerWidth <= 720;
    const charId = saveData.unlockedChars[saveData.selectedChar] ? saveData.selectedChar : 'runner';
    const diffId = saveData.hardUnlocked && saveData.selectedDiff === 'hard' ? 'hard' : 'normal';
    const charDef = CHAR_MAP[charId] || CHAR_MAP.runner;
    const meta = saveData.metaUpgrades || {};

    // 장착 스킬 2개 보장
    const eqIds = [...saveData.equippedSkills];
    while (eqIds.length < CONFIG.ACTIVE_SKILL_SLOTS) {
      const next = ACTIVE_SKILLS.find(s => !eqIds.includes(s.id));
      if (!next) break;
      eqIds.push(next.id);
    }
    const activeSkills = eqIds.slice(0, CONFIG.ACTIVE_SKILL_SLOTS).map(id => {
      const def = SKILL_MAP[id] || ACTIVE_SKILLS[0];
      return { id: def.id, cd: 0, maxCd: def.cd };
    });

    const st = {
      mode: 'playing',
      charId,
      diffId,
      metaUpgrades: { ...meta },
      endless: false,
      victoryAchieved: false,
      victoryPendingTimer: 0,
      bankedCores: 0,

      elapsed: 0,
      stage: 1,
      biome: getBiomeForStage(1),
      lastBossStage: 0,
      bossesDefeated: 0,
      level: 1,
      xp: 0,
      xpNext: 28,
      pendingLevelUps: 0,
      kills: 0,

      rerolls: CONFIG.BASE_REROLLS + (meta.meta_reroll || 0),
      combo: { count: 0, timer: 0 },
      fever: { gauge: 0, active: 0 },
      timeStopTimer: 0,
      hitstop: 0,
      hitstopCd: 0,
      slowMo: null,
      screenFlash: null,

      spawnTimer: 0.4,
      eliteTimer: 26,
      waveEventTimer: CONFIG.WAVE_EVENT_INTERVAL,
      waveEventIndex: 0,
      fieldObjTimer: 32,
      biomeGimmickTimer: 4.0,
      orbitalAngle: 0,
      overchargeBonus: 0,

      damageLog: {},
      dpsEvents: [],

      player: {
        x: half, y: half,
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
        revives: meta.meta_revive || 0,
        trail: []
      },

      camera: {
        x: half, y: half,
        w: window.innerWidth, h: window.innerHeight,
        zoom: isMobile ? CONFIG.ZOOM_MOBILE : CONFIG.ZOOM_DESKTOP,
        shake: 0
      },

      activeSkills,
      upgrades: { ...(charDef.startUpgrades || { pulse: 1 }) },
      evolutions: {},
      curses: {},
      relics: {},
      stats: {},
      timers: { pulse: 0.15, chain: 0.25 },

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
      drones: [],
      turrets: [],
      clones: [],
      orbitals: [],
      beams: [],
      mines: [],
      blackholes: [],
      zones: [],
      particles: [],
      floatTexts: [],
      effects: [],

      callbacks: {
        onBossDefeated: handleBossDefeated,
        onBossPhase2: handleBossPhase2,
        onPlayerDeath: handlePlayerDeath,
        onFeverStart: handleFeverStart,
        onAltarCleared: handleAltarCleared
      }
    };

    Combat.recomputeStats(st);
    st.player.hp = st.player.maxHp;
    return st;
  }

  // =========================================================
  // 알림 배너 / 진화 컷인 / 화면 전환 / 사운드 토글
  // =========================================================
  function showBanner(text, type = '') {
    ui.alertBanner.textContent = text;
    ui.alertBanner.className = `alert-banner ${type}`;
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => {
      ui.alertBanner.classList.add('hidden');
    }, 2800);
  }

  function triggerEvoCutin(evoDef) {
    ui.evoCutinIcon.textContent = evoDef.icon;
    ui.evoCutinName.textContent = evoDef.name;
    ui.evoCutinDesc.textContent = evoDef.desc;
    ui.evoCutin.classList.remove('hidden');

    const box = ui.evoCutin.querySelector('.evo-cutin-box');
    const flash = ui.evoCutin.querySelector('.evo-cutin-flash');
    if (box) { box.style.animation = 'none'; void box.offsetWidth; box.style.animation = ''; }
    if (flash) { flash.style.animation = 'none'; void flash.offsetWidth; flash.style.animation = ''; }

    if (cutinTimer) clearTimeout(cutinTimer);
    cutinTimer = setTimeout(() => ui.evoCutin.classList.add('hidden'), 1520);
  }

  function hideAllGameModals() {
    ui.startOverlay.classList.add('hidden');
    ui.levelupOverlay.classList.add('hidden');
    ui.relicOverlay.classList.add('hidden');
    ui.pauseOverlay.classList.add('hidden');
    ui.victoryOverlay.classList.add('hidden');
    ui.gameoverOverlay.classList.add('hidden');
    ui.shopOverlay.classList.add('hidden');
    ui.codexOverlay.classList.add('hidden');
  }

  function setupSkillBarLabels() {
    if (!state) return;
    state.activeSkills.forEach((sk, idx) => {
      const def = SKILL_MAP[sk.id];
      const slotUi = ui.skillBtns[idx];
      if (!def || !slotUi) return;
      slotUi.icon.textContent = def.icon;
      slotUi.name.textContent = def.shortName || def.name;
    });
  }

  function startGame() {
    Sound.init();
    Sound.startBgm('normal');

    state = createInitialState();
    hideAllGameModals();
    ui.hud.classList.remove('hidden');
    ui.feverFrame.classList.add('hidden');
    setupSkillBarLabels();

    const charDef = CHAR_MAP[state.charId];
    const diffTag = state.diffId === 'hard' ? '[HARD] ' : '';
    showBanner(`${diffTag}${charDef.icon} ${charDef.name} 출격!`, '');
    updateHud();
  }

  function returnToLobby() {
    if (state) {
      bankRunCores(state);
      updateBestRecord(state);
    }
    state = null;
    Sound.stopBgm();
    hideAllGameModals();
    ui.hud.classList.add('hidden');
    ui.feverFrame.classList.add('hidden');
    ui.startOverlay.classList.remove('hidden');
    renderLobby();
  }

  function togglePause() {
    if (!state) return;
    if (state.mode === 'playing') {
      state.mode = 'paused';
      renderBuildSummary(ui.pauseStats, ui.pauseBuild, ui.pauseDetailBox);
      ui.pauseOverlay.classList.remove('hidden');
    } else if (state.mode === 'paused') {
      ui.codexOverlay.classList.add('hidden');
      state.mode = 'playing';
      ui.pauseOverlay.classList.add('hidden');
    }
  }

  function tryUnlockCharacter(charId, reasonText) {
    if (saveData.unlockedChars[charId]) return false;
    saveData.unlockedChars[charId] = true;
    persistSave();
    const c = CHAR_MAP[charId];
    showBanner(`🔓 파일럿 해금: ${c.icon} ${c.name} (${reasonText})!`, 'evo');
    return true;
  }

  function handleFeverStart() {
    showBanner('⚡ 원소 폭주 OVERDRIVE 발동! (공격력·공속·이속 대폭 상승)', 'evo');
  }

  function handleAltarCleared() {
    showBanner('👑 붉은 제단 토벌 완료! 황금 유물 상자가 떨어졌습니다!', 'evo');
  }

  function handleBossPhase2(boss) {
    showBanner(`⚠ ${boss.name} 2페이즈 각성! 네온 결계 전개!`, 'boss');
  }

  function handleBossDefeated(boss) {
    if (!state) return;
    state.bossesDefeated++;
    const healAmt = Math.round(state.player.maxHp * 0.25);
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + healAmt);

    const otherBoss = state.enemies.some(e => e.isBoss && !e.dead && e !== boss);
    if (!otherBoss) Sound.setBgmMode('normal');

    const bStage = boss.bossStage || state.stage;
    if (bStage >= 10) tryUnlockCharacter('aegis', '10스테이지 보스');
    if (bStage >= 20) tryUnlockCharacter('arcmage', '20스테이지 보스');
    if (bStage >= 30) tryUnlockCharacter('operator', '30스테이지 보스');

    if (boss.isFinal && !state.victoryAchieved) {
      state.victoryAchieved = true;
      state.victoryPendingTimer = 1.45;
      showBanner('🏆 ECLIPSE CORE 격파! 미션 완료!', 'evo');
      return;
    }

    showBanner(`🏆 ${boss.name} 격파! 떨어진 유물 상자를 주우세요!`, 'evo');
  }

  function openVictoryModal() {
    if (!state) return;
    state.mode = 'victory';
    ui.feverFrame.classList.add('hidden');
    Sound.play('evolution');
    updateBestRecord(state);

    const earned = bankRunCores(state);
    const charDef = CHAR_MAP[state.charId];
    const newlyUnlockedHard = !saveData.hardUnlocked;
    saveData.hardUnlocked = true;
    if (!saveData.clearedChars[state.charId]) saveData.clearedChars[state.charId] = {};
    saveData.clearedChars[state.charId][state.diffId] = true;
    persistSave();

    ui.victorySub.textContent = `${charDef.icon} ${charDef.name} (${DIFFICULTIES[state.diffId].name})로 60스테이지를 돌파했습니다!`;
    if (newlyUnlockedHard) {
      ui.victoryUnlockNote.textContent = '🔥 하드 모드(HARD MODE) 해금 완료!';
      ui.victoryUnlockNote.classList.remove('hidden');
    } else {
      ui.victoryUnlockNote.classList.add('hidden');
    }

    ui.victoryCoresEarned.innerHTML = `💠 획득 코어: <strong>+${earned.toLocaleString()}</strong> (보유 ${saveData.cores.toLocaleString()})`;
    renderBuildSummary(ui.victoryStats, ui.victoryBuild, ui.victoryDetailBox);
    renderDamageMeter(ui.victoryDamageMeter);
    ui.victoryOverlay.classList.remove('hidden');
  }

  function continueEndlessMode() {
    if (!state) return;
    state.endless = true;
    state.mode = 'playing';
    ui.victoryOverlay.classList.add('hidden');
    Sound.setBgmMode('normal');
    showBanner('♾ 무한 모드 진입! 61스테이지 이후에 도전하세요!', 'wave');
    updateHud();
  }

  function handlePlayerDeath() {
    if (!state || state.mode === 'gameover') return;
    state.mode = 'gameover';
    ui.feverFrame.classList.add('hidden');
    Sound.stopBgm();
    Sound.play('gameover');
    updateBestRecord(state);

    const earned = bankRunCores(state);
    ui.gameoverCoresEarned.innerHTML = `💠 획득 코어: <strong>+${earned.toLocaleString()}</strong> (보유 ${saveData.cores.toLocaleString()})`;
    renderBuildSummary(ui.gameoverStats, ui.gameoverBuild, ui.gameoverDetailBox);
    renderDamageMeter(ui.gameoverDamageMeter);
    ui.gameoverOverlay.classList.remove('hidden');
  }

  // =========================================================
  // 모바일 기준 모듈 탭 상세 보기 (일시정지 / 승리 / 게임오버 공용)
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

  function renderBuildSummary(statsEl, buildEl, detailEl) {
    const st = state;
    const s = st.stats;
    const avgDps = Math.round(Combat.getAverageDps(st));
    statsEl.innerHTML = `
      <div class="stat-box"><div class="stat-label">스테이지 / 바이옴</div><div class="stat-value">ST.${st.stage} ${st.biome.icon}</div></div>
      <div class="stat-box"><div class="stat-label">생존 시간</div><div class="stat-value">${formatTime(st.elapsed)}</div></div>
      <div class="stat-box"><div class="stat-label">총 처치</div><div class="stat-value">${st.kills.toLocaleString()}</div></div>
      <div class="stat-box"><div class="stat-label">레벨</div><div class="stat-value">LV. ${st.level}</div></div>
      <div class="stat-box"><div class="stat-label">평균 DPS</div><div class="stat-value">${avgDps.toLocaleString()}</div></div>
      <div class="stat-box"><div class="stat-label">공격력 / 치명타</div><div class="stat-value">${Math.round(s.dmgMult * 100)}% / ${Math.round(s.critChance * 100)}%</div></div>
    `;

    // 탭 가능한 항목 데이터 구성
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
      const p = UPGRADE_MAP[e.passive];
      items.push({
        key: `evo_${e.id}`,
        css: 'evo',
        label: `★ ${e.icon} ${e.name}`,
        icon: e.icon,
        title: e.name,
        tag: '★ 무기 진화',
        desc: e.desc,
        hint: `조합 완료: ${w.name} + ${p.name}`
      });
    }

    for (const [rid, cnt] of Object.entries(st.relics)) {
      const r = RELIC_MAP[rid];
      if (!r || cnt <= 0) continue;
      items.push({
        key: `relic_${r.id}`,
        css: 'relic',
        label: `👑 ${r.icon} ${r.name}${cnt > 1 ? ` x${cnt}` : ''}`,
        icon: r.icon,
        title: `${r.name}${cnt > 1 ? ` (x${cnt})` : ''}`,
        tag: '특수 유물',
        desc: r.desc
      });
    }

    for (const [uid, lv] of Object.entries(st.upgrades)) {
      const u = UPGRADE_MAP[uid];
      if (!u || lv <= 0) continue;
      const cat = CATEGORY_META[u.category];
      items.push({
        key: `upg_${u.id}`,
        css: '',
        label: `${u.icon} ${u.name} Lv.${lv}`,
        icon: u.icon,
        title: `${u.name} (Lv.${lv}/${u.maxLv})`,
        tag: cat ? cat.label : '모듈',
        desc: u.desc,
        hint: getEvolutionHint(u.id, saveData.discoveredEvos)
      });
    }

    for (const cid of Object.keys(st.curses)) {
      const c = CURSE_MAP[cid];
      if (!c) continue;
      items.push({
        key: `curse_${c.id}`,
        css: 'curse',
        label: `☠ ${c.icon} ${c.name}`,
        icon: c.icon,
        title: c.name,
        tag: '저주 계약',
        desc: c.desc,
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
        const allChips = buildEl.querySelectorAll('.build-chip');
        allChips.forEach(c => c.classList.remove('selected'));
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
    const entries = Object.entries(state.damageLog)
      .filter(([, dmg]) => dmg > 0)
      .sort((a, b) => b[1] - a[1]);

    if (!entries.length) {
      container.innerHTML = '<span style="color:#8fa3c7;font-size:12px;">기록된 피해 데이터가 없습니다.</span>';
      return;
    }

    const total = entries.reduce((acc, [, v]) => acc + v, 0);
    const maxVal = entries[0][1];

    container.innerHTML = entries.slice(0, 10).map(([srcId, val]) => {
      const pct = ((val / total) * 100).toFixed(1);
      const barW = Math.max(4, Math.round((val / maxVal) * 100));
      return `
        <div class="dmg-row">
          <div class="dmg-row-head">
            <span>${getDamageSourceLabel(srcId)}</span>
            <span class="dmg-row-val">${val.toLocaleString()} (${pct}%)</span>
          </div>
          <div class="dmg-bar-bg">
            <div class="dmg-bar-fill" style="width:${barW}%"></div>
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

  function getAvailableEvolutions() {
    const disc = state.stats.evoPassiveDiscount || 0;
    return EVOLUTIONS.filter(e =>
      !state.evolutions[e.id] &&
      (state.upgrades[e.weapon] || 0) >= e.weaponReq &&
      (state.upgrades[e.passive] || 0) >= Math.max(1, e.passiveReq - disc)
    );
  }

  function buildCardChoices() {
    const choices = [];
    const { weapons, passives } = getSlotCounts();
    const wFull = weapons >= state.stats.weaponSlots;
    const pFull = passives >= state.stats.passiveSlots;

    const readyEvos = getAvailableEvolutions();
    for (const e of readyEvos) {
      if (choices.length >= 3) break;
      choices.push({ kind: 'evolution', data: e });
    }

    const pool = UPGRADES.filter(u => {
      const curLv = state.upgrades[u.id] || 0;
      if (curLv >= u.maxLv) return false;
      if (curLv === 0) {
        if (u.slotType === 'weapon' && wFull) return false;
        if (u.slotType === 'passive' && pFull) return false;
      }
      return true;
    });

    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    pool.sort((a, b) => {
      const score = (u) => {
        let s = Math.random();
        if ((state.upgrades[u.id] || 0) > 0) s += 0.35;
        if (isEvolutionPartnerForOwned(u.id, state.upgrades, state.evolutions)) s += 0.45;
        return s;
      };
      return score(b) - score(a);
    });

    for (const u of pool) {
      if (choices.length >= 3) break;
      choices.push({ kind: 'upgrade', data: u });
    }

    if (choices.length === 0) {
      choices.push({
        kind: 'overcharge',
        data: {
          id: 'overcharge',
          name: '코어 오버차지',
          icon: '⚡',
          desc: '체력 35% 즉시 회복 + 모든 무기 공격력 영구 +10% 증가'
        }
      });
    }

    const availCurses = CURSES.filter(c => !state.curses[c.id]);
    if (state.level >= 2 && availCurses.length > 0 && Math.random() < CONFIG.CURSE_APPEAR_CHANCE) {
      const pick = availCurses[Math.floor(Math.random() * availCurses.length)];
      choices.push({ kind: 'curse', data: pick });
    }

    return choices;
  }

  function renderLevelUpCards() {
    const { weapons, passives } = getSlotCounts();
    ui.levelupSlotInfo.textContent = `무기 ${weapons}/${state.stats.weaponSlots}  ·  패시브 ${passives}/${state.stats.passiveSlots}`;
    ui.rerollCountText.textContent = state.rerolls;
    ui.btnReroll.disabled = state.rerolls <= 0;

    ui.levelupSub.textContent = currentCards.some(c => c.kind === 'evolution')
      ? '★ 무기 진화 조건 달성! 황금 카드를 선택하세요!'
      : '장착할 모듈을 탭하세요';

    ui.cardContainer.innerHTML = '';
    currentCards.forEach((item, idx) => {
      const btn = document.createElement('button');
      let meta, lvlText, hintText = '', evoPartnerTag = false;

      if (item.kind === 'evolution') {
        meta = CATEGORY_META.evolution;
        lvlText = 'EVOLUTION';
        const w = UPGRADE_MAP[item.data.weapon];
        const p = UPGRADE_MAP[item.data.passive];
        hintText = `조합 완료: ${w.name} + ${p.name}`;
      } else if (item.kind === 'curse') {
        meta = CATEGORY_META.curse;
        lvlText = '슬롯 무제한';
        hintText = `⚠ 패널티: ${item.data.penalty}`;
      } else if (item.kind === 'overcharge') {
        meta = CATEGORY_META.utility;
        lvlText = 'MAX BONUS';
      } else {
        meta = CATEGORY_META[item.data.category] || CATEGORY_META.attack;
        const cur = state.upgrades[item.data.id] || 0;
        lvlText = cur === 0 ? 'NEW' : `Lv.${cur} → Lv.${cur + 1}`;
        hintText = getEvolutionHint(item.data.id, saveData.discoveredEvos);
        evoPartnerTag = isEvolutionPartnerForOwned(item.data.id, state.upgrades, state.evolutions);
      }

      btn.className = `upgrade-card ${meta.css}`;
      btn.innerHTML = `
        <div class="card-top">
          <span class="card-type">${meta.label}</span>
          <span class="card-lvl">${lvlText}</span>
        </div>
        ${evoPartnerTag ? '<div class="card-evo-tag">★ 진화 재료!</div>' : ''}
        <div class="card-head-inline">
          <span class="card-icon">${item.data.icon}</span>
          <span class="card-title">${item.data.name}</span>
        </div>
        <div class="card-desc">${item.data.desc}</div>
        ${hintText ? `<div class="card-hint">${hintText}</div>` : ''}
      `;
      btn.addEventListener('click', () => selectCard(idx));
      ui.cardContainer.appendChild(btn);
    });
  }

  function openLevelUpModal() {
    state.mode = 'levelup';
    state.pendingLevelUps = Math.max(0, state.pendingLevelUps - 1);
    currentCards = buildCardChoices();

    Sound.play('levelup');
    ui.levelupTitle.textContent = `LEVEL UP! (LV.${state.level})`;
    renderLevelUpCards();
    ui.levelupOverlay.classList.remove('hidden');
  }

  function rerollCards() {
    if (!state || state.mode !== 'levelup' || state.rerolls <= 0) return;
    state.rerolls--;
    Sound.play('shoot');
    currentCards = buildCardChoices();
    renderLevelUpCards();
  }

  function passLevelUp() {
    if (!state || state.mode !== 'levelup') return;
    const heal = Math.round(state.player.maxHp * 0.10);
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
    Sound.play('pickup');
    Combat.addFloatText(state, state.player.x, state.player.y - 20, `PASS +${heal}`, '#4ade80', 14);

    ui.levelupOverlay.classList.add('hidden');
    currentCards = [];
    if (state.pendingLevelUps > 0) openLevelUpModal();
    else state.mode = 'playing';
    updateHud();
  }

  function selectCard(index) {
    if (!state || state.mode !== 'levelup') return;
    const item = currentCards[index];
    if (!item) return;

    if (item.kind === 'evolution') {
      state.evolutions[item.data.id] = true;
      saveData.discoveredEvos[item.data.id] = true;
      persistSave();
      Sound.play('evolution');
      triggerEvoCutin(item.data);
      state.slowMo = { timer: 0.45, scale: 0.35 };
      tryUnlockCharacter('arcmage', '최초 무기 진화');
    } else if (item.kind === 'curse') {
      state.curses[item.data.id] = true;
      Sound.play('curse');
      showBanner(`☠ 저주 체결: ${item.data.name}`, 'boss');
    } else if (item.kind === 'overcharge') {
      state.overchargeBonus += 0.10;
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + Math.round(state.player.maxHp * 0.35));
      Sound.play('pickup');
    } else {
      const id = item.data.id;
      state.upgrades[id] = (state.upgrades[id] || 0) + 1;
      if (id === 'armor') {
        state.player.hp = Math.min(state.player.maxHp + 25, state.player.hp + 22);
      }
      Sound.play('pickup');
    }

    Combat.recomputeStats(state);
    ui.levelupOverlay.classList.add('hidden');
    currentCards = [];

    if (state.pendingLevelUps > 0) openLevelUpModal();
    else state.mode = 'playing';
    updateHud();
  }

  function openRelicModal() {
    state.mode = 'relic';
    const diff = DIFFICULTIES[state.diffId] || DIFFICULTIES.normal;
    const pool = RELICS.filter(r => r.repeatable || !state.relics[r.id]);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    currentRelics = pool.slice(0, diff.relicChoices);

    Sound.play('evolution');
    ui.relicContainer.innerHTML = '';
    currentRelics.forEach((r, idx) => {
      const owned = state.relics[r.id] || 0;
      const btn = document.createElement('button');
      btn.className = 'upgrade-card card-relic';
      btn.innerHTML = `
        <div class="card-top">
          <span class="card-type">👑 특수 유물</span>
          <span class="card-lvl">${owned > 0 ? `보유 x${owned}` : 'SLOT-FREE'}</span>
        </div>
        <div class="card-head-inline">
          <span class="card-icon">${r.icon}</span>
          <span class="card-title">${r.name}</span>
        </div>
        <div class="card-desc">${r.desc}</div>
      `;
      btn.addEventListener('click', () => selectRelic(idx));
      ui.relicContainer.appendChild(btn);
    });

    ui.relicOverlay.classList.remove('hidden');
  }

  function selectRelic(index) {
    if (!state || state.mode !== 'relic') return;
    const r = currentRelics[index];
    if (!r) return;

    state.relics[r.id] = (state.relics[r.id] || 0) + 1;
    if (r.id === 'relic_reroll') state.rerolls += 3;
    if (r.id === 'relic_revive') state.player.revives = (state.player.revives || 0) + 1;

    Combat.recomputeStats(state);
    if (r.id === 'relic_vamp_heart') {
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + 45);
    }

    Sound.play('pickup');
    showBanner(`👑 유물 획득: ${r.icon} ${r.name}!`, 'evo');
    ui.relicOverlay.classList.add('hidden');
    currentRelics = [];

    if (state.pendingLevelUps > 0) openLevelUpModal();
    else state.mode = 'playing';
    updateHud();
  }

  // =========================================================
  // 지수 스폰 · 웨이브 · 6보스 · 필드 포드/제단 · 바이옴 기믹
  // =========================================================
  function pickSpawnPos(minDist = 410, maxDist = 640) {
    const p = state.player;
    const angle = Math.random() * Math.PI * 2;
    const dist = minDist + Math.random() * (maxDist - minDist);
    return {
      x: clamp(p.x + Math.cos(angle) * dist, 42, CONFIG.WORLD_SIZE - 42),
      y: clamp(p.y + Math.sin(angle) * dist, 42, CONFIG.WORLD_SIZE - 42)
    };
  }

  function spawnEnemy(typeKey, forcePos = null, extraFlags = {}) {
    if (state.enemies.length >= CONFIG.MAX_ENEMIES) return null;
    const def = ENEMIES[typeKey] || ENEMIES.basic;
    const pos = forcePos || pickSpawnPos();
    const scale = getTimeScaling(state.elapsed, state.diffId);

    const hp = Math.round(def.hp * scale.hpMult * state.stats.enemyHpMult);
    const shield = def.shieldRatio ? Math.round(hp * def.shieldRatio) : 0;

    const e = {
      type: typeKey,
      x: pos.x, y: pos.y,
      r: def.r, hp, maxHp: hp, shield, maxShield: shield,
      spd: def.spd * scale.spdMult * state.stats.enemySpdMult,
      dmg: Math.round(def.dmg * scale.dmgMult * state.stats.enemyDmgMult),
      xp: def.xp + Math.floor(state.stage * 0.55),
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

  function spawnFieldObject() {
    if (state.fieldObjects.length >= 2) return;
    const isAltar = state.stage >= 5 && Math.random() < 0.36;
    const pos = pickSpawnPos(440, 680);
    state.fieldObjects.push({
      type: isAltar ? 'red_altar' : 'supply_pod',
      x: pos.x, y: pos.y,
      r: 56,
      progress: 0,
      required: isAltar ? 2.0 : 3.0,
      life: 48
    });
    showBanner(
      isAltar
        ? '🔴 붉은 오버클럭 제단 출현! (엘리트 토벌 시 유물 보상)'
        : '📡 보급 포드 투하! 원 안에서 3초 해킹 시 대량 보상!',
      isAltar ? 'boss' : ''
    );
  }

  function updateFieldObjects(dt) {
    const p = state.player;
    for (let i = state.fieldObjects.length - 1; i >= 0; i--) {
      const fo = state.fieldObjects[i];
      fo.life -= dt;
      if (fo.life <= 0) {
        state.fieldObjects.splice(i, 1);
        continue;
      }

      const inside = distSq(p.x, p.y, fo.x, fo.y) <= fo.r * fo.r;
      if (inside) {
        fo.progress += dt;
        if (fo.progress >= fo.required) {
          state.fieldObjects.splice(i, 1);
          if (fo.type === 'supply_pod') {
            // 보급 포드 완료: 체력 30% + 전체 자석 + 무료 레벨업!
            const heal = Math.round(p.maxHp * 0.30);
            p.hp = Math.min(p.maxHp, p.hp + heal);
            for (const g of state.gems) g.magnetized = true;
            state.level++;
            state.pendingLevelUps++;
            Sound.play('evolution');
            Combat.addEffect(state, { type: 'shockwave', x: fo.x, y: fo.y, r: 16, maxR: 180, color: '#00f0ff', life: 0.4, maxLife: 0.4 });
            showBanner('📡 보급 포드 해킹 완료! 체력 회복 + 전체 자석 + 무료 강화!', 'evo');
          } else {
            // 붉은 제단 발동: 엘리트 2기 + 실드가디언 2기 소환
            Sound.play('boss');
            Combat.addEffect(state, { type: 'shockwave', x: fo.x, y: fo.y, r: 16, maxR: 220, color: '#ff3b5c', life: 0.45, maxLife: 0.45 });
            for (let k = 0; k < 2; k++) {
              const a = (Math.PI * 2 * k) / 2;
              spawnEnemy('elite', { x: clamp(fo.x + Math.cos(a) * 140, 40, CONFIG.WORLD_SIZE - 40), y: clamp(fo.y + Math.sin(a) * 140, 40, CONFIG.WORLD_SIZE - 40) }, { altarElite: true });
            }
            for (let k = 0; k < 2; k++) {
              const a = (Math.PI * 2 * k) / 2 + Math.PI * 0.5;
              spawnEnemy('shielder', { x: clamp(fo.x + Math.cos(a) * 120, 40, CONFIG.WORLD_SIZE - 40), y: clamp(fo.y + Math.sin(a) * 120, 40, CONFIG.WORLD_SIZE - 40) });
            }
            showBanner('🔴 붉은 제단 각성! 소환된 엘리트를 모두 처치하면 유물 획득!', 'boss');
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
    const p = state.player;

    if (g === 'volt_strikes') {
      state.biomeGimmickTimer -= dt;
      if (state.biomeGimmickTimer <= 0) {
        state.biomeGimmickTimer = 3.8;
        const a = Math.random() * Math.PI * 2;
        const d = 60 + Math.random() * 190;
        state.biomeHazards.push({
          type: 'volt_strike',
          x: clamp(p.x + Math.cos(a) * d, 50, CONFIG.WORLD_SIZE - 50),
          y: clamp(p.y + Math.sin(a) * d, 50, CONFIG.WORLD_SIZE - 50),
          r: 64, telegraph: 1.15, maxTelegraph: 1.15, life: 1.35
        });
      }
    } else if (g === 'toxic_mist') {
      state.biomeGimmickTimer -= dt;
      if (state.biomeGimmickTimer <= 0) {
        state.biomeGimmickTimer = 5.4;
        const a = Math.random() * Math.PI * 2;
        const d = 100 + Math.random() * 240;
        state.biomeHazards.push({
          type: 'toxic_mist',
          x: clamp(p.x + Math.cos(a) * d, 70, CONFIG.WORLD_SIZE - 70),
          y: clamp(p.y + Math.sin(a) * d, 70, CONFIG.WORLD_SIZE - 70),
          r: 95, tickTimer: 0, life: 7.2, maxLife: 7.2
        });
      }
    } else if (g === 'gravity_pulse') {
      state.biomeGimmickTimer -= dt;
      if (state.biomeGimmickTimer <= 0) {
        state.biomeGimmickTimer = 6.5;
        const a = Math.random() * Math.PI * 2;
        const d = 110 + Math.random() * 150;
        state.biomeHazards.push({
          type: 'grav_ripple',
          x: clamp(p.x + Math.cos(a) * d, 80, CONFIG.WORLD_SIZE - 80),
          y: clamp(p.y + Math.sin(a) * d, 80, CONFIG.WORLD_SIZE - 80),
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
          if (distSq(p.x, p.y, hz.x, hz.y) <= (hz.r + p.r) * (hz.r + p.r)) {
            Combat.damagePlayer(state, 16 + state.stage * 0.4);
          }
          for (const e of state.enemies) {
            if (!e.dead && distSq(hz.x, hz.y, e.x, e.y) <= hz.r * hz.r) {
              Combat.damageEnemy(state, e, 55 + state.level * 5, {
                source: 'biome_hazard', color: '#facc15',
                forceStatus: 'shock', statusExtra: { dmg: 18 * state.stats.dmgMult }
              });
            }
          }
        }
      } else if (hz.type === 'toxic_mist') {
        hz.tickTimer -= dt;
        if (hz.tickTimer <= 0) {
          hz.tickTimer = 0.55;
          if (distSq(p.x, p.y, hz.x, hz.y) <= hz.r * hz.r) {
            Combat.damagePlayer(state, 6 + state.stage * 0.15);
          }
          for (const e of state.enemies) {
            if (!e.dead && distSq(hz.x, hz.y, e.x, e.y) <= hz.r * hz.r) {
              Combat.applyStatus(state, e, 'poison', 3.5, { dps: 12 * state.stats.dmgMult });
            }
          }
        }
      } else if (hz.type === 'grav_ripple') {
        const d2 = distSq(p.x, p.y, hz.x, hz.y);
        if (d2 <= hz.r * hz.r) {
          const d = Math.sqrt(d2) || 1;
          p.x = clamp(p.x + ((hz.x - p.x) / d) * 62 * dt, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8);
          p.y = clamp(p.y + ((hz.y - p.y) / d) * 62 * dt, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8);
        }
        for (const e of state.enemies) {
          if (!e.dead && !e.isBoss && distSq(hz.x, hz.y, e.x, e.y) <= hz.r * hz.r) {
            const d = Math.hypot(hz.x - e.x, hz.y - e.y) || 1;
            e.x += ((hz.x - e.x) / d) * 80 * dt;
            e.y += ((hz.y - e.y) / d) * 80 * dt;
          }
        }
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

    const p = state.player;
    const count = ev.count + Math.floor(state.stage / 15) * 2;

    if (ev.pattern === 'ring') {
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count;
        const r = 450 + (i % 2) * 35;
        spawnEnemy(ev.enemyType, {
          x: clamp(p.x + Math.cos(a) * r, 36, CONFIG.WORLD_SIZE - 36),
          y: clamp(p.y + Math.sin(a) * r, 36, CONFIG.WORLD_SIZE - 36)
        });
      }
    } else if (ev.pattern === 'flank') {
      const baseA = Math.atan2(p.facingY || 0, p.facingX || 1);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        const a = baseA + side * (Math.PI * 0.5 + (Math.random() - 0.5) * 0.65);
        spawnEnemy(ev.enemyType, {
          x: clamp(p.x + Math.cos(a) * 470, 36, CONFIG.WORLD_SIZE - 36),
          y: clamp(p.y + Math.sin(a) * 470, 36, CONFIG.WORLD_SIZE - 36)
        });
      }
    } else if (ev.pattern === 'squad') {
      const baseA = Math.random() * Math.PI * 2;
      const cx = clamp(p.x + Math.cos(baseA) * 460, 80, CONFIG.WORLD_SIZE - 80);
      const cy = clamp(p.y + Math.sin(baseA) * 460, 80, CONFIG.WORLD_SIZE - 80);
      for (let i = 0; i < ev.count; i++) {
        const a = (Math.PI * 2 * i) / ev.count;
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

  function spawnWave(dt) {
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      const baseInterval = Math.max(0.20, 0.90 - state.stage * 0.025);
      state.spawnTimer = baseInterval / state.stats.spawnMult;

      const batch = Math.min(6, 1 + Math.floor(state.stage / 6));
      for (let i = 0; i < batch; i++) {
        const st = state.stage;
        const roll = Math.random();
        let type = 'basic';
        if (st >= 11 && roll < 0.11) type = 'hydra';
        else if (st >= 9 && roll < 0.22) type = 'barrage';
        else if (st >= 7 && roll < 0.34) type = 'shielder';
        else if (st >= 5 && roll < 0.46) type = 'charger';
        else if (st >= 6 && roll < 0.56) type = 'splitter';
        else if (st >= 4 && roll < 0.68) type = 'shooter';
        else if (st >= 3 && roll < 0.80) type = 'tank';
        else if (st >= 2 && roll < 0.90) type = 'runner';
        spawnEnemy(type);
      }
    }

    state.eliteTimer -= dt;
    if (state.eliteTimer <= 0) {
      state.eliteTimer = Math.max(15, 29 - state.stage * 0.32);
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
    const idx = Math.floor(stageNum / CONFIG.BOSS_INTERVAL) - 1;
    const def = BOSSES[idx % BOSSES.length];
    const loopTier = Math.floor(idx / BOSSES.length) + 1;
    const tierSuffix = loopTier > 1 ? ` Mk.${loopTier}` : '';
    const pos = pickSpawnPos(400, 500);

    const scale = getTimeScaling(state.elapsed, state.diffId);
    const baseHp = Math.round(def.baseHp * Math.pow(1.42, loopTier - 1) * (0.75 + scale.hpMult * 0.45) * state.stats.enemyHpMult);

    const avgDps = Combat.getAverageDps(state);
    const dpsTargetSec = def.isFinal ? CONFIG.BOSS_TARGET_FIGHT_SEC * 1.45 : CONFIG.BOSS_TARGET_FIGHT_SEC;
    const dpsHp = Math.round(avgDps * dpsTargetSec * (state.diffId === 'hard' ? 1.25 : 1.0));
    const finalHp = Math.max(baseHp, dpsHp);
    const shield = def.shieldRatio ? Math.round(finalHp * def.shieldRatio) : 0;

    const boss = {
      type: 'boss',
      isBoss: true,
      isFinal: !!def.isFinal && stageNum === CONFIG.FINAL_STAGE,
      bossStage: stageNum,
      name: `${def.name}${tierSuffix}`,
      x: pos.x, y: pos.y, r: def.r,
      hp: finalHp, maxHp: finalHp, shield, maxShield: shield,
      spd: def.spd * Math.min(1.5, scale.spdMult) * state.stats.enemySpdMult,
      dmg: Math.round(def.dmg * (0.75 + scale.dmgMult * 0.35) * state.stats.enemyDmgMult),
      xp: 240 + idx * 110,
      color: def.color,
      hasSatellites: !!def.hasSatellites,
      satellites: [],
      patterns: [...def.patterns],
      phase2Patterns: def.phase2Patterns ? [...def.phase2Patterns] : null,
      phase2: false,
      patternIdx: 0, patternCd: 1.5,
      hitFlash: 0, hitScale: 1, orbCd: 0,
      status: {}, reactCd: {}
    };

    state.enemies.push(boss);
    Sound.setBgmMode('boss');
    Sound.play('boss');
    state.camera.shake = boss.isFinal ? 20 : 14;
    showBanner(
      boss.isFinal
        ? `⚠ FINAL BOSS // ${boss.name} 강림! ⚠`
        : `⚠ STAGE ${stageNum} BOSS // ${boss.name} 출현!`,
      'boss'
    );
  }

  // =========================================================
  // 메인 업데이트 루프
  // =========================================================
  function getMoveInput() {
    let dx = 0;
    let dy = 0;
    if (keys.KeyW || keys.ArrowUp) dy -= 1;
    if (keys.KeyS || keys.ArrowDown) dy += 1;
    if (keys.KeyA || keys.ArrowLeft) dx -= 1;
    if (keys.KeyD || keys.ArrowRight) dx += 1;

    if (dx === 0 && dy === 0 && drag.active) {
      dx = drag.dx;
      dy = drag.dy;
    }

    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    return { dx, dy };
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
        openVictoryModal();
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
    const p = state.player;
    state.elapsed += dt;

    // 킬 콤보 & 원소 폭주(피버) 타이머
    if (state.combo.count > 0) {
      state.combo.timer -= dt;
      if (state.combo.timer <= 0) { state.combo.count = 0; state.combo.timer = 0; }
    }

    if (state.fever.active > 0) {
      state.fever.active = Math.max(0, state.fever.active - dt);
      state.fever.gauge = (state.fever.active / CONFIG.FEVER_DURATION) * CONFIG.FEVER_MAX;
    }

    // 스테이지 · 바이옴 전환 · 보스 출현 체크
    const nextStage = Math.floor(state.elapsed / CONFIG.STAGE_DURATION) + 1;
    if (nextStage > state.stage) {
      const cappedStage = (!state.endless && nextStage > CONFIG.FINAL_STAGE) ? CONFIG.FINAL_STAGE : nextStage;
      if (cappedStage > state.stage) {
        state.stage = cappedStage;

        // 바이옴 전환 체크 (12스테이지 주기)
        const nextBiome = getBiomeForStage(state.stage);
        if (nextBiome.id !== state.biome.id) {
          state.biome = nextBiome;
          state.biomeHazards = [];
          state.biomeGimmickTimer = 3.0;
          showBanner(nextBiome.banner, 'biome');
        }

        if (state.stage % CONFIG.BOSS_INTERVAL === 0 && state.lastBossStage < state.stage) {
          state.lastBossStage = state.stage;
          spawnBossForStage(state.stage);
        } else if (nextBiome.id === state.biome.id && (state.stage - 1) % CONFIG.BIOME_STAGES !== 0) {
          showBanner(`STAGE ${state.stage}`, '');
        }
      }
    }

    // 장착 스킬 쿨타임 및 시간 정지 타이머
    for (const sk of state.activeSkills) {
      if (sk.cd > 0) sk.cd = Math.max(0, sk.cd - dt);
    }
    if (state.timeStopTimer > 0) {
      state.timeStopTimer = Math.max(0, state.timeStopTimer - dt);
    }
    const timeStopped = state.timeStopTimer > 0;

    // 플레이어 이동 (콤보 + 피버 이속 + 빙결 섹터 미끄러짐 관성)
    if (p.invuln > 0) p.invuln -= dt;
    const { dx, dy } = getMoveInput();
    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy) || 1;
      p.facingX = dx / len;
      p.facingY = dy / len;
    }

    const comboSpd = 1 + Combat.getComboBuffs(state).spdBonus;
    const feverSpd = state.fever.active > 0 ? 1.18 : 1.0;
    const targetVx = dx * state.stats.moveSpeed * comboSpd * feverSpd;
    const targetVy = dy * state.stats.moveSpeed * comboSpd * feverSpd;

    if (state.biome.gimmick === 'ice_slide') {
      const smooth = Math.min(1, dt * 5.2);
      p.vx += (targetVx - p.vx) * smooth;
      p.vy += (targetVy - p.vy) * smooth;
    } else {
      p.vx = targetVx;
      p.vy = targetVy;
    }

    p.x = clamp(p.x + p.vx * dt, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8);
    p.y = clamp(p.y + p.vy * dt, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8);

    // 카메라 추적
    const cam = state.camera;
    cam.x += (p.x - cam.x) * Math.min(1, dt * 10);
    cam.y += (p.y - cam.y) * Math.min(1, dt * 10);
    if (cam.shake > 0) cam.shake = Math.max(0, cam.shake - rawDt * 28);

    if (!timeStopped && !state.victoryPendingTimer) {
      spawnWave(dt);
    }

    updateFieldObjects(dt);
    updateBiomeGimmick(dt, timeStopped);

    Combat.updateWeapons(state, dt);
    Combat.updateEntities(state, dt, timeStopped);
    Combat.updateStatuses(state, dt);

    const gravLv = state.upgrades.gravity || 0;
    const gravR = gravLv > 0 ? (115 + gravLv * 22) * state.stats.areaMult : 0;
    const gravSlowFactor = gravLv > 0 ? Math.max(0.32, 0.72 - gravLv * 0.08) : 1;

    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const e = state.enemies[i];
      if (e.dead) { state.enemies.splice(i, 1); continue; }
      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.orbCd > 0) e.orbCd -= dt;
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
          if (e.status && e.status.slow > 0) spdMult *= 0.45;
          if (gravLv > 0 && distSq(p.x, p.y, e.x, e.y) <= gravR * gravR) {
            spdMult *= e.isBoss ? (0.7 + gravSlowFactor * 0.3) : gravSlowFactor;
          }

          let handled = false;
          if (e.isBoss) handled = Combat.updateBossAI(state, e, dt);
          else if (e.ai === 'charger' || e.ai === 'barrage') handled = Combat.updateSpecialEnemyAI(state, e, dt, spdMult);

          if (!handled) {
            const a = Math.atan2(p.y - e.y, p.x - e.x);
            const distP = Math.hypot(p.x - e.x, p.y - e.y);

            if (e.type === 'shooter') {
              if (distP > 220) {
                e.x += Math.cos(a) * e.spd * spdMult * dt;
                e.y += Math.sin(a) * e.spd * spdMult * dt;
              }
              e.shootCd -= dt;
              if (e.shootCd <= 0 && distP < 490) {
                e.shootCd = e.isDecoy ? 1.8 : 2.3;
                state.eBullets.push({
                  x: e.x, y: e.y, vx: Math.cos(a) * 240, vy: Math.sin(a) * 240,
                  r: 4.5, dmg: e.dmg, life: 3.0, color: e.isDecoy ? '#c084fc' : '#00f5d4'
                });
              }
            } else {
              e.x += Math.cos(a) * e.spd * spdMult * dt;
              e.y += Math.sin(a) * e.spd * spdMult * dt;
            }

            e.x = clamp(e.x, e.r + 8, CONFIG.WORLD_SIZE - e.r - 8);
            e.y = clamp(e.y, e.r + 8, CONFIG.WORLD_SIZE - e.r - 8);
          }
        }
      }

      const rr = p.r + e.r - 2;
      if (distSq(p.x, p.y, e.x, e.y) <= rr * rr) {
        Combat.damagePlayer(state, e.dmg);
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
          if (!a.isBoss) { a.x -= nx * push; a.y -= ny * push; }
          if (!b.isBoss) { b.x += nx * push; b.y += ny * push; }
        }
      }
    }

    // 유물 상자 획득
    for (let i = state.chests.length - 1; i >= 0; i--) {
      const ch = state.chests[i];
      ch.bob = (ch.bob || 0) + dt * 5;
      const rr = p.r + ch.r + 12;
      if (distSq(p.x, p.y, ch.x, ch.y) <= rr * rr) {
        state.chests.splice(i, 1);
        openRelicModal();
        break;
      }
    }

    // 경험치 보석 (심연 바이옴 +20% 보너스 반영)
    const pickR = state.stats.pickupRadius;
    const biomeXpMult = state.biome.gimmick === 'gravity_pulse' ? 1.20 : 1.0;
    for (let i = state.gems.length - 1; i >= 0; i--) {
      const g = state.gems[i];
      const d2 = distSq(p.x, p.y, g.x, g.y);
      if (g.magnetized || d2 <= pickR * pickR) {
        g.magnetized = true;
        const a = Math.atan2(p.y - g.y, p.x - g.x);
        g.x += Math.cos(a) * 490 * dt;
        g.y += Math.sin(a) * 490 * dt;
      }
      if (d2 <= (p.r + g.r + 8) * (p.r + g.r + 8)) {
        state.xp += g.xp * state.stats.xpMult * biomeXpMult;
        Sound.play('xp');
        state.gems.splice(i, 1);

        while (state.xp >= state.xpNext) {
          state.xp -= state.xpNext;
          state.level++;
          state.xpNext = Math.round(28 + state.level * 16 + Math.pow(state.level, 1.38) * 3.8);
          state.pendingLevelUps++;
        }
      }
    }

    // 픽업 아이템
    for (let i = state.pickups.length - 1; i >= 0; i--) {
      const pk = state.pickups[i];
      const d2 = distSq(p.x, p.y, pk.x, pk.y);
      if (d2 <= (pickR * 0.72) * (pickR * 0.72)) {
        const a = Math.atan2(p.y - pk.y, p.x - pk.x);
        pk.x += Math.cos(a) * 370 * dt;
        pk.y += Math.sin(a) * 370 * dt;
      }
      if (d2 <= (p.r + pk.r + 6) * (p.r + pk.r + 6)) {
        Sound.play('pickup');
        if (pk.type === 'heal') {
          const amt = Math.round(p.maxHp * 0.26);
          p.hp = Math.min(p.maxHp, p.hp + amt);
          Combat.addFloatText(state, p.x, p.y - 20, `HP +${amt}`, '#4ade80', 14);
        } else if (pk.type === 'magnet') {
          for (const g of state.gems) g.magnetized = true;
          Combat.addFloatText(state, p.x, p.y - 20, 'MAGNET!', '#38bdf8', 15, true);
        }
        state.pickups.splice(i, 1);
      }
    }

    // 파티클 · 이펙트 · 텍스트
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.93;
      pt.vy *= 0.93;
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

    if (state.pendingLevelUps > 0 && state.mode === 'playing' && !state.victoryPendingTimer) {
      openLevelUpModal();
    }

    updateHud();
  }

  // =========================================================
  // 초슬림 모바일 HUD 업데이트
  // =========================================================
  function updateHud() {
    if (!state) return;
    const p = state.player;

    ui.levelText.textContent = state.level;
    ui.stageText.textContent = state.endless ? `${state.stage}∞` : `${state.stage}/${CONFIG.FINAL_STAGE}`;
    ui.timerText.textContent = formatTime(state.elapsed);
    ui.biomePill.textContent = state.biome.shortLabel;
    ui.killText.textContent = state.kills.toLocaleString();
    ui.runCoreText.textContent = calcTotalRunCores(state).toLocaleString();

    if (state.endless) {
      ui.modeBadge.textContent = '∞';
      ui.modeBadge.className = 'badge mode-badge endless';
    } else if (state.diffId === 'hard') {
      ui.modeBadge.textContent = 'HARD';
      ui.modeBadge.className = 'badge mode-badge';
    } else {
      ui.modeBadge.className = 'badge mode-badge hidden';
    }

    const hpPct = clamp((p.hp / p.maxHp) * 100, 0, 100);
    ui.hpFill.style.width = `${hpPct}%`;
    ui.hpText.textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    ui.shieldIndicator.classList.toggle('hidden', !p.shieldReady);
    ui.reviveIndicator.classList.toggle('hidden', (p.revives || 0) <= 0);
    if ((p.revives || 0) > 0) ui.reviveIndicator.textContent = `💖${p.revives}`;

    const xpPct = clamp((state.xp / state.xpNext) * 100, 0, 100);
    ui.xpFill.style.width = `${xpPct}%`;
    ui.xpText.textContent = `XP ${Math.floor(xpPct)}%`;

    // 원소 폭주(피버) 바 & 화면 네온 프레임
    const fvPct = clamp((state.fever.gauge / CONFIG.FEVER_MAX) * 100, 0, 100);
    const fvActive = state.fever.active > 0;
    ui.feverFill.style.width = `${fvPct}%`;
    ui.feverWrap.classList.toggle('active', fvActive);
    ui.feverFrame.classList.toggle('hidden', !fvActive);
    ui.feverText.textContent = fvActive
      ? `⚡ OVERDRIVE ${state.fever.active.toFixed(1)}s`
      : `⚡ OVERDRIVE ${Math.floor(fvPct)}%`;

    // 콤보 & 저주 1줄 통합
    const showCombo = state.combo.count >= 2;
    ui.comboInline.classList.toggle('hidden', !showCombo);
    if (showCombo) ui.comboCount.textContent = state.combo.count;

    const curseNum = Object.keys(state.curses).length;
    ui.curseBadge.classList.toggle('hidden', curseNum === 0);
    ui.curseCount.textContent = curseNum;

    // 보스 HUD
    const activeBoss = state.enemies.find(e => e.isBoss && !e.dead);
    if (activeBoss) {
      ui.bossHud.classList.remove('hidden');
      ui.bossHud.classList.toggle('phase2', !!activeBoss.phase2);
      ui.bossTag.textContent = activeBoss.phase2 ? '⚠ PHASE 2' : (activeBoss.isFinal ? 'FINAL BOSS' : 'BOSS');
      ui.bossName.textContent = activeBoss.name;
      ui.bossHpFill.style.width = `${clamp((activeBoss.hp / activeBoss.maxHp) * 100, 0, 100)}%`;
      const sPct = activeBoss.maxShield > 0 ? clamp(((activeBoss.shield || 0) / activeBoss.maxShield) * 100, 0, 100) : 0;
      ui.bossShieldFill.style.width = `${sPct}%`;
      const shieldTxt = (activeBoss.shield || 0) > 0 ? ` (+🛡${Math.ceil(activeBoss.shield)})` : '';
      ui.bossHpText.textContent = `${Math.max(0, Math.ceil(activeBoss.hp)).toLocaleString()} / ${activeBoss.maxHp.toLocaleString()}${shieldTxt}`;
    } else {
      ui.bossHud.classList.add('hidden');
    }

    // 하단 장착 스킬 2개 쿨타임 갱신
    state.activeSkills.forEach((sk, idx) => {
      const slotUi = ui.skillBtns[idx];
      if (!slotUi) return;
      if (sk.cd > 0) {
        slotUi.btn.className = 'skill-btn cooldown';
        slotUi.cd.style.height = `${Math.min(100, (sk.cd / sk.maxCd) * 100)}%`;
      } else {
        slotUi.btn.className = 'skill-btn ready';
        slotUi.cd.style.height = '0%';
      }
    });
  }

  // =========================================================
  // 캔버스 렌더링 (바이옴 배경/기믹 · 필드 포드/제단 · 전투)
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

  function render() {
    const w = canvas.width;
    const h = canvas.height;
    const bgCol = state && state.biome ? state.biome.bg : '#050814';
    ctx.fillStyle = bgCol;
    ctx.fillRect(0, 0, w, h);

    if (!state) return;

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

    // 2) 바이옴 환경 기믹 (발전소 낙뢰 예고 · 부식 늪지 독안개 · 심연 중력 파동)
    for (const hz of state.biomeHazards) {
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

    // 3) 필드 오브젝트 (보급 포드 & 붉은 제단)
    for (const fo of state.fieldObjects) {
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

      // 진행도 아크
      if (ratio > 0) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(fo.x, fo.y, fo.r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
        ctx.stroke();
      }

      // 중앙 심볼
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(fo.x, fo.y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isAltar ? '🔴' : '📡', fo.x, fo.y + 1);
    }

    // 4) 바닥 장판 (화염/독/네이팜)
    for (const z of state.zones) {
      const alpha = Math.min(1, z.life / 0.8) * 0.28;
      const isFire = z.type === 'hellfire' || z.type === 'napalm';
      ctx.fillStyle = isFire ? `rgba(255, 87, 34, ${alpha})` : `rgba(132, 204, 22, ${alpha})`;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isFire ? 'rgba(255, 160, 60, 0.55)' : 'rgba(163, 230, 53, 0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 5) 보스 특수 위험 지대
    for (const hz of state.bossHazards) {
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
        const grad = ctx.createRadialGradient(hz.x, hz.y, 6, hz.x, hz.y, hz.r);
        grad.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
        grad.addColorStop(0.35, 'rgba(232, 121, 249, 0.45)');
        grad.addColorStop(1, 'rgba(232, 121, 249, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2);
        ctx.fill();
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

    // 6) 블랙홀 & 중력장 오라
    for (const bh of state.blackholes) {
      const grad = ctx.createRadialGradient(bh.x, bh.y, 4, bh.x, bh.y, bh.pullR);
      grad.addColorStop(0, '#000000');
      grad.addColorStop(0.25, bh.isEvo ? 'rgba(232, 121, 249, 0.55)' : 'rgba(139, 92, 246, 0.45)');
      grad.addColorStop(1, 'rgba(139, 92, 246, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bh.x, bh.y, bh.pullR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#090314';
      ctx.strokeStyle = bh.isEvo ? '#fde047' : '#c084fc';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bh.x, bh.y, bh.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    const gravLv = state.upgrades.gravity || 0;
    if (gravLv > 0) {
      const gr = (115 + gravLv * 22) * state.stats.areaMult;
      ctx.fillStyle = 'rgba(168, 85, 247, 0.08)';
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.34)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, gr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 7) 경험치 보석, 픽업, 유물 상자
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
    }

    for (const pk of state.pickups) {
      ctx.fillStyle = pk.type === 'heal' ? '#22c55e' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(pk.x, pk.y, pk.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pk.type === 'heal' ? '+' : 'M', pk.x, pk.y + 0.5);
    }

    for (const ch of state.chests) {
      const yOff = Math.sin(ch.bob || 0) * 4;
      const glow = ctx.createRadialGradient(ch.x, ch.y, 4, ch.x, ch.y, 42);
      glow.addColorStop(0, 'rgba(255, 209, 102, 0.65)');
      glow.addColorStop(1, 'rgba(255, 209, 102, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ch.x, ch.y + yOff, 42, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#d97706';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.5;
      ctx.fillRect(ch.x - 14, ch.y - 12 + yOff, 28, 24);
      ctx.strokeRect(ch.x - 14, ch.y - 12 + yOff, 28, 24);
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('👑', ch.x, ch.y + yOff + 1);
    }

    // 8) 지뢰, 터렛, 레이저 빔
    for (const m of state.mines) {
      const pulse = 0.6 + 0.4 * Math.sin(state.elapsed * 10);
      ctx.fillStyle = m.armedTimer > 0 ? '#64748b' : `rgba(251, 146, 60, ${pulse})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const tr of state.turrets) {
      ctx.fillStyle = '#1e3a8a';
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 2;
      drawPolygon(tr.x, tr.y, 11, 6, 0);
      ctx.fill();
      ctx.stroke();
    }

    for (const bm of state.beams) {
      const ratio = bm.life / bm.maxLife;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = bm.isEvo ? `rgba(253, 224, 71, ${0.4 + ratio * 0.5})` : `rgba(244, 63, 94, ${0.35 + ratio * 0.5})`;
      ctx.lineWidth = bm.width * (0.7 + ratio * 0.4);
      ctx.beginPath();
      ctx.moveTo(bm.x1, bm.y1);
      ctx.lineTo(bm.x2, bm.y2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = bm.width * 0.35;
      ctx.beginPath();
      ctx.moveTo(bm.x1, bm.y1);
      ctx.lineTo(bm.x2, bm.y2);
      ctx.stroke();
      ctx.restore();
    }

    // 9) 적 & 보스
    for (const e of state.enemies) {
      if (Math.abs(e.x - cam.x) > halfW + 60 || Math.abs(e.y - cam.y) > halfH + 60) continue;

      if ((e.chargeWindup || 0) > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 59, 92, 0.82)';
        ctx.lineWidth = e.isBoss ? 5 : 2.2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + Math.cos(e.chargeAngle) * (e.isBoss ? 340 : 240), e.y + Math.sin(e.chargeAngle) * (e.isBoss ? 340 : 240));
        ctx.stroke();
        ctx.restore();
      }

      if (e.hasSatellites && e.satellites) {
        for (const sat of e.satellites) {
          ctx.fillStyle = '#7dd3fc';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          drawPolygon(sat.x, sat.y, sat.r, 4, state.elapsed * 4);
          ctx.fill();
          ctx.stroke();
        }
      }

      ctx.save();
      if ((e.invulnTimer || 0) > 0) ctx.globalAlpha = 0.52;
      const rDraw = e.r * (e.hitScale || 1);
      ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : e.color;
      ctx.strokeStyle = e.altarElite ? '#ff3b5c' : (e.phase2 ? '#ffd166' : 'rgba(255,255,255,0.45)');
      ctx.lineWidth = e.isBoss ? 3.2 : (e.altarElite ? 2.6 : 1.5);

      if (e.isBoss) {
        drawPolygon(e.x, e.y, rDraw, e.isFinal ? 10 : 8, state.elapsed * (e.phase2 ? 1.5 : 0.8));
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = e.phase2 ? '#ff2a85' : '#ffffff';
        ctx.beginPath();
        ctx.arc(e.x, e.y, rDraw * 0.34, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.shape === 'triangle' || e.shape === 'arrow') {
        const a = (e.chargeWindup || 0) > 0 ? e.chargeAngle : Math.atan2(p.y - e.y, p.x - e.x);
        drawPolygon(e.x, e.y, rDraw + 2, 3, a);
        ctx.fill();
        if (e.shape === 'arrow') ctx.stroke();
      } else if (e.shape === 'square') {
        ctx.fillRect(e.x - rDraw, e.y - rDraw, rDraw * 2, rDraw * 2);
        ctx.strokeRect(e.x - rDraw, e.y - rDraw, rDraw * 2, rDraw * 2);
      } else if (e.shape === 'diamond') {
        drawPolygon(e.x, e.y, rDraw + 2, 4, 0);
        ctx.fill();
      } else if (e.shape === 'shield') {
        drawPolygon(e.x, e.y, rDraw + 1, 6, Math.PI / 6);
        ctx.fill();
        ctx.stroke();
      } else if (e.shape === 'oct') {
        drawPolygon(e.x, e.y, rDraw + 1, 8, state.elapsed);
        ctx.fill();
        ctx.stroke();
      } else if (e.shape === 'hex' || e.shape === 'star') {
        drawPolygon(e.x, e.y, rDraw + 1, e.shape === 'star' ? 5 : 6, state.elapsed * 1.4);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(e.x, e.y, rDraw, 0, Math.PI * 2);
        ctx.fill();
      }

      if ((e.shield || 0) > 0) {
        ctx.strokeStyle = '#38bdf8';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
        ctx.lineWidth = e.isBoss ? 3.5 : 2.2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, rDraw + 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      if (e.status) {
        const dots = [];
        if (e.status.burn && e.status.burn.time > 0) dots.push('#ff6b35');
        if (e.status.shock && e.status.shock.time > 0) dots.push('#38bdf8');
        if (e.status.poison && e.status.poison.time > 0) dots.push('#4ade80');
        if (e.status.mark && e.status.mark.time > 0) dots.push('#f472b6');
        if (e.status.stun && e.status.stun > 0) dots.push('#fde047');
        if (e.status.slow && e.status.slow > 0) dots.push('#67e8f9');
        if (dots.length) {
          const start = e.x - ((dots.length - 1) * 6) / 2;
          dots.forEach((c, idx) => {
            ctx.fillStyle = c;
            ctx.beginPath();
            ctx.arc(start + idx * 6, e.y - e.r - 8, 2.5, 0, Math.PI * 2);
            ctx.fill();
          });
        }
      }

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
      ctx.restore();
    }

    // 10) 분신, 드론, 오비탈, 플레이어
    for (const cl of state.clones) {
      ctx.fillStyle = 'rgba(168, 85, 247, 0.55)';
      ctx.strokeStyle = '#d8b4fe';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cl.x, cl.y, p.r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    for (const d of state.drones) {
      ctx.fillStyle = state.evolutions.evo_swarm ? '#ffd166' : '#c084fc';
      drawPolygon(d.x, d.y, 6.5, 4, d.angle * 2);
      ctx.fill();
    }

    for (const orb of state.orbitals) {
      ctx.fillStyle = orb.isEvo ? '#ffd166' : '#00f0ff';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      drawPolygon(orb.x, orb.y, orb.r, orb.isEvo ? 6 : 4, orb.angle * 4);
      ctx.fill();
      ctx.stroke();
    }

    const blink = p.invuln > 0 && Math.floor(state.elapsed * 22) % 2 === 0;
    if (!blink) {
      const pCol = state.fever.active > 0 ? '#ffd166' : (p.color || '#00f0ff');
      const glow = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.r * 2.8);
      glow.addColorStop(0, `${pCol}88`);
      glow.addColorStop(1, 'rgba(0, 240, 255, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 2.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = pCol;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (p.shieldReady) {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 11) 탄환
    for (const b of state.bullets) {
      ctx.fillStyle = b.color || '#00f0ff';
      if (b.kind === 'boomerang') {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.spin);
        ctx.strokeStyle = b.color;
        ctx.lineWidth = b.isEvo ? 3.5 : 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, b.r, 0.2, Math.PI * 1.4);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const eb of state.eBullets) {
      ctx.fillStyle = eb.color || '#ff2a85';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 12) 시각 이펙트
    for (const ef of state.effects) {
      const progress = 1 - ef.life / ef.maxLife;
      const alpha = clamp(ef.life / ef.maxLife, 0, 1);

      if (ef.type === 'lightning' && ef.points) {
        ctx.strokeStyle = ef.color || '#38bdf8';
        ctx.globalAlpha = alpha;
        ctx.lineWidth = ef.width || 2.5;
        ctx.beginPath();
        ef.points.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x + (Math.random() - 0.5) * 10, pt.y + (Math.random() - 0.5) * 10);
        });
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (ef.type === 'thunder') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(ef.x, ef.y - 260);
        ctx.lineTo(ef.x - 10, ef.y - 120);
        ctx.lineTo(ef.x + 8, ef.y - 50);
        ctx.lineTo(ef.x, ef.y);
        ctx.stroke();
        ctx.fillStyle = 'rgba(254, 240, 138, 0.32)';
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const curR = ef.r + (ef.maxR - ef.r) * progress;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ef.color || '#00f0ff';
        ctx.lineWidth = ef.type === 'shockwave' ? 5 : 3;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, curR, 0, Math.PI * 2);
        ctx.stroke();
        if (ef.type === 'explosion' || ef.type === 'frost') {
          ctx.fillStyle = ef.color;
          ctx.globalAlpha = alpha * 0.22;
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 13) 파티클 & 데미지 텍스트
    for (const pt of state.particles) {
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ft of state.floatTexts) {
      const ratio = clamp(ft.life / ft.maxLife, 0, 1);
      const pop = ft.isCrit ? (1 + Math.sin(ratio * Math.PI) * 0.35) : 1;
      ctx.globalAlpha = ratio;
      ctx.font = `900 ${Math.round(ft.size * pop)}px sans-serif`;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // 14) 화면 밖 주요 목표(유물 상자 / 보급 포드 / 붉은 제단) 방향 화살표
    const guideTargets = [
      ...state.chests.map(c => ({ x: c.x, y: c.y, color: '#ffd166' })),
      ...state.fieldObjects.map(f => ({ x: f.x, y: f.y, color: f.type === 'red_altar' ? '#ff3b5c' : '#00f0ff' }))
    ];
    for (const gt of guideTargets) {
      if (Math.abs(gt.x - cam.x) > halfW - 55 || Math.abs(gt.y - cam.y) > halfH - 55) {
        const a = Math.atan2(gt.y - p.y, gt.x - p.x);
        ctx.fillStyle = gt.color;
        drawPolygon(p.x + Math.cos(a) * 105, p.y + Math.sin(a) * 105, 8.5, 3, a);
        ctx.fill();
      }
    }

    ctx.restore();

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
    if (drag.active && state.mode === 'playing') {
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

    renderMinimap();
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
      const sz = e.isBoss ? 4.4 : (e.isElite ? 2.8 : 1.5);
      miniCtx.fillRect(e.x * scale - sz / 2, e.y * scale - sz / 2, sz, sz);
    }

    for (const fo of state.fieldObjects) {
      miniCtx.fillStyle = fo.type === 'red_altar' ? '#ff3b5c' : '#00f0ff';
      miniCtx.fillRect(fo.x * scale - 2.6, fo.y * scale - 2.6, 5.2, 5.2);
    }

    for (const ch of state.chests) {
      miniCtx.fillStyle = '#ffd166';
      miniCtx.fillRect(ch.x * scale - 2.8, ch.y * scale - 2.8, 5.6, 5.6);
    }

    miniCtx.fillStyle = state.player.color || '#00f0ff';
    miniCtx.beginPath();
    miniCtx.arc(state.player.x * scale, state.player.y * scale, 2.6, 0, Math.PI * 2);
    miniCtx.fill();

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
    if (state) {
      state.camera.w = canvas.width;
      state.camera.h = canvas.height;
      state.camera.zoom = window.innerWidth <= 720 ? CONFIG.ZOOM_MOBILE : CONFIG.ZOOM_DESKTOP;
    }
  }
  window.addEventListener('resize', handleResize);
  handleResize();

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (!state) return;

    if (state.mode === 'levelup') {
      if (e.code === 'Digit1') selectCard(0);
      else if (e.code === 'Digit2') selectCard(1);
      else if (e.code === 'Digit3') selectCard(2);
      else if (e.code === 'Digit4') selectCard(3);
      else if (e.code === 'KeyR') rerollCards();
      return;
    }
    if (state.mode === 'relic') {
      if (e.code === 'Digit1') selectRelic(0);
      else if (e.code === 'Digit2') selectRelic(1);
      else if (e.code === 'Digit3') selectRelic(2);
      return;
    }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      togglePause();
      return;
    }
    if (state.mode !== 'playing') return;

    if (e.code === 'Space') {
      e.preventDefault();
      Combat.triggerActiveSkill(state, 0);
    } else if (e.code === 'KeyE') {
      Combat.triggerActiveSkill(state, 1);
    }
  });

  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  canvas.addEventListener('pointerdown', (e) => {
    if (!state || state.mode !== 'playing') return;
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
    if (drag.active && e.pointerId === drag.pointerId) {
      drag.active = false;
      drag.dx = 0;
      drag.dy = 0;
    }
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  // 버튼 이벤트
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

  ui.btnStart.addEventListener('click', startGame);
  ui.btnOpenShop.addEventListener('click', () => { renderShop(); ui.shopOverlay.classList.remove('hidden'); });
  ui.btnShopClose.addEventListener('click', () => ui.shopOverlay.classList.add('hidden'));
  ui.btnShopReset.addEventListener('click', resetShopUpgrades);

  ui.btnOpenCodex.addEventListener('click', () => { renderCodex(); ui.codexOverlay.classList.remove('hidden'); });
  ui.btnPauseCodex.addEventListener('click', () => { renderCodex(); ui.codexOverlay.classList.remove('hidden'); });
  ui.btnCodexClose.addEventListener('click', () => ui.codexOverlay.classList.add('hidden'));

  ui.btnReroll.addEventListener('click', rerollCards);
  ui.btnPass.addEventListener('click', passLevelUp);

  ui.btnResume.addEventListener('click', togglePause);
  ui.btnRestartPause.addEventListener('click', () => { bankRunCores(state); startGame(); });
  ui.btnLobbyPause.addEventListener('click', returnToLobby);

  ui.btnEndless.addEventListener('click', continueEndlessMode);
  ui.btnLobbyVictory.addEventListener('click', returnToLobby);

  ui.btnRestartOver.addEventListener('click', startGame);
  ui.btnLobbyOver.addEventListener('click', returnToLobby);
  ui.btnPause.addEventListener('click', togglePause);

  ui.btnBgm.addEventListener('click', () => {
    const on = Sound.toggleBgm();
    ui.btnBgm.classList.toggle('active', on);
    ui.btnBgm.textContent = on ? '🎵 BGM 켜짐' : '🔇 BGM 꺼짐';
  });

  ui.btnSfx.addEventListener('click', () => {
    const on = Sound.toggleSfx();
    ui.btnSfx.classList.toggle('active', on);
    ui.btnSfx.textContent = on ? '🔊 SFX 켜짐' : '🔇 SFX 꺼짐';
  });

  ui.skillBtns[0].btn.addEventListener('click', () => state && state.mode === 'playing' && Combat.triggerActiveSkill(state, 0));
  ui.skillBtns[1].btn.addEventListener('click', () => state && state.mode === 'playing' && Combat.triggerActiveSkill(state, 1));

  // =========================================================
  // 초기화 & 프레임 루프
  // =========================================================
  renderLobby();

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();