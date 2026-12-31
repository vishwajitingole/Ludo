import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
const dir = process.env.LUDO_DATA || join(homedir(), ".ludo-data");
export const ttl = 600000;
export function save(r) {
  if (!r.g) return;
  try {
    const path = join(dir, r.code + ".json");
    if (r.g.winner !== null) {
      rmSync(path, { force: true });
      return;
    }
    const {
      code,
      n,
      goal,
      players,
      keys,
      host,
      g,
      revision,
      rules,
      locked,
      scores,
    } = r;
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(
      path + ".tmp",
      JSON.stringify({
        code,
        n,
        goal,
        players,
        keys,
        host,
        g,
        revision,
        rules,
        locked,
        scores,
        expires: Date.now() + ttl,
      }),
      { mode: 0o600 },
    );
    renameSync(path + ".tmp", path);
  } catch (e) {
    console.warn("Room storage unavailable", e.code);
  }
}
export function restore() {
  const result = [];
  let files;
  try {
    files = readdirSync(dir);
  } catch {
    return result;
  }
  for (const name of files.filter((f) => /^\d{6}\.json$/.test(f))) {
    try {
      const path = join(dir, name),
        data = JSON.parse(readFileSync(path, "utf8"));
      if (data.expires > Date.now()) result.push(data);
      else rmSync(path);
    } catch {
      console.warn("Could not load room", name);
    }
  }
  return result;
}

export function discard(code) {
  try {
    rmSync(join(dir, code + ".json"), { force: true });
  } catch (error) {
    console.warn("Could not remove expired game", error.code);
  }
}
