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

export const closingEventShape: Shape<ClosingEvent> = obj({
  reason: oneOf(CLOSING_REASONS),
});

export const isPermissionEvent = guard(permissionEventShape);
export const isPermissionDoneEvent = guard(permissionDoneEventShape);
export const isNeedsEvent = guard(needsEventShape);
export const isEndpointChangedEvent = guard(endpointChangedEventShape);
export const isClosingEvent = guard(closingEventShape);
export const isAssistantWrappedEvent = guard(assistantWrappedEventShape);

/** Each event's data, by the name in `EventFrame.event`. */
export interface MobileEventData {
  transcript: TranscriptEvent;
  permission: PermissionEvent;
  permission_done: PermissionDoneEvent;
  needs: NeedsEvent;
  endpoint_changed: EndpointChangedEvent;
  closing: ClosingEvent;
  assistant_wrapped: AssistantWrappedEvent;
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
};
