// The v1 commands: each one's params, result, scope, capability and proof.
//
// Rules every row follows:
//
// - Every `params` holds `clientId`, a UUID the phone makes once per command.
//   The desktop remembers the answer for 10 minutes per device and replays it
//   on a retry (idempotency), so a dropped ack never sends a prompt twice. A
//   read holds one too: one rule, no exceptions.
// - `scope` is checked per call, with the project, which must be shared with
//   the device (`gone` otherwise, the same as a project that does not exist).
// - `capability` is what the desktop must have named. Without it the answer is
//   `unsupported_capability`.
// - `proof` says the frame carries a `CommandProof` (see ticket.ts). Only the
//   commands that change something or answer a prompt carry one
//   (`sessions.send`, `sessions.stop`, `permission.answer`, `device.revoke`,
//   `assistant.start`, `assistant.clear`, `assistant.wrapup`).
//   Reads lean on the ticket, which already proved the device.
//   NOTE: a proof is a Secure Enclave signature, and signing every read would
//   ask for Face ID on every poll.
// - `params` carry no address, no path and no input: ids only, plus text for
//   `sessions.send` and the answers of a question card.
import { clientIdShape, epochIdShape, idShape, MOBILE_LIMITS } from "./base";
import {
  type BoardView,
  boardViewShape,
  type CardDetailView,
  cardDetailViewShape,
} from "./board";
import type { Scope } from "./device";
import { type NeedsItem, needsItemShape } from "./needs";
import {
  type PermissionAnswerRequest,
  permissionAnswerRequestShape,
} from "./permissions";
import {
  type Capability,
  type Hello,
  type HelloResult,
  helloResultShape,
  helloShape,
  type PingResult,
  pingResultShape,
  subscriptionIdShape,
} from "./protocol";
import {
  type EngineStateView,
  engineStateViewShape,
  type ProjectItem,
  projectItemShape,
  type SessionItem,
  sessionItemShape,
} from "./sessions";
import {
  alt,
  bool,
  int,
  list,
  lit,
  nullable,
  obj,
  opt,
  type Shape,
  str,
  union,
} from "./shape";
import {
  type SequencedEvent,
  sequencedEventShape,
  type TranscriptSnapshot,
  type TurnView,
  transcriptSnapshotShape,
  turnViewShape,
} from "./transcript";

/** The params of every method that takes nothing but its idempotency key. */
export interface KeyOnly {
  clientId: string;
}

const keyOnlyShape: Shape<KeyOnly> = obj({ clientId: clientIdShape });

/** The result of a method that answers nothing but that it worked. */
export type EmptyResult = Record<string, never>;

const emptyResultShape: Shape<EmptyResult> = obj({});

export interface ProjectsListResult {
  projects: ProjectItem[];
}

export interface SessionsListParams {
  clientId: string;
  project: string;
  /** From the last page's `nextCursor`. */
  cursor?: string;
}

export interface SessionsListResult {
  items: SessionItem[];
  nextCursor: string | null;
}

export interface SessionsSubscribeParams {
  clientId: string;
  project: string;
  conversation: string;
  /** The last `seq` the phone applied, in the same `epoch`. Absent: no cursor. */
  after?: number;
}

/**
 * Either the events after the cursor (`snapshot` null), or, when the desktop
 * no longer holds them all or no cursor was given, `events` null and a
 * snapshot to replace what the phone has. See the cursor rules in transcript.ts.
 */
export type SessionsSubscribeResult = {
  subscription: string;
  epoch: string;
  seq: number;
} & (
  | { events: SequencedEvent[]; snapshot: null }
  | { events: null; snapshot: TranscriptSnapshot }
);

export interface SessionsUnsubscribeParams {
  clientId: string;
  subscription: string;
}

export interface SessionsEarlierParams {
  clientId: string;
  project: string;
  conversation: string;
  /** The id of the oldest turn the phone holds. */
  before: string;
  limit: number;
}

export interface SessionsEarlierResult {
  /** Older turns, oldest first, ending just before `before`. */
  turns: TurnView[];
  earlier: boolean;
}

export interface SessionsSendParams {
  clientId: string;
  project: string;
  conversation: string;
  text: string;
}

