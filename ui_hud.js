/* =========================================================
   NEON CORE SURVIVOR - Lobby, Codex, Build Inspector & HUD (ui_hud.js)
   window.GameApp 확장 모듈 (engine.js 이후 로드)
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
  const App = window.GameApp;
  const { ui, saveData, keys } = App;
  const persistSave = (...a) => App.persistSave(...a);
  const getSelectedSkinId = (...a) => App.getSelectedSkinId(...a);
  const renderSkinThumbHtml = (...a) => App.renderSkinThumbHtml(...a);
  const renderStageVisualHtml = (...a) => App.renderStageVisualHtml(...a);
  const formatTime = (...a) => App.formatTime(...a);
  const calcRunScore = (...a) => App.calcRunScore(...a);
  const getLocalPlayer = (...a) => App.getLocalPlayer(...a);
  const formatOverclockBadge = (...a) => App.formatOverclockBadge(...a);
  const setupSkillBarLabels = (...a) => App.setupSkillBarLabels(...a);
  const getSlotCounts = (...a) => App.getSlotCounts(...a);
  const renderCoopRoom = (...a) => App.renderCoopRoom(...a);

  // =========================================================
  // 로비 · 풀스크린 메인 스테이지 + 하단 고정 3탭(출격/파일럿/스킬) + 도감/도움말
  // =========================================================
  function playUiSfx(name) {
    try {
      Sound.play(name);
    } catch {
      // ignore audio errors during UI interaction
    }
  }

  function getEquippedSkillDef() {
    const rawId = Array.isArray(saveData.equippedSkills) ? saveData.equippedSkills[0] : null;
    const equippedId = SKILL_MAP[rawId] ? rawId : ACTIVE_SKILLS[0].id;
    if (!Array.isArray(saveData.equippedSkills) || saveData.equippedSkills.length !== 1 || saveData.equippedSkills[0] !== equippedId) {
      saveData.equippedSkills = [equippedId];
      persistSave();
    }
    return SKILL_MAP[equippedId] || ACTIVE_SKILLS[0];
  }

  function extractShortWeaponName(label) {
    if (!label) return '';
    return String(label).split('(')[0].replace(/\s*Lv\.\d+/i, '').trim();
  }

  function syncLobbyStepper() {
    if (!ui.lobbyBottomNav) return;
    const isCoop = App.lobbyStep === 'coop';
    ui.lobbyBottomNav.classList.toggle('hidden', isCoop);
    ui.lobbyBottomNav.querySelectorAll('.bottom-nav-btn[data-tab]').forEach(btn => {
      const active = !isCoop && btn.dataset.tab === App.lobbyStep;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  function setLobbyStep(step) {
    const valid = step === 'pilot' || step === 'skill' || step === 'coop' ? step : 'home';
    App.lobbyStep = valid;
    if (ui.lobbyTabHome) ui.lobbyTabHome.classList.toggle('hidden', valid !== 'home');
    if (ui.lobbyTabPilot) ui.lobbyTabPilot.classList.toggle('hidden', valid !== 'pilot');
    if (ui.lobbyTabSkill) ui.lobbyTabSkill.classList.toggle('hidden', valid !== 'skill');
    if (ui.lobbyStepCoop) ui.lobbyStepCoop.classList.toggle('hidden', valid !== 'coop');
    syncLobbyStepper();

    if (valid === 'home') {
      renderLobbyStage();
    } else if (valid === 'pilot') {
      renderPilotTab();
    } else if (valid === 'skill') {
      renderSkillLoadout();
    } else if (valid === 'coop') {
      renderCoopRoom();
    }

    if (ui.startOverlay) {
      ui.startOverlay.querySelectorAll('.lobby-view-sub, .coop-scroll-body').forEach(el => {
        el.scrollTop = 0;
      });
    }
  }

  function renderLobbyStage() {
    if (!CHAR_MAP[saveData.selectedChar]) saveData.selectedChar = 'runner';
    const c = CHAR_MAP[saveData.selectedChar] || CHAR_MAP.runner;
    const skinId = getSelectedSkinId();
    const skDef = (SKIN_MAP && SKIN_MAP[skinId]) || { id: 'default', name: '기본 메카', icon: '💠', accent: c.color };
    const eqSkill = getEquippedSkillDef();
    const clr = saveData.clearedChars[c.id] || {};
    const accent = (skDef.id !== 'default' && skDef.accent) ? skDef.accent : (c.color || '#00f0ff');

    if (ui.lobbyStagePad) {
      ui.lobbyStagePad.style.setProperty('--stage-accent', accent);
    }
    if (ui.lobbyStageSprite) {
      ui.lobbyStageSprite.innerHTML = renderStageVisualHtml(c, skDef.id, 'stage');
    }
    if (ui.lobbyStageName) {
      let badgeHtml = '';
      if (clr.hard) badgeHtml = '<span class="char-badge hard">👑 HARD</span>';
      else if (clr.normal) badgeHtml = '<span class="char-badge">★ CLEAR</span>';
      ui.lobbyStageName.innerHTML = `
        <span class="stage-name-bracket">[</span>
        <span class="stage-pilot-name">${c.name}</span>
        <span class="stage-name-dot">·</span>
        <span class="stage-skin-name">${skDef.name}</span>
        <span class="stage-name-bracket">]</span>
        ${badgeHtml}
      `;
    }
    if (ui.lobbyStageLoadout) {
      const shortWeapon = extractShortWeaponName(c.startWeaponLabel);
      ui.lobbyStageLoadout.innerHTML = `
        <button type="button" class="stage-loadout-chip" data-goto-tab="pilot" title="파일럿 · 스킨 변경">
          <span>${c.icon}</span>
          <span>${shortWeapon}</span>
          <span class="chip-arrow" aria-hidden="true">›</span>
        </button>
        <span class="stage-loadout-sep">|</span>
        <button type="button" class="stage-loadout-chip" data-goto-tab="skill" title="액티브 스킬 변경">
          <span>${eqSkill.icon}</span>
          <span>${eqSkill.name}</span>
          <span class="chip-arrow" aria-hidden="true">›</span>
        </button>
      `;
    }
  }

  function renderSelectedCharBanner() {
    renderLobbyStage();
  }

  function renderPilotTab() {
    if (!CHAR_MAP[saveData.selectedChar]) saveData.selectedChar = 'runner';
    const c = CHAR_MAP[saveData.selectedChar] || CHAR_MAP.runner;
    const curSkinId = getSelectedSkinId();
    const curSkinDef = (SKIN_MAP && SKIN_MAP[curSkinId]) || { id: 'default', name: '기본 메카', accent: c.color };
    const clr = saveData.clearedChars[c.id] || {};

    if (ui.pilotDetailCard) {
      let badgeHtml = '';
      if (clr.hard) badgeHtml = '<span class="char-badge hard">👑 HARD</span>';
      else if (clr.normal) badgeHtml = '<span class="char-badge">★ CLEAR</span>';

      const rawTraits = String(c.traitText || '')
        .split(/(?![^(]*\))\s*·\s*/)
        .map(t => t.trim())
        .filter(Boolean);
      const isGimmickTrait = (t) => /흡혈|표식|광폭화|리롤|제외|치명 처치/.test(t);
      const statTraits = rawTraits.filter(t => !isGimmickTrait(t));
      const gimmickTraits = rawTraits.filter(t => isGimmickTrait(t));
      const traitPills = statTraits
        .map(t => `<span class="stat-pill">${t}</span>`)
        .join('');
      const gimmickPills = gimmickTraits.length > 0
        ? `<div class="detail-gimmick-pills">${gimmickTraits.map(t => `<span class="stat-pill gimmick">✦ ${t}</span>`).join('')}</div>`
        : '';

      const shortWeapon = extractShortWeaponName(c.startWeaponLabel);
      const chDef = PILOT_CHALLENGES && PILOT_CHALLENGES[c.id];
      const chDone = !!(chDef && saveData.pilotChallenges && saveData.pilotChallenges[chDef.id]);
      const challengeHtml = chDef
        ? `<div class="pilot-challenge-row${chDone ? ' done' : ''}"><span>${chDone ? '🏅' : '🎯'} ${chDef.icon} ${chDef.name}</span><em>${chDone ? '달성 완료' : chDef.desc}</em></div>`
        : '';
      ui.pilotDetailCard.style.setProperty('--detail-accent', c.color || '#00f0ff');
      ui.pilotDetailCard.innerHTML = `
        <div class="detail-avatar-box">
          ${renderStageVisualHtml(c, curSkinId, 'detail')}
        </div>
        <div class="detail-info-col">
          <div class="detail-title-row">
            <span class="detail-name">${c.icon} ${c.name}</span>
            <span class="detail-role-tag">${c.role}</span>
            ${badgeHtml}
          </div>
          <div class="detail-weapon-line">⚔️ 기본 무기: <strong>${shortWeapon}</strong> · 스킨: <span>${curSkinDef.name}</span></div>
          <div class="detail-stat-pills">${traitPills}</div>
          ${gimmickPills}
          ${challengeHtml}
        </div>
      `;
    }

    if (ui.charGrid) {
      ui.charGrid.innerHTML = '';
      for (const ch of CHARACTERS) {
        const selected = saveData.selectedChar === ch.id;
        const chClr = saveData.clearedChars[ch.id] || {};
        const card = document.createElement('button');
        card.type = 'button';
        card.setAttribute('aria-pressed', selected ? 'true' : 'false');
        card.className = `char-card pilot-tile ${selected ? 'selected' : ''}`;
        card.dataset.charId = ch.id;
        card.style.setProperty('--char-accent', ch.color);

        const miniBadge = chClr.hard
          ? '<span class="tile-clear-dot hard" title="HARD 클리어">👑</span>'
          : (chClr.normal ? '<span class="tile-clear-dot" title="NORMAL 클리어">★</span>' : '');

        card.innerHTML = `
          ${selected ? '<span class="tile-equipped-tag">선택</span>' : ''}
          ${miniBadge}
          <span class="pilot-tile-icon">${ch.icon}</span>
          <span class="pilot-tile-name">${ch.name}</span>
          <span class="pilot-tile-role">${ch.role}</span>
        `;
        ui.charGrid.appendChild(card);
      }
    }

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
  }

  function toggleEquipSkill(skillId) {
    if (!SKILL_MAP[skillId]) return;
    saveData.equippedSkills = [skillId];
    persistSave();
    renderSkillLoadout();
    renderLobbyStage();
    playUiSfx('pickup');
  }

  function renderSkillLoadout() {
    if (!ui.skillLoadoutGrid) return;
    const eqSkill = getEquippedSkillDef();
    const equippedId = eqSkill.id;

    if (ui.skillLoadoutCount) {
      ui.skillLoadoutCount.textContent = `1 / ${CONFIG.ACTIVE_SKILL_SLOTS} 장착`;
    }

    if (ui.skillDetailCard) {
      const kwChips = [
        `<span class="skill-kw-pill cd">⏱️ ${eqSkill.cd}s</span>`,
        ...String(eqSkill.elementLabel || '')
          .split('·')
          .map(t => t.trim())
          .filter(Boolean)
          .map(t => `<span class="skill-kw-pill">${t}</span>`)
      ].join('');

      ui.skillDetailCard.style.setProperty('--detail-accent', eqSkill.color || '#00f0ff');
      ui.skillDetailCard.innerHTML = `
        <div class="skill-detail-head">
          <div class="skill-detail-title-wrap">
            <span class="skill-detail-icon">${eqSkill.icon}</span>
            <span class="skill-detail-name">${eqSkill.name}</span>
          </div>
          <span class="loadout-slot-tag">✓ 장착중</span>
        </div>
        <div class="skill-kw-row">${kwChips}</div>
        <div class="skill-detail-desc">${eqSkill.desc}</div>
      `;
    }

    ui.skillLoadoutGrid.innerHTML = '';
    for (const sk of ACTIVE_SKILLS) {
      const equipped = sk.id === equippedId;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `loadout-card skill-tile ${equipped ? 'equipped' : ''}`;
      card.dataset.skillId = sk.id;
      card.style.setProperty('--skill-accent', sk.color || '#00f0ff');
      card.setAttribute('aria-pressed', equipped ? 'true' : 'false');
      card.innerHTML = `
        ${equipped ? '<span class="skin-check-badge gold">✓</span>' : ''}
        <span class="skill-tile-icon">${sk.icon}</span>
        <span class="skill-tile-name">${sk.shortName || sk.name}</span>
        <span class="skill-tile-cd">${sk.cd}s</span>
      `;
      ui.skillLoadoutGrid.appendChild(card);
    }
  }

  function renderHelpModal() {
    if (!ui.helpBestRecordBox) return;
    let html = '';
    if (saveData.bestRecord) {
      const dispScore = Number.isFinite(Number(saveData.bestRecord.score)) ? Number(saveData.bestRecord.score) : 0;
      const dispStage = Math.max(saveData.bestRecord.stage || 1, saveData.bestRecord.maxStage || 0);
      html += `
        <div class="help-record-title">🏆 내 최고 기록</div>
        <div class="help-record-grid">
          <div class="help-rec-item"><span>최고 점수</span><strong>${dispScore.toLocaleString()}</strong></div>
          <div class="help-rec-item"><span>최고 스테이지</span><strong>ST.${dispStage}</strong></div>
          <div class="help-rec-item"><span>생존 시간</span><strong>${formatTime(saveData.bestRecord.elapsed || 0)}</strong></div>
          <div class="help-rec-item"><span>총 처치</span><strong>${(saveData.bestRecord.kills || 0).toLocaleString()}</strong></div>
        </div>
      `;
    }
    const stamps = CHARACTERS.map(ch => {
      const clr = saveData.clearedChars[ch.id] || {};
      const chDef = PILOT_CHALLENGES && PILOT_CHALLENGES[ch.id];
      const chDone = !!(chDef && saveData.pilotChallenges && saveData.pilotChallenges[chDef.id]);
      if (!clr.normal && !clr.hard && !chDone) return '';
      const curseTxt = (clr.maxCurses || 0) > 0 ? ` · ☠${clr.maxCurses}` : '';
      const chTxt = chDone ? ` · 🏅${chDef.name}` : '';
      return `<span class="pilot-stamp${clr.hard ? ' hard' : ''}">${ch.icon} ${ch.shortName || ch.name} ${clr.hard ? '👑' : (clr.normal ? '★' : '')}${curseTxt}${chTxt}</span>`;
    }).filter(Boolean);
    if (stamps.length > 0) {
      html += `<div class="help-stamp-row"><div class="help-sub-title">🏅 파일럿 클리어 도장</div><div class="help-stamps">${stamps.join('')}</div></div>`;
    }
    const hist = Array.isArray(saveData.runHistory) ? saveData.runHistory : [];
    if (hist.length > 0) {
      const rows = hist.slice(0, 10).map(h => {
        const ch = CHAR_MAP[h.charId] || CHARACTERS[0];
        const wIcons = (h.weapons || []).slice(0, 6).map(id => (UPGRADE_MAP[id] ? UPGRADE_MAP[id].icon : '')).join('');
        const eIcons = (h.elements || []).slice(0, 2).map(id => (UPGRADE_MAP[id] ? UPGRADE_MAP[id].icon : '')).join('');
        const tag = h.victory ? '<span class="hist-badge win">CLEAR</span>' : '<span class="hist-badge">OVER</span>';
        const curseTag = (h.curses || 0) > 0 ? ` ☠${h.curses}` : '';
        return `<div class="help-hist-row"><span>${tag} ${ch.icon} ST.${h.stage}${curseTag}</span><span class="hist-icons">${wIcons}${eIcons ? ` | ${eIcons}` : ''}</span><strong>${(h.score || 0).toLocaleString()}</strong></div>`;
      }).join('');
      html += `<div class="help-history-box"><div class="help-sub-title">📜 최근 10판 기록</div><div class="help-history-list">${rows}</div></div>`;
    }
    if (html) {
      ui.helpBestRecordBox.classList.remove('hidden');
      ui.helpBestRecordBox.innerHTML = html;
    } else {
      ui.helpBestRecordBox.classList.add('hidden');
    }
  }

  function renderLobby() {
    const bestScore = (saveData.bestRecord && Number.isFinite(Number(saveData.bestRecord.score))) ? Number(saveData.bestRecord.score) : 0;
    if (ui.lobbyBestScoreText) ui.lobbyBestScoreText.textContent = bestScore.toLocaleString();

    const hardOn = !!saveData.hardUnlocked;
    if (ui.btnDiffNormal) {
      ui.btnDiffNormal.classList.toggle('active', saveData.selectedDiff === 'normal');
      ui.btnDiffNormal.textContent = '⚡ NORMAL';
    }
    if (ui.btnDiffHard) {
      ui.btnDiffHard.classList.toggle('locked', !hardOn);
      ui.btnDiffHard.classList.toggle('hard-active', hardOn && saveData.selectedDiff === 'hard');
      ui.btnDiffHard.textContent = hardOn ? '🔥 HARD (+75%)' : '🔒 HARD';
      ui.btnDiffHard.title = hardOn ? '적 강화 · 유물 2택 · 점수 +75%' : 'NORMAL 60스테이지 클리어 시 해금';
    }
    if (ui.lobbyDiffDesc) {
      const showHardDesc = hardOn && saveData.selectedDiff === 'hard';
      ui.lobbyDiffDesc.classList.toggle('hidden', !showHardDesc);
      if (showHardDesc) {
        const hd = DIFFICULTIES.hard;
        const hpPct = Math.round((hd.enemyHpMult - 1) * 100);
        const dmgPct = Math.round((hd.enemyDmgMult - 1) * 100);
        const scorePct = Math.round((hd.scoreMult - 1) * 100);
        ui.lobbyDiffDesc.textContent = `🔥 적 체력 +${hpPct}% · 공격력 +${dmgPct}% · 유물 ${hd.relicChoices}택 / 점수 +${scorePct}%`;
      }
    }
    if (ui.btnFreeWeaponPool) {
      const freeOn = !!(hardOn && saveData.freeWeaponPool);
      ui.btnFreeWeaponPool.classList.toggle('locked', !hardOn);
      ui.btnFreeWeaponPool.classList.toggle('active', freeOn);
      ui.btnFreeWeaponPool.textContent = !hardOn
        ? '🔒 자유 무기고 (NORMAL 60F 클리어 해금)'
        : (freeOn ? '🔓 자유 무기고 ON · 36무기 전체 개방' : '🔓 자유 무기고 OFF (파일럿 전용 풀)');
      ui.btnFreeWeaponPool.title = hardOn
        ? 'ON 시 파일럿 제한 없이 36종 무기가 모두 등장합니다'
        : 'NORMAL 60스테이지 클리어 시 해금';
    }

    if (!CHAR_MAP[saveData.selectedChar]) {
      saveData.selectedChar = 'runner';
    }

    const validStep = App.lobbyStep === 'pilot' || App.lobbyStep === 'skill' || App.lobbyStep === 'coop'
      ? App.lobbyStep
      : 'home';
    App.lobbyStep = validStep;

    if (ui.lobbyTabHome) ui.lobbyTabHome.classList.toggle('hidden', validStep !== 'home');
    if (ui.lobbyTabPilot) ui.lobbyTabPilot.classList.toggle('hidden', validStep !== 'pilot');
    if (ui.lobbyTabSkill) ui.lobbyTabSkill.classList.toggle('hidden', validStep !== 'skill');
    if (ui.lobbyStepCoop) ui.lobbyStepCoop.classList.toggle('hidden', validStep !== 'coop');

    syncLobbyStepper();
    renderLobbyStage();
    renderPilotTab();
    renderSkillLoadout();

    if (ui.btnContinueRun) {
      const snap = App.loadRunCheckpoint ? App.loadRunCheckpoint() : null;
      if (snap) {
        const ch = CHAR_MAP[snap.charId] || CHARACTERS[0];
        ui.btnContinueRun.classList.remove('hidden');
        ui.btnContinueRun.textContent = `▶ 이어하기 (ST.${snap.stage} · ${ch.icon} ${ch.shortName || ch.name} · LV.${snap.level})`;
      } else {
        ui.btnContinueRun.classList.add('hidden');
      }
    }
  }

  function renderCodex() {
    const awakenings = Array.isArray(ELEMENT_AWAKENINGS) ? ELEMENT_AWAKENINGS : [];
    const discEvoCount = EVOLUTIONS.filter(e => saveData.discoveredEvos[e.id]).length;
    const discAwCount = awakenings.filter(a => saveData.discoveredEvos[a.id]).length;
    const isAwTab = App.codexTab === 'awakening';
    const isEvoTab = App.codexTab === 'evo';

    if (isAwTab) {
      const pct = awakenings.length > 0 ? Math.round((discAwCount / awakenings.length) * 100) : 0;
      ui.codexProgress.textContent = `각성 ${discAwCount} / ${awakenings.length}`;
      if (ui.codexProgressFill) ui.codexProgressFill.style.width = `${pct}%`;
    } else {
      const totalDisc = discEvoCount + discAwCount;
      const totalAll = EVOLUTIONS.length + awakenings.length;
      const pct = totalAll > 0 ? Math.round((totalDisc / totalAll) * 100) : 0;
      ui.codexProgress.textContent = `진화 ${discEvoCount}/${EVOLUTIONS.length} · 각성 ${discAwCount}/${awakenings.length}`;
      if (ui.codexProgressFill) ui.codexProgressFill.style.width = `${pct}%`;
    }

    if (ui.codexTabs) {
      ui.codexTabs.querySelectorAll('.codex-tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.codexTab === App.codexTab);
        if (btn.dataset.codexTab === 'evo') btn.textContent = `★ 무기 진화 (${EVOLUTIONS.length})`;
        if (btn.dataset.codexTab === 'awakening') btn.textContent = `✦ 원소 각성 (${awakenings.length})`;
        if (btn.dataset.codexTab === 'reaction') btn.textContent = `⚗️ 원소 반응 (${REACTIONS.length})`;
      });
    }
    const evoHeading = ui.codexEvoSection && ui.codexEvoSection.querySelector('h3');
    if (evoHeading) evoHeading.textContent = `★ 무기 진화 ${EVOLUTIONS.length}종`;
    const awHeading = ui.codexAwakeningSection && ui.codexAwakeningSection.querySelector('h3');
    if (awHeading) awHeading.textContent = `✦ 원소 각성 ${awakenings.length}종`;
    const reactHeading = ui.codexReactionSection && ui.codexReactionSection.querySelector('h3');
    if (reactHeading) reactHeading.textContent = `⚗️ 원소 연쇄 반응 ${REACTIONS.length}종`;

    if (ui.codexFilterBar) {
      ui.codexFilterBar.classList.toggle('hidden', !isEvoTab && !isAwTab);
      ui.codexFilterBar.querySelectorAll('.filter-chip').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.codexFilter === App.codexFilter);
      });
    }
    if (ui.codexEvoSection) ui.codexEvoSection.classList.toggle('hidden', !isEvoTab);
    if (ui.codexAwakeningSection) ui.codexAwakeningSection.classList.toggle('hidden', !isAwTab);
    if (ui.codexReactionSection) ui.codexReactionSection.classList.toggle('hidden', App.codexTab !== 'reaction');

    ui.codexEvoGrid.innerHTML = '';
    const filteredEvos = EVOLUTIONS.filter(e => {
      const known = !!saveData.discoveredEvos[e.id];
      if (App.codexFilter === 'known') return known;
      if (App.codexFilter === 'unknown') return !known;
      return true;
    });

    if (!filteredEvos.length) {
      ui.codexEvoGrid.innerHTML = '<div class="codex-empty-note">해당 조건에 맞는 진화 항목이 없습니다.</div>';
    } else {
      for (const e of filteredEvos) {
        const known = !!saveData.discoveredEvos[e.id];
        const w = UPGRADE_MAP[e.weapon];
        const wLabel = w ? `${w.icon} ${w.name}` : e.weapon;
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
          <div class="codex-head">${routeBadge}${known ? `${e.icon} ${e.name}` : '🔒 미해금 진화'} ${roleTagBadge} ${ownerBadge}</div>
          <div class="codex-formula">${wLabel} Lv.${e.weaponReq || 5} 도달 시 A/B 2택 진화</div>
          <div class="codex-desc">${known ? e.desc : `💡 해금 힌트: ${wLabel} Lv.${e.weaponReq || 5} 진화 시 루트 ${e.branch || 'A'} 선택으로 해금`}</div>
        `;
        ui.codexEvoGrid.appendChild(card);
      }
    }

    if (ui.codexAwakeningGrid) {
      ui.codexAwakeningGrid.innerHTML = '';
      const filteredAw = awakenings.filter(a => {
        const known = !!saveData.discoveredEvos[a.id];
        if (App.codexFilter === 'known') return known;
        if (App.codexFilter === 'unknown') return !known;
        return true;
      });
      if (!filteredAw.length) {
        ui.codexAwakeningGrid.innerHTML = '<div class="codex-empty-note">해당 조건에 맞는 원소 각성 항목이 없습니다.</div>';
      } else {
        for (const a of filteredAw) {
          const known = !!saveData.discoveredEvos[a.id];
          const core = UPGRADE_MAP[a.weapon];
          const coreLabel = core ? `${core.icon} ${core.name}` : a.weapon;
          const card = document.createElement('div');
          card.className = `codex-card ${known ? 'reaction' : 'unknown'}`;
          const routeCls = a.branch === 'B' ? ' route-b' : '';
          const routeBadge = `<span class="codex-route-badge${routeCls}">각성 ${a.branch || 'A'}</span>`;
          const roleTagBadge = a.roleTag ? `<span class="tag-pill">${a.roleTag}</span>` : '';
          card.innerHTML = `
            <div class="codex-head">${routeBadge}${known ? `${a.icon} ${a.name}` : '🔒 미해금 각성'} ${roleTagBadge}</div>
            <div class="codex-formula">${coreLabel} Lv.${a.weaponReq || 5} 도달 시 A/B 2택 원소 각성</div>
            <div class="codex-desc">${known ? a.desc : `💡 해금 힌트: ${coreLabel} Lv.${a.weaponReq || 5} 각성 시 루트 ${a.branch || 'A'} 선택으로 해금`}</div>
          `;
          ui.codexAwakeningGrid.appendChild(card);
        }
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
    const detailPills = [];
    if (Array.isArray(item.tags)) {
      for (const tg of item.tags) {
        const tm = TAG_META[tg];
        if (tm) detailPills.push(`<span class="tag-pill ${tm.css}">${tm.label}</span>`);
      }
    }
    if (item.canPierce) {
      detailPills.push('<span class="tag-pill tag-pierce">🏹 관통 가능</span>');
    } else if (item.innateInfinitePierce) {
      detailPills.push('<span class="tag-pill tag-pierce">∞ 기본 무한관통</span>');
    }
    detailEl.innerHTML = `
      <div class="detail-head">
        <span class="detail-title">${item.icon} ${item.title}</span>
        <span class="detail-tag">${item.tag}</span>
      </div>
      ${detailPills.length > 0 ? `<div class="detail-tags">${detailPills.join('')}</div>` : ''}
      ${item.damageInfo ? `<div class="detail-dmg-row"><span>📊 누적 피해량</span><strong>${item.damageInfo.total.toLocaleString()} <em>(${item.damageInfo.pct}%)</em></strong></div>` : ''}
      <div class="detail-desc">${item.desc}</div>
      ${item.hint ? `<div class="detail-hint">${item.hint}</div>` : ''}
      ${item.penalty ? `<div class="detail-penalty">⚠ 패널티: ${item.penalty}</div>` : ''}
    `;
  }

  function renderPauseDetailStats() {
    if (!App.state || !ui.pauseDetailStatsTop || !ui.pauseDetailStatsGrid) return;
    const st = App.state;
    const s = st.stats;
    const p = st.player;
    const u = st.upgrades || {};
    const fmtSign = (n, unit = '') => `${n >= 0 ? '+' : ''}${n}${unit}`;

    const atkVal = Math.round(100 * (s.dmgMult || 1));
    const atkBonus = Math.round(((s.dmgMult || 1) - 1) * 100);
    const critPct = Math.round((s.critChance || 0) * 100);
    const critDmgPct = Math.round((s.critMult || 1.65) * 100);
    const critDmgBonus = Math.round(((s.critMult || 1.65) - 1.65) * 100);
    const armorPct = Math.round((s.armorDr || 0) * 100);
    const cdrPct = Math.round((1 - (s.cdrMult || 1)) * 100);
    const cdrLabel = cdrPct > 0 ? `-${cdrPct}%` : '0%';
    const spdVal = Math.round(s.moveSpeed || CONFIG.PLAYER_BASE_SPEED);
    const spdBonus = Math.round(((s.moveSpeed || CONFIG.PLAYER_BASE_SPEED) / CONFIG.PLAYER_BASE_SPEED - 1) * 100);
    const hpBonus = (p.maxHp || 100) - CONFIG.PLAYER_BASE_HP;
    const vampLv = u.vamp || 0;
    const lastStandVamp = (st.curses && st.curses.curse_last_stand && p.hp <= p.maxHp * 0.5) ? 0.06 : 0;
    const vampChance = Math.round(((vampLv > 0 ? (0.05 + vampLv * 0.03) : 0) + (s.vampBonus || 0) + lastStandVamp) * 100);
    const vampHeal = Math.round((1.2 + vampLv * 0.6 + ((st.relics && st.relics.relic_vamp_heart) || 0) * 1.0) * 10) / 10;
    let vampSub = '-';
    if (vampChance > 0) {
      const extraTag = s.meleeLeech > 0 ? ' · 근접' : (s.berserkScale > 0 ? ' · 타격' : '');
      vampSub = `+${vampHeal} HP${extraTag}`;
    } else if ((s.meleeLeech || 0) > 0) {
      vampSub = '근접 전용';
    }
    const areaPct = Math.round((s.areaMult || 1) * 100);
    const areaSub = (areaPct === 100 && (s.meleeAreaMult || 1) > 1)
      ? `근접 +${Math.round((s.meleeAreaMult - 1) * 100)}%`
      : fmtSign(areaPct - 100, '%');
    const multiAdd = u.multishot || 0;
    const pierceAdd = (u.pierce || 0) + (s.projPierceAdd || 0);
    const reactPct = Math.round((s.reactionDmgMult || 1) * 100);
    const reactBonus = Math.round(((s.reactionDmgMult || 1) - 1) * 100);
    const bossPct = Math.round((s.bossDmgMult || 1) * 100);
    const xpPct = Math.round((s.xpMult || 1) * 100);
    const feverBonus = Math.round(((s.feverGainMult || 1) - 1) * 100);

    ui.pauseDetailStatsTop.innerHTML = `
      <div class="pstat-core">
        <div class="pstat-label">⚔️ 공격력</div>
        <div class="pstat-val"><strong>${atkVal}</strong><span>[${fmtSign(atkBonus, '%')}]</span></div>
      </div>
      <div class="pstat-core">
        <div class="pstat-label">🎯 치명타 확률</div>
        <div class="pstat-val"><strong>${critPct}%</strong><span>[상한 100%]</span></div>
      </div>
      <div class="pstat-core">
        <div class="pstat-label">💢 치명타 피해</div>
        <div class="pstat-val"><strong>${critDmgPct}%</strong><span>[${fmtSign(critDmgBonus, '%')}]</span></div>
      </div>
      <div class="pstat-core">
        <div class="pstat-label">🛡️ 방어력</div>
        <div class="pstat-val"><strong>${armorPct}%</strong><span>[상한 52%]</span></div>
      </div>
    `;

    const rows = [
      ['❤️ 체력 (HP)', `${Math.round(p.hp)} / ${p.maxHp}`, fmtSign(hpBonus)],
      ['🩸 흡혈 확률 · 회복', `${vampChance}%`, vampSub],
      ['⏱️ 쿨타임 감소', cdrLabel, '하한 -65%'],
      ['👟 이동 속도', `${spdVal}`, fmtSign(spdBonus, '%')],
      ['💥 공격 범위', `${areaPct}%`, areaSub],
      ['🔱 투사체 / 관통', `+${multiAdd}발`, `+${pierceAdd}관통`],
      ['⚗️ 원소 반응 피해', `${reactPct}%`, fmtSign(reactBonus, '%')],
      ['👑 보스·실드 피해', `${bossPct}%`, `실드 ${Math.round((s.shieldDmgMult || 1) * 100)}%`],
      ['💎 경험치 / 행운', `${xpPct}%`, `행운 ${fmtSign(Math.round((s.luck || 0) * 100), '%')}`],
      ['⚡ 피버 지속 · 충전', `${(s.feverDuration || CONFIG.FEVER_DURATION).toFixed(1)}s`, fmtSign(feverBonus, '%')]
    ];
    ui.pauseDetailStatsGrid.innerHTML = rows.map(([label, val, sub]) => `
      <div class="pstat-item">
        <div class="pstat-label">${label}</div>
        <div class="pstat-val"><strong>${val}</strong><span>[${sub}]</span></div>
      </div>
    `).join('');
  }

  function renderBuildSummary(statsEl, buildEl, detailEl, slotInfoEl = null) {
    const st = App.state;
    const s = st.stats;
    const avgDps = Math.round(Combat.getAverageDps(st));
    const isPause = (statsEl === ui.pauseStats);
    if (isPause && App.syncAutoLevelUpButtons) App.syncAutoLevelUpButtons();
    if (isPause) renderPauseDetailStats();

    if (isPause) {
      const biomeName = (st.biome && (st.biome.name || st.biome.shortLabel)) || '네온';
      statsEl.innerHTML = `
        <div class="pause-summary-line line-top">
          <span class="ps-stage">ST.${st.stage} <em>(${biomeName})</em></span>
          <span class="ps-dot">·</span>
          <span class="ps-num">${formatTime(st.elapsed)}</span>
          <span class="ps-dot">·</span>
          <span class="ps-lv">LV.${st.level}</span>
          <span class="ps-dot">·</span>
          <span>처치 <strong>${st.kills.toLocaleString()}</strong></span>
        </div>
        <div class="pause-summary-line line-bottom">
          <span class="ps-dps">최근 DPS <strong>${avgDps.toLocaleString()}</strong></span>
          <span class="ps-pipe">|</span>
          <span>공 <strong>${Math.round(s.dmgMult * 100)}%</strong></span>
          <span class="ps-dot">·</span>
          <span>치 <strong>${Math.round(s.critChance * 100)}%</strong></span>
          <span class="ps-dot">·</span>
          <span>방 <strong>${Math.round((s.armorDr || 0) * 100)}%</strong></span>
        </div>
      `;
    } else {
      const totalDmg = Object.values(st.damageLog || {}).reduce((a, b) => a + b, 0);
      const kbt = st.killsByType || { normal: st.kills, elite: 0, boss: st.bossesDefeated || 0 };
      const peakDps = Math.max(avgDps, st.peakDps || 0);
      const resCdrPct = Math.round((1 - (s.cdrMult || 1)) * 100);
      statsEl.innerHTML = `
        <div class="stat-box"><div class="stat-label">스테이지 / 시간</div><div class="stat-value">ST.${st.stage} ${st.biome.icon} · ${formatTime(st.elapsed)}</div></div>
        <div class="stat-box"><div class="stat-label">총 피해량 / 최고 DPS</div><div class="stat-value">${Math.round(totalDmg).toLocaleString()} / ${peakDps.toLocaleString()}</div></div>
        <div class="stat-box"><div class="stat-label">처치 (일반/엘리트/보스)</div><div class="stat-value">${kbt.normal} / ${kbt.elite} / ${kbt.boss}</div></div>
        <div class="stat-box"><div class="stat-label">레벨 / 피격 횟수</div><div class="stat-value">LV.${st.level} · 피격 ${st.hitCount || 0}회</div></div>
        <div class="stat-box"><div class="stat-label">공격 / 치명 / 방어</div><div class="stat-value">${Math.round(s.dmgMult * 100)}% / ${Math.round(s.critChance * 100)}% / ${Math.round((s.armorDr || 0) * 100)}%</div></div>
        <div class="stat-box"><div class="stat-label">쿨감 / 반응 피해</div><div class="stat-value">${resCdrPct > 0 ? `-${resCdrPct}%` : '0%'} / ${Math.round((s.reactionDmgMult || 1) * 100)}%</div></div>
      `;
    }

    if (slotInfoEl) {
      const { weapons, passives, elements } = getSlotCounts();
      const eSlots = s.elementSlots || CONFIG.ELEMENT_SLOTS_BASE || 2;
      slotInfoEl.innerHTML = `<span class="slot-weapon">⚔️ 무기 ${weapons}/${s.weaponSlots}</span><span class="slot-sep">·</span><span class="slot-passive">🧩 패시브 ${passives}/${s.passiveSlots}</span><span class="slot-sep">·</span><span class="slot-element">⚗️ 원소 ${elements}/${eSlots}</span>`;
    }

    if (isPause && ui.pauseTagSetsWrap && ui.pauseTagSets) {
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

    const localP = getLocalPlayer(st);
    const dmgLogObj = (st.isCoop && localP && localP.damageLog && Object.keys(localP.damageLog).length > 0)
      ? localP.damageLog
      : (st.damageLog || {});
    let totalRunDmg = 0;
    for (const dv of Object.values(dmgLogObj)) {
      if (dv > 0) totalRunDmg += dv;
    }
    const makeDamageInfo = (...ids) => {
      let sum = 0;
      for (const id of ids) {
        if (id && dmgLogObj[id] > 0) sum += dmgLogObj[id];
      }
      const pct = totalRunDmg > 0 ? ((sum / totalRunDmg) * 100).toFixed(1) : '0.0';
      return { total: Math.round(sum), pct };
    };

    const skillItems = [];
    const relicAndBonusItems = [];
    const curseItems = [];
    const evoItems = [];

    for (const sk of st.activeSkills) {
      const def = SKILL_MAP[sk.id];
      if (!def) continue;
      skillItems.push({
        key: `skill_${def.id}`,
        css: 'skill',
        label: `${def.icon} ${def.shortName || def.name}`,
        icon: def.icon,
        title: def.name,
        tag: `장착 스킬 · ${sk.maxCd.toFixed(1)}s`,
        desc: `${def.elementLabel} — ${def.desc}`,
        damageInfo: (dmgLogObj[def.id] > 0) ? makeDamageInfo(def.id) : null
      });
    }

    for (const evoId of Object.keys(st.evolutions)) {
      const e = EVO_MAP[evoId];
      if (!e) continue;
      const w = UPGRADE_MAP[e.weapon];
      const oc = (st.overclocks && st.overclocks[e.weapon]) || null;
      const ocTag = formatOverclockBadge(oc);
      evoItems.push({
        key: `evo_${e.id}`,
        css: 'evo',
        evoId: e.id,
        weaponId: e.weapon,
        label: `★ ${e.icon} ${e.name}${ocTag ? ` [${ocTag}]` : ''}`,
        icon: e.icon,
        title: `${e.name}${ocTag ? ` (${ocTag})` : ''}`,
        tag: ocTag ? `★ 진화 · ${ocTag}` : '★ 무기 진화',
        tags: (w && w.tags) ? w.tags : [],
        canPierce: !!(w && w.canPierce),
        innateInfinitePierce: !!(w && w.innateInfinitePierce),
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
      relicAndBonusItems.push({
        key: `relic_${r.id}`,
        css: 'relic',
        label: `${r.icon} ${r.name}${cnt > 1 ? ` x${cnt}` : ''}`,
        icon: r.icon,
        title: `${r.name}${cnt > 1 ? ` (x${cnt})` : ''}`,
        tag: '특수 유물',
        desc: r.desc,
        hint: extraHint
      });
    }

    if ((st.goldenSupplyCount || 0) > 0) {
      relicAndBonusItems.push({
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
      relicAndBonusItems.push({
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

    const weaponItems = [];
    const passiveItems = [];
    const elementItems = [];
    const evoByWeapon = Object.create(null);
    for (const ei of evoItems) {
      if (ei.weaponId) evoByWeapon[ei.weaponId] = ei;
    }

    for (const { u, lv } of ownedUpgrades) {
      const cat = CATEGORY_META[u.category];
      const ownerCh = u.owner && CHAR_MAP[u.owner] ? CHAR_MAP[u.owner] : null;
      const exclBadge = ownerCh ? ` · ★ ${ownerCh.shortName || ownerCh.name} 전용` : '';
      const baseItem = {
        key: `upg_${u.id}`,
        css: u.slotType === 'weapon' ? 'weapon' : (u.slotType === 'element' ? 'element' : 'passive'),
        label: `${u.icon} ${u.name} Lv.${lv}${ownerCh ? ' [전용]' : ''}`,
        icon: u.icon,
        shortName: u.name,
        lv,
        isExclusive: !!ownerCh,
        ownerColor: ownerCh ? ownerCh.color : '',
        title: `${u.name} (Lv.${lv}/${u.maxLv})`,
        tag: `${cat ? cat.label : '모듈'}${exclBadge}`,
        tags: (u.slotType === 'weapon' && u.tags) ? u.tags : [],
        canPierce: !!(u.slotType === 'weapon' && u.canPierce),
        innateInfinitePierce: !!(u.slotType === 'weapon' && u.innateInfinitePierce),
        desc: u.desc,
        hint: getEvolutionHint(u.id, saveData.discoveredEvos, st.upgrades, s.evoPassiveDiscount || 0, st.evolutions)
      };
      if (u.slotType === 'weapon') {
        const evoMatch = evoByWeapon[u.id];
        const damageInfo = makeDamageInfo(u.id, evoMatch && evoMatch.evoId);
        if (evoMatch) {
          weaponItems.push({
            ...evoMatch,
            shortName: evoMatch.title,
            lv: '★',
            isEvolved: true,
            isExclusive: !!ownerCh,
            damageInfo
          });
        } else {
          weaponItems.push({
            ...baseItem,
            damageInfo
          });
        }
      } else if (u.slotType === 'element') {
        const aw = window.GAME_DATA.getActiveAwakening ? window.GAME_DATA.getActiveAwakening(st.evolutions, u.id) : null;
        if (aw) {
          elementItems.push({
            ...baseItem,
            icon: aw.icon,
            shortName: aw.name,
            title: `${aw.name} (각성 완료)`,
            tag: `✦ 원소 각성 (${aw.branch})`,
            desc: aw.desc,
            hint: `기반 코어: ${u.icon} ${u.name}`,
            lv: '✦',
            isEvolved: true
          });
        } else {
          elementItems.push(baseItem);
        }
      } else {
        passiveItems.push(baseItem);
      }
    }

    for (const cid of Object.keys(st.curses)) {
      const c = CURSE_MAP[cid];
      if (!c) continue;
      let curseHint = '';
      if (cid === 'curse_last_stand') {
        const active = st.player.hp <= st.player.maxHp * 0.5;
        curseHint = active ? '🔥 현재 발동 중! (모든 피해 +45% · 흡혈 +6%)' : '현재 대기 중 (HP 50% 이하 시 발동)';
      }
      curseItems.push({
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

    if (isPause) {
      let selectedKey = null;
      const selectSlotItem = (btnEl, item) => {
        buildEl.querySelectorAll('.pause-slot-btn, .build-chip').forEach(c => c.classList.remove('selected'));
        if (selectedKey === item.key) {
          selectedKey = null;
          renderModuleDetail(detailEl, null);
        } else {
          selectedKey = item.key;
          btnEl.classList.add('selected');
          renderModuleDetail(detailEl, item);
          playUiSfx('pickup');
        }
      };

      const renderSlotRow = (rowLabel, list, slotKind, maxSlots) => {
        const sec = document.createElement('div');
        sec.className = 'pause-slot-group';
        const head = document.createElement('div');
        head.className = 'pause-slot-group-head';
        head.innerHTML = `<span>${rowLabel}</span><span class="pause-slot-count">${list.length} / ${maxSlots}</span>`;
        sec.appendChild(head);

        const grid = document.createElement('div');
        grid.className = `pause-slot-grid slot-grid-${slotKind}`;
        const totalBoxes = Math.max(maxSlots, list.length);
        for (let i = 0; i < totalBoxes; i++) {
          const item = list[i];
          if (item) {
            const btn = document.createElement('button');
            btn.type = 'button';
            const cls = [
              'pause-slot-btn',
              'filled',
              item.isEvolved ? 'evo' : slotKind,
              item.isExclusive ? 'exclusive' : ''
            ].filter(Boolean).join(' ');
            btn.className = cls;
            btn.title = item.title;
            const lvBadge = item.isEvolved ? `<span class="slot-lv-badge evo">${item.lv || '★'}</span>` : `<span class="slot-lv-badge">Lv.${item.lv}</span>`;
            const exclDot = item.isExclusive ? '<span class="slot-excl-dot" title="전용">◆</span>' : '';
            btn.innerHTML = `
              ${exclDot}
              <span class="slot-icon">${item.icon}</span>
              ${lvBadge}
            `;
            btn.addEventListener('click', () => selectSlotItem(btn, item));
            grid.appendChild(btn);
          } else {
            const empty = document.createElement('div');
            empty.className = 'pause-slot-btn empty';
            empty.setAttribute('aria-hidden', 'true');
            const guideIcon = slotKind === 'weapon' ? '⚔️' : (slotKind === 'element' ? '⚗️' : '🧩');
            empty.innerHTML = `<span class="slot-empty-guide" data-kind="${slotKind}">${guideIcon}</span>`;
            grid.appendChild(empty);
          }
        }
        sec.appendChild(grid);
        return sec;
      };

      const eSlots = s.elementSlots || CONFIG.ELEMENT_SLOTS_BASE || 2;
      buildEl.appendChild(renderSlotRow('⚔️ 무기 슬롯', weaponItems, 'weapon', s.weaponSlots));
      buildEl.appendChild(renderSlotRow('🧩 패시브 슬롯', passiveItems, 'passive', s.passiveSlots));
      buildEl.appendChild(renderSlotRow('⚗️ 원소 코어', elementItems, 'element', eSlots));

      const extraItems = [...skillItems, ...relicAndBonusItems, ...curseItems];
      if (extraItems.length > 0) {
        const extraSec = document.createElement('div');
        extraSec.className = 'pause-extra-group';
        const extraHead = document.createElement('div');
        extraHead.className = 'pause-slot-group-head';
        extraHead.innerHTML = '<span>⚡ 액티브 스킬 · 유물 · 저주</span>';
        extraSec.appendChild(extraHead);

        const extraRow = document.createElement('div');
        extraRow.className = 'pause-extra-strip';
        extraItems.forEach(item => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `build-chip pause-extra-chip ${item.css}`;
          chip.textContent = item.label;
          chip.addEventListener('click', () => selectSlotItem(chip, item));
          extraRow.appendChild(chip);
        });
        extraSec.appendChild(extraRow);
        buildEl.appendChild(extraSec);
      }
      return;
    }

    // 승리 / 게임오버 모달은 기존 알약 리스트 유지
    const items = [
      ...skillItems,
      ...evoItems,
      ...relicAndBonusItems,
      ...ownedUpgrades.map(({ u, lv }) => {
        const cat = CATEGORY_META[u.category];
        const ownerCh = u.owner && CHAR_MAP[u.owner] ? CHAR_MAP[u.owner] : null;
        const exclBadge = ownerCh ? ` · ★ ${ownerCh.shortName || ownerCh.name} 전용` : '';
        return {
          key: `upg_${u.id}`,
          css: u.slotType === 'weapon' ? 'weapon' : 'passive',
          label: `${u.icon} ${u.name} Lv.${lv}${ownerCh ? ' [전용]' : ''}`,
          icon: u.icon,
          title: `${u.name} (Lv.${lv}/${u.maxLv})`,
          tag: `${cat ? cat.label : '모듈'}${exclBadge}`,
          tags: (u.slotType === 'weapon' && u.tags) ? u.tags : [],
          canPierce: !!(u.slotType === 'weapon' && u.canPierce),
        innateInfinitePierce: !!(u.slotType === 'weapon' && u.innateInfinitePierce),
          desc: u.desc,
          hint: getEvolutionHint(u.id, saveData.discoveredEvos, st.upgrades, s.evoPassiveDiscount || 0, st.evolutions)
        };
      }),
      ...curseItems
    ];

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
    const localP = getLocalPlayer(App.state);
    const logObj = (App.state.isCoop && localP && localP.damageLog && Object.keys(localP.damageLog).length > 0)
      ? localP.damageLog
      : App.state.damageLog;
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
  // 초슬림 모바일 HUD 업데이트
  // =========================================================
  function updateHud(force = true) {
    if (!App.state) return;
    if (!force) {
      const nowMs = performance.now();
      if (App.state._lastHudAt && nowMs - App.state._lastHudAt < 48) return;
      App.state._lastHudAt = nowMs;
    }
    const p = App.state.player;
    const hc = App.state._hudCache || (App.state._hudCache = {});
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

    setTxt('lv', ui.levelText, String(App.state.level));
    setTxt('st', ui.stageText, App.state.endless ? `${App.state.stage}∞` : `${App.state.stage}/${CONFIG.FINAL_STAGE}`);
    setTxt('tm', ui.timerText, formatTime(App.state.elapsed));
    setTxt('bm', ui.biomePill, App.state.biome.shortLabel);
    if (hc.klNum !== App.state.kills) {
      hc.klNum = App.state.kills;
      ui.killText.textContent = App.state.kills.toLocaleString();
    }
    const curRunScore = calcRunScore(App.state);
    if (ui.runScoreText && hc.scNum !== curRunScore) {
      hc.scNum = curRunScore;
      ui.runScoreText.textContent = curRunScore.toLocaleString();
    }

    if (App.state.endless) {
      setTxt('mbT', ui.modeBadge, '∞');
      setCls('mbC', ui.modeBadge, 'badge mode-badge endless');
    } else if (App.state.diffId === 'hard') {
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
    if ((p.revives || 0) > 0) setTxt('rvT', ui.reviveIndicator, `↺ 부활 ${p.revives}`);

    const xpPct = clamp((App.state.xp / Math.max(1, App.state.xpNext)) * 100, 0, 100);
    setW('xpW', ui.xpFill, xpPct);
    setTxt('xpT', ui.xpText, `EXP ${Math.floor(xpPct)}%`);

    const fvPct = clamp((App.state.fever.gauge / CONFIG.FEVER_MAX) * 100, 0, 100);
    const fvActive = App.state.fever.active > 0;
    setW('fvW', ui.feverFill, fvPct);
    if (hc.fvAct !== fvActive) {
      hc.fvAct = fvActive;
      Sound.setFever(fvActive);
      ui.feverWrap.classList.toggle('active', fvActive);
      ui.feverFrame.classList.toggle('hidden', !fvActive);
    }
    setTxt('fvT', ui.feverText, fvActive
      ? `⚡ OVERDRIVE ${App.state.fever.active.toFixed(1)}s`
      : `⚡ OVERDRIVE ${Math.floor(fvPct)}%`);

    const showCombo = App.state.combo.count >= 2;
    setHidden('cbH', ui.comboInline, !showCombo);
    if (showCombo) setTxt('cbT', ui.comboCount, String(App.state.combo.count));

    let curseNum = 0;
    for (const _ck in App.state.curses) { if (App.state.curses[_ck]) curseNum++; }
    setHidden('cuH', ui.curseBadge, curseNum === 0);
    setTxt('cuT', ui.curseCount, String(curseNum));

    const activeBoss = (App.state._activeBoss && !App.state._activeBoss.dead)
      ? App.state._activeBoss
      : (App.state._activeBoss = App.state.enemies.find(e => e.isBoss && !e.dead) || null);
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

    const localSkills = (p && p.activeSkills) || App.state.activeSkills || [];
    const showSosBtn = !!(App.state.isCoop && p && p.downed && !p.eliminated);
    const setSkillCdDeg = (idx, slotUi, deg) => {
      if (hc[`skH${idx}`] !== deg) {
        hc[`skH${idx}`] = deg;
        slotUi.cd.style.setProperty('--cd-deg', `${deg}deg`);
        if (slotUi.cdRing) slotUi.cdRing.style.setProperty('--cd-deg', `${deg}deg`);
      }
    };
    localSkills.forEach((sk, idx) => {
      const slotUi = ui.skillBtns[idx];
      if (!slotUi) return;
      if (idx === 0 && showSosBtn) {
        const sosCd = p.sosCd || 0;
        setCls(`skC${idx}`, slotUi.btn, sosCd > 0 ? 'skill-btn sos-mode cooldown' : 'skill-btn sos-mode ready');
        const sosDeg = Math.round(Math.min(1, sosCd / 2.5) * 360);
        setSkillCdDeg(idx, slotUi, sosDeg);
        if (slotUi.cdText) setHidden(`skCTH${idx}`, slotUi.cdText, true);
        if (slotUi.icon.textContent !== '🆘') slotUi.icon.textContent = '🆘';
        const rem = Math.ceil(p.downTimer || 0);
        setTxt(`skN${idx}`, slotUi.name, sosCd > 0 ? `전송 ${rem}s` : `SOS ${rem}s`);
        App.state._wasSosBtn = true;
        return;
      }
      if (idx === 0 && App.state._wasSosBtn) {
        App.state._wasSosBtn = false;
        delete hc[`skN${idx}`];
        setupSkillBarLabels();
      }
      if (sk.cd > 0) {
        hc[`skWasCd${idx}`] = true;
        setCls(`skC${idx}`, slotUi.btn, 'skill-btn cooldown');
        const cdDeg = Math.round(Math.min(1, sk.cd / Math.max(0.1, sk.maxCd)) * 360);
        setSkillCdDeg(idx, slotUi, cdDeg);
        if (slotUi.cdText) {
          setHidden(`skCTH${idx}`, slotUi.cdText, false);
          const cdLabel = sk.cd >= 10 ? `${Math.ceil(sk.cd)}s` : `${sk.cd.toFixed(1)}s`;
          setTxt(`skCT${idx}`, slotUi.cdText, cdLabel);
        }
      } else {
        const justReady = !!hc[`skWasCd${idx}`];
        hc[`skWasCd${idx}`] = false;
        setCls(`skC${idx}`, slotUi.btn, 'skill-btn ready');
        setSkillCdDeg(idx, slotUi, 0);
        if (slotUi.cdText) setHidden(`skCTH${idx}`, slotUi.cdText, true);
        if (justReady) {
          slotUi.btn.classList.remove('just-ready');
          requestAnimationFrame(() => slotUi.btn.classList.add('just-ready'));
        }
      }
    });

    if (ui.coopTeamHud) {
      if (App.state.isCoop) {
        setHidden('ctH', ui.coopTeamHud, false);
        const nextHtml = App.state.players.map(pl => {
          if (pl.disconnected) {
            return `<span class="coop-chip offline">${pl.tag} 이탈</span>`;
          }
          const pct = Math.round(clamp((pl.hp / Math.max(1, pl.maxHp)) * 100, 0, 100));
          const stTxt = pl.eliminated ? '💀관전' : (pl.downed ? `🆘${Math.ceil(pl.downTimer || 0)}s` : `${pct}%${pl.coopLinked ? ' 🔗' : ''}`);
          const cls = pl.eliminated ? 'elim' : (pl.downed ? 'down' : (pl.coopLinked ? 'linked' : ''));
          const meMark = pl.id === App.state.localPlayerId ? '★' : '';
          return `<span class="coop-chip ${cls}" style="border-color:${pl.slotColor}"><strong style="color:${pl.slotColor}">${meMark}${pl.tag}</strong> ${stTxt}</span>`;
        }).join('');
        if (App.state._lastCoopHudHtml !== nextHtml) {
          App.state._lastCoopHudHtml = nextHtml;
          ui.coopTeamHud.innerHTML = nextHtml;
        }
      } else {
        setHidden('ctH', ui.coopTeamHud, true);
      }
    }
  }


  function renderSynergyTip(tipEl, st) {
    if (!tipEl || !st) return;
    const upg = st.upgrades || {};
    const dmgLog = st.damageLog || {};
    const coreToStatus = { st_burn: 'burn', st_slow: 'slow', st_shock: 'shock', st_poison: 'poison' };
    const statusIcon = { burn: '🔥화상', slow: '❄️냉기', shock: '⚡감전', poison: '☠️맹독', mark: '🎯표식', stun: '💫기절' };
    const ownedElemKeys = Object.entries(coreToStatus)
      .filter(([cid]) => (upg[cid] || 0) > 0)
      .map(([, stKey]) => stKey);

    let tip = '';
    // 1) 원소 코어 1개만 보유했거나, 보유 원소와 시너지가 나는 미발동 반응 추천
    if (ownedElemKeys.length === 1 && Array.isArray(REACTIONS)) {
      const mySt = ownedElemKeys[0];
      const cand = REACTIONS.find(r => r.pair && r.pair.includes(mySt) && !(dmgLog[r.id] > 0));
      if (cand) {
        const other = cand.pair.find(k => k !== mySt) || '';
        tip = `💡 다음 판 시너지 팁: ${statusIcon[mySt] || mySt} + ${statusIcon[other] || other} 조합으로 <strong>${cand.icon} ${cand.name}</strong>을 노려보세요!`;
      }
    }
    // 2) 아쉽게 1개 모자랐던 태그 세트(1개 or 3개 보유 역할 태그) 추천
    if (!tip && Combat.calcWeaponTagSets && TAG_SET_BONUSES && TAG_SET_BONUSES.roles) {
      const ts = Combat.calcWeaponTagSets(upg);
      const rc = (ts && ts.roleCounts) || {};
      let bestNear = null;
      for (const [rid, rDef] of Object.entries(TAG_SET_BONUSES.roles)) {
        const cnt = rc[rid] || 0;
        if (cnt === 3) { bestNear = { rDef, target: 4 }; break; }
        if (cnt === 1 && !bestNear) bestNear = { rDef, target: 2 };
      }
      if (bestNear) {
        const tier = bestNear.rDef.tiers.find(t => t.count === bestNear.target);
        tip = `💡 다음 판 시너지 팁: <strong>${bestNear.rDef.icon} ${bestNear.rDef.name} ${bestNear.target}세트</strong>를 맞추면 (${tier ? tier.label : '세트 보너스'}) 화력이 크게 뜁니다!`;
      }
    }
    // 3) 기본 추천: 원소 코어 2종 조합
    if (!tip && Array.isArray(REACTIONS) && REACTIONS.length > 0) {
      const pick = REACTIONS[Math.floor(Math.random() * REACTIONS.length)];
      tip = `💡 다음 판 시너지 팁: 원소 코어 2종을 맞춰 <strong>${pick.icon} ${pick.name}</strong> (${pick.formula}) 연쇄 폭발을 터뜨려 보세요!`;
    }

    if (tip) {
      tipEl.innerHTML = tip;
      tipEl.classList.remove('hidden');
    } else {
      tipEl.classList.add('hidden');
    }
  }

  Object.assign(App, {
    playUiSfx,
    syncLobbyStepper,
    setLobbyStep,
    renderLobbyStage,
    renderPilotTab,
    renderSelectedCharBanner,
    toggleEquipSkill,
    renderSkillLoadout,
    renderHelpModal,
    renderLobby,
    renderCodex,
    renderModuleDetail,
    renderPauseDetailStats,
    renderBuildSummary,
    renderDamageMeter,
    renderSynergyTip,
    updateHud
  });
})();