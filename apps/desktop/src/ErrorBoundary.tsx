import { Component, type CSSProperties, type ErrorInfo, type ReactNode } from "react";
import { quitApp } from "./quitApp";

/**
 * 게임 창 화면 하나가 그리다가 오류를 내면 창 전체가 하얗게 멈춘다. 그 대신 안내와
 * "다시 불러오기"·"게임 종료"를 보인다. 오류 문구는 신고할 때 스크린샷으로 보이도록 한 줄만 적는다.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[화면 오류]", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const detail = `${error.name}: ${error.message}`.slice(0, 200);
    return (
      <div role="alert" style={box}>
        <div style={{ fontSize: 16, fontWeight: 700 }}>화면을 그리다 문제가 생겼어요</div>
        <div>다시 불러오면 대부분 해결됩니다. 계속되면 이 화면을 캡처해서 알려 주세요.</div>
        <code style={code}>{detail}</code>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" style={btn} onClick={() => window.location.reload()}>
            다시 불러오기
          </button>
          <button type="button" style={btn} onClick={quitApp}>
            게임 종료
          </button>
        </div>
      </div>
    );
  }
}

const box: CSSProperties = {
  position: "fixed",
  inset: 0,
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: 12,
  padding: 24,
  textAlign: "center",
  fontSize: 13,
  color: "#20222c",
  background: "#e6eef8",
};
const code: CSSProperties = {
  maxWidth: "90%",
  padding: "4px 8px",
  fontSize: 11,
  background: "#fff",
  border: "1px solid #20222c",
  borderRadius: 3,
  wordBreak: "break-all",
};
const btn: CSSProperties = {
  padding: "4px 12px",
  fontSize: 13,
  color: "#20222c",
  background: "#fff",
  border: "1px solid #20222c",
  borderRadius: 3,
  cursor: "pointer",
};
