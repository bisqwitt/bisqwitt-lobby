const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const state=params.get('state'),client=params.get('client');
let sshView;
const continuation=/^[a-f0-9]{64}$/.test(state||'')?'/sso/authorize?state='+state+(client?'&client='+encodeURIComponent(client):''):null;
async function api(route,body){
  const response=await fetch(route,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Anfrage fehlgeschlagen.');
  return data;
}
function show(page){
  if(page!=='dashboard'&&$('hubMenu').matches(':popover-open'))$('hubMenu').hidePopover();
  (page==='dashboard'?$('menuActions'):document.querySelector('.top')).append($('headerActions'));
  if(page!=='ssh')sshView?.disconnect();
  for(const id of ['loading','login','dashboard','ssh','connectionError'])$(id).hidden=id!==page;
  $('headerActions').hidden=!['dashboard','ssh'].includes(page);
}
function signedIn(){
  if(continuation){location.replace(continuation);return}
  show('dashboard');
}
async function start(){
  show('loading');
  try{(await api('/session')).authenticated?signedIn():show('login')}
  catch{show('connectionError')}
}
$('loginForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const button=event.currentTarget.querySelector('button');
  button.disabled=true;$('loginError').hidden=true;
  try{
    await api('/login',{code:$('code').value});
    $('code').value='';signedIn();
  }catch(error){$('loginError').textContent=error.message;$('loginError').hidden=false}
  finally{button.disabled=false}
});
$('logout').addEventListener('click',async()=>{
  sshView?.disconnect();
  $('logout').disabled=true;$('dashboardError').hidden=true;
  try{await api('/logout',{});location.replace('/')}
  catch(error){$('dashboardError').textContent=error.message;$('dashboardError').hidden=false}
  finally{$('logout').disabled=false}
});
async function openTerminal(){
  show('ssh');
  void api('/analytics/visit',{route:'/ssh'}).catch(()=>{});
  try{if(!sshView){const {createSshView}=await import('/terminal.js');sshView=createSshView(api,$)}await sshView.open()}
  catch{$('sshError').textContent='Terminal konnte nicht geladen werden.';$('sshError').hidden=false}
}
$('backToHub').addEventListener('click',()=>show('dashboard'));
$('retry').addEventListener('click',start);
start();
/* A woven torus-knot sculpture: local, original and independent of network assets. */
function mountArtwork(canvas){
  const context=canvas.getContext('2d');
  if(!context)return;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const surface=canvas.parentElement;
  const hero=surface.classList.contains('hero-art');
  let width=0,height=0,ratio=1,frame=0,currentX=0,currentY=0,targetX=0,targetY=0;
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const normalize=v=>{const n=Math.hypot(...v)||1;return v.map(x=>x/n)};
  const center=t=>[(2+.71*Math.cos(3*t))*Math.cos(2*t),(2+.71*Math.cos(3*t))*Math.sin(2*t),.87*Math.sin(3*t)];
  const samples=Array.from({length:241},(_,i)=>{
    const t=i*Math.PI*2/240,c=center(t),before=center(t-.001),after=center(t+.001);
    const tangent=normalize(after.map((v,j)=>v-before[j])),normal=normalize(cross(tangent,[0,0,1]));
    return {t,c,normal,binormal:cross(tangent,normal)};
  });
  function paint(){
    if(!width||!height)return;
    const ctx=context;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,width,height);
    const rotation=.59+currentY*.32,spin=-.32+currentX*.46;
    const ca=Math.cos(rotation),sa=Math.sin(rotation),cb=Math.cos(spin),sb=Math.sin(spin);
    const stretch=hero?1.38:1;
    const scale=Math.min(width/(hero?8.8:7.4),height/6.6);
    const cx=width*(hero?.57:.5),cy=height*.51;
    const project=(x,y,z)=>{
      const rx=x*cb-y*sb,ry=x*sb+y*cb;
      const py=ry*ca-z*sa,pz=ry*sa+z*ca;
      const perspective=1+pz*.055;
      return [cx+rx*scale*stretch*perspective,cy+py*scale*perspective];
    };
    ctx.strokeStyle='#c5d1b50b';ctx.lineWidth=.6;
    const ring=Math.min(width,height)*.42;
    ctx.beginPath();ctx.ellipse(cx,cy,ring*stretch,ring*.88,0,0,Math.PI*2);ctx.stroke();
    const gradient=ctx.createLinearGradient(cx-scale*3.1*stretch,cy-scale*2.4,cx+scale*3.1*stretch,cy+scale*2.4);
    gradient.addColorStop(0,'#7b9273');gradient.addColorStop(.37,'#d8dfc8');gradient.addColorStop(.63,'#f3f3e5');gradient.addColorStop(1,'#798b70');
    ctx.strokeStyle=gradient;ctx.lineWidth=hero?.75:.9;
    for(let strand=0;strand<42;strand++){
      const angle=strand*Math.PI*2/42;
      ctx.globalAlpha=.34+.28*(.5+.5*Math.sin(angle));
      ctx.beginPath();
      for(let i=0;i<samples.length;i++){
        const {t,c,normal,binormal}=samples[i];
        const twist=angle+1.0*t,w=.43+.075*Math.sin(4*t+angle);
        const a=Math.cos(twist)*w,b=Math.sin(twist)*w;
        const [x,y]=project(c[0]+normal[0]*a+binormal[0]*b,c[1]+normal[1]*a+binormal[1]*b,c[2]+normal[2]*a+binormal[2]*b);
        if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha=1;
  }
  function animate(){
    frame=0;
    if(reduced.matches){currentX=currentY=targetX=targetY=0;paint();return}
    currentX+=(targetX-currentX)*.13;currentY+=(targetY-currentY)*.13;
    paint();
    if(Math.abs(targetX-currentX)+Math.abs(targetY-currentY)>.002)frame=requestAnimationFrame(animate);
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(animate)}
  function resize(){
    const rect=canvas.getBoundingClientRect();
    width=rect.width;height=rect.height;
    if(!width||!height)return;
    ratio=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);paint();
  }
  new ResizeObserver(resize).observe(canvas);
  surface.addEventListener('pointermove',event=>{
    if(reduced.matches||event.pointerType==='touch')return;
    const bounds=surface.getBoundingClientRect();
    targetX=(event.clientX-bounds.left)/bounds.width-.5;
    targetY=(event.clientY-bounds.top)/bounds.height-.5;schedule();
  });
  surface.addEventListener('pointerleave',()=>{targetX=targetY=0;schedule()});
  reduced.addEventListener('change',schedule);
  resize();
}
document.querySelectorAll('[data-artwork]').forEach(mountArtwork);


