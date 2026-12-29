import test from 'node:test'
import assert from 'node:assert/strict'
import {solve,baselines,validate,status} from './core.mjs'
import {parse,strictJSON,csv,scan,omit} from './formats.mjs'
import job from './examples/bend.json' with {type:'json'}
import edge from './examples/edge.json' with {type:'json'}
import example from './evidence/plan.json' with {type:'json'}
import sample from './evidence/benchmark.json' with {type:'json'}
const result=solve(job)
test('counterexample even to non-adjacent pair tests',()=>{
  assert.deepEqual({job,result},example)
  assert.equal(baselines(job).pair,3)
  assert.equal(result.status,'fail')
  assert(result.lower<=Math.sqrt(13)*1e6&&result.upper>=Math.sqrt(13)*1e6)
  assert(result.upper-result.lower<=5)
})
test('multiple explanations',()=>{
  const rows=scan(job)
  assert.deepEqual(rows.filter(r=>r[3]==='pass').map(r=>r[0]),[4,5])
  assert.equal(solve(omit(job,3)).upper,3000000)
  assert.equal(job.fixes.length,8)
  assert.deepEqual(scan(edge),[])
  assert.throws(()=>omit(edge,0))
})
test('all-pairs miss in benchmark',()=>{
  const j=sample.fixtures.pairMiss.job
  assert(baselines(j).pair<j.cap/1000)
  assert.equal(solve(j).status,'fail')
})
test('centre alarm in benchmark',()=>{
  const j=sample.fixtures.centreAlarm.job
  assert(baselines(j).centre>j.cap/1000)
  assert.equal(solve(j).status,'pass')
})
test('grid limit',()=>assert.equal(solve(edge).status,'open'))
test('cap inclusive',()=>{
  assert.equal(status(0,1000,1),'pass')
  assert.equal(status(1000,1001,1),'open')
  assert.equal(status(1001,1001,1),'fail')
})
for(const [title,fixes,answer] of [
  ['Pythagorean discs',[[0,2,-2,1],[2,5,2,2]],1000000],
  ['tangent',[[0,-3,0,3],[1,3,0,3],[2,0,0,0]],0],
  ['day',[[0,0,0,0],[86400,43200,0,0]],500000],
  ['constant',[[1,0,0,0],[2,0,0,0]],0],
  ['overlap',[[1,0,0,9],[2,3,4,20]],0]
])test(title,()=>{
  const r=solve({cap:1000,fixes})
  assert.equal(r.lower,answer)
  assert.equal(r.upper,answer)
})
test('CSV candidate and failure travel together',()=>{
  const rows=csv(job,result).trim().split('\r\n')
  assert.equal(rows.length,9)
  assert(rows.slice(1).every(r=>r.endsWith(',3200,fail,3605548,3605552')))
})
test('clock translation, axis swap and reflection',()=>{
  const fixes=job.fixes.map(([t,x,y,r])=>[t+5432,4000-y,90000+x,r])
  const r=solve({fixes,cap:job.cap})
  assert(r.lower<=result.upper&&r.upper>=result.lower&&r.upper-r.lower<=5)
})
test('tabular input',()=>assert.deepEqual(parse('0,0,0,1\r\n10\t5\t12\t2\n','1.000'),edge))
for(const [title,value] of Object.entries({time:'1,0,0,0\n1,1,1,1',radius:'0,0,0,-1\n1,0,0,0',fraction:'0,1.5,1,0\n1,1,1,0',empty:'',rows:'1,0,0,1',coordinate:'0,-100001,0,0\n1,0,0,0'}))test('reject '+title,()=>assert.throws(()=>parse(value,'3')))
for(const cap of [-1,0.5,1e9+1,NaN,'3'])test('reject cap '+cap,()=>assert.throws(()=>validate({...job,cap})))
test('reject duplicates and invalid precision',()=>{
  assert.throws(()=>strictJSON('{"cap":12,"cap":13}'))
  assert.throws(()=>strictJSON('{"cap":1.00000000000000001}'))
  assert.throws(()=>parse('0,0,0,0\n1,0,0,1','0.0001'))
})
test('reject excess rows',()=>assert.throws(()=>solve({cap:5,fixes:Array.from({length:201},(_,i)=>[i,i,i,0])})))
