import type { WebSocket } from "@fastify/websocket";
import {
  type ChatWsMessage,
  type DuelWsMessage,
  type TradeWsMessage,
  type PresenceWsMessage,
  type KeysWsMessage,
  WS_CLOSE_SESSION_INVALID,
  WS_CLOSE_SESSION_REPLACED,
  type WsServerMessage,
} from "@kant/shared";

/** 계정당 열린 WebSocket 하나를 유지하는 메모리 등록부. buildApp 마다 새로 만든다. */
export class WsRegistry {
  private sockets = new Map<string, WebSocket>();

  private send(ws: WebSocket, msg: WsServerMessage | ChatWsMessage | PresenceWsMessage | KeysWsMessage | DuelWsMessage | TradeWsMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* 이미 닫힘 */
    }
  }

  /** 인증된 소켓을 등록한다. 같은 계정의 이전 소켓은 session_replaced 후 닫는다. */
  register(accountId: string, ws: WebSocket) {
    const prev = this.sockets.get(accountId);
    this.sockets.set(accountId, ws);
    if (prev && prev !== ws) this.close(prev, { type: "session_replaced" }, WS_CLOSE_SESSION_REPLACED);
  }

  /** 소켓이 닫혔을 때 호출. 이미 다른 소켓으로 교체됐다면 건드리지 않는다. */
  unregister(accountId: string, ws: WebSocket) {
    if (this.sockets.get(accountId) === ws) this.sockets.delete(accountId);
  }

  notifySessionReplaced(accountId: string) {
    this.closeAccount(accountId, { type: "session_replaced" }, WS_CLOSE_SESSION_REPLACED);
  }

  notifySessionInvalid(accountId: string) {
    this.closeAccount(accountId, { type: "session_invalid" }, WS_CLOSE_SESSION_INVALID);
  }

  isConnected(accountId: string): boolean {
    return this.sockets.has(accountId);
  }

  /** 현재 접속 중인 계정 id 목록(매칭 등 서버 내부용). */
  connectedAccountIds(): string[] {
    return [...this.sockets.keys()];
  }

  sendTo(ws: WebSocket, msg: WsServerMessage | ChatWsMessage | PresenceWsMessage | KeysWsMessage | DuelWsMessage | TradeWsMessage) {
    this.send(ws, msg);
  }

  /** 접속 중이면 그 계정의 소켓으로 보낸다. 보냈으면 true. */
  sendToAccount(accountId: string, msg: WsServerMessage | ChatWsMessage | PresenceWsMessage | KeysWsMessage | DuelWsMessage | TradeWsMessage): boolean {
    const ws = this.sockets.get(accountId);
    if (!ws) return false;
    this.send(ws, msg);
    return true;
  }

  closeSocket(ws: WebSocket, msg: WsServerMessage, code: number) {
    this.close(ws, msg, code);
  }

  private closeAccount(accountId: string, msg: WsServerMessage, code: number) {
    const ws = this.sockets.get(accountId);
    if (!ws) return;
    this.sockets.delete(accountId);
    this.close(ws, msg, code);
  }

  private close(ws: WebSocket, msg: WsServerMessage, code: number) {
    this.send(ws, msg);
    try {
      ws.close(code);
    } catch {
      /* 이미 닫힘 */
    }
  }
}
