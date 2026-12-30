#!/usr/bin/env node
// One entry for 3D asset work, the same for every agent. Needs Node and Blender, no packages.
import { spawnSync } from "node:child_process";
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const usage = `Usage: node asset.mjs <command>
  doctor                                          find Blender and the graphics card
  run <script.py> [-- args]                       run a build script in Blender, no window
  inspect <file.glb|.blend> --out <dir> [--spec <spec.json>] [--views a,b] [--size 768] [--no-render]
                                                  measure the asset, compare with the spec, render the views
  relief <picture> --out <file.glb> --height <m> [--thickness 0:0.03,1:0.01] [--origin 0] [--detail 60] [--texture 1024]
                                                  closed, textured mesh from a front picture on a plain background
  view <file.glb> [--port 4320]                   open viewer in a browser (Ctrl+C stops it)
Blender is taken from INSTINCT_BLENDER, then ~/.instinct/tools/blender-*, then PATH, then Program Files.`;

const exe = process.platform === "win32" ? "blender.exe" : "blender";

function under(dir, match) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => match.test(name))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    .map((name) => join(dir, name, exe));
}

export function findBlender(env = process.env, home = homedir()) {
  if (env.INSTINCT_BLENDER) return existsSync(env.INSTINCT_BLENDER) ? env.INSTINCT_BLENDER : null;
  const onPath = (env.PATH ?? env.Path ?? "")
    .split(process.platform === "win32" ? ";" : ":")
    .filter(Boolean)
    .map((dir) => join(dir, exe));
  return [
    ...under(join(home, ".instinct", "tools"), /^blender-/i),
    ...onPath,
    ...under("C:/Program Files/Blender Foundation", /^Blender/),
    "/Applications/Blender.app/Contents/MacOS/Blender",
  ].find((path) => existsSync(path)) ?? null;
}

function fail(message) {
  console.error(message);
  process.exit(2);
}

export function parse(argv) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--") return { flags, rest, passed: argv.slice(i + 1) };
    if (argv[i] === "--no-render") flags["no-render"] = true;
    else if (argv[i].startsWith("--")) {
      const value = argv[++i];
      if (value === undefined) throw new Error(`${argv[i - 1]} needs a value`);
      flags[argv[i - 1].slice(2)] = value;
    } else rest.push(argv[i]);
  }
  return { flags, rest, passed: [] };
}

function blender(script, args) {
  const path = findBlender();
  if (!path) fail("Blender not found. See references/asset-3d.md, section Tools.");
  const done = spawnSync(
    path,
    ["--background", "--factory-startup", "--python-exit-code", "1", "--python", script, "--", ...args],
    { stdio: "inherit" },
  );
  return done.status ?? 1;
}

function view(file, port) {
  const page = join(here, "viewer.html");
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    const [target, type] =
      path === "/" ? [page, "text/html; charset=utf-8"] : path === "/model.glb" ? [file, "model/gltf-binary"] : [];
    if (!target) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": type, "content-length": statSync(target).size, "cache-control": "no-store" });
    createReadStream(target).pipe(res);
  });
  server.on("error", (error) => fail(`Port ${port}: ${error.message}. Pass another --port.`));
  server.listen(port, "127.0.0.1", () => console.log(`${basename(file)} at http://127.0.0.1:${port}/`));
}

function main() {
  const [command, ...tail] = process.argv.slice(2);
  let args;
  try {
    args = parse(tail);
  } catch (error) {
    fail(error.message);
  }
  const { flags, rest, passed } = args;
  if (command === "doctor") {
    const path = findBlender();
    const version = path && spawnSync(path, ["--version"], { encoding: "utf8" }).stdout.split("\n")[0].trim();
    console.log(`blender: ${path ? `${version} at ${path}` : "not found"}`);
    const gpu = spawnSync("nvidia-smi", ["--query-gpu=name,memory.total", "--format=csv,noheader"], { encoding: "utf8" });
    console.log(`nvidia: ${gpu.status === 0 ? gpu.stdout.trim() : "none found"}`);
    process.exit(path ? 0 : 1);
  }
  if (!["run", "inspect", "relief", "view"].includes(command) || rest.length !== 1) fail(usage);
  const file = resolve(rest[0]);
  if (!existsSync(file)) fail(`No such file: ${file}`);
  if (command === "run") process.exit(blender(file, passed));
  if (command === "view") return view(file, Number(flags.port ?? 4320));
  if (!flags.out) fail(`${command} needs --out`);
  if (command === "relief") {
    const height = Number(flags.height);
    if (!(height > 0)) fail("relief needs --height in meters");
    const thickness = (flags.thickness ?? `0:${height * 0.03}`).split(",").map((mark) => mark.split(":").map(Number));
    if (thickness.some((mark) => mark.length !== 2 || mark.some(Number.isNaN) || mark[1] <= 0))
      fail("--thickness is <share of the height from the bottom>:<meters>, separated by commas");
    const out = resolve(flags.out);
    const config = {
      file, out, height, thickness, name: basename(out).replace(/\.glb$/i, ""), detail: Number(flags.detail ?? 60),
      tolerance: Number(flags.tolerance ?? 0.8), threshold: Number(flags.threshold ?? 0.09), texture: Number(flags.texture ?? 1024),
      origin: Number(flags.origin ?? 0),
    };
    process.exit(blender(join(here, "relief_from_image.py"), [JSON.stringify(config)]));
  }
  if (flags.spec) {
    try {
      JSON.parse(readFileSync(flags.spec, "utf8"));
    } catch (error) {
      fail(`Spec ${flags.spec}: ${error.message}`);
    }
  }
  const config = {
    file,
    out: resolve(flags.out),
    spec: flags.spec ? resolve(flags.spec) : null,
    views: flags.views ? flags.views.split(",") : null,
    size: Number(flags.size ?? 768),
    render: !flags["no-render"],
  };
  process.exit(blender(join(here, "inspect_asset.py"), [JSON.stringify(config)]));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
