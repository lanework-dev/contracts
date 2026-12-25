// Every mobile type by name: its shape, its JSON Schema, one checker.

import {
  boardViewShape,
  cardDetailViewShape,
  cardViewShape,
  laneViewShape,
} from "./board";
import { deviceKeyShape, deviceViewShape } from "./device";
import {
  assistantWrappedEventShape,
  closingEventShape,
  endpointChangedEventShape,
  needsEventShape,
  permissionDoneEventShape,
  permissionEventShape,
  sendStateEventShape,
} from "./events";
import { MOBILE_METHODS, type MobileMethodName } from "./methods";
import { assistantMessageShape, needsItemShape } from "./needs";
import { pairingLinkShape, pairRequestShape, pairResultShape } from "./pairing";
import {
  gitAddPreviewShape,
  permissionAnswerRequestShape,
  permissionCardViewShape,
  questionViewShape,
} from "./permissions";
import {
  errorBodyShape,
  helloResultShape,
  helloShape,
  mobileEnvelopeShape,
  pingResultShape,
  publicHelloShape,
} from "./protocol";
import {
  engineStateViewShape,
  projectItemShape,
  sessionItemShape,
} from "./sessions";
import {
  jsonSchemaOf,
  type MobileJsonSchema,
  problems,
  type Shape,
} from "./shape";
import {
  commandProofShape,
  ticketRequestProofShape,
  ticketResultShape,
} from "./ticket";
import {
  sequencedEventShape,
  transcriptEventShape,
  transcriptSnapshotShape,
  turnViewShape,
} from "./transcript";

/** `sessions.list` to `SessionsList`: the stem of a method's type names. */
function stem(method: string): string {
  return method
    .split(/[._]/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

// biome-ignore lint/suspicious/noExplicitAny: the registry holds shapes of every type
const named: Record<string, Shape<any>> = {
  MobileEnvelope: mobileEnvelopeShape,
  ErrorBody: errorBodyShape,
  Hello: helloShape,
  HelloResult: helloResultShape,
  PublicHello: publicHelloShape,
  PingResult: pingResultShape,
  PairingLink: pairingLinkShape,
  PairRequest: pairRequestShape,
  PairResult: pairResultShape,
  DeviceKey: deviceKeyShape,
  DeviceView: deviceViewShape,
  TicketRequestProof: ticketRequestProofShape,
  TicketResult: ticketResultShape,
  CommandProof: commandProofShape,
  ProjectItem: projectItemShape,
  SessionItem: sessionItemShape,
  EngineStateView: engineStateViewShape,
  TurnView: turnViewShape,
  TranscriptSnapshot: transcriptSnapshotShape,
  TranscriptEvent: transcriptEventShape,
  SequencedEvent: sequencedEventShape,
  QuestionView: questionViewShape,
  GitAddPreview: gitAddPreviewShape,
  PermissionCardView: permissionCardViewShape,
  PermissionAnswerRequest: permissionAnswerRequestShape,
  AssistantMessage: assistantMessageShape,
  NeedsItem: needsItemShape,
  LaneView: laneViewShape,
  CardView: cardViewShape,
  BoardView: boardViewShape,
  CardDetailView: cardDetailViewShape,
  PermissionEvent: permissionEventShape,
  PermissionDoneEvent: permissionDoneEventShape,
  NeedsEvent: needsEventShape,
  EndpointChangedEvent: endpointChangedEventShape,
  ClosingEvent: closingEventShape,
  AssistantWrappedEvent: assistantWrappedEventShape,
  SendStateEvent: sendStateEventShape,
};

// biome-ignore lint/suspicious/noExplicitAny: as above
const all: Record<string, Shape<any>> = { ...named };
for (const method of Object.keys(MOBILE_METHODS) as MobileMethodName[]) {
  all[`${stem(method)}Params`] = MOBILE_METHODS[method].params;
  all[`${stem(method)}Result`] = MOBILE_METHODS[method].result;
}

/**
 * Every type's shape by name. A golden fixture `fixtures/mobile/<Name>.json`
 * must pass `mobileProblems(Name, ...)`; one under `fixtures/mobile/invalid/`
 * must not. Each method also has `<Stem>Params` and `<Stem>Result`
 * (`SessionsSendParams`).
 */
export const MOBILE_SHAPES = all;

export type MobileTypeName = string;

/** Every type's JSON Schema (2020-12) by name, for the Swift side and any other reader. */
export const MOBILE_SCHEMAS: Record<string, MobileJsonSchema> =
  Object.fromEntries(
    Object.entries(MOBILE_SHAPES).map(([name, shape]) => [
      name,
      jsonSchemaOf(shape, name),
    ]),
  );

/**
 * What is wrong with `value` as the type `name`, one line each; empty when it
 * fits. Null when there is no such type.
 */
export function mobileProblems(name: string, value: unknown): string[] | null {
  const shape = Object.hasOwn(MOBILE_SHAPES, name)
    ? MOBILE_SHAPES[name]
    : undefined;
  return shape ? problems(shape, value) : null;
}

/**
 * What is wrong with a request's `params` for its `method`. Null when the
 * method is not one of v1's: the answer is then `unsupported_method`, not a
 * dropped socket.
 */
export function paramsProblems(
  method: string,
  params: unknown,
): string[] | null {
  if (!Object.hasOwn(MOBILE_METHODS, method)) return null;
  return problems(MOBILE_METHODS[method as MobileMethodName].params, params);
}
