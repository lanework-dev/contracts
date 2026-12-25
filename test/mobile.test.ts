import { describe, expect, test } from "bun:test";
import {
  createECDH,
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
  verify,
} from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import {
  CAPABILITIES,
  CLOSING_REASONS,
  ERROR_CODES,
  formatPairingUrl,
  hasCapability,
  isCommandProof,
  isTicketRequestProof,
  MOBILE_CLOSE_CODES,
  MOBILE_EVENTS,
  MOBILE_METHODS,
  MOBILE_SCHEMAS,
  MOBILE_SHAPES,
  mobileProblems,
  PAIR_PROOF_LAYOUT,
  type PairingLink,
  paramsProblems,
  parsePairingUrl,
  SAS_LAYOUT,
  SCOPES,
  SEND_STATES,
  sasFromDigest,
} from "../src";

const DIR = new URL("../fixtures/mobile/", import.meta.url);
const INVALID = new URL("invalid/", DIR);

type Fixture = { file: string; type: string; value: unknown };

function load(dir: URL): Fixture[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => ({
      file,
      // `<Type>.json` or `<Type>.<variant or why>.json`
      type: file.split(".")[0] ?? "",
      value: JSON.parse(readFileSync(new URL(file, dir), "utf8")),
    }));
}

const valid = load(DIR);
const invalid = load(INVALID);

describe("golden fixtures", () => {
  test("every valid fixture passes its checker", () => {
    for (const { file, type, value } of valid) {
      expect({ file, problems: mobileProblems(type, value) }).toEqual({
        file,
        problems: [],
      });
    }
  });

  test("every invalid fixture fails its checker", () => {
    for (const { file, type, value } of invalid) {
      const found = mobileProblems(type, value);
      expect({ file, known: found !== null }).toEqual({ file, known: true });
      expect({ file, failed: (found ?? []).length > 0 }).toEqual({
        file,
        failed: true,
      });
    }
  });

  test("every type has a valid fixture", () => {
    const covered = new Set(valid.map((f) => f.type));
    const missing = Object.keys(MOBILE_SHAPES).filter(
      (name) => !covered.has(name),
    );
    expect(missing).toEqual([]);
  });

  test("a fixture never names a type that does not exist", () => {
    for (const { file, type } of [...valid, ...invalid])
      expect({ file, known: type in MOBILE_SHAPES }).toEqual({
        file,
        known: true,
      });
  });

  test("a method's fixtures pass its own table row", () => {
    for (const { file, value } of valid) {
      const stem = file.split(".")[0] ?? "";
      for (const method of Object.keys(MOBILE_METHODS)) {
        const name = method
          .split(/[._]/)
          .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
          .join("");
        if (stem === `${name}Params`)
          expect(paramsProblems(method, value)).toEqual([]);
      }
    }
  });
});

describe("the permission answer is narrow", () => {
  const answer = (extra: Record<string, unknown>) => ({
    clientId: "6F1C2B7E-3D4A-4E5B-9C8D-1A2B3C4D5E6F",
    project: "p",
    conversation: "c",
    requestId: "r",
    decision: "allow_once",
    ...extra,
  });

  test("allow once and deny pass", () => {
    for (const decision of ["allow_once", "deny"])
      expect(
        mobileProblems("PermissionAnswerRequest", answer({ decision })),
      ).toEqual([]);
  });

  test("no mode, rule, input, path, folder or scope", () => {
    for (const key of ["mode", "rule", "input", "path", "folder", "scope"])
      expect(
        mobileProblems("PermissionAnswerRequest", answer({ [key]: "x" }))
          ?.length,
      ).toBeGreaterThan(0);
  });

  test("no always allow, no allow for the session", () => {
    for (const decision of ["always", "allow_always", "allow_session", "allow"])
      expect(
        mobileProblems("PermissionAnswerRequest", answer({ decision }))?.length,
      ).toBeGreaterThan(0);
  });

  test("answers are capped at 8 and 2000 characters, counted in code points", () => {
    const answers = (n: number, len: number) =>
      Object.fromEntries(
        Array.from({ length: n }, (_, i) => [`q${i}`, "a".repeat(len)]),
      );
    const check = (a: unknown) =>
      mobileProblems("PermissionAnswerRequest", answer({ answers: a }));
    expect(check(answers(8, 2000))).toEqual([]);
    expect(check(answers(9, 1))?.length).toBeGreaterThan(0);
    expect(check(answers(1, 2001))?.length).toBeGreaterThan(0);
    // 2000 emoji are 4000 UTF-16 units and still 2000 characters.
    expect(check({ q: "😀".repeat(2000) })).toEqual([]);
    expect(check({ q: "😀".repeat(2001) })?.length).toBeGreaterThan(0);
  });
});

