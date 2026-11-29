import { describe, expect, it } from 'vitest';
import { REDACTION_GLYPH, redactSensitiveText } from './privacy';

describe('Eyes-Only Privacy Redaction Engine', () => {
  it('masks currency amounts, rollback tokens, and wire numbers with typographic dots', () => {
    const text =
      'Lock $48,000 tranche, wire ending 8842, rollback rbk_9941x, wallet 0x9fA12b88c012.';
    const res = redactSensitiveText(text, true);

    expect(res.redactedCount).toBe(4);
    expect(res.text).not.toContain('$48,000');
    expect(res.text).not.toContain('8842');
    expect(res.text).not.toContain('rbk_9941x');
    expect(res.text).not.toContain('0x9fA12b88c012');
    expect(res.text).toContain(`ending ${REDACTION_GLYPH}`);
  });

  it('masks OTP codes, phone numbers, and API keys', () => {
    const text = 'Use OTP 492018 or call +1 415-555-0199 with key sk-proj_99112233aa.';
    const res = redactSensitiveText(text, true);

    expect(res.redactedCount).toBe(3);
    expect(res.text).not.toContain('492018');
    expect(res.text).not.toContain('415-555-0199');
    expect(res.text).not.toContain('sk-proj_99112233aa');
  });

  it('returns original text untouched when Eyes-Only mask is unlocked', () => {
    const raw = 'Confirmed $125,000 annual MSA for Acme.';
    const res = redactSensitiveText(raw, false);

    expect(res.redactedCount).toBe(0);
    expect(res.text).toBe(raw);
  });
});
