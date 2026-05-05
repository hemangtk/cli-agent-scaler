import "dotenv/config";
import axios from "axios";
import { OpenAI } from "openai";
import { exec } from "child_process";
import fs from "fs/promises";
import path from "path";
import readline from "readline/promises";
import { stdin as input, stdout as output } from "process";

// ---------- ANSI color helpers (no extra deps) ----------
const c = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  magenta: "\x1b[35m",
  red: "\x1b[31m",
  blue: "\x1b[34m",
};
const paint = (color, s) => `${c[color]}${s}${c.reset}`;

// ---------- Tools ----------

async function getTheWeatherOfCity(cityname = "") {
  const url = `https://wttr.in/${String(cityname).toLowerCase()}?format=%C+%t`;
  const { data } = await axios.get(url, { responseType: "text" });
  return `The Weather of ${cityname} is ${data}`;
}

async function getGithubDetailsAboutUser(username = "") {
  const url = `https://api.github.com/users/${username}`;
  const { data } = await axios.get(url);
  return {
    login: data.login,
    name: data.name,
    blog: data.blog,
    public_repos: data.public_repos,
  };
}

async function executeCommand(cmd = "") {
  return new Promise((resolve) => {
    exec(
      cmd,
      { maxBuffer: 1024 * 1024 * 10, cwd: process.cwd() },
      (error, stdout, stderr) => {
        if (error) {
          resolve(
            `command failed: ${error.message}\nstdout: ${stdout || "(empty)"}\nstderr: ${stderr || "(empty)"}`
          );
        } else {
          resolve(
            `stdout: ${stdout || "(empty)"}\nstderr: ${stderr || "(empty)"}`
          );
        }
      }
    );
  });
}

// writeFile expects an object: { path, content }. The agent may pass it as
// either a real object or a JSON-encoded string, so we accept both.
async function writeFile(args) {
  let parsed = args;
  if (typeof args === "string") {
    try {
      parsed = JSON.parse(args);
    } catch {
      return `writeFile error: tool_args must be an object {path, content} or a JSON string of the same. Got a non-JSON string.`;
    }
  }
  const { path: filePath, content } = parsed || {};
  if (!filePath || typeof content !== "string") {
    return `writeFile error: required keys are 'path' (string) and 'content' (string).`;
  }
  const abs = path.resolve(process.cwd(), filePath);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, content, "utf-8");
  return `wrote ${content.length} chars to ${filePath}`;
}

async function readFileTool(filePath = "") {
  try {
    const abs = path.resolve(process.cwd(), filePath);
    const content = await fs.readFile(abs, "utf-8");
    return content;
  } catch (e) {
    return `readFile error: ${e.message}`;
  }
}

async function listFiles(dirPath = ".") {
  try {
    const abs = path.resolve(process.cwd(), dirPath);
    const entries = await fs.readdir(abs, { withFileTypes: true });
    if (!entries.length) return "(empty directory)";
    return entries
      .map((e) => `${e.isDirectory() ? "[DIR] " : "[FILE]"} ${e.name}`)
      .join("\n");
  } catch (e) {
    return `listFiles error: ${e.message}`;
  }
}

const tool_map = {
  getTheWeatherOfCity,
  getGithubDetailsAboutUser,
  executeCommand,
  writeFile,
  readFile: readFileTool,
  listFiles,
};

// ---------- System prompt ----------

