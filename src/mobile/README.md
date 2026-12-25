# Mobile gateway protocol v1

The frames, commands and pairing types the Lanework desktop and the phone
share (BE-05). Types, run-time checkers and JSON Schema only: no Node, no
Electron, no clock, no network.

Each type is a TypeScript interface, a shape built with `shape.ts` (the checker
and the JSON Schema both come from it, and the compiler refuses a shape that
accepts more than its interface) and a golden fixture in `fixtures/mobile/`.
`MOBILE_SHAPES` and `MOBILE_SCHEMAS` hold every type by name;
`mobileProblems(name, value)` checks one. `bun run export:schemas` writes
`schemas/mobile/<Name>.json` (generated, git-ignored).

Fixtures: `fixtures/mobile/<Type>.json` (or `<Type>.<variant>.json`) must pass;
`fixtures/mobile/invalid/<Type>.<why>.json` must fail. The phone's Swift tests
read the same bytes. `PairingLink.url.txt` is the exact QR URL of
`PairingLink.json`.

## Files, in landing order

| File | Holds |
| --- | --- |
| `protocol.ts` | `PROTOCOL_VERSION`, `Capability`, `ErrorCode`, the frames (`MobileEnvelope`), `Hello`, `HelloResult`, `PublicHello` |
| `device.ts`, `pairing.ts` | `Scope`, `DeviceKey`, `DeviceView`, `PairingLink`, `PairRequest`, `PairResult`, the proof and SAS layouts |
| `ticket.ts` | `lw.v1`, `TicketRequestProof`, `TicketResult`, `CommandProof` |
| `sessions.ts` | `ProjectItem`, `SessionItem`, `SessionStatus`, `EngineStateView` |
| `transcript.ts` | `TranscriptSnapshot`, `TurnView`, `TranscriptEvent`, the cursor rules |
| `permissions.ts` | `PermissionCardView`, `QuestionView`, `PermissionAnswerRequest` |
| `needs.ts` | `AssistantMessage`, `NeedsItem` |
| `board.ts` | `BoardView`, `LaneView`, `CardView`, `CardDetailView` |
| `methods.ts`, `events.ts` | `MOBILE_METHODS` and `MOBILE_EVENTS`: params, result, scope, capability, proof |

## Rules

- **Frames.** JSON text, one message per frame, UTF-8, no binary. A frame is a
  `request` (`id`, `method`, `params`, optional `proof`), a `response` (`id`,
  `ok`, then `result` or `error`) or an `event` (`event`, `data`, and `sub` and
  `seq` for a subscription).
- **Versioning.** `hello` exchanges an integer protocol version and capability
  strings. The chosen version is the lower of the two. A phone shows a feature
  only when its capability is in `HelloResult.capabilities`, and never requires
  version parity. A frame carries no version. An unknown method answers
  `unsupported_method`, a missing capability `unsupported_capability`, an
  unknown event name is ignored: none of them closes the socket.
- **Close codes.** `MOBILE_CLOSE_CODES` (events.ts) maps each `closing`
  reason to the socket's close code: 1001 going away (reconnect), 4401 reauth
  (new ticket), 4403 revoked or kill switch (do not retry), 4409 replaced by a
  newer socket of the same device. The code always arrives; the event may not.
  After `device.revoke` the desktop answers first, then closes with 4403
  (`revoked`): the phone forgets the pairing and does not retry.
- **Strictness.** The checkers here refuse unknown fields, over-long strings
  and values outside an enum: the desktop checks every request this way, and
  the parity script checks every frame it sends. A phone's decoder of
  desktop frames should ignore fields it does not know: a newer desktop adds
  them behind a capability.
- **Idempotency.** Every command's `params` holds `clientId`, a UUID made once
  per command. The desktop remembers the answer 10 minutes per device and
  replays it on a retry. A reply to the same `clientId` is the same reply.
