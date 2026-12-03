/* =========================================================
   NEON CORE SURVIVOR - Canvas Renderer, Glow Caches & Minimap (renderer.js)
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
  const { canvas, ctx, miniCanvas, miniCtx, saveData, skinImages, drag, tapMove } = App;

  // 오프스크린 사전 렌더 화염 글로우 스프라이트 (프레임당 createRadialGradient 제거) & Zero-GC 버퍼
  function makeRadialGlowSprite(stops) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const gctx = c.getContext('2d');
    const grd = gctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    for (const [off, col] of stops) grd.addColorStop(off, col);
    gctx.fillStyle = grd;
    gctx.fillRect(0, 0, 64, 64);
    return c;
  }
  const _flamePuffNormal = makeRadialGlowSprite([
    [0.0, 'rgba(254, 249, 195, 0.94)'],
    [0.42, 'rgba(249, 115, 22, 0.62)'],
    [1.0, 'rgba(220, 38, 38, 0.0)']
  ]);
  const _flamePuffEvo = makeRadialGlowSprite([
    [0.0, 'rgba(240, 249, 255, 0.92)'],
    [0.42, 'rgba(56, 189, 248, 0.58)'],
    [1.0, 'rgba(99, 102, 241, 0.0)']
  ]);
  const _glowZonePhoenix = makeRadialGlowSprite([
    [0.0, 'rgba(255, 255, 255, 0.82)'],
    [0.35, 'rgba(56, 189, 248, 0.62)'],
    [0.75, 'rgba(2, 132, 199, 0.34)'],
    [1.0, 'rgba(30, 64, 175, 0.0)']
  ]);
  const _glowZoneIgnis = makeRadialGlowSprite([
    [0.0, 'rgba(254, 249, 195, 0.84)'],
    [0.38, 'rgba(249, 115, 22, 0.64)'],
    [0.78, 'rgba(220, 38, 38, 0.36)'],
    [1.0, 'rgba(153, 27, 27, 0.0)']
  ]);
  const _glowZoneFire = makeRadialGlowSprite([
    [0.0, 'rgba(254, 249, 195, 0.86)'],
    [0.35, 'rgba(251, 146, 60, 0.66)'],
    [0.75, 'rgba(239, 68, 68, 0.38)'],
    [1.0, 'rgba(185, 28, 28, 0.0)']
  ]);
  const _glowZoneBlood = makeRadialGlowSprite([
    [0.0, 'rgba(244, 63, 94, 0.46)'],
    [0.55, 'rgba(190, 18, 60, 0.34)'],
    [1.0, 'rgba(136, 19, 55, 0.0)']
  ]);
  const _glowZoneStorm = makeRadialGlowSprite([
    [0.0, 'rgba(103, 232, 249, 0.34)'],
    [0.65, 'rgba(250, 204, 21, 0.24)'],
    [1.0, 'rgba(56, 189, 248, 0.0)']
  ]);
  const _glowZoneFrost = makeRadialGlowSprite([
    [0.0, 'rgba(165, 243, 252, 0.38)'],
    [0.7, 'rgba(56, 189, 248, 0.22)'],
    [1.0, 'rgba(14, 165, 233, 0.0)']
  ]);
  const _glowZoneBlight = makeRadialGlowSprite([
    [0.0, 'rgba(163, 230, 53, 0.42)'],
    [0.65, 'rgba(74, 222, 128, 0.25)'],
    [1.0, 'rgba(22, 163, 74, 0.0)']
  ]);
  const _glowVoidWell = makeRadialGlowSprite([
    [0.0, 'rgba(0, 0, 0, 0.92)'],
    [0.35, 'rgba(232, 121, 249, 0.45)'],
    [1.0, 'rgba(232, 121, 249, 0.0)']
  ]);
  const _glowBlackholeBase = makeRadialGlowSprite([
    [0.0, 'rgba(0, 0, 0, 1.0)'],
    [0.25, 'rgba(139, 92, 246, 0.45)'],
    [1.0, 'rgba(139, 92, 246, 0.0)']
  ]);
  const _glowBlackholeEvo = makeRadialGlowSprite([
    [0.0, 'rgba(0, 0, 0, 1.0)'],
    [0.25, 'rgba(232, 121, 249, 0.55)'],
    [1.0, 'rgba(139, 92, 246, 0.0)']
  ]);
  const _glowChest = makeRadialGlowSprite([
    [0.0, 'rgba(255, 209, 102, 0.7)'],
    [1.0, 'rgba(255, 209, 102, 0.0)']
  ]);
  const _playerAuraCache = Object.create(null);
  function getPlayerAuraSprite(hex) {
    let sp = _playerAuraCache[hex];
    if (!sp) {
      sp = makeRadialGlowSprite([
        [0.0, `${hex}88`],
        [0.55, `${hex}28`],
        [1.0, 'rgba(0, 240, 255, 0)']
      ]);
      _playerAuraCache[hex] = sp;
    }
    return sp;
  }
  const _fontCache = Object.create(null);
  function getFloatFont(sz) {
    return _fontCache[sz] || (_fontCache[sz] = `900 ${sz}px sans-serif`);
  }
  const _brightFloatColorCache = Object.create(null);
  function getBrightFloatColor(col, isCrit) {
    const key = isCrit ? `c_${col || ''}` : (col || '#ffffff');
    let cached = _brightFloatColorCache[key];
    if (cached) return cached;
    if (isCrit && (!col || col === '#ffd166')) {
      cached = '#ffe66d';
      _brightFloatColorCache[key] = cached;
      return cached;
    }
    if (typeof col === 'string' && col.length === 7 && col[0] === '#') {
      const r = parseInt(col.slice(1, 3), 16);
      const g = parseInt(col.slice(3, 5), 16);
      const b = parseInt(col.slice(5, 7), 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (lum < 0.72) {
          const boost = clamp((0.78 - lum) * 0.92, 0.28, 0.62);
          const nr = Math.min(255, Math.round(r + (255 - r) * boost));
          const ng = Math.min(255, Math.round(g + (255 - g) * boost));
          const nb = Math.min(255, Math.round(b + (255 - b) * boost));
          cached = `rgb(${nr},${ng},${nb})`;
          _brightFloatColorCache[key] = cached;
          return cached;
        }
      }
    }
    cached = col || '#ffffff';
    _brightFloatColorCache[key] = cached;
    return cached;
  }
  const _bindGroupsBuf = new Map();
  const _statusDotBuf = new Array(6);


  // =========================================================
  // 다층 네온 렌더링 헬퍼 (캐릭터 4인 / 적·보스 / 바이옴 입자)
  // =========================================================
  function drawPolygon(cx, cy, r, sides, rot = 0) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (Math.PI * 2 * i) / sides;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawFlameStream(x, y, angle, range, halfA, isEvo, visAlpha, progress) {
    const R = Math.max(24, range || 120);
    const flT = (App.state.elapsed || 0) * 26 + (angle || 0) * 3.7;
    const puffSprite = isEvo ? _flamePuffEvo : _flamePuffNormal;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle || 0);
    ctx.globalCompositeOperation = 'lighter';

    ctx.globalAlpha = visAlpha * 0.48;
    ctx.fillStyle = isEvo ? '#0ea5e9' : '#ea580c';
    ctx.beginPath();
    ctx.moveTo(8, -4);
    const tongues = 7;
    for (let k = 0; k <= tongues * 2; k++) {
      const u = k / (tongues * 2);
      const a = -halfA + u * halfA * 2;
      const isTip = (k % 2 === 1);
      const wave = Math.sin(flT + k * 2.15 + progress * 5.0);
      const edgeFade = 1 - Math.abs(u - 0.5) * 0.36;
      const lenMult = (isTip ? (0.94 + wave * 0.11) : (0.72 + wave * 0.08)) * edgeFade;
      const rad = R * lenMult;
      ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.lineTo(8, 4);
    ctx.closePath();
    ctx.fill();

    const puffCount = 7;
    for (let pi = 0; pi < puffCount; pi++) {
      const frac = ((pi + 0.35 + progress) % 1);
      if (frac <= 0.02 || frac >= 0.98) continue;
      const lane = ((pi % 3) - 1) * 0.55 + Math.sin(flT * 0.65 + pi * 2.4) * 0.24;
      const pa = clamp(lane, -0.92, 0.92) * halfA;
      const pd = 14 + frac * (R - 18);
      const px = Math.cos(pa) * pd;
      const py = Math.sin(pa) * pd;
      const pr = Math.max(9, (0.14 + frac * 0.27) * R * Math.sin(halfA) * 1.15);
      ctx.globalAlpha = Math.sin(clamp(frac, 0, 1) * Math.PI) * visAlpha * 0.82;
      ctx.drawImage(puffSprite, px - pr, py - pr, pr * 2, pr * 2);
    }

    const coreR = R * 0.50;
    const coreArc = halfA * 0.50;
    ctx.globalAlpha = visAlpha * 0.78;
    ctx.fillStyle = isEvo ? '#e0f2fe' : '#fef08a';
    ctx.beginPath();
    ctx.moveTo(6, -2.5);
    for (let ck = 0; ck <= 8; ck++) {
      const cu = ck / 8;
      const ca = -coreArc + cu * coreArc * 2;
      const cw = (ck % 2 === 1 ? 1.0 : 0.78) + Math.sin(flT * 1.3 + ck * 1.9) * 0.09;
      const cr = coreR * cw * (1 - Math.abs(cu - 0.5) * 0.3);
      ctx.lineTo(Math.cos(ca) * cr, Math.sin(ca) * cr);
    }
    ctx.lineTo(6, 2.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function renderAmbientParticles(w, h) {
    if (saveData.ambientEnabled === false) return;
    const gmk = App.state.biome.gimmick;
    const cam = App.state.camera;
    ctx.save();
    for (const ap of App.state.ambientParticles) {
      const sx = (((ap.u * w - cam.x * ap.parallax * 0.22) % w) + w) % w;
      const sy = (((ap.v * h - cam.y * ap.parallax * 0.22) % h) + h) % h;

      if (gmk === 'ice_slide') {
        // 빙결 섹터: 탄환과 혼동 없는 옅은 대각선 서리 빗금 (/)
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.11)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx - 5, sy + 5);
        ctx.lineTo(sx + 5, sy - 5);
        ctx.stroke();
      } else if (gmk === 'volt_strikes') {
        // 고압 발전소: 극미세 번개 꺾임선
        const blink = Math.sin(ap.phase);
        if (blink > 0.55) {
          ctx.strokeStyle = `rgba(250, 204, 21, ${(blink - 0.55) * 0.28})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx - 4, sy - 3);
          ctx.lineTo(sx, sy);
          ctx.lineTo(sx + 4, sy - 2);
          ctx.stroke();
        }
      } else if (gmk === 'toxic_mist') {
        // 부식 늪지: 탄환과 스케일이 완전히 다른 대형 흐린 안개 링
        const r = 18 + ap.size * 4;
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.055)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (gmk === 'gravity_pulse') {
        // 심연의 일식: 원형 점 대신 옅은 십자 성운 마커 (+)
        const tw = 0.05 + 0.06 * Math.abs(Math.sin(App.state.elapsed * 1.4 + ap.phase));
        ctx.strokeStyle = ap.phase > 3.1 ? `rgba(255, 209, 102, ${tw})` : `rgba(244, 114, 182, ${tw})`;
        ctx.lineWidth = 1;
        const arm = 3.2;
        ctx.beginPath();
        ctx.moveTo(sx - arm, sy);
        ctx.lineTo(sx + arm, sy);
        ctx.moveTo(sx, sy - arm);
        ctx.lineTo(sx, sy + arm);
        ctx.stroke();
      } else {
        // 네온 그리드: 파란별/원형 제거 -> 극저대비 미세 회청색 십자 (+) 데이터 마커
        const tw = 0.045 + 0.055 * Math.abs(Math.sin(App.state.elapsed * 1.3 + ap.phase));
        ctx.strokeStyle = `rgba(148, 163, 184, ${tw})`;
        ctx.lineWidth = 1;
        const arm = 2.6;
        ctx.beginPath();
        ctx.moveTo(sx - arm, sy);
        ctx.lineTo(sx + arm, sy);
        ctx.moveTo(sx, sy - arm);
        ctx.lineTo(sx, sy + arm);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawPlayerCore(p) {
    if (!p || p.disconnected || p.eliminated) return;
    const t = App.state.elapsed;
    const pCharId = p.charId || App.state.charId;

    // 다운 상태: 부활 판정 원(68px) + 30초 카운트다운 + 부활 진행 호
    if (p.downed) {
      const revR = CONFIG.COOP_REVIVE_RADIUS;
      const revRatio = clamp((p.reviveProgress || 0) / CONFIG.COOP_REVIVE_TIME, 0, 1);
      const downRatio = clamp((p.downTimer || 0) / CONFIG.COOP_DOWN_DURATION, 0, 1);
      const boost2x = (p.revivingCount || 0) >= 2;
      const pulse = 0.55 + 0.35 * Math.sin(t * 7);

      ctx.save();
      ctx.fillStyle = revRatio > 0 ? 'rgba(74, 222, 128, 0.14)' : `rgba(255, 59, 92, ${0.10 * pulse})`;
      ctx.strokeStyle = boost2x ? '#ffd166' : (revRatio > 0 ? '#4ade80' : '#ff3b5c');
      ctx.lineWidth = boost2x ? 3 : 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, revR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      // 남은 다운 시간 외곽 링
      ctx.strokeStyle = 'rgba(255, 59, 92, 0.78)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * downRatio);
      ctx.stroke();

      // 부활 진행 원호
      if (revRatio > 0) {
        ctx.strokeStyle = boost2x ? '#ffd166' : '#4ade80';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, revR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * revRatio);
        ctx.stroke();
      }

      // 다운 코어 마크
      ctx.fillStyle = '#2b0914';
      ctx.strokeStyle = '#ff3b5c';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('🆘', p.x, p.y + 0.5);

      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = boost2x ? '#ffd166' : (revRatio > 0 ? '#4ade80' : '#ff8fa3');
      const label = revRatio > 0
        ? `${p.tag} 부활 ${Math.round(revRatio * 100)}%${boost2x ? ' (2x!)' : ''}`
        : `${p.tag} DOWN ${Math.ceil(p.downTimer || 0)}s`;
      ctx.fillText(label, p.x, p.y - p.r - 22);

      // SOS 구조 요청 발신 중: 이중 확산 레이더 링 + 살려주세요 강조 라벨
      if ((p.sosPingTimer || 0) > 0) {
        const wave = (t * 1.9) % 1;
        const sosR = revR * (0.65 + wave * 1.35);
        ctx.strokeStyle = `rgba(255, 209, 102, ${(1 - wave) * 0.92})`;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, sosR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.font = '900 13px sans-serif';
        ctx.fillStyle = Math.floor(t * 8) % 2 === 0 ? '#ffd166' : '#ffffff';
        ctx.fillText('🆘 살려주세요!', p.x, p.y - p.r - 38);
      }
      ctx.restore();
      return;
    }

    const feverOn = App.state.fever.active > 0;
    const skinDef = SKIN_MAP && SKIN_MAP[p.skinId];
    const isCustomSkin = !!(p.skinId && p.skinId !== 'default' && skinDef && skinDef.src);
    const skinAccent = isCustomSkin && skinDef.accent ? skinDef.accent : null;
    const pCol = feverOn ? '#ffd166' : (skinAccent || p.color || '#00f0ff');
    const faceAngle = Math.atan2(p.facingY || 0, p.facingX || 1);

    // 1) 추진 잔상(네온 트레일 · 커스텀 스킨 전용 accent 컬러 잔상)
    for (const tr of p.visualTrail) {
      const a = clamp(tr.life / tr.maxLife, 0, 1);
      ctx.save();
      ctx.translate(tr.x, tr.y);
      ctx.globalAlpha = a * (tr.fever ? 0.44 : (isCustomSkin ? 0.34 : 0.26));
      ctx.fillStyle = tr.fever ? '#ffd166' : pCol;
      if (isCustomSkin) {
        ctx.beginPath();
        ctx.arc(0, 0, p.r * 0.68 * a, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.globalAlpha = a * 0.28;
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        ctx.rotate(tr.angle);
        ctx.beginPath();
        ctx.moveTo(p.r * 0.9, 0);
        ctx.lineTo(-p.r * 1.1, -p.r * 0.65);
        ctx.lineTo(-p.r * 0.5, 0);
        ctx.lineTo(-p.r * 1.1, p.r * 0.65);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    const blink = p.invuln > 0 && Math.floor(t * 22) % 2 === 0;
    const hitFlashRed = (p.invuln || 0) > 0;

    // 1-2) 탄막 회피용 플레이어 발밑 히트박스 가이드 링 (고대비 외곽선 강조 · 피격 시 붉은 점멸)
    ctx.save();
    if (hitFlashRed) {
      const redPulse = 0.55 + 0.45 * Math.sin(t * 26);
      ctx.fillStyle = `rgba(255, 59, 92, ${0.14 + redPulse * 0.14})`;
      ctx.strokeStyle = `rgba(255, 59, 92, ${0.72 + redPulse * 0.28})`;
      ctx.lineWidth = 2.4;
    } else {
      ctx.fillStyle = feverOn ? 'rgba(255, 209, 102, 0.12)' : `${pCol}1a`;
      ctx.strokeStyle = feverOn ? '#ffd166' : '#ffffff';
      ctx.lineWidth = 2.0;
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!hitFlashRed) {
      ctx.strokeStyle = 'rgba(5, 8, 20, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 3.4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    if (!blink) {
    // 2) 외곽 네온 오라 (사전 베이킹 글로우 스프라이트로 createRadialGradient 제거)
    const auraR = p.r * (feverOn ? 3.5 : (isCustomSkin ? 3.0 : 2.7));
    ctx.drawImage(getPlayerAuraSprite(pCol), p.x - auraR, p.y - auraR, auraR * 2, auraR * 2);

    // 2-1) 크림슨 전용 저체력 혈광 폭주 오라 링 (기본 메카·스킨 공통 표시)
    const crimsonBerserk = pCharId === 'crimson'
      ? Math.min(1, Math.max(0, (p.maxHp - p.hp) / Math.max(1, p.maxHp)) / 0.70)
      : 0;
    if (crimsonBerserk > 0.08) {
      const pulse = 0.5 + 0.5 * Math.sin(t * (6 + crimsonBerserk * 10));
      const bR = p.r + 7 + crimsonBerserk * 7 + pulse * 3;
      ctx.save();
      ctx.strokeStyle = `rgba(244, 63, 94, ${0.28 + crimsonBerserk * 0.55})`;
      ctx.lineWidth = 1.6 + crimsonBerserk * 1.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, bR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2-2) 오버드라이브 각성(sk_overdrive_burst) 활성화 시 네온 폭주 링
    if ((p.overdriveBurstTimer || 0) > 0) {
      const obPulse = 0.5 + 0.5 * Math.sin(t * 16);
      ctx.save();
      ctx.strokeStyle = `rgba(244, 63, 94, ${0.55 + obPulse * 0.4})`;
      ctx.lineWidth = 2.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 12 + obPulse * 4, t * 5, t * 5 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 3) 6인 캐릭터 전용 메카 실루엣 또는 장착 스킨 픽셀 스프라이트
    ctx.save();
    ctx.translate(p.x, p.y);

    const skinImg = skinDef && skinDef.src ? skinImages[skinDef.id] : null;
    if (skinDef && skinImg && skinImg.complete && skinImg.naturalWidth > 0) {
      // 스킨 전용 회전 네온 액센트 아크 2조각
      ctx.strokeStyle = `${pCol}bb`;
      ctx.lineWidth = 1.6;
      const arcA = t * 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, p.r + 5.5, arcA, arcA + 0.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, p.r + 5.5, arcA + Math.PI, arcA + Math.PI + 0.9);
      ctx.stroke();

      // 4방향 행 결정 (0=DOWN, 1=UP, 2=LEFT, 3=RIGHT)
      const fx = p.facingX || 0;
      const fy = p.facingY || 0;
      let row = p.animDir || 0;
      if (Math.abs(fx) > 0.01 || Math.abs(fy) > 0.01) {
        row = Math.abs(fx) >= Math.abs(fy) ? (fx < 0 ? 2 : 3) : (fy < 0 ? 1 : 0);
        p.animDir = row;
      }
      const cols = skinDef.cols || 4;
      const rows = skinDef.rows || 4;
      const col = (p.animTime || 0) > 0 ? (Math.floor(p.animTime) % cols) : 0;
      const fw = skinImg.naturalWidth / cols;
      const fh = skinImg.naturalHeight / rows;
      const drawSize = Math.round(skinDef.drawSize || 34);
      const sx = Math.round(col * fw);
      const sy = Math.round(row * fh);
      const sw = Math.round(fw);
      const sh = Math.round(fh);
      const dx = Math.round(-drawSize / 2);
      const dy = Math.round(-drawSize / 2 - 2);

      ctx.save();
      ctx.translate(Math.round(p.x) - p.x, Math.round(p.y) - p.y);
      ctx.imageSmoothingEnabled = false;
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.drawImage(
        skinImg,
        sx, sy, sw, sh,
        dx, dy, drawSize, drawSize
      );
      ctx.restore();
    } else if (pCharId === 'aegis') {
      // 이지스: 두꺼운 육각 장갑 + 주위 회전 아머 아크 3조각
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 3; i++) {
        const sa = t * 1.8 + (Math.PI * 2 * i) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, p.r + 5.5, sa, sa + 1.05);
        ctx.stroke();
      }
      ctx.fillStyle = '#0c1c36';
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2.6;
      drawPolygon(0, 0, p.r + 1.5, 6, Math.PI / 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      drawPolygon(0, 0, p.r * 0.48, 6, Math.PI / 6);
      ctx.fill();
    } else if (pCharId === 'arcmage') {
      // 아크 메이지: 회전 룬 링 + 3개 부유 오브 + 다이아 코어
      ctx.strokeStyle = `${pCol}99`;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, p.r + 6, t * 2.2, t * 2.2 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      for (let i = 0; i < 3; i++) {
        const oa = -t * 3.1 + (Math.PI * 2 * i) / 3;
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(Math.cos(oa) * (p.r + 6), Math.sin(oa) * (p.r + 6), 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#1b0f33';
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2.3;
      drawPolygon(0, 0, p.r + 2, 4, t * 1.2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, p.r * 0.42, 0, Math.PI * 2);
      ctx.fill();
    } else if (pCharId === 'operator') {
      // 오퍼레이터: 전술 코어 + 양쪽 드론 안테나 + 스캔 펄스
      const scanR = p.r + ((t * 22) % 14);
      const scanA = 1 - ((t * 22) % 14) / 14;
      ctx.strokeStyle = `rgba(255, 209, 102, ${scanA * 0.45})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, scanR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(faceAngle);
      // 좌우 안테나
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, -p.r); ctx.lineTo(-10, -p.r - 5);
      ctx.moveTo(-4, p.r); ctx.lineTo(-10, p.r + 5);
      ctx.stroke();

      ctx.fillStyle = '#1f1908';
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2.4;
      drawPolygon(0, 0, p.r + 1, 8, Math.PI / 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
    } else if (pCharId === 'deadeye') {
      // 데드아이: 회전 조준경 레티클 + 전방 레이저 가이드 + 장신 레일건 스텔스 기체
      const retR = p.r + 6.5;
      ctx.strokeStyle = `${pCol}aa`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, retR, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const ra = t * 1.4 + (Math.PI * i) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ra) * (retR - 2.5), Math.sin(ra) * (retR - 2.5));
        ctx.lineTo(Math.cos(ra) * (retR + 3.5), Math.sin(ra) * (retR + 3.5));
        ctx.stroke();
      }

      ctx.rotate(faceAngle);
      // 전방 얇은 레이저 조준선
      ctx.strokeStyle = `${pCol}66`;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(p.r + 8, 0);
      ctx.lineTo(p.r + 28, 0);
      ctx.stroke();
      ctx.setLineDash([]);

      // 스텔스 삼각 섀시 + 전방 레일 포신
      ctx.fillStyle = '#06261d';
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(p.r + 8, 0);
      ctx.lineTo(2, -3.2);
      ctx.lineTo(-p.r * 0.85, -p.r - 1.5);
      ctx.lineTo(-p.r * 0.45, 0);
      ctx.lineTo(-p.r * 0.85, p.r + 1.5);
      ctx.lineTo(2, 3.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 조준 코어
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(2.5, 0, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (pCharId === 'crimson') {
      // 크림슨: 양옆 혈광 블레이드 윙 + 역삼각 광전사 코어
      ctx.rotate(faceAngle);
      // 좌우 낫 형상 블레이드 윙
      ctx.strokeStyle = crimsonBerserk > 0.35 ? '#fb7185' : pCol;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-2, -p.r * 0.55);
      ctx.quadraticCurveTo(p.r * 0.65, -p.r - 5, p.r + 5, -p.r * 0.38);
      ctx.moveTo(-2, p.r * 0.55);
      ctx.quadraticCurveTo(p.r * 0.65, p.r + 5, p.r + 5, p.r * 0.38);
      ctx.stroke();

      // 광전사 코어 섀시
      ctx.fillStyle = '#2a0714';
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.moveTo(p.r + 3.5, 0);
      ctx.lineTo(-p.r * 0.55, -p.r * 0.95);
      ctx.lineTo(-p.r * 1.05, 0);
      ctx.lineTo(-p.r * 0.55, p.r * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 맥동하는 혈광 코어
      const coreR = 3.0 + crimsonBerserk * 1.4;
      ctx.fillStyle = crimsonBerserk > 0.4 ? '#ffe4e6' : '#fda4af';
      ctx.beginPath();
      ctx.arc(0.5, 0, coreR, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 코어 러너: 날렵한 네온 전투기 날개 + 후방 부스터 불꽃
      ctx.rotate(faceAngle);
      const speedMag = Math.hypot(p.vx, p.vy);
      if (speedMag > 20) {
        const flameLen = (8 + Math.sin(t * 45) * 3) * (feverOn ? 1.4 : 1);
        ctx.fillStyle = feverOn ? '#ffd166' : '#ff2a85';
        ctx.beginPath();
        ctx.moveTo(-p.r * 0.7, -3.5);
        ctx.lineTo(-p.r - flameLen, 0);
        ctx.lineTo(-p.r * 0.7, 3.5);
        ctx.closePath();
        ctx.fill();
      }

      // 주 날개 섀시
      ctx.fillStyle = '#071b2e';
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(p.r + 4, 0);
      ctx.lineTo(-p.r * 0.85, -p.r - 2);
      ctx.lineTo(-p.r * 0.35, 0);
      ctx.lineTo(-p.r * 0.85, p.r + 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 빛나는 콕핏 코어
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(2, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 에너지 실드 보호막
    if (p.shieldReady) {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    } // end if (!blink)

    // 플레이어 발밑 상시 HP 바 & OVERDRIVE 게이지 바 (로컬 플레이어 기준 · Zero-GC)
    const isLocalPlayer = !App.state.isCoop || p.id === App.state.localPlayerId;
    if (isLocalPlayer) {
      const hpRatio = clamp(p.hp / Math.max(1, p.maxHp), 0, 1);
      const isLowHp = hpRatio <= 0.30;
      const fvState = App.state.fever;
      const fvRatio = fvState
        ? (fvState.active > 0 ? clamp(fvState.active / CONFIG.FEVER_DURATION, 0, 1) : clamp(fvState.gauge / CONFIG.FEVER_MAX, 0, 1))
        : 0;
      const fvFull = !!(fvState && (fvState.active > 0 || fvRatio >= 0.999));

      const barW = 40;
      const hpH = 4;
      const fvH = 2.4;
      const bx = p.x - barW * 0.5;
      const by = p.y + p.r + (isCustomSkin ? 13 : 11);

      ctx.save();
      // HP 바 배경 & 테두리
      ctx.fillStyle = 'rgba(4, 8, 20, 0.80)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, hpH + 2);

      // HP 채움 (체력 30% 이하 시 붉은 점멸)
      if (isLowHp) {
        const flashOn = Math.floor(t * 10) % 2 === 0;
        ctx.fillStyle = flashOn ? '#ff3b5c' : '#fda4af';
      } else if (hpRatio <= 0.55) {
        ctx.fillStyle = '#fbbf24';
      } else {
        ctx.fillStyle = '#34d399';
      }
      ctx.fillRect(bx, by, barW * hpRatio, hpH);

      ctx.strokeStyle = isLowHp
        ? (Math.floor(t * 10) % 2 === 0 ? 'rgba(255, 59, 92, 0.95)' : 'rgba(255, 143, 163, 0.65)')
        : 'rgba(0, 240, 255, 0.32)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(bx - 0.5, by - 0.5, barW + 1, hpH + 1);

      // OVERDRIVE 게이지 바 (HP 바 바로 아래 더 얇게 배치)
      const fy = by + hpH + 2.5;
      ctx.fillStyle = 'rgba(4, 8, 20, 0.78)';
      ctx.fillRect(bx - 0.5, fy - 0.5, barW + 1, fvH + 1);

      if (fvFull) {
        const glowPulse = 0.65 + 0.35 * Math.sin(t * 16);
        ctx.fillStyle = feverOn ? '#00f0ff' : '#ffd166';
        ctx.fillRect(bx, fy, barW * fvRatio, fvH);
        ctx.strokeStyle = feverOn ? `rgba(0, 240, 255, ${glowPulse})` : `rgba(255, 209, 102, ${glowPulse})`;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(bx - 1, fy - 1, barW + 2, fvH + 2);
      } else {
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(bx, fy, barW * fvRatio, fvH);
      }
      ctx.restore();
    }

    // 협동 모드 식별 태그(P1/P2/P3) & 미니 체력바 (커스텀 스킨 착용 시 머리 겹침 방지 +6px 상향)
    if (App.state.isCoop) {
      const slotCol = p.slotColor || CONFIG.COOP_PLAYER_COLORS[p.id] || '#00f0ff';
      const hpRatio = clamp(p.hp / Math.max(1, p.maxHp), 0, 1);
      const yLift = isCustomSkin ? 6 : 0;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillStyle = slotCol;
      ctx.fillText(p.id === App.state.localPlayerId ? `${p.tag} (나)` : p.tag, p.x, p.y - p.r - 12 - yLift);

      const bw = 30;
      const bh = 3.5;
      const bx = p.x - bw / 2;
      const by = p.y - p.r - 10 - yLift;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = hpRatio > 0.35 ? slotCol : '#ff3b5c';
      ctx.fillRect(bx, by, bw * hpRatio, bh);
      ctx.restore();
    }
  }

  function drawEnemyEntity(e, p) {
    const t = App.state.elapsed;
    const rDraw = e.r * (e.hitScale || 1);
    const faceA = (e.chargeWindup || 0) > 0 ? e.chargeAngle : Math.atan2(p.y - e.y, p.x - e.x);

    // 돌진 예고선
    if ((e.chargeWindup || 0) > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 59, 92, 0.85)';
      ctx.lineWidth = e.isBoss ? 5 : 2.4;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x + Math.cos(e.chargeAngle) * (e.isBoss ? 350 : 250), e.y + Math.sin(e.chargeAngle) * (e.isBoss ? 350 : 250));
      ctx.stroke();
      ctx.restore();
    }

    // 이지스 포트리스 회전 위성
    if (e.hasSatellites && e.satellites) {
      for (const sat of e.satellites) {
        ctx.fillStyle = '#0c2744';
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 2;
        drawPolygon(sat.x, sat.y, sat.r, 4, t * 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(sat.x, sat.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const hasInvulnAlpha = (e.invulnTimer || 0) > 0;
    if (hasInvulnAlpha) ctx.globalAlpha = 0.52;
    const mainCol = e.hitFlash > 0 ? '#ffffff' : e.color;

    if (e.isBoss) {
      const bPhase = e.phase || (e.phase3 ? 3 : (e.phase2 ? 2 : 1));
      // 보스: 이중/삼중 역회전 기하학 링 + 다층 코어 + 2·3페이즈 각성 오라
      if (bPhase >= 3) {
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.72)';
        ctx.lineWidth = 3.5;
        drawPolygon(e.x, e.y, rDraw + 22 + Math.sin(t * 14) * 4, 8, t * 1.9);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 209, 102, 0.65)';
        ctx.lineWidth = 2.5;
        drawPolygon(e.x, e.y, rDraw + 14 + Math.cos(t * 11) * 3, 6, -t * 2.1);
        ctx.stroke();
      } else if (bPhase >= 2) {
        ctx.strokeStyle = 'rgba(255, 42, 133, 0.55)';
        ctx.lineWidth = 3;
        drawPolygon(e.x, e.y, rDraw + 14 + Math.sin(t * 10) * 3, 6, -t * 1.4);
        ctx.stroke();
      }
      ctx.strokeStyle = `${mainCol}88`;
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.arc(e.x, e.y, rDraw + 8, t * 1.2, t * 1.2 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 외부 장갑
      ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : '#14081f';
      ctx.strokeStyle = mainCol;
      ctx.lineWidth = 3.5;
      const outerSides = e.isHiddenBoss ? 12 : (e.isFinal ? 10 : 8);
      drawPolygon(e.x, e.y, rDraw, outerSides, t * (bPhase >= 3 ? 2.1 : (bPhase >= 2 ? 1.5 : 0.75)));
      ctx.fill();
      ctx.stroke();

      // 중간 회전 프레임
      ctx.fillStyle = mainCol;
      drawPolygon(e.x, e.y, rDraw * 0.66, e.isHiddenBoss ? 6 : (e.isFinal ? 5 : 4), -t * (bPhase >= 3 ? 2.2 : 1.3));
      ctx.fill();

      // 맥동하는 코어 눈
      ctx.fillStyle = bPhase >= 3 ? '#ffd166' : (bPhase >= 2 ? '#ff2a85' : '#ffffff');
      ctx.beginPath();
      ctx.arc(e.x, e.y, rDraw * (0.28 + Math.sin(t * 7) * 0.04), 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 일반·특수·엘리트 적: 어두운 섀시 + 네온 외곽선 + 빛나는 중심 코어
      ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : '#11162a';
      ctx.strokeStyle = e.altarElite ? '#ff3b5c' : mainCol;
      ctx.lineWidth = e.isElite ? 2.8 : 2.1;

      if (e.shape === 'triangle' || e.shape === 'arrow') {
        // 돌진기 부스터 불꽃
        if (e.ai === 'charger' && ((e.chargeDash || 0) > 0 || (e.chargeWindup || 0) > 0)) {
          ctx.fillStyle = '#ff9f1c';
          ctx.beginPath();
          ctx.arc(e.x - Math.cos(faceA) * (rDraw + 4), e.y - Math.sin(faceA) * (rDraw + 4), 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : '#11162a';
        }
        drawPolygon(e.x, e.y, rDraw + 2, 3, faceA);
        ctx.fill();
        ctx.stroke();
      } else if (e.shape === 'square') {
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(t * 0.4);
        ctx.fillRect(-rDraw, -rDraw, rDraw * 2, rDraw * 2);
        ctx.strokeRect(-rDraw, -rDraw, rDraw * 2, rDraw * 2);
        ctx.restore();
      } else if (e.shape === 'diamond') {
        drawPolygon(e.x, e.y, rDraw + 2, 4, faceA);
        ctx.fill();
        ctx.stroke();
      } else if (e.shape === 'shield') {
        drawPolygon(e.x, e.y, rDraw + 1, 6, Math.PI / 6);
        ctx.fill();
        ctx.stroke();
      } else if (e.shape === 'oct') {
        drawPolygon(e.x, e.y, rDraw + 1, 8, t * 0.9);
        ctx.fill();
        ctx.stroke();
        // 탄막포격기 회전 십자 포탑
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        const pa = t * 2.2;
        ctx.moveTo(e.x + Math.cos(pa) * rDraw * 0.85, e.y + Math.sin(pa) * rDraw * 0.85);
        ctx.lineTo(e.x - Math.cos(pa) * rDraw * 0.85, e.y - Math.sin(pa) * rDraw * 0.85);
        ctx.moveTo(e.x - Math.sin(pa) * rDraw * 0.85, e.y + Math.cos(pa) * rDraw * 0.85);
        ctx.lineTo(e.x + Math.sin(pa) * rDraw * 0.85, e.y - Math.cos(pa) * rDraw * 0.85);
        ctx.stroke();
      } else if (e.shape === 'hex' || e.shape === 'star') {
        drawPolygon(e.x, e.y, rDraw + 1, e.shape === 'star' ? 5 : 6, t * 1.4);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(e.x, e.y, rDraw, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // 내부 발광 코어 (눈)
      ctx.fillStyle = mainCol;
      ctx.beginPath();
      ctx.arc(e.x, e.y, Math.max(2.6, rDraw * 0.42), 0, Math.PI * 2);
      ctx.fill();
      if (e.isElite) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(e.x, e.y, rDraw * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 적 에너지 실드 버블
    if ((e.shield || 0) > 0) {
      ctx.strokeStyle = '#38bdf8';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = e.isBoss ? 3.5 : 2.0;
      if (e.shape === 'shield') {
        drawPolygon(e.x, e.y, rDraw + 6, 6, Math.PI / 6);
      } else {
        ctx.beginPath();
        ctx.arc(e.x, e.y, rDraw + 5, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();
    }

    // 중형·실드·엘리트 체력바
    const hasHpBar = !e.isBoss && (e.hp < e.maxHp || (e.shield || 0) > 0) && (e.isElite || e.type === 'tank' || e.type === 'shielder' || e.type === 'hydra');
    if (hasHpBar) {
      const bw = e.r * 2.2;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(e.x - bw / 2, e.y + e.r + 5, bw, 4);
      ctx.fillStyle = e.color;
      ctx.fillRect(e.x - bw / 2, e.y + e.r + 5, bw * clamp(e.hp / e.maxHp, 0, 1), 4);
      if ((e.shield || 0) > 0 && e.maxShield > 0) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(e.x - bw / 2, e.y + e.r + 5, bw * clamp(e.shield / e.maxShield, 0, 1), 2);
      }
    }

    // v3.0 상태이상 아이콘 + 중독 중첩 숫자 (적 체력바 아래 표시)
    if (e.status) {
      let dn = 0;
      const st = e.status;
      if (st.burn && st.burn.time > 0) _statusDotBuf[dn++] = '🔥';
      if (st.slow && st.slow > 0) _statusDotBuf[dn++] = '❄️';
      if (st.shock && st.shock.time > 0) _statusDotBuf[dn++] = '⚡';
      if (st.poison && st.poison.time > 0) _statusDotBuf[dn++] = st.poison.stacks > 1 ? `☠️${st.poison.stacks}` : '☠️';
      if (st.mark && st.mark.time > 0) _statusDotBuf[dn++] = '🎯';
      if (st.stun && st.stun > 0) _statusDotBuf[dn++] = '💫';
      if (dn > 0) {
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const sy = e.y + e.r + (hasHpBar ? 11 : 4);
        let label = '';
        for (let idx = 0; idx < dn; idx++) label += _statusDotBuf[idx];
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, e.x, sy);
      }
    }
    if (hasInvulnAlpha) ctx.globalAlpha = 1;
  }

  // =========================================================
  // 메인 캔버스 렌더링 & 미니맵
  // =========================================================
  function render() {
    const dpr = App.dpr || 1;
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bgCol = App.state && App.state.biome ? App.state.biome.bg : '#050814';
    ctx.fillStyle = bgCol;
    ctx.fillRect(0, 0, w, h);

    if (!App.state) return;

    // 0) 바이옴 시차 배경 입자
    renderAmbientParticles(w, h);

    const cam = App.state.camera;
    const p = App.state.player;
    const biome = App.state.biome;
    const shakeX = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake : 0;
    const shakeY = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake : 0;
    // v7.26: 보스전 중 보스가 최상단 HUD 뒤로 가리지 않도록 카메라 상단 패딩 적용
    const hasBossActive = !!(App.state.enemies && App.state.enemies.some(e => e.isBoss && !e.dead));
    const targetOffsetY = hasBossActive ? (w <= 480 ? 48 : 34) : 0;
    cam.offsetY = (cam.offsetY || 0) + (targetOffsetY - (cam.offsetY || 0)) * 0.12;

    ctx.save();
    ctx.translate(w / 2 + shakeX, h / 2 + cam.offsetY + shakeY);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // 1) 바이옴 그리드 & 월드 경계
    const halfW = (w / cam.zoom) * 0.5 + 80;
    const halfH = (h / cam.zoom) * 0.5 + 80;
    const gridStep = 80;
    const startX = Math.max(0, Math.floor((cam.x - halfW) / gridStep) * gridStep);
    const endX = Math.min(CONFIG.WORLD_SIZE, Math.ceil((cam.x + halfW) / gridStep) * gridStep);
    const startY = Math.max(0, Math.floor((cam.y - halfH) / gridStep) * gridStep);
    const endY = Math.min(CONFIG.WORLD_SIZE, Math.ceil((cam.y + halfH) / gridStep) * gridStep);

    ctx.strokeStyle = biome.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += gridStep) { ctx.moveTo(x, startY); ctx.lineTo(x, endY); }
    for (let y = startY; y <= endY; y += gridStep) { ctx.moveTo(startX, y); ctx.lineTo(endX, y); }
    ctx.stroke();

    ctx.strokeStyle = biome.border;
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, CONFIG.WORLD_SIZE, CONFIG.WORLD_SIZE);

    // 1-b) 적 처치 바닥 네온 그을음(데칼)
    for (const dc of App.state.decals) {
      if (Math.abs(dc.x - cam.x) > halfW || Math.abs(dc.y - cam.y) > halfH) continue;
      const a = clamp(dc.life / dc.maxLife, 0, 1);
      ctx.globalAlpha = a * (dc.isBoss ? 0.34 : 0.22);
      ctx.fillStyle = dc.color;
      ctx.beginPath();
      ctx.arc(dc.x, dc.y, dc.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = dc.color;
      ctx.lineWidth = dc.isBoss ? 2.5 : 1.2;
      ctx.beginPath();
      ctx.arc(dc.x, dc.y, dc.r * 1.25, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 최종 보스 2페이즈 네온 결계
    if (App.state.bossArena && App.state.bossArena.active) {
      const ar = App.state.bossArena;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 42, 133, ${0.65 + 0.3 * Math.sin(App.state.elapsed * 8)})`;
      ctx.lineWidth = 6;
      ctx.setLineDash([18, 10]);
      ctx.beginPath();
      ctx.arc(ar.x, ar.y, ar.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2) 바이옴 환경 기믹 (뷰포트 컬링)
    for (const hz of App.state.biomeHazards) {
      if (Math.abs(hz.x - cam.x) > halfW + (hz.r || 120) || Math.abs(hz.y - cam.y) > halfH + (hz.r || 120)) continue;
      if (hz.type === 'volt_strike') {
        const prog = 1 - clamp(hz.telegraph / hz.maxTelegraph, 0, 1);
        const pulse = 0.5 + 0.5 * Math.sin((App.state.elapsed || 0) * 18);
        ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
        ctx.strokeStyle = pulse > 0.5 ? '#ffffff' : '#fef08a';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(250, 204, 21, 0.30)';
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r * prog, 0, Math.PI * 2);
        ctx.fill();
      } else if (hz.type === 'toxic_mist') {
        const alpha = Math.min(1, hz.life / 1.2) * 0.24;
        ctx.fillStyle = `rgba(74, 222, 128, ${alpha})`;
        ctx.strokeStyle = `rgba(74, 222, 128, ${alpha * 2.2})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (hz.type === 'grav_ripple') {
        const alpha = Math.min(1, hz.life / 0.8) * 0.35;
        ctx.strokeStyle = `rgba(232, 121, 249, ${alpha})`;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 3) 필드 오브젝트 (보급 포드 & 붉은 제단 · 뷰포트 컬링)
    if (App.state.fieldObjects.length > 0) {
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }
    for (const fo of App.state.fieldObjects) {
      if (Math.abs(fo.x - cam.x) > halfW + fo.r || Math.abs(fo.y - cam.y) > halfH + fo.r) continue;
      const isAltar = fo.type === 'red_altar';
      const col = isAltar ? '#ff3b5c' : '#00f0ff';
      const ratio = clamp(fo.progress / fo.required, 0, 1);

      ctx.fillStyle = isAltar ? 'rgba(255, 59, 92, 0.12)' : 'rgba(0, 240, 255, 0.10)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(fo.x, fo.y, fo.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      if (ratio > 0) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(fo.x, fo.y, fo.r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
        ctx.stroke();
      }

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(fo.x, fo.y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(isAltar ? '🔴' : '📡', fo.x, fo.y + 1);
    }

    // 4) 바닥 장판 (사전 베이킹 글로우 스프라이트 + 가산 화염 존 1패스 배칭 · 동료 40% 반투명 · 뷰포트 컬링)
    const allyAlpha = (ownerId) => (App.state.isCoop && ownerId !== undefined && ownerId !== App.state.localPlayerId ? CONFIG.COOP_ALLY_ALPHA : 1.0);
    let hasLighterFireZones = false;
    for (const z of App.state.zones) {
      if (Math.abs(z.x - cam.x) > halfW + z.r || Math.abs(z.y - cam.y) > halfH + z.r) continue;
      if (z.type === 'phoenix_wake' || z.type === 'fire_trail' || z.type === 'ignis_pool' || z.type === 'ignition_trail') {
        hasLighterFireZones = true;
        continue;
      }
      const fade = Math.min(1, z.life / 0.8);
      const aMul = allyAlpha(z.ownerId);
      ctx.globalAlpha = aMul;
      if (z.type === 'blood_pool') {
        const bpPulse = 0.94 + Math.sin((App.state.elapsed || 0) * 9 + z.x * 0.04) * 0.06;
        const bpR = Math.max(12, z.r * bpPulse);
        ctx.globalAlpha = aMul * fade;
        ctx.drawImage(_glowZoneBlood, z.x - bpR, z.y - bpR, bpR * 2, bpR * 2);
        ctx.globalAlpha = aMul;
        ctx.strokeStyle = `rgba(251, 113, 133, ${fade * 0.65})`;
        ctx.lineWidth = 2.0;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(z.x, z.y, bpR * 0.92, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (z.type === 'thunder_anvil' || z.type === 'storm_cloud') {
        const pulseR = z.r * (0.95 + Math.sin(App.state.elapsed * 12 + z.x) * 0.05);
        ctx.globalAlpha = aMul * fade;
        ctx.drawImage(_glowZoneStorm, z.x - pulseR, z.y - pulseR, pulseR * 2, pulseR * 2);
        ctx.globalAlpha = aMul;
        ctx.strokeStyle = `rgba(253, 224, 71, ${fade * 0.72})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(z.x, z.y, pulseR * 0.94, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (z.type === 'permafrost') {
        ctx.globalAlpha = aMul * fade;
        ctx.drawImage(_glowZoneFrost, z.x - z.r, z.y - z.r, z.r * 2, z.r * 2);
        ctx.globalAlpha = aMul;
        ctx.strokeStyle = `rgba(186, 230, 253, ${fade * 0.65})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (z.type === 'blight_cloud') {
        ctx.globalAlpha = aMul * fade;
        ctx.drawImage(_glowZoneBlight, z.x - z.r, z.y - z.r, z.r * 2, z.r * 2);
        ctx.globalAlpha = aMul;
        ctx.strokeStyle = `rgba(190, 242, 100, ${fade * 0.62})`;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (z.type === 'slag_mine') {
        const armPulse = 0.85 + Math.sin(App.state.elapsed * 16 + z.x) * 0.15;
        ctx.fillStyle = `rgba(249, 115, 22, ${fade * 0.32})`;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r * 0.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(253, 224, 71, ${fade * 0.90})`;
        ctx.strokeStyle = `rgba(251, 146, 60, ${fade})`;
        ctx.lineWidth = 2;
        drawPolygon(z.x, z.y, 10 * armPulse, 6, App.state.elapsed * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        const alpha = fade * 0.28;
        const isFire = z.type === 'hellfire' || z.type === 'napalm';
        ctx.fillStyle = isFire ? `rgba(255, 87, 34, ${alpha})` : `rgba(132, 204, 22, ${alpha})`;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isFire ? 'rgba(255, 160, 60, 0.55)' : 'rgba(163, 230, 53, 0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    if (hasLighterFireZones) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const z of App.state.zones) {
        if (z.type !== 'phoenix_wake' && z.type !== 'fire_trail' && z.type !== 'ignis_pool' && z.type !== 'ignition_trail') continue;
        if (Math.abs(z.x - cam.x) > halfW + z.r || Math.abs(z.y - cam.y) > halfH + z.r) continue;
        const fade = Math.min(1, z.life / 0.8);
        const aMul = allyAlpha(z.ownerId);
        const isPhoenix = z.type === 'phoenix_wake';
        const isPool = z.type === 'ignis_pool';
        const flTime = (App.state.elapsed || 0) * 14 + z.x * 0.05 + z.y * 0.03;
        const pulse = 0.92 + Math.sin(flTime * 0.85) * 0.08;
        const rad = Math.max(10, z.r * pulse);

        ctx.globalAlpha = aMul * fade;
        const fireSprite = isPhoenix ? _glowZonePhoenix : (isPool ? _glowZoneIgnis : _glowZoneFire);
        ctx.drawImage(fireSprite, z.x - rad, z.y - rad, rad * 2, rad * 2);

        ctx.globalAlpha = aMul;
        const tongueCnt = isPhoenix ? 5 : 4;
        ctx.fillStyle = isPhoenix
          ? `rgba(186, 230, 253, ${fade * 0.65})`
          : `rgba(253, 224, 71, ${fade * 0.68})`;
        for (let ti = 0; ti < tongueCnt; ti++) {
          const ang = (Math.PI * 2 * ti) / tongueCnt + Math.sin(flTime * 0.4 + ti) * 0.35;
          const distOff = rad * (0.18 + (ti % 2) * 0.22);
          const bx = z.x + Math.cos(ang) * distOff;
          const by = z.y + Math.sin(ang) * distOff;
          const sway = Math.sin(flTime + ti * 1.9) * (rad * 0.16);
          const fh = rad * (0.42 + 0.20 * Math.abs(Math.sin(flTime * 1.15 + ti * 2.3)));
          const fw = rad * 0.20;

          ctx.beginPath();
          ctx.moveTo(bx - fw, by + fw * 0.3);
          ctx.quadraticCurveTo(bx - fw * 0.4 + sway * 0.5, by - fh * 0.55, bx + sway, by - fh);
          ctx.quadraticCurveTo(bx + fw * 0.4 + sway * 0.5, by - fh * 0.55, bx + fw, by + fw * 0.3);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // 5) 보스 특수 위험 지대 (뷰포트 컬링)
    for (const hz of App.state.bossHazards) {
      if (hz.type !== 'sniper' && (Math.abs(hz.x - cam.x) > halfW + (hz.r || hz.len || 180) || Math.abs(hz.y - cam.y) > halfH + (hz.r || hz.len || 180))) continue;
      if (hz.type === 'meteor') {
        const prog = 1 - clamp(hz.telegraph / hz.maxTelegraph, 0, 1);
        const pulse = 0.5 + 0.5 * Math.sin((App.state.elapsed || 0) * 18);
        ctx.fillStyle = 'rgba(255, 42, 133, 0.16)';
        ctx.strokeStyle = 'rgba(255, 42, 133, 0.90)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // v7.26: 고대비 흰색/노란색 펄스 외곽선으로 후반 이펙트 속에서도 경고 원 시인성 확보
        ctx.strokeStyle = pulse > 0.5 ? 'rgba(255, 255, 255, 0.92)' : 'rgba(254, 240, 138, 0.92)';
        ctx.lineWidth = 1.8 + pulse * 1.2;
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r + 2.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 42, 133, 0.34)';
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r * prog, 0, Math.PI * 2);
        ctx.fill();
      } else if (hz.type === 'sniper') {
        ctx.save();
        if (!hz.fired) {
          ctx.strokeStyle = 'rgba(255, 59, 92, 0.72)';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([10, 8]);
          ctx.beginPath();
          ctx.moveTo(hz.x1, hz.y1);
          ctx.lineTo(hz.x2, hz.y2);
          ctx.stroke();
        } else {
          ctx.strokeStyle = '#ff2a85';
          ctx.lineWidth = 24;
          ctx.beginPath();
          ctx.moveTo(hz.x1, hz.y1);
          ctx.lineTo(hz.x2, hz.y2);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 9;
          ctx.beginPath();
          ctx.moveTo(hz.x1, hz.y1);
          ctx.lineTo(hz.x2, hz.y2);
          ctx.stroke();
        }
        ctx.restore();
      } else if (hz.type === 'void_well') {
        ctx.drawImage(_glowVoidWell, hz.x - hz.r, hz.y - hz.r, hz.r * 2, hz.r * 2);
      } else if (hz.type === 'nova_charge') {
        const prog = 1 - clamp(hz.telegraph / Math.max(0.01, hz.maxTelegraph), 0, 1);
        const gapHalf = 0.40;
        ctx.save();
        // 안전 통로 2곳(시안 아크) 표시
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.72)';
        ctx.lineWidth = 4;
        for (let g = 0; g < 2; g++) {
          const ga = hz.gapAngle + g * Math.PI;
          ctx.beginPath();
          ctx.arc(hz.x, hz.y, hz.r + 18, ga - gapHalf, ga + gapHalf);
          ctx.stroke();
        }
        // 탄막 폭발 예정 구역(핑크 아크) & 수축 차징 링
        ctx.strokeStyle = 'rgba(255, 42, 133, 0.85)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r * (1.25 - prog * 0.45), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (hz.type === 'rot_laser') {
        ctx.save();
        for (let arm = 0; arm < hz.arms; arm++) {
          const a = hz.angle + (Math.PI * 2 * arm) / hz.arms;
          const x2 = hz.x + Math.cos(a) * hz.len;
          const y2 = hz.y + Math.sin(a) * hz.len;
          if (hz.telegraph > 0) {
            ctx.strokeStyle = 'rgba(255, 209, 102, 0.65)';
            ctx.lineWidth = 2.5;
            ctx.setLineDash([10, 8]);
            ctx.beginPath();
            ctx.moveTo(hz.x, hz.y);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          } else {
            ctx.setLineDash([]);
            ctx.strokeStyle = 'rgba(255, 42, 133, 0.85)';
            ctx.lineWidth = 18;
            ctx.beginPath();
            ctx.moveTo(hz.x, hz.y);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.strokeStyle = '#fff5cc';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.moveTo(hz.x, hz.y);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }

    // 6) 블랙홀 & 중력장 오라 (동료 40% 반투명 · 뷰포트 컬링)
    for (const bh of App.state.blackholes) {
      if (Math.abs(bh.x - cam.x) > halfW + bh.pullR || Math.abs(bh.y - cam.y) > halfH + bh.pullR) continue;
      ctx.globalAlpha = allyAlpha(bh.ownerId);
      ctx.drawImage(bh.isEvo ? _glowBlackholeEvo : _glowBlackholeBase, bh.x - bh.pullR, bh.y - bh.pullR, bh.pullR * 2, bh.pullR * 2);

      ctx.fillStyle = '#090314';
      ctx.strokeStyle = bh.isEvo ? '#fde047' : '#c084fc';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bh.x, bh.y, bh.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const renderPlayers = Combat.getActivePlayers(App.state);
    for (const pl of renderPlayers) {
      if (pl.downed || pl.eliminated) continue;
      const gravLv = (pl.upgrades && pl.upgrades.gravity) || 0;
      if (gravLv > 0) {
        ctx.save();
        ctx.globalAlpha = allyAlpha(pl.id);
        const gr = (115 + gravLv * 22) * ((pl.stats && pl.stats.areaMult) || 1);
        ctx.fillStyle = 'rgba(168, 85, 247, 0.08)';
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.34)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(pl.x, pl.y, gr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    // 7) 경험치 보석(반짝임), 픽업(맥동 링), 유물 상자
    for (const g of App.state.gems) {
      if (Math.abs(g.x - cam.x) > halfW || Math.abs(g.y - cam.y) > halfH) continue;
      ctx.fillStyle = g.color;
      ctx.beginPath();
      ctx.moveTo(g.x, g.y - g.r);
      ctx.lineTo(g.x + g.r * 0.8, g.y);
      ctx.lineTo(g.x, g.y + g.r);
      ctx.lineTo(g.x - g.r * 0.8, g.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(g.x - 1, g.y - g.r * 0.45, 2, 2);
    }

    if (App.state.pickups.length > 0) {
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }
    for (const pk of App.state.pickups) {
      if (Math.abs(pk.x - cam.x) > halfW + 28 || Math.abs(pk.y - cam.y) > halfH + 28) continue;
      const col = pk.type === 'heal' ? '#22c55e' : '#38bdf8';
      const pulseR = pk.r + 3 + Math.sin(App.state.elapsed * 6) * 2.5;
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pk.x, pk.y, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(pk.x, pk.y, pk.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(pk.type === 'heal' ? '+' : 'M', pk.x, pk.y + 0.5);
    }

    if (App.state.chests.length > 0) {
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }
    for (const ch of App.state.chests) {
      if (Math.abs(ch.x - cam.x) > halfW + 56 || Math.abs(ch.y - cam.y) > halfH + 56) continue;
      const yOff = Math.sin(ch.bob || 0) * 4;
      ctx.drawImage(_glowChest, ch.x - 44, ch.y + yOff - 44, 88, 88);

      ctx.fillStyle = '#d97706';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.5;
      ctx.fillRect(ch.x - 14, ch.y - 12 + yOff, 28, 24);
      ctx.strokeRect(ch.x - 14, ch.y - 12 + yOff, 28, 24);
      ctx.fillText('👑', ch.x, ch.y + yOff + 1);
    }

    // 8) 터렛, 테슬라 파일런/요새, 레이저 빔 (동료 40% 반투명 · 뷰포트 컬링)
    // 테슬라 파일런 / 테슬라 요새 & 전격 연결선 (플레이어별 독립 렌더)
    for (const pl of renderPlayers) {
      const pPylons = pl.pylons;
      if (!pPylons || !pPylons.length) continue;
      const isFortress = !!(pl.evolutions && pl.evolutions.evo_fortress) || pPylons.some(py => py.isEvo);
      const pAlpha = allyAlpha(pl.id);
      ctx.save();
      ctx.globalAlpha = pAlpha;
      for (let i = 0; i < pPylons.length; i++) {
        for (let j = i + 1; j < pPylons.length; j++) {
          const a = pPylons[i];
          const b = pPylons[j];
          if (Math.max(a.x, b.x) < cam.x - halfW - 40 || Math.min(a.x, b.x) > cam.x + halfW + 40 ||
              Math.max(a.y, b.y) < cam.y - halfH - 40 || Math.min(a.y, b.y) > cam.y + halfH + 40) continue;
          const maxR = Math.max(a.linkR || 260, b.linkR || 260);
          if (distSq(a.x, a.y, b.x, b.y) <= maxR * maxR) {
            ctx.strokeStyle = isFortress ? 'rgba(56, 189, 248, 0.50)' : 'rgba(250, 204, 21, 0.44)';
            ctx.lineWidth = isFortress ? 4.8 : 2.4;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            const segs = 5;
            for (let s = 1; s < segs; s++) {
              const frac = s / segs;
              ctx.lineTo(
                a.x + (b.x - a.x) * frac + (Math.random() - 0.5) * (isFortress ? 12 : 8),
                a.y + (b.y - a.y) * frac + (Math.random() - 0.5) * (isFortress ? 12 : 8)
              );
            }
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
            ctx.strokeStyle = isFortress ? 'rgba(254, 240, 138, 0.55)' : 'rgba(255, 255, 255, 0.48)';
            ctx.lineWidth = isFortress ? 1.6 : 1.0;
            ctx.stroke();
          }
        }
      }
      const isTether = !!(pl.evolutions && pl.evolutions.evo_arc_tether);
      for (const py of pPylons) {
        if (isTether && distSq(pl.x, pl.y, py.x, py.y) <= 420 * 420 &&
            !(Math.max(pl.x, py.x) < cam.x - halfW - 20 || Math.min(pl.x, py.x) > cam.x + halfW + 20 ||
              Math.max(pl.y, py.y) < cam.y - halfH - 20 || Math.min(pl.y, py.y) > cam.y + halfH + 20)) {
          ctx.strokeStyle = '#67e8f9';
          ctx.lineWidth = 3.0;
          ctx.globalAlpha = 0.40 * pAlpha;
          ctx.beginPath();
          ctx.moveTo(pl.x, pl.y);
          ctx.lineTo(py.x, py.y);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.2;
          ctx.globalAlpha = 0.34 * pAlpha;
          ctx.stroke();
          ctx.globalAlpha = pAlpha;
        }
        const padPy = isFortress ? 185 : 32;
        if (Math.abs(py.x - cam.x) > halfW + padPy || Math.abs(py.y - cam.y) > halfH + padPy) continue;
        if (isFortress) {
          const fortSlowR = 150 * ((pl.stats && pl.stats.areaMult) || 1);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.055)';
          ctx.strokeStyle = 'rgba(103, 232, 249, 0.30)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.arc(py.x, py.y, fortSlowR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.fillStyle = isFortress ? '#1e1b4b' : '#1b1605';
        ctx.strokeStyle = isFortress ? '#fde047' : '#facc15';
        ctx.lineWidth = isFortress ? 2.8 : 2.2;
        drawPolygon(py.x, py.y, py.r || 10, isFortress ? 6 : 4, Math.PI / 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isFortress ? '#67e8f9' : '#fef08a';
        ctx.beginPath();
        ctx.arc(py.x, py.y, isFortress ? 5.2 : 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const tr of App.state.turrets) {
      if (Math.abs(tr.x - cam.x) > halfW + 40 || Math.abs(tr.y - cam.y) > halfH + 40) continue;
      ctx.save();
      ctx.globalAlpha = allyAlpha(tr.ownerId);
      if (tr.isTacticalBeacon) {
        const bRad = tr.buffRadius || 185;
        ctx.fillStyle = 'rgba(52, 211, 153, 0.05)';
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.25)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, bRad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = tr.isTacticalBeacon ? '#052e16' : (tr.isEvo ? '#2b1904' : '#10224f');
      ctx.strokeStyle = tr.isTacticalBeacon ? '#34d399' : (tr.isEvo ? '#ffd166' : '#60a5fa');
      ctx.lineWidth = (tr.isEvo || tr.isTacticalBeacon) ? 2.6 : 2;
      drawPolygon(tr.x, tr.y, (tr.isEvo || tr.isTacticalBeacon) ? 13 : 11, 6, 0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = tr.isTacticalBeacon ? '#6ee7b7' : (tr.isEvo ? '#fde047' : '#93c5fd');
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, (tr.isEvo || tr.isTacticalBeacon) ? 4.8 : 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const bm of App.state.beams) {
      if (Math.max(bm.x1, bm.x2) < cam.x - halfW - 50 || Math.min(bm.x1, bm.x2) > cam.x + halfW + 50 ||
          Math.max(bm.y1, bm.y2) < cam.y - halfH - 50 || Math.min(bm.y1, bm.y2) > cam.y + halfH + 50) continue;
      const ratio = bm.life / bm.maxLife;
      const bAlpha = allyAlpha(bm.ownerId);
      ctx.save();
      ctx.lineCap = 'round';
      if (bm.isRailBeam) {
        // v7.16 오메가 레일캐논(A): 짧은 전격 블루 순간 빔 + 아크 방전
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = bAlpha * ratio * 0.55;
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = bm.width * (1.45 + ratio * 0.4);
        ctx.beginPath();
        ctx.moveTo(bm.x1, bm.y1);
        ctx.lineTo(bm.x2, bm.y2);
        ctx.stroke();

        ctx.globalAlpha = bAlpha * ratio;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = bm.width * 0.85;
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = bm.width * 0.34;
        ctx.stroke();

        // 빔 축을 감싸는 전격 아크
        const dx = bm.x2 - bm.x1;
        const dy = bm.y2 - bm.y1;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        ctx.strokeStyle = '#a5f3fc';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(bm.x1, bm.y1);
        for (let s = 1; s < 10; s++) {
          const f = s / 10;
          const jitter = ((s % 2 === 0 ? 1 : -1) * (8 + Math.random() * 10)) * ratio;
          ctx.lineTo(bm.x1 + dx * f + nx * jitter, bm.y1 + dy * f + ny * jitter);
        }
        ctx.lineTo(bm.x2, bm.y2);
        ctx.stroke();
      } else if (bm.isRotary) {
        // v7.16 로터리 레이저 어레이(A): 고가시성 이중 글로우 + 백열 코어 + 끝단 에너지 볼
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = bAlpha * 0.32;
        ctx.strokeStyle = '#00f0ff';
        ctx.lineWidth = bm.width * 1.75;
        ctx.beginPath();
        ctx.moveTo(bm.x1, bm.y1);
        ctx.lineTo(bm.x2, bm.y2);
        ctx.stroke();

        ctx.globalAlpha = bAlpha * 0.88;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = bm.width;
        ctx.beginPath();
        ctx.moveTo(bm.x1, bm.y1);
        ctx.lineTo(bm.x2, bm.y2);
        ctx.stroke();

        ctx.globalAlpha = bAlpha;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = bm.width * 0.42;
        ctx.beginPath();
        ctx.moveTo(bm.x1, bm.y1);
        ctx.lineTo(bm.x2, bm.y2);
        ctx.stroke();

        ctx.fillStyle = '#a5f3fc';
        ctx.beginPath();
        ctx.arc(bm.x2, bm.y2, bm.width * 0.55, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalAlpha = bm.color ? bAlpha * (0.4 + ratio * 0.5) : bAlpha;
        ctx.strokeStyle = bm.color || (bm.isEvo ? `rgba(253, 224, 71, ${0.4 + ratio * 0.5})` : `rgba(244, 63, 94, ${0.35 + ratio * 0.5})`);
        ctx.lineWidth = bm.width * (0.7 + ratio * 0.4);
        ctx.beginPath();
        ctx.moveTo(bm.x1, bm.y1);
        ctx.lineTo(bm.x2, bm.y2);
        ctx.stroke();
        ctx.globalAlpha = bAlpha;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = bm.width * 0.35;
        ctx.beginPath();
        ctx.moveTo(bm.x1, bm.y1);
        ctx.lineTo(bm.x2, bm.y2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 9) 다층 디자인 적 & 보스
    for (const e of App.state.enemies) {
      if (Math.abs(e.x - cam.x) > halfW + 65 || Math.abs(e.y - cam.y) > halfH + 65) continue;
      drawEnemyEntity(e, p);
    }

    // 9-b) 🪝 블러드 바인더(evo_blood_binder) 결박 사슬 링크 렌더링 (_bindGroupsBuf 재사용 + 단일 stroke 배칭)
    if ((App.state._hasActiveBinds || App.state.isCoop) && App.state.enemies.length > 1) {
      for (const arr of _bindGroupsBuf.values()) arr.length = 0;
      const nowRenderT = App.state.elapsed || 0;
      let anyActiveBind = false;
      for (let ei = 0; ei < App.state.enemies.length; ei++) {
        const e = App.state.enemies[ei];
        if (!e.dead && e.bindGroupId && (e.bindUntil || 0) > nowRenderT) {
          let arr = _bindGroupsBuf.get(e.bindGroupId);
          if (!arr) { arr = []; _bindGroupsBuf.set(e.bindGroupId, arr); }
          arr.push(e);
          anyActiveBind = true;
        }
      }
      if (anyActiveBind) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 42, 133, 0.72)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        for (const grp of _bindGroupsBuf.values()) {
          if (grp.length < 2) continue;
          const root = grp[0];
          for (let gi = 1; gi < grp.length; gi++) {
            const targetE = grp[gi];
            if (Math.max(root.x, targetE.x) < cam.x - halfW - 40 || Math.min(root.x, targetE.x) > cam.x + halfW + 40 ||
                Math.max(root.y, targetE.y) < cam.y - halfH - 40 || Math.min(root.y, targetE.y) > cam.y + halfH + 40) continue;
            ctx.moveTo(root.x, root.y);
            ctx.lineTo(targetE.x, targetE.y);
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else if (!App.state.isCoop) {
        App.state._hasActiveBinds = false;
      }
    }

    // 10) 모든 플레이어별 분신/드론/위습/오비탈 & 플레이어 코어
    // 10-a) 협동 근접 팀워크 오라 (CO-OP LINK · 240px 이내 생존 동료 간 에너지 링크)
    if (App.state.isCoop && renderPlayers.length > 1) {
      const linkR = CONFIG.COOP_LINK_RADIUS || 240;
      const linkR2 = linkR * linkR;
      ctx.save();
      for (let i = 0; i < renderPlayers.length; i++) {
        const a = renderPlayers[i];
        if (!a || a.downed || a.eliminated || a.disconnected) continue;
        for (let j = i + 1; j < renderPlayers.length; j++) {
          const b = renderPlayers[j];
          if (!b || b.downed || b.eliminated || b.disconnected) continue;
          const d2 = distSq(a.x, a.y, b.x, b.y);
          if (d2 <= linkR2) {
            const strength = 1 - Math.sqrt(d2) / linkR;
            ctx.strokeStyle = App.state.fever.active > 0
              ? `rgba(255, 209, 102, ${0.28 + strength * 0.32})`
              : `rgba(0, 240, 255, ${0.24 + strength * 0.28})`;
            ctx.lineWidth = 2.0;
            ctx.setLineDash([7, 6]);
            ctx.lineDashOffset = -App.state.elapsed * 32;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    for (const pl of renderPlayers) {
      if (pl.eliminated || pl.disconnected) continue;
      const aMul = allyAlpha(pl.id);
      if (!pl.downed) {
        ctx.save();
        ctx.globalAlpha = aMul;

        const isMirrorEvo = !!(pl.evolutions && pl.evolutions.evo_mirror);
        for (const cl of (pl.clones || [])) {
          if (isMirrorEvo || cl.isEvo) {
            ctx.strokeStyle = 'rgba(103, 232, 249, 0.75)';
            ctx.lineWidth = 1.8;
            drawPolygon(cl.x, cl.y, pl.r * 1.25, 4, -App.state.elapsed * 2.5);
            ctx.stroke();
          }
          ctx.fillStyle = (isMirrorEvo || cl.isEvo) ? 'rgba(240, 171, 252, 0.52)' : 'rgba(168, 85, 247, 0.45)';
          ctx.strokeStyle = (isMirrorEvo || cl.isEvo) ? '#67e8f9' : '#d8b4fe';
          ctx.lineWidth = (isMirrorEvo || cl.isEvo) ? 2.1 : 1.6;
          drawPolygon(cl.x, cl.y, pl.r * 0.9, 4, App.state.elapsed * 2);
          ctx.fill();
          ctx.stroke();
        }

        const isSwarm = !!(pl.evolutions && pl.evolutions.evo_swarm);
        for (const d of (pl.drones || [])) {
          const evoD = isSwarm || d.isEvo;
          ctx.fillStyle = '#18102b';
          ctx.strokeStyle = evoD ? '#ffd166' : '#c084fc';
          ctx.lineWidth = 2;
          drawPolygon(d.x, d.y, 7, 4, (d.angle || 0) * 2.5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(d.x, d.y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }

        const isBliz = !!(pl.evolutions && pl.evolutions.evo_blizzard);
        for (const w of (pl.wisps || [])) {
          const evoW = isBliz || w.isEvo;
          ctx.fillStyle = evoW ? 'rgba(165, 243, 252, 0.30)' : 'rgba(103, 232, 249, 0.22)';
          ctx.strokeStyle = evoW ? '#ffffff' : '#67e8f9';
          ctx.lineWidth = 2;
          drawPolygon(w.x, w.y, evoW ? 9.5 : 7, 6, App.state.elapsed * 3.2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(w.x, w.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }

        // 🛰️ 오버 센티널 / 하이퍼 세라핌 렌더링
        const isSeraph = !!(pl.evolutions && pl.evolutions.evo_hyper_sentinel);
        for (const sn of (pl.sentinels || [])) {
          const evoS = isSeraph || sn.isEvo;
          ctx.fillStyle = evoS ? 'rgba(255, 209, 102, 0.32)' : 'rgba(250, 204, 21, 0.24)';
          ctx.strokeStyle = evoS ? '#fff5cc' : '#facc15';
          ctx.lineWidth = evoS ? 2.4 : 1.9;
          drawPolygon(sn.x, sn.y, evoS ? 10 : 7.8, 3, (sn.angle || 0) * 2.2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = evoS ? '#fde047' : '#ffffff';
          ctx.beginPath();
          ctx.arc(sn.x, sn.y, evoS ? 3.4 : 2.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // 🦇 블러드 서번트 / 🧛 뱀파이어 로드 편대 / 👹 블러드 베히모스 렌더링
        const isVampLord = !!(pl.evolutions && pl.evolutions.evo_vampire_swarm);
        const isBehemothPl = !!(pl.evolutions && pl.evolutions.evo_blood_behemoth);
        for (const bt of (pl.bats || [])) {
          if (bt.isBehemoth || isBehemothPl) {
            ctx.save();
            ctx.translate(bt.x, bt.y);
            ctx.rotate(Math.sin(App.state.elapsed * 5) * 0.14);
            ctx.fillStyle = 'rgba(225, 29, 72, 0.35)';
            ctx.beginPath();
            ctx.arc(0, 0, 26, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#be123c';
            ctx.strokeStyle = '#fda4af';
            ctx.lineWidth = 2.6;
            drawPolygon(0, 0, 18, 6, 0);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#ffe4e6';
            drawPolygon(0, 0, 7.5, 3, -Math.PI / 2);
            ctx.fill();
            ctx.restore();
            continue;
          }
          const evoB = isVampLord || bt.isEvo;
          const flap = Math.sin(App.state.elapsed * 18 + (bt.angle || 0)) * (evoB ? 5.5 : 4.2);
          ctx.save();
          ctx.translate(bt.x, bt.y);
          ctx.fillStyle = evoB ? '#ff2a85' : '#f43f5e';
          ctx.strokeStyle = evoB ? '#ffe4e6' : '#fda4af';
          ctx.lineWidth = evoB ? 1.8 : 1.4;
          ctx.beginPath();
          ctx.moveTo(0, -3);
          ctx.lineTo(evoB ? 10 : 7.5, -2 + flap);
          ctx.lineTo(3, 3);
          ctx.lineTo(0, 4.5);
          ctx.lineTo(-3, 3);
          ctx.lineTo(evoB ? -10 : -7.5, -2 + flap);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        const pOrbs = pl.orbitals || [];
        if (pOrbs.length > 0 && pl.upgrades && (pl.upgrades.orbital || 0) > 0) {
          const orbLv = pl.upgrades.orbital || 0;
          const isEvo = !!(pl.evolutions && pl.evolutions.evo_sawstorm);
          const orbArea = (pl.stats && pl.stats.areaMult) || 1;
          const orbMeleeArea = (pl.stats && pl.stats.meleeAreaMult) || 1;
          const orbScale = Math.min(1.35, 1 + Math.max(0, orbArea - 1) * 0.5 + Math.max(0, orbMeleeArea - 1));
          const dist1 = (isEvo ? 64 : (58 + orbLv * 4)) * orbScale;
          ctx.strokeStyle = isEvo ? 'rgba(255, 209, 102, 0.16)' : 'rgba(0, 240, 255, 0.14)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(pl.x, pl.y, dist1, 0, Math.PI * 2);
          ctx.stroke();
          if (isEvo) {
            ctx.beginPath();
            ctx.arc(pl.x, pl.y, 102 * orbScale, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        for (const orb of pOrbs) {
          ctx.fillStyle = orb.isEvo ? '#ffd166' : '#00f0ff';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          drawPolygon(orb.x, orb.y, orb.r || 8.5, orb.isEvo ? 6 : 4, (orb.angle || 0) * 5);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      if (pl.flamerStream && pl.flamerStream.active && !pl.downed && !pl.eliminated) {
        const fs = pl.flamerStream;
        const streamAlpha = allyAlpha(pl.id) * (0.86 + 0.08 * Math.sin(App.state.elapsed * 18));
        const streamProg = (App.state.elapsed * 2.8) % 1;
        drawFlameStream(pl.x, pl.y, fs.angle, fs.range, fs.arc, fs.isEvoA, streamAlpha, streamProg);
        if (fs.dual) {
          drawFlameStream(pl.x, pl.y, fs.angle + Math.PI, fs.range, fs.arc, fs.isEvoA, streamAlpha, streamProg);
        }
      }

      drawPlayerCore(pl);
    }

    // 11) 탄환 (속도선 꼬리 + 혈창 / 빙창 / 프리즘 / 미니건 + 발광 코어 · 동료 40% 반투명 · 뷰포트 컬링)
    for (const b of App.state.bullets) {
      if (Math.abs(b.x - cam.x) > halfW + 40 || Math.abs(b.y - cam.y) > halfH + 40) continue;
      const col = b.color || '#00f0ff';
      const bAlpha = allyAlpha(b.ownerId);
      ctx.globalAlpha = bAlpha;
      if (b.kind === 'lance' || b.kind === 'icicle') {
        ctx.save();
        const ang = Math.atan2(b.vy, b.vx);
        const isIcicle = b.kind === 'icicle';
        const len = isIcicle ? (b.isGlacierShard ? 14 : (b.isEvo ? 32 : 24)) : (b.isEvo ? 36 : 26);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(len * 0.65, 0);
        ctx.lineTo(-len * 0.55, -b.r * 0.72);
        ctx.lineTo(-len * 0.35, 0);
        ctx.lineTo(-len * 0.55, b.r * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = isIcicle ? '#ffffff' : '#ffe4e6';
        ctx.fillRect(-len * 0.25, -1.6, len * 0.7, 3.2);
        ctx.restore();
      } else if (b.kind === 'katana_wave' || b.kind === 'blood_wave') {
        ctx.save();
        const ang = Math.atan2(b.vy, b.vx);
        const rad = Math.max(12, b.r || 16);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.strokeStyle = col;
        ctx.lineWidth = b.isEvo ? 7 : 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-rad * 0.35, 0, rad, -1.05, 1.05);
        ctx.stroke();
        ctx.strokeStyle = b.kind === 'blood_wave' ? '#ffe4e6' : '#ffffff';
        ctx.lineWidth = b.isEvo ? 2.8 : 2.0;
        ctx.stroke();
        ctx.restore();
      } else if (b.kind === 'photon_arrow') {
        ctx.save();
        const ang = Math.atan2(b.vy, b.vx);
        const len = b.isEvo ? 24 : 18;
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.strokeStyle = col;
        ctx.lineWidth = b.isEvo ? 4.2 : 3.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-len * 0.65, 0);
        ctx.lineTo(len * 0.55, 0);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(len * 0.72, 0);
        ctx.lineTo(len * 0.15, -3.5);
        ctx.lineTo(len * 0.15, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (b.kind === 'boomerang' || b.kind === 'soul_scythe') {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(App.state.elapsed * (b.isEvo ? 18 : 13));
        ctx.strokeStyle = col;
        ctx.lineWidth = b.isEvo ? 4.2 : 3.2;
        ctx.lineCap = 'round';
        if (b.isEvo) {
          ctx.beginPath();
          ctx.arc(0, 0, b.r * 0.85, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          drawPolygon(0, 0, b.r * 0.52, 4, 0);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, b.r * 0.9, -1.1, 1.1);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, b.r * 0.9, -0.75, 0.75);
          ctx.stroke();
        }
        ctx.restore();
      } else if (b.kind === 'rail') {
        ctx.save();
        const ang = Math.atan2(b.vy, b.vx);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.strokeStyle = col;
        ctx.lineWidth = 5.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-28, 0);
        ctx.lineTo(14, 0);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-20, 0);
        ctx.lineTo(14, 0);
        ctx.stroke();
        ctx.restore();
      } else if (b.kind === 'ricochet') {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(App.state.elapsed * (b.isEvo ? 22 : 16));
        ctx.fillStyle = b.isEvo ? 'rgba(103, 232, 249, 0.28)' : 'rgba(0, 240, 255, 0.22)';
        ctx.strokeStyle = b.isEvo ? '#67e8f9' : '#00f0ff';
        ctx.lineWidth = b.isEvo ? 3.2 : 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, b.r * 1.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        drawPolygon(0, 0, b.r * 0.72, b.isEvo ? 4 : 3, 0);
        ctx.stroke();
        ctx.restore();
      } else if (b.kind === 'revolver') {
        ctx.save();
        const ang = Math.atan2(b.vy, b.vx);
        const isFin = !!b.isFinisher;
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.strokeStyle = isFin ? '#fde047' : col;
        ctx.lineWidth = isFin ? 5.2 : 3.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(isFin ? -26 : -18, 0);
        ctx.lineTo(isFin ? 12 : 9, 0);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = isFin ? 2.2 : 1.4;
        ctx.beginPath();
        ctx.moveTo(isFin ? -16 : -10, 0);
        ctx.lineTo(isFin ? 12 : 9, 0);
        ctx.stroke();
        if (isFin) {
          ctx.fillStyle = '#fef08a';
          drawPolygon(10, 0, 5.2, 4, 0);
          ctx.fill();
        }
        ctx.restore();
      } else if (b.kind === 'solar_javelin') {
        ctx.save();
        const ang = Math.atan2(b.vy, b.vx);
        const len = Math.max(38, b.r * 3.2);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, b.r * 1.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = Math.max(5, b.r * 0.65);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-len * 0.7, 0);
        ctx.lineTo(len * 0.6, 0);
        ctx.stroke();
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.moveTo(len * 0.85, 0);
        ctx.lineTo(len * 0.15, -b.r * 0.65);
        ctx.lineTo(len * 0.15, b.r * 0.65);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (b.kind === 'reflected') {
        ctx.fillStyle = '#fef08a';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.2;
        drawPolygon(b.x, b.y, b.r * 1.25, 4, App.state.elapsed * 12);
        ctx.fill();
        ctx.stroke();
      } else if (b.kind === 'ignis' || b.kind === 'solar_flare') {
        const isSolar = b.kind === 'solar_flare';
        ctx.strokeStyle = isSolar ? '#fb923c' : '#f97316';
        ctx.globalAlpha = bAlpha * 0.68;
        ctx.lineWidth = Math.max(3, b.r * (isSolar ? 1.65 : 1.35));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - b.vx * (isSolar ? 0.050 : 0.036), b.y - b.vy * (isSolar ? 0.050 : 0.036));
        ctx.stroke();
        ctx.globalAlpha = bAlpha;

        if (isSolar) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r * 1.38, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = isSolar ? '#fde047' : '#fb923c';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 0.55, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const tailScale = b.kind === 'homing' || b.kind === 'cluster' ? 0.042 : (b.kind === 'minigun' ? 0.036 : 0.026);
        ctx.strokeStyle = col;
        ctx.globalAlpha = bAlpha * 0.55;
        ctx.lineWidth = Math.max(2, b.r * 1.3);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - b.vx * tailScale, b.y - b.vy * tailScale);
        ctx.stroke();
        ctx.globalAlpha = bAlpha;

        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    for (const eb of App.state.eBullets) {
      if (Math.abs(eb.x - cam.x) > halfW + 30 || Math.abs(eb.y - cam.y) > halfH + 30) continue;
      const col = eb.color || '#ff2a85';
      // 고대비 위험 탄환: 옅은 붉은 헤일로 + 짙은 검붉은 외곽 링 + 밝은 코어 + 흰 중심점
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.r * 1.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.fillStyle = col;
      ctx.strokeStyle = '#1a0410';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.r + 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, Math.max(1.8, eb.r * 0.42), 0, Math.PI * 2);
      ctx.fill();
    }

    // 12) 시각 이펙트 (동료 무기 이펙트 40% 반투명 · 뷰포트 컬링)
    for (const ef of App.state.effects) {
      if (ef.x !== undefined && ef.x1 === undefined && !ef.points) {
        const pad = Math.max(ef.maxR || ef.r || 60, 80);
        const padY = ef.type === 'ion_beam' ? 400 : (ef.type === 'meteor_drop' ? 300 : (ef.type === 'thunder' ? 280 : pad));
        if (Math.abs(ef.x - cam.x) > halfW + pad || Math.abs(ef.y - cam.y) > halfH + padY) continue;
      } else if (ef.x1 !== undefined) {
        if (Math.max(ef.x1, ef.x2) < cam.x - halfW - 60 || Math.min(ef.x1, ef.x2) > cam.x + halfW + 60 ||
            Math.max(ef.y1, ef.y2) < cam.y - halfH - 60 || Math.min(ef.y1, ef.y2) > cam.y + halfH + 60) continue;
      }
      const progress = 1 - ef.life / ef.maxLife;
      const alpha = clamp(ef.life / ef.maxLife, 0, 1) * allyAlpha(ef.ownerId);

      if (ef.type === 'lightning' && ef.points) {
        ctx.save();
        ctx.strokeStyle = ef.color || '#38bdf8';
        ctx.globalAlpha = alpha;
        ctx.lineWidth = (ef.width || 2.5) * 1.8;
        ctx.beginPath();
        ef.points.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x + (Math.random() - 0.5) * 10, pt.y + (Math.random() - 0.5) * 10);
        });
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = (ef.width || 2.5) * 0.6;
        ctx.stroke();
        ctx.restore();
      } else if (ef.type === 'thunder') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(ef.x, ef.y - 260);
        ctx.lineTo(ef.x - 10, ef.y - 120);
        ctx.lineTo(ef.x + 8, ef.y - 50);
        ctx.lineTo(ef.x, ef.y);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = 'rgba(254, 240, 138, 0.30)';
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (ef.type === 'whip_lash') {
        ctx.save();
        ctx.globalAlpha = alpha;
        const mx = (ef.x1 + ef.x2) * 0.5;
        const my = (ef.y1 + ef.y2) * 0.5;
        const dx = ef.x2 - ef.x1;
        const dy = ef.y2 - ef.y1;
        const dlen = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / dlen;
        const ny = dx / dlen;
        const bend = Math.sin(progress * Math.PI) * (ef.isEvo ? 22 : 15);
        ctx.strokeStyle = ef.color || '#00f0ff';
        ctx.lineWidth = (ef.isEvo ? 12 : 8) * (1 - progress * 0.35);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ef.x1, ef.y1);
        ctx.quadraticCurveTo(mx + nx * bend, my + ny * bend, ef.x2, ef.y2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = ef.isEvo ? 4.2 : 2.6;
        ctx.stroke();
        ctx.restore();
      } else if (ef.type === 'ion_beam') {
        ctx.save();
        ctx.globalAlpha = alpha;
        const bw = (ef.isEvo ? 46 : 30) * (1 - progress * 0.45);
        ctx.fillStyle = ef.color === '#fde047' ? 'rgba(253, 224, 71, 0.32)' : 'rgba(56, 189, 248, 0.32)';
        ctx.fillRect(ef.x - bw * 0.5, ef.y - 380, bw, 380);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ef.x - bw * 0.18, ef.y - 380, bw * 0.36, 380);
        ctx.strokeStyle = ef.color || '#38bdf8';
        ctx.lineWidth = ef.isEvo ? 4 : 2.8;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.r * (0.45 + progress * 0.6), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (ef.type === 'slash') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ef.color || '#00f0ff';
        ctx.lineWidth = ef.isEvo ? 11 : 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.r * (0.82 + progress * 0.22), ef.angle - ef.arc, ef.angle + ef.arc);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = ef.isEvo ? 4 : 2.5;
        ctx.stroke();
        ctx.restore();
      } else if (ef.type === 'flame_cone') {
        const R = Math.max(24, ef.r || 120);
        if (Math.abs(ef.x - cam.x) > halfW + R + 40 || Math.abs(ef.y - cam.y) > halfH + R + 40) continue;
        drawFlameStream(ef.x, ef.y, ef.angle || 0, R, ef.arc || 0.42, !!ef.isEvo, clamp(alpha * 1.15, 0, 1), progress);
      } else if (ef.type === 'frost_cone') {
        const waveR = ef.r * (0.25 + progress * 0.75);
        ctx.save();
        ctx.globalAlpha = alpha * 0.34;
        ctx.fillStyle = ef.color || '#67e8f9';
        ctx.beginPath();
        ctx.moveTo(ef.x, ef.y);
        ctx.arc(ef.x, ef.y, waveR, ef.angle - ef.arc, ef.angle + ef.arc);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = alpha * 0.90;
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, waveR, ef.angle - ef.arc, ef.angle + ef.arc);
        ctx.stroke();
        ctx.restore();
      } else if (ef.type === 'quake_line') {
        const dx = ef.x2 - ef.x1;
        const dy = ef.y2 - ef.y1;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const curFrac = Math.min(1, 0.35 + progress * 1.15);
        const ex = ef.x1 + dx * curFrac;
        const ey = ef.y1 + dy * curFrac;
        ctx.save();
        ctx.globalAlpha = alpha * 0.28;
        ctx.strokeStyle = ef.color || '#38bdf8';
        ctx.lineWidth = Math.max(18, (ef.r || 26) * 2);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ef.x1, ef.y1);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ef.isEvo ? '#fde047' : '#7dd3fc';
        ctx.lineWidth = ef.isEvo ? 7.5 : 5.0;
        ctx.beginPath();
        ctx.moveTo(ef.x1, ef.y1);
        const segs = 7;
        for (let s = 1; s < segs; s++) {
          const f = (s / segs) * curFrac;
          const jag = (s % 2 === 0 ? 1 : -1) * (ef.isEvo ? 11 : 7);
          ctx.lineTo(ef.x1 + dx * f + nx * jag, ef.y1 + dy * f + ny * jag);
        }
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = ef.isEvo ? 2.8 : 1.8;
        ctx.stroke();
        ctx.restore();
      } else if (ef.type === 'meteor_drop') {
        const dropFrac = clamp(progress, 0, 1);
        const startX = ef.x + 155;
        const startY = ef.y - 285;
        const curX = startX + (ef.x - startX) * dropFrac;
        const curY = startY + (ef.y - startY) * dropFrac;
        ctx.save();
        // 착탄 예정 지점 화염 링
        ctx.globalAlpha = (0.35 + dropFrac * 0.55) * allyAlpha(ef.ownerId);
        ctx.strokeStyle = ef.isEvo ? '#fde047' : '#fb923c';
        ctx.lineWidth = ef.isEvo ? 2.6 : 1.8;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.r * (0.45 + dropFrac * 0.55), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        // 사선 유성 꼬리 + 본체
        ctx.globalAlpha = allyAlpha(ef.ownerId);
        ctx.strokeStyle = ef.isEvo ? '#fde047' : '#fb923c';
        ctx.lineWidth = ef.isEvo ? 13 : 8.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(curX, curY);
        ctx.lineTo(curX + 46, curY - 84);
        ctx.stroke();
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.arc(curX, curY, ef.isEvo ? 11 : 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (ef.type === 'blood_spike') {
        const spikeProg = clamp(progress * 2.2, 0, 1);
        const rad = ef.r || 60;
        ctx.save();
        ctx.globalAlpha = alpha * 0.88;
        ctx.fillStyle = ef.isEvo ? 'rgba(244, 63, 94, 0.24)' : 'rgba(225, 29, 72, 0.20)';
        ctx.strokeStyle = ef.color || '#f43f5e';
        ctx.lineWidth = ef.isEvo ? 3.2 : 2.2;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, rad * (0.4 + 0.6 * spikeProg), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 중앙 및 좌우 3개의 핏빛 결정 가시 솟구침
        const spikeCount = ef.isEvo ? 5 : 3;
        for (let si = 0; si < spikeCount; si++) {
          const offsetFrac = spikeCount === 3 ? (si - 1) * 0.36 : ((si - 2) * 0.26);
          const sx = ef.x + rad * offsetFrac;
          const sy = ef.y + Math.abs(offsetFrac) * rad * 0.22;
          const sh = rad * (0.72 - Math.abs(offsetFrac) * 0.35) * spikeProg;
          const sw = Math.max(5, rad * 0.14);
          ctx.fillStyle = si === Math.floor(spikeCount / 2) ? '#ffe4e6' : (ef.color || '#f43f5e');
          ctx.strokeStyle = '#9f1239';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(sx - sw, sy + 4);
          ctx.lineTo(sx + offsetFrac * 14, sy - sh);
          ctx.lineTo(sx + sw, sy + 4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      } else if (ef.type === 'frost_beam') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ef.color || '#67e8f9';
        ctx.lineWidth = ef.isEvo ? 7 : 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ef.x1, ef.y1);
        ctx.lineTo(ef.x2, ef.y2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = ef.isEvo ? 2.4 : 1.5;
        ctx.stroke();
        ctx.restore();
      } else {
        const curR = ef.r + (ef.maxR - ef.r) * progress;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ef.color || '#00f0ff';
        ctx.lineWidth = (ef.type === 'shockwave' || ef.type === 'slam') ? 5.5 : 3;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, curR, 0, Math.PI * 2);
        ctx.stroke();
        if (ef.type === 'explosion' || ef.type === 'frost' || ef.type === 'slam') {
          ctx.fillStyle = ef.color;
          ctx.globalAlpha = alpha * 0.22;
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 13) 파티클 (원형 스파크 + 회전 기하학 파편) & 데미지 텍스트 (뷰포트 컬링)
    for (const pt of App.state.particles) {
      if (Math.abs(pt.x - cam.x) > halfW + 24 || Math.abs(pt.y - cam.y) > halfH + 24) continue;
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      if (pt.shape === 'shard') {
        drawPolygon(pt.x, pt.y, pt.r, 3, pt.rot || 0);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.strokeStyle = 'rgba(2, 6, 18, 0.92)';
    for (const ft of App.state.floatTexts) {
      // 협동 모드: 동료의 일반 데미지 숫자는 숨겨 내 탄막 회피 시야 확보
      if (App.state.isCoop && ft.isNormalDmg && ft.ownerId !== App.state.localPlayerId) continue;
      if (Math.abs(ft.x - cam.x) > halfW + 60 || Math.abs(ft.y - cam.y) > halfH + 40) continue;
      const ratio = clamp(ft.life / ft.maxLife, 0, 1);
      const pop = ft.isCrit ? (1 + Math.sin(ratio * Math.PI) * 0.35) : 1;
      ctx.globalAlpha = clamp(ratio * 1.35, 0, 1);
      ctx.font = getFloatFont(Math.round(ft.size * pop));
      ctx.lineWidth = ft.isCrit ? 3.2 : 2.4;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = getBrightFloatColor(ft.color, ft.isCrit);
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // 14) 화면 밖 주요 목표 방향 화살표 (Zero-allocation)
    for (let ci = 0; ci < App.state.chests.length; ci++) {
      const ch = App.state.chests[ci];
      if (Math.abs(ch.x - cam.x) > halfW - 55 || Math.abs(ch.y - cam.y) > halfH - 55) {
        const a = Math.atan2(ch.y - p.y, ch.x - p.x);
        ctx.fillStyle = '#ffd166';
        drawPolygon(p.x + Math.cos(a) * 105, p.y + Math.sin(a) * 105, 8.5, 3, a);
        ctx.fill();
      }
    }
    for (let fi = 0; fi < App.state.fieldObjects.length; fi++) {
      const fo = App.state.fieldObjects[fi];
      if (Math.abs(fo.x - cam.x) > halfW - 55 || Math.abs(fo.y - cam.y) > halfH - 55) {
        const a = Math.atan2(fo.y - p.y, fo.x - p.x);
        ctx.fillStyle = fo.type === 'red_altar' ? '#ff3b5c' : '#00f0ff';
        drawPolygon(p.x + Math.cos(a) * 105, p.y + Math.sin(a) * 105, 8.5, 3, a);
        ctx.fill();
      }
    }

    // 14-a) 보스 출현 직후 2.2초 플레이어 주변 방향 가이드 화살촉
    if ((App.state.bossIntroArrowTimer || 0) > 0 && p && !p.downed && !p.eliminated) {
      const introBoss = (App.state._activeBoss && !App.state._activeBoss.dead) ? App.state._activeBoss : App.state.enemies.find(e => e.isBoss && !e.dead);
      if (introBoss) {
        const ba = Math.atan2(introBoss.y - p.y, introBoss.x - p.x);
        const pulse = 0.65 + 0.35 * Math.sin(App.state.elapsed * 16);
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.fillStyle = introBoss.isFinal ? '#ffd166' : '#ff2a85';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        drawPolygon(p.x + Math.cos(ba) * 88, p.y + Math.sin(ba) * 88, 12.5, 3, ba);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 14-b-0) 테스트용 터치/클릭 이동 목표 지점 네온 타겟 & 경로 표시 (월드 좌표계)
    if (saveData.tapMoveEnabled && tapMove.active && App.state.mode === 'playing' && p && !p.downed && !p.eliminated) {
      const tx = tapMove.x;
      const ty = tapMove.y;
      const pulse = (App.state.elapsed * 2.2) % 1;
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.34)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = `rgba(0, 240, 255, ${(1 - pulse) * 0.78})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tx, ty, 8 + pulse * 18, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(0, 240, 255, 0.9)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(tx, ty, 7, 0, Math.PI * 2);
      ctx.moveTo(tx - 11, ty); ctx.lineTo(tx - 4, ty);
      ctx.moveTo(tx + 4, ty); ctx.lineTo(tx + 11, ty);
      ctx.moveTo(tx, ty - 11); ctx.lineTo(tx, ty - 4);
      ctx.moveTo(tx, ty + 4); ctx.lineTo(tx, ty + 11);
      ctx.stroke();

      ctx.fillStyle = '#a5f3fc';
      ctx.beginPath();
      ctx.arc(tx, ty, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();

    // 14-b) 협동 모드 화면 밖 동료 가장자리 화살표 (P1/P2/P3 색상 · 체력바 · 다운 & SOS 강조)
    if (App.state.isCoop) {
      const marginX = Math.max(42, w * 0.06);
      const marginY = Math.max(66, h * 0.10);
      const maxDx = w / 2 - marginX;
      const maxDy = h / 2 - marginY;
      for (const ally of renderPlayers) {
        if (ally.id === App.state.localPlayerId || ally.disconnected || ally.eliminated) continue;
        const sx = (ally.x - cam.x) * cam.zoom + w / 2;
        const sy = (ally.y - cam.y) * cam.zoom + h / 2;
        if (sx >= 24 && sx <= w - 24 && sy >= 24 && sy <= h - 24) continue;

        const vx = sx - w / 2;
        const vy = sy - h / 2;
        const ang = Math.atan2(vy, vx);
        const scaleEdge = Math.min(
          Math.abs(vx) > 0.001 ? maxDx / Math.abs(vx) : Infinity,
          Math.abs(vy) > 0.001 ? maxDy / Math.abs(vy) : Infinity
        );
        const ex = w / 2 + vx * scaleEdge;
        const ey = h / 2 + vy * scaleEdge;
        const isSos = ally.downed && (ally.sosPingTimer || 0) > 0;
        const col = ally.downed ? (isSos ? '#ffd166' : '#ff3b5c') : (ally.slotColor || CONFIG.COOP_PLAYER_COLORS[ally.id] || '#4ade80');
        const blinkDown = ally.downed && Math.floor(App.state.elapsed * (isSos ? 10 : 6)) % 2 === 0;
        const badgeR = isSos ? 21 : (ally.downed ? 18 : 14);

        ctx.save();
        if (isSos) {
          const wave = (App.state.elapsed * 2.2) % 1;
          ctx.strokeStyle = `rgba(255, 59, 92, ${(1 - wave) * 0.9})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(ex, ey, badgeR + wave * 24, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.globalAlpha = blinkDown ? 0.68 : 0.98;
        ctx.fillStyle = isSos ? '#ff3b5c' : col;
        drawPolygon(ex + Math.cos(ang) * (badgeR + 6), ey + Math.sin(ang) * (badgeR + 6), isSos ? 9.5 : 7.5, 3, ang);
        ctx.fill();

        ctx.fillStyle = ally.downed ? 'rgba(58, 10, 22, 0.94)' : 'rgba(5, 8, 20, 0.85)';
        ctx.strokeStyle = col;
        ctx.lineWidth = isSos ? 2.6 : (ally.downed ? 2.2 : 1.6);
        ctx.beginPath();
        ctx.arc(ex, ey, badgeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = isSos ? '900 10.5px sans-serif' : 'bold 10px sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(ally.downed ? `🆘${Math.ceil(ally.downTimer || 0)}` : ally.tag, ex, ey - 2);

        if (isSos) {
          const distM = Math.round(Math.hypot(ally.x - p.x, ally.y - p.y) / 10);
          ctx.font = '900 10px sans-serif';
          ctx.fillStyle = '#ffd166';
          ctx.fillText(`살려줘! ${ally.tag} ${distM}m`, ex, ey + badgeR + 11);
        } else {
          const hpPct = clamp(ally.hp / Math.max(1, ally.maxHp), 0, 1);
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.fillRect(ex - 10, ey + 6, 20, 3);
          ctx.fillStyle = ally.downed ? '#ff3b5c' : col;
          ctx.fillRect(ex - 10, ey + 6, 20 * hpPct, 3);
        }
        ctx.restore();
      }
    }

    // 14-c) 화면 밖 보스 방향 표시기 (☠ 대형 경고 화살표 + 거리 표시)
    const activeBosses = App.state.enemies.filter(e => e.isBoss && !e.dead);
    if (activeBosses.length > 0 && p) {
      const marginX = Math.max(46, w * 0.06);
      const topSafe = Math.max(152, h * 0.17);
      const botSafe = Math.max(92, h * 0.12);
      const cxScreen = w / 2;
      const cyScreen = (topSafe + (h - botSafe)) / 2;
      const maxDx = w / 2 - marginX;
      const maxDy = Math.max(40, (h - botSafe - topSafe) / 2);

      for (const boss of activeBosses) {
        const sx = (boss.x - cam.x) * cam.zoom + w / 2;
        const sy = (boss.y - cam.y) * cam.zoom + h / 2;
        if (sx >= 26 && sx <= w - 26 && sy >= 26 && sy <= h - 26) continue;

        const vx = sx - cxScreen;
        const vy = sy - cyScreen;
        const ang = Math.atan2(vy, vx);
        const scaleEdge = Math.min(
          Math.abs(vx) > 0.001 ? maxDx / Math.abs(vx) : Infinity,
          Math.abs(vy) > 0.001 ? maxDy / Math.abs(vy) : Infinity
        );
        const ex = cxScreen + vx * scaleEdge;
        const ey = cyScreen + vy * scaleEdge;
        const col = (boss.isFinal || boss.phase2) ? '#ffd166' : '#ff2a85';
        const pulse = 0.72 + 0.28 * Math.sin(App.state.elapsed * 9);
        const distM = Math.max(1, Math.round(Math.hypot(boss.x - p.x, boss.y - p.y) / 10));

        ctx.save();
        // 맥동 링
        const wave = (App.state.elapsed * 1.6) % 1;
        ctx.strokeStyle = boss.isFinal ? `rgba(255, 209, 102, ${(1 - wave) * 0.85})` : `rgba(255, 42, 133, ${(1 - wave) * 0.85})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(ex, ey, 19 + wave * 16, 0, Math.PI * 2);
        ctx.stroke();

        // 방향 화살촉
        ctx.globalAlpha = pulse;
        ctx.fillStyle = col;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        drawPolygon(ex + Math.cos(ang) * 25, ey + Math.sin(ang) * 25, 10, 3, ang);
        ctx.fill();
        ctx.stroke();

        // 보스 배지 원
        ctx.globalAlpha = 0.96;
        ctx.fillStyle = 'rgba(28, 6, 22, 0.92)';
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(ex, ey, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 13px sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(boss.isFinal ? '👑' : '☠️', ex, ey - 3);

        ctx.font = '900 9px sans-serif';
        ctx.fillStyle = col;
        ctx.fillText(`${distM}m`, ex, ey + 9);
        ctx.restore();
      }
    }

    // 시간 정지 & 화면 플래시
    if (App.state.timeStopTimer > 0) {
      ctx.fillStyle = 'rgba(103, 232, 249, 0.14)';
      ctx.fillRect(0, 0, w, h);
    }
    if (App.state.screenFlash && App.state.screenFlash.alpha > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(App.state.screenFlash.alpha, 0, 0.75);
      ctx.fillStyle = App.state.screenFlash.color;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // 모바일 가상 조이스틱
    if (drag.active && !saveData.tapMoveEnabled && App.state.mode === 'playing') {
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.30)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(drag.startX, drag.startY, 42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(0, 240, 255, 0.50)';
      ctx.beginPath();
      ctx.arc(drag.startX + drag.dx * 34, drag.startY + drag.dy * 34, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 미니맵 15fps 쓰로틀링 (플레이 중에만 4프레임당 1회 갱신 · 일시정지/모달 중 60fps 낭비 차단)
    if (App.state.mode === 'playing') {
      App.state._miniTick = ((App.state._miniTick || 0) + 1) & 3;
      if (App.state._miniTick === 1) renderMinimap();
    }
  }

  function renderMinimap() {
    const mw = miniCanvas.width;
    const mh = miniCanvas.height;
    const scale = mw / CONFIG.WORLD_SIZE;

    miniCtx.fillStyle = 'rgba(4, 8, 20, 0.88)';
    miniCtx.fillRect(0, 0, mw, mh);

    for (const e of App.state.enemies) {
      if (e.dead || e.isDecoy) continue;
      miniCtx.fillStyle = e.isBoss ? '#ff2a85' : (e.isElite ? '#ffd166' : 'rgba(255, 80, 120, 0.7)');
      const sz = e.isBoss ? 4.8 : (e.isElite ? 2.8 : 1.5);
      miniCtx.fillRect(e.x * scale - sz / 2, e.y * scale - sz / 2, sz, sz);
      if (e.isBoss) {
        const bWave = (App.state.elapsed * 2.2) % 1;
        miniCtx.strokeStyle = `rgba(255, 42, 133, ${1 - bWave})`;
        miniCtx.lineWidth = 1.4;
        miniCtx.beginPath();
        miniCtx.arc(e.x * scale, e.y * scale, 4 + bWave * 7, 0, Math.PI * 2);
        miniCtx.stroke();
      }
    }

    for (const fo of App.state.fieldObjects) {
      miniCtx.fillStyle = fo.type === 'red_altar' ? '#ff3b5c' : '#00f0ff';
      miniCtx.fillRect(fo.x * scale - 2.6, fo.y * scale - 2.6, 5.2, 5.2);
    }

    for (const ch of App.state.chests) {
      miniCtx.fillStyle = '#ffd166';
      miniCtx.fillRect(ch.x * scale - 2.8, ch.y * scale - 2.8, 5.6, 5.6);
    }

    const activeMini = Combat.getActivePlayers(App.state);
    for (const pl of activeMini) {
      if (pl.eliminated || pl.disconnected) continue;
      const isMe = pl.id === App.state.localPlayerId;
      miniCtx.fillStyle = pl.downed
        ? (Math.floor(App.state.elapsed * 6) % 2 === 0 ? '#ff3b5c' : '#ffffff')
        : (App.state.isCoop ? (pl.slotColor || CONFIG.COOP_PLAYER_COLORS[pl.id] || '#00f0ff') : (pl.color || '#00f0ff'));
      miniCtx.beginPath();
      miniCtx.arc(pl.x * scale, pl.y * scale, isMe ? 3.0 : 2.5, 0, Math.PI * 2);
      miniCtx.fill();
      if (isMe && App.state.isCoop) {
        miniCtx.strokeStyle = '#ffffff';
        miniCtx.lineWidth = 1;
        miniCtx.stroke();
      }
      if (pl.downed && (pl.sosPingTimer || 0) > 0) {
        const sWave = (App.state.elapsed * 2.6) % 1;
        miniCtx.strokeStyle = `rgba(255, 209, 102, ${1 - sWave})`;
        miniCtx.lineWidth = 1.6;
        miniCtx.beginPath();
        miniCtx.arc(pl.x * scale, pl.y * scale, 3 + sWave * 11, 0, Math.PI * 2);
        miniCtx.stroke();
      }
    }

    const cam = App.state.camera;
    const vw = (cam.w / cam.zoom) * scale;
    const vh = (cam.h / cam.zoom) * scale;
    miniCtx.strokeStyle = 'rgba(0, 240, 255, 0.42)';
    miniCtx.lineWidth = 1;
    miniCtx.strokeRect(cam.x * scale - vw / 2, cam.y * scale - vh / 2, vw, vh);
  }


  Object.assign(App, {
    drawPolygon,
    renderAmbientParticles,
    drawPlayerCore,
    drawEnemyEntity,
    render,
    renderMinimap
  });
})();