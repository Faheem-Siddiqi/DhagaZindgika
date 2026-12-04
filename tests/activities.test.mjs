import {test} from 'node:test';
import assert from 'node:assert/strict';
import {breathingPhase,relaxationPhase,clock,durations} from '../lib/activities.ts';

test('box breathing follows equal inhale, hold, exhale and hold phases',()=>{
  assert.deepEqual(breathingPhase(0),{phase:0,remaining:4,cycle:1});
  assert.deepEqual(breathingPhase(3.9),{phase:0,remaining:1,cycle:1});
  assert.equal(breathingPhase(4).phase,1);
  assert.equal(breathingPhase(8).phase,2);
  assert.equal(breathingPhase(12).phase,3);
  assert.deepEqual(breathingPhase(16),{phase:0,remaining:4,cycle:2});
  assert.equal(breathingPhase(127).cycle,8);
  assert.equal(breathingPhase(2,2).phase,1);
  assert.equal(breathingPhase(8,2).cycle,2);
});
test('muscle guidance releases after five seconds and ends in a resting phase',()=>{
  assert.deepEqual(relaxationPhase(0),{group:0,tense:true});
  assert.deepEqual(relaxationPhase(5),{group:0,tense:false});
  assert.deepEqual(relaxationPhase(30),{group:1,tense:true});
  assert.deepEqual(relaxationPhase(65),{group:2,tense:false});
  assert.deepEqual(relaxationPhase(90),{group:3,tense:false});
  assert.deepEqual(relaxationPhase(120),{group:3,tense:false});
});
test('the listening session is two minutes and countdown never becomes negative',()=>{
  assert.equal(durations.listening,120);
  assert.equal(clock(120),'2:00');
  assert.equal(clock(59.2),'1:00');
  assert.equal(clock(1),'0:01');
  assert.equal(clock(-2),'0:00');
});
