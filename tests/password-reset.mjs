import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
if (process.env.NEXT_PUBLIC_USE_EMULATORS !== 'true') throw Error('Local emulator tests only');
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
const app = initializeApp({ projectId: 'demo-dhaga' });
const auth = getAuth(app);
const email = `reset-test-${randomUUID().slice(0,8)}@example.invalid`;
const user = await auth.createUser({ email, password: 'OriginalPassword123!' });
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
async function request(email) {
  const response = await fetch(base + '/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'forgotPassword', email }) });
  return { status: response.status, body: await response.json() };
}
async function passwordAction(data) {
  const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=demo-key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  return { status: response.status, body: await response.json() };
}
try {
  const registered = await request(email);
  const missing = await request(`missing-${randomUUID()}@example.invalid`);
  assert.equal(registered.status, 200);
  assert.deepEqual(registered, missing, 'Reset responses must not reveal account existence');
  assert.equal(Object.keys(registered.body).sort().join(','), 'message,ok');
  const codesResponse = await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-dhaga/oobCodes');
  const { oobCodes } = await codesResponse.json();
  const code = oobCodes.filter(item => item.email === email && item.requestType === 'PASSWORD_RESET').at(-1)?.oobCode;
  assert.ok(code, 'Reset action should be created for the registered account');
  assert.equal((await passwordAction({ oobCode: code })).status, 200);
  assert.equal((await passwordAction({ oobCode: code, newPassword: 'NewResetPassword123!' })).status, 200);
  assert.notEqual((await passwordAction({ oobCode: code, newPassword: 'AnotherPassword123!' })).status, 200, 'Reset action must be single-use');
  assert.notEqual((await passwordAction({ oobCode: 'invalid-reset-code' })).status, 200);
  const signIn = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'NewResetPassword123!', returnSecureToken: true }) });
  assert.equal(signIn.status, 200);
  console.log('PASS: private reset responses, reset generation, code verification, password confirmation, single-use protection and new-password sign-in.');
} finally { await auth.deleteUser(user.uid); await deleteApp(app); }
