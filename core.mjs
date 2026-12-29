// Integer witnesses bound a floating-point search. All physical inputs are SI
// except cap (mm/s), exported points (nm) and the speed interval (µm/s).
export function validate(job){
  const f=job?.fixes,inside=(x,l,h)=>Number.isInteger(x)&&l<=x&&x<=h
  if(!Array.isArray(f)||Object.keys(job).sort().join()!=='cap,fixes'||!inside(job.cap,0,1e9))throw Error('cap / fields')
  if(f.length<2||f.length>200)throw Error('2–200')
  let last=-1
  for(let i=0;i<f.length;i++){
    const a=f[i]
    if(!Array.isArray(a)||a.length!==4||!inside(a[0],last+1,86400)||!inside(a[1],-100000,100000)||
      !inside(a[2],-100000,100000)||!inside(a[3],0,10000))throw Error('#'+(i+1))
    last=a[0]
  }
  return f
}

function norm(x,y){
  const a=x*x+y*y
  let k=BigInt(Math.ceil(Math.sqrt(Number(a))))
  while(k*k<a)k++
  while(k>0n&&(k-1n)*(k-1n)>=a)k--
  return k
}
const big=p=>p.map(BigInt)
function lower(f,w){
  let s=0n,d=0n,a=0n,b=0n
  for(let i=0;i<f.length;i++){
    const [x,y]=i<w.length?big(w[i]):[0n,0n]
    const [t,c,h,r]=big(f[i])
    s+=(a-x)*c+(b-y)*h-r*norm(a-x,b-y)
    if(i)d+=(t-BigInt(f[i-1][0]))*norm(a,b)
    a=x;b=y
  }
  return s>0n&&d?Number(1000000n*s/d):0
}
function upper(f,points){
  let speed=0n,a,b
  for(let i=0;i<f.length;i++){
    const [x,y]=big(points[i]),[t,c,h,r]=big(f[i])
    if(norm(x-c*1000000000n,y-h*1000000000n)>r*1000000000n)throw Error('outside')
    if(i){
      const div=(t-BigInt(f[i-1][0]))*1000n
      const u=(norm(x-a,y-b)+div-1n)/div
      if(u>speed)speed=u
    }
    a=x;b=y
  }
  return Number(speed)
}
export function status(lo,hi,cap){
  return hi<=cap*1000?'pass':lo>cap*1000?'fail':'open'
}
export function baselines(job){
  const f=validate(job)
  let pair=0,adjacent=0,from=0,to=1,centre=0
  for(let i=0;i<f.length;i++)for(let j=i+1;j<f.length;j++){
    const [t,x,y,r]=f[i],[u,a,b,s]=f[j],d=Math.hypot(x-a,y-b)
    const v=(d-r-s)/(u-t)
    if(j===i+1){
      adjacent=Math.max(adjacent,v)
      centre=Math.max(centre,d/(u-t))
    }
    if(v>pair){pair=v;from=i;to=j}
  }
  return {pair,adjacent,from,to,centre}
}

// Cholesky on the four-diagonal spatial block, with a dense last
// row/column for speed. O(n) storage and work per Newton direction.
function direction(H,g){
  const n=g.length-1,rhs=g.map(x=>-x),cross=H[n]
  let pivot=cross[n]
  for(let i=0;i<n;i++){
    const row=H[i],k=Math.max(0,i-3)
    for(let j=k;j<=i;j++){
      let v=row[i-j]
      for(let l=k;l<j;l++)v-=row[i-l]*H[j][j-l]
      if(j<i)row[i-j]=v/H[j][0]
      else if(v>0)row[0]=Math.sqrt(v)
      else return null
    }
    for(let j=k;j<i;j++){
      rhs[i]-=row[i-j]*rhs[j]
      cross[i]-=row[i-j]*cross[j]
    }
    rhs[i]/=row[0];cross[i]/=row[0]
    rhs[n]-=cross[i]*rhs[i]
    pivot-=cross[i]**2
  }
  if(!(pivot>0))return null
  rhs[n]/=pivot
  for(let i=n-1;i>=0;i--){
    rhs[i]-=cross[i]*rhs[n]
    for(let j=i+1;j<=Math.min(n-1,i+3);j++)rhs[i]-=H[j][j-i]*rhs[j]
    rhs[i]/=H[i][0]
  }
  return rhs
}

