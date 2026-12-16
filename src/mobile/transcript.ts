// The transcript on the wire: a windowed snapshot, then deltas by cursor.
//
// Cursor rules (the desktop's `ConversationReplay` contract, unchanged):
//
// 1. `seq` is per conversation (the thread's head) and counts events, one
//    higher on each. It starts again at 1 when the desktop app starts, and
//    `epoch` (a random id per app run, in `HelloResult`, the snapshot and the
//    subscribe result) changes then. A phone that sees a new epoch drops
//    every cursor and takes a snapshot.
// 2. A snapshot carries the `seq` of the last event it already contains. The
//    desktop takes it with nothing awaited between reading and numbering, so
//    no event falls between the snapshot and the events after it.
// 3. `sessions.subscribe` with `after` answers the events after that cursor
//    when the desktop still holds them all (it keeps the last few per
//    conversation). Otherwise `events` is null and a snapshot comes with the
//    answer: the phone replaces what it has.
// 4. A phone drops an event whose `seq` is at or below its last applied one,
//    and when it sees a gap it subscribes again with `after`.
// 5. `delta` is text appended to the open assistant turn's last text block,
//    before its line lands; the desktop batches them to one frame per 100 ms
//    per subscription. A `turn` event stands for the turn that landed (replace
//    by id). `moved` says the transcript changed in a way the phone should
//    read again. `state` is the engine's new state. When the socket is backed
//    up the desktop drops `delta`s and sends one `moved` instead.
// 6. A hidden conversation (no subscription) sends no deltas, only `state`
//    and the card events through the list.
import { epochIdShape, idShape, isoShape, MOBILE_LIMITS } from "./base";
import {
  type PermissionCardView,
  permissionCardViewShape,
} from "./permissions";
import { type EngineStateView, engineStateViewShape } from "./sessions";
import {
  bool,
  guard,
  int,
  list,
  lit,
  nullable,
  obj,
  oneOf,
  type Shape,
  str,
  union,
} from "./shape";

/** A tool call as a row: its name and a one-line summary. Never its input or output. */
export interface ToolRow {
  tool: string;
  summary: string;
}

/**
 * One turn of the transcript: a user message or an assistant message, with
 * the tool rows between. Other turns (a compaction, a handoff marker, a
 * message from a peer session) are not sent in v1.
 *
 * `text` is cut at 32 KiB characters with `truncated` set. Attachments are
 * not sent.
 */
export interface TurnView {
  id: string;
  role: "user" | "assistant";
  text: string;
  truncated: boolean;
  tools: ToolRow[];
  at: string | null;
}

export const turnViewShape: Shape<TurnView> = obj({
  id: idShape,
  role: oneOf(["user", "assistant"] as const),
  text: str(MOBILE_LIMITS.turnTextChars),
  truncated: bool(),
  tools: list(obj({ tool: str(80), summary: str(300) }), 100),
  at: nullable(isoShape),
});

export const isTurnView = guard(turnViewShape);

/**
 * The tail of a thread.
 *
 * `windowStart` is how many turns come before `turns[0]`; `earlier` is
 * whether that is more than none. `sessions.earlier` pages backwards. `seq`
 * is the cursor the snapshot already contains.
 */
export interface TranscriptSnapshot {
  epoch: string;
  seq: number;
  turns: TurnView[];
  windowStart: number;
  earlier: boolean;
  engine: EngineStateView;
  /** The cards that wait in this conversation, oldest first. */
  cards: PermissionCardView[];
}

export const transcriptSnapshotShape: Shape<TranscriptSnapshot> = obj({
  epoch: epochIdShape,
  seq: int(0, Number.MAX_SAFE_INTEGER),
  turns: list(turnViewShape, MOBILE_LIMITS.snapshotTurns),
  windowStart: int(0, 10_000_000),
  earlier: bool(),
  engine: engineStateViewShape,
  cards: list(permissionCardViewShape, MOBILE_LIMITS.answers),
});

export const isTranscriptSnapshot = guard(transcriptSnapshotShape);

/**
 * What changed in a conversation; the frame's `seq` says where.
 *
 * `kind` is `turn`, `delta`, `state` or `moved`.
 */
export type TranscriptEvent =
  | { kind: "turn"; turn: TurnView }
  | { kind: "delta"; text: string }
  | { kind: "state"; engine: EngineStateView }
  | { kind: "moved" };

export const transcriptEventShape: Shape<TranscriptEvent> = union("kind", {
  turn: obj({ kind: lit("turn"), turn: turnViewShape }),
  delta: obj({
    kind: lit("delta"),
    text: str(MOBILE_LIMITS.turnTextChars, { min: 1 }),
  }),
  state: obj({ kind: lit("state"), engine: engineStateViewShape }),
  moved: obj({ kind: lit("moved") }),
});

export const isTranscriptEvent = guard(transcriptEventShape);

/** An event with its cursor, as `sessions.subscribe` replays it. */
export interface SequencedEvent {
  seq: number;
  event: TranscriptEvent;
}

export const sequencedEventShape: Shape<SequencedEvent> = obj({
  seq: int(1, Number.MAX_SAFE_INTEGER),
  event: transcriptEventShape,
});
