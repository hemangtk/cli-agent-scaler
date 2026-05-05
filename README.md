# CLI Agent — Scaler Academy Clone

A conversational, terminal-native AI agent (in the spirit of Cursor and Windsurf) that takes a
natural-language brief and produces a working static website. It reasons in a strict
**INPUT → THINK → TOOL → OBSERVE → OUTPUT** loop, calls real tools on your machine (file system,
shell, HTTP), and ends up generating actual `.html`, `.css`, and `.js` files you can open
directly in a browser.

- **Demo video:** https://youtu.be/0Ib_fGLEzj4
- **Repository:** https://github.com/hemangtk/cli-agent-scaler

---

## What it does

- Drops into an interactive REPL with `npm start`.
- Accepts any task in natural language: *clone the scaler academy website…*, *what's the weather
  in Bangalore*, *list files in this directory*, etc.
- Breaks each task down across many small reasoning steps that stream live to the terminal,
  colour-coded by step type.
- For website work, it writes self-contained `index.html` + `styles.css` + `script.js` and ends
  with an OUTPUT step telling you how to view them.

A live run is committed under [`scaler_clone/`](scaler_clone/) — Header (sticky nav with logo,
links, Apply Now CTA), Hero, Programs cards, Testimonials, and a multi-column Footer.

---

## Demo video

