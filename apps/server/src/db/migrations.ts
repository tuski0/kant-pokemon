import type Database from "better-sqlite3";

export interface Migration {
  version: number;
  name: string;
  /** 한 트랜잭션 안에서 실행된다. */
  up: (db: Database.Database) => void;
}

function columnNames(db: Database.Database, table: string): Set<string> {
  return new Set((db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((r) => r.name));
}

/** 마이그레이션 10(파티·PC 박스)의 내용. 맥 브랜치 DB 보수(13)에서도 쓰므로, 열이 이미 있으면 아무것도 하지 않는다. */
export function applyPartyAndPcBoxes(db: Database.Database): void {
  // 위치: 파티(party_slot 0~5) 또는 PC 박스(box_no 1~, box_slot 0~29). 둘 다 NULL 인 개체는 없다.
  const cols = columnNames(db, "creatures");
  if (cols.has("party_slot") || cols.has("box_no") || cols.has("box_slot")) return; // 이미 있으면 할 일 없음
  db.exec(`ALTER TABLE creatures ADD COLUMN party_slot INTEGER`);
  db.exec(`ALTER TABLE creatures ADD COLUMN box_no INTEGER`);
  db.exec(`ALTER TABLE creatures ADD COLUMN box_slot INTEGER`);
  db.exec(`CREATE UNIQUE INDEX creatures_party_slot ON creatures(account_id, party_slot) WHERE party_slot IS NOT NULL`);
  db.exec(`CREATE UNIQUE INDEX creatures_box_slot ON creatures(account_id, box_no, box_slot) WHERE box_no IS NOT NULL`);
  // 기존 보유분: 대표를 파티 0번, 나머지는 획득 순서로 파티 1~5, 넘치면 박스 1의 0번 칸부터(30칸씩).
  const accounts = db.prepare(`SELECT DISTINCT account_id FROM creatures`).all() as { account_id: string }[];
  const upParty = db.prepare(`UPDATE creatures SET party_slot = ? WHERE id = ?`);
  const upBox = db.prepare(`UPDATE creatures SET box_no = ?, box_slot = ? WHERE id = ?`);
  for (const { account_id } of accounts) {
    const rep = (
      db.prepare(`SELECT representative_creature_id AS r FROM players WHERE id = ?`).get(account_id) as { r: string | null } | undefined
    )?.r;
    const ids = (
      db.prepare(`SELECT id FROM creatures WHERE account_id = ? ORDER BY created_at_ms, id`).all(account_id) as { id: string }[]
    ).map((r) => r.id);
    const ordered = rep && ids.includes(rep) ? [rep, ...ids.filter((id) => id !== rep)] : ids;
    ordered.forEach((id, i) => {
      if (i < 6) upParty.run(i, id);
      else upBox.run(1 + Math.floor((i - 6) / 30), (i - 6) % 30, id);
    });
  }
}

/** 마이그레이션 11(채팅)의 내용. 이미 있는 테이블·인덱스는 건너뛴다. */
export function applyChat(db: Database.Database): void {
  // 채팅은 일부러 보낸 글이라 보관 기간 동안만 저장한다(chat.ts 정리 함수가 지운다).
  db.exec(`CREATE TABLE IF NOT EXISTS chat_global (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id TEXT NOT NULL REFERENCES accounts(id),
    client_message_id TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at_ms INTEGER NOT NULL,
    UNIQUE (sender_id, client_message_id)
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS chat_global_created ON chat_global(created_at_ms)`);
  // pair_key: 두 계정 id 를 정렬해 붙인 값(대화마다 개수를 세기 위함).
  db.exec(`CREATE TABLE IF NOT EXISTS chat_dm (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id TEXT NOT NULL REFERENCES accounts(id),
    recipient_id TEXT NOT NULL REFERENCES accounts(id),
    pair_key TEXT NOT NULL,
    client_message_id TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at_ms INTEGER NOT NULL,
    UNIQUE (sender_id, client_message_id)
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS chat_dm_pair ON chat_dm(pair_key, id)`);
  db.exec(`CREATE INDEX IF NOT EXISTS chat_dm_recipient ON chat_dm(recipient_id, sender_id, id)`);
  // conversation: global 또는 1:1 상대의 계정 id.
  db.exec(`CREATE TABLE IF NOT EXISTS chat_reads (
    account_id TEXT NOT NULL REFERENCES accounts(id),
    conversation TEXT NOT NULL,
    last_read_id INTEGER NOT NULL,
    PRIMARY KEY (account_id, conversation)
  )`);
}

/** 버전 오름차순으로 추가만 한다. 이미 적용된 항목은 수정하지 않는다. */
export const migrations: Migration[] = [
  {
    version: 1,
    name: "init_meta",
    up(db) {
      db.exec(`CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
      db.prepare(`INSERT INTO app_meta (key, value) VALUES ('created_at', ?)`).run(new Date().toISOString());
    },
  },
  {
    version: 2,
    name: "players_input_balance",
    up(db) {
      // 임시 개발용 플레이어. 3단계(계정)에서 계정 테이블과 연결한다.
      db.exec(`CREATE TABLE players (
        id TEXT PRIMARY KEY,
        input_balance INTEGER NOT NULL DEFAULT 0,
        last_input_sync_ms INTEGER NOT NULL
      )`);
      // 재전송 중복 방지: 같은 (플레이어, 묶음 번호)는 한 번만 반영한다.
      db.exec(`CREATE TABLE input_batches (
        player_id TEXT NOT NULL REFERENCES players(id),
        batch_id TEXT NOT NULL,
        delta INTEGER NOT NULL,
        accepted INTEGER NOT NULL,
        created_at_ms INTEGER NOT NULL,
        PRIMARY KEY (player_id, batch_id)
      )`);
    },
  },
  {
    version: 3,
    name: "accounts_sessions",
    up(db) {
      db.exec(`CREATE TABLE accounts (
        id TEXT PRIMARY KEY,
        login_id TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('player','admin')),
        created_at_ms INTEGER NOT NULL
      )`);
      // 계정당 세션 1개를 UNIQUE 로 보장한다. token_hash 는 토큰 원문이 아니라 SHA-256 해시.
      db.exec(`CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        account_id TEXT NOT NULL UNIQUE REFERENCES accounts(id),
        created_at_ms INTEGER NOT NULL,
        last_seen_ms INTEGER NOT NULL
      )`);
    },
  },
  {
    version: 4,
    name: "invites_resets",
    up(db) {
      // 운영자가 목록에서 다시 볼 수 있어야 하므로 초대 코드는 원문(정규화 8자)으로 저장한다.
      db.exec(`CREATE TABLE invite_codes (
        code TEXT PRIMARY KEY,
        created_by TEXT NOT NULL REFERENCES accounts(id),
        created_at_ms INTEGER NOT NULL,
        used_by TEXT REFERENCES accounts(id),
        used_at_ms INTEGER
      )`);
      // 계정당 유효 재설정 코드 1개. 원문은 저장하지 않고 SHA-256 해시만 둔다.
      db.exec(`CREATE TABLE password_reset_codes (
        account_id TEXT PRIMARY KEY REFERENCES accounts(id),
        code_hash TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL,
        used_at_ms INTEGER
      )`);
    },
  },
  {
    version: 5,
    name: "drop_dev_player",
    up(db) {
      // 임시 플레이어(dev-player)의 시험 데이터를 지운다. 입력은 이제 계정 id 기준이다.
      db.prepare(`DELETE FROM input_batches WHERE player_id = ?`).run("dev-player");
      db.prepare(`DELETE FROM players WHERE id = ?`).run("dev-player");
    },
  },
  {
    version: 6,
    name: "starter_creatures",
    up(db) {
      db.exec(`CREATE TABLE creatures (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        species_id INTEGER NOT NULL,
        level INTEGER NOT NULL DEFAULT 1,
        exp INTEGER NOT NULL DEFAULT 0,
        nature_id INTEGER NOT NULL,
        ability_id INTEGER NOT NULL,
        ability_hidden INTEGER NOT NULL,
        iv_hp INTEGER NOT NULL, iv_atk INTEGER NOT NULL, iv_def INTEGER NOT NULL,
        iv_spa INTEGER NOT NULL, iv_spd INTEGER NOT NULL, iv_spe INTEGER NOT NULL,
        ev_hp INTEGER NOT NULL DEFAULT 0, ev_atk INTEGER NOT NULL DEFAULT 0, ev_def INTEGER NOT NULL DEFAULT 0,
        ev_spa INTEGER NOT NULL DEFAULT 0, ev_spd INTEGER NOT NULL DEFAULT 0, ev_spe INTEGER NOT NULL DEFAULT 0,
        acquired_via TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      )`);
      db.exec(`CREATE INDEX creatures_account ON creatures(account_id)`);
      // 계정당 스타팅 후보 한 벌. 저장해 두어 재접속·재요청에도 같은 후보를 돌려준다.
      db.exec(`CREATE TABLE starter_offers (
        account_id TEXT PRIMARY KEY REFERENCES accounts(id),
        candidates TEXT NOT NULL,
        rerolls_used INTEGER NOT NULL DEFAULT 0,
        chosen_creature_id TEXT REFERENCES creatures(id),
        created_at_ms INTEGER NOT NULL,
        updated_at_ms INTEGER NOT NULL
      )`);
      db.exec(`ALTER TABLE players ADD COLUMN representative_creature_id TEXT`);
    },
  },
  {
    version: 7,
    name: "box_timer",
    up(db) {
      // progress_ms: 다음 상자까지 쌓인 시간(체크포인트 값). has_box: 상자 보유. selected_town: 선택한 마을 세대(1~9).
      db.exec(`ALTER TABLE players ADD COLUMN progress_ms INTEGER NOT NULL DEFAULT 0`);
      db.exec(`ALTER TABLE players ADD COLUMN has_box INTEGER NOT NULL DEFAULT 0`);
      db.exec(`ALTER TABLE players ADD COLUMN selected_town INTEGER NOT NULL DEFAULT 1`);
    },
  },
  {
    version: 8,
    name: "box_open",
    up(db) {
      // 알 보유 수(부화는 7단계). 단순하게 players 의 열로 둔다.
      db.exec(`ALTER TABLE players ADD COLUMN eggs INTEGER NOT NULL DEFAULT 0`);
      // 개봉 기록: 같은 (계정, requestId) 재요청에 처음 결과를 그대로 돌려준다.
      db.exec(`CREATE TABLE box_opens (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        request_id TEXT NOT NULL,
        result_json TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, request_id)
      )`);
    },
  },
  {
    version: 9,
    name: "auth_attempts",
    up(db) {
      // 가입(IP 해시)·재설정(아이디 해시) 실패 기록. 원문은 저장하지 않는다.
      db.exec(`CREATE TABLE auth_attempts (
        kind TEXT NOT NULL,
        key_hash TEXT NOT NULL,
        at_ms INTEGER NOT NULL
      )`);
      db.exec(`CREATE INDEX auth_attempts_key ON auth_attempts(kind, key_hash, at_ms)`);
    },
  },
  {
    version: 10,
    name: "party_and_pc_boxes",
    up: applyPartyAndPcBoxes,
  },
  {
    version: 11,
    name: "chat",
    up: applyChat,
  },
  {
    version: 12,
    name: "actions",
    up(db) {
      // 액션 시퀀스 큐: 계정별 마지막 처리 번호와, 번호별 저장 응답(재전송 시 그대로 돌려준다).
      // 맥 브랜치 DB는 10번으로 이미 만들었을 수 있어 있는 것은 건너뛴다.
      if (!columnNames(db, "players").has("action_seq")) db.exec(`ALTER TABLE players ADD COLUMN action_seq INTEGER NOT NULL DEFAULT 0`);
      db.exec(`CREATE TABLE IF NOT EXISTS actions (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        seq INTEGER NOT NULL,
        kind TEXT NOT NULL,
        response_json TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, seq)
      )`);
    },
  },
  {
    version: 13,
    name: "repair_mac_branch_db",
    up(db) {
      // 맥 브랜치 DB(10=actions, 11=team)는 10·11 이 이미 "적용됨" 으로 기록돼 파티·박스·채팅이 비어 있다.
      // 10·11 의 내용을 다시 적용한다. 이미 있으면 아무것도 하지 않는다. players.team_json 은 그대로 두고 쓰지 않는다.
      applyPartyAndPcBoxes(db);
      applyChat(db);
    },
  },
  {
    version: 14,
    name: "trainer",
    up(db) {
      // 주인공 모습(NULL = 아직 안 고름). 이미 있으면 건너뛴다.
      if (!columnNames(db, "players").has("trainer")) db.exec(`ALTER TABLE players ADD COLUMN trainer TEXT`);
    },
  },
  {
    version: 15,
    name: "trainer_name",
    up(db) {
      // 트레이너 이름(NULL = 아직 안 정함)과 대소문자 무시 중복 검사용 키. 이미 있으면 건너뛴다.
      const cols = columnNames(db, "players");
      if (!cols.has("trainer_name")) db.exec(`ALTER TABLE players ADD COLUMN trainer_name TEXT`);
      if (!cols.has("trainer_name_key")) db.exec(`ALTER TABLE players ADD COLUMN trainer_name_key TEXT`);
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_players_trainer_name_key ON players(trainer_name_key)`);
    },
  },
  {
    version: 16,
    name: "player_items",
    up(db) {
      // 가진 물건(중요한 물건). 계정당 물건 하나는 한 개만 가진다.
      db.exec(`CREATE TABLE IF NOT EXISTS player_items (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        item TEXT NOT NULL,
        acquired_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, item)
      )`);
    },
  },
  {
    version: 17,
    name: "battle_state",
    up(db) {
      // 개체의 전투 후 상태(NULL = 가득/기본)와 진행 중인 야생 전투(계정당 하나).
      const cols = columnNames(db, "creatures");
      if (!cols.has("cur_hp")) db.exec(`ALTER TABLE creatures ADD COLUMN cur_hp INTEGER`);
      if (!cols.has("moves_json")) db.exec(`ALTER TABLE creatures ADD COLUMN moves_json TEXT`);
      if (!cols.has("status")) db.exec(`ALTER TABLE creatures ADD COLUMN status TEXT`);
      db.exec(`CREATE TABLE IF NOT EXISTS wild_battles (
        account_id TEXT PRIMARY KEY REFERENCES accounts(id),
        state_json TEXT NOT NULL,
        meta_json TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      )`);
    },
  },
  {
    version: 18,
    name: "bag_items",
    up(db) {
      // 쌓이는 물건(볼 등)의 개수와, 같은 구매 요청을 다시 받았을 때 두 번 처리하지 않기 위한 요청 번호.
      db.exec(`CREATE TABLE IF NOT EXISTS player_bag (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        item TEXT NOT NULL,
        qty INTEGER NOT NULL CHECK (qty >= 0),
        PRIMARY KEY (account_id, item)
      )`);
      db.exec(`CREATE TABLE IF NOT EXISTS shop_requests (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        request_id TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, request_id)
      )`);
    },
  },
  {
    version: 19,
    name: "player_position",
    up(db) {
      // 필드에서 마지막으로 있던 칸(접속을 끊을 때 저장). 처음에는 비어 있고 광장 한가운데에서 시작한다.
      const cols = columnNames(db, "players");
      if (!cols.has("last_x")) db.exec(`ALTER TABLE players ADD COLUMN last_x INTEGER`);
      if (!cols.has("last_y")) db.exec(`ALTER TABLE players ADD COLUMN last_y INTEGER`);
    },
  },
  {
    version: 20,
    name: "creature_trade_origin",
    up(db) {
      // 교환으로 받은 개체 표시(traded)와 원래 주인(어버이) 트레이너 이름. NULL 이면 현재 소유자가 어버이다.
      const cols = columnNames(db, "creatures");
      if (!cols.has("traded")) db.exec(`ALTER TABLE creatures ADD COLUMN traded INTEGER NOT NULL DEFAULT 0`);
      if (!cols.has("original_trainer_name")) db.exec(`ALTER TABLE creatures ADD COLUMN original_trainer_name TEXT`);
    },
  },
  {
    version: 21,
    name: "reset_field_positions",
    up(db) {
      // 월드 좌표가 바뀌었다(④·동굴 배치). 저장된 마지막 위치가 엉뚱한 곳을 가리키므로 모두 비워 광장 시작 지점에서 다시 시작한다.
      const cols = columnNames(db, "players");
      if (cols.has("last_x") && cols.has("last_y")) db.exec(`UPDATE players SET last_x = NULL, last_y = NULL`);
    },
  },
  {
    version: 22,
    name: "forgotten_moves",
    up(db) {
      // 개체가 교체로 잊은 기술 id 배열(JSON). NULL 이면 없음. 이 기술을 다시 떠올리려면 입력 2,000회가 든다(교환해도 개체에 남는다).
      const cols = columnNames(db, "creatures");
      if (!cols.has("forgotten_moves_json")) db.exec(`ALTER TABLE creatures ADD COLUMN forgotten_moves_json TEXT`);
    },
  },
  {
    version: 23,
    name: "badges_and_trainer_defeats",
    up(db) {
      // 뱃지(개수로 센다)와 이긴 트레이너 기록. PRIMARY KEY 가 중복 지급을 막는다.
      db.exec(`CREATE TABLE IF NOT EXISTS badges (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        badge_id TEXT NOT NULL,
        earned_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, badge_id)
      )`);
      db.exec(`CREATE TABLE IF NOT EXISTS trainer_defeats (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        trainer_id TEXT NOT NULL,
        defeated_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, trainer_id)
      )`);
    },
  },
  {
    version: 24,
    name: "visited_towns",
    up(db) {
      // 가 본 마을(공중날기 도착지). town_id: plaza(광장)·tc-town(태초마을)·jh-town(도라지시티). 광장은 기록이 없어도 쓸 수 있다.
      db.exec(`CREATE TABLE IF NOT EXISTS visited_towns (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        town_id TEXT NOT NULL,
        first_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, town_id)
      )`);
    },
  },
  {
    version: 25,
    name: "grant_hm_surf_to_leader_winners",
    up(db) {
      // 파도타기 비전머신을 관장 웅 보상에 더했다(2026-11-23). 이미 웅을 이긴 계정에는 가방에 1개를 따로 준다.
      // 가방은 (계정, 물건) 이 키라 다시 실행해도 두 번 주지 않는다(비전머신은 1개로 충분하다).
      db.exec(`INSERT INTO player_bag (account_id, item, qty)
        SELECT account_id, 'hm-surf', 1 FROM trainer_defeats WHERE trainer_id = 'tc-gym-leader'
        ON CONFLICT(account_id, item) DO NOTHING`);
    },
  },
  {
    version: 26,
    name: "legendary_caught",
    up(db) {
      // 전설 포켓몬(쌍둥이섬 아르티노 등)을 잡은 기록. 잡은 계정에는 다시 나타나지 않는다. PRIMARY KEY 가 중복 기록을 막는다.
      db.exec(`CREATE TABLE IF NOT EXISTS legendary_caught (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        legendary_id TEXT NOT NULL,
        caught_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, legendary_id)
      )`);
    },
  },
  {
    version: 27,
    name: "pokedex",
    up(db) {
      // 도감: 계정별로 본 종(seen_at_ms)과 잡은 종(caught_at_ms, 잡았으면 NOT NULL). 잡은 종은 본 것이기도 하다.
      db.exec(`CREATE TABLE IF NOT EXISTS pokedex (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        species_id INTEGER NOT NULL,
        seen_at_ms INTEGER NOT NULL,
        caught_at_ms INTEGER,
        PRIMARY KEY (account_id, species_id)
      )`);
      // 기존 계정: 지금 가진 포켓몬(파티·박스)의 종을 본 것이자 잡은 것으로 한 번 채운다. 시각은 가진 개체 중 가장 이른 획득 시각.
      db.exec(`INSERT OR IGNORE INTO pokedex (account_id, species_id, seen_at_ms, caught_at_ms)
        SELECT account_id, species_id, MIN(created_at_ms), MIN(created_at_ms) FROM creatures GROUP BY account_id, species_id`);
    },
  },
  {
    version: 28,
    name: "data_fixes",
    up(db) {
      // 게임 데이터(종 진화 정보)가 필요해서 SQL 만으로 못 하는 일회성 보정이 끝났다는 표시. 서버 시작 때 실행한다(dex.ts backfillDexPrevos).
      db.exec(`CREATE TABLE IF NOT EXISTS data_fixes (
        name TEXT PRIMARY KEY,
        applied_at_ms INTEGER NOT NULL
      )`);
    },
  },
  {
    version: 29,
    name: "shiny",
    up(db) {
      // 이로치: 개체마다 1/100 로 서버가 획득 순간 한 번 추첨해 저장한다(0/1). 이전에 얻은 개체는 일반(소급 추첨 없음).
      db.exec(`ALTER TABLE creatures ADD COLUMN shiny INTEGER NOT NULL DEFAULT 0`);
      // 도감: 이로치로 잡은 적이 있는 종(일반과 별도 칸). 이미 가진 종이 다시 나와도 이로치일 수 있어 따로 기록한다.
      db.exec(`ALTER TABLE pokedex ADD COLUMN shiny_caught_at_ms INTEGER`);
    },
  },
  {
    version: 30,
    name: "egg_hatches",
    up(db) {
      // 부화 기록: 같은 (계정, requestId) 재요청에 처음 결과를 그대로 돌려준다(상자 개봉 box_opens 와 같은 방식).
      db.exec(`CREATE TABLE IF NOT EXISTS egg_hatches (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        request_id TEXT NOT NULL,
        result_json TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, request_id)
      )`);
    },
  },
  {
    version: 31,
    name: "grant_rock_cd_to_leader_winners",
    up(db) {
      // 관장 웅 보상에 바위 기술머신 CD(tm-157 스톤샤워)를 더했다(2026-11-24). 이미 웅을 이긴 계정에는 1개를 따로 준다.
      // 가방은 (계정, 물건) 이 키라 이미 가진 계정은 건드리지 않아 다시 실행해도 늘지 않는다.
      db.exec(`INSERT INTO player_bag (account_id, item, qty)
        SELECT account_id, 'tm-157', 1 FROM trainer_defeats WHERE trainer_id = 'tc-gym-leader'
        ON CONFLICT(account_id, item) DO NOTHING`);
    },
  },
  {
    version: 32,
    name: "field_pickups_and_rock_smash",
    up(db) {
      // 고정 위치 줍기 아이템(알프의 유적 등): 계정마다 한 번만. PRIMARY KEY 가 중복 지급을 막는다(지도 `pickup:` 줄의 식별자).
      db.exec(`CREATE TABLE IF NOT EXISTS field_pickups (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        pickup_id TEXT NOT NULL,
        taken_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, pickup_id)
      )`);
      // 바위깨기 비전머신을 관장 팔콘 보상에 더했다(2026-11-25). 이미 팔콘을 이긴 계정에는 가방에 1개를 따로 준다(다시 실행해도 늘지 않는다).
      db.exec(`INSERT INTO player_bag (account_id, item, qty)
        SELECT account_id, 'hm-rock-smash', 1 FROM trainer_defeats WHERE trainer_id = 'jh-gym-leader'
        ON CONFLICT(account_id, item) DO NOTHING`);
    },
  },
  {
    version: 33,
    name: "waterfall_hm_for_falcon_winners",
    up(db) {
      // 폭포오르기 비전머신을 관장 팔콘 보상에 더했다(2026-11-26). 이미 팔콘을 이긴 계정에는 가방에 1개를 따로 준다(다시 실행해도 늘지 않는다).
      db.exec(`INSERT INTO player_bag (account_id, item, qty)
        SELECT account_id, 'hm-waterfall', 1 FROM trainer_defeats WHERE trainer_id = 'jh-gym-leader'
        ON CONFLICT(account_id, item) DO NOTHING`);
    },
  },
  {
    version: 34,
    name: "gen2_starter_gift",
    up(db) {
      // 2세대를 열 때(2026-11-26) 이미 스타팅을 고른 계정에 한 번 주는 선물: 2세대 스타팅 3마리 중 1마리.
      // 이 마이그레이션이 도는 순간 스타팅을 고른 계정만 행이 생긴다(이후 가입자는 처음부터 6마리 중 3마리를 받으므로 선물 없음).
      // creature_id 가 채워지면 받은 것. PRIMARY KEY 가 중복 지급을 막는다.
      db.exec(`CREATE TABLE IF NOT EXISTS starter_gifts (
        account_id TEXT PRIMARY KEY REFERENCES accounts(id),
        creature_id TEXT,
        claimed_at_ms INTEGER
      )`);
      db.exec(`INSERT OR IGNORE INTO starter_gifts (account_id) SELECT account_id FROM starter_offers WHERE chosen_creature_id IS NOT NULL`);
      // 아직 스타팅을 고르지 않은 계정의 후보는 1세대 3마리로 정해져 있다. 지워서 6마리 중 새로 뽑게 한다.
      db.exec(`DELETE FROM starter_offers WHERE chosen_creature_id IS NULL`);
    },
  },
  {
    version: 35,
    name: "creature_form",
    up(db) {
      // 모양(안농 글자 a~z·exclamation·question). NULL 이면 기본 모양. 그림만 바꾼다(2026-11-30, 알프 유적 퍼즐 방).
      db.exec(`ALTER TABLE creatures ADD COLUMN form TEXT`);
    },
  },
  {
    version: 36,
    name: "alph_puzzles",
    up(db) {
      // 알프의 유적 슬라이드 퍼즐을 푼 기록(2026-11-30). PRIMARY KEY 가 같은 퍼즐을 두 번 기록하지 않게 한다.
      db.exec(`CREATE TABLE IF NOT EXISTS alph_puzzles (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        puzzle_id TEXT NOT NULL,
        solved_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, puzzle_id)
      )`);
    },
  },
  {
    version: 37,
    name: "alph_hidden_rooms",
    up(db) {
      // 알프의 유적 숨은 아이템 방을 연 기록(2026-12-01). PRIMARY KEY 가 같은 방을 두 번 열어(로프를 또 쓰는 일) 기록하지 않게 한다.
      db.exec(`CREATE TABLE IF NOT EXISTS alph_hidden_rooms (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        puzzle_id TEXT NOT NULL,
        opened_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, puzzle_id)
      )`);
      // 플래시 기술머신 CD(tm-148)를 관장 팔콘 보상에 더했다. 이미 팔콘을 이긴 계정에는 가방에 1개를 따로 준다(이미 가졌으면 그대로, 다시 실행해도 늘지 않는다).
      db.exec(`INSERT INTO player_bag (account_id, item, qty)
        SELECT account_id, 'tm-148', 1 FROM trainer_defeats WHERE trainer_id = 'jh-gym-leader'
        ON CONFLICT(account_id, item) DO NOTHING`);
    },
  },
  {
    version: 38,
    name: "box_picks",
    up(db) {
      // 운영자가 정해 둔 "다음 상자 포켓몬"(2026-12-08, 서버 명령 box:pick). species_ids 는 후보 도감번호 JSON 배열.
      // 그 계정의 상자가 다음에 한 번 열릴 때 후보 중 하나가 나오고(알 대신), 행은 지워진다.
      db.exec(`CREATE TABLE IF NOT EXISTS box_picks (
        account_id TEXT PRIMARY KEY REFERENCES accounts(id),
        species_ids TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      )`);
    },
  },
  {
    version: 39,
    name: "dex_rewards",
    up(db) {
      // 도감 세대 완성 보상 받음 기록(2026-12-09). 기본 키가 같은 단계를 두 번 받지 못하게 한다. stage 는 'half'(절반)·'full'(완성).
      db.exec(`CREATE TABLE IF NOT EXISTS dex_rewards (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        generation INTEGER NOT NULL,
        stage TEXT NOT NULL,
        claimed_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, generation, stage)
      )`);
    },
  },
  {
    version: 40,
    name: "berry_picks",
    up(db) {
      // 열매나무 따기 기록(2026-12-10): 나무마다 계정당 한국 시간(KST) 하루에 한 번. day 는 KST 날짜 번호(shared kstDay).
      // 기본 키가 같은 날 두 번 지급을 막고, 지난 날 행은 다음 날 따기에 영향이 없다.
      db.exec(`CREATE TABLE IF NOT EXISTS berry_picks (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        tree_id TEXT NOT NULL,
        day INTEGER NOT NULL,
        picked_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, tree_id, day)
      )`);
    },
  },
  {
    version: 41,
    name: "rock_climb_hm_for_falcon_winners",
    up(db) {
      // 암벽오르기 비전머신을 관장 팔콘 보상에 더했다(2026-12-10). 이미 팔콘을 이긴 계정에는 가방에 1개를 따로 준다(다시 실행해도 늘지 않는다).
      db.exec(`INSERT INTO player_bag (account_id, item, qty)
        SELECT account_id, 'hm-rock-climb', 1 FROM trainer_defeats WHERE trainer_id = 'jh-gym-leader'
        ON CONFLICT(account_id, item) DO NOTHING`);
    },
  },
  {
    version: 42,
    name: "league_runs_and_clears",
    up(db) {
      // 포켓몬리그 연전(2026-12-14). league_runs: 지금 도전 중인 계정당 한 줄, step = 이긴 방 수(0~5, 5 = 챔피언까지 이김).
      // 지거나·센터에서 회복하거나·리그 밖(필드)으로 나가면 지운다(일목부터 다시). league_clears: 챔피언을 이길 때마다 한 줄(전당 기록은 다음 단계).
      db.exec(`CREATE TABLE IF NOT EXISTS league_runs (
        account_id TEXT PRIMARY KEY REFERENCES accounts(id),
        step INTEGER NOT NULL,
        started_at_ms INTEGER NOT NULL
      )`);
      db.exec(`CREATE TABLE IF NOT EXISTS league_clears (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        cleared_at_ms INTEGER NOT NULL
      )`);
    },
  },
  {
    version: 43,
    name: "hall_of_fame",
    up(db) {
      // 명예의 전당(2026-12-14): league_clears 한 줄 = 우승 한 번. party_json 은 그때 파티, reward_* 는 처음 우승이라 받은 보상(없으면 0·NULL).
      // league_rewards 는 계정당 한 번만 주기 위한 표(PRIMARY KEY 로 재처리해도 두 번 못 준다).
      const cols = columnNames(db, "league_clears");
      if (!cols.has("party_json")) db.exec(`ALTER TABLE league_clears ADD COLUMN party_json TEXT`);
      if (!cols.has("reward_input")) db.exec(`ALTER TABLE league_clears ADD COLUMN reward_input INTEGER NOT NULL DEFAULT 0`);
      if (!cols.has("reward_item")) db.exec(`ALTER TABLE league_clears ADD COLUMN reward_item TEXT`);
      db.exec(`CREATE INDEX IF NOT EXISTS league_clears_time ON league_clears(cleared_at_ms)`);
      db.exec(`CREATE TABLE IF NOT EXISTS league_rewards (
        account_id TEXT PRIMARY KEY REFERENCES accounts(id),
        claimed_at_ms INTEGER NOT NULL
      )`);
      // 3단계에서 이미 우승 기록이 있는 계정은 보상을 받은 것으로 막지 않는다(그 기록엔 보상이 없었다) — 다음 우승이 첫 보상이 된다.
    },
  },
  {
    version: 44,
    name: "event_gifts",
    up(db) {
      // 이스터에그 ① 크리스마스·새해 선물(2026-12-14): 계정당 이벤트·해(KST)마다 한 번. PRIMARY KEY 가 재처리·재전송에도 두 번 지급을 막는다.
      db.exec(`CREATE TABLE IF NOT EXISTS event_gifts (
        account_id TEXT NOT NULL REFERENCES accounts(id),
        event TEXT NOT NULL,
        year INTEGER NOT NULL,
        claimed_at_ms INTEGER NOT NULL,
        PRIMARY KEY (account_id, event, year)
      )`);
    },
  },
  {
    version: 45,
    name: "red_defeats",
    up(db) {
      // 이스터에그 ② 은빛산 정상의 레드(2026-12-14): 보상 없이 기록만. 처음 이긴 시각·마지막 시각·횟수.
      db.exec(`CREATE TABLE IF NOT EXISTS red_defeats (
        account_id TEXT PRIMARY KEY REFERENCES accounts(id),
        first_at_ms INTEGER NOT NULL,
        last_at_ms INTEGER NOT NULL,
        wins INTEGER NOT NULL
      )`);
    },
  },
  {
    version: 46,
    name: "devroom_certificates",
    up(db) {
      // 이스터에그 ③ 개발자 방(2026-12-14): 도감 완성 증서를 받은 기록(계정당 한 번). 증서 물건은 player_items 에 같이 넣는다.
      db.exec(`CREATE TABLE IF NOT EXISTS devroom_certificates (
        account_id TEXT PRIMARY KEY REFERENCES accounts(id),
        claimed_at_ms INTEGER NOT NULL
      )`);
    },
  },
  {
    version: 47,
    name: "treasure_hunt",
    up(db) {
      // 이스터에그 ④ 보물찾기(2026-12-14): 진행(찾은 칸 수, 계정당 한 줄)과 이로치 확정 알 수. shiny_eggs ≤ eggs 이고 부화 때 먼저 쓴다.
      db.exec(`CREATE TABLE IF NOT EXISTS treasure_progress (
        account_id TEXT PRIMARY KEY REFERENCES accounts(id),
        progress INTEGER NOT NULL,
        updated_at_ms INTEGER NOT NULL
      )`);
      db.exec(`ALTER TABLE players ADD COLUMN shiny_eggs INTEGER NOT NULL DEFAULT 0`);
    },
  },
  {
    version: 48,
    name: "rare_balls",
    up(db) {
      // 이스터에그 ⑤ 희귀 아이템볼(2026-12-14): 계정당 KST 하루 한 줄(UNIQUE) = 하루 최대 한 번 나온다.
      // kind 는 주울 때까지 앱에 알리지 않는다. expired_at_ms = 구간을 나가 사라진 볼, picked_at_ms = 주운 볼(지급은 한 번).
      db.exec(`CREATE TABLE IF NOT EXISTS rare_balls (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        day INTEGER NOT NULL,
        map_id TEXT NOT NULL,
        x INTEGER NOT NULL,
        y INTEGER NOT NULL,
        kind TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL,
        picked_at_ms INTEGER,
        expired_at_ms INTEGER,
        UNIQUE (account_id, day)
      )`);
    },
  },
  {
    version: 49,
    name: "any_eggs",
    up(db) {
      // 2026 크리스마스 선물(2026-12-24): 전체 포켓몬에서 이로치로 부화하는 알 수. any_eggs + shiny_eggs ≤ eggs 이고 부화 때 가장 먼저 쓴다.
      db.exec(`ALTER TABLE players ADD COLUMN any_eggs INTEGER NOT NULL DEFAULT 0`);
    },
  },
];