/**
 * `held` is true when the device's "sending requires approval on the Mac"
 * switch holds the prompt: it is not sent yet. The phone shows "waiting for
 * approval on the Mac" until a `send_state` event with the same `sendId` says
 * how it ended (see `SendStateEvent` in events.ts).
 *
 * `sendId` names the held prompt (0.15.0). It is there only when `held` is
 * true and the phone named the `sessions.send_state` capability. Without it
 * no event follows, and the phone can only watch the transcript.
 *
 * NOTE: A retry with the same `clientId` replays this first answer, the same
 * `sendId` included, even after the prompt ended. To send the text again after
 * `denied`, `expired` or `failed`, the phone makes a new `clientId`.
 */
export interface SessionsSendResult {
  engine: EngineStateView;
  held: boolean;
  sendId?: string;
}

export interface SessionsStopParams {
  clientId: string;
  project: string;
  conversation: string;
}

export interface NeedsListResult {
  items: NeedsItem[];
}

export interface AssistantOpenParams {
  clientId: string;
  project: string;
}

/**
 * `gone` when the Assistant was never opened on the Mac. A desktop with the
 * `assistant.start` capability lets the phone create it with that method.
 */
export interface AssistantOpenResult {
  conversation: string;
}

export interface AssistantStartParams {
  clientId: string;
  project: string;
}

/**
 * `assistant.start`: the phone wakes the project's Assistant (0.11.0).
 *
 * The desktop names the project Assistant's conversation, creating it when
 * the Assistant was never opened on the Mac: `created` says which. It is
 * created empty: no message, no turn, nothing spent. The phone then sends
 * with `sessions.send` as usual.
 *
 * NOTE: Idempotent per `clientId` like every command: a retry within 10
 * minutes replays the first answer, the same `conversation` and the same
 * `created`, so a dropped ack never makes a second conversation. `gone` only
 * when the project does not exist or is not shared with the device, never
 * because the Assistant was not opened yet (that is what this method fixes).
 */
export interface AssistantStartResult {
  conversation: string;
  created: boolean;
}

export interface AssistantClearParams {
  clientId: string;
  project: string;
}

/**
 * `assistant.clear`: the Mac's clear of the Assistant, from the phone (0.12.0).
 *
 * The desktop closes the Assistant's engine and releases its conversation
 * (`previous`): it leaves the Assistant, stays in the history and is never
 * deleted. In its place it reserves a new one (`conversation`), the way
 * `assistant.start` does: no message, no turn, nothing spent until the next
 * send.
 *
 * NOTE: Signed, and idempotent per `clientId` for 10 minutes: a retry replays
 * this answer and clears nothing twice. `busy` while the Assistant answers
 * (retryable, never replayed). `rate_limited` (retryable) once the Mac's cap
 * is reached: 3 clears or wrap-ups per Assistant per hour, both counted
 * together. `gone` when the project is missing or not shared, or there is
 * nothing to clear.
 */
export interface AssistantClearResult {
  conversation: string;
  previous: string;
}

export interface AssistantWrapupParams {
  clientId: string;
  project: string;
}

/**
 * `assistant.wrapup`: the Mac's wrap up of the Assistant, from the phone
 * (0.12.0). It runs one model turn that writes a handoff, so the answer does
 * not wait for it.
 *
 * - `running`: the turn started. When it ends, an `assistant_wrapped` event
 *   with the same `clientId` says how (see events.ts).
 * - `done`: the old conversation (`previous`) closed and a new one
 *   (`conversation`) started from the handoff, whose text is `summary` (never
 *   empty).
 *
 * NOTE: A retry with the same `clientId` within 10 minutes answers the
 * current state, `running` or `done`: a phone that lost the socket learns the
 * result this way, without the event. A wrap-up that ended without a handoff
 * keeps the old conversation and answers its error on the retry (and in the
 * event). `busy` while the Assistant answers (retryable, never replayed);
 * `rate_limited` and `gone` as for `assistant.clear`, whose hourly cap it
 * shares.
 */
export type AssistantWrapupResult =
  | { state: "running" }
  | {
      state: "done";
      conversation: string;
      previous: string;
      summary: string;
    };

/** A handoff's text, as `summary` carries it: one turn's worth. */
export const assistantSummaryShape = str(MOBILE_LIMITS.turnTextChars, {
  min: 1,
});

export interface BoardViewParams {
  clientId: string;
  project: string;
  /** A lane's key: only its cards. */
  lane?: string;
  cursor?: string;
}

