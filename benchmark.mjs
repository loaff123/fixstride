import {solve,baselines} from './core.mjs'
import {cpus} from 'node:os'
import assert from 'node:assert/strict'
const seed=701239
let s=seed
const pick=n=>Math.floor(n*((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296))
function track(n){
  let x=0,y=0,t=0
  const cap=500+pick(5001)
  const fixes=Array.from({length:n},()=>{
    const dt=3+pick(28)
    t+=dt
    x+=pick(3*dt+1)
    y+=pick(4*dt+1)-2*dt
    return [t,x+pick(41)-20,y+pick(41)-20,pick(26)]
  })
  return {fixes,cap}
}
const jobs=Array.from({length:600},()=>track(3+pick(28)))
const ms=[0,0],fixtures={}
for(const j of jobs.slice(0,15)){solve(j);baselines(j)}
const rows=jobs.map((job,i)=>{
  const out=[]
  for(let j=0;j<2;j++){
    const k=(i+j)%2,t=performance.now()
    out[k]=k?solve(job):baselines(job)
    ms[k]+=performance.now()-t
  }
  const [{adjacent,pair,centre},{status,lower,upper}]=out
  assert(pair<=upper/1e6+1e-9&&centre>=lower/1e6-1e-9)
  const cap=job.cap/1000
  if(status==='fail'&&pair<cap)fixtures.pairMiss??={i,job}
  if(status==='pass'&&centre>cap)fixtures.centreAlarm??={i,job}
  return [centre,adjacent,pair,cap,lower,upper,status]
})
const stress=['random','overlap','mixed'].map(kind=>{
  let job=track(200)
  if(kind==='overlap')job.fixes.forEach(f=>f[3]=10000)
  if(kind==='mixed')job.fixes.forEach((f,i)=>{f[3]=i%3?f[3]:0})
  const start=performance.now(),r=solve(job)
  const ms=performance.now()-start
  assert(ms<5000)
  return {kind,ms,lower:r.lower,upper:r.upper}
})
const count=f=>rows.filter(f).length
const summary={jointPass:count(r=>r[6]==='pass'),jointFail:count(r=>r[6]==='fail'),open:count(r=>r[6]==='open'),
  centreExceeds:count(r=>r[0]>r[3]),centreAlarmOnFeasible:count(r=>r[0]>r[3]&&r[6]==='pass'),
  adjacentExcludes:count(r=>r[1]>r[3]),pairExcludes:count(r=>r[2]>r[3]),
  missedByPairs:count(r=>r[2]<=r[3]&&r[6]==='fail')}
const rssKiB=process.resourceUsage().maxRSS
assert(rssKiB<384*1024)
console.log(JSON.stringify({seed,node:process.version,cpu:cpus()[0].model,summary,fixtures,ms,stress,rssKiB,rows}))
