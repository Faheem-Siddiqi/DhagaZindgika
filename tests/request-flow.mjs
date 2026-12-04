import assert from 'node:assert/strict';
import { randomUUID, createHmac } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
if(process.env.NEXT_PUBLIC_USE_EMULATORS!=='true')throw Error('Local emulator tests only');
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
const app=initializeApp({projectId:'demo-dhaga'}), db=getFirestore(app), auth=getAuth(app);
const records=[], users=[];
const digest=(value)=>createHmac('sha256',process.env.RECOVERY_PEPPER).update(value).digest('hex');
async function identity(method,data){const response=await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:${method}?key=demo-key`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const body=await response.json();assert.ok(response.ok,'Test identity failed');return body;}
async function call(type,data={},token){const response=await fetch('http://127.0.0.1:3000/api/action',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify({type,...data})});return {status:response.status,...await response.json()};}
try{
 const directory=await call('directory');
 const person=directory.people.find(p=>p.fullName==='Faheem Siddiqi');assert.ok(person);assert.equal(person.designation,'HRO');
 const suffix=randomUUID().slice(0,8).toUpperCase();
 for(let index=0;index<2;index++){
  const guest=await identity('signUp',{returnSecureToken:true});users.push(guest.localId);
  const employeeCode=`QA-${suffix}-${index}`, whatsapp='+923001234567';
  const result=await call('create',{text:'Automated local request-flow verification.',employeeCode,whatsapp,recipientId:person.id,category:'Workplace concern'},guest.idToken);
  assert.equal(result.status,200,JSON.stringify(result));records.push({...result,guest,employeeCode,whatsapp});
  assert.match(result.code,/^[A-Z0-9]{6}$/);assert.match(result.code,/[A-Z]/);assert.match(result.code,/[0-9]/);
  assert.equal(result.ticketNumber,undefined);
  const saved=(await db.doc('conversations/'+result.id).get()).data();assert.equal(saved.category,'Workplace concern');
 }

 const queue=await call('queue',{id:records[1].id},records[1].guest.idToken);assert.equal(queue.status,200);assert.ok(queue.position>=2);assert.equal(queue.ticketNumber,null);
 const first=records[0];
 const tracked=await call('track',{code:first.code.toLowerCase(),employeeCode:first.employeeCode,whatsapp:first.whatsapp});
 assert.equal(tracked.status,200);assert.equal(tracked.ticketNumber,null);
 assert.ok(!tracked.token && !tracked.id && !tracked.employeeCode && !tracked.whatsapp && !tracked.messages);
 first.trackingToken=tracked.trackingToken;
 const trackingStatus=await call('trackingStatus',{trackingToken:tracked.trackingToken});
 assert.equal(trackingStatus.requestStatus,'pending');assert.ok(!trackingStatus.id && !trackingStatus.token);
 assert.equal((await call('recover',{code:first.code,ticketNumber:first.ticketNumber,employeeCode:first.employeeCode,whatsapp:first.whatsapp})).status,400);

 assert.equal((await call('recover',{code:first.code,employeeCode:'WRONG',whatsapp:first.whatsapp})).status,400);
 assert.equal((await call('track',{code:first.code,employeeCode:first.employeeCode,whatsapp:'+923009999999'})).status,400);
 assert.equal((await call('queue',{id:first.id},records[1].guest.idToken)).status,400);
 const reviewer=await auth.createUser({email:`qa-${suffix.toLowerCase()}@example.invalid`,password:'TestOnlyPassword123!'});users.push(reviewer.uid);
 await db.doc('staff/'+reviewer.uid).set({role:'admin',active:true,mustChangePassword:false,fullName:'Local QA reviewer'});
 const login=await identity('signInWithCustomToken',{token:await auth.createCustomToken(reviewer.uid),returnSecureToken:true});
 for(const item of records)await db.doc('conversations/'+item.id).update({participantIds:FieldValue.arrayUnion(reviewer.uid)});
 assert.equal((await call('status',{id:first.id,status:'accepted',remarks:'Local test acceptance.'},login.idToken)).status,200);
 assert.equal((await db.doc('conversations/'+first.id).get()).data().status,'accepted');
 first.ticketNumber=(await db.doc('conversations/'+first.id).get()).data().ticketNumber;assert.ok(first.ticketNumber>0);
 const progress=await call('availability',{recipientId:person.id});
 assert.deepEqual(Object.keys(progress).sort(),['active','latestOpenedTicket','status','waiting'].sort());
 assert.equal(progress.latestOpenedTicket,first.ticketNumber);
 const updatedTracking=await call('trackingStatus',{trackingToken:first.trackingToken});assert.equal(updatedTracking.requestStatus,'accepted');assert.ok(!updatedTracking.token && !updatedTracking.id);
 const secondQueue=await call('queue',{id:records[1].id},records[1].guest.idToken);
 assert.ok(secondQueue.position < queue.position);
 const acceptedRecovery=await call('recover',{code:first.code,employeeCode:first.employeeCode});
 assert.equal(acceptedRecovery.id,first.id);
 const resumed=await identity('signInWithCustomToken',{token:acceptedRecovery.token,returnSecureToken:true});
 assert.equal((await auth.verifyIdToken(resumed.idToken)).uid,first.guest.localId);
 assert.equal((await call("session",{},resumed.idToken)).id,first.id);
 const duplicateGuest=await identity('signUp',{returnSecureToken:true});users.push(duplicateGuest.localId);
 const duplicate=await call('create',{text:'Duplicate test.',employeeCode:first.employeeCode,whatsapp:first.whatsapp,recipientId:person.id},duplicateGuest.idToken);
 assert.equal(duplicate.status,400);assert.ok(duplicate.error.includes('existing request'));

 assert.equal((await call('status',{id:records[1].id,status:'declined',remarks:'Local test rejection.'},login.idToken)).status,200);
 assert.equal((await db.doc('conversations/'+records[1].id).get()).data().status,'declined');
 assert.equal((await db.doc('conversations/'+records[1].id).get()).data().ticketNumber,undefined);
 console.log('PASS: directory, categories, six-character tokens, tickets assigned only on acceptance, queue position, recovery, access control, acceptance, rejection, private queue progress, accepted-chat recovery and duplicate prevention.');
}finally{
 for(const item of records){if(item.trackingToken)await db.doc('trackingSessions/'+digest(item.trackingToken)).delete();await db.recursiveDelete(db.doc('conversations/'+item.id));await db.doc('recovery/'+digest(item.code)).delete();await db.doc('guestSessions/'+item.guest.localId).delete();await db.doc('employeeRequests/'+digest(item.employeeCode)).delete();}
 for(const uid of users){await db.doc('staff/'+uid).delete();await auth.deleteUser(uid).catch(()=>{});}
 await db.terminate();await deleteApp(app);
}

