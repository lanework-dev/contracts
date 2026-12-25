// Protocol v1: the version, the capabilities, the error codes, the three frames
// and the handshake. Frozen first: nothing else is usable without it.
//
// Versioning. The integer `PROTOCOL_VERSION` and the capability strings are
// exchanged once, in `hello`. A phone enables a feature when its capability is
// in `HelloResult.capabilities` and hides it otherwise; neither side requires
// the other's version to match. The chosen version is the lower of the two.
// A frame does not repeat the version.
import {
  clientIdShape,
  epochIdShape,
  isoShape,
  nameShape,
  randomIdShape,
} from "./base";
import { type DeviceView, deviceViewShape } from "./device";
import {
  alt,
  bool,
  guard,
  int,
  json,
  list,
  lit,
  obj,
  oneOf,
  opt,
  type Shape,
  str,
  union,
} from "./shape";

/** The version this package describes. */
export const PROTOCOL_VERSION = 1;

/**
 * What a desktop may support. A method names the one it needs in
 * `MOBILE_METHODS`; a desktop that lacks it answers `unsupported_capability`.
 *
 * - `core`: hello, ping and the frame rules. Always present.
 * - `sessions.read`: projects, the session list, transcripts, earlier turns.
 * - `sessions.send`, `sessions.stop`: send a prompt, stop a turn.
 * - `permissions.answer`: answer a permission or a question card.
 * - `needs`: what waits on the user, and its counter and card events.
 * - `assistant`: open the Assistant's conversation.
 * - `assistant.start`: create the Assistant's conversation when it has none
 *   (0.11.0). A desktop without it can only open one already started on the
 *   Mac; the phone hides its start button.
 * - `assistant.clear`, `assistant.wrapup`: clear the Assistant's conversation,
 *   or wrap it up into a new one from a handoff (0.12.0). A desktop without
 *   them leaves both to the Mac; the phone hides the two actions.
 * - `sessions.send_state`: how a held prompt ended (0.15.0): `sendId` in the
 *   answer of `sessions.send`, and the `send_state` event. Both sides must
 *   name it. Without it `sessions.send` answers `engine` and `held` only.
 * - `board.read`: the board, read only.
 * - `device.revoke`: the device unpairs itself (0.10.0). A desktop without it
 *   leaves the row to the Mac's Settings.
 */
