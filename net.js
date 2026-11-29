/* =========================================================
   NEON CORE SURVIVOR v6.0 - Realtime Network Layer (net.js)
   1:2 호스트 권위(Host-Authoritative) 3인 협동 멀티플레이 모듈
   기본 전송: Supabase Realtime (Broadcast + Presence)
   ---------------------------------------------------------
   [Supabase 무료 프로젝트 1분 설정 방법]
   1. https://supabase.com 로그인 -> New Project 생성 (무료 티어)
   2. Project Settings -> API 메뉴에서 아래 두 값 복사
      - Project URL  -> SUPABASE_URL 에 붙여넣기
      - anon public  -> SUPABASE_ANON_KEY 에 붙여넣기
   3. (또는 게임 로비의 [⚙ 멀티 서버 설정] 버튼에서 직접 입력 가능)
   * 별도 DB 테이블/서버 코드 불필요 (Realtime Broadcast 전용)
   * 추후 PartyKit 전환 시 아래 Transport 어댑터만 교체하면 됩니다.
   ========================================================= */

window.NetClient = (() => {
  const { CONFIG, CHAR_MAP, ENEMIES, BIOMES, NET_TABLES } = window.GAME_DATA;

  // =========================================================
  // 1. Supabase 접속 설정 (v6.81 기본 서버 내장 · 설정 UI에서 변경 가능)
  // =========================================================
  const DEFAULT_SUPABASE_URL = 'https://upqqpmrwobglhwrqypqb.supabase.co';
  const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_lZ-ocTtc0E-qnT_la7P25w_umgBwSDx';
  const CFG_STORAGE_KEY = 'neon_core_supabase_cfg_v6';

  const INPUT_INTERVAL_MS = 65;     // 일정 방향 유지 시 ~15Hz 입력 송신
  const INPUT_URGENT_MS = 18;       // 정지·출발·급선회 시 즉시 송신 최소 간격
  const INPUT_KEEPALIVE_MS = 600;   // 입력 미변경 시 하트비트 (메시지 절감)
  const SNAP_INTERVAL_MS = 55;      // ~18Hz 방장 -> 참가자 통합 스냅샷 (반응속도 단축)
  const HOST_TIMEOUT_MS = 8500;     // 방장 무응답 이탈 감지(8.5초 · 모바일 기지국 전환 여유 확보)
  const EMPTY_STATUS = Object.freeze({});
  const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  const PROTOCOL_VER = '7.2';
  const FX_TYPES = ['explosion', 'shockwave', 'frost', 'slam', 'ring', 'thunder', 'slash', 'flame_cone', 'frost_beam', 'lightning', 'nova', 'frost_cone', 'quake_line', 'meteor_drop', 'blood_spike', 'whip_lash', 'ion_beam'];
  const FX_IDX = Object.fromEntries(FX_TYPES.map((k, i) => [k, i]));
  const FX_COLORS = ['#00f0ff', '#ffd166', '#ff9f1c', '#fb923c', '#ff2a85', '#67e8f9', '#a5f3fc', '#38bdf8', '#4ade80', '#a3e635', '#c084fc', '#f0abfc', '#fde047', '#f472b6', '#ff3b5c', '#e879f9', '#ff6ba9', '#fef08a', '#facc15', '#7dd3fc', '#84cc16', '#34d399', '#e11d48', '#fb7185', '#fda4af', '#93c5fd', '#f43f5e', '#ff6b35', '#bef264'];
  const FX_COL_IDX = Object.fromEntries(FX_COLORS.map((k, i) => [k, i]));

  // 빠른 역조회 인덱스 맵
  const CHAR_IDX = Object.fromEntries(NET_TABLES.chars.map((k, i) => [k, i]));
  const SKIN_IDX = Object.fromEntries((NET_TABLES.skins || ['default']).map((k, i) => [k, i]));
  const ENEMY_IDX = Object.fromEntries(NET_TABLES.enemies.map((k, i) => [k, i]));
  const BULLET_IDX = Object.fromEntries(NET_TABLES.bulletKinds.map((k, i) => [k, i]));
  const EBCOL_IDX = Object.fromEntries(NET_TABLES.ebColors.map((k, i) => [k, i]));
  const ZONE_IDX = Object.fromEntries(NET_TABLES.zoneTypes.map((k, i) => [k, i]));
  const SUMMON_IDX = Object.fromEntries(NET_TABLES.summonTypes.map((k, i) => [k, i]));
  const FO_IDX = Object.fromEntries(NET_TABLES.fieldObjTypes.map((k, i) => [k, i]));
  const PK_IDX = Object.fromEntries(NET_TABLES.pickupTypes.map((k, i) => [k, i]));
  const HZ_IDX = Object.fromEntries(NET_TABLES.hazardTypes.map((k, i) => [k, i]));

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function genId(len = 10) {
    let s = '';
    for (let i = 0; i < len; i++) {
      s += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
    }
    return s;
  }

  function generateRoomCode() {
    return genId(4);
  }

  function loadSupabaseConfig() {
    let url = (DEFAULT_SUPABASE_URL || '').trim();
    let key = (DEFAULT_SUPABASE_ANON_KEY || '').trim();
    try {
      const raw = localStorage.getItem(CFG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.url && parsed.url.trim()) url = parsed.url.trim();
        if (parsed.key && parsed.key.trim()) key = parsed.key.trim();
      }
    } catch {
      // ignore
    }
    return { url, key };
  }

  function saveSupabaseConfig(url, key) {
    try {
      localStorage.setItem(CFG_STORAGE_KEY, JSON.stringify({
        url: (url || '').trim(),
        key: (key || '').trim()
      }));
    } catch {
      // ignore
    }
    supabaseClient = null;
  }

  function isSupabaseConfigured() {
    const cfg = loadSupabaseConfig();
    return !!(cfg.url && cfg.key && cfg.url.startsWith('http') && window.supabase && typeof window.supabase.createClient === 'function');
  }

  // =========================================================
  // 2. 내부 상태 & 리스너
  // =========================================================
  let supabaseClient = null;
  let transport = null;      // 'supabase' | 'local' | null
  let supaChannel = null;
  let localBC = null;
  let localPresenceTimer = null;
  let hostWatchdogTimer = null;

  const clientId = `c_${genId(8)}`;
  let roomCode = '';
  let isHost = false;
  let connected = false;
  let localSlot = 0;
  let inMatch = false;

  // 로비 방 명단 (방장 권위: 최대 3슬롯)
  // 각 항목: { slot, clientId, name, charId, skillId, ready, isHost, metaUpgrades, unlockedUpgrades, disabledUpgrades }
  let lobbySlots = [null, null, null];
  let lobbyDiff = 'normal';

  // 송신 주기 제어 & 스냅샷 합승 큐 (v6.3 입력 리플레이 보정 포함)
  let lastInputSentAt = 0;
  let lastInputKey = '';
  let lastIx = 0;
  let lastIy = 0;
  let inputSeq = 0;
  let lastSnapSentAt = 0;
  let snapSeq = 0;
  const pendingFxQueue = [];
  const pendingReactQueue = [];
  const pendingInputs = []; // 클라이언트 미확인 로컬 이동 히스토리 (최대 40프레임)

  // 클라이언트 Zero-GC 보간 버퍼 & 객체 풀
  let currSnap = null;
  let snapDirty = false;
  let lastHostPacketAt = 0;
  const enemyRenderMap = new Map();
  const seenEids = new Set();

  // 이벤트 핸들러 레지스트리
  const handlers = {
    onLobbyChange: null,
    onGameStart: null,
    onClientInput: null,
    onEvent: null,
    onPeerLeft: null,
    onHostDisconnected: null,
    onStatusChange: null,
    onLocalEnemyRemoved: null,
    onSnapshotFx: null,
    onSnapshotReaction: null
  };

  function setHandlers(map) {
    Object.assign(handlers, map || {});
  }

  function emitStatus(text, level = 'info') {
    if (handlers.onStatusChange) handlers.onStatusChange(text, level);
  }

  function getSupaClient() {
    if (supabaseClient) return supabaseClient;
    const cfg = loadSupabaseConfig();
    if (!cfg.url || !cfg.key || !window.supabase) return null;
    supabaseClient = window.supabase.createClient(cfg.url, cfg.key, {
      realtime: { params: { eventsPerSecond: 80 } }
    });
    return supabaseClient;
  }

  // =========================================================
  // 3. 추상 메시지 송수신 (Supabase Realtime / Local BroadcastChannel)
  // =========================================================
  function rawSend(type, payload) {
    if (!connected) return;
    if (transport === 'supabase' && supaChannel) {
      supaChannel.send({
        type: 'broadcast',
        event: type,
        payload: { ...payload, _from: clientId }
      }).catch(() => {});
    } else if (transport === 'local' && localBC) {
      localBC.postMessage({ event: type, payload: { ...payload, _from: clientId } });
    }
  }

  function handleIncomingPacket(event, payload) {
    if (!payload || payload._from === clientId) return;

    if (event === 'lobby_join_req') {
      if (!isHost) return;
      if (payload.ver && payload.ver !== PROTOCOL_VER) {
        rawSend('lobby_join_res', { to: payload._from, ok: false, reason: 'VERSION_MISMATCH' });
        return;
      }
      if (inMatch) {
        rawSend('lobby_join_res', { to: payload._from, ok: false, reason: 'IN_PROGRESS' });
        return;
      }
      // 이미 있는 clientId인지 확인
      let slot = lobbySlots.findIndex(s => s && s.clientId === payload._from);
      if (slot < 0) {
        slot = lobbySlots.findIndex(s => !s);
      }
      if (slot < 0 || slot >= CONFIG.COOP_MAX_PLAYERS) {
        rawSend('lobby_join_res', { to: payload._from, ok: false, reason: 'ROOM_FULL' });
        return;
      }
      lobbySlots[slot] = {
        slot,
        clientId: payload._from,
        name: `P${slot + 1}`,
        charId: payload.charId || 'runner',
        skinId: payload.skinId || 'default',
        skillId: payload.skillId || 'sk_shockwave',
        ready: false,
        isHost: false,
        metaUpgrades: payload.metaUpgrades || {},
        unlockedUpgrades: payload.unlockedUpgrades || null,
        disabledUpgrades: payload.disabledUpgrades || {}
      };
      rawSend('lobby_join_res', { to: payload._from, ok: true, slot, diffId: lobbyDiff, slots: sanitizeLobbyForWire() });
      broadcastLobbyState();
      notifyLobbyChange();
    } else if (event === 'lobby_join_res') {
      if (isHost || payload.to !== clientId) return;
      if (pendingJoinResolver) {
        const res = pendingJoinResolver;
        pendingJoinResolver = null;
        res(payload);
      }
    } else if (event === 'lobby_state') {
      if (isHost) return;
      lastHostPacketAt = performance.now();
      lobbyDiff = payload.diffId || 'normal';
      lobbySlots = Array.isArray(payload.slots) ? payload.slots : [null, null, null];
      const mine = lobbySlots.find(s => s && s.clientId === clientId);
      if (mine) localSlot = mine.slot;
      notifyLobbyChange();
    } else if (event === 'lobby_update') {
      if (!isHost) return;
      const idx = lobbySlots.findIndex(s => s && s.clientId === payload._from);
      if (idx < 0) return;
      const cur = lobbySlots[idx];
      if (payload.charId !== undefined) cur.charId = payload.charId;
      if (payload.skinId !== undefined) cur.skinId = payload.skinId;
      if (payload.skillId !== undefined) cur.skillId = payload.skillId;
      if (payload.ready !== undefined) cur.ready = !!payload.ready;
      if (payload.metaUpgrades) cur.metaUpgrades = payload.metaUpgrades;
      if (payload.unlockedUpgrades) cur.unlockedUpgrades = payload.unlockedUpgrades;
      if (payload.disabledUpgrades) cur.disabledUpgrades = payload.disabledUpgrades;
      broadcastLobbyState();
      notifyLobbyChange();
    } else if (event === 'lobby_leave') {
      handlePeerDisconnectByClientId(payload._from);
    } else if (event === 'game_start') {
      if (isHost) return;
      inMatch = true;
      currSnap = null;
      snapDirty = false;
      enemyRenderMap.clear();
      pendingInputs.length = 0;
      inputSeq = 0;
      lastIx = 0;
      lastIy = 0;
      lastHostPacketAt = performance.now();
      startHostWatchdog();
      if (handlers.onGameStart) handlers.onGameStart(payload);
    } else if (event === 'input') {
      if (!isHost) return;
      if (handlers.onClientInput) {
        handlers.onClientInput(payload.s, (payload.dx || 0) / 100, (payload.dy || 0) / 100, payload.sk ?? null, payload.q || 0, payload.ct || 0);
      }
    } else if (event === 'snap') {
      if (isHost) return;
      lastHostPacketAt = performance.now();
      if (currSnap && payload.seq !== undefined && payload.seq < currSnap.seq) return;
      currSnap = payload;
      snapDirty = true;
    } else if (event === 'evt') {
      if (!isHost) lastHostPacketAt = performance.now();
      if (handlers.onEvent) handlers.onEvent(payload);
    } else if (event === 'local_ping') {
      if (isHost) rawSend('local_pong', { to: payload._from, hostId: clientId });
    } else if (event === 'local_pong') {
      if (!isHost && payload.to === clientId && pendingPingResolver) {
        const res = pendingPingResolver;
        pendingPingResolver = null;
        res(true);
      }
    }
  }

  function sanitizeLobbyForWire() {
    return lobbySlots.map(s => s ? {
      slot: s.slot,
      clientId: s.clientId,
      name: s.name,
      charId: s.charId,
      skinId: s.skinId || 'default',
      skillId: s.skillId,
      ready: !!s.ready,
      isHost: !!s.isHost
    } : null);
  }

  function broadcastLobbyState() {
    if (!isHost || !connected) return;
    rawSend('lobby_state', { diffId: lobbyDiff, slots: sanitizeLobbyForWire() });
  }

  function notifyLobbyChange() {
    if (handlers.onLobbyChange) {
      handlers.onLobbyChange({
        roomCode,
        isHost,
        localSlot,
        diffId: lobbyDiff,
        transport,
        slots: lobbySlots.map(s => s ? { ...s } : null)
      });
    }
  }

  function handlePeerDisconnectByClientId(leftClientId) {
    if (!leftClientId) return;
    if (isHost) {
      const idx = lobbySlots.findIndex(s => s && s.clientId === leftClientId);
      if (idx <= 0) return;
      const leftSlot = lobbySlots[idx].slot;
      lobbySlots[idx] = null;
      broadcastLobbyState();
      notifyLobbyChange();
      if (inMatch && handlers.onPeerLeft) {
        handlers.onPeerLeft(leftSlot);
      }
    } else {
      const hostEntry = lobbySlots[0];
      if (hostEntry && hostEntry.clientId === leftClientId) {
        triggerHostDisconnected('방장이 방을 나갔습니다.');
      }
    }
  }

  function startHostWatchdog() {
    stopHostWatchdog();
    if (isHost) return;
    lastHostPacketAt = performance.now();
    hostWatchdogTimer = setInterval(() => {
      if (!connected || isHost) {
        stopHostWatchdog();
        return;
      }
      if (inMatch && performance.now() - lastHostPacketAt > HOST_TIMEOUT_MS) {
        triggerHostDisconnected('방장과의 연결이 끊어졌습니다.');
      }
    }, 1000);
  }

  function stopHostWatchdog() {
    if (hostWatchdogTimer) {
      clearInterval(hostWatchdogTimer);
      hostWatchdogTimer = null;
    }
  }

  function endMatch() {
    inMatch = false;
    stopHostWatchdog();
  }

  function triggerHostDisconnected(reason) {
    stopHostWatchdog();
    const wasInMatch = inMatch;
    leaveRoom(true);
    if (handlers.onHostDisconnected) {
      handlers.onHostDisconnected(reason, wasInMatch);
    }
  }

  // =========================================================
  // 4. 방 생성 / 참가 / 퇴장 (Supabase Realtime + Local Fallback)
  // =========================================================
  let pendingJoinResolver = null;
  let pendingPingResolver = null;

  async function createRoom(profile) {
    await leaveRoom(true);
    roomCode = generateRoomCode();
    isHost = true;
    localSlot = 0;
    inMatch = false;
    lobbyDiff = profile.diffId || 'normal';
    lobbySlots = [
      {
        slot: 0,
        clientId,
        name: 'P1',
        charId: profile.charId || 'runner',
        skinId: profile.skinId || 'default',
        skillId: profile.skillId || 'sk_shockwave',
        ready: true,
        isHost: true,
        metaUpgrades: profile.metaUpgrades || {},
        unlockedUpgrades: profile.unlockedUpgrades || null,
        disabledUpgrades: profile.disabledUpgrades || {}
      },
      null,
      null
    ];

    if (isSupabaseConfigured()) {
      const ok = await connectSupabaseChannel(roomCode, true);
      if (!ok) {
        return { ok: false, reason: 'CONNECT_FAILED' };
      }
      transport = 'supabase';
      connected = true;
      emitStatus(`🌐 Supabase 실시간 서버 연결됨 (방 코드: ${roomCode})`, 'ok');
    } else {
      connectLocalChannel(roomCode);
      transport = 'local';
      connected = true;
      emitStatus(`🧪 로컬 멀티탭 테스트 모드 (같은 브라우저 탭에서 ${roomCode} 입력 · 외부 접속은 ⚙ Supabase 키 입력)`, 'warn');
    }

    notifyLobbyChange();
    return { ok: true, roomCode, transport };
  }

  async function joinRoom(codeInput, profile) {
    const cleanCode = String(codeInput || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (cleanCode.length !== 4) {
      return { ok: false, reason: 'INVALID_CODE' };
    }

    await leaveRoom(true);
    roomCode = cleanCode;
    isHost = false;
    localSlot = 1;
    inMatch = false;
    lobbySlots = [null, null, null];

    if (isSupabaseConfigured()) {
      const ok = await connectSupabaseChannel(roomCode, false);
      if (!ok) return { ok: false, reason: 'CONNECT_FAILED' };
      transport = 'supabase';
      connected = true;
    } else {
      connectLocalChannel(roomCode);
      transport = 'local';
      connected = true;
    }

    // 방장에게 입장 요청 전송 (최대 3.2초 대기)
    const joinRes = await new Promise((resolve) => {
      pendingJoinResolver = resolve;
      rawSend('lobby_join_req', {
        ver: PROTOCOL_VER,
        charId: profile.charId || 'runner',
        skinId: profile.skinId || 'default',
        skillId: profile.skillId || 'sk_shockwave',
        metaUpgrades: profile.metaUpgrades || {},
        unlockedUpgrades: profile.unlockedUpgrades || null,
        disabledUpgrades: profile.disabledUpgrades || {}
      });
      // 1.1초 뒤 재시도 1회 (모바일 초기 구독 직후 패킷 유실 대비)
      const retryTimer = setTimeout(() => {
        if (pendingJoinResolver === resolve) {
          rawSend('lobby_join_req', {
            ver: PROTOCOL_VER,
            charId: profile.charId || 'runner',
            skinId: profile.skinId || 'default',
            skillId: profile.skillId || 'sk_shockwave',
            metaUpgrades: profile.metaUpgrades || {},
            unlockedUpgrades: profile.unlockedUpgrades || null,
            disabledUpgrades: profile.disabledUpgrades || {}
          });
        }
      }, 1100);
      setTimeout(() => {
        clearTimeout(retryTimer);
        if (pendingJoinResolver === resolve) {
          pendingJoinResolver = null;
          resolve({ ok: false, reason: 'ROOM_NOT_FOUND' });
        }
      }, 3200);
    });

    if (!joinRes || !joinRes.ok) {
      await leaveRoom(true);
      return { ok: false, reason: (joinRes && joinRes.reason) || 'ROOM_NOT_FOUND' };
    }

    localSlot = joinRes.slot;
    lobbyDiff = joinRes.diffId || 'normal';
    lobbySlots = joinRes.slots || [null, null, null];
    emitStatus(
      transport === 'supabase'
        ? `🌐 방 ${roomCode} 입장 완료 (P${localSlot + 1})`
        : `🧪 로컬 테스트 방 ${roomCode} 입장 완료 (P${localSlot + 1})`,
      'ok'
    );
    notifyLobbyChange();
    return { ok: true, roomCode, slot: localSlot, transport };
  }

  function connectSupabaseChannel(code, hostRole) {
    return new Promise((resolve) => {
      const client = getSupaClient();
      if (!client) { resolve(false); return; }

      const ch = client.channel(`neon-room-${code}`, {
        config: {
          broadcast: { self: false, ack: false },
          presence: { key: clientId }
        }
      });

      const events = [
        'lobby_join_req', 'lobby_join_res', 'lobby_state', 'lobby_update',
        'lobby_leave', 'game_start', 'input', 'snap', 'evt'
      ];
      for (const ev of events) {
        ch.on('broadcast', { event: ev }, ({ payload }) => {
          handleIncomingPacket(ev, payload);
        });
      }

      ch.on('presence', { event: 'leave' }, ({ key, leftPresences }) => {
        const leftKey = key || (leftPresences && leftPresences[0] && leftPresences[0].clientId);
        if (leftKey && leftKey !== clientId) {
          handlePeerDisconnectByClientId(leftKey);
        }
      });

      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { ch.unsubscribe(); } catch { /* ignore */ }
          resolve(false);
        }
      }, 6000);

      ch.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          try {
            await ch.track({ clientId, isHost: hostRole, joinedAt: Date.now() });
          } catch {
            // ignore presence track error
          }
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            supaChannel = ch;
            window.addEventListener('beforeunload', handleBeforeUnload);
            resolve(true);
          } else {
            try { ch.unsubscribe(); } catch { /* ignore */ }
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            try { ch.unsubscribe(); } catch { /* ignore */ }
            resolve(false);
          }
        }
      });
    });
  }

  function connectLocalChannel(code) {
    if (localBC) {
      try { localBC.close(); } catch { /* ignore */ }
    }
    localBC = new BroadcastChannel(`neon-survivor-room-${code}`);
    localBC.onmessage = (e) => {
      if (e && e.data) handleIncomingPacket(e.data.event, e.data.payload);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
  }

  function handleBeforeUnload() {
    if (connected) {
      rawSend('lobby_leave', {});
    }
  }

  async function leaveRoom(silent = false) {
    stopHostWatchdog();
    if (connected && !silent) {
      rawSend('lobby_leave', {});
    }
    connected = false;
    inMatch = false;
    currSnap = null;
    snapDirty = false;
    enemyRenderMap.clear();
    pendingFxQueue.length = 0;
    pendingReactQueue.length = 0;
    pendingInputs.length = 0;
    inputSeq = 0;
    lastIx = 0;
    lastIy = 0;
    pendingJoinResolver = null;
    pendingPingResolver = null;

    if (supaChannel) {
      try { await supaChannel.untrack(); } catch { /* ignore */ }
      try { await supaChannel.unsubscribe(); } catch { /* ignore */ }
      supaChannel = null;
    }
    if (localBC) {
      try { localBC.close(); } catch { /* ignore */ }
      localBC = null;
    }
    if (localPresenceTimer) {
      clearInterval(localPresenceTimer);
      localPresenceTimer = null;
    }
    window.removeEventListener('beforeunload', handleBeforeUnload);

    roomCode = '';
    isHost = false;
    localSlot = 0;
    transport = null;
    lobbySlots = [null, null, null];
  }

  // =========================================================
  // 5. 로비 액션 (캐릭터·스킬·준비·난이도·출격)
  // =========================================================
  function updateLocalLobby(patch) {
    if (!connected) return;
    if (isHost) {
      const me = lobbySlots[0];
      if (!me) return;
      if (patch.charId !== undefined) me.charId = patch.charId;
      if (patch.skinId !== undefined) me.skinId = patch.skinId;
      if (patch.skillId !== undefined) me.skillId = patch.skillId;
      if (patch.diffId !== undefined && patch.diffId !== lobbyDiff) {
        lobbyDiff = patch.diffId;
        for (let i = 1; i < lobbySlots.length; i++) {
          if (lobbySlots[i]) lobbySlots[i].ready = false;
        }
      }
      if (patch.metaUpgrades) me.metaUpgrades = patch.metaUpgrades;
      if (patch.unlockedUpgrades) me.unlockedUpgrades = patch.unlockedUpgrades;
      if (patch.disabledUpgrades) me.disabledUpgrades = patch.disabledUpgrades;
      broadcastLobbyState();
      notifyLobbyChange();
    } else {
      rawSend('lobby_update', patch);
    }
  }

  function startMatchAsHost() {
    if (!isHost || !connected) return null;
    const roster = lobbySlots
      .filter(Boolean)
      .map(s => ({
        slot: s.slot,
        clientId: s.clientId,
        name: s.name,
        charId: s.charId,
        skinId: s.skinId || 'default',
        skillId: s.skillId,
        metaUpgrades: s.metaUpgrades || {},
        unlockedUpgrades: s.unlockedUpgrades || null,
        disabledUpgrades: s.disabledUpgrades || {}
      }));

    inMatch = true;
    snapSeq = 0;
    const startPayload = {
      roomCode,
      diffId: lobbyDiff,
      roster: roster.map(r => ({
        slot: r.slot,
        name: r.name,
        charId: r.charId,
        skinId: r.skinId || 'default',
        skillId: r.skillId
      }))
    };
    rawSend('game_start', startPayload);
    return { roomCode, diffId: lobbyDiff, roster };
  }

  // =========================================================
  // 6. 인게임 프로토콜: 엣지 우선 입력(18ms/65ms) / ~18Hz 합승 스냅샷 / 중요 단발 이벤트
  // =========================================================
  function sendInput(dx, dy, skillSlot = null) {
    if (!connected || isHost || !inMatch) return false;
    const now = performance.now();
    // 0.05 단위 양자화로 모바일 터치 미세 떨림에 의한 중복 패킷 차단
    const ix = Math.round(clamp(dx, -1, 1) * 20) * 5;
    const iy = Math.round(clamp(dy, -1, 1) * 20) * 5;
    const key = `${ix},${iy}`;
    const hasSkill = skillSlot !== null && skillSlot !== undefined;

    if (!hasSkill) {
      const elapsed = now - lastInputSentAt;
      const isStop = ix === 0 && iy === 0 && (lastIx !== 0 || lastIy !== 0);
      const isStart = (lastIx === 0 && lastIy === 0) && (ix !== 0 || iy !== 0);
      const isSharpTurn = Math.abs(ix - lastIx) >= 35 || Math.abs(iy - lastIy) >= 35;
      const isUrgent = isStop || isStart || isSharpTurn;
      const minGap = isUrgent ? INPUT_URGENT_MS : INPUT_INTERVAL_MS;

      if (elapsed < minGap) return false;
      if (key === lastInputKey && elapsed < INPUT_KEEPALIVE_MS) return false;
    }

    lastInputSentAt = now;
    lastInputKey = key;
    lastIx = ix;
    lastIy = iy;
    const q = ++inputSeq;
    rawSend('input', { s: localSlot, dx: ix, dy: iy, sk: hasSkill ? skillSlot : null, q, ct: Math.round(now) });
    return true;
  }

  function sendEvent(evt) {
    if (!connected || !inMatch) return;
    rawSend('evt', evt);
  }

  // v6.1: 전투 이펙트·원소 반응을 개별 Broadcast 대신 다음 스냅샷에 정수 압축 합승
  function queueFx(eff) {
    if (!connected || !isHost || !inMatch || !eff) return;
    if (pendingFxQueue.length >= 20) return;
    const tIdx = FX_IDX[eff.type];
    if (tIdx === undefined) return;
    const ownerId = eff.ownerId ?? 0;
    const colIdx = FX_COL_IDX[eff.color] ?? 0;

    if (eff.type === 'slash' || eff.type === 'flame_cone' || eff.type === 'frost_cone') {
      pendingFxQueue.push([tIdx, Math.round(eff.x), Math.round(eff.y), Math.round(eff.r || 80), Math.round((eff.angle || 0) * 100), Math.round((eff.arc || 0.7) * 100), ownerId, colIdx, eff.isEvo ? 1 : 0]);
    } else if (eff.type === 'frost_beam' || eff.type === 'quake_line' || eff.type === 'whip_lash') {
      pendingFxQueue.push([tIdx, Math.round(eff.x1), Math.round(eff.y1), Math.round(eff.x2), Math.round(eff.y2), ownerId, colIdx, eff.isEvo ? 1 : 0, Math.round(eff.r || 26)]);
    } else if (eff.type === 'meteor_drop' || eff.type === 'ion_beam' || eff.type === 'blood_spike') {
      pendingFxQueue.push([tIdx, Math.round(eff.x || 0), Math.round(eff.y || 0), Math.round(eff.r || (eff.type === 'blood_spike' ? 60 : 80)), ownerId, colIdx, eff.isEvo ? 1 : 0]);
    } else if (eff.type === 'lightning' && Array.isArray(eff.points) && eff.points.length >= 2) {
      const flat = [];
      const maxPts = Math.min(eff.points.length, 6);
      for (let i = 0; i < maxPts; i++) {
        flat.push(Math.round(eff.points[i].x), Math.round(eff.points[i].y));
      }
      pendingFxQueue.push([tIdx, ownerId, colIdx, Math.round((eff.width || 2.5) * 10), flat]);
    } else if (eff.type === 'ring' && eff.r && eff.maxR && eff.r > eff.maxR) {
      pendingFxQueue.push([tIdx, Math.round(eff.x || 0), Math.round(eff.y || 0), Math.round(eff.maxR), ownerId, colIdx, Math.round(eff.r)]);
    } else {
      pendingFxQueue.push([tIdx, Math.round(eff.x || 0), Math.round(eff.y || 0), Math.round(eff.maxR || eff.r || 60), ownerId, colIdx]);
    }
  }

  function queueReaction(x, y, reactId) {
    if (!connected || !isHost || !inMatch) return;
    if (pendingReactQueue.length >= 6) return;
    pendingReactQueue.push([Math.round(x), Math.round(y), reactId]);
  }

  function decodeFxTuple(row) {
    if (!Array.isArray(row) || row.length < 5) return null;
    const type = FX_TYPES[row[0]];
    if (!type) return null;
    if (type === 'slash' || type === 'flame_cone' || type === 'frost_cone') {
      const life = type === 'frost_cone' ? 0.40 : 0.24;
      return {
        type, x: row[1], y: row[2], r: row[3], angle: row[4] / 100, arc: row[5] / 100,
        ownerId: row[6], color: FX_COLORS[row[7]] || '#00f0ff', isEvo: !!row[8],
        life, maxLife: life, _localOnly: true
      };
    }
    if (type === 'frost_beam' || type === 'quake_line' || type === 'whip_lash') {
      const life = type === 'quake_line' ? 0.38 : (type === 'whip_lash' ? 0.22 : 0.18);
      return {
        type, x1: row[1], y1: row[2], x2: row[3], y2: row[4],
        ownerId: row[5], color: FX_COLORS[row[6]] || '#67e8f9', isEvo: !!row[7],
        r: row[8] || 26,
        life, maxLife: life, _localOnly: true
      };
    }
    if (type === 'meteor_drop' || type === 'ion_beam' || type === 'blood_spike') {
      const life = type === 'ion_beam' ? 0.38 : (type === 'blood_spike' ? 0.36 : 0.28);
      const defCol = type === 'ion_beam' ? '#38bdf8' : (type === 'blood_spike' ? '#f43f5e' : '#fb923c');
      return {
        type, x: row[1], y: row[2], r: row[3] || (type === 'blood_spike' ? 60 : 80),
        ownerId: row[4], color: FX_COLORS[row[5]] || defCol, isEvo: !!row[6],
        life, maxLife: life, _localOnly: true
      };
    }
    if (type === 'lightning') {
      const flat = row[4] || [];
      const pts = [];
      for (let i = 0; i + 1 < flat.length; i += 2) pts.push({ x: flat[i], y: flat[i + 1] });
      return {
        type, points: pts, ownerId: row[1], color: FX_COLORS[row[2]] || '#38bdf8',
        width: (row[3] || 25) / 10, life: 0.20, maxLife: 0.20, _localOnly: true
      };
    }
    if (type === 'thunder') {
      return {
        type, x: row[1], y: row[2], r: row[3] || 64, maxR: row[3] || 64,
        ownerId: row[4], color: FX_COLORS[row[5]] || '#fef08a',
        life: 0.28, maxLife: 0.28, _localOnly: true
      };
    }
    return {
      type, x: row[1], y: row[2], r: row[6] !== undefined ? row[6] : 14, maxR: row[3],
      ownerId: row[4], color: FX_COLORS[row[5]] || '#00f0ff',
      life: type === 'shockwave' ? 0.38 : 0.28,
      maxLife: type === 'shockwave' ? 0.38 : 0.28,
      _localOnly: true
    };
  }

  function encodeStatusMask(st) {
    if (!st) return 0;
    let m = 0;
    if (st.burn && st.burn.time > 0) m |= 1;
    if (st.poison && st.poison.time > 0) m |= 2;
    if (st.shock && st.shock.time > 0) m |= 4;
    if (st.slow && st.slow > 0) m |= 8;
    if (st.stun && st.stun > 0) m |= 16;
    if (st.mark && st.mark.time > 0) m |= 32;
    return m;
  }

  // 64가지 상태이상 비트마스크 사전 동결 캐시 (클라이언트 Zero-GC)
  const STATUS_MASK_CACHE = Array.from({ length: 64 }, (_, mask) => {
    if (!mask) return EMPTY_STATUS;
    const st = {};
    if (mask & 1) st.burn = Object.freeze({ time: 1 });
    if (mask & 2) st.poison = Object.freeze({ time: 1, stacks: 1 });
    if (mask & 4) st.shock = Object.freeze({ time: 1 });
    if (mask & 8) st.slow = 1;
    if (mask & 16) st.stun = 1;
    if (mask & 32) st.mark = Object.freeze({ time: 1, bonus: 0.25 });
    return Object.freeze(st);
  });

  function decodeStatusMask(mask) {
    return STATUS_MASK_CACHE[mask & 63] || EMPTY_STATUS;
  }

  function minDistSqToPlayers(x, y, activePlayers) {
    let best = Infinity;
    for (let i = 0; i < activePlayers.length; i++) {
      const dx = x - activePlayers[i].x;
      const dy = y - activePlayers[i].y;
      const d2 = dx * dx + dy * dy;
      if (d2 < best) best = d2;
    }
    return best;
  }

  function packSnapshot(state) {
    const biomeIdx = window.GAME_DATA.getBiomeIndexForStage(state.stage);
    const packNow = performance.now();
    const comboRatio = clamp((state.combo ? state.combo.count : 0) / (CONFIG.COMBO_MAX || 50), 0, 1);
    const comboSpd = 1 + comboRatio * (CONFIG.COMBO_MAX_SPD || 0.15);
    const activePlayers = state.players.filter(p => p && !p.disconnected && !p.eliminated);
    const pl = state.players.map(p => {
      let flags = 0;
      if (p.shieldReady) flags |= 1;
      if (p.downed) flags |= 2;
      if (p.eliminated) flags |= 4;
      if (p.disconnected) flags |= 8;
      if ((p.overdriveBurstTimer || 0) > 0) flags |= 16;
      if ((p.skillDashTimer || 0) > 0) flags |= 32;
      const sk = p.activeSkills && p.activeSkills[0];
      // 클라이언트 시계 기준 ackTime = 마지막 입력 클라이언트 타임스탬프 + 방장이 이미 시뮬레이션한 경과 ms
      const ackTime = p.lastInputCt
        ? p.lastInputCt + Math.min(450, Math.max(0, Math.round(packNow - (p.lastInputRecvAt || packNow))))
        : 0;
      const baseSpd = ((p.stats && p.stats.moveSpeed) || CONFIG.PLAYER_BASE_SPEED);
      const effMoveSpd = p._effMoveSpd || (
        (p.skillDashTimer || 0) > 0
          ? Math.max(540, baseSpd * 2.45)
          : baseSpd
            * ((p.skillSpeedTimer || 0) > 0 ? 1.35 : 1.0)
            * ((p.coilSpeedTimer || 0) > 0 ? 1.18 : 1.0)
            * ((p.magnetSpeedTimer || 0) > 0 ? 1.22 : 1.0)
            * ((p.overdriveBurstTimer || 0) > 0 ? 1.25 : 1.0)
            * comboSpd
      );
      return [
        p.id,
        Math.round(p.x),
        Math.round(p.y),
        Math.ceil(p.hp),
        Math.round(p.maxHp),
        flags,
        Math.round((p.downTimer || 0) * 10),
        Math.round((p.reviveProgress || 0) * 10),
        Math.round((p.facingX || 1) * 10),
        Math.round((p.facingY || 0) * 10),
        Math.round((p.invuln || 0) * 10),
        CHAR_IDX[p.charId] ?? 0,
        p.revivingCount || 0,
        sk ? Math.round((sk.cd || 0) * 10) : 0,
        sk ? Math.round((sk.maxCd || 8) * 10) : 80,
        Math.round(effMoveSpd),
        ackTime,
        SKIN_IDX[p.skinId] ?? 0,
        Math.round(p.tempShield || 0)
      ];
    });

    // 거리 우선순위 기반 적 패킹 (160기 초과 시 플레이어 근처 적·보스·엘리트 우선 포함)
    let bossObj = null;
    const en = [];
    const bn = [];
    const nowSnapT = state.elapsed || 0;
    const maxEn = 160;
    let enemyList = state.enemies;
    if (enemyList.length > maxEn && activePlayers.length > 0) {
      const scored = [];
      for (let i = 0; i < enemyList.length; i++) {
        const e = enemyList[i];
        if (e.dead) continue;
        const prio = e.isBoss ? -2e9 : (e.isElite ? -1e9 : minDistSqToPlayers(e.x, e.y, activePlayers));
        scored.push({ e, prio });
      }
      scored.sort((a, b) => a.prio - b.prio);
      enemyList = scored.slice(0, maxEn).map(s => s.e);
    }
    for (let i = 0; i < enemyList.length; i++) {
      const e = enemyList[i];
      if (e.dead) continue;
      if (en.length >= maxEn && !e.isBoss && !e.isElite) continue;
      let eFlags = 0;
      if (e.isBoss) eFlags |= 1;
      if (e.isElite) eFlags |= 2;
      if (e.phase2) eFlags |= 4;
      if (e.isDecoy) eFlags |= 8;
      if (e.hitFlash > 0) eFlags |= 16;
      if ((e.chargeWindup || 0) > 0) eFlags |= 32;
      const row = [
        e.eid || (i + 1),
        ENEMY_IDX[e.type] ?? 0,
        Math.round(e.x),
        Math.round(e.y),
        Math.max(0, Math.min(100, Math.round((e.hp / Math.max(1, e.maxHp)) * 100))),
        e.maxShield > 0 ? Math.max(0, Math.min(100, Math.round(((e.shield || 0) / e.maxShield) * 100))) : 0,
        encodeStatusMask(e.status),
        eFlags,
        Math.round(e.r)
      ];
      if ((e.chargeWindup || 0) > 0) row.push(Math.round((e.chargeAngle || 0) * 100));
      en.push(row);
      if (e.bindGroupId && (e.bindUntil || 0) > nowSnapT) {
        bn.push([e.eid || (i + 1), e.bindGroupId]);
      }
      if (e.isBoss) {
        bossObj = {
          eid: e.eid || (i + 1),
          nm: e.name,
          hp: Math.ceil(e.hp),
          mhp: Math.round(e.maxHp),
          sh: Math.ceil(e.shield || 0),
          msh: Math.round(e.maxShield || 0),
          p2: e.phase2 ? 1 : 0,
          ph: e.phase || (e.phase3 ? 3 : (e.phase2 ? 2 : 1)),
          mph: e.maxPhase || (e.isHiddenBoss ? 3 : (e.isFinal ? 2 : 1)),
          fn: e.isFinal ? 1 : 0,
          hd: e.isHiddenBoss ? 1 : 0,
          sat: e.hasSatellites ? Math.round((e.satAngle || 0) * 100) : null,
          satC: e.satelliteCount || 4,
          col: e.color
        };
      }
    }

    // 플레이어별 균등 탄환 슬롯 보장 (P1 폭딜 시에도 P2/P3 탄환 누락 방지)
    const getBulletVariant = (b) => {
      if (b.isFinisher || b.isGlacierShard) return 3;
      if (b.isSoulScythe || b.isMagnetDisc || b.isTripleRepeater || b.source === 'evo_killchain_revolver') return 2;
      return b.isEvo ? 1 : 0;
    };
    const packBulletRow = (b, oid) => [
      Math.round(b.x), Math.round(b.y),
      Math.round(b.vx), Math.round(b.vy),
      Math.round(b.r * 10),
      BULLET_IDX[b.kind] ?? 0,
      oid,
      getBulletVariant(b)
    ];
    const bl = [];
    const maxBl = 100;
    const activeCount = Math.max(1, state.players.filter(p => p && !p.disconnected).length);
    const perOwnerQuota = Math.floor(maxBl / activeCount);
    const ownerCounts = [0, 0, 0];
    const overflowBullets = [];
    for (let i = 0; i < state.bullets.length; i++) {
      const b = state.bullets[i];
      const oid = (b.ownerId >= 0 && b.ownerId < 3) ? b.ownerId : 0;
      if (ownerCounts[oid] < perOwnerQuota) {
        ownerCounts[oid]++;
        bl.push(packBulletRow(b, oid));
      } else if (overflowBullets.length < maxBl) {
        overflowBullets.push(b);
      }
    }
    for (let i = 0; i < overflowBullets.length && bl.length < maxBl; i++) {
      const b = overflowBullets[i];
      bl.push(packBulletRow(b, b.ownerId ?? 0));
    }

    // 거리 우선순위 기반 적 탄환 패킹 (참가자 코앞 탄막 누락 방지)
    const eb = [];
    const maxEb = 140;
    let ebList = state.eBullets;
    if (ebList.length > maxEb && activePlayers.length > 0) {
      const scored = ebList.map(b => ({ b, d2: minDistSqToPlayers(b.x, b.y, activePlayers) }));
      scored.sort((a, b) => a.d2 - b.d2);
      ebList = scored.slice(0, maxEb).map(s => s.b);
    }
    const ebLen = Math.min(ebList.length, maxEb);
    for (let i = 0; i < ebLen; i++) {
      const b = ebList[i];
      eb.push([
        Math.round(b.x), Math.round(b.y),
        Math.round(b.vx), Math.round(b.vy),
        Math.round(b.r * 10),
        EBCOL_IDX[b.color] ?? 0
      ]);
    }

    const zn = [];
    for (let i = 0; i < state.zones.length; i++) {
      const z = state.zones[i];
      zn.push([
        Math.round(z.x), Math.round(z.y), Math.round(z.r),
        ZONE_IDX[z.type] ?? 0, Math.round(z.life * 10), z.ownerId ?? 0, 0
      ]);
    }
    for (let i = 0; i < state.blackholes.length; i++) {
      const bh = state.blackholes[i];
      zn.push([
        Math.round(bh.x), Math.round(bh.y), Math.round(bh.pullR),
        ZONE_IDX.blackhole, Math.round(bh.r), bh.ownerId ?? 0, bh.isPhantomDecoy ? 2 : (bh.isEvo ? 1 : 0)
      ]);
    }

    // 소환수 & 설치물 통합 압축 배열 (0:기본, 1:A분기, 2:B분기)
    const sm = [];
    for (let pi = 0; pi < state.players.length; pi++) {
      const p = state.players[pi];
      if (!p || p.disconnected || p.eliminated) continue;
      const ev = p.evolutions || {};
      const droneBr = ev.evo_swarm ? 1 : (ev.evo_guardian_drone ? 2 : 0);
      const wispBr = ev.evo_blizzard ? 1 : (ev.evo_aurora_wisp ? 2 : 0);
      const sentBr = ev.evo_hyper_sentinel ? 1 : (ev.evo_fever_reactor ? 2 : 0);
      const cloneBr = ev.evo_mirror ? 1 : (ev.evo_phantom_decoy ? 2 : 0);
      const pylonBr = ev.evo_fortress ? 1 : (ev.evo_arc_tether ? 2 : 0);
      for (const d of (p.drones || [])) sm.push([Math.round(d.x), Math.round(d.y), SUMMON_IDX.drone, p.id, droneBr, Math.round((d.angle || 0) * 10)]);
      for (const w of (p.wisps || [])) sm.push([Math.round(w.x), Math.round(w.y), SUMMON_IDX.wisp, p.id, wispBr, 0]);
      for (const sn of (p.sentinels || [])) sm.push([Math.round(sn.x), Math.round(sn.y), SUMMON_IDX.sentinel, p.id, sentBr, Math.round((sn.angle || 0) * 10)]);
      for (const bt of (p.bats || [])) sm.push([Math.round(bt.x), Math.round(bt.y), bt.isBehemoth ? SUMMON_IDX.behemoth : SUMMON_IDX.bat, p.id, bt.isBehemoth ? 2 : (ev.evo_vampire_swarm ? 1 : 0), Math.round((bt.angle || 0) * 10)]);
      for (const cl of (p.clones || [])) sm.push([Math.round(cl.x), Math.round(cl.y), SUMMON_IDX.clone, p.id, cloneBr, 0]);
      for (const orb of (p.orbitals || [])) sm.push([Math.round(orb.x), Math.round(orb.y), SUMMON_IDX.orbital, p.id, orb.isEvo ? 1 : 0, Math.round((orb.angle || 0) * 10), Math.round(orb.r)]);
      for (const py of (p.pylons || [])) sm.push([Math.round(py.x), Math.round(py.y), SUMMON_IDX.pylon, p.id, pylonBr, Math.round(py.linkR || 260), Math.round(py.r || 10)]);
    }
    for (const tr of (state.turrets || [])) {
      const trType = tr.isTacticalBeacon ? SUMMON_IDX.beacon : SUMMON_IDX.turret;
      const trBr = tr.isEvo ? 1 : (tr.isTacticalBeacon ? 2 : 0);
      sm.push([Math.round(tr.x), Math.round(tr.y), trType, tr.ownerId ?? 0, trBr, 0]);
    }

    const bm = [];
    for (const b of (state.beams || [])) {
      bm.push([
        Math.round(b.x1), Math.round(b.y1), Math.round(b.x2), Math.round(b.y2),
        Math.round(b.width), Math.round(b.life * 10), Math.round(b.maxLife * 10),
        b.ownerId ?? 0, b.isEvo ? 1 : 0, FX_COL_IDX[b.color] ?? 0
      ]);
    }

    const nextSeq = ++snapSeq;
    const includeLowFreq = (nextSeq % 3 === 1);

    const hz = [];
    for (const h of (state.bossHazards || [])) {
      if (h.type === 'meteor') hz.push([HZ_IDX.meteor, Math.round(h.x), Math.round(h.y), Math.round(h.r), Math.round(h.telegraph * 10), Math.round(h.maxTelegraph * 10)]);
      else if (h.type === 'sniper') hz.push([HZ_IDX.sniper, Math.round(h.x1), Math.round(h.y1), Math.round(h.x2), Math.round(h.y2), h.fired ? 1 : 0]);
      else if (h.type === 'void_well') hz.push([HZ_IDX.void_well, Math.round(h.x), Math.round(h.y), Math.round(h.r)]);
      else if (h.type === 'rot_laser') hz.push([HZ_IDX.rot_laser, Math.round(h.x), Math.round(h.y), Math.round(h.angle * 100), h.arms, Math.round(h.len), Math.round(h.telegraph * 10)]);
    }
    for (const h of (state.biomeHazards || [])) {
      if (h.type === 'volt_strike') hz.push([HZ_IDX.volt_strike, Math.round(h.x), Math.round(h.y), Math.round(h.r), Math.round(h.telegraph * 10), Math.round(h.maxTelegraph * 10)]);
      else if (h.type === 'toxic_mist') hz.push([HZ_IDX.toxic_mist, Math.round(h.x), Math.round(h.y), Math.round(h.r), Math.round(h.life * 10)]);
      else if (h.type === 'grav_ripple') hz.push([HZ_IDX.grav_ripple, Math.round(h.x), Math.round(h.y), Math.round(h.r), Math.round(h.life * 10)]);
    }

    const snap = {
      seq: nextSeq,
      md: state.mode === 'playing' ? 0 : (state.mode === 'coop_levelup' ? 1 : (state.mode === 'coop_relic' ? 2 : 3)),
      t: Math.round(state.elapsed * 10),
      st: state.stage,
      lv: state.level,
      xp: Math.floor(state.xp),
      xn: Math.round(state.xpNext),
      kl: state.kills,
      bd: state.bossesDefeated || 0,
      bi: biomeIdx,
      cb: state.combo ? state.combo.count : 0,
      ts: Math.round((state.timeStopTimer || 0) * 10),
      fv: [Math.round(state.fever ? state.fever.gauge : 0), Math.round((state.fever ? state.fever.active : 0) * 10)],
      pl, en, bs: bossObj,
      ba: state.bossArena && state.bossArena.active ? [Math.round(state.bossArena.x), Math.round(state.bossArena.y), Math.round(state.bossArena.r)] : null,
      bl, eb, zn, sm, bm, hz
    };
    if (bn.length > 0) snap.bn = bn;

    // 저빈도 정적/픽업 엔티티는 ~6Hz(매 3스냅샷) 전송으로 대역폭 절감
    if (includeLowFreq) {
      snap.fo = state.fieldObjects.map(f => [
        FO_IDX[f.type] ?? 0, Math.round(f.x), Math.round(f.y),
        Math.round(f.progress * 10), Math.round(f.required * 10)
      ]);
      snap.ch = state.chests.map(c => [Math.round(c.x), Math.round(c.y)]);
      snap.pk = state.pickups.map(p => [Math.round(p.x), Math.round(p.y), PK_IDX[p.type] ?? 0]);
      const gm = [];
      const maxGm = 80;
      let gemList = state.gems;
      if (gemList.length > maxGm && activePlayers.length > 0) {
        const scored = gemList.map(g => ({ g, d2: minDistSqToPlayers(g.x, g.y, activePlayers) }));
        scored.sort((a, b) => a.d2 - b.d2);
        gemList = scored.slice(0, maxGm).map(s => s.g);
      }
      const gmLen = Math.min(gemList.length, maxGm);
      for (let i = 0; i < gmLen; i++) {
        const g = gemList[i];
        const tier = g.color === '#ffd166' ? 2 : (g.color === '#f472b6' ? 1 : 0);
        gm.push([Math.round(g.x), Math.round(g.y), tier]);
      }
      snap.gm = gm;
    }

    if (pendingFxQueue.length > 0) snap.fx = pendingFxQueue.splice(0, 10);
    if (pendingReactQueue.length > 0) snap.rx = pendingReactQueue.splice(0, 6);
    return snap;
  }

  function sendSnapshotIfDue(state) {
    if (!connected || !isHost || !inMatch) return;
    if (state.mode !== 'playing') return; // 레벨업·유물 선택 중 스냅샷 중단
    const now = performance.now();
    if (now - lastSnapSentAt < SNAP_INTERVAL_MS) return;
    lastSnapSentAt = now;
    rawSend('snap', packSnapshot(state));
  }

  // =========================================================
  // 7. 클라이언트 Zero-GC 객체 풀 + 60fps 지수 Lerp & 로컬 예측 이동
  // =========================================================
  const BULLET_COLOR_MAP = {
    pulse: '#00f0ff', minigun: '#ffd166', homing: '#ff6b8b', cluster: '#ffd166',
    shrapnel: '#fb923c', lance: '#f43f5e', icicle: '#67e8f9', solar_flare: '#fde047',
    plague_needle: '#4ade80', turret: '#60a5fa', ignis: '#fb923c',
    boomerang: '#38bdf8', rail: '#fde047', ricochet: '#00f0ff', revolver: '#34d399',
    flux_split: '#67e8f9', katana_wave: '#38bdf8', solar_javelin: '#fbbf24',
    soul_scythe: '#ff2a85', reflected: '#fef08a', blood_wave: '#f43f5e'
  };

  function clampToBossArena(state, x, y, r) {
    const ba = state.bossArena;
    if (!ba || !ba.active) return { x, y };
    const dx = x - ba.x;
    const dy = y - ba.y;
    const maxD = Math.max(20, ba.r - r - 4);
    const d2 = dx * dx + dy * dy;
    if (d2 > maxD * maxD) {
      const d = Math.sqrt(d2) || 1;
      return { x: ba.x + (dx / d) * maxD, y: ba.y + (dy / d) * maxD };
    }
    return { x, y };
  }

  function ingestSnapshot(state, snap) {
    if (snap.md !== undefined && handlers.onSnapshotModeSync) {
      handlers.onSnapshotModeSync(snap.md);
    }
    state.elapsed = snap.t / 10;
    state.stage = snap.st;
    state.level = snap.lv;
    state.xp = snap.xp;
    state.xpNext = Math.max(1, snap.xn);
    state.kills = snap.kl;
    if (snap.bd !== undefined) state.bossesDefeated = snap.bd;
    state.biome = BIOMES[snap.bi] || BIOMES[0];
    state.combo.count = snap.cb || 0;
    state.timeStopTimer = (snap.ts || 0) / 10;
    if (snap.fv) {
      state.fever.gauge = snap.fv[0] || 0;
      state.fever.active = (snap.fv[1] || 0) / 10;
    }

    // 1) 플레이어 목표 좌표(_tx, _ty) 및 상태 갱신
    for (const row of (snap.pl || [])) {
      const id = row[0];
      const p = state.players.find(pl => pl.id === id);
      if (!p) continue;
      p._tx = row[1];
      p._ty = row[2];
      if (!p._netInit) {
        p.x = row[1];
        p.y = row[2];
        p._netInit = true;
      }
      p.hp = row[3];
      p.maxHp = row[4];
      const flags = row[5];
      p.shieldReady = !!(flags & 1);
      p.downed = !!(flags & 2);
      p.eliminated = !!(flags & 4);
      p.disconnected = !!(flags & 8);
      p.overdriveBurstTimer = (flags & 16) ? 0.2 : 0;
      p._netDashing = !!(flags & 32);
      p.downTimer = row[6] / 10;
      p.reviveProgress = row[7] / 10;
      if (id !== state.localPlayerId) {
        p.facingX = row[8] / 10;
        p.facingY = row[9] / 10;
      }
      p.invuln = row[10] / 10;
      p.charId = NET_TABLES.chars[row[11]] || p.charId;
      if (row[17] !== undefined && NET_TABLES.skins) {
        p.skinId = NET_TABLES.skins[row[17]] || p.skinId || 'default';
      }
      if (row[18] !== undefined) p.tempShield = row[18] || 0;
      p.revivingCount = row[12] || 0;
      if (p.activeSkills && p.activeSkills[0]) {
        p.activeSkills[0].cd = (row[13] || 0) / 10;
        p.activeSkills[0].maxCd = Math.max(1, (row[14] || 80) / 10);
      }
      p._moveSpd = row[15] || CONFIG.PLAYER_BASE_SPEED;
      // v6.3: 로컬 플레이어 미확인 입력 리플레이 보정 (과거 좌표 역견인 브레이크 제거)
      if (id === state.localPlayerId) {
        const ackTime = row[16] || 0;
        let rx = row[1];
        let ry = row[2];
        if (pendingInputs.length > 0) {
          if (ackTime > 0) {
            let keepIdx = 0;
            while (keepIdx < pendingInputs.length && pendingInputs[keepIdx].t <= ackTime) {
              keepIdx++;
            }
            if (keepIdx > 0) pendingInputs.splice(0, keepIdx);
          }
          if (!p._netDashing) {
            const fSpd = state.fever && state.fever.active > 0 ? 1.18 : 1.0;
            const spd = p._moveSpd * fSpd;
            const isIce = state.biome && state.biome.gimmick === 'ice_slide';
            let rvx = p._iceVx || 0;
            let rvy = p._iceVy || 0;
            for (let k = 0; k < pendingInputs.length; k++) {
              const inp = pendingInputs[k];
              let vx = inp.dx * spd;
              let vy = inp.dy * spd;
              if (isIce) {
                const sm = Math.min(1, inp.dt * 5.2);
                rvx += (vx - rvx) * sm;
                rvy += (vy - rvy) * sm;
                vx = rvx; vy = rvy;
              }
              rx = clamp(rx + vx * inp.dt, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8);
              ry = clamp(ry + vy * inp.dt, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8);
              const clamped = clampToBossArena(state, rx, ry, p.r);
              rx = clamped.x; ry = clamped.y;
            }
          }
        }
        p._predX = rx;
        p._predY = ry;
      }
      p.drones.length = 0;
      p.wisps.length = 0;
      if (p.sentinels) p.sentinels.length = 0;
      if (p.bats) p.bats.length = 0;
      p.clones.length = 0;
      p.orbitals.length = 0;
      p.pylons.length = 0;
    }

    // 2) 적 객체 풀 재사용(Zero-GC) + 사라진 적 로컬 사망 감지
    seenEids.clear();
    const bossMeta = snap.bs;
    const nextEnemies = [];
    for (const row of (snap.en || [])) {
      const eid = row[0];
      seenEids.add(eid);
      const typeKey = NET_TABLES.enemies[row[1]] || 'basic';
      const def = ENEMIES[typeKey] || ENEMIES.basic;
      const eFlags = row[7];
      const isBoss = !!(eFlags & 1);
      let eObj = enemyRenderMap.get(eid);

      if (!eObj) {
        eObj = {
          eid,
          type: typeKey,
          x: row[2], y: row[3],
          _tx: row[2], _ty: row[3],
          r: row[8] || def.r,
          hp: isBoss && bossMeta ? bossMeta.hp : row[4],
          maxHp: isBoss && bossMeta ? bossMeta.mhp : 100,
          shield: isBoss && bossMeta ? bossMeta.sh : row[5],
          maxShield: isBoss && bossMeta ? bossMeta.msh : (row[5] > 0 ? 100 : 0),
          color: isBoss && bossMeta ? bossMeta.col : (eFlags & 8 ? 'rgba(192, 132, 252, 0.72)' : def.color),
          shape: def.shape || 'circle',
          isBoss,
          isElite: !!(eFlags & 2),
          phase2: !!(eFlags & 4) || (isBoss && bossMeta && (bossMeta.ph || 1) >= 2),
          phase3: !!(isBoss && bossMeta && (bossMeta.ph || 1) >= 3),
          phase: isBoss && bossMeta ? (bossMeta.ph || 1) : 1,
          maxPhase: isBoss && bossMeta ? (bossMeta.mph || 1) : 1,
          isDecoy: !!(eFlags & 8),
          hitFlash: (eFlags & 16) ? 0.1 : 0,
          hitScale: 1,
          chargeWindup: (eFlags & 32) ? 0.3 : 0,
          chargeAngle: row[9] !== undefined ? row[9] / 100 : 0,
          status: decodeStatusMask(row[6]),
          name: isBoss && bossMeta ? bossMeta.nm : def.name,
          isFinal: !!(isBoss && bossMeta && bossMeta.fn),
          isHiddenBoss: !!(isBoss && bossMeta && bossMeta.hd),
          hasSatellites: !!(isBoss && bossMeta && bossMeta.sat !== null),
          satelliteCount: isBoss && bossMeta ? (bossMeta.satC || 4) : 4,
          _satA: isBoss && bossMeta && bossMeta.sat !== null ? bossMeta.sat / 100 : 0,
          satellites: isBoss && bossMeta && bossMeta.sat !== null
            ? Array.from({ length: bossMeta.satC || 4 }, () => ({ x: 0, y: 0, r: 10 }))
            : []
        };
        enemyRenderMap.set(eid, eObj);
      } else {
        eObj._tx = row[2];
        eObj._ty = row[3];
        eObj.r = row[8] || def.r;
        eObj.hp = isBoss && bossMeta ? bossMeta.hp : row[4];
        eObj.maxHp = isBoss && bossMeta ? bossMeta.mhp : 100;
        eObj.shield = isBoss && bossMeta ? bossMeta.sh : row[5];
        eObj.maxShield = isBoss && bossMeta ? bossMeta.msh : (row[5] > 0 ? 100 : 0);
        eObj.phase2 = !!(eFlags & 4) || (isBoss && bossMeta && (bossMeta.ph || 1) >= 2);
        eObj.phase3 = !!(isBoss && bossMeta && (bossMeta.ph || 1) >= 3);
        if (isBoss && bossMeta) {
          eObj.phase = bossMeta.ph || 1;
          eObj.maxPhase = bossMeta.mph || 1;
          eObj.isHiddenBoss = !!bossMeta.hd;
          eObj.color = bossMeta.col || eObj.color;
          eObj.hasSatellites = bossMeta.sat !== null;
          eObj.satelliteCount = bossMeta.satC || 4;
          if (eObj.hasSatellites && (!eObj.satellites || eObj.satellites.length !== eObj.satelliteCount)) {
            eObj.satellites = Array.from({ length: eObj.satelliteCount }, () => ({ x: 0, y: 0, r: 10 }));
          }
        }
        eObj.hitFlash = (eFlags & 16) ? 0.1 : 0;
        eObj.chargeWindup = (eFlags & 32) ? 0.3 : 0;
        if (row[9] !== undefined) eObj.chargeAngle = row[9] / 100;
        eObj.status = decodeStatusMask(row[6]);
        if (isBoss && bossMeta && bossMeta.sat !== null) {
          eObj._satA = bossMeta.sat / 100;
        }
      }
      if (eObj.bindUntil && eObj.bindUntil < state.elapsed) {
        eObj.bindGroupId = 0;
        eObj.bindUntil = 0;
      }
      nextEnemies.push(eObj);
    }

    if (snap.bn) {
      for (let i = 0; i < snap.bn.length; i++) {
        const pair = snap.bn[i];
        const be = enemyRenderMap.get(pair[0]);
        if (be) {
          be.bindGroupId = pair[1];
          be.bindUntil = state.elapsed + 0.35;
        }
      }
    }

    // 직전 스냅샷에 있다가 사라진 적 -> 로컬 사망 이펙트 자동 트리거 (트래픽 0)
    // 단, 160기 컷오프 경계 이탈에 의한 팬텀 폭발 방지를 위해 저체력/보스/근접 적만 처리
    const localP = state.players.find(pl => pl && pl.id === state.localPlayerId);
    let deathBurstCap = 8;
    for (const [eid, oldEnemy] of enemyRenderMap) {
      if (!seenEids.has(eid)) {
        enemyRenderMap.delete(eid);
        if (!oldEnemy.isDecoy && deathBurstCap > 0 && handlers.onLocalEnemyRemoved) {
          const nearLocal = localP && ((oldEnemy.x - localP.x) * (oldEnemy.x - localP.x) + (oldEnemy.y - localP.y) * (oldEnemy.y - localP.y) <= 560 * 560);
          const lowHp = oldEnemy.isBoss || (oldEnemy.hp / Math.max(1, oldEnemy.maxHp)) <= 0.45;
          if (nearLocal || lowHp) {
            deathBurstCap--;
            handlers.onLocalEnemyRemoved(oldEnemy);
          }
        }
      }
    }

    state.enemies = nextEnemies;
    state.bossArena = snap.ba ? { x: snap.ba[0], y: snap.ba[1], r: snap.ba[2], active: true } : null;

    // 3) 투사체 인플레이스 재사용 파싱 (Zero-GC · 매 60fps는 위치 덧셈만 수행)
    const blRows = snap.bl || [];
    const blArr = state.bullets;
    for (let i = 0; i < blRows.length; i++) {
      const r = blRows[i];
      const kind = NET_TABLES.bulletKinds[r[5]] || 'pulse';
      const bVar = r[7] || 0;
      const isEvo = bVar > 0;
      const color = kind === 'drone' ? (isEvo ? '#ffd166' : '#c084fc')
        : (kind === 'lance' ? (isEvo ? '#fb7185' : '#f43f5e')
        : (kind === 'icicle' ? (isEvo ? '#e0f2fe' : '#67e8f9')
        : (kind === 'boomerang' ? (bVar === 2 ? '#34d399' : (isEvo ? '#ffd166' : '#38bdf8'))
        : (kind === 'soul_scythe' ? '#ff2a85'
        : (kind === 'photon_arrow' ? (isEvo ? '#67e8f9' : '#34d399')
        : (kind === 'katana_wave' ? (isEvo ? '#e879f9' : '#38bdf8')
        : (kind === 'revolver' ? (bVar === 3 ? '#fde047' : (bVar === 2 ? '#f472b6' : '#34d399'))
        : (kind === 'rail' ? (bVar === 2 ? '#34d399' : (isEvo ? '#fff5cc' : '#fde047'))
        : (BULLET_COLOR_MAP[kind] || '#00f0ff')))))))));
      let obj = blArr[i];
      if (!obj) { obj = {}; blArr[i] = obj; }
      obj.x = r[0]; obj.y = r[1]; obj.vx = r[2]; obj.vy = r[3];
      obj.r = r[4] / 10; obj.kind = kind; obj.ownerId = r[6]; obj.isEvo = isEvo; obj.color = color;
      obj.isFinisher = (bVar === 3 && kind === 'revolver');
      obj.isGlacierShard = (bVar === 3 && kind === 'icicle');
    }
    blArr.length = blRows.length;

    const ebRows = snap.eb || [];
    const ebArr = state.eBullets;
    for (let i = 0; i < ebRows.length; i++) {
      const r = ebRows[i];
      let obj = ebArr[i];
      if (!obj) { obj = {}; ebArr[i] = obj; }
      obj.x = r[0]; obj.y = r[1]; obj.vx = r[2]; obj.vy = r[3];
      obj.r = r[4] / 10; obj.color = NET_TABLES.ebColors[r[5]] || '#ff2a85';
    }
    ebArr.length = ebRows.length;

    // 4) 장판 & 블랙홀
    state.zones.length = 0;
    state.blackholes.length = 0;
    for (const r of (snap.zn || [])) {
      const zType = NET_TABLES.zoneTypes[r[3]] || 'hellfire';
      if (zType === 'blackhole') {
        const bhBr = r[6] || 0;
        state.blackholes.push({ x: r[0], y: r[1], pullR: r[2], r: r[4], ownerId: r[5], isEvo: bhBr > 0, isPhantomDecoy: bhBr === 2 });
      } else {
        state.zones.push({ x: r[0], y: r[1], r: r[2], type: zType, life: r[4] / 10, ownerId: r[5] });
      }
    }

    // 5) 소환수 & 설치물
    state.turrets.length = 0;
    for (const r of (snap.sm || [])) {
      const sType = NET_TABLES.summonTypes[r[2]];
      const ownerId = r[3];
      const br = r[4] || 0;
      const isEvo = br === 1;
      const owner = state.players.find(pl => pl.id === ownerId);
      if (sType === 'drone' && owner) owner.drones.push({ x: r[0], y: r[1], angle: (r[5] || 0) / 10, isEvo: br > 0, isGuardian: br === 2, ownerId });
      else if (sType === 'wisp' && owner) owner.wisps.push({ x: r[0], y: r[1], isEvo: br > 0, isAurora: br === 2, ownerId });
      else if (sType === 'sentinel' && owner) {
        if (!owner.sentinels) owner.sentinels = [];
        owner.sentinels.push({ x: r[0], y: r[1], angle: (r[5] || 0) / 10, isEvo: br > 0, isReactor: br === 2, ownerId });
      }
      else if ((sType === 'bat' || sType === 'behemoth') && owner) {
        if (!owner.bats) owner.bats = [];
        const isBeh = sType === 'behemoth' || br === 2;
        owner.bats.push({ x: r[0], y: r[1], angle: (r[5] || 0) / 10, isEvo: isEvo && !isBeh, isBehemoth: isBeh, ownerId });
      }
      else if (sType === 'clone' && owner) owner.clones.push({ x: r[0], y: r[1], isEvo, isPhantomDecoy: br === 2, ownerId });
      else if (sType === 'orbital' && owner) owner.orbitals.push({ x: r[0], y: r[1], angle: (r[5] || 0) / 10, r: r[6] || 9, isEvo: br > 0, ownerId });
      else if (sType === 'pylon' && owner) owner.pylons.push({ x: r[0], y: r[1], linkR: r[5] || 260, r: r[6] || 10, isEvo: isEvo, isTether: br === 2, ownerId });
      else if (sType === 'turret' || sType === 'beacon') {
        const isBeacon = sType === 'beacon' || br === 2;
        state.turrets.push({ x: r[0], y: r[1], isEvo: isEvo && !isBeacon, isTacticalBeacon: isBeacon, ownerId });
      }
    }

    const bmRows = snap.bm || [];
    const bmArr = state.beams;
    for (let i = 0; i < bmRows.length; i++) {
      const r = bmRows[i];
      let obj = bmArr[i];
      if (!obj) { obj = {}; bmArr[i] = obj; }
      obj.x1 = r[0]; obj.y1 = r[1]; obj.x2 = r[2]; obj.y2 = r[3];
      obj.width = r[4]; obj.life = r[5] / 10; obj.maxLife = Math.max(0.1, r[6] / 10);
      obj.ownerId = r[7]; obj.isEvo = !!r[8];
      obj.color = r[9] !== undefined ? (FX_COLORS[r[9]] || undefined) : undefined;
    }
    bmArr.length = bmRows.length;

    if (snap.fo !== undefined) {
      state.fieldObjects = snap.fo.map(r => ({
        type: NET_TABLES.fieldObjTypes[r[0]] || 'supply_pod',
        x: r[1], y: r[2], r: 56, progress: r[3] / 10, required: Math.max(0.1, r[4] / 10)
      }));
    }
    if (snap.ch !== undefined) {
      state.chests = snap.ch.map(r => ({ x: r[0], y: r[1], r: 17, bob: state.elapsed * 5 }));
    }
    if (snap.pk !== undefined) {
      state.pickups = snap.pk.map(r => ({ x: r[0], y: r[1], r: 10, type: NET_TABLES.pickupTypes[r[2]] || 'heal' }));
    }
    if (snap.gm !== undefined) {
      const gmRows = snap.gm;
      const gmArr = state.gems;
      for (let i = 0; i < gmRows.length; i++) {
        const r = gmRows[i];
        let obj = gmArr[i];
        if (!obj) { obj = {}; gmArr[i] = obj; }
        obj.x = r[0]; obj.y = r[1];
        obj.r = r[2] > 0 ? 6 : 4.5;
        obj.color = r[2] === 2 ? '#ffd166' : (r[2] === 1 ? '#f472b6' : '#00f0ff');
      }
      gmArr.length = gmRows.length;
    }

    state.bossHazards.length = 0;
    state.biomeHazards.length = 0;
    for (const r of (snap.hz || [])) {
      const ht = NET_TABLES.hazardTypes[r[0]];
      if (ht === 'meteor') state.bossHazards.push({ type: 'meteor', x: r[1], y: r[2], r: r[3], telegraph: r[4] / 10, maxTelegraph: Math.max(0.1, r[5] / 10) });
      else if (ht === 'sniper') state.bossHazards.push({ type: 'sniper', x1: r[1], y1: r[2], x2: r[3], y2: r[4], fired: !!r[5] });
      else if (ht === 'void_well') state.bossHazards.push({ type: 'void_well', x: r[1], y: r[2], r: r[3] });
      else if (ht === 'rot_laser') state.bossHazards.push({ type: 'rot_laser', x: r[1], y: r[2], angle: r[3] / 100, arms: r[4], len: r[5], telegraph: r[6] / 10 });
      else if (ht === 'volt_strike') state.biomeHazards.push({ type: 'volt_strike', x: r[1], y: r[2], r: r[3], telegraph: r[4] / 10, maxTelegraph: Math.max(0.1, r[5] / 10) });
      else if (ht === 'toxic_mist') state.biomeHazards.push({ type: 'toxic_mist', x: r[1], y: r[2], r: r[3], life: r[4] / 10 });
      else if (ht === 'grav_ripple') state.biomeHazards.push({ type: 'grav_ripple', x: r[1], y: r[2], r: r[3], life: r[4] / 10 });
    }

    // 6) 스냅샷에 합승된 압축 전투 이펙트·원소 반응 1회 재생
    if (snap.fx && handlers.onSnapshotFx) {
      for (let i = 0; i < snap.fx.length; i++) {
        const ef = decodeFxTuple(snap.fx[i]);
        if (ef) handlers.onSnapshotFx(ef);
      }
    }
    if (snap.rx && handlers.onSnapshotReaction) {
      for (let i = 0; i < snap.rx.length; i++) {
        const rx = snap.rx[i];
        handlers.onSnapshotReaction(rx[0], rx[1], rx[2]);
      }
    }
  }

  function stepClientInterpolation(state, dt, localMove = null) {
    if (!currSnap) return false;
    if (snapDirty) {
      snapDirty = false;
      ingestSnapshot(state, currSnap);
    }

    const kOther = 1 - Math.exp(-18 * dt);
    const kReconcile = 1 - Math.exp(-7 * dt);
    const feverSpd = state.fever && state.fever.active > 0 ? 1.18 : 1.0;
    const nowMs = performance.now();

    // 1) 플레이어 60fps 부드러운 지수 보간 + 로컬 본인 무지연 예측/리플레이 보정
    for (let i = 0; i < state.players.length; i++) {
      const p = state.players[i];
      if (!p || p.disconnected || p.eliminated || p._tx === undefined) continue;
      const prevX = p.x;
      const prevY = p.y;

      if (p.id === state.localPlayerId && !p.downed && localMove) {
        if (localMove.dx !== 0 || localMove.dy !== 0) {
          const len = Math.hypot(localMove.dx, localMove.dy) || 1;
          p.facingX = localMove.dx / len;
          p.facingY = localMove.dy / len;
        }
        const spd = (p._moveSpd || CONFIG.PLAYER_BASE_SPEED) * feverSpd;
        const targetVx = localMove.dx * spd;
        const targetVy = localMove.dy * spd;
        const isIce = state.biome && state.biome.gimmick === 'ice_slide';
        let predVx = targetVx;
        let predVy = targetVy;
        if (isIce) {
          const smooth = Math.min(1, dt * 5.2);
          p._iceVx = (p._iceVx || 0) + (targetVx - (p._iceVx || 0)) * smooth;
          p._iceVy = (p._iceVy || 0) + (targetVy - (p._iceVy || 0)) * smooth;
          predVx = p._iceVx;
          predVy = p._iceVy;
        } else {
          p._iceVx = targetVx;
          p._iceVy = targetVy;
        }
        const stepX = predVx * dt;
        const stepY = predVy * dt;
        const clampedNext = clampToBossArena(
          state,
          clamp(p.x + stepX, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8),
          clamp(p.y + stepY, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8),
          p.r
        );
        p.x = clampedNext.x;
        p.y = clampedNext.y;

        // 미확인 입력 히스토리 기록 + 리플레이 예측 기준점(_predX, _predY) 동시 전진
        if (pendingInputs.length >= 42) pendingInputs.shift();
        pendingInputs.push({ t: nowMs, dx: localMove.dx, dy: localMove.dy, dt });
        if (p._predX === undefined) { p._predX = p._tx; p._predY = p._ty; }
        const clampedPred = clampToBossArena(
          state,
          clamp(p._predX + stepX, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8),
          clamp(p._predY + stepY, p.r + 8, CONFIG.WORLD_SIZE - p.r - 8),
          p.r
        );
        p._predX = clampedPred.x;
        p._predY = clampedPred.y;

        const dxErr = p._predX - p.x;
        const dyErr = p._predY - p.y;
        const err2 = dxErr * dxErr + dyErr * dyErr;
        if (p._netDashing) {
          p.x += (p._tx - p.x) * Math.min(1, dt * 18);
          p.y += (p._ty - p.y) * Math.min(1, dt * 18);
          p._predX = p._tx;
          p._predY = p._ty;
        } else if (err2 > 150 * 150) {
          // 60스테이지 결계 소환 등 강제 텔레포트 시 즉시 동기화
          p.x = p._tx;
          p.y = p._ty;
          p._predX = p._tx;
          p._predY = p._ty;
          pendingInputs.length = 0;
        } else if (err2 > 10 * 10) {
          // 10px 데드존 밖의 실제 드리프트만 부드럽게 보정 (평소 조작 브레이크 0%)
          p.x += dxErr * kReconcile;
          p.y += dyErr * kReconcile;
        }
      } else {
        const dx = p._tx - p.x;
        const dy = p._ty - p.y;
        if (dx * dx + dy * dy > 260 * 260) {
          p.x = p._tx;
          p.y = p._ty;
        } else {
          p.x += dx * kOther;
          p.y += dy * kOther;
        }
      }
      p.vx = (p.x - prevX) / Math.max(0.008, dt);
      p.vy = (p.y - prevY) / Math.max(0.008, dt);
    }

    // 2) 적 60fps 부드러운 지수 보간 (Zero-GC)
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      const dx = e._tx - e.x;
      const dy = e._ty - e.y;
      if (dx * dx + dy * dy > 280 * 280) {
        e.x = e._tx;
        e.y = e._ty;
      } else {
        e.x += dx * kOther;
        e.y += dy * kOther;
      }
      if (e.hasSatellites && e.satellites && e.satellites.length > 0) {
        const satCount = e.satellites.length;
        e._satA = (e._satA || 0) + dt * ((e.phase || 1) >= 3 ? 2.85 : 2.1);
        const satR = e.r + 48;
        for (let k = 0; k < satCount; k++) {
          const a = e._satA + (Math.PI * 2 * k) / satCount;
          e.satellites[k].x = e.x + Math.cos(a) * satR;
          e.satellites[k].y = e.y + Math.sin(a) * satR;
        }
      }
    }

    // 3) 투사체 60fps 속도 이동 (객체 할당 0)
    if (!(state.timeStopTimer > 0)) {
      for (let i = 0; i < state.eBullets.length; i++) {
        const eb = state.eBullets[i];
        eb.x += eb.vx * dt;
        eb.y += eb.vy * dt;
      }
    }
    for (let i = 0; i < state.bullets.length; i++) {
      const b = state.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }

    return true;
  }

  function applyInterpolatedSnapshot(state, nowMs) {
    return stepClientInterpolation(state, 1 / 60, null);
  }

  return {
    loadSupabaseConfig,
    saveSupabaseConfig,
    isSupabaseConfigured,
    setHandlers,
    createRoom,
    joinRoom,
    leaveRoom,
    endMatch,
    updateLocalLobby,
    startMatchAsHost,
    sendInput,
    sendEvent,
    queueFx,
    queueReaction,
    packSnapshot,
    sendSnapshotIfDue,
    stepClientInterpolation,
    applyInterpolatedSnapshot,
    getState: () => ({
      connected,
      roomCode,
      isHost,
      localSlot,
      inMatch,
      transport,
      diffId: lobbyDiff,
      slots: lobbySlots.map(s => s ? { ...s } : null)
    })
  };
})();
