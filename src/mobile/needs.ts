// What waits on the user, and the Assistant's messages.
import { idShape, isoShape } from "./base";
import {
  type PermissionCardView,
  permissionCardViewShape,
} from "./permissions";
import { guard, lit, obj, type Shape, str, union } from "./shape";
import { type TurnView, turnViewShape } from "./transcript";

/**
 * A message in the Assistant's conversation. The Assistant is an ordinary
 * conversation, so this is a {@link TurnView}; `assistant.open` names it.
 */
export type AssistantMessage = TurnView;

export const assistantMessageShape: Shape<AssistantMessage> = turnViewShape;

export const isAssistantMessage = guard(assistantMessageShape);

/**
 * One thing that waits on the user.
 *
 * NOTE: Only these two kinds in v1. The desktop's attention list also holds
 * proposals, chain waits and pull requests; none of them is on the wire.
 *
 * - `permission`: a card to allow once or deny, or to answer.
 * - `session_waiting`: a session that waits on the user without a card.
 */
export type NeedsItem =
  | { kind: "permission"; card: PermissionCardView }
  | {
      kind: "session_waiting";
      project: string;
      conversation: string;
      title: string;
      since: string;
    };

export const needsItemShape: Shape<NeedsItem> = union("kind", {
  permission: obj({ kind: lit("permission"), card: permissionCardViewShape }),
  session_waiting: obj({
    kind: lit("session_waiting"),
    project: idShape,
    conversation: idShape,
    title: str(200),
    since: isoShape,
  }),
});

export const isNeedsItem = guard(needsItemShape);
