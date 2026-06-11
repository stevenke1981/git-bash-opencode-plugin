#!/usr/bin/env node
/**
 * Install git-bash-opencode-plugin as a global OpenCode plugin.
 * - Copies plugin to ~/.config/opencode/plugins/
 * - Copies slash commands to ~/.config/opencode/commands/
 * - Ensures @opencode-ai/plugin dependency exists
 * - Registers in opencode.jsonc if not already present
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const PLUGIN_NAME = "git-bash-opencode-plugin";
const PLUGIN_FILE = `${PLUGIN_NAME}.ts`;
const ROOT = path.resolve(import.meta.dirname, "..");
const HOME = os.homedir();
const CONFIG_DIR = process.env.OPENCODE_CONFIG_DIR
  ? path.resolve(process.env.OPENCODE_CONFIG_DIR.replace(/^~/, HOME))
  : path.join(HOME, ".config", "opencode");

const PLUGINS_DIR = path.join(CONFIG_DIR, "plugins");
const COMMANDS_DIR = path.join(CONFIG_DIR, "commands");
const TARGET_PLUGIN_DIR = path.join(PLUGINS_DIR, PLUGIN_NAME);
const TARGET_PLUGIN = path.join(TARGET_PLUGIN_DIR, "index.ts");
const OLD_ROOT_FILES = [PLUGIN_FILE, "git-bash.ts", "sanitize.ts"];

function toConfigPath(absPath) {
  const normalized = absPath.replace(/\\/g, "/");
  if (normalized.startsWith(HOME.replace(/\\/g, "/"))) {
    return `~${normalized.slice(HOME.replace(/\\/g, "/").length)}`;
  }
  if (process.platform === "win32" && /^[A-Za-z]:/.test(normalized)) {
    return `/${normalized[0].toLowerCase()}${normalized.slice(2)}`;
  }
  return normalized;
}

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function ensurePackageJson() {
  const pkgFile = path.join(CONFIG_DIR, "package.json");
  let pkg = { dependencies: {} };
  let changed = false;
  if (await exists(pkgFile)) {
    pkg = JSON.parse(await fs.readFile(pkgFile, "utf8"));
    pkg.dependencies = pkg.dependencies ?? {};
  }
  if (!pkg.dependencies["@opencode-ai/plugin"]) {
    pkg.dependencies["@opencode-ai/plugin"] = "1.16.2";
    changed = true;
    console.log("Added @opencode-ai/plugin to global package.json");
  }
  if (changed || !(await exists(path.join(CONFIG_DIR, "node_modules", "@opencode-ai", "plugin")))) {
    await fs.writeFile(pkgFile, JSON.stringify(pkg, null, 2) + "\n", "utf8");
    await installDependencies();
  }
}

async function installDependencies() {
  console.log("Installing dependencies in global OpenCode config...");
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const result = spawnSync(npm, ["install", "--prefix", CONFIG_DIR], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    console.warn(`npm install failed. Run manually: npm install --prefix "${CONFIG_DIR}"`);
  }
}

async function readJsoncConfig(filePath) {
  const raw = await fs.readFile(filePath, "utf8");
  const stripped = raw.replace(/^\s*\/\/.*$/gm, "").replace(/,\s*([}\]])/g, "$1");
  return JSON.parse(stripped);
}

async function registerInConfig(pluginEntry) {
  const candidates = ["opencode.jsonc", "opencode.json"];
  let updated = 0;
  for (const name of candidates) {
    const filePath = path.join(CONFIG_DIR, name);
    if (!(await exists(filePath))) continue;
    const config = await readJsoncConfig(filePath);
    config.plugin = Array.isArray(config.plugin) ? config.plugin : [];
    const before = config.plugin.length;
    config.plugin = config.plugin.filter(
      (p) => typeof p !== "string" || !p.includes(PLUGIN_NAME),
    );
    config.plugin.push(pluginEntry);
    await fs.writeFile(filePath, JSON.stringify(config, null, 2) + "\n", "utf8");
    console.log(
      before === config.plugin.length
        ? `Registered plugin in ${filePath}`
        : `Updated plugin path in ${filePath}`,
    );
    updated++;
  }

  if (updated === 0) {
    const filePath = path.join(CONFIG_DIR, "opencode.jsonc");
    await fs.writeFile(
      filePath,
      JSON.stringify({ $schema: "https://opencode.ai/config.json", plugin: [pluginEntry] }, null, 2) + "\n",
      "utf8",
    );
    console.log(`Created ${filePath}`);
  }
}

async function main() {
  console.log(`Installing ${PLUGIN_NAME} globally...`);
  console.log(`Config dir: ${CONFIG_DIR}`);

  await fs.mkdir(PLUGINS_DIR, { recursive: true });
  await fs.mkdir(TARGET_PLUGIN_DIR, { recursive: true });
  await fs.mkdir(COMMANDS_DIR, { recursive: true });

  for (const file of OLD_ROOT_FILES) {
    await fs.rm(path.join(PLUGINS_DIR, file), { force: true });
  }

  const srcDir = path.join(ROOT, "src");
  for (const file of await fs.readdir(srcDir)) {
    if (!file.endsWith(".ts")) continue;
    const dest = path.join(TARGET_PLUGIN_DIR, file);
    await fs.copyFile(path.join(srcDir, file), dest);
    console.log(`${file === "index.ts" ? "Plugin" : "Module"} -> ${dest}`);
  }

  if (await exists(path.join(ROOT, "commands"))) {
    for (const file of await fs.readdir(path.join(ROOT, "commands"))) {
      const dest = path.join(COMMANDS_DIR, file);
      await fs.copyFile(path.join(ROOT, "commands", file), dest);
      console.log(`Command -> ${dest}`);
    }
  }

  await ensurePackageJson();

  const pluginEntry = toConfigPath(TARGET_PLUGIN);
  await registerInConfig(pluginEntry);

  console.log("\nDone! Restart OpenCode to load the plugin.");
  console.log(`Plugin entry: ${toConfigPath(TARGET_PLUGIN)}`);
  console.log(
    "Tools: bashInfo, bashExec, bashGrep, bashFind, bashSed, bashRead, bashLs, bashScript",
  );
  console.log("Commands: /bash-exec, /bash-grep, /bash-find");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
