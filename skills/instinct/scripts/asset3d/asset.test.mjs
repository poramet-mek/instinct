// Run: node --test skills/instinct/scripts/asset3d/asset.test.mjs
// The tests that need Blender are skipped when it is not on this machine.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { findBlender, parse } from "./asset.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "instinct asset test ")); // the space is deliberate
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...args) => spawnSync(process.execPath, [path.join(here, "asset.mjs"), ...args], { encoding: "utf8" });
const skip = findBlender() ? false : "Blender not found";

test("arguments: flags, files and what follows --", () => {
  assert.deepEqual(parse(["a.glb", "--out", "d", "--no-render", "--", "--x"]), { flags: { out: "d", "no-render": true }, rest: ["a.glb"], passed: ["--x"] });
  assert.throws(() => parse(["--out"]), /needs a value/);
});

test("Blender: the variable wins, a wrong one is not replaced, the newest tool folder is taken", () => {
  const exe = process.platform === "win32" ? "blender.exe" : "blender";
  for (const version of ["blender-5.2.6", "blender-5.10.0"]) {
    fs.mkdirSync(path.join(tmp, ".instinct", "tools", version), { recursive: true });
    fs.writeFileSync(path.join(tmp, ".instinct", "tools", version, exe), "");
  }
  assert.match(findBlender({}, tmp), /blender-5\.10\.0/);
  assert.equal(findBlender({ INSTINCT_BLENDER: path.join(tmp, "nope") }, tmp), null);
});

test("bad input stops with a message", () => {
  assert.equal(run("inspect").status, 2);
  assert.match(run("view", path.join(tmp, "none.glb")).stderr, /No such file/);
});

const build = `import bpy, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.5))
if "flip" in sys.argv:
    bpy.context.object.data.flip_normals()
bpy.ops.export_scene.gltf(filepath=sys.argv[sys.argv.index("--") + 1])
`;

test("inspect measures a good cube, fails a broken one, and renders", { skip }, () => {
  const script = path.join(tmp, "build.py");
  const spec = path.join(tmp, "spec.json");
  fs.writeFileSync(script, build);
  fs.writeFileSync(spec, JSON.stringify({ height_m: 1, on_ground: true, max_triangles: 12, max_open_edges: 0 }));
  const good = path.join(tmp, "good.glb");
  const bad = path.join(tmp, "bad.glb");
  assert.equal(run("run", script, "--", good).status, 0);
  assert.equal(run("run", script, "--", bad, "flip").status, 0);

  const passed = run("inspect", good, "--spec", spec, "--out", path.join(tmp, "good"), "--size", "64");
  assert.equal(passed.status, 0, passed.stdout + passed.stderr);
  assert.ok(fs.statSync(path.join(tmp, "good", "sheet.png")).size > 0);
  const report = JSON.parse(fs.readFileSync(path.join(tmp, "good", "report.json"), "utf8"));
  assert.equal(report.measured.triangles, 12);
  assert.equal(report.measured.open_edges, 0);

  const failed = run("inspect", bad, "--spec", spec, "--out", path.join(tmp, "bad"), "--no-render");
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /FAIL {2}parts inside out/);

  fs.writeFileSync(spec, JSON.stringify({ max_trianglez: 1 }));
  assert.match(run("inspect", good, "--spec", spec, "--out", path.join(tmp, "typo"), "--no-render").stderr, /Unknown spec keys/);
});

const draw = `import bpy, sys
import numpy as np
kind, out = sys.argv[sys.argv.index("--") + 1:]
picture = np.ones((200, 160, 4), dtype=np.float32)
if kind == "noisy":
    picture[..., :3] = np.random.default_rng(1).random((200, 160, 3))
picture[0 if kind == "cut" else 20:180, 60:100, :3] = (0.1, 0.2, 0.8)
picture[90:110, 30:130, :3] = (0.8, 0.6, 0.1)
picture[95:105, 75:85, :3] = 1
image = bpy.data.images.new("p", 160, 200)
image.pixels.foreach_set(picture.ravel())
image.filepath_raw = out
image.file_format = "PNG"
image.save()
`;

test("relief makes a closed mesh of the right size, and refuses a bad picture", { skip }, () => {
  const script = path.join(tmp, "draw.py");
  const spec = path.join(tmp, "relief.json");
  fs.writeFileSync(script, draw);
  fs.writeFileSync(spec, JSON.stringify({ height_m: 1, max_open_edges: 0, max_materials: 1, on_ground: true }));
  const picture = (kind) => { const out = path.join(tmp, `${kind}.png`); assert.equal(run("run", script, "--", kind, out).status, 0); return out; };
  const model = path.join(tmp, "relief.glb");
  const made = run("relief", picture("good"), "--out", model, "--height", "1", "--thickness", "0:0.05");
  assert.equal(made.status, 0, made.stderr);
  const checked = run("inspect", model, "--spec", spec, "--out", path.join(tmp, "relief"), "--no-render");
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);
  const { size_m } = JSON.parse(fs.readFileSync(path.join(tmp, "relief", "report.json"), "utf8")).measured;
  assert.ok(Math.abs(size_m.width - 100 / 160) < 0.03, `width ${size_m.width}`);
  assert.ok(Math.abs(size_m.depth - 0.05) < 0.005, `depth ${size_m.depth}`);
  for (const [kind, message] of [["noisy", /not plain/], ["cut", /touches the edge/]])
    assert.match(run("relief", picture(kind), "--out", path.join(tmp, "no.glb"), "--height", "1").stderr, message);
});

test("view serves the page and the model, and nothing else", async () => {
  const model = path.join(tmp, "m.glb");
  fs.writeFileSync(model, "glb");
  const child = spawn(process.execPath, [path.join(here, "asset.mjs"), "view", model, "--port", "4397"]);
  try {
    await new Promise((ok, no) => { child.stdout.once("data", ok); child.once("exit", no); });
    assert.equal(await (await fetch("http://127.0.0.1:4397/model.glb")).text(), "glb");
    assert.match(await (await fetch("http://127.0.0.1:4397/")).text(), /Asset viewer/);
    assert.equal((await fetch("http://127.0.0.1:4397/asset.mjs")).status, 404);
  } finally {
    child.kill();
  }
});
