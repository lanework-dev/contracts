// The lanework-control tools (FE-155): one MCP tool per action of the
// `lanework-control` CLI, so an agent can call the app's control server
// without a shell. A conversation's own actions (`sessions.*`, `memory.*`,
// `conductors.create`, `thread.read`) are checked by `parseSessionRequest` in
// `apps/desktop/shared/conductor-sessions.ts`; a run's (`list`, `delegate`,
// …) by `parseControlRequest` in `apps/desktop/shared/orchestration.ts`.
// The input shapes here mirror those parsers; the parsers stay the judge.
//
// NOTE: This package may not import from `apps/`, so the limits and enums
// below are copies of the app's (see {@link CONTROL_TOOL_LIMITS}). When a
// parser changes shape or limit, change it here in the same commit.
// Descriptions are literals: they sit in an agent's cached prompt prefix.
import type { ToolContract, ToolParam } from "./schema";

/**
 * Who may call a tool.
 *
 * - `conductor`: only a conductor's own conversation (sessions, memory).
 * - `lead`: only the lead of an orchestration run.
 * - `any`: any conversation the app started.
 * - `routine`: only a routine run (lanework-dev/lanework FE-172): the tools
 *   that set when its routine runs next.
 * - `assistant`: only the project Assistant (fuongz/lanework-public BE-21):
 *   the tools that stop, reset and edit the project's conductors.
 */
export type ControlToolRole =
  | "conductor"
  | "lead"
  | "any"
  | "routine"
  | "assistant";

export type ControlToolName =
  | "sessions_start"
  | "sessions_list"
  | "sessions_read"
  | "sessions_send"
  | "sessions_access"
  | "sessions_answer"
  | "chain_start"
  | "chain_get"
  | "chain_continue"
  | "chain_stop"
  | "memory_read"
  | "memory_append"
  | "memory_write"
  | "conductors_create"
  | "conductors_stop"
  | "conductors_reset"
  | "conductors_update"
  | "models_list"
  | "thread_read"
  | "conversations_list"
  | "conversation_message"
  | "schedule_next"
  | "schedule_stop"
  | "run_list"
  | "run_delegate"
  | "run_get"
  | "run_wait"
  | "run_respond"
  | "run_answer"
  | "run_steer"
  | "run_message"
  | "run_retry"
  | "run_cancel"
  | "run_review"
  | "run_adopt"
  | "run_finish";

/** The wire action each tool sends, as the CLI's first argument names it. */
export type ControlToolAction =
  | "sessions.start"
  | "sessions.list"
  | "sessions.read"
  | "sessions.send"
  | "sessions.access"
  | "sessions.answer"
  | "chain.start"
  | "chain.get"
  | "chain.continue"
  | "chain.stop"
  | "memory.read"
  | "memory.append"
  | "memory.write"
  | "conductors.create"
  | "conductors.stop"
  | "conductors.reset"
  | "conductors.update"
  | "models.list"
  | "thread.read"
  | "conversations.list"
  | "conversations.message"
  | "loop.next"
  | "loop.stop"
  | "list"
  | "delegate"
  | "get"
  | "wait"
  | "respond"
  | "answer"
  | "steer"
  | "message"
  | "retry"
  | "cancel"
  | "review"
  | "adopt"
  | "finish";

/** One lanework-control tool: the MCP contract plus where it goes. */
export interface ControlToolContract extends ToolContract<ControlToolName> {
  /** The action the control server receives. */
  action: ControlToolAction;
  role: ControlToolRole;
}

/**
 * The app's limits, as the parsers enforce them. Copies: the names are the
 * app's constants (`shared/orchestration.ts`, `shared/conductor-sessions.ts`,
 * `shared/terminal.ts`).
 */
