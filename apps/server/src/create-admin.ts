import readline from "node:readline";
import { loadConfig } from "./config.js";
import { openDb, runMigrations } from "./db/index.js";
import { createAccount } from "./accounts.js";

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** 입력을 화면에 표시하지 않고 한 줄 읽는다. */
function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const w = rl as unknown as { _writeToOutput: (s: string) => void };
    let muted = false;
    w._writeToOutput = (s: string) => {
      if (!muted) process.stdout.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
    muted = true;
  });
}

async function readFirstLine(): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin });
  for await (const line of rl) {
    rl.close();
    return line;
  }
  return "";
}

async function main(): Promise<number> {
  const loginId = argValue("--login-id");
  if (!loginId) {
    console.error("사용법: pnpm --filter @kant/server create-admin -- --login-id <id>");
    return 2;
  }
  let password: string;
  if (process.stdin.isTTY) {
    password = await promptHidden("비밀번호: ");
    const again = await promptHidden("비밀번호 확인: ");
    if (password !== again) {
      console.error("비밀번호가 일치하지 않습니다.");
      return 1;
    }
  } else {
    password = await readFirstLine();
  }
  const db = openDb(loadConfig().dbPath);
  try {
    runMigrations(db);
    const r = await createAccount(db, loginId, password, "admin");
    if (!r.ok) {
      const msg = {
        invalid_login_id: "아이디는 3~20자의 영문 소문자, 숫자, _ 만 쓸 수 있습니다.",
        invalid_password: "비밀번호는 8~72자여야 합니다.",
        login_id_taken: "이미 있는 아이디입니다.",
      }[r.error];
      console.error(`생성 실패: ${msg}`);
      return 1;
    }
    console.log(`운영자 계정을 만들었습니다: ${r.account.loginId} (id ${r.account.id})`);
    return 0;
  } finally {
    db.close();
  }
}

process.exit(await main());
