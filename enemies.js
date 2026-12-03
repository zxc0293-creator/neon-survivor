/* =========================================================
   NEON CORE SURVIVOR - Special Enemies & 6 Boss AI (enemies.js)
   window.CombatSystem 확장 모듈 (entities.js 이후 로드)
   ========================================================= */

(() => {
  const {
    CONFIG, DIFFICULTIES, CHAR_MAP, SKILL_MAP, UPGRADE_MAP, EVO_MAP,
    CURSE_MAP, ENEMIES, STATUS_META, REACTION_MAP, TAG_SET_BONUSES,
    getSourceTags
  } = window.GAME_DATA;
  const C = window.CombatSystem;
  const {
    addEffect, addFloatText, clamp, distSq, findNearestAlivePlayer,
    getActivePlayers, getAlivePlayers, pointToSegDistSq, spawnParticles,
    damagePlayer
  } = C;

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
              r: 4.8, dmg: e.dmg, life: 3.3, color: '#f472b6',
              fromSlowed: !!(e.status && e.status.slow > 0)
            });
          }
        } else {
          for (let k = 0; k < 8; k++) {
            const ba = a + (Math.PI * 2 * k) / 8;
            state.eBullets.push({
              x: e.x, y: e.y, vx: Math.cos(ba) * 195, vy: Math.sin(ba) * 195,
              r: 4.8, dmg: e.dmg, life: 3.4, color: '#fb7185',
              fromSlowed: !!(e.status && e.status.slow > 0)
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
      } else if (hz.type === 'nova_charge') {
        if (!hz.boss || hz.boss.dead) { state.bossHazards.splice(i, 1); continue; }
        hz.x = hz.boss.x;
        hz.y = hz.boss.y;
        hz.telegraph -= dt;
        if (hz.telegraph <= 0 && !hz.fired) {
          hz.fired = true;
          hz.life = 0.18;
          window.SoundEngine.play('boss');
          addEffect(state, { type: 'shockwave', x: hz.x, y: hz.y, r: hz.boss.r, maxR: hz.boss.r + 140, color: '#ff2a85', life: 0.34, maxLife: 0.34 });
          const count = 22;
          const gapHalf = 0.40;
          for (let w = 0; w < 2; w++) {
            const spd = w === 0 ? 215 : 270;
            const waveGap = hz.gapAngle + (w === 1 ? 0.30 : 0);
            for (let k = 0; k < count; k++) {
              if (state.eBullets.length >= 280) break;
              const a = (Math.PI * 2 * k) / count;
              let d1 = Math.atan2(Math.sin(a - waveGap), Math.cos(a - waveGap));
              let d2 = Math.atan2(Math.sin(a - (waveGap + Math.PI)), Math.cos(a - (waveGap + Math.PI)));
              if (Math.abs(d1) < gapHalf || Math.abs(d2) < gapHalf) continue;
              state.eBullets.push({
                x: hz.x, y: hz.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
                r: 5.5, dmg: hz.dmg, life: 4.0, color: w === 0 ? '#ff2a85' : '#ffd166',
                fromSlowed: !!(hz.owner && hz.owner.status && hz.owner.status.slow > 0)
              });
            }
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

    if ((boss.restTimer || 0) > 0) {
      boss.restTimer -= dt;
      // v7.26: 휴식 중에도 제자리 고정이 아닌 완만한 압박 이동 (0.35배속)
      const rdx = p.x - boss.x;
      const rdy = p.y - boss.y;
      const rDist = Math.hypot(rdx, rdy) || 1;
      if (rDist > boss.r + 36) {
        const slowM = (boss.status && boss.status.slow > 0) ? 0.65 : 1.0;
        const rSpd = (boss.spd || 92) * 0.35 * slowM;
        boss.x = clamp(boss.x + (rdx / rDist) * rSpd * dt, 44, CONFIG.WORLD_SIZE - 44);
        boss.y = clamp(boss.y + (rdy / rDist) * rSpd * dt, 44, CONFIG.WORLD_SIZE - 44);
      }
      return true;
    }

    if ((boss.chargeWindup || 0) > 0) {
      boss.chargeWindup -= dt;
      if (boss.chargeWindup <= 0) {
        boss.dashTime = 0.56;
        boss.dashMineCd = 0.14;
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
      if ((boss.dashQueue || 0) > 0) {
        boss.dashMineCd = (boss.dashMineCd || 0) - dt;
        if (boss.dashMineCd <= 0) {
          boss.dashMineCd = 0.18;
          state.bossHazards.push({
            type: 'meteor', x: boss.x, y: boss.y, r: 44,
            telegraph: 0.85, maxTelegraph: 0.85,
            detonated: false, dmg: boss.dmg * 0.90, life: 1.25
          });
        }
      }
      if (boss.dashTime <= 0 && (boss.dashQueue || 0) > 0) {
        boss.dashQueue--;
        if (boss.dashQueue > 0) {
          boss.chargeWindup = 0.52;
          boss.chargeAngle = Math.atan2(p.y - boss.y, p.x - boss.x);
        } else {
          boss.restTimer = 1.05;
        }
      }
      return true;
    }

    boss.patternCd = (boss.patternCd ?? 2.0) - dt;
    if (boss.patternCd > 0) {
      // v7.26: 패턴 쿨타임 중 플레이어를 향해 기본 추격 이동(걷기)
      const cdx = p.x - boss.x;
      const cdy = p.y - boss.y;
      const cDist = Math.hypot(cdx, cdy) || 1;
      if (cDist > boss.r + 28) {
        const slowM = (boss.status && boss.status.slow > 0) ? 0.65 : 1.0;
        const chaseMult = cDist > 260 ? 1.28 : 1.05;
        const cSpd = (boss.spd || 92) * chaseMult * slowM;
        boss.x = clamp(boss.x + (cdx / cDist) * cSpd * dt, 44, CONFIG.WORLD_SIZE - 44);
        boss.y = clamp(boss.y + (cdy / cDist) * cSpd * dt, 44, CONFIG.WORLD_SIZE - 44);
      }
      return true;
    }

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
          r: 5.5, dmg: bDmg, life: 4.0, color: boss.color === '#38bdf8' ? '#ff4d8d' : boss.color,
          fromSlowed: !!(boss.status && boss.status.slow > 0)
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
            r: 5.2, dmg: bDmg, life: 4.2, color: '#f97316',
            fromSlowed: !!(boss.status && boss.status.slow > 0)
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
          r: 5.5, dmg: bDmg, life: 3.5, color: '#ff2a85',
          fromSlowed: !!(boss.status && boss.status.slow > 0)
        });
      }
    } else if (pattern === 'telegraph_dash') {
      boss.dashQueue = 0;
      boss.chargeWindup = 0.65;
      boss.chargeAngle = Math.atan2(p.y - boss.y, p.x - boss.x);
    } else if (pattern === 'twin_dash') {
      boss.dashQueue = 2;
      boss.chargeWindup = 0.68;
      boss.chargeAngle = Math.atan2(p.y - boss.y, p.x - boss.x);
    } else if (pattern === 'shockwave_nova') {
      state.bossHazards.push({
        type: 'nova_charge', boss, x: boss.x, y: boss.y, r: boss.r + 40,
        telegraph: 0.85, maxTelegraph: 0.85,
        gapAngle: Math.atan2(p.y - boss.y, p.x - boss.x),
        fired: false, dmg: bDmg, life: 1.15
      });
    } else if (pattern === 'curtain_sweep') {
      const baseA = Math.atan2(p.y - boss.y, p.x - boss.x);
      const count = 11;
      for (let w = 0; w < 2; w++) {
        const spd = w === 0 ? 155 : 265;
        const col = w === 0 ? '#f97316' : '#38bdf8';
        for (let i = 0; i < count; i++) {
          if (state.eBullets.length >= 260) break;
          const a = baseA + (i - (count - 1) / 2) * 0.24 + (w === 1 ? 0.12 : 0);
          state.eBullets.push({
            x: boss.x, y: boss.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            r: 5.2, dmg: bDmg, life: 4.0, color: col,
            fromSlowed: !!(boss.status && boss.status.slow > 0)
          });
        }
      }
    } else if (pattern === 'meteor_cross') {
      const vx = p.vx || 0;
      const vy = p.vy || 0;
      const moveA = Math.hypot(vx, vy) > 15 ? Math.atan2(vy, vx) : Math.atan2(p.y - boss.y, p.x - boss.x);
      for (let i = 0; i < 4; i++) {
        const ahead = i < 3 ? (i * 95) : 140;
        const sideAng = i === 3 ? (moveA + Math.PI * 0.5) : moveA;
        state.bossHazards.push({
          type: 'meteor',
          x: clamp(p.x + Math.cos(sideAng) * ahead, 60, CONFIG.WORLD_SIZE - 60),
          y: clamp(p.y + Math.sin(sideAng) * ahead, 60, CONFIG.WORLD_SIZE - 60),
          r: 68, telegraph: 0.95 + i * 0.18, maxTelegraph: 0.95 + i * 0.18,
          detonated: false, dmg: boss.dmg * 1.05, life: 1.45 + i * 0.18
        });
      }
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


  Object.assign(C, {
    updateSpecialEnemyAI,
    updateBossHazards,
    triggerBossPhaseTransition,
    updateBossAI
  });
})();