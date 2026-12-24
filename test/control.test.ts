import { describe, expect, test } from "bun:test";
import { CONTROL_TOOLS, controlToolsFor, toolInputSchema } from "../src";

const tool = (name: string) =>
  CONTROL_TOOLS.find((entry) => entry.name === name);

describe("a conductor's sessions and the user", () => {
  test("sessions_start takes userAccess, optional, a boolean", () => {
    const start = tool("sessions_start");
    expect(start?.properties.userAccess?.type).toBe("boolean");
    expect(start?.required).not.toContain("userAccess");
  });

  test("sessions_access grants or takes back the user's access", () => {
    const access = tool("sessions_access");
    expect(access?.action).toBe("sessions.access");
    expect(access?.role).toBe("conductor");
    expect(access?.readOnly).toBe(false);
    expect(access?.required).toEqual(["sessionId", "userAccess"]);
  });

  test("sessions_answer answers a permission request of a session", () => {
    const answer = tool("sessions_answer");
    expect(answer?.action).toBe("sessions.answer");
    expect(answer?.role).toBe("conductor");
    expect(answer?.readOnly).toBe(false);
    expect(answer?.required).toEqual(["sessionId", "requestId", "allow"]);
    expect(answer?.properties.message?.type).toBe("string");
  });

  test("thread_read reads back the caller's own thread, for any conversation", () => {
    const read = tool("thread_read");
    expect(read?.action).toBe("thread.read");
    expect(read?.role).toBe("any");
    expect(read?.readOnly).toBe(true);
    expect(read?.required ?? []).toEqual([]);
    expect(read?.properties.limit?.maximum).toBe(20);
  });

  test("follow-ups take a short summary", () => {
    for (const name of [
      "sessions_start",
      "sessions_send",
      "run_steer",
      "run_message",
    ] as const)
      expect(tool(name)?.properties.summary?.type).toBe("string");
  });

  test("conversations_list and conversation_message reach other conversations", () => {
    const list = tool("conversations_list");
    expect(list?.action).toBe("conversations.list");
    expect(list?.readOnly).toBe(true);
    const message = tool("conversation_message");
    expect(message?.action).toBe("conversations.message");
    expect(message?.role).toBe("any");
    expect(message?.required).toEqual(["to", "text"]);
  });
});

describe("a conductor's roles (FE-179)", () => {
  test("sessions_start takes an optional role name", () => {
    const start = tool("sessions_start");
    expect(start?.properties.role?.type).toBe("string");
    expect(start?.properties.role?.maxLength).toBe(40);
    expect(start?.required).toEqual(["title", "prompt"]);
  });
});

describe("a conductor's chains (FE-180)", () => {
  test("chain_start takes steps, an optional loop and a check", () => {
    const start = tool("chain_start");
    expect(start?.action).toBe("chain.start");
    expect(start?.role).toBe("conductor");
    expect(start?.required).toEqual(["title", "steps"]);
    expect(start?.properties.steps?.type).toBe("object[]");
    expect(start?.properties.check?.maxLength).toBe(500);
  });

  test("chain_get, chain_continue and chain_stop take a chainId", () => {
    for (const name of ["chain_get", "chain_continue", "chain_stop"])
      expect(tool(name)?.required).toEqual(["chainId"]);
    expect(tool("chain_get")?.readOnly).toBe(true);
  });
});

describe("a run's recovery tools (BE-02)", () => {
  test("run_adopt marks a task merged by hand, with an optional note", () => {
    const adopt = tool("run_adopt");
    expect(adopt?.action).toBe("adopt");
    expect(adopt?.role).toBe("lead");
    expect(adopt?.readOnly).toBe(false);
    expect(adopt?.required).toEqual(["taskId"]);
    expect(adopt?.properties.note?.maxLength).toBe(500);
  });

  test("run_adopt sits between run_review and run_finish", () => {
    const names = CONTROL_TOOLS.map((entry) => entry.name);
    const at = names.indexOf("run_adopt");
    expect(names[at - 1]).toBe("run_review");
    expect(names[at + 1]).toBe("run_finish");
  });

  test("run_retry may move a task to another agent and model", () => {
    const retry = tool("run_retry");
    expect(retry?.required).toEqual(["taskId", "text", "files"]);
    expect(retry?.properties.agent?.enum).toEqual([
      "claude",
      "codex",
      "opencode",
    ]);
    expect(retry?.properties.model?.type).toBe("string");
  });

  test("run_list tells of quota and of a worker stopped on its limit", () => {
    expect(tool("run_list")?.description).toContain("quota");
    expect(tool("run_list")?.description).toContain("resumeAt");
  });
});

describe("a routine run's pace (FE-172)", () => {
  test("schedule_next takes minutes from 5 to 1440 and an optional reason", () => {
    const next = tool("schedule_next");
    expect(next?.action).toBe("loop.next");
    expect(next?.role).toBe("routine");
    expect(next?.readOnly).toBe(false);
    expect(next?.required).toEqual(["minutes"]);
    expect(next?.properties.minutes?.minimum).toBe(5);
    expect(next?.properties.minutes?.maximum).toBe(1440);
    expect(next?.properties.reason?.type).toBe("string");
  });

  test("schedule_stop ends the loop", () => {
    const stop = tool("schedule_stop");
    expect(stop?.action).toBe("loop.stop");
    expect(stop?.role).toBe("routine");
    expect(stop?.required ?? []).toEqual([]);
  });

  test("only a routine run sees them", () => {
    const names = (roles: Parameters<typeof controlToolsFor>[0]) =>
      controlToolsFor(roles).map((entry) => entry.name);
    expect(names({ conductor: true, lead: true })).not.toContain(
      "schedule_next",
    );
    expect(names({ conductor: false, lead: false, routine: true })).toEqual(
      expect.arrayContaining(["schedule_next", "schedule_stop"]),
    );
    expect(
      names({ conductor: false, lead: false, routine: true }),
    ).not.toContain("sessions_start");
  });
});

describe("memory_write's version (BE-62)", () => {
  test("takes notesUpdatedAt, a required integer from 0", () => {
    const write = tool("memory_write");
    const param = write?.properties.notesUpdatedAt;
    expect(param?.type).toBe("integer");
    expect(param?.type === "integer" ? param.minimum : null).toBe(0);
    expect(write?.required).toEqual(["notes", "notesUpdatedAt"]);
  });

  test("the descriptions say which version to pass, and to prefer memory_append", () => {
    expect(tool("memory_read")?.description).toContain("notesUpdatedAt");
    const text = tool("memory_write")?.description ?? "";
    expect(text).toContain("notesUpdatedAt");
    expect(text).toContain("prefer memory_append");
  });

  test("the schema tools/list advertises accepts and bounds it", () => {
    const write = tool("memory_write");
    const schema = toolInputSchema(write as never) as {
      properties: Record<string, { type: string; minimum?: number }>;
    };
    expect(schema.properties.notesUpdatedAt).toMatchObject({
      type: "integer",
      minimum: 0,
    });
  });
});
