// The secret rules (BE-61): what the desktop's checkpoint hook and Broadcast
// mode strip on the machine, and what the API and MCP strip again before they
// store a checkpoint (BE-39/D2). One list, both paths.
//
// NOTE: Pure TypeScript with no imports, so the hook, the renderer and a
// Worker can all bundle it. Rule order matters: GLUED_KEY_ASSIGNMENT comes
// before PASSWORD_ASSIGNMENT and CODE_ASSIGNMENT.

export type RedactRule = [RegExp, string];

export interface RedactTokens {
  /** Replacement for generic passwords, tokens, and secrets. */
  secret: string;
  /** Replacement for API keys / personal access tokens. Defaults to `secret`. */
  key?: string;
  /** Replacement for JWTs. Defaults to `secret`. */
  jwt?: string;
  /** Replacement for PEM/PGP blocks (`$1` holds the header label). */
  pemPrefix?: string;
}

/** Option names whose value is a secret, as `--name value` or `--name=value`. */
const SECRET_FLAG =
  /(--(?:password|passwd|pass|token|api-key|apikey|secret|client-secret|access-token|auth-token)(?:=|\s+))(["']?)(?!-)(?!\[REDACTED|••••)[^\s"']+/gi;

/** A variable or key name that holds a secret. */
const SECRET_NAME =
  "[A-Za-z0-9_]*(?:api[_-]?key|secret|passw(?:or)?d|pwd|passphrase|token|credential|private[_-]?key|access[_-]?key|auth[_-]?key)[A-Za-z0-9_]*";
/**
 * {@link SECRET_NAME} matching in any case under a case-sensitive regex, so
 * the value checks below can still tell `Uint8Array` from `hunter`.
 */
const SECRET_NAME_ANY_CASE = anyCase(SECRET_NAME);
const SKIP = "(?!\\[REDACTED|••••)";
// One unquoted value ends at a space, a quote, a comma, a semicolon or a
// closing bracket.
const END = "(?=[\\s\"',;)}\\]]|$)";
const VALUE = "[^\\s\"',;)}\\]]+";

const QUOTED_ASSIGNMENT = new RegExp(
  `\\b(${SECRET_NAME})(["']?\\s*[:=]\\s*)(["'\`])${SKIP}[^"'\`\\n]{4,}`,
  "gi",
);

// Env style (BE-61/D3): an UPPER_SNAKE name before `=` or `:`, or any secret
// name after `export`. Any unquoted value is a secret, except a whole-value
// reference: `$NAME`, `${NAME}` (not `${NAME:-default}`, whose default can be
// the secret) or `$(...)`.
//
// NOTE: `$NAME` counts as a reference only when NAME is UPPER_SNAKE, the
// convention for environment variables. `DB_PASSWORD=$ecret99pass` is far
// more likely a password that starts with `$` than a reference to a
// lower-case variable, and when unsure the rule redacts.
const ENV_SECRET_PART =
  "(?:[A-Z0-9]*(?:API_?KEY|SECRET|PASSW(?:OR)?D|PWD|PASSPHRASE|TOKEN|CREDENTIAL|PRIVATE_?KEY|ACCESS_?KEY|AUTH_?KEY)[A-Z0-9]*|PASS)";
/**
 * `DB_PASS` and `PASS_FILE` count; `BYPASS`, `PASSED` and `COMPASS` do not.
 * Up to 8 words either side keeps a long run of `PASS_` linear.
 */
const ENV_NAME = `(?:[A-Z0-9]+_){0,8}${ENV_SECRET_PART}(?:_[A-Z0-9]+){0,8}`;
const NOT_ENV_REF =
  "(?!\\$[A-Z_][A-Z0-9_]*(?![A-Za-z0-9_])|\\$\\{(?![^}\\s]*[-=])[^}\\s]*\\}(?!\\S)|\\$\\()";
const ENV_VALUE = "[^\\s\"'`]+";
const ENV_ASSIGNMENT = new RegExp(
  `(?<![A-Za-z0-9_])(${ENV_NAME})(=)${SKIP}${NOT_ENV_REF}${ENV_VALUE}`,
  "g",
);
// `DB_PASSWORD: x` and `DB_PASSWORD = x`, as docker-compose and YAML write
// it. This spelling is also TypeScript (`API_KEY: string`,
// `{ API_TOKEN: process.env.API_TOKEN }`), so a primitive type, a call or a
// member chain without digits stays.
const SPACED_ENV_CODE = [
  `(?:string|number|boolean|any|unknown|never|undefined|null|true|false)${END}`,
  "[A-Za-z_$][\\w$]*\\s*\\(",
  `[a-z_$][A-Za-z_$]*(?:\\.[A-Za-z_$][A-Za-z_$]*)+${END}`,
].join("|");
const SPACED_ENV_ASSIGNMENT = new RegExp(
  `(?<![A-Za-z0-9_])(${ENV_NAME})([ \\t]*:[ \\t]*|[ \\t]+=[ \\t]*|=[ \\t]+)${SKIP}${NOT_ENV_REF}(?!${SPACED_ENV_CODE})${ENV_VALUE}`,
  "g",
);
const EXPORT_ASSIGNMENT = new RegExp(
  `(\\bexport\\s+${SECRET_NAME_ANY_CASE})(=)${SKIP}${NOT_ENV_REF}${ENV_VALUE}`,
  "g",
);

// Code style: any secret name before `:` or `=`, with the value on the same
// line (a YAML key ending in `:` is not followed by its next line's key). A value that mixes letters
// and digits is a secret unless it is a call, a generic or a built-in typed
// name: `Password123`, `my.secret.pass99` and `token2` are all redacted.
// Otherwise the value is redacted unless it is recognisably code: an object
// or array literal (`{`, `[`), a primitive type or keyword, a capitalised type name, a number, a member
// access, a camelCase identifier or a `$` reference.
const TYPED_NAME = `(?:Uint8|Uint8Clamped|Int8|Uint16|Int16|Uint32|Int32|Float16|Float32|Float64|BigInt64|BigUint64)Array${END}`;
const MIXED = `(?=[^\\s"',;)}\\]]*[A-Za-z])(?=[^\\s"',;)}\\]]*\\d)`;
function codeValue(numbers: boolean): string {
  const plain = [
    `(?:string|number|boolean|any|unknown|never|object|bigint|symbol|void|null|undefined|true|false)${END}`,
    `[A-Z][A-Za-z0-9_]*(?:${END}|[[|])`,
    ...(numbers ? [`-?\\d[\\d_.]*${END}`] : []),
    "[A-Za-z_$][\\w$]*\\s*[.[]",
    `[a-z_][a-z0-9_]*[A-Z][\\w$]*${END}`,
    "\\$",
  ].join("|");
  return `[{[]|[A-Za-z_$][\\w$]*\\s*[(<]|${TYPED_NAME}|(?!${MIXED})(?:${plain})`;
}
// A long mixed-case letters-only value glued to `=` reads as a generated key,
// not an identifier: `apiKey=AbCdEfGhIjKlMnOpQrStUvWx`.
const GLUED_KEY_ASSIGNMENT = new RegExp(
  `\\b(${SECRET_NAME_ANY_CASE})(=)${SKIP}(?=[A-Za-z_-]*[a-z])(?=[A-Za-z_-]*[A-Z])[A-Za-z_-]{24,}${END}`,
  "g",
);
// A bare number after a password-like name is a secret (`password: 12345678`);
// after a token name it is a count (`maxTokens: 200000`).
const PASSWORD_NAME = anyCase(
  "(?:[A-Za-z0-9_]*(?:secret|passw(?:or)?d|pwd|passphrase)[A-Za-z0-9_]*|(?:[A-Za-z0-9]+_){0,8}pass)",
);
const PASSWORD_ASSIGNMENT = new RegExp(
  `\\b(${PASSWORD_NAME})(["']?[ \\t]*[:=][ \\t]*)${SKIP}(?!${codeValue(false)})${VALUE}`,
  "g",
);
const CODE_ASSIGNMENT = new RegExp(
  `\\b(${SECRET_NAME_ANY_CASE})(["']?[ \\t]*[:=][ \\t]*)${SKIP}(?!${codeValue(true)})${VALUE}`,
  "g",
);

/** Build ordered `[RegExp, replacement]` rules with caller-chosen tokens. */
export function buildSecretRules(tokens: RedactTokens): RedactRule[] {
  const S = tokens.secret;
  const K = tokens.key ?? S;
  const J = tokens.jwt ?? S;
  const P = tokens.pemPrefix ?? `${S} $1`;

  return [
    // PEM and PGP armour, terminated or not: a key cut off mid-paste is still
    // a key.
    [/-----BEGIN ([A-Z0-9 ]+)-----[\s\S]*?(?:-----END \1-----|$)/g, P],
    // lanework's own tokens.
    [/\blw_(?:reg|mch|dev|code)_[A-Za-z0-9_-]+/g, K],
    // Stripe: secret, restricted, publishable keys and webhook secrets.
    [/\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,}/g, K],
    [/\bwhsec_[A-Za-z0-9]{16,}/g, K],
    // OpenAI, Anthropic and other `sk-` keys.
    [
      /\b(?:sk|pk|rk)-(?:ant-|proj-|live-|test-|svcacct-|admin-)?[A-Za-z0-9_-]{16,}/g,
      K,
    ],
    // GitHub.
    [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/g, K],
    [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, K],
    // GitLab.
    [/\bgl(?:pat|dt|rt|ptt|cbt|imt|oas|soat|ft|agent)-[A-Za-z0-9_-]{16,}/g, K],
    // npm, Hugging Face, PyPI.
    [/\bnpm_[A-Za-z0-9]{20,}/g, K],
    [/\bhf_[A-Za-z0-9]{20,}/g, K],
    [/\bpypi-[A-Za-z0-9_-]{30,}/g, K],
    // Slack tokens and webhooks.
    [/\bxox[abposre]-[A-Za-z0-9-]{10,}/g, K],
    [/\bxapp-[A-Za-z0-9-]{10,}/g, K],
    [/\bhooks\.slack\.com\/services\/[A-Za-z0-9/_-]+/g, `hooks.slack.com/${S}`],
    // AWS access key ids; their secrets are caught by the KEY=value rule.
    [/\b(?:AKIA|ASIA|ABIA|ACCA)[A-Z0-9]{16}\b/g, K],
    // Google API keys and OAuth access tokens.
    [/\bAIza[0-9A-Za-z_-]{30,}/g, K],
    [/\bya29\.[A-Za-z0-9_-]{20,}/g, K],
    // Vendor tokens with a fixed prefix (BE-61). Each needs a long tail, so
    // a word that merely starts like one is left alone.
    // SendGrid, Vercel, Supabase, Cloudflare.
    [/\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g, K],
    [/\bvc[piarkc]_[A-Za-z0-9]{20,}/g, K],
    [/\bsbp_(?:oauth_)?[A-Za-z0-9]{20,}/g, K],
    [/\bsb_secret_[A-Za-z0-9_-]{16,}/g, K],
    [/\bcf(?:ut|k|at)_[A-Za-z0-9]{20,}/g, K],
    // Linear, Notion, Groq.
    [/\blin_(?:api|oauth)_[A-Za-z0-9]{30,}/g, K],
    [/\b(?:ntn|secret)_[A-Za-z0-9]{30,}/g, K],
    [/\bgsk_[A-Za-z0-9]{40,}/g, K],
    // Docker Hub, DigitalOcean.
    [/\bdckr_(?:pat|oat)_[A-Za-z0-9_-]{20,}/g, K],
    [/\bdo[por]_v1_[a-f0-9]{40,}/g, K],
    // Shopify, Sentry, Postman, New Relic, Databricks, Twilio, Mailgun,
    // Atlassian.
    [/\bshp(?:at|ss|ca|pa)_[a-f0-9]{32}/g, K],
    [/\bsntry[su]_[A-Za-z0-9+/=_-]{40,}/g, K],
    [/\bPMAK-[A-Za-z0-9-]{40,}/g, K],
    [/\bNRAK-[A-Z0-9]{20,}/g, K],
    [/\bdapi[a-f0-9]{32}\b/g, K],
    [/\bSK[a-f0-9]{32}\b/g, K],
    [/\bkey-[a-f0-9]{32}\b/g, K],
    [/\bATATT3[A-Za-z0-9_=-]{40,}/g, K],
    // Telegram bot token: `<bot id>:<35 chars>`, also glued to `bot`.
    [/(?<![0-9])\d{8,10}:[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/g, K],
    // Discord webhook URLs: the id and token are the secret.
    [
      /(\bdiscord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/)\d+\/[A-Za-z0-9_-]+/gi,
      `$1${S}`,
    ],
    // `Cookie:` and `Set-Cookie:` headers: the whole value is a session.
    [/(\b(?:Set-)?Cookie\s*:\s*)(?!\[REDACTED|••••)[^\r\n"']+/gi, `$1${S}`],
    // JWTs.
    [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, J],
    // Authorization headers.
    [
      /\b(Bearer|Basic)\s+(?!\[REDACTED|••••)[A-Za-z0-9._~+/=-]{12,}/gi,
      `$1 ${S}`,
    ],
    [
      /(\bAuthorization\s*[:=]\s*["']?(?:[A-Za-z]+\s+)?)(?!\[REDACTED|••••)[^\s"',;]{8,}/gi,
      `$1${S}`,
    ],
    // `user:password@host` in URLs (database URLs included), and a long
    // user-only part, which is a token: `https://<token>@github.com`.
    [/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi, `$1${S}@`],
    [/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/:@]{16,}@/gi, `$1${S}@`],
    // `curl -u user:pass`, `curl --user user:pass`.
    [/((?:^|\s)(?:-u|--user)(?:=|\s*))(["']?)[^\s"':]+:[^\s"']+/g, `$1$2${S}`],
    // `docker login -p X`, `sshpass -p X`: `-p` is a password only there.
    [
      /(\b(?:docker|podman|nerdctl|helm)\s+(?:registry\s+)?login\b[^\n]*?\s-p\s*)(["']?)(?!-)[^\s"']+/g,
      `$1$2${S}`,
    ],
    [/(\bsshpass\s+(?:-\w+\s+)*?-p\s*)(["']?)(?!-)[^\s"']+/g, `$1$2${S}`],
    // `mysql -pX`: the password is glued to `-p`; a bare `-p` prompts.
    [
      /(\b(?:mysql|mysqldump|mysqladmin|mariadb|mariadb-dump)\b[^\n]*?\s-p)(["']?)(?![\s"'-])[^\s"']+/g,
      `$1$2${S}`,
    ],
    // `--password=X`, `--token X` and friends.
    [SECRET_FLAG, `$1$2${S}`],
    // KEY=value / "secret": "value" style assignments (BE-61/D3): a quoted
    // literal, an env-style value (anything but a whole reference), or a
    // code-style value that is not recognisably code.
    [QUOTED_ASSIGNMENT, `$1$2$3${S}`],
    [ENV_ASSIGNMENT, `$1$2${S}`],
    [SPACED_ENV_ASSIGNMENT, `$1$2${S}`],
    [EXPORT_ASSIGNMENT, `$1$2${S}`],
    [GLUED_KEY_ASSIGNMENT, `$1$2${S}`],
    [PASSWORD_ASSIGNMENT, `$1$2${S}`],
    [CODE_ASSIGNMENT, `$1$2${S}`],
  ];
}

/**
 * Remove every `<private>…</private>` block (BE-61/D4). An unclosed
 * `<private>` hides everything after it: the author meant to hide something
 * and we cannot tell where it ends.
 */
export function stripPrivate(text: string, marker = ""): string {
  return text.replace(/<private\s*>[\s\S]*?(?:<\/private\s*>|$)/gi, marker);
}

/** Turn each letter outside a `[...]` class into `[xX]`. */
function anyCase(pattern: string): string {
  let out = "";
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i] as string;
    if (c === "\\") {
      out += c + (pattern[i + 1] ?? "");
      i++;
    } else if (inClass) {
      if (c === "]") inClass = false;
      out += c;
    } else if (c === "[") {
      inClass = true;
      out += c;
    } else if (/[a-z]/i.test(c)) {
      out += `[${c.toLowerCase()}${c.toUpperCase()}]`;
    } else {
      out += c;
    }
  }
  return out;
}