- **Held prompts** (0.15.0, capability `sessions.send_state`). When the Mac
  must approve a prompt, `sessions.send` answers `held: true` and a `sendId`.
  When it ends, the event `send_state` (`sendId`, `project`, `conversation`,
  `state`) goes to the device that sent it, on no subscription (no `sub`, no
  `seq`).
  - `state` is `sent`, `denied`, `expired` or `failed`, and is final. On
    `denied`, `expired` and `failed` the phone puts the text back in its draft
    with the reason. The event never carries the text.
  - **Replay.** The desktop keeps the ended prompts of each device for 24 hours
    in memory and sends their events again after every `hello` that names the
    capability. The phone matches by `sendId` and ignores repeats.
  - A prompt still open on the phone after a new `epoch` or 24 hours is
    unknown: the phone says so and never shows it as sent.
  - Sending the text again needs a new `clientId`: the old one replays the
    first answer.
  - The desktop adds `sendId` and sends the event only to a phone that named
    the capability. Otherwise both sides work as before 0.15.0.
- **Starting the Assistant.** `assistant.open` only names the Assistant's
  conversation and answers `gone` when it was never opened on the Mac.
  `assistant.start` (capability `assistant.start`, scope `assistant:chat`,
  signed, 0.11.0) creates it then, empty: no message, no turn. Its answer says
  whether it was `created`. A retry with the same `clientId` within 10 minutes
  replays the first answer, so it never makes a second conversation. Its
  `gone` means only that the project does not exist or is not shared with the
  device. A desktop without the capability answers `unsupported_capability`;
  the phone hides the button.
- **Clearing and wrapping up the Assistant** (0.12.0, scope `assistant:chat`,
  signed, one capability each). Both do what the Mac does.
  - `assistant.clear` releases the conversation (`previous`, kept in the
    history) and answers a newly reserved one (`conversation`), empty as
    `assistant.start` makes it.
  - `assistant.wrapup` runs one turn that writes a handoff, so it answers
    `{ state: "running" }` at once. When the turn ends, the event
    `assistant_wrapped` (same `clientId`) carries the new conversation,
    `previous` and the handoff `summary`, or the error, and then the old
    conversation is kept. The same `clientId` within 10 minutes answers the
    current state (`running` or `done` with the same fields), so a phone that
    missed the event asks again.
  - `busy`: the Assistant is answering. It is retryable and is **not**
    remembered for a replay, so the same `clientId` may succeed later.
  - `rate_limited` (retryable): the Mac's cap of **3 clears or wrap-ups per
    Assistant per hour**, both counted together.
  - `gone`: the project is missing or not shared, or there is nothing to clear.
- **Unknown error codes.** `ErrorCode` grows (`busy` came in 0.12.0). A phone
  shows a code it does not know as a generic error, honours `retryable` and
  keeps the socket.
- **Cursors.** See the comment in `transcript.ts`: `seq` per conversation,
  `epoch` per desktop run, `events: null` plus a snapshot when the cursor is
  unknown.
- **Proofs.** A device signs each ticket request, and each command that
  changes something or answers a prompt (`sessions.send`, `sessions.stop`,
  `permission.answer`, `device.revoke`, `assistant.start`, `assistant.clear`,
  `assistant.wrapup`), with its P-256 key (ES256, JOSE r||s). Reads ride on
  the ticket. `htu` is a path, never a host. Byte-exact layouts live in
  `pairing.ts` (`PAIR_PROOF_LAYOUT`, `SAS_LAYOUT`) and `ticket.ts`; a worked
  example of each is in `fixtures/mobile/vectors/auth-v1.json`, and signed
  command proofs (a test key, params, their RFC 8785 string, `ph`, the JWS
  parts and a real signature) in `command-proof-v1.json`, both checked by
  `test/mobile.test.ts`.
- **No direct transport assumed.** Addresses appear only in `PairingLink`. A
  relay forwards `/v1/ticket`, the pairing calls and the socket's bytes without
  changing a frame or a signed field.

## Never on the wire

- A permission answer's mode, rule, tool input, path or folder, "always allow",
  "allow for the session": `PermissionAnswerRequest` refuses all of them.
- Tool input or output (a tool row is `{tool, summary}`), an engine's error
  message, a terminal's id or output, files, diffs, git operations, the file
  tree, `~/.claude*`, Lanework or cloud credentials, MCP tool lists, memory
  files, the permission rules store, `lanework-kit` search, image bytes.
- The pairing secret outside the URL fragment and the pairing request; a
  private key at all; an address or host in a signed field.
- Board writes, including a lane move.

Adding any of these is a new scope and a new capability, never a widening of an
existing one.
