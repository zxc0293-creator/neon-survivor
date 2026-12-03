/* =========================================================
   NEON CORE SURVIVOR - Level-Up, Evolution A/B, Relics & Co-op Picks (ui_levelup.js)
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
  const { ui, saveData, FREE_WEAPON_POOL_MODE } = App;
  const persistSave = (...a) => App.persistSave(...a);
  const getLocalPlayer = (...a) => App.getLocalPlayer(...a);
  const clearActiveInputs = (...a) => App.clearActiveInputs(...a);
  const closePauseIfOpen = (...a) => App.closePauseIfOpen(...a);
  const resetAllPlayerInputsOnHost = (...a) => App.resetAllPlayerInputsOnHost(...a);
  const showBanner = (...a) => App.showBanner(...a);
  const triggerEvoCutin = (...a) => App.triggerEvoCutin(...a);
  const handleHostNetEvent = (...a) => App.handleHostNetEvent(...a);
  const updateHud = (...a) => App.updateHud(...a);

  // =========================================================
  // 레벨업 · 진화 · 저주 · 유물 선택 모달
  // =========================================================
  function getSlotCounts() {
    let weapons = 0;
    let passives = 0;
    let elements = 0;
    for (const [id, lv] of Object.entries(App.state.upgrades)) {
      if (lv <= 0) continue;
      const u = UPGRADE_MAP[id];
      if (!u) continue;
      if (u.slotType === 'weapon') weapons++;
      else if (u.slotType === 'element') elements++;
      else passives++;
    }
    return { weapons, passives, elements };
  }

  function getBranchesForUpgrade(id) {
    if (window.GAME_DATA.getEvoOrAwakeningBranches) {
      return window.GAME_DATA.getEvoOrAwakeningBranches(id);
    }
    return getWeaponEvoBranches(id);
  }

  function getWeaponEvoReqLv(weaponId) {
    const branches = getBranchesForUpgrade(weaponId);
    if (!branches || !branches.length) return 99;
    return Math.max(1, branches[0].weaponReq || 5);
  }

  function isWeaponEvolvedForState(weaponId, st = App.state) {
    if (!st || !st.evolutions) return false;
    if (hasWeaponEvolved(st.evolutions, weaponId)) return true;
    if (window.GAME_DATA.getActiveAwakening && window.GAME_DATA.getActiveAwakening(st.evolutions, weaponId)) return true;
    return false;
  }

  function isUpgradeMaxedForState(u, st = App.state) {
    if (!u || !st) return true;
    const curLv = (st.upgrades && st.upgrades[u.id]) || 0;
    if (curLv >= u.maxLv) return true;
    if (u.slotType === 'weapon' || u.slotType === 'element') {
      if (isWeaponEvolvedForState(u.id, st)) return true;
    }
    return false;
  }

  // v7.0 전용(무기 23 + 패시브 6)/공용(무기 13 + 패시브 26) + 원소 4코어 풀 단일 필터 함수
  function isUpgradeAvailableInPool(u, st = App.state) {
    if (!u) return false;
    const freePool = App.isFreeWeaponPoolEnabled ? App.isFreeWeaponPoolEnabled() : FREE_WEAPON_POOL_MODE;
    if (freePool && u.slotType === 'weapon') return true;
    if (!u.owner) return true;
    const curCharId = st && ((st.player && st.player.charId) || st.charId);
    return u.owner === curCharId;
  }

  function isFullBuildMaxed() {
    const { weapons, passives, elements } = getSlotCounts();
    const wFull = weapons >= App.state.stats.weaponSlots;
    const pFull = passives >= App.state.stats.passiveSlots;
    const eFull = elements >= (App.state.stats.elementSlots || CONFIG.ELEMENT_SLOTS_BASE || 2);
    const banished = App.state.banishedIds || {};
    const hasUpgradeable = UPGRADES.some(u => {
      if (banished[u.id]) return false;
      if (!isUpgradeAvailableInPool(u)) return false;
      const curLv = App.state.upgrades[u.id] || 0;
      if (isUpgradeMaxedForState(u, App.state)) return false;
      if (curLv === 0) {
        if (u.slotType === 'weapon' && wFull) return false;
        if (u.slotType === 'element' && eFull) return false;
        if (u.slotType === 'passive' && pFull) return false;
      }
      return true;
    });
    return !hasUpgradeable;
  }

  function applyMaxLevelBonus(bonusDef) {
    if (!App.state.maxBonuses) {
      App.state.maxBonuses = { dmgMult: 0, critDmg: 0, reactionDmg: 0, maxHpAdd: 0, moveSpeedMult: 0, cdrAdd: 0, luckAdd: 0 };
    }
    const mb = App.state.maxBonuses;
    const caps = CONFIG.MAX_BONUS_CAPS || {
      dmgMult: 0.40, critDmg: 0.40, reactionDmg: 0.60,
      maxHpAdd: 10, moveSpeedMult: 0.35, cdrAdd: 0.10, luckAdd: 0.30
    };
    App.state.maxBonusCount = (App.state.maxBonusCount || 0) + 1;

    if (bonusDef.id === 'max_firepower') {
      const wasCapped = (mb.dmgMult || 0) >= caps.dmgMult - 1e-6;
      mb.dmgMult = Math.min(caps.dmgMult, (mb.dmgMult || 0) + 0.04);
      Combat.recomputeStats(App.state);
      if (wasCapped) {
        const heal = Math.round(App.state.player.maxHp * 0.15);
        App.state.player.hp = Math.min(App.state.player.maxHp, App.state.player.hp + heal);
      }
    } else if (bonusDef.id === 'max_resonance') {
      mb.reactionDmg = Math.min(caps.reactionDmg, (mb.reactionDmg || 0) + 0.06);
      Combat.recomputeStats(App.state);
      Combat.addFever(App.state, 15, true);
    } else if (bonusDef.id === 'max_nanorepair') {
      mb.maxHpAdd = Math.min(caps.maxHpAdd, (mb.maxHpAdd || 0) + 1);
      Combat.recomputeStats(App.state);
      const heal = Math.round(App.state.player.maxHp * 0.25);
      App.state.player.hp = Math.min(App.state.player.maxHp, App.state.player.hp + heal);
    } else if (bonusDef.id === 'max_overdrive') {
      const wasCapped = (mb.moveSpeedMult || 0) >= caps.moveSpeedMult - 1e-6;
      mb.moveSpeedMult = Math.min(caps.moveSpeedMult, (mb.moveSpeedMult || 0) + 0.035);
      Combat.recomputeStats(App.state);
      if (wasCapped) {
        Combat.addFever(App.state, 15, true);
      }
    }

    Sound.play('pickup');
    Combat.addEffect(App.state, {
      type: 'shockwave',
      x: App.state.player.x, y: App.state.player.y,
      r: 14, maxR: 135,
      color: '#ffd166', life: 0.34, maxLife: 0.34
    });
    Combat.addFloatText(
      App.state,
      App.state.player.x,
      App.state.player.y - 26,
      `${bonusDef.icon} ${bonusDef.name}!`,
      '#ffd166',
      14,
      true
    );
  }

  function isModalInputLocked() {
    return (App.modalUnlockAt || 0) > performance.now();
  }

  function syncAutoLevelUpButtons() {
    const canShow = !!(App.state && !App.state.isCoop && isFullBuildMaxed());
    const isOn = !!(App.state && App.state.autoLevelUp);
    if (ui.btnAutoLevelUp) {
      ui.btnAutoLevelUp.classList.toggle('hidden', !canShow);
      ui.btnAutoLevelUp.classList.toggle('active', isOn);
      ui.btnAutoLevelUp.textContent = isOn ? '🤖 자동LV ON' : '🤖 자동LV OFF';
    }
    if (ui.btnPauseAutoLevelUp) {
      ui.btnPauseAutoLevelUp.classList.toggle('hidden', !canShow);
      ui.btnPauseAutoLevelUp.classList.toggle('active', isOn);
      ui.btnPauseAutoLevelUp.setAttribute('aria-pressed', isOn ? 'true' : 'false');
      ui.btnPauseAutoLevelUp.textContent = isOn ? '자동LV ON' : '자동LV';
    }
  }

  function pickAutoMaxBonus() {
    if (!MAX_LEVEL_BONUSES || !MAX_LEVEL_BONUSES.length) return null;
    const mb = App.state.maxBonuses || {};
    const caps = CONFIG.MAX_BONUS_CAPS || {};
    const uncapped = MAX_LEVEL_BONUSES.filter(b => {
      if (b.id === 'max_firepower') return (mb.dmgMult || 0) < (caps.dmgMult ?? 0.40) - 1e-6;
      if (b.id === 'max_resonance') return (mb.reactionDmg || 0) < (caps.reactionDmg ?? 0.60) - 1e-6;
      if (b.id === 'max_nanorepair') return (mb.maxHpAdd || 0) < (caps.maxHpAdd ?? 10) - 1e-6;
      if (b.id === 'max_overdrive') return (mb.moveSpeedMult || 0) < (caps.moveSpeedMult ?? 0.35) - 1e-6;
      return true;
    });
    const list = uncapped.length > 0 ? uncapped : MAX_LEVEL_BONUSES;
    return list[Math.floor(Math.random() * list.length)];
  }

  function processPendingLevelUps() {
    if (App.state && !App.state.isCoop && App.state.pendingEvoQueue && App.state.pendingEvoQueue.length > 0) {
      openNextEvoChoiceModal();
      return;
    }
    if (App.state.pendingLevelUps > 0) {
      if (!App.state.isCoop && App.state.autoLevelUp && isFullBuildMaxed()) {
        while (App.state.pendingLevelUps > 0) {
          App.state.pendingLevelUps--;
          const bonus = pickAutoMaxBonus();
          if (bonus) applyMaxLevelBonus(bonus);
        }
        App.state.mode = 'playing';
        updateHud();
        return;
      }
      if (App.state.isCoop) openCoopLevelUpModal();
      else openLevelUpModal();
    } else {
      App.state.mode = 'playing';
    }
  }

  function renderEvoChoiceModal(weaponId, queueRemaining = 1, isCoopInline = false) {
    if (!ui.evoChoiceOverlay || !ui.evoChoiceContainer) return;
    const wDef = UPGRADE_MAP[weaponId];
    const branches = getBranchesForUpgrade(weaponId);
    const isAwakening = !!(wDef && wDef.slotType === 'element');
    App.currentEvoWeaponId = weaponId;
    App.currentEvoBranches = branches;

    if (ui.evoChoiceTitle) {
      ui.evoChoiceTitle.textContent = wDef
        ? `${wDef.icon} ${wDef.name} ${isAwakening ? '원소 각성 선택' : '진화 루트 선택'}`
        : (isAwakening ? '원소 각성 선택' : '무기 진화 루트 선택');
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
      if (isCoopInline && App.state && App.state.isCoop) {
        if (App.state.isHost && App.state.coopPick) {
          const actCnt = Combat.getActivePlayers(App.state).length;
          const doneCnt = Combat.getActivePlayers(App.state).filter(pl => App.state.coopPick.doneIds[pl.id]).length;
          updateCoopPickStatusBanner(ui.coopEvoStatus, doneCnt, actCnt, Math.ceil(App.state.coopPick.timer), false);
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
    if (!App.state || !App.state.pendingEvoQueue || App.state.pendingEvoQueue.length === 0) {
      processPendingLevelUps();
      return;
    }
    // 이미 진화된 무기는 건너뜀
    while (App.state.pendingEvoQueue.length > 0 && isWeaponEvolvedForState(App.state.pendingEvoQueue[0], App.state)) {
      App.state.pendingEvoQueue.shift();
    }
    if (App.state.pendingEvoQueue.length === 0) {
      processPendingLevelUps();
      return;
    }
    closePauseIfOpen();
    clearActiveInputs();
    App.localModalLocked = false;
    App.modalUnlockAt = performance.now() + 350;
    App.state.mode = 'evo_choice';
    const wid = App.state.pendingEvoQueue[0];
    Sound.play('evolution');
    renderEvoChoiceModal(wid, App.state.pendingEvoQueue.length, false);
  }

  function selectEvoBranch(branchIdx) {
    if (!App.state || !App.currentEvoBranches || !App.currentEvoBranches.length) return;
    if (isModalInputLocked()) return;
    const chosen = App.currentEvoBranches[branchIdx] || App.currentEvoBranches[0];
    if (!chosen) return;

    // 1) 협동 모드 인라인 A/B 2택 처리
    if (App.coopEvoContext && (App.state.mode === 'coop_levelup' || App.state.mode === 'coop_relic')) {
      const ctx = App.coopEvoContext;
      const wid = ctx.queue.shift();
      ctx.picks[wid] = chosen.id;

      if (ctx.queue.length > 0) {
        Sound.play('pickup');
        renderEvoChoiceModal(ctx.queue[0], ctx.queue.length, true);
        return;
      }

      // 모든 협동 진화 2택 완료 -> 호스트에 전송
      App.coopEvoContext = null;
      App.currentEvoWeaponId = null;
      App.currentEvoBranches = [];
      if (ui.evoChoiceOverlay) ui.evoChoiceOverlay.classList.add('hidden');

      if (ctx.kind === 'levelup') {
        if (App.state.isHost) {
          handleHostCoopLevelUpAction(App.state.localPlayerId, 'pick', ctx.cardIdx, chosen.id);
        } else if (Net) {
          App.state.upgrades[wid] = getWeaponEvoReqLv(wid, App.state);
          App.state.evolutions[chosen.id] = true;
          saveData.discoveredEvos[chosen.id] = true;
          persistSave();
          Net.sendEvent({ t: 'lu_act', id: App.state.localPlayerId, act: 'pick', idx: ctx.cardIdx, evoId: chosen.id });
          disableLocalModalWaiting(ui.cardContainer);
        }
      }
      return;
    }

    // 2) 솔로 모드 A/B 2택 확정
    if (App.state.mode !== 'evo_choice') return;
    const wid = App.state.pendingEvoQueue && App.state.pendingEvoQueue.shift();
    if (wid) {
      const reqLv = getWeaponEvoReqLv(wid, App.state);
      App.state.upgrades[wid] = Math.max(App.state.upgrades[wid] || 0, reqLv);
    }
    App.state.evolutions[chosen.id] = true;
    saveData.discoveredEvos[chosen.id] = true;
    persistSave();

    App.currentEvoWeaponId = null;
    App.currentEvoBranches = [];
    if (ui.evoChoiceOverlay) ui.evoChoiceOverlay.classList.add('hidden');

    Sound.play('evolution');
    Combat.recomputeStats(App.state);
    triggerEvoCutin(chosen, true);
    updateHud();
  }

  function buildCardChoices() {
    const choices = [];
    const baseSlots = 4;
    const { weapons, passives, elements } = getSlotCounts();
    const wFull = weapons >= App.state.stats.weaponSlots;
    const pFull = passives >= App.state.stats.passiveSlots;
    const eFull = elements >= (App.state.stats.elementSlots || CONFIG.ELEMENT_SLOTS_BASE || 2);

    const banished = App.state.banishedIds || {};
    const pool = UPGRADES.filter(u => {
      if (banished[u.id]) return false;
      if (!isUpgradeAvailableInPool(u, App.state)) return false;
      if (isUpgradeMaxedForState(u, App.state)) return false;
      const curLv = App.state.upgrades[u.id] || 0;
      if (curLv === 0) {
        if (u.slotType === 'weapon' && wFull) return false;
        if (u.slotType === 'element' && eFull) return false;
        if (u.slotType === 'passive' && pFull) return false;
      }
      return true;
    });

    // v7.17 가중 랜덤 추첨: 파일럿 시작 무기 초반 보정 + 천장(pity) + 만렙 슬롯 보너스 혼합
    const curCharId = (App.state.player && App.state.player.charId) || App.state.charId;
    const startWpnIds = new Set(Object.keys((CHAR_MAP[curCharId] && CHAR_MAP[curCharId].startUpgrades) || {}));
    const weighted = pool.map(u => {
      let w = 1.0;
      const curLv = App.state.upgrades[u.id] || 0;
      if (u.owner && u.owner === curCharId) w *= 2.0;
      if (startWpnIds.has(u.id) && !isWeaponEvolvedForState(u.id, App.state)) {
        if (App.state.level <= 12) w *= 3.2;
        else if (App.state.level <= 18) w *= 2.0;
      }
      if (u.slotType === 'weapon' || u.slotType === 'element') {
        const branches = getBranchesForUpgrade(u.id);
        if (branches.length > 0 && !isWeaponEvolvedForState(u.id, App.state) && curLv + 1 >= getWeaponEvoReqLv(u.id, App.state)) {
          w *= 1.75;
        }
      }
      if (curLv > 0) w *= 1.25;
      return { u, w };
    });

    const remain = weighted.slice();
    const curP = App.state.player;
    const startPityIdx = (App.state.level >= 4 && curP && (curP._startWpnMissCount || 0) >= 2)
      ? remain.findIndex(item => startWpnIds.has(item.u.id) && !isWeaponEvolvedForState(item.u.id, App.state))
      : -1;
    if (startPityIdx >= 0) {
      choices.push({ kind: 'upgrade', data: remain[startPityIdx].u });
      remain.splice(startPityIdx, 1);
    }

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

    const hasUnevolvedStartInPool = pool.some(u => startWpnIds.has(u.id) && !isWeaponEvolvedForState(u.id, App.state));
    if (curP) {
      if (hasUnevolvedStartInPool) {
        const pickedStart = choices.some(c => c.kind === 'upgrade' && startWpnIds.has(c.data.id));
        curP._startWpnMissCount = pickedStart ? 0 : (curP._startWpnMissCount || 0) + 1;
      } else {
        curP._startWpnMissCount = 0;
      }
    }

    // 슬롯 포화 시 남은 칸 또는 35% 확률로 만렙 보너스 혼합 (빌드 완성 후 선택지 단조로움 완화)
    if (wFull && pFull && eFull && MAX_LEVEL_BONUSES && MAX_LEVEL_BONUSES.length > 0) {
      const bonusPool = [...MAX_LEVEL_BONUSES];
      for (let i = bonusPool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bonusPool[i], bonusPool[j]] = [bonusPool[j], bonusPool[i]];
      }
      if (choices.length < baseSlots) {
        let bi = 0;
        while (choices.length < baseSlots && bi < bonusPool.length) {
          choices.push({ kind: 'max_bonus', data: bonusPool[bi++] });
        }
      } else if (choices.length === baseSlots && Math.random() < 0.35) {
        const hasEvoChoice = choices.some(c => {
          if (c.kind !== 'upgrade' || c.data.slotType !== 'weapon') return false;
          const br = getWeaponEvoBranches(c.data.id);
          return br.length > 0 && !isWeaponEvolvedForState(c.data.id, App.state) && ((App.state.upgrades[c.data.id] || 0) + 1 >= getWeaponEvoReqLv(c.data.id, App.state));
        });
        if (!hasEvoChoice) {
          choices[baseSlots - 1] = { kind: 'max_bonus', data: bonusPool[0] };
        }
      }
    }

    const availCurses = CURSES.filter(c => !App.state.curses[c.id] && !banished[c.id]);
    if (App.state.level >= 2 && availCurses.length > 0 && Math.random() < CONFIG.CURSE_APPEAR_CHANCE) {
      const pick = availCurses[Math.floor(Math.random() * availCurses.length)];
      choices.push({ kind: 'curse', data: pick });
    }

    return choices;
  }

  function renderTagPillsHtml(tags, ownerCharId = null, canPierce = false, innateInfinitePierce = false) {
    const pills = [];
    if (tags && tags.length) {
      for (const t of tags) {
        const tm = TAG_META[t];
        if (tm) pills.push(`<span class="tag-pill ${tm.css}">${tm.label}</span>`);
      }
    }
    if (canPierce) {
      pills.push('<span class="tag-pill tag-pierce">🏹 관통 가능</span>');
    } else if (innateInfinitePierce) {
      pills.push('<span class="tag-pill tag-pierce">∞ 기본 무한관통</span>');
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

  function renderLevelUpEquippedBar() {
    if (!ui.levelupEquippedBar || !App.state) return;
    const st = App.state;
    const s = st.stats;
    const wList = [], pList = [], eList = [];
    for (const [id, lv] of Object.entries(st.upgrades || {})) {
      if (lv <= 0) continue;
      const u = UPGRADE_MAP[id];
      if (!u) continue;
      const cat = CATEGORY_META[u.category];
      const ownerCh = u.owner && CHAR_MAP[u.owner] ? CHAR_MAP[u.owner] : null;
      const exclBadge = ownerCh ? ` · ★ ${ownerCh.shortName || ownerCh.name} 전용` : '';
      const evo = u.slotType === 'weapon'
        ? getActiveWeaponEvo(st.evolutions, id)
        : (u.slotType === 'element' && window.GAME_DATA.getActiveAwakening ? window.GAME_DATA.getActiveAwakening(st.evolutions, id) : null);
      const detailItem = evo ? {
        key: `lu_${id}`,
        icon: evo.icon,
        title: `${evo.name} (${u.slotType === 'element' ? '각성 완료' : '진화 완료'})`,
        tag: u.slotType === 'element' ? `✦ 원소 각성 (${evo.branch || 'A'})` : `★ 무기 진화 (${evo.branch || 'A'})`,
        tags: (u.slotType === 'weapon' && u.tags) ? u.tags : [],
        canPierce: !!(u.slotType === 'weapon' && u.canPierce),
        innateInfinitePierce: !!(u.slotType === 'weapon' && u.innateInfinitePierce),
        desc: evo.desc,
        hint: `기반: ${u.icon} ${u.name}`
      } : {
        key: `lu_${id}`,
        icon: u.icon,
        title: `${u.name} (Lv.${lv}/${u.maxLv})`,
        tag: `${cat ? cat.label : '모듈'}${exclBadge}`,
        tags: (u.slotType === 'weapon' && u.tags) ? u.tags : [],
        canPierce: !!(u.slotType === 'weapon' && u.canPierce),
        innateInfinitePierce: !!(u.slotType === 'weapon' && u.innateInfinitePierce),
        desc: u.desc,
        hint: getEvolutionHint(u.id, saveData.discoveredEvos, st.upgrades, s.evoPassiveDiscount || 0, st.evolutions)
      };
      const chip = {
        key: detailItem.key,
        icon: evo ? evo.icon : u.icon,
        lv: evo ? (u.slotType === 'element' ? '✦' : '★') : lv,
        isEvo: !!evo,
        name: evo ? evo.name : u.name,
        detail: detailItem
      };
      if (u.slotType === 'weapon') wList.push(chip);
      else if (u.slotType === 'element') eList.push(chip);
      else pList.push(chip);
    }

    const detailEl = ui.levelupEquippedDetail;
    if (detailEl && App.renderModuleDetail) App.renderModuleDetail(detailEl, null);
    let selectedKey = null;

    ui.levelupEquippedBar.innerHTML = '';
    const buildGroupEl = (list, max, cls) => {
      const grp = document.createElement('div');
      grp.className = `lu-eq-group ${cls}`;
      for (let i = 0; i < max; i++) {
        const it = list[i];
        if (it) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `lu-eq-slot filled${it.isEvo ? ' evo' : ''}`;
          btn.title = `${it.name} (탭하여 상세 보기)`;
          btn.setAttribute('aria-pressed', 'false');
          btn.innerHTML = `${it.icon}<em>${it.lv}</em>`;
          btn.addEventListener('click', () => {
            ui.levelupEquippedBar.querySelectorAll('.lu-eq-slot.filled').forEach(el => {
              el.classList.remove('selected');
              el.setAttribute('aria-pressed', 'false');
            });
            if (selectedKey === it.key) {
              selectedKey = null;
              if (detailEl && App.renderModuleDetail) App.renderModuleDetail(detailEl, null);
            } else {
              selectedKey = it.key;
              btn.classList.add('selected');
              btn.setAttribute('aria-pressed', 'true');
              if (detailEl && App.renderModuleDetail) App.renderModuleDetail(detailEl, it.detail);
              if (App.playUiSfx) App.playUiSfx('pickup');
            }
          });
          grp.appendChild(btn);
        } else {
          const empty = document.createElement('span');
          empty.className = 'lu-eq-slot empty';
          empty.textContent = '·';
          grp.appendChild(empty);
        }
      }
      return grp;
    };

    const eSlots = s.elementSlots || CONFIG.ELEMENT_SLOTS_BASE || 2;
    ui.levelupEquippedBar.appendChild(buildGroupEl(wList, s.weaponSlots || 6, 'grp-w'));
    ui.levelupEquippedBar.appendChild(buildGroupEl(pList, s.passiveSlots || 5, 'grp-p'));
    ui.levelupEquippedBar.appendChild(buildGroupEl(eList, eSlots, 'grp-e'));
  }

  function renderElementSynergyHtml(coreId, upgradesObj) {
    const coreToStatus = { st_burn: 'burn', st_slow: 'slow', st_shock: 'shock', st_poison: 'poison' };
    const mySt = coreToStatus[coreId];
    if (!mySt || !REACTIONS) return '';
    const ownedStatuses = [];
    for (const [cid, stKey] of Object.entries(coreToStatus)) {
      if (cid !== coreId && (upgradesObj[cid] || 0) > 0) ownedStatuses.push(stKey);
    }
    if (!ownedStatuses.length) return '';
    const badges = [];
    for (const r of REACTIONS) {
      if (r.pair && r.pair.includes(mySt) && ownedStatuses.some(os => r.pair.includes(os))) {
        badges.push(`<span class="tag-set-prog triggers-tier">⚗️ ${r.name} 시너지</span>`);
      }
    }
    return badges.length ? `<div class="tag-set-prog-row">${badges.join('')}</div>` : '';
  }

  function renderLevelUpCards() {
    const { weapons, passives, elements } = getSlotCounts();
    const eSlots = App.state.stats.elementSlots || CONFIG.ELEMENT_SLOTS_BASE || 2;
    ui.levelupSlotInfo.innerHTML = `<span class="slot-weapon">⚔️ 무기 ${weapons}/${App.state.stats.weaponSlots}</span><span class="slot-sep">·</span><span class="slot-passive">🧩 패시브 ${passives}/${App.state.stats.passiveSlots}</span><span class="slot-sep">·</span><span class="slot-element">⚗️ 원소 ${elements}/${eSlots}</span>`;
    renderLevelUpEquippedBar();
    ui.rerollCountText.textContent = App.state.rerolls;
    ui.btnReroll.disabled = App.localModalLocked || App.state.rerolls <= 0;

    const hasBanishable = App.currentCards.some(c => c.kind === 'upgrade' || c.kind === 'curse');
    if (App.state.banishMode && (App.state.banishes <= 0 || !hasBanishable)) {
      App.state.banishMode = false;
    }
    if (ui.banishCountText) ui.banishCountText.textContent = App.state.banishes;
    if (ui.btnBanish) {
      ui.btnBanish.disabled = App.localModalLocked || App.state.banishes <= 0 || !hasBanishable;
      ui.btnBanish.classList.toggle('active', !!App.state.banishMode);
    }
    const levelupFooter = ui.levelupOverlay && ui.levelupOverlay.querySelector('.levelup-footer');
    if (levelupFooter) levelupFooter.classList.remove('hidden');
    syncAutoLevelUpButtons();

    ui.cardContainer.classList.toggle('banish-mode', !!App.state.banishMode);
    ui.cardContainer.classList.toggle('compact-grid', App.currentCards.length >= 5);
    const levelupModal = ui.levelupOverlay && ui.levelupOverlay.querySelector('.levelup-modal');
    if (levelupModal) levelupModal.classList.toggle('is-banish', !!App.state.banishMode);

    const hasEvoReadyCard = App.currentCards.some(c => {
      if (c.kind !== 'upgrade' || !c.data || (c.data.slotType !== 'weapon' && c.data.slotType !== 'element')) return false;
      const branches = getBranchesForUpgrade(c.data.id);
      if (!branches.length || isWeaponEvolvedForState(c.data.id, App.state)) return false;
      return ((App.state.upgrades[c.data.id] || 0) + 1) >= getWeaponEvoReqLv(c.data.id, App.state);
    });

    if (App.state.banishMode) {
      ui.levelupSub.textContent = '🚫 제외할 카드를 탭하세요! (이번 런에서 다시 등장하지 않습니다)';
    } else if (hasEvoReadyCard) {
      ui.levelupSub.textContent = '⚡ 진화 가능 무기가 있습니다! 선택 시 A/B 고유 2택 진화 창이 열립니다!';
    } else if (App.currentCards.some(c => c.kind === 'max_bonus')) {
      ui.levelupSub.textContent = '★ 만렙 달성! 영구 강화 보너스를 선택하세요';
    } else {
      ui.levelupSub.textContent = '장착할 모듈을 탭하세요';
    }

    ui.cardContainer.innerHTML = '';
    App.currentCards.forEach((item, idx) => {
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
        const mb = App.state.maxBonuses || {};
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
        const cur = App.state.upgrades[item.data.id] || 0;
        const isWeapon = item.data.slotType === 'weapon';
        const isElement = item.data.slotType === 'element';
        const branches = (isWeapon || isElement) ? getBranchesForUpgrade(item.data.id) : [];
        const reqLv = (isWeapon || isElement) ? getWeaponEvoReqLv(item.data.id, App.state) : item.data.maxLv;
        isEvoReady = !!((isWeapon || isElement) && branches.length > 0 && !isWeaponEvolvedForState(item.data.id, App.state) && (cur + 1 >= reqLv));
        if (isEvoReady) {
          meta = CATEGORY_META.evolution;
          extraCardCss = ' card-evo-ready';
          lvlText = isElement ? '⚡ 원소 각성' : '⚡ 진화 가능';
          pipsHtml = renderLevelPipsHtml(cur, reqLv);
          const names = branches.map(e => ((isElement || saveData.discoveredEvos[e.id]) ? `${e.icon} ${e.name}` : '???')).join(' vs ');
          hintText = isElement ? `✦ 선택 시 A/B 원소 각성 (${names})` : `⚡ 선택 시 A/B 2택 진화 (${names})`;
        } else {
          lvlText = cur === 0 ? 'NEW' : `Lv.${cur} → ${cur + 1}`;
          pipsHtml = renderLevelPipsHtml(cur, (isWeapon || isElement) ? reqLv : item.data.maxLv);
        }
        const baseTags = isWeapon ? (item.data.tags || []).slice(0, 3) : [];
        tagsHtml = renderTagPillsHtml(baseTags, item.data.owner || null, !!(isWeapon && item.data.canPierce), !!(isWeapon && item.data.innateInfinitePierce));
        if (isWeapon) {
          const progHtml = renderTagSetProgressHtml(item.data.id, App.state.upgrades);
          if (progHtml) tagsHtml += progHtml;
        } else if (isElement) {
          const synHtml = renderElementSynergyHtml(item.data.id, App.state.upgrades);
          if (synHtml) tagsHtml += synHtml;
        }
      }

      btn.className = `upgrade-card ${meta.css}${extraCardCss}${isBanishable ? ' banishable' : ''}`;
      btn.innerHTML = `
        <div class="card-top">
          <span class="card-type">${meta.label}</span>
          <span class="card-top-right">
            <span class="card-lvl">${App.state.banishMode && isBanishable ? '🚫 클릭 시 제외' : lvlText}</span>
            ${App.state.banishMode && isBanishable ? '' : pipsHtml}
            <span class="kbd-hint card-kbd">${idx + 1}</span>
          </span>
        </div>
        <div class="card-head-inline">
          <span class="card-icon">${cardIcon}</span>
          <span class="card-title">${cardTitle}</span>
        </div>
        ${tagsHtml}
        <div class="card-desc">${formatCardDescHtml(cardDesc)}</div>
        ${hintText ? `<div class="card-hint${isEvoReady ? ' evo-ready' : ''}">${hintText}</div>` : ''}
      `;
      btn.addEventListener('click', () => (App.state.banishMode ? banishCard(idx) : selectCard(idx)));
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
    App.localModalLocked = false;
    App.modalUnlockAt = performance.now() + 350;
    App.state.mode = 'levelup';
    App.state.banishMode = false;
    const beforePending = Math.max(1, App.state.pendingLevelUps || 1);
    if (!App.state._levelUpQueueTotal || beforePending > App.state._levelUpQueueTotal) {
      App.state._levelUpQueueTotal = beforePending;
    }
    App.state.pendingLevelUps = Math.max(0, App.state.pendingLevelUps - 1);
    const queueTotal = App.state._levelUpQueueTotal || 1;
    const queueStep = Math.min(queueTotal, queueTotal - App.state.pendingLevelUps);
    if (App.state.pendingLevelUps <= 0) App.state._levelUpQueueTotal = 0;
    App.currentCards = buildCardChoices();

    Sound.play('levelup');
    ui.levelupTitle.textContent = queueTotal > 1
      ? `LEVEL UP! LV.${App.state.level} (대기 ${queueStep}/${queueTotal})`
      : `LEVEL UP! (LV.${App.state.level})`;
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
    for (const pl of Combat.getActivePlayers(App.state)) {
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
    Combat.withPlayerContext(App.state, pl, () => {
      if (item.kind === 'curse') {
        App.state.curses[item.data.id] = true;
        if (isLocalViewer) {
          Sound.play('curse');
          showBanner(`☠ 저주 체결: ${item.data.name}`, 'boss');
        }
        Combat.recomputeStats(App.state, pl);
      } else if (item.kind === 'max_bonus') {
        applyMaxLevelBonus(item.data);
      } else {
        const id = item.data.id;
        App.state.upgrades[id] = (App.state.upgrades[id] || 0) + 1;
        const branches = (item.data.slotType === 'weapon' || item.data.slotType === 'element') ? getBranchesForUpgrade(id) : [];
        const reqLv = branches.length > 0 ? getWeaponEvoReqLv(id, App.state) : 99;
        if (branches.length > 0 && !isWeaponEvolvedForState(id, App.state) && App.state.upgrades[id] >= reqLv) {
          const evoDef = (chosenEvoId && branches.find(b => b.id === chosenEvoId)) || branches[0];
          App.state.evolutions[evoDef.id] = true;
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
        Combat.recomputeStats(App.state, pl);
      }
    });
    return evolvedDef;
  }

  function applyRelicChoiceForPlayer(pl, r, isLocalViewer, evoPicks = null) {
    if (!pl || !r) return [];
    const evolvedList = [];
    Combat.withPlayerContext(App.state, pl, () => {
      if (r.id === 'relic_golden_supply') {
        App.state.goldenSupplyCount = (App.state.goldenSupplyCount || 0) + 1;
        Combat.recomputeStats(App.state, pl);
        pl.hp = pl.maxHp;
        if (pl.activeSkills) {
          for (const sk of pl.activeSkills) sk.cd = 0;
        }
        if (isLocalViewer) {
          Sound.play('evolution');
          showBanner('👑 황금 보급! 공격력 +8% · 체력 100% 회복 · 스킬 쿨 초기화!', 'evo');
        }
      } else {
        App.state.relics[r.id] = (App.state.relics[r.id] || 0) + 1;
        if (r.id === 'relic_reroll') {
          App.state.rerolls += 4;
          App.state.banishes += 2;
        }
        if (r.id === 'relic_aegis_core') {
          pl.revives = (pl.revives || 0) + 1;
          if (pl.id === App.state.localPlayerId) App.state.revives = (App.state.revives || 0) + 1;
        }
        Combat.recomputeStats(App.state, pl);
        if (isLocalViewer) {
          Sound.play('pickup');
          showBanner(`👑 유물 획득: ${r.icon} ${r.name}!`, 'evo');
        }
      }
    });
    return evolvedList;
  }

  function openCoopLevelUpModal() {
    if (!App.state || !App.state.isHost) return;
    closePauseIfOpen();
    clearActiveInputs();
    resetAllPlayerInputsOnHost();
    App.localModalLocked = false;
    App.state.mode = 'coop_levelup';
    App.state.pendingLevelUps = Math.max(0, App.state.pendingLevelUps - 1);
    const active = Combat.getActivePlayers(App.state);
    const cardsByPlayer = {};
    const wireByPlayer = {};

    for (const pl of active) {
      Combat.withPlayerContext(App.state, pl, () => {
        App.state.banishMode = false;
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

    App.state.coopPick = {
      kind: 'levelup',
      timer: CONFIG.COOP_MODAL_TIMEOUT,
      lastSecSent: Math.ceil(CONFIG.COOP_MODAL_TIMEOUT),
      doneIds: {},
      cardsByPlayer
    };

    handleHostNetEvent({
      t: 'lu_open',
      lv: App.state.level,
      byP: wireByPlayer,
      total: active.length,
      sec: Math.ceil(CONFIG.COOP_MODAL_TIMEOUT)
    });

    const localP = getLocalPlayer(App.state);
    Combat.bindPlayerContext(App.state, localP);
    App.currentCards = cardsByPlayer[localP.id] || [];
    Sound.play('levelup');
    ui.levelupTitle.textContent = `LEVEL UP! (LV.${App.state.level})`;
    updateCoopPickStatusBanner(ui.coopLevelupStatus, 0, active.length, Math.ceil(CONFIG.COOP_MODAL_TIMEOUT), false);
    renderLevelUpCards();
    ui.levelupOverlay.classList.remove('hidden');
  }

  function openCoopRelicModal() {
    if (!App.state || !App.state.isHost) return;
    closePauseIfOpen();
    clearActiveInputs();
    resetAllPlayerInputsOnHost();
    App.localModalLocked = false;
    App.state.mode = 'coop_relic';
    const diff = DIFFICULTIES[App.state.diffId] || DIFFICULTIES.normal;
    const active = Combat.getActivePlayers(App.state);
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

    App.state.coopPick = {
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

    const localP = getLocalPlayer(App.state);
    Combat.bindPlayerContext(App.state, localP);
    App.currentRelics = relicsByPlayer[localP.id] || [];
    Sound.play('evolution');
    updateCoopPickStatusBanner(ui.coopRelicStatus, 0, active.length, Math.ceil(CONFIG.COOP_MODAL_TIMEOUT), false);
    renderRelicCards();
    ui.relicOverlay.classList.remove('hidden');
  }

  function checkAndFinishCoopPick() {
    if (!App.state || !App.state.isHost || !App.state.coopPick) return;
    const active = Combat.getActivePlayers(App.state);
    const cp = App.state.coopPick;
    const doneCount = active.filter(p => cp.doneIds[p.id]).length;
    const sec = Math.ceil(cp.timer);

    if (cp.kind === 'levelup') {
      handleHostNetEvent({ t: 'lu_stat', done: doneCount, total: active.length, sec });
      updateCoopPickStatusBanner(ui.coopLevelupStatus, doneCount, active.length, sec, !!cp.doneIds[App.state.localPlayerId]);
    } else {
      handleHostNetEvent({ t: 'rel_stat', done: doneCount, total: active.length, sec });
      updateCoopPickStatusBanner(ui.coopRelicStatus, doneCount, active.length, sec, !!cp.doneIds[App.state.localPlayerId]);
    }
    if (App.coopEvoContext && ui.coopEvoStatus) {
      updateCoopPickStatusBanner(ui.coopEvoStatus, doneCount, active.length, sec, !!cp.doneIds[App.state.localPlayerId]);
    }

    if (doneCount >= active.length) {
      const finishedKind = cp.kind;
      const syncByP = buildCoopPlayerSyncMap();
      App.state.coopPick = null;
      App.currentCards = [];
      App.currentRelics = [];
      App.localModalLocked = false;
      ui.levelupOverlay.classList.add('hidden');
      ui.relicOverlay.classList.add('hidden');
      if (ui.evoChoiceOverlay) ui.evoChoiceOverlay.classList.add('hidden');
      App.coopEvoContext = null;
      App.currentEvoWeaponId = null;
      App.currentEvoBranches = [];
      handleHostNetEvent({ t: finishedKind === 'levelup' ? 'lu_done' : 'rel_done', byP: syncByP });
      Combat.bindPlayerContext(App.state, getLocalPlayer(App.state));

      if (App.state.pendingLevelUps > 0) processPendingLevelUps();
      else App.state.mode = 'playing';
      updateHud();
    }
  }

  function handleHostCoopLevelUpAction(playerId, act, idx, chosenEvoId = null) {
    if (!App.state || !App.state.isHost || App.state.mode !== 'coop_levelup' || !App.state.coopPick) return;
    const cp = App.state.coopPick;
    if (cp.doneIds[playerId]) return;
    const pl = Combat.getPlayerById(App.state, playerId);
    if (!pl || pl.disconnected) return;
    const isLocal = pl.id === App.state.localPlayerId;

    if (act === 'reroll') {
      if (pl.rerolls <= 0) return;
      Combat.withPlayerContext(App.state, pl, () => {
        App.state.rerolls--;
        App.state.banishMode = false;
        const nextCards = buildCardChoices();
        cp.cardsByPlayer[pl.id] = nextCards;
        if (isLocal) {
          App.currentCards = nextCards;
          Sound.play('shoot');
          renderLevelUpCards();
        } else {
          handleHostNetEvent({ t: 'lu_cards', id: pl.id, c: serializeCards(nextCards), r: App.state.rerolls, b: App.state.banishes });
        }
      });
      return;
    }

    if (act === 'banish') {
      const cards = cp.cardsByPlayer[pl.id] || [];
      const item = cards[idx];
      if (!item || pl.banishes <= 0 || (item.kind !== 'upgrade' && item.kind !== 'curse')) return;
      Combat.withPlayerContext(App.state, pl, () => {
        App.state.banishedIds[item.data.id] = true;
        App.state.banishes--;
        App.state.banishMode = false;
        const nextCards = buildCardChoices();
        cp.cardsByPlayer[pl.id] = nextCards;
        if (isLocal) {
          App.currentCards = nextCards;
          Sound.play('curse');
          showBanner(`🚫 제외됨: ${item.data.icon} ${item.data.name} (이번 런 미등장)`, '');
          renderLevelUpCards();
        } else {
          handleHostNetEvent({ t: 'lu_cards', id: pl.id, c: serializeCards(nextCards), r: App.state.rerolls, b: App.state.banishes });
        }
      });
      return;
    }

    if (act === 'pass') {
      const heal = Math.round(pl.maxHp * 0.10);
      pl.hp = Math.min(pl.maxHp, pl.hp + heal);
      if (isLocal) Sound.play('pickup');
      Combat.addFloatText(App.state, pl.x, pl.y - 20, `PASS +${heal}`, '#4ade80', 14);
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
    if (!App.state || !App.state.isHost || App.state.mode !== 'coop_relic' || !App.state.coopPick) return;
    const cp = App.state.coopPick;
    if (cp.doneIds[playerId]) return;
    const pl = Combat.getPlayerById(App.state, playerId);
    if (!pl || pl.disconnected) return;
    const list = cp.relicsByPlayer[pl.id] || [];
    const r = list[idx] || list[0];
    if (r) {
      const evolvedList = applyRelicChoiceForPlayer(pl, r, pl.id === App.state.localPlayerId, evoPicks);
      if (pl.id !== App.state.localPlayerId && evolvedList && evolvedList.length > 0) {
        handleHostNetEvent({
          t: 'evo_cutin',
          id: pl.id,
          evoId: evolvedList[evolvedList.length - 1].id
        });
      }
    }
    cp.doneIds[pl.id] = true;
    if (pl.id === App.state.localPlayerId) disableLocalModalWaiting(ui.relicContainer);
    checkAndFinishCoopPick();
  }

  function disableLocalModalWaiting(container) {
    App.localModalLocked = true;
    if (!container) return;
    container.querySelectorAll('button').forEach(b => { b.disabled = true; b.style.opacity = '0.45'; });
    if (ui.btnReroll) ui.btnReroll.disabled = true;
    if (ui.btnBanish) ui.btnBanish.disabled = true;
    if (ui.btnPass) ui.btnPass.disabled = true;
  }

  function updateCoopPickTimer(dt) {
    if (!App.state || !App.state.isHost || !App.state.coopPick) return;
    const cp = App.state.coopPick;
    cp.timer -= dt;
    const sec = Math.max(0, Math.ceil(cp.timer));
    const active = Combat.getActivePlayers(App.state);
    const doneCount = active.filter(p => cp.doneIds[p.id]).length;

    if (sec !== cp.lastSecSent) {
      cp.lastSecSent = sec;
      if (cp.kind === 'levelup') {
        handleHostNetEvent({ t: 'lu_stat', done: doneCount, total: active.length, sec });
        updateCoopPickStatusBanner(ui.coopLevelupStatus, doneCount, active.length, sec, !!cp.doneIds[App.state.localPlayerId]);
      } else {
        handleHostNetEvent({ t: 'rel_stat', done: doneCount, total: active.length, sec });
        updateCoopPickStatusBanner(ui.coopRelicStatus, doneCount, active.length, sec, !!cp.doneIds[App.state.localPlayerId]);
      }
      if (App.coopEvoContext && ui.coopEvoStatus) {
        updateCoopPickStatusBanner(ui.coopEvoStatus, doneCount, active.length, sec, !!cp.doneIds[App.state.localPlayerId]);
      }
    }

    if (cp.timer <= 0) {
      for (const pl of active) {
        if (cp.doneIds[pl.id]) continue;
        if (cp.kind === 'levelup') handleHostCoopLevelUpAction(pl.id, 'pick', 0);
        else handleHostCoopRelicPick(pl.id, 0);
        if (!App.state.coopPick) break;
      }
    }
  }

  function rerollCards() {
    if (!App.state || App.localModalLocked || App.pendingCoopAction) return;
    if (App.state.mode === 'coop_levelup') {
      if (App.state.rerolls <= 0) return;
      if (App.state.isHost) handleHostCoopLevelUpAction(App.state.localPlayerId, 'reroll', 0);
      else if (Net) {
        App.pendingCoopAction = true;
        if (ui.btnReroll) ui.btnReroll.disabled = true;
        if (ui.btnBanish) ui.btnBanish.disabled = true;
        Net.sendEvent({ t: 'lu_act', id: App.state.localPlayerId, act: 'reroll', idx: 0 });
      }
      return;
    }
    if (App.state.mode !== 'levelup' || App.state.rerolls <= 0) return;
    App.state.rerolls--;
    App.state.banishMode = false;
    Sound.play('shoot');
    App.currentCards = buildCardChoices();
    renderLevelUpCards();
  }

  function toggleBanishMode() {
    if (!App.state || App.localModalLocked || (App.state.mode !== 'levelup' && App.state.mode !== 'coop_levelup')) return;
    if (!App.state.banishMode && App.state.banishes <= 0) return;
    App.state.banishMode = !App.state.banishMode;
    Sound.play('pickup');
    renderLevelUpCards();
  }

  function banishCard(index) {
    if (!App.state || App.localModalLocked || App.pendingCoopAction || isModalInputLocked() || !App.state.banishMode || App.state.banishes <= 0) return;
    const item = App.currentCards[index];
    if (!item || (item.kind !== 'upgrade' && item.kind !== 'curse')) return;
    if (App.state.mode === 'coop_levelup') {
      App.state.banishMode = false;
      if (App.state.isHost) handleHostCoopLevelUpAction(App.state.localPlayerId, 'banish', index);
      else if (Net) {
        App.pendingCoopAction = true;
        if (ui.btnReroll) ui.btnReroll.disabled = true;
        if (ui.btnBanish) ui.btnBanish.disabled = true;
        Net.sendEvent({ t: 'lu_act', id: App.state.localPlayerId, act: 'banish', idx: index });
      }
      return;
    }
    if (App.state.mode !== 'levelup') return;

    App.state.banishedIds[item.data.id] = true;
    App.state.banishes--;
    App.state.banishMode = false;
    Sound.play('curse');
    showBanner(`🚫 제외됨: ${item.data.icon} ${item.data.name} (이번 런 미등장)`, '');

    App.currentCards = buildCardChoices();
    renderLevelUpCards();
  }

  function passLevelUp() {
    if (!App.state || App.localModalLocked || isModalInputLocked()) return;
    if (App.state.mode === 'coop_levelup') {
      if (App.state.isHost) handleHostCoopLevelUpAction(App.state.localPlayerId, 'pass', 0);
      else if (Net) {
        Net.sendEvent({ t: 'lu_act', id: App.state.localPlayerId, act: 'pass', idx: 0 });
        disableLocalModalWaiting(ui.cardContainer);
      }
      return;
    }
    if (App.state.mode !== 'levelup') return;
    const heal = Math.round(App.state.player.maxHp * 0.10);
    App.state.player.hp = Math.min(App.state.player.maxHp, App.state.player.hp + heal);
    Sound.play('pickup');
    Combat.addFloatText(App.state, App.state.player.x, App.state.player.y - 20, `PASS +${heal}`, '#4ade80', 14);

    ui.levelupOverlay.classList.add('hidden');
    App.currentCards = [];
    if (App.state.pendingLevelUps > 0) processPendingLevelUps();
    else App.state.mode = 'playing';
    updateHud();
  }

  function selectCard(index) {
    if (!App.state || App.localModalLocked || isModalInputLocked()) return;
    if (App.state.mode === 'coop_levelup') {
      const picked = App.currentCards[index];
      if (!picked) return;
      if (picked.kind === 'upgrade' && (picked.data.slotType === 'weapon' || picked.data.slotType === 'element')) {
        const wid = picked.data.id;
        const branches = getBranchesForUpgrade(wid);
        const curLv = App.state.upgrades[wid] || 0;
        const reqLv = getWeaponEvoReqLv(wid, App.state);
        if (branches.length > 0 && !isWeaponEvolvedForState(wid, App.state) && curLv + 1 >= reqLv) {
          App.coopEvoContext = { kind: 'levelup', cardIdx: index, queue: [wid], picks: {} };
          Sound.play('evolution');
          renderEvoChoiceModal(wid, 1, true);
          return;
        }
      }
      if (App.state.isHost) handleHostCoopLevelUpAction(App.state.localPlayerId, 'pick', index);
      else if (Net) {
        if (picked.kind === 'upgrade') {
          App.state.upgrades[picked.data.id] = (App.state.upgrades[picked.data.id] || 0) + 1;
        } else if (picked.kind === 'curse') {
          App.state.curses[picked.data.id] = true;
        }
        Sound.play('pickup');
        Net.sendEvent({ t: 'lu_act', id: App.state.localPlayerId, act: 'pick', idx: index });
        disableLocalModalWaiting(ui.cardContainer);
      }
      return;
    }
    if (App.state.mode !== 'levelup') return;
    const item = App.currentCards[index];
    if (!item) return;

    if (item.kind === 'curse') {
      App.state.curses[item.data.id] = true;
      Sound.play('curse');
      showBanner(`☠ 저주 체결: ${item.data.name}`, 'boss');
      Combat.recomputeStats(App.state);
    } else if (item.kind === 'max_bonus') {
      applyMaxLevelBonus(item.data);
    } else {
      const id = item.data.id;
      const isEvoCapable = item.data.slotType === 'weapon' || item.data.slotType === 'element';
      const branches = isEvoCapable ? getBranchesForUpgrade(id) : [];
      const curLv = App.state.upgrades[id] || 0;
      const reqLv = branches.length > 0 ? getWeaponEvoReqLv(id, App.state) : 99;
      // v7.0 Lv.5(촉매 시 Lv.4) 강화 대체 규칙: 일반 스탯 상승 대신 A/B 진화 2택 팝업 실행
      if (branches.length > 0 && !isWeaponEvolvedForState(id, App.state) && curLv + 1 >= reqLv) {
        App.state.upgrades[id] = reqLv;
        if (!App.state.pendingEvoQueue) App.state.pendingEvoQueue = [];
        if (!App.state.pendingEvoQueue.includes(id)) App.state.pendingEvoQueue.push(id);
        ui.levelupOverlay.classList.add('hidden');
        App.currentCards = [];
        openNextEvoChoiceModal();
        updateHud();
        return;
      }
      App.state.upgrades[id] = curLv + 1;
      Sound.play('pickup');
      Combat.recomputeStats(App.state);
    }

    ui.levelupOverlay.classList.add('hidden');
    App.currentCards = [];

    processPendingLevelUps();
    updateHud();
  }

  function renderRelicCards() {
    ui.relicContainer.innerHTML = '';
    App.currentRelics.forEach((r, idx) => {
      const isFallback = !!r.isFallback;
      const owned = App.state.relics[r.id] || 0;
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
    App.localModalLocked = false;
    App.modalUnlockAt = performance.now() + 350;
    App.state.mode = 'relic';
    const diff = DIFFICULTIES[App.state.diffId] || DIFFICULTIES.normal;
    const pool = RELICS.filter(r => (App.state.relics[r.id] || 0) < (r.maxStack || 1));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    App.currentRelics = pool.length > 0 ? pool.slice(0, diff.relicChoices) : [GOLDEN_SUPPLY_RELIC];

    Sound.play('evolution');
    if (ui.coopRelicStatus) ui.coopRelicStatus.classList.add('hidden');
    renderRelicCards();
    ui.relicOverlay.classList.remove('hidden');
  }

  function selectRelic(index) {
    if (!App.state || App.localModalLocked || isModalInputLocked()) return;
    if (App.state.mode === 'coop_relic') {
      const picked = App.currentRelics[index];
      if (!picked) return;
      if (App.state.isHost) handleHostCoopRelicPick(App.state.localPlayerId, index);
      else if (Net) {
        if (picked.id !== 'relic_golden_supply') {
          App.state.relics[picked.id] = (App.state.relics[picked.id] || 0) + 1;
        }
        Sound.play('pickup');
        Net.sendEvent({ t: 'rel_pick', id: App.state.localPlayerId, idx: index });
        disableLocalModalWaiting(ui.relicContainer);
      }
      return;
    }
    if (App.state.mode !== 'relic') return;
    const r = App.currentRelics[index];
    if (!r) return;

    if (r.id === 'relic_golden_supply') {
      App.state.goldenSupplyCount = (App.state.goldenSupplyCount || 0) + 1;
      Combat.recomputeStats(App.state);
      App.state.player.hp = App.state.player.maxHp;
      if (App.state.activeSkills) {
        for (const sk of App.state.activeSkills) sk.cd = 0;
      }
      Sound.play('evolution');
      showBanner('👑 황금 보급! 공격력 +8% · 체력 100% 회복 · 스킬 쿨 초기화!', 'evo');
    } else {
      App.state.relics[r.id] = (App.state.relics[r.id] || 0) + 1;
      if (r.id === 'relic_reroll') {
        App.state.rerolls += 4;
        App.state.banishes += 2;
      }
      if (r.id === 'relic_aegis_core') {
        if (App.state.player) {
          App.state.player.revives = (App.state.player.revives || 0) + 1;
          App.state.revives = App.state.player.revives;
        } else {
          App.state.revives = (App.state.revives || 0) + 1;
        }
      }

      Combat.recomputeStats(App.state);

      Sound.play('pickup');
      showBanner(`👑 유물 획득: ${r.icon} ${r.name}!`, 'evo');
    }

    ui.relicOverlay.classList.add('hidden');
    App.currentRelics = [];

    processPendingLevelUps();
    updateHud();
  }


  Object.assign(App, {
    getSlotCounts,
    getWeaponEvoReqLv,
    isWeaponEvolvedForState,
    isUpgradeMaxedForState,
    isUpgradeAvailableInPool,
    isFullBuildMaxed,
    syncAutoLevelUpButtons,
    applyMaxLevelBonus,
    processPendingLevelUps,
    renderEvoChoiceModal,
    openNextEvoChoiceModal,
    selectEvoBranch,
    buildCardChoices,
    renderTagPillsHtml,
    formatCardDescHtml,
    renderLevelPipsHtml,
    renderLevelUpCards,
    renderTagSetProgressHtml,
    openLevelUpModal,
    serializeCards,
    deserializeCards,
    serializeRelics,
    deserializeRelics,
    updateCoopPickStatusBanner,
    buildCoopPlayerSyncMap,
    applyCardChoiceForPlayer,
    applyRelicChoiceForPlayer,
    openCoopLevelUpModal,
    openCoopRelicModal,
    checkAndFinishCoopPick,
    handleHostCoopLevelUpAction,
    handleHostCoopRelicPick,
    disableLocalModalWaiting,
    updateCoopPickTimer,
    rerollCards,
    toggleBanishMode,
    banishCard,
    passLevelUp,
    selectCard,
    renderRelicCards,
    openRelicModal,
    selectRelic
  });
})();