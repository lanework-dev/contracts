// A paired phone as the protocol names it: its scopes, its key, its record.
import {
  b64url,
  idShape,
  isoShape,
  MOBILE_LIMITS,
  randomIdShape,
} from "./base";
import {
  guard,
  list,
  lit,
  nullable,
  obj,
  oneOf,
  type Shape,
  str,
} from "./shape";

/**
 * What a device may do, checked on every call. Pairing grants a set; a phone
 * can narrow it later and never widen it.
 *
 * - `sessions:read`: list, snapshot, subscribe, the needs counter.
 * - `sessions:write`: send, stop.
 * - `permissions:answer`: allow once, deny, question answers.
 * - `assistant:chat`: open the Assistant's conversation (it is also a session by
 *   id), start it when it has none (`assistant.start`), and clear or wrap it
 *   up (`assistant.clear`, `assistant.wrapup`).
 * - `board:read`: the board view and a card's detail.
 */
export const SCOPES = [
  "sessions:read",
  "sessions:write",
  "permissions:answer",
  "assistant:chat",
  "board:read",
] as const;

export type Scope = (typeof SCOPES)[number];

export const scopeShape: Shape<Scope> = oneOf(SCOPES);

/** A device's public key, as a JWK: P-256 only, no private part ever. */
export interface DeviceKey {
  kty: "EC";
  crv: "P-256";
  /** The point's x and y, 32 bytes each, base64url. */
  x: string;
  y: string;
}

export const deviceKeyShape: Shape<DeviceKey> = obj({
  kty: lit("EC"),
  crv: lit("P-256"),
  x: b64url(43),
  y: b64url(43),
});

export const isDeviceKey = guard(deviceKeyShape);

/** The device id: a random 128-bit value the desktop made at pairing. */
export const deviceIdShape = randomIdShape;

/**
 * One paired phone, as it sees itself (`HelloResult.device`, `PairResult.device`).
 *
 * `projects` are the project ids the device may see: chosen at pairing, empty
 * until the user ticks some. A call naming any other project answers `gone`.
 */
export interface DeviceView {
  id: string;
  /** Shown as untrusted text, at most 60 characters. */
  name: string;
  scopes: Scope[];
  projects: string[];
  createdAt: string;
  lastSeenAt: string | null;
}

export const deviceViewShape: Shape<DeviceView> = obj({
  id: deviceIdShape,
  name: str(MOBILE_LIMITS.deviceNameChars, { min: 1 }),
  scopes: list(scopeShape, SCOPES.length),
  projects: list(idShape, 200),
  createdAt: isoShape,
  lastSeenAt: nullable(isoShape),
});

export const isDeviceView = guard(deviceViewShape);
