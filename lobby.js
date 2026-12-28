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


// The four water lilies stay anchored while the pond moves underneath.
function mountPond(canvas){
  const ctx=canvas.getContext('2d');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const links=[...document.querySelectorAll('#dashboard .service,#dashboard .project-card')];
  let travelling=false,anchors=[];
  function measure(){
    anchors=links.map(link=>{
      const box=link.getBoundingClientRect();
      return {x:box.left+box.width/2,y:box.top+box.height/2};
    });
  }
  for(const link of links)link.addEventListener('click',async event=>{
    if(link.href&&(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey))return;
    event.preventDefault();
    if(travelling)return;
    travelling=true;
    const lily=link.getBoundingClientRect();
    if(!reduced.matches&&canvas.animate){
      const zoom=canvas.animate([{transform:'scale(1)'},{transform:'scale(4)',opacity:.1}],{
        duration:390,easing:'cubic-bezier(.6,0,.8,.5)'});
      canvas.style.transformOrigin=(lily.left+lily.width/2)+'px '+(lily.top+lily.height/2)+'px';
      await zoom.finished.catch(()=>{});
    }
    travelling=false;
    if(link.href)location.assign(link.href);
    else openTerminal();
  });
  if(!ctx)return;
  const {sin,cos,abs,hypot,exp}=Math;

  const tau=Math.PI*2;
  let w=0,h=0,frame=0,last=0,time=0,power=0,water,length;
  const mouse={x:0,y:0,near:false,held:false};
  const waves=[];
  const flecks=Array.from({length:1600},()=>[Math.random(),Math.random(),Math.random()*tau]);
  const fish=[[.43,.39,-.68,1],[.62,.64,2.36,.88],[.27,.53,.3,.65],[.82,.44,-2.1,.73],[.48,.82,3.35,.55]]
    .map(([u,v,a,size],id)=>({u,v,a,size,id,phase:id*2,panic:0}));
  function ripple(x,y){
    if(!reduced.matches)waves.push({x,y,start:time});
    if(waves.length>10)waves.shift();
  }
  function swim(f,dt){
    const x=f.u*w,y=f.v*h,dx=mouse.x-x,dy=mouse.y-y;
    const distance=hypot(dx,dy)||1;
    let ax=cos(f.a),ay=sin(f.a);
    const margin=Math.min(w,h)*.18;
    const wall=n=>Math.max(0,1-n/margin);
    let tx=ax+3*(wall(x)-wall(w-x)),ty=ay+3*(wall(y)-wall(h-y));
    if(f.panic>0){
      tx-=dx/distance*2;ty-=dy/distance*2;
    }else if(mouse.near||power>.02){
      const pull=distance>75?1.35:-.6;
      tx+=(dx*pull-dy*power*4)/distance;ty+=(dy*pull+dx*power*4)/distance;
    }
    for(const other of fish){
      if(f===other)continue;
      const rx=x-other.u*w,ry=y-other.v*h,d=hypot(rx,ry)||1;
      const push=2*Math.max(0,1-d/(length*.68));
      tx+=rx/d*push;ty+=ry/d*push;
    }
    // Keep the shoreline stronger than cursor attraction, even during a vortex.
    tx+=8*(wall(x)-wall(w-x))**3;
    ty+=8*(wall(y)-wall(h-y))**3;
    const angle=Math.atan2(ty,tx)-f.a;
    f.a+=dt*(Math.atan2(sin(angle),cos(angle))*2.3+.31*sin(time*.82+f.id));
    f.panic=Math.max(0,f.panic-dt);
    const speed=length*(.19+.045*sin(time+f.id)+f.panic*.88+power*.65);
    f.phase+=dt*(3.1+f.panic*6+power*3);
    f.u=Math.max(.025,Math.min(.975,f.u+cos(f.a)*speed*dt/w));
    f.v=Math.max(.035,Math.min(.965,f.v+sin(f.a)*speed*dt/h));
  }

  // Sample the body, fins and forked tail along a travelling spine wave.
  function koi(f){
    const L=length*f.size,font=Math.max(5.5,L/35);
    ctx.save();ctx.translate(f.u*w,f.v*h);ctx.rotate(f.a);
    ctx.font=font+'px Consolas, monospace';
    const gold=f.id===1||f.id===4;
    for(let i=0;i<=54;i++){
      const u=i/54;
      const bend=L*(.012+.145*u*u)*sin(f.phase-u*5);
      const girth=.118*Math.sqrt(Math.max(0,1-((u-.3)/.49)**2))*(1-.48*u);
      const width=u<.79?girth*(u<.11?Math.sqrt(u/.11):1):.027+(u-.79)*.43;
      const fin=abs(u-.31)<.105?.218-.95*abs(u-.29):abs(u-.62)<.07?.128-.83*abs(u-.61):0;
      const limit=Math.max(width,fin);
      for(let j=-Math.floor(limit*L/font);j<=limit*L/font;j++){
        const v=j*font/L,b=abs(v);
        if(u>.91&&b<(u-.91)*.76)continue;
        const edge=b/width,eye=i===7&&abs(j)===Math.floor(width*L/font);
        const patch=sin(u*23+f.id*7+v*14)+cos(v*37-u*6)+.5*sin(55*u+v*47);
        const red=patch>.42||hypot(u-.13,v)<.065;
        const tail=u>.79||edge>1;
        ctx.globalAlpha=tail?.72:.98;
        ctx.fillStyle=eye?'#10181b':tail?(gold?'#ffba49':'#ffcbb3'):gold?(patch>.15?'#ffe592':'#f59523'):red?(patch>1?'#ff542c':'#ff8350'):f.id===3&&patch<-.6?'#466167':'#fff6df';
        const glyph=eye?'@':tail?(j<0?'/':j>0?String.fromCharCode(92):'='):edge>.8?'+':red?'#':(i+j)%3?'o':'@';
        ctx.fillText(glyph,L*(.34-u),bend+j*font);
      }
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
        for(let a=0;a<tau;a+=9/r)ctx.fillText(offset?'·':'~',wave.x+r*cos(a),wave.y+.82*r*sin(a));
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
    length=Math.min(w*.39,h*.34,355);
    water=ctx.createRadialGradient(w*.48,h*.42,0,w*.48,h*.42,Math.max(w,h)*.69);
    water.addColorStop(0,'#102d30');water.addColorStop(.58,'#07191e');water.addColorStop(1,'#02080d');
    measure();last=0;draw(Math.max(24,performance.now()));
  }).observe(canvas);
  function move(e){
    if(!w||!h||reduced.matches)return;
    mouse.x=e.clientX;mouse.y=e.clientY;mouse.near=true;
  }
  window.addEventListener('pointermove',move);
  window.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.target.closest('a,button,#hubMenu')||$('hubMenu').matches(':popover-open')||!w||!h||reduced.matches)return;
    move(e);mouse.held=true;ripple(mouse.x,mouse.y);
    for(const f of fish){
      const dx=f.u*w-mouse.x,dy=f.v*h-mouse.y;
      f.panic=1.2*exp(-hypot(dx,dy)/420);
      if(f.panic>.6)f.a=Math.atan2(dy,dx);
    }
  });
  function release(e){
    if(mouse.held&&power>.18)ripple(mouse.x,mouse.y);
    mouse.held=false;
    if(e.type!=='pointerup'||e.pointerType==='touch')mouse.near=false;
  }
  for(const type of ['pointerup','pointercancel','blur'])window.addEventListener(type,release);
  document.addEventListener('pointerleave',release);
  links.forEach((link,i)=>{
    function wake(){if(anchors[i])ripple(anchors[i].x,anchors[i].y)}
    link.addEventListener('pointerenter',wake);
    link.addEventListener('focus',wake);
  });
  reduced.addEventListener('change',schedule);
  document.addEventListener('visibilitychange',schedule);
}
mountPond($('sculpture'));
