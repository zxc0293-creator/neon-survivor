/* =========================================================
   NEON CORE SURVIVOR - Projectiles, Summons, Zones & Pickups (entities.js)
   window.CombatSystem 확장 모듈 (weapons.js 이후 로드)
   ========================================================= */

(() => {
  const {
    CONFIG, DIFFICULTIES, CHAR_MAP, SKILL_MAP, UPGRADE_MAP, EVO_MAP,
    CURSE_MAP, ENEMIES, STATUS_META, REACTION_MAP, TAG_SET_BONUSES,
    getSourceTags
  } = window.GAME_DATA;
  const C = window.CombatSystem;
  const {
    addEffect, addFever, addFloatText, bindPlayerContext, clamp, distSq,
    findNearestEnemy, findPriorityTarget, flushPlayerContext, forEachEnemyNear,
    forEachEnemyNearRect, getAlivePlayers, getBerserkRatio, getComboBuffs,
    getOcAreaMult, getOcPierceAdd, getPlayerById, grantTempShield,
    isLocalContext, playLocalSfx, pointToSegDistSq, rebuildEnemyGrid,
    spawnParticles, swapPop, withPlayerContext, applyStatus, damageEnemy,
    damagePlayer, triggerElementalReaction, triggerAbsoluteZeroWave,
    triggerBloodNovaWave, triggerHammerQuake, triggerMeteorImpact
  } = C;
  const updateBossHazards = (...args) => C.updateBossHazards(...args);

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
    if ((p._crimsonHitHealCd || 0) > 0) p._crimsonHitHealCd = Math.max(0, p._crimsonHitHealCd - dt);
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
    if ((p._grazeShieldCd || 0) > 0) p._grazeShieldCd = Math.max(0, p._grazeShieldCd - dt);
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
                  if (!e.dead) {
                    applyStatus(state, e, 'burn', 3.8, { source: 'evo_crimson_stalker', dps: rv.poisonDps });
                  }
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
        const droneRange = isSwarm ? 470 : (isGuardian ? 340 : 380);
        const pri = !isGuardian ? findPriorityTarget(state, d.x, d.y, droneRange) : null;
        const target = (pri && pri.isBoss) ? pri : findNearestEnemy(state, d.x, d.y, droneRange);
        if (target) {
          d.fireCd = (isSwarm ? 0.30 : (isGuardian ? 0.36 : Math.max(0.36, 0.84 - droneLv * 0.08))) * cdr * sumCd;
          d.shotCount = (d.shotCount || 0) + 1;
          const isMissileSalvo = isSwarm && (d.shotCount % 5 === 0);
          const baseA = Math.atan2(target.y - d.y, target.x - d.x);
          const shots = 1 + (multiLv > 0 ? Math.ceil(multiLv * 0.67) : 0);
          for (let s = 0; s < shots; s++) {
            if (state.bullets.length >= 280) break;
            const a = baseA + (shots > 1 ? (s - (shots - 1) / 2) * 0.10 : 0);
            state.bullets.push({
              kind: isMissileSalvo ? 'homing' : 'drone',
              source: isGuardian ? 'evo_guardian_drone' : (isSwarm ? 'evo_swarm' : 'drone'),
              ownerId: p.id,
              x: d.x, y: d.y,
              vx: Math.cos(a) * (470 * (1 + pierceLv * 0.08)),
              vy: Math.sin(a) * (470 * (1 + pierceLv * 0.08)),
              speed: 410, r: isMissileSalvo ? 5.2 : 3.7,
              dmg: isMissileSalvo ? 36 : (isSwarm ? 22 : (isGuardian ? 26 : (11 + droneLv * 4))),
              blastR: isMissileSalvo ? 52 * area : 34, pierce: isMissileSalvo ? 0 : pierceLv,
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
            const batSrc = isBehemoth ? 'evo_blood_behemoth' : (isVampSwarm ? 'evo_vampire_swarm' : 'crimson_bat');
            damageEnemy(state, hitEnemy, bDmg, {
              source: batSrc,
              color: (isBehemoth || isVampSwarm) ? '#ff2a85' : '#fb7185',
              knockback: isBehemoth ? 24 : 0
            });
            if (!hitEnemy.dead) {
              applyStatus(state, hitEnemy, 'poison', 4.5, { source: batSrc, dps: ((isBehemoth || isVampSwarm) ? 18 : 10) * state.stats.dmgMult });
              if (isVampSwarm || isBehemoth) {
                applyStatus(state, hitEnemy, 'poison', 4.5, { source: batSrc, dps: 18 * state.stats.dmgMult }, 1);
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
                applyStatus(state, e, 'slow', 0.65, { source: 'evo_fortress', slowMult: 0.62 });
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
      const multiLv = state.upgrades.multishot || 0;
      const linkCdr = state.player.coopLinked ? (1 - (CONFIG.COOP_LINK_CDR_BONUS || 0.07)) : 1.0;
      const berserkCdr = 1 - getBerserkRatio(state) * 0.18;
      const burstCdr = (state.player.overdriveBurstTimer || 0) > 0 ? 0.65 : 1.0;
      const grazeCdr = ((state.player.grazeBoostTimer || 0) > 0 && (state.stats.grazeCdrBonus || 0) > 0) ? Math.max(0.75, 1 - state.stats.grazeCdrBonus) : 1.0;
      const cdr = Math.max(0.22, state.stats.cdrMult * comboCdr * feverCdr * linkCdr * berserkCdr * burstCdr * grazeCdr);
      const evoCdr = (tr.isEvo || tr.isTacticalBeacon) ? (state.stats.evoCdrMult || 1.0) : 1.0;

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
        const pri = !tr.isTacticalBeacon ? findPriorityTarget(state, tr.x, tr.y, tr.range) : null;
        const target = (pri && pri.isBoss) ? pri : findNearestEnemy(state, tr.x, tr.y, tr.range);
        if (target) {
          tr.fireCd = tr.fireRate * cdr * evoCdr * (state.stats.summonCdMult || 1);
          const baseA = Math.atan2(target.y - tr.y, target.x - tr.x);
          const shots = 1 + (multiLv > 0 ? Math.ceil(multiLv * 0.67) : 0);
          if (tr.isEvo) {
            const x2 = tr.x + Math.cos(baseA) * 520;
            const y2 = tr.y + Math.sin(baseA) * 520;
            addEffect(state, {
              type: 'frost_beam', x1: tr.x, y1: tr.y, x2, y2,
              isEvo: true, color: '#fde047', life: 0.16, maxLife: 0.16
            });
            forEachEnemyNearRect(state, tr.x, tr.y, x2, y2, 18, (e) => {
              if (pointToSegDistSq(e.x, e.y, tr.x, tr.y, x2, y2) <= (14 + e.r) * (14 + e.r)) {
                damageEnemy(state, e, tr.dmg, { source: 'evo_railgun_turret', color: '#fde047' });
              }
            });
            for (let si = 0; si < shots; si++) {
              if (state.bullets.length >= 280) break;
              const a = baseA + (shots > 1 ? (si - (shots - 1) / 2) * 0.14 : 0);
              state.bullets.push({
                kind: 'homing', source: 'evo_railgun_turret', ownerId: state.player.id,
                x: tr.x, y: tr.y,
                vx: Math.cos(a) * 350, vy: Math.sin(a) * 350,
                speed: 380, r: 5.2, dmg: tr.dmg * 0.85, blastR: 58 * area,
                life: 2.4, color: '#ff6b8b', hitSet: new Set()
              });
            }
          } else {
            for (let si = 0; si < shots; si++) {
              if (state.bullets.length >= 280) break;
              const a = baseA + (shots > 1 ? (si - (shots - 1) / 2) * 0.09 : 0);
              state.bullets.push({
                kind: 'turret', source: tr.isTacticalBeacon ? 'evo_tactical_beacon' : 'turret', ownerId: state.player.id,
                x: tr.x, y: tr.y,
                vx: Math.cos(a) * 520, vy: Math.sin(a) * 520,
                r: 4.0, dmg: tr.dmg, pierce: pierceLv,
                life: 1.05, color: tr.isTacticalBeacon ? '#38bdf8' : '#60a5fa', hitSet: new Set()
              });
            }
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

      if (bm.noDamage) continue;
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
              if (!e.dead) {
                applyStatus(state, e, 'poison', 4.5, { source: 'evo_hemorrhage_domain', dps: z.burnDps || 18 * state.stats.dmgMult });
                applyStatus(state, e, 'burn', 3.8, { source: 'evo_hemorrhage_domain', dps: z.burnDps || 18 * state.stats.dmgMult });
              }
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
              if (!e.dead) applyStatus(state, e, 'slow', 1.2, { source: 'evo_thunder_anvil', slowMult: 0.55 });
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
            if (isBloodPool && !e.dead) {
              applyStatus(state, e, 'burn', 3.2, { source: z.source, dps: burnDps });
            }
            if (z.type === 'hellfire' && !e.dead) {
              applyStatus(state, e, 'poison', 4.0, { source: z.source, dps: 10 * state.stats.dmgMult });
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
      if (!b.hitSet) b.hitSet = new Set();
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
              if (!e.dead) {
                applyStatus(state, e, 'shock', 3.2, { source: b.source, dmg: 22 * state.stats.dmgMult });
              }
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
            if (!e.dead) {
              applyStatus(state, e, 'shock', 3.2, { source: b.source, dmg: 22 * state.stats.dmgMult });
            }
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
            const died = damageEnemy(state, e, Math.round(b.dmg * finMult), {
              source: b.source, color: b.isFinisher ? '#fde047' : b.color,
              bonusCrit: (b.isEvo && wasMarked) ? 1.0 : (b.bonusCrit || 0.25),
              forceStatus: 'mark', statusDur: 5.0, statusExtra: { bonus: b.isEvo ? 0.45 : 0.30 }
            });
            if (b.isKillchain && (b.chainDepth || 0) < 3) {
              let triggerChain = !!died;
              if (!triggerChain && !e.dead && (e.isBoss || e.isElite)) {
                e._kcHits = (e._kcHits || 0) + 1;
                if (e._kcHits >= 3) { e._kcHits = 0; triggerChain = true; }
              }
              if (triggerChain) {
                const cands = [];
                forEachEnemyNear(state, e.x, e.y, 380, (cand) => {
                  if (cand !== e && !cand.dead && (cand.invulnTimer || 0) <= 0) {
                    cands.push({ cand, d2: distSq(e.x, e.y, cand.x, cand.y) });
                  }
                });
                cands.sort((a, c) => a.d2 - c.d2);
                const ocArea = getOcAreaMult(state, 'mark_revolver');
                const ocPierce = getOcPierceAdd(state, 'mark_revolver');
                const chainCount = Math.min(2, cands.length);
                for (let ci = 0; ci < chainCount; ci++) {
                  if (state.bullets.length >= 290) break;
                  const tgt = cands[ci].cand;
                  const ca = Math.atan2(tgt.y - e.y, tgt.x - e.x);
                  const cSpd = 900 * (state.stats.projSpeedMult || 1);
                  const hitSet = new Set([e]);
                  state.bullets.push({
                    kind: 'revolver',
                    source: 'evo_killchain_revolver',
                    ownerId: b.ownerId,
                    isEvo: true,
                    isKillchain: true,
                    chainDepth: (b.chainDepth || 0) + 1,
                    x: e.x, y: e.y,
                    vx: Math.cos(ca) * cSpd, vy: Math.sin(ca) * cSpd,
                    r: 5.0 * ocArea,
                    dmg: Math.round(b.dmg * 0.85),
                    bonusCrit: 0.45,
                    pierce: 1 + pierceLv + ocPierce,
                    life: 0.75,
                    color: '#fde047',
                    hitSet
                  });
                }
                if (chainCount > 0) {
                  addEffect(state, { type: 'ring', x: e.x, y: e.y, r: 8, maxR: 34, color: '#fde047', life: 0.20, maxLife: 0.20 });
                }
              }
            }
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
            // v7.26 크림슨 랜스 보스·엘리트 특화 피해 보강 (+28%)
            if (b.kind === 'lance' && (e.isBoss || e.isElite)) {
              hitDmg = Math.round(hitDmg * 1.28);
            }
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
              if (!e.dead) applyStatus(state, e, 'poison', 4.5, { source: b.source, dps: (b.isEvo ? 18 : 11) * state.stats.dmgMult });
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
              if (!e.dead) applyStatus(state, e, 'burn', 3.5, { source: b.source, dps: 28 * state.stats.dmgMult });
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
        // 🧊 빙하 장막(aw_slow_glacier): v7.21 냉기에 걸린 적이 발사한 탄환만 속도 감속 (-30%)
        if (eb.fromSlowed && state.evolutions && state.evolutions.aw_slow_glacier) {
          bSlow *= 0.70;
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
                if ((state.stats.grazeSpeedBonus || 0) > 0 || (state.stats.grazeCdrBonus || 0) > 0 || (state.stats.grazeDmgBonus || 0) > 0) {
                  p.grazeBoostTimer = Math.max(p.grazeBoostTimer || 0, (state.stats.grazeDmgBonus || 0) > 0 ? 3.5 : 3.0);
                }
                // 💨 위상 드라이브(relic_phase_drive): 그레이즈 시 최대 체력 비례 임시 방벽 부여 (1.2초 쿨)
                if ((state.stats.grazeShieldRatio || 0) > 0 && (p._grazeShieldCd || 0) <= 0) {
                  p._grazeShieldCd = 1.2;
                  const gShield = Math.max(4, Math.round((p.maxHp || 100) * state.stats.grazeShieldRatio));
                  grantTempShield(p, gShield);
                  addFloatText(state, p.x, p.y - 34, `🛡️+${gShield}`, '#67e8f9', 11);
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
                      bouncesLeft: 4,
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


  Object.assign(C, {
    updatePlayerOwnedEntities,
    updateEntities
  });
})();