/* =========================================================
   NEON CORE SURVIVOR v6.995 - Combat & Reaction Engine (combat.js)
   「진화 3택 오버클럭」(광역 A / 극딜 B / 4원소 주입 템플릿) /
   6인 파일럿 × 6슬롯 대개편 (신규 5무기·2패시브 + 리워크 진화)
   ========================================================= */

window.CombatSystem = (() => {
  const {
    CONFIG, DIFFICULTIES, CHAR_MAP, SKILL_MAP, UPGRADE_MAP, EVO_MAP,
    CURSE_MAP, ENEMIES, STATUS_META, REACTION_MAP,
    OVERCLOCK_DEFS, ELEMENT_INFUSE_META, getSourceTags
  } = window.GAME_DATA;

  // =========================================================
  // 공용 유틸 & 연출 헬퍼
  // =========================================================
  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function distSq(ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    return dx * dx + dy * dy;
  }

  function findNearestEnemy(state, x, y, maxRange = Infinity, excludeSet = null) {
    let best = null;
    let bestD2 = maxRange * maxRange;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead || (e.invulnTimer || 0) > 0) continue;
      if (excludeSet && excludeSet.has(e)) continue;
      const d2 = distSq(x, y, e.x, e.y);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = e;
      }
    }
    return best;
  }

  function spawnParticles(state, x, y, color, count = 6, speed = 120) {
    if (state.particles.length > 260) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.35 + Math.random() * 0.85) * speed;
      state.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 1.8 + Math.random() * 2.4,
        color,
        life: 0.26 + Math.random() * 0.24,
        maxLife: 0.50
      });
    }
  }

  function spawnDirectionalSparks(state, x, y, dirAngle, color, count = 4) {
    if (state.particles.length > 260) return;
    for (let i = 0; i < count; i++) {
      const a = dirAngle + (Math.random() - 0.5) * 0.9;
      const sp = 110 + Math.random() * 140;
      state.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 1.6 + Math.random() * 1.8,
        color,
        life: 0.18 + Math.random() * 0.14,
        maxLife: 0.32
      });
    }
  }

  function addFloatText(state, x, y, text, color = '#ffffff', size = 13, isCrit = false, meta = null) {
    if (state.floatTexts.length > 85) state.floatTexts.shift();
    const ownerId = meta && meta.ownerId !== undefined
      ? meta.ownerId
      : (state._boundPlayer ? state._boundPlayer.id : (state.localPlayerId || 0));
    state.floatTexts.push({
      x: x + (Math.random() - 0.5) * 16,
      y: y - 10,
      text,
      color,
      size,
      isCrit,
      ownerId,
      isNormalDmg: !!(meta && meta.isNormalDmg),
      life: isCrit ? 0.76 : 0.60,
      maxLife: isCrit ? 0.76 : 0.60
    });
  }

  function addEffect(state, eff) {
    if (state.effects.length > 75) state.effects.shift();
    if (eff.ownerId === undefined) {
      eff.ownerId = state._boundPlayer ? state._boundPlayer.id : (state.localPlayerId || 0);
    }
    state.effects.push(eff);
    if (state.isCoop && state.isHost && !eff._localOnly && state.callbacks && state.callbacks.onNetFx) {
      state.callbacks.onNetFx(eff);
    }
  }

  function pointToSegDistSq(px, py, x1, y1, x2, y2) {
    const vx = x2 - x1;
    const vy = y2 - y1;
    const wx = px - x1;
    const wy = py - y1;
    const c1 = vx * wx + vy * wy;
    if (c1 <= 0) return distSq(px, py, x1, y1);
    const c2 = vx * vx + vy * vy;
    if (c2 <= c1) return distSq(px, py, x2, y2);
    const t = c1 / c2;
    return distSq(px, py, x1 + t * vx, y1 + t * vy);
  }

  // =========================================================
  // v6.0 멀티 플레이어 배열 헬퍼 & 컨텍스트 바인딩
  // =========================================================
  function getActivePlayers(state) {
    if (!state) return [];
    if (Array.isArray(state.players) && state.players.length > 0) {
      return state.players.filter(p => p && !p.disconnected);
    }
    return state.player ? [state.player] : [];
  }

  function getAlivePlayers(state) {
    return getActivePlayers(state).filter(p => !p.downed && !p.eliminated);
  }

  function getPlayerById(state, id) {
    if (!state) return null;
    if (Array.isArray(state.players) && state.players.length > 0) {
      if (id !== undefined && id !== null) {
        for (let i = 0; i < state.players.length; i++) {
          if (state.players[i] && state.players[i].id === id) return state.players[i];
        }
      }
      return state.players[state.localPlayerId || 0] || state.players[0];
    }
    return state.player || null;
  }

  function findNearestAlivePlayer(state, x, y) {
    const alive = getAlivePlayers(state);
    if (!alive.length) return state.player || (state.players && state.players[0]) || null;
    if (alive.length === 1) return alive[0];
    let best = alive[0];
    let bestD2 = distSq(x, y, best.x, best.y);
    for (let i = 1; i < alive.length; i++) {
      const p = alive[i];
      const d2 = distSq(x, y, p.x, p.y);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = p;
      }
    }
    return best;
  }

  function flushPlayerContext(state) {
    const p = state && state._boundPlayer;
    if (!p) return;
    p.charId = state.charId;
    p.metaUpgrades = state.metaUpgrades;
    p.activeSkills = state.activeSkills;
    p.upgrades = state.upgrades;
    p.evolutions = state.evolutions;
    p.overclocks = state.overclocks;
    p.curses = state.curses;
    p.relics = state.relics;
    p.stats = state.stats;
    p.timers = state.timers;
    p.maxBonuses = state.maxBonuses;
    p.maxBonusCount = state.maxBonusCount;
    p.goldenSupplyCount = state.goldenSupplyCount;
    p.drones = state.drones;
    p.wisps = state.wisps;
    p.sentinels = state.sentinels;
    p.bats = state.bats;
    p.clones = state.clones;
    p.orbitals = state.orbitals;
    p.pylons = state.pylons;
    p.pendingSlams = state.pendingSlams;
    p.pendingNovas = state.pendingNovas;
    p.pendingFrosts = state.pendingFrosts;
    p.pendingMeteors = state.pendingMeteors;
    p.pendingRevolvers = state.pendingRevolvers;
    p.orbitalAngle = state.orbitalAngle;
    p.kineticDist = state.kineticDist;
    p.trailDist = state.trailDist;
    p.phoenixHealBudget = state.phoenixHealBudget;
    p.rerolls = state.rerolls;
    p.banishes = state.banishes;
    p.banishedIds = state.banishedIds;
    p.banishMode = state.banishMode;
  }

  function bindPlayerContext(state, p) {
    if (!state || !p) return;
    if (state._boundPlayer === p) return;
    if (state._boundPlayer) flushPlayerContext(state);
    state._boundPlayer = p;
    state.player = p;
    state.charId = p.charId;
    state.metaUpgrades = p.metaUpgrades;
    state.activeSkills = p.activeSkills;
    state.upgrades = p.upgrades;
    state.evolutions = p.evolutions;
    state.overclocks = p.overclocks || (p.overclocks = {});
    state.curses = p.curses;
    state.relics = p.relics;
    state.stats = p.stats;
    state.timers = p.timers;
    state.maxBonuses = p.maxBonuses;
    state.maxBonusCount = p.maxBonusCount || 0;
    state.goldenSupplyCount = p.goldenSupplyCount || 0;
    state.drones = p.drones;
    state.wisps = p.wisps;
    state.sentinels = p.sentinels || (p.sentinels = []);
    state.bats = p.bats || (p.bats = []);
    state.clones = p.clones;
    state.orbitals = p.orbitals;
    state.pylons = p.pylons;
    state.pendingSlams = p.pendingSlams;
    state.pendingNovas = p.pendingNovas;
    state.pendingFrosts = p.pendingFrosts;
    state.pendingMeteors = p.pendingMeteors || (p.pendingMeteors = []);
    state.pendingRevolvers = p.pendingRevolvers || (p.pendingRevolvers = []);
    state.orbitalAngle = p.orbitalAngle || 0;
    state.kineticDist = p.kineticDist || 0;
    state.trailDist = p.trailDist || 0;
    state.phoenixHealBudget = p.phoenixHealBudget ?? 8;
    state.rerolls = p.rerolls ?? 0;
    state.banishes = p.banishes ?? 0;
    state.banishedIds = p.banishedIds || (p.banishedIds = {});
    state.banishMode = !!p.banishMode;
  }

  const OWNED_WORLD_ARRAYS = ['bullets', 'zones', 'turrets', 'spiders', 'mines', 'blackholes', 'beams'];
  const _ctxLensStack = Array.from({ length: 8 }, () => new Int32Array(OWNED_WORLD_ARRAYS.length));
  let _ctxDepth = 0;

  function withPlayerContext(state, p, fn) {
    if (!state || !p) return fn ? fn() : undefined;
    const prev = state._boundPlayer;
    const samePlayer = prev === p;
    const lens = _ctxDepth < _ctxLensStack.length
      ? _ctxLensStack[_ctxDepth++]
      : new Int32Array(OWNED_WORLD_ARRAYS.length);
    const usePooled = _ctxDepth <= _ctxLensStack.length;

    for (let i = 0; i < OWNED_WORLD_ARRAYS.length; i++) {
      const arr = state[OWNED_WORLD_ARRAYS[i]];
      lens[i] = arr ? arr.length : 0;
    }
    if (!samePlayer) bindPlayerContext(state, p);
    try {
      return fn();
    } finally {
      for (let i = 0; i < OWNED_WORLD_ARRAYS.length; i++) {
        const arr = state[OWNED_WORLD_ARRAYS[i]];
        if (!arr) continue;
        const startIdx = lens[i];
        if (arr.length > startIdx) {
          for (let idx = startIdx; idx < arr.length; idx++) {
            if (arr[idx] && arr[idx].ownerId === undefined) {
              arr[idx].ownerId = p.id;
            }
          }
        }
      }
      if (usePooled && _ctxDepth > 0) _ctxDepth--;
      if (!samePlayer) {
        flushPlayerContext(state);
        if (prev) bindPlayerContext(state, prev);
      }
    }
  }

  function recomputeTeamWorldMods(state) {
    const diff = DIFFICULTIES[state.diffId] || DIFFICULTIES.normal;
    const active = getActivePlayers(state);
    if (!active.length) {
      state.teamWorldMods = {
        enemyHpMult: 1.0,
        enemySpdMult: 1.0,
        enemyDmgMult: 1.0,
        spawnMult: diff.spawnMult
      };
      return state.teamWorldMods;
    }
    let hpSum = 0, spdSum = 0, dmgSum = 0, spnSum = 0;
    for (let i = 0; i < active.length; i++) {
      const st = active[i].stats || {};
      hpSum += (st.enemyHpMult || 1.0);
      spdSum += (st.enemySpdMult || 1.0);
      dmgSum += (st.enemyDmgMult || 1.0);
      spnSum += (st.spawnMult || diff.spawnMult);
    }
    const n = active.length;
    state.teamWorldMods = {
      enemyHpMult: hpSum / n,
      enemySpdMult: spdSum / n,
      enemyDmgMult: dmgSum / n,
      spawnMult: spnSum / n
    };
    return state.teamWorldMods;
  }

  // =========================================================
  // 딜량 기록 · 평균 DPS · 콤보 · 원소 폭주(피버)
  // =========================================================
  function recordDamage(state, sourceId, amount) {
    if (amount <= 0) return;
    const key = sourceId || 'pulse';
    state.damageLog[key] = (state.damageLog[key] || 0) + amount;
    if (state._boundPlayer && state._boundPlayer.damageLog) {
      state._boundPlayer.damageLog[key] = (state._boundPlayer.damageLog[key] || 0) + amount;
    }
    state.dpsEvents.push({ t: state.elapsed, dmg: amount });
    if (state.dpsEvents.length > 400) {
      const cutoff = state.elapsed - CONFIG.DPS_WINDOW_SEC;
      let drop = 0;
      while (drop < state.dpsEvents.length && state.dpsEvents[drop].t < cutoff) drop++;
      if (drop > 0) state.dpsEvents.splice(0, drop);
    }
  }

  function getAverageDps(state) {
    const cutoff = state.elapsed - CONFIG.DPS_WINDOW_SEC;
    while (state.dpsEvents.length && state.dpsEvents[0].t < cutoff) {
      state.dpsEvents.shift();
    }
    let sum = 0;
    for (let i = 0; i < state.dpsEvents.length; i++) {
      sum += state.dpsEvents[i].dmg;
    }
    const windowSec = Math.max(4, Math.min(state.elapsed, CONFIG.DPS_WINDOW_SEC));
    return sum / windowSec;
  }

  function getComboBuffs(state) {
    const ratio = clamp((state.combo ? state.combo.count : 0) / CONFIG.COMBO_MAX, 0, 1);
    return {
      spdBonus: ratio * CONFIG.COMBO_MAX_SPD,
      cdrBonus: ratio * CONFIG.COMBO_MAX_CDR
    };
  }

  function getBerserkRatio(state) {
    if (!state || !state.stats || !(state.stats.berserkScale > 0) || !state.player) return 0;
    const maxHp = Math.max(1, state.player.maxHp || CONFIG.PLAYER_BASE_HP);
    const missing = Math.max(0, maxHp - state.player.hp) / maxHp;
    return clamp(missing / 0.70, 0, 1);
  }

  function addFever(state, baseAmount, raw = false) {
    if (!state.fever) return;
    const feverDur = (state.stats && state.stats.feverDuration) || CONFIG.FEVER_DURATION;
    if (state.fever.active > 0) {
      if (raw && baseAmount > 0) {
        const ext = (baseAmount / CONFIG.FEVER_MAX) * feverDur;
        state.fever.active = Math.min(feverDur, state.fever.active + ext);
        state.fever.gauge = (state.fever.active / feverDur) * CONFIG.FEVER_MAX;
      }
      return;
    }
    const linkFeverMult = (state.player && state.player.coopLinked) ? (1 + (CONFIG.COOP_LINK_FEVER_BONUS || 0.12)) : 1.0;
    const gain = raw ? baseAmount : baseAmount * (state.stats.feverGainMult || 1) * linkFeverMult;
    state.fever.gauge = Math.min(CONFIG.FEVER_MAX, state.fever.gauge + gain);
    if (state.fever.gauge >= CONFIG.FEVER_MAX) {
      state.fever.gauge = CONFIG.FEVER_MAX;
      state.fever.active = feverDur;
      state.screenFlash = { color: '#ffd166', alpha: 0.36 };
      state.camera.shake = Math.max(state.camera.shake, 10);
      window.SoundEngine.play('evolution');
      addEffect(state, {
        type: 'shockwave',
        x: state.player.x, y: state.player.y,
        r: 18, maxR: 280,
        color: '#ffd166', life: 0.45, maxLife: 0.45
      });
      addFloatText(state, state.player.x, state.player.y - 28, '⚡ OVERDRIVE!', '#ffd166', 17, true);
      if (state.callbacks && state.callbacks.onFeverStart) {
        state.callbacks.onFeverStart();
      }
    }
  }

  // =========================================================
  // v6.995 진화 3택 오버클럭 공용 헬퍼 & 고통 전환기 트리거
  // =========================================================
  function getOcAmp(state) {
    return (state && state.stats && state.stats.evoOverclockAmp) || 1.0;
  }

  function resolveWeaponIdFromSource(srcId) {
    if (!srcId) return null;
    if (EVO_MAP[srcId]) return EVO_MAP[srcId].weapon;
    if (UPGRADE_MAP[srcId] && UPGRADE_MAP[srcId].slotType === 'weapon') return srcId;
    return null;
  }

  function getWeaponOverclock(state, weaponId) {
    if (!state || !weaponId) return null;
    const ocs = state.overclocks || (state.player && state.player.overclocks);
    return ocs ? (ocs[weaponId] || null) : null;
  }

  function getOcAreaMult(state, weaponId) {
    const oc = getWeaponOverclock(state, weaponId);
    if (!oc || oc.route !== 'A') return 1.0;
    return 1 + ((OVERCLOCK_DEFS && OVERCLOCK_DEFS.A && OVERCLOCK_DEFS.A.areaAdd) || 0.26) * getOcAmp(state);
  }

  function getOcCountAdd(state, weaponId) {
    const oc = getWeaponOverclock(state, weaponId);
    if (!oc || oc.route !== 'A') return 0;
    return Math.round(((OVERCLOCK_DEFS && OVERCLOCK_DEFS.A && OVERCLOCK_DEFS.A.countAdd) || 1) * getOcAmp(state));
  }

  function getOcCdrMult(state, weaponId) {
    const oc = getWeaponOverclock(state, weaponId);
    if (!oc || oc.route !== 'B') return 1.0;
    return Math.max(0.65, 1 - ((OVERCLOCK_DEFS && OVERCLOCK_DEFS.B && OVERCLOCK_DEFS.B.cdrReduce) || 0.18) * getOcAmp(state));
  }

  function getOcPierceAdd(state, weaponId) {
    const oc = getWeaponOverclock(state, weaponId);
    if (!oc || oc.route !== 'B') return 0;
    return Math.round(((OVERCLOCK_DEFS && OVERCLOCK_DEFS.B && OVERCLOCK_DEFS.B.pierceAdd) || 2) * getOcAmp(state));
  }

  function onPlayerHpLost(state, p) {
    if (!state || !p) return;
    const pcLv = (p.upgrades && p.upgrades.pain_converter) || (state.upgrades && state.upgrades.pain_converter) || 0;
    if (pcLv <= 0) return;
    p.painStacks = Math.min(3, (p.painStacks || 0) + 1);
    p.painTimer = 4.5;
    if (p.painStacks === 3 && (p._painSparkCd || 0) <= 0) {
      p._painSparkCd = 1.5;
      spawnParticles(state, p.x, p.y, '#f43f5e', 5, 110);
    }
  }

  // =========================================================
  // 1. 통합 스탯 재계산 (캐릭터 + 업그레이드 + 유물 + 저주 + 만렙 보너스)
  // =========================================================
  function recomputeStats(state, targetPlayer = null) {
    const target = targetPlayer || state._boundPlayer || state.player;
    if (target && state._boundPlayer !== target) {
      return withPlayerContext(state, target, () => recomputeStats(state, target));
    }
    const u = state.upgrades;
    const mb = state.maxBonuses || {};
    const charDef = CHAR_MAP[state.charId] || CHAR_MAP.runner;
    const cs = charDef.stats || {};
    const diff = DIFFICULTIES[state.diffId] || DIFFICULTIES.normal;
    const lv = (id) => u[id] || 0;
    const rlv = (id) => state.relics[id] || 0;

    const caps = CONFIG.MAX_BONUS_CAPS || {};
    const mbDmg = Math.min(caps.dmgMult ?? 0.40, mb.dmgMult || 0);
    const mbCritDmg = Math.min(caps.critDmg ?? 0.40, mb.critDmg || 0);
    const mbReaction = Math.min(caps.reactionDmg ?? 0.60, mb.reactionDmg || 0);
    const mbMaxHp = Math.min(caps.maxHpAdd ?? 10, mb.maxHpAdd || 0);
    const mbMoveSpd = Math.min(caps.moveSpeedMult ?? 0.35, mb.moveSpeedMult || 0);
    const mbCdr = Math.min(caps.cdrAdd ?? 0.10, mb.cdrAdd || 0);
    const mbLuck = Math.min(caps.luckAdd ?? 0.30, mb.luckAdd || 0);

    // v6.995 노-메타 표준 밸런스 공식 (행운 모듈 자석 통합 · 피의 서약 · 고통 전환기)
    const bpLv = lv('blood_pact');
    const pcLv = lv('pain_converter');
    let dmgMult = 1.0 + lv('power_core') * 0.12 + bpLv * 0.15 + mbDmg + (state.goldenSupplyCount || 0) * 0.08;
    let cdrAdd = (cs.cdrAdd || 0) + lv('cd_accel') * 0.09 + bpLv * 0.03 + mbCdr;
    let moveSpeedMult = 1.0 + (cs.moveSpeedMult || 0) + lv('booster') * 0.14 + mbMoveSpd;
    let maxHp = CONFIG.PLAYER_BASE_HP + (cs.maxHpAdd || 0) + lv('vitality') * 4 + mbMaxHp;
    let armorDr = (CONFIG.PLAYER_BASE_ARMOR || 0.08) + (cs.armorDrAdd || 0) + lv('armor') * 0.12;
    const regenFlat = 0;
    const regenPct = 0;
    let regenMult = 1.0;
    let critChance = 0.08 + (cs.critAdd || 0) + lv('crit') * 0.10 + lv('luck') * 0.03;
    let critMult = 1.65 + (cs.critDmgAdd || 0) + lv('crit_dmg') * 0.35 + mbCritDmg;
    let areaMult = 1.0 + (cs.areaMult || 0) + lv('tag_aoe') * 0.18;
    let statusMult = 1.0 + (cs.statusMult || 0);
    let reactionDmgMult = 1.0 + (cs.statusMult || 0) + lv('tag_elemental') * 0.24 + mbReaction;
    let pickupMult = 1.0 + lv('luck') * 0.18;
    const xpLv = lv('xpamp');
    let xpMult = 1.0 + (cs.xpMult || 0) + xpLv * 0.18;
    const xpLevelHealRatio = xpLv > 0 ? (0.02 + xpLv * 0.02) : 0;   // Lv.1~5: 4% ~ 12% 회복
    const xpOverchargeDmg = xpLv > 0 ? (0.06 + xpLv * 0.04) : 0;    // Lv.1~5: +10% ~ +26% (6초)
    let luck = (cs.luckAdd || 0) + lv('luck') * 0.22 + mbLuck;
    let bossDmgMult = 1.0 + (cs.bossDmgMultAdd || 0);
    let shieldDmgMult = 1.0 + (cs.shieldDmgMultAdd || 0);
    let evoDmgMult = 1.0;
    let vampBonus = cs.vampBonusAdd || 0;
    const critMark = cs.critMark || 0;
    const critKillCdr = cs.critKillCdr || 0;
    const berserkScale = cs.berserkScale || 0;

    // 스킬 증폭기 & 오버드라이브 코어 (역할 분리)
    const skHasteLv = lv('sk_haste');
    const odCoreLv = lv('overdrive_core');
    let skillCdMult = 1.0 - skHasteLv * 0.15;
    let skillPowerMult = 1.0 + skHasteLv * 0.25;
    let feverGainMult = 1.0 + (cs.feverGainMult || 0) + odCoreLv * 0.30;
    let feverDuration = CONFIG.FEVER_DURATION + odCoreLv * 0.8;

    // 역할 특화 패시브
    const ballisticsLv = lv('tag_ballistics');
    const meleeLv = lv('tag_melee');
    const sumCmdLv = lv('tag_summon_cmd');
    const sumOverLv = lv('tag_summon_over');
    const precLv = lv('tag_precision');
    const frenzyLv = lv('blood_frenzy');
    const evadeLv = lv('evasion_thruster');
    const execLv = lv('execute_module');

    bossDmgMult += precLv * 0.14;
    shieldDmgMult += precLv * 0.14;

    const projDmgMult = 1.0 + (cs.projDmgMult || 0) + ballisticsLv * 0.18;
    const projSizeMult = 1.0;
    const projSpeedMult = 1.0 + precLv * 0.10;
    const meleeDmgMult = 1.0 + (cs.meleeDmgMult || 0) + meleeLv * 0.14;
    const meleeAreaMult = 1.0 + (cs.meleeAreaMult || 0) + meleeLv * 0.06;
    const meleeKnockMult = 1.0 + meleeLv * 0.06;
    const meleeLeech = cs.meleeLeech || 0;
    const aoeAreaMult = 1.0;
    const aoeDmgMult = 1.0;
    const summonDmgMult = 1.0 + (cs.summonDmgMult || 0) + sumCmdLv * 0.22;
    const summonCdMult = 1.0;
    const summonCountAdd = Math.ceil(sumOverLv / 2);
    const summonDurMult = 1.0 + sumOverLv * 0.25;
    const summonCritAdd = 0;
    const elemDmgMult = 1.0;

    const frenzyDmgMax = frenzyLv * 0.12;
    const frenzyCritMax = frenzyLv * 0.03;
    const grazeRadiusMult = 1.0 + evadeLv * 0.16;
    const grazeDmgBonus = evadeLv * 0.08;
    const executeDmgBonus = execLv * 0.14;
    const executeCdRefund = execLv * 0.08;
    let shieldCdMult = 1.0;
    let reactionChainAdd = 0;

    let weaponSlots = CONFIG.WEAPON_SLOTS_BASE;
    let passiveSlots = CONFIG.PASSIVE_SLOTS_BASE;
    let evoPassiveDiscount = 0;
    let evoOverclockAmp = 1.0;
    const painDmgPerStack = pcLv * 0.035;
    const painCritPerStack = pcLv * 0.015;

    let enemyHpMult = 1.0;
    let enemySpdMult = 1.0;
    let enemyDmgMult = 1.0;
    let spawnMult = diff.spawnMult;
    let maxHpMult = 1.0 - bpLv * 0.05;

    // 보스/제단 유물 12종 효과 (v6.995 진화 촉매: Lv.4 조기 진화 + 오버클럭 +35% 증폭)
    if (rlv('relic_wpn_slot') > 0) {
      weaponSlots += rlv('relic_wpn_slot');
    }
    if (rlv('relic_pas_slot') > 0) {
      passiveSlots += rlv('relic_pas_slot');
    }
    if (rlv('relic_boss_slayer') > 0) {
      bossDmgMult += rlv('relic_boss_slayer') * 0.38;
      shieldDmgMult += rlv('relic_boss_slayer') * 0.38;
    }
    if (rlv('relic_evo_catalyst') > 0) {
      evoPassiveDiscount += 1;
      evoOverclockAmp += rlv('relic_evo_catalyst') * 0.35;
    }
    if (rlv('relic_vamp_heart') > 0) {
      maxHp += rlv('relic_vamp_heart') * 8;
      vampBonus += rlv('relic_vamp_heart') * 0.10;
    }
    if (rlv('relic_overdrive') > 0) {
      areaMult += rlv('relic_overdrive') * 0.26;
      reactionDmgMult += rlv('relic_overdrive') * 0.32;
    }
    if (rlv('relic_overclock') > 0) {
      skillCdMult -= rlv('relic_overclock') * 0.24;
      feverGainMult += rlv('relic_overclock') * 0.45;
    }
    if (rlv('relic_chrono_edge') > 0) {
      cdrAdd += rlv('relic_chrono_edge') * 0.14;
      critChance += rlv('relic_chrono_edge') * 0.12;
      critMult += rlv('relic_chrono_edge') * 0.30;
    }
    if (rlv('relic_aegis_core') > 0) {
      armorDr += rlv('relic_aegis_core') * 0.20;
      shieldCdMult *= Math.max(0.45, 1 - rlv('relic_aegis_core') * 0.30);
    }
    if (rlv('relic_prismatic') > 0) {
      statusMult += rlv('relic_prismatic') * 0.30;
      reactionChainAdd += rlv('relic_prismatic');
    }

    // 🧬 공명 매트릭스: 장착 무기 중 최다 보유 역할 태그 1개당 해당 태그 무기 피해 +8%
    let resonanceTags = [];
    let resonanceCount = 0;
    let resonanceBonus = 0;
    if (rlv('relic_resonance') > 0) {
      const roleTags = ['melee', 'summon', 'projectile', 'aoe'];
      const roleCounts = { melee: 0, summon: 0, projectile: 0, aoe: 0 };
      for (const [uid, ulv] of Object.entries(u)) {
        if (ulv <= 0) continue;
        const udef = UPGRADE_MAP[uid];
        if (!udef || udef.slotType !== 'weapon' || !udef.tags) continue;
        for (const rt of roleTags) {
          if (udef.tags.includes(rt)) roleCounts[rt]++;
        }
      }
      resonanceCount = Math.max(roleCounts.melee, roleCounts.summon, roleCounts.projectile, roleCounts.aoe);
      if (resonanceCount > 0) {
        resonanceTags = roleTags.filter(rt => roleCounts[rt] === resonanceCount);
        resonanceBonus = resonanceCount * 0.08 * rlv('relic_resonance');
      }
    }

    // 저주 6종 효과 합산
    for (const curseId of Object.keys(state.curses)) {
      const c = CURSE_MAP[curseId];
      if (!c) continue;
      const ef = c.effect;
      if (ef.dmgMult) dmgMult += ef.dmgMult;
      if (ef.cdrAdd) cdrAdd += ef.cdrAdd;
      if (ef.xpMult) xpMult += ef.xpMult;
      if (ef.luckAdd) luck += ef.luckAdd;
      if (ef.pickupMult) pickupMult += ef.pickupMult;
      if (ef.critAdd) critChance += ef.critAdd;
      if (ef.critDmgAdd) critMult += ef.critDmgAdd;
      if (ef.areaMult) areaMult += ef.areaMult;
      if (ef.maxHpMult) maxHpMult += ef.maxHpMult;
      if (ef.regenMult) regenMult += ef.regenMult;
      if (ef.enemyHpMult) enemyHpMult += ef.enemyHpMult;
      if (ef.enemySpdMult) enemySpdMult += ef.enemySpdMult;
      if (ef.enemyDmgMult) enemyDmgMult += ef.enemyDmgMult;
      if (ef.spawnMult) spawnMult += ef.spawnMult;
    }

    skillCdMult = Math.max(0.30, skillCdMult);
    const cdrMult = Math.max(0.26, 1 - cdrAdd);
    const moveSpeed = CONFIG.PLAYER_BASE_SPEED * Math.max(0.65, moveSpeedMult);
    const pickupRadius = CONFIG.PLAYER_PICKUP_RADIUS * Math.max(0.5, pickupMult);
    maxHp = Math.max(45, Math.round(maxHp * Math.max(0.4, maxHpMult)));
    const regen = Math.max(0, (regenFlat + maxHp * regenPct) * Math.max(0, regenMult));

    state.stats = {
      dmgMult,
      cdrMult,
      moveSpeed,
      maxHp,
      armorDr: Math.min(0.72, armorDr),
      regen,
      critChance: Math.min(0.88, critChance),
      critMult,
      areaMult,
      statusMult,
      reactionDmgMult,
      pickupRadius,
      xpMult,
      xpLevelHealRatio,
      xpOverchargeDmg,
      luck,
      bossDmgMult,
      shieldDmgMult,
      evoDmgMult,
      vampBonus,
      critMark,
      critKillCdr,
      berserkScale,
      frenzyDmgMax,
      frenzyCritMax,
      grazeRadiusMult,
      grazeDmgBonus,
      executeDmgBonus,
      executeCdRefund,
      reactionChainAdd,
      skillCdMult,
      skillPowerMult,
      feverGainMult,
      feverDuration,
      projDmgMult,
      projSizeMult,
      projSpeedMult,
      meleeDmgMult,
      meleeAreaMult,
      meleeKnockMult,
      meleeLeech,
      aoeAreaMult,
      aoeDmgMult,
      summonDmgMult,
      summonCdMult,
      summonCountAdd,
      summonDurMult,
      summonCritAdd,
      elemDmgMult,
      resonanceTags,
      resonanceCount,
      resonanceBonus,
      weaponSlots,
      passiveSlots,
      evoPassiveDiscount,
      evoOverclockAmp,
      painDmgPerStack,
      painCritPerStack,
      enemyHpMult,
      enemySpdMult,
      enemyDmgMult,
      spawnMult
    };

    const p = state.player;
    const prevMax = p.maxHp || maxHp;
    p.maxHp = maxHp;
    if (maxHp > prevMax) {
      p.hp = Math.min(maxHp, p.hp + (maxHp - prevMax));
    } else if (p.hp > maxHp) {
      p.hp = maxHp;
    }

    if (lv('shield') > 0) {
      p.shieldMaxCd = Math.max(3.2, (13 - (lv('shield') - 1) * 1.8) * shieldCdMult);
      if (!p.shieldUnlocked) {
        p.shieldUnlocked = true;
        p.shieldReady = true;
        p.shieldCd = 0;
      }
    }

    // 장착된 액티브 스킬의 최대 쿨타임 갱신
    if (state.activeSkills) {
      for (const sk of state.activeSkills) {
        const def = SKILL_MAP[sk.id];
        if (def) {
          const minSkillCd = sk.id === 'sk_cryostop' ? 5.8 : 3.2;
          sk.maxCd = Math.max(minSkillCd, def.cd * cdrMult * skillCdMult);
        }
      }
    }

    syncDrones(state);
    syncWisps(state);
    syncSentinels(state);
    syncBats(state);
    if (state._boundPlayer) {
      state._boundPlayer.stats = state.stats;
    }
    recomputeTeamWorldMods(state);
  }

  function syncDrones(state) {
    const lv = state.upgrades.drone || 0;
    const extra = lv > 0 ? (state.stats.summonCountAdd || 0) + getOcCountAdd(state, 'drone') : 0;
    const targetCount = (state.evolutions.evo_swarm
      ? 5
      : (lv > 0 ? Math.min(4, 1 + Math.floor(lv / 2)) : 0)) + extra;
    while (state.drones.length < targetCount) {
      state.drones.push({
        angle: (Math.PI * 2 * state.drones.length) / Math.max(1, targetCount),
        x: state.player.x,
        y: state.player.y,
        fireCd: Math.random() * 0.25
      });
    }
    if (state.drones.length > targetCount) {
      state.drones.length = targetCount;
    }
  }

  function syncWisps(state) {
    if (!state.wisps) state.wisps = [];
    const lv = state.upgrades.wisp || 0;
    const isEvo = !!state.evolutions.evo_blizzard;
    const extra = lv > 0 ? (state.stats.summonCountAdd || 0) + getOcCountAdd(state, 'wisp') : 0;
    const targetCount = lv > 0
      ? (isEvo ? 3 : (1 + Math.floor(lv / 3))) + extra
      : 0;
    while (state.wisps.length < targetCount) {
      state.wisps.push({
        angle: (Math.PI * 2 * state.wisps.length) / Math.max(1, targetCount),
        x: state.player.x,
        y: state.player.y,
        fireCd: 0.18 + Math.random() * 0.30
      });
    }
    if (state.wisps.length > targetCount) {
      state.wisps.length = targetCount;
    }
  }

  function syncSentinels(state) {
    if (!state.sentinels) state.sentinels = [];
    const lv = state.upgrades.over_sentinel || 0;
    const isEvo = !!state.evolutions.evo_hyper_sentinel;
    const extra = lv > 0 ? (state.stats.summonCountAdd || 0) + getOcCountAdd(state, 'over_sentinel') : 0;
    const targetCount = lv > 0
      ? (isEvo ? 3 : (1 + Math.floor(lv / 3))) + extra
      : 0;
    while (state.sentinels.length < targetCount) {
      state.sentinels.push({
        angle: (Math.PI * 2 * state.sentinels.length) / Math.max(1, targetCount) + 0.5,
        x: state.player.x,
        y: state.player.y,
        fireCd: 0.25 + Math.random() * 0.35,
        boltCd: 0.8
      });
    }
    if (state.sentinels.length > targetCount) {
      state.sentinels.length = targetCount;
    }
  }

  function syncBats(state) {
    if (!state.bats) state.bats = [];
    const lv = state.upgrades.crimson_bat || 0;
    const isEvo = !!state.evolutions.evo_vampire_swarm;
    const extra = lv > 0 ? (state.stats.summonCountAdd || 0) + getOcCountAdd(state, 'crimson_bat') : 0;
    const targetCount = lv > 0
      ? (isEvo ? 6 : (1 + Math.floor((lv + 1) / 2))) + extra
      : 0;
    while (state.bats.length < targetCount) {
      state.bats.push({
        angle: (Math.PI * 2 * state.bats.length) / Math.max(1, targetCount),
        x: state.player.x,
        y: state.player.y,
        biteCd: 0.15 + Math.random() * 0.25
      });
    }
    if (state.bats.length > targetCount) {
      state.bats.length = targetCount;
    }
  }

  // =========================================================
  // 2. 상태이상 6종 & 원소 연쇄 반응 8종
  // =========================================================
  function triggerElementalReaction(state, enemy, reactId, chainDepth = 0, opts = {}) {
    if (!enemy || enemy.dead) return;
    if (!enemy.reactCd) enemy.reactCd = {};
    if ((enemy.reactCd[reactId] || 0) > 0) return;
    enemy.reactCd[reactId] = 0.85;

    const biomeGimmick = state.biome ? state.biome.gimmick : 'none';
    let biomeMult = 1.0;
    if (biomeGimmick === 'ice_slide' && (reactId === 'react_shatter' || reactId === 'react_cryoshock' || reactId === 'react_melt')) {
      biomeMult = 1.20;
    } else if (biomeGimmick === 'toxic_mist' && (reactId === 'react_combustion' || reactId === 'react_blight' || reactId === 'react_toxin_volt')) {
      biomeMult = 1.20;
    }

    const rMult = (state.stats.reactionDmgMult || 1) * biomeMult * (state.fever && state.fever.active > 0 ? 1.25 : 1);
    const rScale = rMult * 1.18;
    const area = state.stats.areaMult;
    const nextDepth = chainDepth + 1;
    let baseReactDmg = 0;

    // 피버 게이지 충전
    addFever(state, CONFIG.FEVER_REACTION_GAIN);

    if (state.isCoop && state.isHost && state.callbacks && state.callbacks.onNetReaction) {
      state.callbacks.onNetReaction(Math.round(enemy.x), Math.round(enemy.y), reactId);
    }

    if (reactId === 'react_overload') {
      // 1) 🔥 화상 + ⚡ 감전 -> 과부하 폭발 + 주변 화상 전이
      const blastR = 112 * area;
      const dmg = (56 + state.level * 5.5) * rScale;
      baseReactDmg = dmg;
      addEffect(state, { type: 'explosion', x: enemy.x, y: enemy.y, r: 12, maxR: blastR, color: '#ff9f1c', life: 0.30, maxLife: 0.30 });
      spawnParticles(state, enemy.x, enemy.y, '#ff9f1c', 10, 185);
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '과부하!', '#ff9f1c', 14, true);
      window.SoundEngine.play('explosion');
      for (const other of state.enemies) {
        if (!other.dead && distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          damageEnemy(state, other, dmg, { source: 'react_overload', isDot: true, skipDmgMult: true, color: '#ff9f1c', knockback: 36 });
          if (other !== enemy && !other.dead && nextDepth <= 2) {
            applyStatus(state, other, 'burn', 2.8, { dps: 12 * state.stats.dmgMult }, nextDepth);
          }
        }
      }
      if (enemy.status.burn) enemy.status.burn.time *= 0.45;
      if (enemy.status.shock) enemy.status.shock.time *= 0.45;
    } else if (reactId === 'react_combustion') {
      // 2) 🔥 화상 + ☠️ 중독 -> 맹독 연소
      const stacks = enemy.status.poison ? Math.max(1, enemy.status.poison.stacks) : 1;
      const burstDmg = (34 * stacks + 28 + state.level * 3.5) * rScale;
      baseReactDmg = burstDmg;
      const splashR = 88 * area;
      addEffect(state, { type: 'explosion', x: enemy.x, y: enemy.y, r: 10, maxR: splashR, color: '#a3e635', life: 0.28, maxLife: 0.28 });
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, `맹독 연소 x${stacks}!`, '#a3e635', 14, true);
      window.SoundEngine.play('explosion');
      damageEnemy(state, enemy, burstDmg, { source: 'react_combustion', isDot: true, skipDmgMult: true, color: '#a3e635' });
      for (const other of state.enemies) {
        if (other !== enemy && !other.dead && distSq(enemy.x, enemy.y, other.x, other.y) <= splashR * splashR) {
          damageEnemy(state, other, burstDmg * 0.55, { source: 'react_combustion', isDot: true, skipDmgMult: true, color: '#a3e635' });
        }
      }
      if (enemy.status.poison) enemy.status.poison.stacks = Math.max(1, Math.floor(stacks / 2));
    } else if (reactId === 'react_shatter') {
      // 3) ❄️ 냉기 + 💫 기절 -> 빙결 파쇄 + 6방향 얼음 파편
      const pctDmg = enemy.isBoss ? Math.min(520, enemy.maxHp * 0.038) : enemy.maxHp * 0.20;
      const dmg = (50 + state.level * 4 + pctDmg) * rMult;
      baseReactDmg = dmg;
      addEffect(state, { type: 'frost', x: enemy.x, y: enemy.y, r: 10, maxR: 78 * area, color: '#67e8f9', life: 0.26, maxLife: 0.26 });
      spawnParticles(state, enemy.x, enemy.y, '#67e8f9', 10, 175);
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '파쇄!', '#67e8f9', 15, true);
      window.SoundEngine.play('shatter');
      damageEnemy(state, enemy, dmg, { source: 'react_shatter', isDot: true, skipDmgMult: true, color: '#67e8f9' });

      for (let k = 0; k < 6; k++) {
        const a = (Math.PI * 2 * k) / 6 + Math.random() * 0.25;
        state.bullets.push({
          kind: 'shrapnel',
          source: 'react_shatter',
          skipDmgMult: true,
          x: enemy.x, y: enemy.y,
          vx: Math.cos(a) * 410, vy: Math.sin(a) * 410,
          r: 4, dmg: (22 + state.level * 2.5) * rScale,
          pierce: 2, life: 0.45, color: '#67e8f9', hitSet: new Set([enemy])
        });
      }
    } else if (reactId === 'react_superconduct') {
      // 4) ⚡ 감전 + 🎯 표식 -> 고압 연쇄 (4연쇄 + 감전 전이)
      const dmg = (48 + state.level * 4.5) * rScale;
      baseReactDmg = dmg;
      const visited = new Set([enemy]);
      const pts = [{ x: enemy.x, y: enemy.y }];
      let curr = enemy;
      for (let i = 0; i < 4; i++) {
        const next = findNearestEnemy(state, curr.x, curr.y, 240, visited);
        if (!next) break;
        visited.add(next);
        pts.push({ x: next.x, y: next.y });
        damageEnemy(state, next, dmg, { source: 'react_superconduct', isDot: true, skipDmgMult: true, color: '#f472b6' });
        if (!next.dead && nextDepth <= 2) {
          applyStatus(state, next, 'shock', 2.4, { dmg: 14 * state.stats.dmgMult }, nextDepth);
        }
        curr = next;
      }
      if (pts.length > 1) {
        addEffect(state, { type: 'lightning', points: pts, color: '#f472b6', width: 3.2, life: 0.20, maxLife: 0.20 });
        addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '고압 연쇄!', '#f472b6', 14, true);
        window.SoundEngine.play('thunder');
      }
    } else if (reactId === 'react_cryoshock') {
      // 5) ⚡ 감전 + ❄️ 냉기 -> 초전도 방전 (주변 표식 각인 -> 고압 연쇄 유도)
      const blastR = 115 * area;
      const dmg = (42 + state.level * 4) * rScale;
      baseReactDmg = dmg;
      addEffect(state, { type: 'frost', x: enemy.x, y: enemy.y, r: 14, maxR: blastR, color: '#93c5fd', life: 0.30, maxLife: 0.30 });
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '초전도!', '#93c5fd', 14, true);
      window.SoundEngine.play('thunder');
      for (const other of state.enemies) {
        if (!other.dead && distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          damageEnemy(state, other, dmg, { source: 'react_cryoshock', isDot: true, skipDmgMult: true, color: '#93c5fd' });
          if (!other.dead && nextDepth <= 2) {
            applyStatus(state, other, 'mark', 4.5, { bonus: 0.35 }, nextDepth);
          }
        }
      }
    } else if (reactId === 'react_melt') {
      // 6) 🔥 화상 + ❄️ 냉기 -> 열충격 융해 (융해 폭발 + 짧은 기절 -> 파쇄 유도)
      const blastR = 96 * area;
      const dmg = (62 + state.level * 5) * rScale;
      baseReactDmg = dmg;
      addEffect(state, { type: 'explosion', x: enemy.x, y: enemy.y, r: 10, maxR: blastR, color: '#fda4af', life: 0.28, maxLife: 0.28 });
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '융해!', '#fda4af', 15, true);
      window.SoundEngine.play('explosion');
      for (const other of state.enemies) {
        if (!other.dead && distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          damageEnemy(state, other, other === enemy ? dmg : dmg * 0.55, { source: 'react_melt', isDot: true, skipDmgMult: true, color: '#fda4af' });
        }
      }
      if (!enemy.dead && nextDepth <= 2) {
        applyStatus(state, enemy, 'stun', 0.65, {}, nextDepth);
      }
    } else if (reactId === 'react_blight') {
      // 7) ☠️ 중독 + 🎯 표식 -> 신경 붕괴 (독소 폭발 + 주변 맹독 2중첩 확산)
      const blastR = 110 * area;
      const dmg = (54 + state.level * 4.8) * rScale;
      baseReactDmg = dmg;
      addEffect(state, { type: 'ring', x: enemy.x, y: enemy.y, r: 12, maxR: blastR, color: '#c084fc', life: 0.30, maxLife: 0.30 });
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '신경 붕괴!', '#c084fc', 14, true);
      window.SoundEngine.play('crit');
      damageEnemy(state, enemy, dmg, { source: 'react_blight', isDot: true, skipDmgMult: true, color: '#c084fc' });
      for (const other of state.enemies) {
        if (other !== enemy && !other.dead && distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          damageEnemy(state, other, dmg * 0.45, { source: 'react_blight', isDot: true, skipDmgMult: true, color: '#c084fc' });
          if (!other.dead && nextDepth <= 2) {
            applyStatus(state, other, 'poison', 4.0, { dps: 10 * state.stats.dmgMult }, nextDepth);
            applyStatus(state, other, 'poison', 4.0, { dps: 10 * state.stats.dmgMult }, nextDepth + 1);
          }
        }
      }
    } else if (reactId === 'react_toxin_volt') {
      // 8) ☠️ 중독 + ⚡ 감전 -> 부식 방전 (적 실드 대폭 붕괴 + 광역 부식 링)
      const blastR = 118 * area;
      const dmg = (48 + state.level * 4.5) * rScale;
      baseReactDmg = dmg;
      addEffect(state, { type: 'ring', x: enemy.x, y: enemy.y, r: 12, maxR: blastR, color: '#34d399', life: 0.28, maxLife: 0.28 });
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '부식 방전!', '#34d399', 14, true);
      window.SoundEngine.play('thunder');
      for (const other of state.enemies) {
        if (!other.dead && distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          if ((other.shield || 0) > 0) {
            other.shield = Math.max(0, other.shield - dmg * 2.2);
          }
          damageEnemy(state, other, dmg, { source: 'react_toxin_volt', isDot: true, skipDmgMult: true, color: '#34d399' });
        }
      }
    }

    // ⚗️ 연쇄 반응기(chain_reactor) + 💎 프리즘 코어(relic_prismatic): 반경 160px 내 다른 적에게 55% 연쇄 충격파 전파
    const crLv = state.upgrades.chain_reactor || 0;
    const echoMax = (crLv > 0 ? (1 + Math.floor(crLv / 2)) : 0) + (state.stats.reactionChainAdd || 0);
    if (echoMax > 0 && !opts.isChainEcho && baseReactDmg > 0) {
      const echoR2 = 160 * 160;
      const candidates = [];
      for (let i = 0; i < state.enemies.length; i++) {
        const other = state.enemies[i];
        if (other === enemy || other.dead || (other.invulnTimer || 0) > 0) continue;
        const d2 = distSq(enemy.x, enemy.y, other.x, other.y);
        if (d2 <= echoR2) candidates.push({ e: other, d2 });
      }
      candidates.sort((a, b) => a.d2 - b.d2);
      const echoDmg = baseReactDmg * 0.55;
      const count = Math.min(echoMax, candidates.length);
      for (let i = 0; i < count; i++) {
        const target = candidates[i].e;
        damageEnemy(state, target, echoDmg, {
          source: 'chain_reactor',
          isDot: true,
          skipDmgMult: true,
          isChainEcho: true,
          color: '#e879f9'
        });
        addEffect(state, {
          type: 'lightning',
          points: [{ x: enemy.x, y: enemy.y }, { x: target.x, y: target.y }],
          color: '#e879f9', width: 2.2, life: 0.16, maxLife: 0.16
        });
      }
    }

    return !!REACTION_MAP[reactId];
  }

  function applyStatus(state, enemy, type, duration, extra = {}, chainDepth = 0) {
    if (!enemy || enemy.dead) return;
    if (!enemy.status) enemy.status = {};

    // 실드 보유 적은 기절 면역
    if (type === 'stun' && (enemy.shield || 0) > 0) return;

    const meta = STATUS_META[type];
    const stMult = state ? state.stats.statusMult : 1;
    const dur = (duration || (meta ? meta.duration : 3.0)) * stMult;

    const casterId = (state && state._boundPlayer) ? state._boundPlayer.id : (state ? (state.localPlayerId || 0) : 0);
    if (type === 'stun' && enemy.isBoss) {
      enemy.status.stun = Math.max(enemy.status.stun || 0, dur * 0.30);
    } else if (type === 'poison') {
      const cur = enemy.status.poison || { time: 0, stacks: 0, dps: 0, ownerId: casterId };
      cur.time = Math.max(cur.time, dur);
      cur.stacks = Math.min(STATUS_META.poison.maxStacks, cur.stacks + 1);
      cur.dps = Math.max(cur.dps, (extra.dps || 6) * stMult);
      cur.ownerId = casterId;
      enemy.status.poison = cur;
    } else if (type === 'burn') {
      const cur = enemy.status.burn || { time: 0, dps: 0, ownerId: casterId };
      cur.time = Math.max(cur.time, dur);
      cur.dps = Math.max(cur.dps, (extra.dps || 10) * stMult);
      cur.ownerId = casterId;
      enemy.status.burn = cur;
    } else if (type === 'shock') {
      const cur = enemy.status.shock || { time: 0, tick: 0.4, dmg: 0, ownerId: casterId };
      cur.time = Math.max(cur.time, dur);
      cur.dmg = Math.max(cur.dmg, (extra.dmg || 10) * stMult);
      cur.ownerId = casterId;
      enemy.status.shock = cur;
    } else if (type === 'mark') {
      const cur = enemy.status.mark || { time: 0, bonus: 0.30 };
      cur.time = Math.max(cur.time, dur);
      cur.bonus = Math.max(cur.bonus, extra.bonus || 0.30);
      enemy.status.mark = cur;
    } else if (type === 'stun') {
      enemy.status.stun = Math.max(enemy.status.stun || 0, dur);
    } else if (type === 'slow') {
      enemy.status.slow = Math.max(enemy.status.slow || 0, dur);
      if (extra && extra.slowMult) {
        enemy.status.slowMult = Math.min(enemy.status.slowMult || 1, extra.slowMult);
      }
    }

    // 원소 연쇄 반응 8종 체크 (최대 연쇄 깊이 2로 무한 루프 방지)
    if (!state || chainDepth > 2) return;
    const s = enemy.status;
    const hasBurn = !!(s.burn && s.burn.time > 0);
    const hasShock = !!(s.shock && s.shock.time > 0);
    const hasPoison = !!(s.poison && s.poison.time > 0);
    const hasMark = !!(s.mark && s.mark.time > 0);
    const hasSlow = !!(s.slow && s.slow > 0);
    const hasStun = !!(s.stun && s.stun > 0);

    if ((type === 'burn' || type === 'shock') && hasBurn && hasShock) {
      triggerElementalReaction(state, enemy, 'react_overload', chainDepth);
    }
    if ((type === 'burn' || type === 'poison') && hasBurn && hasPoison && !enemy.dead) {
      triggerElementalReaction(state, enemy, 'react_combustion', chainDepth);
    }
    if ((type === 'slow' || type === 'stun') && hasSlow && hasStun && !enemy.dead) {
      triggerElementalReaction(state, enemy, 'react_shatter', chainDepth);
    }
    if ((type === 'shock' || type === 'mark') && hasShock && hasMark && !enemy.dead) {
      triggerElementalReaction(state, enemy, 'react_superconduct', chainDepth);
    }
    if ((type === 'shock' || type === 'slow') && hasShock && hasSlow && !enemy.dead) {
      triggerElementalReaction(state, enemy, 'react_cryoshock', chainDepth);
    }
    if ((type === 'burn' || type === 'slow') && hasBurn && hasSlow && !enemy.dead) {
      triggerElementalReaction(state, enemy, 'react_melt', chainDepth);
    }
    if ((type === 'poison' || type === 'mark') && hasPoison && hasMark && !enemy.dead) {
      triggerElementalReaction(state, enemy, 'react_blight', chainDepth);
    }
    if ((type === 'poison' || type === 'shock') && hasPoison && hasShock && !enemy.dead) {
      triggerElementalReaction(state, enemy, 'react_toxin_volt', chainDepth);
    }
  }

  function tryApplyCoreStatuses(state, enemy) {
    const u = state.upgrades;
    if (u.st_burn > 0 && Math.random() < 0.25 + u.st_burn * 0.10) {
      applyStatus(state, enemy, 'burn', 3.5, { dps: (8 + u.st_burn * 6) * state.stats.dmgMult });
    }
    if (u.st_shock > 0 && Math.random() < 0.24 + u.st_shock * 0.10) {
      applyStatus(state, enemy, 'shock', 3.0, { dmg: (10 + u.st_shock * 7) * state.stats.dmgMult });
    }
    if (u.st_poison > 0 && Math.random() < 0.30 + u.st_poison * 0.10) {
      applyStatus(state, enemy, 'poison', 4.5, { dps: (5 + u.st_poison * 4) * state.stats.dmgMult });
    }
    if (u.st_mark > 0 && Math.random() < 0.28 + u.st_mark * 0.10) {
      applyStatus(state, enemy, 'mark', 5.0, { bonus: 0.25 + u.st_mark * 0.05 });
    }
    if (u.st_stun > 0 && Math.random() < 0.10 + u.st_stun * 0.04) {
      applyStatus(state, enemy, 'stun', 0.65 + u.st_stun * 0.15);
    }
    if (u.st_slow > 0 && Math.random() < 0.26 + u.st_slow * 0.08) {
      applyStatus(state, enemy, 'slow', 2.5);
    }
  }

  function isInsidePhoenixWake(state, x, y, extraR = 0) {
    if (!state.zones || !state.zones.length) return false;
    for (let i = 0; i < state.zones.length; i++) {
      const z = state.zones[i];
      if (z.type !== 'phoenix_wake') continue;
      const rr = z.r + extraR;
      if (distSq(x, y, z.x, z.y) <= rr * rr) return true;
    }
    return false;
  }

  function tryPhoenixHeal(state, chance) {
    if (!state.evolutions || !state.evolutions.evo_phoenix_wake) return false;
    const p = state.player;
    if (!p || p.hp >= p.maxHp) return false;
    if ((state.phoenixHealBudget || 0) < 2) return false;
    if (Math.random() >= chance) return false;
    state.phoenixHealBudget -= 2;
    p.hp = Math.min(p.maxHp, p.hp + 2);
    addFloatText(state, p.x, p.y - 22, '+2', '#7dd3fc', 11);
    return true;
  }

  // =========================================================
  // 3. 적 피해 · 실드 흡수 · 타격감 · 사망 처리
  // =========================================================
  function damageEnemy(state, enemy, rawDmg, opts = {}) {
    if (!enemy || enemy.dead) return false;
    if ((enemy.invulnTimer || 0) > 0) return false;
    if (opts && opts.ownerId !== undefined) {
      const owner = getPlayerById(state, opts.ownerId);
      if (owner && state._boundPlayer !== owner) {
        return withPlayerContext(state, owner, () => damageEnemy(state, enemy, rawDmg, { ...opts, ownerId: undefined }));
      }
    }

    const stats = state.stats;
    const feverDmg = state.fever && state.fever.active > 0 ? 1.25 : 1.0;
    const srcTags = getSourceTags(opts.source);
    const isMeleeSrc = srcTags.includes('melee');
    let tagMult = 1.0;
    let tagCritAdd = 0;
    if (!opts.skipDmgMult && srcTags.length > 0) {
      if (srcTags.includes('projectile')) tagMult *= (stats.projDmgMult || 1);
      if (isMeleeSrc) {
        tagMult *= (stats.meleeDmgMult || 1);
        tagCritAdd += 0.05; // v6.992 근접 고유 메리트: 치명타 +5%
      }
      if (srcTags.includes('aoe')) tagMult *= (stats.aoeDmgMult || 1);
      if (srcTags.includes('summon')) {
        tagMult *= (stats.summonDmgMult || 1);
        tagCritAdd += (stats.summonCritAdd || 0);
      }
      if (srcTags.includes('fire') || srcTags.includes('volt') || srcTags.includes('ice') || srcTags.includes('poison')) {
        tagMult *= (stats.elemDmgMult || 1);
      }
      // 🧬 공명 매트릭스: 최다 보유 역할 태그 무기 피해 보너스 (무기당 1회)
      if ((stats.resonanceBonus || 0) > 0 && stats.resonanceTags && stats.resonanceTags.length > 0) {
        if (stats.resonanceTags.some(rt => srcTags.includes(rt))) {
          tagMult *= (1 + stats.resonanceBonus);
        }
      }
    }

    let dmg = rawDmg * (opts.skipDmgMult ? 1 : stats.dmgMult * tagMult) * feverDmg;

    // v6.995 진화 3택 오버클럭 보정 (B: 극딜 / elem: 동일 원소 극대화 + 이종 원소 이중 속성)
    const ocWpnId = !opts.isDot ? resolveWeaponIdFromSource(opts.source) : null;
    const oc = ocWpnId ? getWeaponOverclock(state, ocWpnId) : null;
    const ocAmp = getOcAmp(state);
    let ocCritAdd = 0;
    let ocCritDmgAdd = 0;
    if (oc && oc.route === 'B') {
      const bDef = OVERCLOCK_DEFS.B;
      ocCritAdd = (bDef.critAdd || 0.16) * ocAmp;
      ocCritDmgAdd = (bDef.critDmgAdd || 0.35) * ocAmp;
      if (enemy.isBoss || enemy.isElite || (enemy.shield || 0) > 0) {
        dmg *= (1 + (bDef.bossDmgAdd || 0.25) * ocAmp);
      }
    } else if (oc && oc.route === 'elem' && oc.elem && ELEMENT_INFUSE_META && ELEMENT_INFUSE_META[oc.elem]) {
      const em = ELEMENT_INFUSE_META[oc.elem];
      if (srcTags.includes(em.tag)) {
        dmg *= (1 + 0.20 * ocAmp);
      }
    }

    // 💢 고통 전환기(pain_converter): 피격·자해로 체력 감소 시 4.5초 폭주 스택
    const painActiveStacks = ((state.player.painTimer || 0) > 0 && (state.player.painStacks || 0) > 0) ? state.player.painStacks : 0;
    if (painActiveStacks > 0 && (stats.painDmgPerStack || 0) > 0) {
      dmg *= (1 + painActiveStacks * stats.painDmgPerStack);
    }

    if (enemy.isBoss || enemy.isElite) {
      dmg *= stats.bossDmgMult;
    }
    // 👑 거신 학살자 & 근접 실드 파괴 보너스 (+18%) & 레이저 실드 보너스 (+25%)
    if ((enemy.shield || 0) > 0) {
      if ((stats.shieldDmgMult || 1) > 1) dmg *= stats.shieldDmgMult;
      if (!opts.skipDmgMult && isMeleeSrc) dmg *= 1.18;
      if (!opts.skipDmgMult && (opts.source === 'laser' || opts.source === 'evo_hyperbeam')) dmg *= 1.25;
    }
    // 🔥 배수진의 각오: 현재 HP 50% 이하 실시간 판정 -> 모든 피해 +45%
    if (state.curses && state.curses.curse_last_stand && state.player.hp <= state.player.maxHp * 0.5) {
      dmg *= 1.45;
    }
    // 🩸 크림슨 고유 특성: 잃은 체력 비례 광폭화 (HP 30% 이하에서 공격력 최대 +45%)
    const berserkRatio = getBerserkRatio(state);
    if (berserkRatio > 0) {
      dmg *= (1 + berserkRatio * 0.45);
    }
    // 🔥 광전사 코어(blood_frenzy) 패시브: 잃은 체력 비례 공격력 & 치명타 증가
    const missingNorm = clamp(Math.max(0, (state.player.maxHp || CONFIG.PLAYER_BASE_HP) - state.player.hp) / Math.max(1, state.player.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
    if ((stats.frenzyDmgMax || 0) > 0 && missingNorm > 0) {
      dmg *= (1 + missingNorm * stats.frenzyDmgMax);
    }
    // 💨 위상 회피기(evasion_thruster): 그레이즈 후 2.5초간 공격력 증가
    if ((state.player.grazeDmgTimer || 0) > 0 && (stats.grazeDmgBonus || 0) > 0) {
      dmg *= (1 + stats.grazeDmgBonus);
    }
    // 💎 경험치 증폭기(xpamp): 레벨업 후 6초간 공격력 과충전
    if ((state.player.xpOverchargeTimer || 0) > 0 && (stats.xpOverchargeDmg || 0) > 0) {
      dmg *= (1 + stats.xpOverchargeDmg);
    }
    // 💀 처형 모듈(execute_module): 체력 40% 이하 적에게 추가 피해
    if ((stats.executeDmgBonus || 0) > 0 && enemy.hp <= (enemy.maxHp || 1) * 0.40) {
      dmg *= (1 + stats.executeDmgBonus);
    }

    const burstCritAdd = (state.player.overdriveBurstTimer || 0) > 0 ? 0.35 : 0;
    const frenzyCritAdd = (stats.frenzyCritMax || 0) * missingNorm;
    const painCritAdd = painActiveStacks * (stats.painCritPerStack || 0);
    let isCrit = false;
    if (!opts.noCrit && Math.random() < stats.critChance + (opts.bonusCrit || 0) + tagCritAdd + burstCritAdd + frenzyCritAdd + painCritAdd + ocCritAdd) {
      isCrit = true;
      dmg *= (stats.critMult + ocCritDmgAdd);
    }

    if (enemy.status && enemy.status.mark && enemy.status.mark.time > 0) {
      dmg *= (1 + enemy.status.mark.bonus);
    }

    dmg *= (CONFIG.GLOBAL_DMG_MULT || 1);

    // v6.991 보스 전용 적응형 장갑 & 초당 폭딜 소프트 감쇠 (잡몹 호쾌함 100% 유지)
    if (enemy.isBoss) {
      if ((enemy.bossArmor || 0) > 0) {
        dmg *= (1 - enemy.bossArmor);
      }
      const nowT = state.elapsed || 0;
      if (enemy._dpsWinStart === undefined || nowT - enemy._dpsWinStart >= 1.0) {
        enemy._dpsWinStart = nowT;
        enemy._dpsWinDmg = 0;
      }
      const burstCap = Math.max(100, (enemy.maxHp || 1000) * (enemy.burstCapRatio || CONFIG.BOSS_BURST_CAP_RATIO || 0.075));
      const overflowMult = CONFIG.BOSS_BURST_OVERFLOW_MULT || 0.30;
      const prevWin = enemy._dpsWinDmg || 0;
      if (prevWin >= burstCap) {
        dmg *= overflowMult;
      } else if (prevWin + dmg > burstCap) {
        dmg = (burstCap - prevWin) + (prevWin + dmg - burstCap) * overflowMult;
      }
      enemy._dpsWinDmg = prevWin + dmg;
    }

    dmg = Math.max(1, Math.round(dmg));
    enemy.hitFlash = 0.12;
    enemy.hitScale = isCrit ? 1.26 : 1.15;

    recordDamage(state, opts.source || 'pulse', dmg);

    if ((enemy.shield || 0) > 0) {
      enemy.shield -= dmg;
      addFloatText(state, enemy.x, enemy.y - enemy.r, `${dmg}`, '#7dd3fc', isCrit ? 14 : 11, isCrit, { isNormalDmg: !isCrit });
      spawnDirectionalSparks(state, enemy.x, enemy.y, Math.atan2(enemy.y - state.player.y, enemy.x - state.player.x), '#38bdf8', 3);
      if (enemy.shield <= 0) {
        enemy.shield = 0;
        addEffect(state, { type: 'ring', x: enemy.x, y: enemy.y, r: enemy.r, maxR: enemy.r + 36, color: '#38bdf8', life: 0.26, maxLife: 0.26 });
        addFloatText(state, enemy.x, enemy.y - enemy.r - 14, 'SHIELD BREAK!', '#38bdf8', 13, true);
        window.SoundEngine.play('shield');
      } else if (!opts.isDot) {
        window.SoundEngine.play('hit');
      }
      if (!opts.isDot) {
        tryApplyCoreStatuses(state, enemy);
        if (isCrit && (stats.critMark || 0) > 0 && !enemy.dead) {
          applyStatus(state, enemy, 'mark', 3.0, { bonus: 0.30 });
        }
      }
      return false;
    }

    enemy.hp -= dmg;

    if (!opts.isDot) {
      tryApplyCoreStatuses(state, enemy);
      // 🎯 데드아이 고유 특성: 치명타 적중 시 대상에게 약점 표식 부여 (+30% 받는 피해)
      if (isCrit && (stats.critMark || 0) > 0 && !enemy.dead) {
        applyStatus(state, enemy, 'mark', 3.0, { bonus: 0.30 });
      }
      window.SoundEngine.play(isCrit ? 'crit' : 'hit');
      if (isCrit) {
        spawnDirectionalSparks(state, enemy.x, enemy.y, Math.atan2(enemy.y - state.player.y, enemy.x - state.player.x), '#ffd166', 4);
        if ((state.hitstopCd || 0) <= 0) {
          state.hitstop = 0.024;
          state.hitstopCd = 0.30;
        }
      }
    }

    if (opts.forceStatus) {
      applyStatus(state, enemy, opts.forceStatus, opts.statusDur, opts.statusExtra);
    }

    // ⚗️ v6.995 진화 원소 주입 공통 템플릿 4종 (동일 원소 2배 / 이종 원소 이중 속성 자가 반응)
    if (!opts.isDot && oc && oc.route === 'elem' && oc.elem && ELEMENT_INFUSE_META && ELEMENT_INFUSE_META[oc.elem] && !enemy.dead) {
      const em = ELEMENT_INFUSE_META[oc.elem];
      const sameElem = srcTags.includes(em.tag);
      const hasAnyNativeElem = srcTags.some(tg => tg === 'fire' || tg === 'volt' || tg === 'ice' || tg === 'poison');
      const coreLv = (state.upgrades && state.upgrades[em.coreId]) || 1;
      const elemScale = sameElem ? (2.0 + (ocAmp - 1) * 1.0) : (hasAnyNativeElem ? (1.0 + (ocAmp - 1) * 1.0) : (1.35 + (ocAmp - 1) * 0.35));
      if (oc.elem === 'burn') {
        applyStatus(state, enemy, 'burn', 4.0, { dps: (22 + coreLv * 8) * state.stats.dmgMult * elemScale });
      } else if (oc.elem === 'shock') {
        applyStatus(state, enemy, 'shock', 3.4, { dmg: (24 + coreLv * 8) * state.stats.dmgMult * elemScale });
      } else if (oc.elem === 'slow') {
        applyStatus(state, enemy, 'slow', 3.6, { slowMult: sameElem ? 0.30 : 0.42 });
        if (sameElem && !enemy.isBoss && Math.random() < 0.16) {
          applyStatus(state, enemy, 'stun', 0.55);
        }
      } else if (oc.elem === 'poison') {
        const pDps = (10 + coreLv * 5) * state.stats.dmgMult * elemScale;
        applyStatus(state, enemy, 'poison', 4.8, { dps: pDps });
        if (sameElem && !enemy.dead) {
          applyStatus(state, enemy, 'poison', 4.8, { dps: pDps });
        }
      }
      if (Math.random() < 0.32 && state.particles.length < 245) {
        spawnParticles(state, enemy.x, enemy.y, em.color, 2, 85);
      }
    }

    const txtColor = isCrit ? '#ffd166' : (opts.color || '#ffffff');
    addFloatText(state, enemy.x, enemy.y - enemy.r, isCrit ? `${dmg}!` : `${dmg}`, txtColor, isCrit ? 15 : 12, isCrit, { isNormalDmg: !isCrit });

    if (opts.knockback && !enemy.isBoss) {
      let kb = opts.knockback * (srcTags.includes('melee') ? (stats.meleeKnockMult || 1) : 1);
      // v6.992 연속 넉백 점감: 0.22초 내 재넉백은 25% 효율로 감쇠 (다단 히트 무한 벽치기 방지)
      const nowKb = state.elapsed || 0;
      if (!opts.ignoreKbDamp) {
        if ((enemy._kbResistUntil || 0) > nowKb) {
          kb *= 0.25;
        } else {
          enemy._kbResistUntil = nowKb + 0.22;
        }
      }
      const a = Math.atan2(enemy.y - state.player.y, enemy.x - state.player.x);
      enemy.x = clamp(enemy.x + Math.cos(a) * kb, 20, CONFIG.WORLD_SIZE - 20);
      enemy.y = clamp(enemy.y + Math.sin(a) * kb, 20, CONFIG.WORLD_SIZE - 20);
    }

    // 🦇 블러드 리퍼 v6.993: HP 55% 이하 저체력 구간에서만 타격 시 소량 흡혈 (풀피 무한 안주 방지)
    if (opts.source === 'evo_blood_reaper' && !opts.isDot) {
      if ((state.player._reaperHealCd || 0) <= 0 && state.player.hp <= (state.player.maxHp || 100) * 0.55) {
        state.player._reaperHealCd = 0.55;
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + 1.5);
      }
    }

    // 🛡️ 이지스 고유 특성: 보스 근접 타격 시 1.2초마다 HP +2 흡수
    if (!opts.isDot && (stats.meleeLeech || 0) > 0 && isMeleeSrc && enemy.isBoss) {
      if ((state.player._meleeBossHealCd || 0) <= 0 && state.player.hp < state.player.maxHp) {
        state.player._meleeBossHealCd = 1.2;
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + 2);
        addFloatText(state, state.player.x, state.player.y - 18, '+2', '#38bdf8', 11);
      }
    }

    // ☣️ 역병 폭주(sk_plague) 4초 흡혈 버프: 맹독 보스 타격 시 소량 흡수
    if ((state.player.plagueLeechTimer || 0) > 0 && enemy.isBoss && enemy.status && enemy.status.poison && enemy.status.poison.time > 0) {
      if ((state.player._plagueHitCd || 0) <= 0) {
        state.player._plagueHitCd = 0.22;
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + Math.max(1.5, state.player.maxHp * 0.008));
      }
    }

    // 🎇 분열탄(Shrapnel) / 연쇄 파편(evo_nova_frag) 보스·엘리트 타격 카운터 보조 발동
    if (!opts.isDot && (enemy.isBoss || enemy.isElite) && !opts.isShrapnelProc && opts.source !== 'shrapnel' && opts.source !== 'evo_nova_frag') {
      const shrapLv = state.upgrades.shrapnel || 0;
      if (shrapLv > 0) {
        const isEvoFrag = !!state.evolutions.evo_nova_frag;
        const reqHits = isEvoFrag ? 5 : 8;
        enemy._shrapHits = (enemy._shrapHits || 0) + 1;
        if (enemy._shrapHits >= reqHits) {
          enemy._shrapHits = 0;
          spawnShrapnelBurst(state, enemy, shrapLv, isEvoFrag, -1);
          const procDmg = isEvoFrag ? 74 : Math.round((14 + shrapLv * 7) * 1.5);
          damageEnemy(state, enemy, procDmg, {
            source: isEvoFrag ? 'evo_nova_frag' : 'shrapnel',
            color: '#fb923c',
            isShrapnelProc: true
          });
          if (enemy.dead) return true;
        }
      }
    }

    if (enemy.hp <= 0) {
      // v6.991 다중 페이즈 보스(60스테이지 2페이즈 · 80스테이지 히든 3페이즈) 브레이크 게이트
      if (enemy.isBoss && (enemy.phase || 1) < (enemy.maxPhase || 1)) {
        triggerBossPhaseTransition(state, enemy);
        return false;
      }
      if ((opts.source === 'lance' || opts.source === 'evo_blood_reaper') && (state.player._lanceKillHealCd || 0) <= 0) {
        state.player._lanceKillHealCd = 0.25;
        const heal = opts.source === 'evo_blood_reaper' ? 2.5 : 1.8;
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
      }
      if ((state.player.plagueLeechTimer || 0) > 0 && enemy.status && enemy.status.poison && enemy.status.poison.time > 0) {
        const heal = Math.max(2, Math.round(state.player.maxHp * 0.02));
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
      }
      if (opts.source === 'evo_rail_cannon' && state.timers && (state.timers.rail_sniper || 0) > 0 && !state.timers._railRefunded) {
        state.timers._railRefunded = true;
        state.timers.rail_sniper *= 0.60;
      }
      // 🎯 데드아이 고유 특성: 치명타 처치 시 대기 중인 모든 무기 쿨타임 22% 즉시 단축 (내부 쿨 0.5초)
      if (isCrit && (stats.critKillCdr || 0) > 0 && (state.player._deadeyeCdrCd || 0) <= 0 && state.timers) {
        state.player._deadeyeCdrCd = 0.50;
        for (const tk of Object.keys(state.timers)) {
          if (tk.startsWith('_')) continue;
          if (typeof state.timers[tk] === 'number' && state.timers[tk] > 0) {
            state.timers[tk] *= 0.78;
          }
        }
      }
      handleEnemyDeath(state, enemy, opts);
      return true;
    }
    return false;
  }

  function spawnShrapnelBurst(state, enemy, shrapLv, isEvoFrag, depth = -1) {
    if (shrapLv <= 0 || state.bullets.length >= 240) return;
    const pierceBonus = state.upgrades.pierce || 0;
    const pSpeed = state.stats.projSpeedMult || 1;
    const pSize = state.stats.projSizeMult || 1;
    const baseAngle = Math.random() * Math.PI * 2;

    if (isEvoFrag) {
      if (depth < 0) {
        // 1차 대형 관통 파편 8발 (fragDepth: 0)
        for (let i = 0; i < 8; i++) {
          const a = baseAngle + (Math.PI * 2 * i) / 8;
          state.bullets.push({
            kind: 'shrapnel',
            source: 'evo_nova_frag',
            fragDepth: 0,
            x: enemy.x, y: enemy.y,
            vx: Math.cos(a) * 435 * pSpeed, vy: Math.sin(a) * 435 * pSpeed,
            r: 5.0 * pSize, dmg: 46,
            pierce: 3 + Math.floor(pierceBonus / 2),
            life: 0.56, color: '#fb923c', hitSet: new Set([enemy])
          });
        }
      } else if (depth === 0) {
        // 2차 소형 파편 4발 (fragDepth: 1 — 3차 분열 차단)
        for (let i = 0; i < 4; i++) {
          const a = baseAngle + (Math.PI * 2 * i) / 4;
          state.bullets.push({
            kind: 'shrapnel',
            source: 'evo_nova_frag',
            fragDepth: 1,
            x: enemy.x, y: enemy.y,
            vx: Math.cos(a) * 380 * pSpeed, vy: Math.sin(a) * 380 * pSpeed,
            r: 3.4 * pSize, dmg: 26,
            pierce: 1 + Math.floor(pierceBonus / 2),
            life: 0.38, color: '#fde047', hitSet: new Set([enemy])
          });
        }
      }
    } else {
      const count = 3 + shrapLv;
      for (let i = 0; i < count; i++) {
        const a = baseAngle + (Math.PI * 2 * i) / count;
        state.bullets.push({
          kind: 'shrapnel',
          source: 'shrapnel',
          x: enemy.x, y: enemy.y,
          vx: Math.cos(a) * 395 * pSpeed, vy: Math.sin(a) * 395 * pSpeed,
          r: 3.5 * pSize, dmg: 14 + shrapLv * 7,
          pierce: 1 + Math.floor(shrapLv / 2) + Math.floor(pierceBonus / 2),
          life: 0.48, color: '#fb923c', hitSet: new Set([enemy])
        });
      }
    }
  }

  function handleEnemyDeath(state, enemy, killOpts = {}) {
    if (enemy.dead) return;
    enemy.dead = true;

    if (enemy.isDecoy) {
      spawnParticles(state, enemy.x, enemy.y, '#c084fc', 10, 150);
      return;
    }

    state.kills++;
    if (state._boundPlayer) {
      state._boundPlayer.kills = (state._boundPlayer.kills || 0) + 1;
    }
    state.combo.count = Math.min(CONFIG.COMBO_MAX, state.combo.count + 1);
    state.combo.timer = CONFIG.COMBO_DURATION;

    spawnParticles(state, enemy.x, enemy.y, enemy.color, enemy.isBoss ? 34 : 8, enemy.isBoss ? 270 : 140);
    window.SoundEngine.play(enemy.isBoss ? 'explosion' : 'kill');
    // v6.1 최적화: 개별 kill Broadcast 제거 (참가자 클라이언트가 스냅샷에서 사라진 eid로 로컬 사망 이펙트 직접 생성)

    // 분열탄(Shrapnel) / 연쇄 파편(evo_nova_frag)
    const shrapLv = state.upgrades.shrapnel || 0;
    if (shrapLv > 0) {
      const depth = killOpts && killOpts.fragDepth !== undefined ? killOpts.fragDepth : -1;
      spawnShrapnelBurst(state, enemy, shrapLv, !!state.evolutions.evo_nova_frag, depth);
    }

    // 피닉스 웨이크 청백색 불꽃 장판 위 적 처치 시 확률 회복
    if (state.evolutions.evo_phoenix_wake && isInsidePhoenixWake(state, enemy.x, enemy.y, enemy.r)) {
      tryPhoenixHeal(state, 0.45);
    }

    // 🛡️ 이지스 고유 특성: 근접 처치 시 20% 확률로 HP +2 흡수 (0.35초 쿨다운)
    if ((state.stats.meleeLeech || 0) > 0 && killOpts && getSourceTags(killOpts.source).includes('melee')) {
      if ((state.player._meleeKillHealCd || 0) <= 0 && state.player.hp < state.player.maxHp && Math.random() < 0.20) {
        state.player._meleeKillHealCd = 0.35;
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + 2);
        addFloatText(state, state.player.x, state.player.y - 18, '+2', '#38bdf8', 11);
      }
    }

    // 💀 처형 모듈(execute_module): 처치 시 액티브 스킬 쿨타임 단축 (0.35초 내부 쿨)
    if ((state.stats.executeCdRefund || 0) > 0 && (state.player._execCdRefundCd || 0) <= 0 && state.activeSkills) {
      state.player._execCdRefundCd = 0.35;
      for (const sk of state.activeSkills) {
        if (sk.cd > 0) sk.cd = Math.max(0, sk.cd - state.stats.executeCdRefund);
      }
    }

    // 흡혈 탄환 & 진홍 심장 & 배수진의 각오(HP 50% 이하 +6%) — 0.22초 내부 쿨다운으로 웨이브 불사 방지
    const vampLv = state.upgrades.vamp || 0;
    const lastStandVamp = (state.curses && state.curses.curse_last_stand && state.player.hp <= state.player.maxHp * 0.5) ? 0.06 : 0;
    const vampChance = (vampLv > 0 ? (0.08 + vampLv * 0.05) : 0) + (state.stats.vampBonus || 0) + lastStandVamp;
    if (vampChance > 0 && (state.player._vampHealCd || 0) <= 0 && Math.random() < vampChance) {
      state.player._vampHealCd = 0.22;
      const heal = 2.5 + vampLv * 1.4 + (state.relics.relic_vamp_heart || 0) * 2;
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
      addFloatText(state, state.player.x, state.player.y - 18, `+${Math.round(heal)}`, '#4ade80', 12);
    }

    // 슬라임 / 군체 분열기 분열
    const def = ENEMIES[enemy.type];
    if (def && def.splits > 0) {
      const childKey = def.splitType || 'mini';
      const childDef = ENEMIES[childKey] || ENEMIES.mini;
      const scale = window.GAME_DATA.getTimeScaling(state.elapsed, state.diffId, state.stage);
      const activeCnt = Math.max(1, Math.min(CONFIG.COOP_MAX_PLAYERS, getActivePlayers(state).length));
      const coopSc = (CONFIG.COOP_SCALING && CONFIG.COOP_SCALING[activeCnt]) || CONFIG.COOP_SCALING[1];
      const worldMods = state.teamWorldMods || state.stats;
      const maxCap = Math.round(CONFIG.MAX_ENEMIES * coopSc.maxEnemies) + 10;
      for (let i = 0; i < def.splits; i++) {
        if (state.enemies.length >= maxCap) break;
        const ang = (Math.PI * 2 * i) / def.splits + Math.random() * 0.5;
        const cHp = Math.round(childDef.hp * scale.hpMult * worldMods.enemyHpMult * coopSc.enemyHp);
        state.enemies.push({
          eid: (state.nextEntityId = (state.nextEntityId || 1) + 1),
          type: childKey,
          x: clamp(enemy.x + Math.cos(ang) * 22, 24, CONFIG.WORLD_SIZE - 24),
          y: clamp(enemy.y + Math.sin(ang) * 22, 24, CONFIG.WORLD_SIZE - 24),
          r: childDef.r, hp: cHp, maxHp: cHp, shield: 0, maxShield: 0,
          spd: childDef.spd * scale.spdMult * worldMods.enemySpdMult,
          dmg: Math.round(childDef.dmg * scale.dmgMult * worldMods.enemyDmgMult),
          xp: childDef.xp, color: childDef.color, shape: childDef.shape,
          hitFlash: 0, hitScale: 1,
          invulnTimer: def.splitInvuln || 0.32,
          ejectVx: Math.cos(ang) * 185, ejectVy: Math.sin(ang) * 185,
          status: {}, reactCd: {}
        });
      }
    }

    // 경험치 보석 드롭
    const gemCount = enemy.isBoss ? 12 : (enemy.isElite ? 3 : 1);
    const perXp = Math.max(4, Math.round(enemy.xp / gemCount));
    for (let i = 0; i < gemCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = gemCount > 1 ? 12 + Math.random() * 32 : 0;
      state.gems.push({
        x: clamp(enemy.x + Math.cos(a) * d, 16, CONFIG.WORLD_SIZE - 16),
        y: clamp(enemy.y + Math.sin(a) * d, 16, CONFIG.WORLD_SIZE - 16),
        xp: perXp,
        r: enemy.isBoss || enemy.isElite ? 6 : 4.5,
        color: enemy.isBoss ? '#ffd166' : (enemy.isElite ? '#f472b6' : '#00f0ff')
      });
    }

    // 아이템 드롭
    const luckyBonus = state.stats.luck;
    if (enemy.isBoss || enemy.isElite || Math.random() < 0.017 + luckyBonus * 0.028) {
      const isMagnet = Math.random() < 0.35;
      state.pickups.push({ x: enemy.x, y: enemy.y, type: isMagnet ? 'magnet' : 'heal', r: 10 });
    }

    // 붉은 제단 엘리트 무리 격파 체크
    if (enemy.altarElite) {
      const remainAltar = state.enemies.some(other => !other.dead && other.altarElite);
      if (!remainAltar) {
        state.chests.push({ x: enemy.x, y: enemy.y, r: 17, bob: 0, bossStage: state.stage });
        if (state.callbacks && state.callbacks.onAltarCleared) {
          state.callbacks.onAltarCleared();
        }
      }
    }

    // 보스 처치 슬로우모션 + 연쇄 폭발 + 유물 상자 드롭
    if (enemy.isBoss) {
      const isEpicBoss = enemy.isFinal || enemy.isHiddenBoss;
      state.slowMo = { timer: enemy.isHiddenBoss ? 1.65 : (enemy.isFinal ? 1.35 : 0.72), scale: 0.22 };
      state.camera.shake = Math.max(state.camera.shake, enemy.isHiddenBoss ? 30 : (enemy.isFinal ? 26 : 16));
      state.screenFlash = { color: enemy.isHiddenBoss ? '#00f0ff' : (enemy.isFinal ? '#ffd166' : enemy.color), alpha: enemy.isHiddenBoss ? 0.62 : 0.45 };

      const expCnt = enemy.isHiddenBoss ? 6 : 4;
      for (let k = 0; k < expCnt; k++) {
        const ang = (Math.PI * 2 * k) / expCnt + Math.random() * 0.5;
        addEffect(state, {
          type: 'explosion',
          x: enemy.x + Math.cos(ang) * (enemy.isHiddenBoss ? 40 : 28),
          y: enemy.y + Math.sin(ang) * (enemy.isHiddenBoss ? 40 : 28),
          r: 14, maxR: enemy.isHiddenBoss ? 230 : (isEpicBoss ? 190 : 120),
          color: k % 2 === 0 ? '#ffd166' : enemy.color,
          life: 0.56, maxLife: 0.56
        });
      }

      state.bossArena = null;
      state.bossHazards = [];
      state.enemies.forEach(other => { if (other.isDecoy) other.dead = true; });

      if (enemy.isHiddenBoss) {
        // 80스테이지 히든 보스 격파 시: 엔딩 이후에도 계속할 경우를 대비해 유물 상자 2개 드롭
        state.chests.push({ x: clamp(enemy.x - 28, 36, CONFIG.WORLD_SIZE - 36), y: enemy.y, r: 17, bob: 0, bossStage: enemy.bossStage || state.stage });
        state.chests.push({ x: clamp(enemy.x + 28, 36, CONFIG.WORLD_SIZE - 36), y: enemy.y, r: 17, bob: 1.5, bossStage: enemy.bossStage || state.stage });
      } else if (!enemy.isFinal || state.endless) {
        state.chests.push({ x: enemy.x, y: enemy.y, r: 17, bob: 0, bossStage: enemy.bossStage || state.stage });
      }

      if (state.callbacks && state.callbacks.onBossDefeated) {
        state.callbacks.onBossDefeated(enemy);
      }
    }
  }

  function updateStatuses(state, dt) {
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead) continue;

      if (e.reactCd) {
        for (const k of Object.keys(e.reactCd)) {
          if (e.reactCd[k] > 0) e.reactCd[k] -= dt;
        }
      }
      if (!e.status) continue;
      const st = e.status;

      if (st.burn && st.burn.time > 0) {
        st.burn.time -= dt;
        st.burn.tick = (st.burn.tick || 0.45) - dt;
        if (st.burn.tick <= 0) {
          st.burn.tick = 0.45;
          const burnOwner = getPlayerById(state, st.burn.ownerId);
          withPlayerContext(state, burnOwner, () => {
            if (state.evolutions.evo_phoenix_wake && isInsidePhoenixWake(state, e.x, e.y, e.r)) {
              tryPhoenixHeal(state, 0.22);
            }
            damageEnemy(state, e, st.burn.dps * 0.45, {
              source: 'status_burn', isDot: true, skipDmgMult: true, noCrit: true, color: '#ff6b35'
            });
          });
          if (e.dead) continue;
        }
      }

      if (st.poison && st.poison.time > 0) {
        st.poison.time -= dt;
        st.poison.tick = (st.poison.tick || 0.5) - dt;
        if (st.poison.tick <= 0) {
          st.poison.tick = 0.5;
          damageEnemy(state, e, st.poison.dps * st.poison.stacks * 0.5, {
            source: 'status_poison', ownerId: st.poison.ownerId, isDot: true, skipDmgMult: true, noCrit: true, color: '#4ade80'
          });
          if (e.dead) continue;
        }
      }

      if (st.shock && st.shock.time > 0) {
        st.shock.time -= dt;
        st.shock.tick = (st.shock.tick || 0.65) - dt;
        if (st.shock.tick <= 0) {
          st.shock.tick = 0.65;
          const nearby = findNearestEnemy(state, e.x, e.y, 135, new Set([e]));
          if (nearby) {
            damageEnemy(state, nearby, st.shock.dmg, {
              source: 'status_shock', ownerId: st.shock.ownerId, isDot: true, skipDmgMult: true, noCrit: true, color: '#38bdf8'
            });
            addEffect(state, {
              type: 'lightning',
              ownerId: st.shock.ownerId,
              points: [{ x: e.x, y: e.y }, { x: nearby.x, y: nearby.y }],
              color: '#38bdf8', life: 0.14, maxLife: 0.14
            });
          }
        }
      }

      if (st.mark && st.mark.time > 0) st.mark.time -= dt;
      if (st.stun && st.stun > 0) st.stun -= dt;
      if (st.slow && st.slow > 0) {
        st.slow -= dt;
        if (st.slow <= 0) {
          st.slow = 0;
          st.slowMult = null;
        }
      }
    }
  }

  // =========================================================
  // 4. 플레이어 피격 · 자동 부활 · v6.0 협동 다운/부활
  // =========================================================
  function triggerRetaliationEffects(state) {
    const p = state.player;
    const thornsLv = state.upgrades.thorns || 0;
    if (thornsLv > 0) {
      const r = (108 + thornsLv * 22) * state.stats.areaMult;
      const tdmg = 30 + thornsLv * 22;
      addEffect(state, { type: 'ring', x: p.x, y: p.y, r: 14, maxR: r, color: '#a3e635', life: 0.26, maxLife: 0.26 });
      for (const e of state.enemies) {
        if (!e.dead && distSq(p.x, p.y, e.x, e.y) <= r * r) {
          damageEnemy(state, e, tdmg, { source: 'thorns', color: '#bef264', knockback: 26 });
        }
      }
    }

    // 🐉 인페르노 브레스(evo_inferno) v6.995 리워크: 피격·실드 방어 시 360° 청백 플라즈마 화염 반사 폭풍!
    if (state.evolutions.evo_inferno) {
      const infR = 148 * Math.min(1.48, state.stats.areaMult) * getOcAreaMult(state, 'flamer');
      addEffect(state, { type: 'shockwave', x: p.x, y: p.y, r: 16, maxR: infR, color: '#38bdf8', life: 0.32, maxLife: 0.32 });
      window.SoundEngine.play('explosion');
      for (let di = 0; di < 4; di++) {
        addEffect(state, {
          type: 'flame_cone', x: p.x, y: p.y, angle: (Math.PI * 0.5) * di, r: infR * 0.92, arc: 0.52,
          isEvo: true, color: '#38bdf8', life: 0.24, maxLife: 0.24
        });
      }
      for (const e of state.enemies) {
        if (!e.dead && distSq(p.x, p.y, e.x, e.y) <= infR * infR) {
          damageEnemy(state, e, 105, {
            source: 'evo_inferno', color: '#7dd3fc', knockback: 34, ignoreKbDamp: true,
            forceStatus: 'burn', statusDur: 4.5, statusExtra: { dps: 52 * state.stats.dmgMult * 2.0 }
          });
        }
      }
    }

    // 🏰 테슬라 요새(evo_fortress): 파일런 반경 180px 내 피격/실드 방어 시 모든 파일런에서 반사 전격 충격파
    if (state.evolutions.evo_fortress && state.pylons && state.pylons.length > 0) {
      const insideFortress = state.pylons.some(py => distSq(p.x, p.y, py.x, py.y) <= 180 * 180);
      if (insideFortress) {
        const pulseR = 165 * state.stats.areaMult * (state.stats.aoeAreaMult || 1);
        window.SoundEngine.play('thunder');
        for (const py of state.pylons) {
          addEffect(state, { type: 'shockwave', x: py.x, y: py.y, r: 12, maxR: pulseR, color: '#fde047', life: 0.30, maxLife: 0.30 });
          for (const e of state.enemies) {
            if (!e.dead && distSq(py.x, py.y, e.x, e.y) <= pulseR * pulseR) {
              damageEnemy(state, e, 120, {
                source: 'evo_fortress', color: '#fde047', knockback: 32,
                forceStatus: 'shock', statusExtra: { dmg: 24 * state.stats.dmgMult }
              });
            }
          }
        }
      }
    }
  }

  function damagePlayer(state, rawDmg, targetPlayer = null) {
    const target = targetPlayer || state._boundPlayer || state.player;
    if (!target || target.invuln > 0 || target.downed || target.eliminated || target.disconnected) return;
    if (state._boundPlayer !== target) {
      return withPlayerContext(state, target, () => damagePlayer(state, rawDmg, target));
    }
    const p = state.player;
    if (p.invuln > 0 || p.downed || p.eliminated || p.disconnected) return;

    if (p.shieldReady) {
      p.shieldReady = false;
      p.shieldCd = p.shieldMaxCd;
      p.invuln = 0.85;
      window.SoundEngine.play('shield');
      addFloatText(state, p.x, p.y - 22, 'SHIELD!', '#7dd3fc', 14, true);
      addEffect(state, { type: 'ring', x: p.x, y: p.y, r: 16, maxR: 130, color: '#38bdf8', life: 0.28, maxLife: 0.28 });

      for (const e of state.enemies) {
        if (!e.dead && !e.isBoss && (e.shield || 0) <= 0 && distSq(p.x, p.y, e.x, e.y) < 130 * 130) {
          const a = Math.atan2(e.y - p.y, e.x - p.x);
          e.x = clamp(e.x + Math.cos(a) * 55, 20, CONFIG.WORLD_SIZE - 20);
          e.y = clamp(e.y + Math.sin(a) * 55, 20, CONFIG.WORLD_SIZE - 20);
        }
      }
      // v6.7: 실드 방어 시에도 가시 장갑 / 테슬라 요새 반사 효과 정상 발동
      triggerRetaliationEffects(state);
      return;
    }

    const bashGuardDr = (p.bashGuardTimer || 0) > 0 ? 0.15 : 0;
    const totalDr = Math.min(0.78, (state.stats.armorDr || 0) + bashGuardDr);
    const dmg = Math.max(1, Math.round(rawDmg * (1 - totalDr)));
    p.hp -= dmg;
    onPlayerHpLost(state, p);
    p.invuln = 0.78;
    state.camera.shake = Math.max(state.camera.shake, 8);
    window.SoundEngine.play('hurt');
    addFloatText(state, p.x, p.y - 18, `-${dmg}`, '#ff3b5c', 15);
    spawnParticles(state, p.x, p.y, '#ff3b5c', 8, 150);

    triggerRetaliationEffects(state);

    if (p.hp <= 0) {
      if ((p.revives || 0) > 0) {
        p.revives--;
        p.hp = Math.round(p.maxHp * 0.50);
        p.invuln = 2.6;
        state.camera.shake = 18;
        state.screenFlash = { color: '#ffd166', alpha: 0.5 };
        window.SoundEngine.play('evolution');
        addEffect(state, { type: 'shockwave', x: p.x, y: p.y, r: 20, maxR: 380, color: '#ffd166', life: 0.55, maxLife: 0.55 });
        addFloatText(state, p.x, p.y - 28, '💖 REVIVE!', '#ffd166', 18, true);

        state.eBullets = [];
        for (const e of state.enemies) {
          if (!e.dead && !e.isBoss && distSq(p.x, p.y, e.x, e.y) < 360 * 360) {
            const a = Math.atan2(e.y - p.y, e.x - p.x);
            e.x = clamp(e.x + Math.cos(a) * 140, 24, CONFIG.WORLD_SIZE - 24);
            e.y = clamp(e.y + Math.sin(a) * 140, 24, CONFIG.WORLD_SIZE - 24);
          }
        }
        return;
      }

      p.hp = 0;
      if (state.isCoop) {
        p.downed = true;
        p.downTimer = CONFIG.COOP_DOWN_DURATION;
        p.reviveProgress = 0;
        p.revivingCount = 0;
        p.vx = 0;
        p.vy = 0;
        addEffect(state, { type: 'ring', x: p.x, y: p.y, r: 16, maxR: CONFIG.COOP_REVIVE_RADIUS, color: '#ff3b5c', life: 0.45, maxLife: 0.45 });
        addFloatText(state, p.x, p.y - 26, '🆘 DOWN!', '#ff3b5c', 16, true);
        if (state.callbacks && state.callbacks.onPlayerDowned) {
          state.callbacks.onPlayerDowned(p);
        }
        if (state.isHost && state.callbacks && state.callbacks.onNetEvent) {
          state.callbacks.onNetEvent({ t: 'p_down', id: p.id, x: Math.round(p.x), y: Math.round(p.y) });
        }
        if (getAlivePlayers(state).length === 0 && state.callbacks && state.callbacks.onPlayerDeath) {
          state.callbacks.onPlayerDeath();
        }
        return;
      }
      if (state.callbacks && state.callbacks.onPlayerDeath) {
        state.callbacks.onPlayerDeath();
      }
    }
  }

  function updateDownAndRevive(state, dt) {
    if (!state || !state.isCoop) return;
    const active = getActivePlayers(state);
    const alive = getAlivePlayers(state);
    const revR2 = CONFIG.COOP_REVIVE_RADIUS * CONFIG.COOP_REVIVE_RADIUS;

    for (let i = 0; i < active.length; i++) {
      const p = active[i];
      if (!p.downed || p.eliminated) continue;

      let rescuers = 0;
      for (let j = 0; j < alive.length; j++) {
        const ally = alive[j];
        if (ally.id === p.id) continue;
        if (distSq(p.x, p.y, ally.x, ally.y) <= revR2) rescuers++;
      }
      p.revivingCount = rescuers;

      if (rescuers > 0) {
        const speedMult = rescuers >= 2 ? 2.0 : 1.0;
        p.reviveProgress = (p.reviveProgress || 0) + dt * speedMult;
        if (p.reviveProgress >= CONFIG.COOP_REVIVE_TIME) {
          for (let j = 0; j < alive.length; j++) {
            const ally = alive[j];
            if (ally.id !== p.id && distSq(p.x, p.y, ally.x, ally.y) <= revR2) {
              ally.revivesDone = (ally.revivesDone || 0) + 1;
            }
          }
          p.downed = false;
          p.downTimer = 0;
          p.reviveProgress = 0;
          p.revivingCount = 0;
          p.hp = Math.max(1, Math.round(p.maxHp * CONFIG.COOP_REVIVE_HP_RATIO));
          p.invuln = 2.4;
          window.SoundEngine.play('evolution');
          addEffect(state, { type: 'shockwave', x: p.x, y: p.y, r: 16, maxR: 220, color: '#4ade80', life: 0.45, maxLife: 0.45 });
          addFloatText(state, p.x, p.y - 26, '💚 REVIVED!', '#4ade80', 17, true);
          for (const e of state.enemies) {
            if (!e.dead && !e.isBoss && distSq(p.x, p.y, e.x, e.y) < 200 * 200) {
              const a = Math.atan2(e.y - p.y, e.x - p.x);
              e.x = clamp(e.x + Math.cos(a) * 110, 24, CONFIG.WORLD_SIZE - 24);
              e.y = clamp(e.y + Math.sin(a) * 110, 24, CONFIG.WORLD_SIZE - 24);
            }
          }
          if (state.callbacks && state.callbacks.onPlayerRevived) {
            state.callbacks.onPlayerRevived(p);
          }
          if (state.isHost && state.callbacks && state.callbacks.onNetEvent) {
            state.callbacks.onNetEvent({ t: 'p_rev', id: p.id, x: Math.round(p.x), y: Math.round(p.y) });
          }
        }
      } else {
        p.reviveProgress = Math.max(0, (p.reviveProgress || 0) - dt * 0.4);
        p.downTimer = Math.max(0, (p.downTimer || 0) - dt);
        if (p.downTimer <= 0) {
          p.downed = false;
          p.eliminated = true;
          p.reviveProgress = 0;
          p.revivingCount = 0;
          addFloatText(state, p.x, p.y - 24, '💀 ELIMINATED', '#94a3b8', 15, true);
          if (state.isHost && state.callbacks && state.callbacks.onNetEvent) {
            state.callbacks.onNetEvent({ t: 'p_elim', id: p.id });
          }
          if (state.callbacks && state.callbacks.onPlayerEliminated) {
            state.callbacks.onPlayerEliminated(p);
          }
          if (getAlivePlayers(state).length === 0 && state.callbacks && state.callbacks.onPlayerDeath) {
            state.callbacks.onPlayerDeath();
            return;
          }
        }
      }
    }
  }

  // =========================================================
  // 5. 장착형 액티브 스킬 6종 발동 (v6.5 전면 리워크 + 스킬 미러 복제)
  // =========================================================
  function executeActiveSkillEffect(state, skillId, ox, oy, opts = {}) {
    const p = state.player;
    const isMirror = !!opts.isMirror;
    const scale = opts.scale || 1.0;
    const area = state.stats.areaMult * scale;
    const pow = (state.stats.skillPowerMult || 1) * scale;
    const stageScale = 1 + (Math.max(1, state.stage) - 1) * 0.095;
    const baseDmg = (75 + state.level * 12) * stageScale * pow * Math.max(1, state.stats.dmgMult || 1);
    const src = isMirror ? 'evo_mirror' : skillId;

    if (skillId === 'sk_shockwave') {
      // 1) 전격 방벽: 전 화면 탄막 소거 + 0.9초 무적 & 2.5초 이속 +35% + 보스 실드 2.5배 + 확정 감전
      const radius = 390 * area;
      if (!isMirror) {
        window.SoundEngine.play('shockwave');
        state.camera.shake = Math.max(state.camera.shake, 13);
        p.invuln = Math.max(p.invuln || 0, 0.9);
        p.skillSpeedTimer = Math.max(p.skillSpeedTimer || 0, 2.5);
        addFloatText(state, ox, oy - 26, '🛡️ 전격 방벽!', '#00f0ff', 16, true);
        // 시야 전체 적 탄환 소거
        const clearR2 = 820 * 820;
        state.eBullets = state.eBullets.filter(b => distSq(ox, oy, b.x, b.y) > clearR2);
      } else {
        state.eBullets = state.eBullets.filter(b => distSq(ox, oy, b.x, b.y) > radius * radius);
      }
      addEffect(state, { type: 'shockwave', x: ox, y: oy, r: 16 * scale, maxR: radius, color: isMirror ? '#f0abfc' : '#00f0ff', life: 0.45, maxLife: 0.45 });
      for (const e of state.enemies) {
        if (!e.dead && distSq(ox, oy, e.x, e.y) <= radius * radius) {
          const hitDmg = (e.shield || 0) > 0 ? baseDmg * 2.5 : baseDmg * 1.15;
          damageEnemy(state, e, hitDmg, {
            source: src, skipDmgMult: true, color: isMirror ? '#f0abfc' : '#00f0ff', knockback: Math.round(115 * scale), ignoreKbDamp: true,
            forceStatus: 'shock', statusDur: 4.0, statusExtra: { dmg: 24 * stageScale * state.stats.dmgMult * scale }
          });
        }
      }
    } else if (skillId === 'sk_cryostop') {
      // 2) 빙결 정지 (v6.90 개선): 시간 정지 + 시야 전체 냉기 & 약점 표식(+25%)
      const radius = 560 * scale;
      if (!isMirror) {
        const dur = 2.6 + (state.upgrades.sk_haste || 0) * 0.4;
        state.timeStopTimer = Math.max(state.timeStopTimer || 0, dur);
        window.SoundEngine.play('timestop');
        addFloatText(state, ox, oy - 26, '⏳ CRYO STOP!', '#67e8f9', 16, true);
      }
      addEffect(state, { type: 'frost', x: ox, y: oy, r: 16 * scale, maxR: 540 * scale, color: '#67e8f9', life: 0.55, maxLife: 0.55 });
      for (const e of state.enemies) {
        if (!e.dead && distSq(ox, oy, e.x, e.y) <= radius * radius) {
          applyStatus(state, e, 'slow', isMirror ? 3.0 : 4.5);
          applyStatus(state, e, 'mark', isMirror ? 3.0 : 4.5, { bonus: 0.25 });
          damageEnemy(state, e, baseDmg * 0.75, { source: src, skipDmgMult: true, color: '#67e8f9' });
        }
      }
    } else if (skillId === 'sk_detonate') {
      // 3) 원소 과부하 (v6.90 개선): 근거리 적 탄환 소거 + 시야 내 적 최대 체력 비례 즉시 기폭 + 피버 대량 충전
      const scanR = 560 * scale;
      const clearR = 260 * scale;
      state.eBullets = state.eBullets.filter(b => distSq(ox, oy, b.x, b.y) > clearR * clearR);
      if (!isMirror) {
        window.SoundEngine.play('explosion');
        state.camera.shake = Math.max(state.camera.shake, 14);
      }
      addEffect(state, { type: 'shockwave', x: ox, y: oy, r: 18 * scale, maxR: 520 * scale, color: '#ffd166', life: 0.42, maxLife: 0.42 });
      let hitCount = 0;
      for (const e of state.enemies) {
        if (e.dead || distSq(ox, oy, e.x, e.y) > scanR * scanR) continue;
        const st = e.status || {};
        const activeTypes = [];
        if (st.burn && st.burn.time > 0) activeTypes.push('burn');
        if (st.shock && st.shock.time > 0) activeTypes.push('shock');
        if (st.poison && st.poison.time > 0) activeTypes.push('poison');
        if (st.mark && st.mark.time > 0) activeTypes.push('mark');
        if (st.slow && st.slow > 0) activeTypes.push('slow');
        if (st.stun && st.stun > 0) activeTypes.push('stun');

        const inPrimerRange = distSq(ox, oy, e.x, e.y) <= (380 * scale) * (380 * scale);
        if (activeTypes.length > 0 || inPrimerRange) {
          hitCount++;
          const typeCount = Math.max(1, activeTypes.length);
          const pctBonus = e.isBoss ? Math.min(1050 * stageScale, e.maxHp * 0.045) : (e.maxHp * 0.18);
          const burstR = 110 * area;
          const burstDmg = baseDmg * (0.95 + typeCount * 0.45) + pctBonus * scale;
          addEffect(state, { type: 'explosion', x: e.x, y: e.y, r: 12 * scale, maxR: burstR, color: '#ffd166', life: 0.28, maxLife: 0.28 });
          for (const other of state.enemies) {
            if (!other.dead && distSq(e.x, e.y, other.x, other.y) <= burstR * burstR) {
              damageEnemy(state, other, other === e ? burstDmg : burstDmg * 0.55, { source: src, color: '#ffd166', skipDmgMult: true });
            }
          }
          if (!e.dead) {
            if (activeTypes.length === 0) {
              applyStatus(state, e, 'burn', 3.0, { dps: 16 * stageScale * state.stats.dmgMult });
              applyStatus(state, e, 'shock', 3.0, { dmg: 20 * stageScale * state.stats.dmgMult });
            } else if (activeTypes.length === 1) {
              const catalyst = activeTypes[0] === 'shock' ? 'burn' : 'shock';
              applyStatus(state, e, catalyst, 3.0, { dps: 16 * stageScale * state.stats.dmgMult, dmg: 20 * stageScale * state.stats.dmgMult });
            }
          }
        }
      }
      if (!isMirror) {
        const feverGain = Math.min(25, Math.max(8, hitCount * 3));
        addFever(state, feverGain, true);
        addFloatText(state, ox, oy - 26, `☢️ 과부하 x${hitCount}! (+${feverGain}% 피버)`, '#ffd166', 15, true);
      }
    } else if (skillId === 'sk_napalm') {
      // 4) 네이팜 돌진: 0.8초 무적 급가속 돌진 + 경로 탄환 소각 + 고화력 용암 장판 5개 투하 (분신은 제자리 폭발+장판)
      const radius = 215 * area;
      if (!isMirror) {
        window.SoundEngine.play('explosion');
        state.camera.shake = Math.max(state.camera.shake, 11);
        const dirLen = Math.hypot(p.facingX || 0, p.facingY || 0);
        p.invuln = Math.max(p.invuln || 0, 0.85);
        p.skillDashTimer = 0.80;
        p.skillDashDirX = dirLen > 0.01 ? (p.facingX / dirLen) : 1;
        p.skillDashDirY = dirLen > 0.01 ? (p.facingY / dirLen) : 0;
        p.skillDashNapalmAcc = 0;
        p.skillDashNapalmLeft = 4;
        p.skillDashPow = pow;
        p.skillDashArea = area;
        addFloatText(state, ox, oy - 26, '🔥 네이팜 돌진!', '#fb923c', 16, true);
      }
      addEffect(state, { type: 'explosion', x: ox, y: oy, r: 16 * scale, maxR: radius, color: '#fb923c', life: 0.36, maxLife: 0.36 });
      state.eBullets = state.eBullets.filter(b => distSq(ox, oy, b.x, b.y) > radius * radius);
      for (const e of state.enemies) {
        if (!e.dead && distSq(ox, oy, e.x, e.y) <= radius * radius) {
          damageEnemy(state, e, baseDmg * 1.1, {
            source: src, skipDmgMult: true, color: '#fb923c', knockback: Math.round(65 * scale), ignoreKbDamp: true,
            forceStatus: 'burn', statusDur: 4.5, statusExtra: { dps: 28 * stageScale * state.stats.dmgMult * pow }
          });
        }
      }
      state.zones.push({
        source: src,
        x: clamp(ox, 40, CONFIG.WORLD_SIZE - 40),
        y: clamp(oy, 40, CONFIG.WORLD_SIZE - 40),
        r: 96 * area,
        dmg: (28 + state.level * 4.5) * stageScale * pow,
        burnDps: 30 * stageScale * state.stats.dmgMult * pow,
        tickTimer: 0,
        life: isMirror ? 3.8 : 5.2, maxLife: isMirror ? 3.8 : 5.2,
        type: 'napalm'
      });
    } else if (skillId === 'sk_gravity') {
      // 5) 중력 붕괴: 3.0초 지속 대형 중력 특이점 (적 탄환 흡수 소멸 + 보스 50% 감속/표식 + 종료 폭발)
      const target = findNearestEnemy(state, ox, oy, 420 * scale);
      const cx = target ? target.x : clamp(ox + (p.facingX || 1) * 140 * scale, 60, CONFIG.WORLD_SIZE - 60);
      const cy = target ? target.y : clamp(oy + (p.facingY || 0) * 140 * scale, 60, CONFIG.WORLD_SIZE - 60);
      const pullR = 275 * area;
      if (!isMirror) {
        window.SoundEngine.play('shockwave');
        state.camera.shake = Math.max(state.camera.shake, 11);
        addFloatText(state, cx, cy - 24, '🌀 중력 붕괴!', '#c084fc', 16, true);
      }
      addEffect(state, { type: 'ring', x: cx, y: cy, r: pullR, maxR: 22 * scale, color: '#c084fc', life: 0.38, maxLife: 0.38 });
      state.blackholes.push({
        source: src,
        skipDmgMult: true,
        isEvo: !isMirror,
        isGravitySkill: true,
        absorbsEBullets: true,
        x: cx, y: cy,
        r: (isMirror ? 18 : 26) * scale,
        pullR,
        dmg: baseDmg * 0.32,
        boomDmg: baseDmg * 1.45,
        tickTimer: 0,
        life: isMirror ? 1.8 : 3.0,
        maxLife: isMirror ? 1.8 : 3.0
      });
      for (const e of state.enemies) {
        if (!e.dead && distSq(cx, cy, e.x, e.y) <= pullR * pullR) {
          damageEnemy(state, e, baseDmg * 0.85, { source: src, skipDmgMult: true, color: '#c084fc' });
          if (!e.dead) {
            applyStatus(state, e, 'mark', isMirror ? 4.5 : 6.0, { bonus: 0.50 });
            if (e.isBoss || (e.shield || 0) > 0) {
              applyStatus(state, e, 'slow', isMirror ? 3.5 : 5.0);
            } else {
              applyStatus(state, e, 'stun', isMirror ? 0.9 : 1.8);
            }
          }
        }
      }
    } else if (skillId === 'sk_plague') {
      // 6) 역병 폭주: 보스/엘리트 최우선 유도 맹독탄 12발 (즉시 5중첩) + 4초간 흡혈 버프
      if (!isMirror) {
        window.SoundEngine.play('shoot');
        p.plagueLeechTimer = Math.max(p.plagueLeechTimer || 0, 4.0);
        addFloatText(state, ox, oy - 26, '☣️ 역병 폭주! (흡혈 4s)', '#4ade80', 15, true);
      }
      const count = isMirror ? 5 : 12;
      const baseA = Math.random() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        if (state.bullets.length >= 260) break;
        const a = baseA + (Math.PI * 2 * i) / count;
        state.bullets.push({
          kind: 'plague_needle',
          source: src,
          skipDmgMult: true,
          x: ox, y: oy,
          vx: Math.cos(a) * 520, vy: Math.sin(a) * 520,
          speed: 540,
          seekBoss: true,
          r: isMirror ? 4.5 : 6.0, dmg: baseDmg * 0.36,
          pierce: isMirror ? 1 : 3, life: isMirror ? 1.1 : 1.85,
          color: '#4ade80', hitSet: new Set()
        });
      }
    } else if (skillId === 'sk_overdrive_burst') {
      // 7) 오버드라이브 각성 (v6.90): 주변 탄환 소거 + 3.8초 치명타 +35% · 무기 쿨감 -35% · 이속 +25%
      const pushR = (isMirror ? 140 : 195) * area;
      state.eBullets = state.eBullets.filter(b => distSq(ox, oy, b.x, b.y) > pushR * pushR);
      if (!isMirror) {
        p.overdriveBurstTimer = Math.max(p.overdriveBurstTimer || 0, 3.8 + (state.upgrades.sk_haste || 0) * 0.3);
        window.SoundEngine.play('evolution');
        state.camera.shake = Math.max(state.camera.shake, 9);
        addFloatText(state, ox, oy - 26, '⚔️ OVERDRIVE BURST!', '#f43f5e', 16, true);
      }
      addEffect(state, { type: 'shockwave', x: ox, y: oy, r: 16 * scale, maxR: pushR, color: isMirror ? '#f0abfc' : '#f43f5e', life: 0.36, maxLife: 0.36 });
      spawnParticles(state, ox, oy, '#f43f5e', isMirror ? 8 : 18, 220);
      for (const e of state.enemies) {
        if (!e.dead && distSq(ox, oy, e.x, e.y) <= pushR * pushR) {
          damageEnemy(state, e, baseDmg * 0.95, {
            source: src, skipDmgMult: true, color: '#fb7185', knockback: Math.round(95 * scale), ignoreKbDamp: true
          });
        }
      }
    } else if (skillId === 'sk_orbital_strike') {
      // 8) 궤도 폭격 (v6.90): 보스·엘리트·적 밀집 구역 3연속 고출력 이온 폭격 + 실드 2.5배 + 화상·표식 + 탄환 소각
      const strikeCount = isMirror ? 1 : 3;
      const blastR = (isMirror ? 95 : 132) * area;
      const scanR2 = (620 * scale) * (620 * scale);
      const candidates = [];
      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (e.dead || (e.invulnTimer || 0) > 0) continue;
        const d2 = distSq(ox, oy, e.x, e.y);
        if (d2 <= scanR2) {
          const pri = (e.isBoss ? 1e9 : (e.isElite ? 1e7 : 0)) + e.maxHp;
          candidates.push({ e, pri });
        }
      }
      candidates.sort((a, b) => b.pri - a.pri);
      if (!isMirror) {
        window.SoundEngine.play('laser');
        state.camera.shake = Math.max(state.camera.shake, 13);
        addFloatText(state, ox, oy - 26, '🛰️ ORBITAL STRIKE!', '#38bdf8', 16, true);
      }
      for (let s = 0; s < strikeCount; s++) {
        const pick = candidates[s % Math.max(1, candidates.length)];
        const tx = pick
          ? clamp(pick.e.x + (s > 0 && candidates.length === 1 ? (Math.random() - 0.5) * 44 : 0), 40, CONFIG.WORLD_SIZE - 40)
          : clamp(ox + Math.cos((Math.PI * 2 * s) / strikeCount) * 150, 40, CONFIG.WORLD_SIZE - 40);
        const ty = pick
          ? clamp(pick.e.y + (s > 0 && candidates.length === 1 ? (Math.random() - 0.5) * 44 : 0), 40, CONFIG.WORLD_SIZE - 40)
          : clamp(oy + Math.sin((Math.PI * 2 * s) / strikeCount) * 150, 40, CONFIG.WORLD_SIZE - 40);
        state.eBullets = state.eBullets.filter(b => distSq(tx, ty, b.x, b.y) > blastR * blastR);
        addEffect(state, { type: 'ion_beam', x: tx, y: ty, r: blastR, color: '#38bdf8', isEvo: !isMirror, life: 0.42, maxLife: 0.42 });
        addEffect(state, { type: 'explosion', x: tx, y: ty, r: 16, maxR: blastR, color: '#7dd3fc', life: 0.34, maxLife: 0.34 });
        spawnParticles(state, tx, ty, '#38bdf8', isMirror ? 8 : 14, 210);
        for (const e of state.enemies) {
          if (!e.dead && distSq(tx, ty, e.x, e.y) <= (blastR + e.r) * (blastR + e.r)) {
            const hitDmg = (e.shield || 0) > 0 ? baseDmg * 2.5 : baseDmg * 1.25;
            damageEnemy(state, e, hitDmg, {
              source: src, skipDmgMult: true, color: '#7dd3fc', bonusCrit: 0.25,
              forceStatus: 'burn', statusDur: 4.0, statusExtra: { dps: 24 * stageScale * state.stats.dmgMult * pow }
            });
            if (!e.dead) {
              applyStatus(state, e, 'mark', isMirror ? 3.5 : 5.5, { bonus: 0.40 });
            }
          }
        }
      }
    }
  }

  function triggerActiveSkill(state, slotIndex, targetPlayer = null) {
    const target = targetPlayer || state._boundPlayer || state.player;
    if (!target || target.downed || target.eliminated || target.disconnected) return false;
    if (state._boundPlayer !== target) {
      return withPlayerContext(state, target, () => triggerActiveSkill(state, slotIndex, target));
    }
    const sk = state.activeSkills && state.activeSkills[slotIndex];
    if (!sk || sk.cd > 0) return false;
    sk.cd = sk.maxCd;

    const p = state.player;
    executeActiveSkillEffect(state, sk.id, p.x, p.y, { scale: 1.0, isMirror: false });

    // 🪞 스킬 미러(evo_mirror): 분신 3기 위치에서도 45% 위력/반경의 미니 스킬 동시 시전
    if (state.evolutions.evo_mirror && state.clones && state.clones.length > 0) {
      for (let i = 0; i < state.clones.length; i++) {
        const cl = state.clones[i];
        addEffect(state, { type: 'ring', x: cl.x, y: cl.y, r: 8, maxR: 44, color: '#f0abfc', life: 0.24, maxLife: 0.24 });
        executeActiveSkillEffect(state, sk.id, cl.x, cl.y, { scale: 0.45, isMirror: true });
      }
    }

    return true;
  }

  // =========================================================
  // 6. 자동 무기 발사 루프 (보유한 무기만 발사)
  // =========================================================
  function firePulseShot(state, originX, originY, target, isClone = false) {
    const u = state.upgrades;
    const pulseLv = u.pulse || 0;
    const cloneLv = u.clone || 0;
    const multiLv = u.multishot || 0;
    const pierceLv = u.pierce || 0;
    const isMinigun = !isClone && !!state.evolutions.evo_minigun;
    const isMirror = isClone && !!state.evolutions.evo_mirror;
    const pSpeed = isClone ? 1 : (state.stats.projSpeedMult || 1);
    const pSize = isClone ? 1 : (state.stats.projSizeMult || 1);

    const ocKey = isClone ? 'clone' : 'pulse';
    const ocCount = getOcCountAdd(state, ocKey);
    const ocArea = getOcAreaMult(state, ocKey);
    const ocPierce = getOcPierceAdd(state, ocKey);

    const count = isClone
      ? Math.max(1, 1 + Math.floor(multiLv / 2)) + ocCount
      : (isMinigun ? 5 + ocCount : (1 + multiLv));
    const baseAngle = Math.atan2(target.y - originY, target.x - originX);
    const spread = isMinigun ? 0.075 : 0.14;
    const speed = (isMinigun ? 690 : (isMirror ? 560 : 515)) * (1 + pierceLv * 0.10) * pSpeed;
    const dmg = isClone
      ? (isMirror ? 44 : (15 + cloneLv * 7 + pulseLv * 3))
      : (isMinigun ? 28 : Math.round(18 * Math.pow(1.22, Math.max(0, pulseLv - 1))));

    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * spread;
      const a = baseAngle + offset;
      state.bullets.push({
        kind: isMinigun ? 'minigun' : 'pulse',
        source: isMirror ? 'evo_mirror' : (isClone ? 'clone' : (isMinigun ? 'evo_minigun' : 'pulse')),
        x: originX, y: originY,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        r: (isMirror ? 4.0 : (isClone ? 3.5 : (isMinigun ? 4.0 : 4.2))) * pSize * ocArea,
        dmg, pierce: (isMinigun ? 3 : (isMirror ? 1 : 0)) + pierceLv + ocPierce, life: isMinigun ? 1.15 : 1.35,
        color: isMirror ? '#67e8f9' : (isClone ? '#c084fc' : (isMinigun ? '#fde047' : '#00f0ff')),
        hitSet: new Set()
      });
    }
  }

  function triggerHammerQuake(state, angle, len, width, dmg, isEvo, strikeLightning = false) {
    const p = state.player;
    const x1 = p.x;
    const y1 = p.y;
    const x2 = clamp(p.x + Math.cos(angle) * len, 16, CONFIG.WORLD_SIZE - 16);
    const y2 = clamp(p.y + Math.sin(angle) * len, 16, CONFIG.WORLD_SIZE - 16);
    const halfW = width * 0.5;

    addEffect(state, {
      type: 'quake_line',
      x1, y1, x2, y2, r: halfW,
      color: isEvo ? '#fde047' : '#38bdf8',
      isEvo, life: 0.38, maxLife: 0.38
    });
    state.camera.shake = Math.max(state.camera.shake, isEvo ? 8 : 5);
    window.SoundEngine.play(isEvo ? 'thunder' : 'shockwave');

    const src = isEvo ? 'evo_mjolnir' : 'hammer';
    const hitTargets = [];
    for (const e of state.enemies) {
      if (e.dead) continue;
      const rad = halfW + e.r;
      if (pointToSegDistSq(e.x, e.y, x1, y1, x2, y2) <= rad * rad) {
        hitTargets.push(e);
        const hitDmg = (isEvo && (e.isBoss || (e.shield || 0) > 0)) ? dmg * 1.4 : dmg;
        damageEnemy(state, e, hitDmg, {
          source: src, color: isEvo ? '#fde047' : '#7dd3fc', knockback: isEvo ? 30 : 24
        });
        if (!e.dead) {
          applyStatus(state, e, 'stun', isEvo ? 1.15 : 0.85);
          applyStatus(state, e, 'shock', 3.4, { dmg: (isEvo ? 30 : 18) * state.stats.dmgMult });
        }
      }
    }

    // v6.992 균열 끝점 원형 충격파 폭발 (범위·넉백 최적화)
    const endBlastR = Math.max(44, width * 0.85);
    addEffect(state, {
      type: 'explosion', x: x2, y: y2, r: 14, maxR: endBlastR,
      color: isEvo ? '#fde047' : '#38bdf8', life: 0.28, maxLife: 0.28
    });
    for (const e of state.enemies) {
      if (e.dead) continue;
      if (distSq(x2, y2, e.x, e.y) <= (endBlastR + e.r) * (endBlastR + e.r)) {
        const endDmg = (isEvo && (e.isBoss || (e.shield || 0) > 0)) ? dmg * 0.85 : dmg * 0.60;
        damageEnemy(state, e, endDmg, {
          source: src, color: isEvo ? '#fef08a' : '#7dd3fc', knockback: isEvo ? 26 : 20
        });
        if (!e.dead) {
          applyStatus(state, e, 'stun', isEvo ? 0.95 : 0.65);
          applyStatus(state, e, 'shock', 3.0, { dmg: (isEvo ? 28 : 16) * state.stats.dmgMult });
        }
      }
    }

    if (strikeLightning) {
      const mScale = Math.min(1.35, 1 + Math.max(0, (state.stats.areaMult || 1) - 1) * 0.5 + Math.max(0, (state.stats.meleeAreaMult || 1) - 1));
      const boltR = 56 * mScale;
      const aliveHits = hitTargets.filter(e => !e.dead);
      const picks = [];
      for (let k = 0; k < Math.min(3, aliveHits.length); k++) picks.push(aliveHits[k]);
      while (picks.length < 3) {
        const frac = (picks.length + 1) / 3.5;
        picks.push({ x: x1 + (x2 - x1) * frac, y: y1 + (y2 - y1) * frac });
      }
      for (const pick of picks) {
        addEffect(state, { type: 'thunder', x: pick.x, y: pick.y, r: boltR, life: 0.28, maxLife: 0.28 });
        for (const e of state.enemies) {
          if (!e.dead && distSq(pick.x, pick.y, e.x, e.y) <= boltR * boltR) {
            const boltDmg = (e.isBoss || (e.shield || 0) > 0) ? dmg * 0.95 : dmg * 0.72;
            damageEnemy(state, e, boltDmg, {
              source: 'evo_mjolnir', color: '#fef08a',
              forceStatus: 'shock', statusExtra: { dmg: 28 * state.stats.dmgMult }
            });
          }
        }
      }
    }
  }

  function spawnIgnisPool(state, x, y, r, dmg, burnDps, life, source) {
    const ownerId = state._boundPlayer ? state._boundPlayer.id : (state.localPlayerId || 0);
    let ownedPools = 0;
    let oldestIdx = -1;
    for (let i = 0; i < state.zones.length; i++) {
      const z = state.zones[i];
      if (z.type === 'ignis_pool' && (z.ownerId ?? 0) === ownerId) {
        ownedPools++;
        if (oldestIdx === -1) oldestIdx = i;
      }
    }
    if (ownedPools >= 14 && oldestIdx !== -1) {
      state.zones.splice(oldestIdx, 1);
    }
    state.zones.push({
      source,
      ownerId,
      x: clamp(x, 24, CONFIG.WORLD_SIZE - 24),
      y: clamp(y, 24, CONFIG.WORLD_SIZE - 24),
      r,
      dmg,
      burnDps,
      tickTimer: 0,
      life,
      maxLife: life,
      type: 'ignis_pool'
    });
  }

  function triggerMeteorImpact(state, x, y, blastR, dmg, isEvo) {
    const src = isEvo ? 'evo_armageddon' : 'meteor_strike';
    const burnDps = (isEvo ? 36 : 16) * state.stats.dmgMult * (isEvo ? 2.0 : 1.0);
    window.SoundEngine.play('explosion');
    state.camera.shake = Math.max(state.camera.shake, isEvo ? 7 : 4);
    addEffect(state, {
      type: 'explosion', x, y, r: 12, maxR: blastR,
      color: isEvo ? '#fde047' : '#fb923c', life: 0.32, maxLife: 0.32
    });
    spawnParticles(state, x, y, isEvo ? '#fde047' : '#fb923c', isEvo ? 12 : 8, 195);

    for (const e of state.enemies) {
      if (!e.dead && distSq(x, y, e.x, e.y) <= blastR * blastR) {
        const st = e.status || {};
        const hadShock = !!(st.shock && st.shock.time > 0);
        const hadSlow = !!(st.slow && st.slow > 0);
        const hadPoison = !!(st.poison && st.poison.time > 0);
        damageEnemy(state, e, dmg, {
          source: src,
          color: isEvo ? '#fde047' : '#fb923c',
          knockback: isEvo ? 36 : 24,
          forceStatus: 'burn',
          statusDur: isEvo ? 4.5 : 3.5,
          statusExtra: { dps: burnDps }
        });
        // v6.995 아마겟돈 폴 리워크: 착탄 적에게 타 원소가 있으면 즉시 증폭 연쇄 반응 기폭!
        if (isEvo && !e.dead) {
          if (hadShock) triggerElementalReaction(state, e, 'react_overload', 0);
          if (!e.dead && hadPoison) triggerElementalReaction(state, e, 'react_combustion', 0);
          if (!e.dead && hadSlow) triggerElementalReaction(state, e, 'react_melt', 0);
        }
      }
    }

    if (isEvo) {
      spawnIgnisPool(state, x, y, blastR * 0.72, 26, burnDps, 3.2, 'evo_armageddon');
    }
  }

  function triggerBloodNovaWave(state, r, dmg, isEvo, isSecondWave = false) {
    const p = state.player;
    const lowHp = p.hp <= (p.maxHp || CONFIG.PLAYER_BASE_HP) * 0.50;
    const finalR = (isEvo && lowHp) ? r * 1.25 : r;
    addEffect(state, {
      type: isSecondWave ? 'shockwave' : 'nova',
      x: p.x, y: p.y, r: 14, maxR: finalR,
      color: isSecondWave ? '#fb7185' : (isEvo ? '#ff2a85' : '#e11d48'),
      life: isEvo ? 0.36 : 0.30, maxLife: isEvo ? 0.36 : 0.30
    });
    spawnParticles(state, p.x, p.y, isEvo ? '#ff2a85' : '#e11d48', isEvo ? 10 : 6, 170);
    window.SoundEngine.play(isSecondWave ? 'explosion' : 'shockwave');
    const src = isEvo ? 'evo_crimson_cataclysm' : 'blood_nova';
    const kb = isSecondWave ? 28 : (isEvo ? 22 : 16);
    const poisonDps = (isEvo ? 22 : 12) * state.stats.dmgMult;
    for (const e of state.enemies) {
      if (!e.dead && distSq(p.x, p.y, e.x, e.y) <= (finalR + e.r) * (finalR + e.r)) {
        damageEnemy(state, e, dmg, {
          source: src, color: isSecondWave ? '#fda4af' : '#fb7185', knockback: kb
        });
        if (!e.dead && isEvo && lowHp) {
          for (let ps = 0; ps < 3; ps++) {
            applyStatus(state, e, 'poison', 4.5, { dps: poisonDps });
          }
        }
      }
    }
  }

  function triggerAbsoluteZeroWave(state, r, dmg) {
    const p = state.player;
    addEffect(state, { type: 'frost', x: p.x, y: p.y, r: 18, maxR: r, color: '#a5f3fc', life: 0.44, maxLife: 0.44 });
    window.SoundEngine.play('shatter');
    for (const e of state.enemies) {
      if (!e.dead && distSq(p.x, p.y, e.x, e.y) <= r * r) {
        damageEnemy(state, e, dmg, {
          source: 'evo_absolute_zero', color: '#a5f3fc',
          forceStatus: 'slow', statusDur: 4.2, statusExtra: { slowMult: 0.30 }
        });
        if (!e.dead && Math.random() < 0.45) {
          applyStatus(state, e, 'stun', 0.9);
        }
      }
    }
  }

  function updateWeapons(state, dt) {
    const alive = getAlivePlayers(state);
    for (let i = 0; i < alive.length; i++) {
      withPlayerContext(state, alive[i], () => updateWeaponsSingle(state, dt));
    }
  }

  function updateWeaponsSingle(state, dt) {
    const u = state.upgrades;
    const evo = state.evolutions;
    const t = state.timers;
    const p = state.player;
    const comboCdr = 1 - getComboBuffs(state).cdrBonus;
    const feverCdr = state.fever && state.fever.active > 0 ? 0.72 : 1.0;
    const linkCdr = p.coopLinked ? (1 - (CONFIG.COOP_LINK_CDR_BONUS || 0.07)) : 1.0;
    const berserkCdr = 1 - getBerserkRatio(state) * 0.18;
    const burstCdr = (p.overdriveBurstTimer || 0) > 0 ? 0.65 : 1.0;
    const cdr = Math.max(0.22, state.stats.cdrMult * comboCdr * feverCdr * linkCdr * berserkCdr * burstCdr);
    const area = state.stats.areaMult;
    const meleeArea = state.stats.meleeAreaMult || 1;
    const aoeArea = state.stats.aoeAreaMult || 1;
    // v6.992 근접 전용 범위 배율 (광역 범위는 50% 효율 합산 + 엄격한 상한 적용으로 원거리 역전 방지)
    const meleeScale = Math.min(1.35, 1 + Math.max(0, area - 1) * 0.5 + Math.max(0, meleeArea - 1));
    const bashScale = Math.min(1.25, 1 + Math.max(0, area - 1) * 0.4 + Math.max(0, meleeArea - 1));
    const pSpeed = state.stats.projSpeedMult || 1;
    const pSize = state.stats.projSizeMult || 1;
    const sumCd = state.stats.summonCdMult || 1;
    const sumAdd = state.stats.summonCountAdd || 0;
    const sumDur = state.stats.summonDurMult || 1;
    const multiLv = u.multishot || 0;
    const pierceLv = u.pierce || 0;

    // 1) 펄스 캐논 / 오메가 미니건
    const pulseLv = u.pulse || 0;
    if (pulseLv > 0) {
      t.pulse = (t.pulse || 0) - dt;
      if (t.pulse <= 0) {
        const isMinigun = !!evo.evo_minigun;
        const target = findNearestEnemy(state, p.x, p.y, isMinigun ? 640 : 560);
        if (target) {
          t.pulse = (isMinigun
            ? Math.max(0.07, 0.14 * cdr)
            : Math.max(0.10, (0.45 / (1 + (pulseLv - 1) * 0.12)) * cdr)) * getOcCdrMult(state, 'pulse');
          firePulseShot(state, p.x, p.y, target, false);
          window.SoundEngine.play('shoot');
        }
      }
    }

    // 1-b) 홀로 분신 / 스킬 미러 독립 사격
    const cloneLv = u.clone || 0;
    if (cloneLv > 0 && state.clones.length > 0) {
      t.clone = (t.clone || 0) - dt;
      if (t.clone <= 0) {
        const isMirror = !!evo.evo_mirror;
        const target = findNearestEnemy(state, p.x, p.y, isMirror ? 580 : 520);
        if (target) {
          t.clone = isMirror
            ? Math.max(0.14, 0.24 * cdr * sumCd)
            : Math.max(0.18, (0.56 - cloneLv * 0.05) * cdr * sumCd);
          for (const cl of state.clones) firePulseShot(state, cl.x, cl.y, target, true);
        }
      }
    }

    // 2) 체인 라이트닝 / 테슬라 템페스트
    const chainLv = u.chain || 0;
    if (chainLv > 0) {
      t.chain = (t.chain || 0) - dt;
      if (t.chain <= 0) {
        const isEvo = !!evo.evo_tempest;
        const first = findNearestEnemy(state, p.x, p.y, (isEvo ? 500 : 390) * Math.sqrt(aoeArea));
        if (first) {
          t.chain = (isEvo ? 0.80 : Math.max(0.70, 1.72 - chainLv * 0.18)) * cdr * getOcCdrMult(state, 'chain');
          const jumps = (isEvo ? 10 : (2 + chainLv)) + getOcCountAdd(state, 'chain') * 2;
          const dmg = isEvo ? 72 : (20 + chainLv * 11);
          const visited = new Set();
          const pts = [{ x: p.x, y: p.y }];
          let curr = first;
          const ocArea = getOcAreaMult(state, 'chain');

          for (let j = 0; j < jumps && curr; j++) {
            visited.add(curr);
            pts.push({ x: curr.x, y: curr.y });
            const applyShock = isEvo || Math.random() < 0.35;
            damageEnemy(state, curr, dmg, {
              source: isEvo ? 'evo_tempest' : 'chain',
              color: isEvo ? '#fde047' : '#38bdf8',
              forceStatus: applyShock ? 'shock' : null,
              statusExtra: applyShock ? { dmg: (isEvo ? 26 : 12) * state.stats.dmgMult } : null
            });
            curr = findNearestEnemy(state, curr.x, curr.y, (isEvo ? 265 : 205) * aoeArea * ocArea, visited);
          }

          addEffect(state, {
            type: 'lightning', points: pts,
            color: isEvo ? '#fde047' : '#38bdf8',
            width: isEvo ? 3.5 : 2.3, life: 0.22, maxLife: 0.22
          });
          window.SoundEngine.play('thunder');
        }
      }
    }

    // 3) 호밍 미사일 / 클러스터 미사일
    const homingLv = u.homing || 0;
    if (homingLv > 0) {
      t.homing = (t.homing || 0) - dt;
      if (t.homing <= 0) {
        const isEvo = !!evo.evo_cluster;
        const target = findNearestEnemy(state, p.x, p.y, 640);
        if (target) {
          t.homing = (isEvo ? 1.15 : Math.max(0.88, 2.15 - homingLv * 0.22)) * cdr * getOcCdrMult(state, 'homing');
          const count = (isEvo ? 3 : (1 + Math.floor(homingLv / 2))) + Math.floor(multiLv / 2) + getOcCountAdd(state, 'homing');
          const ocArea = getOcAreaMult(state, 'homing');
          for (let i = 0; i < count; i++) {
            const a = Math.atan2(target.y - p.y, target.x - p.x) + (i - (count - 1) / 2) * 0.32;
            state.bullets.push({
              kind: isEvo ? 'cluster' : 'homing',
              source: isEvo ? 'evo_cluster' : 'homing',
              x: p.x, y: p.y,
              vx: Math.cos(a) * (isEvo ? 345 : 295) * pSpeed,
              vy: Math.sin(a) * (isEvo ? 345 : 295) * pSpeed,
              speed: (isEvo ? 375 : 325) * pSpeed,
              r: (isEvo ? 7 : 5) * pSize,
              dmg: isEvo ? 78 : (27 + homingLv * 12),
              blastR: (isEvo ? 80 : 52) * area * aoeArea * ocArea,
              life: 3.0, color: isEvo ? '#ffd166' : '#ff6b8b', hitSet: new Set()
            });
          }
          window.SoundEngine.play('shoot');
        }
      }
    }

    // 4) 🫀 혈폭 심장 / 선혈 대재앙 (⚔️ 근접 💥 범위 · v6.995 크림슨 자해 광폭 대폭발)
    const bnLv = u.blood_nova || 0;
    if (bnLv > 0) {
      t.blood_nova = (t.blood_nova || 0) - dt;
      if (t.blood_nova <= 0) {
        const isEvo = !!evo.evo_crimson_cataclysm;
        t.blood_nova = (isEvo ? 1.55 : Math.max(1.45, 2.75 - bnLv * 0.24)) * cdr * getOcCdrMult(state, 'blood_nova');
        const minSafeHp = Math.max(1, Math.floor((p.maxHp || CONFIG.PLAYER_BASE_HP) * 0.20));
        let hpSpent = 0;
        if (p.hp > minSafeHp) {
          const costRatio = isEvo ? 0.05 : 0.04;
          const nextHp = Math.max(minSafeHp, p.hp - p.hp * costRatio);
          hpSpent = Math.max(0, p.hp - nextHp);
          p.hp = nextHp;
          if (hpSpent > 0) onPlayerHpLost(state, p);
        }
        const missingNorm = clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
        const bnScale = Math.min(getOcAreaMult(state, 'blood_nova') > 1 ? 1.48 : 1.35, meleeScale * getOcAreaMult(state, 'blood_nova'));
        const r = (isEvo ? 132 : (92 + bnLv * 8)) * bnScale;
        const dmg = Math.round(((isEvo ? 98 : (38 + bnLv * 15)) + hpSpent * 4.5) * (1 + missingNorm * (isEvo ? 0.70 : 0.45)));
        triggerBloodNovaWave(state, r, dmg, isEvo, false);
        if (isEvo) {
          if (!state.pendingNovas) state.pendingNovas = [];
          state.pendingNovas.push({ delay: 0.24, r: r * 1.12, dmg: Math.round(dmg * 0.85), isEvo: true, isOuterWave: true });
        }
      }
    }

    // 5) 프로스트 웨이브(전방 150° 부채꼴) / 절대영도(전방위 2중 파동)
    const frostLv = u.frost || 0;
    if (frostLv > 0) {
      t.frost = (t.frost || 0) - dt;
      if (t.frost <= 0) {
        const isEvo = !!evo.evo_absolute_zero;
        t.frost = (isEvo ? 1.95 : Math.max(1.70, 3.65 - frostLv * 0.36)) * cdr * getOcCdrMult(state, 'frost');
        const dmg = isEvo ? 68 : (18 + frostLv * 9);
        if (isEvo) {
          const r = 310 * area * aoeArea * getOcAreaMult(state, 'frost');
          triggerAbsoluteZeroWave(state, r, dmg);
          if (!state.pendingFrosts) state.pendingFrosts = [];
          state.pendingFrosts.push({ delay: 0.24, r, dmg });
        } else {
          const r = (195 + frostLv * 28) * area * aoeArea;
          const halfArc = 1.31; // 전방 약 150도 광폭 부채꼴
          const target = findNearestEnemy(state, p.x, p.y, r * 1.4);
          const dirA = target ? Math.atan2(target.y - p.y, target.x - p.x) : Math.atan2(p.facingY || 0, p.facingX || 1);
          addEffect(state, {
            type: 'frost_cone', x: p.x, y: p.y, angle: dirA, r, arc: halfArc,
            color: '#67e8f9', life: 0.40, maxLife: 0.40
          });
          for (const e of state.enemies) {
            if (e.dead) continue;
            if (distSq(p.x, p.y, e.x, e.y) > (r + e.r) * (r + e.r)) continue;
            let diff = Math.atan2(e.y - p.y, e.x - p.x) - dirA;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) <= halfArc) {
              damageEnemy(state, e, dmg, {
                source: 'frost', color: '#67e8f9',
                forceStatus: 'slow', statusDur: 2.9 + frostLv * 0.4
              });
            }
          }
        }
      }
    }

    // 6) 레이저 빔 / 오메가 하이퍼빔
    const laserLv = u.laser || 0;
    if (laserLv > 0) {
      t.laser = (t.laser || 0) - dt;
      if (t.laser <= 0) {
        const isEvo = !!evo.evo_hyperbeam;
        const target = findNearestEnemy(state, p.x, p.y, 580);
        if (target) {
          t.laser = (isEvo ? 1.85 : Math.max(1.75, 3.5 - laserLv * 0.32)) * cdr * getOcCdrMult(state, 'laser');
          const baseA = Math.atan2(target.y - p.y, target.x - p.x);
          const ocExtra = getOcCountAdd(state, 'laser');
          const offsets = isEvo
            ? (ocExtra >= 2 ? [-0.36, -0.18, 0, 0.18, 0.36] : (ocExtra >= 1 ? [-0.28, -0.10, 0.10, 0.28] : [-0.22, 0, 0.22]))
            : [0];
          const ocArea = getOcAreaMult(state, 'laser');
          for (const off of offsets) {
            state.beams.push({
              source: isEvo ? 'evo_hyperbeam' : 'laser',
              angle: baseA + off,
              angleOffset: off,
              len: (isEvo ? 690 : 465 + laserLv * 35) * Math.sqrt(aoeArea),
              width: (isEvo ? 26 : 10 + laserLv * 2.5) * area * aoeArea * ocArea,
              dmg: isEvo ? 39 : (12 + laserLv * 5),
              bonusCrit: isEvo ? 0.35 : 0,
              tickTimer: 0,
              life: isEvo ? 1.05 : 0.65 + laserLv * 0.08,
              maxLife: isEvo ? 1.05 : 0.65 + laserLv * 0.08,
              color: isEvo ? '#fde047' : '#f43f5e', isEvo
            });
          }
          window.SoundEngine.play('laser');
        }
      }
    }

    // 7) 🔫 팬텀 리볼버 / 데스 마크 매그넘 (🎯 투사체 · v6.995 데드아이 보스·표식 우선 3~6연발 초고속 팬닝)
    const revLv = u.mark_revolver || 0;
    if (revLv > 0) {
      t.mark_revolver = (t.mark_revolver || 0) - dt;
      if (t.mark_revolver <= 0) {
        const isEvo = !!evo.evo_death_magnum;
        const scanR2 = 660 * 660;
        let hasTarget = false;
        for (let ei = 0; ei < state.enemies.length; ei++) {
          const e = state.enemies[ei];
          if (!e.dead && (e.invulnTimer || 0) <= 0 && distSq(p.x, p.y, e.x, e.y) <= scanR2) {
            hasTarget = true;
            break;
          }
        }
        if (hasTarget) {
          t.mark_revolver = (isEvo ? 1.25 : Math.max(1.15, 2.05 - revLv * 0.16)) * cdr * getOcCdrMult(state, 'mark_revolver');
          const shotCnt = (isEvo ? 6 : (revLv >= 4 ? 4 : 3)) + getOcCountAdd(state, 'mark_revolver');
          if (!state.pendingRevolvers) state.pendingRevolvers = [];
          for (let si = 0; si < shotCnt; si++) {
            state.pendingRevolvers.push({
              delay: si * 0.065,
              isEvo,
              isFinisher: isEvo && (si === shotCnt - 1),
              dmg: isEvo ? 66 : (26 + revLv * 11),
              revLv
            });
          }
        }
      }
    }

    // 8) 💿 리코셰 디스크 / 팬텀 리코셰 (🎯 투사체 · v6.995 러너 고속 도탄 원반 + 도탄마다 피해 증폭)
    const discLv = u.ricochet_disc || 0;
    if (discLv > 0) {
      t.ricochet_disc = (t.ricochet_disc || 0) - dt;
      if (t.ricochet_disc <= 0) {
        const isEvo = !!evo.evo_cyber_ricochet;
        const target = findNearestEnemy(state, p.x, p.y, isEvo ? 640 : 560);
        if (target) {
          t.ricochet_disc = (isEvo ? 0.78 : Math.max(0.70, 1.38 - discLv * 0.12)) * cdr * getOcCdrMult(state, 'ricochet_disc');
          const count = (isEvo ? 3 : (discLv >= 4 ? 2 : 1)) + Math.floor(multiLv / 2) + getOcCountAdd(state, 'ricochet_disc');
          const baseA = Math.atan2(target.y - p.y, target.x - p.x);
          const spd = (isEvo ? 640 : 540) * pSpeed;
          const ocArea = getOcAreaMult(state, 'ricochet_disc');
          const ocPierce = getOcPierceAdd(state, 'ricochet_disc');
          const bounces = (isEvo ? 7 : (2 + discLv)) + pierceLv + ocPierce;
          for (let i = 0; i < count; i++) {
            if (state.bullets.length >= 260) break;
            const a = baseA + (i - (count - 1) / 2) * 0.22;
            state.bullets.push({
              kind: 'ricochet',
              source: isEvo ? 'evo_cyber_ricochet' : 'ricochet_disc',
              isEvo,
              x: p.x, y: p.y,
              vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
              speed: spd,
              r: (isEvo ? 8.0 : 6.5) * pSize * ocArea,
              dmg: isEvo ? 68 : (28 + discLv * 11),
              bouncesLeft: bounces,
              bounceAmp: isEvo ? 0.12 : 0.08,
              pierce: 0,
              life: isEvo ? 2.4 : 1.9,
              color: isEvo ? '#00f0ff' : '#38bdf8',
              hitSet: new Set()
            });
          }
          window.SoundEngine.play('shoot');
        }
      }
    }

    // 8-b) ☄️ 메테오 스트라이크 / ☄️ 아마겟돈 폴 (화염 범위 유성 폭격)
    const mtLv = u.meteor_strike || 0;
    if (mtLv > 0) {
      t.meteor_strike = (t.meteor_strike || 0) - dt;
      if (t.meteor_strike <= 0) {
        const isEvo = !!evo.evo_armageddon;
        const visible = state.enemies.filter(e => !e.dead && distSq(p.x, p.y, e.x, e.y) < (isEvo ? 600 * 600 : 540 * 540));
        if (visible.length > 0) {
          t.meteor_strike = (isEvo ? 1.85 : Math.max(1.55, 3.10 - mtLv * 0.30)) * cdr * getOcCdrMult(state, 'meteor_strike');
          const drops = (isEvo ? 4 : (1 + Math.floor(mtLv / 2))) + getOcCountAdd(state, 'meteor_strike');
          const blastR = (isEvo ? 132 : (76 + mtLv * 12)) * area * aoeArea * getOcAreaMult(state, 'meteor_strike');
          const dmg = isEvo ? 148 : (44 + mtLv * 20);
          if (!state.pendingMeteors) state.pendingMeteors = [];
          for (let i = 0; i < drops; i++) {
            const pick = visible[Math.floor(Math.random() * visible.length)];
            const tx = clamp(pick.x + (Math.random() - 0.5) * 32, 32, CONFIG.WORLD_SIZE - 32);
            const ty = clamp(pick.y + (Math.random() - 0.5) * 32, 32, CONFIG.WORLD_SIZE - 32);
            const delay = 0.28 + i * 0.10;
            state.pendingMeteors.push({ delay, x: tx, y: ty, r: blastR, dmg, isEvo, visualStarted: i === 0 });
            if (i === 0) {
              addEffect(state, {
                type: 'meteor_drop', x: tx, y: ty, r: blastR,
                color: isEvo ? '#fde047' : '#fb923c', isEvo, life: 0.28, maxLife: 0.28
              });
            }
          }
        }
      }
    }

    // 9) 낙뢰 / 폭풍 심판 (감전 부여)
    const thLv = u.thunder || 0;
    if (thLv > 0) {
      t.thunder = (t.thunder || 0) - dt;
      if (t.thunder <= 0) {
        const isEvo = !!evo.evo_storm_judgment;
        const visible = state.enemies.filter(e => !e.dead && distSq(p.x, p.y, e.x, e.y) < (isEvo ? 580 * 580 : 530 * 530));
        if (visible.length > 0) {
          t.thunder = (isEvo ? 1.05 : Math.max(0.88, 2.35 - thLv * 0.28)) * cdr * getOcCdrMult(state, 'thunder');
          const strikes = (isEvo ? 5 : (1 + Math.floor((thLv + 1) / 2))) + getOcCountAdd(state, 'thunder');
          const blastR = (isEvo ? 95 : (56 + thLv * 10)) * area * aoeArea * getOcAreaMult(state, 'thunder');
          const dmg = isEvo ? 132 : (42 + thLv * 18);
          const dischargedSet = isEvo ? new Set() : null;
          for (let i = 0; i < strikes; i++) {
            const pick = visible[Math.floor(Math.random() * visible.length)];
            addEffect(state, { type: 'thunder', x: pick.x, y: pick.y, r: blastR, life: 0.28, maxLife: 0.28 });
            for (const e of state.enemies) {
              if (!e.dead && distSq(pick.x, pick.y, e.x, e.y) <= blastR * blastR) {
                const st = e.status || {};
                const hadOtherStatus = isEvo && (
                  (st.burn && st.burn.time > 0) ||
                  (st.poison && st.poison.time > 0) ||
                  (st.mark && st.mark.time > 0) ||
                  (st.slow && st.slow > 0) ||
                  (st.stun && st.stun > 0)
                );
                damageEnemy(state, e, dmg, {
                  source: isEvo ? 'evo_storm_judgment' : 'thunder',
                  color: isEvo ? '#fde047' : '#fef08a',
                  forceStatus: 'shock',
                  statusExtra: { dmg: (isEvo ? 24 : 14) * state.stats.dmgMult }
                });
                if (hadOtherStatus && !dischargedSet.has(e)) {
                  dischargedSet.add(e);
                  const near = [];
                  for (const other of state.enemies) {
                    if (other === e || other.dead) continue;
                    const d2 = distSq(e.x, e.y, other.x, other.y);
                    if (d2 <= 210 * 210) near.push({ e: other, d2 });
                  }
                  near.sort((a, b) => a.d2 - b.d2);
                  const arcCount = Math.min(3, near.length);
                  for (let k = 0; k < arcCount; k++) {
                    const arcTarget = near[k].e;
                    damageEnemy(state, arcTarget, 74, {
                      source: 'evo_storm_judgment', color: '#fde047',
                      forceStatus: 'shock', statusExtra: { dmg: 20 * state.stats.dmgMult }
                    });
                    addEffect(state, {
                      type: 'lightning',
                      points: [{ x: e.x, y: e.y }, { x: arcTarget.x, y: arcTarget.y }],
                      color: '#fde047', width: 2.8, life: 0.18, maxLife: 0.18
                    });
                  }
                }
              }
            }
          }
          window.SoundEngine.play('thunder');
        }
      }
    }

    // 10) 블랙홀 / 초거대 특이점
    const bhLv = u.blackhole || 0;
    if (bhLv > 0) {
      t.blackhole = (t.blackhole || 0) - dt;
      if (t.blackhole <= 0) {
        const isEvo = !!evo.evo_singularity;
        const target = findNearestEnemy(state, p.x, p.y, 480);
        if (target) {
          t.blackhole = (isEvo ? 4.3 : Math.max(3.5, 6.1 - bhLv * 0.45)) * cdr * getOcCdrMult(state, 'blackhole');
          state.blackholes.push({
            source: isEvo ? 'evo_singularity' : 'blackhole',
            x: target.x, y: target.y,
            r: (isEvo ? 30 : 18 + bhLv * 2) * area * aoeArea,
            pullR: (isEvo ? 265 : 148 + bhLv * 20) * area * aoeArea,
            dmg: isEvo ? 32 : (11 + bhLv * 4),
            boomDmg: isEvo ? 192 : (48 + bhLv * 20),
            tickTimer: 0,
            life: isEvo ? 4.0 : 2.6 + bhLv * 0.25,
            maxLife: isEvo ? 4.0 : 2.6 + bhLv * 0.25,
            isEvo
          });
        }
      }
    }

    // 11) 화염/독 장판 / 지옥불 역병지대
    const hazLv = u.hazard || 0;
    if (hazLv > 0) {
      t.hazard = (t.hazard || 0) - dt;
      if (t.hazard <= 0) {
        const isEvo = !!evo.evo_hellfire;
        const target = findNearestEnemy(state, p.x, p.y, 470);
        if (target) {
          t.hazard = (isEvo ? 2.1 : Math.max(1.75, 3.5 - hazLv * 0.3)) * cdr * getOcCdrMult(state, 'hazard');
          state.zones.push({
            source: isEvo ? 'evo_hellfire' : 'hazard',
            x: target.x, y: target.y,
            r: (isEvo ? 118 : 60 + hazLv * 10) * area * aoeArea,
            dmg: isEvo ? 30 : (11 + hazLv * 5),
            tickTimer: 0,
            life: isEvo ? 5.6 : 4.2 + hazLv * 0.35,
            maxLife: isEvo ? 5.6 : 4.2 + hazLv * 0.35,
            type: isEvo ? 'hellfire' : 'hazard'
          });
        }
      }
    }

    // 12) 터렛 설치 / 오토 레일포대
    const turLv = u.turret || 0;
    if (turLv > 0) {
      t.turret = (t.turret || 0) - dt;
      if (t.turret <= 0) {
        const isEvo = !!evo.evo_railgun_turret;
        t.turret = (isEvo ? 3.8 : Math.max(4.4, 8.8 - turLv * 0.8)) * cdr * sumCd;
        const maxTurrets = (isEvo ? 4 : (1 + Math.floor(turLv / 2))) + sumAdd;
        let ownedTurrets = 0;
        let oldestOwnedIdx = -1;
        for (let ti = 0; ti < state.turrets.length; ti++) {
          if ((state.turrets[ti].ownerId ?? 0) === p.id) {
            if (oldestOwnedIdx === -1) oldestOwnedIdx = ti;
            ownedTurrets++;
          }
        }
        if (ownedTurrets >= maxTurrets && oldestOwnedIdx !== -1) state.turrets.splice(oldestOwnedIdx, 1);
        const life = (isEvo ? 18 : (11 + turLv * 1.5)) * sumDur;
        state.turrets.push({
          x: p.x, y: p.y,
          life, maxLife: life,
          fireCd: 0.2,
          fireRate: (isEvo ? 0.55 : Math.max(0.18, 0.42 - turLv * 0.045)) * sumCd,
          dmg: isEvo ? 56 : (17 + turLv * 7),
          range: isEvo ? 520 : 350,
          isEvo
        });
      }
    }

    // 13) 네온 카타나 / 월광 진공참 (⚔️ 근접 · v6.992 근접 사거리 축소 · 탄환 베기 제거 · 짧은 검기)
    const katLv = u.katana || 0;
    if (katLv > 0) {
      t.katana = (t.katana || 0) - dt;
      if (t.katana <= 0) {
        const isEvo = !!evo.evo_moonblade;
        t.katana = (isEvo ? 0.52 : Math.max(0.50, 1.05 - katLv * 0.11)) * cdr * getOcCdrMult(state, 'katana');
        const katScale = Math.min(getOcAreaMult(state, 'katana') > 1 ? 1.48 : 1.35, meleeScale * getOcAreaMult(state, 'katana'));
        const range = (isEvo ? 138 : (86 + katLv * 8)) * katScale;
        const baseDmg = isEvo ? 88 : (35 + katLv * 14);
        const slashDmg = isEvo ? baseDmg : Math.round(baseDmg * 1.22);
        const nearTarget = findNearestEnemy(state, p.x, p.y, range * 1.5);
        const faceA = nearTarget
          ? Math.atan2(nearTarget.y - p.y, nearTarget.x - p.x)
          : Math.atan2(p.facingY || 0, p.facingX || 1);
        const halfArc = isEvo ? Math.PI : 1.05; // 약 120도 근접 베기
        const markBonus = isEvo ? 0.48 : (0.30 + katLv * 0.04);

        addEffect(state, {
          type: 'slash', x: p.x, y: p.y, angle: faceA, r: range, arc: halfArc,
          isEvo, color: isEvo ? '#e879f9' : '#00f0ff', life: 0.22, maxLife: 0.22
        });
        if (isEvo) {
          addEffect(state, {
            type: 'slash', x: p.x, y: p.y, angle: faceA + Math.PI * 0.5, r: range * 0.72, arc: Math.PI,
            isEvo: true, color: '#67e8f9', life: 0.20, maxLife: 0.20
          });
        }
        window.SoundEngine.play('shoot');

        for (const e of state.enemies) {
          if (e.dead) continue;
          const d2 = distSq(p.x, p.y, e.x, e.y);
          if (d2 > (range + e.r) * (range + e.r)) continue;
          if (!isEvo) {
            let diff = Math.atan2(e.y - p.y, e.x - p.x) - faceA;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) > halfArc) continue;
          }
          damageEnemy(state, e, slashDmg, {
            source: isEvo ? 'evo_moonblade' : 'katana',
            color: isEvo ? '#f0abfc' : '#67e8f9',
            knockback: isEvo ? 16 : 12,
            forceStatus: 'mark',
            statusDur: 5.0,
            statusExtra: { bonus: markBonus }
          });
        }

        // 짧은 관통 검기 파동 발사 (기본 1방향 / 월광 진공참 4방향)
        const waveAngles = isEvo
          ? [faceA, faceA + Math.PI * 0.5, faceA + Math.PI, faceA + Math.PI * 1.5]
          : [faceA];
        const waveSpd = isEvo ? 480 : 430;
        for (const wa of waveAngles) {
          if (state.bullets.length >= 260) break;
          state.bullets.push({
            kind: 'katana_wave',
            source: isEvo ? 'evo_moonblade' : 'katana',
            isEvo,
            x: p.x + Math.cos(wa) * 14,
            y: p.y + Math.sin(wa) * 14,
            vx: Math.cos(wa) * waveSpd,
            vy: Math.sin(wa) * waveSpd,
            r: (isEvo ? 13 : 10) * meleeScale,
            dmg: Math.round(baseDmg * (isEvo ? 0.80 : 0.75)),
            markBonus,
            pierce: 999,
            life: isEvo ? 0.34 : 0.28,
            color: isEvo ? '#e879f9' : '#00f0ff',
            hitSet: new Set()
          });
        }
      }
    }

    // 14) 썬더 해머(전방 직선 지진 균열 + 끝점 충격파) / 묠니르 스매시(3갈래 지진 균열 + 3낙뢰)
    const hamLv = u.hammer || 0;
    if (hamLv > 0) {
      t.hammer = (t.hammer || 0) - dt;
      if (t.hammer <= 0) {
        const isEvo = !!evo.evo_mjolnir;
        t.hammer = (isEvo ? 1.35 : Math.max(1.20, 2.20 - hamLv * 0.20)) * cdr * getOcCdrMult(state, 'hammer');
        const hamScale = Math.min(getOcAreaMult(state, 'hammer') > 1 ? 1.48 : 1.35, meleeScale * getOcAreaMult(state, 'hammer'));
        const len = (isEvo ? 225 : (135 + hamLv * 15)) * hamScale;
        const width = (isEvo ? 66 : (44 + hamLv * 4)) * hamScale;
        const dmg = isEvo ? 118 : (52 + hamLv * 21);
        const target = findNearestEnemy(state, p.x, p.y, len * 1.25);
        const baseA = target ? Math.atan2(target.y - p.y, target.x - p.x) : Math.atan2(p.facingY || 0, p.facingX || 1);

        triggerHammerQuake(state, baseA, len, width, dmg, isEvo, isEvo);
        if (isEvo) {
          if (!state.pendingSlams) state.pendingSlams = [];
          state.pendingSlams.push({ delay: 0.12, angle: baseA - 0.38, len, width, dmg: dmg * 0.95, isEvo: true, strikeLightning: true });
          state.pendingSlams.push({ delay: 0.12, angle: baseA + 0.38, len, width, dmg: dmg * 0.95, isEvo: true, strikeLightning: true });
        }
      }
    }

    // 15) 플라즈마 화염방사기 / 인페르노 브레스 (⚔️ 근접 💥 범위 🔥 화염 · v6.992 사거리 축소 · 화염 불티 · 탄환 소각 제거)
    const flLv = u.flamer || 0;
    if (flLv > 0) {
      t.flamer = (t.flamer || 0) - dt;
      if (t.flamer <= 0) {
        const isEvo = !!evo.evo_inferno;
        t.flamer = (isEvo ? 0.12 : 0.16) * cdr * getOcCdrMult(state, 'flamer');
        const flScale = Math.min(getOcAreaMult(state, 'flamer') > 1 ? 1.48 : 1.35, meleeScale * getOcAreaMult(state, 'flamer'));
        const range = (isEvo ? 175 : (105 + flLv * 10)) * flScale;
        const target = findNearestEnemy(state, p.x, p.y, range * 1.4);
        const baseA = target ? Math.atan2(target.y - p.y, target.x - p.x) : Math.atan2(p.facingY || 0, p.facingX || 1);
        const halfCone = isEvo ? 0.48 : 0.42;
        const dmg = isEvo ? 34 : (13 + flLv * 5.5);
        const burnDps = (isEvo ? 45 : (14 + flLv * 6)) * state.stats.dmgMult * (isEvo ? 2.0 : 1.0);
        const dirs = isEvo ? [baseA, baseA + Math.PI] : [baseA];

        for (const dirA of dirs) {
          addEffect(state, {
            type: 'flame_cone', x: p.x, y: p.y, angle: dirA, r: range, arc: halfCone,
            isEvo, color: isEvo ? '#38bdf8' : '#fb923c', life: 0.17, maxLife: 0.17
          });
          // v6.992 방향성 화염 불티 파티클 방출 (가시성 & 화염 질감 보강)
          if (state.particles.length < 230) {
            const emberColor = isEvo
              ? (Math.random() < 0.5 ? '#e0f2fe' : '#38bdf8')
              : (Math.random() < 0.5 ? '#fde047' : '#f97316');
            const ex = p.x + Math.cos(dirA) * (range * (0.28 + Math.random() * 0.45));
            const ey = p.y + Math.sin(dirA) * (range * (0.28 + Math.random() * 0.45));
            spawnDirectionalSparks(state, ex, ey, dirA, emberColor, isEvo ? 2 : 2);
          }
          for (const e of state.enemies) {
            if (e.dead) continue;
            const d2 = distSq(p.x, p.y, e.x, e.y);
            if (d2 > (range + e.r) * (range + e.r)) continue;
            let diff = Math.atan2(e.y - p.y, e.x - p.x) - dirA;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) <= halfCone) {
              const isBurning = !!(e.status && e.status.burn && e.status.burn.time > 0);
              const hitDmg = isBurning ? dmg * 1.35 : dmg;
              damageEnemy(state, e, hitDmg, {
                source: isEvo ? 'evo_inferno' : 'flamer',
                color: isEvo ? '#7dd3fc' : '#fb923c',
                knockback: isEvo ? 3 : 2,
                forceStatus: 'burn',
                statusDur: isEvo ? 4.5 : 3.5,
                statusExtra: { dps: burnDps }
              });
            }
          }
        }
      }
    }

    // 16) 키네틱 코일 / 볼트 러너 (⚔️ 근접 💥 범위 ⚡ 전격 · v6.993 p.kineticDist 직접 연동으로 솔로 이동 충전 복구)
    const coilLv = u.coil || 0;
    if (coilLv > 0) {
      const isEvo = !!evo.evo_voltrunner;
      // 시간 경과 자동 충전 (제자리·좁은 보스전 대응) + 이동 충전(p.kineticDist) 통합
      p.kineticDist = (p.kineticDist || 0) + 45 * dt;
      state.kineticDist = p.kineticDist;

      if (isEvo) {
        t.coilAura = (t.coilAura || 0) - dt;
        if (t.coilAura <= 0) {
          t.coilAura = 0.25 * cdr;
          const auraR = 105 * meleeScale;
          addEffect(state, { type: 'ring', x: p.x, y: p.y, r: 20, maxR: auraR, color: '#38bdf8', life: 0.22, maxLife: 0.22 });
          for (const e of state.enemies) {
            if (!e.dead && distSq(p.x, p.y, e.x, e.y) <= auraR * auraR) {
              damageEnemy(state, e, 32, {
                source: 'evo_voltrunner', color: '#7dd3fc',
                forceStatus: 'shock', statusExtra: { dmg: 22 * state.stats.dmgMult }
              });
            }
          }
        }
      }

      const threshold = Math.max(60, 130 - coilLv * 12) * cdr;
      if ((p.kineticDist || 0) >= threshold) {
        p.kineticDist -= threshold;
        state.kineticDist = p.kineticDist;
        const ringR = (isEvo ? 165 : (102 + coilLv * 10)) * meleeScale;
        const dmg = isEvo ? 96 : (42 + coilLv * 17);
        p.coilSpeedTimer = Math.max(p.coilSpeedTimer || 0, 1.5);
        addEffect(state, { type: 'shockwave', x: p.x, y: p.y, r: 16, maxR: ringR, color: isEvo ? '#fde047' : '#38bdf8', life: 0.34, maxLife: 0.34 });
        window.SoundEngine.play('thunder');

        for (const e of state.enemies) {
          if (!e.dead && distSq(p.x, p.y, e.x, e.y) <= ringR * ringR) {
            damageEnemy(state, e, dmg, {
              source: isEvo ? 'evo_voltrunner' : 'coil',
              color: isEvo ? '#fde047' : '#38bdf8',
              knockback: isEvo ? 20 : 14,
              forceStatus: 'shock', statusExtra: { dmg: (isEvo ? 28 : 18) * state.stats.dmgMult }
            });
          }
        }

        if (isEvo) {
          const visited = new Set();
          const pts = [{ x: p.x, y: p.y }];
          let curr = findNearestEnemy(state, p.x, p.y, 240, visited);
          for (let j = 0; j < 8 && curr; j++) {
            visited.add(curr);
            pts.push({ x: curr.x, y: curr.y });
            damageEnemy(state, curr, dmg * 0.85, {
              source: 'evo_voltrunner', color: '#fde047',
              forceStatus: 'shock', statusExtra: { dmg: 26 * state.stats.dmgMult }
            });
            curr = findNearestEnemy(state, curr.x, curr.y, 180, visited);
          }
          if (pts.length > 1) {
            addEffect(state, { type: 'lightning', points: pts, color: '#fde047', width: 3.4, life: 0.24, maxLife: 0.24 });
          }
        }
      }
    }

    // 17) 🩸 선혈 가시 / 선혈 지배 영역 (💥 범위 ☠️ 독 · v6.995 크림슨 적 발밑 핏빛 가시 분출)
    const bsLv = u.blood_spike || 0;
    if (bsLv > 0) {
      t.blood_spike = (t.blood_spike || 0) - dt;
      if (t.blood_spike <= 0) {
        const isEvo = !!evo.evo_hemorrhage_domain;
        const cands = state.enemies.filter(e => !e.dead && (e.invulnTimer || 0) <= 0 && distSq(p.x, p.y, e.x, e.y) <= 520 * 520);
        if (cands.length > 0) {
          t.blood_spike = (isEvo ? 1.35 : Math.max(1.30, 2.45 - bsLv * 0.20)) * cdr * getOcCdrMult(state, 'blood_spike');
          const count = (isEvo ? 5 : (1 + Math.floor(bsLv / 2))) + getOcCountAdd(state, 'blood_spike');
          const ocArea = getOcAreaMult(state, 'blood_spike');
          const spikeR = (isEvo ? 68 : (48 + bsLv * 5)) * area * aoeArea * ocArea;
          const missingNorm = clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
          const dmg = Math.round((isEvo ? 88 : (36 + bsLv * 14)) * (1 + missingNorm * (isEvo ? 0.65 : 0.45)));
          const poisonDps = (isEvo ? 18 : (8 + bsLv * 3)) * state.stats.dmgMult;
          const src = isEvo ? 'evo_hemorrhage_domain' : 'blood_spike';
          window.SoundEngine.play('slash');

          for (let si = 0; si < count; si++) {
            const pick = cands[Math.floor(Math.random() * cands.length)];
            const sx = clamp(pick.x + (Math.random() - 0.5) * 26, 24, CONFIG.WORLD_SIZE - 24);
            const sy = clamp(pick.y + (Math.random() - 0.5) * 26, 24, CONFIG.WORLD_SIZE - 24);
            addEffect(state, {
              type: 'blood_spike', x: sx, y: sy, r: spikeR,
              isEvo, color: isEvo ? '#ff2a85' : '#e11d48', life: 0.36, maxLife: 0.36
            });
            spawnParticles(state, sx, sy, '#fb7185', isEvo ? 6 : 4, 140);
            for (const e of state.enemies) {
              if (!e.dead && distSq(sx, sy, e.x, e.y) <= (spikeR + e.r) * (spikeR + e.r)) {
                damageEnemy(state, e, dmg, {
                  source: src, color: '#fb7185', knockback: 14,
                  forceStatus: 'poison', statusDur: 4.5, statusExtra: { dps: poisonDps }
                });
                if (isEvo && !e.dead) {
                  applyStatus(state, e, 'poison', 4.5, { dps: poisonDps });
                }
              }
            }
            if (isEvo && state.zones.length < 36) {
              state.zones.push({
                source: src,
                x: sx, y: sy,
                r: spikeR * 0.80,
                dmg: 22,
                burnDps: poisonDps,
                tickTimer: 0.2,
                life: 2.2, maxLife: 2.2,
                type: 'blood_pool'
              });
            }
          }
        }
      }
    }

    // 18) 테슬라 파일런 / 테슬라 요새 (🤖 소환 💥 범위 ⚡ 전격)
    const pyLv = u.pylon || 0;
    if (pyLv > 0) {
      if (!state.pylons) state.pylons = [];
      t.pylon = (t.pylon || 0) - dt;
      if (t.pylon <= 0) {
        const isEvo = !!evo.evo_fortress;
        t.pylon = (isEvo ? 2.4 : Math.max(2.6, 5.2 - pyLv * 0.45)) * cdr * sumCd;
        const maxPylons = (isEvo ? 4 : (2 + Math.floor((pyLv + 1) / 2))) + sumAdd;
        if (state.pylons.length >= maxPylons) state.pylons.shift();
        const life = (isEvo ? 24 : (12 + pyLv * 2)) * sumDur;
        state.pylons.push({
          x: clamp(p.x + (Math.random() - 0.5) * 24, 30, CONFIG.WORLD_SIZE - 30),
          y: clamp(p.y + (Math.random() - 0.5) * 24, 30, CONFIG.WORLD_SIZE - 30),
          r: isEvo ? 14 : 12,
          linkR: (isEvo ? 540 : (370 + pyLv * 28)) * area * aoeArea,
          dmg: isEvo ? Math.round((18 + pyLv * 8) * 2.2) : (18 + pyLv * 8),
          life, maxLife: life,
          isEvo
        });
      }
    }

    // 19) 크림슨 랜스 / 블러드 리퍼 (🎯 투사체 ☠️ 독 · v6.993 하이리스크-하이리턴 광전사 리워크)
    const lnLv = u.lance || 0;
    if (lnLv > 0) {
      t.lance = (t.lance || 0) - dt;
      if (t.lance <= 0) {
        const isEvo = !!evo.evo_blood_reaper;
        const target = findNearestEnemy(state, p.x, p.y, 640);
        if (target) {
          t.lance = (isEvo ? 0.92 : Math.max(0.95, 1.95 - lnLv * 0.18)) * cdr * getOcCdrMult(state, 'lance');
          if (isEvo) {
            const minSafeHp = Math.max(1, Math.floor((p.maxHp || CONFIG.PLAYER_BASE_HP) * 0.20));
            if (p.hp > minSafeHp) {
              const hpCost = p.hp * 0.04;
              p.hp = Math.max(minSafeHp, p.hp - hpCost);
              onPlayerHpLost(state, p);
            }
          } else if (p.hp > 1) {
            const hpCost = p.hp * 0.025;
            p.hp = Math.max(1, p.hp - hpCost);
            onPlayerHpLost(state, p);
          }
          const missingRatio = clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
          const lanceDmg = isEvo ? Math.round(86 * (1 + missingRatio * 0.65)) : (48 + lnLv * 22);
          const count = (isEvo ? (5 + Math.floor(multiLv / 2)) : (1 + Math.floor(multiLv / 2))) + getOcCountAdd(state, 'lance');
          const baseA = Math.atan2(target.y - p.y, target.x - p.x);
          const spread = isEvo ? 0.16 : 0.12;
          const speed = (isEvo ? 660 : 590) * (1 + pierceLv * 0.10) * pSpeed;
          const lnOcArea = getOcAreaMult(state, 'lance');
          const lnOcPierce = getOcPierceAdd(state, 'lance');
          for (let i = 0; i < count; i++) {
            const a = baseA + (i - (count - 1) / 2) * spread;
            state.bullets.push({
              kind: 'lance',
              source: isEvo ? 'evo_blood_reaper' : 'lance',
              isEvo,
              x: p.x, y: p.y,
              vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
              r: (isEvo ? 8.5 : 6.0) * pSize * lnOcArea,
              dmg: lanceDmg,
              pierce: (isEvo ? 12 : 6) + pierceLv + lnOcPierce,
              life: 1.45,
              color: isEvo ? '#ff2a85' : '#e11d48',
              hitSet: new Set()
            });
          }
          window.SoundEngine.play('shoot');
        }
      }
    }

    // 20) 아이시클 랜스 / 글레이셔 배라지 (🎯 투사체 ❄️ 냉기)
    const icLv = u.icicle || 0;
    if (icLv > 0) {
      t.icicle = (t.icicle || 0) - dt;
      if (t.icicle <= 0) {
        const isEvo = !!evo.evo_glacier_lance;
        const target = findNearestEnemy(state, p.x, p.y, isEvo ? 660 : 600);
        if (target) {
          t.icicle = (isEvo ? 0.38 : Math.max(0.73, 1.05 - (icLv - 1) * 0.08)) * cdr * getOcCdrMult(state, 'icicle');
          const count = isEvo ? (3 + Math.floor(multiLv / 2)) : (1 + Math.floor(multiLv / 2));
          const baseA = Math.atan2(target.y - p.y, target.x - p.x);
          const spread = isEvo ? 0.16 : 0.12;
          const speed = (isEvo ? 660 : 590) * (1 + pierceLv * 0.10) * pSpeed;
          for (let i = 0; i < count; i++) {
            const a = baseA + (i - (count - 1) / 2) * spread;
            state.bullets.push({
              kind: 'icicle',
              source: isEvo ? 'evo_glacier_lance' : 'icicle',
              isEvo,
              x: p.x, y: p.y,
              vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
              r: (isEvo ? 7.2 : 5.4) * pSize,
              dmg: isEvo ? 64 : (26 + icLv * 12),
              pierce: (isEvo ? 5 : (2 + Math.floor(icLv / 2))) + pierceLv,
              life: isEvo ? 1.35 : 1.25,
              color: isEvo ? '#a5f3fc' : '#38bdf8',
              hitSet: new Set()
            });
          }
          window.SoundEngine.play('shoot');
        }
      }
    }

    // 21) 네온 트레일 / 피닉스 웨이크 (💥 범위 🔥 화염 · v6.993 p.trailDist 직접 연동으로 솔로 미생성 버그 수정 + 점화 불티)
    const trLv = u.trail || 0;
    if (trLv > 0) {
      const isEvo = !!evo.evo_phoenix_wake;
      const stepDist = 36;
      const maxTrails = isEvo ? 20 : 14;
      while ((p.trailDist || 0) >= stepDist) {
        p.trailDist -= stepDist;
        state.trailDist = p.trailDist;
        let trailCount = 0;
        let oldestIdx = -1;
        for (let i = 0; i < state.zones.length; i++) {
          if (state.zones[i].isTrail && (state.zones[i].ownerId ?? 0) === p.id) {
            if (oldestIdx === -1) oldestIdx = i;
            trailCount++;
          }
        }
        if (trailCount >= maxTrails && oldestIdx !== -1) {
          state.zones.splice(oldestIdx, 1);
        }
        const curSpd = Math.max(Math.hypot(p.vx || 0, p.vy || 0), state.stats.moveSpeed || CONFIG.PLAYER_BASE_SPEED);
        const spdRatio = clamp((curSpd - CONFIG.PLAYER_BASE_SPEED) / (CONFIG.PLAYER_BASE_SPEED * 0.6), 0, 1);
        const spdBonus = 1 + spdRatio * 0.25;
        const life = isEvo ? 4.5 : (2.4 + trLv * 0.35);
        state.zones.push({
          source: isEvo ? 'evo_phoenix_wake' : 'trail',
          isTrail: true,
          x: p.x, y: p.y,
          r: (isEvo ? 58 : (28 + trLv * 5)) * area * aoeArea,
          dmg: (isEvo ? 42 : (12 + trLv * 6)) * spdBonus,
          burnDps: (isEvo ? ((10 + 5 * 5) * 2) : (10 + trLv * 5)) * state.stats.dmgMult,
          tickTimer: 0,
          life, maxLife: life,
          type: isEvo ? 'phoenix_wake' : 'fire_trail'
        });
        // 발밑 점화 불티 파티클
        if (state.particles.length < 235) {
          spawnParticles(state, p.x, p.y, isEvo ? '#7dd3fc' : '#fb923c', isEvo ? 3 : 2, 70);
        }
      }
    }

    // 22) 🛡️ 이지스 배시 / 타이탄 방벽 (⚔️ 근접 💥 범위 · v6.992 근접 범위 대폭 축소 · 탄환 패링 삭제 · 3기 타격 임시 방벽)
    const bashLv = u.aegis_bash || 0;
    if (bashLv > 0) {
      t.aegis_bash = (t.aegis_bash || 0) - dt;
      if (t.aegis_bash <= 0) {
        const isEvo = !!evo.evo_titan_aegis;
        t.aegis_bash = (isEvo ? 1.10 : Math.max(0.95, 1.75 - bashLv * 0.16)) * cdr * getOcCdrMult(state, 'aegis_bash');
        const bashEff = Math.min(getOcAreaMult(state, 'aegis_bash') > 1 ? 1.42 : 1.25, bashScale * getOcAreaMult(state, 'aegis_bash'));
        const bashR = (isEvo ? 96 : (62 + bashLv * 5)) * bashEff;
        const nearTarget = findNearestEnemy(state, p.x, p.y, bashR * 1.55);
        const faceA = nearTarget
          ? Math.atan2(nearTarget.y - p.y, nearTarget.x - p.x)
          : Math.atan2(p.facingY || 0, p.facingX || 1);
        const arc = isEvo ? Math.PI : 0.88; // 약 100도 컴팩트 근접 방패 충격파

        const hpScaleDmg = p.maxHp * (isEvo ? 0.50 : (0.16 + bashLv * 0.04));
        const dmg = (isEvo ? 98 : (32 + bashLv * 13)) + hpScaleDmg;

        window.SoundEngine.play('shockwave');
        if (isEvo) {
          addEffect(state, { type: 'shockwave', x: p.x, y: p.y, r: 16, maxR: bashR, color: '#ffd166', life: 0.34, maxLife: 0.34 });
        } else {
          addEffect(state, { type: 'slash', x: p.x, y: p.y, r: bashR, angle: faceA, arc, color: '#38bdf8', isEvo: false, life: 0.24, maxLife: 0.24 });
        }

        let hitCount = 0;
        for (const e of state.enemies) {
          if (e.dead) continue;
          const d2 = distSq(p.x, p.y, e.x, e.y);
          if (d2 > (bashR + e.r) * (bashR + e.r)) continue;
          if (!isEvo) {
            let diff = Math.atan2(e.y - p.y, e.x - p.x) - faceA;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) > arc + 0.12) continue;
          }
          hitCount++;
          damageEnemy(state, e, dmg, {
            source: isEvo ? 'evo_titan_aegis' : 'aegis_bash',
            color: isEvo ? '#ffd166' : '#38bdf8',
            knockback: isEvo ? 44 : 34
          });
          if (!e.dead && !e.isBoss) {
            applyStatus(state, e, 'stun', isEvo ? 0.90 : 0.60);
          }
        }

        // 3기 이상 강타 시 1.8초 임시 방벽 (+15% 피해감소 & 에너지 실드 쿨 -0.6초)
        if (hitCount >= 3) {
          p.bashGuardTimer = Math.max(p.bashGuardTimer || 0, 1.8);
          if (p.shieldUnlocked && !p.shieldReady && p.shieldCd > 0) {
            p.shieldCd = Math.max(0, p.shieldCd - 0.6);
          }
        }
        // 타이탄 방벽 진화: 적중 시 체력 +3 회복 (내부 쿨 1.5s)
        if (isEvo && hitCount > 0 && (p._titanHealCd || 0) <= 0 && p.hp < p.maxHp) {
          p._titanHealCd = 1.5;
          p.hp = Math.min(p.maxHp, p.hp + 3);
          addFloatText(state, p.x, p.y - 20, '+3', '#ffd166', 12);
        }
      }
    }

    // 23) 🪃 아크 부메랑 / 오메가 차크람 (🎯 투사체 💥 범위 · 왕복 무한 관통)
    const boomLv = u.arc_boomerang || 0;
    if (boomLv > 0) {
      t.arc_boomerang = (t.arc_boomerang || 0) - dt;
      if (t.arc_boomerang <= 0) {
        const isEvo = !!evo.evo_omega_chakram;
        const target = findNearestEnemy(state, p.x, p.y, 560);
        if (target || isEvo) {
          t.arc_boomerang = (isEvo ? 1.50 : Math.max(1.25, 2.25 - boomLv * 0.20)) * cdr * getOcCdrMult(state, 'arc_boomerang');
          const baseA = target ? Math.atan2(target.y - p.y, target.x - p.x) : Math.atan2(p.facingY || 0, p.facingX || 1);
          const count = isEvo ? (3 + Math.floor(multiLv / 2)) : (1 + Math.floor((boomLv + multiLv) / 2));
          const speed = (isEvo ? 560 : 490) * pSpeed;
          for (let i = 0; i < count; i++) {
            if (state.bullets.length >= 260) break;
            const a = isEvo
              ? baseA + (Math.PI * 2 * i) / count
              : baseA + (i - (count - 1) / 2) * 0.28;
            state.bullets.push({
              kind: 'boomerang',
              source: isEvo ? 'evo_omega_chakram' : 'arc_boomerang',
              isEvo,
              x: p.x, y: p.y,
              vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
              baseSpeed: speed,
              dirX: Math.cos(a), dirY: Math.sin(a),
              phase: 'out',
              phaseTimer: isEvo ? 0.52 : 0.56,
              hoverTick: 0,
              r: (isEvo ? 16 : (10 + boomLv * 1.1)) * area * pSize,
              dmg: isEvo ? 54 : (26 + boomLv * 12),
              pierce: 999,
              life: isEvo ? 3.8 : 2.8,
              color: isEvo ? '#ffd166' : '#38bdf8',
              hitSet: new Set()
            });
          }
          window.SoundEngine.play('shoot');
        }
      }
    }

    // 24) 🎯 레일 저격총 / 오메가 레일캐논 (🎯 투사체 · 보스/고체력 우선 고치명 관통)
    const railLv = u.rail_sniper || 0;
    if (railLv > 0) {
      t.rail_sniper = (t.rail_sniper || 0) - dt;
      if (t.rail_sniper <= 0) {
        const isEvo = !!evo.evo_rail_cannon;
        const maxR2 = 760 * 760;
        let bestTarget = null;
        let bestScore = -1;
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (e.dead || (e.invulnTimer || 0) > 0) continue;
          const d2 = distSq(p.x, p.y, e.x, e.y);
          if (d2 > maxR2) continue;
          const score = (e.isBoss ? 1e9 : (e.isElite ? 1e7 : 0)) + e.maxHp;
          if (score > bestScore) {
            bestScore = score;
            bestTarget = e;
          }
        }
        if (bestTarget) {
          t.rail_sniper = (isEvo ? 1.85 : Math.max(1.55, 2.65 - railLv * 0.22)) * cdr * getOcCdrMult(state, 'rail_sniper');
          t._railRefunded = false;
          const ang = Math.atan2(bestTarget.y - p.y, bestTarget.x - p.x);
          if (isEvo) {
            // 오메가 레일캐논: 100% 확정 치명타 전장 관통 레일 빔 + 충격 폭발
            const len = 980 * area;
            const x2 = p.x + Math.cos(ang) * len;
            const y2 = p.y + Math.sin(ang) * len;
            window.SoundEngine.play('laser');
            state.camera.shake = Math.max(state.camera.shake, 7);
            state.beams.push({
              source: 'evo_rail_cannon', isEvo: true,
              angle: ang, len,
              x1: p.x, y1: p.y, x2, y2,
              width: 22 * area, dmg: 135,
              bonusCrit: 1.0,
              tickTimer: 0, life: 0.26, maxLife: 0.26,
              color: '#fde047'
            });
            addEffect(state, { type: 'explosion', x: bestTarget.x, y: bestTarget.y, r: 12, maxR: 92 * area, color: '#fde047', life: 0.28, maxLife: 0.28 });
            for (const e of state.enemies) {
              if (!e.dead && distSq(bestTarget.x, bestTarget.y, e.x, e.y) <= (92 * area) * (92 * area)) {
                damageEnemy(state, e, 110, { source: 'evo_rail_cannon', color: '#fde047', bonusCrit: 1.0 });
              }
            }
          } else {
            const count = 1 + Math.floor(multiLv / 3);
            const speed = 980 * pSpeed;
            for (let i = 0; i < count; i++) {
              const a = ang + (i - (count - 1) / 2) * 0.08;
              state.bullets.push({
                kind: 'rail',
                source: 'rail_sniper',
                isEvo: false,
                x: p.x, y: p.y,
                vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
                r: 5.5 * pSize,
                dmg: 62 + railLv * 28,
                bonusCrit: 0.45,
                pierce: 4 + railLv + pierceLv,
                life: 0.95,
                color: '#fde047',
                hitSet: new Set()
              });
            }
            window.SoundEngine.play('laser');
          }
        }
      }
    }

    // 25) ⛓️ 선혈 사슬 / 선혈 역병 사슬 (⚔️ 근접 💥 범위 ☠️ 독 · v6.995 크림슨 자해 혈채찍 리메이크)
    const whipLv = u.blood_whip || 0;
    if (whipLv > 0) {
      t.blood_whip = (t.blood_whip || 0) - dt;
      if (t.blood_whip <= 0) {
        const isEvo = !!evo.evo_crimson_chains;
        t.blood_whip = (isEvo ? 0.72 : Math.max(0.70, 1.38 - whipLv * 0.13)) * cdr * getOcCdrMult(state, 'blood_whip');
        const minSafeHp = Math.max(1, Math.floor((p.maxHp || CONFIG.PLAYER_BASE_HP) * 0.20));
        if (p.hp > minSafeHp) {
          const hpCost = p.hp * (isEvo ? 0.03 : 0.02);
          p.hp = Math.max(minSafeHp, p.hp - hpCost);
          onPlayerHpLost(state, p);
        }
        const baseA = Math.abs(p.facingX || 0) >= Math.abs(p.facingY || 0)
          ? ((p.facingX || 1) >= 0 ? 0 : Math.PI)
          : ((p.facingY || 0) >= 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
        const dirs = isEvo
          ? [baseA, baseA + Math.PI, baseA + Math.PI * 0.5, baseA - Math.PI * 0.5]
          : [baseA, baseA + Math.PI];
        const whipScale = Math.min(getOcAreaMult(state, 'blood_whip') > 1 ? 1.48 : 1.35, meleeScale * getOcAreaMult(state, 'blood_whip'));
        const len = (isEvo ? 158 : (104 + whipLv * 9)) * whipScale;
        const halfW = (isEvo ? 21 : 16) * whipScale;
        const missingNorm = clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
        const dmg = Math.round((isEvo ? 78 : (30 + whipLv * 12)) * (1 + missingNorm * (isEvo ? 0.60 : 0.50)));
        const poisonDps = (isEvo ? 18 : (8 + whipLv * 3)) * state.stats.dmgMult;
        const src = isEvo ? 'evo_crimson_chains' : 'blood_whip';

        let killedAny = false;
        for (let di = 0; di < dirs.length; di++) {
          const a = dirs[di];
          const x2 = clamp(p.x + Math.cos(a) * len, 12, CONFIG.WORLD_SIZE - 12);
          const y2 = clamp(p.y + Math.sin(a) * len, 12, CONFIG.WORLD_SIZE - 12);
          addEffect(state, {
            type: 'whip_lash', x1: p.x, y1: p.y, x2, y2, r: halfW,
            isEvo, color: isEvo ? '#ff2a85' : '#e11d48', life: 0.22, maxLife: 0.22
          });
          for (const e of state.enemies) {
            if (e.dead) continue;
            if (pointToSegDistSq(e.x, e.y, p.x, p.y, x2, y2) <= (halfW + e.r) * (halfW + e.r)) {
              const died = damageEnemy(state, e, dmg, {
                source: src, color: isEvo ? '#fda4af' : '#fb7185',
                knockback: isEvo ? 20 : 14,
                forceStatus: 'poison', statusDur: 4.5, statusExtra: { dps: poisonDps }
              });
              if (isEvo && !e.dead) {
                applyStatus(state, e, 'poison', 4.5, { dps: poisonDps });
              }
              if (died) killedAny = true;
            }
          }
        }
        if (isEvo && killedAny && (p._scytheHealCd || 0) <= 0) {
          p._scytheHealCd = 0.35;
          p.hp = Math.min(p.maxHp, p.hp + 2);
          addFloatText(state, p.x, p.y - 20, '+2', '#fb7185', 11);
        }
        window.SoundEngine.play('slash');
      }
    }

    // 26) 🩸 혈광 낫 / 🌑 크림슨 이클립스 (⚔️ 근접 💥 범위 · v6.993 범위 추가 축소 · 탄환 베기 없음 · 저체력 폭주 · 처치 회복)
    const scytheLv = u.blood_scythe || 0;
    if (scytheLv > 0) {
      t.blood_scythe = (t.blood_scythe || 0) - dt;
      if (t.blood_scythe <= 0) {
        const isEvo = !!evo.evo_crimson_eclipse;
        t.blood_scythe = (isEvo ? 0.72 : Math.max(0.75, 1.50 - scytheLv * 0.14)) * cdr * getOcCdrMult(state, 'blood_scythe');
        const scyScale = Math.min(getOcAreaMult(state, 'blood_scythe') > 1 ? 1.48 : 1.35, meleeScale * getOcAreaMult(state, 'blood_scythe'));
        const range = (isEvo ? 108 : (68 + scytheLv * 6)) * scyScale;
        const missingNorm = clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
        const bloodScale = 1 + missingNorm * (isEvo ? 0.75 : 0.45);
        const dmg = Math.round((isEvo ? 92 : (38 + scytheLv * 14)) * bloodScale);
        const nearTarget = findNearestEnemy(state, p.x, p.y, range * 1.5);
        const faceA = nearTarget
          ? Math.atan2(nearTarget.y - p.y, nearTarget.x - p.x)
          : Math.atan2(p.facingY || 0, p.facingX || 1);
        const halfArc = isEvo ? Math.PI : 1.48;
        const src = isEvo ? 'evo_crimson_eclipse' : 'blood_scythe';

        addEffect(state, {
          type: 'slash', x: p.x, y: p.y, angle: faceA, r: range, arc: halfArc,
          isEvo, color: isEvo ? '#ff2a85' : '#f43f5e', life: 0.24, maxLife: 0.24
        });
        if (isEvo) {
          addEffect(state, {
            type: 'slash', x: p.x, y: p.y, angle: faceA + Math.PI, r: range * 0.76, arc: Math.PI,
            isEvo: true, color: '#fda4af', life: 0.22, maxLife: 0.22
          });
        }

        let killedAny = false;
        for (const e of state.enemies) {
          if (e.dead) continue;
          if (distSq(p.x, p.y, e.x, e.y) > (range + e.r) * (range + e.r)) continue;
          let diff = Math.atan2(e.y - p.y, e.x - p.x) - faceA;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) <= halfArc) {
            const died = damageEnemy(state, e, dmg, {
              source: src, color: '#fb7185', knockback: isEvo ? 20 : 14
            });
            if (died) killedAny = true;
          }
        }
        if (killedAny && (p._scytheHealCd || 0) <= 0) {
          p._scytheHealCd = 0.35;
          const heal = isEvo ? 4.0 : 2.0;
          p.hp = Math.min(p.maxHp, p.hp + heal);
          addFloatText(state, p.x, p.y - 20, `+${Math.round(heal)}`, '#fb7185', 11);
        }
        // 진화 시 4방향 짧은 흡혈 검기 파동 발사
        if (isEvo && state.bullets.length < 240) {
          for (let wi = 0; wi < 4; wi++) {
            const wa = faceA + (Math.PI * 0.5) * wi;
            state.bullets.push({
              kind: 'blood_wave', source: 'evo_crimson_eclipse', isEvo: true,
              x: p.x, y: p.y,
              vx: Math.cos(wa) * 400, vy: Math.sin(wa) * 400,
              r: 8.5 * meleeScale, dmg: Math.round(54 * bloodScale),
              pierce: 99, life: 0.28, color: '#f43f5e', hitSet: new Set()
            });
          }
        }
        window.SoundEngine.play('slash');
      }
    }

    // 27) 🏹 포톤 석궁 / ✨ 스타라이트 볼트 (🎯 투사체 · 보스/표식 우선 고치명 2~5연발 · 치명 분열 광파)
    const bowLv = u.photon_crossbow || 0;
    if (bowLv > 0) {
      t.photon_crossbow = (t.photon_crossbow || 0) - dt;
      if (t.photon_crossbow <= 0) {
        const isEvo = !!evo.evo_starlight_bow;
        const maxR2 = 680 * 680;
        let bestTarget = null;
        let bestScore = -1;
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (e.dead || (e.invulnTimer || 0) > 0) continue;
          const d2 = distSq(p.x, p.y, e.x, e.y);
          if (d2 > maxR2) continue;
          const markedBonus = (e.status && e.status.mark && e.status.mark.time > 0) ? 1e8 : 0;
          const score = (e.isBoss ? 1e9 : (e.isElite ? 1e7 : 0)) + markedBonus + (1e6 - d2);
          if (score > bestScore) {
            bestScore = score;
            bestTarget = e;
          }
        }
        if (bestTarget) {
          t.photon_crossbow = (isEvo ? 0.62 : Math.max(0.58, 1.25 - bowLv * 0.12)) * cdr * getOcCdrMult(state, 'photon_crossbow');
          const count = (isEvo ? 5 : 2) + Math.floor(multiLv / 2);
          const baseA = Math.atan2(bestTarget.y - p.y, bestTarget.x - p.x);
          const spread = isEvo ? 0.11 : 0.10;
          const speed = (isEvo ? 820 : 720) * (1 + pierceLv * 0.08) * pSpeed;
          for (let i = 0; i < count; i++) {
            const a = baseA + (i - (count - 1) / 2) * spread;
            state.bullets.push({
              kind: 'photon_arrow',
              source: isEvo ? 'evo_starlight_bow' : 'photon_crossbow',
              isEvo,
              x: p.x, y: p.y,
              vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
              r: (isEvo ? 6.0 : 4.6) * pSize,
              dmg: isEvo ? 56 : (26 + bowLv * 11),
              bonusCrit: isEvo ? 0.55 : 0.20,
              pierce: (isEvo ? 5 : 2) + pierceLv,
              life: 1.05,
              color: isEvo ? '#67e8f9' : '#34d399',
              hitSet: new Set()
            });
          }
          window.SoundEngine.play('shoot');
        }
      }
    }

    // 28) 🛰️ 이온 캐논 / ☄️ 오비탈 저지먼트 (💥 범위 ⚡ 전격 · 보스/고체력 우선 궤도 이온 포격 · 실드 파괴 · 표식)
    const ionLv = u.ion_cannon || 0;
    if (ionLv > 0) {
      t.ion_cannon = (t.ion_cannon || 0) - dt;
      if (t.ion_cannon <= 0) {
        const isEvo = !!evo.evo_orbital_judgment;
        const maxR2 = 640 * 640;
        const targets = [];
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (e.dead || (e.invulnTimer || 0) > 0) continue;
          const d2 = distSq(p.x, p.y, e.x, e.y);
          if (d2 <= maxR2) {
            const pri = (e.isBoss ? 1e9 : (e.isElite ? 1e7 : 0)) + e.maxHp;
            targets.push({ e, pri });
          }
        }
        if (targets.length > 0) {
          targets.sort((a, b) => b.pri - a.pri);
          t.ion_cannon = (isEvo ? 1.75 : Math.max(1.60, 3.05 - ionLv * 0.28)) * cdr * getOcCdrMult(state, 'ion_cannon');
          const strikes = isEvo ? 3 : (ionLv >= 4 ? 2 : 1);
          const blastR = (isEvo ? 128 : (76 + ionLv * 11)) * area * aoeArea;
          const baseDmg = isEvo ? 148 : (54 + ionLv * 24);
          const src = isEvo ? 'evo_orbital_judgment' : 'ion_cannon';

          for (let s = 0; s < strikes; s++) {
            const pick = targets[s % targets.length].e;
            const tx = clamp(pick.x + (s > 0 && targets.length === 1 ? (Math.random() - 0.5) * 34 : 0), 32, CONFIG.WORLD_SIZE - 32);
            const ty = clamp(pick.y + (s > 0 && targets.length === 1 ? (Math.random() - 0.5) * 34 : 0), 32, CONFIG.WORLD_SIZE - 32);
            addEffect(state, {
              type: 'ion_beam', x: tx, y: ty, r: blastR,
              isEvo, color: isEvo ? '#fde047' : '#38bdf8', life: 0.38, maxLife: 0.38
            });
            addEffect(state, {
              type: 'explosion', x: tx, y: ty, r: 14, maxR: blastR,
              color: isEvo ? '#fde047' : '#7dd3fc', life: 0.28, maxLife: 0.28
            });
            if (isEvo) {
              state.eBullets = state.eBullets.filter(b => distSq(tx, ty, b.x, b.y) > blastR * blastR);
            }
            for (const e of state.enemies) {
              if (!e.dead && distSq(tx, ty, e.x, e.y) <= (blastR + e.r) * (blastR + e.r)) {
                const hitDmg = (e.shield || 0) > 0 ? baseDmg * (isEvo ? 2.0 : 1.5) : baseDmg;
                damageEnemy(state, e, hitDmg, {
                  source: src, color: isEvo ? '#fde047' : '#7dd3fc',
                  bonusCrit: isEvo ? 0.45 : 0.15,
                  forceStatus: 'shock', statusExtra: { dmg: (isEvo ? 26 : 16) * state.stats.dmgMult }
                });
                if (!e.dead) {
                  applyStatus(state, e, 'mark', isEvo ? 5.5 : 4.0, { bonus: isEvo ? 0.50 : 0.30 });
                }
              }
            }
          }
          window.SoundEngine.play('laser');
        }
      }
    }
  }

  // =========================================================
  // 7. 투사체 · 소환수 · 오비탈 · 그레이즈 · 보스 위험지대
  // =========================================================
  function updatePlayerOwnedEntities(state, dt) {
    const p = state.player;
    const u = state.upgrades;
    const evo = state.evolutions;
    const area = state.stats.areaMult;
    const pierceLv = u.pierce || 0;
    const multiLv = u.multishot || 0;
    const comboCdr = 1 - getComboBuffs(state).cdrBonus;
    const feverCdr = state.fever && state.fever.active > 0 ? 0.72 : 1.0;
    const linkCdr = p.coopLinked ? (1 - (CONFIG.COOP_LINK_CDR_BONUS || 0.07)) : 1.0;
    const berserkCdr = 1 - getBerserkRatio(state) * 0.18;
    const burstCdr = (p.overdriveBurstTimer || 0) > 0 ? 0.65 : 1.0;
    const cdr = Math.max(0.22, state.stats.cdrMult * comboCdr * feverCdr * linkCdr * berserkCdr * burstCdr);

    // 피닉스 웨이크 초당 최대 +8 HP 리키 버킷 충전
    state.phoenixHealBudget = Math.min(8, (state.phoenixHealBudget ?? 8) + 8 * dt);

    if (p.shieldUnlocked && !p.shieldReady) {
      p.shieldCd -= dt;
      if (p.shieldCd <= 0) {
        p.shieldCd = 0;
        p.shieldReady = true;
        window.SoundEngine.play('shield');
      }
    }
    if (state.stats.regen > 0 && p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + state.stats.regen * dt);
    }

    // v6.5~6.80 액티브·근접 단기 버프 및 흡혈 내부 쿨다운 타이머 & 네이팜 무적 돌진 경로 처리
    if ((p.skillSpeedTimer || 0) > 0) p.skillSpeedTimer = Math.max(0, p.skillSpeedTimer - dt);
    if ((p.coilSpeedTimer || 0) > 0) p.coilSpeedTimer = Math.max(0, p.coilSpeedTimer - dt);
    if ((p.bashGuardTimer || 0) > 0) p.bashGuardTimer = Math.max(0, p.bashGuardTimer - dt);
    if ((p.plagueLeechTimer || 0) > 0) p.plagueLeechTimer = Math.max(0, p.plagueLeechTimer - dt);
    if ((p._plagueHitCd || 0) > 0) p._plagueHitCd = Math.max(0, p._plagueHitCd - dt);
    if ((p._reaperHealCd || 0) > 0) p._reaperHealCd = Math.max(0, p._reaperHealCd - dt);
    if ((p._lanceKillHealCd || 0) > 0) p._lanceKillHealCd = Math.max(0, p._lanceKillHealCd - dt);
    if ((p._vampHealCd || 0) > 0) p._vampHealCd = Math.max(0, p._vampHealCd - dt);
    if ((p._meleeBossHealCd || 0) > 0) p._meleeBossHealCd = Math.max(0, p._meleeBossHealCd - dt);
    if ((p._meleeKillHealCd || 0) > 0) p._meleeKillHealCd = Math.max(0, p._meleeKillHealCd - dt);
    if ((p._titanHealCd || 0) > 0) p._titanHealCd = Math.max(0, p._titanHealCd - dt);
    if ((p._deadeyeCdrCd || 0) > 0) p._deadeyeCdrCd = Math.max(0, p._deadeyeCdrCd - dt);
    if ((p.overdriveBurstTimer || 0) > 0) p.overdriveBurstTimer = Math.max(0, p.overdriveBurstTimer - dt);
    if ((p.grazeDmgTimer || 0) > 0) p.grazeDmgTimer = Math.max(0, p.grazeDmgTimer - dt);
    if ((p.xpOverchargeTimer || 0) > 0) p.xpOverchargeTimer = Math.max(0, p.xpOverchargeTimer - dt);
    if ((p._grazeThornsCd || 0) > 0) p._grazeThornsCd = Math.max(0, p._grazeThornsCd - dt);
    if ((p._execCdRefundCd || 0) > 0) p._execCdRefundCd = Math.max(0, p._execCdRefundCd - dt);
    if ((p._batHealCd || 0) > 0) p._batHealCd = Math.max(0, p._batHealCd - dt);
    if ((p._scytheHealCd || 0) > 0) p._scytheHealCd = Math.max(0, p._scytheHealCd - dt);
    if ((p._painSparkCd || 0) > 0) p._painSparkCd = Math.max(0, p._painSparkCd - dt);
    if ((p._grazeRicochetCd || 0) > 0) p._grazeRicochetCd = Math.max(0, p._grazeRicochetCd - dt);
    if ((p.painTimer || 0) > 0) {
      p.painTimer = Math.max(0, p.painTimer - dt);
      if (p.painTimer <= 0) p.painStacks = 0;
    }
    if ((p.skillDashTimer || 0) > 0) {
      p.skillDashTimer = Math.max(0, p.skillDashTimer - dt);
      const dashSpd = Math.max(540, (state.stats.moveSpeed || CONFIG.PLAYER_BASE_SPEED) * 2.45);
      p.x = clamp(p.x + (p.skillDashDirX || 1) * dashSpd * dt, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8);
      p.y = clamp(p.y + (p.skillDashDirY || 0) * dashSpd * dt, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8);
      // 돌진 경로 적 탄환 소각 & 적 넉백/화상
      const incinR2 = 54 * 54;
      for (let k = state.eBullets.length - 1; k >= 0; k--) {
        if (distSq(p.x, p.y, state.eBullets[k].x, state.eBullets[k].y) <= incinR2) {
          spawnParticles(state, state.eBullets[k].x, state.eBullets[k].y, '#fb923c', 2, 70);
          state.eBullets.splice(k, 1);
        }
      }
      const dashStageScale = 1 + (Math.max(1, state.stage) - 1) * 0.095;
      const dashPow = p.skillDashPow || (state.stats.skillPowerMult || 1);
      for (const e of state.enemies) {
        if (!e.dead && distSq(p.x, p.y, e.x, e.y) <= (p.r + e.r + 36) * (p.r + e.r + 36)) {
          if ((e._dashHitCd || 0) <= 0) {
            e._dashHitCd = 0.25;
            damageEnemy(state, e, (65 + state.level * 10) * dashStageScale * dashPow, {
              source: 'sk_napalm', color: '#fb923c', knockback: 75, ignoreKbDamp: true,
              forceStatus: 'burn', statusDur: 4.0, statusExtra: { dps: 28 * dashStageScale * state.stats.dmgMult * dashPow }
            });
          }
        }
      }
      p.skillDashNapalmAcc = (p.skillDashNapalmAcc || 0) + dt;
      if (p.skillDashNapalmAcc >= 0.18 && (p.skillDashNapalmLeft || 0) > 0) {
        p.skillDashNapalmAcc = 0;
        p.skillDashNapalmLeft--;
        const dashArea = p.skillDashArea || area;
        state.zones.push({
          source: 'sk_napalm',
          x: clamp(p.x, 40, CONFIG.WORLD_SIZE - 40),
          y: clamp(p.y, 40, CONFIG.WORLD_SIZE - 40),
          r: 92 * dashArea,
          dmg: (28 + state.level * 4.5) * dashStageScale * dashPow,
          burnDps: 30 * dashStageScale * state.stats.dmgMult * dashPow,
          tickTimer: 0,
          life: 5.0, maxLife: 5.0,
          type: 'napalm'
        });
      }
    }

    // 홀로 분신 위치 추적
    const cloneLv = u.clone || 0;
    const meleeArea = state.stats.meleeAreaMult || 1;
    const sumCd = state.stats.summonCdMult || 1;
    const sumAdd = state.stats.summonCountAdd || 0;
    p.trail.push({ x: p.x, y: p.y });
    if (p.trail.length > 72) p.trail.shift();
    state.clones.length = 0;
    if (cloneLv > 0) {
      const cloneCount = evo.evo_mirror ? 3 : Math.min(5, 1 + Math.floor(cloneLv / 2) + sumAdd);
      for (let i = 0; i < cloneCount; i++) {
        const idx = Math.max(0, p.trail.length - 1 - (i + 1) * 12);
        const pos = p.trail[idx] || { x: p.x, y: p.y };
        state.clones.push({ x: pos.x, y: pos.y, ownerId: p.id });
      }
    }

    // 묠니르 스매시 3갈래 지진 균열 대기열 처리
    if (state.pendingSlams && state.pendingSlams.length > 0) {
      for (let i = state.pendingSlams.length - 1; i >= 0; i--) {
        const sl = state.pendingSlams[i];
        sl.delay -= dt;
        if (sl.delay <= 0) {
          triggerHammerQuake(state, sl.angle, sl.len, sl.width, sl.dmg, sl.isEvo, sl.strikeLightning);
          state.pendingSlams.splice(i, 1);
        }
      }
    }

    // 메테오 스트라이크 / 아마겟돈 폴 낙하 대기열 처리
    if (state.pendingMeteors && state.pendingMeteors.length > 0) {
      for (let i = state.pendingMeteors.length - 1; i >= 0; i--) {
        const mt = state.pendingMeteors[i];
        mt.delay -= dt;
        if (!mt.visualStarted && mt.delay <= 0.28) {
          mt.visualStarted = true;
          addEffect(state, {
            type: 'meteor_drop', x: mt.x, y: mt.y, r: mt.r,
            color: mt.isEvo ? '#fde047' : '#fb923c', isEvo: mt.isEvo, life: 0.28, maxLife: 0.28
          });
        }
        if (mt.delay <= 0) {
          triggerMeteorImpact(state, mt.x, mt.y, mt.r, mt.dmg, mt.isEvo);
          state.pendingMeteors.splice(i, 1);
        }
      }
    }

    // 선혈 대재앙 2연속 핏빛 파동 대기열 처리
    if (state.pendingNovas && state.pendingNovas.length > 0) {
      for (let i = state.pendingNovas.length - 1; i >= 0; i--) {
        const nv = state.pendingNovas[i];
        nv.delay -= dt;
        if (nv.delay <= 0) {
          triggerBloodNovaWave(state, nv.r, nv.dmg, nv.isEvo, nv.isOuterWave);
          state.pendingNovas.splice(i, 1);
        }
      }
    }

    // 팬텀 리볼버 / 데스 마크 매그넘 초고속 팬닝 점사 대기열 처리
    if (state.pendingRevolvers && state.pendingRevolvers.length > 0) {
      for (let i = state.pendingRevolvers.length - 1; i >= 0; i--) {
        const rv = state.pendingRevolvers[i];
        rv.delay -= dt;
        if (rv.delay <= 0) {
          state.pendingRevolvers.splice(i, 1);
          if (state.bullets.length < 260) {
            let bestT = null;
            let bestScore = -1;
            const scanR2 = 680 * 680;
            for (let ei = 0; ei < state.enemies.length; ei++) {
              const e = state.enemies[ei];
              if (e.dead || (e.invulnTimer || 0) > 0) continue;
              const d2 = distSq(p.x, p.y, e.x, e.y);
              if (d2 > scanR2) continue;
              const isMarked = !!(e.status && e.status.mark && e.status.mark.time > 0);
              const sc = (e.isBoss ? 100000 : (e.isElite ? 40000 : 0)) + (isMarked ? 25000 : 0) + (680 - Math.sqrt(d2));
              if (sc > bestScore) { bestScore = sc; bestT = e; }
            }
            if (bestT) {
              const a = Math.atan2(bestT.y - p.y, bestT.x - p.x) + (Math.random() - 0.5) * 0.04;
              const spd = (rv.isEvo ? 880 : 780) * (state.stats.projSpeedMult || 1);
              const ocArea = getOcAreaMult(state, 'mark_revolver');
              const ocPierce = getOcPierceAdd(state, 'mark_revolver');
              state.bullets.push({
                kind: 'revolver',
                source: rv.isEvo ? 'evo_death_magnum' : 'mark_revolver',
                isEvo: rv.isEvo,
                isFinisher: rv.isFinisher,
                x: p.x, y: p.y,
                vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
                r: (rv.isFinisher ? 7.5 : (rv.isEvo ? 5.5 : 4.5)) * (state.stats.projSizeMult || 1) * ocArea,
                dmg: rv.dmg,
                bonusCrit: rv.isEvo ? 0.35 : 0.25,
                pierce: (rv.isEvo ? 2 : 1) + pierceLv + ocPierce,
                life: 1.05,
                color: rv.isFinisher ? '#fde047' : (rv.isEvo ? '#34d399' : '#6ee7b7'),
                hitSet: new Set()
              });
              window.SoundEngine.play('shoot');
            }
          }
        }
      }
    }

    // 절대영도 2중 냉기 파동 대기열 처리
    if (state.pendingFrosts && state.pendingFrosts.length > 0) {
      for (let i = state.pendingFrosts.length - 1; i >= 0; i--) {
        const fr = state.pendingFrosts[i];
        fr.delay -= dt;
        if (fr.delay <= 0) {
          triggerAbsoluteZeroWave(state, fr.r, fr.dmg);
          state.pendingFrosts.splice(i, 1);
        }
      }
    }

    // 오비탈 블레이드 / 플라즈마 톱날 폭풍 (v6.992 근접 궤도 축소 · 근접 중 유일한 탄환 분쇄 유지)
    state.orbitals.length = 0;
    const orbLv = u.orbital || 0;
    if (orbLv > 0) {
      const isEvo = !!evo.evo_sawstorm;
      state.orbitalAngle = (state.orbitalAngle || 0) + dt * (isEvo ? 6.2 : 4.2 + orbLv * 0.45);
      const count = isEvo ? 8 : (1 + orbLv);
      const baseDmg = isEvo ? 54 : (23 + orbLv * 10);
      const orbScale = Math.min(1.35, 1 + Math.max(0, area - 1) * 0.5 + Math.max(0, meleeArea - 1));

      for (let i = 0; i < count; i++) {
        const ring = isEvo && i >= 4 ? 1 : 0;
        const ang = state.orbitalAngle * (ring ? -1.18 : 1) + (Math.PI * 2 * (isEvo ? (i % 4) : i)) / (isEvo ? 4 : count);
        const dist = (ring ? 102 : (isEvo ? 64 : (58 + orbLv * 4))) * orbScale;
        const bx = p.x + Math.cos(ang) * dist;
        const by = p.y + Math.sin(ang) * dist;
        const br = (isEvo ? 11.0 : 9.0) * orbScale;

        state.orbitals.push({ x: bx, y: by, r: br, angle: ang, isEvo, ownerId: p.id });

        for (const e of state.enemies) {
          if (e.dead) continue;
          if ((e.orbCd || 0) <= 0 && distSq(bx, by, e.x, e.y) <= (br + e.r) * (br + e.r)) {
            e.orbCd = isEvo ? 0.10 : 0.15;
            damageEnemy(state, e, baseDmg, {
              source: isEvo ? 'evo_sawstorm' : 'orbital',
              color: isEvo ? '#ffd166' : '#00f0ff', knockback: isEvo ? 11 : 8
            });
          }
        }

        if (isEvo || orbLv >= 3) {
          for (let k = state.eBullets.length - 1; k >= 0; k--) {
            const eb = state.eBullets[k];
            if (distSq(bx, by, eb.x, eb.y) <= (br + eb.r + 5) * (br + eb.r + 5)) {
              if (isEvo) {
                spawnParticles(state, eb.x, eb.y, '#ffd166', 3, 75);
                state.eBullets.splice(k, 1);
              } else if (!eb._orbChecked) {
                eb._orbChecked = true;
                if (Math.random() < 0.40) {
                  spawnParticles(state, eb.x, eb.y, '#00f0ff', 3, 75);
                  state.eBullets.splice(k, 1);
                }
              }
            }
          }
        }
      }
    }

    // 보조 드론 / 팬텀 드론 편대
    const droneLv = u.drone || 0;
    const isSwarm = !!evo.evo_swarm;
    for (let i = 0; i < state.drones.length; i++) {
      const d = state.drones[i];
      d.ownerId = p.id;
      d.angle += dt * (isSwarm ? 2.4 : 1.75);
      const orbitR = isSwarm ? 58 : 46;
      d.x += (p.x + Math.cos(d.angle) * orbitR - d.x) * Math.min(1, dt * 8);
      d.y += (p.y + Math.sin(d.angle) * orbitR - d.y) * Math.min(1, dt * 8);

      d.fireCd -= dt;
      if (d.fireCd <= 0) {
        const target = findNearestEnemy(state, d.x, d.y, isSwarm ? 470 : 380);
        if (target) {
          d.fireCd = (isSwarm ? 0.27 : Math.max(0.30, 0.68 - droneLv * 0.08)) * cdr * sumCd;
          const baseA = Math.atan2(target.y - d.y, target.x - d.x);
          const shots = multiLv >= 2 ? 2 : 1;
          for (let s = 0; s < shots; s++) {
            const a = baseA + (shots > 1 ? (s === 0 ? -0.09 : 0.09) : 0);
            state.bullets.push({
              kind: isSwarm && Math.random() < 0.30 ? 'homing' : 'drone',
              source: isSwarm ? 'evo_swarm' : 'drone',
              x: d.x, y: d.y,
              vx: Math.cos(a) * (470 * (1 + pierceLv * 0.08)),
              vy: Math.sin(a) * (470 * (1 + pierceLv * 0.08)),
              speed: 390, r: 3.7,
              dmg: isSwarm ? 27 : (14 + droneLv * 5),
              blastR: 34, pierce: Math.floor(pierceLv / 2),
              life: 1.25, color: isSwarm ? '#ffd166' : '#c084fc', hitSet: new Set()
            });
          }
        }
      }
    }

    // 프로스트 위습 / 블리자드 코어 (❄️ 냉기 광선 & 연쇄 빙결 파쇄)
    const wispLv = u.wisp || 0;
    const isBlizzard = !!evo.evo_blizzard;
    if (state.wisps && state.wisps.length > 0) {
      for (let i = 0; i < state.wisps.length; i++) {
        const w = state.wisps[i];
        w.ownerId = p.id;
        w.angle += dt * (isBlizzard ? 2.6 : 1.9);
        const orbitR = isBlizzard ? 86 : 72;
        const tx = p.x + Math.cos(w.angle) * orbitR + Math.sin(w.angle * 2.3) * 18;
        const ty = p.y + Math.sin(w.angle) * orbitR + Math.cos(w.angle * 1.9) * 18;
        w.x += (tx - w.x) * Math.min(1, dt * 6);
        w.y += (ty - w.y) * Math.min(1, dt * 6);

        w.fireCd -= dt;
        if (w.fireCd <= 0) {
          const target = findNearestEnemy(state, w.x, w.y, isBlizzard ? 500 : 410);
          if (target) {
            w.fireCd = (isBlizzard ? 0.58 : Math.max(0.55, 1.15 - wispLv * 0.12)) * cdr * sumCd;
            const dmg = isBlizzard ? 42 : (18 + wispLv * 8);
            addEffect(state, {
              type: 'frost_beam', x1: w.x, y1: w.y, x2: target.x, y2: target.y,
              isEvo: isBlizzard, color: isBlizzard ? '#a5f3fc' : '#67e8f9', life: 0.18, maxLife: 0.18
            });
            damageEnemy(state, target, dmg, {
              source: isBlizzard ? 'evo_blizzard' : 'wisp',
              color: '#67e8f9',
              forceStatus: 'slow',
              statusDur: isBlizzard ? 4.2 : 3.2
            });
            if (isBlizzard && !target.dead) {
              triggerElementalReaction(state, target, 'react_shatter', 1);
            }
          }
        }
      }
    }

    // 🛰️ 오버 센티널 / 하이퍼 세라핌 (🤖 소환 ⚡ 전격 · 피버 충전 & 피버 중 초전도 낙뢰)
    const sentLv = u.over_sentinel || 0;
    const isSeraph = !!evo.evo_hyper_sentinel;
    if (state.sentinels && state.sentinels.length > 0 && sentLv > 0) {
      const feverActiveNow = !!(state.fever && state.fever.active > 0);
      for (let i = 0; i < state.sentinels.length; i++) {
        const sn = state.sentinels[i];
        sn.ownerId = p.id;
        sn.angle += dt * (isSeraph ? 2.2 : 1.55);
        const orbitR = isSeraph ? 104 : 88;
        const tx = p.x + Math.cos(sn.angle) * orbitR;
        const ty = p.y + Math.sin(sn.angle) * orbitR;
        sn.x += (tx - sn.x) * Math.min(1, dt * 7);
        sn.y += (ty - sn.y) * Math.min(1, dt * 7);

        sn.fireCd -= dt * (feverActiveNow ? 2.0 : 1.0);
        if (sn.fireCd <= 0) {
          const target = findNearestEnemy(state, sn.x, sn.y, isSeraph ? 540 : 440);
          if (target) {
            sn.fireCd = (isSeraph ? 0.44 : Math.max(0.45, 0.96 - sentLv * 0.10)) * cdr * sumCd;
            const dmg = isSeraph ? 46 : (20 + sentLv * 9);
            addEffect(state, {
              type: 'frost_beam', x1: sn.x, y1: sn.y, x2: target.x, y2: target.y,
              isEvo: isSeraph, color: isSeraph ? '#fde047' : '#facc15', life: 0.16, maxLife: 0.16
            });
            damageEnemy(state, target, dmg, {
              source: isSeraph ? 'evo_hyper_sentinel' : 'over_sentinel',
              color: '#fde047',
              forceStatus: 'shock',
              statusDur: 3.0,
              statusExtra: { dmg: (isSeraph ? 22 : 12) * state.stats.dmgMult }
            });
            addFever(state, isSeraph ? 1.8 : 1.2);
          }
        }

        if (isSeraph && feverActiveNow) {
          sn.boltCd = (sn.boltCd || 0.8) - dt;
          if (sn.boltCd <= 0) {
            sn.boltCd = 1.15;
            const boltTarget = findNearestEnemy(state, p.x, p.y, 560);
            if (boltTarget) {
              const bR = 95 * area;
              window.SoundEngine.play('thunder');
              addEffect(state, { type: 'thunder', x: boltTarget.x, y: boltTarget.y, r: bR, maxR: bR, color: '#fde047', life: 0.24, maxLife: 0.24 });
              for (const e of state.enemies) {
                if (!e.dead && distSq(boltTarget.x, boltTarget.y, e.x, e.y) <= bR * bR) {
                  damageEnemy(state, e, 78, { source: 'evo_hyper_sentinel', color: '#fde047', forceStatus: 'shock' });
                }
              }
            }
          }
        }
      }
    }

    // 29) 🦇 블러드 서번트 / 🧛 뱀파이어 로드 편대 (🤖 소환 ☠️ 독 · 고속 추격 물어뜯기 + 맹독 + 체력 흡수)
    const batLv = u.crimson_bat || 0;
    const isVampSwarm = !!evo.evo_vampire_swarm;
    if (state.bats && state.bats.length > 0 && batLv > 0) {
      const batRange = isVampSwarm ? 430 : 330;
      const batSpd = isVampSwarm ? 410 : 320;
      for (let i = 0; i < state.bats.length; i++) {
        const bt = state.bats[i];
        bt.ownerId = p.id;
        bt.angle = (bt.angle || 0) + dt * (isVampSwarm ? 3.4 : 2.5);
        bt.biteCd = Math.max(0, (bt.biteCd || 0) - dt);
        const target = findNearestEnemy(state, p.x, p.y, batRange);
        let tx = p.x + Math.cos(bt.angle) * (isVampSwarm ? 78 : 62);
        let ty = p.y + Math.sin(bt.angle) * (isVampSwarm ? 78 : 62);
        if (target) {
          tx = target.x + Math.cos(bt.angle * 1.7 + i) * 14;
          ty = target.y + Math.sin(bt.angle * 1.7 + i) * 14;
        }
        const dx = tx - bt.x;
        const dy = ty - bt.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 4) {
          const step = Math.min(dist, batSpd * dt);
          bt.x += (dx / dist) * step;
          bt.y += (dy / dist) * step;
        }
        if (bt.biteCd <= 0) {
          const hitEnemy = findNearestEnemy(state, bt.x, bt.y, isVampSwarm ? 30 : 24);
          if (hitEnemy) {
            bt.biteCd = (isVampSwarm ? 0.30 : Math.max(0.32, 0.56 - batLv * 0.05)) * cdr * sumCd;
            let bDmg = isVampSwarm ? 46 : (17 + batLv * 7);
            if (isVampSwarm && hitEnemy.hp <= (hitEnemy.maxHp || 1) * 0.40) bDmg *= 1.35;
            damageEnemy(state, hitEnemy, bDmg, {
              source: isVampSwarm ? 'evo_vampire_swarm' : 'crimson_bat',
              color: isVampSwarm ? '#ff2a85' : '#fb7185'
            });
            if (!hitEnemy.dead) {
              applyStatus(state, hitEnemy, 'poison', 4.5, { dps: (isVampSwarm ? 18 : 10) * state.stats.dmgMult });
              if (isVampSwarm) {
                applyStatus(state, hitEnemy, 'poison', 4.5, { dps: 18 * state.stats.dmgMult }, 1);
              }
            }
            if ((p._batHealCd || 0) <= 0 && p.hp < p.maxHp) {
              p._batHealCd = isVampSwarm ? 0.45 : 0.70;
              const heal = isVampSwarm ? 3.0 : 2.0;
              p.hp = Math.min(p.maxHp, p.hp + heal);
            }
          }
        }
      }
    }

    // 테슬라 파일런 / 테슬라 요새 (⚡ 파일런 간 전격선 연결 피해 — 플레이어별 독립 관리)
    if (state.pylons && state.pylons.length > 0) {
      const isFortress = !!evo.evo_fortress;
      for (let i = state.pylons.length - 1; i >= 0; i--) {
        state.pylons[i].ownerId = p.id;
        state.pylons[i].life -= dt;
        if (state.pylons[i].life <= 0) state.pylons.splice(i, 1);
      }
      state.timers.pylonTick = (state.timers.pylonTick || 0) - dt;
      if (state.timers.pylonTick <= 0 && state.pylons.length > 0) {
        state.timers.pylonTick = 0.28 * sumCd;
        const hitThisTick = new Set();
        let linkedAny = false;
        const linkHalfW = isFortress ? 35.2 : 16;
        for (let i = 0; i < state.pylons.length; i++) {
          for (let j = i + 1; j < state.pylons.length; j++) {
            const a = state.pylons[i];
            const b = state.pylons[j];
            const maxR = Math.max(a.linkR, b.linkR);
            if (distSq(a.x, a.y, b.x, b.y) <= maxR * maxR) {
              linkedAny = true;
              const lineDmg = isFortress ? Math.max(a.dmg, Math.round((18 + (u.pylon || 5) * 8) * 2.2)) : a.dmg;
              for (const e of state.enemies) {
                if (e.dead || hitThisTick.has(e)) continue;
                const d2 = pointToSegDistSq(e.x, e.y, a.x, a.y, b.x, b.y);
                if (d2 <= (linkHalfW + e.r) * (linkHalfW + e.r)) {
                  hitThisTick.add(e);
                  damageEnemy(state, e, lineDmg, {
                    source: isFortress ? 'evo_fortress' : 'pylon',
                    color: '#fde047',
                    forceStatus: 'shock',
                    statusExtra: { dmg: (isFortress ? 24 : 14) * state.stats.dmgMult }
                  });
                }
              }
            }
          }
        }
        if (!linkedAny) {
          for (const py of state.pylons) {
            const zapR = (isFortress ? 125 : 88) * area * (state.stats.aoeAreaMult || 1);
            for (const e of state.enemies) {
              if (!e.dead && !hitThisTick.has(e) && distSq(py.x, py.y, e.x, e.y) <= zapR * zapR) {
                hitThisTick.add(e);
                damageEnemy(state, e, py.dmg * 0.85, {
                  source: isFortress ? 'evo_fortress' : 'pylon',
                  color: '#fde047',
                  forceStatus: 'shock',
                  statusExtra: { dmg: (isFortress ? 20 : 12) * state.stats.dmgMult }
                });
              }
            }
          }
        }
      }
    }
  }

  function updateEntities(state, dt, timeStopped) {
    if ((state.hitstopCd || 0) > 0) state.hitstopCd = Math.max(0, state.hitstopCd - dt);

    // 1) 플레이어 종속 엔티티(실드·재생·분신·대기열·오비탈·드론·위습·파일런) 각 생존 플레이어별 갱신
    const alivePlayers = getAlivePlayers(state);
    for (let pi = 0; pi < alivePlayers.length; pi++) {
      withPlayerContext(state, alivePlayers[pi], () => updatePlayerOwnedEntities(state, dt));
    }

    const comboCdr = 1 - getComboBuffs(state).cdrBonus;
    const feverCdr = state.fever && state.fever.active > 0 ? 0.72 : 1.0;

    // 스파이더 봇 / 베놈 스웜 (🕷️ 추적 자폭 & 맹독 장판)
    if (state.spiders && state.spiders.length > 0) {
      for (let i = state.spiders.length - 1; i >= 0; i--) {
        const sp = state.spiders[i];
        const owner = getPlayerById(state, sp.ownerId);
        withPlayerContext(state, owner, () => {
          sp.life -= dt;
          const target = findNearestEnemy(state, sp.x, sp.y, 680);
          if (target) {
            const a = Math.atan2(target.y - sp.y, target.x - sp.x);
            sp.x = clamp(sp.x + Math.cos(a) * sp.spd * dt, 16, CONFIG.WORLD_SIZE - 16);
            sp.y = clamp(sp.y + Math.sin(a) * sp.spd * dt, 16, CONFIG.WORLD_SIZE - 16);
          }
          let explode = sp.life <= 0;
          if (!explode && target && distSq(sp.x, sp.y, target.x, target.y) <= (sp.r + target.r + 8) * (sp.r + target.r + 8)) {
            explode = true;
          }
          if (explode) {
            window.SoundEngine.play('explosion');
            addEffect(state, {
              type: 'explosion', x: sp.x, y: sp.y, r: 10, maxR: sp.blastR,
              color: sp.isEvo ? '#84cc16' : '#4ade80', life: 0.28, maxLife: 0.28
            });
            spawnParticles(state, sp.x, sp.y, '#4ade80', sp.isEvo ? 12 : 7, 155);
            for (const e of state.enemies) {
              if (!e.dead && distSq(sp.x, sp.y, e.x, e.y) <= sp.blastR * sp.blastR) {
                damageEnemy(state, e, sp.dmg, {
                  source: sp.isEvo ? 'evo_venom_swarm' : 'spider',
                  color: '#86efac'
                });
                if (!e.dead) {
                  applyStatus(state, e, 'poison', 4.5, { dps: (sp.isEvo ? 16 : 9) * state.stats.dmgMult });
                  applyStatus(state, e, 'poison', 4.5, { dps: (sp.isEvo ? 16 : 9) * state.stats.dmgMult }, 1);
                }
              }
            }
            if (sp.isEvo) {
              state.zones.push({
                source: 'evo_venom_swarm',
                x: sp.x, y: sp.y,
                r: sp.blastR * 0.88,
                dmg: 22,
                tickTimer: 0,
                life: 4.8 * (state.stats.summonDurMult || 1),
                maxLife: 4.8 * (state.stats.summonDurMult || 1),
                type: 'venom_pool'
              });
            }
            state.spiders.splice(i, 1);
          }
        });
      }
    }

    // 설치 터렛 / 오토 레일포대
    for (let i = state.turrets.length - 1; i >= 0; i--) {
      const tr = state.turrets[i];
      const owner = getPlayerById(state, tr.ownerId);
      withPlayerContext(state, owner, () => {
        const area = state.stats.areaMult;
        const pierceLv = state.upgrades.pierce || 0;
        const berserkCdr = 1 - getBerserkRatio(state) * 0.18;
        const burstCdr = (state.player.overdriveBurstTimer || 0) > 0 ? 0.65 : 1.0;
        const cdr = Math.max(0.22, state.stats.cdrMult * comboCdr * feverCdr * berserkCdr * burstCdr);
        tr.life -= dt;
        if (tr.life <= 0) { state.turrets.splice(i, 1); return; }
        tr.fireCd -= dt;
        if (tr.fireCd <= 0) {
          const target = findNearestEnemy(state, tr.x, tr.y, tr.range);
          if (target) {
            tr.fireCd = tr.fireRate * cdr;
            const a = Math.atan2(target.y - tr.y, target.x - tr.x);
            if (tr.isEvo) {
              const x2 = tr.x + Math.cos(a) * 520;
              const y2 = tr.y + Math.sin(a) * 520;
              addEffect(state, {
                type: 'frost_beam', x1: tr.x, y1: tr.y, x2, y2,
                isEvo: true, color: '#fde047', life: 0.16, maxLife: 0.16
              });
              for (const e of state.enemies) {
                if (!e.dead && pointToSegDistSq(e.x, e.y, tr.x, tr.y, x2, y2) <= (14 + e.r) * (14 + e.r)) {
                  damageEnemy(state, e, tr.dmg, { source: 'evo_railgun_turret', color: '#fde047' });
                }
              }
              state.bullets.push({
                kind: 'homing', source: 'evo_railgun_turret', x: tr.x, y: tr.y,
                vx: Math.cos(a) * 350, vy: Math.sin(a) * 350,
                speed: 380, r: 5.2, dmg: tr.dmg * 0.85, blastR: 58 * area,
                life: 2.4, color: '#ff6b8b', hitSet: new Set()
              });
            } else {
              state.bullets.push({
                kind: 'turret', source: 'turret', x: tr.x, y: tr.y,
                vx: Math.cos(a) * 500, vy: Math.sin(a) * 500,
                r: 3.8, dmg: tr.dmg, pierce: Math.floor(pierceLv / 2),
                life: 1.0, color: '#60a5fa', hitSet: new Set()
              });
            }
          }
        }
      });
    }

    // 레이저 빔 (v6.90 부드러운 각도 추적 회전)
    for (let i = state.beams.length - 1; i >= 0; i--) {
      const bm = state.beams[i];
      const owner = getPlayerById(state, bm.ownerId);
      withPlayerContext(state, owner, () => {
        const p = state.player;
        bm.life -= dt;
        if (bm.life <= 0) { state.beams.splice(i, 1); return; }
        bm.x1 = p.x;
        bm.y1 = p.y;
        if ((bm.source === 'laser' || bm.source === 'evo_hyperbeam') && bm.angle !== undefined) {
          const trackTarget = findNearestEnemy(state, p.x, p.y, (bm.len || 520) * 1.05);
          if (trackTarget) {
            const desiredA = Math.atan2(trackTarget.y - p.y, trackTarget.x - p.x) + (bm.angleOffset || 0);
            let diffA = desiredA - bm.angle;
            while (diffA > Math.PI) diffA -= Math.PI * 2;
            while (diffA < -Math.PI) diffA += Math.PI * 2;
            const maxStep = (bm.isEvo ? 1.85 : 1.45) * dt;
            bm.angle += clamp(diffA, -maxStep, maxStep);
          }
        }
        if (bm.angle !== undefined && bm.len !== undefined) {
          bm.x2 = p.x + Math.cos(bm.angle) * bm.len;
          bm.y2 = p.y + Math.sin(bm.angle) * bm.len;
        }

        bm.tickTimer -= dt;
        if (bm.tickTimer <= 0) {
          bm.tickTimer = 0.14;
          const halfW = bm.width * 0.5;
          for (const e of state.enemies) {
            if (e.dead) continue;
            const d2 = pointToSegDistSq(e.x, e.y, bm.x1, bm.y1, bm.x2, bm.y2);
            if (d2 <= (halfW + e.r) * (halfW + e.r)) {
              damageEnemy(state, e, bm.dmg, {
                source: bm.source, color: bm.color, bonusCrit: bm.bonusCrit || 0
              });
            }
          }
        }
      });
    }

    // 지뢰 / 헌터 마인
    for (let i = state.mines.length - 1; i >= 0; i--) {
      const m = state.mines[i];
      const owner = getPlayerById(state, m.ownerId);
      withPlayerContext(state, owner, () => {
        m.life -= dt;
        if (m.armedTimer > 0) m.armedTimer -= dt;
        if (m.life <= 0) { state.mines.splice(i, 1); return; }
        if (m.armedTimer <= 0) {
          if (m.isEvo || (m.seekR || 0) > 0) {
            const seekR2 = (m.seekR || 260) * (m.seekR || 260);
            let bestMarked = null, bestMarkedD2 = seekR2;
            let bestAny = null, bestAnyD2 = seekR2;
            for (let k = 0; k < state.enemies.length; k++) {
              const e = state.enemies[k];
              if (e.dead || (e.invulnTimer || 0) > 0) continue;
              const d2 = distSq(m.x, m.y, e.x, e.y);
              if (d2 > seekR2) continue;
              const isMarked = !!(e.status && e.status.mark && e.status.mark.time > 0);
              if (isMarked && d2 < bestMarkedD2) {
                bestMarkedD2 = d2;
                bestMarked = e;
              }
              if (d2 < bestAnyD2) {
                bestAnyD2 = d2;
                bestAny = e;
              }
            }
            const seekTarget = bestMarked || bestAny;
            if (seekTarget) {
              const a = Math.atan2(seekTarget.y - m.y, seekTarget.x - m.x);
              const spd = m.seekSpd || 210;
              m.x = clamp(m.x + Math.cos(a) * spd * dt, 16, CONFIG.WORLD_SIZE - 16);
              m.y = clamp(m.y + Math.sin(a) * spd * dt, 16, CONFIG.WORLD_SIZE - 16);
            }
          }

          let triggered = false;
          for (const e of state.enemies) {
            if (!e.dead && distSq(m.x, m.y, e.x, e.y) <= (m.triggerR + e.r) * (m.triggerR + e.r)) {
              triggered = true;
              break;
            }
          }
          if (triggered) {
            window.SoundEngine.play('explosion');
            addEffect(state, { type: 'explosion', x: m.x, y: m.y, r: 10, maxR: m.blastR, color: m.isEvo ? '#f472b6' : '#fb923c', life: 0.28, maxLife: 0.28 });
            spawnParticles(state, m.x, m.y, m.isEvo ? '#f472b6' : '#fb923c', 12, 170);
            for (const e of state.enemies) {
              if (!e.dead && distSq(m.x, m.y, e.x, e.y) <= m.blastR * m.blastR) {
                const isMarked = !!(e.status && e.status.mark && e.status.mark.time > 0);
                const blastDmg = m.isEvo && isMarked ? m.dmg * 1.5 : m.dmg;
                damageEnemy(state, e, blastDmg, {
                  source: m.isEvo ? 'evo_hunter_mine' : 'mine',
                  color: m.isEvo ? '#f472b6' : '#fdba74',
                  knockback: m.isEvo ? 28 : 22
                });
                if (!e.dead) {
                  applyStatus(state, e, 'stun', m.isEvo ? 0.65 : 0.40);
                }
              }
            }
            state.mines.splice(i, 1);
          }
        }
      });
    }

    // 블랙홀
    for (let i = state.blackholes.length - 1; i >= 0; i--) {
      const bh = state.blackholes[i];
      const owner = getPlayerById(state, bh.ownerId);
      withPlayerContext(state, owner, () => {
        bh.life -= dt;
        bh.tickTimer -= dt;
        const doTick = bh.tickTimer <= 0;
        if (doTick) bh.tickTimer = 0.25;

        // 중력 붕괴 스킬 특이점: 범위 내 적 탄환 흡수 소멸
        if (bh.absorbsEBullets) {
          const absR2 = bh.pullR * bh.pullR;
          for (let k = state.eBullets.length - 1; k >= 0; k--) {
            const eb = state.eBullets[k];
            const d2 = distSq(bh.x, bh.y, eb.x, eb.y);
            if (d2 <= absR2) {
              if (d2 <= (bh.r + 22) * (bh.r + 22)) {
                spawnParticles(state, eb.x, eb.y, '#c084fc', 2, 65);
                state.eBullets.splice(k, 1);
              } else {
                const dist = Math.sqrt(d2) || 1;
                eb.x += ((bh.x - eb.x) / dist) * 320 * dt;
                eb.y += ((bh.y - eb.y) / dist) * 320 * dt;
              }
            }
          }
        }

        for (const e of state.enemies) {
          if (e.dead) continue;
          const d2 = distSq(bh.x, bh.y, e.x, e.y);
          if (d2 <= bh.pullR * bh.pullR) {
            if (!e.isBoss && (e.shield || 0) <= 0 && !timeStopped) {
              const dist = Math.sqrt(d2) || 1;
              const pull = (bh.isEvo ? 195 : 135) * dt;
              e.x += ((bh.x - e.x) / dist) * pull;
              e.y += ((bh.y - e.y) / dist) * pull;
            }
            if (doTick) {
              damageEnemy(state, e, bh.dmg, { source: bh.source, skipDmgMult: !!bh.skipDmgMult, color: bh.isEvo ? '#e879f9' : '#a855f7' });
              if (bh.isGravitySkill && !e.dead && (e.isBoss || (e.shield || 0) > 0)) {
                applyStatus(state, e, 'slow', 2.0);
              }
            }
          }
        }

        if (bh.life <= 0) {
          window.SoundEngine.play('explosion');
          const boomR = bh.pullR * 0.95;
          addEffect(state, { type: 'explosion', x: bh.x, y: bh.y, r: 16, maxR: boomR, color: bh.isEvo ? '#fde047' : '#c084fc', life: 0.36, maxLife: 0.36 });
          for (const e of state.enemies) {
            if (!e.dead && distSq(bh.x, bh.y, e.x, e.y) <= boomR * boomR) {
              damageEnemy(state, e, bh.boomDmg, { source: bh.source, skipDmgMult: !!bh.skipDmgMult, color: '#e879f9' });
            }
          }
          state.blackholes.splice(i, 1);
        }
      });
    }

    // 바닥 장판 (화염/독/네이팜/네온 트레일/피닉스 웨이크)
    for (let i = state.zones.length - 1; i >= 0; i--) {
      const z = state.zones[i];
      const owner = getPlayerById(state, z.ownerId);
      withPlayerContext(state, owner, () => {
        z.life -= dt;
        if (z.life <= 0) { state.zones.splice(i, 1); return; }
        z.tickTimer -= dt;
        if (z.tickTimer <= 0) {
          z.tickTimer = 0.35;
          for (const e of state.enemies) {
            if (!e.dead && distSq(z.x, z.y, e.x, e.y) <= (z.r + e.r) * (z.r + e.r)) {
              const isPhoenix = z.type === 'phoenix_wake';
              const isBloodPool = z.type === 'blood_pool';
              const isFire = z.type === 'hellfire' || z.type === 'napalm' || z.type === 'fire_trail' || z.type === 'ignis_pool' || isPhoenix;
              const burnDps = z.burnDps || (z.dmg * 0.8 * state.stats.dmgMult);
              damageEnemy(state, e, z.dmg, {
                source: z.source,
                color: isPhoenix ? '#7dd3fc' : (isBloodPool ? '#fb7185' : (isFire ? '#fb923c' : '#84cc16')),
                forceStatus: isFire ? 'burn' : 'poison',
                statusExtra: { dps: burnDps }
              });
              if (z.type === 'hellfire' && !e.dead) {
                applyStatus(state, e, 'poison', 4.0, { dps: 10 * state.stats.dmgMult });
              }
              if (z.type === 'napalm' && !e.dead) {
                e.napalmSlow = 0.65;
              }
            }
          }
        }
      });
    }

    // 플레이어 투사체
    const cam = state.camera;
    const viewHalfW = (cam.w / cam.zoom) * 0.5;
    const viewHalfH = (cam.h / cam.zoom) * 0.5;

    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      const owner = getPlayerById(state, b.ownerId);
      withPlayerContext(state, owner, () => {
        const pierceLv = state.upgrades.pierce || 0;
        b.life -= dt;
        if (b.life <= 0) { state.bullets.splice(i, 1); return; }

        if (b.kind === 'homing' || b.kind === 'cluster') {
          const target = findNearestEnemy(state, b.x, b.y, 460);
          if (target) {
            const desired = Math.atan2(target.y - b.y, target.x - b.x);
            const curA = Math.atan2(b.vy, b.vx);
            let diff = desired - curA;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const nextA = curA + clamp(diff, -5.5 * dt, 5.5 * dt);
            b.vx = Math.cos(nextA) * b.speed;
            b.vy = Math.sin(nextA) * b.speed;
          }
        } else if (b.kind === 'plague_needle' && b.seekBoss) {
          let target = null;
          let bestScore = -1;
          for (let k = 0; k < state.enemies.length; k++) {
            const e = state.enemies[k];
            if (e.dead || (e.invulnTimer || 0) > 0) continue;
            if (b.hitSet && b.hitSet.has(e)) continue;
            const d2 = distSq(b.x, b.y, e.x, e.y);
            if (d2 > 680 * 680) continue;
            const score = (e.isBoss ? 1e7 : (e.isElite ? 1e5 : 0)) - d2;
            if (score > bestScore) { bestScore = score; target = e; }
          }
          if (target) {
            const desired = Math.atan2(target.y - b.y, target.x - b.x);
            const curA = Math.atan2(b.vy, b.vx);
            let diff = desired - curA;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const nextA = curA + clamp(diff, -7.2 * dt, 7.2 * dt);
            const sp = b.speed || 540;
            b.vx = Math.cos(nextA) * sp;
            b.vy = Math.sin(nextA) * sp;
          }
        } else if (b.kind === 'boomerang') {
          const sp = b.baseSpeed || 500;
          if (b.phase === 'out') {
            b.phaseTimer -= dt;
            const frac = clamp(b.phaseTimer / (b.isEvo ? 0.52 : 0.56), 0.15, 1);
            b.vx = (b.dirX || 1) * sp * frac;
            b.vy = (b.dirY || 0) * sp * frac;
            if (b.phaseTimer <= 0) {
              if (b.isEvo) {
                b.phase = 'hover';
                b.phaseTimer = 0.80;
                b.hoverTick = 0.20;
                b.vx = 0;
                b.vy = 0;
              } else {
                b.phase = 'return';
                if (b.hitSet) b.hitSet.clear();
              }
            }
          } else if (b.phase === 'hover') {
            b.phaseTimer -= dt;
            b.hoverTick = (b.hoverTick || 0.20) - dt;
            if (b.hoverTick <= 0) {
              b.hoverTick = 0.20;
              if (b.hitSet) b.hitSet.clear();
            }
            if (b.phaseTimer <= 0) {
              b.phase = 'return';
              if (b.hitSet) b.hitSet.clear();
            }
          } else if (b.phase === 'return') {
            const ox = owner ? owner.x : cam.x;
            const oy = owner ? owner.y : cam.y;
            const dx = ox - b.x;
            const dy = oy - b.y;
            const dist = Math.hypot(dx, dy) || 1;
            if (dist <= 26) {
              state.bullets.splice(i, 1);
              return;
            }
            const retSpd = sp * 1.18;
            b.vx = (dx / dist) * retSpd;
            b.vy = (dy / dist) * retSpd;
          }
        }

        b.x += b.vx * dt;
        b.y += b.vy * dt;

        if (b.x < 0 || b.x > CONFIG.WORLD_SIZE || b.y < 0 || b.y > CONFIG.WORLD_SIZE) {
          state.bullets.splice(i, 1);
          return;
        }

        for (let j = 0; j < state.enemies.length; j++) {
          const e = state.enemies[j];
          if (e.dead || (e.invulnTimer || 0) > 0) continue;
          if (b.hitSet && b.hitSet.has(e)) continue;

          const rr = b.r + e.r;
          if (distSq(b.x, b.y, e.x, e.y) <= rr * rr) {
            const hadShield = (e.shield || 0) > 0;

            if (b.kind === 'homing' || b.kind === 'cluster') {
              window.SoundEngine.play('explosion');
              addEffect(state, { type: 'explosion', x: b.x, y: b.y, r: 8, maxR: b.blastR, color: b.color, life: 0.24, maxLife: 0.24 });
              for (const other of state.enemies) {
                if (!other.dead && distSq(b.x, b.y, other.x, other.y) <= b.blastR * b.blastR) {
                  damageEnemy(state, other, b.dmg, { source: b.source, color: b.color });
                }
              }
              if (b.kind === 'cluster') {
                for (let c = 0; c < 5; c++) {
                  const ca = (Math.PI * 2 * c) / 5 + Math.random() * 0.4;
                  state.bullets.push({
                    kind: 'shrapnel', source: 'evo_cluster',
                    x: b.x, y: b.y, vx: Math.cos(ca) * 345, vy: Math.sin(ca) * 345,
                    r: 4.5, dmg: 40, pierce: 2, life: 0.48, color: '#ffd166', hitSet: new Set()
                  });
                }
              }
              state.bullets.splice(i, 1);
              return;
            } else if (b.kind === 'ignis' || b.kind === 'solar_flare') {
              b.hitSet.add(e);
              const isEvo = b.kind === 'solar_flare';
              const blastR = b.blastR || (isEvo ? 86 : 56);
              const burnDps = b.burnDps || ((isEvo ? 32 : 16) * state.stats.dmgMult);
              window.SoundEngine.play('explosion');
              addEffect(state, {
                type: 'explosion', x: b.x, y: b.y, r: 8, maxR: blastR,
                color: isEvo ? '#fde047' : '#fb923c', life: 0.24, maxLife: 0.24
              });
              spawnParticles(state, b.x, b.y, isEvo ? '#fde047' : '#fb923c', isEvo ? 8 : 5, 160);
              for (const other of state.enemies) {
                if (!other.dead && distSq(b.x, b.y, other.x, other.y) <= blastR * blastR) {
                  damageEnemy(state, other, other === e ? b.dmg : b.dmg * 0.72, {
                    source: b.source,
                    color: b.color,
                    forceStatus: 'burn',
                    statusDur: isEvo ? 4.5 : 3.5,
                    statusExtra: { dps: burnDps }
                  });
                }
              }
              if (isEvo) {
                spawnIgnisPool(state, b.x, b.y, blastR * 0.68, 22, burnDps, 2.6, 'evo_solar_flare');
              }
              if ((b.pierce || 0) > 0) {
                b.pierce--;
              } else {
                state.bullets.splice(i, 1);
                return;
              }
            } else if (b.kind === 'icicle') {
              b.hitSet.add(e);
              const wasSlow = !!(e.status && e.status.slow > 0);
              const wasStun = !!(e.status && e.status.stun > 0);
              let hitDmg = b.dmg;
              if (b.isEvo) {
                if (wasSlow || wasStun) hitDmg *= 1.8;
              } else if (wasSlow) {
                hitDmg *= 1.35;
              }
              damageEnemy(state, e, hitDmg, {
                source: b.source, color: b.color,
                forceStatus: 'slow', statusDur: b.isEvo ? 3.2 : 2.6
              });
              if (b.isEvo && !b.isGlacierShard && (wasSlow || wasStun) && state.bullets.length < 240) {
                const baseA = Math.atan2(b.vy, b.vx);
                for (let s = -1; s <= 1; s++) {
                  const sa = baseA + s * 0.48 + (Math.random() - 0.5) * 0.12;
                  state.bullets.push({
                    kind: 'icicle', source: 'evo_glacier_lance',
                    isEvo: true, isGlacierShard: true,
                    x: e.x, y: e.y,
                    vx: Math.cos(sa) * 460, vy: Math.sin(sa) * 460,
                    r: 3.6 * (state.stats.projSizeMult || 1),
                    dmg: 32, pierce: 2, life: 0.38,
                    color: '#e0f2fe', hitSet: new Set([e])
                  });
                }
              }
              if (!hadShield && (b.pierce || 0) > 0) {
                b.pierce--;
              } else {
                state.bullets.splice(i, 1);
                return;
              }
            } else if (b.kind === 'boomerang') {
              b.hitSet.add(e);
              damageEnemy(state, e, b.dmg, { source: b.source, color: b.color });
            } else if (b.kind === 'katana_wave') {
              b.hitSet.add(e);
              damageEnemy(state, e, b.dmg, {
                source: b.source, color: b.color,
                knockback: b.isEvo ? 10 : 6,
                forceStatus: 'mark',
                statusDur: 5.0,
                statusExtra: { bonus: b.markBonus || 0.34 }
              });
            } else if (b.kind === 'blood_wave') {
              b.hitSet.add(e);
              damageEnemy(state, e, b.dmg, {
                source: b.source, color: b.color, knockback: 10
              });
              if ((state.player._scytheHealCd || 0) <= 0 && state.player.hp < state.player.maxHp) {
                state.player._scytheHealCd = 0.25;
                state.player.hp = Math.min(state.player.maxHp, state.player.hp + 2);
              }
            } else if (b.kind === 'photon_arrow') {
              b.hitSet.add(e);
              const wasMarked = !!(e.status && e.status.mark && e.status.mark.time > 0);
              const prevHits = state.damageLog[b.source] || 0;
              damageEnemy(state, e, b.dmg, {
                source: b.source, color: b.color,
                bonusCrit: b.bonusCrit || 0
              });
              const dealt = (state.damageLog[b.source] || 0) - prevHits;
              const didBurst = !b.isPhotonShard && (wasMarked || dealt >= b.dmg * 1.45);
              if (didBurst && state.bullets.length < 240) {
                const baseA = Math.atan2(b.vy, b.vx);
                for (let s = -1; s <= 1; s++) {
                  const sa = baseA + s * 0.42;
                  state.bullets.push({
                    kind: 'photon_arrow', source: b.source,
                    isEvo: !!b.isEvo, isPhotonShard: true,
                    x: e.x, y: e.y,
                    vx: Math.cos(sa) * 560, vy: Math.sin(sa) * 560,
                    r: 3.4 * (state.stats.projSizeMult || 1),
                    dmg: Math.round(b.dmg * (b.isEvo ? 0.65 : 0.48)),
                    bonusCrit: b.isEvo ? 0.40 : 0.15,
                    pierce: b.isEvo ? 3 : 1, life: 0.42,
                    color: b.isEvo ? '#a5f3fc' : '#6ee7b7',
                    hitSet: new Set([e])
                  });
                }
                if (b.isEvo && wasMarked) {
                  const br = 86 * state.stats.areaMult;
                  addEffect(state, { type: 'explosion', x: e.x, y: e.y, r: 10, maxR: br, color: '#67e8f9', life: 0.24, maxLife: 0.24 });
                  for (const other of state.enemies) {
                    if (other !== e && !other.dead && distSq(e.x, e.y, other.x, other.y) <= br * br) {
                      damageEnemy(state, other, Math.round(b.dmg * 0.85), { source: 'evo_starlight_bow', color: '#67e8f9', bonusCrit: 0.45 });
                    }
                  }
                }
              }
              if (!hadShield && (b.pierce || 0) > 0) {
                b.pierce--;
              } else {
                state.bullets.splice(i, 1);
                return;
              }
            } else if (b.kind === 'ricochet') {
              b.hitSet.add(e);
              damageEnemy(state, e, b.dmg, {
                source: b.source, color: b.color, knockback: 8
              });
              if ((b.bouncesLeft || 0) > 0) {
                b.bouncesLeft--;
                b.dmg = Math.round(b.dmg * (1 + (b.bounceAmp || 0.08)));
                const nextT = findNearestEnemy(state, e.x, e.y, 340, b.hitSet)
                  || findNearestEnemy(state, e.x, e.y, 340, new Set([e]));
                if (nextT) {
                  if (b.hitSet.has(nextT)) b.hitSet = new Set([e]);
                  const na = Math.atan2(nextT.y - e.y, nextT.x - e.x);
                  const spd = b.speed || Math.hypot(b.vx, b.vy) || 560;
                  b.vx = Math.cos(na) * spd;
                  b.vy = Math.sin(na) * spd;
                  b.x = e.x;
                  b.y = e.y;
                  addEffect(state, { type: 'ring', x: e.x, y: e.y, r: 4, maxR: 22, color: b.color, life: 0.16, maxLife: 0.16 });
                  return;
                }
              }
              state.bullets.splice(i, 1);
              return;
            } else if (b.kind === 'revolver') {
              b.hitSet.add(e);
              const wasMarked = !!(e.status && e.status.mark && e.status.mark.time > 0);
              const finMult = (b.isFinisher && (e.isBoss || (e.shield || 0) > 0)) ? 1.50 : (b.isFinisher ? 1.25 : 1.0);
              damageEnemy(state, e, Math.round(b.dmg * finMult), {
                source: b.source, color: b.isFinisher ? '#fde047' : b.color,
                bonusCrit: (b.isEvo && wasMarked) ? 1.0 : (b.bonusCrit || 0.25),
                forceStatus: 'mark', statusDur: 5.0, statusExtra: { bonus: b.isEvo ? 0.45 : 0.30 }
              });
              if (b.isFinisher) {
                const br = 76 * state.stats.areaMult * getOcAreaMult(state, 'mark_revolver');
                addEffect(state, { type: 'explosion', x: e.x, y: e.y, r: 10, maxR: br, color: '#fde047', life: 0.26, maxLife: 0.26 });
                window.SoundEngine.play('explosion');
                for (const other of state.enemies) {
                  if (other !== e && !other.dead && distSq(e.x, e.y, other.x, other.y) <= br * br) {
                    damageEnemy(state, other, Math.round(b.dmg * 0.90), {
                      source: b.source, color: '#fde047', bonusCrit: 1.0
                    });
                  }
                }
              }
              if (!hadShield && (b.pierce || 0) > 0) {
                b.pierce--;
              } else {
                state.bullets.splice(i, 1);
                return;
              }
            } else {
              b.hitSet.add(e);
              damageEnemy(state, e, b.dmg, {
                source: b.source, color: b.color,
                skipDmgMult: !!b.skipDmgMult,
                fragDepth: b.fragDepth,
                bonusCrit: b.bonusCrit || 0
              });
              if (b.kind === 'plague_needle' && !e.dead) {
                const stScale = 1 + (Math.max(1, state.stage) - 1) * 0.095;
                for (let ps = 0; ps < 5; ps++) {
                  applyStatus(state, e, 'poison', 5.0, { dps: 13 * stScale * state.stats.dmgMult }, ps);
                }
              } else if (b.kind === 'lance' && !e.dead) {
                applyStatus(state, e, 'poison', 4.5, { dps: (b.isEvo ? 18 : 11) * state.stats.dmgMult });
              }
              if (!hadShield && (b.pierce || 0) > 0) {
                b.pierce--;
              } else {
                state.bullets.splice(i, 1);
                return;
              }
            }
          }
        }
      });
    }

    // 적 탄환 충돌 + 🟣 중력장 탄환 감속 + 아슬아슬 회피 그레이즈(GRAZE) 보너스 (모든 생존 플레이어 판정)
    if (!timeStopped) {
      const aliveNow = getAlivePlayers(state);
      const gravBulletAuras = [];
      for (let pi = 0; pi < aliveNow.length; pi++) {
        const pl = aliveNow[pi];
        const gLv = (pl.upgrades && pl.upgrades.gravity) || 0;
        if (gLv > 0) {
          const gr = (115 + gLv * 22) * ((pl.stats && pl.stats.areaMult) || 1);
          gravBulletAuras.push({ x: pl.x, y: pl.y, r2: gr * gr, factor: Math.max(0.60, 0.78 - gLv * 0.036) });
        }
        // 🏰 테슬라 요새(evo_fortress) v6.995 리워크: 파일런 주변 150px 적 탄환 감속 진지
        if (pl.evolutions && pl.evolutions.evo_fortress && pl.pylons && pl.pylons.length > 0) {
          const pyr = 150 * ((pl.stats && pl.stats.areaMult) || 1);
          const pyr2 = pyr * pyr;
          for (let pyi = 0; pyi < pl.pylons.length; pyi++) {
            const py = pl.pylons[pyi];
            gravBulletAuras.push({ x: py.x, y: py.y, r2: pyr2, factor: 0.62 });
          }
        }
      }
      for (let i = state.eBullets.length - 1; i >= 0; i--) {
        if (i >= state.eBullets.length) {
          i = state.eBullets.length - 1;
          if (i < 0) break;
        }
        const eb = state.eBullets[i];
        if (!eb) continue;
        eb.life -= dt;
        let bSlow = 1.0;
        for (let gi = 0; gi < gravBulletAuras.length; gi++) {
          const ga = gravBulletAuras[gi];
          if (distSq(eb.x, eb.y, ga.x, ga.y) <= ga.r2) {
            if (ga.factor < bSlow) bSlow = ga.factor;
          }
        }
        eb.x += eb.vx * dt * bSlow;
        eb.y += eb.vy * dt * bSlow;
        if (eb.life <= 0 || eb.x < 0 || eb.x > CONFIG.WORLD_SIZE || eb.y < 0 || eb.y > CONFIG.WORLD_SIZE) {
          state.eBullets.splice(i, 1);
          continue;
        }
        let hitAny = false;
        for (let pi = 0; pi < aliveNow.length; pi++) {
          const p = aliveNow[pi];
          if (p.downed || p.eliminated || p.disconnected) continue;
          const d2 = distSq(eb.x, eb.y, p.x, p.y);
          const rr = eb.r + p.r;
          const grazeR = CONFIG.GRAZE_RADIUS * ((p.stats && p.stats.grazeRadiusMult) || 1);
          if (d2 <= rr * rr) {
            damagePlayer(state, eb.dmg, p);
            if (state.eBullets[i] === eb) {
              state.eBullets.splice(i, 1);
            }
            hitAny = true;
            break;
          } else if (d2 <= grazeR * grazeR) {
            if (!eb.grazedBy) eb.grazedBy = {};
            if (!eb.grazedBy[p.id]) {
              eb.grazedBy[p.id] = true;
              withPlayerContext(state, p, () => {
                const extraCd = (state.stats.grazeDmgBonus || 0) > 0 ? 0.25 : 0;
                for (const sk of state.activeSkills) {
                  if (sk.cd > 0) sk.cd = Math.max(0, sk.cd - (CONFIG.GRAZE_CD_REDUCE + extraCd));
                }
                if ((state.stats.grazeDmgBonus || 0) > 0) {
                  p.grazeDmgTimer = 2.5;
                }
                // 🌵 가시 장갑(thorns) v6.90 개선: 그레이즈 시에도 50% 미니 반사 충격파 발동 (0.85초 쿨)
                const thLv = state.upgrades.thorns || 0;
                if (thLv > 0 && (p._grazeThornsCd || 0) <= 0) {
                  p._grazeThornsCd = 0.85;
                  const tr = (96 + thLv * 18) * state.stats.areaMult;
                  const tdmg = (18 + thLv * 12);
                  addEffect(state, { type: 'ring', x: p.x, y: p.y, r: 12, maxR: tr, color: '#bef264', life: 0.22, maxLife: 0.22 });
                  for (const e of state.enemies) {
                    if (!e.dead && distSq(p.x, p.y, e.x, e.y) <= tr * tr) {
                      damageEnemy(state, e, tdmg, { source: 'thorns', color: '#bef264', knockback: 18 });
                    }
                  }
                }
                // 💿 팬텀 리코셰(evo_cyber_ricochet) v6.995: 그레이즈 발동 시 4방향 미니 도탄 원반 즉시 폭사 (0.40초 쿨)
                if (state.evolutions && state.evolutions.evo_cyber_ricochet && (p._grazeRicochetCd || 0) <= 0) {
                  p._grazeRicochetCd = 0.40;
                  const ocArea = getOcAreaMult(state, 'ricochet_disc');
                  const ocPierce = getOcPierceAdd(state, 'ricochet_disc');
                  const baseAng = Math.atan2(eb.y - p.y, eb.x - p.x);
                  for (let ri = 0; ri < 4; ri++) {
                    if (state.bullets.length >= 260) break;
                    const ra = baseAng + (Math.PI * 0.5) * ri;
                    state.bullets.push({
                      kind: 'ricochet',
                      source: 'evo_cyber_ricochet',
                      isEvo: true,
                      x: p.x, y: p.y,
                      vx: Math.cos(ra) * 620, vy: Math.sin(ra) * 620,
                      speed: 620,
                      r: 6.5 * ocArea,
                      dmg: 54,
                      bouncesLeft: 4 + ocPierce,
                      bounceAmp: 0.12,
                      pierce: 0,
                      life: 1.35,
                      color: '#00f0ff',
                      hitSet: new Set()
                    });
                  }
                }
                addFever(state, CONFIG.FEVER_GRAZE_GAIN);
                if (state.combo.count > 0) state.combo.timer = CONFIG.COMBO_DURATION;
                spawnParticles(state, p.x, p.y, '#00f0ff', 4, 110);
                addFloatText(state, p.x, p.y - 20, 'GRAZE!', '#7dd3fc', 11, false);
                window.SoundEngine.play('graze');
              });
            }
          }
        }
        if (hitAny) continue;
      }

      updateBossHazards(state, dt);
    }
  }

  // =========================================================
  // 8. 후반 특수 적 AI (돌진기 / 탄막포격기)
  // =========================================================
  function updateSpecialEnemyAI(state, e, dt, spdMult) {
    const p = findNearestAlivePlayer(state, e.x, e.y);
    if (!p) return false;
    if (e.ai === 'charger') {
      if ((e.chargeDash || 0) > 0) {
        e.chargeDash -= dt;
        e.x = clamp(e.x + e.chargeVx * dt, e.r + 8, CONFIG.WORLD_SIZE - e.r - 8);
        e.y = clamp(e.y + e.chargeVy * dt, e.r + 8, CONFIG.WORLD_SIZE - e.r - 8);
        return true;
      }
      if ((e.chargeWindup || 0) > 0) {
        e.chargeWindup -= dt;
        if (e.chargeWindup <= 0) {
          e.chargeDash = 0.44;
          const spd = Math.min(540, e.spd * 4.2);
          e.chargeVx = Math.cos(e.chargeAngle) * spd;
          e.chargeVy = Math.sin(e.chargeAngle) * spd;
        }
        return true;
      }
      e.chargeCd = (e.chargeCd || 2.8) - dt;
      if (e.chargeCd <= 0 && distSq(p.x, p.y, e.x, e.y) < 340 * 340) {
        e.chargeCd = 3.2;
        e.chargeWindup = 0.65;
        e.chargeAngle = Math.atan2(p.y - e.y, p.x - e.x);
        return true;
      }
      return false;
    }

    if (e.ai === 'barrage') {
      const a = Math.atan2(p.y - e.y, p.x - e.x);
      const distP = Math.hypot(p.x - e.x, p.y - e.y);
      if (distP > 250) {
        e.x += Math.cos(a) * e.spd * spdMult * dt;
        e.y += Math.sin(a) * e.spd * spdMult * dt;
      }
      e.shootCd = (e.shootCd || 2.4) - dt;
      if (e.shootCd <= 0 && distP < 540) {
        e.shootCd = 2.55;
        e.barrageMode = (e.barrageMode || 0) + 1;
        if (e.barrageMode % 2 === 1) {
          for (let k = -2; k <= 2; k++) {
            const ba = a + k * 0.19;
            state.eBullets.push({
              x: e.x, y: e.y, vx: Math.cos(ba) * 235, vy: Math.sin(ba) * 235,
              r: 4.8, dmg: e.dmg, life: 3.3, color: '#f472b6'
            });
          }
        } else {
          for (let k = 0; k < 8; k++) {
            const ba = a + (Math.PI * 2 * k) / 8;
            state.eBullets.push({
              x: e.x, y: e.y, vx: Math.cos(ba) * 195, vy: Math.sin(ba) * 195,
              r: 4.8, dmg: e.dmg, life: 3.4, color: '#fb7185'
            });
          }
        }
      }
      return true;
    }

    return false;
  }

  // =========================================================
  // 9. 6종 고유 보스 AI & 보스 위험지대
  // =========================================================
  function updateBossHazards(state, dt) {
    const alive = getAlivePlayers(state);
    for (let i = state.bossHazards.length - 1; i >= 0; i--) {
      const hz = state.bossHazards[i];
      hz.life -= dt;
      if (hz.life <= 0) { state.bossHazards.splice(i, 1); continue; }

      if (hz.type === 'meteor') {
        hz.telegraph -= dt;
        if (hz.telegraph <= 0 && !hz.detonated) {
          hz.detonated = true;
          hz.life = 0.25;
          window.SoundEngine.play('explosion');
          addEffect(state, { type: 'explosion', x: hz.x, y: hz.y, r: 14, maxR: hz.r, color: '#ff2a85', life: 0.32, maxLife: 0.32 });
          for (const p of alive) {
            if (distSq(p.x, p.y, hz.x, hz.y) <= (hz.r + p.r) * (hz.r + p.r)) {
              damagePlayer(state, hz.dmg, p);
            }
          }
        }
      } else if (hz.type === 'sniper') {
        hz.telegraph -= dt;
        if (hz.telegraph <= 0 && !hz.fired) {
          hz.fired = true;
          hz.life = 0.28;
          window.SoundEngine.play('laser');
          for (const p of alive) {
            const d2 = pointToSegDistSq(p.x, p.y, hz.x1, hz.y1, hz.x2, hz.y2);
            if (d2 <= (16 + p.r) * (16 + p.r)) damagePlayer(state, hz.dmg, p);
          }
        }
      } else if (hz.type === 'void_well') {
        for (const p of alive) {
          const d2 = distSq(p.x, p.y, hz.x, hz.y);
          if (d2 <= hz.r * hz.r) {
            const d = Math.sqrt(d2) || 1;
            const pull = 120 * dt;
            p.x = clamp(p.x + ((hz.x - p.x) / d) * pull, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8);
            p.y = clamp(p.y + ((hz.y - p.y) / d) * pull, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8);
            if (d < 34) damagePlayer(state, hz.dmg * 0.7, p);
          }
        }
      } else if (hz.type === 'rot_laser') {
        if (!hz.boss || hz.boss.dead) { state.bossHazards.splice(i, 1); continue; }
        hz.x = hz.boss.x;
        hz.y = hz.boss.y;
        if (hz.telegraph > 0) {
          hz.telegraph -= dt;
        } else {
          hz.angle += hz.rotSpeed * dt;
          for (let arm = 0; arm < hz.arms; arm++) {
            const a = hz.angle + (Math.PI * 2 * arm) / hz.arms;
            const x2 = hz.x + Math.cos(a) * hz.len;
            const y2 = hz.y + Math.sin(a) * hz.len;
            for (const p of alive) {
              const d2 = pointToSegDistSq(p.x, p.y, hz.x, hz.y, x2, y2);
              if (d2 <= (12 + p.r) * (12 + p.r)) damagePlayer(state, hz.dmg, p);
            }
          }
        }
      }
    }

    if (state.bossArena && state.bossArena.active) {
      const ar = state.bossArena;
      const active = getActivePlayers(state);
      for (const p of active) {
        if (p.eliminated) continue;
        const dx = p.x - ar.x;
        const dy = p.y - ar.y;
        const d = Math.hypot(dx, dy);
        if (d > ar.r - p.r) {
          const ang = Math.atan2(dy, dx);
          p.x = ar.x + Math.cos(ang) * (ar.r - p.r - 2);
          p.y = ar.y + Math.sin(ang) * (ar.r - p.r - 2);
          if (!p.downed) damagePlayer(state, 18, p);
        }
      }
    }
  }

  function triggerBossPhaseTransition(state, boss) {
    const nextPhase = (boss.phase || 1) + 1;
    boss.phase = nextPhase;
    boss.phase2 = nextPhase >= 2;
    boss.phase3 = nextPhase >= 3;

    const basePhaseHp = boss.phaseBaseHp || boss.maxHp || 10000;
    const hpMults = Array.isArray(boss.phaseHpMults) ? boss.phaseHpMults : [1.0, 1.25, 1.35];
    const shieldRatios = Array.isArray(boss.phaseShieldRatios) ? boss.phaseShieldRatios : [0.30, 0.30, 0.35];
    const phaseCols = Array.isArray(boss.phaseColors) ? boss.phaseColors : null;

    const nextMaxHp = Math.round(basePhaseHp * (hpMults[nextPhase - 1] || 1.25));
    const nextShield = Math.round(nextMaxHp * (shieldRatios[nextPhase - 1] || 0.30));

    boss.maxHp = nextMaxHp;
    boss.hp = nextMaxHp;
    boss.shield = nextShield;
    boss.maxShield = Math.max(1, nextShield);
    boss._dpsWinDmg = 0;
    boss._dpsWinStart = state.elapsed || 0;
    boss.invulnTimer = 1.45;
    boss.chargeWindup = 0;
    boss.dashTime = 0;
    boss.patternIdx = 0;
    boss.patternCd = 1.65;

    if (phaseCols && phaseCols[nextPhase - 1]) {
      boss.color = phaseCols[nextPhase - 1];
    }

    if (nextPhase === 2) {
      boss.patterns = boss.phase2Patterns ? [...boss.phase2Patterns] : boss.patterns;
      boss.spd *= 1.18;
    } else if (nextPhase >= 3) {
      boss.patterns = boss.phase3Patterns ? [...boss.phase3Patterns] : (boss.phase2Patterns ? [...boss.phase2Patterns] : boss.patterns);
      boss.spd *= 1.12;
      boss.hasSatellites = true;
      boss.satelliteCount = 6;
    }

    // 페이즈 전환 시 기존 적 탄막·위험 장판 정화 + 드라마틱 연출
    state.eBullets = [];
    state.bossHazards = [];
    state.screenFlash = { color: nextPhase >= 3 ? '#00f0ff' : '#ff2a85', alpha: nextPhase >= 3 ? 0.68 : 0.58 };
    state.camera.shake = Math.max(state.camera.shake, nextPhase >= 3 ? 28 : 22);
    state.slowMo = { timer: 0.48, scale: 0.32 };
    window.SoundEngine.play('boss');

    addEffect(state, {
      type: 'shockwave',
      x: boss.x, y: boss.y,
      r: boss.r, maxR: boss.r + (nextPhase >= 3 ? 340 : 260),
      color: boss.color, life: 0.60, maxLife: 0.60
    });
    addFloatText(
      state, boss.x, boss.y - boss.r - 18,
      nextPhase >= 3 ? '🔥 FINAL PHASE 3!' : '⚠ PHASE 2 AWAKENING!',
      nextPhase >= 3 ? '#00f0ff' : '#ff2a85', 18, true
    );

    // 2페이즈 결계 전개 / 3페이즈 결계 수축 + 외부 동료 안전 내부 소환
    const arenaR = nextPhase >= 3 ? 415 : (boss.isHiddenBoss ? 460 : 450);
    state.bossArena = {
      x: clamp(boss.x, 480, CONFIG.WORLD_SIZE - 480),
      y: clamp(boss.y, 480, CONFIG.WORLD_SIZE - 480),
      r: arenaR,
      active: true
    };
    const ar = state.bossArena;
    const activePlayers = getActivePlayers(state);
    for (let idx = 0; idx < activePlayers.length; idx++) {
      const pl = activePlayers[idx];
      if (pl.eliminated) continue;
      const d = Math.hypot(pl.x - ar.x, pl.y - ar.y);
      if (d > ar.r - 36) {
        const ang = (Math.PI * 2 * idx) / Math.max(1, activePlayers.length);
        pl.x = ar.x + Math.cos(ang) * (ar.r * 0.62);
        pl.y = ar.y + Math.sin(ang) * (ar.r * 0.62);
        pl.invuln = Math.max(pl.invuln || 0, 1.2);
        addEffect(state, { type: 'ring', x: pl.x, y: pl.y, r: 12, maxR: 70, color: '#ffd166', life: 0.35, maxLife: 0.35 });
      }
    }

    if (state.callbacks && state.callbacks.onBossPhaseChange) {
      state.callbacks.onBossPhaseChange(boss, nextPhase);
    } else if (nextPhase === 2 && state.callbacks && state.callbacks.onBossPhase2) {
      state.callbacks.onBossPhase2(boss);
    }
  }

  function updateBossAI(state, boss, dt) {
    const p = findNearestAlivePlayer(state, boss.x, boss.y);
    if (!p) return false;

    if (boss.hasSatellites) {
      const satCount = boss.satelliteCount || 4;
      const satSpeed = (boss.phase || 1) >= 3 ? 2.85 : 2.1;
      boss.satAngle = (boss.satAngle || 0) + dt * satSpeed;
      boss.satellites = [];
      const alive = getAlivePlayers(state);
      for (let i = 0; i < satCount; i++) {
        const a = boss.satAngle + (Math.PI * 2 * i) / satCount;
        const sx = boss.x + Math.cos(a) * (boss.r + 48);
        const sy = boss.y + Math.sin(a) * (boss.r + 48);
        boss.satellites.push({ x: sx, y: sy, r: 10 });
        for (const pl of alive) {
          if (distSq(sx, sy, pl.x, pl.y) <= (10 + pl.r) * (10 + pl.r)) {
            damagePlayer(state, boss.dmg * 0.85, pl);
          }
        }
      }
    }

    if ((boss.chargeWindup || 0) > 0) {
      boss.chargeWindup -= dt;
      if (boss.chargeWindup <= 0) {
        boss.dashTime = 0.56;
        boss.dashVx = Math.cos(boss.chargeAngle) * 430;
        boss.dashVy = Math.sin(boss.chargeAngle) * 430;
        addEffect(state, { type: 'ring', x: boss.x, y: boss.y, r: boss.r, maxR: boss.r + 60, color: boss.color, life: 0.3, maxLife: 0.3 });
      }
      return true;
    }

    if ((boss.dashTime || 0) > 0) {
      boss.dashTime -= dt;
      boss.x = clamp(boss.x + boss.dashVx * dt, 44, CONFIG.WORLD_SIZE - 44);
      boss.y = clamp(boss.y + boss.dashVy * dt, 44, CONFIG.WORLD_SIZE - 44);
      return true;
    }

    boss.patternCd = (boss.patternCd || 2.0) - dt;
    if (boss.patternCd > 0) return false;

    let pattern = boss.patterns[boss.patternIdx % boss.patterns.length];
    boss.patternIdx = (boss.patternIdx || 0) + 1;
    const maxShieldRegens = boss.maxShieldRegens ?? CONFIG.BOSS_SHIELD_REGEN_MAX;
    if (pattern === 'shield_regen' && ((boss.shieldRegenCount || 0) >= maxShieldRegens || (boss.shield || 0) >= (boss.maxShield || 0))) {
      pattern = boss.patterns[boss.patternIdx % boss.patterns.length];
      boss.patternIdx++;
    }
    const bPhase = boss.phase || (boss.phase2 ? 2 : 1);
    boss.patternCd = bPhase >= 3 ? 1.28 : (bPhase >= 2 ? 1.55 : Math.max(1.50, 2.55 - state.stage * 0.015));
    const bDmg = boss.dmg * 0.82;

    if (pattern === 'ring') {
      const count = 14 + Math.min(12, Math.floor(state.stage / 10) * 2) + (bPhase >= 3 ? 4 : 0);
      const offset = Math.random() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const a = offset + (Math.PI * 2 * i) / count;
        state.eBullets.push({
          x: boss.x, y: boss.y, vx: Math.cos(a) * 220, vy: Math.sin(a) * 220,
          r: 5.5, dmg: bDmg, life: 4.0, color: boss.color === '#38bdf8' ? '#ff4d8d' : boss.color
        });
      }
    } else if (pattern === 'spiral') {
      const arms = bPhase >= 3 ? 10 : (bPhase >= 2 ? 8 : 6);
      const base = boss.spiralAngle || 0;
      boss.spiralAngle = base + 0.55;
      for (let k = 0; k < 2; k++) {
        for (let i = 0; i < arms; i++) {
          const a = base + k * 0.25 + (Math.PI * 2 * i) / arms;
          const spd = 190 + k * 58;
          state.eBullets.push({
            x: boss.x, y: boss.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            r: 5.2, dmg: bDmg, life: 4.2, color: '#f97316'
          });
        }
      }
    } else if (pattern === 'aimed') {
      const baseA = Math.atan2(p.y - boss.y, p.x - boss.x);
      for (let i = -2; i <= 2; i++) {
        const a = baseA + i * 0.16;
        state.eBullets.push({
          x: boss.x, y: boss.y, vx: Math.cos(a) * 305, vy: Math.sin(a) * 305,
          r: 5.5, dmg: bDmg, life: 3.5, color: '#ff2a85'
        });
      }
    } else if (pattern === 'telegraph_dash') {
      boss.chargeWindup = 0.65;
      boss.chargeAngle = Math.atan2(p.y - boss.y, p.x - boss.x);
    } else if (pattern === 'summon') {
      const types = ['runner', 'runner', 'runner', 'splitter'];
      const scale = window.GAME_DATA.getTimeScaling(state.elapsed, state.diffId, state.stage);
      const activeCnt = Math.max(1, Math.min(CONFIG.COOP_MAX_PLAYERS, getActivePlayers(state).length));
      const coopSc = (CONFIG.COOP_SCALING && CONFIG.COOP_SCALING[activeCnt]) || CONFIG.COOP_SCALING[1];
      const worldMods = state.teamWorldMods || state.stats;
      const maxCap = Math.round(CONFIG.MAX_ENEMIES * coopSc.maxEnemies);
      types.forEach((tk, idx) => {
        if (state.enemies.length >= maxCap) return;
        const def = ENEMIES[tk];
        const a = (Math.PI * 2 * idx) / types.length;
        const hp = Math.round(def.hp * scale.hpMult * worldMods.enemyHpMult * coopSc.enemyHp);
        state.enemies.push({
          eid: (state.nextEntityId = (state.nextEntityId || 1) + 1),
          type: tk, isBossMinion: true,
          x: clamp(boss.x + Math.cos(a) * 58, 24, CONFIG.WORLD_SIZE - 24),
          y: clamp(boss.y + Math.sin(a) * 58, 24, CONFIG.WORLD_SIZE - 24),
          r: def.r, hp, maxHp: hp, shield: 0, maxShield: 0,
          spd: def.spd * scale.spdMult * worldMods.enemySpdMult,
          dmg: Math.round(def.dmg * scale.dmgMult * worldMods.enemyDmgMult),
          xp: def.xp, color: def.color, shape: def.shape,
          hitFlash: 0, hitScale: 1, status: {}, reactCd: {}
        });
      });
    } else if (pattern === 'shield_regen') {
      const ratio = boss.shieldRegenRatio ?? CONFIG.BOSS_SHIELD_REGEN_RATIO;
      const restore = Math.round((boss.maxShield || boss.maxHp * 0.35) * ratio);
      boss.shield = Math.min(boss.maxShield || restore, (boss.shield || 0) + restore);
      boss.shieldRegenCount = (boss.shieldRegenCount || 0) + 1;
      addEffect(state, { type: 'ring', x: boss.x, y: boss.y, r: boss.r, maxR: boss.r + 95, color: '#38bdf8', life: 0.4, maxLife: 0.4 });
      addFloatText(state, boss.x, boss.y - boss.r - 12, `SHIELD REGEN (${boss.shieldRegenCount}/${maxShieldRegens})`, '#7dd3fc', 14, true);
      window.SoundEngine.play('shield');
    } else if (pattern === 'blink') {
      spawnParticles(state, boss.x, boss.y, boss.color, 14, 180);
      const a = Math.random() * Math.PI * 2;
      boss.x = clamp(p.x + Math.cos(a) * 235, 60, CONFIG.WORLD_SIZE - 60);
      boss.y = clamp(p.y + Math.sin(a) * 235, 60, CONFIG.WORLD_SIZE - 60);
      addEffect(state, { type: 'ring', x: boss.x, y: boss.y, r: 10, maxR: 75, color: '#c084fc', life: 0.32, maxLife: 0.32 });
    } else if (pattern === 'decoy') {
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * Math.PI * 2;
        state.enemies.push({
          eid: (state.nextEntityId = (state.nextEntityId || 1) + 1),
          type: 'shooter', isDecoy: true,
          x: clamp(p.x + Math.cos(a) * 210, 40, CONFIG.WORLD_SIZE - 40),
          y: clamp(p.y + Math.sin(a) * 210, 40, CONFIG.WORLD_SIZE - 40),
          r: boss.r * 0.72,
          hp: Math.round(boss.maxHp * 0.05), maxHp: Math.round(boss.maxHp * 0.05),
          shield: 0, maxShield: 0, spd: boss.spd * 0.85, dmg: bDmg * 0.7,
          xp: 0, color: 'rgba(192, 132, 252, 0.72)', shape: 'oct',
          shootCd: 1.4, hitFlash: 0, hitScale: 1, status: {}, reactCd: {}
        });
      }
    } else if (pattern === 'sniper_beam') {
      const a = Math.atan2(p.y - boss.y, p.x - boss.x);
      state.bossHazards.push({
        type: 'sniper', x1: boss.x, y1: boss.y,
        x2: boss.x + Math.cos(a) * 900, y2: boss.y + Math.sin(a) * 900,
        telegraph: 0.85, maxTelegraph: 0.85, fired: false,
        dmg: boss.dmg * 1.15, life: 1.25
      });
    } else if (pattern === 'cross_sniper') {
      const baseA = Math.atan2(p.y - boss.y, p.x - boss.x);
      for (let k = 0; k < 4; k++) {
        const a = baseA + (Math.PI * 0.5) * k;
        state.bossHazards.push({
          type: 'sniper', x1: boss.x, y1: boss.y,
          x2: boss.x + Math.cos(a) * 960, y2: boss.y + Math.sin(a) * 960,
          telegraph: 0.95, maxTelegraph: 0.95, fired: false,
          dmg: boss.dmg * 1.10, life: 1.35
        });
      }
    } else if (pattern === 'void_well') {
      const a = Math.random() * Math.PI * 2;
      state.bossHazards.push({
        type: 'void_well',
        x: clamp(p.x + Math.cos(a) * 140, 80, CONFIG.WORLD_SIZE - 80),
        y: clamp(p.y + Math.sin(a) * 140, 80, CONFIG.WORLD_SIZE - 80),
        r: 175, dmg: bDmg, life: 4.5, maxLife: 4.5
      });
    } else if (pattern === 'meteor_zone') {
      const count = bPhase >= 3 ? 8 : (bPhase >= 2 ? 6 : 4);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = i === 0 ? 15 : 70 + Math.random() * 190;
        state.bossHazards.push({
          type: 'meteor',
          x: clamp(p.x + Math.cos(a) * d, 60, CONFIG.WORLD_SIZE - 60),
          y: clamp(p.y + Math.sin(a) * d, 60, CONFIG.WORLD_SIZE - 60),
          r: 68, telegraph: 1.15 + i * 0.12, maxTelegraph: 1.15 + i * 0.12,
          detonated: false, dmg: boss.dmg * 1.05, life: 1.8 + i * 0.12
        });
      }
    } else if (pattern === 'rot_laser') {
      if (!state.bossHazards.some(h => h.type === 'rot_laser')) {
        state.bossHazards.push({
          type: 'rot_laser', boss, x: boss.x, y: boss.y,
          angle: Math.atan2(p.y - boss.y, p.x - boss.x) + 0.4,
          arms: bPhase >= 3 ? 6 : (bPhase >= 2 ? 5 : 4),
          len: 560,
          rotSpeed: bPhase >= 3 ? 0.96 : (bPhase >= 2 ? 0.78 : 0.56),
          telegraph: 0.85, dmg: boss.dmg * 0.9, life: 4.2
        });
        boss.patternCd = bPhase >= 3 ? 3.8 : 4.5;
      }
    }

    return false;
  }

  return {
    getActivePlayers,
    getAlivePlayers,
    getPlayerById,
    findNearestAlivePlayer,
    bindPlayerContext,
    flushPlayerContext,
    withPlayerContext,
    recomputeTeamWorldMods,
    recomputeStats,
    getAverageDps,
    getComboBuffs,
    getBerserkRatio,
    addFever,
    applyStatus,
    damageEnemy,
    damagePlayer,
    updateDownAndRevive,
    updateStatuses,
    updateWeapons,
    updateEntities,
    updateSpecialEnemyAI,
    updateBossAI,
    triggerActiveSkill,
    spawnParticles,
    addFloatText,
    addEffect,
    findNearestEnemy,
    clamp,
    distSq
  };
})();