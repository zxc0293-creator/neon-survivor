/* =========================================================
   NEON CORE SURVIVOR - 3-Player Co-op Lobby, Net Sync & Client Loop (coop_ui.js)
   window.GameApp 확장 모듈 (engine.js 이후 로드)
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
  const App = window.GameApp;
  const { ui, saveData } = App;
  const createDefaultUnlockedUpgrades = (...a) => App.createDefaultUnlockedUpgrades(...a);
  const persistSave = (...a) => App.persistSave(...a);
  const getSelectedSkinId = (...a) => App.getSelectedSkinId(...a);
  const renderSkinThumbHtml = (...a) => App.renderSkinThumbHtml(...a);
  const getLocalPlayer = (...a) => App.getLocalPlayer(...a);
  const getMoveInput = (...a) => App.getMoveInput(...a);
  const clearActiveInputs = (...a) => App.clearActiveInputs(...a);
  const closePauseIfOpen = (...a) => App.closePauseIfOpen(...a);
  const hideAllGameModals = (...a) => App.hideAllGameModals(...a);
  const showBanner = (...a) => App.showBanner(...a);
  const triggerEvoCutin = (...a) => App.triggerEvoCutin(...a);
  const handleHostNetEvent = (...a) => App.handleHostNetEvent(...a);
  const openVictoryModal = (...a) => App.openVictoryModal(...a);
  const handlePlayerDeath = (...a) => App.handlePlayerDeath(...a);
  const updateBestRecord = (...a) => App.updateBestRecord(...a);
  const updateCoopLinks = (...a) => App.updateCoopLinks(...a);
  const triggerSosVisual = (...a) => App.triggerSosVisual(...a);
  const startGame = (...a) => App.startGame(...a);
  const returnToLobby = (...a) => App.returnToLobby(...a);
  const playUiSfx = (...a) => App.playUiSfx(...a);
  const setLobbyStep = (...a) => App.setLobbyStep(...a);
  const renderLobby = (...a) => App.renderLobby(...a);
  const updateHud = (...a) => App.updateHud(...a);
  const spawnDeathVisuals = (...a) => App.spawnDeathVisuals(...a);
  const deserializeCards = (...a) => App.deserializeCards(...a);
  const deserializeRelics = (...a) => App.deserializeRelics(...a);
  const renderLevelUpCards = (...a) => App.renderLevelUpCards(...a);
  const renderRelicCards = (...a) => App.renderRelicCards(...a);
  const updateCoopPickStatusBanner = (...a) => App.updateCoopPickStatusBanner(...a);
  const checkAndFinishCoopPick = (...a) => App.checkAndFinishCoopPick(...a);
  const handleHostCoopLevelUpAction = (...a) => App.handleHostCoopLevelUpAction(...a);
  const handleHostCoopRelicPick = (...a) => App.handleHostCoopRelicPick(...a);

  // =========================================================
  // v6.0 3인 협동 로비 대기실 · 네트워크 이벤트 · 클라이언트 보간 루프
  // =========================================================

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
    const ns = App.coopLobbyView || Net.getState();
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
      ui.btnCoopReady.textContent = App.coopLocalReady ? '✓ 준비 완료 (취소)' : '⚡ 준비 완료';
      ui.btnCoopReady.classList.toggle('active', App.coopLocalReady);
    }
  }

  function handleCoopNetEvent(evt) {
    if (!App.state || !evt || !evt.t) return;

    // 1) 방장이 클라이언트 액션을 수신하는 분기
    if (App.state.isHost) {
      if (evt.t === 'lu_act') {
        handleHostCoopLevelUpAction(evt.id, evt.act, evt.idx, evt.evoId || null);
      } else if (evt.t === 'rel_pick') {
        handleHostCoopRelicPick(evt.id, evt.idx, evt.evoPicks || null);
      } else if (evt.t === 'p_sos') {
        const pl = App.state.players.find(p => p.id === evt.id);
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
      Combat.addEffect(App.state, ef);
      const localP = getLocalPlayer(App.state);
      const isNear = !localP || ef.x === undefined || distSq(localP.x, localP.y, ef.x, ef.y) < 520 * 520;
      if (isNear) {
        if (ef.type === 'thunder' || ef.type === 'lightning') Sound.play('thunder');
        else if (ef.type === 'shockwave') Sound.play('shockwave');
        else if (ef.type === 'explosion') Sound.play('explosion');
      }
    } else if (evt.t === 'react') {
      const rDef = window.GAME_DATA.REACTION_MAP && window.GAME_DATA.REACTION_MAP[evt.id];
      const col = (rDef && rDef.color) || '#ffd166';
      Combat.spawnParticles(App.state, evt.x, evt.y, col, 9, 175);
      Combat.addFloatText(App.state, evt.x, evt.y - 16, (rDef && rDef.name) || 'REACTION!', col, 14, true, { ownerId: App.state.localPlayerId });
      Sound.play('explosion');
    } else if (evt.t === 'kill') {
      spawnDeathVisuals({ x: evt.x, y: evt.y, color: evt.c || '#ff3b7f', r: evt.r || 10, isBoss: !!evt.b, isElite: !!evt.el });
      if (evt.b) Sound.play('explosion');
    } else if (evt.t === 'boss_spawn') {
      App.state.bossIntroArrowTimer = evt.isHidden ? 3.0 : 2.2;
      Sound.setBgmMode('boss');
      Sound.play('boss');
      App.state.camera.shake = evt.isHidden ? 26 : (evt.isFinal ? 20 : 14);
      showBanner(evt.msg || `⚠ BOSS // ${evt.name} 출현!`, 'boss');
    } else if (evt.t === 'boss_p2') {
      const isP3 = (evt.phase || 2) >= 3;
      App.state.screenFlash = { color: isP3 ? '#00f0ff' : '#ff2a85', alpha: isP3 ? 0.65 : 0.55 };
      App.state.camera.shake = isP3 ? 26 : 20;
      Sound.play('boss');
      showBanner(evt.msg || (isP3 ? `🔥 ${evt.name} 최종 3페이즈 각성!` : `⚠ ${evt.name} 2페이즈 결계 전개!`), 'boss');
    } else if (evt.t === 'boss_def') {
      App.state.bossesDefeated++;
      const otherBossAlive = App.state.enemies.some(e => e.isBoss && !e.dead);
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
        App.state.biome = bm;
        Sound.setBiome(bm.id);
      }
      showBanner(evt.banner || (bm && bm.banner) || '', 'biome');
    } else if (evt.t === 'banner') {
      showBanner(evt.msg || '', evt.kind || '');
    } else if (evt.t === 'p_down') {
      const downedP = App.state.players.find(pl => pl.id === evt.id);
      if (downedP) downedP.sosPingTimer = 3.0;
      Sound.play('sos');
      showBanner(`🆘 P${evt.id + 1} 다운! 원 안에서 동료가 부활시켜 주세요!`, 'boss');
    } else if (evt.t === 'p_sos') {
      if (evt.id !== App.state.localPlayerId) {
        const sosP = App.state.players.find(pl => pl.id === evt.id);
        if (sosP) {
          if (evt.x !== undefined) sosP.x = evt.x;
          if (evt.y !== undefined) sosP.y = evt.y;
          triggerSosVisual(sosP, evt.rem ?? Math.ceil(sosP.downTimer || 0));
        }
      }
    } else if (evt.t === 'p_rev') {
      Sound.play('evolution');
      Combat.addEffect(App.state, { type: 'shockwave', x: evt.x, y: evt.y, r: 16, maxR: 200, color: '#4ade80', life: 0.42, maxLife: 0.42, _localOnly: true });
      showBanner(`💚 P${evt.id + 1} 부활 완료!`, 'evo');
    } else if (evt.t === 'p_elim') {
      showBanner(`💀 P${evt.id + 1} 탈락 (관전 전환 · 보스 처치 시 복귀)`, 'boss');
    } else if (evt.t === 'p_left') {
      showBanner(`⚠ P${evt.id + 1} 이탈 · 남은 ${evt.remain}인 기준으로 난이도 조정!`, 'wave');
    } else if (evt.t === 'evo_cutin' && evt.id === App.state.localPlayerId) {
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
      App.localModalLocked = false;
      App.pendingCoopAction = false;
      App.state.mode = 'coop_levelup';
      App.state.level = evt.lv || App.state.level;
      const mine = evt.byP && evt.byP[App.state.localPlayerId];
      if (mine) {
        const localP = getLocalPlayer(App.state);
        if (localP) {
          localP.rerolls = mine.r;
          localP.banishes = mine.b;
          if (mine.upg) { localP.upgrades = { ...mine.upg }; App.state.upgrades = localP.upgrades; }
          if (mine.evo) { localP.evolutions = { ...mine.evo }; App.state.evolutions = localP.evolutions; }
          if (mine.cur) { localP.curses = { ...mine.cur }; App.state.curses = localP.curses; }
          if (mine.mb) { localP.maxBonuses = { ...mine.mb }; App.state.maxBonuses = localP.maxBonuses; }
          Combat.bindPlayerContext(App.state, localP);
          Combat.recomputeStats(App.state, localP);
          if (mine.ws && localP.stats) localP.stats.weaponSlots = mine.ws;
          if (mine.ps && localP.stats) localP.stats.passiveSlots = mine.ps;
        }
        App.state.rerolls = mine.r;
        App.state.banishes = mine.b;
        App.state.banishMode = false;
        App.currentCards = deserializeCards(mine.c);
      }
      Sound.play('levelup');
      ui.levelupTitle.textContent = `LEVEL UP! (LV.${App.state.level})`;
      updateCoopPickStatusBanner(ui.coopLevelupStatus, 0, evt.total || 2, evt.sec || 15, false);
      renderLevelUpCards();
      ui.levelupOverlay.classList.remove('hidden');
    } else if (evt.t === 'lu_cards' && evt.id === App.state.localPlayerId) {
      App.pendingCoopAction = false;
      const localP = getLocalPlayer(App.state);
      if (localP) { localP.rerolls = evt.r; localP.banishes = evt.b; }
      App.state.rerolls = evt.r;
      App.state.banishes = evt.b;
      App.state.banishMode = false;
      App.currentCards = deserializeCards(evt.c);
      Sound.play('shoot');
      renderLevelUpCards();
    } else if (evt.t === 'lu_stat') {
      updateCoopPickStatusBanner(ui.coopLevelupStatus, evt.done, evt.total, evt.sec, App.localModalLocked);
      if (App.coopEvoContext && ui.coopEvoStatus) {
        updateCoopPickStatusBanner(ui.coopEvoStatus, evt.done, evt.total, evt.sec, App.localModalLocked);
      }
    } else if (evt.t === 'lu_done' || evt.t === 'rel_done') {
      if (evt.byP) {
        const localP = getLocalPlayer(App.state);
        for (const [pidStr, sync] of Object.entries(evt.byP)) {
          const pid = Number(pidStr);
          const targetP = Combat.getPlayerById(App.state, pid);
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
            App.state.upgrades = targetP.upgrades;
            App.state.evolutions = targetP.evolutions;
            App.state.relics = targetP.relics;
            App.state.curses = targetP.curses;
            App.state.maxBonuses = targetP.maxBonuses;
            if (sync.r !== undefined) App.state.rerolls = sync.r;
            if (sync.b !== undefined) App.state.banishes = sync.b;
            if (sync.gs !== undefined) App.state.goldenSupplyCount = sync.gs;
          }
          Combat.recomputeStats(App.state, targetP);
        }
        if (localP) Combat.bindPlayerContext(App.state, localP);
      }
      ui.levelupOverlay.classList.add('hidden');
      ui.relicOverlay.classList.add('hidden');
      if (ui.evoChoiceOverlay) ui.evoChoiceOverlay.classList.add('hidden');
      App.coopEvoContext = null;
      App.currentEvoWeaponId = null;
      App.currentEvoBranches = [];
      App.currentCards = [];
      App.currentRelics = [];
      App.localModalLocked = false;
      App.pendingCoopAction = false;
      App.state.mode = 'playing';
      updateHud();
    } else if (evt.t === 'rel_open') {
      closePauseIfOpen();
      clearActiveInputs();
      App.localModalLocked = false;
      App.pendingCoopAction = false;
      App.state.mode = 'coop_relic';
      const mine = evt.byP && evt.byP[App.state.localPlayerId];
      if (mine) {
        const localP = getLocalPlayer(App.state);
        if (localP) {
          if (mine.owned) localP.relics = { ...mine.owned };
          if (mine.upg) { localP.upgrades = { ...mine.upg }; App.state.upgrades = localP.upgrades; }
          if (mine.evo) { localP.evolutions = { ...mine.evo }; App.state.evolutions = localP.evolutions; }
          Combat.bindPlayerContext(App.state, localP);
        }
        App.currentRelics = deserializeRelics(mine.ids);
      }
      Sound.play('evolution');
      updateCoopPickStatusBanner(ui.coopRelicStatus, 0, evt.total || 2, evt.sec || 15, false);
      renderRelicCards();
      ui.relicOverlay.classList.remove('hidden');
    } else if (evt.t === 'rel_stat') {
      updateCoopPickStatusBanner(ui.coopRelicStatus, evt.done, evt.total, evt.sec, App.localModalLocked);
      if (App.coopEvoContext && ui.coopEvoStatus) {
        updateCoopPickStatusBanner(ui.coopEvoStatus, evt.done, evt.total, evt.sec, App.localModalLocked);
      }
    } else if (evt.t === 'end_vic' || evt.t === 'end_over') {
      if (Net && Net.endMatch) Net.endMatch();
      App.state.stage = evt.stage || App.state.stage;
      App.state.biome = getBiomeForStage(App.state.stage);
      App.state.elapsed = evt.elapsed || App.state.elapsed;
      App.state.kills = evt.kills || App.state.kills;
      App.state.bossesDefeated = evt.bosses || App.state.bossesDefeated;
      if (Array.isArray(evt.teamStats)) App.state.coopMvpData = evt.teamStats;
      const mineEnd = evt.byP && evt.byP[App.state.localPlayerId];
      const localP = getLocalPlayer(App.state);
      if (mineEnd && localP) {
        if (mineEnd.dmg) { localP.damageLog = { ...mineEnd.dmg }; App.state.damageLog = localP.damageLog; }
        if (mineEnd.upg) { localP.upgrades = { ...mineEnd.upg }; App.state.upgrades = localP.upgrades; }
        if (mineEnd.evo) { localP.evolutions = { ...mineEnd.evo }; App.state.evolutions = localP.evolutions; }
        if (mineEnd.oc) { localP.overclocks = { ...mineEnd.oc }; App.state.overclocks = localP.overclocks; }
        if (mineEnd.rel) { localP.relics = { ...mineEnd.rel }; App.state.relics = localP.relics; }
        if (mineEnd.cur) { localP.curses = { ...mineEnd.cur }; App.state.curses = localP.curses; }
        if (mineEnd.mb) { localP.maxBonuses = { ...mineEnd.mb }; App.state.maxBonuses = localP.maxBonuses; }
        if (mineEnd.gs !== undefined) { localP.goldenSupplyCount = mineEnd.gs; App.state.goldenSupplyCount = mineEnd.gs; }
        Combat.recomputeStats(App.state, localP);
      }
      if (evt.t === 'end_vic') {
        App.state.victoryAchieved = true;
        if (evt.isHiddenEnding) App.state.hiddenBossDefeated = true;
        openVictoryModal(!!evt.isHiddenEnding);
      } else {
        handlePlayerDeath();
      }
    }
  }

  function handleHostPeerLeft(leftSlot) {
    if (!App.state || !App.state.isCoop || !App.state.isHost) return;
    const pl = Combat.getPlayerById(App.state, leftSlot);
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
    filterLeftOwner(App.state.turrets);
    filterLeftOwner(App.state.zones);
    filterLeftOwner(App.state.blackholes);
    filterLeftOwner(App.state.beams);
    Combat.recomputeTeamWorldMods(App.state);
    const remain = Combat.getActivePlayers(App.state).length;
    showBanner(`⚠ ${pl.tag} 이탈 · 남은 ${remain}인 기준으로 난이도 하향 조정!`, 'wave');
    handleHostNetEvent({ t: 'p_left', id: leftSlot, remain });

    if (App.state.mode === 'coop_levelup' || App.state.mode === 'coop_relic') {
      checkAndFinishCoopPick();
    }
    if (Combat.getAlivePlayers(App.state).length === 0) {
      handlePlayerDeath();
    }
  }

  function handleHostDisconnected(reason, wasInMatch) {
    if (!wasInMatch) {
      App.coopLobbyView = null;
      App.lobbyStep = 'char';
      renderLobby();
      if (ui.joinRoomError) {
        ui.joinRoomError.textContent = reason || '방장이 방을 종료했습니다.';
        ui.joinRoomError.classList.remove('hidden');
      }
      return;
    }

    let rec = { score: 0, isNewBest: false };
    if (App.state) {
      rec = updateBestRecord(App.state);
    }
    App.state = null;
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
    if (!App.state || !Net) return;

    if (App.state.mode !== 'playing') {
      updateHud();
      return;
    }
    const mv = getMoveInput();
    Net.sendInput(mv.dx, mv.dy, null);
    Net.stepClientInterpolation(App.state, rawDt, mv);

    if (App.state.screenFlash) {
      App.state.screenFlash.alpha -= rawDt * 1.4;
      if (App.state.screenFlash.alpha <= 0) App.state.screenFlash = null;
    }

    const localP = getLocalPlayer(App.state);
    let camTarget = localP;
    if (localP && localP.eliminated) {
      const aliveForCam = Combat.getAlivePlayers(App.state);
      if (aliveForCam.length > 0) camTarget = aliveForCam[0];
    }
    const cam = App.state.camera;
    if (camTarget) {
      cam.x += (camTarget.x - cam.x) * Math.min(1, rawDt * 16);
      cam.y += (camTarget.y - cam.y) * Math.min(1, rawDt * 16);
    }
    if (cam.shake > 0) cam.shake = Math.max(0, cam.shake - rawDt * 28);

    // 클라이언트 로컬 전용 시각 업데이트 (트레일·배경입자·데칼·파티클·이펙트·텍스트)
    const dt = rawDt;
    if ((App.state.bossIntroArrowTimer || 0) > 0) {
      App.state.bossIntroArrowTimer = Math.max(0, App.state.bossIntroArrowTimer - dt);
    }
    for (const pl of App.state.players) {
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
        pl.trailTick = App.state.fever.active > 0 ? 0.025 : 0.04;
        pl.visualTrail.push({
          x: pl.x, y: pl.y,
          angle: Math.atan2(pl.facingY || 0, pl.facingX || 1),
          life: 0.22, maxLife: 0.22, fever: App.state.fever.active > 0
        });
        if (pl.visualTrail.length > 10) pl.visualTrail.shift();
      }
      for (let i = pl.visualTrail.length - 1; i >= 0; i--) {
        pl.visualTrail[i].life -= dt;
        if (pl.visualTrail[i].life <= 0) pl.visualTrail.splice(i, 1);
      }
    }

    const gmk = App.state.biome ? App.state.biome.gimmick : 'none';
    for (const ap of App.state.ambientParticles) {
      if (gmk === 'ice_slide') { ap.u = (ap.u - dt * 0.08 * ap.speed + 1) % 1; ap.v = (ap.v + dt * 0.14 * ap.speed) % 1; }
      else if (gmk === 'toxic_mist') { ap.v = (ap.v - dt * 0.06 * ap.speed + 1) % 1; }
      else if (gmk === 'volt_strikes') { ap.phase += dt * 7 * ap.speed; }
      else if (gmk === 'gravity_pulse') { ap.phase += dt * 5 * ap.speed; ap.u = (ap.u + dt * 0.04 * ap.speed) % 1; }
      else { ap.v = (ap.v + dt * 0.03 * ap.speed) % 1; }
    }
    for (let i = App.state.decals.length - 1; i >= 0; i--) {
      App.state.decals[i].life -= dt;
      if (App.state.decals[i].life <= 0) App.state.decals.splice(i, 1);
    }
    for (let i = App.state.particles.length - 1; i >= 0; i--) {
      const pt = App.state.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.vx *= 0.93; pt.vy *= 0.93;
      if (pt.vrot) pt.rot += pt.vrot * dt;
      if (pt.life <= 0) App.state.particles.splice(i, 1);
    }
    for (let i = App.state.effects.length - 1; i >= 0; i--) {
      App.state.effects[i].life -= dt;
      if (App.state.effects[i].life <= 0) App.state.effects.splice(i, 1);
    }
    for (let i = App.state.floatTexts.length - 1; i >= 0; i--) {
      const ft = App.state.floatTexts[i];
      ft.life -= dt;
      ft.y -= (ft.isCrit ? 34 : 26) * dt;
      if (ft.life <= 0) App.state.floatTexts.splice(i, 1);
    }

    if (localP) Combat.bindPlayerContext(App.state, localP);
    updateCoopLinks();
    updateHud(false);
  }

  if (Net) {
    Net.setHandlers({
      onLobbyChange: (view) => {
        App.coopLobbyView = view;
        if (App.lobbyStep === 'coop') renderCoopRoom();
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
        if (!App.state || !App.state.isHost) return;
        const pl = Combat.getPlayerById(App.state, slotId);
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
        if (!App.state || App.state.isHost) return;
        if (hostMode === 0 && (App.state.mode === 'coop_levelup' || App.state.mode === 'coop_relic')) {
          ui.levelupOverlay.classList.add('hidden');
          ui.relicOverlay.classList.add('hidden');
          if (ui.evoChoiceOverlay) ui.evoChoiceOverlay.classList.add('hidden');
          App.coopEvoContext = null;
          App.currentEvoWeaponId = null;
          App.currentEvoBranches = [];
          App.currentCards = [];
          App.currentRelics = [];
          App.localModalLocked = false;
          App.pendingCoopAction = false;
          App.state.mode = 'playing';
          updateHud();
        }
      },
      onEvent: handleCoopNetEvent,
      onPeerLeft: handleHostPeerLeft,
      onHostDisconnected: handleHostDisconnected,
      onLocalEnemyRemoved: (deadEnemy) => {
        if (!App.state || !deadEnemy) return;
        const localP = getLocalPlayer(App.state);
        if (!localP || distSq(localP.x, localP.y, deadEnemy.x, deadEnemy.y) <= 720 * 720) {
          spawnDeathVisuals(deadEnemy);
          if (deadEnemy.isBoss) Sound.play('explosion');
        }
      },
      onSnapshotFx: (ef) => {
        if (!App.state || !ef) return;
        Combat.addEffect(App.state, ef);
        const localP = getLocalPlayer(App.state);
        const isNear = !localP || ef.x === undefined || distSq(localP.x, localP.y, ef.x, ef.y) < 520 * 520;
        if (isNear) {
          if (ef.type === 'thunder' || ef.type === 'lightning') Sound.play('thunder');
          else if (ef.type === 'shockwave') Sound.play('shockwave');
          else if (ef.type === 'explosion') Sound.play('explosion');
        }
      },
      onSnapshotReaction: (x, y, reactId) => {
        if (!App.state) return;
        const rDef = window.GAME_DATA.REACTION_MAP && window.GAME_DATA.REACTION_MAP[reactId];
        const col = (rDef && rDef.color) || '#ffd166';
        Combat.spawnParticles(App.state, x, y, col, 8, 170);
        Combat.addFloatText(App.state, x, y - 16, (rDef && rDef.name) || 'REACTION!', col, 14, true, { ownerId: App.state.localPlayerId });
        const localP = getLocalPlayer(App.state);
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
      App.coopLocalReady = true;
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
      setActiveLobbyModeTab(openingJoin ? 'join' : (App.lobbyStep === 'coop' ? 'create' : 'solo'));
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
      App.coopLocalReady = false;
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
      App.coopLocalReady = !App.coopLocalReady;
      if (Net) Net.updateLocalLobby({ ready: App.coopLocalReady });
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
      App.coopLobbyView = null;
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


  Object.assign(App, {
    buildLocalNetProfile,
    renderCoopRoom,
    handleCoopNetEvent,
    handleHostPeerLeft,
    handleHostDisconnected,
    updateCoopClient,
    setActiveLobbyModeTab
  });
})();