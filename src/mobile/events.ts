// What the desktop says unasked: the names an `EventFrame` carries and what
// is in each one's `data`.
import { clientIdShape, idShape, MOBILE_LIMITS } from "./base";
import {
  type PermissionCardView,
  permissionCardViewShape,
} from "./permissions";
import { type Capability, type ErrorBody, errorBodyShape } from "./protocol";
import { alt, guard, int, obj, oneOf, type Shape, str } from "./shape";
import { type TranscriptEvent, transcriptEventShape } from "./transcript";

/** A card appeared. */
export interface PermissionEvent {
  card: PermissionCardView;
}

/** A card was answered, here or on the Mac, or its turn ended. */
export interface PermissionDoneEvent {
  project: string;
  conversation: string;
  requestId: string;
}

/** How many things wait on the user across the shared projects. */
export interface NeedsEvent {
  count: number;
}

/** The desktop's port changed; the host is the same. The phone reconnects there. */
export interface EndpointChangedEvent {
  port: number;
}

/**
 * An `assistant.wrapup` ended (0.12.0), named by the `clientId` its request
 * carried. With a handoff: the new conversation, the closed one and the
 * handoff's text. Without one, or on a failure: the error, and the old
 * conversation is kept.
 *
 * NOTE: Sent once, to the device that asked, if its socket is open. A phone
 * that missed it sends the same request again: the replay answers the state.
 */
export type AssistantWrappedEvent =
  | {
      clientId: string;
      conversation: string;
      previous: string;
      summary: string;
    }
  | { clientId: string; error: ErrorBody };

/**
 * How a held prompt ended.
 *
 * - `sent`: allowed on the Mac and handed to the session.
 * - `denied`: refused on the Mac. The agent never got it.
 * - `expired`: nobody answered on the Mac in time. The agent never got it.
 * - `failed`: it could not be sent: the session refused it after Allow, or
 *   the Mac dropped it (the gateway was turned off).
 */
export const SEND_STATES = ["sent", "denied", "expired", "failed"] as const;

export type SendState = (typeof SEND_STATES)[number];

/**
 * A prompt that `sessions.send` answered with `held: true` ended (0.15.0).
 * `sendId` is the one in that answer. On `denied`, `expired` and `failed` the
 * phone puts the text back in its draft with the reason. The text is never in
 * the event: the phone already has it.
 *
 * Replay: the desktop keeps how each device's held prompts ended for 24 hours,
 * in memory. After every `hello` that names `sessions.send_state`, it sends
 * that device those events again, oldest first, right after the answer.
 *
 * NOTE: So the same event can come more than once. A state is final: the phone
 * applies the first one for a `sendId` and ignores the rest.
 *
 * NOTE: An event may name a `sendId` the phone does not know, when the answer
 * of `sessions.send` was lost. The phone keeps it until its retry (same
 * `clientId`) answers with that `sendId`.
 *
 * NOTE: The memory ends with the app run. A prompt still open on the phone
 * when `epoch` changes, or after 24 hours, gets no event: the phone says it
 * does not know whether it was sent, never that it was.
 */
export interface SendStateEvent {
  sendId: string;
  project: string;
  conversation: string;
  state: SendState;
}

export const CLOSING_REASONS = [
  "shutdown",
  "restart",
  "address_changed",
  "revoked",
  "kill_switch",
  "reauth",
  "replaced",
] as const;

/**
 * The desktop is about to close the socket. `reauth` (the 12 h session ended)
 * and `address_changed` mean mint a new ticket; `revoked` and `kill_switch`
 * mean do not retry.
 */
export interface ClosingEvent {
  reason: ClosingReason;
}

export type ClosingReason = (typeof CLOSING_REASONS)[number];

