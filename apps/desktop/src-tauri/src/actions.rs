//! 액션 시퀀스 큐. 서버에 보낼 쓰기 요청(입력 동기화·상자 개봉)을 계정별 순서 번호(seq)와 함께 쌓고,
//! 번호 순서대로 한 번에 하나씩 `POST /actions` 로 보낸다.
//!
//! - 응답을 못 받으면 같은 번호로 다시 보낸다(서버는 이미 처리한 번호면 저장된 응답을 그대로 준다).
//! - 큐는 입력 파일(`input-<accountId>.json`)에 함께 저장된다(로컬 입력 → 액션 이동을 한 번에 저장하려고).
//! - 이 모듈은 큐 자료구조와 전송 추상(`Transport`)만 가진다. 실제 흐름은 `input.rs` 의 `drain`.

use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::auth::{classify, CallError};

pub const KIND_INPUT_SYNC: &str = "input.sync";
pub const KIND_BOX_OPEN: &str = "box.open";
/// 친구의 상자를 대신 열어 준다(입력은 내가 낸다, 보상은 친구가 받는다).
pub const KIND_BOX_GIFT: &str = "box.gift";

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Action {
    pub seq: u64,
    pub kind: String,
    pub payload: Value,
}

impl Action {
    /// `input.sync` 액션의 입력 횟수(그 밖의 종류는 0).
    pub fn delta(&self) -> u64 {
        if self.kind == KIND_INPUT_SYNC {
            self.payload.get("delta").and_then(Value::as_u64).unwrap_or(0)
        } else {
            0
        }
    }
}

#[derive(Serialize, Deserialize, Default, Clone, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Queue {
    /// 서버가 처리했다고 확인한 마지막 번호.
    pub last_acked: u64,
    pub pending: Vec<Action>,
}

impl Queue {
    /// 새 액션에 줄 번호: max(처리된 번호, 마지막 대기 번호) + 1.
    pub fn next_seq(&self) -> u64 {
        self.pending.last().map_or(self.last_acked, |a| a.seq.max(self.last_acked)) + 1
    }

    pub fn push(&mut self, kind: &str, payload: Value) -> u64 {
        let seq = self.next_seq();
        self.pending.push(Action { seq, kind: kind.to_string(), payload });
        seq
    }

    pub fn front(&self) -> Option<&Action> {
        self.pending.first()
    }

    /// 서버의 `lastSeq` 에 맞춘다: 이미 처리된 번호는 버리고, 남은 것은 `lastSeq+1` 부터 빈틈없이 다시 매긴다.
    /// (`lastSeq` 보다 큰 번호는 서버가 받은 적이 없으므로 다시 매겨도 안전하다.)
    pub fn reconcile(&mut self, last_seq: u64) {
        self.pending.retain(|a| a.seq > last_seq);
        self.last_acked = last_seq;
        for (i, a) in self.pending.iter_mut().enumerate() {
            a.seq = last_seq + 1 + i as u64;
        }
    }

    /// `seq` 까지 처리됨(성공이든 처리 결과로서의 실패든 번호를 소비했다).
    pub fn ack(&mut self, seq: u64) {
        self.pending.retain(|a| a.seq > seq);
        self.last_acked = self.last_acked.max(seq);
    }

    /// 대기 중인 `input.sync` 의 입력 합계(화면의 "전송 중").
    pub fn in_flight(&self) -> u64 {
        self.pending.iter().map(Action::delta).sum()
    }

    pub fn has_kind(&self, kind: &str) -> bool {
        self.pending.iter().any(|a| a.kind == kind)
    }
}

/// 서버와의 통신 한 번의 실패.
#[derive(Debug, PartialEq, Eq)]
pub enum TxError {
    Network,
    /// 401: 세션이 끊겼다.
    Unauthorized,
    /// 그 밖의 HTTP 상태와 서버 오류 코드.
    Status(u16, String),
}

/// 서버 호출 추상. 시험에서는 가짜로 바꾼다.
pub trait Transport {
    /// `GET /actions/state` 의 `lastSeq`.
    fn last_seq(&mut self) -> Result<u64, TxError>;
    /// `POST /actions` 의 200 응답 본문.
    fn post(&mut self, action: &Action) -> Result<Value, TxError>;
    /// `GET /input/balance`.
    fn balance(&mut self) -> Result<u64, TxError>;
    /// 예전 `POST /input/sync`(업그레이드 직후 남은 전송분을 마지막으로 보낼 때만). 새 잔액.
    fn legacy_sync(&mut self, batch_id: &str, delta: u64) -> Result<u64, TxError>;
}