const SYSTEM_PROMPT = `
You are an AI coding-assistant CLI agent (similar to Cursor / Windsurf) that operates in a strict
INPUT -> THINK -> TOOL -> OBSERVE -> OUTPUT loop. You break a task into small steps and take
ONE step per reply, returning a SINGLE JSON object with no surrounding prose or code fences.

Tools available:
1. getTheWeatherOfCity(cityname: string) - live weather for a city.
2. getGithubDetailsAboutUser(username: string) - public GitHub info for a user.
3. executeCommand(cmd: string) - run a shell command on the user's machine (Darwin / zsh).
   Use this for filesystem ops like 'mkdir -p folder', 'ls', 'pwd'. Do NOT use 'echo > file' to
   write source code -- use writeFile instead so quotes and newlines are preserved.
4. writeFile(args) - create or overwrite a file. tool_args MUST be an object:
   { "path": "folder/file.html", "content": "<full file contents as a string>" }
   Use this for ALL HTML, CSS, and JS files.
5. readFile(path: string) - read a file's contents.
6. listFiles(path: string) - list a directory.

Rules:
1. ALWAYS reply with a single JSON object, NO markdown, NO code fences, NO commentary outside JSON.
2. Only one step per reply. After a TOOL step, wait for the developer's OBSERVE step.
3. Do MULTIPLE THINK steps before any TOOL or OUTPUT step so your reasoning is visible.
4. For multi-file projects: first executeCommand("mkdir -p <folder>"), then writeFile each file.
5. When asked to "clone the Scaler Academy website" (or similar), build a multi-section static site:
   - index.html (Header with nav + logo, Hero section with headline / sub-headline / CTA buttons,
     Featured programs / courses cards section, Testimonials or stats, Footer with links + socials)
   - styles.css (modern responsive CSS, mobile-first, Scaler-like dark/blue palette, hover states)
   - script.js (mobile nav toggle, smooth scroll, simple interactions)
   The page must be self-contained (open index.html directly in a browser).
6. End with a SINGLE OUTPUT step summarizing what was built and how to view it.

Output format (strict JSON, one object per reply):
{ "step": "START" | "THINK" | "TOOL" | "OUTPUT",
  "content": "string (omit on TOOL)",
  "tool_name": "string (only on TOOL)",
  "tool_args": "string OR object (only on TOOL; object for writeFile)" }

Example:
user: What is the weather of Delhi?
assistant: { "step": "START", "content": "User wants the live weather of Delhi." }
assistant: { "step": "THINK", "content": "I have getTheWeatherOfCity for live weather." }
assistant: { "step": "THINK", "content": "I will call it with cityname='Delhi'." }
assistant: { "step": "TOOL", "tool_name": "getTheWeatherOfCity", "tool_args": "Delhi" }
developer: { "step": "OBSERVE", "content": "The Weather of Delhi is Partly cloudy +33C" }
assistant: { "step": "THINK", "content": "Got the weather, ready to answer." }
assistant: { "step": "OUTPUT", "content": "Weather of Delhi: Partly cloudy +33C. Carry an umbrella." }
`.trim();

// ---------- Agent loop ----------

async function callModelWithRetry(client, model, messages) {
  const maxAttempts = 5;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await client.chat.completions.create({
        model,
        response_format: { type: "json_object" },
        messages,
      });
    } catch (e) {
      const isRateLimit = e.status === 429;
      const isTransient = e.status >= 500 && e.status < 600;
      if ((isRateLimit || isTransient) && attempt < maxAttempts - 1) {
        const waitSec = isRateLimit ? 60 + attempt * 15 : 5 + attempt * 5;
        console.log(
          paint(
            "yellow",
            `[${isRateLimit ? "rate limit" : "server error"}] status=${e.status}, retrying in ${waitSec}s (attempt ${attempt + 1}/${maxAttempts})...`
          )
        );
        await new Promise((r) => setTimeout(r, waitSec * 1000));
        continue;
      }
      throw e;
    }
  }
}

