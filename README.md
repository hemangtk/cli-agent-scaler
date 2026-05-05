# CLI Agent

A conversational CLI agent (in the spirit of Cursor / Windsurf) that runs in your terminal,
takes natural-language instructions, and reasons through them in a strict
**INPUT → THINK → TOOL → OBSERVE → OUTPUT** loop.

It can clone the Scaler Academy website (or any similar static site) — generating real
`index.html`, `styles.css`, and `script.js` files that open in your browser.

## Features

- Interactive REPL — chat with the agent in the terminal.
- Visible chain-of-thought (START / THINK / TOOL / OBSERVE / OUTPUT).
- Real tools, not just answers:
  - `writeFile({ path, content })` — create files with full content (safe for HTML/CSS/JS).
  - `executeCommand(cmd)` — run shell commands (e.g. `mkdir -p folder`).
  - `readFile(path)` / `listFiles(path)` — inspect the filesystem.
  - `getTheWeatherOfCity(city)` / `getGithubDetailsAboutUser(username)` — example HTTP tools.
- JSON-mode responses, with a robust observe loop and iteration cap.

## Setup

```bash
git clone <your-repo-url>
cd CLI-Agent
npm install
cp .env.example .env
# edit .env and set GROQ_API_KEY (get one at https://console.groq.com/keys)
npm start
```

Requires Node 18+. Uses the Groq API via its OpenAI-compatible endpoint, so the
official `openai` SDK is reused — only the base URL and key differ.

## Usage

Once running, just type what you want:

```
you > clone the scaler academy website into a folder called scaler_clone
```

The agent will:
1. Plan the work in multiple THINK steps.
2. `mkdir -p scaler_clone` via `executeCommand`.
3. `writeFile` the `index.html` (header, hero, programs, footer).
4. `writeFile` the `styles.css` (modern responsive layout, Scaler-like palette).
5. `writeFile` the `script.js` (mobile nav toggle, smooth scroll).
6. Print an OUTPUT summary with how to view it.

Then open `scaler_clone/index.html` in a browser.

Other things you can ask:
- `create a folder named todo_app and build a todo app with html/css/js inside it`
- `what is the weather of bangalore`
- `give me github info about torvalds`
- `list files in the current directory`

Type `exit` (or `quit`) to leave the REPL.

## Project structure

```
CLI-Agent/
├── index.js        # the agent: tools, system prompt, loop, REPL
├── package.json
├── .env.example
├── .gitignore
└── README.md
```

## How the loop works

Every turn the model returns a single JSON object:

```json
{ "step": "THINK", "content": "..." }
```

- `START` — restates the user's task.
- `THINK` — internal reasoning step (multiple of these).
- `TOOL` — calls a tool with `tool_name` + `tool_args`. The runtime executes it and replies
  with an `OBSERVE` message containing the result.
- `OUTPUT` — final answer; ends the loop.

The runtime enforces JSON, truncates large observations, and caps iterations to prevent
runaways.

## Notes

- Defaults to `llama-3.3-70b-versatile`; override with `GROQ_MODEL` in `.env`
  (e.g. `llama-3.1-8b-instant`, `openai/gpt-oss-120b`, `qwen/qwen3-32b`).
- All file paths the agent writes are resolved relative to the directory where you ran `npm start`.
