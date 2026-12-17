/* =========================================================
   NEON CORE SURVIVOR - Wave Spawner, Bosses & Biome Hazards (spawner.js)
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
  const getCoopScale = (...a) => App.getCoopScale(...a);
  const getLocalPlayer = (...a) => App.getLocalPlayer(...a);
  const handleHostNetEvent = (...a) => App.handleHostNetEvent(...a);
  const showBanner = (...a) => App.showBanner(...a);

  // =========================================================
  // 지수 스폰 · 웨이브 · 6보스 · 필드 포드/제단 · 바이옴 기믹
  // =========================================================
  function pickSpawnPos(minDist = 580, maxDist = 860, opts = {}) {
    const alive = Combat.getAlivePlayers(App.state);
    const p = alive.length > 0 ? alive[Math.floor(Math.random() * alive.length)] : getLocalPlayer(App.state);
    const allowFront = !!(opts && opts.allowFront);

    let effMin = minDist;
    let effMax = maxDist;
    if (!allowFront && App.state && App.state.camera && App.state.camera.zoom > 0) {
      const halfW = (App.state.camera.w / App.state.camera.zoom) * 0.5;
      const halfH = (App.state.camera.h / App.state.camera.zoom) * 0.5;
      const viewDiag = Math.hypot(halfW, halfH);
      effMin = Math.max(minDist, Math.min(720, Math.round(viewDiag * 0.82)));
      effMax = Math.max(maxDist, effMin + 240);
    }

    const speed = Math.hypot(p.vx || 0, p.vy || 0);
    const avoidFront = !allowFront && speed > 18;
    const moveAngle = avoidFront ? Math.atan2(p.vy, p.vx) : 0;
    const FRONT_EXCLUDE_HALF = (55 * Math.PI) / 180; // 전방 ±55° (총 110°) 스폰 제외
    const arcSpan = Math.PI * 2 - FRONT_EXCLUDE_HALF * 2;
    const safeMinTarget = Math.min(effMin * 0.85, 510);
    const safeMinOther = 420;

    let bestPos = null;
    let bestScore = -1;

    for (let attempt = 0; attempt < 8; attempt++) {
      const angle = avoidFront
        ? (moveAngle + FRONT_EXCLUDE_HALF + Math.random() * arcSpan)
        : (Math.random() * Math.PI * 2);
      const dist = effMin + Math.random() * (effMax - effMin);
      const cx = clamp(p.x + Math.cos(angle) * dist, 42, CONFIG.WORLD_SIZE - 42);
      const cy = clamp(p.y + Math.sin(angle) * dist, 42, CONFIG.WORLD_SIZE - 42);

      // 모든 생존 플레이어와의 최소 거리 및 경계 클램프 후 전방 침범 검증
      let minPlayerD = Infinity;
      let valid = true;
      for (let i = 0; i < alive.length; i++) {
        const pl = alive[i];
        const d = Math.hypot(cx - pl.x, cy - pl.y);
        if (d < minPlayerD) minPlayerD = d;
        const reqD = pl === p ? safeMinTarget : safeMinOther;
        if (d < reqD) valid = false;
      }
      if (valid && avoidFront) {
        let diff = Math.atan2(cy - p.y, cx - p.x) - moveAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) < FRONT_EXCLUDE_HALF * 0.85) valid = false;
      }

      if (valid) return { x: cx, y: cy };
      if (minPlayerD > bestScore) {
        bestScore = minPlayerD;
        bestPos = { x: cx, y: cy };
      }
    }

    return bestPos || {
      x: clamp(p.x - (p.facingX || 1) * effMin, 42, CONFIG.WORLD_SIZE - 42),
      y: clamp(p.y - (p.facingY || 0) * effMin, 42, CONFIG.WORLD_SIZE - 42)
    };
  }

  function spawnEnemy(typeKey, forcePos = null, extraFlags = {}) {
    const coopSc = getCoopScale(App.state);
    const maxCap = Math.round(CONFIG.MAX_ENEMIES * coopSc.maxEnemies);
    if (!extraFlags.ignoreCap && App.state.enemies.length >= maxCap) return null;
    const def = ENEMIES[typeKey] || ENEMIES.basic;
    const pos = forcePos || pickSpawnPos();
    const scale = getTimeScaling(App.state.stageElapsed ?? App.state.elapsed, App.state.diffId, App.state.stage);
    const worldMods = App.state.teamWorldMods || App.state.stats;

    const hp = Math.round(def.hp * scale.hpMult * worldMods.enemyHpMult * coopSc.enemyHp);
    const shield = def.shieldRatio ? Math.round(hp * def.shieldRatio) : 0;

    const e = {
      eid: (App.state.nextEntityId = (App.state.nextEntityId || 1) + 1),
      type: typeKey,
      x: pos.x, y: pos.y,
      r: def.r, hp, maxHp: hp, shield, maxShield: shield,
      spd: def.spd * scale.spdMult * worldMods.enemySpdMult,
      dmg: Math.round(def.dmg * scale.dmgMult * worldMods.enemyDmgMult),
      xp: Math.round(def.xp * 0.90) + Math.floor(App.state.stage * 0.38),
      color: def.color, shape: def.shape, ai: def.ai || null,
      isElite: !!def.isElite,
      shootCd: def.shootCd ? def.shootCd * (0.65 + Math.random() * 0.6) : 0,
      chargeCd: def.chargeCd ? def.chargeCd * (0.6 + Math.random() * 0.6) : 0,
      hitFlash: 0, hitScale: 1, orbCd: 0, invulnTimer: 0,
      status: {}, reactCd: {},
      ...extraFlags
    };
    App.state.enemies.push(e);
    return e;
  }

  function spawnDeathVisuals(e) {
    // 바닥 네온 그을음 데칼
    if (App.state.decals.length >= 28) App.state.decals.shift();
    App.state.decals.push({
      x: e.x, y: e.y,
      r: e.isBoss ? e.r * 1.9 : e.r * 1.15,
      color: e.color,
      life: e.isBoss ? 6.5 : 2.8,
      maxLife: e.isBoss ? 6.5 : 2.8,
      isBoss: !!e.isBoss
    });

    // 회전하는 기하학 파편 추가
    if (App.state.particles.length < 260) {
      const shardCount = e.isBoss ? 14 : (e.isElite ? 6 : 3);
      for (let k = 0; k < shardCount; k++) {
        const a = Math.random() * Math.PI * 2;
        const sp = (e.isBoss ? 120 : 80) + Math.random() * 140;
        App.state.particles.push({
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
    if (App.state.fieldObjects.length >= 2) return;
    const isAltar = App.state.stage >= 5 && Math.random() < 0.36;
    const pos = pickSpawnPos(440, 680, { allowFront: true });
    App.state.fieldObjects.push({
      type: isAltar ? 'red_altar' : 'supply_pod',
      x: pos.x, y: pos.y,
      r: 56,
      progress: 0,
      required: isAltar ? 2.0 : 3.0,
      life: 48
    });
    const foMsg = isAltar
      ? '🔴 붉은 오버클럭 제단 출현! (엘리트 토벌 시 유물 보상)'
      : '📡 보급 포드 투하! 원 안에서 3초 해킹 시 대량 보상!';
    const foKind = isAltar ? 'boss' : '';
    showBanner(foMsg, foKind);
    if (App.state.isCoop && App.state.isHost) {
      handleHostNetEvent({ t: 'banner', msg: foMsg, kind: foKind });
    }
  }

  function triggerXpAmpLevelBonus() {
    if (!App.state) return;
    const alive = Combat.getAlivePlayers(App.state);
    for (const pl of alive) {
      const st = pl.stats || {};
      const dmgBoost = st.xpOverchargeDmg || 0;
      const spdBoost = st.xpOverchargeSpd || 0;
      if (dmgBoost <= 0 && spdBoost <= 0) continue;
      pl.xpOverchargeTimer = 6.0;
      Combat.addEffect(App.state, {
        type: 'ring', x: pl.x, y: pl.y, r: 14, maxR: 88,
        color: '#38bdf8', life: 0.34, maxLife: 0.34
      });
      const label = `💎 OVERCHARGE ATK+${Math.round(dmgBoost * 100)}% · SPD+${Math.round(spdBoost * 100)}%`;
      Combat.addFloatText(App.state, pl.x, pl.y - 24, label, '#7dd3fc', 13, true, { ownerId: pl.id });
    }
  }

  function updateFieldObjects(dt) {
    const alive = Combat.getAlivePlayers(App.state);
    for (let i = App.state.fieldObjects.length - 1; i >= 0; i--) {
      const fo = App.state.fieldObjects[i];
      fo.life -= dt;
      if (fo.life <= 0) {
        App.state.fieldObjects.splice(i, 1);
        continue;
      }

      let insideCount = 0;
      for (let pi = 0; pi < alive.length; pi++) {
        if (distSq(alive[pi].x, alive[pi].y, fo.x, fo.y) <= fo.r * fo.r) insideCount++;
      }
      if (insideCount > 0) {
        fo.progress += dt * (insideCount >= 2 ? 1.5 : 1.0);
        if (fo.progress >= fo.required) {
          App.state.fieldObjects.splice(i, 1);
          if (fo.type === 'supply_pod') {
            for (const pl of alive) {
              const heal = Math.round(pl.maxHp * 0.30);
              pl.hp = Math.min(pl.maxHp, pl.hp + heal);
            }
            for (const g of App.state.gems) g.magnetized = true;
            App.state.level++;
            App.state.pendingLevelUps++;
            triggerXpAmpLevelBonus();
            Sound.play('evolution');
            Combat.addEffect(App.state, { type: 'shockwave', x: fo.x, y: fo.y, r: 16, maxR: 180, color: '#00f0ff', life: 0.4, maxLife: 0.4 });
            const msg = '📡 보급 포드 해킹 완료! 체력 회복 + 전체 자석 + 무료 강화!';
            showBanner(msg, 'evo');
            if (App.state.isCoop && App.state.isHost) handleHostNetEvent({ t: 'banner', msg, kind: 'evo' });
          } else {
            Sound.play('boss');
            Combat.addEffect(App.state, { type: 'shockwave', x: fo.x, y: fo.y, r: 16, maxR: 220, color: '#ff3b5c', life: 0.45, maxLife: 0.45 });
            for (let k = 0; k < 2; k++) {
              const a = (Math.PI * 2 * k) / 2;
              spawnEnemy('elite', { x: clamp(fo.x + Math.cos(a) * 140, 40, CONFIG.WORLD_SIZE - 40), y: clamp(fo.y + Math.sin(a) * 140, 40, CONFIG.WORLD_SIZE - 40) }, { altarElite: true, ignoreCap: true });
            }
            for (let k = 0; k < 2; k++) {
              const a = (Math.PI * 2 * k) / 2 + Math.PI * 0.5;
              spawnEnemy('shielder', { x: clamp(fo.x + Math.cos(a) * 120, 40, CONFIG.WORLD_SIZE - 40), y: clamp(fo.y + Math.sin(a) * 120, 40, CONFIG.WORLD_SIZE - 40) }, { ignoreCap: true });
            }
            const msg = '🔴 붉은 제단 각성! 소환된 엘리트를 모두 처치하면 유물 획득!';
            showBanner(msg, 'boss');
            if (App.state.isCoop && App.state.isHost) handleHostNetEvent({ t: 'banner', msg, kind: 'boss' });
          }
        }
      } else if (fo.progress > 0) {
        fo.progress = Math.max(0, fo.progress - dt * 0.5);
      }
    }
  }

  function updateBiomeGimmick(dt, timeStopped) {
    if (timeStopped) return;
    const g = App.state.biome.gimmick;
    const alive = Combat.getAlivePlayers(App.state);
    if (!alive.length) return;
    const pickTarget = () => alive[Math.floor(Math.random() * alive.length)];

    if (g === 'volt_strikes') {
      App.state.biomeGimmickTimer -= dt;
      if (App.state.biomeGimmickTimer <= 0) {
        App.state.biomeGimmickTimer = 3.8;
        const tp = pickTarget();
        const a = Math.random() * Math.PI * 2;
        const d = 60 + Math.random() * 190;
        App.state.biomeHazards.push({
          type: 'volt_strike',
          x: clamp(tp.x + Math.cos(a) * d, 50, CONFIG.WORLD_SIZE - 50),
          y: clamp(tp.y + Math.sin(a) * d, 50, CONFIG.WORLD_SIZE - 50),
          r: 64, telegraph: 1.15, maxTelegraph: 1.15, life: 1.35
        });
      }
    } else if (g === 'toxic_mist') {
      App.state.biomeGimmickTimer -= dt;
      if (App.state.biomeGimmickTimer <= 0) {
        App.state.biomeGimmickTimer = 5.4;
        const tp = pickTarget();
        const a = Math.random() * Math.PI * 2;
        const d = 100 + Math.random() * 240;
        App.state.biomeHazards.push({
          type: 'toxic_mist',
          x: clamp(tp.x + Math.cos(a) * d, 70, CONFIG.WORLD_SIZE - 70),
          y: clamp(tp.y + Math.sin(a) * d, 70, CONFIG.WORLD_SIZE - 70),
          r: 95, tickTimer: 0, life: 7.2, maxLife: 7.2
        });
      }
    } else if (g === 'gravity_pulse') {
      App.state.biomeGimmickTimer -= dt;
      if (App.state.biomeGimmickTimer <= 0) {
        App.state.biomeGimmickTimer = 6.5;
        const tp = pickTarget();
        const a = Math.random() * Math.PI * 2;
        const d = 110 + Math.random() * 150;
        App.state.biomeHazards.push({
          type: 'grav_ripple',
          x: clamp(tp.x + Math.cos(a) * d, 80, CONFIG.WORLD_SIZE - 80),
          y: clamp(tp.y + Math.sin(a) * d, 80, CONFIG.WORLD_SIZE - 80),
          r: 170, life: 3.4, maxLife: 3.4
        });
      }
    }

    for (let i = App.state.biomeHazards.length - 1; i >= 0; i--) {
      const hz = App.state.biomeHazards[i];
      hz.life -= dt;
      if (hz.life <= 0) { App.state.biomeHazards.splice(i, 1); continue; }

      if (hz.type === 'volt_strike') {
        hz.telegraph -= dt;
        if (hz.telegraph <= 0 && !hz.detonated) {
          hz.detonated = true;
          hz.life = 0.22;
          Sound.play('thunder');
          Combat.addEffect(App.state, { type: 'thunder', x: hz.x, y: hz.y, r: hz.r, life: 0.28, maxLife: 0.28 });
          for (const pl of alive) {
            if (distSq(pl.x, pl.y, hz.x, hz.y) <= (hz.r + pl.r) * (hz.r + pl.r)) {
              Combat.damagePlayer(App.state, 16 + App.state.stage * 0.4, pl);
            }
          }
          Combat.forEachEnemyNear(App.state, hz.x, hz.y, hz.r, (e) => {
            if (distSq(hz.x, hz.y, e.x, e.y) <= hz.r * hz.r) {
              Combat.damageEnemy(App.state, e, 55 + App.state.level * 5, {
                source: 'biome_hazard', color: '#facc15',
                forceStatus: 'shock', statusExtra: { dmg: 18 * App.state.stats.dmgMult }
              });
            }
          });
        }
      } else if (hz.type === 'toxic_mist') {
        hz.tickTimer -= dt;
        if (hz.tickTimer <= 0) {
          hz.tickTimer = 0.55;
          for (const pl of alive) {
            if (distSq(pl.x, pl.y, hz.x, hz.y) <= hz.r * hz.r) {
              Combat.damagePlayer(App.state, 6 + App.state.stage * 0.15, pl);
            }
          }
          Combat.forEachEnemyNear(App.state, hz.x, hz.y, hz.r, (e) => {
            if (distSq(hz.x, hz.y, e.x, e.y) <= hz.r * hz.r) {
              Combat.applyStatus(App.state, e, 'poison', 3.5, { dps: 12 * App.state.stats.dmgMult });
            }
          });
        }
      } else if (hz.type === 'grav_ripple') {
        for (const pl of alive) {
          const d2 = distSq(pl.x, pl.y, hz.x, hz.y);
          if (d2 <= hz.r * hz.r) {
            const d = Math.sqrt(d2) || 1;
            pl.x = clamp(pl.x + ((hz.x - pl.x) / d) * 62 * dt, pl.r + 8, CONFIG.WORLD_SIZE - pl.r - 8);
            pl.y = clamp(pl.y + ((hz.y - pl.y) / d) * 62 * dt, pl.r + 8, CONFIG.WORLD_SIZE - pl.r - 8);
          }
        }
        const hr2 = hz.r * hz.r;
        Combat.forEachEnemyNear(App.state, hz.x, hz.y, hz.r, (e) => {
          if (!e.isBoss) {
            const d2 = distSq(hz.x, hz.y, e.x, e.y);
            if (d2 <= hr2) {
              const d = Math.sqrt(d2) || 1;
              e.x += ((hz.x - e.x) / d) * 80 * dt;
              e.y += ((hz.y - e.y) / d) * 80 * dt;
            }
          }
        });
      }
    }
  }

  function triggerWaveEvent() {
    const eligible = WAVE_EVENTS.filter(ev => App.state.stage >= ev.minStage);
    if (!eligible.length) return;

    const ev = eligible[App.state.waveEventIndex % eligible.length];
    App.state.waveEventIndex++;
    showBanner(ev.banner, 'wave');
    Sound.play('boss');
    if (App.state.isCoop && App.state.isHost) {
      handleHostNetEvent({ t: 'banner', msg: ev.banner, kind: 'wave' });
    }

    const aliveWave = Combat.getAlivePlayers(App.state);
    const p = aliveWave.length > 0 ? aliveWave[Math.floor(Math.random() * aliveWave.length)] : App.state.player;
    const count = ev.count + Math.floor(App.state.stage / 15) * 2;

    if (ev.pattern === 'ring') {
      const moving = Math.hypot(p.vx || 0, p.vy || 0) > 18;
      const moveA = moving ? Math.atan2(p.vy, p.vx) : 0;
      const frontGap = (40 * Math.PI) / 180; // 이동 전방 ±40° 탈출구 개방
      const span = moving ? (Math.PI * 2 - frontGap * 2) : Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const frac = moving ? (count > 1 ? i / (count - 1) : 0.5) : (i / count);
        const a = moving ? (moveA + frontGap + frac * span) : (frac * Math.PI * 2);
        const r = 640 + (i % 2) * 40;
        spawnEnemy(ev.enemyType, {
          x: clamp(p.x + Math.cos(a) * r, 36, CONFIG.WORLD_SIZE - 36),
          y: clamp(p.y + Math.sin(a) * r, 36, CONFIG.WORLD_SIZE - 36)
        });
      }
    } else if (ev.pattern === 'flank') {
      const baseA = Math.hypot(p.vx || 0, p.vy || 0) > 18
        ? Math.atan2(p.vy, p.vx)
        : Math.atan2(p.facingY || 0, p.facingX || 1);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        const a = baseA + side * (Math.PI * 0.58 + (Math.random() - 0.5) * 0.55);
        spawnEnemy(ev.enemyType, {
          x: clamp(p.x + Math.cos(a) * 650, 36, CONFIG.WORLD_SIZE - 36),
          y: clamp(p.y + Math.sin(a) * 650, 36, CONFIG.WORLD_SIZE - 36)
        });
      }
    } else if (ev.pattern === 'squad') {
      const sqPos = pickSpawnPos(600, 740);
      const cx = clamp(sqPos.x, 80, CONFIG.WORLD_SIZE - 80);
      const cy = clamp(sqPos.y, 80, CONFIG.WORLD_SIZE - 80);
      const sqCount = Math.min(6, count);
      for (let i = 0; i < sqCount; i++) {
        const a = (Math.PI * 2 * i) / sqCount;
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
    return App.state.enemies.some(e => e.isBoss && !e.dead);
  }

  function spawnWave(dt) {
    // 보스전 1:1 집중 모드: 보스 생존 중 일반 잡몹·엘리트·웨이브·신규 필드 오브젝트 리스폰 정지
    if (hasActiveBoss()) return;

    App.state.spawnTimer -= dt;
    if (App.state.spawnTimer <= 0) {
      const coopSc = getCoopScale(App.state);
      const worldMods = App.state.teamWorldMods || App.state.stats;
      const earlyBoost = App.state.stage <= 35 ? 0.72 : 0.82;
      const baseInterval = Math.max(0.13, (0.56 - App.state.stage * 0.013) * earlyBoost);
      App.state.spawnTimer = baseInterval / (worldMods.spawnMult * coopSc.spawnRate);

      const batch = Math.min(13, 4 + Math.floor(App.state.stage / 5));
      const st = App.state.stage;
      // 스테이지 해금 적 기반 가중치 풀 (v7.21: ST.37+ 일반 드론 비중 축소 + 특수 편대 조합 강화)
      const weights = [
        ['basic', st < 4 ? 42 : (st < 9 ? 22 : (st >= 37 ? 5 : 12))],
        ...(st >= 2 ? [['runner', st < 5 ? 26 : (st >= 37 ? 11 : 14)]] : []),
        ...(st >= 3 ? [['tank', 13]] : []),
        ...(st >= 4 ? [['shooter', 13]] : []),
        ...(st >= 5 ? [['charger', st >= 37 ? 16 : 12]] : []),
        ...(st >= 6 ? [['splitter', 11]] : []),
        ...(st >= 7 ? [['shielder', st >= 37 ? 16 : 12]] : []),
        ...(st >= 9 ? [['barrage', st >= 37 ? 16 : 11]] : []),
        ...(st >= 11 ? [['hydra', st >= 37 ? 14 : 11]] : [])
      ];
      let totalW = 0;
      for (let wi = 0; wi < weights.length; wi++) totalW += weights[wi][1];

      // 중후반 전술 편대 스폰 (ST.24+): 실드가디언+탄막포격기 호위 편대 또는 돌진기 다수 동시 출현
      if (st >= 24 && Math.random() < (st >= 37 ? 0.32 : 0.22)) {
        const sqPos = pickSpawnPos(560, 740);
        if (Math.random() < 0.55) {
          spawnEnemy('shielder', { x: sqPos.x, y: sqPos.y });
          spawnEnemy('barrage', { x: clamp(sqPos.x + 36, 40, CONFIG.WORLD_SIZE - 40), y: clamp(sqPos.y - 24, 40, CONFIG.WORLD_SIZE - 40) });
          spawnEnemy('barrage', { x: clamp(sqPos.x - 36, 40, CONFIG.WORLD_SIZE - 40), y: clamp(sqPos.y + 24, 40, CONFIG.WORLD_SIZE - 40) });
        } else {
          for (let ci = 0; ci < 3; ci++) {
            const ca = (Math.PI * 2 * ci) / 3;
            spawnEnemy('charger', {
              x: clamp(sqPos.x + Math.cos(ca) * 44, 40, CONFIG.WORLD_SIZE - 40),
              y: clamp(sqPos.y + Math.sin(ca) * 44, 40, CONFIG.WORLD_SIZE - 40)
            });
          }
        }
      }

      for (let i = 0; i < batch; i++) {
        let r = Math.random() * totalW;
        let type = 'basic';
        for (let wi = 0; wi < weights.length; wi++) {
          r -= weights[wi][1];
          if (r <= 0) { type = weights[wi][0]; break; }
        }
        spawnEnemy(type);
      }
    }

    App.state.eliteTimer -= dt;
    if (App.state.eliteTimer <= 0) {
      App.state.eliteTimer = Math.max(6.5, 13.5 - App.state.stage * 0.15);
      spawnEnemy('elite');
      if (App.state.stage >= 25 && Math.random() < Math.min(0.65, 0.25 + (App.state.stage - 25) * 0.01)) {
        spawnEnemy('elite');
      }
    }

    App.state.waveEventTimer -= dt;
    if (App.state.waveEventTimer <= 0) {
      App.state.waveEventTimer = CONFIG.WAVE_EVENT_INTERVAL;
      triggerWaveEvent();
    }

    App.state.fieldObjTimer -= dt;
    if (App.state.fieldObjTimer <= 0) {
      App.state.fieldObjTimer = CONFIG.FIELD_OBJECT_INTERVAL;
      spawnFieldObject();
    }
  }

  function spawnBossForStage(stageNum) {
    const isHidden = !!(App.state.endless && stageNum === (CONFIG.HIDDEN_BOSS_STAGE || 80) && HIDDEN_BOSS);
    const idx = Math.floor(stageNum / CONFIG.BOSS_INTERVAL) - 1;
    const def = isHidden ? HIDDEN_BOSS : BOSSES[idx % BOSSES.length];
    const loopTier = isHidden ? 1 : (Math.floor(idx / BOSSES.length) + 1);
    const tierSuffix = (!isHidden && loopTier > 1) ? ` Mk.${loopTier}` : '';
    const pos = pickSpawnPos(480, 620, { allowFront: true });

    const scale = getTimeScaling(App.state.stageElapsed ?? App.state.elapsed, App.state.diffId, App.state.stage);
    const coopSc = getCoopScale(App.state);
    const worldMods = App.state.teamWorldMods || App.state.stats;
    // v7.2 밸런스: 엔드리스 70층+ 보스가 순환 첫 보스(센티넬 2,700 × 1.42)로 급락해 60층 최종 보스(21,500)의 1/10이 되던 문제 → 순환 최종 보스 HP 기준 +18%/구간 바닥값 보장
    const tierBaseHp = def.baseHp * Math.pow(1.42, loopTier - 1);
    const lastBossDef = BOSSES[BOSSES.length - 1];
    const endlessFloorHp = (!isHidden && loopTier >= 2) ? lastBossDef.baseHp * (1 + 0.18 * (idx - (BOSSES.length - 1))) : 0;
    const baseHp = Math.round(Math.max(tierBaseHp, endlessFloorHp) * (0.75 + scale.bossHpMult * 0.45) * worldMods.enemyHpMult * coopSc.enemyHp);

    const avgDps = Combat.getAverageDps(App.state);
    const maxPhase = def.maxPhase || 1;
    // 다중 페이즈 보스는 페이즈별 HP 리필을 고려해 1페이즈 기준 시간 조정
    const dpsTargetSec = isHidden
      ? CONFIG.BOSS_TARGET_FIGHT_SEC * 0.72
      : (def.isFinal && stageNum === CONFIG.FINAL_STAGE
        ? CONFIG.BOSS_TARGET_FIGHT_SEC * 0.78
        : CONFIG.BOSS_TARGET_FIGHT_SEC);
    const dpsHp = Math.round(avgDps * CONFIG.BOSS_DPS_WEIGHT * dpsTargetSec * (App.state.diffId === 'hard' ? 1.25 : 1.0));
    // v7.26: ST.10·20 보스는 고정 HP에 가깝게 유지 (최대 baseHp × 1.18), 이후는 2.1배 상한 캡 적용
    const capMult = stageNum <= 20 ? 1.18 : CONFIG.BOSS_HP_CAP_MULT;
    const maxHpCap = Math.round(baseHp * capMult);
    const rawFinalHp = clamp(Math.max(baseHp, dpsHp), baseHp, maxHpCap);
    const initShieldRatio = Array.isArray(def.phaseShieldRatios) ? (def.phaseShieldRatios[0] || 0) : (def.shieldRatio || 0);
    const finalHp = initShieldRatio > 0 ? Math.round(rawFinalHp / (1 + initShieldRatio * 0.55)) : rawFinalHp;
    const shield = initShieldRatio > 0 ? Math.round(finalHp * initShieldRatio) : 0;

    // v6.991 보스 전용 적응형 장갑 & 폭딜 소프트 감쇠 수치
    const stageTier = Math.max(0, Math.floor(stageNum / CONFIG.BOSS_INTERVAL) - 1);
    const rawBossArmor = (CONFIG.BOSS_ARMOR_BASE ?? 0.18) + stageTier * (CONFIG.BOSS_ARMOR_PER_10ST ?? 0.045);
    const bossArmor = isHidden
      ? (CONFIG.BOSS_ARMOR_CAP ?? 0.48)
      : Math.min(CONFIG.BOSS_ARMOR_CAP ?? 0.48, rawBossArmor);
    const burstCapRatio = isHidden ? 0.085 : (def.isFinal ? 0.09 : (CONFIG.BOSS_BURST_CAP_RATIO ?? 0.095));

    const boss = {
      eid: (App.state.nextEntityId = (App.state.nextEntityId || 1) + 1),
      type: 'boss',
      isBoss: true,
      isFinal: !!def.isFinal && stageNum === CONFIG.FINAL_STAGE,
      isHiddenBoss: isHidden,
      bossStage: stageNum,
      name: `${def.name}${tierSuffix}`,
      x: pos.x, y: pos.y, r: def.r,
      hp: finalHp, maxHp: finalHp, shield, maxShield: shield,
      phase: 1,
      maxPhase,
      phaseBaseHp: finalHp,
      phaseHpMults: def.phaseHpMults ? [...def.phaseHpMults] : [1.0],
      phaseShieldRatios: def.phaseShieldRatios ? [...def.phaseShieldRatios] : [initShieldRatio],
      phaseColors: def.phaseColors ? [...def.phaseColors] : null,
      bossArmor,
      burstCapRatio,
      shieldRegenCount: 0,
      shieldRegenRatio: def.shieldRegenRatio ?? CONFIG.BOSS_SHIELD_REGEN_RATIO,
      maxShieldRegens: def.maxShieldRegens ?? CONFIG.BOSS_SHIELD_REGEN_MAX,
      spd: def.spd * Math.min(1.5, scale.spdMult) * worldMods.enemySpdMult,
      dmg: Math.round(def.dmg * (0.75 + scale.dmgMult * 0.35) * worldMods.enemyDmgMult),
      xp: isHidden ? 1500 : (340 + idx * 150),
      color: def.color,
      hasSatellites: !!def.hasSatellites,
      satelliteCount: def.satelliteCount || 4,
      satellites: [],
      patterns: [...def.patterns],
      phase2Patterns: def.phase2Patterns ? [...def.phase2Patterns] : null,
      phase3Patterns: def.phase3Patterns ? [...def.phase3Patterns] : null,
      phase2: false,
      phase3: false,
      patternIdx: 0, patternCd: 1.5,
      hitFlash: 0, hitScale: 1, orbCd: 0,
      status: {}, reactCd: {}
    };

    App.state.enemies.push(boss);
    App.state.bossIntroArrowTimer = isHidden ? 3.0 : 2.2;
    Sound.setBgmMode('boss');
    Sound.play('boss');
    App.state.camera.shake = isHidden ? 26 : (boss.isFinal ? 20 : 14);
    const bossBanner = isHidden
      ? `☠ HIDDEN FINAL BOSS // ${boss.name} 강림! (3 PHASE) ☠`
      : (boss.isFinal
        ? `⚠ FINAL BOSS // ${boss.name} 강림! (2 PHASE) ⚠`
        : `⚠ STAGE ${stageNum} BOSS // ${boss.name} 출현!`);
    showBanner(bossBanner, 'boss');
    if (App.state.isCoop && App.state.isHost) {
      handleHostNetEvent({ t: 'boss_spawn', name: boss.name, stage: stageNum, isFinal: (boss.isFinal || isHidden) ? 1 : 0, isHidden: isHidden ? 1 : 0, msg: bossBanner });
    }
  }


  Object.assign(App, {
    pickSpawnPos,
    spawnEnemy,
    spawnDeathVisuals,
    spawnFieldObject,
    triggerXpAmpLevelBonus,
    updateFieldObjects,
    updateBiomeGimmick,
    triggerWaveEvent,
    hasActiveBoss,
    spawnWave,
    spawnBossForStage
  });
})();