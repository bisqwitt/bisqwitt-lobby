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
      spine:new Float32Array(51).fill(a),skin:paintSkin(id)}));
  function ripple(x,y){
    if(!reduced.matches)waves.push({x,y,start:time});
    if(waves.length>10)waves.shift();
  }
  // Build a high-resolution skin once. The head faces left in texture space.
  function paintSkin(id){
    const image=document.createElement('canvas');
    image.width=864;image.height=240;
    const g=image.getContext('2d');
    g.scale(2,2);g.translate(16,60);
    const gold=id===1,ink=id===3;
    const body=new Path2D('M0 0 C2 -24 42 -43 107 -44 C213 -46 270 -12 376 -9 L376 9 C270 12 213 46 107 44 C42 43 2 24 0 0Z');
    g.save();g.clip(body);
    g.fillStyle=gold?'#ffae27':ink?'#26383f':'#fff6df';g.fill(body);
    let seed=927+id*37;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    function patch(x,y,rx,ry,color){
      g.fillStyle=color;
      g.beginPath();
      for(let n=0;n<70;n++){
        const a=tau*n/70,k=.92+.09*cos(5*a)+.07*sin(9*a)+rand()*.12;
        g.lineTo(x+rx*k*cos(a),y+ry*k*sin(a));
      }
      g.closePath();g.fill();
    }
    if(gold){
      for(let i=0;i<22;i++)patch(rand()*360,rand()*86-43,rand()*34,rand()*18,'#ffdf70');
    }else{
      const red=ink?'#fff5df':'#f13d17';
      patch(46,0,25,23,red);
      if(id!==2){
        for(const x of [102,153,228,312]){
          patch(x,rand()*50-25,30+rand()*22,23+rand()*24,red);
          patch(x+20,rand()*70-35,12,13,red);
        }
        if(id===4||ink)for(let i=0;i<8;i++)patch(55+rand()*205,rand()*60-30,12,10,ink?'#ff6328':'#202735');
      }
    }
    g.font='9px Consolas,monospace';
    for(let i=0;i<35;i++)for(let j=-5;j<=5;j++){
      const x=79+i*9,y=10*j+(i%2)*5;
      g.strokeStyle='rgba(75,27,12,.18)';g.lineWidth=.85;
      g.beginPath();g.arc(x,y,6,-.96,.96);g.stroke();
      g.fillStyle='rgba(255,255,235,.48)';
      g.fillText(rand()>.7?'+':'.',x,y+2);
    }
    const light=g.createLinearGradient(0,-44,0,44);
    for(const [at,c] of [[0,'#18242688'],[.28,'#ffecbe13'],[.44,'#fffff948'],[.68,'#bd561311'],[1,'#131d3099']])light.addColorStop(at,c);
    g.fillStyle=light;g.fill(body);g.restore();
    for(const side of [-1,1]){
      g.save();g.scale(1,side);
      g.strokeStyle='#694c384d';g.lineWidth=1.8;g.beginPath();g.moveTo(65,37);g.quadraticCurveTo(83,30,82,11);g.stroke();
      for(const [x,y,r,c] of [[35,26,7,'#d29a4b'],[34,26,5.6,'#101419'],[32,24,1.9,'white']]){
        g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,tau);g.fill();
      }
      g.strokeStyle='#ffebcbcc';g.lineWidth=1.6;g.beginPath();g.moveTo(7,10);g.quadraticCurveTo(1,21,21,33);g.stroke();g.restore();
    }
    return image;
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
  function fin(x,y,angle,scale,side,tail,gold){
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(scale,side*scale);
    const shape=new Path2D(tail?'M-12 -5 Q32 9 128 57 Q105 5 58 0 Q32 -4 -12 -8Z':'M0 0 Q17 55 84 55 Q91 21 22 -5Z');
    const tint=ctx.createLinearGradient(0,0,110,30);
    tint.addColorStop(0,gold?'#ff9917':'#ffb994');tint.addColorStop(.62,gold?'#ffcf65bc':'#fff4deb5');tint.addColorStop(1,'#fffde966');
    ctx.fillStyle=tint;ctx.fill(shape);ctx.clip(shape);
    ctx.strokeStyle='#fffce9aa';ctx.lineWidth=1.2;
    for(let i=0;i<15;i++){
      ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(50,i*2-12,130,i*6);ctx.stroke();
    }
    ctx.restore();
  }
  function koi(f){
    const scale=length*f.size/500,gold=f.id===1;
    let x=f.u*w,y=f.v*h;
    const path=[];
    for(let i=0;i<=50;i++){
      const u=i/50;
      const a=f.spine[i]+Math.PI+(.025+u*u*(.46+f.speed*.55))*sin(f.phase-u*5.3);
      path.push({x,y,a});
      x+=7.5*scale*cos(a);y+=7.5*scale*sin(a);
    }
    ctx.beginPath();
    for(const p of path)ctx.lineTo(p.x+10*scale,p.y+22*scale);
    ctx.lineWidth=48*scale;ctx.lineCap='round';ctx.strokeStyle='#000c122e';ctx.stroke();
    const tail=path[50];
    for(const side of [-1,1]){
      fin(tail.x,tail.y,tail.a+side*.09*sin(f.phase),scale,side,true,gold);
      for(const i of [13,31]){
        const p=path[i],offset=side*scale*(i===13?32:18);
        fin(p.x-sin(p.a)*offset,p.y+cos(p.a)*offset,p.a+side*(.12+.24*sin(f.phase+i)),scale*(i===13?1:.55),side,false,gold);
      }
    }
    // Overlapping strips rotate independently, so bends travel down the back.
    for(let i=49;i>=0;i--){
      const p=path[i],start=i===0?-14:0;
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.a);
      ctx.drawImage(f.skin,2*(16+i*7.5+start),0,2*(10-start),240,start*scale,-60*scale,(10-start)*scale,120*scale);
      ctx.restore();
    }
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