export const CONTROL_TOOL_LIMITS = {
  TITLE_MAX: 160,
  PROMPT_MAX: 30_000,
  FILES_MAX: 64,
  WAIT_MAX_SECONDS: 25,
  AGENT_NAME_MAX: 120,
  READ_LIMIT_MAX: 5,
  READ_LIMIT_DEFAULT: 2,
  READ_CHARS_MIN: 200,
  READ_CHARS_MAX: 6000,
  READ_CHARS_DEFAULT: 1500,
  MEMORY_NOTES_MAX: 8000,
  LEAD_NAME_MAX: 60,
  ROLE_NAME_MAX: 40,
  CHAIN_STEPS_MAX: 8,
  CHAIN_ROUNDS_MAX: 3,
  CHAIN_CHECK_MAX: 500,
  LEAD_INSTRUCTIONS_MAX: 20_000,
  LEAD_CONTEXT_FILES_MAX: 20,
  THREAD_READ_LIMIT_MAX: 20,
  THREAD_READ_TURN_CHARS: 4000,
  SUMMARY_MAX: 120,
  MESSAGES_PER_HOUR: 20,
  LOOP_MINUTES_MIN: 5,
  LOOP_MINUTES_MAX: 1440,
  ADOPT_NOTE_MAX: 500,
} as const;

const L = CONTROL_TOOL_LIMITS;

/** A follow-up's few words (BE-06): the title the user reads first. */
const SUMMARY: ToolParam = {
  type: "string",
  description: `A few words on what is asked, at most ${L.SUMMARY_MAX} characters: the user reads it first, the text folded under it`,
};

/** The app's `EFFORTS`. */
const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
/** The app's `TERMINAL_AGENTS` and `WORKER_AGENTS`. */
const AGENTS = ["claude", "codex", "opencode"] as const;
/** The app's `LEAD_AGENTS`: OpenCode never leads. */
const LEAD_AGENTS = ["claude", "codex"] as const;
/** The app's `PERMISSIONS`. */
const PERMISSIONS = [
  "manual",
  "acceptEdits",
  "auto",
  "bypassPermissions",
] as const;
/** The app's `LEAD_ICONS`. */
const LEAD_ICONS = [
  "Robot02Icon",
  "Brain02Icon",
  "Flowchart01Icon",
  "Target02Icon",
  "Shield01Icon",
  "MagicWand01Icon",
  "SparklesIcon",
  "Wrench01Icon",
  "Layers01Icon",
  "Idea01Icon",
  "FlashIcon",
  "AiChipIcon",
] as const;

// ── Shared parameter shapes ─────────────────────────────────────────────────

const EFFORT: ToolParam = {
  type: "string",
  enum: EFFORTS,
  description: "Reasoning effort",
};

const NOTIFY: ToolParam = {
  type: "boolean",
  description:
    "Default true: Lanework tells you once the session's turn ends, so you review it",
};

const USER_ACCESS: ToolParam = {
  type: "boolean",
  description:
    "Let the user work in the session too: send to it, stop it, answer its permissions. Default false: it is yours, and the user sees it read-only",
};

const SESSION_ID: ToolParam = {
  type: "string",
  description: "A sessionId from sessions_list",
};

const TASK_ID: ToolParam = {
  type: "string",
  description: "A taskId from run_list: 1-64 letters, digits, - or _",
};

const REQUEST_ID: ToolParam = {
  type: "string",
  description: "The requestId of the task's needsInput",
};

const WORKER_TEXT: ToolParam = {
  type: "string",
  description: `Instructions for the worker, at most ${L.PROMPT_MAX} characters`,
};

const SCOPES: ToolParam = {
  type: "string[]",
  description: `The write scope: at most ${L.FILES_MAX} project-relative paths; a directory covers what is under it, ["."] the whole checkout, [] edits no file`,
};

// ── The tools ───────────────────────────────────────────────────────────────

