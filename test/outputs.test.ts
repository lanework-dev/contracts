import { describe, expect, test } from "bun:test";
import {
  BOARD_TOOLS,
  boardToolOutputProblems,
  type CardAck,
  type CardRow,
  toolInputSchema,
} from "../src";

const ack: CardAck = {
  id: "card-1",
  taskId: "BE-42",
  title: "Slim write ack",
  columnKey: "processing",
  revision: 3,
  done: 2,
  total: 5,
};

describe("slim board write acks", () => {
  test("accepts CardAck for create_review, update_review, set_status and review_card", () => {
    expect(boardToolOutputProblems("create_review", { card: ack })).toEqual([]);
    expect(boardToolOutputProblems("update_review", { card: ack })).toEqual([]);
    expect(boardToolOutputProblems("set_status", { card: ack })).toEqual([]);
    expect(
      boardToolOutputProblems("set_status", {
        card: ack,
        retro: { signals: [], ask: "Keep it brief." },
      }),
    ).toEqual([]);
    expect(
      boardToolOutputProblems("review_card", {
        ready: true,
        next: "Move with set_status.",
        card: ack,
      }),
    ).toEqual([]);
    expect(
      boardToolOutputProblems("review_card", {
        ready: false,
        open: ["D1"],
        card: ack,
      }),
    ).toEqual([]);
  });

  test("rejects the legacy full-card item echo", () => {
    expect(
      boardToolOutputProblems("set_status", { item: ack }).length,
    ).toBeGreaterThan(0);
    expect(
      boardToolOutputProblems("update_review", { item: ack }).length,
    ).toBeGreaterThan(0);
    expect(
      boardToolOutputProblems("create_review", { item: ack }).length,
    ).toBeGreaterThan(0);
    expect(
      boardToolOutputProblems("review_card", { ready: true, item: ack }).length,
    ).toBeGreaterThan(0);
  });
});

const row = (n: number): CardRow => ({
  taskId: `BE-${n}`,
  title: "Slim list_reviews rows for agents",
  columnKey: "processing",
  categoryKey: "backend",
  tags: ["mcp", "perf"],
  priority: "medium",
  checklistProgress: { done: 3, total: 9 },
  stale: null,
  updatedAt: "2026-12-24T03:04:05.000Z",
  archivedAt: null,
  changesRequested: null,
});

describe("list_reviews", () => {
  test("a short row is the default answer, a full card still passes", () => {
    const answer = { items: [row(1)], head: 7, columns: [] };
    expect(boardToolOutputProblems("list_reviews", answer)).toEqual([]);
    const { match: _, ...plain } = row(1);
    expect(
      boardToolOutputProblems("list_reviews", {
        ...answer,
        items: [plain],
      }),
    ).toEqual([]);
    expect(
      boardToolOutputProblems("list_reviews", {
        ...answer,
        items: [{ ...row(1), body: "nope" }],
      }).length,
    ).toBeGreaterThan(0);
  });

  test("id rides only on a card with no task id", () => {
    const base = { head: 7, columns: [] };
    const noTask = { ...row(1), taskId: null, id: "0b1c2d3e" };
    expect(
      boardToolOutputProblems("list_reviews", { ...base, items: [noTask] }),
    ).toEqual([]);
    const { archivedAt: _, ...unarchived } = row(1);
    expect(
      boardToolOutputProblems("list_reviews", {
        ...base,
        items: [unarchived],
      }).length,
    ).toBeGreaterThan(0);
  });

  // NOTE: 50 typical rows (40-char title, 2 tags, not stale, no `match`, no
  // `id`) are ~14,500 characters compact. The target holds only when the server
  // writes compact JSON: `JSON.stringify(x, null, 2)` (the cloud's `json()`
  // helper) gives ~22,000 for the same rows. Long titles, stale cards and
  // `match` snippets push it past 15,000.
  test("50 typical rows, compact JSON, fit in 15,000 characters", () => {
    const items = Array.from({ length: 50 }, (_, i) => row(i + 1));
    const text = JSON.stringify({ items, head: 1, columns: [] });
    expect(text.length).toBeLessThan(15000);
  });

  test("include_body and query are optional inputs", () => {
    const tool = BOARD_TOOLS.find((t) => t.name === "list_reviews");
    const schema = toolInputSchema(tool as never) as {
      properties: Record<string, unknown>;
      required: string[];
    };
    expect(schema.properties).toHaveProperty("include_body");
    expect(schema.properties).toHaveProperty("query");
    expect(schema.required).toEqual(["board_id"]);
  });
});

describe("get_review", () => {
  const item = {
    key: "D3",
    section: "decisions",
    text: "Pick one",
    checked: false,
    checkedAt: null,
    note: null,
    group: null,
    stream: null,
  };
  test("a partial read carries the card head and only what was asked", () => {
    expect(
      boardToolOutputProblems("get_review", {
        card: { id: "c", taskId: "BE-38", columnKey: "todo", revision: 4 },
        items: [item],
        missing: ["D9"],
      }),
    ).toEqual([]);
    expect(
      boardToolOutputProblems("get_review", {
        card: { id: "c", taskId: null, columnKey: "todo", revision: 4 },
        checkpoint: null,
        dispatch: null,
      }),
    ).toEqual([]);
    expect(
      boardToolOutputProblems("get_review", { body: "no card head" }).length,
    ).toBeGreaterThan(0);
  });

  test("sections and items are optional inputs", () => {
    const tool = BOARD_TOOLS.find((t) => t.name === "get_review");
    expect(tool?.required).toEqual(["board_id", "card"]);
    expect(Object.keys(tool?.properties ?? {})).toEqual(
      expect.arrayContaining(["sections", "items"]),
    );
  });
});

describe("set_status unproven", () => {
  test("lists unticked verify items, and is absent otherwise", () => {
    expect(
      boardToolOutputProblems("set_status", {
        card: ack,
        unproven: [{ key: "V2", text: "Run the e2e" }],
      }),
    ).toEqual([]);
    expect(
      boardToolOutputProblems("set_status", {
        card: ack,
        unproven: [{ key: "V2" }],
      }).length,
    ).toBeGreaterThan(0);
  });
});
