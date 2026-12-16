// The socket ticket and the proofs a device signs.
//
// A proof is a compact JWS: `base64url(header).base64url(payload).base64url(signature)`,
// signed with ES256 (ECDSA P-256, SHA-256) in the JOSE form: the signature is
// the 64 bytes r then s, never DER. The signing input is the first two parts
// with the dot between, as ASCII.
//
// NOTE: The payloads hold no address, no host, no port: `htu` is a path. A
// relay that forwards `/v1/ticket` and the socket's bytes changes nothing the
// device signed, and the desktop still checks the device key itself.
import {
  b64url,
  clientIdShape,
  epochSecondsShape,
  isoShape,
  randomIdShape,
} from "./base";
import { deviceIdShape } from "./device";
import { guard, int, lit, obj, type Shape, str } from "./shape";

/** The WebSocket subprotocol. The client offers `lw.v1, ticket.<ticket>`; the server picks `lw.v1`. */
export const MOBILE_SUBPROTOCOL = "lw.v1";

/** The prefix of the offered subprotocol that carries the ticket, so it is in no URL or log line. */
export const TICKET_SUBPROTOCOL_PREFIX = "ticket.";

/** A ticket lives this long, in seconds, and opens one socket. */
export const TICKET_TTL_SECONDS = 60;

/** How far `iat` may be from the desktop's clock, in seconds. */
export const PROOF_SKEW_SECONDS = 60;

/**
 * The header of a ticket request proof. `kid` is the device id.
 */
export interface TicketProofHeader {
  alg: "ES256";
  typ: "lw-ticket+jwt";
  kid: string;
}

/**
 * What a ticket request proof says. Sent as
 * `Authorization: Lanework-Proof <compact JWS>` on `POST /v1/ticket`.
 *
 * The desktop accepts it when the signature verifies against the stored key,
 * `iat` is within {@link PROOF_SKEW_SECONDS}, `jti` was not seen in the last 5
 * minutes, `htm` and `htu` match the request, `jkt` is the stored key's
 * thumbprint (RFC 7638: SHA-256 of the canonical JWK, base64url) and the
 * device is not revoked. An invalid proof fails; nothing replaces it.
 *
 * The header is exactly {@link TicketProofHeader}: `typ` is `lw-ticket+jwt`
 * (a plain `JWT` is refused, so a proof cannot pass as a token) and `kid` is
 * required. The desktop verifies the signature over the two parts as they
 * arrived, so key order and spacing inside the JSON are free; any field not in
 * these types is refused. `POST /v1/ticket` has an empty body. Test vector:
 * `fixtures/mobile/vectors/auth-v1.json`, `ticketProof`.
 */
export interface TicketProofPayload {
  htm: "POST";
  /** The path only, never a host. */
  htu: "/v1/ticket";
  /** Epoch seconds. */
  iat: number;
  /** A random 128-bit id, once. */
  jti: string;
  /** The device id. */
  did: string;
  /** The device key's thumbprint. */
  jkt: string;
}

export interface TicketRequestProof {
  header: TicketProofHeader;
  payload: TicketProofPayload;
}

export const ticketRequestProofShape: Shape<TicketRequestProof> = obj({
  header: obj({
    alg: lit("ES256"),
    typ: lit("lw-ticket+jwt"),
    kid: deviceIdShape,
  }),
  payload: obj({
    htm: lit("POST"),
    htu: lit("/v1/ticket"),
    iat: epochSecondsShape,
    jti: randomIdShape,
    did: deviceIdShape,
    jkt: b64url(43),
  }),
});

export const isTicketRequestProof = guard(ticketRequestProofShape);

/**
 * `POST /v1/ticket`'s answer. The ticket is 32 random bytes, base64url, kept
 * in memory by the desktop, bound to the device, redeemed once at the upgrade.
 */
export interface TicketResult {
  ticket: string;
  /** Seconds it lives: {@link TICKET_TTL_SECONDS} at most. */
  ttl: number;
  expiresAt: string;
}

export const ticketResultShape: Shape<TicketResult> = obj({
  ticket: b64url(43),
  ttl: int(1, TICKET_TTL_SECONDS),
  expiresAt: isoShape,
});

export const isTicketResult = guard(ticketResultShape);

export interface CommandProofHeader {
  alg: "ES256";
  typ: "lw-command+jwt";
  kid: string;
}

/**
 * What a command's proof says: the `proof` member of a request frame.
 *
 * Same checks as a ticket proof, plus: `method` is the frame's method, `cid`
 * its `params.clientId`, and `ph` the SHA-256 of the frame's `params` as
 * canonical JSON (RFC 8785), base64url. A proof signs one command, so another
 * command cannot borrow it. `MOBILE_METHODS` says which methods need one.
 */
export interface CommandProofPayload {
  htm: "WS";
  htu: "/v1/socket";
  iat: number;
  jti: string;
  did: string;
  jkt: string;
  method: string;
  cid: string;
  ph: string;
}

export interface CommandProof {
  header: CommandProofHeader;
  payload: CommandProofPayload;
}

export const commandProofShape: Shape<CommandProof> = obj({
  header: obj({
    alg: lit("ES256"),
    typ: lit("lw-command+jwt"),
    kid: deviceIdShape,
  }),
  payload: obj({
    htm: lit("WS"),
    htu: lit("/v1/socket"),
    iat: epochSecondsShape,
    jti: randomIdShape,
    did: deviceIdShape,
    jkt: b64url(43),
    method: str(64, { min: 1 }),
    cid: clientIdShape,
    ph: b64url(43),
  }),
});

export const isCommandProof = guard(commandProofShape);