/** Every lanework-control tool: a conversation's own first, then a run's. */
// NOTE: Built in a pure IIFE: its descriptions read the limits, which
// esbuild cannot prove side-effect free, so a bundle that imports the
// package for anything else (the checkpoint hook) would keep the whole list.
export const CONTROL_TOOLS: readonly ControlToolContract[] =
  /* @__PURE__ */ ((): ControlToolContract[] => [
    {
      name: "sessions_start",
      action: "sessions.start",
      role: "conductor",
      description:
        "Start a separate session in this project's checkout and submit the prompt as its first turn. It runs on your permission mode, under the title, and is yours: the user sees it read-only and reaches it through you, unless userAccess lets them work in it too. agent defaults to yours. A Claude session with no model, role or instance runs on Sonnet at medium effort, not on your model; otherwise model and effort default to yours on your agent, else that agent's default (OpenCode's model is provider/model). Unless notifyOnComplete is false, Lanework tells you once its turn ends: review it then and report to the user. Returns as soon as it started, with its sessionId. A role (one of your conductor's roles, listed in your rules) sets agent, model and effort and prepends the role's instructions; a session with a role cannot change its model. At most 4 of your sessions may work at once.",
      readOnly: false,
      properties: {
        title: {
          type: "string",
          description: `A short title, at most ${L.AGENT_NAME_MAX} characters`,
        },
        prompt: {
          type: "string",
          description: `Self-contained instructions, at most ${L.PROMPT_MAX} characters`,
        },
        role: {
          type: "string",
          maxLength: L.ROLE_NAME_MAX,
          description:
            "One of your conductor's roles, by name: it fixes agent, model and effort",
        },
        agent: {
          type: "string",
          enum: AGENTS,
          description: "The CLI it runs on",
        },
        model: {
          type: "string",
          description: "A model id; provider/model when agent is opencode",
        },
        effort: EFFORT,
        taskId: {
          type: "string",
          description: 'The board card it works on, e.g. "FE-98"',
        },
        notifyOnComplete: NOTIFY,
        userAccess: USER_ACCESS,
        summary: SUMMARY,
      },
      required: ["title", "prompt"],
    },
    {
      name: "sessions_list",
      action: "sessions.list",
      role: "conductor",
      description:
        "The sessions you started, newest first, with their status: working, waiting (on the user), idle, failed or terminal.",
      readOnly: true,
      properties: {},
    },
    {
      name: "sessions_read",
      action: "sessions.read",
      role: "conductor",
      description:
        "The last exchanges of one of your sessions, prompts and replies only, each cut to maxChars, and the permission requests it waits on (requestId, tool, what it asks): answer those with sessions_answer.",
      readOnly: true,
      properties: {
        sessionId: SESSION_ID,
        limit: {
          type: "integer",
          minimum: 1,
          maximum: L.READ_LIMIT_MAX,
          description: `Exchanges returned; default ${L.READ_LIMIT_DEFAULT}`,
        },
        maxChars: {
          type: "integer",
          minimum: L.READ_CHARS_MIN,
          maximum: L.READ_CHARS_MAX,
          description: `Each message cut to this; default ${L.READ_CHARS_DEFAULT}`,
        },
      },
      required: ["sessionId"],
    },
    {
      name: "sessions_send",
      action: "sessions.send",
      role: "conductor",
      description:
        "A follow-up to one of your sessions. Refused while it works or waits on the user. notifyOnComplete works as in sessions_start.",
      readOnly: false,
      properties: {
        sessionId: SESSION_ID,
        prompt: {
          type: "string",
          description: `The follow-up, at most ${L.PROMPT_MAX} characters`,
        },
        notifyOnComplete: NOTIFY,
        summary: SUMMARY,
      },
      required: ["sessionId", "prompt"],
    },
    {
      name: "sessions_access",
      action: "sessions.access",
      role: "conductor",
      description:
        "Let the user work in one of your sessions, or take that back. Without access the user sees it read-only and reaches it through you; with it they may send, stop and answer its permissions as in any chat.",
      readOnly: false,
      properties: {
        sessionId: SESSION_ID,
        userAccess: {
          type: "boolean",
          description:
            "true lets the user work in it; false makes it read-only again",
        },
      },
      required: ["sessionId", "userAccess"],
    },
    {
      name: "sessions_answer",
      action: "sessions.answer",
      role: "conductor",
      description:
        "Answer a permission request one of your sessions waits on (its requestId from sessions_read). A session the user has no access to waits on you: allow only what its task needs, deny with a reason otherwise. Refused when the user has access and answers it themselves.",
      readOnly: false,
      properties: {
        sessionId: SESSION_ID,
        requestId: {
          type: "string",
          description: "The request's id, as sessions_read lists it",
        },
        allow: {
          type: "boolean",
          description: "true lets the tool run once; false denies it",
        },
        message: {
          type: "string",
          description: `Why it was denied, told to the session; at most ${L.PROMPT_MAX} characters`,
        },
      },
      required: ["sessionId", "requestId", "allow"],
    },
    {
      name: "chain_start",
      action: "chain.start",
      role: "conductor",
      description:
        "Start a chain: steps Lanework runs one after another as your sessions, without waking you between them. A step names a role (or agent and model) and a prompt; {{previous}} in a prompt becomes the previous step's summary, {{round}} the round number, {{check}} the tail of the last check's output. With loop, steps from..to repeat until check (a shell command in this checkout) exits 0, at most maxRounds times. Lanework tells you once: when the chain passes, fails, hits its round cap, or a step waits (a paid role's step waits for your OK, given with chain_continue after the user agreed). The user approves a chain's check command before it first runs. Returns the chainId at once.",
      readOnly: false,
      properties: {
        title: {
          type: "string",
          description: `A short title, at most ${L.AGENT_NAME_MAX} characters`,
        },
        steps: {
          type: "object[]",
          minItems: 1,
          description: `The steps in order, at most ${L.CHAIN_STEPS_MAX}`,
          properties: {
            title: {
              type: "string",
              description: `The step's session title, at most ${L.AGENT_NAME_MAX} characters`,
            },
            prompt: {
              type: "string",
              description: `Self-contained instructions, at most ${L.PROMPT_MAX} characters; may use {{previous}}, {{round}}, {{check}}`,
            },
            role: {
              type: "string",
              maxLength: L.ROLE_NAME_MAX,
              description:
                "One of your roles; it fixes agent, model and effort",
            },
            agent: {
              type: "string",
              enum: AGENTS,
              description: "The CLI it runs on, without a role",
            },
            model: {
              type: "string",
              description: "A model id, without a role",
            },
            effort: EFFORT,
          },
          required: ["title", "prompt"],
        },
        loop: {
          type: "object",
          description:
            "Repeat steps from..to (0-based, inclusive) until check passes",
          properties: {
            from: {
              type: "integer",
              minimum: 0,
              maximum: L.CHAIN_STEPS_MAX - 1,
            },
            to: { type: "integer", minimum: 0, maximum: L.CHAIN_STEPS_MAX - 1 },
            maxRounds: {
              type: "integer",
              minimum: 1,
              maximum: L.CHAIN_ROUNDS_MAX,
              description: `Rounds before it stops; default and most ${L.CHAIN_ROUNDS_MAX}`,
            },
          },
          required: ["from", "to"],
        },
        check: {
          type: "string",
          maxLength: L.CHAIN_CHECK_MAX,
          description:
            "A shell command run in this checkout after the loop's last step; exit 0 passes. Required with loop",
        },
        taskId: {
          type: "string",
          description: 'The board card it works on, e.g. "FE-98"',
        },
      },
      required: ["title", "steps"],
    },
    {
      name: "chain_get",
      action: "chain.get",
      role: "conductor",
      description:
        "One chain of yours: its status (running, waiting, passed, failed, capped, stopped), its round, each step's sessionId, status and short summary, and the last check's exit code and output tail.",
      readOnly: true,
      properties: {
        chainId: { type: "string", description: "From chain_start" },
      },
      required: ["chainId"],
    },
    {
      name: "chain_continue",
      action: "chain.continue",
      role: "conductor",
      description:
        "Let a waiting chain go on: run the paid step it waits on, or, with extraRounds, run more rounds after it hit its cap. Only with the user's OK.",
      readOnly: false,
      properties: {
        chainId: { type: "string", description: "From chain_start" },
        extraRounds: {
          type: "integer",
          minimum: 1,
          maximum: L.CHAIN_ROUNDS_MAX,
          description: "More rounds for a chain that hit its cap",
        },
      },
      required: ["chainId"],
    },
    {
      name: "chain_stop",
      action: "chain.stop",
      role: "conductor",
      description:
        "Stop a chain: its running step's session is stopped and no further step starts.",
      readOnly: false,
      properties: {
        chainId: { type: "string", description: "From chain_start" },
      },
      required: ["chainId"],
    },
    {
      name: "memory_read",
      action: "memory.read",
      role: "conductor",
      description:
        "What you remember of this project across your conversations: your last 30 sessions with a summary each, the last 20 orchestration runs you led with each worker's outcome, and your notes. Read it before you plan. notesUpdatedAt is the version memory_write needs.",
      readOnly: true,
      properties: {},
    },
    {
      name: "memory_append",
      action: "memory.append",
      role: "conductor",
      description:
        "Add one fact to your notes for this project, on a new line; the rest stays. Prefer it to memory_write for one new decision or fact. Refused when the notes would grow past 8000 characters: then rewrite them shorter with memory_write.",
      readOnly: false,
      properties: {
        text: {
          type: "string",
          description: "The fact to add, non-empty",
        },
      },
      required: ["text"],
    },
    {
      name: "memory_write",
      action: "memory.write",
      role: "conductor",
      description:
        'Replace your notes for this project, at most 8000 characters: send everything worth keeping, the old notes are gone. "" clears them. Call memory_read first and pass its notesUpdatedAt: a write without it, or after your notes changed, is refused (read again, merge, write again). Use it only for a full rewrite; prefer memory_append for one new fact. Lanework keeps the ledger.',
      readOnly: false,
      properties: {
        notes: {
          type: "string",
          description: `The whole notes, at most ${L.MEMORY_NOTES_MAX} characters`,
        },
        // BE-62: required, so a stale or blind full rewrite is refused.
        notesUpdatedAt: {
          type: "integer",
          minimum: 0,
          description:
            "The notesUpdatedAt memory_read gave you, 0 when you have no notes yet. Refused when your notes changed since: read again, merge, then write.",
        },
      },
      required: ["notes", "notesUpdatedAt"],
    },
    {
      name: "models_list",
      action: "models.list",
      role: "any",
      description:
        "The models a proposal's tasks may name, grouped by agent (OpenCode ids grouped by provider: the id is provider/model), and for a conductor how each model fared in its past runs. Call it before naming a model; or leave agent and model null for Lanework to pick by tier.",
      readOnly: true,
      properties: {
        agent: {
          type: "string",
          enum: AGENTS,
          description: "Only this agent's models",
        },
        query: {
          type: "string",
          description: "Only ids containing this text, e.g. sonnet or glm",
        },
      },
    },
    {
      name: "thread_read",
      action: "thread.read",
      role: "any",
      description:
        "Read turns of your own conversation's thread: its earlier sessions (after a switch of agent) and the conversation it was handed off from. A handoff block names each turn [<session>:<index>] and lists the ones it left out: read one only when the request needs it. No arguments lists the sessions with their turn counts; ref reads one turn; session pages through one session (follow next).",
      readOnly: true,
      properties: {
        ref: {
          type: "string",
          description: 'One turn, such as "1135a96a:42"',
        },
        textOffset: {
          type: "integer",
          minimum: 0,
          description: `With ref: read on from its nextTextOffset (each turn comes in ${L.THREAD_READ_TURN_CHARS}-character parts)`,
        },
        session: {
          type: "string",
          description: 'A session\'s prefix, such as "1135a96a"',
        },
        after: {
          type: "integer",
          minimum: -1,
          description:
            "With session: the turns after this index; default from its start",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: L.THREAD_READ_LIMIT_MAX,
          description: "With session: turns returned; default 10",
        },
        includeTools: {
          type: "boolean",
          description:
            "Tool calls' outputs too; by default name and summary only",
        },
      },
    },
    {
      name: "conversations_list",
      action: "conversations.list",
      role: "any",
      description:
        'Whom you may message with conversation_message: as a conductor, the other conductors of this project; as a session a conductor started, that conductor (to: "conductor"). Each with its agent and whether it is busy.',
      readOnly: true,
      properties: {},
    },
    {
      name: "conversation_message",
      action: "conversations.message",
      role: "any",
      description: `Message another conversation of this project: a conductor another conductor, or a session its own conductor (to: "conductor"). The first message between two conversations asks the user; at most ${L.MESSAGES_PER_HOUR} an hour to one. A busy one reads it once its turn ends. When both of you run on Claude it answers status "send-it" with an address: send the text yourself with SendMessage to it; Lanework checks it arrived and delivers it otherwise.`,
      readOnly: false,
      properties: {
        to: {
          type: "string",
          description:
            'A conductor\'s id from conversations_list, or "conductor" for your own',
        },
        text: {
          type: "string",
          description: `The message, at most ${L.PROMPT_MAX} characters`,
        },
        summary: SUMMARY,
      },
      required: ["to", "text"],
    },
    {
      name: "schedule_next",
      action: "loop.next",
      role: "routine",
      description: `When this routine runs next, in minutes from now (${L.LOOP_MINUTES_MIN} to ${L.LOOP_MINUTES_MAX}): sooner while there is work in flight, later when nothing is moving. Call it once, near the end of the run; the last call wins. Without a call the routine's own default applies.`,
      readOnly: false,
      properties: {
        minutes: {
          type: "integer",
          minimum: L.LOOP_MINUTES_MIN,
          maximum: L.LOOP_MINUTES_MAX,
          description: `Minutes until the next run, ${L.LOOP_MINUTES_MIN} to ${L.LOOP_MINUTES_MAX}`,
        },
        reason: {
          type: "string",
          description: `Why that pace, at most ${L.SUMMARY_MAX} characters: shown in the run's history`,
        },
      },
      required: ["minutes"],
    },
    {
      name: "schedule_stop",
      action: "loop.stop",
      role: "routine",
      description:
        "End this routine's loop: no run is scheduled after this one, until the user turns it on again. Call it when the work it watches is done or can no longer move.",
      readOnly: false,
      properties: {
        reason: {
          type: "string",
          description: `Why it stops, at most ${L.SUMMARY_MAX} characters: shown in the run's history`,
        },
      },
    },
    {
      name: "conductors_create",
      action: "conductors.create",
      role: "any",
      description:
        "Save a conductor of your own in this project, as the Conductors rail's dialog would, and return its id. Only name is required: agent, model and effort default to yours, instructions to the dialog's template, contextFiles to none, permission to the composer's default. Never replaces one: a taken id gets -2, -3. It does not start the conductor; the user opens it from the rail.",
      readOnly: false,
      properties: {
        name: {
          type: "string",
          description: `One line, at most ${L.LEAD_NAME_MAX} characters`,
        },
        instructions: {
          type: "string",
          description: `Its instructions, markdown, at most ${L.LEAD_INSTRUCTIONS_MAX} characters`,
        },
        icon: { type: "string", enum: LEAD_ICONS },
        agent: { type: "string", enum: LEAD_AGENTS },
        model: { type: "string", description: "A model id" },
        effort: EFFORT,
        contextFiles: {
          type: "string[]",
          description: `At most ${L.LEAD_CONTEXT_FILES_MAX} project-relative paths`,
        },
        permission: { type: "string", enum: PERMISSIONS },
      },
      required: ["name"],
    },
    {
      name: "conductors_stop",
      action: "conductors.stop",
      role: "assistant",
      description:
        "Stop a conductor of this project, as the rail's Stop does: its running turns, the sessions it started and its runs end. Conversations and memory stay, and its next message starts it again. With session, stop only that one session it started. Never the Assistant or the user's own conversations.",
      readOnly: false,
      properties: {
        to: {
          type: "string",
          description:
            "A conductor's id or a conductor conversation's id, from conversations_list",
        },
        session: {
          type: "string",
          description:
            "Instead, one session that conductor started: stops only it",
        },
      },
      required: ["to"],
    },
    {
      name: "conductors_reset",
      action: "conductors.reset",
      role: "assistant",
      description:
        "Reset a conductor of this project: its old conversation moves under the conductor's Sessions and its process ends. A plain reset starts the next conversation with no handoff; wrapUp first asks the conductor for a handoff and starts the next conversation from it.",
      readOnly: false,
      properties: {
        to: {
          type: "string",
          description:
            "A conductor's id or a conductor conversation's id, from conversations_list",
        },
        wrapUp: {
          type: "boolean",
          description:
            "First ask for a handoff, then start its next conversation from it",
        },
      },
      required: ["to"],
    },
    {
      name: "conductors_update",
      action: "conductors.update",
      role: "assistant",
      description:
        "Edit a conductor of this project; send only what changes. permission may only be lowered, and a connector only turned off (disableConnectors): raising either stays the user's. A repo conductor takes only disableConnectors.",
      readOnly: false,
      properties: {
        id: { type: "string", description: "A conductor's id" },
        name: {
          type: "string",
          description: `One line, at most ${L.LEAD_NAME_MAX} characters`,
        },
        icon: { type: "string", enum: LEAD_ICONS },
        instructions: {
          type: "string",
          description: `Its instructions, markdown, at most ${L.LEAD_INSTRUCTIONS_MAX} characters`,
        },
        model: { type: "string", description: "A model id" },
        effort: EFFORT,
        contextFiles: {
          type: "string[]",
          description: `At most ${L.LEAD_CONTEXT_FILES_MAX} project-relative paths`,
        },
        permission: {
          type: "string",
          enum: PERMISSIONS,
          description: "Only a lower level than its current one",
        },
        disableConnectors: {
          type: "string[]",
          description: "Connectors to turn off; never turns one on",
        },
      },
      required: ["id"],
    },
    {
      name: "run_list",
      action: "list",
      role: "lead",
      description:
        "The run, every task with its status and latest result, and the agent/model ids run_delegate may name (run.choices). quota holds one short line per choice: its account's usage windows and whether it is near its limit (90% or more); prefer a choice with room for heavy work. A task with limited true stopped on its usage limit; resumeAt is when it lifts.",
      readOnly: true,
      properties: {},
    },
    {
      name: "run_delegate",
      action: "delegate",
      role: "lead",
      description:
        "Queue a worker and return its taskId. files is its write scope. With no model, Jev picks a tier when it is on and sure, otherwise the standard tier runs it. dependsOn holds taskIds that must be reviewed (accepted) before this one starts. A scope beyond what the user approved, or naming agent config (.claude, .codex, .mcp.json, .vscode, .husky, .lanework), waits for the user on the run's panel: the task shows scopeApproval.",
      readOnly: false,
      properties: {
        title: {
          type: "string",
          description: `A short title, at most ${L.TITLE_MAX} characters`,
        },
        prompt: {
          type: "string",
          description: `Self-contained instructions, at most ${L.PROMPT_MAX} characters`,
        },
        files: SCOPES,
        agent: { type: "string", enum: AGENTS },
        model: {
          type: "string",
          description: "A model id from run_list; provider/model for opencode",
        },
        effort: EFFORT,
        dependsOn: { type: "string[]", description: "taskIds" },
      },
      required: ["title", "prompt", "files"],
    },
    {
      name: "run_get",
      action: "get",
      role: "lead",
      description:
        "One task, with its latest result. A tool approval it waits on shows in needsInput with the tool's input (secrets redacted): decide on that, not on summary.",
      readOnly: true,
      properties: { taskId: TASK_ID },
      required: ["taskId"],
    },
    {
      name: "run_wait",
      action: "wait",
      role: "lead",
      description:
        "Block until a task changes, or until the timeout. changed lists the taskIds that moved; it is empty on a timeout or when nothing is left running or queued. For one short wait only: never loop on it; end your turn instead, and Lanework sends you a turn when a task needs you.",
      readOnly: true,
      properties: {
        timeoutSeconds: {
          type: "integer",
          minimum: 0,
          maximum: L.WAIT_MAX_SECONDS,
        },
      },
    },
    {
      name: "run_respond",
      action: "respond",
      role: "lead",
      description:
        "Allow or deny the tool a worker is waiting on (its needsInput). It stays stopped until you decide.",
      readOnly: false,
      properties: {
        taskId: TASK_ID,
        requestId: REQUEST_ID,
        decision: { type: "string", enum: ["allow", "deny"] },
      },
      required: ["taskId", "requestId", "decision"],
    },
    {
      name: "run_answer",
      action: "answer",
      role: "lead",
      description:
        "Answer the question a worker asked (its text and options come from needsInput), or skip it. Pass exactly one of answers and skip.",
      readOnly: false,
      properties: {
        taskId: TASK_ID,
        requestId: REQUEST_ID,
        answers: {
          type: "string-map",
          description: "1-8 entries: question text to answer, each a string",
        },
        skip: { type: "boolean", description: "true to skip the question" },
      },
      required: ["taskId", "requestId"],
    },
    {
      name: "run_steer",
      action: "steer",
      role: "lead",
      description:
        "Redirect a worker that is still running, without discarding what it has done. Use it the moment one drifts; run_message only lands once it has stopped.",
      readOnly: false,
      properties: { taskId: TASK_ID, text: WORKER_TEXT, summary: SUMMARY },
      required: ["taskId", "text"],
    },
    {
      name: "run_message",
      action: "message",
      role: "lead",
      description:
        "Give a stopped worker another turn in its own scope; it keeps its session, worktree and history.",
      readOnly: false,
      properties: { taskId: TASK_ID, text: WORKER_TEXT, summary: SUMMARY },
      required: ["taskId", "text"],
    },
    {
      name: "run_retry",
      action: "retry",
      role: "lead",
      description:
        "Retry a stopped worker with corrected write scopes. Use it only when the extra files are really needed. Scopes beyond what the user approved wait for them, as with run_delegate. agent and model (optional, one of run_list's choices) move the task to another CLI or model, for one that hit its usage limit: a new worker continues in the same worktree, told what the old one left.",
      readOnly: false,
      properties: {
        taskId: TASK_ID,
        text: WORKER_TEXT,
        files: SCOPES,
        agent: { type: "string", enum: AGENTS },
        model: {
          type: "string",
          description: "A model id from run_list; provider/model for opencode",
        },
      },
      required: ["taskId", "text", "files"],
    },
    {
      name: "run_cancel",
      action: "cancel",
      role: "lead",
      description: "Cancel a task, running or still queued.",
      readOnly: false,
      properties: { taskId: TASK_ID },
      required: ["taskId"],
    },
    {
      name: "run_review",
      action: "review",
      role: "lead",
      description: "Accept a completed task's result.",
      readOnly: false,
      properties: { taskId: TASK_ID },
      required: ["taskId"],
    },
    {
      name: "run_adopt",
      action: "adopt",
      role: "lead",
      description:
        "Mark a task done when you merged its work by hand: it ends accepted without merging its worktree, and counts as reviewed for run_finish. A live worker is stopped first.",
      readOnly: false,
      properties: {
        taskId: TASK_ID,
        note: {
          type: "string",
          maxLength: L.ADOPT_NOTE_MAX,
          description: `How the work was merged, at most ${L.ADOPT_NOTE_MAX} characters`,
        },
      },
      required: ["taskId"],
    },
    {
      name: "run_finish",
      action: "finish",
      role: "lead",
      description: "End the run, once every task is accepted or cancelled.",
      readOnly: false,
      properties: {},
    },
  ])();

/**
 * The tools a conversation may call: `any` tools always, `conductor` tools
 * for a conductor's own conversation, `lead` tools for a run's lead. In
 * {@link CONTROL_TOOLS}'s order.
 */
export function controlToolsFor(roles: {
  conductor: boolean;
  lead: boolean;
  /** A routine run (FE-172): optional, so older callers see none. */
  routine?: boolean;
  /** The project Assistant (BE-21): optional, so older callers see none. */
  assistant?: boolean;
}): ControlToolContract[] {
  return CONTROL_TOOLS.filter(
    (tool) =>
      tool.role === "any" ||
      (tool.role === "conductor" && roles.conductor) ||
      (tool.role === "lead" && roles.lead) ||
      (tool.role === "routine" && roles.routine === true) ||
      (tool.role === "assistant" && roles.assistant === true),
  );
}

/** One control tool by its MCP name; undefined when there is none. */
export function controlTool(name: string): ControlToolContract | undefined {
  return CONTROL_TOOLS.find((tool) => tool.name === name);
}
