// The mobile gateway protocol, v1 (BE-05): the frames, commands and pairing
// types the Lanework desktop and the phone share. See README.md here.
//
// NOTE: Pure types, checkers and JSON Schema. No Node, no Electron, no clock,
// no network: the desktop's gateway and the phone's decoders both build on it,
// and the golden fixtures in `fixtures/mobile/` are the bytes both test with.

export * from "./base";
export * from "./board";
export * from "./device";
export * from "./events";
export * from "./methods";
export * from "./needs";
export * from "./pairing";
export * from "./permissions";
export * from "./protocol";
export * from "./registry";
export * from "./sessions";
export {
  jsonSchemaOf as mobileJsonSchemaOf,
  type MobileJsonSchema,
  problems as mobileShapeProblems,
  type Shape as MobileShape,
  type ShapeNode as MobileShapeNode,
} from "./shape";
export * from "./ticket";
export * from "./transcript";
