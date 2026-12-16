// What the desktop says unasked: the names an `EventFrame` carries and what
// is in each one's `data`.
import { idShape } from "./base";
import {
  type PermissionCardView,
  permissionCardViewShape,
} from "./permissions";
import type { Capability } from "./protocol";
import { guard, int, obj, oneOf, type Shape } from "./shape";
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
  reason: (typeof CLOSING_REASONS)[number];
}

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

export const closingEventShape: Shape<ClosingEvent> = obj({
  reason: oneOf(CLOSING_REASONS),
});

export const isPermissionEvent = guard(permissionEventShape);
export const isPermissionDoneEvent = guard(permissionDoneEventShape);
export const isNeedsEvent = guard(needsEventShape);
export const isEndpointChangedEvent = guard(endpointChangedEventShape);
export const isClosingEvent = guard(closingEventShape);

/** Each event's data, by the name in `EventFrame.event`. */
export interface MobileEventData {
  transcript: TranscriptEvent;
  permission: PermissionEvent;
  permission_done: PermissionDoneEvent;
  needs: NeedsEvent;
  endpoint_changed: EndpointChangedEvent;
  closing: ClosingEvent;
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
};
