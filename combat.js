/* =========================================================
   NEON CORE SURVIVOR v5.0 - Combat & Skill System (combat.js)
   통합 스탯 / 무기 17종 & 진화 8종 / 원소 반응 4종 / 타격감 /
   특수 적 4종 AI / 6종 고유 보스 & 최종 2페이즈 / DPS·딜량 추적
   ========================================================= */

window.CombatSystem = (() => {
  const {
    CONFIG, DIFFICULTIES, CHAR_MAP, UPGRADE_MAP, CURSE_MAP,
    RELIC_MAP, ENEMIES, STATUS_META, REACTION_MAP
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
    if (state.particles.length > 300) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.35 + Math.random() * 0.85) * speed;
      state.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 1.8 + Math.random() * 2.5,
        color,
        life: 0.28 + Math.random() * 0.25,
        maxLife: 0.53
      });
    }
  }

  function spawnDirectionalSparks(state, x, y, dirAngle, color, count = 4) {
    if (state.particles.length > 300) return;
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

  function addFloatText(state, x, y, text, color = '#ffffff', size = 13, isCrit = false) {
    if (state.floatTexts.length > 90) state.floatTexts.shift();
    state.floatTexts.push({
      x: x + (Math.random() - 0.5) * 16,
      y: y - 10,
      text,
      color,
      size,
      isCrit,
      life: isCrit ? 0.78 : 0.62,
      maxLife: isCrit ? 0.78 : 0.62
    });
  }

  function addEffect(state, eff) {
    state.effects.push(eff);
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
  // 딜량 기록 & 최근 12초 평균 DPS 산출 (보스 체력 보정용)
  // =========================================================
  function recordDamage(state, sourceId, amount) {
    if (amount <= 0) return;
    const key = sourceId || 'pulse';
    state.damageLog[key] = (state.damageLog[key] || 0) + amount;
    state.dpsEvents.push({ t: state.elapsed, dmg: amount });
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

  // =========================================================
  // 1. 통합 스탯 재계산 (캐릭터 + 영구상점 + 업그레이드 + 유물 + 저주)
  // =========================================================
  function recomputeStats(state) {
    const u = state.upgrades;
    const meta = state.metaUpgrades || {};
    const charDef = CHAR_MAP[state.charId] || CHAR_MAP.runner;
    const cs = charDef.stats || {};
    const diff = DIFFICULTIES[state.diffId] || DIFFICULTIES.normal;
    const lv = (id) => u[id] || 0;
    const mlv = (id) => meta[id] || 0;
    const rlv = (id) => state.relics[id] || 0;

    let dmgMult = 1.0 + mlv('meta_dmg') * 0.06 + (state.overchargeBonus || 0);
    let cdrAdd = (cs.cdrAdd || 0) + lv('booster') * 0.05;
    let moveSpeedMult = 1.0 + (cs.moveSpeedMult || 0) + mlv('meta_spd') * 0.05 + lv('booster') * 0.11;
    let maxHp = CONFIG.PLAYER_BASE_HP + (cs.maxHpAdd || 0) + mlv('meta_hp') * 15 + lv('armor') * 25;
    let armorDr = (cs.armorDrAdd || 0) + lv('armor') * 0.08;
    let regen = lv('regen') * 1.6;
    let critChance = 0.06 + (cs.critAdd || 0) + lv('crit') * 0.07 + lv('luck') * 0.05;
    let critMult = 1.65 + lv('crit') * 0.20;
    let areaMult = 1.0 + (cs.areaMult || 0);
    let statusMult = 1.0 + (cs.statusMult || 0);
    let pickupRadius = CONFIG.PLAYER_PICKUP_RADIUS * (1 + lv('magnet') * 0.35);
    let xpMult = 1.0 + (cs.xpMult || 0) + mlv('meta_xp') * 0.08 + lv('xpamp') * 0.22;
    let luck = (cs.luckAdd || 0) + lv('luck') * 0.14;
    let bossDmgMult = 1.0;
    let vampBonus = 0;

    let weaponSlots = CONFIG.WEAPON_SLOTS_BASE;
    let passiveSlots = CONFIG.PASSIVE_SLOTS_BASE;
    let evoPassiveDiscount = 0;

    let enemyHpMult = 1.0;
    let enemySpdMult = 1.0;
    let enemyDmgMult = 1.0;
    let spawnMult = diff.spawnMult;
    let maxHpMult = 1.0;

    // 보스 유물 효과
    if (rlv('relic_reroll') > 0) luck += rlv('relic_reroll') * 0.15;
    if (rlv('relic_wpn_slot') > 0) {
      weaponSlots += rlv('relic_wpn_slot');
      dmgMult += rlv('relic_wpn_slot') * 0.10;
    }
    if (rlv('relic_pas_slot') > 0) {
      passiveSlots += rlv('relic_pas_slot');
      cdrAdd += rlv('relic_pas_slot') * 0.08;
    }
    if (rlv('relic_boss_slayer') > 0) bossDmgMult += rlv('relic_boss_slayer') * 0.32;
    if (rlv('relic_evo_catalyst') > 0) evoPassiveDiscount += 1;
    if (rlv('relic_vamp_heart') > 0) {
      maxHp += rlv('relic_vamp_heart') * 45;
      vampBonus += rlv('relic_vamp_heart') * 0.06;
    }
    if (rlv('relic_overdrive') > 0) {
      areaMult += rlv('relic_overdrive') * 0.20;
      critMult += rlv('relic_overdrive') * 0.35;
      moveSpeedMult += rlv('relic_overdrive') * 0.10;
    }

    // 저주 효과 합산
    for (const curseId of Object.keys(state.curses)) {
      const c = CURSE_MAP[curseId];
      if (!c) continue;
      const ef = c.effect;
      if (ef.dmgMult) dmgMult += ef.dmgMult;
      if (ef.cdrAdd) cdrAdd += ef.cdrAdd;
      if (ef.xpMult) xpMult += ef.xpMult;
      if (ef.luckAdd) luck += ef.luckAdd;
      if (ef.critAdd) critChance += ef.critAdd;
      if (ef.critDmgAdd) critMult += ef.critDmgAdd;
      if (ef.areaMult) areaMult += ef.areaMult;
      if (ef.maxHpMult) maxHpMult += ef.maxHpMult;
      if (ef.enemyHpMult) enemyHpMult += ef.enemyHpMult;
      if (ef.enemySpdMult) enemySpdMult += ef.enemySpdMult;
      if (ef.enemyDmgMult) enemyDmgMult += ef.enemyDmgMult;
      if (ef.spawnMult) spawnMult += ef.spawnMult;
    }

    const cdrMult = Math.max(0.32, 1 - cdrAdd);
    const moveSpeed = CONFIG.PLAYER_BASE_SPEED * Math.max(0.65, moveSpeedMult);
    maxHp = Math.max(45, Math.round(maxHp * Math.max(0.4, maxHpMult)));

    state.stats = {
      dmgMult,
      cdrMult,
      moveSpeed,
      maxHp,
      armorDr: Math.min(0.60, armorDr),
      regen,
      critChance: Math.min(0.88, critChance),
      critMult,
      areaMult,
      statusMult,
      pickupRadius,
      xpMult,
      luck,
      bossDmgMult,
      vampBonus,
      weaponSlots,
      passiveSlots,
      evoPassiveDiscount,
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

    // 실드 재충전 시간 갱신
    if (lv('shield') > 0) {
      p.shieldMaxCd = Math.max(4.5, 13 - (lv('shield') - 1) * 1.8);
      if (!p.shieldUnlocked) {
        p.shieldUnlocked = true;
        p.shieldReady = true;
        p.shieldCd = 0;
      }
    }

    // 액티브 스킬 쿨타임 갱신
    state.skills.shockwave.maxCd = Math.max(5.2, 9.5 * cdrMult);
    if (lv('dash') > 0) {
      state.skills.dash.maxCd = Math.max(1.3, (4.2 - (lv('dash') - 1) * 0.55) * cdrMult);
    }
    if (lv('timestop') > 0) {
      state.skills.timestop.maxCd = Math.max(10.5, (22 - (lv('timestop') - 1) * 2.2) * cdrMult);
    }

    syncDrones(state);
  }

  function syncDrones(state) {
    const lv = state.upgrades.drone || 0;
    const targetCount = state.evolutions.evo_swarm
      ? 5
      : (lv > 0 ? Math.min(4, 1 + Math.floor(lv / 2)) : 0); // Lv.1=1기, Lv.2=2기(오퍼레이터 시작), Lv.4=3기, Lv.5=3기(강화)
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

  // =========================================================
  // 2. 상태이상 & 원소 반응 4종
  // =========================================================
  function triggerElementalReaction(state, enemy, reactId) {
    if (!enemy || enemy.dead) return;
    if (!enemy.reactCd) enemy.reactCd = {};
    if ((enemy.reactCd[reactId] || 0) > 0) return;
    enemy.reactCd[reactId] = 0.95;

    const stMult = state.stats.statusMult;
    const area = state.stats.areaMult;
    const meta = REACTION_MAP[reactId];

    if (reactId === 'react_overload') {
      // 🔥 화상 + ⚡ 감전 -> 과부하 광역 폭발
      const blastR = 108 * area;
      const dmg = (55 + state.level * 5.5) * stMult;
      addEffect(state, { type: 'explosion', x: enemy.x, y: enemy.y, r: 12, maxR: blastR, color: '#ff9f1c', life: 0.30, maxLife: 0.30 });
      spawnParticles(state, enemy.x, enemy.y, '#ff9f1c', 12, 190);
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '과부하!', '#ff9f1c', 14, true);
      window.SoundEngine.play('explosion');
      for (const other of state.enemies) {
        if (!other.dead && distSq(enemy.x, enemy.y, other.x, other.y) <= blastR * blastR) {
          damageEnemy(state, other, dmg, { source: 'react_overload', isDot: true, color: '#ff9f1c', knockback: 38 });
        }
      }
      if (enemy.status.burn) enemy.status.burn.time *= 0.45;
      if (enemy.status.shock) enemy.status.shock.time *= 0.45;
    } else if (reactId === 'react_combustion') {
      // 🔥 화상 + ☠️ 중독 -> 맹독 중첩 연소 폭딜
      const stacks = enemy.status.poison ? Math.max(1, enemy.status.poison.stacks) : 1;
      const burstDmg = (34 * stacks + 26 + state.level * 3) * stMult;
      const splashR = 78 * area;
      addEffect(state, { type: 'explosion', x: enemy.x, y: enemy.y, r: 10, maxR: splashR, color: '#a3e635', life: 0.28, maxLife: 0.28 });
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, `맹독 연소 x${stacks}!`, '#a3e635', 14, true);
      window.SoundEngine.play('explosion');
      damageEnemy(state, enemy, burstDmg, { source: 'react_combustion', isDot: true, color: '#a3e635' });
      for (const other of state.enemies) {
        if (other !== enemy && !other.dead && distSq(enemy.x, enemy.y, other.x, other.y) <= splashR * splashR) {
          damageEnemy(state, other, burstDmg * 0.5, { source: 'react_combustion', isDot: true, color: '#a3e635' });
        }
      }
      if (enemy.status.poison) enemy.status.poison.stacks = Math.max(1, Math.floor(stacks / 2));
    } else if (reactId === 'react_shatter') {
      // ❄️ 냉기 + 💫 기절 -> 빙결 파쇄 (체력 비례 추가 피해)
      const pctDmg = enemy.isBoss ? Math.min(480, enemy.maxHp * 0.035) : enemy.maxHp * 0.18;
      const dmg = (48 + state.level * 4 + pctDmg) * stMult;
      addEffect(state, { type: 'frost', x: enemy.x, y: enemy.y, r: 10, maxR: 72 * area, color: '#67e8f9', life: 0.26, maxLife: 0.26 });
      spawnParticles(state, enemy.x, enemy.y, '#67e8f9', 10, 175);
      addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '파쇄!', '#67e8f9', 15, true);
      window.SoundEngine.play('crit');
      damageEnemy(state, enemy, dmg, { source: 'react_shatter', isDot: true, skipDmgMult: true, color: '#67e8f9' });
    } else if (reactId === 'react_superconduct') {
      // ⚡ 감전 + 🎯 표식 -> 고압 연쇄
      const dmg = (44 + state.level * 4.5) * stMult;
      const visited = new Set([enemy]);
      const pts = [{ x: enemy.x, y: enemy.y }];
      let curr = enemy;
      for (let i = 0; i < 3; i++) {
        const next = findNearestEnemy(state, curr.x, curr.y, 230, visited);
        if (!next) break;
        visited.add(next);
        pts.push({ x: next.x, y: next.y });
        damageEnemy(state, next, dmg, { source: 'react_superconduct', isDot: true, color: '#f472b6' });
        curr = next;
      }
      if (pts.length > 1) {
        addEffect(state, { type: 'lightning', points: pts, color: '#f472b6', width: 3, life: 0.20, maxLife: 0.20 });
        addFloatText(state, enemy.x, enemy.y - enemy.r - 12, '고압 연쇄!', '#f472b6', 14, true);
        window.SoundEngine.play('thunder');
      }
    }
    return !!meta;
  }

  function applyStatus(state, enemy, type, duration, extra = {}) {
    if (!enemy || enemy.dead) return;
    if (!enemy.status) enemy.status = {};

    // 실드가 남아있는 적은 기절 면역
    if (type === 'stun' && (enemy.shield || 0) > 0) return;

    const meta = STATUS_META[type];
    const stMult = state ? state.stats.statusMult : 1;
    const dur = (duration || (meta ? meta.duration : 3.0)) * stMult;

    if (type === 'stun' && enemy.isBoss) {
      enemy.status.stun = Math.max(enemy.status.stun || 0, dur * 0.30);
    } else if (type === 'poison') {
      const cur = enemy.status.poison || { time: 0, stacks: 0, dps: 0 };
      cur.time = Math.max(cur.time, dur);
      cur.stacks = Math.min(STATUS_META.poison.maxStacks, cur.stacks + 1);
      cur.dps = Math.max(cur.dps, (extra.dps || 6) * stMult);
      enemy.status.poison = cur;
    } else if (type === 'burn') {
      const cur = enemy.status.burn || { time: 0, dps: 0 };
      cur.time = Math.max(cur.time, dur);
      cur.dps = Math.max(cur.dps, (extra.dps || 10) * stMult);
      enemy.status.burn = cur;
    } else if (type === 'shock') {
      const cur = enemy.status.shock || { time: 0, tick: 0.4, dmg: 0 };
      cur.time = Math.max(cur.time, dur);
      cur.dmg = Math.max(cur.dmg, (extra.dmg || 10) * stMult);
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
    }

    // 원소 반응 판정
    if (!state) return;
    const s = enemy.status;
    const hasBurn = s.burn && s.burn.time > 0;
    const hasShock = s.shock && s.shock.time > 0;
    const hasPoison = s.poison && s.poison.time > 0;
    const hasMark = s.mark && s.mark.time > 0;
    const hasSlow = s.slow && s.slow > 0;
    const hasStun = s.stun && s.stun > 0;

    if ((type === 'burn' || type === 'shock') && hasBurn && hasShock) {
      triggerElementalReaction(state, enemy, 'react_overload');
    } else if ((type === 'burn' || type === 'poison') && hasBurn && hasPoison) {
      triggerElementalReaction(state, enemy, 'react_combustion');
    } else if ((type === 'slow' || type === 'stun') && hasSlow && hasStun) {
      triggerElementalReaction(state, enemy, 'react_shatter');
    } else if ((type === 'shock' || type === 'mark') && hasShock && hasMark) {
      triggerElementalReaction(state, enemy, 'react_superconduct');
    }
  }

  function tryApplyCoreStatuses(state, enemy) {
    const u = state.upgrades;
    if (u.st_burn > 0 && Math.random() < 0.24 + u.st_burn * 0.10) {
      applyStatus(state, enemy, 'burn', 3.5, { dps: (8 + u.st_burn * 6) * state.stats.dmgMult });
    }
    if (u.st_shock > 0 && Math.random() < 0.22 + u.st_shock * 0.10) {
      applyStatus(state, enemy, 'shock', 3.0, { dmg: (10 + u.st_shock * 7) * state.stats.dmgMult });
    }
    if (u.st_poison > 0 && Math.random() < 0.30 + u.st_poison * 0.10) {
      applyStatus(state, enemy, 'poison', 4.5, { dps: (5 + u.st_poison * 4) * state.stats.dmgMult });
    }
    if (u.st_mark > 0 && Math.random() < 0.28 + u.st_mark * 0.10) {
      applyStatus(state, enemy, 'mark', 5.0, { bonus: 0.25 + u.st_mark * 0.05 });
    }
    if (u.st_stun > 0 && Math.random() < 0.09 + u.st_stun * 0.04) {
      applyStatus(state, enemy, 'stun', 0.65 + u.st_stun * 0.15);
    }
  }

  // =========================================================
  // 3. 적 피해 & 실드 흡수 & 타격감 & 사망 처리
  // =========================================================
  function damageEnemy(state, enemy, rawDmg, opts = {}) {
    if (!enemy || enemy.dead) return false;
    if ((enemy.invulnTimer || 0) > 0) return false;

    const stats = state.stats;
    let dmg = rawDmg * (opts.skipDmgMult ? 1 : stats.dmgMult);
    if (enemy.isBoss || enemy.isElite) {
      dmg *= stats.bossDmgMult;
    }

    let isCrit = false;
    if (!opts.noCrit && Math.random() < stats.critChance + (opts.bonusCrit || 0)) {
      isCrit = true;
      dmg *= stats.critMult;
    }

    if (enemy.status && enemy.status.mark && enemy.status.mark.time > 0) {
      dmg *= (1 + enemy.status.mark.bonus);
    }

    dmg = Math.max(1, Math.round(dmg));
    enemy.hitFlash = 0.12;
    enemy.hitScale = isCrit ? 1.28 : 1.16;

    // 딜량 미터기 및 평균 DPS 기록
    recordDamage(state, opts.source || 'pulse', dmg);

    // 실드가 남아있는 경우: 실드 선타격 + 일격 초과 피해 흡수
    if ((enemy.shield || 0) > 0) {
      enemy.shield -= dmg;
      addFloatText(state, enemy.x, enemy.y - enemy.r, `${dmg}`, '#7dd3fc', isCrit ? 14 : 11, isCrit);
      spawnDirectionalSparks(state, enemy.x, enemy.y, Math.atan2(enemy.y - state.player.y, enemy.x - state.player.x), '#38bdf8', 3);
      if (enemy.shield <= 0) {
        enemy.shield = 0;
        addEffect(state, { type: 'ring', x: enemy.x, y: enemy.y, r: enemy.r, maxR: enemy.r + 36, color: '#38bdf8', life: 0.26, maxLife: 0.26 });
        addFloatText(state, enemy.x, enemy.y - enemy.r - 14, 'SHIELD BREAK!', '#38bdf8', 13, true);
        window.SoundEngine.play('shield');
      } else if (!opts.isDot) {
        window.SoundEngine.play('hit');
      }
      if (!opts.isDot) tryApplyCoreStatuses(state, enemy);
      return false;
    }

    enemy.hp -= dmg;

    if (!opts.isDot) {
      tryApplyCoreStatuses(state, enemy);
      window.SoundEngine.play(isCrit ? 'crit' : 'hit');
      // 치명타 타격감: 짧은 히트스톱 + 방향성 스파크
      if (isCrit) {
        spawnDirectionalSparks(state, enemy.x, enemy.y, Math.atan2(enemy.y - state.player.y, enemy.x - state.player.x), '#ffd166', 4);
        if ((state.hitstopCd || 0) <= 0) {
          state.hitstop = 0.026;
          state.hitstopCd = 0.28;
        }
      }
    }

    if (opts.forceStatus) {
      applyStatus(state, enemy, opts.forceStatus, opts.statusDur, opts.statusExtra);
    }

    const txtColor = isCrit ? '#ffd166' : (opts.color || '#ffffff');
    addFloatText(state, enemy.x, enemy.y - enemy.r, isCrit ? `${dmg}!` : `${dmg}`, txtColor, isCrit ? 15 : 12, isCrit);

    if (opts.knockback && !enemy.isBoss) {
      const a = Math.atan2(enemy.y - state.player.y, enemy.x - state.player.x);
      enemy.x = clamp(enemy.x + Math.cos(a) * opts.knockback, 20, CONFIG.WORLD_SIZE - 20);
      enemy.y = clamp(enemy.y + Math.sin(a) * opts.knockback, 20, CONFIG.WORLD_SIZE - 20);
    }

    if (enemy.hp <= 0) {
      handleEnemyDeath(state, enemy);
      return true;
    }
    return false;
  }

  function handleEnemyDeath(state, enemy) {
    if (enemy.dead) return;
    enemy.dead = true;

    // 분신(Decoy)은 처치 시 보석/킬 카운트 없이 연기처럼 소멸
    if (enemy.isDecoy) {
      spawnParticles(state, enemy.x, enemy.y, '#c084fc', 10, 150);
      return;
    }

    state.kills++;

    // 킬 콤보 버프 누적
    state.combo.count = Math.min(CONFIG.COMBO_MAX, state.combo.count + 1);
    state.combo.timer = CONFIG.COMBO_DURATION;

    spawnParticles(state, enemy.x, enemy.y, enemy.color, enemy.isBoss ? 38 : 9, enemy.isBoss ? 280 : 145);
    window.SoundEngine.play(enemy.isBoss ? 'explosion' : 'kill');

    // 분열탄(Shrapnel) 발동
    const shrapLv = state.upgrades.shrapnel || 0;
    if (shrapLv > 0) {
      const count = 3 + shrapLv;
      const baseAngle = Math.random() * Math.PI * 2;
      const pierceBonus = state.upgrades.pierce || 0;
      for (let i = 0; i < count; i++) {
        const a = baseAngle + (Math.PI * 2 * i) / count;
        state.bullets.push({
          kind: 'shrapnel',
          source: 'shrapnel',
          x: enemy.x, y: enemy.y,
          vx: Math.cos(a) * 395,
          vy: Math.sin(a) * 395,
          r: 3.5,
          dmg: 14 + shrapLv * 7,
          pierce: 1 + Math.floor(shrapLv / 2) + Math.floor(pierceBonus / 2),
          life: 0.48,
          color: '#fb923c',
          hitSet: new Set([enemy])
        });
      }
    }

    // 흡혈 탄환 & 진홍 심장 유물 발동
    const vampLv = state.upgrades.vamp || 0;
    const vampChance = (vampLv > 0 ? (0.08 + vampLv * 0.05) : 0) + (state.stats.vampBonus || 0);
    if (vampChance > 0 && Math.random() < vampChance) {
      const heal = 2.5 + vampLv * 1.4 + (state.relics.relic_vamp_heart || 0) * 2;
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + heal);
      addFloatText(state, state.player.x, state.player.y - 18, `+${Math.round(heal)}`, '#4ade80', 12);
    }

    // 슬라임 & 군체 분열기 분열 (0.28~0.35초 무적 상태로 튕겨 나와 단발 광역기 순삭 방지)
    const def = ENEMIES[enemy.type];
    if (def && def.splits > 0) {
      const childKey = def.splitType || 'mini';
      const childDef = ENEMIES[childKey] || ENEMIES.mini;
      const scale = window.GAME_DATA.getTimeScaling(state.elapsed, state.diffId);
      for (let i = 0; i < def.splits; i++) {
        if (state.enemies.length >= CONFIG.MAX_ENEMIES + 12) break;
        const ang = (Math.PI * 2 * i) / def.splits + Math.random() * 0.5;
        const cHp = Math.round(childDef.hp * scale.hpMult * state.stats.enemyHpMult);
        state.enemies.push({
          type: childKey,
          x: clamp(enemy.x + Math.cos(ang) * 22, 24, CONFIG.WORLD_SIZE - 24),
          y: clamp(enemy.y + Math.sin(ang) * 22, 24, CONFIG.WORLD_SIZE - 24),
          r: childDef.r,
          hp: cHp, maxHp: cHp,
          shield: 0, maxShield: 0,
          spd: childDef.spd * scale.spdMult * state.stats.enemySpdMult,
          dmg: Math.round(childDef.dmg * scale.dmgMult * state.stats.enemyDmgMult),
          xp: childDef.xp,
          color: childDef.color,
          shape: childDef.shape,
          hitFlash: 0,
          hitScale: 1,
          invulnTimer: def.splitInvuln || 0.32,
          ejectVx: Math.cos(ang) * 185,
          ejectVy: Math.sin(ang) * 185,
          status: {},
          reactCd: {}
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

    // 행운 기반 아이템 드롭 (회복 키트 / 자석)
    const luckyBonus = state.stats.luck;
    if (enemy.isBoss || enemy.isElite || Math.random() < 0.017 + luckyBonus * 0.028) {
      const isMagnet = Math.random() < 0.35;
      state.pickups.push({
        x: enemy.x,
        y: enemy.y,
        type: isMagnet ? 'magnet' : 'heal',
        r: 10
      });
    }

    // 보스 처치 시 슬로우모션 + 연쇄 폭발 + 유물 상자 낙하
    if (enemy.isBoss) {
      state.slowMo = { timer: enemy.isFinal ? 1.35 : 0.72, scale: 0.22 };
      state.camera.shake = Math.max(state.camera.shake, enemy.isFinal ? 26 : 16);
      state.screenFlash = { color: enemy.isFinal ? '#ffd166' : enemy.color, alpha: 0.45 };

      for (let k = 0; k < 4; k++) {
        const ang = (Math.PI * 2 * k) / 4 + Math.random() * 0.5;
        addEffect(state, {
          type: 'explosion',
          x: enemy.x + Math.cos(ang) * 28,
          y: enemy.y + Math.sin(ang) * 28,
          r: 14, maxR: enemy.isFinal ? 190 : 120,
          color: k % 2 === 0 ? '#ffd166' : enemy.color,
          life: 0.52, maxLife: 0.52
        });
      }

      // 최종 보스 결계 & 위험 장판 해제
      state.bossArena = null;
      state.bossHazards = [];
      // 보스 소속 분신 정리
      state.enemies.forEach(other => { if (other.isDecoy) other.dead = true; });

      // 중간 보스(10~50, 무한 보스): 보스 자리에 빛나는 유물 상자 낙하!
      if (!enemy.isFinal || state.endless) {
        state.chests.push({
          x: enemy.x,
          y: enemy.y,
          r: 17,
          bob: 0,
          bossStage: enemy.bossStage || state.stage
        });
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
          damageEnemy(state, e, st.burn.dps * 0.45, {
            source: 'status_burn', isDot: true, skipDmgMult: true, noCrit: true, color: '#ff6b35'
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
            source: 'status_poison', isDot: true, skipDmgMult: true, noCrit: true, color: '#4ade80'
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
              source: 'status_shock', isDot: true, skipDmgMult: true, noCrit: true, color: '#38bdf8'
            });
            addEffect(state, {
              type: 'lightning',
              points: [{ x: e.x, y: e.y }, { x: nearby.x, y: nearby.y }],
              color: '#38bdf8',
              life: 0.14, maxLife: 0.14
            });
          }
        }
      }

      if (st.mark && st.mark.time > 0) st.mark.time -= dt;
      if (st.stun && st.stun > 0) st.stun -= dt;
      if (st.slow && st.slow > 0) st.slow -= dt;
    }
  }

  // =========================================================
  // 4. 플레이어 피격 & 자동 부활 처리
  // =========================================================
  function damagePlayer(state, rawDmg) {
    const p = state.player;
    if (p.invuln > 0 || p.dashTimer > 0) return;

    // 에너지 실드 1회 무효화
    if (p.shieldReady) {
      p.shieldReady = false;
      p.shieldCd = p.shieldMaxCd;
      p.invuln = 0.55;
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
      return;
    }

    const dmg = Math.max(1, Math.round(rawDmg * (1 - state.stats.armorDr)));
    p.hp -= dmg;
    p.invuln = 0.42;
    state.camera.shake = Math.max(state.camera.shake, 8);
    window.SoundEngine.play('hurt');
    addFloatText(state, p.x, p.y - 18, `-${dmg}`, '#ff3b5c', 15);
    spawnParticles(state, p.x, p.y, '#ff3b5c', 8, 150);

    // 가시 장갑 반사 충격파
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

    if (p.hp <= 0) {
      // 불사조 / 예비 부활 코어 발동!
      if ((p.revives || 0) > 0) {
        p.revives--;
        p.hp = Math.round(p.maxHp * 0.50);
        p.invuln = 2.6;
        state.camera.shake = 18;
        state.screenFlash = { color: '#ffd166', alpha: 0.5 };
        window.SoundEngine.play('evolution');
        addEffect(state, { type: 'shockwave', x: p.x, y: p.y, r: 20, maxR: 380, color: '#ffd166', life: 0.55, maxLife: 0.55 });
        addFloatText(state, p.x, p.y - 28, '💖 REVIVE!', '#ffd166', 18, true);

        // 주변 탄환 전소 + 적 넉백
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
      if (state.callbacks && state.callbacks.onPlayerDeath) {
        state.callbacks.onPlayerDeath();
      }
    }
  }

  // =========================================================
  // 5. 액티브 스킬 3종 (충격파 / 대시 / 시간정지)
  // =========================================================
  function triggerShockwave(state) {
    const sk = state.skills.shockwave;
    if (sk.cd > 0) return false;
    sk.cd = sk.maxCd;

    const p = state.player;
    const radius = 265 * state.stats.areaMult;
    const dmg = (45 + state.level * 5.5) * state.stats.dmgMult;

    window.SoundEngine.play('shockwave');
    state.camera.shake = Math.max(state.camera.shake, 11);
    addEffect(state, { type: 'shockwave', x: p.x, y: p.y, r: 20, maxR: radius, color: '#00f0ff', life: 0.42, maxLife: 0.42 });

    state.eBullets = state.eBullets.filter(b => distSq(p.x, p.y, b.x, b.y) > radius * radius);

    for (const e of state.enemies) {
      if (e.dead) continue;
      if (distSq(p.x, p.y, e.x, e.y) <= radius * radius) {
        damageEnemy(state, e, dmg, { source: 'shockwave', skipDmgMult: true, color: '#00f0ff', knockback: 75 });
      }
    }
    return true;
  }

  function triggerDash(state, dirX, dirY) {
    const lv = state.upgrades.dash || 0;
    const sk = state.skills.dash;
    if (lv <= 0 || sk.cd > 0) return false;

    sk.cd = sk.maxCd;
    const p = state.player;
    let dx = dirX;
    let dy = dirY;
    if (dx === 0 && dy === 0) {
      dx = p.facingX || 1;
      dy = p.facingY || 0;
    }
    const len = Math.hypot(dx, dy) || 1;
    const comboSpd = 1 + getComboBuffs(state).spdBonus;
    p.dashTimer = 0.19 + lv * 0.02;
    p.dashVx = (dx / len) * (state.stats.moveSpeed * comboSpd * 3.15);
    p.dashVy = (dy / len) * (state.stats.moveSpeed * comboSpd * 3.15);
    p.invuln = Math.max(p.invuln, p.dashTimer + 0.12);

    window.SoundEngine.play('dash');
    spawnParticles(state, p.x, p.y, '#00f0ff', 10, 145);
    return true;
  }

  function triggerTimestop(state) {
    const lv = state.upgrades.timestop || 0;
    const sk = state.skills.timestop;
    if (lv <= 0 || sk.cd > 0) return false;

    sk.cd = sk.maxCd;
    sk.active = 2.6 + (lv - 1) * 0.7;
    window.SoundEngine.play('timestop');
    addEffect(state, { type: 'ring', x: state.player.x, y: state.player.y, r: 20, maxR: 620, color: '#c084fc', life: 0.55, maxLife: 0.55 });
    addFloatText(state, state.player.x, state.player.y - 26, 'TIME STOP!', '#e9d5ff', 16, true);
    return true;
  }

  // =========================================================
  // 6. 자동 무기 발사 루프 (보유한 무기만 발사!)
  // =========================================================
  function firePulseShot(state, originX, originY, target, isClone = false) {
    const u = state.upgrades;
    const pulseLv = u.pulse || 0;
    const cloneLv = u.clone || 0;
    const multiLv = u.multishot || 0;
    const pierceLv = u.pierce || 0;

    const count = isClone ? Math.max(1, 1 + Math.floor(multiLv / 2)) : (1 + multiLv);
    const baseAngle = Math.atan2(target.y - originY, target.x - originX);
    const spread = 0.14;
    const speed = 510 * (1 + pierceLv * 0.10);
    const dmg = isClone
      ? (15 + cloneLv * 7 + pulseLv * 3)
      : Math.round(18 * Math.pow(1.22, Math.max(0, pulseLv - 1)));

    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * spread;
      const a = baseAngle + offset;
      state.bullets.push({
        kind: 'pulse',
        source: isClone ? 'clone' : 'pulse',
        x: originX, y: originY,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        r: isClone ? 3.5 : 4.2,
        dmg,
        pierce: pierceLv,
        life: 1.35,
        color: isClone ? '#c084fc' : '#00f0ff',
        hitSet: new Set()
      });
    }
  }

  function updateWeapons(state, dt) {
    const u = state.upgrades;
    const evo = state.evolutions;
    const t = state.timers;
    const p = state.player;
    const comboCdr = 1 - getComboBuffs(state).cdrBonus;
    const cdr = state.stats.cdrMult * comboCdr;
    const area = state.stats.areaMult;
    const multiLv = u.multishot || 0;
    const pierceLv = u.pierce || 0;

    // 1) 펄스 캐논 (펄스 캐논을 보유한 경우에만 본체 발사!)
    const pulseLv = u.pulse || 0;
    if (pulseLv > 0) {
      t.pulse = (t.pulse || 0) - dt;
      if (t.pulse <= 0) {
        const target = findNearestEnemy(state, p.x, p.y, 560);
        if (target) {
          t.pulse = Math.max(0.11, (0.45 / (1 + (pulseLv - 1) * 0.12)) * cdr);
          firePulseShot(state, p.x, p.y, target, false);
          window.SoundEngine.play('shoot');
        }
      }
    }

    // 1-b) 홀로 분신 독립 사격 (펄스 캐논 없이도 작동)
    const cloneLv = u.clone || 0;
    if (cloneLv > 0 && state.clones.length > 0) {
      t.clone = (t.clone || 0) - dt;
      if (t.clone <= 0) {
        const target = findNearestEnemy(state, p.x, p.y, 520);
        if (target) {
          t.clone = Math.max(0.22, (0.56 - cloneLv * 0.05) * cdr);
          for (const cl of state.clones) {
            firePulseShot(state, cl.x, cl.y, target, true);
          }
        }
      }
    }

    // 2) 체인 라이트닝 / 테슬라 템페스트(진화)
    const chainLv = u.chain || 0;
    if (chainLv > 0) {
      t.chain = (t.chain || 0) - dt;
      if (t.chain <= 0) {
        const isEvo = !!evo.evo_tempest;
        const first = findNearestEnemy(state, p.x, p.y, isEvo ? 500 : 390);
        if (first) {
          t.chain = (isEvo ? 0.82 : Math.max(0.72, 1.75 - chainLv * 0.18)) * cdr;
          const jumps = isEvo ? 10 : (2 + chainLv);
          const dmg = isEvo ? 72 : (20 + chainLv * 11);
          const visited = new Set();
          const pts = [{ x: p.x, y: p.y }];
          let curr = first;

          for (let j = 0; j < jumps && curr; j++) {
            visited.add(curr);
            pts.push({ x: curr.x, y: curr.y });
            damageEnemy(state, curr, dmg, {
              source: isEvo ? 'evo_tempest' : 'chain',
              color: isEvo ? '#fde047' : '#38bdf8',
              forceStatus: isEvo ? 'shock' : null,
              statusExtra: isEvo ? { dmg: 26 * state.stats.dmgMult } : null
            });
            curr = findNearestEnemy(state, curr.x, curr.y, isEvo ? 265 : 205, visited);
          }

          addEffect(state, {
            type: 'lightning',
            points: pts,
            color: isEvo ? '#fde047' : '#38bdf8',
            width: isEvo ? 3.5 : 2.3,
            life: 0.22, maxLife: 0.22
          });
          window.SoundEngine.play('thunder');
        }
      }
    }

    // 3) 호밍 미사일 / 클러스터 미사일(진화)
    const homingLv = u.homing || 0;
    if (homingLv > 0) {
      t.homing = (t.homing || 0) - dt;
      if (t.homing <= 0) {
        const isEvo = !!evo.evo_cluster;
        const target = findNearestEnemy(state, p.x, p.y, 640);
        if (target) {
          t.homing = (isEvo ? 1.15 : Math.max(0.88, 2.15 - homingLv * 0.22)) * cdr;
          const count = (isEvo ? 3 : (1 + Math.floor(homingLv / 2))) + Math.floor(multiLv / 2);
          for (let i = 0; i < count; i++) {
            const a = Math.atan2(target.y - p.y, target.x - p.x) + (i - (count - 1) / 2) * 0.32;
            state.bullets.push({
              kind: isEvo ? 'cluster' : 'homing',
              source: isEvo ? 'evo_cluster' : 'homing',
              x: p.x, y: p.y,
              vx: Math.cos(a) * (isEvo ? 345 : 295),
              vy: Math.sin(a) * (isEvo ? 345 : 295),
              speed: isEvo ? 375 : 325,
              r: isEvo ? 7 : 5,
              dmg: isEvo ? 78 : (27 + homingLv * 12),
              blastR: (isEvo ? 80 : 52) * area,
              life: 3.0,
              color: isEvo ? '#ffd166' : '#ff6b8b',
              hitSet: new Set()
            });
          }
          window.SoundEngine.play('shoot');
        }
      }
    }

    // 4) 노바 펄스 링
    const novaLv = u.nova || 0;
    if (novaLv > 0) {
      t.nova = (t.nova || 0) - dt;
      if (t.nova <= 0) {
        t.nova = Math.max(1.45, 3.5 - novaLv * 0.35) * cdr;
        const r = (128 + novaLv * 24) * area;
        const dmg = 24 + novaLv * 12;
        addEffect(state, { type: 'nova', x: p.x, y: p.y, r: 14, maxR: r, color: '#ff2a85', life: 0.34, maxLife: 0.34 });
        for (const e of state.enemies) {
          if (!e.dead && distSq(p.x, p.y, e.x, e.y) <= r * r) {
            damageEnemy(state, e, dmg, { source: 'nova', color: '#ff6ba9', knockback: 38 });
          }
        }
      }
    }

    // 5) 프로스트 웨이브
    const frostLv = u.frost || 0;
    if (frostLv > 0) {
      t.frost = (t.frost || 0) - dt;
      if (t.frost <= 0) {
        t.frost = Math.max(1.9, 4.2 - frostLv * 0.38) * cdr;
        const r = (155 + frostLv * 26) * area;
        const dmg = 16 + frostLv * 8;
        addEffect(state, { type: 'frost', x: p.x, y: p.y, r: 16, maxR: r, color: '#67e8f9', life: 0.40, maxLife: 0.40 });
        for (const e of state.enemies) {
          if (!e.dead && distSq(p.x, p.y, e.x, e.y) <= r * r) {
            damageEnemy(state, e, dmg, {
              source: 'frost', color: '#67e8f9',
              forceStatus: 'slow', statusDur: 2.6 + frostLv * 0.4
            });
          }
        }
      }
    }

    // 6) 부메랑 / 인피니티 차크람(진화)
    const boomLv = u.boomerang || 0;
    if (boomLv > 0) {
      t.boomerang = (t.boomerang || 0) - dt;
      if (t.boomerang <= 0) {
        const isEvo = !!evo.evo_chakram;
        const target = findNearestEnemy(state, p.x, p.y, 530);
        if (target) {
          t.boomerang = (isEvo ? 1.32 : Math.max(1.05, 2.3 - boomLv * 0.22)) * cdr;
          const count = (isEvo ? 4 : (1 + Math.floor(boomLv / 3))) + Math.floor(multiLv / 2);
          const baseA = Math.atan2(target.y - p.y, target.x - p.x);
          for (let i = 0; i < count; i++) {
            const a = isEvo ? baseA + (Math.PI * 2 * i) / count : baseA + (i - (count - 1) / 2) * 0.26;
            state.bullets.push({
              kind: 'boomerang',
              source: isEvo ? 'evo_chakram' : 'boomerang',
              isEvo,
              x: p.x, y: p.y,
              vx: Math.cos(a) * (isEvo ? 475 : 415),
              vy: Math.sin(a) * (isEvo ? 475 : 415),
              r: (isEvo ? 13 : 8.5) * area,
              dmg: isEvo ? 65 : (23 + boomLv * 10),
              age: 0,
              returnAt: isEvo ? 0.62 : 0.48,
              returning: false,
              life: 2.6,
              spin: 0,
              color: isEvo ? '#fde047' : '#2dd4bf',
              hitSet: new Set()
            });
          }
          window.SoundEngine.play('shoot');
        }
      }
    }

    // 7) 레이저 빔 / 오메가 하이퍼빔(진화)
    const laserLv = u.laser || 0;
    if (laserLv > 0) {
      t.laser = (t.laser || 0) - dt;
      if (t.laser <= 0) {
        const isEvo = !!evo.evo_hyperbeam;
        const target = findNearestEnemy(state, p.x, p.y, 580);
        if (target) {
          t.laser = (isEvo ? 1.85 : Math.max(1.75, 3.5 - laserLv * 0.32)) * cdr;
          const baseA = Math.atan2(target.y - p.y, target.x - p.x);
          const offsets = isEvo ? [-0.22, 0, 0.22] : [0];
          for (const off of offsets) {
            state.beams.push({
              source: isEvo ? 'evo_hyperbeam' : 'laser',
              angle: baseA + off,
              len: isEvo ? 690 : 465 + laserLv * 35,
              width: (isEvo ? 26 : 10 + laserLv * 2.5) * area,
              dmg: isEvo ? 34 : (12 + laserLv * 5),
              bonusCrit: isEvo ? 0.35 : 0,
              tickTimer: 0,
              life: isEvo ? 1.05 : 0.65 + laserLv * 0.08,
              maxLife: isEvo ? 1.05 : 0.65 + laserLv * 0.08,
              color: isEvo ? '#fde047' : '#f43f5e',
              isEvo
            });
          }
          window.SoundEngine.play('laser');
        }
      }
    }

    // 8) 지뢰 / 트랩
    const mineLv = u.mine || 0;
    if (mineLv > 0) {
      t.mine = (t.mine || 0) - dt;
      if (t.mine <= 0) {
        t.mine = Math.max(1.2, 2.9 - mineLv * 0.32) * cdr;
        if (state.mines.length < 18) {
          state.mines.push({
            x: p.x + (Math.random() - 0.5) * 20,
            y: p.y + (Math.random() - 0.5) * 20,
            r: 9,
            triggerR: 26 * area,
            blastR: (80 + mineLv * 14) * area,
            dmg: 40 + mineLv * 18,
            armedTimer: 0.35,
            life: 16
          });
        }
      }
    }

    // 9) 반사탄 (Ricochet)
    const ricoLv = u.ricochet || 0;
    if (ricoLv > 0) {
      t.ricochet = (t.ricochet || 0) - dt;
      if (t.ricochet <= 0) {
        const target = findNearestEnemy(state, p.x, p.y, 560);
        if (target) {
          t.ricochet = Math.max(0.85, 1.95 - ricoLv * 0.2) * cdr;
          const count = 1 + Math.floor(ricoLv / 2) + Math.floor(multiLv / 2);
          const baseA = Math.atan2(target.y - p.y, target.x - p.x);
          for (let i = 0; i < count; i++) {
            const a = baseA + (i - (count - 1) / 2) * 0.24;
            state.bullets.push({
              kind: 'ricochet',
              source: 'ricochet',
              x: p.x, y: p.y,
              vx: Math.cos(a) * (445 * (1 + pierceLv * 0.08)),
              vy: Math.sin(a) * (445 * (1 + pierceLv * 0.08)),
              r: 5.5,
              dmg: 23 + ricoLv * 10,
              bounces: 3 + ricoLv,
              life: 3.4,
              color: '#34d399',
              lastHit: null
            });
          }
          window.SoundEngine.play('shoot');
        }
      }
    }

    // 10) 낙뢰 (Thunder)
    const thLv = u.thunder || 0;
    if (thLv > 0) {
      t.thunder = (t.thunder || 0) - dt;
      if (t.thunder <= 0) {
        const visible = state.enemies.filter(e => !e.dead && distSq(p.x, p.y, e.x, e.y) < 530 * 530);
        if (visible.length > 0) {
          t.thunder = Math.max(0.88, 2.35 - thLv * 0.28) * cdr;
          const strikes = 1 + Math.floor((thLv + 1) / 2);
          const blastR = (56 + thLv * 10) * area;
          const dmg = 42 + thLv * 18;
          for (let i = 0; i < strikes; i++) {
            const pick = visible[Math.floor(Math.random() * visible.length)];
            addEffect(state, { type: 'thunder', x: pick.x, y: pick.y, r: blastR, life: 0.28, maxLife: 0.28 });
            for (const e of state.enemies) {
              if (!e.dead && distSq(pick.x, pick.y, e.x, e.y) <= blastR * blastR) {
                damageEnemy(state, e, dmg, { source: 'thunder', color: '#fef08a' });
              }
            }
          }
          window.SoundEngine.play('thunder');
        }
      }
    }

    // 11) 블랙홀 / 초거대 특이점(진화)
    const bhLv = u.blackhole || 0;
    if (bhLv > 0) {
      t.blackhole = (t.blackhole || 0) - dt;
      if (t.blackhole <= 0) {
        const isEvo = !!evo.evo_singularity;
        const target = findNearestEnemy(state, p.x, p.y, 480);
        if (target) {
          t.blackhole = (isEvo ? 4.3 : Math.max(3.5, 6.1 - bhLv * 0.45)) * cdr;
          state.blackholes.push({
            source: isEvo ? 'evo_singularity' : 'blackhole',
            x: target.x, y: target.y,
            r: (isEvo ? 30 : 18 + bhLv * 2) * area,
            pullR: (isEvo ? 265 : 148 + bhLv * 20) * area,
            dmg: isEvo ? 28 : (11 + bhLv * 4),
            boomDmg: isEvo ? 168 : (48 + bhLv * 20),
            tickTimer: 0,
            life: isEvo ? 4.0 : 2.6 + bhLv * 0.25,
            maxLife: isEvo ? 4.0 : 2.6 + bhLv * 0.25,
            isEvo
          });
        }
      }
    }

    // 12) 화염/독 장판 / 지옥불 역병지대(진화)
    const hazLv = u.hazard || 0;
    if (hazLv > 0) {
      t.hazard = (t.hazard || 0) - dt;
      if (t.hazard <= 0) {
        const isEvo = !!evo.evo_hellfire;
        const target = findNearestEnemy(state, p.x, p.y, 470);
        if (target) {
          t.hazard = (isEvo ? 2.1 : Math.max(1.75, 3.5 - hazLv * 0.3)) * cdr;
          state.zones.push({
            source: isEvo ? 'evo_hellfire' : 'hazard',
            x: target.x, y: target.y,
            r: (isEvo ? 118 : 60 + hazLv * 10) * area,
            dmg: isEvo ? 30 : (11 + hazLv * 5),
            tickTimer: 0,
            life: isEvo ? 5.6 : 4.2 + hazLv * 0.35,
            maxLife: isEvo ? 5.6 : 4.2 + hazLv * 0.35,
            type: isEvo ? 'hellfire' : 'hazard'
          });
        }
      }
    }

    // 13) 터렛 설치
    const turLv = u.turret || 0;
    if (turLv > 0) {
      t.turret = (t.turret || 0) - dt;
      if (t.turret <= 0) {
        t.turret = Math.max(4.4, 8.8 - turLv * 0.8) * cdr;
        const maxTurrets = 1 + Math.floor(turLv / 2);
        if (state.turrets.length >= maxTurrets) state.turrets.shift();
        state.turrets.push({
          x: p.x, y: p.y,
          life: 11 + turLv * 1.5,
          maxLife: 11 + turLv * 1.5,
          fireCd: 0.2,
          fireRate: Math.max(0.18, 0.42 - turLv * 0.045),
          dmg: 17 + turLv * 7,
          range: 350
        });
      }
    }
  }

  // =========================================================
  // 7. 투사체 · 소환수 · 오비탈 · 보스 위험지대 업데이트
  // =========================================================
  function updateEntities(state, dt, timeStopped) {
    const p = state.player;
    const u = state.upgrades;
    const evo = state.evolutions;
    const area = state.stats.areaMult;
    const pierceLv = u.pierce || 0;
    const multiLv = u.multishot || 0;
    const comboCdr = 1 - getComboBuffs(state).cdrBonus;
    const cdr = state.stats.cdrMult * comboCdr;

    // 히트스톱 쿨타임 감소
    if ((state.hitstopCd || 0) > 0) state.hitstopCd = Math.max(0, state.hitstopCd - dt);

    // 에너지 실드 재충전 & 체력 재생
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

    // 홀로 분신 위치 추적
    const cloneLv = u.clone || 0;
    p.trail.push({ x: p.x, y: p.y });
    if (p.trail.length > 48) p.trail.shift();
    state.clones.length = 0;
    if (cloneLv > 0) {
      const cloneCount = Math.min(3, 1 + Math.floor(cloneLv / 2));
      for (let i = 0; i < cloneCount; i++) {
        const idx = Math.max(0, p.trail.length - 1 - (i + 1) * 14);
        const pos = p.trail[idx] || { x: p.x, y: p.y };
        state.clones.push({ x: pos.x, y: pos.y });
      }
    }

    // 오비탈 블레이드 / 플라즈마 톱날 폭풍(진화)
    state.orbitals.length = 0;
    const orbLv = u.orbital || 0;
    if (orbLv > 0) {
      const isEvo = !!evo.evo_sawstorm;
      state.orbitalAngle = (state.orbitalAngle || 0) + dt * (isEvo ? 5.3 : 3.2 + orbLv * 0.34);
      const count = isEvo ? 8 : (1 + orbLv);
      const baseDmg = isEvo ? 40 : (17 + orbLv * 8);

      for (let i = 0; i < count; i++) {
        const ring = isEvo && i >= 4 ? 1 : 0;
        const ang = state.orbitalAngle * (ring ? -1.15 : 1) + (Math.PI * 2 * (isEvo ? (i % 4) : i)) / (isEvo ? 4 : count);
        const dist = (ring ? 102 : (64 + orbLv * 4)) * area;
        const bx = p.x + Math.cos(ang) * dist;
        const by = p.y + Math.sin(ang) * dist;
        const br = (isEvo ? 12 : 8.5) * area;

        state.orbitals.push({ x: bx, y: by, r: br, angle: ang, isEvo });

        for (const e of state.enemies) {
          if (e.dead) continue;
          if ((e.orbCd || 0) <= 0 && distSq(bx, by, e.x, e.y) <= (br + e.r) * (br + e.r)) {
            e.orbCd = isEvo ? 0.14 : 0.22;
            damageEnemy(state, e, baseDmg, {
              source: isEvo ? 'evo_sawstorm' : 'orbital',
              color: isEvo ? '#ffd166' : '#00f0ff',
              knockback: 14
            });
          }
        }

        if (isEvo) {
          for (let k = state.eBullets.length - 1; k >= 0; k--) {
            const eb = state.eBullets[k];
            if (distSq(bx, by, eb.x, eb.y) <= (br + eb.r + 4) * (br + eb.r + 4)) {
              spawnParticles(state, eb.x, eb.y, '#ffd166', 3, 70);
              state.eBullets.splice(k, 1);
            }
          }
        }
      }
    }

    // 보조 드론 / 팬텀 드론 편대(진화)
    const droneLv = u.drone || 0;
    const isSwarm = !!evo.evo_swarm;
    for (let i = 0; i < state.drones.length; i++) {
      const d = state.drones[i];
      d.angle += dt * (isSwarm ? 2.4 : 1.75);
      const orbitR = isSwarm ? 58 : 46;
      const tx = p.x + Math.cos(d.angle) * orbitR;
      const ty = p.y + Math.sin(d.angle) * orbitR;
      d.x += (tx - d.x) * Math.min(1, dt * 8);
      d.y += (ty - d.y) * Math.min(1, dt * 8);

      d.fireCd -= dt;
      if (d.fireCd <= 0) {
        const target = findNearestEnemy(state, d.x, d.y, isSwarm ? 470 : 380);
        if (target) {
          d.fireCd = (isSwarm ? 0.27 : Math.max(0.30, 0.68 - droneLv * 0.08)) * cdr;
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
              speed: 390,
              r: 3.7,
              dmg: isSwarm ? 27 : (14 + droneLv * 5),
              blastR: 34,
              pierce: Math.floor(pierceLv / 2),
              life: 1.25,
              color: isSwarm ? '#ffd166' : '#c084fc',
              hitSet: new Set()
            });
          }
        }
      }
    }

    // 설치 터렛
    for (let i = state.turrets.length - 1; i >= 0; i--) {
      const tr = state.turrets[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        state.turrets.splice(i, 1);
        continue;
      }
      tr.fireCd -= dt;
      if (tr.fireCd <= 0) {
        const target = findNearestEnemy(state, tr.x, tr.y, tr.range);
        if (target) {
          tr.fireCd = tr.fireRate * cdr;
          const a = Math.atan2(target.y - tr.y, target.x - tr.x);
          state.bullets.push({
            kind: 'turret',
            source: 'turret',
            x: tr.x, y: tr.y,
            vx: Math.cos(a) * 500,
            vy: Math.sin(a) * 500,
            r: 3.8,
            dmg: tr.dmg,
            pierce: Math.floor(pierceLv / 2),
            life: 1.0,
            color: '#60a5fa',
            hitSet: new Set()
          });
        }
      }
    }

    // 레이저 빔
    for (let i = state.beams.length - 1; i >= 0; i--) {
      const bm = state.beams[i];
      bm.life -= dt;
      if (bm.life <= 0) {
        state.beams.splice(i, 1);
        continue;
      }
      bm.x1 = p.x;
      bm.y1 = p.y;
      bm.x2 = p.x + Math.cos(bm.angle) * bm.len;
      bm.y2 = p.y + Math.sin(bm.angle) * bm.len;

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
    }

    // 지뢰
    for (let i = state.mines.length - 1; i >= 0; i--) {
      const m = state.mines[i];
      m.life -= dt;
      if (m.armedTimer > 0) m.armedTimer -= dt;
      if (m.life <= 0) {
        state.mines.splice(i, 1);
        continue;
      }
      if (m.armedTimer <= 0) {
        let triggered = false;
        for (const e of state.enemies) {
          if (!e.dead && distSq(m.x, m.y, e.x, e.y) <= (m.triggerR + e.r) * (m.triggerR + e.r)) {
            triggered = true;
            break;
          }
        }
        if (triggered) {
          window.SoundEngine.play('explosion');
          addEffect(state, { type: 'explosion', x: m.x, y: m.y, r: 10, maxR: m.blastR, color: '#fb923c', life: 0.28, maxLife: 0.28 });
          spawnParticles(state, m.x, m.y, '#fb923c', 12, 170);
          for (const e of state.enemies) {
            if (!e.dead && distSq(m.x, m.y, e.x, e.y) <= m.blastR * m.blastR) {
              damageEnemy(state, e, m.dmg, { source: 'mine', color: '#fdba74', knockback: 22 });
            }
          }
          state.mines.splice(i, 1);
        }
      }
    }

    // 블랙홀
    for (let i = state.blackholes.length - 1; i >= 0; i--) {
      const bh = state.blackholes[i];
      bh.life -= dt;
      bh.tickTimer -= dt;
      const doTick = bh.tickTimer <= 0;
      if (doTick) bh.tickTimer = 0.25;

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
            damageEnemy(state, e, bh.dmg, { source: bh.source, color: bh.isEvo ? '#e879f9' : '#a855f7' });
          }
        }
      }

      if (bh.life <= 0) {
        window.SoundEngine.play('explosion');
        const boomR = bh.pullR * 0.95;
        addEffect(state, { type: 'explosion', x: bh.x, y: bh.y, r: 16, maxR: boomR, color: bh.isEvo ? '#fde047' : '#c084fc', life: 0.36, maxLife: 0.36 });
        for (const e of state.enemies) {
          if (!e.dead && distSq(bh.x, bh.y, e.x, e.y) <= boomR * boomR) {
            damageEnemy(state, e, bh.boomDmg, { source: bh.source, color: '#e879f9' });
          }
        }
        state.blackholes.splice(i, 1);
      }
    }

    // 화염/독 장판
    for (let i = state.zones.length - 1; i >= 0; i--) {
      const z = state.zones[i];
      z.life -= dt;
      if (z.life <= 0) {
        state.zones.splice(i, 1);
        continue;
      }
      z.tickTimer -= dt;
      if (z.tickTimer <= 0) {
        z.tickTimer = 0.35;
        for (const e of state.enemies) {
          if (!e.dead && distSq(z.x, z.y, e.x, e.y) <= (z.r + e.r) * (z.r + e.r)) {
            damageEnemy(state, e, z.dmg, {
              source: z.source,
              color: z.type === 'hellfire' ? '#fb923c' : '#84cc16',
              forceStatus: z.type === 'hellfire' ? 'burn' : 'poison',
              statusExtra: { dps: z.dmg * 0.8 * state.stats.dmgMult }
            });
            if (z.type === 'hellfire' && !e.dead) {
              applyStatus(state, e, 'poison', 4.0, { dps: 10 * state.stats.dmgMult });
            }
          }
        }
      }
    }

    // 플레이어 투사체
    const cam = state.camera;
    const viewHalfW = (cam.w / cam.zoom) * 0.5;
    const viewHalfH = (cam.h / cam.zoom) * 0.5;

    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      b.life -= dt;
      if (b.life <= 0) {
        state.bullets.splice(i, 1);
        continue;
      }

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
      }

      if (b.kind === 'boomerang') {
        b.age += dt;
        b.spin += dt * 16;
        if (!b.returning && b.age >= b.returnAt) {
          b.returning = true;
          b.hitSet.clear();
        }
        if (b.returning) {
          const a = Math.atan2(p.y - b.y, p.x - b.x);
          const spd = b.isEvo ? 545 : 475;
          b.vx = Math.cos(a) * spd;
          b.vy = Math.sin(a) * spd;
          if (distSq(p.x, p.y, b.x, b.y) < 22 * 22) {
            state.bullets.splice(i, 1);
            continue;
          }
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.kind === 'ricochet') {
        const minX = cam.x - viewHalfW + 10;
        const maxX = cam.x + viewHalfW - 10;
        const minY = cam.y - viewHalfH + 10;
        const maxY = cam.y + viewHalfH - 10;
        let bounced = false;
        if (b.x < minX) { b.x = minX; b.vx = Math.abs(b.vx); bounced = true; }
        else if (b.x > maxX) { b.x = maxX; b.vx = -Math.abs(b.vx); bounced = true; }
        if (b.y < minY) { b.y = minY; b.vy = Math.abs(b.vy); bounced = true; }
        else if (b.y > maxY) { b.y = maxY; b.vy = -Math.abs(b.vy); bounced = true; }
        if (bounced) {
          b.bounces--;
          b.lastHit = null;
          if (b.bounces < 0) {
            state.bullets.splice(i, 1);
            continue;
          }
        }
      }

      if (b.x < 0 || b.x > CONFIG.WORLD_SIZE || b.y < 0 || b.y > CONFIG.WORLD_SIZE) {
        state.bullets.splice(i, 1);
        continue;
      }

      let removed = false;
      for (let j = 0; j < state.enemies.length; j++) {
        const e = state.enemies[j];
        if (e.dead || (e.invulnTimer || 0) > 0) continue;
        if (b.hitSet && b.hitSet.has(e)) continue;
        if (b.kind === 'ricochet' && b.lastHit === e) continue;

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
                  kind: 'shrapnel',
                  source: 'evo_cluster',
                  x: b.x, y: b.y,
                  vx: Math.cos(ca) * 345,
                  vy: Math.sin(ca) * 345,
                  r: 4.5, dmg: 40, pierce: 2, life: 0.48,
                  color: '#ffd166', hitSet: new Set()
                });
              }
            }
            state.bullets.splice(i, 1);
            removed = true;
            break;
          } else if (b.kind === 'ricochet') {
            damageEnemy(state, e, b.dmg, { source: b.source, color: b.color });
            b.lastHit = e;
            b.bounces--;
            if (b.bounces < 0) {
              state.bullets.splice(i, 1);
              removed = true;
              break;
            }
            const nextTarget = findNearestEnemy(state, b.x, b.y, 330, new Set([e]));
            if (nextTarget) {
              const na = Math.atan2(nextTarget.y - b.y, nextTarget.x - b.x);
              const spd = Math.hypot(b.vx, b.vy);
              b.vx = Math.cos(na) * spd;
              b.vy = Math.sin(na) * spd;
            } else {
              b.vx = -b.vx;
            }
            break;
          } else if (b.kind === 'boomerang') {
            b.hitSet.add(e);
            damageEnemy(state, e, b.dmg, { source: b.source, color: b.color });
          } else {
            b.hitSet.add(e);
            damageEnemy(state, e, b.dmg, { source: b.source, color: b.color });
            // 실드 가디언: 실드가 남아있던 적에게 맞으면 관통 차단!
            if (!hadShield && (b.pierce || 0) > 0) {
              b.pierce--;
            } else {
              state.bullets.splice(i, 1);
              removed = true;
              break;
            }
          }
        }
      }
      if (removed) continue;
    }

    // 적 탄환 & 보스 특수 위험지대(저격빔·메테오·중력우물·회전레이저) 업데이트
    if (!timeStopped) {
      for (let i = state.eBullets.length - 1; i >= 0; i--) {
        const eb = state.eBullets[i];
        eb.life -= dt;
        eb.x += eb.vx * dt;
        eb.y += eb.vy * dt;
        if (eb.life <= 0 || eb.x < 0 || eb.x > CONFIG.WORLD_SIZE || eb.y < 0 || eb.y > CONFIG.WORLD_SIZE) {
          state.eBullets.splice(i, 1);
          continue;
        }
        const rr = eb.r + p.r;
        if (distSq(eb.x, eb.y, p.x, p.y) <= rr * rr) {
          damagePlayer(state, eb.dmg);
          state.eBullets.splice(i, 1);
        }
      }

      updateBossHazards(state, dt);
    }
  }

  // =========================================================
  // 8. 후반 특수 적 AI (돌진기 / 탄막포격기)
  // =========================================================
  function updateSpecialEnemyAI(state, e, dt, spdMult) {
    const p = state.player;
    if (e.ai === 'charger') {
      // 1) 돌진 진행
      if ((e.chargeDash || 0) > 0) {
        e.chargeDash -= dt;
        e.x = clamp(e.x + e.chargeVx * dt, e.r + 8, CONFIG.WORLD_SIZE - e.r - 8);
        e.y = clamp(e.y + e.chargeVy * dt, e.r + 8, CONFIG.WORLD_SIZE - e.r - 8);
        return true;
      }
      // 2) 붉은 예고선 조준 중 (잠시 멈춤)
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
      // 3) 쿨타임 완료 & 사거리 진입 시 예고 시작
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
          // 5갈래 부채꼴 탄막
          for (let k = -2; k <= 2; k++) {
            const ba = a + k * 0.19;
            state.eBullets.push({
              x: e.x, y: e.y,
              vx: Math.cos(ba) * 235,
              vy: Math.sin(ba) * 235,
              r: 4.8, dmg: e.dmg, life: 3.3, color: '#f472b6'
            });
          }
        } else {
          // 8방향 원형 탄막
          for (let k = 0; k < 8; k++) {
            const ba = a + (Math.PI * 2 * k) / 8;
            state.eBullets.push({
              x: e.x, y: e.y,
              vx: Math.cos(ba) * 195,
              vy: Math.sin(ba) * 195,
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
  // 9. 6종 고유 보스 AI & 위험지대(저격빔·메테오·우물·회전레이저)
  // =========================================================
  function updateBossHazards(state, dt) {
    const p = state.player;
    for (let i = state.bossHazards.length - 1; i >= 0; i--) {
      const hz = state.bossHazards[i];
      hz.life -= dt;
      if (hz.life <= 0) {
        state.bossHazards.splice(i, 1);
        continue;
      }

      if (hz.type === 'meteor') {
        hz.telegraph -= dt;
        if (hz.telegraph <= 0 && !hz.detonated) {
          hz.detonated = true;
          hz.life = 0.25;
          window.SoundEngine.play('explosion');
          addEffect(state, { type: 'explosion', x: hz.x, y: hz.y, r: 14, maxR: hz.r, color: '#ff2a85', life: 0.32, maxLife: 0.32 });
          if (distSq(p.x, p.y, hz.x, hz.y) <= (hz.r + p.r) * (hz.r + p.r)) {
            damagePlayer(state, hz.dmg);
          }
        }
      } else if (hz.type === 'sniper') {
        hz.telegraph -= dt;
        if (hz.telegraph <= 0 && !hz.fired) {
          hz.fired = true;
          hz.life = 0.28;
          window.SoundEngine.play('laser');
          const d2 = pointToSegDistSq(p.x, p.y, hz.x1, hz.y1, hz.x2, hz.y2);
          if (d2 <= (16 + p.r) * (16 + p.r)) {
            damagePlayer(state, hz.dmg);
          }
        }
      } else if (hz.type === 'void_well') {
        const d2 = distSq(p.x, p.y, hz.x, hz.y);
        if (d2 <= hz.r * hz.r) {
          const d = Math.sqrt(d2) || 1;
          const pull = 120 * dt;
          p.x = clamp(p.x + ((hz.x - p.x) / d) * pull, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8);
          p.y = clamp(p.y + ((hz.y - p.y) / d) * pull, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8);
          if (d < 34) {
            damagePlayer(state, hz.dmg * 0.7);
          }
        }
      } else if (hz.type === 'rot_laser') {
        if (!hz.boss || hz.boss.dead) {
          state.bossHazards.splice(i, 1);
          continue;
        }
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
            const d2 = pointToSegDistSq(p.x, p.y, hz.x, hz.y, x2, y2);
            if (d2 <= (12 + p.r) * (12 + p.r)) {
              damagePlayer(state, hz.dmg);
            }
          }
        }
      }
    }

    // 최종 보스 2페이즈 네온 결계 링 제한
    if (state.bossArena && state.bossArena.active) {
      const ar = state.bossArena;
      const dx = p.x - ar.x;
      const dy = p.y - ar.y;
      const d = Math.hypot(dx, dy);
      if (d > ar.r - p.r) {
        const ang = Math.atan2(dy, dx);
        p.x = ar.x + Math.cos(ang) * (ar.r - p.r - 2);
        p.y = ar.y + Math.sin(ang) * (ar.r - p.r - 2);
        damagePlayer(state, 18);
      }
    }
  }

  function updateBossAI(state, boss, dt) {
    const p = state.player;

    // 60스테이지 최종 보스: 체력 50% 이하 시 2페이즈 각성!
    if (boss.isFinal && !boss.phase2 && boss.hp <= boss.maxHp * 0.50) {
      boss.phase2 = true;
      boss.patterns = boss.phase2Patterns || boss.patterns;
      boss.shield = Math.round(boss.maxHp * 0.25);
      boss.maxShield = Math.max(boss.maxShield || 1, boss.shield);
      boss.spd *= 1.18;
      boss.patternCd = 0.8;

      state.screenFlash = { color: '#ff2a85', alpha: 0.62 };
      state.camera.shake = 22;
      window.SoundEngine.play('boss');

      // 네온 결계 링 전개 (플레이어 주변 중심)
      state.bossArena = {
        x: clamp(boss.x, 480, CONFIG.WORLD_SIZE - 480),
        y: clamp(boss.y, 480, CONFIG.WORLD_SIZE - 480),
        r: 450,
        active: true
      };
      if (state.callbacks && state.callbacks.onBossPhase2) {
        state.callbacks.onBossPhase2(boss);
      }
    }

    // 30스테이지 보스(이지스 포트리스): 회전 위성 업데이트 및 충돌
    if (boss.hasSatellites) {
      boss.satAngle = (boss.satAngle || 0) + dt * 2.1;
      boss.satellites = [];
      for (let i = 0; i < 4; i++) {
        const a = boss.satAngle + (Math.PI * 2 * i) / 4;
        const sx = boss.x + Math.cos(a) * (boss.r + 48);
        const sy = boss.y + Math.sin(a) * (boss.r + 48);
        boss.satellites.push({ x: sx, y: sy, r: 10 });
        if (distSq(sx, sy, p.x, p.y) <= (10 + p.r) * (10 + p.r)) {
          damagePlayer(state, boss.dmg * 0.85);
        }
      }
    }

    // 예고 돌진(telegraph_dash) 진행 중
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

    const pattern = boss.patterns[boss.patternIdx % boss.patterns.length];
    boss.patternIdx = (boss.patternIdx || 0) + 1;
    boss.patternCd = boss.phase2 ? 2.05 : Math.max(1.85, 2.9 - state.stage * 0.014);
    const bDmg = boss.dmg * 0.82;

    if (pattern === 'ring') {
      const count = 14 + Math.min(10, Math.floor(state.stage / 10) * 2);
      const offset = Math.random() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const a = offset + (Math.PI * 2 * i) / count;
        state.eBullets.push({
          x: boss.x, y: boss.y,
          vx: Math.cos(a) * 220, vy: Math.sin(a) * 220,
          r: 5.5, dmg: bDmg, life: 4.0, color: boss.color
        });
      }
    } else if (pattern === 'spiral') {
      const arms = boss.phase2 ? 8 : 6;
      const base = (boss.spiralAngle || 0);
      boss.spiralAngle = base + 0.55;
      for (let k = 0; k < 2; k++) {
        for (let i = 0; i < arms; i++) {
          const a = base + k * 0.25 + (Math.PI * 2 * i) / arms;
          const spd = 190 + k * 58;
          state.eBullets.push({
            x: boss.x, y: boss.y,
            vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            r: 5.2, dmg: bDmg, life: 4.2, color: '#f97316'
          });
        }
      }
    } else if (pattern === 'aimed') {
      const baseA = Math.atan2(p.y - boss.y, p.x - boss.x);
      for (let i = -2; i <= 2; i++) {
        const a = baseA + i * 0.16;
        state.eBullets.push({
          x: boss.x, y: boss.y,
          vx: Math.cos(a) * 305, vy: Math.sin(a) * 305,
          r: 5.5, dmg: bDmg, life: 3.5, color: '#ff2a85'
        });
      }
    } else if (pattern === 'telegraph_dash') {
      boss.chargeWindup = 0.65;
      boss.chargeAngle = Math.atan2(p.y - boss.y, p.x - boss.x);
    } else if (pattern === 'summon') {
      const types = ['runner', 'runner', 'runner', 'splitter'];
      const scale = window.GAME_DATA.getTimeScaling(state.elapsed, state.diffId);
      types.forEach((tk, idx) => {
        if (state.enemies.length >= CONFIG.MAX_ENEMIES) return;
        const def = ENEMIES[tk];
        const a = (Math.PI * 2 * idx) / types.length;
        const hp = Math.round(def.hp * scale.hpMult * state.stats.enemyHpMult);
        state.enemies.push({
          type: tk,
          x: clamp(boss.x + Math.cos(a) * 58, 24, CONFIG.WORLD_SIZE - 24),
          y: clamp(boss.y + Math.sin(a) * 58, 24, CONFIG.WORLD_SIZE - 24),
          r: def.r, hp, maxHp: hp, shield: 0, maxShield: 0,
          spd: def.spd * scale.spdMult * state.stats.enemySpdMult,
          dmg: Math.round(def.dmg * scale.dmgMult * state.stats.enemyDmgMult),
          xp: def.xp, color: def.color, shape: def.shape,
          hitFlash: 0, hitScale: 1, status: {}, reactCd: {}
        });
      });
    } else if (pattern === 'shield_regen') {
      const restore = Math.round((boss.maxShield || boss.maxHp * 0.35) * 0.55);
      boss.shield = Math.min(boss.maxShield || restore, (boss.shield || 0) + restore);
      addEffect(state, { type: 'ring', x: boss.x, y: boss.y, r: boss.r, maxR: boss.r + 95, color: '#38bdf8', life: 0.4, maxLife: 0.4 });
      addFloatText(state, boss.x, boss.y - boss.r - 12, 'SHIELD REGEN!', '#7dd3fc', 14, true);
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
          type: 'shooter',
          isDecoy: true,
          x: clamp(p.x + Math.cos(a) * 210, 40, CONFIG.WORLD_SIZE - 40),
          y: clamp(p.y + Math.sin(a) * 210, 40, CONFIG.WORLD_SIZE - 40),
          r: boss.r * 0.72,
          hp: Math.round(boss.maxHp * 0.05),
          maxHp: Math.round(boss.maxHp * 0.05),
          shield: 0, maxShield: 0,
          spd: boss.spd * 0.85,
          dmg: bDmg * 0.7,
          xp: 0,
          color: 'rgba(192, 132, 252, 0.72)',
          shape: 'oct',
          shootCd: 1.4,
          hitFlash: 0, hitScale: 1,
          status: {}, reactCd: {}
        });
      }
    } else if (pattern === 'sniper_beam') {
      const a = Math.atan2(p.y - boss.y, p.x - boss.x);
      state.bossHazards.push({
        type: 'sniper',
        x1: boss.x, y1: boss.y,
        x2: boss.x + Math.cos(a) * 900,
        y2: boss.y + Math.sin(a) * 900,
        telegraph: 0.85,
        maxTelegraph: 0.85,
        fired: false,
        dmg: boss.dmg * 1.15,
        life: 1.25
      });
    } else if (pattern === 'void_well') {
      const a = Math.random() * Math.PI * 2;
      state.bossHazards.push({
        type: 'void_well',
        x: clamp(p.x + Math.cos(a) * 140, 80, CONFIG.WORLD_SIZE - 80),
        y: clamp(p.y + Math.sin(a) * 140, 80, CONFIG.WORLD_SIZE - 80),
        r: 175,
        dmg: bDmg,
        life: 4.5,
        maxLife: 4.5
      });
    } else if (pattern === 'meteor_zone') {
      const count = boss.phase2 ? 6 : 4;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = i === 0 ? 15 : 70 + Math.random() * 190;
        state.bossHazards.push({
          type: 'meteor',
          x: clamp(p.x + Math.cos(a) * d, 60, CONFIG.WORLD_SIZE - 60),
          y: clamp(p.y + Math.sin(a) * d, 60, CONFIG.WORLD_SIZE - 60),
          r: 68,
          telegraph: 1.15 + i * 0.12,
          maxTelegraph: 1.15 + i * 0.12,
          detonated: false,
          dmg: boss.dmg * 1.05,
          life: 1.8 + i * 0.12
        });
      }
    } else if (pattern === 'rot_laser') {
      const existing = state.bossHazards.some(h => h.type === 'rot_laser');
      if (!existing) {
        state.bossHazards.push({
          type: 'rot_laser',
          boss,
          x: boss.x, y: boss.y,
          angle: Math.atan2(p.y - boss.y, p.x - boss.x) + 0.4,
          arms: 4,
          len: 560,
          rotSpeed: boss.phase2 ? 0.82 : 0.56,
          telegraph: 0.85,
          dmg: boss.dmg * 0.9,
          life: 4.2
        });
        boss.patternCd = 4.5;
      }
    }

    return false;
  }

  return {
    recomputeStats,
    getAverageDps,
    getComboBuffs,
    applyStatus,
    damageEnemy,
    damagePlayer,
    updateStatuses,
    updateWeapons,
    updateEntities,
    updateSpecialEnemyAI,
    updateBossAI,
    triggerShockwave,
    triggerDash,
    triggerTimestop,
    spawnParticles,
    addFloatText,
    addEffect,
    clamp,
    distSq
  };
})();