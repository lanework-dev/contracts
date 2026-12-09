import { describe, expect, test } from "bun:test";
import { boardToolOutputProblems, type CardAck } from "../src";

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