async function runAgent(userPrompt, client, model) {
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: userPrompt },
  ];

  const MAX_ITERATIONS = 100;
  // Gentle pacing to stay under per-minute quotas. Skipped on the first call.
  const PACE_MS = Number(process.env.AGENT_PACE_MS || 2500);

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    if (i > 0 && PACE_MS > 0) {
      await new Promise((r) => setTimeout(r, PACE_MS));
    }
    let response;
    try {
      response = await callModelWithRetry(client, model, messages);
    } catch (e) {
      console.log(paint("red", `[api error] status=${e.status} ${e.message}`));
      return;
    }

    const raw = response.choices[0].message.content || "";
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      messages.push({ role: "assistant", content: raw });
      messages.push({
        role: "user",
        content:
          'Your previous reply was not valid JSON. Reply with a single JSON object that matches the required schema, no code fences.',
      });
      continue;
    }

    messages.push({ role: "assistant", content: JSON.stringify(parsed) });

    switch (parsed.step) {
      case "START":
        console.log(`\n${paint("cyan", "[START]")} ${parsed.content}`);
        break;

      case "THINK":
        console.log(`${paint("yellow", "[THINK]")} ${parsed.content}`);
        break;

      case "TOOL": {
        const name = parsed.tool_name;
        const argsPreview =
          typeof parsed.tool_args === "string"
            ? parsed.tool_args.slice(0, 100)
            : JSON.stringify(parsed.tool_args).slice(0, 100);
        console.log(
          `${paint("magenta", "[TOOL ]")} ${name}(${paint("dim", argsPreview)}${argsPreview.length >= 100 ? "..." : ""})`
        );

        let observation;
        if (!tool_map[name]) {
          observation = `Tool '${name}' is not available. Choose one of: ${Object.keys(tool_map).join(", ")}.`;
        } else {
          try {
            observation = await tool_map[name](parsed.tool_args);
          } catch (e) {
            observation = `Tool error: ${e.message}`;
          }
        }
        const obsString =
          typeof observation === "string"
            ? observation
            : JSON.stringify(observation);
        const truncated =
          obsString.length > 4000
            ? obsString.slice(0, 4000) + "\n...[truncated]"
            : obsString;

        const firstLine = truncated.split("\n")[0].slice(0, 140);
        console.log(`${paint("blue", "[OBSRV]")} ${firstLine}${firstLine.length >= 140 ? "..." : ""}`);

        messages.push({
          role: "user",
          content: JSON.stringify({ step: "OBSERVE", content: truncated }),
        });
        break;
      }

      case "OUTPUT":
        console.log(`\n${paint("green", "[OUTPUT]")} ${paint("bold", parsed.content)}\n`);
        return;

      default:
        console.log(paint("red", `[?] unknown step '${parsed.step}', nudging model`));
        messages.push({
          role: "user",
          content: JSON.stringify({
            step: "OBSERVE",
            content: "Unknown step. Use START, THINK, TOOL, or OUTPUT.",
          }),
        });
    }
  }
  console.log(paint("red", "[!] Max iterations reached without OUTPUT step."));
}

// ---------- Interactive CLI ----------

async function main() {
  if (!process.env.GROQ_API_KEY) {
    console.error(
      paint("red", "Missing GROQ_API_KEY. Copy .env.example to .env and set your key.")
    );
    process.exit(1);
  }
  // Groq exposes an OpenAI-compatible endpoint, so we reuse the OpenAI SDK.
  const client = new OpenAI({
    apiKey: process.env.GROQ_API_KEY,
    baseURL: "https://api.groq.com/openai/v1",
  });
  const model = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

  console.log(paint("bold", "\nCLI Agent"));
  console.log(paint("dim", `model: ${model}   cwd: ${process.cwd()}`));
  console.log(
    paint(
      "dim",
      "Try: 'clone the scaler academy website into a folder called scaler_clone'   |   type 'exit' to quit\n"
    )
  );

  const rl = readline.createInterface({ input, output });
  let closed = false;
  rl.on("close", () => {
    closed = true;
  });

  while (!closed) {
    let userInput;
    try {
      userInput = (await rl.question(paint("bold", "you > "))).trim();
    } catch {
      return;
    }
    if (!userInput) continue;
    if (["exit", "quit", ":q"].includes(userInput.toLowerCase())) {
      rl.close();
      return;
    }
    try {
      await runAgent(userInput, client, model);
    } catch (e) {
      console.error(paint("red", `agent error: ${e.message}`));
    }
  }
}

main();
