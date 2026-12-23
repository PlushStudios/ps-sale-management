import test from 'node:test';
import assert from 'node:assert/strict';
import {daysIn, hours, move, rangeOf, weekday} from '../../apps/web/src/lib/dates.ts';

test('Weeks start on Monday and cross year ends',()=>{
  assert.deepEqual(rangeOf('Week','2027-01-01'),{from:'2026-12-28',to:'2027-01-03'});
  assert.equal(weekday('2026-12-27'),6);
});
test('Month ranges handle leap February and moving from day 31',()=>{
  assert.deepEqual(rangeOf('Month','2028-02-10'),{from:'2028-02-01',to:'2028-02-29'});
  assert.equal(move('Month','2027-01-31',1),'2027-02-01');
  assert.equal(move('Month','2027-01-31',-1),'2026-12-01');
  assert.equal(daysIn('2026-12-01','2026-12-31').length,31);
});
test('Hours display does not round minutes away',()=>{assert.equal(hours(480),'8 ชม.');assert.equal(hours(495),'8.25 ชม.');});
