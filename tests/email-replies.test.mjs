import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';

test('email decisions enforce identity, authorization, expiry, single use and competing reviewers', async () => {
  assert.equal(process.env.NEXT_PUBLIC_USE_EMULATORS, 'true', 'This test only uses local emulators');
  process.env.EMAIL_REPLIES_ENABLED = 'true';
  process.env.EMAIL_REPLY_ADDRESS = 'requests@gmail.com';
  const { adminAuth, adminDb } = await import('../lib/admin.ts');
  const { digest } = await import('../lib/security.ts');
  const { createReplyAction, applyEmailReply } = await import('../lib/email-reply-actions.ts');
  const { reviewRequest } = await import('../lib/request-decision.ts');
  const suffix = randomUUID();
  const queueKey = 'email-test-' + suffix;
  const people = [], requests = [], actions = [];
  const authResult = 'Authentication-Results: mx.google.com; dkim=pass; dmarc=pass header.from=example.com';
  async function makeRequest() {
    const ref = adminDb.collection('conversations').doc();
    const employeeCode = 'EMAIL-QA-' + ref.id;
    await ref.set({ queueKey, guestId: 'qa-guest-' + suffix, employeeCode, participantIds: people.slice(0,2).map(p => p.uid), status: 'pending', guestUnread: 0, doctorUnread: 1 });
    await adminDb.doc('employeeRequests/' + digest(employeeCode)).set({ conversationId: ref.id, status: 'pending' });
    requests.push({ ref, employeeCode });
    return ref;
  }
  async function authorization(ref, person) {
    const recipient = await createReplyAction(ref.id, person.uid, person.email);
    const token = /\+d-([a-f0-9]{30})@/.exec(recipient)[1];
    actions.push(token);
    return { recipient, sender: person.email, authenticationResult: authResult };
  }
  try {
    for (let index=0;index<3;index++) {
      const person = await adminAuth.createUser({ email: `care-${index}-${suffix}@example.com`, password: 'TestOnlyPassword123!' });
      people.push(person);
      await adminDb.doc('staff/' + person.uid).set({ active: true, role: 'admin', fullName: `QA reviewer ${index}`, mustChangePassword: false });
    }
    const ref = await makeRequest();
    const first = await authorization(ref, people[0]);
    const second = await authorization(ref, people[1]);
    assert.equal((await applyEmailReply({ ...first, sender: people[2].email, text: 'ACCEPT: spoofed' })).kind, 'ignored');
    assert.equal((await applyEmailReply({ ...first, authenticationResult: 'mx.google.com; dmarc=fail header.from=example.com', text: 'ACCEPT: spoofed' })).kind, 'ignored');
    assert.equal((await applyEmailReply({ ...first, text: 'DECLINE:' })).kind, 'feedback');
    assert.equal((await ref.get()).data().status, 'pending');
    const unrelated = await authorization(ref, people[2]);
    await applyEmailReply({ ...unrelated, text: 'ACCEPT: not assigned' });
    assert.equal((await ref.get()).data().status, 'pending');
    await Promise.all([
      applyEmailReply({ ...first, text: 'ACCEPT: I can support this request.' }),
      applyEmailReply({ ...second, text: 'DECLINE: I am unavailable today.' }),
    ]);
    const saved = (await ref.get()).data();
    assert.ok(['accepted','declined'].includes(saved.status));
    assert.equal(saved.decisionSource, 'email');
    assert.equal(saved.guestUnread, 1);
    if(saved.status==='accepted')assert.ok(saved.ticketNumber>0);else assert.equal(saved.ticketNumber,undefined);
    assert.deepEqual(saved.participantIds, [saved.doctorId]);
    assert.ok(saved.remarks.length > 0);
    await applyEmailReply({ ...(saved.doctorId === people[0].uid ? first : second), text: saved.status === 'accepted' ? 'DECLINE: change later' : 'ACCEPT: change later' });
    assert.equal((await ref.get()).data().status, saved.status);
    assert.equal((await ref.get()).data().guestUnread, 1);
    const pending = await makeRequest();
    const expired = await authorization(pending, people[0]);
    await adminDb.doc('emailReplyActions/' + digest(actions.at(-1))).update({ expiresAt: Timestamp.fromMillis(Date.now()-1) });
    await applyEmailReply({ ...expired, text: 'ACCEPT: expired' });
    assert.equal((await pending.get()).data().status, 'pending');
    const disabled = await authorization(pending, people[0]);
    await adminAuth.updateUser(people[0].uid, { disabled: true });
    await applyEmailReply({ ...disabled, text: 'ACCEPT: disabled account' });
    assert.equal((await pending.get()).data().status, 'pending');
    await adminAuth.updateUser(people[0].uid, { disabled: false });
    await reviewRequest({ id: pending.id, reviewerId: people[0].uid, status: 'accepted', remarks: 'Reviewed on the platform.' });
    assert.equal((await pending.get()).data().decisionSource, 'platform');
    const acceptedTicket=(await pending.get()).data().ticketNumber;assert.ok(acceptedTicket>0);
    const another=await makeRequest();await reviewRequest({id:another.id,reviewerId:people[0].uid,status:'accepted',remarks:'Another accepted request.'});
    assert.equal((await another.get()).data().ticketNumber,acceptedTicket+1);
    const identity = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: await adminAuth.createCustomToken(people[0].uid), returnSecureToken: true }) });
    const { idToken } = await identity.json();
    const platformResponse = await fetch((process.env.TEST_BASE_URL || 'http://127.0.0.1:3000') + '/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` }, body: JSON.stringify({ type: 'status', id: pending.id, status: 'completed', remarks: 'Completed through the platform API.' }) });
    assert.equal(platformResponse.status, 200);
    assert.equal((await pending.get()).data().status, 'completed');
  } finally {
    for (const item of requests) { await adminDb.recursiveDelete(item.ref); await adminDb.doc('employeeRequests/' + digest(item.employeeCode)).delete(); }
    for (const token of actions) await adminDb.doc('emailReplyActions/' + digest(token)).delete();
    for (const person of people) { await adminDb.doc('staff/' + person.uid).delete(); await adminAuth.deleteUser(person.uid); }
    await adminDb.doc('queueCounters/'+queueKey).delete();
    await adminDb.terminate();
  }
});
