/* =========================================================
   NEON CORE SURVIVOR - Active Skills & 36 Weapons / 72 Evolutions (weapons.js)
   window.CombatSystem 확장 모듈 (reactions.js 이후 로드)
   ========================================================= */

(() => {
  const {
    CONFIG, DIFFICULTIES, CHAR_MAP, SKILL_MAP, UPGRADE_MAP, EVO_MAP,
    CURSE_MAP, ENEMIES, STATUS_META, REACTION_MAP, TAG_SET_BONUSES,
    getSourceTags
  } = window.GAME_DATA;
  const C = window.CombatSystem;
  const {
    addEffect, addFever, addFloatText, clamp, distSq, findNearestEnemy,
    findPriorityTarget, forEachEnemyNear, getAlivePlayers, getBerserkRatio,
    getComboBuffs, getOcAreaMult, getOcCdrMult, getOcCountAdd, getOcPierceAdd,
    isLocalContext, playLocalSfx, pointToSegDistSq, rebuildEnemyGrid,
    shakeLocalCamera, spawnDirectionalSparks, spawnParticles, withPlayerContext,
    applyStatus, damageEnemy, triggerElementalReaction
  } = C;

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
      // 5) 중력 붕괴: 3.0초 지속 대형 중력 특이점 (일반 적 흡인 + 표식 + 종료 폭발 · 탄환 제거 및 보스 감속 제거)
      const target = findNearestEnemy(state, ox, oy, 420 * scale);
      const cx = target ? target.x : clamp(ox + (p.facingX || 1) * 140 * scale, 60, CONFIG.WORLD_SIZE - 60);
      const cy = target ? target.y : clamp(oy + (p.facingY || 0) * 140 * scale, 60, CONFIG.WORLD_SIZE - 60);
      const pullR = 240 * area;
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
            if (!e.isBoss && (e.shield || 0) <= 0) {
              applyStatus(state, e, 'stun', isMirror ? 0.9 : 1.5);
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
      ? Math.max(1, 1 + multiLv) + ocCount
      : (isMinigun ? (5 + multiLv + ocCount) : (isFluxSplit ? (3 + multiLv + ocCount) : (1 + multiLv + ocCount)));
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
          applyStatus(state, e, 'shock', 3.4, { source: src, dmg: (isEvo ? 30 : 18) * state.stats.dmgMult });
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
          applyStatus(state, e, 'shock', 3.0, { source: src, dmg: (isEvo ? 28 : 16) * state.stats.dmgMult });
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
    // v3.0 혈폭 심장 연출 강화: 짙은 붉은 이중 충격파 링 + 심장 박동 폭발 파티클 + 짧은 붉은 화면 플래시
    addEffect(state, {
      type: 'shockwave',
      x: p.x, y: p.y, r: 16, maxR: finalR,
      color: isSecondWave ? '#fb7185' : (isEvo ? '#ff2a85' : '#be123c'),
      life: isEvo ? 0.38 : 0.32, maxLife: isEvo ? 0.38 : 0.32
    });
    addEffect(state, {
      type: 'nova',
      x: p.x, y: p.y, r: 10, maxR: finalR * 0.78,
      color: '#e11d48',
      life: 0.24, maxLife: 0.24
    });
    spawnParticles(state, p.x, p.y, isEvo ? '#ff2a85' : '#be123c', isEvo ? 16 : 12, 210);
    if (!isSecondWave && isLocalContext(state)) {
      state.screenFlash = { color: '#be123c', alpha: isEvo ? 0.26 : 0.18 };
    }
    playLocalSfx(state, isSecondWave ? 'explosion' : 'shockwave');
    const src = isEvo ? 'evo_crimson_cataclysm' : 'blood_nova';
    const kb = isSecondWave ? 28 : (isEvo ? 22 : 16);
    const burnDps = (isEvo ? 24 : 13) * state.stats.dmgMult;
    const poisonDps = (isEvo ? 22 : 12) * state.stats.dmgMult;
    for (const e of state.enemies) {
      if (!e.dead && distSq(p.x, p.y, e.x, e.y) <= (finalR + e.r) * (finalR + e.r)) {
        damageEnemy(state, e, dmg, {
          source: src, color: isSecondWave ? '#fda4af' : '#fb7185', knockback: kb,
          forceStatus: 'burn', statusDur: isEvo ? 4.2 : 3.5, statusExtra: { dps: burnDps }
        });
        if (!e.dead && isEvo && lowHp) {
          for (let ps = 0; ps < 3; ps++) {
            applyStatus(state, e, 'poison', 4.5, { source: src, dps: poisonDps });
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
          forceStatus: 'slow', statusDur: 3.6, statusExtra: { slowMult: 0.48 }
        });
        if (!e.dead && Math.random() < 0.25) {
          applyStatus(state, e, 'stun', 0.75);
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
    const evoCdr = state.stats.evoCdrMult || 1.0;
    if (evoCdr < 1) {
      const extraDt = dt * (1 / evoCdr - 1);
      for (const eid in evo) {
        if (!evo[eid]) continue;
        const edef = EVO_MAP[eid];
        if (edef && (t[edef.weapon] || 0) > 0) {
          t[edef.weapon] -= extraDt;
        }
      }
    }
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
            t.chain = 0.98 * cdr * voltCdr;
            const pts = [{ x: p.x, y: p.y }];
            let curr = first;
            let lastHit = null;
            for (let j = 0; j < 4 && curr; j++) {
              pts.push({ x: curr.x, y: curr.y });
              const hitDmg = Math.round(58 * Math.pow(1.30, j));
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
            t.homing = 1.60 * cdr;
            if (!state.pendingRevolvers) state.pendingRevolvers = [];
            const swarmShots = 12 + multiLv * 2;
            for (let si = 0; si < swarmShots; si++) {
              if (state.pendingRevolvers.length >= 60) break;
              state.pendingRevolvers.push({
                delay: si * 0.055,
                isLockonSwarm: true,
                targetRef: priTarget,
                dmg: 38
              });
            }
          }
        } else {
          const target = findNearestEnemy(state, p.x, p.y, 640);
          if (target) {
            t.homing = (isEvoA ? 1.15 : Math.max(0.88, 2.15 - homingLv * 0.22)) * cdr * getOcCdrMult(state, 'homing');
            const count = (isEvoA ? 3 : (1 + Math.floor(homingLv / 2))) + multiLv + getOcCountAdd(state, 'homing');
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
          t.blood_nova = Math.max(0.15, 0.25 * cdr);
          const auraR = 168 * meleeScale;
          const missingNorm = clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
          const auraDmg = Math.round(68 * (1 + missingNorm * 0.65));
          addEffect(state, { type: 'ring', x: p.x, y: p.y, r: 24, maxR: auraR, color: '#ff2a85', life: 0.24, maxLife: 0.24 });
          let hitAny = false;
          forEachEnemyNear(state, p.x, p.y, auraR, (e) => {
            if (distSq(p.x, p.y, e.x, e.y) <= (auraR + e.r) * (auraR + e.r)) {
              hitAny = true;
              damageEnemy(state, e, auraDmg, {
                source: 'evo_blood_aura', color: '#fb7185', knockback: 6,
                forceStatus: 'burn', statusDur: 3.5, statusExtra: { dps: 16 * state.stats.dmgMult }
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
          const r = (isEvo ? 168 : (122 + bnLv * 10)) * bnScale;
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
        t.frost = (isEvoA ? 2.35 : (isEvoB ? 2.50 : Math.max(1.70, 3.65 - frostLv * 0.36))) * cdr * getOcCdrMult(state, 'frost');
        const dmg = isEvoA ? 64 : (isEvoB ? 42 : (18 + frostLv * 9));
        if (isEvoA) {
          const r = 235 * area * aoeArea * getOcAreaMult(state, 'frost');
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
        // v7.16 로터리 레이저 어레이(A): 전방 위협 방향 2갈래 초고출력 레이저 저속 교차 스윕 (±50°)
        const threat = findNearestEnemy(state, p.x, p.y, 650);
        const targetCenterA = threat
          ? Math.atan2(threat.y - p.y, threat.x - p.x)
          : Math.atan2(p.facingY || 0, p.facingX || 1);
        if (t.rotaryCenterA === undefined) t.rotaryCenterA = targetCenterA;
        let diffC = targetCenterA - t.rotaryCenterA;
        while (diffC > Math.PI) diffC -= Math.PI * 2;
        while (diffC < -Math.PI) diffC += Math.PI * 2;
        t.rotaryCenterA += clamp(diffC, -4.5 * dt, 4.5 * dt);

        t.rotaryAngle = (t.rotaryAngle || 0) + dt * (1.25 / Math.max(0.60, cdr * evoCdr));
        const sweepOff = Math.sin(t.rotaryAngle) * 0.87; // ±50° 교차 가위 스윕
        const rotaryLen = 430 * Math.sqrt(area * aoeArea);
        const rotaryW = 26 * area * aoeArea;

        let rotaryCount = 0;
        for (let bi = state.beams.length - 1; bi >= 0; bi--) {
          const bm = state.beams[bi];
          if (bm.isRotary && (bm.ownerId ?? 0) === p.id) {
            if (bm.rotaryIdx >= 2) {
              state.beams.splice(bi, 1);
              continue;
            }
            bm.life = 0.25;
            bm.maxLife = 0.25;
            bm.angle = t.rotaryCenterA + (bm.rotaryIdx === 0 ? sweepOff : -sweepOff);
            bm.len = rotaryLen;
            bm.width = rotaryW;
            bm.dmg = 82;
            bm.bonusCrit = 0.25;
            bm.color = '#00f0ff';
            rotaryCount++;
          }
        }
        if (rotaryCount < 2) {
          for (let ri = rotaryCount; ri < 2; ri++) {
            const ang = t.rotaryCenterA + (ri === 0 ? sweepOff : -sweepOff);
            state.beams.push({
              source: 'evo_rotary_laser',
              ownerId: p.id,
              isEvo: true,
              isRotary: true,
              rotaryIdx: ri,
              angle: ang,
              x1: p.x, y1: p.y,
              x2: p.x + Math.cos(ang) * rotaryLen,
              y2: p.y + Math.sin(ang) * rotaryLen,
              len: rotaryLen,
              width: rotaryW,
              dmg: 82,
              bonusCrit: 0.25,
              tickTimer: 0,
              life: 0.25,
              maxLife: 0.25,
              color: '#00f0ff'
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
            // v7.16 킬 체인 리볼버(B): 가장 가까운 위협 방향 전방 집중 부채꼴 + 처치/보스 3타 시 주변 2기 자동 연쇄탄
            t._killchainRefunded = false;
            t.mark_revolver = t._revolverBaseCd = 1.00 * cdr;
            const baseA = Math.atan2(nearEnemy.y - p.y, nearEnemy.x - p.x);
            const spd = 880 * pSpeed;
            const ocArea = getOcAreaMult(state, 'mark_revolver');
            const ocPierce = getOcPierceAdd(state, 'mark_revolver');
            const count = 4 + multiLv + getOcCountAdd(state, 'mark_revolver');
            const spread = count > 1 ? Math.min(0.11, 0.44 / (count - 1)) : 0;
            for (let k = 0; k < count; k++) {
              if (state.bullets.length >= 280) break;
              const a = baseA + (k - (count - 1) / 2) * spread;
              state.bullets.push({
                kind: 'revolver',
                source: 'evo_killchain_revolver',
                isEvo: true,
                isKillchain: true,
                chainDepth: 0,
                x: p.x, y: p.y,
                vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
                r: 5.8 * pSize * ocArea,
                dmg: 96,
                bonusCrit: 0.40,
                pierce: 2 + pierceLv + ocPierce,
                life: 1.10,
                color: '#f472b6',
                hitSet: new Set()
              });
            }
            playLocalSfx(state, 'shoot');
          } else {
            t.mark_revolver = (isEvoA ? 1.25 : Math.max(1.15, 2.05 - revLv * 0.16)) * cdr * getOcCdrMult(state, 'mark_revolver');
            const shotCnt = (isEvoA ? 6 : (revLv >= 4 ? 4 : 3)) + multiLv + getOcCountAdd(state, 'mark_revolver');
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
            // v7.0 오버로드 디스크(B): 거대 원반 · 도탄마다 크기 +10%·피해 +15% · 10회째 대폭발 (+멀티샷 반영)
            t.ricochet_disc = 0.95 * cdr;
            const baseA = Math.atan2(target.y - p.y, target.x - p.x);
            const spd = 560 * pSpeed;
            const ovCount = 1 + multiLv;
            const ovDmg = Math.round(96 / (1 + multiLv * 0.22));
            for (let oi = 0; oi < ovCount; oi++) {
              if (state.bullets.length >= 260) break;
              const a = baseA + (oi - (ovCount - 1) / 2) * 0.18;
              state.bullets.push({
                kind: 'ricochet',
                source: 'evo_overload_disc',
                isEvo: true,
                isOverloadDisc: true,
                x: p.x, y: p.y,
                vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
                speed: spd,
                r: 12.5 * pSize,
                dmg: ovDmg,
                bouncesLeft: 10,
                bounceAmp: 0.09,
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
            const count = (isEvoA ? 3 : (discLv >= 4 ? 2 : 1)) + multiLv + getOcCountAdd(state, 'ricochet_disc');
            const baseA = Math.atan2(target.y - p.y, target.x - p.x);
            const spd = (isEvoA ? 640 : 540) * pSpeed;
            const ocArea = getOcAreaMult(state, 'ricochet_disc');
            const bounces = (isEvoA ? 7 : (2 + discLv));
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
            // 쌍성 퀘이사(B): 소형 블랙홀 2기 서로 공전하며 추적 이동 · 경로 적 흡인 (탄환 흡수 제거)
            t.blackhole = 4.6 * cdr;
            for (let qi = 0; qi < 2; qi++) {
              state.blackholes.push({
                source: 'evo_twin_quasar',
                ownerId: p.id,
                isTwinQuasar: true,
                centerX: target.x, centerY: target.y,
                x: target.x + (qi === 0 ? -42 : 42),
                y: target.y,
                orbitAngle: qi * Math.PI,
                r: 20 * area * aoeArea,
                pullR: 155 * area * aoeArea,
                dmg: 28,
                boomDmg: 105,
                tickTimer: 0,
                life: 4.2,
                maxLife: 4.2,
                isEvo: true
              });
            }
          } else {
            t.blackhole = (isEvoA ? 5.0 : Math.max(3.8, 6.2 - bhLv * 0.45)) * cdr * getOcCdrMult(state, 'blackhole');
            state.blackholes.push({
              source: isEvoA ? 'evo_singularity' : 'blackhole',
              x: target.x, y: target.y,
              r: (isEvoA ? 26 : 18 + bhLv * 2) * area * aoeArea,
              pullR: (isEvoA ? 205 : 138 + bhLv * 16) * area * aoeArea,
              dmg: isEvoA ? 30 : (11 + bhLv * 4),
              boomDmg: isEvoA ? 175 : (48 + bhLv * 20),
              tickTimer: 0,
              life: isEvoA ? 3.6 : 2.6 + bhLv * 0.25,
              maxLife: isEvoA ? 3.6 : 2.6 + bhLv * 0.25,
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
        state.turrets.push({
          ownerId: p.id,
          x: p.x, y: p.y,
          life: Infinity, maxLife: Infinity,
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
            const baseCd = 1.05 * cdr;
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
                dmg: 94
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

    // 15) 플라즈마 화염방사기 / 인페르노 브레스(A) / 플래시 오버(B) — 상시 연속 방사 스트림
    const flLv = u.flamer || 0;
    if (flLv > 0) {
      const isEvoA = !!evo.evo_inferno;
      const isEvoB = !!evo.evo_flash_over;
      const flScale = Math.min(getOcAreaMult(state, 'flamer') > 1 ? 1.48 : 1.35, meleeScale * getOcAreaMult(state, 'flamer'));
      const range = (isEvoB ? 240 : (isEvoA ? 185 : (115 + flLv * 10))) * flScale;
      const halfCone = isEvoB ? 0.28 : (isEvoA ? 0.48 : 0.44);
      const target = findNearestEnemy(state, p.x, p.y, range * 1.6);
      const desiredA = target ? Math.atan2(target.y - p.y, target.x - p.x) : Math.atan2(p.facingY || 0, p.facingX || 1);
      if (p._flamerAngle === undefined) p._flamerAngle = desiredA;
      let diffF = desiredA - p._flamerAngle;
      while (diffF > Math.PI) diffF -= Math.PI * 2;
      while (diffF < -Math.PI) diffF += Math.PI * 2;
      p._flamerAngle += clamp(diffF, -8.5 * dt, 8.5 * dt);

      p.flamerStream = {
        active: true,
        angle: p._flamerAngle,
        range,
        arc: halfCone,
        isEvoA,
        isEvoB,
        dual: isEvoA,
        color: isEvoB ? '#fde047' : (isEvoA ? '#38bdf8' : '#fb923c')
      };

      const dirs = isEvoA ? [p._flamerAngle, p._flamerAngle + Math.PI] : [p._flamerAngle];
      p._flamerSparkCd = (p._flamerSparkCd || 0) - dt;
      if (p._flamerSparkCd <= 0 && state.particles.length < 230) {
        p._flamerSparkCd = 0.065;
        for (const dirA of dirs) {
          const emberColor = isEvoA
            ? (Math.random() < 0.5 ? '#e0f2fe' : '#38bdf8')
            : (Math.random() < 0.5 ? '#fde047' : '#f97316');
          const ex = p.x + Math.cos(dirA) * (range * (0.30 + Math.random() * 0.45));
          const ey = p.y + Math.sin(dirA) * (range * (0.30 + Math.random() * 0.45));
          spawnDirectionalSparks(state, ex, ey, dirA, emberColor, 2);
        }
      }

      t.flamer = (t.flamer || 0) - dt;
      if (t.flamer <= 0) {
        const tickInterval = Math.max(0.065, 0.10 * cdr * getOcCdrMult(state, 'flamer'));
        t.flamer = tickInterval;
        const dmg = isEvoB ? 21 : (isEvoA ? 24 : (8 + flLv * 3.4));
        const burnDps = ((isEvoA || isEvoB) ? 45 : (14 + flLv * 6)) * state.stats.dmgMult * (isEvoA ? 2.0 : 1.0);

        for (const dirA of dirs) {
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
                knockback: (isEvoA || isEvoB) ? 2.5 : 1.5,
                forceStatus: 'burn',
                statusDur: (isEvoA || isEvoB) ? 4.5 : 3.5,
                statusExtra: { dps: burnDps }
              });
              // v7.16 플래시 오버(B): 연속 틱에 맞춘 6중첩 적 스택 소모 대폭발 확산
              if (isEvoB && !e.dead) {
                e._burnStacks = (e._burnStacks || 0) + 1;
                if (e._burnStacks >= 6) {
                  e._burnStacks = 0;
                  const foR = 100 * area * aoeArea;
                  addEffect(state, { type: 'explosion', x: e.x, y: e.y, r: 12, maxR: foR, color: '#fb923c', life: 0.28, maxLife: 0.28 });
                  if (isLocalContext(state)) window.SoundEngine.play('explosion');
                  forEachEnemyNear(state, e.x, e.y, foR, (other) => {
                    if (distSq(e.x, e.y, other.x, other.y) <= (foR + other.r) * (foR + other.r)) {
                      damageEnemy(state, other, 68, {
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
    } else if (p.flamerStream) {
      p.flamerStream = null;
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
                    forceStatus: 'burn', statusDur: 3.8, statusExtra: { dps: (10 + bsLv * 4) * state.stats.dmgMult }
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
        const effPyLv = isEvo ? Math.max(5, pyLv) : pyLv;
        state.pylons.push({
          x: clamp(p.x + (Math.random() - 0.5) * 24, 30, CONFIG.WORLD_SIZE - 30),
          y: clamp(p.y + (Math.random() - 0.5) * 24, 30, CONFIG.WORLD_SIZE - 30),
          r: isEvo ? 14 : 12,
          linkR: (isEvo ? 540 : (370 + pyLv * 28)) * area * aoeArea,
          dmg: isFortress ? Math.round((18 + effPyLv * 8) * 2.2) : (18 + effPyLv * 8),
          life: Infinity, maxLife: Infinity,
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
        const priTarget = findPriorityTarget(state, p.x, p.y, 640);
        const target = (priTarget && (priTarget.isBoss || priTarget.isElite))
          ? priTarget
          : findNearestEnemy(state, p.x, p.y, 640);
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
          const count = (isEvoA ? (5 + multiLv) : (isEvoB ? (3 + multiLv) : (1 + multiLv))) + getOcCountAdd(state, 'lance');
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
              life: 0.78,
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
          const count = (isEvoA ? 3 : (isEvoB ? 2 : 1)) + multiLv;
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
        const life = isEvoA ? 4.5 : (isEvoB ? 0.65 : (2.4 + trLv * 0.35));
        const trailR = (isEvoA ? 78 : (isEvoB ? 72 : (28 + trLv * 5))) * area;
        const trailBurnDps = (isEvoA ? ((10 + 5 * 5) * 2) : (10 + trLv * 5)) * state.stats.dmgMult;
        state.zones.push({
          source: isEvoA ? 'evo_phoenix_wake' : (isEvoB ? 'evo_ignition_trail' : 'trail'),
          ownerId: p.id,
          isTrail: true,
          isIgnitionTrail: isEvoB,
          detonateDmg: isEvoB ? Math.round(210 * spdBonus) : 0,
          x: p.x, y: p.y,
          r: trailR,
          dmg: (isEvoA ? 78 : (isEvoB ? 52 : (12 + trLv * 6))) * spdBonus,
          burnDps: trailBurnDps,
          tickTimer: 0,
          life, maxLife: life,
          type: isEvoA ? 'phoenix_wake' : (isEvoB ? 'ignition_trail' : 'fire_trail')
        });
        if (isEvoA) {
          const burstR = trailR * 1.15;
          forEachEnemyNear(state, p.x, p.y, burstR, (e) => {
            if (distSq(p.x, p.y, e.x, e.y) <= (burstR + e.r) * (burstR + e.r)) {
              damageEnemy(state, e, Math.round(68 * spdBonus), {
                source: 'evo_phoenix_wake', color: '#7dd3fc',
                forceStatus: 'burn', statusDur: 4.0, statusExtra: { dps: trailBurnDps }
              });
            }
          });
        }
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
        t.aegis_bash = (isEvoA ? 0.90 : (isEvoB ? 1.20 : Math.max(0.95, 1.75 - bashLv * 0.16))) * cdr * getOcCdrMult(state, 'aegis_bash');
        const bashEff = Math.min(getOcAreaMult(state, 'aegis_bash') > 1 ? 1.42 : 1.25, bashScale * getOcAreaMult(state, 'aegis_bash'));
        const bashR = (isEvoB ? 175 : (isEvoA ? 158 : (84 + bashLv * 6))) * bashEff;
        const nearTarget = findNearestEnemy(state, p.x, p.y, bashR * 1.55);
        const faceA = nearTarget
          ? Math.atan2(nearTarget.y - p.y, nearTarget.x - p.x)
          : Math.atan2(p.facingY || 0, p.facingX || 1);
        const arc = isEvoA ? Math.PI : (isEvoB ? 0.78 : 1.02);

        const hpScaleDmg = p.maxHp * (isEvoA ? 0.85 : (isEvoB ? 0.42 : (0.16 + bashLv * 0.04)));
        let storedBonus = 0;
        if (isEvoB && (p.reactiveCharge || 0) > 0) {
          storedBonus = p.reactiveCharge;
          p.reactiveCharge = 0;
        }
        const dmg = (isEvoB ? 92 : (isEvoA ? 140 : (32 + bashLv * 13))) + hpScaleDmg + storedBonus;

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
        let hitBoss = false;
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
          if (e.isBoss) hitBoss = true;
          const bashHitDmg = (isEvoA && (e.isBoss || e.isElite)) ? Math.round(dmg * 1.35) : dmg;
          damageEnemy(state, e, bashHitDmg, {
            source: isEvoB ? 'evo_reactive_fortress' : (isEvoA ? 'evo_titan_aegis' : 'aegis_bash'),
            color: (isEvoA || isEvoB) ? '#ffd166' : '#38bdf8',
            knockback: (isEvoA || isEvoB) ? 44 : 34
          });
          if (!e.dead && !e.isBoss) {
            applyStatus(state, e, 'stun', (isEvoA || isEvoB) ? 0.90 : 0.60);
          }
        });

        // 3기 이상 또는 보스 강타 시 1.4초 임시 방벽 (+10% 피해감소 & 에너지 실드 쿨 -0.5초)
        if (hitCount >= 3 || hitBoss) {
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
          t.arc_boomerang = (isEvoB ? 1.15 : (isEvoA ? 1.35 : Math.max(1.25, 2.25 - boomLv * 0.20))) * cdr * getOcCdrMult(state, 'arc_boomerang');
          const baseA = target ? Math.atan2(target.y - p.y, target.x - p.x) : Math.atan2(p.facingY || 0, p.facingX || 1);
          const count = (isEvoA || isEvoB) ? (3 + multiLv) : (1 + Math.floor(boomLv / 3) + multiLv);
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
              dmg: isEvoB ? 130 : (isEvoA ? 92 : (26 + boomLv * 12)),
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
          t.rail_sniper = (isEvoA ? 2.05 : (isEvoB ? 1.55 : Math.max(1.35, 2.35 - railLv * 0.20))) * cdr * getOcCdrMult(state, 'rail_sniper');
          t._railRefunded = false;
          const ang = Math.atan2(bestTarget.y - p.y, bestTarget.x - p.x);
          if (isEvoA) {
            // v7.16 오메가 레일캐논(A): 100% 확정 치명타 전장 관통 일격(짧은 전격 블루 잔광) + 충격 폭발
            const len = 980 * area;
            const x2 = p.x + Math.cos(ang) * len;
            const y2 = p.y + Math.sin(ang) * len;
            const halfW = 14 * area;
            playLocalSfx(state, 'laser');
            shakeLocalCamera(state, 7);
            state.beams.push({
              source: 'evo_rail_cannon', isEvo: true,
              isRailBeam: true, noDamage: true,
              angle: ang, len,
              x1: p.x, y1: p.y, x2, y2,
              width: 20 * area, dmg: 0,
              tickTimer: 99, life: 0.14, maxLife: 0.14,
              color: '#00e5ff'
            });
            for (const e of state.enemies) {
              if (e.dead || (e.invulnTimer || 0) > 0) continue;
              if (pointToSegDistSq(e.x, e.y, p.x, p.y, x2, y2) <= (halfW + e.r) * (halfW + e.r)) {
                damageEnemy(state, e, 170, {
                  source: 'evo_rail_cannon', color: '#38bdf8', bonusCrit: 1.0,
                  forceStatus: 'shock', statusExtra: { dmg: 24 * state.stats.dmgMult }
                });
              }
            }
            addEffect(state, { type: 'explosion', x: bestTarget.x, y: bestTarget.y, r: 12, maxR: 96 * area, color: '#38bdf8', life: 0.26, maxLife: 0.26 });
            for (const e of state.enemies) {
              if (!e.dead && distSq(bestTarget.x, bestTarget.y, e.x, e.y) <= (96 * area) * (96 * area)) {
                damageEnemy(state, e, 70, { source: 'evo_rail_cannon', color: '#7dd3fc', bonusCrit: 0.65 });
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
            const count = 1 + multiLv;
            const speed = 980 * pSpeed;
            for (let i = 0; i < count; i++) {
              const a = ang + (i - (count - 1) / 2) * 0.06;
              state.bullets.push({
                kind: 'rail',
                source: 'rail_sniper',
                isEvo: false,
                x: p.x, y: p.y,
                vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
                r: 6.4 * pSize,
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
                applyStatus(state, targetE, 'slow', 3.5, { source: 'evo_blood_binder', slowMult: 0.40 });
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
          const nearWhip = findNearestEnemy(state, p.x, p.y, 360);
          const baseA = nearWhip
            ? Math.atan2(nearWhip.y - p.y, nearWhip.x - p.x)
            : Math.atan2(p.facingY || 0, p.facingX || 1);
          let dirs;
          if (isEvoA) {
            dirs = [baseA, baseA - 0.48, baseA + 0.48];
          } else {
            const secondWhip = findNearestEnemy(state, p.x, p.y, 300, nearWhip);
            const secondA = secondWhip ? Math.atan2(secondWhip.y - p.y, secondWhip.x - p.x) : (baseA + Math.PI);
            dirs = [baseA, secondA];
          }
          const whipScale = Math.min(getOcAreaMult(state, 'blood_whip') > 1 ? 1.48 : 1.35, meleeScale * getOcAreaMult(state, 'blood_whip'));
          const len = (isEvoA ? 175 : (128 + whipLv * 10)) * whipScale;
          const halfW = (isEvoA ? 28 : 24) * whipScale;
          const missingNorm = clamp(Math.max(0, (p.maxHp || CONFIG.PLAYER_BASE_HP) - p.hp) / Math.max(1, p.maxHp || CONFIG.PLAYER_BASE_HP) / 0.70, 0, 1);
          const dmg = Math.round((isEvoA ? 82 : (30 + whipLv * 12)) * (1 + missingNorm * (isEvoA ? 0.60 : 0.50)));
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
                  applyStatus(state, e, 'poison', 4.5, { source: src, dps: poisonDps });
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
          const range = (isEvoA ? 164 : (120 + scytheLv * 10)) * scyScale;
          const dmg = Math.round((isEvoA ? 92 : (38 + scytheLv * 14)) * bloodScale);
          const halfArc = isEvoA ? Math.PI : (Math.PI / 3); // v3.0: 기본 120° 장사거리 / 진화 A 원형 확장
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
          const shockDmg = (isEvoA ? 24 : (10 + scytheLv * 3)) * state.stats.dmgMult;
          for (const e of state.enemies) {
            if (e.dead) continue;
            if (distSq(p.x, p.y, e.x, e.y) > (range + e.r) * (range + e.r)) continue;
            let diff = Math.atan2(e.y - p.y, e.x - p.x) - faceA;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) <= halfArc) {
              const scytheHitDmg = e.isBoss ? Math.round(dmg * 1.25) : dmg;
              const died = damageEnemy(state, e, scytheHitDmg, {
                source: src, color: '#fb7185', knockback: isEvoA ? 20 : 14,
                forceStatus: 'shock', statusDur: 3.2, statusExtra: { dmg: shockDmg }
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
            // v7.0 솔라 자벨린(B): 거대 태양 자벨린 무한 관통 · 적 관통마다 크기·피해 +15% + 화상 (+멀티샷 반영)
            t.photon_crossbow = 1.25 * cdr * getOcCdrMult(state, 'photon_crossbow');
            const baseA = Math.atan2(bestTarget.y - p.y, bestTarget.x - p.x);
            const speed = 860 * pSpeed;
            const javCount = 1 + multiLv;
            const javDmg = Math.round(215 / (1 + multiLv * 0.22));
            for (let ji = 0; ji < javCount; ji++) {
              if (state.bullets.length >= 260) break;
              const a = baseA + (ji - (javCount - 1) / 2) * 0.14;
              state.bullets.push({
                kind: 'solar_javelin',
                source: 'evo_solar_javelin',
                isEvo: true,
                x: p.x, y: p.y,
                vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
                r: 14 * pSize,
                dmg: javDmg,
                bonusCrit: 0.45,
                pierce: 999,
                pierceCount: 0,
                life: 1.35,
                color: '#fbbf24',
                hitSet: new Set()
              });
            }
            playLocalSfx(state, 'laser');
          } else {
            t.photon_crossbow = (isEvoA ? 0.62 : Math.max(0.58, 1.25 - bowLv * 0.12)) * cdr * getOcCdrMult(state, 'photon_crossbow');
            const count = (isEvoA ? 5 : 2) + multiLv;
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


  Object.assign(C, {
    executeActiveSkillEffect,
    triggerActiveSkill,
    firePulseShot,
    triggerHammerQuake,
    spawnIgnisPool,
    triggerMeteorImpact,
    triggerBloodNovaWave,
    triggerAbsoluteZeroWave,
    updateWeapons,
    updateWeaponsSingle
  });
})();