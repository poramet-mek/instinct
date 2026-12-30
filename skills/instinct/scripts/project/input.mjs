// Which files a run tests. input names the exact files: the tree when it is clean, else a hash of the tree and what
// differs from it. Two runs with the same input tested the same files, which is how stats tells a repeat from a run after
// a change.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as lib from "./lib.mjs";

export async function inputOf(root) {
  const tree = lib.git(["rev-parse", "HEAD^{tree}"], root);
  const status = lib.git(["status", "--porcelain", "--untracked-files=all"], root);
  let input = tree;
  if (status !== "") {
    const added = (lib.git(["ls-files", "-z", "--others", "--exclude-standard"], root) || "").split("\0").filter(Boolean)
      .map((f) => { try { const s = fs.statSync(path.join(root, f)); return `${f} ${s.size} ${s.mtimeMs}`; } catch { return f; } });
    input = `dirty:${crypto.createHash("sha256").update([tree, lib.git(["diff", "HEAD", "--binary"], root), ...added].join("\n")).digest("hex").slice(0, 16)}`;
  }
  return { tree, head: lib.git(["rev-parse", "--short=10", "HEAD"], root), dirty: status !== "", input };
}