[![Watch the demo](https://img.youtube.com/vi/0Ib_fGLEzj4/maxresdefault.jpg)](https://youtu.be/0Ib_fGLEzj4)

A 2-3 minute walkthrough covering:

1. Cold start of the CLI.
2. The agent reasoning through the Scaler clone task with visible START / THINK / TOOL / OBSERVE
   steps streaming in the terminal.
3. The generated `index.html` opening in a browser.

---

## Quickstart

```bash
git clone https://github.com/hemangtk/cli-agent-scaler.git
cd cli-agent-scaler
npm install
cp .env.example .env
# edit .env and set GROQ_API_KEY (free key at https://console.groq.com/keys)
npm start
```

Requires Node 18+.

Then in the REPL:

```
you > clone the scaler academy website into a folder called scaler_clone with header, hero, programs, testimonials, and footer
```

When the OUTPUT step prints, view the result:

```bash
open scaler_clone/index.html
```

Type `exit` (or Ctrl-D) to leave the REPL.

---

## How the agent reasons — the loop

Every model reply is a single JSON object with one `step` field. The runtime parses it, takes the
corresponding action, and feeds the result back as the next message — never bundling a tool call
with the final answer.

```
   user message ──────► START   (restate the task)
                          │
                          ▼
                        THINK   (plan one step)
                          │                   ▲
                          ▼                   │
                        TOOL    (call a tool) │
                          │                   │
                          ▼                   │
                        OBSERVE (result fed   ┘
                          │      back as next
                          │      OBSERVE message)
                          ▼
                        OUTPUT  (final answer, ends the loop)
```

### Key properties

| Property | Implementation |
|---|---|
| **One step per turn** | After every TOOL, the runtime forces a new turn so OBSERVE always grounds the next THINK in real output. |
| **Multiple THINK steps** | The system prompt explicitly requires planning before any TOOL or OUTPUT, so reasoning is auditable live. |
| **Strict JSON** | `response_format: { type: "json_object" }` + a JSON-parse retry path means one bad reply isn't fatal. |
| **Rate-limit resilient** | `callModelWithRetry` backs off 60s+ on HTTP 429 and 5s on 5xx so the loop survives free-tier quotas. |
| **Bounded** | Iteration cap (100) and 4 KB observation truncation prevent runaway loops and context blow-ups. |
| **Provider-agnostic** | Uses the OpenAI SDK pointed at Groq's `/openai/v1` endpoint. Swap to OpenAI, Gemini, Together, etc. with two lines in `main()`. |

### Worked example

```
[START]  User wants the live weather of Delhi.
[THINK]  I have getTheWeatherOfCity for live weather data.
[THINK]  I will call it with cityname='Delhi'.
[TOOL ]  getTheWeatherOfCity(Delhi)
[OBSRV]  The Weather of Delhi is Partly cloudy +33C
[THINK]  Got the weather, ready to answer.
[OUTPUT] Weather of Delhi: Partly cloudy +33C. Carry an umbrella.
```

The same pattern scales to dozens of steps for the multi-file Scaler clone.

---

## Tools

The agent has six tools registered in `tool_map`:

| Tool | Args | Purpose |
|---|---|---|
| `writeFile` | `{ path: string, content: string }` | Create or overwrite a file. Used for HTML / CSS / JS so quotes and newlines are preserved exactly. |
| `executeCommand` | `cmd: string` | Run a shell command (mkdir, ls, pwd…) on the user's machine. |
| `readFile` | `path: string` | Read a file's contents back into the loop. |
| `listFiles` | `path: string` | List a directory's entries. |
| `getTheWeatherOfCity` | `city: string` | Live weather via wttr.in. |
| `getGithubDetailsAboutUser` | `username: string` | Public GitHub profile info. |

Adding a new tool is a three-line change: write the async function, register it in `tool_map`,
and describe it in the system prompt.

---

## Cloned website — what's in the sample output

Committed under `scaler_clone/`:

- **Sticky Header** — SCALER logo, nav links (Programs, Courses, Live Classes, Events, Login),
  Apply Now CTA button.
- **Hero** — Bold headline, sub-headline, primary + secondary CTAs.
- **Programs** — Three cards (Software Development, Data Science & ML, DevOps), each with icon,
  title, description, and Learn More link.
- **Testimonials** — Student success-story cards with name, role, company, and quote.
- **Footer** — Multi-column About / Programs / Resources / Contact link groups plus social icons.
- **Styling** — Dark navy + electric blue palette, Inter font from Google Fonts, mobile-first
  responsive CSS.
- **Interactivity** — Working mobile-menu toggle and smooth scroll for in-page anchors in
  `script.js`.

The output is fully self-contained — no build step, no bundler. Just open `index.html`.

---

## Project structure

```
cli-agent-scaler/
├── index.js          # The agent: tools, system prompt, REPL loop, retry helper
├── package.json      # Dependencies and npm scripts (start, dev)
├── .env.example      # Template for GROQ_API_KEY / GROQ_MODEL
├── .gitignore        # Ignores node_modules, .env, logs
├── README.md         # You are here
└── scaler_clone/     # Sample output from a live agent run
    ├── index.html
    ├── styles.css
    └── script.js
```

---

## Configuration

| Env var | Default | Notes |
|---|---|---|
| `GROQ_API_KEY` | — | Required. Get one free at https://console.groq.com/keys |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | Alternatives: `llama-3.1-8b-instant` (faster), `openai/gpt-oss-120b` or `qwen/qwen3-32b` (stronger reasoning). |
| `AGENT_PACE_MS` | `2500` | Delay between API calls. Lower it if your account has higher quotas; raise it if you keep hitting 429s. |

---

## Tech stack

- Node.js 18+ (ES modules)
- [`openai`](https://www.npmjs.com/package/openai) SDK pointed at Groq's OpenAI-compatible endpoint
- [`axios`](https://www.npmjs.com/package/axios) for HTTP tools
- [`dotenv`](https://www.npmjs.com/package/dotenv) for env loading
- Native `readline/promises` for the interactive REPL

No frameworks, no bundler, no build step.

---

## Troubleshooting

- **`Missing GROQ_API_KEY`** — copy `.env.example` to `.env` and paste your key.
- **`401 Invalid API Key`** — make sure your key starts with `gsk_` and there's no leading/trailing whitespace.
- **`429` rate limit mid-run** — the retry helper waits 60s and resumes automatically. To slow down preemptively, set `AGENT_PACE_MS=5000`.
- **Model returns non-JSON** — the runtime detects this, nudges the model, and retries. Switch to a stronger model via `GROQ_MODEL` if it persists.

---

## License

MIT.