describe("methods", () => {
  test("every method's params carry clientId and it names a capability", () => {
    for (const [name, spec] of Object.entries(MOBILE_METHODS)) {
      const node = spec.params.node;
      expect({ name, kind: node.kind }).toEqual({ name, kind: "object" });
      if (node.kind === "object") {
        expect({ name, has: "clientId" in node.fields }).toEqual({
          name,
          has: true,
        });
        expect({ name, optional: node.optional.includes("clientId") }).toEqual({
          name,
          optional: false,
        });
      }
      expect(CAPABILITIES as readonly string[]).toContain(spec.capability);
      expect(typeof spec.proof).toBe("boolean");
      if (spec.scope !== null)
        expect(SCOPES as readonly string[]).toContain(spec.scope);
    }
  });

  test("the v1 method list is the approved one, plus projects.list", () => {
    expect(Object.keys(MOBILE_METHODS).sort()).toEqual(
      [
        "assistant.clear",
        "assistant.open",
        "assistant.start",
        "assistant.wrapup",
        "board.card",
        "board.view",
        "device.revoke",
        "hello",
        "needs.list",
        "permission.answer",
        "ping",
        "projects.list",
        "sessions.earlier",
        "sessions.list",
        "sessions.send",
        "sessions.stop",
        "sessions.subscribe",
        "sessions.unsubscribe",
      ].sort(),
    );
  });

  test("every method writing or answering needs its own scope and a proof", () => {
    expect(MOBILE_METHODS["sessions.send"].scope).toBe("sessions:write");
    expect(MOBILE_METHODS["sessions.stop"].scope).toBe("sessions:write");
    expect(MOBILE_METHODS["permission.answer"].scope).toBe(
      "permissions:answer",
    );
    for (const name of [
      "sessions.send",
      "sessions.stop",
      "permission.answer",
    ] as const)
      expect(MOBILE_METHODS[name].proof).toBe(true);
  });

  test("device.revoke needs no scope, its own capability and a proof", () => {
    const spec = MOBILE_METHODS["device.revoke"];
    expect(spec.scope).toBeNull();
    expect(spec.capability).toBe("device.revoke");
    expect(spec.proof).toBe(true);
    // Only the caller's own device: the params cannot name another one.
    expect(
      paramsProblems("device.revoke", {
        clientId: "6F1C2B7E-3D4A-4E5B-9C8D-1A2B3C4D5E6F",
        device: "5OHdmgvtzyaJRTPEPnOcbg",
      })?.length,
    ).toBeGreaterThan(0);
    expect(hasCapability(["core", "board.read"], "device.revoke")).toBe(false);
  });

  test("assistant.start: scope assistant:chat, its own capability, a proof", () => {
    const spec = MOBILE_METHODS["assistant.start"];
    expect(spec.scope).toBe("assistant:chat");
    expect(spec.capability).toBe("assistant.start");
    expect(spec.proof).toBe(true);
    const clientId = "9B2E4C1A-7F3D-4A6B-8E5C-2D1F0A9B8C7D";
    expect(
      paramsProblems("assistant.start", { clientId, project: "p" }),
    ).toEqual([]);
    // No clientId, no idempotency: refused.
    expect(
      paramsProblems("assistant.start", { project: "p" })?.length,
    ).toBeGreaterThan(0);
    // It sends no message: a text field is refused.
    expect(
      paramsProblems("assistant.start", { clientId, project: "p", text: "hi" })
        ?.length,
    ).toBeGreaterThan(0);
    const result = (value: unknown) =>
      mobileProblems("AssistantStartResult", value);
    expect(result({ conversation: "c", created: true })).toEqual([]);
    expect(result({ conversation: "c", created: false })).toEqual([]);
    expect(
      result({ conversation: "c", created: "true" })?.length,
    ).toBeGreaterThan(0);
    expect(result({ conversation: "c" })?.length).toBeGreaterThan(0);
    expect(
      result({ conversation: "c", created: true, extra: 1 })?.length,
    ).toBeGreaterThan(0);
    // An older desktop advertising only `assistant` is told apart.
    expect(hasCapability(["core", "assistant"], "assistant.start")).toBe(false);
    // assistant.open stays a read.
    expect(MOBILE_METHODS["assistant.open"].proof).toBe(false);
  });

  test("assistant.clear and assistant.wrapup: scope assistant:chat, own capability, a proof", () => {
    for (const method of ["assistant.clear", "assistant.wrapup"] as const) {
      const spec = MOBILE_METHODS[method];
      expect(spec.scope).toBe("assistant:chat");
      expect(spec.capability).toBe(method);
      expect(spec.proof).toBe(true);
      const clientId = "9B2E4C1A-7F3D-4A6B-8E5C-2D1F0A9B8C7D";
      expect(paramsProblems(method, { clientId, project: "p" })).toEqual([]);
      expect(paramsProblems(method, { project: "p" })?.length).toBeGreaterThan(
        0,
      );
      expect(
        paramsProblems(method, { clientId, project: "p", text: "hi" })?.length,
      ).toBeGreaterThan(0);
      // An older desktop is told apart by the capability.
      expect(
        hasCapability(["core", "assistant", "assistant.start"], method),
      ).toBe(false);
    }
    const cleared = (value: unknown) =>
      mobileProblems("AssistantClearResult", value);
    expect(cleared({ conversation: "n", previous: "o" })).toEqual([]);
    expect(cleared({ conversation: "n" })?.length).toBeGreaterThan(0);
    const wrapped = (value: unknown) =>
      mobileProblems("AssistantWrapupResult", value);
    expect(wrapped({ state: "running" })).toEqual([]);
    expect(
      wrapped({
        state: "done",
        conversation: "n",
        previous: "o",
        summary: "s",
      }),
    ).toEqual([]);
    // Running carries nothing else; done never comes without its summary.
    expect(
      wrapped({ state: "running", conversation: "n" })?.length,
    ).toBeGreaterThan(0);
    expect(
      wrapped({ state: "done", conversation: "n", previous: "o" })?.length,
    ).toBeGreaterThan(0);
    expect(
      wrapped({ state: "done", conversation: "n", previous: "o", summary: "" })
        ?.length,
    ).toBeGreaterThan(0);
    expect(wrapped({ state: "failed" })?.length).toBeGreaterThan(0);
  });

  test("assistant_wrapped: a done form and an error form, never both", () => {
    const spec = MOBILE_EVENTS.assistant_wrapped;
    expect(spec.capability).toBe("assistant.wrapup");
    expect(spec.subscribed).toBe(false);
    const clientId = "9B2E4C1A-7F3D-4A6B-8E5C-2D1F0A9B8C7D";
    const event = (value: unknown) =>
      mobileProblems("AssistantWrappedEvent", value);
    const error = { code: "busy", message: "Busy.", retryable: true };
    expect(
      event({ clientId, conversation: "n", previous: "o", summary: "s" }),
    ).toEqual([]);
    expect(event({ clientId, error })).toEqual([]);
    expect(
      event({ clientId, conversation: "n", previous: "o", summary: "s", error })
        ?.length,
    ).toBeGreaterThan(0);
    expect(event({ error })?.length).toBeGreaterThan(0);
  });

  test("sessions.send: sendId is optional, so the older answer still fits", () => {
    const engine = { state: "running", queued: 0, paused: false };
    const result = (value: unknown) =>
      mobileProblems("SessionsSendResult", value);
    expect(result({ engine, held: false })).toEqual([]);
    expect(result({ engine, held: true })).toEqual([]);
    expect(result({ engine, held: true, sendId: "s1" })).toEqual([]);
    expect(result({ engine, held: true, sendId: "" })?.length).toBeGreaterThan(
      0,
    );
    // The method keeps its capability: an older desktop still takes a send.
    expect(MOBILE_METHODS["sessions.send"].capability).toBe("sessions.send");
  });

  test("send_state: four states, its own capability, never the text", () => {
    const spec = MOBILE_EVENTS.send_state;
    expect(spec.capability).toBe("sessions.send_state");
    expect(spec.subscribed).toBe(false);
    expect([...SEND_STATES]).toEqual(["sent", "denied", "expired", "failed"]);
    const base = { sendId: "s1", project: "p", conversation: "c" };
    const event = (value: unknown) => mobileProblems("SendStateEvent", value);
    for (const state of SEND_STATES)
      expect(event({ ...base, state })).toEqual([]);
    expect(event({ ...base, state: "held" })?.length).toBeGreaterThan(0);
    expect(
      event({ ...base, state: "denied", text: "Go on." })?.length,
    ).toBeGreaterThan(0);
    expect(
      event({ project: "p", conversation: "c", state: "sent" })?.length,
    ).toBeGreaterThan(0);
    // An older peer is told apart by the capability.
    expect(
      hasCapability(["core", "sessions.send"], "sessions.send_state"),
    ).toBe(false);
  });

  test("busy is an error code a body may carry", () => {
    expect(ERROR_CODES as readonly string[]).toContain("busy");
    expect(
      mobileProblems("ErrorBody", {
        code: "busy",
        message: "The Assistant is answering.",
        retryable: true,
      }),
    ).toEqual([]);
  });

  test("only those seven methods need a proof", () => {
    const signed = Object.entries(MOBILE_METHODS)
      .filter(([, spec]) => spec.proof)
      .map(([name]) => name)
      .sort();
    expect(signed).toEqual(
      [
        "assistant.clear",
        "assistant.start",
        "assistant.wrapup",
        "device.revoke",
        "permission.answer",
        "sessions.send",
        "sessions.stop",
      ].sort(),
    );
  });

  test("an unknown method is not a type error", () => {
    expect(paramsProblems("sessions.teleport", {})).toBeNull();
    expect(
      mobileProblems("MobileEnvelope", {
        type: "request",
        id: "1",
        method: "sessions.teleport",
        params: {},
      }),
    ).toEqual([]);
  });

  test("events: every one names a capability", () => {
    for (const spec of Object.values(MOBILE_EVENTS))
      expect(CAPABILITIES as readonly string[]).toContain(spec.capability);
  });

  test("an unknown event name passes the envelope", () => {
    expect(
      mobileProblems("MobileEnvelope", {
        type: "event",
        event: "from.the.future",
        data: { anything: 1 },
      }),
    ).toEqual([]);
  });

  test("hasCapability reads a list with names it does not know", () => {
    expect(hasCapability(["core", "from.the.future"], "core")).toBe(true);
    expect(hasCapability(["core"], "board.read")).toBe(false);
  });
});