// Pond navigation uses native links and the existing terminal action.
function mountPond(canvas){
  const ctx=canvas.getContext('2d');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  $('openSsh').addEventListener('click',openTerminal);
  if(!ctx)return;
  const {sin,cos,abs,hypot,exp}=Math;

  const tau=Math.PI*2;
  let w=0,h=0,frame=0,last=0,time=0,power=0,water,length;
  const mouse={x:0,y:0,near:false,held:false};
  const waves=[];
  const flecks=Array.from({length:650},()=>[Math.random(),Math.random(),Math.random()*tau]);
  const fish=[[.55,.24,-.43,1],[.56,.61,2.88,.84],[.19,.59,1.15,.63],[.82,.27,-1.98,.69],[.39,.77,-2.76,.55]]
    .map(([u,v,a,size],id)=>({u,v,a,size,id,phase:id*2,panic:0,speed:.18,
      spine:new Float32Array(51).fill(a)}));
  function ripple(x,y){
    if(!reduced.matches)waves.push({x,y,start:time});
    if(waves.length>10)waves.shift();
  }
  function swim(f,dt){
    const x=f.u*w,y=f.v*h,L=length*f.size;
    const dx=mouse.x-x,dy=mouse.y-y,d=hypot(dx,dy)||1;
    let tx=cos(f.a),ty=sin(f.a);
    if(f.panic>0){
      tx-=dx/d*2;ty-=dy/d*2;
    }else if(mouse.near||power>.02){
      const pull=Math.tanh((d-L*.42)/55);
      tx+=(dx*pull-dy*power*3)/d;ty+=(dy*pull+dx*power*3)/d;
    }
    for(const other of fish){
      if(f===other)continue;
      const rx=x-other.u*w,ry=y-other.v*h,dist=hypot(rx,ry)||1;
      const push=2.6*Math.max(0,1-dist/(length*.55));
      tx+=rx/dist*push;ty+=ry/dist*push;
    }
    const margin=Math.min(Math.min(w,h)*.28,L*.67);
    const wall=n=>Math.max(0,1-n/margin)**2;
    tx+=9*(wall(x)-wall(w-x));ty+=9*(wall(y)-wall(h-y-60));
    const angle=Math.atan2(ty,tx)-f.a;
    const turn=Math.atan2(sin(angle),cos(angle));
    f.a+=dt*(Math.tanh(turn*1.7)*(1.5+f.panic*2)+.34*sin(time*.9+f.id));
    f.panic=Math.max(0,f.panic-dt);
    const pace=.14+.15*(.5+.5*sin(time*1.65+f.id))**3+f.panic*.66+power*.47;
    f.speed+=(pace-f.speed)*(1-exp(-dt*4));
    f.phase+=dt*(1.8+f.speed*7);
    f.u=Math.max(.015,Math.min(.985,f.u+cos(f.a)*f.speed*L*dt/w));
    f.v=Math.max(.02,Math.min(.97,f.v+sin(f.a)*f.speed*L*dt/h));
    for(let i=50;i>0;i--)f.spine[i]+=(f.spine[i-1]-f.spine[i])*(1-exp(-dt*(40+55*f.speed)));
    f.spine[0]=f.a;
  }
  // Sample a curved, fish-local character grid. All visible marks are ASCII.
  function koi(f){
    const L=length*f.size;
    const font=Math.max(6,Math.min(10,L/37));
    const columns=Math.round(L/(font*.65));
    const pitch=L/columns;
    const gold=f.id===1,ink=f.id===3;
    const beat=sin(f.phase);
    let x=f.u*w,y=f.v*h;
    ctx.save();
    ctx.font=font+'px Consolas, monospace';
    for(let i=0;i<=columns;i++){
      const u=i/columns;
      const index=Math.min(50,u*50/.76),k=Math.floor(index);
      const angle=f.spine[k]+(f.spine[Math.min(50,k+1)]-f.spine[k])*(index-k)
        +Math.PI+(.022+u*u*(.58+f.speed*.38))*sin(f.phase-u*5.6);
      const c=cos(angle),s=sin(angle);
      const width=u<.21?.107*Math.sqrt(1-((u-.21)/.21)**2)
        :.021+.086*(1+cos(Math.PI*Math.min(1,(u-.21)/.55)))/2;
      const tail=u>.76;
      const span=tail?.022+(u-.76)*(.46+.08*beat):width;
      const fin=Math.max(.192-abs(u-.295-.015*beat)*1.14,.115-abs(u-.577)*1.04);
      const rows=Math.floor(Math.max(span,fin)*L/font);
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);
      for(let j=-rows;j<=rows;j++){
        const v=j*font/L,b=abs(v);
        const edge=b/width;
        const eye=i===Math.max(2,Math.round(.077*columns))&&abs(j)===rows&&j!==0;
        let glyph,color,alpha=1;
        if(tail||edge>1){
          if(tail&&b<(u-.86)*.65)continue;
          glyph=j<0?'/':j>0?String.fromCharCode(92):'=';
          if((abs(j)+i)%3===0)glyph=tail?'~':'-';
          color=gold?'#ffd481':'#ffebd1';
          alpha=tail?.8:.63;
        }else{
          const patch=sin(24*u+f.id*4+v*13)+.66*cos(46*v+u*10)+.42*sin(57*u-v*29);
          const red=hypot(u-.09,v)<.052||(f.id!==2&&patch>.31);
          const dark=(ink&&patch<-.26)||(f.id===4&&patch<-.9);
          color=gold?(patch>.15?'#ffe78d':'#ffa326'):dark?'#799296':red?(patch>1?'#ff4629':'#ff793d'):'#fff5df';
          glyph=edge>.84?'+':edge>.62?'o':(i+j)%3===0?'#':red?'@':'O';
          if(j===0&&u>.19&&u<.69)glyph='=';
          if(eye){glyph='@';color='#ffe496'}
          alpha=1-.25*edge;
        }
        ctx.globalAlpha=.36;
        ctx.fillStyle='#010812';
        ctx.fillText(glyph,L*.036*(c+s),j*font+L*.036*(c-s));
        ctx.globalAlpha=alpha;
        ctx.fillStyle=color;
        ctx.fillText(glyph,0,j*font);
      }
      ctx.restore();
      x+=pitch*c;y+=pitch*s;
    }
    ctx.restore();
  }
  function schedule(){
    if(w&&h&&!frame&&!document.hidden)frame=requestAnimationFrame(draw);
  }
  function draw(now){
    frame=0;
    if(!w||!h||document.hidden)return;
    const still=reduced.matches;
    if(!still&&now-last<24){schedule();return}
    const dt=still?0:Math.min(.05,(now-last)/1000);last=now;time+=dt;
    power=still?0:Math.max(0,Math.min(1,power+dt*(mouse.held?.52:-.7)));
    ctx.fillStyle=water;ctx.fillRect(0,0,w,h);
    ctx.font='11px Consolas, monospace';ctx.fillStyle='#78d3bd';
    for(const [u,v,a] of flecks){
      const x=u*w+7*sin(time*.46+a),y=v*h+5*cos(time*.6+a);
      const dx=x-mouse.x,dy=y-mouse.y;
      const twist=power*5*exp(-(dx*dx+dy*dy)/110000);
      ctx.globalAlpha=.17+.11*sin(time+a)+twist*.09;
      ctx.fillText(a<.3?'+':a<1?'~':'.',x+dx*(cos(twist)-1)-dy*sin(twist),y+dy*(cos(twist)-1)+dx*sin(twist));
    }
    ctx.globalAlpha=1;
    for(const f of fish){if(!still)swim(f,dt);koi(f)}
    ctx.fillStyle='#b6f8e7';
    while(waves.length&&time-waves[0].start>1.9)waves.shift();
    if(still)waves.length=0;
    for(const wave of waves){
      const age=time-wave.start;
      ctx.globalAlpha=.75*(1-age/1.9);
      for(const offset of [0,24,45]){
        const r=age*140-offset;
        if(r<=0)continue;
        for(let a=0;a<tau;a+=9/r)ctx.fillText(offset?'.':'~',wave.x+r*cos(a),wave.y+.82*r*sin(a));
      }
    }
    if(power>0){
      ctx.globalAlpha=power*.75;
      for(let i=0;i<480;i++){
        const r=(i%160)*power,a=i*.071+time*3+Math.floor(i/160)*2.1;
        ctx.fillText(i%3?'.':'+',mouse.x+r*cos(a),mouse.y+r*sin(a));
      }
    }
    ctx.globalAlpha=1;
    if(!still)schedule();
  }
  new ResizeObserver(()=>{
    w=canvas.clientWidth;h=canvas.clientHeight;cancelAnimationFrame(frame);frame=0;
    if(!w||!h)return;
    const ratio=Math.min(devicePixelRatio,2);
    canvas.width=w*ratio;canvas.height=h*ratio;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.textAlign='center';ctx.textBaseline='middle';
    length=Math.min(w*.49,h*.44,440);
    water=ctx.createRadialGradient(w*.48,h*.42,0,w*.48,h*.42,Math.max(w,h)*.69);
    water.addColorStop(0,'#102d30');water.addColorStop(.58,'#07191e');water.addColorStop(1,'#02080d');
    last=0;draw(Math.max(24,performance.now()));
  }).observe(canvas);
  function move(e){
    if(!w||!h||reduced.matches)return;
    if(e.target.closest('nav,.orbit-toggle')){mouse.near=false;return}
    mouse.x=e.clientX;mouse.y=e.clientY;mouse.near=true;
  }
  window.addEventListener('pointermove',move);
  window.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.target.closest('a,button,nav')||$('hubMenu').matches(':popover-open')||!w||!h||reduced.matches)return;
    move(e);mouse.held=true;ripple(mouse.x,mouse.y);
    for(const f of fish){
      const dx=f.u*w-mouse.x,dy=f.v*h-mouse.y;
      f.panic=1.2*exp(-hypot(dx,dy)/420);

    }
  });
  function release(e){
    if(mouse.held&&power>.18)ripple(mouse.x,mouse.y);
    mouse.held=false;
    if(e.type!=='pointerup'||e.pointerType==='touch')mouse.near=false;
  }
  for(const type of ['pointerup','pointercancel','blur'])window.addEventListener(type,release);
  document.addEventListener('pointerleave',release);
  reduced.addEventListener('change',schedule);
  document.addEventListener('visibilitychange',schedule);
}
mountPond($('sculpture'));
