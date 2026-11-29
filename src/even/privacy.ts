export interface RedactionMatch {
  kind: 'currency' | 'secret' | 'account' | 'hex' | 'phone';
  original: string;
}

export interface RedactionResult {
  text: string;
  redactedCount: number;
  matches: RedactionMatch[];
}

export const REDACTION_GLYPH = '••••';

const REDACTION_RULES: Array<{ kind: RedactionMatch['kind']; pattern: RegExp }> = [
  // API tokens, rollback tokens, GitHub/OpenAI/Telegram-like secrets
  {
    kind: 'secret',
    pattern: /\b(?:sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{10,}|rbk_[A-Za-z0-9_-]{4,}|bot\d{5,}:[A-Za-z0-9_-]{10,}|tok_[A-Za-z0-9_-]{6,})\b/g,
  },
  // Currency figures like $48,000, $14.2M, €12,500, £90k, 250k USD
  {
    kind: 'currency',
    pattern: /(?:[$€£¥]\s?\d[\d,]*(?:\.\d+)?(?:\s?[KMBkmb])?|\b\d[\d,]*(?:\.\d+)?[KMBkmb]?\s?(?:USD|EUR|GBP|USDC|USDT)\b)/g,
  },
  // Hex wallet / commit hashes (0x... >= 6 chars)
  {
    kind: 'hex',
    pattern: /\b0x[a-fA-F0-9]{6,}\b/g,
  },
  // Wire / account / OTP last-4 phrases like "ending 8842", "acct 8842", "OTP 492018", "code 883104"
  {
    kind: 'account',
    pattern: /\b(?:ending|acct|wire|otp|code|pin)\s+#?\d{4,8}\b/gi,
  },
  // International or dashed phone numbers
  {
    kind: 'phone',
    pattern: /(?:\+\d{1,3}[\s-]?)?(?:\(\d{3}\)|\d{3})[\s-]\d{3}[\s-]\d{4}\b/g,
  },
];

/**
 * Deterministically masks sensitive financial, credential, and identity fragments
 * with sleek typographic dots (`••••`) for Even G2 Eyes-Only Privacy mode.
 */
export function redactSensitiveText(input: string, masked: boolean): RedactionResult {
  if (!masked || !input) {
    return { text: input, redactedCount: 0, matches: [] };
  }

  let output = input;
  const matches: RedactionMatch[] = [];

  for (const rule of REDACTION_RULES) {
    output = output.replace(rule.pattern, (match) => {
      matches.push({ kind: rule.kind, original: match });
      if (rule.kind === 'account') {
        const prefix = match.split(/\s+/)[0];
        return `${prefix} ${REDACTION_GLYPH}`;
      }
      return REDACTION_GLYPH;
    });
  }

  return {
    text: output,
    redactedCount: matches.length,
    matches,
  };
}
