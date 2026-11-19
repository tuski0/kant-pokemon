import type Database from "better-sqlite3";

export interface Migration {
  version: number;
  name: string;
  /** 한 트랜잭션 안에서 실행된다. */
  up: (db: Database.Database) => void;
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
];
