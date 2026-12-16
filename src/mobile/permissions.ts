// A permission card as the phone sees it, and the only answer it may send.
//
// NOTE: The card is a view, never the request. It carries the redacted text
// the desktop shows, so what the user approves is what runs. The answer
// carries a decision and, for a question card, the answers. It never carries a
// mode, a rule, a tool input, a path or a folder: the desktop finds the card
// by its id. "Always allow" and "allow for the session" do not exist in v1, and
// `PermissionAnswerRequest` rejects every field that would ask for them.
import {
  clientIdShape,
  countShape,
  idShape,
  isoShape,
  MOBILE_LIMITS,
} from "./base";
import {
  bool,
  guard,
  list,
  nullable,
  obj,
  oneOf,
  opt,
  record,
  type Shape,
  str,
} from "./shape";

/** One option of a question. */
export interface QuestionOption {
  label: string;
  description: string;
}

/**
 * One of `AskUserQuestion`'s questions, as the desktop's `AskQuestion` has it.
 * The answer to it is the option label, labels joined by `, ` when
 * `multiSelect`, or typed text.
 */
export interface QuestionView {
  question: string;
  header: string;
  options: QuestionOption[];
  multiSelect: boolean;
}

export const questionViewShape: Shape<QuestionView> = obj({
  question: str(MOBILE_LIMITS.answerChars, { min: 1 }),
  header: str(100),
  options: list(obj({ label: str(200), description: str(500) }), 20),
  multiSelect: bool(),
});

export const isQuestionView = guard(questionViewShape);

/** One file a `git add` would stage: the desktop's `PreviewFile`. */
export interface GitAddFile {
  /** Relative to the session's folder, `/` separators. */
  path: string;
  /** `new`: untracked; `none`: a named path with nothing to stage. */
  state: "modified" | "new" | "binary" | "none";
  additions: number;
  deletions: number;
}

/** What one `git add` step stages: the desktop's `AddPreview`. */
export interface GitAddPreview {
  /** `.`, `-A` and the like: every change, not named files. */
  all: boolean;
  files: GitAddFile[];
  /** More files than are listed. */
  more: number;
}

export const gitAddPreviewShape: Shape<GitAddPreview> = obj({
  all: bool(),
  files: list(
    obj({
      path: str(500),
      state: oneOf(["modified", "new", "binary", "none"] as const),
      additions: countShape,
      deletions: countShape,
    }),
    50,
  ),
  more: countShape,
});

/**
 * What waits on the user. `preview` is the EXACT text the desktop shows after
 * redaction, cut at 2000 characters with `truncated` set; the phone draws it
 * as is and never reformats it. `gitAdd` is the readable view of a Bash
 * `git add`, one entry per step in command order. `questions` is set for an
 * `AskUserQuestion` card, which is answered with `answers`, not allow or deny.
 * `managed` cards are view only.
 */
export interface PermissionCardView {
  requestId: string;
  project: string;
  conversation: string;
  tool: string;
  preview: string;
  truncated: boolean;
  gitAdd?: GitAddPreview[];
  questions: QuestionView[] | null;
  askedAt: string;
  managed: boolean;
}

export const permissionCardViewShape: Shape<PermissionCardView> = obj({
  requestId: idShape,
  project: idShape,
  conversation: idShape,
  tool: str(80, { min: 1 }),
  preview: str(MOBILE_LIMITS.previewChars),
  truncated: bool(),
  gitAdd: opt(list(gitAddPreviewShape, 8)),
  questions: nullable(list(questionViewShape, MOBILE_LIMITS.answers)),
  askedAt: isoShape,
  managed: bool(),
});

export const isPermissionCardView = guard(permissionCardViewShape);

/** The only two decisions a phone has. */
export const PERMISSION_DECISIONS = ["allow_once", "deny"] as const;

export type PermissionDecision = (typeof PERMISSION_DECISIONS)[number];

/**
 * `permission.answer`'s params.
 *
 * `message` goes with `deny` only, and the desktop trims and caps it.
 * `answers` goes with a question card only: question text to answer, at most
 * 8 of them, each at most 2000 characters, and a key that is not one of the
 * card's questions is refused.
 */
export interface PermissionAnswerRequest {
  clientId: string;
  project: string;
  conversation: string;
  requestId: string;
  decision: PermissionDecision;
  message?: string;
  answers?: Record<string, string>;
}

export const permissionAnswerRequestShape: Shape<PermissionAnswerRequest> = obj(
  {
    clientId: clientIdShape,
    project: idShape,
    conversation: idShape,
    requestId: idShape,
    decision: oneOf(PERMISSION_DECISIONS),
    message: opt(str(1000)),
    answers: opt(
      record(
        str(MOBILE_LIMITS.answerChars),
        MOBILE_LIMITS.answers,
        MOBILE_LIMITS.answerChars,
      ),
    ),
  },
);

export const isPermissionAnswerRequest = guard(permissionAnswerRequestShape);
