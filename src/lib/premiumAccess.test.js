import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
const sql = readFileSync(new URL('../../drizzle/migrations/0000_protect_premium_fields.sql', import.meta.url), 'utf8');
describe('cross-device premium', () => {
  test('signed-in users cannot set Premium on their own profile', () => {
    expect(sql).toContain("current_user NOT IN ('service_role'");
    expect(sql).toContain('NEW.is_premium IS DISTINCT FROM OLD.is_premium');
  });
});
