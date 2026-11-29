/* =========================================================
   NEON CORE SURVIVOR v6.9991 - Combat & Reaction Engine (combat.js)
   무기 Lv.5 자동 진화(촉매 시 Lv.4 MAX) · 2D 공간 그리드 최적화 ·
   6인 파일럿 밸런스 & 멀티플레이 소유권·동기화 안정화
   ========================================================= */

window.CombatSystem = (() => {
  const {
    CONFIG, DIFFICULTIES, CHAR_MAP, SKILL_MAP, UPGRADE_MAP, EVO_MAP,
    CURSE_MAP, ENEMIES, STATUS_META, REACTION_MAP, TAG_SET_BONUSES,
    getSourceTags
  } = window.GAME_DATA;

  // =========================================================
  // 공용 유틸 · Zero-GC 2D 공간 해시 그리드 · 연출 헬퍼
  // =========================================================
  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function distSq(ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    return dx * dx + dy * dy;
  }

  function isLocalContext(state) {
    if (!state || !state.isCoop) return true;
    const bp = state._boundPlayer || state.player;
    return !bp || bp.id === (state.localPlayerId || 0);
  }

  // Zero-GC 2D 공간 분할 그리드 (셀 크기 128px, 3000px 월드 -> 24x24 = 576셀)
  const GRID_CELL = 128;
  const GRID_COLS = Math.ceil((CONFIG.WORLD_SIZE || 3000) / GRID_CELL) + 1;
  const GRID_TOTAL = GRID_COLS * GRID_COLS;
  const _gridCells = Array.from({ length: GRID_TOTAL }, () => []);
  const _gridUsed = [];
  let _gridBuiltRef = null;
  let _gridBuiltTick = -1;

  function rebuildEnemyGrid(state) {
    for (let i = 0; i < _gridUsed.length; i++) {
      _gridCells[_gridUsed[i]].length = 0;
    }
    _gridUsed.length = 0;
    const enemies = state && state.enemies;
    if (!enemies) return;
    const maxCol = GRID_COLS - 1;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e || e.dead) continue;
      let cx = (e.x / GRID_CELL) | 0;
      let cy = (e.y / GRID_CELL) | 0;
      if (cx < 0) cx = 0; else if (cx > maxCol) cx = maxCol;
      if (cy < 0) cy = 0; else if (cy > maxCol) cy = maxCol;
      const idx = cy * GRID_COLS + cx;
      const cell = _gridCells[idx];
      if (cell.length === 0) _gridUsed.push(idx);
      cell.push(e);
    }
    _gridBuiltRef = state;
    _gridBuiltTick = state._gridTick || 0;
  }

  function ensureEnemyGrid(state) {
    if (!state) return false;
    if (_gridBuiltRef !== state || _gridBuiltTick !== (state._gridTick || 0)) {
      rebuildEnemyGrid(state);
    }
    return true;
  }

  function forEachEnemyNear(state, x, y, radius, cb) {
    if (!state || !state.enemies || state.enemies.length === 0) return;
    if (radius > 720 || state.enemies.length <= 24) {
      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (!e.dead && cb(e) === false) return;
      }
      return;
    }
    ensureEnemyGrid(state);
    const padR = radius + 48; // 최대 보스 반경 여유
    const maxCol = GRID_COLS - 1;
    let minX = ((x - padR) / GRID_CELL) | 0;
    let maxX = ((x + padR) / GRID_CELL) | 0;
    let minY = ((y - padR) / GRID_CELL) | 0;
    let maxY = ((y + padR) / GRID_CELL) | 0;
    if (minX < 0) minX = 0;
    if (minY < 0) minY = 0;
    if (maxX > maxCol) maxX = maxCol;
    if (maxY > maxCol) maxY = maxCol;
    for (let cy = minY; cy <= maxY; cy++) {
      const rowOff = cy * GRID_COLS;
      for (let cx = minX; cx <= maxX; cx++) {
        const cell = _gridCells[rowOff + cx];
        for (let k = 0; k < cell.length; k++) {
          const e = cell[k];
          if (!e.dead && cb(e) === false) return;
        }
      }
    }
  }

  function forEachEnemyNearRect(state, x1, y1, x2, y2, pad, cb) {
    if (!state || !state.enemies || state.enemies.length === 0) return;
    if (state.enemies.length <= 24) {
      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (!e.dead && cb(e) === false) return;
      }
      return;
    }
    ensureEnemyGrid(state);
    const padR = (pad || 0) + 48;
    const maxCol = GRID_COLS - 1;
    let minX = ((Math.min(x1, x2) - padR) / GRID_CELL) | 0;
    let maxX = ((Math.max(x1, x2) + padR) / GRID_CELL) | 0;
    let minY = ((Math.min(y1, y2) - padR) / GRID_CELL) | 0;
    let maxY = ((Math.max(y1, y2) + padR) / GRID_CELL) | 0;
    if (minX < 0) minX = 0;
    if (minY < 0) minY = 0;
    if (maxX > maxCol) maxX = maxCol;
    if (maxY > maxCol) maxY = maxCol;
    for (let cy = minY; cy <= maxY; cy++) {
      const rowOff = cy * GRID_COLS;
      for (let cx = minX; cx <= maxX; cx++) {
        const cell = _gridCells[rowOff + cx];
        for (let k = 0; k < cell.length; k++) {
          const e = cell[k];
          if (!e.dead && cb(e) === false) return;
        }
      }
    }
  }

  function findNearestEnemy(state, x, y, maxRange = Infinity, exclude = null) {
    let best = null;
    let bestD2 = maxRange * maxRange;
    const isSet = exclude && typeof exclude.has === 'function';
    if (Number.isFinite(maxRange) && maxRange <= 720 && state.enemies.length > 24) {
      ensureEnemyGrid(state);
      const padR = maxRange + 48;
      const maxCol = GRID_COLS - 1;
      let minX = ((x - padR) / GRID_CELL) | 0;
      let maxX = ((x + padR) / GRID_CELL) | 0;
      let minY = ((y - padR) / GRID_CELL) | 0;
      let maxY = ((y + padR) / GRID_CELL) | 0;
      if (minX < 0) minX = 0;
      if (minY < 0) minY = 0;
      if (maxX > maxCol) maxX = maxCol;
      if (maxY > maxCol) maxY = maxCol;
      for (let cy = minY; cy <= maxY; cy++) {
        const rowOff = cy * GRID_COLS;
        for (let cx = minX; cx <= maxX; cx++) {
          const cell = _gridCells[rowOff + cx];
          for (let k = 0; k < cell.length; k++) {
            const e = cell[k];
            if (e.dead || (e.invulnTimer || 0) > 0) continue;
            if (exclude && (isSet ? exclude.has(e) : e === exclude)) continue;
            const d2 = distSq(x, y, e.x, e.y);
            if (d2 < bestD2) {
              bestD2 = d2;
              best = e;
            }
          }
        }
      }
      return best;
    }
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead || (e.invulnTimer || 0) > 0) continue;
      if (exclude && (isSet ? exclude.has(e) : e === exclude)) continue;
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

  const _netFxThrottle = Object.create(null);

  function addEffect(state, eff) {
    if (state.effects.length > 75) state.effects.shift();
    if (eff.ownerId === undefined) {
      eff.ownerId = state._boundPlayer ? state._boundPlayer.id : (state.localPlayerId || 0);
    }
    state.effects.push(eff);
    if (state.isCoop && state.isHost && !eff._localOnly && state.callbacks && state.callbacks.onNetFx) {
      const nowMs = performance.now();
      const key = `${eff.type}_${eff.ownerId}`;
      const minGap = eff.type === 'flame_cone' ? 90 : (eff.type === 'lightning' ? 55 : 35);
      if (nowMs - (_netFxThrottle[key] || 0) >= minGap) {
        _netFxThrottle[key] = nowMs;
        state.callbacks.onNetFx(eff);
      }
    }
  }

  function swapPop(arr, i) {
    const last = arr.length - 1;
    if (i < last) arr[i] = arr[last];
    arr.pop();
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

  // v7.0 공용 헬퍼: 보스 -> 엘리트 -> 최대 체력 우선 타깃 탐색 (보스 특화 B 5종 공용)
  function findPriorityTarget(state, x, y, maxDist, exclude = null) {
    const maxR2 = maxDist * maxDist;
    let best = null;
    let bestScore = -1;
    const isSet = exclude instanceof Set;
    const checkEnemy = (e) => {
      if ((e.invulnTimer || 0) > 0) return;
      if (exclude && (isSet ? exclude.has(e) : e === exclude)) return;
      const d2 = distSq(x, y, e.x, e.y);
      if (d2 > maxR2) return;
      const score = (e.isBoss ? 1e9 : (e.isElite ? 1e7 : 0)) + (e.maxHp || 1) + (1e5 - Math.min(1e5, d2 * 0.1));
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    };
    if (Number.isFinite(maxDist) && maxDist <= 760 && state.enemies.length > 24) {
      forEachEnemyNear(state, x, y, maxDist, checkEnemy);
      return best;
    }
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e.dead) checkEnemy(e);
    }
    return best;
  }

  // v7.0 쿨타임 반환 폭주 방지 헬퍼 (시전 1회당 최대 1회 반환 + 기본 쿨 35% 하한)
  function applyCappedCdRefund(timers, key, refundRatio, baseCd, flagKey) {
    if (!timers || timers[flagKey]) return false;
    const cur = timers[key] || 0;
    if (cur <= 0) return false;
    timers[flagKey] = true;
    const floor = Math.max(0.08, baseCd * 0.35);
    timers[key] = Math.max(floor, cur - baseCd * refundRatio);
    return true;
  }

  // v7.0 임시 혈액/가디언 방벽 부여 (최대 HP의 45% 상한)
  function grantTempShield(p, amount) {
    if (!p || amount <= 0) return;
    const cap = Math.round((p.maxHp || CONFIG.PLAYER_BASE_HP) * 0.45);
    p.tempShield = Math.min(cap, (p.tempShield || 0) + amount);
  }

  // =========================================================
  // v6.0 멀티 플레이어 배열 헬퍼 & 컨텍스트 바인딩
  // =========================================================
  function getActivePlayers(state) {
    if (!state) return [];
    if (Array.isArray(state.players) && state.players.length > 0) {
      if (state.players.length === 1) {
        const p0 = state.players[0];
        if (!p0 || p0.disconnected) return [];
        if (!state._soloArr || state._soloArr[0] !== p0) state._soloArr = [p0];
        return state._soloArr;
      }
      return state.players.filter(p => p && !p.disconnected);
    }
    if (!state.player) return [];
    if (!state._soloArr || state._soloArr[0] !== state.player) state._soloArr = [state.player];
    return state._soloArr;
  }

  function getAlivePlayers(state) {
    const act = getActivePlayers(state);
    if (act.length === 1) {
      const p0 = act[0];
      return (!p0.downed && !p0.eliminated) ? act : [];
    }
    return act.filter(p => !p.downed && !p.eliminated);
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
    if (!state) return null;
    if (!Array.isArray(state.players) || state.players.length <= 1) {
      return state.player || (state.players && state.players[0]) || null;
    }
    let best = null;
    let bestD2 = Infinity;
    for (let i = 0; i < state.players.length; i++) {
      const p = state.players[i];
      if (!p || p.disconnected || p.downed || p.eliminated) continue;
      const d2 = distSq(x, y, p.x, p.y);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = p;
      }
    }
    return best || state.player || state.players[0] || null;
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

  function playLocalSfx(state, sfx) {
    if (isLocalContext(state)) window.SoundEngine.play(sfx);
  }
  function shakeLocalCamera(state, amount) {
    if (isLocalContext(state) && state && state.camera) {
      state.camera.shake = Math.max(state.camera.shake, amount);
    }
  }

  const OWNED_WORLD_ARRAYS = ['bullets', 'zones', 'turrets', 'blackholes', 'beams'];
  const _ctxLensStack = Array.from({ length: 8 }, () => new Int32Array(OWNED_WORLD_ARRAYS.length));
  let _ctxDepth = 0;

  function withPlayerContext(state, p, fn) {
    if (!state || !p) return fn ? fn() : undefined;
    const prev = state._boundPlayer;
    const samePlayer = prev === p;
    const usePooled = _ctxDepth < _ctxLensStack.length;
    const lens = usePooled
      ? _ctxLensStack[_ctxDepth++]
      : new Int32Array(OWNED_WORLD_ARRAYS.length);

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
        // splice()로 배열이 축소되더라도 새로 추가된 항목에 ownerId가 빠지지 않도록 역순 검사
        for (let idx = arr.length - 1; idx >= 0; idx--) {
          const item = arr[idx];
          if (!item) continue;
          if (item.ownerId !== undefined) {
            if (idx < startIdx) break;
            continue;
          }
          item.ownerId = p.id;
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
    // 0.25초 버킷 합산으로 dpsEvents 배열 폭증 방지 (최대 ~52개 유지)
    const bucketT = Math.floor((state.elapsed || 0) * 4) * 0.25;
    const evs = state.dpsEvents;
    if (evs.length > 0 && evs[evs.length - 1].t === bucketT) {
      evs[evs.length - 1].dmg += amount;
    } else {
      evs.push({ t: bucketT, dmg: amount });
      if (evs.length > 64) {
        const cutoff = (state.elapsed || 0) - CONFIG.DPS_WINDOW_SEC;
        let drop = 0;
        while (drop < evs.length && evs[drop].t < cutoff) drop++;
        if (drop > 0) evs.splice(0, drop);
      }
    }
  }

  function getAverageDps(state) {
    const cutoff = (state.elapsed || 0) - CONFIG.DPS_WINDOW_SEC;
    const evs = state.dpsEvents;
    let drop = 0;
    while (drop < evs.length && evs[drop].t < cutoff) drop++;
    if (drop > 0) evs.splice(0, drop);
    let sum = 0;
    for (let i = 0; i < evs.length; i++) {
      sum += evs[i].dmg;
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
    let feverDur = (state.stats && state.stats.feverDuration) || CONFIG.FEVER_DURATION;
    if (state.isCoop && Array.isArray(state.players)) {
      for (let i = 0; i < state.players.length; i++) {
        const pl = state.players[i];
        if (pl && !pl.disconnected && pl.stats && pl.stats.feverDuration > feverDur) {
          feverDur = pl.stats.feverDuration;
        }
      }
    }
    if (state.fever.active > 0) {
      if (raw && baseAmount > 0) {
        const ext = (baseAmount / CONFIG.FEVER_MAX) * feverDur;
        state.fever.active = Math.max(state.fever.active, Math.min(feverDur, state.fever.active + ext));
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
      state.fever.maxDuration = feverDur;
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
      // 🔋 피버 리액터(evo_fever_reactor): 피버 진입 시 전 무기 남은 쿨타임 50% 즉시 감소 (내부 쿨 10초)
      const feverPlayers = state.isCoop ? getActivePlayers(state) : [state.player];
      const nowT = state.elapsed || 0;
      for (let pi = 0; pi < feverPlayers.length; pi++) {
        const pl = feverPlayers[pi];
        if (!pl || !pl.evolutions || !pl.evolutions.evo_fever_reactor) continue;
        if ((pl._feverReactorIcdUntil || 0) > nowT) continue;
        pl._feverReactorIcdUntil = nowT + 10.0;
        reduceAllWeaponCooldowns(pl.timers, 0.5);
        addFloatText(state, pl.x, pl.y - 44, '🔋 전 무기 쿨 -50%!', '#67e8f9', 13, true);
      }
      if (state.callbacks && state.callbacks.onFeverStart) {
        state.callbacks.onFeverStart();
      }
    }
  }

  // 진화 분기 확장용 공용 훅 (현재 오버클럭 보너스 비활성 · 추후 무기별 고유 2택 연결 지점)
  const NON_CD_TIMER_KEYS = new Set(['rotaryAngle', 'empStacks', 'orbBurstTimer']);
  function reduceAllWeaponCooldowns(timers, mult) {
    if (!timers) return;
    for (const tk of Object.keys(timers)) {
      if (tk.startsWith('_') || NON_CD_TIMER_KEYS.has(tk)) continue;
      if (typeof timers[tk] === 'number' && timers[tk] > 0) {
        timers[tk] *= mult;
      }
    }
  }
  function getOcAreaMult() { return 1.0; }
  function getOcCountAdd() { return 0; }
  function getOcCdrMult() { return 1.0; }
  function getOcPierceAdd() { return 0; }

  // =========================================================
  // 1. 통합 스탯 재계산 (캐릭터 + 업그레이드 + 유물 + 저주 + 만렙 보너스)
  // =========================================================
  // v7.0 브로테이토 방식 무기 태그 세트 보너스 계산 (구간 대체 · 합연산)
  function calcWeaponTagSets(u) {
    const roleCounts = { melee: 0, projectile: 0, aoe: 0, summon: 0 };
    const elemCounts = { fire: 0, ice: 0, volt: 0, poison: 0 };
    if (u) {
      for (const [uid, ulv] of Object.entries(u)) {
        if (!ulv || ulv <= 0) continue;
        const wDef = UPGRADE_MAP[uid];
        if (!wDef || wDef.slotType !== 'weapon') continue;
        const role = wDef.primaryRole || (wDef.tags && wDef.tags.find(t => roleCounts[t] !== undefined));
        if (role && roleCounts[role] !== undefined) roleCounts[role]++;
        if (wDef.tags) {
          for (const tag of wDef.tags) {
            if (elemCounts[tag] !== undefined) elemCounts[tag]++;
          }
        }
      }
    }
    const distinctElems = Object.values(elemCounts).filter(c => c > 0).length;
    const effects = {};
    const mergeTierEffects = (ef) => {
      if (!ef) return;
      for (const [k, v] of Object.entries(ef)) {
        if (typeof v === 'boolean') effects[k] = effects[k] || v;
        else if (k === 'reactionIcdMult') effects[k] = Math.min(effects[k] || 1, v);
        else effects[k] = (effects[k] || 0) + v;
      }
    };

    const activeRoles = [];
    const roleMeta = (TAG_SET_BONUSES && TAG_SET_BONUSES.roles) || {};
    for (const [rid, def] of Object.entries(roleMeta)) {
      const cnt = roleCounts[rid] || 0;
      let bestTier = null;
      for (const tier of def.tiers) {
        if (cnt >= tier.count) bestTier = tier;
      }
      if (bestTier) {
        mergeTierEffects(bestTier.effects);
        activeRoles.push({ id: rid, icon: def.icon, name: def.name, color: def.color, count: cnt, tier: bestTier });
      }
    }

    const activeElements = [];
    const elemMeta = (TAG_SET_BONUSES && TAG_SET_BONUSES.elements) || {};
    for (const [eid, def] of Object.entries(elemMeta)) {
      const cnt = elemCounts[eid] || 0;
      let bestTier = null;
      for (const tier of def.tiers) {
        if (cnt >= tier.count) bestTier = tier;
      }
      if (bestTier) {
        mergeTierEffects(bestTier.effects);
        activeElements.push({ id: eid, icon: def.icon, name: def.name, color: def.color, count: cnt, tier: bestTier });
      }
    }

    let activeFusion = null;
    const fusDef = TAG_SET_BONUSES && TAG_SET_BONUSES.fusion;
    if (fusDef) {
      let bestTier = null;
      for (const tier of fusDef.tiers) {
        if (distinctElems >= tier.count) bestTier = tier;
      }
      if (bestTier) {
        mergeTierEffects(bestTier.effects);
        activeFusion = { id: 'fusion', icon: fusDef.icon, name: fusDef.name, color: fusDef.color, count: distinctElems, tier: bestTier };
      }
    }

    return { roleCounts, elemCounts, distinctElems, activeRoles, activeElements, activeFusion, effects };
  }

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

    // v7.0 패시브 개편(32종): 고통 전환기/피의 서약/탄도 가속기/군체 지휘관 삭제 반영
    let dmgMult = 1.0 + lv('power_core') * 0.12 + mbDmg + (state.goldenSupplyCount || 0) * 0.08;
    let cdrAdd = (cs.cdrAdd || 0) + lv('cd_accel') * 0.09 + mbCdr;
    let moveSpeedMult = 1.0 + (cs.moveSpeedMult || 0) + lv('booster') * 0.14 + mbMoveSpd;
    let maxHp = CONFIG.PLAYER_BASE_HP + (cs.maxHpAdd || 0) + lv('vitality') * 10 + mbMaxHp; // v7.2: 체력 코어 레벨당 +4 -> +10 (Lv.5 +50)
    let armorDr = (CONFIG.PLAYER_BASE_ARMOR || 0.08) + (cs.armorDrAdd || 0) + lv('armor') * 0.08;
    let critChance = 0.08 + (cs.critAdd || 0) + lv('crit') * 0.10 + lv('luck') * 0.03;
    let critMult = 1.65 + (cs.critDmgAdd || 0) + lv('crit_dmg') * 0.35 + mbCritDmg;
    let areaMult = 1.0 + (cs.areaMult || 0) + lv('tag_aoe') * 0.13;
    let statusMult = 1.0 + (cs.statusMult || 0);
    let reactionDmgMult = 1.0 + (cs.statusMult || 0) + lv('tag_elemental') * 0.18 + mbReaction;
    let pickupMult = 1.0 + lv('luck') * 0.18;
    const xpLv = lv('xpamp');
    let xpMult = 1.0 + (cs.xpMult || 0) + xpLv * 0.18;
    const xpOverchargeDmg = xpLv > 0 ? (0.06 + xpLv * 0.04) : 0;    // Lv.1~5: +10% ~ +26% (6초)
    const xpOverchargeSpd = xpLv > 0 ? 0.10 : 0;                     // 6초간 이속 +10%
    let luck = (cs.luckAdd || 0) + lv('luck') * 0.22 + mbLuck;
    let bossDmgMult = 1.0 + (cs.bossDmgMultAdd || 0);
    let shieldDmgMult = 1.0 + (cs.shieldDmgMultAdd || 0);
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
    let feverDuration = CONFIG.FEVER_DURATION + odCoreLv * 0.8 + (state.evolutions && state.evolutions.evo_fever_reactor ? 2.5 : 0);

    // 역할·전용 특화 패시브
    const meleeLv = lv('tag_melee');
    const sumOverLv = lv('tag_summon_over');
    const precLv = lv('tag_precision');
    const frenzyLv = lv('blood_frenzy');
    const evadeLv = lv('evasion_thruster');
    const execLv = lv('execute_module');

    bossDmgMult += precLv * 0.14;
    shieldDmgMult += precLv * 0.14;

    const tagSets = calcWeaponTagSets(u);
    const tsEf = tagSets.effects || {};

    dmgMult += 0;
    cdrAdd += (tsEf.cdrAdd || 0);
    maxHp += (tsEf.maxHpAdd || 0);
    armorDr += (tsEf.armorDrAdd || 0);
    critChance += (tsEf.critChanceAdd || 0);
    areaMult += (tsEf.areaAdd || 0);
    reactionDmgMult += (tsEf.reactionDmgAdd || 0);

    const projDmgMult = 1.0 + (cs.projDmgMult || 0) + (tsEf.projDmgAdd || 0);
    const projSpeedMult = 1.0 + precLv * 0.10 + (tsEf.projSpeedAdd || 0);
    const projPierceAdd = tsEf.projPierceAdd || 0;
    const meleeDmgMult = 1.0 + (cs.meleeDmgMult || 0) + meleeLv * 0.12 + (tsEf.meleeDmgAdd || 0);
    const meleeAreaMult = 1.0 + (cs.meleeAreaMult || 0) + meleeLv * 0.05;
    const meleeKnockMult = 1.0 + meleeLv * 0.05 + (tsEf.meleeKnockAdd || 0);
    const meleeLeech = cs.meleeLeech || 0;
    const summonDmgMult = 1.0 + (cs.summonDmgMult || 0) + sumOverLv * 0.10;
    const summonCountAdd = Math.ceil(sumOverLv / 2);
    const summonDurMult = 1.0 + sumOverLv * 0.20 + (tsEf.summonDurAdd || 0);
    const summonCdMult = Math.max(0.65, 1 / (1 + (tsEf.summonRateAdd || 0)));
    const burnDmgMult = 1.0 + (tsEf.burnDmgAdd || 0);
    const burnDurMult = 1.0 + (tsEf.burnDurAdd || 0);
    const slowBonusAdd = tsEf.slowBonusAdd || 0;
    const iceStunCritAdd = tsEf.iceStunCritAdd || 0;
    const shockDurMult = 1.0 + (tsEf.shockDurAdd || 0);
    const shockVulnAdd = tsEf.shockVulnAdd || 0;
    const voltCdrAdd = tsEf.voltCdrAdd || 0;
    const poisonMaxStacksAdd = tsEf.poisonMaxStacksAdd || 0;
    const poisonSpreadOnKill = !!tsEf.poisonSpreadOnKill;
    const reactionAreaMult = 1.0 + (tsEf.reactionAreaAdd || 0);
    const reactionIcdMult = tsEf.reactionIcdMult || 1.0;

    const frenzyDmgMax = frenzyLv * 0.12;
    const frenzyCritMax = frenzyLv * 0.03;
    const grazeRadiusMult = 1.0 + evadeLv * 0.16;
    const grazeSpeedBonus = evadeLv * 0.08;
    const grazeCdrBonus = evadeLv * 0.05;
    const executeDmgBonus = execLv * 0.14;
    const executeThreshold = execLv > 0 ? (0.11 + execLv * 0.01) : 0; // Lv.1~5: 12% ~ 16%
    const executeCdRefund = execLv * 0.08;
    let shieldCdMult = 1.0;
    let reactionChainAdd = 0;

    let weaponSlots = CONFIG.WEAPON_SLOTS_BASE;
    let passiveSlots = CONFIG.PASSIVE_SLOTS_BASE;
    let evoPassiveDiscount = 0;
    let evoDmgBonus = 0;

    let enemyHpMult = 1.0;
    let enemySpdMult = 1.0;
    let enemyDmgMult = 1.0;
    let spawnMult = diff.spawnMult;
    let maxHpMult = 1.0;

    // 보스/제단 유물 12종 효과 (진화 촉매: 무기 Lv.4 즉시 진화 & MAX)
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
      evoDmgBonus += 0.15 * rlv('relic_evo_catalyst');
    }
    if (rlv('relic_vamp_heart') > 0) {
      maxHp += rlv('relic_vamp_heart') * 8;
      vampBonus += rlv('relic_vamp_heart') * 0.06;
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

    state.stats = {
      dmgMult,
      cdrMult,
      moveSpeed,
      maxHp,
      armorDr: Math.min(0.52, armorDr),
      critChance: Math.min(0.88, critChance),
      critMult,
      areaMult,
      statusMult,
      reactionDmgMult,
      pickupRadius,
      xpMult,
      xpOverchargeDmg,
      xpOverchargeSpd,
      luck,
      bossDmgMult,
      shieldDmgMult,
      vampBonus,
      critMark,
      critKillCdr,
      berserkScale,
      frenzyDmgMax,
      frenzyCritMax,
      grazeRadiusMult,
      grazeSpeedBonus,
      grazeCdrBonus,
      executeDmgBonus,
      executeThreshold,
      executeCdRefund,
      reactionChainAdd,
      skillCdMult,
      skillPowerMult,
      feverGainMult,
      feverDuration,
      projDmgMult,
      projSpeedMult,
      projPierceAdd,
      meleeDmgMult,
      meleeAreaMult,
      meleeKnockMult,
      meleeLeech,
      summonDmgMult,
      summonCountAdd,
      summonDurMult,
      summonCdMult,
      burnDmgMult,
      burnDurMult,
      slowBonusAdd,
      iceStunCritAdd,
      shockDurMult,
      shockVulnAdd,
      voltCdrAdd,
      poisonMaxStacksAdd,
      poisonSpreadOnKill,
      reactionAreaMult,
      reactionIcdMult,
      tagSets,
      resonanceTags,
      resonanceCount,
      resonanceBonus,
      weaponSlots,
      passiveSlots,
      evoPassiveDiscount,
      evoDmgBonus,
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
      : (state.evolutions.evo_guardian_drone
        ? 3
        : (lv > 0 ? Math.min(4, 1 + Math.floor(lv / 2)) : 0))) + extra;
    while (state.drones.length < targetCount) {
      state.drones.push({
        angle: (Math.PI * 2 * state.drones.length) / Math.max(1, targetCount),
        x: state.player.x,
        y: state.player.y,
        fireCd: Math.random() * 0.25,
        shotCount: 0
      });
    }
    if (state.drones.length > targetCount) {
      state.drones.length = targetCount;
    }
  }

  function syncWisps(state) {
    if (!state.wisps) state.wisps = [];
    const lv = state.upgrades.wisp || 0;
    const isBlizz = !!state.evolutions.evo_blizzard;
    const isAurora = !!state.evolutions.evo_aurora_wisp;
    const extra = lv > 0 ? (state.stats.summonCountAdd || 0) + getOcCountAdd(state, 'wisp') : 0;
    const targetCount = lv > 0
      ? (isAurora ? 1 : (isBlizz ? 3 : (1 + Math.floor(lv / 3))) + extra)
      : 0;
    while (state.wisps.length < targetCount) {
      state.wisps.push({
        angle: (Math.PI * 2 * state.wisps.length) / Math.max(1, targetCount),
        x: state.player.x,
        y: state.player.y,
        fireCd: 0.18 + Math.random() * 0.30,
        auraTick: 0.2
      });
    }
    if (state.wisps.length > targetCount) {
      state.wisps.length = targetCount;
    }
  }

  function syncSentinels(state) {
    if (!state.sentinels) state.sentinels = [];
    const lv = state.upgrades.over_sentinel || 0;
    const isSeraph = !!state.evolutions.evo_hyper_sentinel;
    const isReactor = !!state.evolutions.evo_fever_reactor;
    const extra = lv > 0 ? (state.stats.summonCountAdd || 0) + getOcCountAdd(state, 'over_sentinel') : 0;
    const targetCount = lv > 0
      ? (isReactor ? 1 : (isSeraph ? 3 : (1 + Math.floor(lv / 3))) + extra)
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
    const isEvoA = !!state.evolutions.evo_vampire_swarm;
    const isEvoB = !!state.evolutions.evo_blood_behemoth;
    const extra = lv > 0 ? (state.stats.summonCountAdd || 0) + getOcCountAdd(state, 'crimson_bat') : 0;
    const targetCount = lv > 0
      ? (isEvoB ? 1 : (isEvoA ? 6 : (1 + Math.floor((lv + 1) / 2))) + extra)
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
    enemy.reactCd[reactId] = 0.85 * ((state && state.stats && state.stats.reactionIcdMult) || 1.0);

    const biomeGimmick = state.biome ? state.biome.gimmick : 'none';
    let biomeMult = 1.0;
    if (biomeGimmick === 'ice_slide' && (reactId === 'react_shatter' || reactId === 'react_cryoshock' || reactId === 'react_melt')) {
      biomeMult = 1.20;
    } else if (biomeGimmick === 'toxic_mist' && (reactId === 'react_combustion' || reactId === 'react_blight' || reactId === 'react_toxin_volt')) {
      biomeMult = 1.20;
    }

    // v7.2 밸런스: 피버 1.25배는 damageEnemy에서 이미 1회 적용되므로 여기서 중복 곱하지 않음 (기존 1.25 × 1.25 = 1.56배 이중 적용 수정)
    const rMult = (state.stats.reactionDmgMult || 1) * biomeMult;
    const rScale = rMult * 1.18;
    const area = state.stats.areaMult * (state.stats.reactionAreaMult || 1);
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
      forEachEnemyNear(state, enemy.x, enemy.y, blastR, (other) => {
        if (distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          damageEnemy(state, other, dmg, { source: 'react_overload', isDot: true, skipDmgMult: true, color: '#ff9f1c', knockback: 36 });
          if (other !== enemy && !other.dead && nextDepth <= 2) {
            applyStatus(state, other, 'burn', 2.8, { dps: 12 * state.stats.dmgMult }, nextDepth);
          }
        }
      });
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
      forEachEnemyNear(state, enemy.x, enemy.y, splashR, (other) => {
        if (other !== enemy && distSq(enemy.x, enemy.y, other.x, other.y) <= splashR * splashR) {
          damageEnemy(state, other, burstDmg * 0.55, { source: 'react_combustion', isDot: true, skipDmgMult: true, color: '#a3e635' });
        }
      });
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
        if (state.bullets.length >= 280) break;
        const a = (Math.PI * 2 * k) / 6 + Math.random() * 0.25;
        state.bullets.push({
          kind: 'shrapnel',
          source: 'react_shatter',
          ownerId: state._boundPlayer ? state._boundPlayer.id : (state.player ? state.player.id : 0),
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
      forEachEnemyNear(state, enemy.x, enemy.y, blastR, (other) => {
        if (distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          damageEnemy(state, other, dmg, { source: 'react_cryoshock', isDot: true, skipDmgMult: true, color: '#93c5fd' });
          if (!other.dead && nextDepth <= 2) {
            applyStatus(state, other, 'mark', 4.5, { bonus: 0.35 }, nextDepth);
          }
        }
      });
    } else if (reactId === 'react_melt') {
      // 6) 🔥 화상 + ❄️ 냉기 -> 열충격 융해 (융해 폭발 + 짧은 기절 -> 파쇄 유도)
      const blastR = 96 * area;
      const dmg = (62 + state.level * 5) * rScale;
      baseReactDmg = dmg;
      addEffect(state, { type: 'explosion', x: enemy.x, y: enemy.y, r: 10, maxR: blastR, color: '#fda4af', life: 0.28, maxLife: 0.28 });
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '융해!', '#fda4af', 15, true);
      window.SoundEngine.play('explosion');
      forEachEnemyNear(state, enemy.x, enemy.y, blastR, (other) => {
        if (distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          damageEnemy(state, other, other === enemy ? dmg : dmg * 0.55, { source: 'react_melt', isDot: true, skipDmgMult: true, color: '#fda4af' });
        }
      });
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
      forEachEnemyNear(state, enemy.x, enemy.y, blastR, (other) => {
        if (other !== enemy && distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          damageEnemy(state, other, dmg * 0.45, { source: 'react_blight', isDot: true, skipDmgMult: true, color: '#c084fc' });
          if (!other.dead && nextDepth <= 2) {
            applyStatus(state, other, 'poison', 4.0, { dps: 10 * state.stats.dmgMult }, nextDepth);
            applyStatus(state, other, 'poison', 4.0, { dps: 10 * state.stats.dmgMult }, nextDepth + 1);
          }
        }
      });
    } else if (reactId === 'react_toxin_volt') {
      // 8) ☠️ 중독 + ⚡ 감전 -> 부식 방전 (적 실드 대폭 붕괴 + 광역 부식 링)
      const blastR = 118 * area;
      const dmg = (48 + state.level * 4.5) * rScale;
      baseReactDmg = dmg;
      addEffect(state, { type: 'ring', x: enemy.x, y: enemy.y, r: 12, maxR: blastR, color: '#34d399', life: 0.28, maxLife: 0.28 });
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '부식 방전!', '#34d399', 14, true);
      window.SoundEngine.play('thunder');
      forEachEnemyNear(state, enemy.x, enemy.y, blastR, (other) => {
        if (distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          if ((other.shield || 0) > 0) {
            other.shield = Math.max(0, other.shield - dmg * 2.2);
          }
          damageEnemy(state, other, dmg, { source: 'react_toxin_volt', isDot: true, skipDmgMult: true, color: '#34d399' });
        }
      });
    }

    // ⚗️ 연쇄 반응기(chain_reactor) + 💎 프리즘 코어(relic_prismatic): 반경 160px 내 다른 적에게 55% 연쇄 충격파 전파
    const crLv = state.upgrades.chain_reactor || 0;
    const echoMax = (crLv > 0 ? (1 + Math.floor(crLv / 2)) : 0) + (state.stats.reactionChainAdd || 0);
    if (echoMax > 0 && !opts.isChainEcho && baseReactDmg > 0) {
      const echoR2 = 160 * 160;
      const topK = [];
      forEachEnemyNear(state, enemy.x, enemy.y, 160, (other) => {
        if (other === enemy || (other.invulnTimer || 0) > 0) return;
        const d2 = distSq(enemy.x, enemy.y, other.x, other.y);
        if (d2 > echoR2) return;
        if (topK.length < echoMax) {
          topK.push({ e: other, d2 });
        } else {
          let maxIdx = 0;
          for (let k = 1; k < topK.length; k++) if (topK[k].d2 > topK[maxIdx].d2) maxIdx = k;
          if (d2 < topK[maxIdx].d2) { topK[maxIdx].e = other; topK[maxIdx].d2 = d2; }
        }
      });
      const echoDmg = baseReactDmg * 0.55;
      for (let i = 0; i < topK.length; i++) {
        const target = topK[i].e;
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
      const maxPoisStacks = (STATUS_META.poison.maxStacks || 5) + ((state && state.stats && state.stats.poisonMaxStacksAdd) || 0);
      cur.stacks = Math.min(maxPoisStacks, cur.stacks + 1);
      // v7.2 밸런스: statusMult는 지속시간(dur)에만 적용 (초당 피해까지 곱해 총 피해가 statusMult² 되던 이중 적용 수정)
      const newDps = (extra.dps || 6);
      if (newDps >= cur.dps) { cur.dps = newDps; cur.ownerId = casterId; }
      enemy.status.poison = cur;
    } else if (type === 'burn') {
      const cur = enemy.status.burn || { time: 0, dps: 0, ownerId: casterId };
      const burnDur = dur * ((state && state.stats && state.stats.burnDurMult) || 1);
      cur.time = Math.max(cur.time, burnDur);
      const newDps = (extra.dps || 10);
      if (newDps >= cur.dps) { cur.dps = newDps; cur.ownerId = casterId; }
      enemy.status.burn = cur;
    } else if (type === 'shock') {
      const cur = enemy.status.shock || { time: 0, tick: 0.4, dmg: 0, ownerId: casterId };
      const shockDur = dur * ((state && state.stats && state.stats.shockDurMult) || 1);
      cur.time = Math.max(cur.time, shockDur);
      const newDmg = (extra.dmg || 10);
      if (newDmg >= cur.dmg) { cur.dmg = newDmg; cur.ownerId = casterId; }
      enemy.status.shock = cur;
    } else if (type === 'mark') {
      const cur = enemy.status.mark || { time: 0, bonus: 0 };
      cur.time = Math.max(cur.time, dur);
      cur.bonus = Math.max(cur.bonus, extra.bonus || 0.30);
      enemy.status.mark = cur;
    } else if (type === 'stun') {
      enemy.status.stun = Math.max(enemy.status.stun || 0, dur);
    } else if (type === 'slow') {
      enemy.status.slow = Math.max(enemy.status.slow || 0, dur);
      const slowBonus = (state && state.stats && state.stats.slowBonusAdd) || 0;
      const rawMult = (extra && extra.slowMult) ? extra.slowMult : 0.45;
      enemy.status.slowMult = Math.max(0.22, Math.min(enemy.status.slowMult || 1, rawMult - slowBonus));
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
      applyStatus(state, enemy, 'mark', 5.0, { bonus: 0.15 + u.st_mark * 0.03 });
    }
    if (u.st_stun > 0 && Math.random() < 0.10 + u.st_stun * 0.04) {
      applyStatus(state, enemy, 'stun', 0.65 + u.st_stun * 0.15);
    }
    if (u.st_slow > 0 && Math.random() < 0.26 + u.st_slow * 0.08) {
      applyStatus(state, enemy, 'slow', 2.5 + u.st_slow * 0.3, { slowMult: Math.max(0.34, 0.62 - u.st_slow * 0.05) });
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
    const feverDmg = (state.fever && state.fever.active > 0 && !(opts.isSharedDamage && opts.skipDmgMult)) ? 1.25 : 1.0; // v7.2: 블러드 바인더 공유(전이) 피해는 원본 피해에 피버가 이미 반영돼 있으므로 이중 적용 제외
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
      // v7.2 레거시 정리: 어디서도 설정되지 않던 6.x 시절 스탯(aoeDmgMult / summonCritAdd / elemDmgMult) 참조 제거 (동작 변화 없음)
      if (srcTags.includes('summon')) {
        tagMult *= (stats.summonDmgMult || 1);
      }
      // 🧬 공명 매트릭스: 최다 보유 역할 태그 무기 피해 보너스 (무기당 1회)
      if ((stats.resonanceBonus || 0) > 0 && stats.resonanceTags && stats.resonanceTags.length > 0) {
        if (stats.resonanceTags.some(rt => srcTags.includes(rt))) {
          tagMult *= (1 + stats.resonanceBonus);
        }
      }
    }

    let dmg = rawDmg * (opts.skipDmgMult ? 1 : stats.dmgMult * tagMult) * feverDmg;

    // ✨ 진화 촉매(relic_evo_catalyst): 진화 무기 피해 +15% (이미 진화된 무기에도 실시간 소급 적용)
    if (!opts.skipDmgMult && opts.source && EVO_MAP[opts.source] && (stats.evoDmgBonus || 0) > 0) {
      dmg *= (1 + stats.evoDmgBonus);
    }

    if (enemy.isBoss || enemy.isElite) {
      dmg *= stats.bossDmgMult;
    }
    // 👑 거신 학살자 & 근접 실드 파괴 보너스 (+18%) & 레이저 실드 보너스 (+25%)
    if ((enemy.shield || 0) > 0) {
      if ((stats.shieldDmgMult || 1) > 1) dmg *= stats.shieldDmgMult;
      if (!opts.skipDmgMult && isMeleeSrc) dmg *= 1.18;
      if (!opts.skipDmgMult && (opts.source === 'laser' || opts.source === 'evo_rotary_laser' || opts.source === 'evo_prism_focus')) dmg *= 1.25;
    }

    // 🩸 저체력·광폭 계열 피해 보너스 합연산 그룹화 (배수진 + 크림슨 광폭 + 광전사 코어)
    const berserkRatio = getBerserkRatio(state);
    const missingNorm = clamp(Math.max(0, (state.player.maxHp || CONFIG.PLAYER_BASE_HP) - state.player.hp) / Math.max(1, state.player.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
    let lowHpBonus = 0;
    if (state.curses && state.curses.curse_last_stand && state.player.hp <= state.player.maxHp * 0.5) lowHpBonus += 0.45;
    if (berserkRatio > 0) lowHpBonus += berserkRatio * 0.45;
    if ((stats.frenzyDmgMax || 0) > 0 && missingNorm > 0) lowHpBonus += missingNorm * stats.frenzyDmgMax;
    if (lowHpBonus > 0) {
      dmg *= (1 + Math.min(2.10, lowHpBonus));
    }

    // 💎 경험치 증폭기(xpamp): 레벨업 후 6초간 공격력 과충전
    if ((state.player.xpOverchargeTimer || 0) > 0 && (stats.xpOverchargeDmg || 0) > 0) {
      dmg *= (1 + stats.xpOverchargeDmg);
    }
    // 💀 처형 모듈(execute_module): 체력 35% 이하 적에게 추가 피해
    if ((stats.executeDmgBonus || 0) > 0 && enemy.hp <= (enemy.maxHp || 1) * 0.35) {
      dmg *= (1 + stats.executeDmgBonus);
    }

    const burstCritAdd = (state.player.overdriveBurstTimer || 0) > 0 ? 0.35 : 0;
    const frenzyCritAdd = (stats.frenzyCritMax || 0) * missingNorm;
    const iceStunCrit = ((stats.iceStunCritAdd || 0) > 0 && enemy.status && ((enemy.status.slow || 0) > 0 || (enemy.status.stun || 0) > 0))
      ? stats.iceStunCritAdd
      : 0;
    let isCrit = false;
    if (!opts.noCrit && Math.random() < stats.critChance + (opts.bonusCrit || 0) + tagCritAdd + burstCritAdd + frenzyCritAdd + iceStunCrit) {
      isCrit = true;
      dmg *= stats.critMult;
    }
    enemy._lastHitCrit = isCrit;

    if (enemy.status && enemy.status.mark && enemy.status.mark.time > 0) {
      dmg *= (1 + enemy.status.mark.bonus);
    }
    if ((stats.shockVulnAdd || 0) > 0 && enemy.status && enemy.status.shock && enemy.status.shock.time > 0) {
      dmg *= (1 + stats.shockVulnAdd);
    }
    // ☣️ 블라이트 클라우드(evo_blight_cloud): 부식 디버프 적 받는 피해 +30%
    if ((enemy._corrodeUntil || 0) > (state.elapsed || 0)) {
      dmg *= 1.30;
    }

    dmg *= (CONFIG.GLOBAL_DMG_MULT || 1);

    // 보스 전용 적응형 장갑
    if (enemy.isBoss && (enemy.bossArmor || 0) > 0) {
      dmg *= (1 - enemy.bossArmor);
    }

    const localCtx = isLocalContext(state);

    // 실드 흡수 & 초과 데미지(오버킬) 본체 관통 처리
    if ((enemy.shield || 0) > 0) {
      const preShieldDmg = Math.max(1, Math.round(dmg));
      if (preShieldDmg < enemy.shield) {
        enemy.shield -= preShieldDmg;
        enemy.hitFlash = 0.12;
        enemy.hitScale = isCrit ? 1.26 : 1.15;
        recordDamage(state, opts.source || 'pulse', preShieldDmg);
        addFloatText(state, enemy.x, enemy.y - enemy.r, `${preShieldDmg}`, '#7dd3fc', isCrit ? 14 : 11, isCrit, { isNormalDmg: !isCrit });
        spawnDirectionalSparks(state, enemy.x, enemy.y, Math.atan2(enemy.y - state.player.y, enemy.x - state.player.x), '#38bdf8', 3);
        if (!opts.isDot) {
          if (localCtx) window.SoundEngine.play('hit');
          tryApplyCoreStatuses(state, enemy);
          if (isCrit && (stats.critMark || 0) > 0 && !enemy.dead) {
            applyStatus(state, enemy, 'mark', 3.0, { bonus: 0.30 });
          }
          if (opts.forceStatus && opts.forceStatus !== 'stun') {
            applyStatus(state, enemy, opts.forceStatus, opts.statusDur, opts.statusExtra);
          }
        }
        return false;
      }
      // 실드 파괴 -> 남은 초과 피해를 본체 HP에 이어서 적용
      const shieldUsed = Math.round(enemy.shield);
      recordDamage(state, opts.source || 'pulse', shieldUsed);
      dmg = preShieldDmg - enemy.shield;
      enemy.shield = 0;
      addEffect(state, { type: 'ring', x: enemy.x, y: enemy.y, r: enemy.r, maxR: enemy.r + 36, color: '#38bdf8', life: 0.26, maxLife: 0.26 });
      addFloatText(state, enemy.x, enemy.y - enemy.r - 14, 'SHIELD BREAK!', '#38bdf8', 13, true);
      if (localCtx || enemy.isBoss) window.SoundEngine.play('shield');
      if (dmg < 1) {
        if (!opts.isDot) tryApplyCoreStatuses(state, enemy);
        return false;
      }
    }

    // 보스 전용 1초당 폭딜 소프트 감쇠 (본체 HP 피해 기준)
    if (enemy.isBoss) {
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

    const recordedDmg = opts.isExecute ? Math.min(dmg, Math.max(1, Math.ceil(enemy.hp))) : dmg;
    recordDamage(state, opts.source || 'pulse', recordedDmg);
    enemy.hp -= dmg;

    if (!opts.isDot) {
      tryApplyCoreStatuses(state, enemy);
      // 🎯 데드아이 고유 특성: 치명타 적중 시 대상에게 약점 표식 부여 (+30% 받는 피해)
      if (isCrit && (stats.critMark || 0) > 0 && !enemy.dead) {
        applyStatus(state, enemy, 'mark', 3.0, { bonus: 0.30 });
      }
      if (localCtx) window.SoundEngine.play(isCrit ? 'crit' : 'hit');
      if (isCrit) {
        spawnDirectionalSparks(state, enemy.x, enemy.y, Math.atan2(enemy.y - state.player.y, enemy.x - state.player.x), '#ffd166', 4);
        if (localCtx && (state.hitstopCd || 0) <= 0) {
          state.hitstop = 0.024;
          state.hitstopCd = 0.30;
        }
      }
    }

    if (opts.forceStatus) {
      applyStatus(state, enemy, opts.forceStatus, opts.statusDur, opts.statusExtra);
    }

    const txtColor = isCrit ? '#ffd166' : (opts.color || '#ffffff');
    addFloatText(state, enemy.x, enemy.y - enemy.r, isCrit ? `${dmg}!` : `${dmg}`, txtColor, isCrit ? 15 : 12, isCrit, { isNormalDmg: !isCrit });

    // 🪝 블러드 바인더(evo_blood_binder): 결박된 적들 간 피해 35% 공유 (무한 재귀 차단 플래그 적용 · O(1) 멤버 배열 순회)
    if (!opts.isSharedDamage && enemy.bindGroupId && (enemy.bindUntil || 0) > (state.elapsed || 0) && dmg > 1) {
      const sharedDmg = Math.max(1, Math.round(dmg * 0.35));
      const members = enemy.bindMembers;
      if (members && members.length > 1) {
        const nowBindT = state.elapsed || 0;
        for (let bi = 0; bi < members.length; bi++) {
          const linked = members[bi];
          if (linked && linked !== enemy && !linked.dead && linked.bindGroupId === enemy.bindGroupId && (linked.bindUntil || 0) > nowBindT) {
            damageEnemy(state, linked, sharedDmg, {
              source: 'evo_blood_binder',
              isSharedDamage: true,
              skipDmgMult: true,
              noCrit: true,
              isDot: true,
              color: '#fb7185'
            });
          }
        }
      }
    }

    if (opts.knockback && !enemy.isBoss) {
      let kb = opts.knockback * (srcTags.includes('melee') ? (stats.meleeKnockMult || 1) : 1);
      // 연속 넉백 점감: 0.22초 내 재넉백은 25% 효율로 감쇠 (다단 히트 무한 벽치기 방지)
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

    // 🦇 블러드 리퍼: HP 55% 이하 저체력 구간에서만 타격 시 소량 흡혈
    if (opts.source === 'evo_blood_reaper' && !opts.isDot) {
      if ((state.player._reaperHealCd || 0) <= 0 && state.player.hp <= (state.player.maxHp || 100) * 0.55) {
        state.player._reaperHealCd = 0.65;
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + 1.5);
      }
    }

    // 🛡️ 이지스 고유 특성: 보스 근접 타격 시 2.2초마다 HP +1 흡수
    if (!opts.isDot && (stats.meleeLeech || 0) > 0 && isMeleeSrc && enemy.isBoss) {
      if ((state.player._meleeBossHealCd || 0) <= 0 && state.player.hp < state.player.maxHp) {
        state.player._meleeBossHealCd = 2.2;
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + 1);
        addFloatText(state, state.player.x, state.player.y - 18, '+1', '#38bdf8', 11);
      }
    }

    // ☣️ 역병 폭주(sk_plague) 4초 흡혈 버프: 맹독 보스 타격 시 소량 흡수
    if ((state.player.plagueLeechTimer || 0) > 0 && enemy.isBoss && enemy.status && enemy.status.poison && enemy.status.poison.time > 0) {
      if ((state.player._plagueHitCd || 0) <= 0) {
        state.player._plagueHitCd = 0.22;
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + Math.max(1.5, state.player.maxHp * 0.008));
      }
    }

    // 🎇 분열탄(Shrapnel) / 연쇄 파편(evo_nova_frag) / 슬래그 마인필드(evo_slag_minefield) 보스·엘리트 타격 카운터 보조 발동
    if (!opts.isDot && (enemy.isBoss || enemy.isElite) && !opts.isShrapnelProc && opts.source !== 'shrapnel' && opts.source !== 'evo_nova_frag' && opts.source !== 'evo_slag_minefield') {
      const shrapLv = state.upgrades.shrapnel || 0;
      if (shrapLv > 0) {
        const isEvoFrag = !!state.evolutions.evo_nova_frag;
        const isMineEvo = !!state.evolutions.evo_slag_minefield;
        const reqHits = (isEvoFrag || isMineEvo) ? 5 : 8;
        enemy._shrapHits = (enemy._shrapHits || 0) + 1;
        if (enemy._shrapHits >= reqHits) {
          enemy._shrapHits = 0;
          if (isMineEvo) {
            // v7.2 밸런스: 보스 상시 타격으로 지뢰 6발이 연속 살포돼 보스전 DPS가 폭증하던 문제 → 보스 대상 지뢰 살포 내부 쿨 1.0초
            const mineOwner = state._boundPlayer || state.player;
            const mineNow = state.elapsed || 0;
            if (!enemy.isBoss || !mineOwner || mineNow - (mineOwner._lastBossMineT || -99) >= 1.0) {
              if (mineOwner && enemy.isBoss) mineOwner._lastBossMineT = mineNow;
              spawnSlagMines(state, enemy.x, enemy.y, 6);
            }
          } else {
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
    }

    // 💀 처형 모듈(execute_module): 일반 적 HP 12~16% 이하 즉결 처형 (보스·엘리트·실드 제외)
    if (!enemy.dead && !enemy.isBoss && !enemy.isElite && (enemy.shield || 0) <= 0 && enemy.hp > 0 && (stats.executeThreshold || 0) > 0) {
      if (enemy.hp <= (enemy.maxHp || 1) * stats.executeThreshold) {
        enemy.hp = 0;
        addFloatText(state, enemy.x, enemy.y - enemy.r - 12, 'EXECUTE!', '#34d399', 13, true);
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
      // ⚡ 잔월 일섬(evo_iaido_flash): 처치 시 쿨 35% 반환 (시전당 1회 + 기본 쿨 35% 하한)
      if (opts.source === 'evo_iaido_flash' && state.timers) {
        applyCappedCdRefund(state.timers, 'katana', 0.35, state.timers._katanaBaseCd || 0.72, '_iaidoRefunded');
      }
      // 🔫 킬 체인 리볼버(evo_killchain_revolver): 표식 처치 시 표식 전이 + 쿨 50% 반환 (시전당 1회 + 기본 쿨 35% 하한)
      if (opts.source === 'evo_killchain_revolver' && enemy.status && enemy.status.mark && enemy.status.mark.time > 0) {
        const nextMarkTarget = findNearestEnemy(state, enemy.x, enemy.y, 240, enemy);
        if (nextMarkTarget) {
          applyStatus(state, nextMarkTarget, 'mark', 5.0, { bonus: 0.45 });
          addEffect(state, {
            type: 'lightning', points: [{ x: enemy.x, y: enemy.y }, { x: nextMarkTarget.x, y: nextMarkTarget.y }],
            color: '#f472b6', width: 2.2, life: 0.16, maxLife: 0.16
          });
        }
        if (state.timers) {
          applyCappedCdRefund(state.timers, 'mark_revolver', 0.50, state.timers._revolverBaseCd || 1.15, '_killchainRefunded');
        }
      }
      // 🎯 데드아이 고유 특성: 치명타 처치 시 대기 중인 모든 무기 쿨타임 22% 즉시 단축 (내부 쿨 0.5초)
      if (isCrit && (stats.critKillCdr || 0) > 0 && (state.player._deadeyeCdrCd || 0) <= 0 && state.timers) {
        state.player._deadeyeCdrCd = 0.50;
        reduceAllWeaponCooldowns(state.timers, 0.78);
      }
      handleEnemyDeath(state, enemy, opts);
      return true;
    }
    return false;
  }

  // v7.0 슬래그 마인필드(B): 적 처치/보스 5타마다 파편 지뢰 6개 3초 부유 -> 접촉 폭발
  function spawnSlagMines(state, x, y, count = 6) {
    if (!state.zones || state.zones.length >= 48) return;
    const ownerId = state._boundPlayer ? state._boundPlayer.id : (state.player ? state.player.id : 0);
    const area = (state.stats && state.stats.areaMult) || 1;
    const nowT = state.elapsed || 0;
    const ownerObj = state._boundPlayer || state.player;
    const lastMineT = ownerObj ? ownerObj._lastMineSpawnT : state._lastMineSpawnT;
    if (lastMineT && nowT - lastMineT < 0.14) return;
    if (ownerObj) ownerObj._lastMineSpawnT = nowT;
    else state._lastMineSpawnT = nowT;
    const mineSlots = Math.min(count, Math.max(0, 48 - state.zones.length));
    for (let i = 0; i < mineSlots; i++) {
      const a = (Math.PI * 2 * i) / Math.max(1, mineSlots) + Math.random() * 0.4;
      const d = 18 + Math.random() * 44;
      state.zones.push({
        source: 'evo_slag_minefield',
        ownerId,
        type: 'slag_mine',
        isMine: true,
        x: clamp(x + Math.cos(a) * d, 24, CONFIG.WORLD_SIZE - 24),
        y: clamp(y + Math.sin(a) * d, 24, CONFIG.WORLD_SIZE - 24),
        r: 22 * area,
        blastR: 72 * area,
        dmg: 74,
        tickTimer: 0.08,
        life: 3.0,
        maxLife: 3.0
      });
    }
  }

  function spawnShrapnelBurst(state, enemy, shrapLv, isEvoFrag, depth = -1) {
    if (shrapLv <= 0 || state.bullets.length >= 240) return;
    const pierceBonus = state.upgrades.pierce || 0;
    const pSpeed = state.stats.projSpeedMult || 1;
    const ownerId = state._boundPlayer ? state._boundPlayer.id : (state.player ? state.player.id : 0);
    const baseAngle = Math.random() * Math.PI * 2;

    if (isEvoFrag) {
      if (depth < 0) {
        // 1차 대형 관통 파편 8발 (fragDepth: 0)
        for (let i = 0; i < 8; i++) {
          const a = baseAngle + (Math.PI * 2 * i) / 8;
          state.bullets.push({
            kind: 'shrapnel',
            source: 'evo_nova_frag',
            ownerId,
            fragDepth: 0,
            x: enemy.x, y: enemy.y,
            vx: Math.cos(a) * 435 * pSpeed, vy: Math.sin(a) * 435 * pSpeed,
            r: 5.0, dmg: 46,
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
            ownerId,
            fragDepth: 1,
            x: enemy.x, y: enemy.y,
            vx: Math.cos(a) * 380 * pSpeed, vy: Math.sin(a) * 380 * pSpeed,
            r: 3.4, dmg: 26,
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
          ownerId,
          x: enemy.x, y: enemy.y,
          vx: Math.cos(a) * 395 * pSpeed, vy: Math.sin(a) * 395 * pSpeed,
          r: 3.5, dmg: 14 + shrapLv * 7,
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

    // 분열탄(Shrapnel) / 연쇄 파편(evo_nova_frag) / 슬래그 마인필드(evo_slag_minefield)
    const shrapLv = state.upgrades.shrapnel || 0;
    if (shrapLv > 0) {
      if (state.evolutions.evo_slag_minefield) {
        spawnSlagMines(state, enemy.x, enemy.y, 6);
      } else {
        const depth = killOpts && killOpts.fragDepth !== undefined ? killOpts.fragDepth : -1;
        spawnShrapnelBurst(state, enemy, shrapLv, !!state.evolutions.evo_nova_frag, depth);
      }
    }

    // 피닉스 웨이크 청백색 불꽃 장판 위 적 처치 시 확률 회복
    if (state.evolutions.evo_phoenix_wake && isInsidePhoenixWake(state, enemy.x, enemy.y, enemy.r)) {
      tryPhoenixHeal(state, 0.45);
    }
    // ❄️ 퍼머프로스트 필드(evo_permafrost_field): 냉기 적 처치 시 파쇄 폭발
    if (state.evolutions.evo_permafrost_field && enemy.status && enemy.status.slow > 0 && !killOpts.isPermafrostBurst) {
      const pfR = 88 * state.stats.areaMult;
      const pfDmg = 56 + state.level * 4;
      addEffect(state, { type: 'frost', x: enemy.x, y: enemy.y, r: 10, maxR: pfR, color: '#a5f3fc', life: 0.24, maxLife: 0.24 });
      forEachEnemyNear(state, enemy.x, enemy.y, pfR, (other) => {
        if (other !== enemy && distSq(enemy.x, enemy.y, other.x, other.y) <= (pfR + other.r) * (pfR + other.r)) {
          damageEnemy(state, other, pfDmg, {
            source: 'evo_permafrost_field', color: '#a5f3fc', isPermafrostBurst: true,
            forceStatus: 'slow', statusDur: 3.0, statusExtra: { slowMult: 0.60 }
          });
        }
      });
    }
    // 🧊 프로스트 임페일(evo_frost_impale): 박힌 고드름 수 비례 처치 시 빙결 폭발
    if ((enemy._frostImpales || 0) > 0 && !killOpts.isImpaleBurst) {
      const impCnt = enemy._frostImpales;
      const impOwnerId = enemy._frostImpaleOwnerId;
      enemy._frostImpales = 0;
      enemy._frostImpaleOwnerId = undefined;
      const impOwner = (impOwnerId !== undefined) ? getPlayerById(state, impOwnerId) : null;
      const runImpaleBurst = () => {
        const impR = (76 + impCnt * 12) * state.stats.areaMult;
        const impDmg = 46 * impCnt;
        addEffect(state, { type: 'frost', x: enemy.x, y: enemy.y, r: 10, maxR: impR, color: '#7dd3fc', life: 0.26, maxLife: 0.26 });
        forEachEnemyNear(state, enemy.x, enemy.y, impR, (other) => {
          if (other !== enemy && distSq(enemy.x, enemy.y, other.x, other.y) <= (impR + other.r) * (impR + other.r)) {
            damageEnemy(state, other, impDmg, {
              source: 'evo_frost_impale', color: '#a5f3fc', isImpaleBurst: true,
              forceStatus: 'slow', statusDur: 3.0, statusExtra: { slowMult: 0.55 }
            });
          }
        });
      };
      if (impOwner && impOwner !== state._boundPlayer) withPlayerContext(state, impOwner, runImpaleBurst);
      else runImpaleBurst();
    }
    // ☣️ 블라이트 클라우드(evo_blight_cloud): 중독 적 처치 시 소형 독 구름 분열 (최대 개체 상한)
    if (state.evolutions.evo_blight_cloud && enemy.status && enemy.status.poison && enemy.status.poison.time > 0 && state.zones.length < 44) {
      let blightCnt = 0;
      for (let zi = 0; zi < state.zones.length; zi++) if (state.zones[zi].isBlightCloud) blightCnt++;
      if (blightCnt < 6 && Math.random() < 0.45) {
        state.zones.push({
          source: 'evo_blight_cloud',
          ownerId: state._boundPlayer ? state._boundPlayer.id : (state.player ? state.player.id : 0),
          isBlightCloud: true,
          x: enemy.x, y: enemy.y,
          r: 72 * state.stats.areaMult,
          dmg: 20,
          burnDps: 14 * state.stats.dmgMult,
          tickTimer: 0.15,
          life: 3.2,
          maxLife: 3.2,
          type: 'blight_cloud'
        });
      }
    }

    // ☠️ 독 3세트(poisonSpreadOnKill): 맹독 적 처치 시 주변 최대 3기 중독 전파
    if (state.stats && state.stats.poisonSpreadOnKill && enemy.status && enemy.status.poison && enemy.status.poison.time > 0) {
      let spreadCnt = 0;
      forEachEnemyNear(state, enemy.x, enemy.y, 145, (other) => {
        if (spreadCnt >= 3) return false;
        if (other !== enemy && distSq(enemy.x, enemy.y, other.x, other.y) <= 145 * 145) {
          spreadCnt++;
          applyStatus(state, other, 'poison', 4.0, { dps: enemy.status.poison.dps || (10 * state.stats.dmgMult) });
        }
      });
    }
    // 🛡️ 이지스 고유 특성: 근접 처치 시 12% 확률로 HP +1 흡수 (0.90초 쿨다운)
    if ((state.stats.meleeLeech || 0) > 0 && killOpts && getSourceTags(killOpts.source).includes('melee')) {
      if ((state.player._meleeKillHealCd || 0) <= 0 && state.player.hp < state.player.maxHp && Math.random() < 0.12) {
        state.player._meleeKillHealCd = 0.90;
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + 1);
        addFloatText(state, state.player.x, state.player.y - 18, '+1', '#38bdf8', 11);
      }
    }

    // 💀 처형 모듈(execute_module): 처치 시 액티브 스킬 쿨타임 단축 (0.35초 내부 쿨)
    if ((state.stats.executeCdRefund || 0) > 0 && (state.player._execCdRefundCd || 0) <= 0 && state.activeSkills) {
      state.player._execCdRefundCd = 0.35;
      for (const sk of state.activeSkills) {
        if (sk.cd > 0) sk.cd = Math.max(0, sk.cd - state.stats.executeCdRefund);
      }
    }

    // 흡혈 탄환 & 진홍 심장 & 배수진의 각오 — 0.65초 내부 쿨다운으로 웨이브 불사 방지
    const vampLv = state.upgrades.vamp || 0;
    const lastStandVamp = (state.curses && state.curses.curse_last_stand && state.player.hp <= state.player.maxHp * 0.5) ? 0.06 : 0;
    const vampChance = (vampLv > 0 ? (0.05 + vampLv * 0.03) : 0) + (state.stats.vampBonus || 0) + lastStandVamp;
    if (vampChance > 0 && (state.player._vampHealCd || 0) <= 0 && state.player.hp < state.player.maxHp && Math.random() < vampChance) {
      state.player._vampHealCd = 0.65;
      const heal = 1.2 + vampLv * 0.6 + (state.relics.relic_vamp_heart || 0) * 1.0;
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

    // 경험치 보석 드롭 (상한 180개 초과 시 기존 보석에 경험치 합산)
    const gemCount = enemy.isBoss ? 12 : (enemy.isElite ? 3 : 1);
    const perXp = Math.max(4, Math.round(enemy.xp / gemCount));
    for (let i = 0; i < gemCount; i++) {
      if (state.gems.length >= 180) {
        const targetGem = state.gems[i % state.gems.length];
        if (targetGem) targetGem.xp += perXp;
        continue;
      }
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

    // 아이템 드롭 (일반 몹 회복/자석 드롭률 안전 상한 캡 적용)
    const luckyBonus = state.stats.luck;
    if (state.pickups.length < 24 && (enemy.isBoss || enemy.isElite || Math.random() < Math.min(0.042, 0.017 + luckyBonus * 0.022))) {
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
        for (const k in e.reactCd) {
          if (e.reactCd[k] > 0) e.reactCd[k] -= dt;
        }
      }
      if (!e.status) continue;
      const st = e.status;

      if (st.burn && st.burn.time > 0) {
        st.burn.time -= dt;
        st.burn.tick = (st.burn.tick ?? 0.45) - dt;
        if (st.burn.tick <= 0) {
          st.burn.tick = 0.45;
          const burnOwner = getPlayerById(state, st.burn.ownerId);
          withPlayerContext(state, burnOwner, () => {
            if (state.evolutions.evo_phoenix_wake && isInsidePhoenixWake(state, e.x, e.y, e.r)) {
              tryPhoenixHeal(state, 0.22);
            }
            damageEnemy(state, e, st.burn.dps * 0.45 * (state.stats.burnDmgMult || 1), {
              source: 'status_burn', isDot: true, skipDmgMult: true, noCrit: true, color: '#ff6b35'
            });
          });
          if (e.dead) continue;
        }
      }

      if (st.poison && st.poison.time > 0) {
        st.poison.time -= dt;
        st.poison.tick = (st.poison.tick ?? 0.5) - dt;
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
        st.shock.tick = (st.shock.tick ?? 0.65) - dt;
        if (st.shock.tick <= 0) {
          st.shock.tick = 0.65;
          const nearby = findNearestEnemy(state, e.x, e.y, 135, e);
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
        const pulseR = 165 * state.stats.areaMult;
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
      if (state.evolutions && state.evolutions.evo_reactive_fortress) {
        const cap = Math.round((p.maxHp || 100) * 1.50);
        p.reactiveCharge = Math.min(cap, (p.reactiveCharge || 0) + Math.round(rawDmg * 0.40));
      }
      triggerRetaliationEffects(state);
      return;
    }

    if (state.evolutions && state.evolutions.evo_reactive_fortress) {
      const cap = Math.round((p.maxHp || 100) * 1.50);
      p.reactiveCharge = Math.min(cap, (p.reactiveCharge || 0) + Math.round(rawDmg * 0.40));
    }

    const localCtx = isLocalContext(state);
    const bashGuardDr = (p.bashGuardTimer || 0) > 0 ? 0.10 : 0;
    const beaconDr = (p.tacticalBeaconTimer || 0) > 0 ? 0.20 : 0;
    const behemothShare = (state.evolutions && state.evolutions.evo_blood_behemoth && state.bats && state.bats.length > 0) ? 0.25 : 0;
    const totalDr = Math.min(0.65, (state.stats.armorDr || 0) + bashGuardDr + beaconDr);
    let dmg = Math.max(1, Math.round(rawDmg * (1 - totalDr) * (1 - behemothShare)));
    // 임시 방벽(스칼렛 드레인 오버실드 / 가디언 드론 방벽) 선흡수
    if ((p.tempShield || 0) > 0) {
      const absorbed = Math.min(p.tempShield, dmg);
      p.tempShield = Math.max(0, p.tempShield - absorbed);
      dmg -= absorbed;
      if (absorbed > 0) {
        addFloatText(state, p.x, p.y - 24, `🛡️-${Math.round(absorbed)}`, '#fb7185', 12);
      }
      if (dmg <= 0) {
        p.invuln = 0.55;
        triggerRetaliationEffects(state);
        return;
      }
    }
    p.hp -= dmg;
    p.invuln = 0.78;
    if (localCtx) {
      state.camera.shake = Math.max(state.camera.shake, 8);
      window.SoundEngine.play('hurt');
    }
    addFloatText(state, p.x, p.y - 18, `-${dmg}`, '#ff3b5c', 15);
    spawnParticles(state, p.x, p.y, '#ff3b5c', 8, 150);

    triggerRetaliationEffects(state);

    if (p.hp <= 0) {
      if ((p.revives || 0) > 0) {
        p.revives--;
        p.hp = Math.round(p.maxHp * 0.50);
        p.invuln = 2.6;
        if (localCtx) {
          state.camera.shake = 18;
          state.screenFlash = { color: '#ffd166', alpha: 0.5 };
          window.SoundEngine.play('evolution');
        }
        addEffect(state, { type: 'shockwave', x: p.x, y: p.y, r: 20, maxR: 380, color: '#ffd166', life: 0.55, maxLife: 0.55 });
        addFloatText(state, p.x, p.y - 28, '💖 REVIVE!', '#ffd166', 18, true);

        for (let k = state.eBullets.length - 1; k >= 0; k--) {
          const eb = state.eBullets[k];
          if (distSq(p.x, p.y, eb.x, eb.y) < 420 * 420) {
            state.eBullets.splice(k, 1);
          }
        }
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
  // 5. 장착형 액티브 스킬 8종 발동 (v6.5 전면 리워크 + 스킬 미러 복제)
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
        playLocalSfx(state, 'shockwave');
        shakeLocalCamera(state, 13);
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
        playLocalSfx(state, 'explosion');
        shakeLocalCamera(state, 14);
      }
      addEffect(state, { type: 'shockwave', x: ox, y: oy, r: 18 * scale, maxR: 520 * scale, color: '#ffd166', life: 0.42, maxLife: 0.42 });
      let hitCount = 0;
      forEachEnemyNear(state, ox, oy, scanR, (e) => {
        if (distSq(ox, oy, e.x, e.y) > scanR * scanR) return;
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
          forEachEnemyNear(state, e.x, e.y, burstR, (other) => {
            if (distSq(e.x, e.y, other.x, other.y) <= burstR * burstR) {
              damageEnemy(state, other, other === e ? burstDmg : burstDmg * 0.55, { source: src, color: '#ffd166', skipDmgMult: true });
            }
          });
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
      });
      if (!isMirror) {
        const feverGain = Math.min(25, Math.max(8, hitCount * 3));
        addFever(state, feverGain, true);
        addFloatText(state, ox, oy - 26, `☢️ 과부하 x${hitCount}! (+${feverGain}% 피버)`, '#ffd166', 15, true);
      }
    } else if (skillId === 'sk_napalm') {
      // 4) 네이팜 돌진: 0.8초 무적 급가속 돌진 + 경로 탄환 소각 + 고화력 용암 장판 5개 투하 (분신은 제자리 폭발+장판)
      const radius = 215 * area;
      if (!isMirror) {
        playLocalSfx(state, 'explosion');
        shakeLocalCamera(state, 11);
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
        playLocalSfx(state, 'shockwave');
        shakeLocalCamera(state, 11);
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
        playLocalSfx(state, 'shoot');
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
        playLocalSfx(state, 'evolution');
        shakeLocalCamera(state, 9);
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
        playLocalSfx(state, 'laser');
        shakeLocalCamera(state, 13);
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
    const pierceLv = (u.pierce || 0) + (state.stats.projPierceAdd || 0);
    const isMinigun = !isClone && !!state.evolutions.evo_minigun;
    const isFluxSplit = !isClone && !!state.evolutions.evo_flux_splitter;
    const isMirror = isClone && !!state.evolutions.evo_mirror;
    const pSpeed = isClone ? 1 : (state.stats.projSpeedMult || 1);
    const pSize = 1; // v7.2 레거시 정리: projSizeMult 스탯은 정의된 적이 없어 상수 1로 고정

    const ocKey = isClone ? 'clone' : 'pulse';
    const ocCount = getOcCountAdd(state, ocKey);
    const ocArea = getOcAreaMult(state, ocKey);
    const ocPierce = getOcPierceAdd(state, ocKey);

    const count = isClone
      ? Math.max(1, 1 + Math.floor(multiLv / 2)) + ocCount
      : (isMinigun ? (5 + multiLv + ocCount) : (isFluxSplit ? (3 + Math.floor(multiLv / 2)) : (1 + multiLv)));
    const baseAngle = Math.atan2(target.y - originY, target.x - originX);
    const spread = isMinigun ? 0.075 : (isFluxSplit ? 0.12 : 0.14);
    const speed = (isMinigun ? 690 : (isFluxSplit ? 620 : (isMirror ? 560 : 515))) * (1 + pierceLv * 0.10) * pSpeed;
    const dmg = isClone
      ? (isMirror ? 44 : (15 + cloneLv * 7 + pulseLv * 3))
      : (isMinigun ? 16 : (isFluxSplit ? 42 : Math.round(18 * Math.pow(1.22, Math.max(0, pulseLv - 1)))));

    const ownerId = state.player ? state.player.id : 0;
    for (let i = 0; i < count; i++) {
      if (state.bullets.length >= 280) break;
      const offset = (i - (count - 1) / 2) * spread;
      const a = baseAngle + offset;
      state.bullets.push({
        kind: isFluxSplit ? 'flux_split' : (isMinigun ? 'minigun' : 'pulse'),
        source: isMirror ? 'evo_mirror' : (isClone ? 'clone' : (isFluxSplit ? 'evo_flux_splitter' : (isMinigun ? 'evo_minigun' : 'pulse'))),
        ownerId,
        splitGen: 0,
        speed,
        x: originX, y: originY,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        r: (isMirror ? 4.0 : (isClone ? 3.5 : (isFluxSplit ? 4.8 : (isMinigun ? 4.0 : 4.2)))) * pSize * ocArea,
        dmg, pierce: (isMinigun ? 3 : (isFluxSplit ? 3 : (isMirror ? 1 : 0))) + pierceLv + ocPierce, life: isMinigun ? 1.15 : 1.35,
        color: isFluxSplit ? '#67e8f9' : (isMirror ? '#67e8f9' : (isClone ? '#c084fc' : (isMinigun ? '#fde047' : '#00f0ff'))),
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
    shakeLocalCamera(state, isEvo ? 8 : 5);
    playLocalSfx(state, isEvo ? 'thunder' : 'shockwave');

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
    const burnDps = (isEvo ? 36 : 16) * state.stats.dmgMult * (isEvo ? 1.6 : 1.0); // v7.2: 아마겟돈 화상 배율 2.0 -> 1.6
    playLocalSfx(state, 'explosion');
    shakeLocalCamera(state, isEvo ? 7 : 4);
    addEffect(state, {
      type: 'explosion', x, y, r: 12, maxR: blastR,
      color: isEvo ? '#fde047' : '#fb923c', life: 0.32, maxLife: 0.32
    });
    spawnParticles(state, x, y, isEvo ? '#fde047' : '#fb923c', isEvo ? 12 : 8, 195);

    forEachEnemyNear(state, x, y, blastR, (e) => {
      if (distSq(x, y, e.x, e.y) <= blastR * blastR) {
        const st = e.status || {};
        const hadShock = !!(st.shock && st.shock.time > 0);
        const hadSlow = !!(st.slow && st.slow > 0);
        const hadPoison = !!(st.poison && st.poison.time > 0);
        const hadBurnBefore = !!(st.burn && st.burn.time > 0);
        damageEnemy(state, e, dmg, {
          source: src,
          color: isEvo ? '#fde047' : '#fb923c',
          knockback: isEvo ? 36 : 24,
          forceStatus: 'burn',
          statusDur: isEvo ? 4.5 : 3.5,
          statusExtra: { dps: burnDps }
        });
        // 아마겟돈 폴: 착탄 적에게 타 원소가 있었으면 reactCd 우회해 연쇄 기폭 1회 강제 발동
        if (isEvo && !e.dead && (hadShock || hadPoison || hadSlow)) {
          if (e.reactCd && hadBurnBefore) {
            if (hadShock) e.reactCd.react_overload = 0;
            if (hadPoison) e.reactCd.react_combustion = 0;
            if (hadSlow) e.reactCd.react_melt = 0;
          }
          if (hadShock) triggerElementalReaction(state, e, 'react_overload', 0);
          if (!e.dead && hadPoison) triggerElementalReaction(state, e, 'react_combustion', 0);
          if (!e.dead && hadSlow) triggerElementalReaction(state, e, 'react_melt', 0);
        }
      }
    });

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
    playLocalSfx(state, isSecondWave ? 'explosion' : 'shockwave');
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
    playLocalSfx(state, 'shatter');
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
    state._gridTick = (state._gridTick || 0) + 1;
    rebuildEnemyGrid(state);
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
    const bloodAuraMissing = evo.evo_blood_aura
      ? clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1)
      : 0;
    const bloodAuraCdr = evo.evo_blood_aura ? (1 / (1 + bloodAuraMissing * 0.25)) : 1.0;
    const beaconCdr = (p.tacticalBeaconTimer || 0) > 0 ? 0.80 : 1.0; // 전술 거점 포대 공속 +25%
    const grazeCdr = ((p.grazeBoostTimer || 0) > 0 && (state.stats.grazeCdrBonus || 0) > 0) ? Math.max(0.75, 1 - state.stats.grazeCdrBonus) : 1.0;
    const cdr = Math.max(0.22, state.stats.cdrMult * comboCdr * feverCdr * linkCdr * berserkCdr * burstCdr * bloodAuraCdr * beaconCdr * grazeCdr);
    const area = state.stats.areaMult;
    const meleeArea = state.stats.meleeAreaMult || 1;
    const aoeArea = 1; // v7.2 레거시 정리: aoeAreaMult 스탯은 정의된 적이 없어 상수 1로 고정
    // v6.992 근접 전용 범위 배율 (광역 범위는 50% 효율 합산 + 엄격한 상한 적용으로 원거리 역전 방지)
    const meleeScale = Math.min(1.35, 1 + Math.max(0, area - 1) * 0.5 + Math.max(0, meleeArea - 1));
    const bashScale = Math.min(1.25, 1 + Math.max(0, area - 1) * 0.4 + Math.max(0, meleeArea - 1));
    const pSpeed = state.stats.projSpeedMult || 1;
    const pSize = 1; // v7.2 레거시 정리: projSizeMult 상수 1 고정
    const sumCd = state.stats.summonCdMult || 1;
    const sumAdd = state.stats.summonCountAdd || 0;
    const sumDur = state.stats.summonDurMult || 1;
    const voltCdr = Math.max(0.75, 1 - (state.stats.voltCdrAdd || 0));
    const multiLv = u.multishot || 0;
    const pierceLv = (u.pierce || 0) + (state.stats.projPierceAdd || 0);

    // 1) 펄스 캐논 / 오메가 미니건
    const pulseLv = u.pulse || 0;
    if (pulseLv > 0) {
      t.pulse = (t.pulse || 0) - dt;
      if (t.pulse <= 0) {
        const isMinigun = !!evo.evo_minigun;
        const target = findNearestEnemy(state, p.x, p.y, isMinigun ? 640 : 560);
        if (target) {
          t.pulse = (isMinigun
            ? Math.max(0.08, 0.16 * cdr)
            : Math.max(0.10, (0.45 / (1 + (pulseLv - 1) * 0.12)) * cdr)) * getOcCdrMult(state, 'pulse');
          firePulseShot(state, p.x, p.y, target, false);
          playLocalSfx(state, 'shoot');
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

    // 2) 체인 라이트닝 / 테슬라 템페스트(A) / 오버차지 아크(B)
    const chainLv = u.chain || 0;
    if (chainLv > 0) {
      t.chain = (t.chain || 0) - dt;
      if (t.chain <= 0) {
        const isEvoA = !!evo.evo_tempest;
        const isEvoB = !!evo.evo_overcharge_arc;
        if (isEvoB) {
          // v7.0 오버차지 아크(B): 연쇄 4회 · 고체력·소수 적 왕복 튕김(+35%/타) + 막타 폭발 · 처치 시 잔여 전이
          const first = findPriorityTarget(state, p.x, p.y, 500);
          if (first) {
            t.chain = 0.88 * cdr * voltCdr;
            const pts = [{ x: p.x, y: p.y }];
            let curr = first;
            let lastHit = null;
            for (let j = 0; j < 4 && curr; j++) {
              pts.push({ x: curr.x, y: curr.y });
              const hitDmg = Math.round(74 * Math.pow(1.35, j));
              const isFinal = j === 3;
              damageEnemy(state, curr, hitDmg, {
                source: 'evo_overcharge_arc',
                color: '#38bdf8',
                forceStatus: 'shock',
                statusExtra: { dmg: 24 * state.stats.dmgMult }
              });
              if (isFinal) {
                const finR = 92 * area * aoeArea;
                addEffect(state, { type: 'explosion', x: curr.x, y: curr.y, r: 10, maxR: finR, color: '#67e8f9', life: 0.24, maxLife: 0.24 });
                forEachEnemyNear(state, curr.x, curr.y, finR, (other) => {
                  if (other !== curr && distSq(curr.x, curr.y, other.x, other.y) <= (finR + other.r) * (finR + other.r)) {
                    damageEnemy(state, other, Math.round(hitDmg * 0.65), { source: 'evo_overcharge_arc', color: '#67e8f9' });
                  }
                });
              }
              const prev = curr;
              // 살아있는 다른 고체력/인접 적이 있으면 왕복 튕김, 사망 시 다음 고체력 적으로 오버스필 전이
              if (prev.dead) {
                curr = findPriorityTarget(state, prev.x, prev.y, 340, prev);
                lastHit = null;
              } else {
                const alt = findPriorityTarget(state, prev.x, prev.y, 260, prev);
                if (alt && alt !== lastHit) {
                  lastHit = prev;
                  curr = alt;
                } else if (lastHit && !lastHit.dead && distSq(prev.x, prev.y, lastHit.x, lastHit.y) <= 280 * 280) {
                  const tmp = lastHit;
                  lastHit = prev;
                  curr = tmp;
                } else {
                  lastHit = null;
                  curr = prev;
                }
              }
            }
            addEffect(state, { type: 'lightning', points: pts, color: '#67e8f9', width: 3.4, life: 0.22, maxLife: 0.22 });
            if (isLocalContext(state)) window.SoundEngine.play('thunder');
          }
        } else {
          const first = findNearestEnemy(state, p.x, p.y, isEvoA ? 500 : 390);
          if (first) {
            t.chain = (isEvoA ? 0.78 : Math.max(0.68, 1.38 - chainLv * 0.14)) * cdr * voltCdr * getOcCdrMult(state, 'chain');
            const jumps = (isEvoA ? 10 : (2 + chainLv)) + getOcCountAdd(state, 'chain') * 2;
            const baseDmg = isEvoA ? 72 : (28 + chainLv * 12);
            const visited = new Set();
            const pts = [{ x: p.x, y: p.y }];
            let curr = first;
            const ocArea = getOcAreaMult(state, 'chain');
            const nextPreview = findNearestEnemy(state, first.x, first.y, (isEvoA ? 265 : 205) * ocArea, first);
            const singleBonus = nextPreview ? 1.0 : 1.35; // 1:1 단일 대상(초반·보스전) 집중 방전 보정

            for (let j = 0; j < jumps && curr; j++) {
              visited.add(curr);
              pts.push({ x: curr.x, y: curr.y });
              const wasShocked = !!(curr.status && curr.status.shock && curr.status.shock.time > 0);
              const applyShock = isEvoA || Math.random() < 0.40;
              damageEnemy(state, curr, j === 0 ? Math.round(baseDmg * singleBonus) : baseDmg, {
                source: isEvoA ? 'evo_tempest' : 'chain',
                color: isEvoA ? '#fde047' : '#38bdf8',
                forceStatus: applyShock ? 'shock' : null,
                statusExtra: applyShock ? { dmg: (isEvoA ? 26 : 14) * state.stats.dmgMult } : null
              });
              // v7.0 테슬라 템페스트 리워크: 감전 상태 적 타격 시 소형 방전 폭발
              if (isEvoA && wasShocked) {
                const discR = 72 * area * aoeArea;
                addEffect(state, { type: 'explosion', x: curr.x, y: curr.y, r: 8, maxR: discR, color: '#fde047', life: 0.20, maxLife: 0.20 });
                forEachEnemyNear(state, curr.x, curr.y, discR, (other) => {
                  if (other !== curr && distSq(curr.x, curr.y, other.x, other.y) <= discR * discR) {
                    damageEnemy(state, other, Math.round(baseDmg * 0.60), { source: 'evo_tempest', color: '#fde047' });
                  }
                });
              }
              curr = findNearestEnemy(state, curr.x, curr.y, (isEvoA ? 265 : 205) * ocArea, visited);
            }

            addEffect(state, {
              type: 'lightning', points: pts,
              color: isEvoA ? '#fde047' : '#38bdf8',
              width: isEvoA ? 3.5 : 2.3, life: 0.22, maxLife: 0.22
            });
            if (isLocalContext(state)) window.SoundEngine.play('thunder');
          }
        }
      }
    }

    // 3) 호밍 미사일 / 클러스터 미사일(A) / 스웜 락온 포드(B)
    const homingLv = u.homing || 0;
    if (homingLv > 0) {
      t.homing = (t.homing || 0) - dt;
      if (t.homing <= 0) {
        const isEvoA = !!evo.evo_cluster;
        const isEvoB = !!evo.evo_lockon_swarm;
        if (isEvoB) {
          // v7.0 스웜 락온 포드(B): 고체력 적 집중 락온 12연사 · 연속 명중당 +10% · 처치 시 잔탄 전이
          const priTarget = findPriorityTarget(state, p.x, p.y, 700);
          if (priTarget) {
            t.homing = 1.45 * cdr;
            if (!state.pendingRevolvers) state.pendingRevolvers = [];
            for (let si = 0; si < 12; si++) {
              if (state.pendingRevolvers.length >= 60) break;
              state.pendingRevolvers.push({
                delay: si * 0.055,
                isLockonSwarm: true,
                targetRef: priTarget,
                dmg: 48
              });
            }
          }
        } else {
          const target = findNearestEnemy(state, p.x, p.y, 640);
          if (target) {
            t.homing = (isEvoA ? 1.15 : Math.max(0.88, 2.15 - homingLv * 0.22)) * cdr * getOcCdrMult(state, 'homing');
            const count = (isEvoA ? 3 : (1 + Math.floor(homingLv / 2))) + Math.floor(multiLv / 2) + getOcCountAdd(state, 'homing');
            const ocArea = getOcAreaMult(state, 'homing');
            for (let i = 0; i < count; i++) {
              const a = Math.atan2(target.y - p.y, target.x - p.x) + (i - (count - 1) / 2) * 0.32;
              state.bullets.push({
                kind: isEvoA ? 'cluster' : 'homing',
                source: isEvoA ? 'evo_cluster' : 'homing',
                x: p.x, y: p.y,
                vx: Math.cos(a) * (isEvoA ? 345 : 295) * pSpeed,
                vy: Math.sin(a) * (isEvoA ? 345 : 295) * pSpeed,
                speed: (isEvoA ? 375 : 325) * pSpeed,
                r: (isEvoA ? 7 : 5) * pSize,
                dmg: isEvoA ? 78 : (27 + homingLv * 12),
                blastR: (isEvoA ? 80 : 52) * area * aoeArea * ocArea,
                life: 3.0, color: isEvoA ? '#ffd166' : '#ff6b8b', hitSet: new Set()
              });
            }
            playLocalSfx(state, 'shoot');
          }
        }
      }
    }

    // 4) 🫀 혈폭 심장 / 선혈 대재앙(A) / 혈류 공명 오라(B)
    const bnLv = u.blood_nova || 0;
    if (bnLv > 0) {
      if (evo.evo_blood_aura) {
        // v7.0 혈류 공명 오라(B): HP 소모 삭제 · 상시 핏빛 오라(지속 출혈+흡혈) · 잃은 체력 비례 공·이속 최대 +25%
        t.blood_nova = (t.blood_nova || 0) - dt;
        if (t.blood_nova <= 0) {
          t.blood_nova = Math.max(0.18, 0.32 * cdr);
          const auraR = 132 * meleeScale;
          const missingNorm = clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
          const auraDmg = Math.round(36 * (1 + missingNorm * 0.45));
          addEffect(state, { type: 'ring', x: p.x, y: p.y, r: 24, maxR: auraR, color: '#ff2a85', life: 0.24, maxLife: 0.24 });
          let hitAny = false;
          forEachEnemyNear(state, p.x, p.y, auraR, (e) => {
            if (distSq(p.x, p.y, e.x, e.y) <= (auraR + e.r) * (auraR + e.r)) {
              hitAny = true;
              damageEnemy(state, e, auraDmg, {
                source: 'evo_blood_aura', color: '#fb7185', knockback: 6,
                forceStatus: 'poison', statusDur: 3.5, statusExtra: { dps: 14 * state.stats.dmgMult }
              });
            }
          });
          if (hitAny && (p._bloodAuraHealCd || 0) <= 0 && p.hp < p.maxHp) {
            p._bloodAuraHealCd = 0.65;
            p.hp = Math.min(p.maxHp, p.hp + 1.8);
            addFloatText(state, p.x, p.y - 20, '+2', '#fb7185', 11);
          }
        }
      } else {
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
    }

    // 5) 프로스트 웨이브(전방 150° 부채꼴) / 절대영도(A) / 퍼머프로스트 필드(B)
    const frostLv = u.frost || 0;
    if (frostLv > 0) {
      t.frost = (t.frost || 0) - dt;
      if (t.frost <= 0) {
        const isEvoA = !!evo.evo_absolute_zero;
        const isEvoB = !!evo.evo_permafrost_field;
        t.frost = (isEvoA ? 1.95 : (isEvoB ? 2.50 : Math.max(1.70, 3.65 - frostLv * 0.36))) * cdr * getOcCdrMult(state, 'frost');
        const dmg = isEvoA ? 68 : (isEvoB ? 42 : (18 + frostLv * 9));
        if (isEvoA) {
          const r = 310 * area * aoeArea * getOcAreaMult(state, 'frost');
          triggerAbsoluteZeroWave(state, r, dmg);
          if (!state.pendingFrosts) state.pendingFrosts = [];
          state.pendingFrosts.push({ delay: 0.24, r, dmg });
        } else if (isEvoB) {
          // v7.0 퍼머프로스트 필드(B): 전방 빙판 지대 7초 설치(감속 40%·냉기 중첩) · 냉기 적 처치 시 파쇄 폭발
          const target = findNearestEnemy(state, p.x, p.y, 420);
          const dirA = target ? Math.atan2(target.y - p.y, target.x - p.x) : Math.atan2(p.facingY || 0, p.facingX || 1);
          const fx = clamp(p.x + Math.cos(dirA) * 145, 48, CONFIG.WORLD_SIZE - 48);
          const fy = clamp(p.y + Math.sin(dirA) * 145, 48, CONFIG.WORLD_SIZE - 48);
          if (state.zones.length < 44) {
            state.zones.push({
              source: 'evo_permafrost_field',
              ownerId: p.id,
              type: 'permafrost',
              isPermafrost: true,
              x: fx, y: fy,
              r: 142 * area * aoeArea,
              dmg: 32,
              tickTimer: 0.1,
              life: 7.0,
              maxLife: 7.0
            });
          }
          playLocalSfx(state, 'shatter');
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

    // 6) 레이저 빔 / 로터리 레이저 어레이(A) / 프리즘 포커스(B)
    const laserLv = u.laser || 0;
    if (laserLv > 0) {
      if (evo.evo_rotary_laser) {
        // v7.0 로터리 레이저 어레이(A): 4갈래 레이저가 플레이어 중심으로 상시 회전 절단
        t.rotaryAngle = (t.rotaryAngle || 0) + dt * (1.15 / Math.max(0.55, cdr)); // v7.2: 회전 속도 1.55 -> 1.15 rad/s (단일 보스 체류 시간 증가)
        let rotaryCount = 0;
        for (let bi = 0; bi < state.beams.length; bi++) {
          const bm = state.beams[bi];
          if (bm.isRotary && (bm.ownerId ?? 0) === p.id) {
            bm.life = 0.25;
            bm.maxLife = 0.25;
            bm.angle = t.rotaryAngle + bm.rotaryIdx * (Math.PI * 0.5);
            bm.len = 365 * Math.sqrt(area * aoeArea);
            bm.width = 20 * area * aoeArea; // v7.2: 16 -> 20
            rotaryCount++;
          }
        }
        if (rotaryCount < 4) {
          for (let ri = rotaryCount; ri < 4; ri++) {
            const ang = t.rotaryAngle + ri * (Math.PI * 0.5);
            const len = 365 * Math.sqrt(area * aoeArea);
            state.beams.push({
              source: 'evo_rotary_laser',
              ownerId: p.id,
              isEvo: true,
              isRotary: true,
              rotaryIdx: ri,
              angle: ang,
              x1: p.x, y1: p.y,
              x2: p.x + Math.cos(ang) * len,
              y2: p.y + Math.sin(ang) * len,
              len,
              width: 20 * area * aoeArea,
              dmg: 48, // v7.2: 32 -> 48 (회전 절단 1:1 성능 보정)
              bonusCrit: 0.20,
              tickTimer: 0,
              life: 0.25,
              maxLife: 0.25,
              color: '#38bdf8'
            });
          }
        }
      } else if (evo.evo_prism_focus) {
        // v7.0 프리즘 포커스(B): 보스·최대 체력 적 단일 락온 -> 지속 시 피해 최대 2.5배 가속, 처치 시 배율 절반 유지 전이
        let focusBeam = null;
        for (let bi = 0; bi < state.beams.length; bi++) {
          const bm = state.beams[bi];
          if (bm.isPrismFocus && (bm.ownerId ?? 0) === p.id) {
            focusBeam = bm;
            break;
          }
        }
        if (!focusBeam) {
          const tgt = findPriorityTarget(state, p.x, p.y, 640);
          if (tgt) {
            const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
            const len = 640 * Math.sqrt(aoeArea);
            state.beams.push({
              source: 'evo_prism_focus',
              ownerId: p.id,
              isEvo: true,
              isPrismFocus: true,
              targetRef: tgt,
              focusMult: 1.0,
              angle: ang,
              x1: p.x, y1: p.y,
              x2: p.x + Math.cos(ang) * len,
              y2: p.y + Math.sin(ang) * len,
              len,
              width: 16 * area * aoeArea,
              dmg: 36,
              bonusCrit: 0.25,
              tickTimer: 0,
              life: 0.35,
              maxLife: 0.35,
              color: '#f472b6'
            });
          }
        } else if (focusBeam.targetRef && !focusBeam.targetRef.dead) {
          focusBeam.life = 0.35;
          focusBeam.maxLife = 0.35;
          focusBeam.width = 16 * area * aoeArea;
          focusBeam.len = 640 * Math.sqrt(aoeArea);
        }
      } else {
        t.laser = (t.laser || 0) - dt;
        if (t.laser <= 0) {
          const target = findNearestEnemy(state, p.x, p.y, 580);
          if (target) {
            t.laser = Math.max(1.75, 3.5 - laserLv * 0.32) * cdr * getOcCdrMult(state, 'laser');
            const baseA = Math.atan2(target.y - p.y, target.x - p.x);
            state.beams.push({
              source: 'laser',
              angle: baseA,
              angleOffset: 0,
              len: (465 + laserLv * 35) * Math.sqrt(aoeArea),
              width: (10 + laserLv * 2.5) * area * aoeArea,
              dmg: 12 + laserLv * 5,
              bonusCrit: 0,
              tickTimer: 0,
              life: 0.65 + laserLv * 0.08,
              maxLife: 0.65 + laserLv * 0.08,
              color: '#f43f5e', isEvo: false
            });
            playLocalSfx(state, 'laser');
          }
        }
      }
    }

    // 7) 🔫 팬텀 리볼버 / 데스 마크 매그넘(A) / 킬 체인 리볼버(B)
    const revLv = u.mark_revolver || 0;
    if (revLv > 0) {
      t.mark_revolver = (t.mark_revolver || 0) - dt;
      if (t.mark_revolver <= 0) {
        const isEvoA = !!evo.evo_death_magnum;
        const isEvoB = !!evo.evo_killchain_revolver;
        const scanR2 = 660 * 660;
        let nearEnemy = null;
        let nearD2 = scanR2;
        for (let ei = 0; ei < state.enemies.length; ei++) {
          const e = state.enemies[ei];
          if (e.dead || (e.invulnTimer || 0) > 0) continue;
          const d2 = distSq(p.x, p.y, e.x, e.y);
          if (d2 <= nearD2) {
            nearD2 = d2;
            nearEnemy = e;
          }
        }
        if (nearEnemy) {
          if (isEvoB) {
            // v7.0 킬 체인 리볼버(B): 4방향 동시 사격 · 표식 처치 시 전이 + 쿨 50% 반환 (하한 35%)
            t._killchainRefunded = false;
            // v7.2 밸런스: 4방향 분산으로 1:1 보스전 성능이 Lv.4 대비 -73%였던 문제 → 타겟 조준 집중탄 2발(128) + 측면 3발(62) 구성, 쿨 1.15 -> 1.05
            t.mark_revolver = t._revolverBaseCd = 1.05 * cdr;
            const baseA = Math.atan2(nearEnemy.y - p.y, nearEnemy.x - p.x);
            const spd = 840 * pSpeed;
            const ocArea = getOcAreaMult(state, 'mark_revolver');
            const ocPierce = getOcPierceAdd(state, 'mark_revolver');
            for (let k = 0; k < 5; k++) {
              if (state.bullets.length >= 280) break;
              const focused = k < 2;
              const a = focused ? baseA + (k === 0 ? -0.035 : 0.035) : baseA + (k - 1) * (Math.PI * 0.5);
              state.bullets.push({
                kind: 'revolver',
                source: 'evo_killchain_revolver',
                isEvo: true,
                isKillchain: true,
                x: p.x, y: p.y,
                vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
                r: 5.8 * pSize * ocArea,
                dmg: focused ? 128 : 62,
                bonusCrit: 0.40,
                pierce: 2 + pierceLv + ocPierce,
                life: 1.05,
                color: '#f472b6',
                hitSet: new Set()
              });
            }
            playLocalSfx(state, 'shoot');
          } else {
            t.mark_revolver = (isEvoA ? 1.25 : Math.max(1.15, 2.05 - revLv * 0.16)) * cdr * getOcCdrMult(state, 'mark_revolver');
            const shotCnt = (isEvoA ? 6 : (revLv >= 4 ? 4 : 3)) + getOcCountAdd(state, 'mark_revolver');
            if (!state.pendingRevolvers) state.pendingRevolvers = [];
            for (let si = 0; si < shotCnt; si++) {
              if (state.pendingRevolvers.length >= 60) break;
              state.pendingRevolvers.push({
                delay: si * 0.065,
                isEvo: isEvoA,
                isFinisher: isEvoA && (si === shotCnt - 1),
                dmg: isEvoA ? 66 : (26 + revLv * 11),
                revLv
              });
            }
          }
        }
      }
    }

    // 8) 💿 리코셰 디스크 / 팬텀 리코셰(A) / 오버로드 디스크(B)
    const discLv = u.ricochet_disc || 0;
    if (discLv > 0) {
      t.ricochet_disc = (t.ricochet_disc || 0) - dt;
      if (t.ricochet_disc <= 0) {
        const isEvoA = !!evo.evo_cyber_ricochet;
        const isEvoB = !!evo.evo_overload_disc;
        const target = findNearestEnemy(state, p.x, p.y, (isEvoA || isEvoB) ? 640 : 560);
        if (target) {
          if (isEvoB) {
            // v7.0 오버로드 디스크(B): 거대 원반 1개 · 도탄마다 크기 +10%·피해 +15% · 10회째 대폭발
            t.ricochet_disc = 0.95 * cdr; // v7.2: 1.10 -> 0.95
            const baseA = Math.atan2(target.y - p.y, target.x - p.x);
            const spd = 560 * pSpeed;
            if (state.bullets.length < 260) {
              state.bullets.push({
                kind: 'ricochet',
                source: 'evo_overload_disc',
                isEvo: true,
                isOverloadDisc: true,
                x: p.x, y: p.y,
                vx: Math.cos(baseA) * spd, vy: Math.sin(baseA) * spd,
                speed: spd,
                r: 12.5 * pSize,
                dmg: 118, // v7.2: 88 -> 118 (Lv.4 도탄 2발 대비 1:1 성능 보정)
                bouncesLeft: 10,
                bounceAmp: 0.15,
                sizeAmp: 0.10,
                pierce: 0,
                life: 3.4,
                color: '#facc15',
                hitSet: new Set()
              });
            }
            playLocalSfx(state, 'shoot');
          } else {
            t.ricochet_disc = (isEvoA ? 0.78 : Math.max(0.70, 1.38 - discLv * 0.12)) * cdr * getOcCdrMult(state, 'ricochet_disc');
            const count = (isEvoA ? 3 : (discLv >= 4 ? 2 : 1)) + Math.floor(multiLv / 2) + getOcCountAdd(state, 'ricochet_disc');
            const baseA = Math.atan2(target.y - p.y, target.x - p.x);
            const spd = (isEvoA ? 640 : 540) * pSpeed;
            const ocArea = getOcAreaMult(state, 'ricochet_disc');
            const ocPierce = getOcPierceAdd(state, 'ricochet_disc');
            const bounces = (isEvoA ? 7 : (2 + discLv)) + pierceLv + ocPierce;
            for (let i = 0; i < count; i++) {
              if (state.bullets.length >= 260) break;
              const a = baseA + (i - (count - 1) / 2) * 0.22;
              state.bullets.push({
                kind: 'ricochet',
                source: isEvoA ? 'evo_cyber_ricochet' : 'ricochet_disc',
                isEvo: isEvoA,
                x: p.x, y: p.y,
                vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
                speed: spd,
                r: (isEvoA ? 8.0 : 6.5) * pSize * ocArea,
                dmg: isEvoA ? 68 : (28 + discLv * 11),
                bouncesLeft: bounces,
                bounceAmp: isEvoA ? 0.12 : 0.08,
                pierce: 0,
                life: isEvoA ? 2.4 : 1.9,
                color: isEvoA ? '#00f0ff' : '#38bdf8',
                hitSet: new Set()
              });
            }
            playLocalSfx(state, 'shoot');
          }
        }
      }
    }

    // 8-b) ☄️ 메테오 스트라이크 / ☄️ 아마겟돈 폴(A) / 🌠 스타폴 샤워(B)
    const mtLv = u.meteor_strike || 0;
    if (mtLv > 0) {
      t.meteor_strike = (t.meteor_strike || 0) - dt;
      if (t.meteor_strike <= 0) {
        const isEvoA = !!evo.evo_armageddon;
        const isEvoB = !!evo.evo_starfall_rain;
        const visible = state.enemies.filter(e => !e.dead && distSq(p.x, p.y, e.x, e.y) < ((isEvoA || isEvoB) ? 620 * 620 : 540 * 540));
        if (visible.length > 0) {
          if (isEvoB) {
            // v7.0 스타폴 샤워(B): 쿨타임 단축 · 3초간 소형 화염 유성 13발 융단 폭격 + 피버 충전
            t.meteor_strike = 1.65 * cdr;
            const drops = 13;
            const blastR = 72 * area * aoeArea;
            const dmg = 58;
            if (!state.pendingMeteors) state.pendingMeteors = [];
            for (let i = 0; i < drops; i++) {
              if (state.pendingMeteors.length >= 36) break;
              const pick = visible[Math.floor(Math.random() * visible.length)];
              const tx = clamp(pick.x + (Math.random() - 0.5) * 160, 32, CONFIG.WORLD_SIZE - 32);
              const ty = clamp(pick.y + (Math.random() - 0.5) * 160, 32, CONFIG.WORLD_SIZE - 32);
              const delay = 0.24 + i * 0.21;
              state.pendingMeteors.push({ delay, x: tx, y: ty, r: blastR, dmg, isEvo: false, isStarfall: true, visualStarted: i === 0 });
              if (i === 0) {
                addEffect(state, {
                  type: 'meteor_drop', x: tx, y: ty, r: blastR,
                  color: '#fb923c', isEvo: false, life: 0.24, maxLife: 0.24
                });
              }
            }
          } else {
            t.meteor_strike = (isEvoA ? 2.05 : Math.max(1.55, 3.10 - mtLv * 0.30)) * cdr * getOcCdrMult(state, 'meteor_strike'); // v7.2: 아마겟돈 쿨 1.85 -> 2.05
            const drops = (isEvoA ? 4 : (1 + Math.floor(mtLv / 2))) + getOcCountAdd(state, 'meteor_strike');
            const blastR = (isEvoA ? 132 : (76 + mtLv * 12)) * area * aoeArea * getOcAreaMult(state, 'meteor_strike');
            const dmg = isEvoA ? 120 : (44 + mtLv * 20); // v7.2: 아마겟돈 피해 148 -> 120
            if (!state.pendingMeteors) state.pendingMeteors = [];
            for (let i = 0; i < drops; i++) {
              if (state.pendingMeteors.length >= 36) break;
              const pick = visible[Math.floor(Math.random() * visible.length)];
              const tx = clamp(pick.x + (Math.random() - 0.5) * 32, 32, CONFIG.WORLD_SIZE - 32);
              const ty = clamp(pick.y + (Math.random() - 0.5) * 32, 32, CONFIG.WORLD_SIZE - 32);
              const delay = 0.28 + i * 0.10;
              state.pendingMeteors.push({ delay, x: tx, y: ty, r: blastR, dmg, isEvo: isEvoA, visualStarted: i === 0 });
              if (i === 0) {
                addEffect(state, {
                  type: 'meteor_drop', x: tx, y: ty, r: blastR,
                  color: isEvoA ? '#fde047' : '#fb923c', isEvo: isEvoA, life: 0.28, maxLife: 0.28
                });
              }
            }
          }
        }
      }
    }

    // 9) 낙뢰 / 폭풍 심판(A) / 스톰 클라우드(B) (감전 부여)
    const thLv = u.thunder || 0;
    if (thLv > 0) {
      t.thunder = (t.thunder || 0) - dt;
      if (t.thunder <= 0) {
        const isEvoA = !!evo.evo_storm_judgment;
        const isEvoB = !!evo.evo_storm_cloud;
        const visible = state.enemies.filter(e => !e.dead && distSq(p.x, p.y, e.x, e.y) < ((isEvoA || isEvoB) ? 580 * 580 : 530 * 530));
        if (visible.length > 0) {
          if (isEvoB) {
            // v7.0 스톰 클라우드(B): 적 밀집 지점 6초 추적 뇌운 구역 · 초당 낙뢰 2회 + 지면 감전 장판
            t.thunder = 2.60 * cdr * voltCdr;
            let denseTarget = visible[0];
            let bestDense = -1;
            const cap = Math.min(visible.length, 14);
            for (let ci = 0; ci < cap; ci++) {
              const c = visible[ci];
              let cnt = 0;
              for (let cj = 0; cj < visible.length; cj++) {
                if (distSq(c.x, c.y, visible[cj].x, visible[cj].y) <= 130 * 130) cnt++;
              }
              if (cnt > bestDense) { bestDense = cnt; denseTarget = c; }
            }
            if (state.zones.length < 44) {
              state.zones.push({
                source: 'evo_storm_cloud',
                ownerId: p.id,
                type: 'storm_cloud',
                isStormCloud: true,
                x: denseTarget.x, y: denseTarget.y,
                r: 122 * area * aoeArea,
                dmg: 28,
                boltDmg: 78,
                boltTimer: 0.05,
                tickTimer: 0.25,
                life: 6.0,
                maxLife: 6.0
              });
            }
            playLocalSfx(state, 'thunder');
          } else {
            const isEvo = isEvoA;
          t.thunder = (isEvo ? 1.05 : Math.max(0.88, 2.35 - thLv * 0.28)) * cdr * voltCdr * getOcCdrMult(state, 'thunder');
          const strikes = (isEvo ? 5 : (1 + Math.floor((thLv + 1) / 2))) + getOcCountAdd(state, 'thunder');
          const blastR = (isEvo ? 95 : (56 + thLv * 10)) * area * aoeArea * getOcAreaMult(state, 'thunder');
          const dmg = isEvo ? 132 : (42 + thLv * 18);
          const dischargedSet = isEvo ? new Set() : null;
          for (let i = 0; i < strikes; i++) {
            const pick = visible[Math.floor(Math.random() * visible.length)];
            addEffect(state, { type: 'thunder', x: pick.x, y: pick.y, r: blastR, life: 0.28, maxLife: 0.28 });
            forEachEnemyNear(state, pick.x, pick.y, blastR, (e) => {
              if (distSq(pick.x, pick.y, e.x, e.y) <= blastR * blastR) {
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
                  const topArc = [];
                  forEachEnemyNear(state, e.x, e.y, 210, (other) => {
                    if (other === e) return;
                    const d2 = distSq(e.x, e.y, other.x, other.y);
                    if (d2 > 210 * 210) return;
                    if (topArc.length < 3) {
                      topArc.push({ e: other, d2 });
                    } else {
                      let maxI = 0;
                      if (topArc[1].d2 > topArc[maxI].d2) maxI = 1;
                      if (topArc[2].d2 > topArc[maxI].d2) maxI = 2;
                      if (d2 < topArc[maxI].d2) { topArc[maxI].e = other; topArc[maxI].d2 = d2; }
                    }
                  });
                  for (let k = 0; k < topArc.length; k++) {
                    const arcTarget = topArc[k].e;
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
            });
          }
          playLocalSfx(state, 'thunder');
          }
        }
      }
    }

    // 10) 블랙홀 / 초거대 특이점(A) / 쌍성 퀘이사(B)
    const bhLv = u.blackhole || 0;
    if (bhLv > 0) {
      t.blackhole = (t.blackhole || 0) - dt;
      if (t.blackhole <= 0) {
        const isEvoA = !!evo.evo_singularity;
        const isEvoB = !!evo.evo_twin_quasar;
        const target = findNearestEnemy(state, p.x, p.y, 480);
        if (target) {
          if (isEvoB) {
            // v7.0 쌍성 퀘이사(B): 소형 블랙홀 2기 서로 공전하며 추적 이동 · 경로 적 흡인 + 탄환 흡수
            t.blackhole = 4.2 * cdr;
            for (let qi = 0; qi < 2; qi++) {
              state.blackholes.push({
                source: 'evo_twin_quasar',
                ownerId: p.id,
                isTwinQuasar: true,
                absorbsEBullets: true,
                centerX: target.x, centerY: target.y,
                x: target.x + (qi === 0 ? -42 : 42),
                y: target.y,
                orbitAngle: qi * Math.PI,
                r: 20 * area * aoeArea,
                pullR: 175 * area * aoeArea,
                dmg: 28,
                boomDmg: 105,
                tickTimer: 0,
                life: 4.5,
                maxLife: 4.5,
                isEvo: true
              });
            }
          } else {
            t.blackhole = (isEvoA ? 4.3 : Math.max(3.5, 6.1 - bhLv * 0.45)) * cdr * getOcCdrMult(state, 'blackhole');
            state.blackholes.push({
              source: isEvoA ? 'evo_singularity' : 'blackhole',
              x: target.x, y: target.y,
              r: (isEvoA ? 30 : 18 + bhLv * 2) * area * aoeArea,
              pullR: (isEvoA ? 265 : 148 + bhLv * 20) * area * aoeArea,
              dmg: isEvoA ? 32 : (11 + bhLv * 4),
              boomDmg: isEvoA ? 192 : (48 + bhLv * 20),
              tickTimer: 0,
              life: isEvoA ? 4.0 : 2.6 + bhLv * 0.25,
              maxLife: isEvoA ? 4.0 : 2.6 + bhLv * 0.25,
              isEvo: isEvoA
            });
          }
        }
      }
    }

    // 11) 독성 장판 / 지옥불 역병지대(A) / 블라이트 클라우드(B)
    const hazLv = u.hazard || 0;
    if (hazLv > 0) {
      t.hazard = (t.hazard || 0) - dt;
      if (t.hazard <= 0) {
        const isEvoA = !!evo.evo_hellfire;
        const isEvoB = !!evo.evo_blight_cloud;
        const target = findNearestEnemy(state, p.x, p.y, 470);
        if (target && state.zones.length < 44) {
          t.hazard = ((isEvoA || isEvoB) ? 2.1 : Math.max(1.75, 3.5 - hazLv * 0.3)) * cdr * getOcCdrMult(state, 'hazard');
          if (isEvoB) {
            state.zones.push({
              source: 'evo_blight_cloud',
              ownerId: p.id,
              isBlightCloud: true,
              x: target.x, y: target.y,
              r: 108 * area * aoeArea,
              dmg: 28,
              burnDps: 18 * state.stats.dmgMult,
              tickTimer: 0,
              life: 6.0,
              maxLife: 6.0,
              type: 'blight_cloud'
            });
          } else {
            state.zones.push({
              source: isEvoA ? 'evo_hellfire' : 'hazard',
              ownerId: p.id,
              x: target.x, y: target.y,
              r: (isEvoA ? 118 : 60 + hazLv * 10) * area,
              dmg: isEvoA ? 30 : (11 + hazLv * 5),
              tickTimer: 0,
              life: isEvoA ? 5.6 : 4.2 + hazLv * 0.35,
              maxLife: isEvoA ? 5.6 : 4.2 + hazLv * 0.35,
              type: isEvoA ? 'hellfire' : 'hazard'
            });
          }
        }
      }
    }

    // 12) 터렛 설치 / 오토 레일포대(A) / 전술 거점 포대(B)
    const turLv = u.turret || 0;
    if (turLv > 0) {
      t.turret = (t.turret || 0) - dt;
      if (t.turret <= 0) {
        const isEvoA = !!evo.evo_railgun_turret;
        const isEvoB = !!evo.evo_tactical_beacon;
        t.turret = (isEvoB ? 4.2 : (isEvoA ? 3.8 : Math.max(4.4, 8.8 - turLv * 0.8))) * cdr * sumCd;
        const maxTurrets = isEvoB ? (2 + Math.min(1, sumAdd)) : ((isEvoA ? 4 : (1 + Math.floor(turLv / 2))) + sumAdd); // v7.2: 전술 거점(B) 소환 과부하 추가 +1 상한
        let ownedTurrets = 0;
        let oldestOwnedIdx = -1;
        for (let ti = 0; ti < state.turrets.length; ti++) {
          if ((state.turrets[ti].ownerId ?? 0) === p.id) {
            if (oldestOwnedIdx === -1) oldestOwnedIdx = ti;
            ownedTurrets++;
          }
        }
        if (ownedTurrets >= maxTurrets && oldestOwnedIdx !== -1) state.turrets.splice(oldestOwnedIdx, 1);
        const life = ((isEvoA || isEvoB) ? 18 : (11 + turLv * 1.5)) * sumDur;
        state.turrets.push({
          ownerId: p.id,
          x: p.x, y: p.y,
          life, maxLife: life,
          fireCd: 0.2,
          pulseCd: 0.5,
          fireRate: (isEvoA ? 0.55 : (isEvoB ? 0.42 : Math.max(0.18, 0.42 - turLv * 0.045))),
          dmg: isEvoA ? 56 : (isEvoB ? 44 : (17 + turLv * 7)),
          range: isEvoA ? 520 : (isEvoB ? 380 : 350),
          buffRadius: isEvoB ? 185 * area : 0,
          isEvo: isEvoA,
          isTacticalBeacon: isEvoB
        });
      }
    }

    // 13) 네온 카타나 / 월광 진공참(A) / 잔월 일섬(B)
    const katLv = u.katana || 0;
    if (katLv > 0) {
      t.katana = (t.katana || 0) - dt;
      if (t.katana <= 0) {
        const isEvoA = !!evo.evo_moonblade;
        const isEvoB = !!evo.evo_iaido_flash;
        if (isEvoB) {
          // v7.0 잔월 일섬(B): 고체력·표식 적 관통 십자 3연참 · 표식 확정 치명 · 처치 쿨 35% 반환(회당 1회·하한 35%) + 잔여 전이
          const priTarget = findPriorityTarget(state, p.x, p.y, 460);
          if (priTarget) {
            const baseCd = 0.92 * cdr;
            t.katana = baseCd;
            t._katanaBaseCd = baseCd;
            t._iaidoRefunded = false;
            if (!state.pendingRevolvers) state.pendingRevolvers = [];
            for (let si = 0; si < 3; si++) {
              if (state.pendingRevolvers.length >= 60) break;
              state.pendingRevolvers.push({
                delay: si * 0.08,
                isIaidoSlash: true,
                targetRef: priTarget,
                dmg: 118
              });
            }
          }
        } else {
          t.katana = (isEvoA ? 0.52 : Math.max(0.50, 1.05 - katLv * 0.11)) * cdr * getOcCdrMult(state, 'katana');
          const katScale = Math.min(getOcAreaMult(state, 'katana') > 1 ? 1.48 : 1.35, meleeScale * getOcAreaMult(state, 'katana'));
          const range = (isEvoA ? 138 : (86 + katLv * 8)) * katScale;
          const baseDmg = isEvoA ? 88 : (35 + katLv * 14);
          const slashDmg = isEvoA ? baseDmg : Math.round(baseDmg * 1.22);
          const nearTarget = findNearestEnemy(state, p.x, p.y, range * 1.5);
          const faceA = nearTarget
            ? Math.atan2(nearTarget.y - p.y, nearTarget.x - p.x)
            : Math.atan2(p.facingY || 0, p.facingX || 1);
          const halfArc = isEvoA ? Math.PI : 1.05; // 약 120도 근접 베기
          const markBonus = isEvoA ? 0.48 : (0.30 + katLv * 0.04);

          addEffect(state, {
            type: 'slash', x: p.x, y: p.y, angle: faceA, r: range, arc: halfArc,
            isEvo: isEvoA, color: isEvoA ? '#e879f9' : '#00f0ff', life: 0.22, maxLife: 0.22
          });
          if (isEvoA) {
            addEffect(state, {
              type: 'slash', x: p.x, y: p.y, angle: faceA + Math.PI * 0.5, r: range * 0.72, arc: Math.PI,
              isEvo: true, color: '#67e8f9', life: 0.20, maxLife: 0.20
            });
          }
          playLocalSfx(state, 'shoot');

          for (const e of state.enemies) {
            if (e.dead) continue;
            const d2 = distSq(p.x, p.y, e.x, e.y);
            if (d2 > (range + e.r) * (range + e.r)) continue;
            if (!isEvoA) {
              let diff = Math.atan2(e.y - p.y, e.x - p.x) - faceA;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              if (Math.abs(diff) > halfArc) continue;
            }
            damageEnemy(state, e, slashDmg, {
              source: isEvoA ? 'evo_moonblade' : 'katana',
              color: isEvoA ? '#f0abfc' : '#67e8f9',
              knockback: isEvoA ? 16 : 12,
              forceStatus: 'mark',
              statusDur: 5.0,
              statusExtra: { bonus: markBonus }
            });
          }

          // 짧은 관통 검기 파동 발사 (기본 1방향 / 월광 진공참 4방향)
          const waveAngles = isEvoA
            ? [faceA, faceA + Math.PI * 0.5, faceA + Math.PI, faceA + Math.PI * 1.5]
            : [faceA];
          const waveSpd = isEvoA ? 480 : 430;
          for (const wa of waveAngles) {
            if (state.bullets.length >= 260) break;
            state.bullets.push({
              kind: 'katana_wave',
              source: isEvoA ? 'evo_moonblade' : 'katana',
              isEvo: isEvoA,
              x: p.x + Math.cos(wa) * 14,
              y: p.y + Math.sin(wa) * 14,
              vx: Math.cos(wa) * waveSpd,
              vy: Math.sin(wa) * waveSpd,
              r: (isEvoA ? 13 : 10) * meleeScale,
              dmg: Math.round(baseDmg * (isEvoA ? 0.80 : 0.75)),
              markBonus,
              pierce: 999,
              life: isEvoA ? 0.34 : 0.28,
              color: isEvoA ? '#e879f9' : '#00f0ff',
              hitSet: new Set()
            });
          }
        }
      }
    }

    // 14) 썬더 해머 / 묠니르 스매시(A) / 썬더 앤빌(B)
    const hamLv = u.hammer || 0;
    if (hamLv > 0) {
      t.hammer = (t.hammer || 0) - dt;
      if (t.hammer <= 0) {
        const isEvoA = !!evo.evo_mjolnir;
        const isEvoB = !!evo.evo_thunder_anvil;
        t.hammer = ((isEvoA || isEvoB) ? 1.35 : Math.max(1.20, 2.20 - hamLv * 0.20)) * cdr * getOcCdrMult(state, 'hammer');
        const hamScale = Math.min(getOcAreaMult(state, 'hammer') > 1 ? 1.48 : 1.35, meleeScale * getOcAreaMult(state, 'hammer'));
        if (isEvoB) {
          // v7.0 썬더 앤빌(B): 원형 대충격파 후 3초 감속 전격 지대 잔류 · 기절 적 감전 피해 2배
          const blastR = 185 * hamScale;
          const dmg = 112;
          playLocalSfx(state, 'shockwave');
          addEffect(state, { type: 'shockwave', x: p.x, y: p.y, r: 18, maxR: blastR, color: '#38bdf8', life: 0.36, maxLife: 0.36 });
          addEffect(state, { type: 'ring', x: p.x, y: p.y, r: 22, maxR: blastR, color: '#fde047', life: 0.32, maxLife: 0.32 });
          forEachEnemyNear(state, p.x, p.y, blastR, (e) => {
            if (distSq(p.x, p.y, e.x, e.y) <= (blastR + e.r) * (blastR + e.r)) {
              const wasStun = !!(e.status && e.status.stun > 0);
              damageEnemy(state, e, wasStun ? dmg * 1.5 : dmg, {
                source: 'evo_thunder_anvil', color: '#fde047', knockback: 28,
                forceStatus: 'shock', statusExtra: { dmg: 26 * state.stats.dmgMult }
              });
              if (!e.dead) applyStatus(state, e, 'stun', 1.1);
            }
          });
          if (state.zones.length < 36) {
            state.zones.push({
              source: 'evo_thunder_anvil',
              type: 'thunder_anvil',
              x: p.x, y: p.y,
              r: 165 * hamScale,
              dmg: 32,
              tickTimer: 0.2,
              life: 3.0, maxLife: 3.0
            });
          }
        } else {
          const len = (isEvoA ? 225 : (135 + hamLv * 15)) * hamScale;
          const width = (isEvoA ? 66 : (44 + hamLv * 4)) * hamScale;
          const dmg = isEvoA ? 118 : (52 + hamLv * 21);
          const target = findNearestEnemy(state, p.x, p.y, len * 1.25);
          const baseA = target ? Math.atan2(target.y - p.y, target.x - p.x) : Math.atan2(p.facingY || 0, p.facingX || 1);

          triggerHammerQuake(state, baseA, len, width, dmg, isEvoA, isEvoA);
          if (isEvoA) {
            if (!state.pendingSlams) state.pendingSlams = [];
            state.pendingSlams.push({ delay: 0.12, angle: baseA - 0.38, len, width, dmg: dmg * 0.95, isEvo: true, strikeLightning: true });
            state.pendingSlams.push({ delay: 0.12, angle: baseA + 0.38, len, width, dmg: dmg * 0.95, isEvo: true, strikeLightning: true });
          }
        }
      }
    }

    // 15) 플라즈마 화염방사기 / 인페르노 브레스(A) / 플래시 오버(B)
    const flLv = u.flamer || 0;
    if (flLv > 0) {
      t.flamer = (t.flamer || 0) - dt;
      if (t.flamer <= 0) {
        const isEvoA = !!evo.evo_inferno;
        const isEvoB = !!evo.evo_flash_over;
        t.flamer = Math.max((isEvoA || isEvoB) ? 0.075 : 0.095, ((isEvoA || isEvoB) ? 0.12 : 0.16) * cdr * getOcCdrMult(state, 'flamer'));
        const flScale = Math.min(getOcAreaMult(state, 'flamer') > 1 ? 1.48 : 1.35, meleeScale * getOcAreaMult(state, 'flamer'));
        const range = (isEvoB ? 235 : (isEvoA ? 175 : (105 + flLv * 10))) * flScale;
        const target = findNearestEnemy(state, p.x, p.y, range * 1.4);
        const baseA = target ? Math.atan2(target.y - p.y, target.x - p.x) : Math.atan2(p.facingY || 0, p.facingX || 1);
        const halfCone = isEvoB ? 0.28 : (isEvoA ? 0.48 : 0.42);
        const dmg = isEvoB ? 38 : (isEvoA ? 34 : (13 + flLv * 5.5));
        const burnDps = ((isEvoA || isEvoB) ? 45 : (14 + flLv * 6)) * state.stats.dmgMult * (isEvoA ? 2.0 : 1.0);
        const dirs = isEvoA ? [baseA, baseA + Math.PI] : [baseA];

        for (const dirA of dirs) {
          addEffect(state, {
            type: 'flame_cone', x: p.x, y: p.y, angle: dirA, r: range, arc: halfCone,
            isEvo: isEvoA, color: isEvoB ? '#fde047' : (isEvoA ? '#38bdf8' : '#fb923c'), life: 0.17, maxLife: 0.17
          });
          if (state.particles.length < 230) {
            const emberColor = isEvoA
              ? (Math.random() < 0.5 ? '#e0f2fe' : '#38bdf8')
              : (Math.random() < 0.5 ? '#fde047' : '#f97316');
            const ex = p.x + Math.cos(dirA) * (range * (0.28 + Math.random() * 0.45));
            const ey = p.y + Math.sin(dirA) * (range * (0.28 + Math.random() * 0.45));
            spawnDirectionalSparks(state, ex, ey, dirA, emberColor, 2);
          }
          forEachEnemyNear(state, p.x, p.y, range, (e) => {
            const d2 = distSq(p.x, p.y, e.x, e.y);
            if (d2 > (range + e.r) * (range + e.r)) return;
            let diff = Math.atan2(e.y - p.y, e.x - p.x) - dirA;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) <= halfCone) {
              const isBurning = !!(e.status && e.status.burn && e.status.burn.time > 0);
              const hitDmg = isBurning ? dmg * 1.35 : dmg;
              damageEnemy(state, e, hitDmg, {
                source: isEvoB ? 'evo_flash_over' : (isEvoA ? 'evo_inferno' : 'flamer'),
                color: isEvoA ? '#7dd3fc' : '#fb923c',
                knockback: (isEvoA || isEvoB) ? 3 : 2,
                forceStatus: 'burn',
                statusDur: (isEvoA || isEvoB) ? 4.5 : 3.5,
                statusExtra: { dps: burnDps }
              });
              // v7.0 플래시 오버(B): 화상 3중첩 이상 적 타격 시 스택 소모해 화염 대폭발 확산
              if (isEvoB && !e.dead) {
                e._burnStacks = (e._burnStacks || 0) + 1;
                if (e._burnStacks >= 3) {
                  e._burnStacks = 0;
                  const foR = 115 * area * aoeArea;
                  addEffect(state, { type: 'explosion', x: e.x, y: e.y, r: 12, maxR: foR, color: '#fb923c', life: 0.28, maxLife: 0.28 });
                  if (isLocalContext(state)) window.SoundEngine.play('explosion');
                  forEachEnemyNear(state, e.x, e.y, foR, (other) => {
                    if (distSq(e.x, e.y, other.x, other.y) <= (foR + other.r) * (foR + other.r)) {
                      damageEnemy(state, other, 92, {
                        source: 'evo_flash_over', color: '#fde047', knockback: 20,
                        forceStatus: 'burn', statusDur: 4.0, statusExtra: { dps: burnDps }
                      });
                    }
                  });
                }
              }
            }
          });
        }
      }
    }

    // 16) 키네틱 코일 / 볼트 러너(A) / EMP 캐패시터(B)
    const coilLv = u.coil || 0;
    if (coilLv > 0) {
      const isEvoA = !!evo.evo_voltrunner;
      const isEvoB = !!evo.evo_emp_capacitor;
      p.kineticDist = (p.kineticDist || 0) + 45 * dt;
      state.kineticDist = p.kineticDist;

      if (isEvoA) {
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

      // v7.2 밸런스: 이속 × 쿨감 무제한 중첩으로 방전이 프레임당 1회까지 폭주하던 문제 → 최소 방전 간격 0.24초 + 이월 거리 1회분 상한
      t.coilCd = (t.coilCd || 0) - dt;
      const threshold = Math.max(60, 130 - coilLv * 12) * cdr * voltCdr;
      if ((p.kineticDist || 0) >= threshold && t.coilCd <= 0) {
        p.kineticDist = Math.min(p.kineticDist - threshold, threshold);
        t.coilCd = 0.24;
        state.kineticDist = p.kineticDist;
        p.coilSpeedTimer = Math.max(p.coilSpeedTimer || 0, 1.5);

        if (isEvoB) {
          // v7.0 EMP 캐패시터(B): 충전 3단계 저장 -> 풀방전 시 초대형 EMP(탄환 소거 · 2초 기절 · 실드 회복)
          t.empStacks = (t.empStacks || 0) + 1;
          const isFullDischarge = t.empStacks >= 3;
          if (isFullDischarge) t.empStacks = 0;
          const ringR = (isFullDischarge ? 245 : 118) * meleeScale;
          const dmg = isFullDischarge ? 175 : 54;
          addEffect(state, { type: 'shockwave', x: p.x, y: p.y, r: 16, maxR: ringR, color: isFullDischarge ? '#67e8f9' : '#38bdf8', life: isFullDischarge ? 0.42 : 0.28, maxLife: isFullDischarge ? 0.42 : 0.28 });
          playLocalSfx(state, 'thunder');
          if (isFullDischarge) {
            state.eBullets = state.eBullets.filter(eb => distSq(p.x, p.y, eb.x, eb.y) > ringR * ringR);
            if (p.shieldUnlocked && !p.shieldReady) {
              p.shieldCd = Math.max(0, (p.shieldCd || 0) - 4.0);
              if (p.shieldCd <= 0) p.shieldReady = true;
            }
            addFloatText(state, p.x, p.y - 28, '🔋 EMP DISCHARGE!', '#67e8f9', 15, true);
          }
          forEachEnemyNear(state, p.x, p.y, ringR, (e) => {
            if (distSq(p.x, p.y, e.x, e.y) <= (ringR + e.r) * (ringR + e.r)) {
              damageEnemy(state, e, dmg, {
                source: 'evo_emp_capacitor', color: '#67e8f9',
                knockback: isFullDischarge ? 32 : 14,
                forceStatus: 'shock', statusExtra: { dmg: 26 * state.stats.dmgMult }
              });
              if (isFullDischarge && !e.dead) applyStatus(state, e, 'stun', 2.0);
            }
          });
        } else {
          const ringR = (isEvoA ? 165 : (102 + coilLv * 10)) * meleeScale;
          const dmg = isEvoA ? 96 : (42 + coilLv * 17);
          addEffect(state, { type: 'shockwave', x: p.x, y: p.y, r: 16, maxR: ringR, color: isEvoA ? '#fde047' : '#38bdf8', life: 0.34, maxLife: 0.34 });
          playLocalSfx(state, 'thunder');

          for (const e of state.enemies) {
            if (!e.dead && distSq(p.x, p.y, e.x, e.y) <= ringR * ringR) {
              damageEnemy(state, e, dmg, {
                source: isEvoA ? 'evo_voltrunner' : 'coil',
                color: isEvoA ? '#fde047' : '#38bdf8',
                knockback: isEvoA ? 20 : 14,
                forceStatus: 'shock', statusExtra: { dmg: (isEvoA ? 28 : 18) * state.stats.dmgMult }
              });
            }
          }

          if (isEvoA) {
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
    }

    // 17) 🩸 선혈 가시 / 선혈 지배 영역(A 리워크) / 피의 추적 가시(B)
    const bsLv = u.blood_spike || 0;
    if (bsLv > 0) {
      t.blood_spike = (t.blood_spike || 0) - dt;
      if (t.blood_spike <= 0) {
        const isEvoA = !!evo.evo_hemorrhage_domain;
        const isEvoB = !!evo.evo_crimson_stalker;
        const cands = state.enemies.filter(e => !e.dead && (e.invulnTimer || 0) <= 0 && distSq(p.x, p.y, e.x, e.y) <= 520 * 520);
        if (cands.length > 0) {
          const missingNorm = clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
          const poisonDps = ((isEvoA || isEvoB) ? 18 : (8 + bsLv * 3)) * state.stats.dmgMult;
          if (isEvoB) {
            // v7.0 피의 추적 가시(B): 중독/고체력 표적을 3초간 추적하며 거대 혈가시 5연속 분출 (처치 시 다음 적 오버스필)
            t.blood_spike = 2.6 * cdr;
            let bestTarget = null;
            let bestScore = -1;
            for (let ci = 0; ci < cands.length; ci++) {
              const c = cands[ci];
              const isPois = !!(c.status && c.status.poison && c.status.poison.time > 0);
              const sc = (c.isBoss ? 1e9 : (c.isElite ? 5e7 : 0)) + (isPois ? 2e7 : 0) + (c.hp || 0);
              if (sc > bestScore) { bestScore = sc; bestTarget = c; }
            }
            if (bestTarget) {
              if (!state.pendingRevolvers) state.pendingRevolvers = [];
              const stalkDmg = Math.round(110 * (1 + missingNorm * 0.65));
              for (let si = 0; si < 5; si++) {
                if (state.pendingRevolvers.length >= 60) break;
                state.pendingRevolvers.push({
                  delay: si * 0.58,
                  isCrimsonStalker: true,
                  targetRef: bestTarget,
                  dmg: stalkDmg,
                  poisonDps
                });
              }
            }
          } else if (isEvoA) {
            // v7.0 선혈 지배 영역(A 리워크): 적 밀집 구역 광역 선혈 장판 전개 -> 3초간 가시 3연속 분출 · 맹독 2중첩
            t.blood_spike = 2.0 * cdr;
            let bestPos = cands[0];
            let bestDense = -1;
            const checkCap = Math.min(cands.length, 14);
            for (let ci = 0; ci < checkCap; ci++) {
              const c = cands[ci];
              let cnt = 0;
              for (let cj = 0; cj < cands.length; cj++) {
                if (distSq(c.x, c.y, cands[cj].x, cands[cj].y) <= 130 * 130) cnt++;
              }
              if (cnt > bestDense) { bestDense = cnt; bestPos = c; }
            }
            const domR = 132 * area * aoeArea;
            const spikeDmg = Math.round(96 * (1 + missingNorm * 0.65));
            if (state.zones.length < 36) {
              state.zones.push({
                source: 'evo_hemorrhage_domain',
                type: 'blood_pool',
                isHemorrhageDomain: true,
                x: clamp(bestPos.x, 36, CONFIG.WORLD_SIZE - 36),
                y: clamp(bestPos.y, 36, CONFIG.WORLD_SIZE - 36),
                r: domR,
                dmg: 24,
                spikeDmg,
                burnDps: poisonDps,
                tickTimer: 0.25,
                eruptTimer: 0.02,
                eruptsLeft: 3,
                life: 3.05, maxLife: 3.05
              });
            }
            playLocalSfx(state, 'slash');
          } else {
            t.blood_spike = Math.max(1.30, 2.45 - bsLv * 0.20) * cdr * getOcCdrMult(state, 'blood_spike');
            const count = (1 + Math.floor(bsLv / 2)) + getOcCountAdd(state, 'blood_spike');
            const ocArea = getOcAreaMult(state, 'blood_spike');
            const spikeR = (48 + bsLv * 5) * area * aoeArea * ocArea;
            const dmg = Math.round((36 + bsLv * 14) * (1 + missingNorm * 0.45));
            playLocalSfx(state, 'slash');
            for (let si = 0; si < count; si++) {
              const pick = cands[Math.floor(Math.random() * cands.length)];
              const sx = clamp(pick.x + (Math.random() - 0.5) * 26, 24, CONFIG.WORLD_SIZE - 24);
              const sy = clamp(pick.y + (Math.random() - 0.5) * 26, 24, CONFIG.WORLD_SIZE - 24);
              addEffect(state, {
                type: 'blood_spike', x: sx, y: sy, r: spikeR,
                isEvo: false, color: '#e11d48', life: 0.36, maxLife: 0.36
              });
              spawnParticles(state, sx, sy, '#fb7185', 4, 140);
              for (const e of state.enemies) {
                if (!e.dead && distSq(sx, sy, e.x, e.y) <= (spikeR + e.r) * (spikeR + e.r)) {
                  damageEnemy(state, e, dmg, {
                    source: 'blood_spike', color: '#fb7185', knockback: 14,
                    forceStatus: 'poison', statusDur: 4.5, statusExtra: { dps: poisonDps }
                  });
                }
              }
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
        const isFortress = !!evo.evo_fortress;
        const isTether = !!evo.evo_arc_tether;
        const isEvo = isFortress || isTether;
        t.pylon = (isEvo ? 2.4 : Math.max(2.6, 5.2 - pyLv * 0.45)) * cdr * voltCdr * sumCd;
        const maxPylons = (isEvo ? 4 : (2 + Math.floor((pyLv + 1) / 2))) + sumAdd;
        if (state.pylons.length >= maxPylons) state.pylons.shift();
        const life = (isEvo ? 24 : (12 + pyLv * 2)) * sumDur;
        const effPyLv = isEvo ? Math.max(5, pyLv) : pyLv;
        state.pylons.push({
          x: clamp(p.x + (Math.random() - 0.5) * 24, 30, CONFIG.WORLD_SIZE - 30),
          y: clamp(p.y + (Math.random() - 0.5) * 24, 30, CONFIG.WORLD_SIZE - 30),
          r: isEvo ? 14 : 12,
          linkR: (isEvo ? 540 : (370 + pyLv * 28)) * area * aoeArea,
          dmg: isFortress ? Math.round((18 + effPyLv * 8) * 2.2) : (18 + effPyLv * 8),
          life, maxLife: life,
          isEvo
        });
      }
    }

    // 19) 크림슨 랜스 / 블러드 리퍼(A) / 스칼렛 드레인(B)
    const lnLv = u.lance || 0;
    if (lnLv > 0) {
      t.lance = (t.lance || 0) - dt;
      if (t.lance <= 0) {
        const isEvoA = !!evo.evo_blood_reaper;
        const isEvoB = !!evo.evo_scarlet_drain;
        const target = findNearestEnemy(state, p.x, p.y, 640);
        if (target) {
          t.lance = ((isEvoA || isEvoB) ? 0.92 : Math.max(0.95, 1.95 - lnLv * 0.18)) * cdr * getOcCdrMult(state, 'lance');
          // 스칼렛 드레인(B)은 HP 소모 삭제
          if (!isEvoB) {
            const minSafeHp = Math.max(1, Math.floor((p.maxHp || CONFIG.PLAYER_BASE_HP) * 0.20));
            if (p.hp > minSafeHp) {
              const hpCost = p.hp * (isEvoA ? 0.04 : 0.025);
              p.hp = Math.max(minSafeHp, p.hp - hpCost);
            }
          }
          const missingRatio = clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
          const lanceDmg = isEvoA
            ? Math.round(86 * (1 + missingRatio * 0.65))
            : (isEvoB ? 72 : (48 + lnLv * 22));
          const count = (isEvoA ? (5 + Math.floor(multiLv / 2)) : (isEvoB ? (3 + Math.floor(multiLv / 2)) : (1 + Math.floor(multiLv / 2)))) + getOcCountAdd(state, 'lance');
          const baseA = Math.atan2(target.y - p.y, target.x - p.x);
          const spread = isEvoA ? 0.16 : 0.13;
          const speed = ((isEvoA || isEvoB) ? 660 : 590) * (1 + pierceLv * 0.10) * pSpeed;
          const lnOcArea = getOcAreaMult(state, 'lance');
          const lnOcPierce = getOcPierceAdd(state, 'lance');
          for (let i = 0; i < count; i++) {
            if (state.bullets.length >= 280) break;
            const a = baseA + (i - (count - 1) / 2) * spread;
            state.bullets.push({
              kind: 'lance',
              source: isEvoA ? 'evo_blood_reaper' : (isEvoB ? 'evo_scarlet_drain' : 'lance'),
              ownerId: p.id,
              isEvo: isEvoA || isEvoB,
              isScarletDrain: isEvoB,
              x: p.x, y: p.y,
              vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
              r: (isEvoA ? 8.5 : (isEvoB ? 7.5 : 6.0)) * lnOcArea,
              dmg: lanceDmg,
              pierce: (isEvoA ? 12 : (isEvoB ? 9 : 6)) + pierceLv + lnOcPierce,
              life: 1.45,
              color: isEvoB ? '#fb7185' : (isEvoA ? '#ff2a85' : '#e11d48'),
              hitSet: new Set()
            });
          }
          playLocalSfx(state, 'shoot');
        }
      }
    }

    // 20) 아이시클 랜스 / 글레이셔 배라지(A) / 프로스트 임페일(B)
    const icLv = u.icicle || 0;
    if (icLv > 0) {
      t.icicle = (t.icicle || 0) - dt;
      if (t.icicle <= 0) {
        const isEvoA = !!evo.evo_glacier_lance;
        const isEvoB = !!evo.evo_frost_impale;
        const target = findNearestEnemy(state, p.x, p.y, (isEvoA || isEvoB) ? 660 : 600);
        if (target) {
          t.icicle = (isEvoA ? 0.48 : (isEvoB ? 0.52 : Math.max(0.73, 1.05 - (icLv - 1) * 0.08))) * cdr * getOcCdrMult(state, 'icicle'); // v7.2: 글레이셔 배라지 쿨 0.38 -> 0.48
          const count = isEvoA ? (3 + Math.floor(multiLv / 2)) : (isEvoB ? (2 + Math.floor(multiLv / 2)) : (1 + Math.floor(multiLv / 2)));
          const baseA = Math.atan2(target.y - p.y, target.x - p.x);
          const spread = (isEvoA || isEvoB) ? 0.15 : 0.12;
          const speed = (isEvoA ? 660 : (isEvoB ? 710 : 590)) * (1 + pierceLv * 0.10) * pSpeed;
          for (let i = 0; i < count; i++) {
            const a = baseA + (i - (count - 1) / 2) * spread;
            state.bullets.push({
              kind: 'icicle',
              source: isEvoB ? 'evo_frost_impale' : (isEvoA ? 'evo_glacier_lance' : 'icicle'),
              isEvo: isEvoA || isEvoB,
              isFrostImpale: isEvoB,
              x: p.x, y: p.y,
              vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
              r: (isEvoB ? 7.8 : (isEvoA ? 7.2 : 5.4)) * pSize,
              dmg: isEvoB ? 72 : (isEvoA ? 56 : (26 + icLv * 12)), // v7.2: 글레이셔 배라지 피해 64 -> 56
              pierce: (isEvoB ? 4 : (isEvoA ? 5 : (2 + Math.floor(icLv / 2)))) + pierceLv,
              life: (isEvoA || isEvoB) ? 1.35 : 1.25,
              color: isEvoB ? '#7dd3fc' : (isEvoA ? '#a5f3fc' : '#38bdf8'),
              hitSet: new Set()
            });
          }
          playLocalSfx(state, 'shoot');
        }
      }
    }

    // 21) 네온 트레일 / 피닉스 웨이크(A) / 이그니션 트레일(B)
    const trLv = u.trail || 0;
    if (trLv > 0) {
      const isEvoA = !!evo.evo_phoenix_wake;
      const isEvoB = !!evo.evo_ignition_trail;
      const stepDist = 36;
      const maxTrails = isEvoA ? 20 : (isEvoB ? 18 : 14);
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
        const spdBonus = 1 + spdRatio * (isEvoB ? 0.90 : 0.25);
        const life = isEvoA ? 4.5 : (isEvoB ? 0.80 : (2.4 + trLv * 0.35));
        state.zones.push({
          source: isEvoA ? 'evo_phoenix_wake' : (isEvoB ? 'evo_ignition_trail' : 'trail'),
          ownerId: p.id,
          isTrail: true,
          isIgnitionTrail: isEvoB,
          detonateDmg: isEvoB ? Math.round(78 * spdBonus) : 0,
          x: p.x, y: p.y,
          r: (isEvoA ? 58 : (isEvoB ? 54 : (28 + trLv * 5))) * area,
          dmg: (isEvoA ? 42 : (isEvoB ? 28 : (12 + trLv * 6))) * spdBonus,
          burnDps: (isEvoA ? ((10 + 5 * 5) * 2) : (10 + trLv * 5)) * state.stats.dmgMult,
          tickTimer: 0,
          life, maxLife: life,
          type: isEvoA ? 'phoenix_wake' : (isEvoB ? 'ignition_trail' : 'fire_trail')
        });
        if (state.particles.length < 235) {
          spawnParticles(state, p.x, p.y, isEvoA ? '#7dd3fc' : '#fb923c', (isEvoA || isEvoB) ? 3 : 2, 70);
        }
      }
    }

    // 22) 🛡️ 이지스 배시 / 타이탄 방벽(A) / 리액티브 포트리스(B)
    const bashLv = u.aegis_bash || 0;
    if (bashLv > 0) {
      t.aegis_bash = (t.aegis_bash || 0) - dt;
      if (t.aegis_bash <= 0) {
        const isEvoA = !!evo.evo_titan_aegis;
        const isEvoB = !!evo.evo_reactive_fortress;
        t.aegis_bash = (isEvoA ? 1.10 : (isEvoB ? 1.20 : Math.max(0.95, 1.75 - bashLv * 0.16))) * cdr * getOcCdrMult(state, 'aegis_bash');
        const bashEff = Math.min(getOcAreaMult(state, 'aegis_bash') > 1 ? 1.42 : 1.25, bashScale * getOcAreaMult(state, 'aegis_bash'));
        const bashR = (isEvoB ? 175 : (isEvoA ? 96 : (62 + bashLv * 5))) * bashEff;
        const nearTarget = findNearestEnemy(state, p.x, p.y, bashR * 1.55);
        const faceA = nearTarget
          ? Math.atan2(nearTarget.y - p.y, nearTarget.x - p.x)
          : Math.atan2(p.facingY || 0, p.facingX || 1);
        const arc = isEvoA ? Math.PI : (isEvoB ? 0.72 : 0.88);

        const hpScaleDmg = p.maxHp * (isEvoA ? 0.50 : (isEvoB ? 0.42 : (0.16 + bashLv * 0.04)));
        let storedBonus = 0;
        if (isEvoB && (p.reactiveCharge || 0) > 0) {
          storedBonus = p.reactiveCharge;
          p.reactiveCharge = 0;
        }
        const dmg = (isEvoB ? 92 : (isEvoA ? 98 : (32 + bashLv * 13))) + hpScaleDmg + storedBonus;

        playLocalSfx(state, 'shockwave');
        if (isEvoA) {
          addEffect(state, { type: 'shockwave', x: p.x, y: p.y, r: 16, maxR: bashR, color: '#ffd166', life: 0.34, maxLife: 0.34 });
        } else {
          addEffect(state, { type: 'slash', x: p.x, y: p.y, r: bashR, angle: faceA, arc, color: isEvoB ? '#fde047' : '#38bdf8', isEvo: isEvoB, life: 0.26, maxLife: 0.26 });
        }

        // 리액티브 포트리스(B): 범위 내 적 투사체를 플레이어 반사탄으로 전환 반사
        if (isEvoB && state.eBullets && state.eBullets.length > 0) {
          const bashR2 = bashR * bashR;
          for (let bi = state.eBullets.length - 1; bi >= 0; bi--) {
            const eb = state.eBullets[bi];
            if (distSq(p.x, p.y, eb.x, eb.y) > bashR2) continue;
            let diff = Math.atan2(eb.y - p.y, eb.x - p.x) - faceA;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) > arc + 0.22) continue;
            state.eBullets.splice(bi, 1);
            if (state.bullets.length < 280) {
              const sp = Math.hypot(eb.vx || 0, eb.vy || 0) || 240;
              const ra = Math.atan2(-(eb.vy || 0), -(eb.vx || 1));
              const refSpd = Math.max(460, sp * 1.65);
              state.bullets.push({
                kind: 'reflected',
                source: 'evo_reactive_fortress',
                ownerId: p.id,
                isEvo: true,
                x: eb.x, y: eb.y,
                vx: Math.cos(ra) * refSpd,
                vy: Math.sin(ra) * refSpd,
                r: 6.5 * pSize,
                dmg: 54 + Math.round(storedBonus * 0.25),
                pierce: 2,
                life: 1.4,
                color: '#fde047',
                hitSet: new Set()
              });
            }
          }
        }

        let hitCount = 0;
        forEachEnemyNear(state, p.x, p.y, bashR, (e) => {
          const d2 = distSq(p.x, p.y, e.x, e.y);
          if (d2 > (bashR + e.r) * (bashR + e.r)) return;
          if (!isEvoA) {
            let diff = Math.atan2(e.y - p.y, e.x - p.x) - faceA;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) > arc + 0.12) return;
          }
          hitCount++;
          damageEnemy(state, e, dmg, {
            source: isEvoB ? 'evo_reactive_fortress' : (isEvoA ? 'evo_titan_aegis' : 'aegis_bash'),
            color: (isEvoA || isEvoB) ? '#ffd166' : '#38bdf8',
            knockback: (isEvoA || isEvoB) ? 44 : 34
          });
          if (!e.dead && !e.isBoss) {
            applyStatus(state, e, 'stun', (isEvoA || isEvoB) ? 0.90 : 0.60);
          }
        });

        // 3기 이상 강타 시 1.4초 임시 방벽 (+10% 피해감소 & 에너지 실드 쿨 -0.5초)
        if (hitCount >= 3) {
          p.bashGuardTimer = Math.max(p.bashGuardTimer || 0, 1.4);
          if (p.shieldUnlocked && !p.shieldReady && p.shieldCd > 0) {
            p.shieldCd = Math.max(0, p.shieldCd - 0.5);
          }
        }
        // 타이탄 방벽 진화: 적중 시 체력 +2 회복 (내부 쿨 2.8s)
        if (isEvoA && hitCount > 0 && (p._titanHealCd || 0) <= 0 && p.hp < p.maxHp) {
          p._titanHealCd = 2.8;
          p.hp = Math.min(p.maxHp, p.hp + 2);
          addFloatText(state, p.x, p.y - 20, '+2', '#ffd166', 12);
        }
      }
    }

    // 23) 🪃 아크 부메랑 / 오메가 차크람(A) / 마그넷 차크람(B)
    const boomLv = u.arc_boomerang || 0;
    if (boomLv > 0) {
      t.arc_boomerang = (t.arc_boomerang || 0) - dt;
      if (t.arc_boomerang <= 0) {
        const isEvoA = !!evo.evo_omega_chakram;
        const isEvoB = !!evo.evo_magnet_disc;
        const target = findNearestEnemy(state, p.x, p.y, 560);
        if (target || isEvoA || isEvoB) {
          t.arc_boomerang = ((isEvoA || isEvoB) ? 1.35 : Math.max(1.25, 2.25 - boomLv * 0.20)) * cdr * getOcCdrMult(state, 'arc_boomerang'); // v7.2: 진화 쿨 1.50 -> 1.35
          const baseA = target ? Math.atan2(target.y - p.y, target.x - p.x) : Math.atan2(p.facingY || 0, p.facingX || 1);
          const count = isEvoA ? (3 + Math.floor(multiLv / 2)) : (isEvoB ? (3 + Math.floor(multiLv / 2)) : (1 + Math.floor((boomLv + multiLv) / 2))); // v7.2: 마그넷 차크람 2 -> 3개
          const speed = ((isEvoA || isEvoB) ? 560 : 490) * pSpeed;
          for (let i = 0; i < count; i++) {
            if (state.bullets.length >= 260) break;
            const a = (isEvoA || isEvoB)
              ? baseA + (Math.PI * 2 * i) / count
              : baseA + (i - (count - 1) / 2) * 0.28;
            state.bullets.push({
              kind: 'boomerang',
              source: isEvoB ? 'evo_magnet_disc' : (isEvoA ? 'evo_omega_chakram' : 'arc_boomerang'),
              isEvo: isEvoA,
              isMagnetDisc: isEvoB,
              x: p.x, y: p.y,
              vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
              baseSpeed: speed,
              dirX: Math.cos(a), dirY: Math.sin(a),
              phase: 'out',
              phaseTimer: (isEvoA || isEvoB) ? 0.56 : 0.56,
              hoverTick: 0,
              r: (isEvoB ? 15 : (isEvoA ? 16 : (10 + boomLv * 1.1))) * area * pSize,
              dmg: isEvoB ? 86 : (isEvoA ? 92 : (26 + boomLv * 12)), // v7.2: 진화 피해 58/54 -> 86/92 (Lv.4 74 미만 -> 상회)
              pierce: 999,
              life: (isEvoA || isEvoB) ? 3.8 : 2.8,
              color: isEvoB ? '#34d399' : (isEvoA ? '#ffd166' : '#38bdf8'),
              hitSet: new Set()
            });
          }
          playLocalSfx(state, 'shoot');
        }
      }
    }

    // 24) 🎯 레일 저격총 / 오메가 레일캐논(A) / 트리플 리피터(B)
    const railLv = u.rail_sniper || 0;
    if (railLv > 0) {
      t.rail_sniper = (t.rail_sniper || 0) - dt;
      if (t.rail_sniper <= 0) {
        const isEvoA = !!evo.evo_rail_cannon;
        const isEvoB = !!evo.evo_triple_repeater;
        const bestTarget = findPriorityTarget(state, p.x, p.y, 760);
        if (bestTarget) {
          t.rail_sniper = (isEvoA ? 2.05 : (isEvoB ? 1.55 : Math.max(1.65, 2.80 - railLv * 0.22))) * cdr * getOcCdrMult(state, 'rail_sniper');
          t._railRefunded = false;
          const ang = Math.atan2(bestTarget.y - p.y, bestTarget.x - p.x);
          if (isEvoA) {
            // 오메가 레일캐논(A): 100% 확정 치명타 전장 관통 레일 빔 + 충격 폭발
            const len = 980 * area;
            const x2 = p.x + Math.cos(ang) * len;
            const y2 = p.y + Math.sin(ang) * len;
            playLocalSfx(state, 'laser');
            shakeLocalCamera(state, 7);
            state.beams.push({
              source: 'evo_rail_cannon', isEvo: true,
              angle: ang, len,
              x1: p.x, y1: p.y, x2, y2,
              width: 22 * area, dmg: 110,
              bonusCrit: 1.0,
              tickTimer: 0, life: 0.26, maxLife: 0.26,
              color: '#fde047'
            });
            addEffect(state, { type: 'explosion', x: bestTarget.x, y: bestTarget.y, r: 12, maxR: 92 * area, color: '#fde047', life: 0.28, maxLife: 0.28 });
            for (const e of state.enemies) {
              if (!e.dead && distSq(bestTarget.x, bestTarget.y, e.x, e.y) <= (92 * area) * (92 * area)) {
                damageEnemy(state, e, 90, { source: 'evo_rail_cannon', color: '#fde047', bonusCrit: 1.0 });
              }
            }
          } else if (isEvoB) {
            // v7.0 트리플 리피터(B): 고체력 우선 고속 관통 레일탄 3점사 · 연속 명중 2발 +30%, 3발 +70% + 실드 관통
            if (!state.pendingRevolvers) state.pendingRevolvers = [];
            for (let bi = 0; bi < 3; bi++) {
              if (state.pendingRevolvers.length >= 60) break;
              state.pendingRevolvers.push({
                delay: bi * 0.085,
                isTripleRepeater: true,
                shotNum: bi + 1,
                dmg: 86,
                targetRef: bestTarget
              });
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
                dmg: 54 + railLv * 24,
                bonusCrit: 0.45,
                pierce: 4 + railLv + pierceLv,
                life: 0.95,
                color: '#fde047',
                hitSet: new Set()
              });
            }
            playLocalSfx(state, 'laser');
          }
        }
      }
    }

    // 25) ⛓️ 선혈 사슬 / 선혈 역병 사슬(A) / 블러드 바인더(B)
    const whipLv = u.blood_whip || 0;
    if (whipLv > 0) {
      t.blood_whip = (t.blood_whip || 0) - dt;
      if (t.blood_whip <= 0) {
        const isEvoA = !!evo.evo_crimson_chains;
        const isEvoB = !!evo.evo_blood_binder;
        if (isEvoB) {
          // v7.0 블러드 바인더(B): 자해 삭제 · 가장 가까운 적 주변 최대 6기 혈사슬 결박(감속 60%·기절 1초·피해 35% 공유)
          const anchor = findNearestEnemy(state, p.x, p.y, 400);
          if (anchor) {
            t.blood_whip = 1.35 * cdr; // v7.2: 1.65 -> 1.35 (Lv.4 대비 1:1 성능 보정)
            const cands = [];
            forEachEnemyNear(state, anchor.x, anchor.y, 230, (e) => {
              if (e !== anchor && (e.invulnTimer || 0) <= 0) {
                cands.push({ e, d2: distSq(anchor.x, anchor.y, e.x, e.y) });
              }
            });
            cands.sort((a, b) => a.d2 - b.d2);
            const boundList = [anchor];
            for (let bi = 0; bi < Math.min(5, cands.length); bi++) {
              boundList.push(cands[bi].e);
            }
            state._bindSeq = (state._bindSeq || 0) + 1;
            const grpId = state._bindSeq;
            const nowT = state.elapsed || 0;
            state._hasActiveBinds = true;
            const missingNorm = clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
            const dmg = Math.round(112 * (1 + missingNorm * 0.55)); // v7.2: 74 -> 112
            const poisonDps = 26 * state.stats.dmgMult; // v7.2: 18 -> 26
            addEffect(state, {
              type: 'whip_lash', x1: p.x, y1: p.y, x2: anchor.x, y2: anchor.y, r: 16,
              isEvo: true, color: '#ff2a85', life: 0.28, maxLife: 0.28
            });
            for (let bi = 0; bi < boundList.length; bi++) {
              const targetE = boundList[bi];
              targetE.bindGroupId = grpId;
              targetE.bindUntil = nowT + 3.5;
              targetE.bindMembers = boundList;
              if (bi > 0) {
                addEffect(state, {
                  type: 'lightning',
                  points: [{ x: anchor.x, y: anchor.y }, { x: targetE.x, y: targetE.y }],
                  color: '#fb7185', width: 2.6, life: 0.35, maxLife: 0.35
                });
              }
              damageEnemy(state, targetE, dmg, {
                source: 'evo_blood_binder',
                isSharedDamage: true,
                color: '#fda4af',
                forceStatus: 'poison', statusDur: 4.5, statusExtra: { dps: poisonDps }
              });
              if (!targetE.dead) {
                applyStatus(state, targetE, 'slow', 3.5, { slowMult: 0.40 });
                if (!targetE.isBoss) applyStatus(state, targetE, 'stun', 1.0);
              }
            }
            playLocalSfx(state, 'slash');
          }
        } else {
          t.blood_whip = (isEvoA ? 0.72 : Math.max(0.70, 1.38 - whipLv * 0.13)) * cdr * getOcCdrMult(state, 'blood_whip');
          const minSafeHp = Math.max(1, Math.floor((p.maxHp || CONFIG.PLAYER_BASE_HP) * 0.20));
          if (p.hp > minSafeHp) {
            const hpCost = p.hp * (isEvoA ? 0.03 : 0.02);
            p.hp = Math.max(minSafeHp, p.hp - hpCost);
          }
          const baseA = Math.abs(p.facingX || 0) >= Math.abs(p.facingY || 0)
            ? ((p.facingX || 1) >= 0 ? 0 : Math.PI)
            : ((p.facingY || 0) >= 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
          const dirs = isEvoA
            ? [baseA, baseA + Math.PI, baseA + Math.PI * 0.5, baseA - Math.PI * 0.5]
            : [baseA, baseA + Math.PI];
          const whipScale = Math.min(getOcAreaMult(state, 'blood_whip') > 1 ? 1.48 : 1.35, meleeScale * getOcAreaMult(state, 'blood_whip'));
          const len = (isEvoA ? 158 : (104 + whipLv * 9)) * whipScale;
          const halfW = (isEvoA ? 21 : 16) * whipScale;
          const missingNorm = clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
          const dmg = Math.round((isEvoA ? 78 : (30 + whipLv * 12)) * (1 + missingNorm * (isEvoA ? 0.60 : 0.50)));
          const poisonDps = (isEvoA ? 18 : (8 + whipLv * 3)) * state.stats.dmgMult;
          const src = isEvoA ? 'evo_crimson_chains' : 'blood_whip';

          let killedAny = false;
          for (let di = 0; di < dirs.length; di++) {
            const a = dirs[di];
            const x2 = clamp(p.x + Math.cos(a) * len, 12, CONFIG.WORLD_SIZE - 12);
            const y2 = clamp(p.y + Math.sin(a) * len, 12, CONFIG.WORLD_SIZE - 12);
            addEffect(state, {
              type: 'whip_lash', x1: p.x, y1: p.y, x2, y2, r: halfW,
              isEvo: isEvoA, color: isEvoA ? '#ff2a85' : '#e11d48', life: 0.22, maxLife: 0.22
            });
            for (const e of state.enemies) {
              if (e.dead) continue;
              if (pointToSegDistSq(e.x, e.y, p.x, p.y, x2, y2) <= (halfW + e.r) * (halfW + e.r)) {
                const died = damageEnemy(state, e, dmg, {
                  source: src, color: isEvoA ? '#fda4af' : '#fb7185',
                  knockback: isEvoA ? 20 : 14,
                  forceStatus: 'poison', statusDur: 4.5, statusExtra: { dps: poisonDps }
                });
                if (isEvoA && !e.dead) {
                  applyStatus(state, e, 'poison', 4.5, { dps: poisonDps });
                }
                if (died) killedAny = true;
              }
            }
          }
          if (isEvoA && killedAny && (p._whipHealCd || 0) <= 0) {
            p._whipHealCd = 0.55;
            p.hp = Math.min(p.maxHp, p.hp + 2);
            addFloatText(state, p.x, p.y - 20, '+2', '#fb7185', 11);
          }
          playLocalSfx(state, 'slash');
        }
      }
    }

    // 26) 🩸 혈광 낫 / 🌑 크림슨 이클립스(A) / 💀 소울 하베스터(B)
    const scytheLv = u.blood_scythe || 0;
    if (scytheLv > 0) {
      t.blood_scythe = (t.blood_scythe || 0) - dt;
      if (t.blood_scythe <= 0) {
        const isEvoA = !!evo.evo_crimson_eclipse;
        const isEvoB = !!evo.evo_soul_harvester;
        t.blood_scythe = (isEvoB ? 1.25 : (isEvoA ? 0.72 : Math.max(0.75, 1.50 - scytheLv * 0.14))) * cdr * getOcCdrMult(state, 'blood_scythe');
        const scyScale = Math.min(getOcAreaMult(state, 'blood_scythe') > 1 ? 1.48 : 1.35, meleeScale * getOcAreaMult(state, 'blood_scythe'));
        const missingNorm = clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
        const bloodScale = 1 + missingNorm * ((isEvoA || isEvoB) ? 0.75 : 0.45);
        const nearTarget = findNearestEnemy(state, p.x, p.y, 440);
        const faceA = nearTarget
          ? Math.atan2(nearTarget.y - p.y, nearTarget.x - p.x)
          : Math.atan2(p.facingY || 0, p.facingX || 1);
        if (isEvoB) {
          // v7.0 소울 하베스터(B): 거대 회전 낫 투척 부메랑 · 일반 20% / 엘리트 10% 이하 처형 · 보스 피해 +45%
          if (state.bullets.length < 260) {
            const speed = 560 * pSpeed;
            state.bullets.push({
              kind: 'soul_scythe',
              source: 'evo_soul_harvester',
              ownerId: p.id,
              isEvo: true,
              isSoulScythe: true,
              phase: 'out',
              phaseTimer: 0.58,
              baseSpeed: speed,
              dirX: Math.cos(faceA),
              dirY: Math.sin(faceA),
              x: p.x, y: p.y,
              vx: Math.cos(faceA) * speed,
              vy: Math.sin(faceA) * speed,
              r: 23 * scyScale,
              dmg: Math.round(98 * bloodScale),
              life: 3.2,
              color: '#ff2a85',
              hitSet: new Set()
            });
          }
          playLocalSfx(state, 'slash');
        } else {
          const range = (isEvoA ? 108 : (68 + scytheLv * 6)) * scyScale;
          const dmg = Math.round((isEvoA ? 92 : (38 + scytheLv * 14)) * bloodScale);
          const halfArc = isEvoA ? Math.PI : 1.48;
          const src = isEvoA ? 'evo_crimson_eclipse' : 'blood_scythe';

          addEffect(state, {
            type: 'slash', x: p.x, y: p.y, angle: faceA, r: range, arc: halfArc,
            isEvo: isEvoA, color: isEvoA ? '#ff2a85' : '#f43f5e', life: 0.24, maxLife: 0.24
          });
          if (isEvoA) {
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
                source: src, color: '#fb7185', knockback: isEvoA ? 20 : 14
              });
              if (died) killedAny = true;
            }
          }
          if (killedAny && (p._scytheHealCd || 0) <= 0) {
            p._scytheHealCd = 0.35;
            const heal = isEvoA ? 4.0 : 2.0;
            p.hp = Math.min(p.maxHp, p.hp + heal);
            addFloatText(state, p.x, p.y - 20, `+${Math.round(heal)}`, '#fb7185', 11);
          }
          // 진화 시 4방향 짧은 흡혈 검기 파동 발사
          if (isEvoA && state.bullets.length < 240) {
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
          playLocalSfx(state, 'slash');
        }
      }
    }

    // 27) 🏹 포톤 석궁 / ✨ 스타라이트 볼트(A) / ☀️ 솔라 자벨린(B)
    const bowLv = u.photon_crossbow || 0;
    if (bowLv > 0) {
      t.photon_crossbow = (t.photon_crossbow || 0) - dt;
      if (t.photon_crossbow <= 0) {
        const isEvoA = !!evo.evo_starlight_bow;
        const isEvoB = !!evo.evo_solar_javelin;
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
          if (isEvoB) {
            // v7.0 솔라 자벨린(B): 거대 단일 태양 자벨린 무한 관통 · 적 관통마다 크기·피해 +15% + 화상
            t.photon_crossbow = 1.25 * cdr * getOcCdrMult(state, 'photon_crossbow'); // v7.2: 1.45 -> 1.25
            const baseA = Math.atan2(bestTarget.y - p.y, bestTarget.x - p.x);
            const speed = 860 * pSpeed;
            state.bullets.push({
              kind: 'solar_javelin',
              source: 'evo_solar_javelin',
              isEvo: true,
              x: p.x, y: p.y,
              vx: Math.cos(baseA) * speed, vy: Math.sin(baseA) * speed,
              r: 14 * pSize,
              dmg: 215, // v7.2: 145 -> 215 (Lv.4 2연발 대비 1:1 성능 보정)
              bonusCrit: 0.45,
              pierce: 999,
              pierceCount: 0,
              life: 1.35,
              color: '#fbbf24',
              hitSet: new Set()
            });
            playLocalSfx(state, 'laser');
          } else {
            t.photon_crossbow = (isEvoA ? 0.62 : Math.max(0.58, 1.25 - bowLv * 0.12)) * cdr * getOcCdrMult(state, 'photon_crossbow');
            const count = (isEvoA ? 5 : 2) + Math.floor(multiLv / 2);
            const baseA = Math.atan2(bestTarget.y - p.y, bestTarget.x - p.x);
            const spread = isEvoA ? 0.11 : 0.10;
            const speed = (isEvoA ? 820 : 720) * (1 + pierceLv * 0.08) * pSpeed;
            for (let i = 0; i < count; i++) {
              const a = baseA + (i - (count - 1) / 2) * spread;
              state.bullets.push({
                kind: 'photon_arrow',
                source: isEvoA ? 'evo_starlight_bow' : 'photon_crossbow',
                isEvo: isEvoA,
                x: p.x, y: p.y,
                vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
                r: (isEvoA ? 6.0 : 4.6) * pSize,
                dmg: isEvoA ? 56 : (26 + bowLv * 11),
                bonusCrit: isEvoA ? 0.55 : 0.20,
                pierce: (isEvoA ? 5 : 2) + pierceLv,
                life: 1.05,
                color: isEvoA ? '#67e8f9' : '#34d399',
                hitSet: new Set()
              });
            }
            playLocalSfx(state, 'shoot');
          }
        }
      }
    }

    // 28) 🛰️ 이온 캐논 / ☄️ 오비탈 저지먼트(A) / 🛰️ 새틀라이트 배러지(B)
    const ionLv = u.ion_cannon || 0;
    if (ionLv > 0) {
      t.ion_cannon = (t.ion_cannon || 0) - dt;
      if (t.ion_cannon <= 0) {
        const isEvoA = !!evo.evo_orbital_judgment;
        const isEvoB = !!evo.evo_satellite_barrage;
        const maxR2 = 660 * 660;
        const targets = [];
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (e.dead || (e.invulnTimer || 0) > 0) continue;
          const d2 = distSq(p.x, p.y, e.x, e.y);
          if (d2 <= maxR2) {
            const markedBonus = (isEvoB && e.status && e.status.mark && e.status.mark.time > 0) ? 5e7 : 0;
            const pri = (e.isBoss ? 1e9 : (e.isElite ? 1e7 : 0)) + markedBonus + e.maxHp;
            targets.push({ e, pri });
          }
        }
        if (targets.length > 0) {
          targets.sort((a, b) => b.pri - a.pri);
          if (isEvoB) {
            // v7.0 새틀라이트 배러지(B): 표식·고체력 적 최대 8기 머리 위 동시 이온탄 낙하 · 실드 파괴 + 감전
            t.ion_cannon = 1.65 * cdr;
            // v7.2 밸런스: 대상이 적을 때(보스전) 낙하 수가 1발로 줄어 Lv.4 대비 -63%였던 문제 → 최소 4발 낙하(부족분은 우선순위 대상에 분산 집중)
            const strikes = Math.max(4, Math.min(8, targets.length));
            const blastR = 72 * area * aoeArea;
            const baseDmg = 104;
            for (let s = 0; s < strikes; s++) {
              const pick = targets[s % targets.length].e;
              const jitter = s >= targets.length ? 30 : 0;
              const tx = clamp(pick.x + (jitter ? (Math.random() - 0.5) * jitter : 0), 32, CONFIG.WORLD_SIZE - 32);
              const ty = clamp(pick.y + (jitter ? (Math.random() - 0.5) * jitter : 0), 32, CONFIG.WORLD_SIZE - 32);
              addEffect(state, { type: 'ion_beam', x: tx, y: ty, r: blastR, isEvo: true, color: '#38bdf8', life: 0.32, maxLife: 0.32 });
              addEffect(state, { type: 'explosion', x: tx, y: ty, r: 10, maxR: blastR, color: '#7dd3fc', life: 0.24, maxLife: 0.24 });
              forEachEnemyNear(state, tx, ty, blastR, (e) => {
                if (distSq(tx, ty, e.x, e.y) <= (blastR + e.r) * (blastR + e.r)) {
                  const hitDmg = (e.shield || 0) > 0 ? baseDmg * 2.0 : baseDmg;
                  damageEnemy(state, e, hitDmg, {
                    source: 'evo_satellite_barrage', color: '#7dd3fc', bonusCrit: 0.25,
                    forceStatus: 'shock', statusExtra: { dmg: 22 * state.stats.dmgMult }
                  });
                }
              });
            }
            playLocalSfx(state, 'laser');
          } else {
            t.ion_cannon = (isEvoA ? 1.75 : Math.max(1.60, 3.05 - ionLv * 0.28)) * cdr * getOcCdrMult(state, 'ion_cannon');
            const strikes = isEvoA ? 3 : (ionLv >= 4 ? 2 : 1);
            const blastR = (isEvoA ? 128 : (76 + ionLv * 11)) * area * aoeArea;
            const baseDmg = isEvoA ? 148 : (54 + ionLv * 24);
            const src = isEvoA ? 'evo_orbital_judgment' : 'ion_cannon';

            for (let s = 0; s < strikes; s++) {
              const pick = targets[s % targets.length].e;
              const tx = clamp(pick.x + (s > 0 && targets.length === 1 ? (Math.random() - 0.5) * 34 : 0), 32, CONFIG.WORLD_SIZE - 32);
              const ty = clamp(pick.y + (s > 0 && targets.length === 1 ? (Math.random() - 0.5) * 34 : 0), 32, CONFIG.WORLD_SIZE - 32);
              addEffect(state, {
                type: 'ion_beam', x: tx, y: ty, r: blastR,
                isEvo: isEvoA, color: isEvoA ? '#fde047' : '#38bdf8', life: 0.38, maxLife: 0.38
              });
              addEffect(state, {
                type: 'explosion', x: tx, y: ty, r: 14, maxR: blastR,
                color: isEvoA ? '#fde047' : '#7dd3fc', life: 0.28, maxLife: 0.28
              });
              if (isEvoA) {
                state.eBullets = state.eBullets.filter(b => distSq(tx, ty, b.x, b.y) > blastR * blastR);
              }
              forEachEnemyNear(state, tx, ty, blastR, (e) => {
                if (distSq(tx, ty, e.x, e.y) <= (blastR + e.r) * (blastR + e.r)) {
                  const hitDmg = (e.shield || 0) > 0 ? baseDmg * (isEvoA ? 2.0 : 1.5) : baseDmg;
                  damageEnemy(state, e, hitDmg, {
                    source: src, color: isEvoA ? '#fde047' : '#7dd3fc',
                    bonusCrit: isEvoA ? 0.45 : 0.15,
                    forceStatus: 'shock', statusExtra: { dmg: (isEvoA ? 26 : 16) * state.stats.dmgMult }
                  });
                  if (!e.dead) {
                    applyStatus(state, e, 'mark', isEvoA ? 5.5 : 4.0, { bonus: isEvoA ? 0.50 : 0.30 });
                  }
                }
              });
            }
            playLocalSfx(state, 'laser');
          }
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
    const t = state.timers;
    const area = state.stats.areaMult;
    const sumCd = state.stats.summonCdMult || 1;
    const voltCdr = Math.max(0.75, 1 - (state.stats.voltCdrAdd || 0));
    const pierceLv = (u.pierce || 0) + (state.stats.projPierceAdd || 0);
    const multiLv = u.multishot || 0;
    const comboCdr = 1 - getComboBuffs(state).cdrBonus;
    const feverCdr = state.fever && state.fever.active > 0 ? 0.72 : 1.0;
    const linkCdr = p.coopLinked ? (1 - (CONFIG.COOP_LINK_CDR_BONUS || 0.07)) : 1.0;
    const berserkCdr = 1 - getBerserkRatio(state) * 0.18;
    const burstCdr = (p.overdriveBurstTimer || 0) > 0 ? 0.65 : 1.0;
    const bloodAuraMissing = evo.evo_blood_aura
      ? clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1)
      : 0;
    const bloodAuraCdr = evo.evo_blood_aura ? (1 / (1 + bloodAuraMissing * 0.25)) : 1.0;
    const beaconCdr = (p.tacticalBeaconTimer || 0) > 0 ? 0.80 : 1.0; // 전술 거점 포대 공속 +25%
    const grazeCdr = ((p.grazeBoostTimer || 0) > 0 && (state.stats.grazeCdrBonus || 0) > 0) ? Math.max(0.75, 1 - state.stats.grazeCdrBonus) : 1.0;
    const cdr = Math.max(0.22, state.stats.cdrMult * comboCdr * feverCdr * linkCdr * berserkCdr * burstCdr * bloodAuraCdr * beaconCdr * grazeCdr);

    // 피닉스 웨이크 초당 최대 +8 HP 리키 버킷 충전
    state.phoenixHealBudget = Math.min(8, (state.phoenixHealBudget ?? 8) + 8 * dt);

    if (p.shieldUnlocked && !p.shieldReady) {
      p.shieldCd -= dt;
      if (p.shieldCd <= 0) {
        p.shieldCd = 0;
        p.shieldReady = true;
        playLocalSfx(state, 'shield');
      }
    }
    // 액티브·근접 단기 버프 및 흡혈 내부 쿨다운 타이머 & 네이팜 무적 돌진 경로 처리
    if ((p.skillSpeedTimer || 0) > 0) p.skillSpeedTimer = Math.max(0, p.skillSpeedTimer - dt);
    if ((p.coilSpeedTimer || 0) > 0) p.coilSpeedTimer = Math.max(0, p.coilSpeedTimer - dt);
    if ((p.bashGuardTimer || 0) > 0) p.bashGuardTimer = Math.max(0, p.bashGuardTimer - dt);
    if ((p.tacticalBeaconTimer || 0) > 0) p.tacticalBeaconTimer = Math.max(0, p.tacticalBeaconTimer - dt);
    if ((p.magnetSpeedTimer || 0) > 0) p.magnetSpeedTimer = Math.max(0, p.magnetSpeedTimer - dt);
    if ((p._bloodAuraHealCd || 0) > 0) p._bloodAuraHealCd = Math.max(0, p._bloodAuraHealCd - dt);
    if ((p._scarletDrainCd || 0) > 0) p._scarletDrainCd = Math.max(0, p._scarletDrainCd - dt);
    if ((p._grazeIgniteCd || 0) > 0) p._grazeIgniteCd = Math.max(0, p._grazeIgniteCd - dt);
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
    if ((p.grazeBoostTimer || 0) > 0) p.grazeBoostTimer = Math.max(0, p.grazeBoostTimer - dt);
    if ((p.xpOverchargeTimer || 0) > 0) p.xpOverchargeTimer = Math.max(0, p.xpOverchargeTimer - dt);
    if ((p._grazeThornsCd || 0) > 0) p._grazeThornsCd = Math.max(0, p._grazeThornsCd - dt);
    if ((p._execCdRefundCd || 0) > 0) p._execCdRefundCd = Math.max(0, p._execCdRefundCd - dt);
    if ((p._batHealCd || 0) > 0) p._batHealCd = Math.max(0, p._batHealCd - dt);
    if ((p._scytheHealCd || 0) > 0) p._scytheHealCd = Math.max(0, p._scytheHealCd - dt);
    if ((p._whipHealCd || 0) > 0) p._whipHealCd = Math.max(0, p._whipHealCd - dt);
    if ((p._grazeRicochetCd || 0) > 0) p._grazeRicochetCd = Math.max(0, p._grazeRicochetCd - dt);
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

    // 홀로 분신 / 스킬 미러(A) / 팬텀 데코이(B)
    const cloneLv = u.clone || 0;
    const meleeArea = state.stats.meleeAreaMult || 1;
    const sumAdd = state.stats.summonCountAdd || 0;
    p.trail.push({ x: p.x, y: p.y });
    if (p.trail.length > 72) p.trail.shift();
    state.clones.length = 0;
    if (cloneLv > 0) {
      if (evo.evo_phantom_decoy) {
        // v7.0 팬텀 데코이(B): 기존 블랙홀 약한 흡인 재활용 미끼 분신 2기 -> 종료 시 대형 자폭 + 약점 표식
        t.decoyCd = (t.decoyCd || 0) - dt;
        if (t.decoyCd <= 0) {
          t.decoyCd = 3.2 * cdr * sumCd;
          let activeDecoys = 0;
          for (let bi = 0; bi < state.blackholes.length; bi++) {
            if (state.blackholes[bi].isPhantomDecoy && (state.blackholes[bi].ownerId ?? 0) === p.id) activeDecoys++;
          }
      const maxDecoys = 2 + Math.min(1, sumAdd); // v7.2: 소수정예 B분기 진화는 소환 과부하 추가 마릿수 +1 상한 (기존 최대 2기 -> 5기 폭증 방지)
          for (let di = activeDecoys; di < maxDecoys; di++) {
            const ang = (Math.PI * 2 * di) / Math.max(1, maxDecoys) + Math.random() * 0.6;
            const dx = clamp(p.x + Math.cos(ang) * 95, 36, CONFIG.WORLD_SIZE - 36);
            const dy = clamp(p.y + Math.sin(ang) * 95, 36, CONFIG.WORLD_SIZE - 36);
            state.blackholes.push({
              source: 'evo_phantom_decoy',
              ownerId: p.id,
              isPhantomDecoy: true,
              x: dx, y: dy,
              r: 18 * area,
              pullR: 155 * area,
              dmg: 18,
              boomDmg: 148,
              tickTimer: 0,
              life: 3.0,
              maxLife: 3.0,
              isEvo: true
            });
          }
        }
      } else {
        const cloneCount = evo.evo_mirror ? Math.min(6, 3 + sumAdd) : Math.min(5, 1 + Math.floor(cloneLv / 2) + sumAdd);
        for (let i = 0; i < cloneCount; i++) {
          const idx = Math.max(0, p.trail.length - 1 - (i + 1) * 12);
          const pos = p.trail[idx] || { x: p.x, y: p.y };
          state.clones.push({ x: pos.x, y: pos.y, ownerId: p.id });
        }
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
          if (mt.isStarfall) {
            // 스타폴 샤워(B) 소형 화염 유성 착탄 + 피버 충전
            addEffect(state, { type: 'explosion', x: mt.x, y: mt.y, r: 8, maxR: mt.r, color: '#fb923c', life: 0.24, maxLife: 0.24 });
            spawnParticles(state, mt.x, mt.y, '#fb923c', 5, 145);
            if (isLocalContext(state)) window.SoundEngine.play('explosion');
            const burnDps = 22 * state.stats.dmgMult;
            let hitAny = false;
            forEachEnemyNear(state, mt.x, mt.y, mt.r, (e) => {
              if (distSq(mt.x, mt.y, e.x, e.y) <= (mt.r + e.r) * (mt.r + e.r)) {
                hitAny = true;
                damageEnemy(state, e, mt.dmg, {
                  source: 'evo_starfall_rain', color: '#fb923c', knockback: 14,
                  forceStatus: 'burn', statusDur: 3.5, statusExtra: { dps: burnDps }
                });
              }
            });
            if (hitAny) addFever(state, 1.4);
          } else {
            triggerMeteorImpact(state, mt.x, mt.y, mt.r, mt.dmg, mt.isEvo);
          }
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
          if (rv.isTripleRepeater) {
            // v7.0 트리플 리피터(B) 3점사 발사
            const tgt = (rv.targetRef && !rv.targetRef.dead) ? rv.targetRef : findPriorityTarget(state, p.x, p.y, 760);
            if (tgt && state.bullets.length < 280) {
              const a = Math.atan2(tgt.y - p.y, tgt.x - p.x);
              const spd = 1040 * (state.stats.projSpeedMult || 1);
              state.bullets.push({
                kind: 'rail',
                source: 'evo_triple_repeater',
                ownerId: p.id,
                isEvo: true,
                isTripleRepeater: true,
                shieldPierce: true,
                x: p.x, y: p.y,
                vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
                r: 6.2,
                dmg: rv.dmg,
                bonusCrit: 0.50,
                pierce: 8 + pierceLv,
                life: 1.0,
                color: '#34d399',
                hitSet: new Set()
              });
              if (isLocalContext(state)) window.SoundEngine.play('laser');
            }
          } else if (rv.isLockonSwarm) {
            // v7.0 스웜 락온 포드(B): 대상 사망 시 다음 고체력 적으로 즉시 오버스필 전이
            const tgt = (rv.targetRef && !rv.targetRef.dead) ? rv.targetRef : findPriorityTarget(state, p.x, p.y, 700);
            if (tgt && state.bullets.length < 280) {
              const a = Math.atan2(tgt.y - p.y, tgt.x - p.x) + (Math.random() - 0.5) * 0.25;
              const spd = 440 * (state.stats.projSpeedMult || 1);
              state.bullets.push({
                kind: 'homing',
                source: 'evo_lockon_swarm',
                ownerId: p.id,
                isLockonSwarm: true,
                lockedTarget: tgt,
                x: p.x, y: p.y,
                vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
                speed: spd,
                r: 4.8,
                dmg: rv.dmg,
                blastR: 40 * area,
                life: 2.6,
                color: '#00f0ff',
                hitSet: new Set()
              });
              playLocalSfx(state, 'shoot');
            }
          } else if (rv.isIaidoSlash) {
            // v7.0 잔월 일섬(B): 고체력·표식 적 관통 십자 3연참 + 처치 시 다음 고체력 적 오버스필 전이
            const tgt = (rv.targetRef && !rv.targetRef.dead) ? rv.targetRef : findPriorityTarget(state, p.x, p.y, 460);
            if (tgt) {
              const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
              const reach = Math.min(340, Math.hypot(tgt.x - p.x, tgt.y - p.y) + 95);
              const x2 = clamp(p.x + Math.cos(ang) * reach, 16, CONFIG.WORLD_SIZE - 16);
              const y2 = clamp(p.y + Math.sin(ang) * reach, 16, CONFIG.WORLD_SIZE - 16);
              const perpA = ang + Math.PI * 0.5;
              const cx1 = clamp(tgt.x + Math.cos(perpA) * 68, 16, CONFIG.WORLD_SIZE - 16);
              const cy1 = clamp(tgt.y + Math.sin(perpA) * 68, 16, CONFIG.WORLD_SIZE - 16);
              const cx2 = clamp(tgt.x - Math.cos(perpA) * 68, 16, CONFIG.WORLD_SIZE - 16);
              const cy2 = clamp(tgt.y - Math.sin(perpA) * 68, 16, CONFIG.WORLD_SIZE - 16);
              addEffect(state, { type: 'whip_lash', x1: p.x, y1: p.y, x2, y2, r: 16, isEvo: true, color: '#e879f9', life: 0.18, maxLife: 0.18 });
              addEffect(state, { type: 'whip_lash', x1: cx1, y1: cy1, x2: cx2, y2: cy2, r: 16, isEvo: true, color: '#00f0ff', life: 0.18, maxLife: 0.18 });
              playLocalSfx(state, 'slash');
              for (const e of state.enemies) {
                if (e.dead) continue;
                const hitMain = pointToSegDistSq(e.x, e.y, p.x, p.y, x2, y2) <= (24 + e.r) * (24 + e.r);
                const hitCross = pointToSegDistSq(e.x, e.y, cx1, cy1, cx2, cy2) <= (24 + e.r) * (24 + e.r);
                if (hitMain || hitCross) {
                  const isMarked = !!(e.status && e.status.mark && e.status.mark.time > 0);
                  damageEnemy(state, e, rv.dmg, {
                    source: 'evo_iaido_flash',
                    color: '#e879f9',
                    bonusCrit: isMarked ? 1.0 : 0.25,
                    forceStatus: 'mark', statusDur: 5.0, statusExtra: { bonus: 0.40 }
                  });
                }
              }
            }
          } else if (rv.isCrimsonStalker) {
            // v7.0 피의 추적 가시(B): 대상 추적 후 거대 혈가시 분출 (사망 시 다음 고체력 적 전이)
            const tgt = (rv.targetRef && !rv.targetRef.dead) ? rv.targetRef : findPriorityTarget(state, p.x, p.y, 580);
            if (tgt) {
              const spikeR = 68 * area;
              addEffect(state, {
                type: 'blood_spike', x: tgt.x, y: tgt.y, r: spikeR,
                isEvo: true, color: '#ff2a85', life: 0.36, maxLife: 0.36
              });
              spawnParticles(state, tgt.x, tgt.y, '#fb7185', 6, 150);
              playLocalSfx(state, 'slash');
              forEachEnemyNear(state, tgt.x, tgt.y, spikeR, (e) => {
                if (distSq(tgt.x, tgt.y, e.x, e.y) <= (spikeR + e.r) * (spikeR + e.r)) {
                  damageEnemy(state, e, rv.dmg, {
                    source: 'evo_crimson_stalker', color: '#ff2a85', knockback: 18,
                    forceStatus: 'poison', statusDur: 4.5, statusExtra: { dps: rv.poisonDps }
                  });
                }
              });
            }
          } else if (state.bullets.length < 260) {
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
                r: (rv.isFinisher ? 7.5 : (rv.isEvo ? 5.5 : 4.5)) * ocArea,
                dmg: rv.dmg,
                bonusCrit: rv.isEvo ? 0.35 : 0.25,
                pierce: (rv.isEvo ? 2 : 1) + pierceLv + ocPierce,
                life: 1.05,
                color: rv.isFinisher ? '#fde047' : (rv.isEvo ? '#34d399' : '#6ee7b7'),
                hitSet: new Set()
              });
              playLocalSfx(state, 'shoot');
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

    // 오비탈 블레이드 / 플라즈마 톱날 폭풍(A) / 오비탈 버스트(B) — 객체 인플레이스 재사용
    const orbLv = u.orbital || 0;
    if (orbLv <= 0) {
      state.orbitals.length = 0;
    } else {
      const isEvoA = !!evo.evo_sawstorm;
      const isEvoB = !!evo.evo_orbital_burst;
      state.orbitalAngle = (state.orbitalAngle || 0) + dt * (isEvoA ? 6.2 : (isEvoB ? 5.2 : 4.2 + orbLv * 0.45));
      if (isEvoB) {
        t.orbBurstTimer = (t.orbBurstTimer || 0) + dt;
        if (t.orbBurstTimer >= 4.0) t.orbBurstTimer -= 4.0;
      }
      const isBurstExpanded = isEvoB && t.orbBurstTimer >= 2.75;
      const burstFrac = isBurstExpanded ? Math.sin(((t.orbBurstTimer - 2.75) / 1.25) * Math.PI) : 0;
      const count = isEvoA ? 8 : (isEvoB ? 6 : (1 + orbLv));
      const baseDmg = isEvoA ? 54 : (isEvoB ? (isBurstExpanded ? 74 : 46) : (23 + orbLv * 10));
      const orbScale = Math.min(1.35, 1 + Math.max(0, area - 1) * 0.5 + Math.max(0, meleeArea - 1));
      const nowT = state.elapsed || 0;
      const orbCdKey = `_orbCd${p.id}`;
      const isEvoOrb = isEvoA || isEvoB;

      for (let i = 0; i < count; i++) {
        const ring = isEvoA && i >= 4 ? 1 : 0;
        const ang = state.orbitalAngle * (ring ? -1.18 : 1) + (Math.PI * 2 * (isEvoA ? (i % 4) : i)) / (isEvoA ? 4 : count);
        const baseDist = ring ? 102 : (isEvoA ? 64 : (isEvoB ? 72 : (58 + orbLv * 4)));
        const dist = (baseDist + burstFrac * 155) * orbScale;
        const bx = p.x + Math.cos(ang) * dist;
        const by = p.y + Math.sin(ang) * dist;
        const br = (isEvoA ? 11.0 : (isEvoB ? 11.5 : 9.0)) * orbScale;

        let orbObj = state.orbitals[i];
        if (!orbObj) {
          orbObj = { x: bx, y: by, r: br, angle: ang, isEvo: isEvoOrb, ownerId: p.id };
          state.orbitals[i] = orbObj;
        } else {
          orbObj.x = bx; orbObj.y = by; orbObj.r = br; orbObj.angle = ang; orbObj.isEvo = isEvoOrb; orbObj.ownerId = p.id;
        }

        forEachEnemyNear(state, bx, by, br, (e) => {
          if ((e[orbCdKey] || 0) <= nowT && distSq(bx, by, e.x, e.y) <= (br + e.r) * (br + e.r)) {
            e[orbCdKey] = nowT + (isEvoOrb ? 0.11 : 0.15);
            damageEnemy(state, e, baseDmg, {
              source: isEvoB ? 'evo_orbital_burst' : (isEvoA ? 'evo_sawstorm' : 'orbital'),
              color: isEvoB ? '#67e8f9' : (isEvoA ? '#ffd166' : '#00f0ff'),
              bonusCrit: isBurstExpanded ? 0.30 : 0,
              knockback: isEvoOrb ? 12 : 8
            });
          }
        });

        if (isEvoA) {
          for (let k = state.eBullets.length - 1; k >= 0; k--) {
            const eb = state.eBullets[k];
            if (distSq(bx, by, eb.x, eb.y) <= (br + eb.r + 5) * (br + eb.r + 5)) {
              spawnParticles(state, eb.x, eb.y, '#ffd166', 3, 75);
              swapPop(state.eBullets, k);
            }
          }
        }
      }
      state.orbitals.length = count;
    }

    // 보조 드론 / 팬텀 드론 편대(A) / 가디언 드론 어레이(B)
    const droneLv = u.drone || 0;
    const isSwarm = !!evo.evo_swarm;
    const isGuardian = !!evo.evo_guardian_drone;
    for (let i = 0; i < state.drones.length; i++) {
      const d = state.drones[i];
      d.ownerId = p.id;
      d.angle += dt * (isSwarm ? 2.4 : (isGuardian ? 2.8 : 1.75));
      const orbitR = isSwarm ? 58 : (isGuardian ? 64 : 46);
      d.x += (p.x + Math.cos(d.angle) * orbitR - d.x) * Math.min(1, dt * 8);
      d.y += (p.y + Math.sin(d.angle) * orbitR - d.y) * Math.min(1, dt * 8);

      if (isGuardian) {
        // v7.0 가디언 드론 어레이(B): 근접 적 요격 + 적 탄환 파괴 · 12회 요격마다 실드/방벽 충전
        let intercepted = 0;
        const guardR2 = 34 * 34;
        for (let k = state.eBullets.length - 1; k >= 0; k--) {
          const eb = state.eBullets[k];
          if (distSq(d.x, d.y, eb.x, eb.y) <= guardR2) {
            spawnParticles(state, eb.x, eb.y, '#67e8f9', 3, 75);
            state.eBullets.splice(k, 1);
            intercepted++;
          }
        }
        if (intercepted > 0) {
          p._guardianIntercepts = (p._guardianIntercepts || 0) + intercepted;
          if (p._guardianIntercepts >= 12) {
            p._guardianIntercepts -= 12;
            if (p.shieldUnlocked && !p.shieldReady) {
              p.shieldCd = 0;
              p.shieldReady = true;
              playLocalSfx(state, 'shield');
              addFloatText(state, p.x, p.y - 24, '🛡️ GUARDIAN SHIELD!', '#67e8f9', 12, true);
            } else {
              grantTempShield(p, Math.round((p.maxHp || 100) * 0.12));
              addFloatText(state, p.x, p.y - 24, '🛡️ +방벽', '#67e8f9', 12);
            }
          }
        }
      }

      d.fireCd -= dt;
      if (d.fireCd <= 0) {
        const target = findNearestEnemy(state, d.x, d.y, isSwarm ? 470 : (isGuardian ? 340 : 380));
        if (target) {
          d.fireCd = (isSwarm ? 0.30 : (isGuardian ? 0.36 : Math.max(0.36, 0.84 - droneLv * 0.08))) * cdr * sumCd;
          d.shotCount = (d.shotCount || 0) + 1;
          const isMissileSalvo = isSwarm && (d.shotCount % 5 === 0);
          const baseA = Math.atan2(target.y - d.y, target.x - d.x);
          const shots = multiLv >= 2 ? 2 : 1;
          for (let s = 0; s < shots; s++) {
            if (state.bullets.length >= 280) break;
            const a = baseA + (shots > 1 ? (s === 0 ? -0.09 : 0.09) : 0);
            state.bullets.push({
              kind: isMissileSalvo ? 'homing' : 'drone',
              source: isGuardian ? 'evo_guardian_drone' : (isSwarm ? 'evo_swarm' : 'drone'),
              ownerId: p.id,
              x: d.x, y: d.y,
              vx: Math.cos(a) * (470 * (1 + pierceLv * 0.08)),
              vy: Math.sin(a) * (470 * (1 + pierceLv * 0.08)),
              speed: 410, r: isMissileSalvo ? 5.2 : 3.7,
              dmg: isMissileSalvo ? 36 : (isSwarm ? 22 : (isGuardian ? 26 : (11 + droneLv * 4))),
              blastR: isMissileSalvo ? 52 * area : 34, pierce: Math.floor(pierceLv / 2),
              life: isMissileSalvo ? 2.0 : 1.25, color: isGuardian ? '#38bdf8' : (isSwarm ? '#ffd166' : '#c084fc'), hitSet: new Set()
            });
          }
        }
      }
    }

    // 프로스트 위습 / 블리자드 코어(A) / 오로라 위습(B)
    const wispLv = u.wisp || 0;
    const isBlizzard = !!evo.evo_blizzard;
    const isAurora = !!evo.evo_aurora_wisp;
    if (state.wisps && state.wisps.length > 0) {
      for (let i = 0; i < state.wisps.length; i++) {
        const w = state.wisps[i];
        w.ownerId = p.id;
        w.angle += dt * (isAurora ? 1.55 : (isBlizzard ? 2.6 : 1.9));
        const orbitR = isAurora ? 94 : (isBlizzard ? 86 : 72);
        const tx = p.x + Math.cos(w.angle) * orbitR + (isAurora ? 0 : Math.sin(w.angle * 2.3) * 18);
        const ty = p.y + Math.sin(w.angle) * orbitR + (isAurora ? 0 : Math.cos(w.angle * 1.9) * 18);
        w.x += (tx - w.x) * Math.min(1, dt * 6);
        w.y += (ty - w.y) * Math.min(1, dt * 6);

        if (isAurora) {
          // v7.0 오로라 위습(B): 거대 위습 1기 공전 · 광범위 상시 냉기 오라(감속 55%) + 3중첩 시 자동 파쇄
          w.auraTick = (w.auraTick || 0) - dt;
          if (w.auraTick <= 0) {
            w.auraTick = Math.max(0.22, 0.38 * cdr * sumCd);
            const auraR = 165 * area;
            addEffect(state, { type: 'frost', x: w.x, y: w.y, r: 22, maxR: auraR, color: '#a5f3fc', life: 0.28, maxLife: 0.28 });
            forEachEnemyNear(state, w.x, w.y, auraR, (e) => {
              if (distSq(w.x, w.y, e.x, e.y) <= (auraR + e.r) * (auraR + e.r)) {
                damageEnemy(state, e, 36, {
                  source: 'evo_aurora_wisp', color: '#a5f3fc',
                  forceStatus: 'slow', statusDur: 3.5, statusExtra: { slowMult: 0.45 }
                });
                if (!e.dead) {
                  e._auroraChill = (e._auroraChill || 0) + 1;
                  if (e._auroraChill >= 3) {
                    e._auroraChill = 0;
                    const nowT = state.elapsed || 0;
                    if (!e.isBoss || (e._auroraShatterUntil || 0) <= nowT) {
                      if (e.isBoss) e._auroraShatterUntil = nowT + 1.8;
                      triggerElementalReaction(state, e, 'react_shatter', 1);
                    }
                  }
                }
              }
            });
          }
          continue;
        }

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
              const nowT = state.elapsed || 0;
              if (!target.isBoss || (target._blizzShatterUntil || 0) <= nowT) {
                if (target.isBoss) target._blizzShatterUntil = nowT + 2.2;
                triggerElementalReaction(state, target, 'react_shatter', 1);
              }
            }
          }
        }
      }
    }

    // 🛰️ 오버 센티널 / 하이퍼 세라핌(A) / 피버 리액터(B)
    const sentLv = u.over_sentinel || 0;
    const isSeraph = !!evo.evo_hyper_sentinel;
    const isReactor = !!evo.evo_fever_reactor;
    if (state.sentinels && state.sentinels.length > 0 && sentLv > 0) {
      const feverActiveNow = !!(state.fever && state.fever.active > 0);
      for (let i = 0; i < state.sentinels.length; i++) {
        const sn = state.sentinels[i];
        sn.ownerId = p.id;
        sn.angle += dt * (isSeraph ? 2.2 : (isReactor ? 1.85 : 1.55));
        const orbitR = isSeraph ? 104 : (isReactor ? 96 : 88);
        const tx = p.x + Math.cos(sn.angle) * orbitR;
        const ty = p.y + Math.sin(sn.angle) * orbitR;
        sn.x += (tx - sn.x) * Math.min(1, dt * 7);
        sn.y += (ty - sn.y) * Math.min(1, dt * 7);

        sn.fireCd -= dt * (feverActiveNow ? 2.0 : 1.0);
        if (sn.fireCd <= 0) {
          const target = findNearestEnemy(state, sn.x, sn.y, (isSeraph || isReactor) ? 540 : 440);
          if (target) {
            sn.fireCd = (isSeraph ? 0.44 : (isReactor ? 0.42 : Math.max(0.45, 0.96 - sentLv * 0.10))) * cdr * voltCdr * sumCd;
            const dmg = isSeraph ? 46 : (isReactor ? 54 : (20 + sentLv * 9));
            addEffect(state, {
              type: 'frost_beam', x1: sn.x, y1: sn.y, x2: target.x, y2: target.y,
              isEvo: isSeraph || isReactor, color: isReactor ? '#67e8f9' : (isSeraph ? '#fde047' : '#facc15'), life: 0.16, maxLife: 0.16
            });
            damageEnemy(state, target, dmg, {
              source: isReactor ? 'evo_fever_reactor' : (isSeraph ? 'evo_hyper_sentinel' : 'over_sentinel'),
              color: isReactor ? '#67e8f9' : '#fde047',
              forceStatus: 'shock',
              statusDur: 3.0,
              statusExtra: { dmg: ((isSeraph || isReactor) ? 22 : 12) * state.stats.dmgMult }
            });
            // 피버 리액터: 피버 충전 2.5배
            addFever(state, isReactor ? 3.2 : (isSeraph ? 1.8 : 1.2));
          }
        }

        if (isSeraph && feverActiveNow) {
          sn.boltCd = (sn.boltCd ?? 0.8) - dt;
          if (sn.boltCd <= 0) {
            sn.boltCd = 1.15;
            const boltTarget = findNearestEnemy(state, p.x, p.y, 560);
            if (boltTarget) {
              const bR = 95 * area;
              playLocalSfx(state, 'thunder');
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

    // 29) 🦇 블러드 서번트 / 🧛 뱀파이어 로드 편대(A) / 👹 블러드 베히모스(B)
    const batLv = u.crimson_bat || 0;
    const isVampSwarm = !!evo.evo_vampire_swarm;
    const isBehemoth = !!evo.evo_blood_behemoth;
    if (state.bats && state.bats.length > 0 && batLv > 0) {
      const batRange = isBehemoth ? 460 : (isVampSwarm ? 430 : 330);
      const batSpd = isBehemoth ? 430 : (isVampSwarm ? 410 : 320);
      for (let i = 0; i < state.bats.length; i++) {
        const bt = state.bats[i];
        bt.ownerId = p.id;
        bt.isBehemoth = isBehemoth;
        bt.angle = (bt.angle || 0) + dt * (isBehemoth ? 2.4 : (isVampSwarm ? 3.4 : 2.5));
        bt.biteCd = Math.max(0, (bt.biteCd || 0) - dt);
        const target = isBehemoth ? findPriorityTarget(state, p.x, p.y, batRange) : findNearestEnemy(state, p.x, p.y, batRange);
        let tx = p.x + Math.cos(bt.angle) * (isBehemoth ? 88 : (isVampSwarm ? 78 : 62));
        let ty = p.y + Math.sin(bt.angle) * (isBehemoth ? 88 : (isVampSwarm ? 78 : 62));
        if (target) {
          tx = target.x + Math.cos(bt.angle * 1.7 + i) * (isBehemoth ? 8 : 14);
          ty = target.y + Math.sin(bt.angle * 1.7 + i) * (isBehemoth ? 8 : 14);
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
          const biteR = isBehemoth ? 76 * area : (isVampSwarm ? 34 : 24);
          let bitCount = 0;
          const maxBites = isBehemoth ? 8 : (isVampSwarm ? 2 : 1); // v7.2: 뱀파이어 편대 동시 물기 3 -> 2
          forEachEnemyNear(state, bt.x, bt.y, biteR, (hitEnemy) => {
            if (bitCount >= maxBites) return false;
            if ((hitEnemy.invulnTimer || 0) > 0) return;
            if (distSq(bt.x, bt.y, hitEnemy.x, hitEnemy.y) > (biteR + hitEnemy.r) * (biteR + hitEnemy.r)) return;
            bitCount++;
            let bDmg = isBehemoth ? 88 : (isVampSwarm ? 30 : (17 + batLv * 7)); // v7.2: 뱀파이어 편대 물기 피해 42 -> 30
            if ((isVampSwarm || isBehemoth) && hitEnemy.hp <= (hitEnemy.maxHp || 1) * 0.40) bDmg *= 1.35;
            damageEnemy(state, hitEnemy, bDmg, {
              source: isBehemoth ? 'evo_blood_behemoth' : (isVampSwarm ? 'evo_vampire_swarm' : 'crimson_bat'),
              color: (isBehemoth || isVampSwarm) ? '#ff2a85' : '#fb7185',
              knockback: isBehemoth ? 24 : 0
            });
            if (!hitEnemy.dead) {
              applyStatus(state, hitEnemy, 'poison', 4.5, { dps: ((isBehemoth || isVampSwarm) ? 18 : 10) * state.stats.dmgMult });
              if (isVampSwarm || isBehemoth) {
                applyStatus(state, hitEnemy, 'poison', 4.5, { dps: 18 * state.stats.dmgMult }, 1);
              }
            }
          });
          if (bitCount > 0) {
            if (isBehemoth) {
              addEffect(state, { type: 'slash', x: bt.x, y: bt.y, angle: bt.angle, r: biteR * 0.9, arc: 1.6, isEvo: true, color: '#ff2a85', life: 0.18, maxLife: 0.18 });
            }
            bt.biteCd = (isBehemoth ? 0.48 : (isVampSwarm ? 0.40 : Math.max(0.32, 0.56 - batLv * 0.05))) * cdr * sumCd; // v7.2: 뱀파이어 편대 물기 쿨 0.32 -> 0.40
            if ((p._batHealCd || 0) <= 0 && p.hp < p.maxHp) {
              p._batHealCd = isBehemoth ? 0.95 : (isVampSwarm ? 0.85 : 1.15);
              const heal = isBehemoth ? 3.0 : (isVampSwarm ? 2.0 : 1.5);
              p.hp = Math.min(p.maxHp, p.hp + heal);
            }
          }
        }
      }
    }

    // 테슬라 파일런 / 테슬라 요새(A) / 아크 테더 타워(B)
    if (state.pylons && state.pylons.length > 0) {
      const isFortress = !!evo.evo_fortress;
      const isTether = !!evo.evo_arc_tether;
      const nowT = state.elapsed || 0;
      for (let i = state.pylons.length - 1; i >= 0; i--) {
        state.pylons[i].ownerId = p.id;
        state.pylons[i].life -= dt;
        if (state.pylons[i].life <= 0) state.pylons.splice(i, 1);
      }

      // v7.0 아크 테더 타워(B): 플레이어 <-> 파일런(<=420px) 전격선 절단(선폭 18px, 적별 0.25s 틱) + 6연쇄 낙뢰
      if (isTether && state.pylons.length > 0) {
        const tetherMaxR2 = 420 * 420;
        const tetherCdKey = `_tetherCd${p.id}`;
        const lineDmg = 72;
        for (let i = 0; i < state.pylons.length; i++) {
          const py = state.pylons[i];
          if (distSq(p.x, p.y, py.x, py.y) > tetherMaxR2) continue;
          forEachEnemyNearRect(state, p.x, p.y, py.x, py.y, 24, (e) => {
            if ((e[tetherCdKey] || 0) > nowT) return;
            const d2 = pointToSegDistSq(e.x, e.y, p.x, p.y, py.x, py.y);
            if (d2 <= (18 + e.r) * (18 + e.r)) {
              e[tetherCdKey] = nowT + 0.25;
              damageEnemy(state, e, lineDmg, {
                source: 'evo_arc_tether', color: '#67e8f9',
                forceStatus: 'shock', statusExtra: { dmg: 24 * state.stats.dmgMult }
              });
            }
          });
        }
        t.tetherChainCd = (t.tetherChainCd || 0) - dt;
        if (t.tetherChainCd <= 0) {
          t.tetherChainCd = 1.05 * cdr * sumCd;
          const anchor = state.pylons[state.pylons.length - 1];
          const visited = new Set();
          const pts = [{ x: anchor.x, y: anchor.y }];
          let curr = findNearestEnemy(state, anchor.x, anchor.y, 320, visited);
          for (let j = 0; j < 6 && curr; j++) {
            visited.add(curr);
            pts.push({ x: curr.x, y: curr.y });
            damageEnemy(state, curr, 58, {
              source: 'evo_arc_tether', color: '#67e8f9',
              forceStatus: 'shock', statusExtra: { dmg: 22 * state.stats.dmgMult }
            });
            curr = findNearestEnemy(state, curr.x, curr.y, 220, visited);
          }
          if (pts.length > 1) {
            addEffect(state, { type: 'lightning', points: pts, color: '#67e8f9', width: 3.0, life: 0.20, maxLife: 0.20 });
          }
        }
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
              forEachEnemyNearRect(state, a.x, a.y, b.x, b.y, linkHalfW, (e) => {
                if (hitThisTick.has(e)) return;
                const d2 = pointToSegDistSq(e.x, e.y, a.x, a.y, b.x, b.y);
                if (d2 <= (linkHalfW + e.r) * (linkHalfW + e.r)) {
                  hitThisTick.add(e);
                  damageEnemy(state, e, lineDmg, {
                    source: isTether ? 'evo_arc_tether' : (isFortress ? 'evo_fortress' : 'pylon'),
                    color: '#fde047',
                    forceStatus: 'shock',
                    statusExtra: { dmg: (isFortress ? 24 : 14) * state.stats.dmgMult }
                  });
                }
              });
            }
          }
        }
        if (!linkedAny) {
          for (const py of state.pylons) {
            const zapR = (isFortress ? 125 : 88) * area;
            forEachEnemyNear(state, py.x, py.y, zapR, (e) => {
              if (!hitThisTick.has(e) && distSq(py.x, py.y, e.x, e.y) <= zapR * zapR) {
                hitThisTick.add(e);
                damageEnemy(state, e, py.dmg * 0.85, {
                  source: isTether ? 'evo_arc_tether' : (isFortress ? 'evo_fortress' : 'pylon'),
                  color: '#fde047',
                  forceStatus: 'shock',
                  statusExtra: { dmg: (isFortress ? 20 : 12) * state.stats.dmgMult }
                });
              }
            });
          }
        }
        // 테슬라 요새: 파일런 주변 150px 적 이동 감속 중력 진지
        if (isFortress) {
          const slowR = 150 * area;
          const slowR2 = slowR * slowR;
          for (const py of state.pylons) {
            forEachEnemyNear(state, py.x, py.y, slowR, (e) => {
              if (!e.isBoss && distSq(py.x, py.y, e.x, e.y) <= slowR2) {
                applyStatus(state, e, 'slow', 0.65, { slowMult: 0.62 });
              }
            });
          }
        }
      }
    }
  }

  function updateEntities(state, dt, timeStopped) {
    if ((state.hitstopCd || 0) > 0) state.hitstopCd = Math.max(0, state.hitstopCd - dt);
    state._gridTick = (state._gridTick || 0) + 1;
    rebuildEnemyGrid(state);

    // 1) 플레이어 종속 엔티티(실드·재생·분신·대기열·오비탈·드론·위습·파일런) 각 생존 플레이어별 갱신
    const alivePlayers = getAlivePlayers(state);
    for (let pi = 0; pi < alivePlayers.length; pi++) {
      withPlayerContext(state, alivePlayers[pi], () => updatePlayerOwnedEntities(state, dt));
    }

    const comboCdr = 1 - getComboBuffs(state).cdrBonus;
    const feverCdr = state.fever && state.fever.active > 0 ? 0.72 : 1.0;
    const _savedCtxPlayer = state._boundPlayer;
    const switchEntityOwner = (owner) => {
      if (owner && state._boundPlayer !== owner) {
        flushPlayerContext(state);
        bindPlayerContext(state, owner);
      }
    };

    // 설치 터렛 / 오토 레일포대(A) / 전술 거점 포대(B)
    for (let i = state.turrets.length - 1; i >= 0; i--) {
      const tr = state.turrets[i];
      const owner = getPlayerById(state, tr.ownerId);
      switchEntityOwner(owner);
      const area = state.stats.areaMult;
      const pierceLv = (state.upgrades.pierce || 0) + (state.stats.projPierceAdd || 0);
      const linkCdr = state.player.coopLinked ? (1 - (CONFIG.COOP_LINK_CDR_BONUS || 0.07)) : 1.0;
      const berserkCdr = 1 - getBerserkRatio(state) * 0.18;
      const burstCdr = (state.player.overdriveBurstTimer || 0) > 0 ? 0.65 : 1.0;
      const grazeCdr = ((state.player.grazeBoostTimer || 0) > 0 && (state.stats.grazeCdrBonus || 0) > 0) ? Math.max(0.75, 1 - state.stats.grazeCdrBonus) : 1.0;
      const cdr = Math.max(0.22, state.stats.cdrMult * comboCdr * feverCdr * linkCdr * berserkCdr * burstCdr * grazeCdr);
      tr.life -= dt;
      if (tr.life <= 0) { swapPop(state.turrets, i); continue; }

      // v7.0 전술 거점 포대(B): 반경 내 아군 모든 무기 공속 +25% · 받피감 20% + 주기적 근접 넉백
      if (tr.isTacticalBeacon) {
        const br = tr.buffRadius || 185 * area;
        const br2 = br * br;
        for (let ai = 0; ai < alivePlayers.length; ai++) {
          const apl = alivePlayers[ai];
          if (distSq(tr.x, tr.y, apl.x, apl.y) <= br2) {
            apl.tacticalBeaconTimer = Math.max(apl.tacticalBeaconTimer || 0, 0.25);
          }
        }
        tr.pulseCd = (tr.pulseCd ?? 0.8) - dt;
        if (tr.pulseCd <= 0) {
          tr.pulseCd = 1.25;
          addEffect(state, { type: 'ring', x: tr.x, y: tr.y, r: 16, maxR: br * 0.72, color: '#38bdf8', life: 0.26, maxLife: 0.26 });
          forEachEnemyNear(state, tr.x, tr.y, br * 0.72, (e) => {
            if (distSq(tr.x, tr.y, e.x, e.y) <= (br * 0.72 + e.r) * (br * 0.72 + e.r)) {
              damageEnemy(state, e, 36, { source: 'evo_tactical_beacon', color: '#38bdf8', knockback: 38 });
            }
          });
        }
      }

      tr.fireCd -= dt;
      if (tr.fireCd <= 0) {
        const target = findNearestEnemy(state, tr.x, tr.y, tr.range);
        if (target) {
          tr.fireCd = tr.fireRate * cdr * (state.stats.summonCdMult || 1);
          const a = Math.atan2(target.y - tr.y, target.x - tr.x);
          if (tr.isEvo) {
            const x2 = tr.x + Math.cos(a) * 520;
            const y2 = tr.y + Math.sin(a) * 520;
            addEffect(state, {
              type: 'frost_beam', x1: tr.x, y1: tr.y, x2, y2,
              isEvo: true, color: '#fde047', life: 0.16, maxLife: 0.16
            });
            forEachEnemyNearRect(state, tr.x, tr.y, x2, y2, 18, (e) => {
              if (pointToSegDistSq(e.x, e.y, tr.x, tr.y, x2, y2) <= (14 + e.r) * (14 + e.r)) {
                damageEnemy(state, e, tr.dmg, { source: 'evo_railgun_turret', color: '#fde047' });
              }
            });
            if (state.bullets.length < 280) {
              state.bullets.push({
                kind: 'homing', source: 'evo_railgun_turret', ownerId: state.player.id,
                x: tr.x, y: tr.y,
                vx: Math.cos(a) * 350, vy: Math.sin(a) * 350,
                speed: 380, r: 5.2, dmg: tr.dmg * 0.85, blastR: 58 * area,
                life: 2.4, color: '#ff6b8b', hitSet: new Set()
              });
            }
          } else if (state.bullets.length < 280) {
            state.bullets.push({
              kind: 'turret', source: tr.isTacticalBeacon ? 'evo_tactical_beacon' : 'turret', ownerId: state.player.id,
              x: tr.x, y: tr.y,
              vx: Math.cos(a) * 520, vy: Math.sin(a) * 520,
              r: 4.0, dmg: tr.dmg, pierce: Math.floor(pierceLv / 2),
              life: 1.05, color: tr.isTacticalBeacon ? '#38bdf8' : '#60a5fa', hitSet: new Set()
            });
          }
        }
      }
    }

    // 레이저 빔 (v6.90 부드러운 각도 추적 회전)
    for (let i = state.beams.length - 1; i >= 0; i--) {
      const bm = state.beams[i];
      const owner = getPlayerById(state, bm.ownerId);
      switchEntityOwner(owner);
      const p = state.player;
      bm.life -= dt;
      if (bm.life <= 0) { swapPop(state.beams, i); continue; }
      bm.x1 = p.x;
      bm.y1 = p.y;
      if (bm.isPrismFocus) {
        if (!bm.targetRef || bm.targetRef.dead || (bm.targetRef.invulnTimer || 0) > 0 || distSq(p.x, p.y, bm.targetRef.x, bm.targetRef.y) > 740 * 740) {
          const nextTgt = findPriorityTarget(state, p.x, p.y, 680);
          if (nextTgt) {
            bm.focusMult = Math.max(1.0, 1 + ((bm.focusMult || 1.0) - 1) * 0.5);
            bm.targetRef = nextTgt;
          } else {
            bm.targetRef = null;
            bm.focusMult = 1.0;
            bm.life = Math.min(bm.life, 0.08);
          }
        }
        if (bm.targetRef) {
          bm.angle = Math.atan2(bm.targetRef.y - p.y, bm.targetRef.x - p.x);
          bm.focusMult = Math.min(2.5, (bm.focusMult || 1.0) + dt * 0.50);
        }
      } else if (bm.source === 'laser' && bm.angle !== undefined) {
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
        if (bm.isPrismFocus && !bm.targetRef) continue;
        const halfW = bm.width * 0.5;
        const tickDmg = bm.isPrismFocus ? Math.round(bm.dmg * (bm.focusMult || 1.0)) : bm.dmg;
        forEachEnemyNearRect(state, bm.x1, bm.y1, bm.x2, bm.y2, halfW, (e) => {
          const d2 = pointToSegDistSq(e.x, e.y, bm.x1, bm.y1, bm.x2, bm.y2);
          if (d2 <= (halfW + e.r) * (halfW + e.r)) {
            damageEnemy(state, e, tickDmg, {
              source: bm.source, color: bm.color, bonusCrit: bm.bonusCrit || 0
            });
          }
        });
      }
    }

    // 블랙홀 / 초거대 특이점(A) / 쌍성 퀘이사(B) / 팬텀 데코이(B)
    for (let i = state.blackholes.length - 1; i >= 0; i--) {
      const bh = state.blackholes[i];
      const owner = getPlayerById(state, bh.ownerId);
      switchEntityOwner(owner);
      bh.life -= dt;
      bh.tickTimer -= dt;
      const doTick = bh.tickTimer <= 0;
      if (doTick) bh.tickTimer = 0.25;

      // 쌍성 퀘이사(B): 공전하며 적을 추적 이동
      if (bh.isTwinQuasar) {
        const chase = findNearestEnemy(state, bh.centerX, bh.centerY, 420);
        if (chase) {
          const dx = chase.x - bh.centerX;
          const dy = chase.y - bh.centerY;
          const d = Math.hypot(dx, dy) || 1;
          bh.centerX = clamp(bh.centerX + (dx / d) * 105 * dt, 32, CONFIG.WORLD_SIZE - 32);
          bh.centerY = clamp(bh.centerY + (dy / d) * 105 * dt, 32, CONFIG.WORLD_SIZE - 32);
        }
        bh.orbitAngle = (bh.orbitAngle || 0) + dt * 3.1;
        bh.x = clamp(bh.centerX + Math.cos(bh.orbitAngle) * 54, 24, CONFIG.WORLD_SIZE - 24);
        bh.y = clamp(bh.centerY + Math.sin(bh.orbitAngle) * 54, 24, CONFIG.WORLD_SIZE - 24);
      }

      // 중력 붕괴 스킬 특이점 & 쌍성 퀘이사: 범위 내 적 탄환 흡수 소멸
      if (bh.absorbsEBullets) {
        const absR2 = bh.pullR * bh.pullR;
        const eatR2 = (bh.r + 22) * (bh.r + 22);
        for (let k = state.eBullets.length - 1; k >= 0; k--) {
          const eb = state.eBullets[k];
          const d2 = distSq(bh.x, bh.y, eb.x, eb.y);
          if (d2 <= absR2) {
            if (d2 <= eatR2) {
              spawnParticles(state, eb.x, eb.y, '#c084fc', 2, 65);
              swapPop(state.eBullets, k);
            } else {
              const dist = Math.sqrt(d2) || 1;
              eb.x += ((bh.x - eb.x) / dist) * 320 * dt;
              eb.y += ((bh.y - eb.y) / dist) * 320 * dt;
            }
          }
        }
      }

      const bhPullR2 = bh.pullR * bh.pullR;
      forEachEnemyNear(state, bh.x, bh.y, bh.pullR, (e) => {
        const d2 = distSq(bh.x, bh.y, e.x, e.y);
        if (d2 <= bhPullR2) {
          if (!e.isBoss && (e.shield || 0) <= 0 && !timeStopped) {
            const dist = Math.sqrt(d2) || 1;
            const pull = (bh.isPhantomDecoy ? 115 : (bh.isEvo ? 195 : 135)) * dt;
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
      });

      if (bh.life <= 0) {
        playLocalSfx(state, 'explosion');
        const boomR = bh.pullR * 0.95;
        const boomR2 = boomR * boomR;
        addEffect(state, { type: 'explosion', x: bh.x, y: bh.y, r: 16, maxR: boomR, color: bh.isPhantomDecoy ? '#00f0ff' : (bh.isEvo ? '#fde047' : '#c084fc'), life: 0.36, maxLife: 0.36 });
        forEachEnemyNear(state, bh.x, bh.y, boomR, (e) => {
          if (distSq(bh.x, bh.y, e.x, e.y) <= boomR2) {
            damageEnemy(state, e, bh.boomDmg, {
              source: bh.source, skipDmgMult: !!bh.skipDmgMult, color: '#e879f9',
              forceStatus: bh.isPhantomDecoy ? 'mark' : null,
              statusDur: 5.0,
              statusExtra: bh.isPhantomDecoy ? { bonus: 0.40 } : null
            });
          }
        });
        swapPop(state.blackholes, i);
      }
    }

    // 바닥 장판 (화염/독/네이팜/네온 트레일/피닉스 웨이크/선혈 지배 영역/썬더 앤빌 등)
    for (let i = state.zones.length - 1; i >= 0; i--) {
      const z = state.zones[i];
      const owner = getPlayerById(state, z.ownerId);
      switchEntityOwner(owner);
      z.life -= dt;
      if (z.life <= 0) {
        if (z.isMine) {
          const br = z.blastR || 72;
          addEffect(state, { type: 'explosion', x: z.x, y: z.y, r: 8, maxR: br, color: '#fb923c', life: 0.24, maxLife: 0.24 });
          forEachEnemyNear(state, z.x, z.y, br, (e) => {
            if (distSq(z.x, z.y, e.x, e.y) <= (br + e.r) * (br + e.r)) {
              damageEnemy(state, e, z.dmg || 74, { source: 'evo_slag_minefield', color: '#fb923c', knockback: 18 });
            }
          });
        } else if (z.isIgnitionTrail) {
          const br = (z.r || 54) * 1.45;
          addEffect(state, { type: 'explosion', x: z.x, y: z.y, r: 10, maxR: br, color: '#ff6b35', life: 0.24, maxLife: 0.24 });
          forEachEnemyNear(state, z.x, z.y, br, (e) => {
            if (distSq(z.x, z.y, e.x, e.y) <= (br + e.r) * (br + e.r)) {
              damageEnemy(state, e, z.detonateDmg || 78, {
                source: 'evo_ignition_trail', color: '#ff9f1c',
                forceStatus: 'burn', statusDur: 4.0, statusExtra: { dps: z.burnDps || 24 * state.stats.dmgMult }
              });
            }
          });
        }
        state.zones.splice(i, 1);
        continue;
      }

      if (z.isMine) {
        z.tickTimer -= dt;
        if (z.tickTimer <= 0) {
          z.tickTimer = 0.08;
          let triggered = false;
          forEachEnemyNear(state, z.x, z.y, z.r, (e) => {
            if (distSq(z.x, z.y, e.x, e.y) <= (z.r + e.r) * (z.r + e.r)) {
              triggered = true;
              return false;
            }
          });
          if (triggered) {
            const br = z.blastR || 72;
            addEffect(state, { type: 'explosion', x: z.x, y: z.y, r: 8, maxR: br, color: '#fb923c', life: 0.24, maxLife: 0.24 });
            if (isLocalContext(state)) window.SoundEngine.play('explosion');
            forEachEnemyNear(state, z.x, z.y, br, (e) => {
              if (distSq(z.x, z.y, e.x, e.y) <= (br + e.r) * (br + e.r)) {
                damageEnemy(state, e, z.dmg || 74, { source: 'evo_slag_minefield', color: '#fb923c', knockback: 18 });
              }
            });
            state.zones.splice(i, 1);
            continue;
          }
        }
        continue;
      }

      // 선혈 지배 영역(A 리워크): 3초간 가시 3연속 분출 · 맹독 2중첩
      if (z.isHemorrhageDomain && (z.eruptsLeft || 0) > 0) {
        z.eruptTimer = (z.eruptTimer || 0) - dt;
        if (z.eruptTimer <= 0) {
          z.eruptTimer = 1.0;
          z.eruptsLeft--;
          addEffect(state, { type: 'blood_spike', x: z.x, y: z.y, r: z.r, isEvo: true, color: '#ff2a85', life: 0.36, maxLife: 0.36 });
          spawnParticles(state, z.x, z.y, '#fb7185', 8, 160);
          if (isLocalContext(state)) window.SoundEngine.play('slash');
          forEachEnemyNear(state, z.x, z.y, z.r, (e) => {
            if (distSq(z.x, z.y, e.x, e.y) <= (z.r + e.r) * (z.r + e.r)) {
              damageEnemy(state, e, z.spikeDmg || 96, {
                source: 'evo_hemorrhage_domain', color: '#fb7185', knockback: 16,
                forceStatus: 'poison', statusDur: 4.5, statusExtra: { dps: z.burnDps || 18 * state.stats.dmgMult }
              });
              if (!e.dead) applyStatus(state, e, 'poison', 4.5, { dps: z.burnDps || 18 * state.stats.dmgMult });
            }
          });
        }
      }

      // 스톰 클라우드(B): 적 밀집 지점 추적 이동 + 초당 2회 낙뢰
      if (z.isStormCloud) {
        const chase = findNearestEnemy(state, z.x, z.y, 420);
        if (chase) {
          const dx = chase.x - z.x;
          const dy = chase.y - z.y;
          const d = Math.hypot(dx, dy) || 1;
          z.x = clamp(z.x + (dx / d) * 95 * dt, 32, CONFIG.WORLD_SIZE - 32);
          z.y = clamp(z.y + (dy / d) * 95 * dt, 32, CONFIG.WORLD_SIZE - 32);
        }
        z.boltTimer = (z.boltTimer || 0) - dt;
        if (z.boltTimer <= 0) {
          z.boltTimer = 0.50;
          const bx = clamp(z.x + (Math.random() - 0.5) * z.r * 0.9, 24, CONFIG.WORLD_SIZE - 24);
          const by = clamp(z.y + (Math.random() - 0.5) * z.r * 0.9, 24, CONFIG.WORLD_SIZE - 24);
          const br = 68;
          addEffect(state, { type: 'thunder', x: bx, y: by, r: br, life: 0.24, maxLife: 0.24 });
          if (isLocalContext(state)) window.SoundEngine.play('thunder');
          forEachEnemyNear(state, bx, by, br, (e) => {
            if (distSq(bx, by, e.x, e.y) <= (br + e.r) * (br + e.r)) {
              damageEnemy(state, e, z.boltDmg || 78, {
                source: 'evo_storm_cloud', color: '#fde047',
                forceStatus: 'shock', statusExtra: { dmg: 22 * state.stats.dmgMult }
              });
            }
          });
        }
      }
      // 블라이트 클라우드(B): 적 밀집 쪽 이동
      if (z.isBlightCloud) {
        const chase = findNearestEnemy(state, z.x, z.y, 400);
        if (chase) {
          const dx = chase.x - z.x;
          const dy = chase.y - z.y;
          const d = Math.hypot(dx, dy) || 1;
          z.x = clamp(z.x + (dx / d) * 85 * dt, 32, CONFIG.WORLD_SIZE - 32);
          z.y = clamp(z.y + (dy / d) * 85 * dt, 32, CONFIG.WORLD_SIZE - 32);
        }
      }

      z.tickTimer -= dt;
      if (z.tickTimer <= 0) {
        z.tickTimer = 0.35;
        forEachEnemyNear(state, z.x, z.y, z.r, (e) => {
          if (distSq(z.x, z.y, e.x, e.y) <= (z.r + e.r) * (z.r + e.r)) {
            if (z.type === 'thunder_anvil') {
              const isStunned = !!(e.status && e.status.stun > 0);
              damageEnemy(state, e, isStunned ? z.dmg * 2.0 : z.dmg, {
                source: 'evo_thunder_anvil', color: '#fde047',
                forceStatus: 'shock', statusExtra: { dmg: 22 * state.stats.dmgMult }
              });
              if (!e.dead) applyStatus(state, e, 'slow', 1.2, { slowMult: 0.55 });
              return;
            }
            if (z.type === 'permafrost') {
              damageEnemy(state, e, z.dmg, {
                source: 'evo_permafrost_field', color: '#a5f3fc',
                forceStatus: 'slow', statusDur: 3.5, statusExtra: { slowMult: 0.60 }
              });
              return;
            }
            if (z.type === 'storm_cloud') {
              damageEnemy(state, e, z.dmg, {
                source: 'evo_storm_cloud', color: '#38bdf8',
                forceStatus: 'shock', statusExtra: { dmg: 18 * state.stats.dmgMult }
              });
              return;
            }
            if (z.type === 'blight_cloud') {
              e._corrodeUntil = (state.elapsed || 0) + 1.8;
              damageEnemy(state, e, z.dmg, {
                source: 'evo_blight_cloud', color: '#a3e635',
                forceStatus: 'poison', statusDur: 4.5, statusExtra: { dps: z.burnDps || 18 * state.stats.dmgMult }
              });
              return;
            }
            const isPhoenix = z.type === 'phoenix_wake';
            const isBloodPool = z.type === 'blood_pool';
            const isFire = z.type === 'hellfire' || z.type === 'napalm' || z.type === 'fire_trail' || z.type === 'ignition_trail' || z.type === 'ignis_pool' || isPhoenix;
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
        });
      }
    }

    // 플레이어 투사체
    const cam = state.camera;
    const viewHalfW = (cam.w / cam.zoom) * 0.5;
    const viewHalfH = (cam.h / cam.zoom) * 0.5;

    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      const owner = getPlayerById(state, b.ownerId);
      switchEntityOwner(owner);
      const pierceLv = (state.upgrades.pierce || 0) + (state.stats.projPierceAdd || 0);
      b.life -= dt;
      if (b.life <= 0) { swapPop(state.bullets, i); continue; }

      if (b.kind === 'homing' || b.kind === 'cluster') {
        let target = null;
        if (b.isLockonSwarm) {
          if (b.lockedTarget && !b.lockedTarget.dead) target = b.lockedTarget;
          else {
            target = findPriorityTarget(state, b.x, b.y, 560);
            b.lockedTarget = target;
          }
        } else {
          target = findNearestEnemy(state, b.x, b.y, 460);
        }
        if (target) {
          const desired = Math.atan2(target.y - b.y, target.x - b.x);
          const curA = Math.atan2(b.vy, b.vx);
          let diff = desired - curA;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const turnRate = b.isLockonSwarm ? 8.5 : 5.5;
          const nextA = curA + clamp(diff, -turnRate * dt, turnRate * dt);
          b.vx = Math.cos(nextA) * b.speed;
          b.vy = Math.sin(nextA) * b.speed;
        }
      } else if (b.kind === 'flux_split' && (b.splitGen || 0) > 0) {
        // 플럭스 스플리터 분열탄 약한 유도
        const target = findNearestEnemy(state, b.x, b.y, 320, b.hitSet);
        if (target) {
          const desired = Math.atan2(target.y - b.y, target.x - b.x);
          const curA = Math.atan2(b.vy, b.vx);
          let diff = desired - curA;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const nextA = curA + clamp(diff, -3.4 * dt, 3.4 * dt);
          const spd = b.speed || Math.hypot(b.vx, b.vy) || 580;
          b.vx = Math.cos(nextA) * spd;
          b.vy = Math.sin(nextA) * spd;
        }
      } else if (b.kind === 'plague_needle' && b.seekBoss) {
        let target = null;
        let bestScore = -1;
        forEachEnemyNear(state, b.x, b.y, 680, (e) => {
          if ((e.invulnTimer || 0) > 0) return;
          if (b.hitSet && b.hitSet.has(e)) return;
          const d2 = distSq(b.x, b.y, e.x, e.y);
          if (d2 > 680 * 680) return;
          const score = (e.isBoss ? 1e7 : (e.isElite ? 1e5 : 0)) - d2;
          if (score > bestScore) { bestScore = score; target = e; }
        });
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
      } else if (b.kind === 'boomerang' || b.kind === 'soul_scythe') {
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
          b.hoverTick = (b.hoverTick ?? 0.20) - dt;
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
            if (b.isMagnetDisc && owner) {
              const shockR = 95 * state.stats.areaMult;
              addEffect(state, { type: 'shockwave', x: owner.x, y: owner.y, r: 12, maxR: shockR, color: '#34d399', life: 0.26, maxLife: 0.26 });
              forEachEnemyNear(state, owner.x, owner.y, shockR, (e) => {
                if (distSq(owner.x, owner.y, e.x, e.y) <= (shockR + e.r) * (shockR + e.r)) {
                  damageEnemy(state, e, 64, { source: 'evo_magnet_disc', color: '#34d399', knockback: 26 });
                }
              });
              owner.magnetSpeedTimer = Math.max(owner.magnetSpeedTimer || 0, 2.0);
            }
            swapPop(state.bullets, i);
            continue;
          }
          const retSpd = sp * 1.18;
          b.vx = (dx / dist) * retSpd;
          b.vy = (dy / dist) * retSpd;
        }
        // 마그넷 차크람(B): 비행·귀환 경로의 적과 경험치 젬 흡인
        if (b.isMagnetDisc) {
          const pullR = 135;
          const pullR2 = pullR * pullR;
          forEachEnemyNear(state, b.x, b.y, pullR, (e) => {
            if (e.isBoss || (e.shield || 0) > 0) return;
            const d2 = distSq(b.x, b.y, e.x, e.y);
            if (d2 <= pullR2 && d2 > 64) {
              const d = Math.sqrt(d2) || 1;
              e.x = clamp(e.x + ((b.x - e.x) / d) * 145 * dt, e.r + 8, CONFIG.WORLD_SIZE - e.r - 8);
              e.y = clamp(e.y + ((b.y - e.y) / d) * 145 * dt, e.r + 8, CONFIG.WORLD_SIZE - e.r - 8);
            }
          });
          for (let gi = 0; gi < state.gems.length; gi++) {
            const g = state.gems[gi];
            if (distSq(b.x, b.y, g.x, g.y) <= 165 * 165) {
              g.magnetized = true;
            }
          }
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x < 0 || b.x > CONFIG.WORLD_SIZE || b.y < 0 || b.y > CONFIG.WORLD_SIZE) {
        swapPop(state.bullets, i);
        continue;
      }

      const bOwnerId = b.ownerId ?? (owner ? owner.id : 0);
      let bulletDone = false;
      forEachEnemyNear(state, b.x, b.y, b.r + 12, (e) => {
        if (bulletDone || (e.invulnTimer || 0) > 0) return;
        if (b.hitSet && b.hitSet.has(e)) return;

        const rr = b.r + e.r;
        if (distSq(b.x, b.y, e.x, e.y) <= rr * rr) {
          const hadShield = (e.shield || 0) > 0;

          if (b.kind === 'homing' || b.kind === 'cluster') {
            if (isLocalContext(state)) window.SoundEngine.play('explosion');
            addEffect(state, { type: 'explosion', x: b.x, y: b.y, r: 8, maxR: b.blastR, color: b.color, life: 0.24, maxLife: 0.24 });
            let hitDmg = b.dmg;
            if (b.isLockonSwarm) {
              const nowT = state.elapsed || 0;
              if ((e._swarmUntil || 0) < nowT) e._swarmStacks = 0;
              e._swarmStacks = Math.min(12, (e._swarmStacks || 0) + 1);
              e._swarmUntil = nowT + 2.5;
              hitDmg = Math.round(b.dmg * (1 + (e._swarmStacks - 1) * 0.10));
            }
            forEachEnemyNear(state, b.x, b.y, b.blastR, (other) => {
              if (distSq(b.x, b.y, other.x, other.y) <= b.blastR * b.blastR) {
                damageEnemy(state, other, other === e ? hitDmg : Math.round(hitDmg * 0.65), { source: b.source, color: b.color });
              }
            });
            if (b.kind === 'cluster') {
              for (let c = 0; c < 5; c++) {
                if (state.bullets.length >= 280) break;
                const ca = (Math.PI * 2 * c) / 5 + Math.random() * 0.4;
                state.bullets.push({
                  kind: 'shrapnel', source: 'evo_cluster', ownerId: bOwnerId,
                  x: b.x, y: b.y, vx: Math.cos(ca) * 345, vy: Math.sin(ca) * 345,
                  r: 4.5, dmg: 40, pierce: 2, life: 0.48, color: '#ffd166', hitSet: new Set()
                });
              }
            }
            swapPop(state.bullets, i);
            bulletDone = true;
            return false;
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
            // v7.0 프로스트 임페일(B): 얼음창 박힘(최대 5스택) -> 5스택 도달 시 빙결 파쇄 대폭발
            if (b.isFrostImpale && !e.dead) {
              e._frostImpales = (e._frostImpales || 0) + 1;
              e._frostImpaleOwnerId = bOwnerId;
              if (e._frostImpales >= 5) {
                e._frostImpales = 0;
                const impR = 112 * state.stats.areaMult;
                addEffect(state, { type: 'frost', x: e.x, y: e.y, r: 12, maxR: impR, color: '#7dd3fc', life: 0.28, maxLife: 0.28 });
                if (isLocalContext(state)) window.SoundEngine.play('explosion');
                forEachEnemyNear(state, e.x, e.y, impR, (other) => {
                  if (distSq(e.x, e.y, other.x, other.y) <= (impR + other.r) * (impR + other.r)) {
                    damageEnemy(state, other, 210, {
                      source: 'evo_frost_impale', color: '#a5f3fc', isImpaleBurst: true,
                      forceStatus: 'slow', statusDur: 3.5, statusExtra: { slowMult: 0.50 }
                    });
                  }
                });
              }
            }
            // v7.0 글레이셔 배라지 리워크: 명중마다 4방향 얼음 파편 비산
            if (b.isEvo && !b.isGlacierShard && b.source === 'evo_glacier_lance' && state.bullets.length < 240) {
              const baseA = Math.atan2(b.vy, b.vx);
              for (let s = 0; s < 4; s++) {
                const sa = baseA + (Math.PI * 0.5) * s + 0.39;
                state.bullets.push({
                  kind: 'icicle', source: 'evo_glacier_lance', ownerId: bOwnerId,
                  isEvo: true, isGlacierShard: true,
                  x: e.x, y: e.y,
                  vx: Math.cos(sa) * 460, vy: Math.sin(sa) * 460,
                  r: 3.6,
                  dmg: 30, pierce: 2, life: 0.38,
                  color: '#e0f2fe', hitSet: new Set([e])
                });
              }
            }
            if (!hadShield && (b.pierce || 0) > 0) {
              b.pierce--;
            } else {
              swapPop(state.bullets, i);
              bulletDone = true;
              return false;
            }
          } else if (b.kind === 'boomerang' || b.kind === 'soul_scythe') {
            b.hitSet.add(e);
            if (b.isSoulScythe) {
              const execThresh = e.isBoss ? 0 : (e.isElite ? 0.10 : 0.20);
              const hpFrac = (e.hp || 0) / Math.max(1, e.maxHp || 1);
              const canExec = !e.isBoss && hpFrac <= execThresh;
              const scyDmg = canExec ? Math.max(1, Math.ceil((e.hp || 1) + (e.shield || 0) + 10)) : Math.round(b.dmg * (e.isBoss ? 1.45 : 1.0));
              const died = damageEnemy(state, e, scyDmg, {
                source: b.source, color: canExec ? '#ff2a85' : b.color, skipDmgMult: canExec, noCrit: canExec, isExecute: canExec
              });
              if (canExec && died) {
                addFloatText(state, e.x, e.y - 24, 'EXECUTE!', '#ff2a85', 14, true);
              }
              if (died && (state.player._scytheHealCd || 0) <= 0 && state.player.hp < state.player.maxHp) {
                state.player._scytheHealCd = 0.35;
                state.player.hp = Math.min(state.player.maxHp, state.player.hp + 2);
              }
            } else {
              damageEnemy(state, e, b.dmg, { source: b.source, color: b.color });
            }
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
              state.player._scytheHealCd = 0.45;
              state.player.hp = Math.min(state.player.maxHp, state.player.hp + 1.5);
            }
          } else if (b.kind === 'photon_arrow') {
            b.hitSet.add(e);
            const wasMarked = !!(e.status && e.status.mark && e.status.mark.time > 0);
            e._lastHitCrit = false;
            damageEnemy(state, e, b.dmg, {
              source: b.source, color: b.color,
              bonusCrit: b.bonusCrit || 0
            });
            const didBurst = !b.isPhotonShard && (wasMarked || !!e._lastHitCrit);
            if (didBurst && state.bullets.length < 240) {
              const baseA = Math.atan2(b.vy, b.vx);
              for (let s = -1; s <= 1; s++) {
                const sa = baseA + s * 0.42;
                state.bullets.push({
                  kind: 'photon_arrow', source: b.source, ownerId: bOwnerId,
                  isEvo: !!b.isEvo, isPhotonShard: true,
                  x: e.x, y: e.y,
                  vx: Math.cos(sa) * 560, vy: Math.sin(sa) * 560,
                  r: 3.4,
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
                forEachEnemyNear(state, e.x, e.y, br, (other) => {
                  if (other !== e && distSq(e.x, e.y, other.x, other.y) <= br * br) {
                    damageEnemy(state, other, Math.round(b.dmg * 0.85), { source: 'evo_starlight_bow', color: '#67e8f9', bonusCrit: 0.45 });
                  }
                });
              }
            }
            if (!hadShield && (b.pierce || 0) > 0) {
              b.pierce--;
            } else {
              swapPop(state.bullets, i);
              bulletDone = true;
              return false;
            }
          } else if (b.kind === 'ricochet') {
            b.hitSet.add(e);
            damageEnemy(state, e, b.dmg, {
              source: b.source, color: b.color, knockback: b.isOverloadDisc ? 14 : 8
            });
            if ((b.bouncesLeft || 0) > 0) {
              b.bouncesLeft--;
              b.dmg = Math.round(b.dmg * (1 + (b.bounceAmp || 0.08)));
              if (b.sizeAmp) b.r = Math.min(34, b.r * (1 + b.sizeAmp));
              // 오버로드 디스크(B): 10회째 도탄 완료 시 초대형 폭발
              if (b.isOverloadDisc && b.bouncesLeft === 0) {
                const boomR = 138 * state.stats.areaMult;
                addEffect(state, { type: 'explosion', x: e.x, y: e.y, r: 16, maxR: boomR, color: '#facc15', life: 0.34, maxLife: 0.34 });
                if (isLocalContext(state)) window.SoundEngine.play('explosion');
                forEachEnemyNear(state, e.x, e.y, boomR, (other) => {
                  if (distSq(e.x, e.y, other.x, other.y) <= (boomR + other.r) * (boomR + other.r)) {
                    damageEnemy(state, other, Math.round(b.dmg * 1.35), { source: 'evo_overload_disc', color: '#fde047', knockback: 26 });
                  }
                });
                swapPop(state.bullets, i);
                bulletDone = true;
                return false;
              }
              const nextT = findNearestEnemy(state, e.x, e.y, 360, b.hitSet)
                || findNearestEnemy(state, e.x, e.y, 360, e);
              if (nextT) {
                if (b.hitSet.has(nextT)) b.hitSet = new Set([e]);
                const na = Math.atan2(nextT.y - e.y, nextT.x - e.x);
                const spd = b.speed || Math.hypot(b.vx, b.vy) || 560;
                b.vx = Math.cos(na) * spd;
                b.vy = Math.sin(na) * spd;
                b.x = e.x;
                b.y = e.y;
                addEffect(state, { type: 'ring', x: e.x, y: e.y, r: 4, maxR: b.isOverloadDisc ? b.r * 1.8 : 22, color: b.color, life: 0.16, maxLife: 0.16 });
                bulletDone = true;
                return false;
              }
            }
            swapPop(state.bullets, i);
            bulletDone = true;
            return false;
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
              if (isLocalContext(state)) window.SoundEngine.play('explosion');
              forEachEnemyNear(state, e.x, e.y, br, (other) => {
                if (other !== e && distSq(e.x, e.y, other.x, other.y) <= br * br) {
                  damageEnemy(state, other, Math.round(b.dmg * 0.90), {
                    source: b.source, color: '#fde047', bonusCrit: 1.0
                  });
                }
              });
            }
            if (!hadShield && (b.pierce || 0) > 0) {
              b.pierce--;
            } else {
              swapPop(state.bullets, i);
              bulletDone = true;
              return false;
            }
          } else {
            b.hitSet.add(e);
            let hitDmg = b.dmg;
            // 트리플 리피터(B): 동일 대상 연속 명중 2발 +30%, 3발 +70% + 실드 관통
            if (b.isTripleRepeater) {
              const nowT = state.elapsed || 0;
              if ((e._repUntil || 0) < nowT) e._repHits = 0;
              e._repHits = Math.min(3, (e._repHits || 0) + 1);
              e._repUntil = nowT + 1.5;
              if (e._repHits === 2) hitDmg = Math.round(hitDmg * 1.30);
              else if (e._repHits >= 3) hitDmg = Math.round(hitDmg * 1.70);
              if ((e.shield || 0) > 0) hitDmg = Math.round(hitDmg * 1.55);
            }
            damageEnemy(state, e, hitDmg, {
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
            } else if (b.kind === 'lance') {
              if (!e.dead) applyStatus(state, e, 'poison', 4.5, { dps: (b.isEvo ? 18 : 11) * state.stats.dmgMult });
              // 스칼렛 드레인(B): 타격 흡혈 + 초과 회복 시 임시 혈액 방벽 전환
              if (b.isScarletDrain && (state.player._scarletDrainCd || 0) <= 0) {
                state.player._scarletDrainCd = 0.25;
                const drainAmt = 2.5;
                const need = Math.max(0, state.player.maxHp - state.player.hp);
                if (need >= drainAmt) {
                  state.player.hp += drainAmt;
                } else {
                  state.player.hp = state.player.maxHp;
                  grantTempShield(state.player, drainAmt - need);
                }
              }
            } else if (b.kind === 'solar_javelin') {
              if (!e.dead) applyStatus(state, e, 'burn', 3.5, { dps: 28 * state.stats.dmgMult });
              b.pierceCount = (b.pierceCount || 0) + 1;
              b.dmg = Math.min(900, Math.round(b.dmg * 1.15));
              b.r = Math.min(34, b.r * 1.15);
            }
            if (b.kind === 'flux_split' && (b.splitGen || 0) < 3 && state.bullets.length < 250) {
              // 플럭스 스플리터(B): 관통 시 탄이 2갈래 분열 (최대 3회)
              const baseA = Math.atan2(b.vy, b.vx);
              const spd = b.speed || Math.hypot(b.vx, b.vy) || 580;
              for (let si = 0; si < 2; si++) {
                const sa = baseA + (si === 0 ? -0.34 : 0.34);
                state.bullets.push({
                  kind: 'flux_split',
                  source: 'evo_flux_splitter',
                  ownerId: bOwnerId,
                  splitGen: (b.splitGen || 0) + 1,
                  speed: spd * 0.94,
                  x: e.x, y: e.y,
                  vx: Math.cos(sa) * spd * 0.94,
                  vy: Math.sin(sa) * spd * 0.94,
                  r: Math.max(3.0, b.r * 0.85),
                  dmg: Math.max(12, Math.round(b.dmg * 0.65)),
                  pierce: Math.max(0, (b.pierce || 1) - 1),
                  life: 0.72,
                  color: '#a5f3fc',
                  hitSet: new Set([e])
                });
              }
            }
            if ((!hadShield || b.shieldPierce) && (b.pierce || 0) > 0) {
              b.pierce--;
            } else {
              swapPop(state.bullets, i);
              bulletDone = true;
              return false;
            }
          }
        }
      });
    }

    if (state._boundPlayer !== _savedCtxPlayer) {
      flushPlayerContext(state);
      if (_savedCtxPlayer) bindPlayerContext(state, _savedCtxPlayer);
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
          swapPop(state.eBullets, i);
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
              swapPop(state.eBullets, i);
            }
            hitAny = true;
            break;
          } else if (d2 <= grazeR * grazeR) {
            if (!eb.grazedBy) eb.grazedBy = {};
            if (!eb.grazedBy[p.id]) {
              eb.grazedBy[p.id] = true;
              withPlayerContext(state, p, () => {
                const extraCd = (state.stats.grazeCdrBonus || 0) > 0 ? 0.25 : 0;
                for (const sk of state.activeSkills) {
                  if (sk.cd > 0) sk.cd = Math.max(0, sk.cd - (CONFIG.GRAZE_CD_REDUCE + extraCd));
                }
                if ((state.stats.grazeSpeedBonus || 0) > 0 || (state.stats.grazeCdrBonus || 0) > 0) {
                  p.grazeBoostTimer = 3.0;
                }
                // 🌵 가시 장갑(thorns) v6.90 개선: 그레이즈 시에도 50% 미니 반사 충격파 발동 (0.85초 쿨)
                const thLv = state.upgrades.thorns || 0;
                if (thLv > 0 && (p._grazeThornsCd || 0) <= 0) {
                  p._grazeThornsCd = 0.85;
                  const tr = (96 + thLv * 18) * state.stats.areaMult;
                  const tdmg = (18 + thLv * 12);
                  addEffect(state, { type: 'ring', x: p.x, y: p.y, r: 12, maxR: tr, color: '#bef264', life: 0.22, maxLife: 0.22 });
                  forEachEnemyNear(state, p.x, p.y, tr, (e) => {
                    if (distSq(p.x, p.y, e.x, e.y) <= tr * tr) {
                      damageEnemy(state, e, tdmg, { source: 'thorns', color: '#bef264', knockback: 18 });
                    }
                  });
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
                      ownerId: p.id,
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
                // 🔥 이그니션 트레일(evo_ignition_trail): 그레이즈 시 활성 장판 전체 즉시 기폭 (0.35초 쿨)
                if (state.evolutions && state.evolutions.evo_ignition_trail && (p._grazeIgniteCd || 0) <= 0) {
                  p._grazeIgniteCd = 0.35;
                  for (let zi = state.zones.length - 1; zi >= 0; zi--) {
                    const iz = state.zones[zi];
                    if (iz.isIgnitionTrail && (iz.ownerId ?? 0) === p.id) {
                      const br = (iz.r || 54) * 1.45;
                      addEffect(state, { type: 'explosion', x: iz.x, y: iz.y, r: 10, maxR: br, color: '#ff6b35', life: 0.24, maxLife: 0.24 });
                      forEachEnemyNear(state, iz.x, iz.y, br, (e) => {
                        if (distSq(iz.x, iz.y, e.x, e.y) <= (br + e.r) * (br + e.r)) {
                          damageEnemy(state, e, iz.detonateDmg || 78, {
                            source: 'evo_ignition_trail', color: '#ff9f1c',
                            forceStatus: 'burn', statusDur: 4.0, statusExtra: { dps: iz.burnDps || 24 * state.stats.dmgMult }
                          });
                        }
                      });
                      state.zones.splice(zi, 1);
                    }
                  }
                }
                addFever(state, CONFIG.FEVER_GRAZE_GAIN);
                if (state.combo.count > 0) state.combo.timer = CONFIG.COMBO_DURATION;
                spawnParticles(state, p.x, p.y, '#00f0ff', 4, 110);
                addFloatText(state, p.x, p.y - 20, 'GRAZE!', '#7dd3fc', 11, false);
                playLocalSfx(state, 'graze');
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
      e.chargeCd = (e.chargeCd ?? 2.8) - dt;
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
      e.shootCd = (e.shootCd ?? 2.4) - dt;
      if (e.shootCd <= 0 && distP < 540 && state.eBullets.length < 220) {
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
          if (!p.downed) damagePlayer(state, 18 + Math.floor((state.stage || 1) * 0.4), p);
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

    boss.patternCd = (boss.patternCd ?? 2.0) - dt;
    if (boss.patternCd > 0) return false;

    const pIdx = boss.patternIdx || 0;
    let pattern = boss.patterns[pIdx % boss.patterns.length];
    boss.patternIdx = pIdx + 1;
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
        if (state.eBullets.length >= 260) break;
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
          if (state.eBullets.length >= 260) break;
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
        if (state.eBullets.length >= 260) break;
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
      let existingDecoys = 0;
      for (let di = 0; di < state.enemies.length; di++) if (state.enemies[di].isDecoy && !state.enemies[di].dead) existingDecoys++;
      for (let i = 0; i < 2 && existingDecoys < 4 && state.enemies.length < CONFIG.MAX_ENEMIES + 20; i++) {
        existingDecoys++;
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
    rebuildEnemyGrid,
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
    calcWeaponTagSets,
    updateWeapons,
    updateEntities,
    updateSpecialEnemyAI,
    updateBossAI,
    triggerActiveSkill,
    spawnParticles,
    addFloatText,
    addEffect,
    findNearestEnemy,
    forEachEnemyNear,
    forEachEnemyNearRect,
    clamp,
    distSq
  };
})();