const stage=document.getElementById('dreamland');
const canvas=document.getElementById('dreamWorld');
const toggle=document.getElementById('motionToggle');
const motionText=document.getElementById('motionText');
const motionIcon=document.getElementById('motionIcon');
const hint=document.getElementById('dreamHint');
const motionPreference=matchMedia('(prefers-reduced-motion: reduce)');
const pointer={x:.5,y:.5,targetX:.5,targetY:.5,presence:0,targetPresence:0};
const tear={x:.5,y:.5,age:99};
let paused=motionPreference.matches,realm=0,targetRealm=0;
let time=0,last=0,frame=0,gpu=null;
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));

const vertexSource=`
attribute vec2 a_position;
varying vec2 v_uv;
void main(){
  v_uv=(a_position+1.0)*0.5;
  gl_Position=vec4(a_position,0.0,1.0);
}
`;

const fragmentSource=`
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_day;
uniform sampler2D u_night;
uniform vec2 u_resolution;
uniform vec2 u_imageRatio;
uniform vec2 u_pointer;
uniform float u_time;
uniform float u_presence;
uniform float u_realm;
uniform vec3 u_tear;

float hash(vec2 p){
  return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);
}
vec2 cover(vec2 p,float ratio,float screenRatio){
  vec2 scale=vec2(min(1.0,screenRatio/ratio),min(1.0,ratio/screenRatio));
  return (p-0.5)*scale+0.5;
}
vec3 tape(sampler2D image,vec2 uv,float split){
  uv=clamp(uv,vec2(0.001),vec2(0.999));
  vec2 d=vec2(split,0.0);
  return vec3(texture2D(image,clamp(uv+d,0.001,0.999)).r,
              texture2D(image,uv).g,
              texture2D(image,clamp(uv-d,0.001,0.999)).b);
}
void main(){
  float t=u_time;
  float aspect=u_resolution.x/max(1.0,u_resolution.y);
  vec2 p=v_uv;
  vec2 cursorDelta=(p-u_pointer)*vec2(aspect,1.0);
  float r=length(cursorDelta);
  float lens=exp(-r*r*32.0)*u_presence;
  float closeLens=exp(-r*r*90.0)*u_presence;
  // Slow, irregular breathing and modest perspective parallax.
  vec2 uv=(p-0.5)*(0.958+0.009*sin(t*0.26))+0.5;
  uv+=(u_pointer-0.5)*0.027*u_presence;
  uv.x+=0.0035*sin(p.y*10.0+t*0.27)+0.0015*sin(p.y*35.0-t*0.36);
  uv.y+=0.0025*sin(p.x*9.0+t*0.31);
  // The image melts around the observer instead of simply following the cursor.
  float spin=0.23*lens*sin(1.1+t*0.45);
  vec2 warped=mat2(cos(spin),-sin(spin),sin(spin),cos(spin))*cursorDelta;
  uv+=(warped-cursorDelta)*vec2(1.0/aspect,1.0);
  uv+=vec2(sin(r*30.0-t*1.35)*cursorDelta.x/aspect,
           sin(r*30.0-t*1.35)*cursorDelta.y)*0.11*lens;
  // Slow overlapping VHS head-tracking bands.
  float band=pow(max(0.0,sin(p.y*46.0+t*0.75)),18.0);
  float band2=pow(max(0.0,sin(p.y*24.0-t*0.43)),16.0);
  uv.x+=band*0.008*sin(t*0.81+p.y*66.0)+band2*0.004;
  uv.x+=lens*0.013*sin(p.y*168.0+t*2.3);
  uv.x+=lens*0.005*sin(p.y*39.0-t*0.95);
  // A click sends a travelling fault line through the tape.
  vec2 clickDelta=(p-u_tear.xy)*vec2(aspect,1.0);
  float clickDist=length(clickDelta);
  float trail=clickDist-u_tear.z*0.48;
  float wave=exp(-trail*trail*180.0)*exp(-u_tear.z*0.62);
  uv+=clickDelta/max(0.04,clickDist)*vec2(1.0/aspect,1.0)*wave*0.013*sin(trail*58.0);
  uv.x+=0.010*wave*sin(p.y*95.0);
  float split=0.00125+0.007*closeLens+0.0025*band+0.003*wave;
  vec3 day=tape(u_day,cover(uv,u_imageRatio.x,aspect),split);
  vec3 night=tape(u_night,cover(uv,u_imageRatio.y,aspect),split);
  // The other world leaks through a moving local window before it takes over.
  float glimpse=closeLens*0.62*(0.84+0.16*sin(p.y*32.0+t*0.8));
  float realm=mix(u_realm,1.0-u_realm,glimpse);
  realm=clamp(realm+wave*0.065*sin(trail*22.0),0.0,1.0);
  vec3 color=mix(day,night,realm);
  float line=sin(p.y*870.0+t*0.26)*0.5+0.5;
  color*=0.974+line*0.026;
  // Soft analog noise: never an intense flash or strobe.
  float grain=hash(floor(p*min(u_resolution,vec2(1700.0,1000.0)))+floor(t*7.0)*vec2(13.0,41.0))-0.5;
  color+=grain*(0.022+0.026*lens);
  color+=vec3(0.025,0.004,0.032)*wave;
  float vignette=smoothstep(0.26,0.86,length((p-0.5)*vec2(1.0,0.75)));
  color*=1.0-0.115*vignette;
  gl_FragColor=vec4(clamp(color,0.0,1.0),1.0);
}
`;

