import fs from "node:fs";
import path from "node:path";
import type { FastifyInstance } from "fastify";

/**
 * 앱 자동 업데이트용 정적 서버(Tauri updater 동적 서버 형식).
 * data/updates/manifest.json 이 최신 버전 정보를 가지고, 설치 파일은 같은 폴더에 둔다.
 * 요청에는 버전·플랫폼만 쓰며 계정 정보는 받지 않는다.
 */
export interface UpdateManifest {
  version: string;
  notes?: string;
  pub_date?: string;
  /** "windows-x86_64" 같은 키 → 업데이트 파일 이름과 서명 */
  platforms: Record<string, { file: string; signature: string }>;
}

const SEMVER = /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})(?:-[0-9A-Za-z.-]{1,32})?$/;
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const FILE_EXT = /\.(exe|sig|gz|zip|msi|dmg)$/;

/** 숫자 세 칸만 비교한다(-pre 꼬리표는 무시). 형식이 틀리면 null. */
export function parseVersion(v: string): [number, number, number] | null {
  const m = SEMVER.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** a > b 이면 양수, 같으면 0, 작으면 음수. 형식이 틀리면 null. */
export function compareVersions(a: string, b: string): number | null {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i]! - pb[i]!;
  return 0;
}

function readManifest(dir: string): UpdateManifest | null {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8")) as UpdateManifest;
    if (typeof m.version !== "string" || !parseVersion(m.version) || typeof m.platforms !== "object" || !m.platforms) return null;
    return m;
  } catch {
    return null;
  }
}

export function registerUpdates(app: FastifyInstance, dir: string | null, baseUrl: string | null): void {
  app.get("/updates/files/:file", async (req, reply) => {
    const name = (req.params as { file: string }).file;
    const ok = dir && FILE_NAME.test(name) && !name.includes("..") && FILE_EXT.test(name);
    const file = ok ? path.join(dir, name) : null;
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      reply.code(404);
      return { error: "not_found" };
    }
    reply.header("content-type", name.endsWith(".sig") ? "text/plain" : "application/octet-stream").header("cache-control", "no-cache");
    return fs.createReadStream(file);
  });

  app.get("/updates/:target/:arch/:version", async (req, reply) => {
    const { target, arch, version } = req.params as { target: string; arch: string; version: string };
    const m = dir && /^[a-z]{3,10}$/.test(target) && /^[a-z0-9_]{3,10}$/.test(arch) ? readManifest(dir) : null;
    const entry = m?.platforms[`${target}-${arch}`];
    const cmp = m ? compareVersions(m.version, version) : null;
    if (!m || !entry || cmp === null || cmp <= 0 || !FILE_NAME.test(entry.file)) return reply.code(204).send();
    const base = baseUrl ?? `${req.protocol}://${req.headers.host ?? req.hostname}`;
    return {
      version: m.version,
      notes: m.notes ?? "",
      pub_date: m.pub_date,
      url: `${base.replace(/\/+$/, "")}/updates/files/${entry.file}`,
      signature: entry.signature,
    };
  });
}
