import {readFileSync,statSync} from 'node:fs'
import {solve,baselines} from './core.mjs'
import {csv,omit,scan,strictJSON} from './formats.mjs'
import demo from './examples/bend.json' with {type:'json'}
const [cmd,path,arg,...rest]=process.argv.slice(2)
try{
  if(rest.length||!['demo','plan','scan','csv'].includes(cmd)||cmd==='demo'&&path||arg&&cmd!=='plan')throw Error('demo | plan file.json [omit-row] | scan file.json | csv file.json')
  if(cmd!=='demo'&&(!path||statSync(path).size>1048576))throw Error('file missing or >1 MiB')
  let job=cmd==='demo'?demo:strictJSON(new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(path)))
  if(arg!==undefined){
    if(!/^[1-9]\d*$/.test(arg))throw Error('row')
    job=omit(job,Number(arg)-1)
  }
  const result=solve(job)
  if(cmd==='demo'){
    const b=baselines(job)
    console.log('Centres',b.centre,'· all pairs',b.pair,'· cap',job.cap/1000,'m/s')
    console.log('Joint',result.lower/1e6,'to',result.upper/1e6,'m/s',result.status)
    console.log('Omit #4',solve(omit(job,3)).status)
  }else if(cmd==='scan')console.log(JSON.stringify(scan(job)))
  else if(cmd==='plan')console.log(JSON.stringify({job,result}))
  else process.stdout.write(csv(job,result))
}catch(e){console.error(e.message);process.exitCode=1}
