// Limits and the small string shapes every mobile type shares.
import { int, type Shape, str } from "./shape";

/** Caps both sides hold. The desktop also sends the live ones in `HelloResult.limits`. */
export const MOBILE_LIMITS = {
  /** Largest frame a phone may send, in bytes (UTF-8). */
  requestBytes: 64 * 1024,
  /** Largest frame the desktop sends, in bytes. Snapshots are paged below it. */
  frameBytes: 1024 * 1024,
  /** Subscriptions one socket holds. */
  subscriptions: 8,
  /** Turns in a snapshot: the tail of the thread. */
  snapshotTurns: 200,
  /** Characters of one turn's text on the wire. */
  turnTextChars: 32 * 1024,
  /** Cards in one board page. */
  boardCards: 50,
  /** Devices paired at once. */
  devices: 5,
  /** The most answers one reply carries (the desktop's `ANSWERS_MAX`). */
  answers: 8,
  /** The longest one answer may be, in characters (`ANSWER_MAX`). */
  answerChars: 2000,
  /** The headline of a permission card (`WAITING_ASK_MAX`). */
  summaryChars: 300,
  /** The redacted preview of a permission card, before `truncated`. */
  previewChars: 2000,
  /** A device name, shown as untrusted text. */
  deviceNameChars: 60,
} as const;

/** The default port. The desktop falls back through a range and announces a change. */
export const DEFAULT_MOBILE_PORT = 47610;

/** Ids the desktop owns (a project, a conversation, a card). Opaque. */
export const idShape: Shape<string> = str(200, { min: 1 });

const UUID =
  /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;

/** A UUID in either case: iOS prints it upper, most servers lower. */
export const uuidShape: Shape<string> = str(36, { min: 36, pattern: UUID });

/**
 * An idempotency key (`clientId`): a UUID the phone makes once per command.
 * The desktop remembers the answer for 10 minutes per device and replays it
 * on a retry, so a dropped ack never sends a prompt twice.
 */
export const clientIdShape = uuidShape;

/** An ISO-8601 instant in UTC: `2026-12-16T09:30:00.000Z` (fraction optional). */
export const isoShape: Shape<string> = str(32, {
  min: 20,
  pattern: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/,
});

/** Base64url without padding, exactly `length` characters (16 bytes is 22, 32 is 43, 64 is 86). */
export function b64url(length: number): Shape<string> {
  return str(length, {
    min: length,
    pattern: new RegExp(`^[A-Za-z0-9_-]{${length}}$`),
  });
}

/** A random 128-bit id: a desktop, a device, a pairing code id. */
export const randomIdShape: Shape<string> = b64url(22);

/** A capability or event name as it travels: lower case, dots and underscores. */
export const nameShape: Shape<string> = str(64, {
  min: 1,
  pattern: /^[a-z][a-z0-9._-]*$/,
});

/** A count of things, never negative. */
export const countShape: Shape<number> = int(0, 1_000_000);

/** An epoch second, as a JWT `iat`. */
export const epochSecondsShape: Shape<number> = int(0, 99_999_999_999);

/** The id of one desktop app run: a phone that sees a new one drops its cursors. */
export const epochIdShape: Shape<string> = str(32, {
  min: 8,
  pattern: /^[A-Za-z0-9_-]+$/,
});
