<p align="center">
  <img src="./hero.png" width="240" alt="A glass prism splitting a beam of white light into a rainbow" />
</p>

<h1 align="center">Silver Protocol · AgJSON</h1>

<p align="center">
  <b>The open, typed transport for normalized agent-framework I/O, unopinionated about storage and rendering.</b><br/>
  Write your client once, then plug in any agent framework it has a normalizer for.
</p>

<p align="center">
  <a href="https://silverprotocol.io/AgJSON"><img src="https://img.shields.io/badge/spec-1.0.0--rc.11-6ee7ff"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue"></a>
  <a href="https://www.npmjs.com/package/@silverprotocol/core"><img src="https://img.shields.io/npm/v/%40silverprotocol%2Fcore?label=%40silverprotocol%2Fcore&color=0a7"></a>
  <a href="https://silverprotocol.io"><img src="https://img.shields.io/badge/site-silverprotocol.io-111"></a>
</p>

---

Every agent framework — Claude Agent SDK, OpenAI Agents SDK, Google ADK, LangGraph,
Vercel AI SDK — streams its own shape of events. Build a client, a UI, or a tool
that works across more than one of them and you end up writing (and maintaining) a
bespoke adapter per framework.

**AgJSON is the wire format that ends that.** It normalizes any framework's native
event stream into one typed, versioned, forward-compatible shape — so a client
written against AgJSON works with every framework a normalizer exists for, today and
after the next SDK release.

<p align="center">
  <img src="./assets/architecture.svg" width="640" alt="Agent frameworks are normalized by Silver Protocol into AgJSON, which your client consumes." />
</p>

## Two SDKs, one event vocabulary

The same “call the echo tool” interaction, as each framework actually emits it — a
single fat message from Claude, a stream of deltas from OpenAI — converging onto the
**exact same AgJSON events**. (Full runnable fixtures in [`examples/convergence-echo`](./examples/convergence-echo).)

```jsonc
// Claude Agent SDK — one message carries the whole tool call
{ "type": "assistant", "message": { "content": [
  { "type": "tool_use", "id": "toolu_echo", "name": "echo", "input": { "text": "hi" } }
] } }
```

```jsonc
// OpenAI Agents SDK — the same call arrives as streamed deltas
{ "type": "response.output_item.added",
  "item": { "type": "function_call", "name": "echo", "call_id": "call_Ewi…" } }
{ "type": "response.function_call_arguments.delta", "delta": "{\"text\":\"hi\"}" }
```

<p align="center">
  <sub><b>N O R M A L I Z E</b></sub><br/>▼
</p>

```jsonc
// AgJSON — identical from either SDK
{ "type": "tool.start",          "name": "echo", "toolCallId": "…" }
{ "type": "tool.args.assembled", "input": { "text": "hi" } }
{ "type": "tool.done",           "outcome": "ok",
  "content": [{ "type": "text", "text": "echo: hi" }] }
```

## Why AgJSON

- **Typed, not `any`.** Every event and block is a discriminated-union member — no
  `Record<string, unknown>` escape hatches for shaped data.
- **Streaming-first.** A stateful, per-invoke normalizer — `push(native): AgEvent[]`
  / `flush(): AgEvent[]` — folds a live stream into a persisted `AgReduceResult` via
  the normative `reduce()`.
- **Respects the UI layer.** AgJSON carries content and interaction anchors (Layer-A);
  rendering is left to **MCP Apps** and **A2UI** — no reinvented component schema.
- **Forward-compatible by rule.** Unknown event types and unknown fields are safe
  to ignore: an ignored event keeps its place in the stream and is reported, not
  folded, the sets §12's table classes FROZEN stay frozen within v1, and a new
  block type reaches only a client that declares support for it, so a v1 client
  keeps working as the spec grows.

## Get started

```bash
npm install @silverprotocol/core @silverprotocol/claude-agent-sdk
# ...plus your framework's own SDK, e.g. @anthropic-ai/claude-agent-sdk
# (OpenAI / ADK / Vercel: @silverprotocol/openai-agents ·
#  @silverprotocol/google-adk · @silverprotocol/vercel-ai)
```

