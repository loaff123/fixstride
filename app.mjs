import {validate,baselines,solve} from './core.mjs'
import {csv,omit,parse,strictJSON,speed} from './formats.mjs'
const el=id=>document.getElementById(id)
const put=(id,s)=>el(id).textContent=s
let zh=false,original,sample,full,job,result,idx,skipped=false,alternate,token=0
const t=(en,cn)=>zh?cn:en
const num=v=>String(Number(v.toFixed(6)))
const range=r=>num(r.lower/1e6)+(r.lower===r.upper?'':' – '+num(r.upper/1e6))
const label=r=>({pass:t('Feasible','可行'),fail:t('Limit exceeded','限速不成立'),open:t('Unresolved','未判定')})[r.status]
function save(name,s){
  const a=document.createElement('a')
  a.download='fixstride-'+name
  a.href=URL.createObjectURL(new Blob([s],{type:name.endsWith('.csv')?'text/csv':'application/json'}))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function draw(){
  if(!original)return
  const root=el('draw'),w=root.clientWidth,h=root.clientHeight
  if(!w||!h)return
  const f=original.fixes
  const bounds=k=>[Math.min(...f.map(p=>p[k]-p[3])),Math.max(...f.map(p=>p[k]+p[3]))]
  const [l,r]=bounds(1),[b,u]=bounds(2)
  const scale=Math.min((w-60)/Math.max(1,r-l),(h-82)/Math.max(1,u-b))
  const X=x=>w/2+(x-(l+r)/2)*scale,Y=y=>h/2-4-(y-(b+u)/2)*scale
  const poly=(pts,attr)=>'<polyline fill="none" '+attr+' points="'+pts.map(([x,y])=>X(x)+','+Y(y)).join(' ')+'"/>'
  const unit=10**Math.floor(Math.log10(w*.24/scale))
  const dist=unit*[5,2,1].find(m=>m*unit*scale<=w*.24)
  const pitch=scale*dist
  let s='<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+t('Relative map, north up. Selected fix ','局部地图，上北。选中定位点 ')+(idx+1)+'">'
  s+='<defs><pattern id="grid" width="'+pitch+'" height="'+pitch+'" patternUnits="userSpaceOnUse"><path d="M0 0H'+pitch+'M0 0V'+pitch+'" stroke="#d7e5e8" stroke-width="1.5"/></pattern></defs><rect width="100%" height="100%" fill="url(#grid)"/>'
  s+='<path stroke="#355567" stroke-width="2" d="M15 '+(h-18)+'v6h'+pitch+'v-6"/><text x="15" y="'+(h-22)+'">'+num(dist)+' m</text><text x="'+(w-23)+'" y="18">N</text><path fill="#355567" d="M'+(w-18)+' 22l-5 14 5-3 5 3z"/>'
  const dots=[]
  f.forEach(([,x,y,rad],i)=>{
    const picked=i===idx,color=picked?'#ae4812':'#417498'
    s+='<circle cx="'+X(x)+'" cy="'+Y(y)+'" r="'+rad*scale+'" fill="'+color+'" fill-opacity="'+(picked?.15:.09)+'" stroke="'+color+'" stroke-width="'+(picked?2:1)+'" '+(skipped&&picked?'stroke-dasharray="5 4"':'')+'/>'
    dots.push('<g data-i="'+i+'"><circle cx="'+X(x)+'" cy="'+Y(y)+'" r="13" fill="transparent"/><circle cx="'+X(x)+'" cy="'+Y(y)+'" r="'+(picked?6:3.7)+'" fill="'+color+'" stroke="white" stroke-width="1.5"/>'+
      (picked||w>500&&f.length<=12?'<text font-weight="bold" x="'+X(x)+'" y="'+(Y(y)-10)+'" text-anchor="middle" stroke="white" stroke-width="4" paint-order="stroke" fill="'+(picked?'#8f340b':'#214762')+'">'+(i+1)+'</text>':'')+'</g>')
  })
  s+=poly(job.fixes.map(p=>p.slice(1,3)),'stroke="#536e81" stroke-width="2" stroke-dasharray="5 5"')
  const pts=result.points.map(p=>p.map(v=>v/1e9))
  s+=poly(pts,'stroke="#006657" stroke-width="3" stroke-linejoin="round"')
  for(const [x,y] of pts)s+='<rect x="'+(X(x)-4)+'" y="'+(Y(y)-4)+'" width="8" height="8" rx="2" fill="#006657" stroke="white"/>'
  const chosen=dots.splice(idx,1)
  root.innerHTML=s+dots.join('')+chosen[0]+'</svg>'
}
function select(i,omitSelected=false){
  idx=i
  skipped=omitSelected
  alternate=original.fixes.length>2?omit(original,idx):null
  const other=alternate?solve(alternate):null
  result=skipped?other:full
  job=skipped?alternate:original
  const f=original.fixes,[time,x,y,r]=f[idx]
  el('pick').value=idx
  el('prev').disabled=!idx
  el('next').disabled=idx===f.length-1
  el('omit').disabled=!other
  put('omit',skipped?t('Restore all','恢复全部'):t('Omit selected','省略选中点'))
  const alt=skipped?full:other
  put('compare',skipped?t('With all fixes','全部保留'):t('Without fix ','省略点 ')+(idx+1))
  put('effect',alt?range(alt)+' m/s · '+label(alt):t('At least two fixes required.','至少需要两个点。'))
  put('count',job.fixes.length+t(' fixes',' 个点')+(skipped?t(' · omitted #',' · 省略 #')+(idx+1):''))
  const list=el('strip')
  Array.from(list.children).forEach((btn,k)=>{
    btn.setAttribute('aria-pressed',k===idx)
    btn.classList.toggle('gone',skipped&&idx===k)
  })
  const active=list.children[idx]
  list.scrollLeft=active.offsetLeft-list.children[0].offsetLeft-list.clientWidth/2+22
  const fields=[[t('Time','时间'),time+' s'],[t('East / North','东向 / 北向'),x+' / '+y+' m'],[t('Radius','半径'),r+' m'],[t('Candidate E / N','候选东向 / 北向'),skipped?'—':result.points[idx].map(a=>(a/1e9).toFixed(3)).join(' / ')+' m']]
  el('detail').innerHTML=fields.map(([k,v])=>'<div><span>'+k+'</span><b>'+v+'</b></div>').join('')
  el('decision').className=result.status
  put('flag',label(result)+' · '+job.cap/1000+' m/s')
  put('interval',range(result))
  const {centre,pair,adjacent}=baselines(job)
  const levels=[[t('Centre jumps','中心跳跃'),centre],[t('Adjacent pairs','相邻点对'),adjacent],[t('All pairs','所有点对'),pair],[t('Joint upper bound','联合上界'),result.upper/1e6]]
  const max=Math.max(centre,result.upper/1e6,job.cap/1000,0.001)
  el('meters').innerHTML=levels.map(([k,v])=>'<div><div class="row"><span>'+k+'</span><b>'+num(v)+'</b></div><div class="bar"><i style="width:'+v/max*100+'%"></i><b style="left:'+job.cap/1000/max*100+'%"></b></div></div>').join('')
  put('why',t('Bars in m/s. Tick marks the limit. ','单位米/秒，刻度为限速。')+
    (result.status==='open'?t('The interval straddles the limit.','上下界尚不能确定结果。'):result.status==='pass'?t('The candidate visits every retained disc within the limit.','候选路径在限速内经过所有保留的圆。'):
    pair<=job.cap/1000?t('Pairwise checks miss the conflict. Adjacent legs must share a position at each fix.','点对检验漏掉了冲突。相邻两段在同一时刻必须共用一个位置。'):t('Even a pair of discs requires more speed.','已有点对需要更高速度。')))
  put('proof',t('Gap ','区间宽度 ')+(result.upper-result.lower)+' µm/s · '+t('The candidate demonstrates the upper speed. Weighted displacements exclude speeds below the lower bound.','候选路径给出速度上界，加权位移排除低于下界的速度。'))
  draw()
}
function render(){
  document.documentElement.lang=zh?'zh-CN':'en'
  document.title=t('FixStride · Track speed audit','FixStride · 轨迹速度核验')
  for(const e of document.querySelectorAll('[data-t]'))e.textContent=e.dataset.t.split('|')[+zh]
  for(const [k,a,b] of [['pick','Fix','定位点'],['prev','Previous','上一个'],['next','Next','下一个'],['cap','Speed limit','限速']])el(k).setAttribute('aria-label',t(a,b))
  put('lang',t('简体中文','English'))
  if(original&&el('csv').disabled)pending(true)
  if(!original)return
  put('tag',JSON.stringify(sample.fixes)===JSON.stringify(original.fixes)?t('Synthetic track   /   River bend','合成轨迹   /   河湾'):t('Custom track','自定义轨迹'))
  select(idx,skipped)
}
function load(j,i=0){
  const r=solve(j)
  original=j;full=r;idx=i;skipped=false
  el('cap').value=j.cap/1000
  pending(false)
  el('pick').replaceChildren(...j.fixes.map((row,k)=>new Option('#'+(k+1)+' · '+row[0]+' s',k)))
  el('strip').replaceChildren(...j.fixes.map((row,k)=>{
    const btn=document.createElement('button')
    btn.textContent=k+1
    btn.onclick=()=>select(k)
    return btn
  }))
  render()
}
el('speed').onsubmit=e=>{
  e.preventDefault()
  try{
    const cap=speed(el('cap').value)
    original={...original,cap}
    full=solve(original)
    pending(false)
    render()
  }catch{put('capError',t('Invalid limit. Showing previous test.','限速无效，显示上次结果。'))}
}
function pending(on){
  for(const id of ['job','report','csv'])el(id).disabled=on
  put('capError',on?t('Press Test to update.','请检验新限速。'):'')
}
el('cap').oninput=()=>pending(true)
el('draw').onclick=e=>{const node=e.target.closest('[data-i]');if(node)select(Number(node.dataset.i))}
el('pick').onchange=()=>select(Number(el('pick').value))
el('prev').onclick=()=>select(idx-1)
el('next').onclick=()=>select(idx+1)
el('omit').onclick=()=>select(idx,!skipped)
el('reset').onclick=()=>load(sample,3)
el('lang').onclick=()=>{zh=!zh;render()}
el('help').onclick=()=>el('guide').showModal()
el('close').onclick=()=>el('guide').close()
function fill(j){
  el('data').value=j.fixes.map(row=>row.join(', ')).join('\n')
  el('newCap').value=j.cap/1000
  put('bad','')
}
el('edit').onclick=()=>{fill(original);el('editor').showModal()}
el('editor').onclose=()=>{token++;el('apply').disabled=false}
el('cancel').onclick=()=>el('editor').close()
el('open').onclick=()=>el('file').click()
const invalid=e=>put('bad',t('Check input · ','请检查输入 · ')+e.message.slice(0,75))
el('data').oninput=()=>{token++;el('apply').disabled=false;put('bad','')}
el('file').onchange=async()=>{
  const file=el('file').files[0]
  if(!file)return
  el('file').value=''
  const id=++token
  el('apply').disabled=true
  try{
    if(file.size>1048576)throw Error('>1 MiB')
    const j=strictJSON(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()))
    if(id!==token)return
    validate(j)
    fill(j)
    el('apply').disabled=false
  }catch(e){if(id===token)invalid(e)}
}
el('apply').onclick=()=>{
  try{load(parse(el('data').value,el('newCap').value));el('editor').close()}catch(e){invalid(e)}
}
el('csv').onclick=()=>save('path.csv',csv(job,result))
el('job').onclick=()=>save('track.json',JSON.stringify(job)+'\n')
el('report').onclick=()=>save('proof.json',JSON.stringify({job,result})+'\n')
new ResizeObserver(draw).observe(el('draw'))
for(const name of ['reset','csv','edit'])el(name).disabled=true
render()
try{
  const res=await fetch('./examples/bend.json')
  if(!res.ok)throw Error('demo')
  sample=await res.json()
  validate(sample)
  if(sample.fixes.length!==8)throw Error('demo')
  el('workspace').hidden=false
  load(sample,3)
  for(const name of ['reset','csv','edit'])el(name).disabled=false
}catch{
  put('error','Demo unavailable. Reload to retry. / 样例不可用，请刷新。')
}
