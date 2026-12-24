import { describe, expect, test } from "bun:test";
import { REDACT_SAMPLES, redact, redactSecrets, stripPrivate } from "../src";

// BE-61: the shared sample table, bare and inside a sentence. The desktop's
// hook test runs the same rows.
describe("redact samples", () => {
  for (const sample of REDACT_SAMPLES) {
    for (const [where, wrap] of [
      ["bare", (t: string) => t],
      ["in a sentence", (t: string) => `see ${t} for details`],
    ] as const) {
      const verb = sample.redacted ? "redacts" : "leaves alone";
      test(`${verb} ${sample.label}, ${where}`, () => {
        const text = wrap(sample.text);
        const out = redact(text);
        if (sample.redacted) {
          expect(out).not.toBe(text);
          if (sample.secret) expect(out).not.toContain(sample.secret);
        } else {
          expect(out).toBe(text);
        }
      });
    }
  }
});

describe("<private> blocks", () => {
  test("redact strips a closed block and keeps the rest", () => {
    expect(redact("keep <private>the plan</private> this")).toBe(
      "keep [private] this",
    );
  });

  test("an unclosed block hides everything after it", () => {
    expect(stripPrivate("a <private>b c")).toBe("a ");
  });

  test("redactSecrets leaves <private> alone", () => {
    expect(redactSecrets("x <private>y</private>")).toBe(
      "x <private>y</private>",
    );
  });
});

test("keeps the quotes of a redacted literal", () => {
  const value = ["hunter2", "hunter2"].join("");
  expect(redact(`const apiKey = "${value}";`)).toBe(
    'const apiKey = "[REDACTED]";',
  );
});