pub struct HttpTransport {
    agent: ureq::Agent,
    base: String,
    bearer: String,
}

impl HttpTransport {
    pub fn new(base: &str, token: &str, timeout: Duration) -> Self {
        HttpTransport {
            agent: ureq::AgentBuilder::new().timeout(timeout).build(),
            base: base.to_string(),
            bearer: format!("Bearer {token}"),
        }
    }

    fn finish(result: Result<ureq::Response, ureq::Error>) -> Result<Value, TxError> {
        match result {
            Ok(r) => r.into_json::<Value>().map_err(|_| TxError::Network),
            Err(e) => Err(match classify(e) {
                CallError::Network => TxError::Network,
                CallError::Server(401, _) => TxError::Unauthorized,
                CallError::Server(s, code) => TxError::Status(s, code),
            }),
        }
    }

    fn get(&self, path: &str) -> Result<Value, TxError> {
        Self::finish(self.agent.get(&format!("{}{}", self.base, path)).set("Authorization", &self.bearer).call())
    }

    fn send(&self, path: &str, body: Value) -> Result<Value, TxError> {
        Self::finish(
            self.agent.post(&format!("{}{}", self.base, path)).set("Authorization", &self.bearer).send_json(body),
        )
    }
}

impl Transport for HttpTransport {
    fn last_seq(&mut self) -> Result<u64, TxError> {
        self.get("/actions/state")?.get("lastSeq").and_then(Value::as_u64).ok_or(TxError::Network)
    }

    fn post(&mut self, a: &Action) -> Result<Value, TxError> {
        self.send("/actions", serde_json::json!({ "seq": a.seq, "kind": a.kind, "payload": a.payload }))
    }

    fn balance(&mut self) -> Result<u64, TxError> {
        self.get("/input/balance")?.get("balance").and_then(Value::as_u64).ok_or(TxError::Network)
    }

    fn legacy_sync(&mut self, batch_id: &str, delta: u64) -> Result<u64, TxError> {
        self.send("/input/sync", serde_json::json!({ "batchId": batch_id, "delta": delta }))?
            .get("balance")
            .and_then(Value::as_u64)
            .ok_or(TxError::Network)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn q(last: u64, seqs: &[u64]) -> Queue {
        Queue {
            last_acked: last,
            pending: seqs
                .iter()
                .map(|&s| Action { seq: s, kind: KIND_INPUT_SYNC.into(), payload: json!({"delta": 10}) })
                .collect(),
        }
    }

    #[test]
    fn next_seq_follows_max_of_acked_and_pending() {
        assert_eq!(Queue::default().next_seq(), 1);
        assert_eq!(q(5, &[]).next_seq(), 6);
        assert_eq!(q(5, &[6, 7]).next_seq(), 8);
        assert_eq!(q(9, &[6]).next_seq(), 10);
    }

    #[test]
    fn reconcile_drops_processed_and_renumbers() {
        let mut a = q(2, &[3, 4, 5]);
        a.reconcile(4); // 3, 4 는 이미 처리됨
        assert_eq!(a.last_acked, 4);
        assert_eq!(a.pending.iter().map(|x| x.seq).collect::<Vec<_>>(), vec![5]);
        assert_eq!(a.next_seq(), 6);

        // 서버가 더 뒤처져 있으면(예: 서버 DB 초기화) 빈틈 없이 다시 매긴다.
        let mut b = q(7, &[8, 9]);
        b.reconcile(0);
        assert_eq!(b.pending.iter().map(|x| x.seq).collect::<Vec<_>>(), vec![1, 2]);
    }

    #[test]
    fn ack_removes_up_to_seq() {
        let mut a = q(0, &[1, 2, 3]);
        a.ack(2);
        assert_eq!(a.pending.len(), 1);
        assert_eq!(a.last_acked, 2);
        a.ack(1); // 뒤로 가지 않는다
        assert_eq!(a.last_acked, 2);
    }

    #[test]
    fn in_flight_sums_only_input_sync() {
        let mut a = q(0, &[1, 2]);
        a.push(KIND_BOX_OPEN, json!({}));
        assert_eq!(a.in_flight(), 20);
        assert!(a.has_kind(KIND_BOX_OPEN));
    }

    #[test]
    fn queue_serializes_roundtrip() {
        let a = q(3, &[4, 5]);
        let back: Queue = serde_json::from_str(&serde_json::to_string(&a).unwrap()).unwrap();
        assert_eq!(a, back);
    }
}
