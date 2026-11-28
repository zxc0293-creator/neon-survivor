/* =========================================================
   NEON CORE SURVIVOR v5.4 - Visual Polish Engine (engine.js)
   4+4 슬롯 / 상점 3탭 4티어 해금·봉인 / 만렙 3택 보너스 /
   무기 26종·올 진화 26종 전용 연출 / 모바일 최적화 HUD & PWA
   ========================================================= */

(() => {
  const {
    CONFIG, DIFFICULTIES, getTimeScaling, getXpForNextLevel,
    CHARACTERS, CHAR_MAP, ACTIVE_SKILLS, SKILL_MAP,
    getBiomeForStage, CATEGORY_META, TAG_META,
    UPGRADES, UPGRADE_MAP, REACTIONS,
    EVOLUTIONS, EVO_MAP, CURSES, CURSE_MAP,
    RELICS, RELIC_MAP, GOLDEN_SUPPLY_RELIC,
    MAX_LEVEL_BONUSES, SHOP_TIERS, META_UPGRADES,
    ENEMIES, WAVE_EVENTS, BOSSES,
    getSourceTags, getDamageSourceLabel, getEvolutionHint,
    getEvolutionPartnerLabel, isEvolutionPartnerForOwned
  } = window.GAME_DATA;

  const Sound = window.SoundEngine;
  const Combat = window.CombatSystem;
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
      }
    ],

    startOverlay: document.getElementById('startOverlay'),
    lobbyCoreText: document.getElementById('lobbyCoreText'),
    lobbyStepChar: document.getElementById('lobbyStepChar'),
    lobbyStepSkill: document.getElementById('lobbyStepSkill'),
    selectedCharBanner: document.getElementById('selectedCharBanner'),
    btnDiffNormal: document.getElementById('btnDiffNormal'),
    btnDiffHard: document.getElementById('btnDiffHard'),
    charGrid: document.getElementById('charGrid'),
    skillLoadoutCount: document.getElementById('skillLoadoutCount'),
    skillLoadoutGrid: document.getElementById('skillLoadoutGrid'),
    bestRecordBox: document.getElementById('bestRecordBox'),
    bestStageText: document.getElementById('bestStageText'),
    bestTimeText: document.getElementById('bestTimeText'),
    bestKillText: document.getElementById('bestKillText'),
    btnNextToSkill: document.getElementById('btnNextToSkill'),
    btnBackToChar: document.getElementById('btnBackToChar'),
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
    btnBanish: document.getElementById('btnBanish'),
    banishCountText: document.getElementById('banishCountText'),
    btnPass: document.getElementById('btnPass'),

    relicOverlay: document.getElementById('relicOverlay'),
    relicContainer: document.getElementById('relicContainer'),

    pauseOverlay: document.getElementById('pauseOverlay'),
    btnBgm: document.getElementById('btnBgm'),
    btnSfx: document.getElementById('btnSfx'),
    pauseStats: document.getElementById('pauseStats'),
    pauseSlotInfo: document.getElementById('pauseSlotInfo'),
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
    shopTabs: document.getElementById('shopTabs'),
    shopDesc: document.getElementById('shopDesc'),
    shopSubBar: document.getElementById('shopSubBar'),
    shopWarnBanner: document.getElementById('shopWarnBanner'),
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
  // 영구 저장 데이터 (localStorage) & v5.4 마이그레이션
  // =========================================================
  const SAVE_KEY = 'neon_core_survivor_save_v5';

  function createDefaultUnlockedUpgrades() {
    const map = {};
    for (const u of UPGRADES) {
      if ((u.tier || 0) === 0) map[u.id] = true;
    }
    return map;
  }

  function createDefaultSave() {
    return {
      cores: 0,
      metaUpgrades: {},
      unlockedChars: { runner: true },
      clearedChars: {},
      hardUnlocked: false,
      boss30Cleared: false,
      discoveredEvos: {},
      unlockedUpgrades: createDefaultUnlockedUpgrades(),
      disabledUpgrades: {},
      bestRecord: null,
      selectedChar: 'runner',
      selectedDiff: 'normal',
      equippedSkills: ['sk_shockwave']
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

      const defaultUnlocked = createDefaultUnlockedUpgrades();
      const mergedUnlocked = { ...defaultUnlocked, ...(parsed.unlockedUpgrades || {}) };
      const cleanDisabled = {};
      if (parsed.disabledUpgrades && typeof parsed.disabledUpgrades === 'object') {
        for (const [uid, off] of Object.entries(parsed.disabledUpgrades)) {
          if (off && UPGRADE_MAP[uid]) cleanDisabled[uid] = true;
        }
      }
      const boss30Cleared = !!(
        parsed.boss30Cleared ||
        parsed.hardUnlocked ||
        (parsed.bestRecord && parsed.bestRecord.stage >= 31)
      );

      return {
        ...base,
        ...parsed,
        unlockedChars: { runner: true, ...(parsed.unlockedChars || {}) },
        metaUpgrades: parsed.metaUpgrades || {},
        clearedChars: parsed.clearedChars || {},
        boss30Cleared,
        discoveredEvos: parsed.discoveredEvos || {},
        unlockedUpgrades: mergedUnlocked,
        disabledUpgrades: cleanDisabled,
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
      // ignore
    }
  }

  let saveData = loadSave();

  // =========================================================
  // 전역 런 상태 및 입력
  // =========================================================
  let state = null;
  let lobbyStep = 'char'; // 'char' | 'skill'
  let shopTab = 'stats';  // 'stats' | 'weapons' | 'passives'
  let shopWarnTimer = null;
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

  // 바이옴별 배경 시차 입자 풀 생성 (모바일 60fps 최적화 40개)
  function createAmbientParticles() {
    const list = [];
    for (let i = 0; i < 40; i++) {
      list.push({
        u: Math.random(),
        v: Math.random(),
        size: 1.5 + Math.random() * 2.8,
        speed: 0.4 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
        parallax: 0.25 + Math.random() * 0.35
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

  function setLobbyStep(step) {
    lobbyStep = step === 'skill' ? 'skill' : 'char';
    if (ui.lobbyStepChar) ui.lobbyStepChar.classList.toggle('hidden', lobbyStep !== 'char');
    if (ui.lobbyStepSkill) ui.lobbyStepSkill.classList.toggle('hidden', lobbyStep !== 'skill');
    if (lobbyStep === 'skill') {
      renderSelectedCharBanner();
      renderSkillLoadout();
    }
    const startModal = ui.startOverlay && ui.startOverlay.querySelector('.start-modal');
    if (startModal) startModal.scrollTop = 0;
  }

  function renderSelectedCharBanner() {
    if (!ui.selectedCharBanner) return;
    const charId = saveData.unlockedChars[saveData.selectedChar] ? saveData.selectedChar : 'runner';
    const c = CHAR_MAP[charId] || CHAR_MAP.runner;
    const isHard = saveData.hardUnlocked && saveData.selectedDiff === 'hard';
    ui.selectedCharBanner.innerHTML = `
      <div class="selected-char-main">
        <span class="selected-char-icon">${c.icon}</span>
        <div class="selected-char-meta">
          <div class="selected-char-name">${c.name} · ${c.role}</div>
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

      const card = document.createElement(unlocked ? 'button' : 'div');
      if (unlocked) {
        card.type = 'button';
        card.setAttribute('aria-pressed', selected ? 'true' : 'false');
      }
      card.className = `char-card ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;
      card.dataset.charId = c.id;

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
            <button type="button" class="char-unlock-btn" data-unlock="${c.id}">💠 ${c.unlockCost} 즉시 해금</button>
          </div>
        ` : ''}
      `;

      ui.charGrid.appendChild(card);
    }

    if (ui.lobbyStepChar) ui.lobbyStepChar.classList.toggle('hidden', lobbyStep !== 'char');
    if (ui.lobbyStepSkill) ui.lobbyStepSkill.classList.toggle('hidden', lobbyStep !== 'skill');
    renderSelectedCharBanner();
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

  function countShopUnlockedUpgrades() {
    let cnt = 0;
    for (const u of UPGRADES) {
      if ((u.tier || 0) >= 1 && saveData.unlockedUpgrades[u.id]) cnt++;
    }
    return cnt;
  }

  function isTier4Unlocked() {
    return countShopUnlockedUpgrades() >= CONFIG.TIER4_SHOP_UNLOCK_REQ || !!saveData.boss30Cleared;
  }

  function countActiveBySlot(slotType) {
    let cnt = 0;
    for (const u of UPGRADES) {
      if (u.slotType !== slotType) continue;
      if (saveData.unlockedUpgrades[u.id] && !saveData.disabledUpgrades[u.id]) cnt++;
    }
    return cnt;
  }

  function showShopWarn(msg) {
    if (!ui.shopWarnBanner) return;
    ui.shopWarnBanner.textContent = msg;
    ui.shopWarnBanner.classList.remove('hidden');
    if (shopWarnTimer) clearTimeout(shopWarnTimer);
    shopWarnTimer = setTimeout(() => {
      if (ui.shopWarnBanner) ui.shopWarnBanner.classList.add('hidden');
    }, 2400);
  }

  function setShopTab(tab) {
    shopTab = tab === 'weapons' || tab === 'passives' ? tab : 'stats';
    if (ui.shopWarnBanner) ui.shopWarnBanner.classList.add('hidden');
    renderShop();
  }

  function renderShop() {
    ui.shopCoreText.textContent = saveData.cores.toLocaleString();
    if (ui.shopTabs) {
      ui.shopTabs.querySelectorAll('.shop-tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.shopTab === shopTab);
      });
    }

    if (shopTab === 'stats') {
      if (ui.shopDesc) ui.shopDesc.textContent = '런마다 모은 네온 코어로 모든 캐릭터의 기초 성능을 영구 강화합니다.';
      if (ui.shopSubBar) ui.shopSubBar.classList.add('hidden');
      if (ui.btnShopReset) ui.btnShopReset.classList.remove('hidden');
      ui.shopGrid.className = 'shop-grid';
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
            playUiSfx('pickup');
            renderShop();
            renderLobby();
          });
        }
        ui.shopGrid.appendChild(el);
      }
      return;
    }

    const slotType = shopTab === 'weapons' ? 'weapon' : 'passive';
    const minActive = slotType === 'weapon' ? CONFIG.MIN_ACTIVE_WEAPONS : CONFIG.MIN_ACTIVE_PASSIVES;
    const slotLabel = slotType === 'weapon' ? '무기' : '패시브';
    const items = UPGRADES.filter(u => u.slotType === slotType);
    const activeCount = countActiveBySlot(slotType);
    const unlockedCount = items.filter(u => saveData.unlockedUpgrades[u.id]).length;
    const shopUnlockedTotal = countShopUnlockedUpgrades();
    const tier4Open = isTier4Unlocked();

    if (ui.shopDesc) {
      ui.shopDesc.textContent = `네온 코어로 새 ${slotLabel}을 해금하고, 해금된 항목은 출현 ON/OFF로 드롭 풀을 커스터마이즈하세요.`;
    }
    if (ui.btnShopReset) ui.btnShopReset.classList.add('hidden');
    if (ui.shopSubBar) {
      ui.shopSubBar.classList.remove('hidden');
      ui.shopSubBar.innerHTML = `
        <span>활성 ${slotLabel}: <strong>${activeCount} / ${unlockedCount}</strong> (총 ${items.length}종 · 최소 ${minActive}종 유지)</span>
        <span class="shop-t4-pill ${tier4Open ? '' : 'locked'}">
          ${tier4Open
            ? '👑 Tier 4 개방됨'
            : `🔒 Tier 4: 상점 ${shopUnlockedTotal}/${CONFIG.TIER4_SHOP_UNLOCK_REQ}종 해금 또는 30ST 보스 격파`}
        </span>
      `;
    }

    ui.shopGrid.className = 'shop-grid shop-tier-container';
    ui.shopGrid.innerHTML = '';

    for (const tierMeta of SHOP_TIERS) {
      const tierItems = items.filter(u => (u.tier || 0) === tierMeta.tier);
      if (!tierItems.length) continue;

      const tierLocked = tierMeta.isTier4 && !tier4Open;
      const section = document.createElement('div');
      section.className = 'shop-tier-section';

      const head = document.createElement('div');
      head.className = `shop-tier-head ${tierMeta.isTier4 ? 'tier-4' : ''}`;
      head.innerHTML = `
        <span>${tierMeta.label}</span>
        ${tierLocked ? `<span class="shop-tier-lock-note">🔒 상점 ${shopUnlockedTotal}/${CONFIG.TIER4_SHOP_UNLOCK_REQ} 해금 또는 30ST 보스 격파 필요</span>` : ''}
      `;
      section.appendChild(head);

      const grid = document.createElement('div');
      grid.className = 'shop-tier-grid';

      for (const u of tierItems) {
        const unlocked = !!saveData.unlockedUpgrades[u.id];
        const disabled = unlocked && !!saveData.disabledUpgrades[u.id];
        const cost = u.unlockCost || 0;
        const canBuy = !unlocked && !tierLocked && saveData.cores >= cost;
        const partnerLabel = getEvolutionPartnerLabel(u.id);
        const tagsHtml = renderTagPillsHtml(u.tags);

        const el = document.createElement('div');
        el.className = `shop-item${tierMeta.isTier4 ? ' tier-4' : ''}${disabled ? ' is-disabled' : ''}${tierLocked && !unlocked ? ' is-locked-tier' : ''}`;

        let statusBadge = unlocked
          ? (disabled ? '<span class="shop-item-lv" style="color:#94a3b8;">봉인 OFF</span>' : '<span class="shop-item-lv" style="color:#86efac;">출현 ON</span>')
          : (tierLocked ? '<span class="shop-item-lv" style="color:#fda4af;">🔒 잠김</span>' : `<span class="shop-item-lv">💠 ${cost}</span>`);

        let actionHtml = '';
        if (unlocked) {
          actionHtml = `<button type="button" class="shop-toggle-btn ${disabled ? 'off' : 'on'}">${disabled ? '🚫 출현 봉인됨 (탭하여 ON)' : '✅ 인게임 출현 ON (탭하여 봉인)'}</button>`;
        } else if (tierLocked) {
          actionHtml = `<button type="button" class="shop-buy-btn tier-4-btn" disabled>🔒 Tier 4 잠김 (💠 ${cost})</button>`;
        } else {
          actionHtml = `<button type="button" class="shop-buy-btn ${tierMeta.isTier4 ? 'tier-4-btn' : ''}" ${canBuy ? '' : 'disabled'}>💠 ${cost} 코어로 해금</button>`;
        }

        el.innerHTML = `
          <div>
            <div class="shop-item-head">
              <span class="shop-item-name">${u.icon} ${u.name}</span>
              ${statusBadge}
            </div>
            ${tagsHtml}
            <div class="shop-item-desc">${u.desc}</div>
            ${partnerLabel ? `<div class="shop-evo-pair">${partnerLabel}</div>` : ''}
          </div>
          ${actionHtml}
        `;

        if (unlocked) {
          el.querySelector('.shop-toggle-btn').addEventListener('click', () => {
            if (!disabled) {
              if (countActiveBySlot(slotType) <= minActive) {
                playUiSfx('curse');
                showShopWarn(`⚠ ${slotLabel}은(는) 최소 ${minActive}종 이상 활성 상태를 유지해야 합니다!`);
                return;
              }
              saveData.disabledUpgrades[u.id] = true;
            } else {
              delete saveData.disabledUpgrades[u.id];
            }
            persistSave();
            playUiSfx('pickup');
            renderShop();
          });
        } else if (!tierLocked) {
          el.querySelector('.shop-buy-btn').addEventListener('click', () => {
            if (saveData.cores < cost) return;
            saveData.cores -= cost;
            saveData.unlockedUpgrades[u.id] = true;
            delete saveData.disabledUpgrades[u.id];
            persistSave();
            playUiSfx('evolution');
            renderShop();
            renderLobby();
          });
        }

        grid.appendChild(el);
      }

      section.appendChild(grid);
      ui.shopGrid.appendChild(section);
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

    const primarySkillId = saveData.equippedSkills[0] || ACTIVE_SKILLS[0].id;
    const skillDef = SKILL_MAP[primarySkillId] || ACTIVE_SKILLS[0];
    const activeSkills = [{ id: skillDef.id, cd: 0, maxCd: skillDef.cd }];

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
      xpNext: getXpForNextLevel(1),
      pendingLevelUps: 0,
      kills: 0,

      rerolls: CONFIG.BASE_REROLLS + (meta.meta_reroll || 0) + ((charDef.stats && charDef.stats.rerollAdd) || 0),
      banishes: CONFIG.BASE_BANISHES + (meta.meta_banish || 0) + ((charDef.stats && charDef.stats.banishAdd) || 0),
      banishedIds: {},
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
      eliteTimer: 26,
      waveEventTimer: CONFIG.WAVE_EVENT_INTERVAL,
      waveEventIndex: 0,
      fieldObjTimer: 32,
      biomeGimmickTimer: 4.0,
      orbitalAngle: 0,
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
        trail: [],
        visualTrail: [],
        trailTick: 0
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
      wisps: [],
      spiders: [],
      pylons: [],
      pendingSlams: [],
      pendingNovas: [],
      pendingFrosts: [],
      turrets: [],
      clones: [],
      orbitals: [],
      beams: [],
      mines: [],
      blackholes: [],
      zones: [],
      particles: [],
      decals: [],
      ambientParticles: createAmbientParticles(),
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
    lobbyStep = 'char';
    renderLobby();
  }

  function togglePause() {
    if (!state) return;
    if (state.mode === 'playing') {
      state.mode = 'paused';
      renderBuildSummary(ui.pauseStats, ui.pauseBuild, ui.pauseDetailBox, ui.pauseSlotInfo);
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
    if (!otherBoss) {
      Sound.setBgmMode('normal');
      state.spawnTimer = Math.max(state.spawnTimer, 1.2);
    }

    const bStage = boss.bossStage || state.stage;
    if (bStage >= 10) tryUnlockCharacter('aegis', '10스테이지 보스');
    if (bStage >= 20) tryUnlockCharacter('arcmage', '20스테이지 보스');
    if (bStage >= 30) {
      tryUnlockCharacter('operator', '30스테이지 보스');
      if (!saveData.boss30Cleared) {
        saveData.boss30Cleared = true;
        persistSave();
        showBanner('👑 30스테이지 보스 격파! 상점 Tier 4 최종 병기가 개방되었습니다!', 'evo');
      }
    }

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
      <div class="stat-box"><div class="stat-label">공격력 / 치명타</div><div class="stat-value">${Math.round(s.dmgMult * 100)}% / ${Math.round(s.critChance * 100)}%</div></div>
    `;

    if (slotInfoEl) {
      const { weapons, passives } = getSlotCounts();
      slotInfoEl.innerHTML = `<span class="slot-weapon">⚔️ 무기 ${weapons}/${s.weaponSlots}</span><span class="slot-sep">·</span><span class="slot-passive">🧩 패시브 ${passives}/${s.passiveSlots}</span>`;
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
        desc: `모든 무기 공격력 영구 +${st.goldenSupplyCount * 15}%`
      });
    }

    const ownedUpgrades = Object.entries(st.upgrades)
      .map(([uid, lv]) => ({ u: UPGRADE_MAP[uid], lv }))
      .filter(({ u, lv }) => u && lv > 0)
      .sort((a, b) => (a.u.slotType === 'weapon' ? 0 : 1) - (b.u.slotType === 'weapon' ? 0 : 1));

    for (const { u, lv } of ownedUpgrades) {
      const cat = CATEGORY_META[u.category];
      items.push({
        key: `upg_${u.id}`,
        css: u.slotType === 'weapon' ? 'weapon' : 'passive',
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

  function isUpgradeAvailableInPool(u) {
    const curLv = state.upgrades[u.id] || 0;
    if (curLv > 0) return true; // 이미 장착한 무기/패시브(파일럿 시작 무기 포함)는 Lv.5까지 출현 보장
    return !!saveData.unlockedUpgrades[u.id] && !saveData.disabledUpgrades[u.id];
  }

  function isFullBuildMaxed() {
    if (getAvailableEvolutions().length > 0) return false;
    const { weapons, passives } = getSlotCounts();
    const wFull = weapons >= state.stats.weaponSlots;
    const pFull = passives >= state.stats.passiveSlots;
    const banished = state.banishedIds || {};
    const hasUpgradeable = UPGRADES.some(u => {
      if (banished[u.id]) return false;
      if (!isUpgradeAvailableInPool(u)) return false;
      const curLv = state.upgrades[u.id] || 0;
      if (curLv >= u.maxLv) return false;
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
    state.maxBonusCount = (state.maxBonusCount || 0) + 1;

    if (bonusDef.id === 'max_firepower') {
      mb.dmgMult += 0.08;
      mb.critDmg += 0.10;
      Combat.recomputeStats(state);
    } else if (bonusDef.id === 'max_resonance') {
      mb.reactionDmg += 0.12;
      Combat.recomputeStats(state);
      Combat.addFever(state, 50, true);
    } else if (bonusDef.id === 'max_nanorepair') {
      mb.maxHpAdd += 20;
      Combat.recomputeStats(state);
      const heal = Math.round(state.player.maxHp * 0.40);
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
      if (state.activeSkills) {
        for (const sk of state.activeSkills) sk.cd = 0;
      }
    } else if (bonusDef.id === 'max_overdrive') {
      mb.moveSpeedMult += 0.05;
      mb.cdrAdd += 0.03;
      mb.luckAdd += 0.08;
      Combat.recomputeStats(state);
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
    if (state.pendingLevelUps > 0) {
      openLevelUpModal();
    } else {
      state.mode = 'playing';
    }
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

    const banished = state.banishedIds || {};
    const pool = UPGRADES.filter(u => {
      if (banished[u.id]) return false;
      if (!isUpgradeAvailableInPool(u)) return false;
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

    // 만렙 도달 시 MAX_LEVEL_BONUSES 4종 중 랜덤 3택 출력
    if (choices.length === 0) {
      const bonusPool = [...MAX_LEVEL_BONUSES];
      for (let i = bonusPool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bonusPool[i], bonusPool[j]] = [bonusPool[j], bonusPool[i]];
      }
      for (const b of bonusPool.slice(0, 3)) {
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

  function renderTagPillsHtml(tags) {
    if (!tags || !tags.length) return '';
    return `<div class="card-tags">${tags.map(t => {
      const tm = TAG_META[t];
      return tm ? `<span class="tag-pill ${tm.css}">${tm.label}</span>` : '';
    }).join('')}</div>`;
  }

  function renderLevelUpCards() {
    const { weapons, passives } = getSlotCounts();
    ui.levelupSlotInfo.textContent = `무기 ${weapons}/${state.stats.weaponSlots}  ·  패시브 ${passives}/${state.stats.passiveSlots}`;
    ui.rerollCountText.textContent = state.rerolls;
    ui.btnReroll.disabled = state.rerolls <= 0;

    const hasBanishable = currentCards.some(c => c.kind === 'upgrade' || c.kind === 'curse');
    if (state.banishMode && (state.banishes <= 0 || !hasBanishable)) {
      state.banishMode = false;
    }
    if (ui.banishCountText) ui.banishCountText.textContent = state.banishes;
    if (ui.btnBanish) {
      ui.btnBanish.disabled = state.banishes <= 0 || !hasBanishable;
      ui.btnBanish.classList.toggle('active', !!state.banishMode);
    }
    ui.cardContainer.classList.toggle('banish-mode', !!state.banishMode);

    if (state.banishMode) {
      ui.levelupSub.textContent = '🚫 제외할 카드를 탭하세요! (이번 런에서 다시 등장하지 않습니다)';
    } else if (currentCards.some(c => c.kind === 'evolution')) {
      ui.levelupSub.textContent = '★ 무기 진화 조건 달성! 황금 카드를 선택하세요!';
    } else if (currentCards.some(c => c.kind === 'max_bonus')) {
      ui.levelupSub.textContent = '★ 만렙 달성! 영구 강화 보너스 3종 중 하나를 선택하세요';
    } else {
      ui.levelupSub.textContent = '장착할 모듈을 탭하세요';
    }

    ui.cardContainer.innerHTML = '';
    currentCards.forEach((item, idx) => {
      const btn = document.createElement('button');
      let meta, lvlText, hintText = '', evoPartnerTag = false, tagsHtml = '';
      const isBanishable = item.kind === 'upgrade' || item.kind === 'curse';

      if (item.kind === 'evolution') {
        meta = CATEGORY_META.evolution;
        lvlText = 'EVOLUTION';
        const w = UPGRADE_MAP[item.data.weapon];
        const p = UPGRADE_MAP[item.data.passive];
        hintText = `조합 완료: ${w.name} + ${p.name}`;
        tagsHtml = renderTagPillsHtml(getSourceTags(item.data.id));
      } else if (item.kind === 'curse') {
        meta = CATEGORY_META.curse;
        lvlText = '슬롯 무제한';
        hintText = `⚠ 패널티: ${item.data.penalty}`;
      } else if (item.kind === 'max_bonus') {
        meta = CATEGORY_META.max_bonus;
        lvlText = 'MAX BONUS';
      } else {
        meta = CATEGORY_META[item.data.category] || CATEGORY_META.attack;
        const cur = state.upgrades[item.data.id] || 0;
        lvlText = cur === 0 ? 'NEW' : `Lv.${cur} → Lv.${cur + 1}`;
        hintText = getEvolutionHint(item.data.id, saveData.discoveredEvos);
        evoPartnerTag = isEvolutionPartnerForOwned(item.data.id, state.upgrades, state.evolutions);
        tagsHtml = renderTagPillsHtml(item.data.tags);
      }

      btn.className = `upgrade-card ${meta.css}${isBanishable ? ' banishable' : ''}`;
      btn.innerHTML = `
        <div class="card-top">
          <span class="card-type">${meta.label}</span>
          <span class="card-lvl">${state.banishMode && isBanishable ? '🚫 클릭 시 제외' : lvlText}</span>
        </div>
        ${evoPartnerTag ? '<div class="card-evo-tag">★ 진화 재료!</div>' : ''}
        <div class="card-head-inline">
          <span class="card-icon">${item.data.icon}</span>
          <span class="card-title">${item.data.name}</span>
        </div>
        ${tagsHtml}
        <div class="card-desc">${item.data.desc}</div>
        ${hintText ? `<div class="card-hint">${hintText}</div>` : ''}
      `;
      btn.addEventListener('click', () => (state.banishMode ? banishCard(idx) : selectCard(idx)));
      ui.cardContainer.appendChild(btn);
    });
  }

  function openLevelUpModal() {
    state.mode = 'levelup';
    state.banishMode = false;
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
    state.banishMode = false;
    Sound.play('shoot');
    currentCards = buildCardChoices();
    renderLevelUpCards();
  }

  function toggleBanishMode() {
    if (!state || state.mode !== 'levelup') return;
    if (!state.banishMode && state.banishes <= 0) return;
    state.banishMode = !state.banishMode;
    Sound.play('pickup');
    renderLevelUpCards();
  }

  function banishCard(index) {
    if (!state || state.mode !== 'levelup' || !state.banishMode || state.banishes <= 0) return;
    const item = currentCards[index];
    if (!item || (item.kind !== 'upgrade' && item.kind !== 'curse')) return;

    state.banishedIds[item.data.id] = true;
    state.banishes--;
    state.banishMode = false;
    Sound.play('curse');
    showBanner(`🚫 제외됨: ${item.data.icon} ${item.data.name} (이번 런 미등장)`, '');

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
    if (state.pendingLevelUps > 0) processPendingLevelUps();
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
      Combat.recomputeStats(state);
    } else if (item.kind === 'curse') {
      state.curses[item.data.id] = true;
      Sound.play('curse');
      showBanner(`☠ 저주 체결: ${item.data.name}`, 'boss');
      Combat.recomputeStats(state);
    } else if (item.kind === 'max_bonus') {
      applyMaxLevelBonus(item.data);
    } else {
      const id = item.data.id;
      state.upgrades[id] = (state.upgrades[id] || 0) + 1;
      if (id === 'armor') {
        state.player.hp = Math.min(state.player.maxHp + 25, state.player.hp + 22);
      }
      Sound.play('pickup');
      Combat.recomputeStats(state);
    }

    ui.levelupOverlay.classList.add('hidden');
    currentCards = [];

    if (state.pendingLevelUps > 0) processPendingLevelUps();
    else state.mode = 'playing';
    updateHud();
  }

  function openRelicModal() {
    state.mode = 'relic';
    const diff = DIFFICULTIES[state.diffId] || DIFFICULTIES.normal;
    const pool = RELICS.filter(r => (state.relics[r.id] || 0) < (r.maxStack || 1));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    currentRelics = pool.length > 0 ? pool.slice(0, diff.relicChoices) : [GOLDEN_SUPPLY_RELIC];

    Sound.play('evolution');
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
          <span class="card-lvl">${isFallback ? 'MAX FALLBACK' : (owned > 0 ? `보유 ${owned}/${maxS}` : `최대 ${maxS}중첩`)}</span>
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

    if (r.id === 'relic_golden_supply') {
      state.goldenSupplyCount = (state.goldenSupplyCount || 0) + 1;
      Combat.recomputeStats(state);
      state.player.hp = state.player.maxHp;
      if (state.activeSkills) {
        for (const sk of state.activeSkills) sk.cd = 0;
      }
      Sound.play('evolution');
      showBanner('👑 황금 보급! 공격력 +15% · 체력 100% 회복 · 스킬 쿨 초기화!', 'evo');
    } else {
      state.relics[r.id] = (state.relics[r.id] || 0) + 1;
      if (r.id === 'relic_reroll') {
        state.rerolls += 3;
        state.banishes += 2;
      }

      Combat.recomputeStats(state);
      if (r.id === 'relic_vamp_heart') {
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + 50);
      }

      Sound.play('pickup');
      showBanner(`👑 유물 획득: ${r.icon} ${r.name}!`, 'evo');
    }

    ui.relicOverlay.classList.add('hidden');
    currentRelics = [];

    if (state.pendingLevelUps > 0) processPendingLevelUps();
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
    const scale = getTimeScaling(state.elapsed, state.diffId, state.stage);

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
            const heal = Math.round(p.maxHp * 0.30);
            p.hp = Math.min(p.maxHp, p.hp + heal);
            for (const g of state.gems) g.magnetized = true;
            state.level++;
            state.pendingLevelUps++;
            Sound.play('evolution');
            Combat.addEffect(state, { type: 'shockwave', x: fo.x, y: fo.y, r: 16, maxR: 180, color: '#00f0ff', life: 0.4, maxLife: 0.4 });
            showBanner('📡 보급 포드 해킹 완료! 체력 회복 + 전체 자석 + 무료 강화!', 'evo');
          } else {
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

  function hasActiveBoss() {
    return state.enemies.some(e => e.isBoss && !e.dead);
  }

  function spawnWave(dt) {
    // 보스전 1:1 집중 모드: 보스 생존 중 일반 잡몹·엘리트·웨이브·신규 필드 오브젝트 리스폰 정지
    if (hasActiveBoss()) return;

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

    const scale = getTimeScaling(state.elapsed, state.diffId, state.stage);
    const baseHp = Math.round(def.baseHp * Math.pow(1.42, loopTier - 1) * (0.75 + scale.bossHpMult * 0.45) * state.stats.enemyHpMult);

    const avgDps = Combat.getAverageDps(state);
    const dpsTargetSec = def.isFinal ? CONFIG.BOSS_TARGET_FIGHT_SEC * 1.45 : CONFIG.BOSS_TARGET_FIGHT_SEC;
    const dpsHp = Math.round(avgDps * CONFIG.BOSS_DPS_WEIGHT * dpsTargetSec * (state.diffId === 'hard' ? 1.25 : 1.0));
    const maxHpCap = Math.round(baseHp * CONFIG.BOSS_HP_CAP_MULT);
    const finalHp = clamp(Math.max(baseHp, dpsHp), baseHp, maxHpCap);
    const shield = def.shieldRatio ? Math.round(finalHp * def.shieldRatio) : 0;

    const boss = {
      type: 'boss',
      isBoss: true,
      isFinal: !!def.isFinal && stageNum === CONFIG.FINAL_STAGE,
      bossStage: stageNum,
      name: `${def.name}${tierSuffix}`,
      x: pos.x, y: pos.y, r: def.r,
      hp: finalHp, maxHp: finalHp, shield, maxShield: shield,
      shieldRegenCount: 0,
      shieldRegenRatio: def.shieldRegenRatio ?? CONFIG.BOSS_SHIELD_REGEN_RATIO,
      maxShieldRegens: def.maxShieldRegens ?? CONFIG.BOSS_SHIELD_REGEN_MAX,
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

    if (state.combo.count > 0) {
      state.combo.timer -= dt;
      if (state.combo.timer <= 0) { state.combo.count = 0; state.combo.timer = 0; }
    }

    if (state.fever.active > 0) {
      const feverDur = (state.stats && state.stats.feverDuration) || CONFIG.FEVER_DURATION;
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

    for (const sk of state.activeSkills) {
      if (sk.cd > 0) sk.cd = Math.max(0, sk.cd - dt);
    }
    if (state.timeStopTimer > 0) {
      state.timeStopTimer = Math.max(0, state.timeStopTimer - dt);
    }
    const timeStopped = state.timeStopTimer > 0;

    // 플레이어 이동 & 네온 추진 잔상 기록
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

    const prevX = p.x;
    const prevY = p.y;
    p.x = clamp(p.x + p.vx * dt, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8);
    p.y = clamp(p.y + p.vy * dt, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8);
    const movedDist = Math.hypot(p.x - prevX, p.y - prevY);
    if ((state.upgrades.coil || 0) > 0) {
      state.kineticDist = (state.kineticDist || 0) + movedDist;
    }
    if ((state.upgrades.trail || 0) > 0) {
      state.trailDist = (state.trailDist || 0) + movedDist;
    }

    // 플레이어 시각 추진 잔상 업데이트
    const speedMag = Math.hypot(p.vx, p.vy);
    p.trailTick = (p.trailTick || 0) - dt;
    if (speedMag > 25 && p.trailTick <= 0) {
      p.trailTick = state.fever.active > 0 ? 0.022 : 0.036;
      p.visualTrail.push({
        x: p.x, y: p.y,
        angle: Math.atan2(p.facingY, p.facingX),
        life: state.fever.active > 0 ? 0.34 : 0.22,
        maxLife: state.fever.active > 0 ? 0.34 : 0.22,
        fever: state.fever.active > 0
      });
      if (p.visualTrail.length > 14) p.visualTrail.shift();
    }
    for (let i = p.visualTrail.length - 1; i >= 0; i--) {
      p.visualTrail[i].life -= dt;
      if (p.visualTrail[i].life <= 0) p.visualTrail.splice(i, 1);
    }

    // 카메라 추적
    const cam = state.camera;
    cam.x += (p.x - cam.x) * Math.min(1, dt * 10);
    cam.y += (p.y - cam.y) * Math.min(1, dt * 10);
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
      if (e.dead) {
        if (!e.isDecoy) spawnDeathVisuals(e);
        state.enemies.splice(i, 1);
        continue;
      }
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
          if (e.status && e.status.slow > 0) {
            const baseSlowMult = e.status.slowMult || 0.45;
            const coreSlowMult = 0.45 - (state.upgrades.st_slow || 0) * 0.035;
            spdMult *= Math.max(0.25, Math.min(baseSlowMult, coreSlowMult));
          }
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

    // 경험치 보석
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
          state.xpNext = getXpForNextLevel(state.level);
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

    // 데칼 · 파티클 · 이펙트 · 텍스트
    for (let i = state.decals.length - 1; i >= 0; i--) {
      state.decals[i].life -= dt;
      if (state.decals[i].life <= 0) state.decals.splice(i, 1);
    }
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.93;
      pt.vy *= 0.93;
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

    if (state.pendingLevelUps > 0 && state.mode === 'playing' && !state.victoryPendingTimer) {
      processPendingLevelUps();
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

    const fvPct = clamp((state.fever.gauge / CONFIG.FEVER_MAX) * 100, 0, 100);
    const fvActive = state.fever.active > 0;
    ui.feverFill.style.width = `${fvPct}%`;
    ui.feverWrap.classList.toggle('active', fvActive);
    ui.feverFrame.classList.toggle('hidden', !fvActive);
    ui.feverText.textContent = fvActive
      ? `⚡ OVERDRIVE ${state.fever.active.toFixed(1)}s`
      : `⚡ OVERDRIVE ${Math.floor(fvPct)}%`;

    const showCombo = state.combo.count >= 2;
    ui.comboInline.classList.toggle('hidden', !showCombo);
    if (showCombo) ui.comboCount.textContent = state.combo.count;

    const curseNum = Object.keys(state.curses).length;
    ui.curseBadge.classList.toggle('hidden', curseNum === 0);
    ui.curseCount.textContent = curseNum;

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
    const gmk = state.biome.gimmick;
    const cam = state.camera;
    ctx.save();
    for (const ap of state.ambientParticles) {
      const sx = (((ap.u * w - cam.x * ap.parallax * 0.25) % w) + w) % w;
      const sy = (((ap.v * h - cam.y * ap.parallax * 0.25) % h) + h) % h;

      if (gmk === 'ice_slide') {
        // 눈보라 입자
        ctx.fillStyle = 'rgba(207, 250, 254, 0.42)';
        ctx.beginPath();
        ctx.arc(sx, sy, ap.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (gmk === 'volt_strikes') {
        // 번쩍이는 전기 스파크
        const blink = Math.sin(ap.phase);
        if (blink > 0.35) {
          ctx.strokeStyle = `rgba(250, 204, 21, ${(blink - 0.35) * 0.9})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(sx - 4, sy - 3);
          ctx.lineTo(sx, sy);
          ctx.lineTo(sx + 4, sy - 2);
          ctx.stroke();
        }
      } else if (gmk === 'toxic_mist') {
        // 피어오르는 독 방울
        const r = ap.size * (1.2 + 0.35 * Math.sin(state.elapsed * 2 + ap.phase));
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.30)';
        ctx.fillStyle = 'rgba(74, 222, 128, 0.09)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, r * 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (gmk === 'gravity_pulse') {
        // 심연의 붉은·황금 별먼지
        const tw = 0.25 + 0.35 * Math.abs(Math.sin(state.elapsed * 2 + ap.phase));
        ctx.fillStyle = ap.phase > 3.1 ? `rgba(255, 209, 102, ${tw})` : `rgba(255, 42, 133, ${tw})`;
        ctx.beginPath();
        ctx.arc(sx, sy, ap.size * 0.9, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 네온 그리드: 사이버 데이터 픽셀
        const tw = 0.14 + 0.18 * Math.abs(Math.sin(state.elapsed * 1.8 + ap.phase));
        ctx.fillStyle = `rgba(0, 240, 255, ${tw})`;
        ctx.fillRect(sx, sy, ap.size, ap.size * 2.2);
      }
    }
    ctx.restore();
  }

  function drawPlayerCore(p) {
    const feverOn = state.fever.active > 0;
    const pCol = feverOn ? '#ffd166' : (p.color || '#00f0ff');
    const faceAngle = Math.atan2(p.facingY || 0, p.facingX || 1);
    const t = state.elapsed;

    // 1) 추진 잔상(네온 트레일)
    for (const tr of p.visualTrail) {
      const a = clamp(tr.life / tr.maxLife, 0, 1);
      ctx.save();
      ctx.translate(tr.x, tr.y);
      ctx.rotate(tr.angle);
      ctx.globalAlpha = a * (tr.fever ? 0.42 : 0.26);
      ctx.fillStyle = tr.fever ? '#ffd166' : pCol;
      ctx.beginPath();
      ctx.moveTo(p.r * 0.9, 0);
      ctx.lineTo(-p.r * 1.1, -p.r * 0.65);
      ctx.lineTo(-p.r * 0.5, 0);
      ctx.lineTo(-p.r * 1.1, p.r * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const blink = p.invuln > 0 && Math.floor(t * 22) % 2 === 0;
    if (blink) return;

    // 2) 외곽 네온 오라
    const glow = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.r * (feverOn ? 3.5 : 2.7));
    glow.addColorStop(0, `${pCol}88`);
    glow.addColorStop(0.55, `${pCol}22`);
    glow.addColorStop(1, 'rgba(0, 240, 255, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (feverOn ? 3.5 : 2.7), 0, Math.PI * 2);
    ctx.fill();

    // 3) 4인 캐릭터 전용 메카 실루엣
    ctx.save();
    ctx.translate(p.x, p.y);

    if (state.charId === 'aegis') {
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
    } else if (state.charId === 'arcmage') {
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
    } else if (state.charId === 'operator') {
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

    ctx.save();
    if ((e.invulnTimer || 0) > 0) ctx.globalAlpha = 0.52;
    const mainCol = e.hitFlash > 0 ? '#ffffff' : e.color;

    if (e.isBoss) {
      // 보스: 이중 역회전 기하학 링 + 다층 코어 + 2페이즈 각성 오라
      if (e.phase2) {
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
      drawPolygon(e.x, e.y, rDraw, e.isFinal ? 10 : 8, t * (e.phase2 ? 1.5 : 0.75));
      ctx.fill();
      ctx.stroke();

      // 중간 회전 프레임
      ctx.fillStyle = mainCol;
      drawPolygon(e.x, e.y, rDraw * 0.66, e.isFinal ? 5 : 4, -t * 1.3);
      ctx.fill();

      // 맥동하는 코어 눈
      ctx.fillStyle = e.phase2 ? '#ff2a85' : '#ffffff';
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

    // 상태이상 점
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
    ctx.restore();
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
      ctx.save();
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
      ctx.restore();
    }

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

    // 2) 바이옴 환경 기믹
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
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isAltar ? '🔴' : '📡', fo.x, fo.y + 1);
    }

    // 4) 바닥 장판 (화염/독/네이팜/네온 트레일/피닉스 웨이크)
    for (const z of state.zones) {
      const fade = Math.min(1, z.life / 0.8);
      if (z.type === 'phoenix_wake') {
        const grad = ctx.createRadialGradient(z.x, z.y, 2, z.x, z.y, z.r);
        grad.addColorStop(0, `rgba(224, 242, 254, ${fade * 0.55})`);
        grad.addColorStop(0.55, `rgba(56, 189, 248, ${fade * 0.34})`);
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(186, 230, 253, ${fade * 0.72})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (z.type === 'fire_trail') {
        const grad = ctx.createRadialGradient(z.x, z.y, 2, z.x, z.y, z.r);
        grad.addColorStop(0, `rgba(254, 215, 170, ${fade * 0.48})`);
        grad.addColorStop(0.55, `rgba(249, 115, 22, ${fade * 0.34})`);
        grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(251, 146, 60, ${fade * 0.62})`;
        ctx.lineWidth = 1.6;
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

    for (const pk of state.pickups) {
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
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pk.type === 'heal' ? '+' : 'M', pk.x, pk.y + 0.5);
    }

    for (const ch of state.chests) {
      const yOff = Math.sin(ch.bob || 0) * 4;
      const glow = ctx.createRadialGradient(ch.x, ch.y, 4, ch.x, ch.y, 44);
      glow.addColorStop(0, 'rgba(255, 209, 102, 0.7)');
      glow.addColorStop(1, 'rgba(255, 209, 102, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ch.x, ch.y + yOff, 44, 0, Math.PI * 2);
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

    // 8) 지뢰/헌터 마인, 터렛, 테슬라 파일런/요새, 레이저 빔
    for (const m of state.mines) {
      const pulse = 0.6 + 0.4 * Math.sin(state.elapsed * 10);
      if (m.isEvo) {
        ctx.strokeStyle = `rgba(244, 114, 182, ${pulse * 0.7})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = m.armedTimer > 0 ? '#64748b' : `rgba(244, 114, 182, ${pulse})`;
        drawPolygon(m.x, m.y, m.r, 4, state.elapsed * 4);
        ctx.fill();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        ctx.fillStyle = m.armedTimer > 0 ? '#64748b' : `rgba(251, 146, 60, ${pulse})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffedd5';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }

    // 테슬라 파일런 / 테슬라 요새 & 전격 연결선
    if (state.pylons && state.pylons.length > 0) {
      const isFortress = !!state.evolutions.evo_fortress;
      for (let i = 0; i < state.pylons.length; i++) {
        for (let j = i + 1; j < state.pylons.length; j++) {
          const a = state.pylons[i];
          const b = state.pylons[j];
          const maxR = Math.max(a.linkR, b.linkR);
          if (distSq(a.x, a.y, b.x, b.y) <= maxR * maxR) {
            ctx.save();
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
            ctx.restore();
          }
        }
      }
      for (const py of state.pylons) {
        if (isFortress) {
          ctx.save();
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.14)';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.arc(py.x, py.y, 180, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.fillStyle = isFortress ? '#1e1b4b' : '#1b1605';
        ctx.strokeStyle = isFortress ? '#fde047' : '#facc15';
        ctx.lineWidth = isFortress ? 2.8 : 2.2;
        drawPolygon(py.x, py.y, py.r, isFortress ? 6 : 4, Math.PI / 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isFortress ? '#67e8f9' : '#fef08a';
        ctx.beginPath();
        ctx.arc(py.x, py.y, isFortress ? 5.2 : 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const tr of state.turrets) {
      ctx.fillStyle = tr.isEvo ? '#2b1904' : '#10224f';
      ctx.strokeStyle = tr.isEvo ? '#ffd166' : '#60a5fa';
      ctx.lineWidth = tr.isEvo ? 2.6 : 2;
      drawPolygon(tr.x, tr.y, tr.isEvo ? 13 : 11, 6, 0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = tr.isEvo ? '#fde047' : '#93c5fd';
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, tr.isEvo ? 4.8 : 3.8, 0, Math.PI * 2);
      ctx.fill();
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

    // 9) 다층 디자인 적 & 보스
    for (const e of state.enemies) {
      if (Math.abs(e.x - cam.x) > halfW + 65 || Math.abs(e.y - cam.y) > halfH + 65) continue;
      drawEnemyEntity(e, p);
    }

    // 10) 분신/스킬 미러, 드론, 오비탈(궤도 링 포함), 플레이어 코어
    const isMirrorEvo = !!state.evolutions.evo_mirror;
    for (const cl of state.clones) {
      if (isMirrorEvo) {
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.75)';
        ctx.lineWidth = 1.8;
        drawPolygon(cl.x, cl.y, p.r * 1.25, 4, -state.elapsed * 2.5);
        ctx.stroke();
      }
      ctx.fillStyle = isMirrorEvo ? 'rgba(240, 171, 252, 0.52)' : 'rgba(168, 85, 247, 0.45)';
      ctx.strokeStyle = isMirrorEvo ? '#67e8f9' : '#d8b4fe';
      ctx.lineWidth = isMirrorEvo ? 2.1 : 1.6;
      drawPolygon(cl.x, cl.y, p.r * 0.9, 4, state.elapsed * 2);
      ctx.fill();
      ctx.stroke();
    }

    for (const d of state.drones) {
      const isSwarm = !!state.evolutions.evo_swarm;
      ctx.fillStyle = '#18102b';
      ctx.strokeStyle = isSwarm ? '#ffd166' : '#c084fc';
      ctx.lineWidth = 2;
      drawPolygon(d.x, d.y, 7, 4, d.angle * 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(d.x, d.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 프로스트 위습 / 블리자드 코어
    if (state.wisps && state.wisps.length > 0) {
      const isBliz = !!state.evolutions.evo_blizzard;
      for (const w of state.wisps) {
        ctx.fillStyle = isBliz ? 'rgba(165, 243, 252, 0.30)' : 'rgba(103, 232, 249, 0.22)';
        ctx.strokeStyle = isBliz ? '#ffffff' : '#67e8f9';
        ctx.lineWidth = 2;
        drawPolygon(w.x, w.y, isBliz ? 9.5 : 7, 6, state.elapsed * 3.2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(w.x, w.y, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 스파이더 봇 / 베놈 스웜
    if (state.spiders && state.spiders.length > 0) {
      for (const sp of state.spiders) {
        ctx.fillStyle = sp.isEvo ? '#1a2e05' : '#052e16';
        ctx.strokeStyle = sp.isEvo ? '#a3e635' : '#4ade80';
        ctx.lineWidth = sp.isEvo ? 2.4 : 1.8;
        drawPolygon(sp.x, sp.y, sp.r, 6, state.elapsed * 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = sp.isEvo ? '#fde047' : '#86efac';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 오비탈 회전 궤도 희미한 링
    if (state.orbitals.length > 0) {
      const orbLv = state.upgrades.orbital || 0;
      const isEvo = !!state.evolutions.evo_sawstorm;
      const dist1 = (64 + orbLv * 4) * state.stats.areaMult * (state.stats.meleeAreaMult || 1);
      ctx.save();
      ctx.strokeStyle = isEvo ? 'rgba(255, 209, 102, 0.16)' : 'rgba(0, 240, 255, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, dist1, 0, Math.PI * 2);
      ctx.stroke();
      if (isEvo) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 102 * state.stats.areaMult * (state.stats.meleeAreaMult || 1), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (const orb of state.orbitals) {
      ctx.fillStyle = orb.isEvo ? '#ffd166' : '#00f0ff';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      drawPolygon(orb.x, orb.y, orb.r, orb.isEvo ? 6 : 4, orb.angle * 5);
      ctx.fill();
      ctx.stroke();
    }

    drawPlayerCore(p);

    // 11) 탄환 (속도선 꼬리 + 혈창 / 빙창 / 프리즘 / 미니건 + 발광 코어)
    for (const b of state.bullets) {
      const col = b.color || '#00f0ff';
      if (b.kind === 'lance' || b.kind === 'icicle') {
        const ang = Math.atan2(b.vy, b.vx);
        const isIcicle = b.kind === 'icicle';
        const len = isIcicle ? (b.isGlacierShard ? 14 : (b.isEvo ? 32 : 24)) : (b.isEvo ? 36 : 26);
        ctx.save();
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
      } else if (b.kind === 'prism') {
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.6;
        ctx.lineWidth = Math.max(2.2, b.r * 1.1);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - b.vx * 0.035, b.y - b.vy * 0.035);
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.fillStyle = col;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        drawPolygon(b.x, b.y, b.r * 1.25, 4, state.elapsed * 6);
        ctx.fill();
        ctx.stroke();
      } else {
        // 속도선 트레일
        const tailScale = b.kind === 'homing' || b.kind === 'cluster' ? 0.042 : (b.kind === 'minigun' ? 0.036 : 0.026);
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = Math.max(2, b.r * 1.3);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - b.vx * tailScale, b.y - b.vy * tailScale);
        ctx.stroke();
        ctx.globalAlpha = 1;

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

    for (const eb of state.eBullets) {
      const col = eb.color || '#ff2a85';
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.32;
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.r * 1.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.fillStyle = col;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.3;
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
        ctx.save();
        ctx.globalAlpha = alpha * 0.42;
        ctx.fillStyle = ef.color || '#fb923c';
        ctx.beginPath();
        ctx.moveTo(ef.x, ef.y);
        ctx.arc(ef.x, ef.y, ef.r, ef.angle - ef.arc, ef.angle + ef.arc);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = alpha * 0.72;
        ctx.strokeStyle = ef.isEvo ? '#bae6fd' : '#fde047';
        ctx.lineWidth = 2;
        ctx.stroke();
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

    // 13) 파티클 (원형 스파크 + 회전 기하학 파편) & 데미지 텍스트
    for (const pt of state.particles) {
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
      const ratio = clamp(ft.life / ft.maxLife, 0, 1);
      const pop = ft.isCrit ? (1 + Math.sin(ratio * Math.PI) * 0.35) : 1;
      ctx.globalAlpha = ratio;
      ctx.font = `900 ${Math.round(ft.size * pop)}px sans-serif`;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // 14) 화면 밖 주요 목표 방향 화살표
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
      if (e.code === 'Digit1') (state.banishMode ? banishCard(0) : selectCard(0));
      else if (e.code === 'Digit2') (state.banishMode ? banishCard(1) : selectCard(1));
      else if (e.code === 'Digit3') (state.banishMode ? banishCard(2) : selectCard(2));
      else if (e.code === 'Digit4') (state.banishMode ? banishCard(3) : selectCard(3));
      else if (e.code === 'KeyR') rerollCards();
      else if (e.code === 'KeyB') toggleBanishMode();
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
      const unlockBtn = e.target.closest('.char-unlock-btn[data-unlock]');
      if (unlockBtn) {
        e.stopPropagation();
        const c = CHAR_MAP[unlockBtn.dataset.unlock];
        if (!c || saveData.unlockedChars[c.id]) return;
        if (saveData.cores >= c.unlockCost) {
          saveData.cores -= c.unlockCost;
          saveData.unlockedChars[c.id] = true;
          saveData.selectedChar = c.id;
          persistSave();
          renderLobby();
          playUiSfx('evolution');
        } else {
          unlockBtn.textContent = `코어 부족 (${c.unlockCost})`;
          playUiSfx('hurt');
          setTimeout(() => renderLobby(), 900);
        }
        return;
      }

      const card = e.target.closest('.char-card[data-char-id]');
      if (!card) return;
      const charId = card.dataset.charId;
      if (!saveData.unlockedChars[charId]) return;
      saveData.selectedChar = charId;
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
  ui.btnStart.addEventListener('click', startGame);
  if (ui.shopTabs) {
    ui.shopTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.shop-tab-btn[data-shop-tab]');
      if (!btn) return;
      playUiSfx('pickup');
      setShopTab(btn.dataset.shopTab);
    });
  }
  ui.btnOpenShop.addEventListener('click', () => {
    shopTab = 'stats';
    if (ui.shopWarnBanner) ui.shopWarnBanner.classList.add('hidden');
    renderShop();
    ui.shopOverlay.classList.remove('hidden');
  });
  ui.btnShopClose.addEventListener('click', () => ui.shopOverlay.classList.add('hidden'));
  ui.btnShopReset.addEventListener('click', resetShopUpgrades);

  ui.btnOpenCodex.addEventListener('click', () => { renderCodex(); ui.codexOverlay.classList.remove('hidden'); });
  ui.btnPauseCodex.addEventListener('click', () => { renderCodex(); ui.codexOverlay.classList.remove('hidden'); });
  ui.btnCodexClose.addEventListener('click', () => ui.codexOverlay.classList.add('hidden'));

  ui.btnReroll.addEventListener('click', rerollCards);
  if (ui.btnBanish) ui.btnBanish.addEventListener('click', toggleBanishMode);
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

  if (ui.skillBtns[0] && ui.skillBtns[0].btn) {
    const primarySkillBtn = ui.skillBtns[0].btn;
    primarySkillBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (state && state.mode === 'playing') Combat.triggerActiveSkill(state, 0);
    });
    primarySkillBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state && state.mode === 'playing') Combat.triggerActiveSkill(state, 0);
    });
  }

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