describe("schemas", () => {
  test("every shape has a JSON Schema", () => {
    expect(Object.keys(MOBILE_SCHEMAS).sort()).toEqual(
      Object.keys(MOBILE_SHAPES).sort(),
    );
    for (const [name, schema] of Object.entries(MOBILE_SCHEMAS)) {
      expect(schema.title).toBe(name);
      expect(schema.$schema).toBe(
        "https://json-schema.org/draft/2020-12/schema",
      );
    }
  });

  test("an independent JSON Schema reading agrees with the checker on every fixture", () => {
    for (const { file, type, value } of [...valid, ...invalid]) {
      const schema = MOBILE_SCHEMAS[type];
      const byChecker = (mobileProblems(type, value) ?? ["?"]).length === 0;
      expect({ file, agrees: accepts(schema, value) }).toEqual({
        file,
        agrees: byChecker,
      });
    }
  });
});

// A reader of the JSON Schema keywords the builder writes, and no more. It
// shares no code with the checker, so a disagreement between the two shows.
function accepts(schema: unknown, value: unknown): boolean {
  if (typeof schema !== "object" || schema === null) return false;
  const s = schema as Record<string, unknown>;
  if ("const" in s && value !== s.const) return false;
  if (Array.isArray(s.enum) && !s.enum.includes(value)) return false;
  if (Array.isArray(s.anyOf)) return s.anyOf.some((sub) => accepts(sub, value));
  if (Array.isArray(s.oneOf))
    return s.oneOf.filter((sub) => accepts(sub, value)).length === 1;
  const type = s.type;
  if (type === "string") {
    if (typeof value !== "string") return false;
    const length = [...value].length;
    if (typeof s.maxLength === "number" && length > s.maxLength) return false;
    if (typeof s.minLength === "number" && length < s.minLength) return false;
    if (typeof s.pattern === "string" && !new RegExp(s.pattern).test(value))
      return false;
  } else if (type === "integer") {
    if (typeof value !== "number" || !Number.isInteger(value)) return false;
    if (typeof s.minimum === "number" && value < s.minimum) return false;
    if (typeof s.maximum === "number" && value > s.maximum) return false;
  } else if (type === "boolean") {
    if (typeof value !== "boolean") return false;
  } else if (type === "null") {
    if (value !== null) return false;
  } else if (type === "array") {
    if (!Array.isArray(value)) return false;
    if (typeof s.maxItems === "number" && value.length > s.maxItems)
      return false;
    if (typeof s.minItems === "number" && value.length < s.minItems)
      return false;
    if (!value.every((item) => accepts(s.items, item))) return false;
  } else if (type === "object") {
    if (typeof value !== "object" || value === null || Array.isArray(value))
      return false;
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (typeof s.maxProperties === "number" && keys.length > s.maxProperties)
      return false;
    const names = s.propertyNames as Record<string, number> | undefined;
    if (names) {
      for (const key of keys) {
        const n = [...key].length;
        if (n > (names.maxLength ?? Infinity) || n < (names.minLength ?? 0))
          return false;
      }
    }
    const props = (s.properties ?? {}) as Record<string, unknown>;
    for (const key of (s.required ?? []) as string[])
      if (!(key in obj)) return false;
    for (const key of keys) {
      if (key in props) {
        if (!accepts(props[key], obj[key])) return false;
      } else if (s.additionalProperties === false) {
        return false;
      } else if (
        typeof s.additionalProperties === "object" &&
        !accepts(s.additionalProperties, obj[key])
      ) {
        return false;
      }
    }
  }
  return true;
}

