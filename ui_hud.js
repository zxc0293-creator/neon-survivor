/* =========================================================
   NEON CORE SURVIVOR - Lobby, Codex, Build Inspector & HUD (ui_hud.js)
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
  const { ui, saveData, keys } = App;
  const persistSave = (...a) => App.persistSave(...a);
  const getSelectedSkinId = (...a) => App.getSelectedSkinId(...a);
  const renderSkinThumbHtml = (...a) => App.renderSkinThumbHtml(...a);
  const formatTime = (...a) => App.formatTime(...a);
  const calcRunScore = (...a) => App.calcRunScore(...a);
  const getLocalPlayer = (...a) => App.getLocalPlayer(...a);
  const formatOverclockBadge = (...a) => App.formatOverclockBadge(...a);
  const setupSkillBarLabels = (...a) => App.setupSkillBarLabels(...a);
  const getSlotCounts = (...a) => App.getSlotCounts(...a);
  const renderCoopRoom = (...a) => App.renderCoopRoom(...a);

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
    ui.lobbyStepper.classList.toggle('hidden', App.lobbyStep === 'coop');
    ui.lobbyStepper.querySelectorAll('.stepper-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.step === App.lobbyStep);
    });
  }

  function setLobbyStep(step) {
    App.lobbyStep = step === 'skill' ? 'skill' : (step === 'coop' ? 'coop' : 'char');
    if (ui.lobbyStepChar) ui.lobbyStepChar.classList.toggle('hidden', App.lobbyStep !== 'char');
    if (ui.lobbyStepSkill) ui.lobbyStepSkill.classList.toggle('hidden', App.lobbyStep !== 'skill');
    if (ui.lobbyStepCoop) ui.lobbyStepCoop.classList.toggle('hidden', App.lobbyStep !== 'coop');
    syncLobbyStepper();
    if (App.lobbyStep === 'skill') {
      renderSelectedCharBanner();
      renderSkillLoadout();
    } else if (App.lobbyStep === 'coop') {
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

    if (ui.lobbyStepChar) ui.lobbyStepChar.classList.toggle('hidden', App.lobbyStep !== 'char');
    if (ui.lobbyStepSkill) ui.lobbyStepSkill.classList.toggle('hidden', App.lobbyStep !== 'skill');
    if (ui.lobbyStepCoop) ui.lobbyStepCoop.classList.toggle('hidden', App.lobbyStep !== 'coop');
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
        btn.classList.toggle('active', btn.dataset.codexTab === App.codexTab);
        if (btn.dataset.codexTab === 'evo') btn.textContent = `★ 무기 진화 (${EVOLUTIONS.length})`;
      });
    }
    const evoHeading = ui.codexEvoSection && ui.codexEvoSection.querySelector('h3');
    if (evoHeading) evoHeading.textContent = `★ 무기 진화 ${EVOLUTIONS.length}종`;
    if (ui.codexFilterBar) {
      ui.codexFilterBar.classList.toggle('hidden', App.codexTab !== 'evo');
      ui.codexFilterBar.querySelectorAll('.filter-chip').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.codexFilter === App.codexFilter);
      });
    }
    if (ui.codexEvoSection) ui.codexEvoSection.classList.toggle('hidden', App.codexTab !== 'evo');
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
    }
    detailEl.innerHTML = `
      <div class="detail-head">
        <span class="detail-title">${item.icon} ${item.title}</span>
        <span class="detail-tag">${item.tag}</span>
      </div>
      ${detailPills.length > 0 ? `<div class="detail-tags">${detailPills.join('')}</div>` : ''}
      <div class="detail-desc">${item.desc}</div>
      ${item.hint ? `<div class="detail-hint">${item.hint}</div>` : ''}
      ${item.penalty ? `<div class="detail-penalty">⚠ 패널티: ${item.penalty}</div>` : ''}
    `;
  }

  function renderBuildSummary(statsEl, buildEl, detailEl, slotInfoEl = null) {
    const st = App.state;
    const s = st.stats;
    const avgDps = Math.round(Combat.getAverageDps(st));
    statsEl.innerHTML = `
      <div class="stat-box"><div class="stat-label">스테이지 / 바이옴</div><div class="stat-value">ST.${st.stage} ${st.biome.icon}</div></div>
      <div class="stat-box"><div class="stat-label">생존 시간</div><div class="stat-value">${formatTime(st.elapsed)}</div></div>
      <div class="stat-box"><div class="stat-label">총 처치</div><div class="stat-value">${st.kills.toLocaleString()}</div></div>
      <div class="stat-box"><div class="stat-label">레벨</div><div class="stat-value">LV. ${st.level}</div></div>
      <div class="stat-box"><div class="stat-label">최근 12초 DPS</div><div class="stat-value">${avgDps.toLocaleString()}</div></div>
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
        tags: (w && w.tags) ? w.tags : [],
        canPierce: !!(w && w.canPierce),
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
        tags: (u.slotType === 'weapon' && u.tags) ? u.tags : [],
        canPierce: !!(u.slotType === 'weapon' && u.canPierce),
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
    if ((p.revives || 0) > 0) setTxt('rvT', ui.reviveIndicator, `💖${p.revives}`);

    const xpPct = clamp((App.state.xp / Math.max(1, App.state.xpNext)) * 100, 0, 100);
    setW('xpW', ui.xpFill, xpPct);
    setTxt('xpT', ui.xpText, `XP ${Math.floor(xpPct)}%`);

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


  Object.assign(App, {
    playUiSfx,
    syncLobbyStepper,
    setLobbyStep,
    renderSelectedCharBanner,
    toggleEquipSkill,
    renderSkillLoadout,
    renderLobby,
    renderCodex,
    renderModuleDetail,
    renderBuildSummary,
    renderDamageMeter,
    updateHud
  });
})();