/**
 * `device.revoke`: the device unpairs itself (0.10.0).
 *
 * NOTE: No device id: the desktop revokes the socket's own device and no
 * other, so a phone cannot even name another one. It answers, then closes
 * the socket with 4403 (`revoked`); the device's tickets and held sends are
 * gone and the phone forgets the pairing. A phone calls it best-effort on
 * Unpair: the Mac may be away, and its Settings can still revoke the row.
 */
export type DeviceRevokeParams = KeyOnly;

export interface BoardCardParams {
  clientId: string;
  project: string;
  card: string;
}

/** Each method's params and result. */
export interface MobileMethodTypes {
  hello: { params: Hello; result: HelloResult };
  ping: { params: KeyOnly; result: PingResult };
  "projects.list": { params: KeyOnly; result: ProjectsListResult };
  "sessions.list": { params: SessionsListParams; result: SessionsListResult };
  "sessions.subscribe": {
    params: SessionsSubscribeParams;
    result: SessionsSubscribeResult;
  };
  "sessions.unsubscribe": {
    params: SessionsUnsubscribeParams;
    result: EmptyResult;
  };
  "sessions.earlier": {
    params: SessionsEarlierParams;
    result: SessionsEarlierResult;
  };
  "sessions.send": { params: SessionsSendParams; result: SessionsSendResult };
  "sessions.stop": { params: SessionsStopParams; result: EmptyResult };
  "permission.answer": {
    params: PermissionAnswerRequest;
    result: EmptyResult;
  };
  "needs.list": { params: KeyOnly; result: NeedsListResult };
  "assistant.open": {
    params: AssistantOpenParams;
    result: AssistantOpenResult;
  };
  "assistant.start": {
    params: AssistantStartParams;
    result: AssistantStartResult;
  };
  "assistant.clear": {
    params: AssistantClearParams;
    result: AssistantClearResult;
  };
  "assistant.wrapup": {
    params: AssistantWrapupParams;
    result: AssistantWrapupResult;
  };
  "board.view": { params: BoardViewParams; result: BoardView };
  "board.card": { params: BoardCardParams; result: CardDetailView };
  "device.revoke": { params: DeviceRevokeParams; result: EmptyResult };
}

export type MobileMethodName = keyof MobileMethodTypes;

export interface MobileMethodSpec<P, R> {
  /** The scope the device needs; null for `hello` and `ping`. */
  scope: Scope | null;
  capability: Capability;
  /** The frame carries a `CommandProof`. */
  proof: boolean;
  params: Shape<P>;
  result: Shape<R>;
}

const cursorShape = str(200, { min: 1 });