describe("pairing link", () => {
  const link = valid.find((f) => f.file === "PairingLink.json")
    ?.value as PairingLink;
  const url = readFileSync(new URL("PairingLink.url.txt", DIR), "utf8").trim();

  test("formats to the documented URL, byte for byte", () => {
    expect(formatPairingUrl(link)).toBe(url);
  });

  test("parses back to the same fields", () => {
    expect(parsePairingUrl(url)).toEqual(link);
  });

  test("the secret and the pin are in the fragment, never the query", () => {
    const [query = "", fragment = ""] = url.split("#");
    expect(query).not.toContain(link.secret);
    expect(query).not.toContain(link.pin);
    expect(fragment).toContain(`c=${link.secret}`);
    expect(fragment).toContain(`k=${link.pin}`);
  });

  test("refuses what is not a link", () => {
    const [query = "", fragment = ""] = url.split("#");
    for (const bad of [
      url.replace("lanework://", "https://"),
      `${query}`,
      `${query}#${fragment}&c=${link.secret}`,
      `${query}#${fragment}&x=1`,
      `${query}&q=1#${fragment}`,
      `${query}#${fragment.replace(/^c=[^&]*&/, "")}`,
      url.replace("p=47610", "p=0"),
      url.replace("p=47610", "p=1e3"),
    ])
      expect(parsePairingUrl(bad)).toBeNull();
  });
});

