import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateRequestToken } from '../lib/request-token.ts';

test('private tokens contain six unambiguous characters with letters and digits', () => {
  const tokens = Array.from({ length: 1000 }, generateRequestToken);
  for (const token of tokens) {
    assert.match(token, /^[A-HJ-NP-Z2-9]{6}$/);
    assert.match(token, /[A-Z]/);
    assert.match(token, /[2-9]/);
  }
  assert.ok(new Set(tokens).size > 990);
});