function loadImage(url){
  return new Promise((resolve,reject)=>{
    const image=new Image();
    image.onload=()=>resolve(image);
    image.onerror=()=>reject(new Error('Traumwelt konnte nicht geladen werden.'));
    image.src=url;
  });
}

function createRenderer(gl,images){
  function shader(type,source){
    const result=gl.createShader(type);
    gl.shaderSource(result,source);gl.compileShader(result);
    if(!gl.getShaderParameter(result,gl.COMPILE_STATUS)){
      const message=gl.getShaderInfoLog(result);gl.deleteShader(result);throw Error(message||'Shader fehlgeschlagen');
    }
    return result;
  }
  const v=shader(gl.VERTEX_SHADER,vertexSource);
  const hasHigh=gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision>0;
  const f=shader(gl.FRAGMENT_SHADER,hasHigh?fragmentSource:fragmentSource.replace('precision highp float;','precision mediump float;'));
  const program=gl.createProgram();
  gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);
  gl.deleteShader(v);gl.deleteShader(f);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||'Programm fehlgeschlagen');
  gl.useProgram(program);
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const position=gl.getAttribLocation(program,'a_position');
  gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
  const locations=Object.fromEntries(['u_day','u_night','u_resolution','u_imageRatio','u_pointer','u_time','u_presence','u_realm','u_tear'].map(name=>[name,gl.getUniformLocation(program,name)]));
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
  for(let i=0;i<images.length;i++){
    const image=images[i],texture=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
  }
  gl.uniform1i(locations.u_day,0);gl.uniform1i(locations.u_night,1);
  gl.uniform2f(locations.u_imageRatio,images[0].naturalWidth/images[0].naturalHeight,images[1].naturalWidth/images[1].naturalHeight);
  return {
    render(){
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform2f(locations.u_resolution,canvas.width,canvas.height);
      gl.uniform2f(locations.u_pointer,pointer.x,pointer.y);
      gl.uniform1f(locations.u_time,time);
      gl.uniform1f(locations.u_presence,pointer.presence);
      gl.uniform1f(locations.u_realm,realm);
      gl.uniform3f(locations.u_tear,tear.x,tear.y,Math.min(tear.age,99));
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
  };
}

