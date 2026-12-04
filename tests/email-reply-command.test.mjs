import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReplyCommand, hasTrustedSenderAuthentication } from '../lib/email-reply-command.ts';

test('only an explicit first-line command with remarks can review a request', () => {
  assert.deepEqual(parseReplyCommand('ACCEPT: I can help.\n\nOn Monday, someone wrote:\n> DECLINE: old text'), { status: 'accepted', remarks: 'I can help.' });
  assert.deepEqual(parseReplyCommand('decline: Please contact the other care provider.'), { status: 'declined', remarks: 'Please contact the other care provider.' });
  assert.deepEqual(parseReplyCommand('REJECT - Not available today.'), { status: 'declined', remarks: 'Not available today.' });
  assert.deepEqual(parseReplyCommand('ACCEPT'), { status: 'accepted', remarks: '' });
  assert.deepEqual(parseReplyCommand('ACCEPT:'), { status: 'accepted', remarks: '' });
  for (const text of ['DECLINE:', 'Thanks\n> ACCEPT: quoted', 'On Monday wrote:\nACCEPT: old', 'ACCEPT: yes\nDECLINE: no', 'ACCEPT: ' + 'x'.repeat(2001)]) assert.throws(() => parseReplyCommand(text));
});

test('sender authentication must come from the trusted receiver and align with the sender', () => {
  assert.equal(hasTrustedSenderAuthentication('Authentication-Results: mx.google.com; dkim=pass; dmarc=pass header.from=yahoo.com', 'care@yahoo.com', 'mx.google.com'), true);
  for (const value of ['', 'untrusted.example; dmarc=pass header.from=yahoo.com', 'mx.google.com; dmarc=fail header.from=yahoo.com', 'mx.google.com; dmarc=pass header.from=attacker.com']) assert.equal(hasTrustedSenderAuthentication(value, 'care@yahoo.com', 'mx.google.com'), false);
});