export const CAPABILITIES = [
  "core",
  "sessions.read",
  "sessions.send",
  "sessions.stop",
  "permissions.answer",
  "needs",
  "assistant",
  "board.read",
  "device.revoke",
  "assistant.start",
  "assistant.clear",
  "assistant.wrapup",
  "sessions.send_state",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

/**
 * Whether a capability list names `capability`.
 *
 * NOTE: The list in a `Hello` or `HelloResult` is any string: a newer peer
 * names capabilities this build has never heard of, and that is not an error.
 */
export function hasCapability(
  capabilities: readonly string[],
  capability: Capability,
): boolean {
  return capabilities.includes(capability);
}

/**
 * Why a request failed. The message beside it is a fixed sentence, never an
 * engine's error verbatim (it may carry a path).
 *
 * - `unauthorized`: no valid proof, ticket or session. Pair again or mint a ticket.
 * - `forbidden_scope`: the device lacks the method's scope.
 * - `rate_limited`: slow down; `retryable`.
 * - `gone`: the card, session or project no longer exists, or is not shared
 *   with this device (one answer for both: no existence oracle).
 * - `managed`: a conductor runs the session; the user's phone only watches.
 * - `worker`: a card's worker session; it is not sendable from the phone.
 * - `terminal`: a terminal runs the session; Lanework cannot send to it.
 * - `not_ready`: the desktop is starting or the thing is not open yet.
 * - `busy`: the thing is working (a turn runs) and cannot be changed now;
 *   `retryable`. Never remembered for a `clientId` replay: the same request
 *   may succeed once the turn ends (0.12.0).
 * - `invalid`: the request is malformed or breaks a limit.
 * - `unsupported_capability`: the desktop lacks the capability the method needs.
 * - `unsupported_method`: the desktop does not know the method.
 * - `revoked`: the device was revoked on the Mac. The phone forgets the pairing.
 * - `too_large`: the frame or the answer is over a cap.
 * - `internal`: the desktop failed; nothing more is said.
 *
 * NOTE: The list grows. A phone built on an older version meets a code it
 * does not know (a 0.11 phone and `busy`): it shows it as a generic error,
 * honours `retryable`, and never drops the socket for it.
 */
export const ERROR_CODES = [
  "unauthorized",
  "forbidden_scope",
  "rate_limited",
  "gone",
  "managed",
  "worker",
  "terminal",
  "not_ready",
  "invalid",
  "unsupported_capability",
  "unsupported_method",
  "revoked",
  "too_large",
  "internal",
  "busy",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ErrorBody {
  code: ErrorCode;
  /** A fixed sentence for people, at most 200 characters. */
  message: string;
  /** The same request may succeed later. */
  retryable: boolean;
}

export const errorBodyShape: Shape<ErrorBody> = obj({
  code: oneOf(ERROR_CODES),
  message: str(200),
  retryable: bool(),
});

export const isErrorBody = guard(errorBodyShape);

/** A frame id: unique per request on one socket, echoed by its response. */
const frameIdShape = str(64, { min: 1, pattern: /^[A-Za-z0-9_-]+$/ });

/** A subscription id the desktop makes in `sessions.subscribe`. */
export const subscriptionIdShape = str(64, {
  min: 1,
  pattern: /^[A-Za-z0-9_-]+$/,
});

/** A compact JWS: three base64url parts joined by dots. */
export const compactJwsShape = str(2048, {
  min: 5,
  pattern: /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/,
});

/**
 * A phone's command.
 *
 * `params` always holds `clientId`. `proof` is the command's `CommandProof`
 * (see ticket.ts) for the methods whose table row says so.
 */
export interface RequestFrame {
  type: "request";
  id: string;
  method: string;
  params: Record<string, unknown>;
  proof?: string;
}

export type ResponseFrame =
  | {
      type: "response";
      id: string;
      ok: true;
      result: Record<string, unknown>;
    }
  | { type: "response"; id: string; ok: false; error: ErrorBody };

/**
 * Something the desktop says unasked. `sub` and `seq` are set on events that
 * belong to a subscription (`transcript`), `seq` being that conversation's own
 * cursor.
 *
 * NOTE: `event` is any name: a phone ignores the events it does not know.
 */
export interface EventFrame {
  type: "event";
  event: string;
  sub?: string;
  seq?: number;
  data: Record<string, unknown>;
}

/** One JSON text frame, one message per frame, UTF-8. No binary in v1. */
export type MobileEnvelope = RequestFrame | ResponseFrame | EventFrame;

export const mobileEnvelopeShape: Shape<MobileEnvelope> = union("type", {
  request: obj({
    type: lit("request"),
    id: frameIdShape,
    method: nameShape,
    params: json(),
    proof: opt(compactJwsShape),
  }),
  response: alt(
    obj({
      type: lit("response"),
      id: frameIdShape,
      ok: lit(true),
      result: json(),
    }),
    obj({
      type: lit("response"),
      id: frameIdShape,
      ok: lit(false),
      error: errorBodyShape,
    }),
  ),
  event: obj({
    type: lit("event"),
    event: nameShape,
    sub: opt(subscriptionIdShape),
    seq: opt(int(1, Number.MAX_SAFE_INTEGER)),
    data: json(),
  }),
});

export const isMobileEnvelope = guard(mobileEnvelopeShape);

const capabilityListShape = list(nameShape, 64);

/** What the phone says about itself. Display and diagnostics only; it grants nothing. */
export interface ClientInfo {
  app: string;
  build: string;
  /** `ios`, later `android`. */
  platform: string;
}

const clientInfoShape: Shape<ClientInfo> = obj({
  app: str(40, { min: 1 }),
  build: str(40, { min: 1 }),
  platform: str(20, { min: 1 }),
});

/**
 * `hello`'s params: the first message on a socket.
 *
 * `protocol` is the highest version the phone speaks; `capabilities` are what
 * it understands. It sends them so a newer desktop can leave out what the
 * phone would not read.
 */
export interface Hello {
  clientId: string;
  client: ClientInfo;
  protocol: number;
  capabilities: string[];
}

export const helloShape: Shape<Hello> = obj({
  clientId: clientIdShape,
  client: clientInfoShape,
  protocol: int(1, 1000),
  capabilities: capabilityListShape,
});

export const isHello = guard(helloShape);

/** The caps in force on this desktop, so a phone does not hard-code them. */
export interface HelloLimits {
  requestBytes: number;
  frameBytes: number;
  subscriptions: number;
  snapshotTurns: number;
  turnTextChars: number;
  boardCards: number;
}

const helloLimitsShape: Shape<HelloLimits> = obj({
  requestBytes: int(1, 1 << 30),
  frameBytes: int(1, 1 << 30),
  subscriptions: int(1, 1000),
  snapshotTurns: int(1, 100_000),
  turnTextChars: int(1, 10_000_000),
  boardCards: int(1, 10_000),
});

export interface DesktopInfo {
  /** A random 128-bit id made with the desktop's identity. */
  id: string;
  name: string;
  version: string;
}

export const desktopInfoShape: Shape<DesktopInfo> = obj({
  id: randomIdShape,
  name: str(80, { min: 1 }),
  version: str(40, { min: 1 }),
});

/**
 * `hello`'s result.
 *
 * `epoch` is a random id the desktop makes each time the app starts. Cursors
 * (`seq`) start again then, so a phone that sees a new epoch drops every
 * cursor and takes snapshots.
 */
export interface HelloResult {
  /** The version both speak: the lower of the two. */
  protocol: number;
  epoch: string;
  serverTime: string;
  desktop: DesktopInfo;
  capabilities: string[];
  device: DeviceView;
  limits: HelloLimits;
}

export const helloResultShape: Shape<HelloResult> = obj({
  protocol: int(1, 1000),
  epoch: epochIdShape,
  serverTime: isoShape,
  desktop: desktopInfoShape,
  capabilities: capabilityListShape,
  device: deviceViewShape,
  limits: helloLimitsShape,
});

export const isHelloResult = guard(helloResultShape);

/**
 * `GET /v1/hello`, unauthenticated: enough to pick a version and to start
 * pairing. No names, no counts. `nonce` is 32 random bytes, valid 60 s and
 * once, that a `PairRequest` signs.
 */
export interface PublicHello {
  protocol: number;
  capabilities: string[];
  desktopId: string;
  pairingOpen: boolean;
  nonce: string;
}

export const publicHelloShape: Shape<PublicHello> = obj({
  protocol: int(1, 1000),
  capabilities: capabilityListShape,
  desktopId: randomIdShape,
  pairingOpen: bool(),
  nonce: str(43, { min: 43, pattern: /^[A-Za-z0-9_-]{43}$/ }),
});

export const isPublicHello = guard(publicHelloShape);

/** `ping`'s result: the desktop's clock, so the phone can see drift. */
export interface PingResult {
  serverTime: string;
}

export const pingResultShape: Shape<PingResult> = obj({ serverTime: isoShape });