async function initialize(){
  try{
    const gl=canvas.getContext('webgl',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'low-power'});
    if(!gl)return;
    const images=await Promise.all([loadImage('/dreamland-world.png'),loadImage('/dreamland-night.png')]);
    gpu=createRenderer(gl,images);
    resize();gpu.render();stage.classList.add('gpu-ready');
    requestFrame();
  }catch{
    // WebGL is optional: the two worlds remain interactive through CSS.
    gpu=null;stage.classList.remove('gpu-ready');requestFrame();
  }
}
function resize(){
  const w=Math.max(1,stage.clientWidth),h=Math.max(1,stage.clientHeight);
  const scale=Math.min(devicePixelRatio||1,1.35,Math.sqrt(1800000/(w*h)));
  canvas.width=Math.max(1,Math.round(w*scale));
  canvas.height=Math.max(1,Math.round(h*scale));
  requestFrame();
}
function updatePointer(event){
  const rect=stage.getBoundingClientRect();
  pointer.targetX=clamp((event.clientX-rect.left)/rect.width,0,1);
  pointer.targetY=1-clamp((event.clientY-rect.top)/rect.height,0,1);
  pointer.targetPresence=1;
}
function switchWorld(){
  if(paused)return;
  targetRealm=targetRealm===0?1:0;
  tear.x=pointer.targetX;tear.y=pointer.targetY;tear.age=0;
  requestFrame();
}
function renderFallback(){
  stage.style.setProperty('--drift-x',((pointer.x-.5)*-20*pointer.presence+Math.sin(time*.26)*3).toFixed(2)+'px');
  stage.style.setProperty('--drift-y',((pointer.y-.5)*20*pointer.presence+Math.sin(time*.21)*2).toFixed(2)+'px');
  stage.style.setProperty('--night',realm.toFixed(4));
  stage.style.setProperty('--look-x',(pointer.x*100).toFixed(2)+'%');
  stage.style.setProperty('--look-y',((1-pointer.y)*100).toFixed(2)+'%');
  stage.style.setProperty('--peek-opacity',(pointer.presence*.65).toFixed(3));
  stage.style.setProperty('--peek-image',realm>.5?'url("/dreamland-world.png")':'url("/dreamland-night.png")');
}
function requestFrame(){
  if(!frame&&!document.hidden)frame=requestAnimationFrame(tick);
}
function tick(now){
  frame=0;
  if(document.hidden){last=0;return}
  const dt=last?Math.min(.06,(now-last)/1000):0;
  last=paused?0:now;
  if(!paused){
    time+=dt;
    tear.age+=dt;
    const smooth=1-Math.exp(-dt*7);
    pointer.x+=(pointer.targetX-pointer.x)*smooth;
    pointer.y+=(pointer.targetY-pointer.y)*smooth;
    pointer.presence+=(pointer.targetPresence-pointer.presence)*smooth;
    realm+=(targetRealm-realm)*(1-Math.exp(-dt*1.35));
    if(Math.abs(targetRealm-realm)<.0002)realm=targetRealm;
  }
  if(gpu)gpu.render();else renderFallback();
  if(!paused)requestFrame();
}
function setPaused(value){
  paused=value;last=0;
  toggle.setAttribute('aria-pressed',String(paused));
  motionText.textContent=paused?'Fortsetzen':'Pause';
  motionIcon.textContent=paused?'▷':'Ⅱ';
  if(paused){pointer.targetPresence=0;pointer.presence=0;hint.textContent='Die Welt ruht.'}
  else hint.textContent=matchMedia('(pointer: coarse)').matches?'Berühre die Welt. Tippe, um tiefer zu träumen.':'Bewege die Maus. Klicke, um tiefer zu träumen.';
  if(frame){cancelAnimationFrame(frame);frame=0}
  requestFrame();
}
canvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault();gpu=null;stage.classList.remove('gpu-ready');requestFrame();
});
canvas.addEventListener('webglcontextrestored',initialize);
stage.addEventListener('pointermove',event=>{
  if(paused||event.target.closest('button,a')){pointer.targetPresence=0;return}
  updatePointer(event);
});
stage.addEventListener('pointerleave',()=>{pointer.targetPresence=0});
stage.addEventListener('pointerdown',event=>{
  if(paused||event.target.closest('button,a')||event.button!==0)return;
  updatePointer(event);switchWorld();
});
stage.addEventListener('pointerup',event=>{if(event.pointerType!=='mouse')pointer.targetPresence=0});
stage.addEventListener('pointercancel',()=>{pointer.targetPresence=0});
toggle.addEventListener('click',()=>setPaused(!paused));
motionPreference.addEventListener('change',event=>setPaused(event.matches));
addEventListener('resize',resize);
document.addEventListener('visibilitychange',()=>{
  last=0;if(document.hidden&&frame){cancelAnimationFrame(frame);frame=0}
  else requestFrame();
});
addEventListener('keydown',event=>{
  if(event.key==='Escape')location.href='/';
  if(event.key===' '&&event.target===document.body){event.preventDefault();switchWorld()}
});
setPaused(paused);
resize();
initialize();