// Minimise price * speed minus the logarithms of disc and leg slacks.
// Spatial variables are displacements from centres. A zero radius pins a fix.
function barrier(f,z,price,full){
  const n=z.length-1,v=z[n]
  if(!(v>0))return null
  const g=full?new Float64Array(n+1):null
  const H=full?Array.from({length:n+1},(_,i)=>new Float64Array(i===n?n+1:4)):null
  let value=price*v
  if(full)g[n]=price
  const weights=[]
  for(let i=0;i<f.length;i++){
    const j=2*i,[t,x,y,r]=f[i]
    if(r){
      const a=z[j],b=z[j+1],s=r*r-a*a-b*b
      if(!(s>0))return null
      value-=Math.log(s)
      if(full){
        const q=2/s
        g[j]+=q*a;g[j+1]+=q*b
        H[j][0]+=q+q*q*a*a
        H[j+1][1]+=q*q*a*b
        H[j+1][0]+=q+q*q*b*b
      }
    }else if(full)H[j][0]=H[j+1][0]=1
    if(!i)continue
    const [pt,px,py,pr]=f[i-1],dt=t-pt
    const a=(x-px+z[j]-z[j-2])/dt,b=(y-py+z[j+1]-z[j-1])/dt
    const slack=v*v-a*a-b*b
    if(!(slack>0))return null
    value-=Math.log(slack)
    if(!full)continue
    const q=2/slack,h=q/(dt*dt),u=q*a/dt,w=q*b/dt,k=-q*v
    weights.push([u,w])
    H[n][n]+=k*k-q;g[n]+=k
    const indices=[],gradient=[]
    if(pr){indices.push(j-2,j-1);gradient.push(-u,-w)}
    if(r){indices.push(j,j+1);gradient.push(u,w)}
    for(let l=0;l<indices.length;l++){
      const p=indices[l]
      g[p]+=gradient[l]
      H[n][p]+=gradient[l]*k
      for(let m=0;m<=l;m++){
        const offset=p-indices[m]
        H[p][offset]+=gradient[l]*gradient[m]+(offset===0?h:offset===2?-h:0)
      }
    }
  }
  return {value,g,H,weights}
}

function witness(f,z){
  return f.map(([,x,y,r],i)=>{
    const a=z[2*i],b=z[2*i+1]
    const scale=r?Math.min(1e9,(r*1e9-2)/Math.hypot(a,b)):0
    return [x*1e9+Math.round(a*scale),y*1e9+Math.round(b*scale)]
  })
}
function scaleWeights(w){
  const scale=Math.max(...w.flat().map(Math.abs))
  return w.map(row=>row.map(v=>scale?Math.round(v/scale*1e12)||0:0))
}
export function solve(job){
  const f=validate(job),n=2*f.length
  let z=new Float64Array(n+1)
  let points=witness(f,z),hi=upper(f,points)
  const {centre,from,to}=baselines(job)
  const dx=f[to][1]-f[from][1],dy=f[to][2]-f[from][2]
  let weights=scaleWeights(f.slice(1).map((_,i)=>i>=from&&i<to?[dx,dy]:[0,0]))
  let lo=lower(f,weights)
  // For two separated discs, try the exact radial endpoints, rounded
  // toward the centres on the nanometre grid. Recheck the speed exactly.
  if(f.length===2&&lo>0){
    const d=norm(BigInt(dx),BigInt(dy))
    const path=f.map(([,x,y,r],i)=>{
      const a=BigInt(r)*(i?-1000000000n:1000000000n)
      return [x*1e9+Number(a*BigInt(dx)/d),y*1e9+Number(a*BigInt(dy)/d)]
    })
    const u=upper(f,path)
    if(u<hi){hi=u;points=path}
  }
  z[n]=Math.max(1,centre*1.3)
  let price=f.length/z[n]
  for(let stage=0;stage<23&&hi-lo>1;stage++,price*=5){
    let cur
    for(let step=0;step<42;step++){
      cur=barrier(f,z,price,true)
      if(!cur)break
      const delta=direction(cur.H,cur.g)
      if(!delta)break
      const slope=delta.reduce((s,d,i)=>s+d*cur.g[i],0)
      if(!(slope< -1e-12))break
      let moved=false
      for(let a=1;a>1e-12;a*=0.5){
        const next=z.map((x,i)=>x+a*delta[i])
        const test=barrier(f,next,price,false)
        if(test&&test.value<=cur.value+0.02*a*slope){
          z=next;moved=true;break
        }
      }
      if(!moved)break
    }
    if(!cur)break
    const p=witness(f,z),u=upper(f,p)
    if(u<hi){hi=u;points=p}
    const w=scaleWeights(cur.weights),l=lower(f,w)
    if(l>lo){lo=l;weights=w}
    if(hi-lo<=Math.max(4,hi*1e-8)&&status(lo,hi,job.cap)!=='open')break
  }
  // A near-stationary numerical path can still be moving. Test a
  // single shared point exactly before claiming a zero-speed witness.
  if(!lo&&hi){
    const anchor=f.find(row=>!row[3])
    const candidates=anchor?[[anchor[1]*1e9,anchor[2]*1e9]]:points
    for(const xy of candidates){
      const [x,y]=big(xy)
      if(f.every(([,a,b,r])=>(x-BigInt(a)*1000000000n)**2n+
          (y-BigInt(b)*1000000000n)**2n<=(BigInt(r)*1000000000n)**2n)){
        points=f.map(()=>xy.slice())
        hi=0
        break
      }
    }
  }
  if(lo>hi)throw Error('bounds')
  return {lower:lo,upper:hi,points,weights,status:status(lo,hi,job.cap)}
}
