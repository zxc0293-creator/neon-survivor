/* =========================================================
   NEON CORE SURVIVOR - Elemental Reactions, Status & Damage (reactions.js)
   window.CombatSystem 확장 모듈 (combat.js 이후 로드)
   ========================================================= */

(() => {
  const {
    CONFIG, DIFFICULTIES, CHAR_MAP, SKILL_MAP, UPGRADE_MAP, EVO_MAP,
    CURSE_MAP, ENEMIES, STATUS_META, REACTION_MAP, TAG_SET_BONUSES,
    getSourceTags
  } = window.GAME_DATA;
  const C = window.CombatSystem;
  const {
    addEffect, addFever, addFloatText, applyCappedCdRefund, clamp, distSq,
    findNearestEnemy, forEachEnemyNear, getActivePlayers, getAlivePlayers,
    getBerserkRatio, getOcAreaMult, getPlayerById, isLocalContext,
    recordDamage, reduceAllWeaponCooldowns, spawnDirectionalSparks,
    spawnParticles, withPlayerContext
  } = C;
  const triggerBossPhaseTransition = (...args) => C.triggerBossPhaseTransition(...args);

  // =========================================================
  // 2. 상태이상 6종 & 원소 연쇄 반응 9종
  // =========================================================
  function triggerElementalReaction(state, enemy, reactId, chainDepth = 0, opts = {}) {
    if (!enemy || enemy.dead) return;
    if (!enemy.reactCd) enemy.reactCd = {};
    if ((enemy.reactCd[reactId] || 0) > 0) return;
    const baseIcd = reactId === 'react_superconduct' ? 1.75 : 1.65;
    enemy.reactCd[reactId] = baseIcd * ((state && state.stats && state.stats.reactionIcdMult) || 1.0);

    const biomeGimmick = state.biome ? state.biome.gimmick : 'none';
    let biomeMult = 1.0;
    if (biomeGimmick === 'ice_slide' && (reactId === 'react_shatter' || reactId === 'react_cryoshock' || reactId === 'react_melt')) {
      biomeMult = 1.20;
    } else if (biomeGimmick === 'toxic_mist' && (reactId === 'react_combustion' || reactId === 'react_blight' || reactId === 'react_toxin_volt')) {
      biomeMult = 1.20;
    }

    // 원소 반응 밸런스: 진화 무기 40~55% : 반응 25~35% 비중 유지 + Lv.50 이후 소프트캡 + 치명타 제외
    const rMult = (state.stats.reactionDmgMult || 1) * biomeMult;
    const rScale = rMult * 0.50;
    const area = Math.min(1.25, state.stats.areaMult * (state.stats.reactionAreaMult || 1));
    const reactLv = Math.min(state.level || 1, 50) + Math.max(0, (state.level || 1) - 50) * 0.25;
    const nextDepth = chainDepth + 1;
    let baseReactDmg = 0;

    // 피버 게이지 충전
    addFever(state, CONFIG.FEVER_REACTION_GAIN);

    if (state.isCoop && state.isHost && state.callbacks && state.callbacks.onNetReaction) {
      state.callbacks.onNetReaction(Math.round(enemy.x), Math.round(enemy.y), reactId);
    }

    if (reactId === 'react_overload') {
      // 1) 🔥 화상 + ⚡ 감전 -> 과부하 폭발 + 주변 화상 전이
      const blastR = 86 * area;
      const dmg = (40 + reactLv * 3.4) * rScale;
      baseReactDmg = dmg;
      addEffect(state, { type: 'explosion', x: enemy.x, y: enemy.y, r: 12, maxR: blastR, color: '#ff9f1c', life: 0.30, maxLife: 0.30 });
      spawnParticles(state, enemy.x, enemy.y, '#ff9f1c', 10, 185);
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '⚡과부하!', '#ff9f1c', 14, true);
      window.SoundEngine.play('explosion');
      forEachEnemyNear(state, enemy.x, enemy.y, blastR, (other) => {
        if (distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          damageEnemy(state, other, dmg, { source: 'react_overload', isDot: true, skipDmgMult: true, noCrit: true, color: '#ff9f1c', knockback: 32 });
          if (other !== enemy && !other.dead && nextDepth <= 1) {
            applyStatus(state, other, 'burn', 2.8, { dps: 12 * state.stats.dmgMult }, nextDepth);
          }
        }
      });
      if (enemy.status.burn) enemy.status.burn.time *= 0.45;
      if (enemy.status.shock) enemy.status.shock.time *= 0.45;
    } else if (reactId === 'react_combustion') {
      // 2) 🔥 화상 + ☠️ 중독 -> 맹독 연소
      const stacks = enemy.status.poison ? Math.max(1, enemy.status.poison.stacks) : 1;
      const burstDmg = (22 * stacks + 24 + reactLv * 2.6) * rScale;
      baseReactDmg = burstDmg;
      const splashR = 76 * area;
      addEffect(state, { type: 'explosion', x: enemy.x, y: enemy.y, r: 10, maxR: splashR, color: '#a3e635', life: 0.28, maxLife: 0.28 });
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, `맹독 연소 x${stacks}!`, '#a3e635', 14, true);
      window.SoundEngine.play('explosion');
      damageEnemy(state, enemy, burstDmg, { source: 'react_combustion', isDot: true, skipDmgMult: true, noCrit: true, color: '#a3e635' });
      forEachEnemyNear(state, enemy.x, enemy.y, splashR, (other) => {
        if (other !== enemy && distSq(enemy.x, enemy.y, other.x, other.y) <= splashR * splashR) {
          damageEnemy(state, other, burstDmg * 0.50, { source: 'react_combustion', isDot: true, skipDmgMult: true, noCrit: true, color: '#a3e635' });
        }
      });
      if (enemy.status.poison) enemy.status.poison.stacks = Math.max(1, Math.floor(stacks / 2));
    } else if (reactId === 'react_shatter') {
      // 3) ❄️ 냉기 + 💫 기절 -> 빙결 파쇄 + 6방향 얼음 파편 (체력 비례 피해는 반응 배율과 분리)
      const pctDmg = enemy.isBoss
        ? Math.min(260, enemy.maxHp * 0.015)
        : Math.min(enemy.maxHp * 0.08, 1200 + reactLv * 30);
      const dmg = (36 + reactLv * 2.5) * rScale + pctDmg;
      baseReactDmg = dmg;
      addEffect(state, { type: 'frost', x: enemy.x, y: enemy.y, r: 10, maxR: 72 * area, color: '#67e8f9', life: 0.26, maxLife: 0.26 });
      spawnParticles(state, enemy.x, enemy.y, '#67e8f9', 10, 175);
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '파쇄!', '#67e8f9', 15, true);
      window.SoundEngine.play('shatter');
      damageEnemy(state, enemy, dmg, { source: 'react_shatter', isDot: true, skipDmgMult: true, noCrit: true, color: '#67e8f9' });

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
          r: 4, dmg: (18 + reactLv * 2.0) * rScale,
          pierce: 2, life: 0.45, color: '#67e8f9', hitSet: new Set([enemy])
        });
      }
    } else if (reactId === 'react_superconduct') {
      // 4) ⚡ 감전 + 🎯 표식 -> 고압 연쇄 (본체 70% + 3연쇄 · 거리 감쇠 + 감전 전이 제한)
      const dmg = (44 + reactLv * 3.8) * rScale;
      baseReactDmg = dmg;
      damageEnemy(state, enemy, Math.round(dmg * 0.70), { source: 'react_superconduct', isDot: true, skipDmgMult: true, noCrit: true, color: '#f472b6' });
      const visited = new Set([enemy]);
      const pts = [{ x: enemy.x, y: enemy.y }];
      let curr = enemy;
      for (let i = 0; i < 3; i++) {
        const next = findNearestEnemy(state, curr.x, curr.y, 240, visited);
        if (!next) break;
        visited.add(next);
        pts.push({ x: next.x, y: next.y });
        const hopDmg = Math.round(dmg * (1 - i * 0.15));
        damageEnemy(state, next, hopDmg, { source: 'react_superconduct', isDot: true, skipDmgMult: true, noCrit: true, color: '#f472b6' });
        if (!next.dead && nextDepth <= 1) {
          applyStatus(state, next, 'shock', 2.4, { dmg: 12 * state.stats.dmgMult }, nextDepth);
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
      const blastR = 100 * area;
      const dmg = (44 + reactLv * 3.6) * rScale;
      baseReactDmg = dmg;
      addEffect(state, { type: 'frost', x: enemy.x, y: enemy.y, r: 14, maxR: blastR, color: '#93c5fd', life: 0.30, maxLife: 0.30 });
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '초전도!', '#93c5fd', 14, true);
      window.SoundEngine.play('thunder');
      forEachEnemyNear(state, enemy.x, enemy.y, blastR, (other) => {
        if (distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          damageEnemy(state, other, dmg, { source: 'react_cryoshock', isDot: true, skipDmgMult: true, noCrit: true, color: '#93c5fd' });
          if (!other.dead && nextDepth <= 1) {
            applyStatus(state, other, 'mark', 4.5, { bonus: 0.35 }, nextDepth);
          }
        }
      });
    } else if (reactId === 'react_melt') {
      // 6) 🔥 화상 + ❄️ 냉기 -> 열충격 융해 (융해 폭발 + 짧은 기절 -> 파쇄 유도)
      const blastR = 86 * area;
      const dmg = (52 + reactLv * 4.0) * rScale;
      baseReactDmg = dmg;
      addEffect(state, { type: 'explosion', x: enemy.x, y: enemy.y, r: 10, maxR: blastR, color: '#fda4af', life: 0.28, maxLife: 0.28 });
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '❄️융해!', '#fda4af', 15, true);
      window.SoundEngine.play('explosion');
      forEachEnemyNear(state, enemy.x, enemy.y, blastR, (other) => {
        if (distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          damageEnemy(state, other, other === enemy ? dmg : dmg * 0.45, { source: 'react_melt', isDot: true, skipDmgMult: true, noCrit: true, color: '#fda4af' });
        }
      });
      if (!enemy.dead && nextDepth <= 1) {
        applyStatus(state, enemy, 'stun', 0.65, {}, nextDepth);
      }
    } else if (reactId === 'react_blight') {
      // 7) ☠️ 중독 + 🎯 표식 -> 신경 붕괴 (독소 폭발 + 주변 맹독 1중첩 확산)
      const blastR = 98 * area;
      const dmg = (42 + reactLv * 3.5) * rScale;
      baseReactDmg = dmg;
      addEffect(state, { type: 'ring', x: enemy.x, y: enemy.y, r: 12, maxR: blastR, color: '#c084fc', life: 0.30, maxLife: 0.30 });
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '신경 붕괴!', '#c084fc', 14, true);
      window.SoundEngine.play('crit');
      damageEnemy(state, enemy, dmg, { source: 'react_blight', isDot: true, skipDmgMult: true, noCrit: true, color: '#c084fc' });
      forEachEnemyNear(state, enemy.x, enemy.y, blastR, (other) => {
        if (other !== enemy && distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          damageEnemy(state, other, dmg * 0.50, { source: 'react_blight', isDot: true, skipDmgMult: true, noCrit: true, color: '#c084fc' });
          if (!other.dead && nextDepth <= 1) {
            applyStatus(state, other, 'poison', 4.0, { dps: 10 * state.stats.dmgMult }, nextDepth);
          }
        }
      });
    } else if (reactId === 'react_toxin_volt') {
      // 8) ☠️ 중독 + ⚡ 감전 -> 부식 방전 (적 실드 대폭 붕괴 + 광역 부식 링)
      const blastR = 90 * area;
      const dmg = (44 + reactLv * 3.6) * rScale;
      baseReactDmg = dmg;
      addEffect(state, { type: 'ring', x: enemy.x, y: enemy.y, r: 12, maxR: blastR, color: '#34d399', life: 0.28, maxLife: 0.28 });
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '⚡부식 방전!', '#34d399', 14, true);
      window.SoundEngine.play('thunder');
      forEachEnemyNear(state, enemy.x, enemy.y, blastR, (other) => {
        if (distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          if ((other.shield || 0) > 0) {
            other.shield = Math.max(0, other.shield - dmg * 2.2);
          }
          damageEnemy(state, other, dmg, { source: 'react_toxin_volt', isDot: true, skipDmgMult: true, noCrit: true, color: '#34d399' });
        }
      });
    } else if (reactId === 'react_frost_plague') {
      // 9) ❄️ 냉기 + ☠️ 중독 -> 동결 역병 (맹독 중첩 효율↑ + 틱 피해 증폭 + 동결 독안개)
      const stacks = enemy.status.poison ? Math.max(1, enemy.status.poison.stacks) : 1;
      const blastR = 92 * area;
      const dmg = (30 + stacks * 12 + reactLv * 3.0) * rScale;
      baseReactDmg = dmg;
      enemy._frostPlagueUntil = (state.elapsed || 0) + 4.2;
      addEffect(state, { type: 'frost', x: enemy.x, y: enemy.y, r: 12, maxR: blastR, color: '#2dd4bf', life: 0.30, maxLife: 0.30 });
      spawnParticles(state, enemy.x, enemy.y, '#2dd4bf', 8, 155);
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '☣️동결 역병!', '#2dd4bf', 14, true);
      window.SoundEngine.play('shatter');
      forEachEnemyNear(state, enemy.x, enemy.y, blastR, (other) => {
        if (distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          other._frostPlagueUntil = Math.max(other._frostPlagueUntil || 0, (state.elapsed || 0) + 4.2);
          damageEnemy(state, other, other === enemy ? dmg : dmg * 0.45, { source: 'react_frost_plague', isDot: true, skipDmgMult: true, noCrit: true, color: '#2dd4bf' });
        }
      });
    }

    // 💥 서멀 기폭(aw_burn_thermal): 화상 원소 반응 시 추가 고열 폭발 (적 개체당 0.9초 내부 쿨)
    if (state.evolutions && state.evolutions.aw_burn_thermal && baseReactDmg > 0 && !opts.isThermalEcho &&
        (reactId === 'react_overload' || reactId === 'react_combustion' || reactId === 'react_melt')) {
      const nowTh = state.elapsed || 0;
      if ((enemy._thermalIcd || 0) <= nowTh) {
        enemy._thermalIcd = nowTh + 0.90;
        const thR = 86 * area;
        const thDmg = baseReactDmg * 0.22;
        addEffect(state, { type: 'explosion', x: enemy.x, y: enemy.y, r: 14, maxR: thR, color: '#fb7185', life: 0.28, maxLife: 0.28 });
        addFloatText(state, enemy.x, enemy.y - enemy.r - 26, '💥서멀 기폭!', '#fb7185', 13, true);
        forEachEnemyNear(state, enemy.x, enemy.y, thR, (other) => {
          if (distSq(enemy.x, enemy.y, other.x, other.y) <= thR * thR) {
            damageEnemy(state, other, thDmg, { source: 'aw_burn_thermal', isDot: true, skipDmgMult: true, noCrit: true, isThermalEcho: true, color: '#fb7185' });
          }
        });
      }
    }

    // ⚗️ 연쇄 반응기(chain_reactor) + 💎 프리즘 코어(relic_prismatic): 반경 160px 내 다른 적에게 30% 연쇄 충격파 전파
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
      const echoDmg = baseReactDmg * 0.22;
      for (let i = 0; i < topK.length; i++) {
        const target = topK[i].e;
        damageEnemy(state, target, echoDmg, {
          source: 'chain_reactor',
          isDot: true,
          skipDmgMult: true,
          noCrit: true,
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
    if (extra && extra.source && ELEMENTAL_STATUS_SET.has(type) && !canSourceApplyElemental(extra.source)) return;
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
      const coldBonusStack = (enemy.status.slow && enemy.status.slow > 0) ? 1 : 0;
      cur.stacks = Math.min(maxPoisStacks, cur.stacks + 1 + coldBonusStack);
      // v7.2 밸런스: statusMult는 지속시간(dur)에만 적용 (초당 피해까지 곱해 총 피해가 statusMult² 되던 이중 적용 수정)
      const newDps = (extra.dps || 6);
      if (newDps >= cur.dps) { cur.dps = newDps; cur.ownerId = casterId; }
      enemy.status.poison = cur;
      // 🧪 신경 부식(aw_poison_burst): 최대 중첩 도달 시 절반 소모해 즉발 독성 대폭발
      if (state && state.evolutions && state.evolutions.aw_poison_burst && cur.stacks >= maxPoisStacks) {
        const nowT = state.elapsed || 0;
        if ((enemy._poisonBurstCd || 0) <= nowT) {
          enemy._poisonBurstCd = nowT + 0.9;
          const consumed = Math.max(1, Math.floor(cur.stacks / 2));
          cur.stacks = Math.max(1, cur.stacks - consumed);
          const area = Math.min(1.45, (state.stats && state.stats.areaMult) || 1);
          const burstR = 96 * area;
          const pLv = Math.min(state.level || 1, 50) + Math.max(0, (state.level || 1) - 50) * 0.25;
          const burstDmg = (20 * consumed + 20 + pLv * 2.0) * ((state.stats && state.stats.reactionDmgMult) || 1) * 0.55;
          addEffect(state, { type: 'explosion', x: enemy.x, y: enemy.y, r: 12, maxR: burstR, color: '#4ade80', life: 0.30, maxLife: 0.30 });
          addFloatText(state, enemy.x, enemy.y - enemy.r - 14, '🧪신경 부식!', '#4ade80', 14, true);
          window.SoundEngine.play('explosion');
          forEachEnemyNear(state, enemy.x, enemy.y, burstR, (other) => {
            if (distSq(enemy.x, enemy.y, other.x, other.y) <= burstR * burstR) {
              damageEnemy(state, other, other === enemy ? burstDmg : burstDmg * 0.5, {
                source: 'aw_poison_burst', isDot: true, skipDmgMult: true, noCrit: true, color: '#4ade80'
              });
            }
          });
        }
      }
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
      const minFloor = (state && state.evolutions && state.evolutions.aw_slow_glacier) ? 0.16 : 0.22;
      enemy.status.slowMult = Math.max(minFloor, Math.min(enemy.status.slowMult || 1, rawMult - slowBonus));
    }

    // 원소 연쇄 반응 9종 체크 (최대 연쇄 깊이 2로 무한 루프 방지)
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
    if ((type === 'slow' || type === 'poison') && hasSlow && hasPoison && !enemy.dead) {
      triggerElementalReaction(state, enemy, 'react_frost_plague', chainDepth);
    }
    // 💎 프로스트 섀터(aw_slow_shatter): 냉기 적 기절 시 얼음 파쇄 폭발
    if (type === 'stun' && hasSlow && !enemy.dead && state.evolutions && state.evolutions.aw_slow_shatter) {
      const shR = 82 * Math.min(1.25, (state.stats && state.stats.areaMult) || 1);
      const sLv = Math.min(state.level || 1, 50) + Math.max(0, (state.level || 1) - 50) * 0.25;
      const shDmg = (28 + sLv * 2.0) * ((state.stats && state.stats.reactionDmgMult) || 1) * 0.55;
      addEffect(state, { type: 'frost', x: enemy.x, y: enemy.y, r: 10, maxR: shR, color: '#67e8f9', life: 0.24, maxLife: 0.24 });
      forEachEnemyNear(state, enemy.x, enemy.y, shR, (other) => {
        if (distSq(enemy.x, enemy.y, other.x, other.y) <= shR * shR) {
          damageEnemy(state, other, shDmg, { source: 'aw_slow_shatter', isDot: true, skipDmgMult: true, noCrit: true, color: '#67e8f9' });
        }
      });
    }
  }

  const ELEMENTAL_STATUS_SET = new Set(['burn', 'slow', 'shock', 'poison']);
  // v7.21 이원화 원소 정책(A안): Lv.1~4 기본 무기는 원소 부여 금지, 핵심 원소 컨셉 Lv.5 진화만 예외 허용
  const ELEMENTAL_EVO_WHITELIST = new Set([
    // 🔥 화염 핵심 진화
    'evo_inferno', 'evo_flash_over', 'evo_armageddon', 'evo_starfall_rain',
    'evo_ignition_trail', 'evo_phoenix_wake', 'evo_solar_javelin', 'evo_crimson_cataclysm', 'evo_hellfire',
    // ⚡ 전격 핵심 진화
    'evo_tempest', 'evo_overcharge_arc', 'evo_storm_judgment', 'evo_storm_cloud',
    'evo_mjolnir', 'evo_thunder_anvil', 'evo_voltrunner', 'evo_emp_capacitor',
    'evo_fortress', 'evo_arc_tether',
    // ❄️ 냉기 핵심 진화
    'evo_absolute_zero', 'evo_permafrost_field', 'evo_glacier_lance',
    'evo_frost_impale', 'evo_blizzard', 'evo_aurora_wisp',
    // ☠️ 맹독 핵심 진화
    'evo_blight_cloud', 'evo_crimson_chains', 'evo_blood_binder',
    'evo_hemorrhage_domain', 'evo_crimson_stalker'
  ]);

  function isWeaponOrEvoSource(srcId) {
    if (!srcId) return false;
    if (EVO_MAP[srcId]) return true;
    const u = UPGRADE_MAP[srcId];
    return !!(u && u.slotType === 'weapon');
  }

  function canSourceApplyElemental(srcId) {
    if (!srcId) return true;
    if (!isWeaponOrEvoSource(srcId)) return true; // 원소 코어, 각성, 액티브 스킬, 반응, 바이옴 기믹 허용
    return ELEMENTAL_EVO_WHITELIST.has(srcId);
  }

  function tryApplyCoreStatuses(state, enemy) {
    const u = state.upgrades;
    if (u.st_burn > 0 && Math.random() < 0.32 + u.st_burn * 0.10) {
      applyStatus(state, enemy, 'burn', 3.5, { dps: (9 + u.st_burn * 6) * state.stats.dmgMult });
    }
    if (u.st_shock > 0 && Math.random() < 0.30 + u.st_shock * 0.10) {
      applyStatus(state, enemy, 'shock', 3.0, { dmg: (11 + u.st_shock * 7) * state.stats.dmgMult });
    }
    if (u.st_poison > 0 && Math.random() < 0.36 + u.st_poison * 0.10) {
      applyStatus(state, enemy, 'poison', 4.5, { dps: (6 + u.st_poison * 4) * state.stats.dmgMult });
    }
    if (u.st_mark > 0 && Math.random() < 0.28 + u.st_mark * 0.10) {
      applyStatus(state, enemy, 'mark', 5.0, { bonus: 0.15 + u.st_mark * 0.03 });
    }
    if (u.st_stun > 0 && Math.random() < 0.10 + u.st_stun * 0.04) {
      applyStatus(state, enemy, 'stun', 0.65 + u.st_stun * 0.15);
    }
    if (u.st_slow > 0 && Math.random() < 0.32 + u.st_slow * 0.09) {
      applyStatus(state, enemy, 'slow', 2.6 + u.st_slow * 0.32, { slowMult: Math.max(0.32, 0.60 - u.st_slow * 0.05) });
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

    // 진화 무기 직접 데미지 보정 (×1.45)
    if (!opts.skipDmgMult && !opts.isDot && opts.source && EVO_MAP[opts.source]) {
      dmg *= 1.45;
    }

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
    // 💨 위상 드라이브(relic_phase_drive): 그레이즈 후 3.5초간 공격력 증가
    if ((state.player.grazeBoostTimer || 0) > 0 && (stats.grazeDmgBonus || 0) > 0) {
      dmg *= (1 + stats.grazeDmgBonus);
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
    // 💎 프로스트 섀터(aw_slow_shatter): 냉기 적 피해 +16%
    if (state.evolutions && state.evolutions.aw_slow_shatter && enemy.status && enemy.status.slow > 0) {
      dmg *= 1.16;
    }
    // ⚡ 과전압 취약(aw_shock_vuln): 감전 적 실드 파괴력 +45%
    if (state.evolutions && state.evolutions.aw_shock_vuln && (enemy.shield || 0) > 0 && enemy.status && enemy.status.shock && enemy.status.shock.time > 0) {
      dmg *= 1.45;
    }
    // ☣️ 블라이트 클라우드(evo_blight_cloud): 부식 디버프 적 받는 피해 +18%
    if ((enemy._corrodeUntil || 0) > (state.elapsed || 0)) {
      dmg *= 1.18;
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
        enemy.hitFlash = 0.05;
        enemy.hitScale = isCrit ? 1.26 : 1.15;
        recordDamage(state, opts.source || 'pulse', preShieldDmg);
        addFloatText(state, enemy.x, enemy.y - enemy.r, `${preShieldDmg}`, '#7dd3fc', isCrit ? 14 : 11, isCrit, { isNormalDmg: !isCrit, enemyId: enemy.eid, dmgAmount: preShieldDmg });
        spawnDirectionalSparks(state, enemy.x, enemy.y, Math.atan2(enemy.y - state.player.y, enemy.x - state.player.x), '#38bdf8', 3);
        if (!opts.isDot) {
          if (localCtx) window.SoundEngine.play('hit');
          tryApplyCoreStatuses(state, enemy);
          if (isCrit && (stats.critMark || 0) > 0 && !enemy.dead) {
            applyStatus(state, enemy, 'mark', 3.0, { bonus: 0.30 });
          }
          if (opts.forceStatus && opts.forceStatus !== 'stun' && (!ELEMENTAL_STATUS_SET.has(opts.forceStatus) || canSourceApplyElemental(opts.source))) {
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
      addFloatText(state, enemy.x, enemy.y + enemy.r + 18, 'SHIELD BREAK!', '#38bdf8', 13, true);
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
    enemy.hitFlash = 0.05;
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

    if (opts.forceStatus && (!ELEMENTAL_STATUS_SET.has(opts.forceStatus) || canSourceApplyElemental(opts.source))) {
      applyStatus(state, enemy, opts.forceStatus, opts.statusDur, opts.statusExtra);
    }

    // 🌩️ 연쇄 고압선(aw_shock_arc): 감전 적 타격 시 주변 2~3기 연쇄 방전 (내부 쿨 0.3초)
    if (!opts.isDot && !opts.isShockArc && state.evolutions && state.evolutions.aw_shock_arc &&
        enemy.status && enemy.status.shock && enemy.status.shock.time > 0) {
      const nowT = state.elapsed || 0;
      if ((state.player._shockArcIcd || 0) <= nowT) {
        state.player._shockArcIcd = nowT + 0.30;
        const arcDmg = (15 + (state.level || 1) * 1.7) * (state.stats.dmgMult || 1);
        const visited = new Set([enemy]);
        const pts = [{ x: enemy.x, y: enemy.y }];
        let curr = enemy;
        for (let ai = 0; ai < 3; ai++) {
          const nxt = findNearestEnemy(state, curr.x, curr.y, 175, visited);
          if (!nxt) break;
          visited.add(nxt);
          pts.push({ x: nxt.x, y: nxt.y });
          damageEnemy(state, nxt, arcDmg, { source: 'aw_shock_arc', isDot: true, skipDmgMult: true, isShockArc: true, color: '#38bdf8' });
          curr = nxt;
        }
        if (pts.length > 1) {
          addEffect(state, { type: 'lightning', points: pts, color: '#38bdf8', width: 2.6, life: 0.16, maxLife: 0.16 });
        }
      }
    }

    const txtColor = isCrit ? '#ffd166' : (opts.color || '#ffffff');
    addFloatText(state, enemy.x, enemy.y - enemy.r, isCrit ? `${dmg}!` : `${dmg}`, txtColor, isCrit ? 15 : 12, isCrit, { isNormalDmg: !isCrit, enemyId: enemy.eid, dmgAmount: dmg });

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

    // 🩸 크림슨 고유 특성: 보스·엘리트·중독 적 직격 타격 시 1.75초마다 HP +2(저체력 +3) 흡수 (처치 공백 보완)
    if (!opts.isDot && (stats.berserkScale || 0) > 0 && (enemy.isBoss || enemy.isElite || (enemy.status && enemy.status.poison && enemy.status.poison.time > 0))) {
      if ((state.player._crimsonHitHealCd || 0) <= 0 && state.player.hp < state.player.maxHp) {
        state.player._crimsonHitHealCd = 1.75;
        const healAmt = state.player.hp <= (state.player.maxHp || 100) * 0.50 ? 3 : 2;
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + healAmt);
        addFloatText(state, state.player.x, state.player.y - 18, `+${healAmt}`, '#fb7185', 11);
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
      // 🎯 데드아이 고유 특성: 치명타 처치 시 대기 중인 모든 무기 쿨타임 15% 즉시 단축 (내부 쿨 0.75초)
      if (isCrit && (stats.critKillCdr || 0) > 0 && (state.player._deadeyeCdrCd || 0) <= 0 && state.timers) {
        state.player._deadeyeCdrCd = 0.75;
        reduceAllWeaponCooldowns(state.timers, 0.85);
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
    const pSpeed = state.stats.projSpeedMult || 1;
    const ownerId = state._boundPlayer ? state._boundPlayer.id : (state.player ? state.player.id : 0);
    const baseAngle = Math.random() * Math.PI * 2;

    if (isEvoFrag) {
      if (depth < 0) {
        // 1차 대형 파편 8발 (fragDepth: 0 · 비관통)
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
            pierce: 0,
            life: 0.56, color: '#fb923c', hitSet: new Set([enemy])
          });
        }
      } else if (depth === 0) {
        // 2차 소형 파편 4발 (fragDepth: 1 — 3차 분열 차단 · 비관통)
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
            pierce: 0,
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
          pierce: 0,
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
    if (state.killsByType) {
      if (enemy.isBoss) state.killsByType.boss++;
      else if (enemy.isElite) state.killsByType.elite++;
      else state.killsByType.normal++;
    }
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
    // ❄️ 퍼머프로스트 필드(evo_permafrost_field): 냉기 적 처치 시 파쇄 폭발 (소프트캡 + 짧은 글로벌 쿨 + 치명타 제외)
    if (state.evolutions.evo_permafrost_field && enemy.status && enemy.status.slow > 0 && !killOpts.isPermafrostBurst) {
      const nowPf = state.elapsed || 0;
      if ((state.player._pfBurstCd || 0) <= nowPf) {
        state.player._pfBurstCd = nowPf + 0.06;
        const pfR = 74 * Math.min(1.35, state.stats.areaMult);
        const pfLv = Math.min(state.level || 1, 50) + Math.max(0, (state.level || 1) - 50) * 0.25;
        const pfDmg = 48 + pfLv * 0.9;
        addEffect(state, { type: 'frost', x: enemy.x, y: enemy.y, r: 10, maxR: pfR, color: '#a5f3fc', life: 0.24, maxLife: 0.24 });
        forEachEnemyNear(state, enemy.x, enemy.y, pfR, (other) => {
          if (other !== enemy && distSq(enemy.x, enemy.y, other.x, other.y) <= (pfR + other.r) * (pfR + other.r)) {
            damageEnemy(state, other, pfDmg, {
              source: 'evo_permafrost_field', color: '#a5f3fc', isPermafrostBurst: true, noCrit: true,
              forceStatus: 'slow', statusDur: 3.0, statusExtra: { slowMult: 0.60 }
            });
          }
        });
      }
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
      if (blightCnt < 4 && Math.random() < 0.40) {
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

    // 🔥 인페르노 확산(aw_burn_inferno): 화상 적 처치 시 화상 전파 + 소형 불장판 생성
    if (state.evolutions && state.evolutions.aw_burn_inferno && enemy.status && enemy.status.burn && enemy.status.burn.time > 0) {
      let spCnt = 0;
      forEachEnemyNear(state, enemy.x, enemy.y, 150, (other) => {
        if (spCnt >= 3) return false;
        if (other !== enemy && distSq(enemy.x, enemy.y, other.x, other.y) <= 150 * 150) {
          spCnt++;
          applyStatus(state, other, 'burn', 3.5, { dps: enemy.status.burn.dps || (14 * state.stats.dmgMult) });
        }
      });
      if (state.zones && state.zones.length < 44) {
        state.zones.push({
          source: 'aw_burn_inferno',
          ownerId: state._boundPlayer ? state._boundPlayer.id : (state.player ? state.player.id : 0),
          type: 'ignis_pool',
          x: enemy.x, y: enemy.y,
          r: 56 * state.stats.areaMult,
          dmg: 18,
          burnDps: 16 * state.stats.dmgMult,
          tickTimer: 0.25,
          life: 2.8,
          maxLife: 2.8
        });
      }
    }

    // 💎 프로스트 섀터(aw_slow_shatter): 냉기 적 처치 시 얼음 파쇄 폭발
    if (state.evolutions && state.evolutions.aw_slow_shatter && enemy.status && enemy.status.slow > 0 && !killOpts.isShatterKill) {
      const nowSh = state.elapsed || 0;
      if ((state.player._shatterKillCd || 0) <= nowSh) {
        state.player._shatterKillCd = nowSh + 0.06;
        const shR = 82 * Math.min(1.25, state.stats.areaMult);
        const sLv = Math.min(state.level || 1, 50) + Math.max(0, (state.level || 1) - 50) * 0.25;
        const shDmg = (28 + sLv * 2.0) * (state.stats.reactionDmgMult || 1) * 0.55;
        addEffect(state, { type: 'frost', x: enemy.x, y: enemy.y, r: 10, maxR: shR, color: '#67e8f9', life: 0.24, maxLife: 0.24 });
        forEachEnemyNear(state, enemy.x, enemy.y, shR, (other) => {
          if (other !== enemy && distSq(enemy.x, enemy.y, other.x, other.y) <= shR * shR) {
            damageEnemy(state, other, shDmg, { source: 'aw_slow_shatter', isDot: true, skipDmgMult: true, noCrit: true, isShatterKill: true, color: '#67e8f9' });
          }
        });
      }
    }

    // ☠️ 역병 전염(aw_poison_plague): 맹독 적 처치 시 주변 최대 3기 중독 전파
    if (state.stats && state.stats.poisonSpreadOnKill && enemy.status && enemy.status.poison && enemy.status.poison.time > 0) {
      let spreadCnt = 0;
      const spreadStacks = Math.max(1, Math.ceil((enemy.status.poison.stacks || 1) * 0.5));
      forEachEnemyNear(state, enemy.x, enemy.y, 145, (other) => {
        if (spreadCnt >= 3) return false;
        if (other !== enemy && distSq(enemy.x, enemy.y, other.x, other.y) <= 145 * 145) {
          spreadCnt++;
          for (let si = 0; si < spreadStacks; si++) {
            applyStatus(state, other, 'poison', 4.0, { dps: enemy.status.poison.dps || (10 * state.stats.dmgMult) }, 1);
          }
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
      const scale = window.GAME_DATA.getTimeScaling(state.stageElapsed ?? state.elapsed, state.diffId, state.stage);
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
            const thermalBossMult = (state.evolutions && state.evolutions.aw_burn_thermal && (e.isBoss || e.isElite)) ? 2.0 : 1.0;
            damageEnemy(state, e, st.burn.dps * 0.45 * (state.stats.burnDmgMult || 1) * thermalBossMult, {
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
          const frostPlagueMult = ((e._frostPlagueUntil || 0) > (state.elapsed || 0)) ? 1.55 : 1.0;
          damageEnemy(state, e, st.poison.dps * st.poison.stacks * 0.5 * frostPlagueMult, {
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
    const vampLowHpDr = ((state.stats.lowHpDr || 0) > 0 && p.hp <= (p.maxHp || 100) * 0.50) ? state.stats.lowHpDr : 0;
    const behemothShare = (state.evolutions && state.evolutions.evo_blood_behemoth && state.bats && state.bats.length > 0) ? 0.25 : 0;
    const totalDr = Math.min(0.65, (state.stats.armorDr || 0) + bashGuardDr + beaconDr + vampLowHpDr);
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
      state.hitCount = (state.hitCount || 0) + 1;
      state.camera.shake = Math.max(state.camera.shake, 8);
      window.SoundEngine.play('hurt');
    }
    addFloatText(state, p.x, p.y - 18, `-${dmg}`, '#ff3b5c', 15);
    spawnParticles(state, p.x, p.y, '#ff3b5c', 8, 150);

    triggerRetaliationEffects(state);

    if (p.hp <= 0) {
      if ((p.revives || 0) > 0) {
        p.revives--;
        p.revivesUsed = (p.revivesUsed || 0) + 1;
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


  Object.assign(C, {
    triggerElementalReaction,
    applyStatus,
    tryApplyCoreStatuses,
    isInsidePhoenixWake,
    tryPhoenixHeal,
    damageEnemy,
    spawnSlagMines,
    spawnShrapnelBurst,
    handleEnemyDeath,
    updateStatuses,
    triggerRetaliationEffects,
    damagePlayer,
    updateDownAndRevive
  });
})();