describe("short authentication string", () => {
  test("six digits from the first four bytes, zero padded", () => {
    const digest = (...head: number[]) =>
      Uint8Array.from([...head, ...new Array(28).fill(7)]);
    expect(sasFromDigest(digest(0, 0, 0, 42))).toBe("000042");
    expect(sasFromDigest(digest(0, 15, 66, 64))).toBe("000000");
    expect(sasFromDigest(digest(255, 255, 255, 255))).toBe("967295");
    expect(sasFromDigest(digest(0x80, 0, 0, 0))).toBe("483648");
  });
});

describe("auth test vectors", () => {
  const vectors = JSON.parse(
    readFileSync(new URL("vectors/auth-v1.json", DIR), "utf8"),
  );
  const ascii = (text: string) => new TextEncoder().encode(text);
  const raw = (text: string) => new Uint8Array(Buffer.from(text, "base64url"));
  const join = (...parts: Uint8Array[]) =>
    Uint8Array.from(parts.flatMap((part) => [...part]));
  const sha = async (bytes: Uint8Array) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const key = vectors.devicePublicKey;
  const x = raw(key.x);
  const y = raw(key.y);
  const verify = async (signature: string, bytes: Uint8Array) =>
    crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      await crypto.subtle.importKey(
        "jwk",
        key,
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["verify"],
      ),
      raw(signature),
      bytes,
    );

  test("the pairing proof signs label, secret, nonce, x and y", async () => {
    const { pairing } = vectors;
    const bytes = join(
      ascii(PAIR_PROOF_LAYOUT),
      ascii(pairing.secret),
      raw(pairing.nonce),
      x,
      y,
    );
    expect(bytes.length).toBe(132);
    expect(Buffer.from(bytes).toString("hex")).toBe(pairing.signingInputHex);
    expect(await verify(pairing.signature, bytes)).toBe(true);
  });

  test("the SAS comes from label, secret, x, y and the raw pin", async () => {
    const { pairing, sas } = vectors;
    const digest = await sha(
      join(ascii(SAS_LAYOUT), ascii(pairing.secret), x, y, raw(pairing.pin)),
    );
    expect(Buffer.from(digest).toString("hex")).toBe(sas.digestHex);
    expect(sasFromDigest(digest)).toBe(sas.digits);
  });

  test("the ticket proof is a compact ES256 JWS the checker accepts", async () => {
    const { ticketProof: proof } = vectors;
    const thumbprint = Buffer.from(
      await sha(ascii(proof.thumbprintInput)),
    ).toString("base64url");
    expect(thumbprint).toBe(proof.jkt);
    expect(
      isTicketRequestProof({ header: proof.header, payload: proof.payload }),
    ).toBe(true);
    const [head = "", body = "", signature = ""] = proof.compact.split(".");
    expect(`${head}.${body}`).toBe(proof.signingInput);
    expect(JSON.parse(Buffer.from(head, "base64url").toString())).toEqual(
      proof.header,
    );
    expect(JSON.parse(Buffer.from(body, "base64url").toString())).toEqual(
      proof.payload,
    );
    expect(raw(signature).length).toBe(64);
    expect(await verify(signature, ascii(proof.signingInput))).toBe(true);
    expect(
      isTicketRequestProof({
        header: { alg: "ES256", typ: "JWT" },
        payload: proof.payload,
      }),
    ).toBe(false);
  });
});

