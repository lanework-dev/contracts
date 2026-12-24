// Made-up samples for the secret rules in `patterns.ts`, both ways:
// text that must be redacted and ordinary text that must come through
// unchanged (BE-61). One plain table with no imports: the desktop, the API
// and this package all test against the same rows.
//
// NOTE: Every fake secret is joined from pieces at run time, so this file
// never holds a string a secret scanner (or the hook's own WIP check)
// mistakes for a real key.

export interface RedactSample {
  label: string;
  /** The text as it would appear on its own. */
  text: string;
  /** True when `redact()` must change it, false when it must not. */
  redacted: boolean;
  /** For a redacted row: the part that must be gone from the output. */
  secret?: string;
  /** True when the sample was already caught before BE-61. */
  before?: boolean;
}

const fill = (n: number, c = "a") => c.repeat(n);
const join = (...parts: string[]) => parts.join("");

/** A row for a bare token: the token is the whole text and the secret. */
const token = (label: string, value: string, before = false): RedactSample => ({
  label,
  text: value,
  redacted: true,
  secret: value,
  before,
});
/** A row for a secret inside a longer line. */
const inLine = (
  label: string,
  text: string,
  secret: string,
  before = false,
): RedactSample => ({ label, text, redacted: true, secret, before });
/** A row of ordinary text that must not change. */
const plain = (label: string, text: string): RedactSample => ({
  label,
  text,
  redacted: false,
});

