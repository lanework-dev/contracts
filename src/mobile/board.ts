// The board, read only. The read model of the board's `Card` and `CardDetail`,
// cut to what a phone draws. Cloud boards map to the same shape on the desktop.
//
// NOTE: There are no writes in v1, not even a lane move: board writes belong
// to the review gate.
import { CHECKLIST_SECTIONS, COLUMN_ROLES, PRIORITIES } from "../boards";
import { countShape, idShape, isoShape, MOBILE_LIMITS } from "./base";
import {
  bool,
  guard,
  list,
  nullable,
  obj,
  oneOf,
  type Shape,
  str,
} from "./shape";

/** A lane, in board order. `role` is the board's `ColumnRole`. */
export interface LaneView {
  key: string;
  name: string;
  role: (typeof COLUMN_ROLES)[number] | null;
  count: number;
}

export const laneViewShape: Shape<LaneView> = obj({
  key: str(80, { min: 1 }),
  name: str(80, { min: 1 }),
  role: nullable(oneOf(COLUMN_ROLES)),
  count: countShape,
});

export const isLaneView = guard(laneViewShape);

/** A card in a list. `taskId` is the short code (`BE-05`) when it has one. */
export interface CardView {
  id: string;
  taskId: string | null;
  title: string;
  /** A lane's `key`. */
  lane: string;
  category: string | null;
  priority: (typeof PRIORITIES)[number] | null;
  progress: { done: number; total: number };
  updatedAt: string | null;
}

const cardViewFields = {
  id: idShape,
  taskId: nullable(str(40)),
  title: str(300),
  lane: str(80, { min: 1 }),
  category: nullable(str(80)),
  priority: nullable(oneOf(PRIORITIES)),
  progress: obj({ done: countShape, total: countShape }),
  updatedAt: nullable(isoShape),
};

export const cardViewShape: Shape<CardView> = obj(cardViewFields);

export const isCardView = guard(cardViewShape);

/** One page of the board: its lanes and the cards of the lane asked for, or of all. */
export interface BoardView {
  project: string;
  lanes: LaneView[];
  cards: CardView[];
  /** Pass it back as `cursor` for the next page; null on the last. */
  nextCursor: string | null;
}

export const boardViewShape: Shape<BoardView> = obj({
  project: idShape,
  lanes: list(laneViewShape, 30),
  cards: list(cardViewShape, MOBILE_LIMITS.boardCards),
  nextCursor: nullable(str(200)),
});

export const isBoardView = guard(boardViewShape);

/** A checklist line of a card. */
export interface ChecklistLineView {
  section: (typeof CHECKLIST_SECTIONS)[number];
  text: string;
  checked: boolean;
}

/** A card with what a phone shows on its page. */
export interface CardDetailView extends CardView {
  body: string;
  checklist: ChecklistLineView[];
  /** The newest checkpoint's text, when the card has one. */
  latestCheckpoint: { at: string; text: string } | null;
}

export const cardDetailViewShape: Shape<CardDetailView> = obj({
  ...cardViewFields,
  body: str(16 * 1024),
  checklist: list(
    obj({
      section: oneOf(CHECKLIST_SECTIONS),
      text: str(500),
      checked: bool(),
    }),
    200,
  ),
  latestCheckpoint: nullable(obj({ at: isoShape, text: str(2000) })),
});

export const isCardDetailView = guard(cardDetailViewShape);
