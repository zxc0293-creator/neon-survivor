/* =========================================================
   NEON CORE SURVIVOR v5.3 - Synthwave Audio Engine (audio.js)
   5개 바이옴 전용 BGM / 피버 가속 / 보석 연속 음정 상승 /
   다층 네온 효과음 / 컴프레서 & 모바일 백그라운드 자동 정지
   ========================================================= */

window.SoundEngine = (() => {
  let ctx = null;
  let masterGain = null;
  let bgmGain = null;
  let sfxGain = null;
  let noiseBuffer = null;

  let bgmEnabled = true;
  let sfxEnabled = true;
  let bgmActive = false;
  let bgmMode = 'normal';     // 'normal' | 'boss'
  let currentBiome = 'neon_grid';
  let feverActive = false;

  let stepIdx = 0;
  let bgmTimer = null;

  // 연사·다중 히트 쓰로틀링 & 보석 음정 콤보
  const lastPlayed = {};
  let xpComboStep = 0;
  let lastXpTime = 0;

  // 보석 연속 획득 시 올라가는 네온 펜타토닉/메이저 음계 (MIDI)
  const XP_SCALE = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 96, 98];

  // =========================================================
  // 5개 바이옴 + 보스전 전용 신스웨이브 트랙 데이터 (16스텝 패턴)
  // =========================================================
  const TRACKS = {
    // 1구역: 네온 그리드 (경쾌한 레트로 신스웨이브, A minor)
    neon_grid: {
      bpm: 126,
      bassWave: 'sawtooth',
      leadWave: 'square',
      bassCutoff: 520,
      leadCutoff: 2400,
      bass: [45, 0, 45, 45, 48, 0, 48, 0, 41, 0, 41, 41, 43, 0, 40, 0],
      lead: [69, 0, 72, 0, 76, 72, 0, 79, 77, 0, 76, 0, 74, 72, 71, 0],
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hat:  [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1]
    },

    // 2구역: 빙결 섹터 (영롱한 크리스탈 아르페지오, D minor)
    cryo_sector: {
      bpm: 114,
      bassWave: 'triangle',
      leadWave: 'sine',
      bassCutoff: 420,
      leadCutoff: 3400,
      bass: [38, 0, 0, 38, 41, 0, 0, 41, 45, 0, 0, 45, 43, 0, 40, 0],
      lead: [74, 77, 81, 86, 81, 77, 74, 0, 76, 79, 84, 88, 84, 79, 76, 0],
      kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hat:  [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1]
    },

    // 3구역: 고압 발전소 (강렬한 일렉트로 인더스트리얼, E Phrygian)
    volt_foundry: {
      bpm: 136,
      bassWave: 'sawtooth',
      leadWave: 'sawtooth',
      bassCutoff: 760,
      leadCutoff: 2800,
      bass: [40, 40, 0, 41, 40, 0, 43, 40, 40, 40, 0, 45, 43, 41, 40, 0],
      lead: [64, 0, 65, 64, 71, 0, 72, 71, 64, 0, 67, 65, 64, 62, 64, 0],
      kick: [1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 1, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
      hat:  [1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1]
    },

    // 4구역: 부식 늪지 (몽환적인 애시드 신스, G Dorian)
    toxic_mire: {
      bpm: 118,
      bassWave: 'sawtooth',
      leadWave: 'triangle',
      bassCutoff: 640,
      leadCutoff: 1900,
      bass: [43, 0, 43, 46, 0, 43, 48, 0, 43, 0, 50, 48, 46, 0, 41, 0],
      lead: [67, 0, 70, 0, 72, 0, 70, 74, 0, 72, 0, 70, 67, 0, 65, 0],
      kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hat:  [1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 1, 1, 1, 0, 1]
    },

    // 5구역: 심연의 일식 (웅장한 최종 결전풍, C minor)
    void_eclipse: {
      bpm: 142,
      bassWave: 'sawtooth',
      leadWave: 'square',
      bassCutoff: 680,
      leadCutoff: 3000,
      bass: [36, 36, 48, 36, 39, 39, 51, 39, 44, 44, 56, 44, 43, 43, 55, 43],
      lead: [72, 0, 75, 79, 80, 0, 79, 75, 74, 0, 72, 70, 72, 75, 79, 84],
      kick: [1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
      hat:  [1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1]
    },

    // 보스전 전용 (긴박한 하이템포 사이버 록)
    boss: {
      bpm: 150,
      bassWave: 'sawtooth',
      leadWave: 'sawtooth',
      bassCutoff: 850,
      leadCutoff: 3200,
      bass: [38, 38, 50, 38, 38, 38, 49, 38, 36, 36, 48, 36, 41, 41, 43, 45],
      lead: [74, 0, 74, 77, 81, 0, 80, 77, 74, 72, 74, 79, 81, 84, 86, 0],
      kick: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1],
      hat:  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]
    }
  };

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function createNoiseBuffer(audioCtx) {
    const length = audioCtx.sampleRate * 0.5;
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function init() {
    try {
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        ctx = new AudioCtx();

        // 마스터 컴프레서 (모바일 스피커 클리핑·찢어짐 방지)
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-16, ctx.currentTime);
        compressor.knee.setValueAtTime(18, ctx.currentTime);
        compressor.ratio.setValueAtTime(6, ctx.currentTime);
        compressor.attack.setValueAtTime(0.005, ctx.currentTime);
        compressor.release.setValueAtTime(0.12, ctx.currentTime);

        masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(0.85, ctx.currentTime);

        bgmGain = ctx.createGain();
        bgmGain.gain.setValueAtTime(bgmEnabled ? 0.24 : 0, ctx.currentTime);

        sfxGain = ctx.createGain();
        sfxGain.gain.setValueAtTime(sfxEnabled ? 0.52 : 0, ctx.currentTime);

        bgmGain.connect(compressor);
        sfxGain.connect(compressor);
        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);

        noiseBuffer = createNoiseBuffer(ctx);
      }

      if (ctx && (ctx.state === 'suspended' || ctx.state === 'interrupted') && typeof ctx.resume === 'function') {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
    } catch {
      // 오디오 초기화 실패 시 UI/게임 진행을 막지 않도록 무시
    }
  }

  // 모바일/협동 참가자 최초 제스처 AudioContext 자동 잠금 해제
  const unlockAudioOnGesture = () => {
    init();
    if (ctx && ctx.state === 'running') {
      window.removeEventListener('pointerdown', unlockAudioOnGesture, true);
      window.removeEventListener('keydown', unlockAudioOnGesture, true);
    }
  };
  window.addEventListener('pointerdown', unlockAudioOnGesture, true);
  window.addEventListener('keydown', unlockAudioOnGesture, true);

  // 모바일 앱 전환 / 화면 꺼짐 시 백그라운드 끊김 및 iOS 'interrupted' 복구
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) {
      if (ctx.state === 'running') ctx.suspend().catch(() => {});
    } else if (bgmActive || sfxEnabled) {
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(() => {});
    }
  });

  // =========================================================
  // 기본 신스 & 드럼 합성 헬퍼 (전역 동시 발음 수 캡 + onended 노드 해제)
  // =========================================================
  let activeBgmVoices = 0;
  let activeSfxVoices = 0;
  const MAX_BGM_VOICES = 8;
  const MAX_SFX_VOICES = 18;

  function canAllocVoice(dest) {
    return dest === bgmGain ? activeBgmVoices < MAX_BGM_VOICES : activeSfxVoices < MAX_SFX_VOICES;
  }
  function incVoice(dest) {
    if (dest === bgmGain) activeBgmVoices++;
    else activeSfxVoices++;
  }
  function decVoice(dest) {
    if (dest === bgmGain) activeBgmVoices = Math.max(0, activeBgmVoices - 1);
    else activeSfxVoices = Math.max(0, activeSfxVoices - 1);
  }

  function playTone(freq, type, startTime, duration, volume, dest, opts = {}) {
    if (!ctx || !dest || freq <= 0 || !canAllocVoice(dest)) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    const safeDur = Math.max(0.012, duration);
    if (opts.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), startTime + safeDur);
    }

    let filter = null;
    let node = osc;
    if (opts.cutoff) {
      filter = ctx.createBiquadFilter();
      filter.type = opts.filterType || 'lowpass';
      filter.frequency.setValueAtTime(opts.cutoff, startTime);
      if (opts.q) filter.Q.setValueAtTime(opts.q, startTime);
      if (opts.endCutoff) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(80, opts.endCutoff), startTime + safeDur);
      }
      osc.connect(filter);
      node = filter;
    }

    const attack = Math.min(opts.attack || 0.006, safeDur * 0.45);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur);

    node.connect(gain);
    gain.connect(dest);

    incVoice(dest);
    osc.onended = () => {
      decVoice(dest);
      try { osc.disconnect(); } catch {}
      if (filter) { try { filter.disconnect(); } catch {} }
      try { gain.disconnect(); } catch {}
    };

    try {
      osc.start(startTime);
      osc.stop(startTime + safeDur + 0.02);
    } catch {
      decVoice(dest);
    }
  }

  function playNoise(startTime, duration, volume, dest, opts = {}) {
    if (!ctx || !noiseBuffer || !dest || !canAllocVoice(dest)) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const safeDur = Math.max(0.012, duration);
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType || 'bandpass';
    filter.frequency.setValueAtTime(opts.freq || 1800, startTime);
    if (opts.endFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, opts.endFreq), startTime + safeDur);
    }
    if (opts.q) filter.Q.setValueAtTime(opts.q, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    incVoice(dest);
    src.onended = () => {
      decVoice(dest);
      try { src.disconnect(); } catch {}
      try { filter.disconnect(); } catch {}
      try { gain.disconnect(); } catch {}
    };

    try {
      src.start(startTime);
      src.stop(startTime + safeDur + 0.02);
    } catch {
      decVoice(dest);
    }
  }

  // =========================================================
  // BGM 시퀀서 (바이옴별 5트랙 + 보스전 + 피버 가속)
  // =========================================================
  function scheduleBgmStep() {
    if (!bgmActive || !bgmEnabled) return;

    const trackKey = bgmMode === 'boss' ? 'boss' : (TRACKS[currentBiome] ? currentBiome : 'neon_grid');
    const tr = TRACKS[trackKey];
    const effectiveBpm = tr.bpm * (feverActive ? 1.13 : 1.0);
    const stepSec = 60 / effectiveBpm / 4; // 16분음표 길이

    if (ctx && ctx.state === 'running' && !document.hidden) {
      const now = ctx.currentTime + 0.02;
      const idx = stepIdx % 16;

      // 1) 베이스 라인
      const bassNote = tr.bass[idx];
      if (bassNote > 0) {
        const cutoff = tr.bassCutoff * (feverActive ? 1.35 : 1.0);
        playTone(midiToFreq(bassNote), tr.bassWave, now, stepSec * 0.92, 0.34, bgmGain, {
          cutoff,
          endCutoff: cutoff * 0.45,
          q: currentBiome === 'toxic_mire' ? 6 : 2
        });
      }

      // 2) 리드 / 아르페지오 멜로디
      const leadNote = tr.lead[idx];
      if (leadNote > 0) {
        const lVol = bgmMode === 'boss' ? 0.20 : 0.17;
        playTone(midiToFreq(leadNote), tr.leadWave, now, stepSec * 1.15, lVol, bgmGain, {
          cutoff: tr.leadCutoff * (feverActive ? 1.25 : 1.0)
        });
        // 피버 발동 시 옥타브 위 반짝이는 신스 레이어 추가!
        if (feverActive && idx % 2 === 0) {
          playTone(midiToFreq(leadNote + 12), 'triangle', now, stepSec * 0.7, 0.11, bgmGain);
        }
      }

      // 3) 킥 드럼
      if (tr.kick[idx]) {
        playTone(135, 'sine', now, 0.13, 0.46, bgmGain, { endFreq: 38, attack: 0.002 });
      }

      // 4) 스네어 드럼
      if (tr.snare[idx]) {
        playNoise(now, 0.11, 0.22, bgmGain, { filterType: 'highpass', freq: 1100 });
        playTone(190, 'triangle', now, 0.07, 0.14, bgmGain, { endFreq: 80, attack: 0.002 });
      }

      // 5) 하이햇 (피버 시 16비트 셔플 추가)
      if (tr.hat[idx] || (feverActive && idx % 2 === 1)) {
        const openHat = feverActive && idx % 4 === 2;
        playNoise(now, openHat ? 0.075 : 0.032, openHat ? 0.11 : 0.065, bgmGain, {
          filterType: 'highpass',
          freq: 6200
        });
      }
    }

    stepIdx = (stepIdx + 1) % 16;
    bgmTimer = setTimeout(scheduleBgmStep, Math.max(60, Math.round(stepSec * 1000)));
  }

  function startBgm(mode = 'normal') {
    init();
    bgmMode = mode;
    bgmActive = true;
    stepIdx = 0;
    if (bgmTimer) {
      clearTimeout(bgmTimer);
      bgmTimer = null;
    }
    if (bgmEnabled) {
      scheduleBgmStep();
    }
  }

  function stopBgm() {
    bgmActive = false;
    if (bgmTimer) {
      clearTimeout(bgmTimer);
      bgmTimer = null;
    }
  }

  function setBgmMode(mode) {
    bgmMode = mode || 'normal';
  }

  function setBiome(biomeId) {
    if (TRACKS[biomeId]) currentBiome = biomeId;
  }

  function setFever(isActive) {
    feverActive = !!isActive;
  }

  function toggleBgm() {
    bgmEnabled = !bgmEnabled;
    if (ctx && bgmGain) {
      bgmGain.gain.setTargetAtTime(bgmEnabled ? 0.24 : 0, ctx.currentTime, 0.03);
    }
    if (bgmEnabled && bgmActive && !bgmTimer) {
      scheduleBgmStep();
    } else if (!bgmEnabled && bgmTimer) {
      clearTimeout(bgmTimer);
      bgmTimer = null;
    }
    return bgmEnabled;
  }

  function toggleSfx() {
    sfxEnabled = !sfxEnabled;
    if (ctx && sfxGain) {
      sfxGain.gain.setTargetAtTime(sfxEnabled ? 0.52 : 0, ctx.currentTime, 0.02);
    }
    return sfxEnabled;
  }

  // =========================================================
  // 다층 네온 효과음 (SFX) — 랜덤 피치 & 보석 음계 상승 포함
  // =========================================================
  const THROTTLE_MS = {
    shoot: 45,
    slash: 65,
    hit: 38,
    crit: 55,
    shatter: 55,
    graze: 45,
    kill: 45,
    xp: 35,
    explosion: 65,
    overload: 65,
    thunder: 75,
    shield: 65,
    shockwave: 80,
    pickup: 50,
    evolution: 180,
    laser: 120,
    sos: 1200
  };

  function play(name) {
    if (!sfxEnabled) return;
    try {
      if (!ctx || ctx.state === 'suspended' || ctx.state === 'interrupted') init();
      if (!ctx || ctx.state !== 'running') return;

      const nowMs = performance.now();
      const minGap = THROTTLE_MS[name] || 0;
      if (minGap > 0 && nowMs - (lastPlayed[name] || 0) < minGap) return;
      lastPlayed[name] = nowMs;

      const t = ctx.currentTime;
      const jitter = 0.90 + Math.random() * 0.20; // ±10% 미세 피치 흔들림

      playEffect(name, t, nowMs, jitter);
    } catch {
      // 효과음 재생 오류가 UI/전투 로직을 중단시키지 않도록 보호
    }
  }

  function playEffect(name, t, nowMs, jitter) {
    switch (name) {
      case 'shoot': {
        playTone(680 * jitter, 'square', t, 0.065, 0.13, sfxGain, {
          endFreq: 210 * jitter, cutoff: 2600, attack: 0.002
        });
        break;
      }

      case 'slash': {
        // 크림슨 혈광 참격 / 사슬 / 선혈 가시 효과음
        playNoise(t, 0.095, 0.22, sfxGain, { filterType: 'bandpass', freq: 2400 * jitter, endFreq: 680, q: 1.8 });
        playTone(540 * jitter, 'sawtooth', t, 0.085, 0.15, sfxGain, { endFreq: 165, cutoff: 2200, attack: 0.002 });
        break;
      }

      case 'hit': {
        playTone(300 * jitter, 'triangle', t, 0.045, 0.14, sfxGain, {
          endFreq: 110, attack: 0.002
        });
        break;
      }

      case 'crit':
      case 'shatter': {
        // 치명타 / 빙결 파쇄: 날카로운 크리스탈 스냅 + 하이 핑
        playTone(1240 * jitter, 'triangle', t, 0.10, 0.22, sfxGain, { endFreq: 1960 * jitter, attack: 0.002 });
        playTone(620 * jitter, 'sawtooth', t, 0.08, 0.14, sfxGain, { endFreq: 240, cutoff: 3200 });
        playNoise(t, 0.055, 0.14, sfxGain, { filterType: 'highpass', freq: 3800 });
        break;
      }

      case 'kill': {
        playTone(440 * jitter, 'sine', t, 0.085, 0.16, sfxGain, { endFreq: 150, attack: 0.002 });
        playNoise(t, 0.05, 0.10, sfxGain, { filterType: 'bandpass', freq: 1400 });
        break;
      }

      case 'xp': {
        // 연속 획득 시 도-레-미-파-솔 음정 상승!
        if (nowMs - lastXpTime < 580) {
          xpComboStep = Math.min(XP_SCALE.length - 1, xpComboStep + 1);
        } else {
          xpComboStep = 0;
        }
        lastXpTime = nowMs;
        const f = midiToFreq(XP_SCALE[xpComboStep]);
        playTone(f, 'sine', t, 0.09, 0.16, sfxGain, { endFreq: f * 1.06, attack: 0.003 });
        playTone(f * 2, 'triangle', t + 0.015, 0.06, 0.06, sfxGain);
        break;
      }

      case 'graze': {
        playTone(1650 * jitter, 'sine', t, 0.07, 0.18, sfxGain, { endFreq: 2350, attack: 0.002 });
        break;
      }

      case 'pickup': {
        playTone(659, 'triangle', t, 0.09, 0.20, sfxGain);
        playTone(880, 'triangle', t + 0.06, 0.13, 0.22, sfxGain);
        break;
      }

      case 'levelup': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, i) => {
          playTone(f, 'triangle', t + i * 0.065, 0.24, 0.24, sfxGain);
        });
        break;
      }

      case 'evolution': {
        // 웅장한 황금 진화 / 피버 / 유물 팡파르
        const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        chord.forEach((f, i) => {
          playTone(f, 'sawtooth', t + i * 0.055, 0.42, 0.18, sfxGain, { cutoff: 2800 });
          playTone(f * 0.5, 'triangle', t + i * 0.055, 0.44, 0.14, sfxGain);
        });
        break;
      }

      case 'curse': {
        // 불길한 저주 트라이톤 화음
        playTone(220, 'sawtooth', t, 0.34, 0.22, sfxGain, { endFreq: 155, cutoff: 900 });
        playTone(311, 'sawtooth', t + 0.05, 0.34, 0.18, sfxGain, { endFreq: 210, cutoff: 800 });
        break;
      }

      case 'hurt': {
        playTone(170, 'sawtooth', t, 0.19, 0.30, sfxGain, { endFreq: 55, cutoff: 750, attack: 0.002 });
        playNoise(t, 0.12, 0.20, sfxGain, { filterType: 'lowpass', freq: 900 });
        break;
      }

      case 'shield': {
        playTone(980, 'sine', t, 0.18, 0.22, sfxGain, { endFreq: 1480 });
        playTone(490, 'triangle', t, 0.20, 0.16, sfxGain, { endFreq: 740 });
        break;
      }

      case 'explosion':
      case 'overload': {
        // 묵직한 서브 베이스 + 폭발 필터 노이즈
        playTone(135 * jitter, 'sine', t, 0.26, 0.34, sfxGain, { endFreq: 34, attack: 0.003 });
        playNoise(t, 0.24, 0.28, sfxGain, { filterType: 'lowpass', freq: 1400, endFreq: 160 });
        break;
      }

      case 'thunder': {
        // 날카로운 전격 크랙 + 다운 스윕
        playNoise(t, 0.15, 0.24, sfxGain, { filterType: 'bandpass', freq: 3400, endFreq: 900, q: 2.5 });
        playTone(980 * jitter, 'sawtooth', t, 0.12, 0.16, sfxGain, { endFreq: 180, cutoff: 3200 });
        break;
      }

      case 'laser': {
        playTone(420, 'sawtooth', t, 0.30, 0.18, sfxGain, { endFreq: 760, cutoff: 2600 });
        playTone(840, 'sine', t, 0.28, 0.12, sfxGain, { endFreq: 1120 });
        break;
      }

      case 'shockwave': {
        playTone(260, 'sine', t, 0.34, 0.34, sfxGain, { endFreq: 42, attack: 0.004 });
        playNoise(t, 0.22, 0.22, sfxGain, { filterType: 'bandpass', freq: 950, endFreq: 220 });
        break;
      }

      case 'timestop': {
        // 시간 정지 테이프 다운 스윕 + 얼음 종소리
        playTone(880, 'triangle', t, 0.42, 0.24, sfxGain, { endFreq: 110, cutoff: 2200 });
        playTone(1760, 'sine', t + 0.04, 0.32, 0.14, sfxGain, { endFreq: 1320 });
        break;
      }

      case 'boss': {
        // 사이버 경고 사이렌 2연타
        for (let i = 0; i < 2; i++) {
          const st = t + i * 0.22;
          playTone(320, 'sawtooth', st, 0.19, 0.25, sfxGain, { endFreq: 540, cutoff: 1800 });
        }
        break;
      }

      case 'sos': {
        // 협동 구조 요청 비콘음 (명료한 2연타 하이톤 핑)
        for (let i = 0; i < 2; i++) {
          const st = t + i * 0.20;
          playTone(880, 'triangle', st, 0.11, 0.30, sfxGain, { endFreq: 1175, attack: 0.004 });
          playTone(1318.5, 'sine', st + 0.06, 0.10, 0.20, sfxGain, { attack: 0.004 });
        }
        break;
      }

      case 'gameover': {
        const down = [392, 349.23, 311.13, 261.63];
        down.forEach((f, i) => {
          playTone(f, 'sawtooth', t + i * 0.14, 0.32, 0.22, sfxGain, { cutoff: 1100 });
        });
        break;
      }

      default:
        break;
    }
  }

  return {
    init,
    play,
    startBgm,
    stopBgm,
    setBgmMode,
    setBiome,
    setFever,
    toggleBgm,
    toggleSfx
  };
})();