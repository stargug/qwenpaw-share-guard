import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORKSPACE_DIR = path.join(ROOT_DIR, "workspace");
const SKILL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// 读取并解析 JSON 文件，失败时给出明确路径提示
function readJsonFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`缺少必需文件：${path.relative(ROOT_DIR, filePath)}`);
  }
  const raw = fs.readFileSync(filePath, "utf8");
  return JSON.parse(raw);
}

// 解析 SKILL.md 顶部的 YAML front matter（仅提取顶层标量键值）
function parseFrontMatter(markdownContent) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdownContent);
  if (!match) {
    return null;
  }
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kvMatch = /^([a-zA-Z0-9_-]+):\s*(.*)$/.exec(line);
    if (kvMatch) {
      fields[kvMatch[1]] = kvMatch[2].trim().replace(/^["']|["']$/g, "");
    }
  }
  return fields;
}

// 校验 workspace/agent.json 与其引用的系统提示词文件
function checkAgentConfig() {
  const agentPath = path.join(WORKSPACE_DIR, "agent.json");
  const agent = readJsonFile(agentPath);
  for (const key of ["id", "name", "description", "version", "framework"]) {
    if (typeof agent[key] !== "string" || agent[key].trim().length === 0) {
      throw new Error(`agent.json 缺少非空字段：${key}`);
    }
  }
  if (!Array.isArray(agent.system_prompt_files) || agent.system_prompt_files.length === 0) {
    throw new Error("agent.json 的 system_prompt_files 必须为非空数组");
  }
  for (const fileName of agent.system_prompt_files) {
    const target = path.join(WORKSPACE_DIR, fileName);
    if (!fs.existsSync(target) || fs.readFileSync(target, "utf8").trim().length === 0) {
      throw new Error(`系统提示词文件缺失或为空：workspace/${fileName}`);
    }
  }
  console.log("[PASS] workspace/agent.json 与系统提示词文件完整");
  return agent;
}

// 校验 workspace/skills/*/SKILL.md 规范
function checkSkills(agent) {
  const skillsRoot = path.join(WORKSPACE_DIR, "skills");
  if (!fs.existsSync(skillsRoot)) {
    throw new Error("缺少目录：workspace/skills");
  }
  const skillDirs = fs
    .readdirSync(skillsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  if (skillDirs.length === 0) {
    throw new Error("workspace/skills 下至少需要一个技能目录");
  }

  for (const dirName of skillDirs) {
    if (!SKILL_NAME_PATTERN.test(dirName)) {
      throw new Error(`技能目录名不符合小写连字符规范：${dirName}`);
    }
    const skillFile = path.join(skillsRoot, dirName, "SKILL.md");
    if (!fs.existsSync(skillFile)) {
      throw new Error(`缺少 SKILL.md：workspace/skills/${dirName}/SKILL.md`);
    }
    const frontMatter = parseFrontMatter(fs.readFileSync(skillFile, "utf8"));
    if (!frontMatter || !frontMatter.name || !frontMatter.description) {
      throw new Error(`SKILL.md front matter 缺少 name 或 description：${dirName}`);
    }
    if (frontMatter.name !== dirName) {
      throw new Error(`SKILL.md name(${frontMatter.name}) 与目录名(${dirName})不一致`);
    }
  }

  for (const declared of agent.skills ?? []) {
    if (!skillDirs.includes(declared)) {
      throw new Error(`agent.json 声明的技能不存在：${declared}`);
    }
  }
  console.log(`[PASS] Skills 规范校验通过（${skillDirs.join(", ")}）`);
  return skillDirs;
}

// 校验 .well-known/agent-card.json 与 agent.json 元数据一致性
function checkA2ACard(agent, skillDirs) {
  const cardPath = path.join(ROOT_DIR, ".well-known", "agent-card.json");
  const card = readJsonFile(cardPath);
  if (card.name !== agent.id) {
    throw new Error(`agent-card.json name(${card.name}) 与 agent.json id(${agent.id}) 不一致`);
  }
  if (card.version !== agent.version) {
    throw new Error(`agent-card.json version(${card.version}) 与 agent.json version(${agent.version}) 不一致`);
  }
  if (card.description !== agent.description) {
    throw new Error("agent-card.json description 与 agent.json description 不一致");
  }
  if (!Array.isArray(card.skills) || card.skills.length === 0) {
    throw new Error("agent-card.json 必须包含非空 skills 数组");
  }
  for (const skill of card.skills) {
    if (!skillDirs.includes(skill.id)) {
      throw new Error(`agent-card.json 引用了未找到的 skill.id：${skill.id}`);
    }
  }
  console.log("[PASS] .well-known/agent-card.json 与 workspace/agent.json 一致");
}

// 校验运行入口与演示样例目录存在
function checkRuntimeAssets() {
  const cliPath = path.join(ROOT_DIR, "src", "cli.ts");
  const examplesDir = path.join(ROOT_DIR, "examples");
  if (!fs.existsSync(cliPath)) {
    throw new Error("缺少核心 CLI 入口：src/cli.ts");
  }
  if (!fs.existsSync(examplesDir) || fs.readdirSync(examplesDir).length === 0) {
    throw new Error("缺少或为空的演示目录：examples/");
  }
  console.log("[PASS] CLI 入口与 examples/ 演示样例就绪");
}

function main() {
  try {
    const agent = checkAgentConfig();
    const skillDirs = checkSkills(agent);
    checkA2ACard(agent, skillDirs);
    checkRuntimeAssets();
    console.log("card ok");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[FAIL] ${message}`);
    process.exitCode = 1;
  }
}

main();