```ts
// `query` is the Claude Agent SDK's own streaming call — you keep using your
// framework as-is; AgJSON just normalizes what it emits.
import { query } from "@anthropic-ai/claude-agent-sdk";
import { createClaudeNormalizer } from "@silverprotocol/claude-agent-sdk";
import { Reducer } from "@silverprotocol/core";

// produce: native framework stream → framework-neutral AgJSON
const n = createClaudeNormalizer();
const agEvents = [];
for await (const native of query({ prompt: "call the echo tool" }))
  agEvents.push(...n.push(native));
agEvents.push(...n.flush());

// consume: fold the AgJSON events into the messages/turns object graph your UI
// renders. (Receiving AgJSON over the wire? Validate it first with ingestAgEvents().)
const reducer = new Reducer();
for (const ev of agEvents) reducer.push(ev);
const { messages, turns } = reducer.result();
```

Same idea for every framework — **only the normalizer changes; the `ingestAgEvents` →
`reduce()` consumer half above is identical.** OpenAI Agents SDK:

```ts
import { Agent, run } from "@openai/agents";
import { createOpenaiNormalizer } from "@silverprotocol/openai-agents";

const agent = new Agent({ name: "Assistant", instructions: "Use the echo tool." });
const n = createOpenaiNormalizer();
const agEvents = [];
const stream = await run(agent, "call the echo tool", { stream: true });
for await (const native of stream) agEvents.push(...n.push(native));
await stream.completed;               // let the run finish
agEvents.push(...n.flush());
// …then the same `for (const ev of agEvents) reducer.push(ev)` as above.
```

Google ADK (official [`@google/adk`](https://github.com/google/adk-js)):

```ts
import { LlmAgent, InMemoryRunner } from "@google/adk";
import { createAdkNormalizer } from "@silverprotocol/google-adk";

const agent = new LlmAgent({ name: "assistant", model: "gemini-3.8-flash", instruction: "Use the echo tool." });
const runner = new InMemoryRunner({ agent });
const session = await runner.sessionService.createSession({ appName: runner.appName, userId: "user-1" });
const n = createAdkNormalizer();
const agEvents = [];
for await (const native of runner.runAsync({
  userId: session.userId,
  sessionId: session.id,
  newMessage: { role: "user", parts: [{ text: "call the echo tool" }] }, // role required on adk ≤1.3.0 (role-less turns 400'd in tool-loop replays); defaulted since 1.4.0
})) agEvents.push(...n.push(native));
agEvents.push(...n.flush());
// …then the same `for (const ev of agEvents) reducer.push(ev)` as above.
```

Vercel AI SDK ([`ai`](https://github.com/vercel/ai)):

```ts
import { streamText } from "ai";
import { openai } from "@ai-sdk/openai";
import { createVercelNormalizer } from "@silverprotocol/vercel-ai";

const result = streamText({ model: openai("gpt-5.6"), tools, prompt: "call the echo tool" });
const n = createVercelNormalizer();
const agEvents = [];
for await (const native of result.fullStream) agEvents.push(...n.push(native));
agEvents.push(...n.flush());
// …then the same `for (const ev of agEvents) reducer.push(ev)` as above.
```

## The spec

The normative AgJSON v1 specification lives here in **[`SPEC.md`](./SPEC.md)** and is
rendered at **[silverprotocol.io/AgJSON](https://silverprotocol.io/AgJSON)**.
Wire version `1.0.0-rc.11` — **Release candidate**: you can build on it today, but it can
still change before 1.0, also in ways that need a change in your code. Every revision arrives
as a further release candidate (SPEC §15) with a note that says what changes and who has to
act, and we want your framework's edge cases before 1.0.

## SDKs

Each SDK is developed in its own repository. `core` plus a per-framework normalizer is
all you need.

| Language | Packages | Repository | Status |
| --- | --- | --- | --- |
| TypeScript | `@silverprotocol/core`, `@silverprotocol/claude-agent-sdk`, `@silverprotocol/openai-agents`, `@silverprotocol/google-adk`, `@silverprotocol/vercel-ai` | [silverprotocol/typescript-sdk](https://github.com/silverprotocol/typescript-sdk) | Shipped |

More languages land the same way. Want a normalizer for your framework or language?
[Open an issue](https://github.com/silverprotocol/AgJSON/issues) — normalizers
are community-contributable.

## Contributing

Protocol-level discussion (spec questions, new event types, framework mappings) belongs
here. Bugs and PRs for a specific SDK go to that SDK's repository. See
[`CONTRIBUTING.md`](./CONTRIBUTING.md).

## License

MIT — see [`LICENSE`](./LICENSE). Applies to the specification text and the reference
SDKs.

<sub>Hero image © Encyclopædia Britannica, Inc., used under <a href="https://www.britannica.com/bps/license/creative-commons-legal-code/623330">CC BY 4.0</a>.</sub>
