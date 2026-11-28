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
  // 1. Supabase 접속 설정 (여기 붙여넣거나 로비 설정 UI에서 입력)
  // =========================================================
  const DEFAULT_SUPABASE_URL = '';
  const DEFAULT_SUPABASE_ANON_KEY = '';
  const CFG_STORAGE_KEY = 'neon_core_supabase_cfg_v6';

  const INPUT_INTERVAL_MS = 50;     // 20Hz 참가자 -> 방장 입력 송신
  const INPUT_KEEPALIVE_MS = 500;   // 입력 미변경 시 2Hz 하트비트 (메시지 절감)
  const SNAP_INTERVAL_MS = 66;      // 15Hz 방장 -> 참가자 압축 스냅샷
  const HOST_TIMEOUT_MS = 6500;     // 방장 무응답 이탈 감지(6.5초)
  const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  // 빠른 역조회 인덱스 맵
  const CHAR_IDX = Object.fromEntries(NET_TABLES.chars.map((k, i) => [k, i]));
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

  // 송신 주기 제어
  let lastInputSentAt = 0;
  let lastInputKey = '';
  let lastSnapSentAt = 0;
  let snapSeq = 0;

  // 클라이언트 보간 버퍼
  let prevSnap = null;
  let currSnap = null;
  let snapRecvAt = 0;
  let lastHostPacketAt = 0;

  // 이벤트 핸들러 레지스트리
  const handlers = {
    onLobbyChange: null,
    onGameStart: null,
    onClientInput: null,
    onEvent: null,
    onPeerLeft: null,
    onHostDisconnected: null,
    onStatusChange: null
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
      realtime: { params: { eventsPerSecond: 40 } }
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
      prevSnap = null;
      currSnap = null;
      lastHostPacketAt = performance.now();
      startHostWatchdog();
      if (handlers.onGameStart) handlers.onGameStart(payload);
    } else if (event === 'input') {
      if (!isHost) return;
      if (handlers.onClientInput) {
        handlers.onClientInput(payload.s, (payload.dx || 0) / 100, (payload.dy || 0) / 100, payload.sk ?? null);
      }
    } else if (event === 'snap') {
      if (isHost) return;
      lastHostPacketAt = performance.now();
      if (currSnap && payload.seq !== undefined && payload.seq < currSnap.seq) return;
      prevSnap = currSnap;
      currSnap = payload;
      snapRecvAt = performance.now();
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
        charId: profile.charId || 'runner',
        skillId: profile.skillId || 'sk_shockwave',
        metaUpgrades: profile.metaUpgrades || {},
        unlockedUpgrades: profile.unlockedUpgrades || null,
        disabledUpgrades: profile.disabledUpgrades || {}
      });
      // 1.1초 뒤 재시도 1회 (모바일 초기 구독 직후 패킷 유실 대비)
      const retryTimer = setTimeout(() => {
        if (pendingJoinResolver === resolve) {
          rawSend('lobby_join_req', {
            charId: profile.charId || 'runner',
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
        if (!settled) { settled = true; resolve(false); }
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
            resolve(true);
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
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
    prevSnap = null;
    currSnap = null;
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
      if (patch.skillId !== undefined) me.skillId = patch.skillId;
      if (patch.diffId !== undefined) lobbyDiff = patch.diffId;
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
        skillId: r.skillId
      }))
    };
    rawSend('game_start', startPayload);
    return { roomCode, diffId: lobbyDiff, roster };
  }

  // =========================================================
  // 6. 인게임 프로토콜: 20Hz 입력 / 15Hz 압축 스냅샷 / 단발 이벤트
  // =========================================================
  function sendInput(dx, dy, skillSlot = null) {
    if (!connected || isHost || !inMatch) return;
    const now = performance.now();
    const ix = Math.round(clamp(dx, -1, 1) * 100);
    const iy = Math.round(clamp(dy, -1, 1) * 100);
    const key = `${ix},${iy}`;
    const hasSkill = skillSlot !== null && skillSlot !== undefined;

    if (!hasSkill) {
      if (now - lastInputSentAt < INPUT_INTERVAL_MS) return;
      if (key === lastInputKey && now - lastInputSentAt < INPUT_KEEPALIVE_MS) return;
    }

    lastInputSentAt = now;
    lastInputKey = key;
    rawSend('input', { s: localSlot, dx: ix, dy: iy, sk: hasSkill ? skillSlot : null });
  }

  function sendEvent(evt) {
    if (!connected || !inMatch) return;
    rawSend('evt', evt);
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

  function decodeStatusMask(mask) {
    const st = {};
    if (mask & 1) st.burn = { time: 1 };
    if (mask & 2) st.poison = { time: 1, stacks: 1 };
    if (mask & 4) st.shock = { time: 1 };
    if (mask & 8) st.slow = 1;
    if (mask & 16) st.stun = 1;
    if (mask & 32) st.mark = { time: 1, bonus: 0.25 };
    return st;
  }

  function packSnapshot(state) {
    const biomeIdx = window.GAME_DATA.getBiomeIndexForStage(state.stage);
    const pl = state.players.map(p => {
      let flags = 0;
      if (p.shieldReady) flags |= 1;
      if (p.downed) flags |= 2;
      if (p.eliminated) flags |= 4;
      if (p.disconnected) flags |= 8;
      const sk = p.activeSkills && p.activeSkills[0];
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
        sk ? Math.round((sk.maxCd || 8) * 10) : 80
      ];
    });

    let bossObj = null;
    const en = [];
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead) continue;
      let eFlags = 0;
      if (e.isBoss) eFlags |= 1;
      if (e.isElite) eFlags |= 2;
      if (e.phase2) eFlags |= 4;
      if (e.isDecoy) eFlags |= 8;
      if (e.hitFlash > 0) eFlags |= 16;
      if ((e.chargeWindup || 0) > 0) eFlags |= 32;
      en.push([
        e.eid || (i + 1),
        ENEMY_IDX[e.type] ?? 0,
        Math.round(e.x),
        Math.round(e.y),
        Math.max(0, Math.min(100, Math.round((e.hp / Math.max(1, e.maxHp)) * 100))),
        e.maxShield > 0 ? Math.max(0, Math.min(100, Math.round(((e.shield || 0) / e.maxShield) * 100))) : 0,
        encodeStatusMask(e.status),
        eFlags,
        Math.round(e.r)
      ]);
      if (e.isBoss) {
        bossObj = {
          eid: e.eid || (i + 1),
          nm: e.name,
          hp: Math.ceil(e.hp),
          mhp: Math.round(e.maxHp),
          sh: Math.ceil(e.shield || 0),
          msh: Math.round(e.maxShield || 0),
          p2: e.phase2 ? 1 : 0,
          fn: e.isFinal ? 1 : 0,
          sat: e.hasSatellites ? Math.round((e.satAngle || 0) * 100) : null,
          col: e.color
        };
      }
    }

    const bl = [];
    const maxBl = Math.min(state.bullets.length, 150);
    for (let i = 0; i < maxBl; i++) {
      const b = state.bullets[i];
      bl.push([
        Math.round(b.x), Math.round(b.y),
        Math.round(b.vx), Math.round(b.vy),
        Math.round(b.r * 10),
        BULLET_IDX[b.kind] ?? 0,
        b.ownerId ?? 0,
        b.isEvo ? 1 : 0
      ]);
    }

    const eb = [];
    const maxEb = Math.min(state.eBullets.length, 180);
    for (let i = 0; i < maxEb; i++) {
      const b = state.eBullets[i];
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
        ZONE_IDX.blackhole, Math.round(bh.r), bh.ownerId ?? 0, bh.isEvo ? 1 : 0
      ]);
    }

    // 소환수 & 설치물 통합 압축 배열
    const sm = [];
    for (let pi = 0; pi < state.players.length; pi++) {
      const p = state.players[pi];
      if (!p || p.disconnected || p.eliminated) continue;
      for (const d of (p.drones || [])) sm.push([Math.round(d.x), Math.round(d.y), SUMMON_IDX.drone, p.id, p.evolutions.evo_swarm ? 1 : 0, Math.round((d.angle || 0) * 10)]);
      for (const w of (p.wisps || [])) sm.push([Math.round(w.x), Math.round(w.y), SUMMON_IDX.wisp, p.id, p.evolutions.evo_blizzard ? 1 : 0, 0]);
      for (const cl of (p.clones || [])) sm.push([Math.round(cl.x), Math.round(cl.y), SUMMON_IDX.clone, p.id, p.evolutions.evo_mirror ? 1 : 0, 0]);
      for (const orb of (p.orbitals || [])) sm.push([Math.round(orb.x), Math.round(orb.y), SUMMON_IDX.orbital, p.id, orb.isEvo ? 1 : 0, Math.round((orb.angle || 0) * 10), Math.round(orb.r)]);
      for (const py of (p.pylons || [])) sm.push([Math.round(py.x), Math.round(py.y), SUMMON_IDX.pylon, p.id, p.evolutions.evo_fortress ? 1 : 0, Math.round(py.linkR || 260), Math.round(py.r || 10)]);
    }
    for (const sp of (state.spiders || [])) sm.push([Math.round(sp.x), Math.round(sp.y), SUMMON_IDX.spider, sp.ownerId ?? 0, sp.isEvo ? 1 : 0, Math.round(sp.r || 8)]);
    for (const tr of (state.turrets || [])) sm.push([Math.round(tr.x), Math.round(tr.y), SUMMON_IDX.turret, tr.ownerId ?? 0, tr.isEvo ? 1 : 0, 0]);
    for (const m of (state.mines || [])) sm.push([Math.round(m.x), Math.round(m.y), SUMMON_IDX.mine, m.ownerId ?? 0, m.isEvo ? 1 : 0, Math.round(m.r || 9), m.armedTimer > 0 ? 1 : 0]);

    const bm = [];
    for (const b of (state.beams || [])) {
      bm.push([
        Math.round(b.x1), Math.round(b.y1), Math.round(b.x2), Math.round(b.y2),
        Math.round(b.width), Math.round(b.life * 10), Math.round(b.maxLife * 10),
        b.ownerId ?? 0, b.isEvo ? 1 : 0
      ]);
    }

    const fo = state.fieldObjects.map(f => [
      FO_IDX[f.type] ?? 0, Math.round(f.x), Math.round(f.y),
      Math.round(f.progress * 10), Math.round(f.required * 10)
    ]);
    const ch = state.chests.map(c => [Math.round(c.x), Math.round(c.y)]);
    const pk = state.pickups.map(p => [Math.round(p.x), Math.round(p.y), PK_IDX[p.type] ?? 0]);

    const gm = [];
    const maxGm = Math.min(state.gems.length, 120);
    for (let i = 0; i < maxGm; i++) {
      const g = state.gems[i];
      const tier = g.color === '#ffd166' ? 2 : (g.color === '#f472b6' ? 1 : 0);
      gm.push([Math.round(g.x), Math.round(g.y), tier]);
    }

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

    return {
      seq: ++snapSeq,
      t: Math.round(state.elapsed * 10),
      st: state.stage,
      lv: state.level,
      xp: Math.floor(state.xp),
      xn: Math.round(state.xpNext),
      kl: state.kills,
      bi: biomeIdx,
      cb: state.combo ? state.combo.count : 0,
      ts: Math.round((state.timeStopTimer || 0) * 10),
      fv: [Math.round(state.fever ? state.fever.gauge : 0), Math.round((state.fever ? state.fever.active : 0) * 10)],
      pl, en, bs: bossObj,
      ba: state.bossArena && state.bossArena.active ? [Math.round(state.bossArena.x), Math.round(state.bossArena.y), Math.round(state.bossArena.r)] : null,
      bl, eb, zn, sm, bm, fo, ch, pk, gm, hz
    };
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
  // 7. 클라이언트 60fps 스냅샷 보간(Lerp) & 렌더 상태 복원
  // =========================================================
  function applyInterpolatedSnapshot(state, nowMs) {
    if (!currSnap) return false;
    const snap = currSnap;
    const prev = prevSnap;
    const elapsedSinceSnap = Math.max(0, (nowMs - snapRecvAt) / 1000);
    const alpha = clamp(elapsedSinceSnap / (SNAP_INTERVAL_MS / 1000), 0, 1.25);

    state.elapsed = snap.t / 10;
    state.stage = snap.st;
    state.level = snap.lv;
    state.xp = snap.xp;
    state.xpNext = Math.max(1, snap.xn);
    state.kills = snap.kl;
    state.biome = BIOMES[snap.bi] || BIOMES[0];
    state.combo.count = snap.cb || 0;
    state.timeStopTimer = (snap.ts || 0) / 10;
    if (snap.fv) {
      state.fever.gauge = snap.fv[0] || 0;
      state.fever.active = (snap.fv[1] || 0) / 10;
    }

    // 1) 플레이어 선형 보간
    const prevPlMap = new Map();
    if (prev && prev.pl) {
      for (const row of prev.pl) prevPlMap.set(row[0], row);
    }
    for (const row of (snap.pl || [])) {
      const id = row[0];
      let p = state.players.find(pl => pl.id === id);
      if (!p) continue;
      const pr = prevPlMap.get(id);
      const tx = pr ? (pr[1] + (row[1] - pr[1]) * alpha) : row[1];
      const ty = pr ? (pr[2] + (row[2] - pr[2]) * alpha) : row[2];
      p.vx = (tx - p.x) * 15;
      p.vy = (ty - p.y) * 15;
      p.x = tx;
      p.y = ty;
      p.hp = row[3];
      p.maxHp = row[4];
      const flags = row[5];
      p.shieldReady = !!(flags & 1);
      p.downed = !!(flags & 2);
      p.eliminated = !!(flags & 4);
      p.disconnected = !!(flags & 8);
      p.downTimer = row[6] / 10;
      p.reviveProgress = row[7] / 10;
      p.facingX = row[8] / 10;
      p.facingY = row[9] / 10;
      p.invuln = row[10] / 10;
      p.charId = NET_TABLES.chars[row[11]] || p.charId;
      p.revivingCount = row[12] || 0;
      if (p.activeSkills && p.activeSkills[0]) {
        p.activeSkills[0].cd = (row[13] || 0) / 10;
        p.activeSkills[0].maxCd = Math.max(1, (row[14] || 80) / 10);
      }
      // 보간 중 플레이어별 소환 배열 비우고 아래 sm에서 재구성
      p.drones = [];
      p.wisps = [];
      p.clones = [];
      p.orbitals = [];
      p.pylons = [];
    }

    // 2) 적 고유 ID(eid) 기반 선형 보간
    const prevEnMap = new Map();
    if (prev && prev.en) {
      for (const row of prev.en) prevEnMap.set(row[0], row);
    }
    const bossMeta = snap.bs;
    const nextEnemies = [];
    for (const row of (snap.en || [])) {
      const eid = row[0];
      const typeKey = NET_TABLES.enemies[row[1]] || 'basic';
      const def = ENEMIES[typeKey] || ENEMIES.basic;
      const pr = prevEnMap.get(eid);
      const ex = pr ? (pr[2] + (row[2] - pr[2]) * alpha) : row[2];
      const ey = pr ? (pr[3] + (row[3] - pr[3]) * alpha) : row[3];
      const eFlags = row[7];
      const isBoss = !!(eFlags & 1);
      const eObj = {
        eid,
        type: typeKey,
        x: ex, y: ey,
        r: row[8] || def.r,
        hp: isBoss && bossMeta ? bossMeta.hp : row[4],
        maxHp: isBoss && bossMeta ? bossMeta.mhp : 100,
        shield: isBoss && bossMeta ? bossMeta.sh : row[5],
        maxShield: isBoss && bossMeta ? bossMeta.msh : (row[5] > 0 ? 100 : 0),
        color: isBoss && bossMeta ? bossMeta.col : (eFlags & 8 ? 'rgba(192, 132, 252, 0.72)' : def.color),
        shape: def.shape || 'circle',
        isBoss,
        isElite: !!(eFlags & 2),
        phase2: !!(eFlags & 4),
        isDecoy: !!(eFlags & 8),
        hitFlash: (eFlags & 16) ? 0.1 : 0,
        hitScale: 1,
        chargeWindup: (eFlags & 32) ? 0.3 : 0,
        chargeAngle: 0,
        status: decodeStatusMask(row[6]),
        name: isBoss && bossMeta ? bossMeta.nm : def.name,
        isFinal: !!(isBoss && bossMeta && bossMeta.fn),
        hasSatellites: !!(isBoss && bossMeta && bossMeta.sat !== null),
        satellites: []
      };
      if (eObj.hasSatellites) {
        const satA = bossMeta.sat / 100 + elapsedSinceSnap * 2.1;
        for (let k = 0; k < 4; k++) {
          const a = satA + (Math.PI * 2 * k) / 4;
          eObj.satellites.push({ x: ex + Math.cos(a) * (eObj.r + 48), y: ey + Math.sin(a) * (eObj.r + 48), r: 10 });
        }
      }
      nextEnemies.push(eObj);
    }
    state.enemies = nextEnemies;
    state.bossArena = snap.ba ? { x: snap.ba[0], y: snap.ba[1], r: snap.ba[2], active: true } : null;

    // 3) 투사체 속도 외삽 (60fps 부드러운 이동)
    const extDt = Math.min(0.10, elapsedSinceSnap);
    state.bullets = (snap.bl || []).map(r => {
      const kind = NET_TABLES.bulletKinds[r[5]] || 'pulse';
      const isEvo = !!r[7];
      const colorMap = {
        pulse: '#00f0ff', minigun: '#ffd166', homing: '#ff6b8b', cluster: '#ffd166',
        shrapnel: '#fb923c', drone: isEvo ? '#ffd166' : '#c084fc', lance: isEvo ? '#fb7185' : '#f43f5e',
        icicle: isEvo ? '#e0f2fe' : '#67e8f9', prism: '#f0abfc', plague_needle: '#4ade80',
        turret: '#60a5fa', ricochet: '#38bdf8'
      };
      return {
        x: r[0] + r[2] * extDt, y: r[1] + r[3] * extDt,
        vx: r[2], vy: r[3], r: r[4] / 10, kind,
        ownerId: r[6], isEvo, color: colorMap[kind] || '#00f0ff'
      };
    });

    state.eBullets = (snap.eb || []).map(r => ({
      x: r[0] + r[2] * extDt, y: r[1] + r[3] * extDt,
      vx: r[2], vy: r[3], r: r[4] / 10,
      color: NET_TABLES.ebColors[r[5]] || '#ff2a85'
    }));

    // 4) 장판 & 블랙홀
    state.zones = [];
    state.blackholes = [];
    for (const r of (snap.zn || [])) {
      const zType = NET_TABLES.zoneTypes[r[3]] || 'hellfire';
      if (zType === 'blackhole') {
        state.blackholes.push({ x: r[0], y: r[1], pullR: r[2], r: r[4], ownerId: r[5], isEvo: !!r[6] });
      } else {
        state.zones.push({ x: r[0], y: r[1], r: r[2], type: zType, life: r[4] / 10, ownerId: r[5] });
      }
    }

    // 5) 소환수 & 설치물 분배
    state.spiders = [];
    state.turrets = [];
    state.mines = [];
    for (const r of (snap.sm || [])) {
      const sType = NET_TABLES.summonTypes[r[2]];
      const ownerId = r[3];
      const isEvo = !!r[4];
      const owner = state.players.find(pl => pl.id === ownerId);
      if (sType === 'drone' && owner) owner.drones.push({ x: r[0], y: r[1], angle: (r[5] || 0) / 10, isEvo, ownerId });
      else if (sType === 'wisp' && owner) owner.wisps.push({ x: r[0], y: r[1], isEvo, ownerId });
      else if (sType === 'clone' && owner) owner.clones.push({ x: r[0], y: r[1], isEvo, ownerId });
      else if (sType === 'orbital' && owner) owner.orbitals.push({ x: r[0], y: r[1], angle: (r[5] || 0) / 10, r: r[6] || 9, isEvo, ownerId });
      else if (sType === 'pylon' && owner) owner.pylons.push({ x: r[0], y: r[1], linkR: r[5] || 260, r: r[6] || 10, isEvo, ownerId });
      else if (sType === 'spider') state.spiders.push({ x: r[0], y: r[1], r: r[5] || 8, isEvo, ownerId });
      else if (sType === 'turret') state.turrets.push({ x: r[0], y: r[1], isEvo, ownerId });
      else if (sType === 'mine') state.mines.push({ x: r[0], y: r[1], r: r[5] || 9, armedTimer: r[6] ? 0.5 : 0, isEvo, ownerId });
    }

    state.beams = (snap.bm || []).map(r => ({
      x1: r[0], y1: r[1], x2: r[2], y2: r[3],
      width: r[4], life: r[5] / 10, maxLife: Math.max(0.1, r[6] / 10),
      ownerId: r[7], isEvo: !!r[8]
    }));

    state.fieldObjects = (snap.fo || []).map(r => ({
      type: NET_TABLES.fieldObjTypes[r[0]] || 'supply_pod',
      x: r[1], y: r[2], r: 56, progress: r[3] / 10, required: Math.max(0.1, r[4] / 10)
    }));

    state.chests = (snap.ch || []).map(r => ({ x: r[0], y: r[1], r: 17, bob: state.elapsed * 5 }));
    state.pickups = (snap.pk || []).map(r => ({ x: r[0], y: r[1], r: 10, type: NET_TABLES.pickupTypes[r[2]] || 'heal' }));
    state.gems = (snap.gm || []).map(r => ({
      x: r[0], y: r[1],
      r: r[2] > 0 ? 6 : 4.5,
      color: r[2] === 2 ? '#ffd166' : (r[2] === 1 ? '#f472b6' : '#00f0ff')
    }));

    state.bossHazards = [];
    state.biomeHazards = [];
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

    return true;
  }

  return {
    loadSupabaseConfig,
    saveSupabaseConfig,
    isSupabaseConfigured,
    setHandlers,
    createRoom,
    joinRoom,
    leaveRoom,
    updateLocalLobby,
    startMatchAsHost,
    sendInput,
    sendEvent,
    sendSnapshotIfDue,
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
