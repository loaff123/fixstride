import {validate,solve} from './core.mjs'

export function strictJSON(text){
  const data=JSON.parse(text)
  const compact=text.replace(/"(?:\\.|[^"\\])*"|[ \r\n\t]+/g,s=>s[0]==='"'?JSON.stringify(JSON.parse(s)):'')
  if(compact!==JSON.stringify(data))throw Error('JSON')
  return data
}
export function speed(limit){
  if(!/^\d{1,7}(\.\d{1,3})?$/.test(limit))throw Error('m/s')
  const cap=Math.round(Number(limit)*1000)
  if(cap>1e9)throw Error('m/s')
  return cap
}
export function parse(text,limit){
  const cap=speed(limit)
  const lines=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n')
  const fix=lines.map((line,i)=>{
    const parts=line.split(/[,\t]/).map(s=>s.trim())
    if(parts.length!==4||parts.some(s=>! /^-?\d{1,6}$/.test(s)))throw Error('#'+(i+1))
    return parts.map(v=>Number(v)||0)
  })
  const job={fixes:fix,cap}
  validate(job)
  return job
}
export function omit(job,index){
  const fixes=validate(job)
  if(fixes.length<3||!Number.isInteger(index)||index<0||index>=fixes.length)throw Error('index')
  return {...job,fixes:fixes.filter((_,i)=>i!==index)}
}
export function scan(job){
  if(validate(job).length===2)return []
  return job.fixes.map((_,i)=>{
    const {lower,upper,status}=solve(omit(job,i))
    return [i+1,lower,upper,status]
  })
}
export function csv(job,result){
  return 'seconds,centre_x_m,centre_y_m,radius_m,witness_x_nm,witness_y_nm,leg_speed_m_s,cap_mm_s,status,lower_um_s,upper_um_s\r\n'+job.fixes.map((row,i)=>{
    const [x,y]=result.points[i],last=result.points[i-1]
    const v=i?Math.hypot(x-last[0],y-last[1])/1e9/(row[0]-job.fixes[i-1][0]):null
    return [...row,x,y,v===null?'':v.toFixed(9),job.cap,result.status,result.lower,result.upper].join(',')+'\r\n'
  }).join('')
}
