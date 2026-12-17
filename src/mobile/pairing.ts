// Pairing: the QR link, the request that redeems it and what comes back.
//
// The flow, in the order it runs:
//
// 1. The Mac makes a code: 128 random bits, base32, valid 15 minutes, used
//    once. It keeps only a salted hash. At most one is open at a time.
// 2. It shows the link below as a QR. The secret and the pin sit in the URL
//    FRAGMENT, which no HTTP request line, proxy or log ever carries.
// 3. The phone scans, makes a P-256 key in the Secure Enclave, connects over
//    TLS and checks the server's SPKI hash against `pin`. A mismatch is a hard
//    stop, never "continue anyway".
// 4. `GET /v1/hello` gives a `nonce`; the phone sends `POST /v1/pair` with a
//    {@link PairRequest}, signed as {@link PAIR_PROOF_LAYOUT} says.
// 5. The Mac checks the code (hash, expiry, unused; the third wrong try kills
//    it) and the signature, then shows the {@link SAS_LAYOUT} digits and an
//    Allow button. The phone shows the same digits. The POST answers only
//    after the user clicks Allow: a {@link PairResult}, or an error if they
//    decline.
//
// NOTE: Nothing here but `PairingLink` names an address. A relay added later
// forwards the same requests and frames; it adds a field to the link under a
// new `version`, and every other type stays as it is.
import {
  b64url,
  clientIdShape,
  isoShape,
  MOBILE_LIMITS,
  nameShape,
  randomIdShape,
} from "./base";
import {
  type DeviceKey,
  type DeviceView,
  deviceKeyShape,
  deviceViewShape,
} from "./device";
import { type DesktopInfo, desktopInfoShape } from "./protocol";
import { guard, int, list, obj, opt, type Shape, str } from "./shape";

/** The scheme and path of a pairing link. */
export const PAIRING_URL_PREFIX = "lanework://pair?";

/**
 * The pairing secret: 128 bits as RFC 4648 base32 (alphabet `A-Z2-7`) without
 * padding, 26 characters, upper case on the wire and in every signed byte.
 * A phone that lets the user type it upper-cases it first; the desktop
 * refuses lower case rather than folding it.
 */
export const PAIRING_SECRET_PATTERN = /^[A-Z2-7]{26}$/;

/**
 * What the QR carries.
 *
 * The URL, exactly (values use only `A-Z a-z 0-9 . : - _`, so nothing is
 * percent-encoded; `n` is left out when there is none):
 *
 * ```text
 * lanework://pair?v=1&id=<codeId>&h=<host>&p=<port>&n=<name>#c=<secret>&k=<pin>&d=<desktopId>
 * ```
 *
 * - `v`: the link's version, 1.
 * - `id`: the code's id, 22 characters, public. Names the open code.
 * - `h`: the address to try, an IPv4 or IPv6 literal (no brackets) or a name.
 * - `p`: the port.
 * - `n`: a host name (MagicDNS), when known. The phone tries it first, then `h`.
 * - `c`: the secret, 26 characters of base32. Fragment only; keychain only.
 * - `k`: the SPKI pin, base64url of the SHA-256 of the certificate's
 *   SubjectPublicKeyInfo, 43 characters. Pinning the key, not the certificate,
 *   keeps a renewed certificate on the same key valid.
 * - `d`: the desktop's id, 22 characters.
 */
export interface PairingLink {
  version: number;
  host: string;
  port: number;
  name?: string;
  codeId: string;
  secret: string;
  pin: string;
  desktopId: string;
}

const hostShape = str(255, { min: 1, pattern: /^[A-Za-z0-9.:_-]+$/ });

export const pairingLinkShape: Shape<PairingLink> = obj({
  version: int(1, 1000),
  host: hostShape,
  port: int(1, 65535),
  name: opt(str(255, { min: 1, pattern: /^[A-Za-z0-9._-]+$/ })),
  codeId: randomIdShape,
  secret: str(26, { min: 26, pattern: PAIRING_SECRET_PATTERN }),
  pin: b64url(43),
  desktopId: randomIdShape,
});

export const isPairingLink = guard(pairingLinkShape);

/** The link as a URL, in the field order above. */
export function formatPairingUrl(link: PairingLink): string {
  const query = [
    `v=${link.version}`,
    `id=${link.codeId}`,
    `h=${link.host}`,
    `p=${link.port}`,
    ...(link.name ? [`n=${link.name}`] : []),
  ].join("&");
  const fragment = [`c=${link.secret}`, `k=${link.pin}`, `d=${link.desktopId}`];
  return `${PAIRING_URL_PREFIX}${query}#${fragment.join("&")}`;
}

/** A plain decimal number, or NaN: `Number()` alone reads `1e3` and `0x10`. */
function digits(text: string | undefined): number {
  return text !== undefined && /^\d{1,5}$/.test(text)
    ? Number(text)
    : Number.NaN;
}

function pairsOf(part: string): Map<string, string> | null {
  const out = new Map<string, string>();
  for (const pair of part.split("&")) {
    const at = pair.indexOf("=");
    if (at < 1) return null;
    const key = pair.slice(0, at);
    if (out.has(key)) return null;
    out.set(key, pair.slice(at + 1));
  }
  return out;
}

