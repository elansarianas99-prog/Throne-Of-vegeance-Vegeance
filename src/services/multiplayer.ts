import type { CharacterConfig, ChatMessage, RoomPlayer } from '../types';

export interface MultiplayerCallbacks {
  onSnapshot: (players: RoomPlayer[], roomId: string, selfId: string) => void;
  onPlayerJoined: (player: RoomPlayer) => void;
  onPlayerLeft: (id: string) => void;
  onPlayerState: (update: {
    id: string;
    sceneId: string;
    x: number;
    y: number;
    z: number;
    face: number;
    spd: number;
    state: 'stand' | 'sit' | 'lie';
  }) => void;
  onChat: (msg: ChatMessage) => void;
  onEmote: (ev: { id: string; name: string; kind: string }) => void;
  onConnectionChange: (connected: boolean) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private cb: MultiplayerCallbacks;
  private joinPayload: {
    roomId: string;
    playerId: string;
    config: CharacterConfig;
    sceneId: string;
    x: number;
    y: number;
    z: number;
    face: number;
  } | null = null;
  private reconnectTimer: number | null = null;
  private closedManually = false;

  constructor(cb: MultiplayerCallbacks) {
    this.cb = cb;
  }

  connect(
    roomId: string,
    playerId: string,
    config: CharacterConfig,
    sceneId: string,
    x: number,
    y: number,
    z: number,
    face: number
  ) {
    this.closedManually = false;
    this.joinPayload = { roomId, playerId, config, sceneId, x, y, z, face };
    this.openSocket();
  }

  private openSocket() {
    if (this.closedManually || !this.joinPayload) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      this.ws.close();
    }

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/ws`);
    this.ws = ws;

    ws.onopen = () => {
      this.cb.onConnectionChange(true);
      if (!this.joinPayload) return;
      const { roomId, playerId, config, sceneId, x, y, z, face } = this.joinPayload;
      ws.send(
        JSON.stringify({
          type: 'join',
          roomId,
          playerId,
          name: config.displayName,
          sceneId,
          x,
          y,
          z,
          face,
          appearance: {
            hairStyle: config.hairStyle,
            hairColor: config.hairColor,
            skinColor: config.skinColor,
            tunicColor: config.tunicColor,
            beard: config.beard,
            faceThumb: config.shareFace ? config.faceThumb : undefined,
          },
        })
      );
    };

    ws.onmessage = (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.type === 'room:snapshot') {
        this.cb.onSnapshot(
          (msg.players as RoomPlayer[]) || [],
          String(msg.roomId || 'public'),
          String(msg.selfId || '')
        );
      } else if (msg.type === 'player:joined') {
        this.cb.onPlayerJoined(msg.player as RoomPlayer);
      } else if (msg.type === 'player:left') {
        this.cb.onPlayerLeft(String(msg.id || ''));
      } else if (msg.type === 'player:state') {
        this.cb.onPlayerState(msg as unknown as Parameters<MultiplayerCallbacks['onPlayerState']>[0]);
      } else if (msg.type === 'chat:message') {
        this.cb.onChat({
          id: String(msg.id || ''),
          name: String(msg.name || ''),
          text: String(msg.text || ''),
          ts: Number(msg.ts) || Date.now(),
        });
      } else if (msg.type === 'player:emote') {
        this.cb.onEmote({
          id: String(msg.id || ''),
          name: String(msg.name || ''),
          kind: String(msg.kind || 'wave'),
        });
      }
    };

    ws.onclose = () => {
      this.cb.onConnectionChange(false);
      if (!this.closedManually) {
        if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), 2500);
      }
    };

    ws.onerror = () => {
      // handled by onclose
    };
  }

  sendState(
    sceneId: string,
    x: number,
    y: number,
    z: number,
    face: number,
    spd: number,
    state: 'stand' | 'sit' | 'lie'
  ) {
    if (this.joinPayload) {
      this.joinPayload.sceneId = sceneId;
      this.joinPayload.x = x;
      this.joinPayload.y = y;
      this.joinPayload.z = z;
      this.joinPayload.face = face;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'state', sceneId, x, y, z, face, spd, state }));
    }
  }

  sendChat(text: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'chat', text }));
    }
  }

  sendEmote(kind: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'emote', kind }));
    }
  }

  disconnect() {
    this.closedManually = true;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
