import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emailTemplate } from '../lib/email-template.ts';

test('branded emails include a clear CTA, readable fallback and escaped content', () => {
  const output = emailTemplate({ heading: '<Private update>', message: 'Read & reply', button: 'Open conversation', url: 'https://dhaga.example/staff?chat=123&view=new', note: 'Sign in to read your message.' });
  assert.ok(output.html.includes('&lt;Private update&gt;'));
  assert.ok(output.html.includes('Read &amp; reply'));
  assert.ok(output.html.includes('>Open conversation</a>'));
  assert.ok(output.text.includes('https://dhaga.example/staff?chat=123&view=new'));
  assert.ok(!output.html.includes('Secure Portal'));
  assert.throws(() => emailTemplate({ heading: 'Test', message: 'Test', button: 'Test', url: 'javascript:alert(1)', note: 'Test' }));
});