/**
 * The WebSocket close code the desktop uses for each closing reason.
 *
 * - 1001: the desktop is going away or moved. Reconnect with backoff.
 * - 4401: the session ended. Mint a new ticket and reconnect at once.
 * - 4403: revoked or turned off. Do not retry on your own. Without the
 *   `closing` event, one `POST /v1/ticket` tells them apart: `revoked` means
 *   pair again; no answer means the gateway is off.
 * - 4409: a newer socket of the same device took over. Stay quiet; the newer
 *   socket is the live one.
 *
 * NOTE: The code is what always arrives. A `closing` event can be lost when
 * the link drops, so a phone acts on the code and reads the reason when it
 * has one.
 */
export const MOBILE_CLOSE_CODES = {
  shutdown: 1001,
  restart: 1001,
  address_changed: 1001,
  reauth: 4401,
  revoked: 4403,
  kill_switch: 4403,
  replaced: 4409,
} as const satisfies Record<ClosingReason, number>;

export const permissionEventShape: Shape<PermissionEvent> = obj({
  card: permissionCardViewShape,
});

export const permissionDoneEventShape: Shape<PermissionDoneEvent> = obj({
  project: idShape,
  conversation: idShape,
  requestId: idShape,
});

export const needsEventShape: Shape<NeedsEvent> = obj({
  count: int(0, 1_000_000),
});

export const endpointChangedEventShape: Shape<EndpointChangedEvent> = obj({
  port: int(1, 65535),
});

export const assistantWrappedEventShape: Shape<AssistantWrappedEvent> = alt(
  obj({
    clientId: clientIdShape,
    conversation: idShape,
    previous: idShape,
    summary: str(MOBILE_LIMITS.turnTextChars, { min: 1 }),
  }),
  obj({ clientId: clientIdShape, error: errorBodyShape }),
);

export const sendStateEventShape: Shape<SendStateEvent> = obj({
  sendId: idShape,
  project: idShape,
  conversation: idShape,
  state: oneOf(SEND_STATES),
});

export const closingEventShape: Shape<ClosingEvent> = obj({
  reason: oneOf(CLOSING_REASONS),
});

export const isPermissionEvent = guard(permissionEventShape);
export const isPermissionDoneEvent = guard(permissionDoneEventShape);
export const isNeedsEvent = guard(needsEventShape);
export const isEndpointChangedEvent = guard(endpointChangedEventShape);
export const isClosingEvent = guard(closingEventShape);
export const isAssistantWrappedEvent = guard(assistantWrappedEventShape);
export const isSendStateEvent = guard(sendStateEventShape);

/** Each event's data, by the name in `EventFrame.event`. */
export interface MobileEventData {
  transcript: TranscriptEvent;
  permission: PermissionEvent;
  permission_done: PermissionDoneEvent;
  needs: NeedsEvent;
  endpoint_changed: EndpointChangedEvent;
  closing: ClosingEvent;
  assistant_wrapped: AssistantWrappedEvent;
  send_state: SendStateEvent;
}

export type MobileEventName = keyof MobileEventData;

export interface MobileEventSpec<T> {
  /** The capability a phone must have named for the desktop to send it. */
  capability: Capability;
  /** Whether the frame carries `sub` and `seq`. */
  subscribed: boolean;
  data: Shape<T>;
}

export const MOBILE_EVENTS: {
  [E in MobileEventName]: MobileEventSpec<MobileEventData[E]>;
} = {
  transcript: {
    capability: "sessions.read",
    subscribed: true,
    data: transcriptEventShape,
  },
  permission: {
    capability: "needs",
    subscribed: false,
    data: permissionEventShape,
  },
  permission_done: {
    capability: "needs",
    subscribed: false,
    data: permissionDoneEventShape,
  },
  needs: { capability: "needs", subscribed: false, data: needsEventShape },
  endpoint_changed: {
    capability: "core",
    subscribed: false,
    data: endpointChangedEventShape,
  },
  closing: { capability: "core", subscribed: false, data: closingEventShape },
  assistant_wrapped: {
    capability: "assistant.wrapup",
    subscribed: false,
    data: assistantWrappedEventShape,
  },
  send_state: {
    capability: "sessions.send_state",
    subscribed: false,
    data: sendStateEventShape,
  },
};