describe("close codes", () => {
  test("every closing reason has its code", () => {
    expect(Object.keys(MOBILE_CLOSE_CODES).sort()).toEqual(
      [...CLOSING_REASONS].sort(),
    );
    expect(MOBILE_CLOSE_CODES).toEqual({
      shutdown: 1001,
      restart: 1001,
      address_changed: 1001,
      reauth: 4401,
      revoked: 4403,
      kill_switch: 4403,
      replaced: 4409,
    });
  });

  test("only codes a server may send", () => {
    for (const code of Object.values(MOBILE_CLOSE_CODES))
      expect(code === 1001 || (code >= 4000 && code <= 4999)).toBe(true);
  });
});

describe("command proof vectors", () => {
  const file = JSON.parse(
    readFileSync(new URL("vectors/command-proof-v1.json", DIR), "utf8"),
  );
  const { key } = file;
  const b64 = (bytes: Uint8Array | string) =>
    Buffer.from(bytes).toString("base64url");
  const sha = (text: string) =>
    b64(createHash("sha256").update(text, "utf8").digest());
  // RFC 8785 for the values params hold: keys sorted by UTF-16 code units,
  // strings and numbers as JSON.stringify writes them, no spaces.
  const canonical = (value: unknown): string => {
    if (value === null || typeof value !== "object")
      return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((name) => `${JSON.stringify(name)}:${canonical(record[name])}`)
      .join(",")}}`;
  };
  const publicKey = createPublicKey({
    key: { kty: "EC", crv: "P-256", x: key.x, y: key.y },
    format: "jwk",
  });
  const p1363 = { key: publicKey, dsaEncoding: "ieee-p1363" as const };

  test("the public key and its thumbprint come from the private scalar", () => {
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(Buffer.from(key.d, "base64url"));
    const point = ecdh.getPublicKey();
    expect(b64(point.subarray(1, 33))).toBe(key.x);
    expect(b64(point.subarray(33))).toBe(key.y);
    expect(file.thumbprintInput).toBe(
      `{"crv":"P-256","kty":"EC","x":"${key.x}","y":"${key.y}"}`,
    );
    expect(sha(file.thumbprintInput)).toBe(file.jkt);
    expect(
      b64(createHash("sha256").update(key.dSeed.split('"')[1]).digest()),
    ).toBe(key.d);
  });

  test("two vectors, the second with escapes in params", () => {
    expect(file.vectors.length).toBe(2);
    const text = file.vectors[1].params.text as string;
    // Quote, backslash, slash, controls, DEL, U+2028: JSON.stringify and
    // RFC 8785 escape only the first two and the controls below U+0020.
    for (const part of [
      '"',
      "\\",
      "/",
      "\n",
      "\t",
      "\u0001",
      "\u007f",
      "\u2028",
    ])
      expect(text).toContain(part);
    expect([...text].some((char) => (char.codePointAt(0) ?? 0) > 0x7f)).toBe(
      true,
    );
  });

  for (const vector of file.vectors)
    test(`${vector.name}: every value is recomputed from the key and params`, () => {
      expect(paramsProblems(vector.method, vector.params)).toEqual([]);
      expect(canonical(vector.params)).toBe(vector.canonical);
      expect(sha(vector.canonical)).toBe(vector.ph);
      const proof = { header: vector.header, payload: vector.payload };
      expect(isCommandProof(proof)).toBe(true);
      expect(vector.header.kid).toBe(file.deviceId);
      expect(vector.payload).toMatchObject({
        did: file.deviceId,
        jkt: file.jkt,
        method: vector.method,
        cid: vector.params.clientId,
        ph: vector.ph,
      });
      expect(JSON.stringify(vector.header)).toBe(vector.headerJson);
      expect(JSON.stringify(vector.payload)).toBe(vector.payloadJson);
      expect(vector.signingInput).toBe(
        `${b64(vector.headerJson)}.${b64(vector.payloadJson)}`,
      );
      expect(vector.compact).toBe(`${vector.signingInput}.${vector.signature}`);
      const signature = Buffer.from(vector.signature, "base64url");
      expect(signature.length).toBe(64);
      const input = Buffer.from(vector.signingInput, "ascii");
      expect(verify("sha256", input, p1363, signature)).toBe(true);
      // The private scalar signs bytes the public key accepts: a fresh
      // signature differs (ECDSA is randomized) but verifies the same way.
      const privateKey = createPrivateKey({
        key: { kty: "EC", crv: "P-256", x: key.x, y: key.y, d: key.d },
        format: "jwk",
      });
      const fresh = sign("sha256", input, {
        key: privateKey,
        dsaEncoding: "ieee-p1363",
      });
      expect(verify("sha256", input, p1363, fresh)).toBe(true);
      // One changed character in params no longer matches `ph`.
      expect(sha(canonical({ ...vector.params, text: "x" }))).not.toBe(
        vector.ph,
      );
    });
});
