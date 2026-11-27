/* =========================================================
   NEON CORE SURVIVOR - Synthwave Audio Engine (audio.js)
   Web Audio API 기반 BGM(일반/보스전) & 효과음 합성기
   ========================================================= */

window.SoundEngine = (() => {
  let ctx = null;
  let masterGain = null;
  let bgmGain = null;
  let sfxGain = null;
  let noiseBuffer = null;

  let bgmEnabled = true;
  let sfxEnabled = true;
  let bgmRunning = false;
  let bgmMode = 'normal'; // 'normal' | 'boss'

  let stepIndex = 0;
  let nextNoteTime = 0;
  let schedulerId = null;

  // 효과음 과부하(클리핑) 방지용 마지막 재생 시각 기록
  const lastPlayed = {};

  // 음계 주파수 헬퍼 (MIDI 노트 -> Hz)
  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  // 일반전 신스웨이브 패턴 (A minor, 16스텝 x 4마디 = 64스텝, 132 BPM)
  const NORMAL_BASS_ROOTS = [
    45, 45, 45, 45, 45, 45, 45, 45, 45, 45, 45, 45, 45, 45, 48, 47, // Am
    41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 43, 45, // F
    48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 48, 50, 48, // C
    43, 43, 43, 43, 43, 43, 43, 43, 40, 40, 40, 40, 40, 43, 45, 47  // G -> E
  ];

  const NORMAL_ARP = [
    69, 0, 72, 0, 76, 0, 72, 76, 81, 0, 76, 0, 72, 0, 76, 72,
    65, 0, 69, 0, 72, 0, 69, 72, 77, 0, 72, 0, 69, 0, 72, 69,
    72, 0, 76, 0, 79, 0, 76, 79, 84, 0, 79, 0, 76, 0, 79, 76,
    67, 0, 71, 0, 74, 0, 71, 74, 76, 0, 79, 0, 76, 74, 71, 0
  ];

  // 보스전 하이텐션 패턴 (E Phrygian, 32스텝 루프, 148 BPM)
  const BOSS_BASS = [
    40, 40, 52, 40, 40, 40, 52, 41, 40, 40, 52, 40, 43, 43, 41, 40,
    40, 40, 52, 40, 41, 41, 53, 41, 43, 43, 55, 43, 47, 46, 43, 41
  ];

  const BOSS_LEAD = [
    76, 0, 77, 76, 0, 79, 0, 77, 76, 0, 72, 0, 76, 77, 79, 0,
    83, 0, 81, 79, 0, 77, 76, 0, 79, 0, 83, 0, 84, 83, 79, 77
  ];

  function init() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      ctx = new AudioCtx();

      // 마스터 컴프레서로 다중 효과음 출력 안정화
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.12;

      masterGain = ctx.createGain();
      masterGain.gain.value = 0.72;

      bgmGain = ctx.createGain();
      bgmGain.gain.value = bgmEnabled ? 0.30 : 0;

      sfxGain = ctx.createGain();
      sfxGain.gain.value = sfxEnabled ? 0.48 : 0;

      bgmGain.connect(compressor);
      sfxGain.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      // 화이트 노이즈 버퍼 1회 생성 (드럼/폭발 공용)
      const len = ctx.sampleRate * 1.0;
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return true;
  }

  // =========================================================
  // BGM 신스 악기 & 스텝 시퀀서
  // =========================================================
  function playKick(time, punch = 1) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145 * punch, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.11);

    g.gain.setValueAtTime(0.75, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.14);

    osc.connect(g);
    g.connect(bgmGain);
    osc.start(time);
    osc.stop(time + 0.15);
  }

  function playSnare(time) {
    if (!noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1100;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.11);

    src.connect(filter);
    filter.connect(g);
    g.connect(bgmGain);
    src.start(time);
    src.stop(time + 0.12);
  }

  function playHihat(time, accent = false) {
    if (!noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6500;

    const g = ctx.createGain();
    g.gain.setValueAtTime(accent ? 0.14 : 0.07, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + (accent ? 0.06 : 0.03));

    src.connect(filter);
    filter.connect(g);
    g.connect(bgmGain);
    src.start(time);
    src.stop(time + 0.07);
  }

  function playBass(time, midi, dur, isBoss) {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(midiToFreq(midi), time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isBoss ? 920 : 680, time);
    filter.frequency.exponentialRampToValueAtTime(210, time + dur);
    filter.Q.value = isBoss ? 4.5 : 2.5;

    g.gain.setValueAtTime(0.28, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(bgmGain);
    osc.start(time);
    osc.stop(time + dur + 0.01);
  }

  function playLead(time, midi, dur, isBoss) {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = isBoss ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(midiToFreq(midi), time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isBoss ? 2600 : 1900, time);
    filter.frequency.exponentialRampToValueAtTime(600, time + dur);

    g.gain.setValueAtTime(isBoss ? 0.15 : 0.12, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(bgmGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  function scheduleStep(step, time) {
    const isBoss = bgmMode === 'boss';
    const bpm = isBoss ? 148 : 132;
    const stepDur = 60 / bpm / 4;

    if (!isBoss) {
      const idx = step % 64;
      const barStep = step % 16;

      // 4-on-the-floor 킥 & 2·4박 스네어 & 오프비트 하이햇
      if (barStep % 4 === 0) playKick(time, 1.0);
      if (barStep === 4 || barStep === 12) playSnare(time);
      if (barStep % 2 === 1) playHihat(time, barStep % 4 === 2);
      else if (barStep % 4 === 2) playHihat(time, true);

      // 드라이빙 16비트 신스 베이스
      const bassNote = NORMAL_BASS_ROOTS[idx];
      if (bassNote) {
        const oct = (barStep % 2 === 1) ? 12 : 0;
        playBass(time, bassNote + oct, stepDur * 0.9, false);
      }

      // 아르페지오 멜로디
      const arpNote = NORMAL_ARP[idx];
      if (arpNote) {
        playLead(time, arpNote, stepDur * 1.45, false);
      }
    } else {
      const idx = step % 32;
      const barStep = step % 16;

      // 보스전: 더블 킥 & 빠른 하이햇
      if (barStep % 4 === 0 || barStep === 14) playKick(time, 1.15);
      if (barStep === 4 || barStep === 12) playSnare(time);
      playHihat(time, barStep % 2 === 0);

      const bassNote = BOSS_BASS[idx];
      if (bassNote) playBass(time, bassNote, stepDur * 0.85, true);

      const leadNote = BOSS_LEAD[idx];
      if (leadNote) playLead(time, leadNote, stepDur * 1.3, true);
    }
  }

  function scheduler() {
    if (!ctx || !bgmRunning) return;
    const lookahead = 0.12;
    while (nextNoteTime < ctx.currentTime + lookahead) {
      if (bgmEnabled) {
        scheduleStep(stepIndex, nextNoteTime);
      }
      const bpm = bgmMode === 'boss' ? 148 : 132;
      nextNoteTime += 60 / bpm / 4;
      stepIndex++;
    }
  }

  function startBgm(mode = 'normal') {
    if (!init()) return;
    bgmMode = mode;
    if (bgmRunning) return;
    bgmRunning = true;
    stepIndex = 0;
    nextNoteTime = ctx.currentTime + 0.05;
    schedulerId = setInterval(scheduler, 30);
  }

  function stopBgm() {
    bgmRunning = false;
    if (schedulerId) {
      clearInterval(schedulerId);
      schedulerId = null;
    }
  }

  function setBgmMode(mode) {
    if (bgmMode === mode) return;
    bgmMode = mode;
    stepIndex = 0;
  }

  function setBgmEnabled(flag) {
    bgmEnabled = !!flag;
    if (bgmGain && ctx) {
      bgmGain.gain.setTargetAtTime(bgmEnabled ? 0.30 : 0, ctx.currentTime, 0.04);
    }
  }

  function setSfxEnabled(flag) {
    sfxEnabled = !!flag;
    if (sfxGain && ctx) {
      sfxGain.gain.setTargetAtTime(sfxEnabled ? 0.48 : 0, ctx.currentTime, 0.03);
    }
  }

  function toggleBgm() {
    init();
    setBgmEnabled(!bgmEnabled);
    return bgmEnabled;
  }

  function toggleSfx() {
    init();
    setSfxEnabled(!sfxEnabled);
    return sfxEnabled;
  }

  // =========================================================
  // 전투 & UI 효과음 합성 (SFX)
  // =========================================================
  function canPlay(key, minMs) {
    const now = performance.now();
    if (lastPlayed[key] && now - lastPlayed[key] < minMs) return false;
    lastPlayed[key] = now;
    return true;
  }

  function tone(type, f1, f2, dur, vol, delay = 0) {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, t);
    if (f2 !== f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);

    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(g);
    g.connect(sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.01);
  }

  function noiseBurst(dur, vol, filterFreq = 800, filterType = 'lowpass', delay = 0) {
    if (!noiseBuffer) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(sfxGain);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  function play(name) {
    if (!sfxEnabled) return;
    if (!ctx && !init()) return;
    if (ctx.state === 'suspended') return;

    switch (name) {
      case 'shoot':
        if (!canPlay('shoot', 55)) return;
        tone('triangle', 760, 260, 0.06, 0.18);
        break;

      case 'hit':
        if (!canPlay('hit', 45)) return;
        tone('square', 220, 110, 0.04, 0.10);
        break;

      case 'crit':
        if (!canPlay('crit', 55)) return;
        tone('sawtooth', 980, 520, 0.07, 0.16);
        break;

      case 'kill':
        if (!canPlay('kill', 45)) return;
        tone('sawtooth', 320, 90, 0.08, 0.16);
        break;

      case 'xp':
        if (!canPlay('xp', 38)) return;
        tone('sine', 880 + Math.random() * 240, 1320, 0.06, 0.13);
        break;

      case 'pickup':
        if (!canPlay('pickup', 80)) return;
        tone('sine', 523, 1046, 0.14, 0.24);
        tone('triangle', 784, 1568, 0.16, 0.18, 0.06);
        break;

      case 'levelup':
        [523, 659, 784, 1046].forEach((f, i) => {
          tone('triangle', f, f * 1.02, 0.18, 0.22, i * 0.06);
        });
        break;

      case 'evolution':
        [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => {
          tone('sawtooth', f, f * 1.01, 0.24, 0.20, i * 0.065);
        });
        break;

      case 'curse':
        tone('sawtooth', 165, 92, 0.38, 0.28);
        tone('square', 123, 73, 0.42, 0.22, 0.05);
        break;

      case 'boss':
        tone('sawtooth', 180, 120, 0.35, 0.30, 0);
        tone('sawtooth', 160, 100, 0.45, 0.30, 0.36);
        break;

      case 'shockwave':
        tone('sine', 190, 36, 0.38, 0.42);
        noiseBurst(0.28, 0.28, 900, 'bandpass');
        break;

      case 'dash':
        noiseBurst(0.14, 0.22, 1800, 'highpass');
        tone('sine', 420, 880, 0.11, 0.16);
        break;

      case 'timestop':
        tone('sine', 960, 120, 0.48, 0.32);
        tone('triangle', 480, 70, 0.52, 0.24, 0.05);
        break;

      case 'laser':
        if (!canPlay('laser', 140)) return;
        tone('sawtooth', 620, 460, 0.18, 0.16);
        break;

      case 'thunder':
        if (!canPlay('thunder', 90)) return;
        noiseBurst(0.16, 0.28, 2200, 'highpass');
        tone('sawtooth', 520, 110, 0.14, 0.18);
        break;

      case 'explosion':
        if (!canPlay('explosion', 75)) return;
        tone('sine', 130, 32, 0.22, 0.30);
        noiseBurst(0.20, 0.26, 650, 'lowpass');
        break;

      case 'shield':
        tone('sine', 1100, 1760, 0.16, 0.26);
        break;

      case 'hurt':
        if (!canPlay('hurt', 120)) return;
        tone('sawtooth', 150, 62, 0.16, 0.32);
        break;

      case 'gameover':
        [392, 349, 311, 220].forEach((f, i) => {
          tone('sawtooth', f, f * 0.88, 0.28, 0.22, i * 0.14);
        });
        break;
    }
  }

  return {
    init,
    startBgm,
    stopBgm,
    setBgmMode,
    setBgmEnabled,
    setSfxEnabled,
    toggleBgm,
    toggleSfx,
    isBgmEnabled: () => bgmEnabled,
    isSfxEnabled: () => sfxEnabled,
    play
  };
})();