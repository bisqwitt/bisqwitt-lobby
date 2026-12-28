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


// Orbiting ASCII particles keep independent spring offsets for pointer interactions.
function mountGalaxy(canvas){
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
    const star=link.getBoundingClientRect();
    if(!reduced.matches&&canvas.animate){
      const zoom=canvas.animate([{transform:'scale(1)'},{transform:'scale(4)',opacity:.1}],{
        duration:390,easing:'cubic-bezier(.6,0,.8,.5)'});
      canvas.style.transformOrigin=(star.left+star.width/2)+'px '+(star.top+star.height/2)+'px';
      await zoom.finished.catch(()=>{});
    }
    travelling=false;
    if(link.href)location.assign(link.href);
    else openTerminal();
  });
  if(!ctx)return;
  const {sin,cos,abs,hypot,exp}=Math;
  const palette=['#68f6e0','#858aff','#cf9bff','#ff91ad','#fff0c2'];
  let spread=0,hold=0;
  let spin=0,momentum=0,tilt=.53;
  const pointer={x:0,y:0,inside:false,held:false,speed:0,last:0};
  let w,h,size,cx,cy,scale,frame,last=0,t=0,turn=0,hover=-1,particles=[];
  const dust=Array.from({length:510},()=>[Math.random(),Math.random(),Math.random()*6]);
  function build(){
    const count=Math.max(3000,Math.min(10400,Math.round(scale*4550)));
    particles=Array.from({length:count},(_,i)=>{
      const r=.035+.965*Math.random()**1.24;
      const scatter=Math.random()+Math.random()+Math.random()-1.5;
      const angle=i%3*Math.PI*2/3+5.9*Math.log(1+r*2.5)+scatter*(.28+.42*r)+(Math.random()<.15?Math.random()*6:0);
      const core=r<.145;
      const chars=core?'*+o#@':r>.74?'...:+':'..:+x*o';
      const color=core?(i%3?4:3):Math.max(0,Math.min(3,Math.floor(3.95-4*r+scatter*.86)));
      return {r,angle,anchor:i%links.length,u:Math.random(),v:Math.random(),delay:Math.random(),z:(Math.random()-.5)*(core?30:12),color,glyph:chars[Math.floor(Math.random()*chars.length)],
        alpha:(.48+.52*Math.random())*(1-r**4),dx:0,dy:0,vx:0,vy:0};
    });
  }
  function schedule(){
    if(!frame&&w&&h&&!document.hidden)frame=requestAnimationFrame(draw);
  }
  function draw(now){
    frame=0;
    if(!w||!h||document.hidden)return;
    const still=reduced.matches;
    if(!still&&now-last<16){schedule();return}
    const dt=Math.min(.04,Math.max(0,(now-last)/1000));last=now;
    if(!still)t+=dt;
    const mobile=w<=760,base=h*.5;
    const active=pointer.inside&&!still;
    const aim=anchors[hover]?.x/w||.5;
    const tx=w*(.5+(aim-.5)*.24)+(active?(pointer.x-w*.5)*.12:0);
    const ty=base+(active?(pointer.y-base)*.085:0);
    const ease=still?1:1-exp(-dt*5);
    cx+=(tx-cx)*ease;
    cy+=(ty-cy)*ease;
    turn+=((mobile?-1.12:-.32)+(active?(pointer.x/w-.5)*.43:0)-turn)*ease;
    tilt+=((mobile?.57:.54)+(active?(pointer.y/h-.4)*.32:0)-tilt)*ease;
    if(!still){
      spin+=dt*(.14+momentum);
      momentum*=exp(-dt*1.7);
    }
    const glow=ctx.createRadialGradient(cx,cy,0,cx,cy,scale*290);
    glow.addColorStop(0,'#6a354b');glow.addColorStop(.16,'#311939');
    glow.addColorStop(.48,'#100e29');glow.addColorStop(1,'#04050c');
    ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#a6dfff';
    for(const [u,v,a] of dust){
      ctx.globalAlpha=.32+.23*sin(t+a);
      ctx.fillText(a>5?'+':'.',(u*w+8*t+a*6)%w,v*h+7*cos(t+a));
    }
    ctx.globalAlpha=1;
    if(still){spread=hold=0;pointer.held=false}
    else if(pointer.held){
      hold=Math.min(3,hold+dt);
      spread=Math.min(1,spread+dt*.39);
    }else{
      spread=Math.max(0,spread-dt/(2.6+hold*.65));
    }
    const c=cos(turn),s=sin(turn);
    for(const p of particles){
      const angle=p.angle+spin+.16*sin(t*.55+p.r*5);
      const radius=scale*337*p.r;
      const x=radius*cos(angle),y=radius*sin(angle)*tilt+p.z*scale;
      ctx.globalAlpha=p.alpha;
      const mix=spread**(1.1+p.delay*.85);
      const homeX=(cx+x*c-y*s)*(1-mix)+mix*(p.u*w+18*sin(t+p.angle));
      const homeY=(cy+y*c+x*s)*(1-mix)+mix*(p.v*h+18*cos(t+p.angle));
      const star=anchors[hover>=0?hover:p.anchor];
      if(star&&!still&&(hover>=0||spread>0)){
        const ax=star.x-homeX-p.dx,ay=star.y-homeY-p.dy;
        const pull=hover>=0?dt*36*exp(-(ax*ax+ay*ay)/12500):dt*12*mix*(1-spread);
        p.vx+=ax*pull;p.vy+=ay*pull;
      }
      if(still){p.dx=p.dy=p.vx=p.vy=0}
      else{
        const dx=homeX+p.dx-pointer.x,dy=homeY+p.dy-pointer.y;
        const d2=dx*dx+dy*dy;
        if(active&&d2<16000){
          const force=(1-d2/16000)**2*dt;
          const swirl=pointer.speed*145+(pointer.held?105:0);
          p.vx+=(dx*98-dy*swirl)*force;
          p.vy+=(dy*98+dx*swirl)*force;
        }
        p.vx-=(p.dx*10+p.vx*5.4)*dt;p.vy-=(p.dy*10+p.vy*5.4)*dt;
        p.dx+=p.vx*dt;p.dy+=p.vy*dt;
      }
      ctx.fillStyle=palette[p.color];
      ctx.fillText(p.glyph,homeX+p.dx,homeY+p.dy);
    }
    ctx.globalAlpha=1;
    pointer.speed*=exp(-dt*5);
    if(!still)schedule();
  }
  new ResizeObserver(()=>{
    w=canvas.clientWidth;h=canvas.clientHeight;
    cancelAnimationFrame(frame);frame=0;
    if(!w||!h)return;
    const ratio=Math.min(devicePixelRatio,2);
    canvas.width=w*ratio;canvas.height=h*ratio;
    scale=w<=760?Math.min(w/407,h/575):Math.min(w/543,h/344);
    size=Math.max(7,Math.min(12,scale*8));
    cx=w*.5;cy=h*.5;turn=w<=760?-1.12:-.32;
    measure();build();
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.font=size+'px Consolas, monospace';ctx.textAlign='center';ctx.textBaseline='middle';
    last=0;draw(Math.max(16,performance.now()));
  }).observe(canvas);
  function move(e){
    if(!w||!h||reduced.matches)return;
    if(e.target.closest("#hubMenu,.orbit-toggle,.service,.project-card")){pointer.inside=false;return}
    const now=performance.now();
    const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
    const distance=hypot(dx,dy);
    if(pointer.held){
      const rx=pointer.x-cx,ry=pointer.y-cy;
      const delta=(rx*dy-ry*dx)/(rx*rx+ry*ry+1600);
      spin+=delta;
      momentum=Math.max(-4,Math.min(4,momentum+delta*1.8));
    }
    if(pointer.inside)pointer.speed=Math.max(pointer.speed,Math.min(2,distance/Math.max(8,now-pointer.last)));
    Object.assign(pointer,{inside:true,x:e.clientX,y:e.clientY,last:now});
  }
  window.addEventListener('pointermove',move);
  window.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.target.closest('a,button,#hubMenu')||$('hubMenu').matches(':popover-open')||!w||!h||reduced.matches)return;
    move(e);pointer.held=true;hold=0;
    for(const p of particles){
      const a=Math.random()*Math.PI*2,force=210+Math.random()*760;
      p.vx+=cos(a)*force;p.vy+=sin(a)*force;
    }
  });
  function release(e){
    pointer.held=false;
    if(e.type!=='pointerup'||e.pointerType==='touch')pointer.inside=false;
  }
  for(const type of ['pointerup','pointercancel','blur'])window.addEventListener(type,release);
  document.addEventListener('pointerleave',release);
  for(const link of links){
    for(const event of ['pointerenter','pointerleave','focus','blur'])link.addEventListener(event,()=>{
      hover=links.findIndex(item=>item.matches(':hover,:focus-visible'));schedule();
    });
  }
  reduced.addEventListener('change',schedule);
  document.addEventListener('visibilitychange',schedule);
}
mountGalaxy($('sculpture'));