export const REDACT_SAMPLES: RedactSample[] = [
  // Missed before BE-61.
  token("SendGrid key", join("SG", ".", fill(22, "s"), ".", fill(43, "t"))),
  token("Vercel token", join("vc", "p_", fill(24, "v"))),
  token(
    "Supabase access token",
    join("sb", "p_", "0123456789abcdef0123456789"),
  ),
  token("Supabase secret key", join("sb_", "secret_", fill(30, "s"))),
  token("Cloudflare token", join("cf", "ut_", fill(40, "c"))),
  token("Linear key", join("lin_", "api_", fill(40, "l"))),
  token("Notion token", join("sec", "ret_", fill(43, "n"))),
  token("Groq key", join("gs", "k_", fill(52, "g"))),
  token("Docker Hub token", join("dckr_", "pat_", fill(27, "d"))),
  token("DigitalOcean token", join("do", "p_v1_", fill(64, "0"))),
  token("Telegram bot token", join("123456789", ":", fill(35, "T"))),
  inLine(
    "Discord webhook URL",
    join(
      "https://discord.com/api/webhooks/",
      "123456789012345678",
      "/",
      fill(60, "d"),
    ),
    join("123456789012345678", "/", fill(60, "d")),
  ),
  inLine(
    "Cookie header",
    join("Cookie: ", "session=abc123def456ghi789", "; theme=dark"),
    "abc123def456ghi789",
  ),
  inLine("DB_PWD assignment", join("DB_PWD=", "Zx9kQ2mV7pL3"), "Zx9kQ2mV7pL3"),

  // Caught before BE-61: must stay caught.
  token("GitHub PAT", join("gh", "p_", fill(36)), true),
  token("Anthropic key", join("sk", "-ant-", "api03-", fill(40)), true),
  token("AWS access key id", join("AK", "IA", fill(16, "A")), true),
  inLine(
    "API_KEY assignment",
    join("API_KEY=", "longvalue1234"),
    "longvalue1234",
    true,
  ),
  inLine(
    "quoted JSON secret",
    join('"client_secret": "', "abcdef123", '"'),
    "abcdef123",
    true,
  ),
  inLine(
    "DB_PASSWORD assignment",
    join("DB_PASSWORD=", "longvalue1"),
    "longvalue1",
    true,
  ),

  // Passwords the first BE-61 narrowing let through (review): plain words,
  // short values, dots, `$` and brackets. HEAD caught all but `DB_PASS`.
  inLine(
    "a plain-word password",
    join("DB_PASSWORD=", "correcthorsebattery"),
    "correcthorsebattery",
    true,
  ),
  inLine(
    "a capitalised password",
    join("DB_PASSWORD=", "CorrectHorse"),
    "CorrectHorse",
    true,
  ),
  inLine("a short password", join("DB_PASSWORD=", "abc123"), "abc123", true),
  inLine(
    "a passphrase with dashes",
    join("SECRET=", "correct-horse-battery-staple"),
    "correct-horse-battery-staple",
    true,
  ),
  inLine(
    "a default password",
    join("POSTGRES_PASSWORD=", "postgres"),
    "=postgres",
    true,
  ),
  inLine(
    "a password with dots",
    join("ADMIN_PASSWORD=", "my.secret.pass99"),
    "my.secret.pass99",
    true,
  ),
  inLine(
    "a password with dots and digits",
    join("DB_PASSWORD=", "Tr0ub4dor.and3x"),
    "Tr0ub4dor.and3x",
    true,
  ),
  inLine(
    "a password starting with $",
    join("DB_PASSWORD=", "$ecret99pass"),
    "$ecret99pass",
    true,
  ),
  inLine(
    "an exported password with brackets",
    join("export DB_PASSWORD=", "p@ss(word)1234"),
    "p@ss(word)1234",
    true,
  ),
  inLine(
    "a letters-only API key",
    join("API_KEY=", "abcdefghijklmnop"),
    "abcdefghijklmnop",
    true,
  ),
  inLine(
    "a digits-only API token",
    join("API_TOKEN=", "1234567890123456"),
    "1234567890123456",
    true,
  ),
  inLine(
    "a YAML password",
    join("password: ", "correcthorsebattery"),
    "correcthorsebattery",
    true,
  ),
  inLine(
    "a DB_PASS assignment",
    join("DB_PASS=", "hunter2secret99"),
    "hunter2secret99",
  ),

  inLine(
    "a capitalised password with digits",
    join("password: ", "CorrectHorse99"),
    "CorrectHorse99",
    true,
  ),
  inLine(
    "a password like a type name",
    join("password: ", "Password123"),
    "Password123",
    true,
  ),
  inLine(
    "a camelCase password with digits",
    join("password: ", "hunterTwo22"),
    "hunterTwo22",
    true,
  ),
  inLine(
    "a digits-only password",
    join("password: ", "12345678"),
    "12345678",
    true,
  ),
  inLine(
    "a dotted password",
    join("password: ", "my.secret.pass99"),
    "my.secret.pass99",
    true,
  ),
  inLine(
    "a password starting with a dollar",
    join("password: ", "$", "ecret99"),
    join("$", "ecret99"),
    true,
  ),
  inLine(
    "a glued password assignment",
    join("password=", "Summer2024"),
    "Summer2024",
    true,
  ),
  inLine(
    "a spaced password assignment",
    join("password = ", "Summer2024"),
    "Summer2024",
    true,
  ),
  inLine(
    "a mixed-case token",
    join("token=", "abcDEF123456"),
    "abcDEF123456",
    true,
  ),
  inLine(
    "a compose DB_PASSWORD",
    join("DB_PASSWORD: ", "Summer2024"),
    "Summer2024",
    true,
  ),
  inLine(
    "a compose POSTGRES_PASSWORD",
    join("POSTGRES_PASSWORD: ", "Postgres1"),
    "Postgres1",
    true,
  ),
  inLine(
    "a default inside a reference",
    join("DB_PASSWORD=", "$", "{X:-hunter2}"),
    join("$", "{X:-hunter2}"),
    true,
  ),
  inLine(
    "a long mixed-case key glued to =",
    join("apiKey=", "AbCdEfGhIjKlMnOpQrStUvWx"),
    "AbCdEfGhIjKlMnOpQrStUvWx",
    true,
  ),

  // Ordinary code and prose: no change.
  plain("token from a call", "const token = getToken();"),
  plain("a limit named maxTokens", "maxTokens: 200000,"),
  plain("a password type", "password: string;"),
  plain("a zod schema", "apiKey: z.string(),"),
  plain("a member access", "const apiKey = config.apiKey;"),
  plain("an env reference", "export TOKEN=$GITHUB_TOKEN"),
  plain("a command substitution", "SECRET=$(cat secret.txt)"),
  plain("an optional type", "token?: string | null;"),
  plain("a plain number", "tokenCount = 1048576"),
  plain("prose about a token", "the auth flow and the token refresh"),
  plain("a SKU is not a key", "SKU-12345 and key-value pairs"),
  plain("a clock is not a bot token", "at 12:34:56 on 2026-12-24"),
  plain("a typed array", "token: Uint8Array;"),
  plain("a camelCase variable", "const token = accessToken;"),
  plain("BYPASS is not PASS", "BYPASS=1 COMPASS=north PASSED=true"),
  plain(
    "an exported reference",
    join("export DB_PASSWORD=", "$", "{DB_PASSWORD}"),
  ),
  plain("a generic type", "token: Promise<string>"),
  plain("a union type", "token: string | null"),
  plain("a counting call", "tokens = countTokens(x)"),
  plain("a member access named secret", "const secretName = props.name"),
  plain("a token limit", "tokenLimit=5000"),
  plain("an object type", "type Token = { id: string }"),
  plain("an array literal", "const secrets = [first, second];"),
];