/**
 * A link out of its URL, or null when it is not one: another scheme, a
 * missing, repeated or unknown key, a value that fails its shape.
 */
export function parsePairingUrl(url: string): PairingLink | null {
  if (!url.startsWith(PAIRING_URL_PREFIX)) return null;
  const rest = url.slice(PAIRING_URL_PREFIX.length);
  const hash = rest.indexOf("#");
  if (hash < 0) return null;
  const query = pairsOf(rest.slice(0, hash));
  const fragment = pairsOf(rest.slice(hash + 1));
  if (!query || !fragment) return null;
  const only = (map: Map<string, string>, keys: string[]): boolean =>
    [...map.keys()].every((key) => keys.includes(key));
  if (!only(query, ["v", "id", "h", "p", "n"])) return null;
  if (!only(fragment, ["c", "k", "d"])) return null;
  const link = {
    version: digits(query.get("v")),
    host: query.get("h"),
    port: digits(query.get("p")),
    ...(query.has("n") ? { name: query.get("n") } : {}),
    codeId: query.get("id"),
    secret: fragment.get("c"),
    pin: fragment.get("k"),
    desktopId: fragment.get("d"),
  };
  return isPairingLink(link) ? link : null;
}

/**
 * What the phone signs at pairing: proof that it holds the key it presents.
 * Test vector: `fixtures/mobile/vectors/auth-v1.json`, `pairing`.
 *
 * The signed bytes are fixed-length, so nothing needs a separator:
 *
 * ```text
 * "lw-pair-v1"   10 bytes, ASCII
 * secret         26 bytes, the base32 characters as ASCII
 * nonce          32 bytes, the raw bytes of PublicHello.nonce
 * x              32 bytes, the key's x
 * y              32 bytes, the key's y
 * ```
 *
 * 132 bytes in all, no separator, no length prefix. `x` and `y` are the
 * decoded JWK coordinates, which is the X9.63 point without its leading 0x04
 * byte. The label keeps the signature from passing as any other proof.
 *
 * The signature is ES256 (ECDSA P-256 with SHA-256) in the JOSE form: the
 * 64 bytes r then s, base64url, 86 characters. It binds the code, the
 * desktop's fresh nonce and the key, so a relay in the middle cannot make a
 * device for a key it does not hold.
 */
export const PAIR_PROOF_LAYOUT = "lw-pair-v1" as const;

/**
 * The short authentication string: digits both screens show, so the user can
 * see that the phone and the Mac saw the same key and the same pin.
 *
 * ```text
 * digest = SHA-256( "lw-sas-v1" || secret || x || y || pin )
 *            9 bytes ASCII, 26 bytes ASCII, 32, 32, 32 raw bytes
 * number = the first 4 bytes of digest as an unsigned big-endian integer
 * digits = number mod 10^6, zero-padded to 6 digits
 * ```
 *
 * `pin` here is the 32 raw bytes, not its base64url text. Test vector:
 * `fixtures/mobile/vectors/auth-v1.json`, `sas`.
 *
 * Shown as `123 456`. {@link sasFromDigest} does the last two steps.
 */
export const SAS_LAYOUT = "lw-sas-v1" as const;

/** How many digits the SAS has. */
export const SAS_DIGITS = 6;

/** The digits of a SAS out of the SHA-256 digest ({@link SAS_LAYOUT}), without the space. */
export function sasFromDigest(digest: Uint8Array): string {
  if (digest.length < 4) throw new Error("a SHA-256 digest is 32 bytes");
  const [a = 0, b = 0, c = 0, d = 0] = digest;
  const number = ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
  return String(number % 10 ** SAS_DIGITS).padStart(SAS_DIGITS, "0");
}

/**
 * `POST /v1/pair`'s body. `clientId` lets a retry after a dropped answer
 * return the same {@link PairResult} instead of burning the code.
 */
export interface PairRequest {
  clientId: string;
  codeId: string;
  /** The secret from the fragment. Never logged, never stored by the desktop. */
  secret: string;
  /** Shown on the Mac as untrusted text. */
  deviceName: string;
  devicePublicKey: DeviceKey;
  /** `PublicHello.nonce`. */
  nonce: string;
  /** The signature over {@link PAIR_PROOF_LAYOUT}. */
  signature: string;
}

export const pairRequestShape: Shape<PairRequest> = obj({
  clientId: clientIdShape,
  codeId: randomIdShape,
  secret: str(26, { min: 26, pattern: PAIRING_SECRET_PATTERN }),
  deviceName: str(MOBILE_LIMITS.deviceNameChars, { min: 1 }),
  devicePublicKey: deviceKeyShape,
  nonce: b64url(43),
  signature: b64url(86),
});

export const isPairRequest = guard(pairRequestShape);

/** `POST /v1/pair`'s answer, once the user clicked Allow on the Mac. */
export interface PairResult {
  device: DeviceView;
  desktop: DesktopInfo;
  capabilities: string[];
  serverTime: string;
}

export const pairResultShape: Shape<PairResult> = obj({
  device: deviceViewShape,
  desktop: desktopInfoShape,
  capabilities: list(nameShape, 64),
  serverTime: isoShape,
});

export const isPairResult = guard(pairResultShape);
