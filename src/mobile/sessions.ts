// Projects, sessions and the engine's state, in the desktop's own words.
import { countShape, idShape, isoShape } from "./base";
import { bool, guard, int, obj, oneOf, type Shape, str } from "./shape";

/**
 * Where a session stands: the desktop's `SessionStatus`, same values.
 *
 * - `waiting`: a tool approval or a question waits on the user (or on the
 *   conductor, when the session is `managed`).
 * - `terminal`: a terminal runs it; Lanework cannot send to it.
 */
export const SESSION_STATUSES = [
  "working",
  "waiting",
  "idle",
  "failed",
  "terminal",
] as const;

export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const sessionStatusShape: Shape<SessionStatus> = oneOf(SESSION_STATUSES);

/** A project the device may see (the ones ticked at pairing). */
export interface ProjectItem {
  id: string;
  name: string;
  /** Sessions in it that wait on the user. */
  waitingCount: number;
}

export const projectItemShape: Shape<ProjectItem> = obj({
  id: idShape,
  name: str(120, { min: 1 }),
  waitingCount: countShape,
});

export const isProjectItem = guard(projectItemShape);

/**
 * One row of the session list.
 *
 * `conversation` is the thread's head, the id every other method takes. A
 * `managed` session (a conductor runs it, keeping the user out) is listed to
 * watch and never answerable or sendable.
 */
export interface SessionItem {
  conversation: string;
  project: string;
  title: string;
  /** `claude`, `codex`, `opencode`: the desktop's agent name, any string. */
  agent: string;
  model: string;
  status: SessionStatus;
  updatedAt: string;
  managed: boolean;
  waitingCount: number;
}

export const sessionItemShape: Shape<SessionItem> = obj({
  conversation: idShape,
  project: idShape,
  title: str(200),
  agent: str(32, { min: 1 }),
  model: str(80),
  status: sessionStatusShape,
  updatedAt: isoShape,
  managed: bool(),
  waitingCount: countShape,
});

export const isSessionItem = guard(sessionItemShape);

/** The engine's state words, as the desktop's `EngineState` has them. */
export const ENGINE_STATES = [
  "idle",
  "starting",
  "running",
  "terminal",
  "error",
] as const;

export type EngineStateName = (typeof ENGINE_STATES)[number];

/**
 * What the phone sees of the engine: its state, how many messages wait and
 * whether they are held. Nothing else crosses: an `error`'s message and a
 * terminal's id can carry a path.
 */
export interface EngineStateView {
  state: EngineStateName;
  queued: number;
  paused: boolean;
}

export const engineStateViewShape: Shape<EngineStateView> = obj({
  state: oneOf(ENGINE_STATES),
  queued: int(0, 1000),
  paused: bool(),
});

export const isEngineStateView = guard(engineStateViewShape);