export const MOBILE_METHODS: {
  [M in MobileMethodName]: MobileMethodSpec<
    MobileMethodTypes[M]["params"],
    MobileMethodTypes[M]["result"]
  >;
} = {
  hello: {
    scope: null,
    capability: "core",
    proof: false,
    params: helloShape,
    result: helloResultShape,
  },
  ping: {
    scope: null,
    capability: "core",
    proof: false,
    params: keyOnlyShape,
    result: pingResultShape,
  },
  "projects.list": {
    scope: "sessions:read",
    capability: "sessions.read",
    proof: false,
    params: keyOnlyShape,
    result: obj({ projects: list(projectItemShape, 200) }),
  },
  "sessions.list": {
    scope: "sessions:read",
    capability: "sessions.read",
    proof: false,
    params: obj({
      clientId: clientIdShape,
      project: idShape,
      cursor: opt(cursorShape),
    }),
    result: obj({
      items: list(sessionItemShape, 100),
      nextCursor: nullable(cursorShape),
    }),
  },
  "sessions.subscribe": {
    scope: "sessions:read",
    capability: "sessions.read",
    proof: false,
    params: obj({
      clientId: clientIdShape,
      project: idShape,
      conversation: idShape,
      after: opt(int(0, Number.MAX_SAFE_INTEGER)),
    }),
    result: alt(
      obj({
        subscription: subscriptionIdShape,
        epoch: epochIdShape,
        seq: int(0, Number.MAX_SAFE_INTEGER),
        events: list(sequencedEventShape, 1000),
        snapshot: lit(null),
      }),
      obj({
        subscription: subscriptionIdShape,
        epoch: epochIdShape,
        seq: int(0, Number.MAX_SAFE_INTEGER),
        events: lit(null),
        snapshot: transcriptSnapshotShape,
      }),
    ),
  },
  "sessions.unsubscribe": {
    scope: "sessions:read",
    capability: "sessions.read",
    proof: false,
    params: obj({ clientId: clientIdShape, subscription: subscriptionIdShape }),
    result: emptyResultShape,
  },
  "sessions.earlier": {
    scope: "sessions:read",
    capability: "sessions.read",
    proof: false,
    params: obj({
      clientId: clientIdShape,
      project: idShape,
      conversation: idShape,
      before: idShape,
      limit: int(1, 50),
    }),
    result: obj({
      turns: list(turnViewShape, 50),
      earlier: bool(),
    }),
  },
  "sessions.send": {
    scope: "sessions:write",
    capability: "sessions.send",
    proof: true,
    params: obj({
      clientId: clientIdShape,
      project: idShape,
      conversation: idShape,
      // NOTE: 16,000 characters is at most 64,000 bytes of UTF-8, under the
      // 64 KiB request cap with room for the rest of the frame.
      text: str(16_000, { min: 1 }),
    }),
    result: obj({
      engine: engineStateViewShape,
      held: bool(),
      sendId: opt(idShape),
    }),
  },
  "sessions.stop": {
    scope: "sessions:write",
    capability: "sessions.stop",
    proof: true,
    params: obj({
      clientId: clientIdShape,
      project: idShape,
      conversation: idShape,
    }),
    result: emptyResultShape,
  },
  "permission.answer": {
    scope: "permissions:answer",
    capability: "permissions.answer",
    proof: true,
    params: permissionAnswerRequestShape,
    result: emptyResultShape,
  },
  "needs.list": {
    scope: "sessions:read",
    capability: "needs",
    proof: false,
    params: keyOnlyShape,
    result: obj({ items: list(needsItemShape, 200) }),
  },
  "assistant.open": {
    scope: "assistant:chat",
    capability: "assistant",
    proof: false,
    params: obj({ clientId: clientIdShape, project: idShape }),
    result: obj({ conversation: idShape }),
  },
  // Creates the Assistant's conversation when there is none: a change, so
  // signed, under the scope that already lets the phone chat with it.
  "assistant.start": {
    scope: "assistant:chat",
    capability: "assistant.start",
    proof: true,
    params: obj({ clientId: clientIdShape, project: idShape }),
    result: obj({ conversation: idShape, created: bool() }),
  },
  // Both change the Assistant's conversation: signed, under its chat scope,
  // each behind its own capability.
  "assistant.clear": {
    scope: "assistant:chat",
    capability: "assistant.clear",
    proof: true,
    params: obj({ clientId: clientIdShape, project: idShape }),
    result: obj({ conversation: idShape, previous: idShape }),
  },
  "assistant.wrapup": {
    scope: "assistant:chat",
    capability: "assistant.wrapup",
    proof: true,
    params: obj({ clientId: clientIdShape, project: idShape }),
    result: union("state", {
      running: obj({ state: lit("running") }),
      done: obj({
        state: lit("done"),
        conversation: idShape,
        previous: idShape,
        summary: assistantSummaryShape,
      }),
    }),
  },
  "board.view": {
    scope: "board:read",
    capability: "board.read",
    proof: false,
    params: obj({
      clientId: clientIdShape,
      project: idShape,
      lane: opt(str(80, { min: 1 })),
      cursor: opt(cursorShape),
    }),
    result: boardViewShape,
  },
  "board.card": {
    scope: "board:read",
    capability: "board.read",
    proof: false,
    params: obj({
      clientId: clientIdShape,
      project: idShape,
      card: idShape,
    }),
    result: cardDetailViewShape,
  },
  // Any paired device may unpair itself: no scope, but always signed.
  "device.revoke": {
    scope: null,
    capability: "device.revoke",
    proof: true,
    params: keyOnlyShape,
    result: emptyResultShape,
  },
};

export const MOBILE_METHOD_NAMES = Object.keys(
  MOBILE_METHODS,
) as MobileMethodName[];

export function isMobileMethod(name: string): name is MobileMethodName {
  return Object.hasOwn(MOBILE_METHODS, name);
}
