// `redact()`: the one text filter the checkpoint hook, the desktop's stores
// and the server's checkpoint writes all share (BE-61, BE-39/D2).
//
// NOTE: It is greedy. A false positive costs a word in a summary, a false
// negative puts a key on a server. It still leaves ordinary flags alone:
// `mkdir -p x`, `git log -p` and `ssh -p 2222 h` are not passwords.

import { buildSecretRules, stripPrivate } from "./patterns";

export * from "./patterns";
export * from "./samples";

const RULES = buildSecretRules({
  secret: "[REDACTED]",
  key: "[REDACTED]",
  jwt: "[REDACTED jwt]",
  pemPrefix: "[REDACTED $1]",
});

/**
 * Strip `<private>` blocks first, then anything that looks like a credential.
 */
export function redact(input: string): string {
  return redactSecrets(stripPrivate(input, "[private]"));
}

/**
 * The credential rules alone, without `<private>`: a line of code that
 * mentions `<private>` is not a secret.
 */
export function redactSecrets(input: string): string {
  let out = input;
  for (const [pattern, replacement] of RULES)
    out = out.replace(pattern, replacement);
  return out;
}
