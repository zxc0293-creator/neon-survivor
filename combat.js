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
    const ownerId = meta && meta.ownerId !== undefined
      ? meta.ownerId
      : (state._boundPlayer ? state._boundPlayer.id : (state.localPlayerId || 0));
    // v7.26: 동일 적 단시간(0.22초) 내 다단 히트 데미지 숫자 합산 표기
    if (meta && meta.enemyId && meta.dmgAmount > 0) {
      const fts = state.floatTexts;
      for (let i = fts.length - 1; i >= Math.max(0, fts.length - 18); i--) {
        const ft = fts[i];
        if (ft && ft.enemyId === meta.enemyId && ft.isCrit === isCrit && ft.ownerId === ownerId && (ft.maxLife - ft.life) <= 0.22) {
          ft._dmgSum = (ft._dmgSum || 0) + meta.dmgAmount;
          ft.text = isCrit ? `${ft._dmgSum}!` : `${ft._dmgSum}`;
          ft.x = x;
          ft.y = Math.min(ft.y, y - 10);
          ft.life = ft.maxLife;
          ft.size = Math.min(isCrit ? 19 : 15, Math.max(ft.size, size) + 0.5);
          return;
        }
      }
    }
    if (state.floatTexts.length > 85) state.floatTexts.shift();
    state.floatTexts.push({
      x: x + (Math.random() - 0.5) * 16,
      y: y - 10,
      text,
      color,
      size,
      isCrit,
      ownerId,
      enemyId: meta && meta.enemyId ? meta.enemyId : 0,
      _dmgSum: meta && meta.dmgAmount > 0 ? meta.dmgAmount : 0,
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
      const minGap = eff.type === 'lightning' ? 55 : 35;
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
    // 0.25초 버킷 합산으로 dpsEvents 배열 폭증 방지 (30초 창 = 최대 ~120개 유지)
    const bucketT = Math.floor((state.elapsed || 0) * 4) * 0.25;
    const evs = state.dpsEvents;
    if (evs.length > 0 && evs[evs.length - 1].t === bucketT) {
      evs[evs.length - 1].dmg += amount;
    } else {
      evs.push({ t: bucketT, dmg: amount });
      if (evs.length > 140) {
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
  const NON_CD_TIMER_KEYS = new Set(['rotaryAngle', 'rotaryCenterA', 'empStacks', 'orbBurstTimer']);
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
    let projSpeedMult = 1.0 + precLv * 0.10 + (tsEf.projSpeedAdd || 0);
    let projPierceAdd = (cs.projPierceAdd || 0) + (tsEf.projPierceAdd || 0);
    const meleeDmgMult = 1.0 + (cs.meleeDmgMult || 0) + meleeLv * 0.12 + (tsEf.meleeDmgAdd || 0);
    const meleeAreaMult = 1.0 + (cs.meleeAreaMult || 0) + meleeLv * 0.05;
    const meleeKnockMult = 1.0 + meleeLv * 0.05 + (tsEf.meleeKnockAdd || 0);
    const meleeLeech = cs.meleeLeech || 0;
    const summonDmgMult = 1.0 + (cs.summonDmgMult || 0) + sumOverLv * 0.10 + (tsEf.summonDmgAdd || 0);
    let summonCountAdd = Math.ceil(sumOverLv / 2);
    let summonCdMult = Math.max(0.55, 1 / (1 + sumOverLv * 0.08 + (tsEf.summonRateAdd || 0)));
    const burnDmgMult = 1.0 + (tsEf.burnDmgAdd || 0) + (state.evolutions && state.evolutions.aw_burn_inferno ? 0.30 : 0);
    const burnDurMult = 1.0 + (tsEf.burnDurAdd || 0) + (state.evolutions && state.evolutions.aw_burn_inferno ? 0.35 : 0);
    const slowBonusAdd = (tsEf.slowBonusAdd || 0) + (state.evolutions && state.evolutions.aw_slow_glacier ? 0.18 : 0);
    const iceStunCritAdd = (tsEf.iceStunCritAdd || 0) + (state.evolutions && state.evolutions.aw_slow_shatter ? 0.18 : 0);
    const shockDurMult = 1.0 + (tsEf.shockDurAdd || 0);
    const shockVulnAdd = (tsEf.shockVulnAdd || 0) + (state.evolutions && state.evolutions.aw_shock_vuln ? 0.20 : 0);
    const voltCdrAdd = tsEf.voltCdrAdd || 0;
    const poisonMaxStacksAdd = (tsEf.poisonMaxStacksAdd || 0) + (state.evolutions && state.evolutions.aw_poison_plague ? 3 : 0);
    const poisonSpreadOnKill = !!(tsEf.poisonSpreadOnKill || (state.evolutions && state.evolutions.aw_poison_plague));
    const reactionAreaMult = 1.0 + (tsEf.reactionAreaAdd || 0);
    const reactionIcdMult = tsEf.reactionIcdMult || 1.0;

    const frenzyDmgMax = frenzyLv * 0.12;
    const frenzyCritMax = frenzyLv * 0.03;
    let grazeRadiusMult = 1.0 + evadeLv * 0.16;
    const grazeSpeedBonus = evadeLv * 0.08;
    let grazeCdrBonus = evadeLv * 0.05;
    let grazeDmgBonus = 0;
    let grazeShieldRatio = 0;
    let lowHpDr = 0;
    const executeDmgBonus = execLv * 0.14;
    const executeThreshold = execLv > 0 ? (0.11 + execLv * 0.01) : 0; // Lv.1~5: 12% ~ 16%
    const executeCdRefund = execLv * 0.08;
    let shieldCdMult = 1.0;
    let reactionChainAdd = 0;

    let weaponSlots = CONFIG.WEAPON_SLOTS_BASE;
    let passiveSlots = CONFIG.PASSIVE_SLOTS_BASE;
    let elementSlots = CONFIG.ELEMENT_SLOTS_BASE || 2;
    let evoPassiveDiscount = 0;
    let evoDmgBonus = 0;
    let evoCdrMult = 1.0;

    let enemyHpMult = 1.0;
    let enemySpdMult = 1.0;
    let enemyDmgMult = 1.0;
    let spawnMult = diff.spawnMult;
    let maxHpMult = 1.0;

    // 보스/제단 유물 12종 효과 (기본 6/6 슬롯화 · 빌드 지향 유물 개편)
    if (rlv('relic_tactical_matrix') > 0) {
      const rm = rlv('relic_tactical_matrix');
      projPierceAdd += rm;
      projSpeedMult += rm * 0.20;
      summonCountAdd += rm;
      summonCdMult = Math.max(0.45, summonCdMult / (1 + rm * 0.15));
    }
    if (rlv('relic_phase_drive') > 0) {
      const rp = rlv('relic_phase_drive');
      moveSpeedMult += rp * 0.18;
      grazeRadiusMult += rp * 0.45;
      grazeCdrBonus += rp * 0.10;
      grazeDmgBonus += rp * 0.22;
      grazeShieldRatio += rp * 0.06;
    }
    if (rlv('relic_boss_slayer') > 0) {
      bossDmgMult += rlv('relic_boss_slayer') * 0.38;
      shieldDmgMult += rlv('relic_boss_slayer') * 0.38;
    }
    if (rlv('relic_evo_catalyst') > 0) {
      evoDmgBonus += 0.25 * rlv('relic_evo_catalyst');
      evoCdrMult = Math.max(0.70, 1 - 0.10 * rlv('relic_evo_catalyst'));
    }
    if (rlv('relic_vamp_heart') > 0) {
      const rv = rlv('relic_vamp_heart');
      maxHp += rv * 25;
      vampBonus += rv * 0.06;
      lowHpDr += rv * 0.12;
    }
    if (rlv('relic_reroll') > 0) {
      const rr = rlv('relic_reroll');
      xpMult += rr * 0.18;
      luck += rr * 0.35;
      critChance += rr * 0.08;
    }
    if (rlv('relic_overdrive') > 0) {
      areaMult += rlv('relic_overdrive') * 0.26;
      reactionDmgMult += rlv('relic_overdrive') * 0.32;
    }
    if (rlv('relic_overclock') > 0) {
      const ro = rlv('relic_overclock');
      skillCdMult -= ro * 0.24;
      skillPowerMult += ro * 0.25;
      feverGainMult += ro * 0.45;
      feverDuration += ro * 1.0;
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
    const cdrMult = Math.max(0.35, 1 - cdrAdd); // v3.0: 쿨타임 감소 하한 -65%
    const moveSpeed = CONFIG.PLAYER_BASE_SPEED * Math.max(0.65, moveSpeedMult);
    const pickupRadius = CONFIG.PLAYER_PICKUP_RADIUS * Math.max(0.5, pickupMult);
    maxHp = Math.max(45, Math.round(maxHp * Math.max(0.4, maxHpMult)));

    state.stats = {
      dmgMult,
      cdrMult,
      moveSpeed,
      maxHp,
      armorDr: Math.min(0.52, armorDr),
      critChance: Math.min(1.00, critChance),
      critMult,
      areaMult: Math.min(1.65, areaMult),
      statusMult,
      reactionDmgMult: Math.min(2.40, reactionDmgMult),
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
      grazeDmgBonus,
      grazeShieldRatio,
      lowHpDr,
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
      elementSlots,
      evoPassiveDiscount,
      evoDmgBonus,
      evoCdrMult,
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


  return {
    clamp,
    distSq,
    isLocalContext,
    rebuildEnemyGrid,
    ensureEnemyGrid,
    forEachEnemyNear,
    forEachEnemyNearRect,
    findNearestEnemy,
    spawnParticles,
    spawnDirectionalSparks,
    addFloatText,
    addEffect,
    swapPop,
    pointToSegDistSq,
    findPriorityTarget,
    applyCappedCdRefund,
    grantTempShield,
    getActivePlayers,
    getAlivePlayers,
    getPlayerById,
    findNearestAlivePlayer,
    flushPlayerContext,
    bindPlayerContext,
    playLocalSfx,
    shakeLocalCamera,
    withPlayerContext,
    recomputeTeamWorldMods,
    recordDamage,
    getAverageDps,
    getComboBuffs,
    getBerserkRatio,
    addFever,
    reduceAllWeaponCooldowns,
    getOcAreaMult,
    getOcCountAdd,
    getOcCdrMult,
    getOcPierceAdd,
    calcWeaponTagSets,
    recomputeStats,
    syncDrones,
    syncWisps,
    syncSentinels,
    syncBats
  };
})();