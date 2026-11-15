const $ = selector => document.querySelector(selector);
const sky = $('#sky');
const ctx = sky.getContext('2d');
const editor = $('#editor');
const pen = editor.getContext('2d');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const palette = [
 ['Amber','#ffb44b'], ['Ruby','#ff4560'], ['Rose','#ff89bd'],
 ['Violet','#b29bff'], ['Ice','#72cfff'], ['Jade','#78e6ae'],
 ['Silver','#e9f3ff'], ['Crimson','#db3153'], ['Tangerine','#ff762d'],
 ['Coral','#ff9b86'], ['Sunflower','#ffdc55'], ['Champagne','#ffe8b7'],
 ['Lime','#c4f45a'], ['Emerald','#35ca77'], ['Turquoise','#2de4d7'],
 ['Cobalt','#507bff'], ['Indigo','#7063ed'], ['Orchid','#e36ef4']
];
const shells = [
 ['chrysanthemum','Chrysanthemum','A full sphere of bright stars with fine golden trails.'],
 ['willow','Willow','Long, warm branches that fall slowly through the sky.'],
 ['peony','Peony','A fast, dense bloom with short, jewel-colored sparks.'],
 ['palm','Palm','A handful of heavy comets with branching tails.'],
 ['double','Double break','A bright outer shell followed by a second colored core.'],
 ['crackle','Crackle','A broad bloom that breaks into tiny sparkling clusters.']
];
let selected = 'chrysanthemum';
let color = palette[0][1];
let twoTone = false;
let fadeColor = '#ff89bd';
let points = [], history = [], drawing = false;
let width = 1, height = 1, previous = 0, launches = 0, lastDesign;
let particles = [], rockets = [], flashes = [], smoke = [], delayed = [];
let sound = false, audio;
const glowCache = new Map();
function glowSprite(tint) {
 if (glowCache.has(tint)) return glowCache.get(tint);
 const canvas = document.createElement('canvas');
 canvas.width = canvas.height = 64;
 const g = canvas.getContext('2d');
 const gradient = g.createRadialGradient(32,32,0,32,32,32);
 gradient.addColorStop(0,'#fff8e8');
 gradient.addColorStop(.08,tint);
 gradient.addColorStop(.25,tint+'70');
 gradient.addColorStop(1,tint+'00');
 g.fillStyle = gradient; g.fillRect(0,0,64,64);
 if (glowCache.size > 80) glowCache.clear();
 glowCache.set(tint,canvas);
 return canvas;
}
function drawGlow(x,y,r,tint,alpha) {
 ctx.globalAlpha = Math.max(0,alpha);
 ctx.drawImage(glowSprite(tint),x-r,y-r,r*2,r*2);
}
function updateShell() {
 document.querySelectorAll('.shell-button').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.shell === selected)));
 const shell = shells.find(s => s[0] === selected);
 $('#shell-name').textContent = shell?.[1] || (selected === 'text' ? 'Sky writing' : 'Custom shape');
 $('#shell-help').textContent = shell?.[2] || 'Your drawing becomes the silhouette of the burst.';
 $('#launch').disabled = ['custom','text'].includes(selected) && points.length === 0;
}
shells.forEach(([id,label]) => {
 const button = document.createElement('button');
 button.className = 'shell-button'; button.dataset.shell = id;
 const icon = document.createElement('canvas'); icon.width = 112; icon.height = 80;
 const g = icon.getContext('2d');
 const count = id === 'palm' ? 8 : 26;
 g.strokeStyle = '#edc58a'; g.lineWidth = 1.3;
 for (let i=0;i<count;i++) {
  const angle = i/count*Math.PI*2;
  const radius = id === 'double' && i%2 ? 16 : 30;
  const x = 56+Math.cos(angle)*radius, y = 37+Math.sin(angle)*radius;
  g.beginPath(); g.moveTo(56+Math.cos(angle)*7,37+Math.sin(angle)*7);
  if (id === 'willow') g.quadraticCurveTo(x,y-12,x,y+10);
  else g.lineTo(x,y);
  g.stroke(); g.fillStyle='#fff0cd';g.fillRect(x-1,y-1,2,2);
 }
 button.append(icon,document.createTextNode(label));
 button.onclick = () => { selected=id; updateShell(); };
 $('#shells').append(button);
});
function selectSwatch(container, value) {
 container.querySelectorAll('.swatch').forEach(button => {
  button.setAttribute('aria-pressed', String(button.dataset.color === value));
 });
}
function chooseColor(value, name) {
 color = value;
 $('#color-name').textContent = name;
 $('#custom-color').value = value;
 selectSwatch($('#palette'), value);
}
function chooseFadeColor(value) {
 fadeColor = value;
 $('#fade-name').textContent = palette.find(([, tint]) => tint === value)?.[0] || value.toUpperCase();
 selectSwatch($('#fade-palette'), value);
}
function renderPalette(container, choose) {
 for (const [name, value] of palette) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'swatch';
  button.dataset.color = value;
  button.style.setProperty('--color', value);
  button.setAttribute('aria-label', name);
  button.title = name;
  button.onclick = () => choose(value, name);
  container.append(button);
 }
}
function setColorFade(enabled) {
 twoTone = enabled;
 $('#color-mode').setAttribute('aria-pressed', String(enabled));
 $('#secondary-row').hidden = !enabled;
}
renderPalette($('#palette'), chooseColor);
renderPalette($('#fade-palette'), chooseFadeColor);
chooseFadeColor(fadeColor);
$('#custom-color').oninput = event => chooseColor(event.target.value, 'Custom');
$('#color-mode').onclick = () => setColorFade(!twoTone);
const formatters = {
 spread:v=>v<.85?'Compact':v>1.1?'Wide':'Medium',
 height:v=>v<.4?'Low':v>.5?'High':'Medium',
 density:v=>String(v), duration:v=>v.toFixed(1)+' s'
};
Object.entries(formatters).forEach(([id,format])=>$('#'+id).oninput=e=>$('#'+id+'-value').textContent=format(Number(e.target.value)));
function drawEditor() {
 pen.clearRect(0,0,600,600);pen.strokeStyle='#40505d';pen.lineWidth=1;
 [85,170,250].forEach(r=>{pen.beginPath();pen.arc(300,300,r,0,7);pen.stroke();});
 points.forEach(p=>{pen.fillStyle=p.color;pen.beginPath();pen.arc(300+p.x*240,300+p.y*240,3,0,7);pen.fill();});
 $('#undo').disabled=history.length===0;updateShell();
}
function remember(){history.push(points.map(p=>({...p})));if(history.length>30)history.shift();}
function preset(shape){
 remember();points=[];
 for(let i=0;i<150;i++){
  const t=i/150*Math.PI*2;let x,y;
  if(shape==='heart'){x=16*Math.sin(t)**3/20;y=-(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))/20;}
  else if(shape==='star'){
   const position=i/150*10,k=Math.floor(position),f=position-k;
   const a=k*Math.PI/5-Math.PI/2,b=(k+1)*Math.PI/5-Math.PI/2;
   const ra=k%2?.38:.85,rb=k%2?.85:.38;
   x=Math.cos(a)*ra*(1-f)+Math.cos(b)*rb*f;y=Math.sin(a)*ra*(1-f)+Math.sin(b)*rb*f;
  }else{x=Math.cos(t)*.8;y=Math.sin(t)*.8;}
  points.push({x,y,color});
 }
 selected='custom';drawEditor();
}
function addPoint(event){
 const rect=editor.getBoundingClientRect();
 const x=((event.clientX-rect.left)/rect.width*600-300)/240;
 const y=((event.clientY-rect.top)/rect.height*600-300)/240;
 if(Math.hypot(x,y)>1.03||points.length>=500)return;
 const last=points.at(-1);if(last&&Math.hypot(last.x-x,last.y-y)<.025)return;
 points.push({x,y,color});selected='custom';drawEditor();
}
editor.onpointerdown=e=>{remember();drawing=true;editor.setPointerCapture(e.pointerId);addPoint(e);};
editor.onpointermove=e=>{if(drawing)addPoint(e);};
editor.onpointerup=editor.onpointercancel=()=>drawing=false;
document.querySelectorAll('[data-shape]').forEach(b=>b.onclick=()=>preset(b.dataset.shape));
$('#undo').onclick=()=>{if(history.length)points=history.pop();selected='custom';drawEditor();};
$('#clear').onclick=()=>{remember();points=[];selected='custom';drawEditor();};
function resize(){
 const rect=sky.getBoundingClientRect();width=rect.width;height=rect.height;
 const ratio=Math.min(devicePixelRatio,2);sky.width=width*ratio;sky.height=height*ratio;ctx.setTransform(ratio,0,0,ratio,0,0);
}
new ResizeObserver(resize).observe(sky);
function noise(duration,volume,frequency,delay=0){
 if(!sound||!audio)return;
 const buffer=audio.createBuffer(1,audio.sampleRate*duration,audio.sampleRate);
 const data=buffer.getChannelData(0);
 for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*Math.exp(-i/(data.length*.22));
 const source=audio.createBufferSource();source.buffer=buffer;
 const filter=audio.createBiquadFilter();filter.type='lowpass';filter.frequency.value=frequency;
 const gain=audio.createGain();gain.gain.value=volume;
 source.connect(filter);filter.connect(gain);gain.connect(audio.destination);source.start(audio.currentTime+delay);
}
function soundBurst(){
 const delay = soundDelay();
 const volume = 1 - (viewingDistance - 100) / 1000;
 noise(1.8,.55*volume,450,delay);noise(.16,.16*volume,2400,delay);
 if(!sound||!audio)return;
 const oscillator=audio.createOscillator(),gain=audio.createGain();
 oscillator.frequency.setValueAtTime(95,audio.currentTime+delay);
 oscillator.frequency.exponentialRampToValueAtTime(28,audio.currentTime+delay+.43);
 gain.gain.setValueAtTime(.25,audio.currentTime+delay);gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+delay+.58);
 oscillator.connect(gain);gain.connect(audio.destination);oscillator.start(audio.currentTime+delay);oscillator.stop(audio.currentTime+delay+.63);
}
function sparkFadeProgress(lifeFraction) {
 const progress = Math.min(1, Math.max(0, (lifeFraction - .24) / .58));
 return progress * progress * (3 - 2 * progress);
}
function mixSparkColors(start, end, progress) {
 const channels = [16, 8, 0].map(shift => {
  const from = (start >> shift) & 255;
  const to = (end >> shift) & 255;
  return Math.round(from + (to - from) * progress);
 });
 return `rgb(${channels.join(', ')})`;
}
function spark(x,y,vx,vy,options={}){
 particles.push({x,y,vx,vy,age:0,life:options.life??3,drag:options.drag??.75,gravity:options.gravity??30,tint:options.tint??color,secondary:options.secondary,fadeOffset:options.fadeOffset??0,fadeFrom:options.secondary ? parseInt((options.tint??color).slice(1),16) : 0,fadeTo:options.secondary ? parseInt(options.secondary.slice(1),16) : 0,hold:options.hold??0,trail:[],trailTime:options.trailTime??.3,size:options.size??1,emit:options.emit??false,emitClock:0,crackle:options.crackle??false,depth:options.depth??1});
}
function burst(x,y,design,inner=false){
 const radius=Math.min(width*.37,height*.34)*design.spread*sceneScale();
 const speed=radius*(inner?.65:1.2);
 const type=design.shell;
 const custom = type === 'custom' || type === 'text';
 const total=custom?design.points.length:type==='palm'?Math.round(design.density/14):design.density;
 flashes.push({x,y,age:0,color:design.color,size:inner?55:110});
 smoke.push({x,y,age:0,size:radius*.5,color:design.color});
 for(let i=0;i<total;i++){
  const a=Math.random()*Math.PI*2;
  const z=Math.random()*2-1;
  const sphere=Math.sqrt(1-z*z);
  let vx=Math.cos(a)*sphere*speed,vy=Math.sin(a)*sphere*speed;
  let tint = inner && design.twoTone ? design.secondary : design.color;
  if(custom){const p=design.points[i];vx=p.x*speed;vy=p.y*speed;tint=p.color;}
  if(type==='ring'){vx=Math.cos(i/total*Math.PI*2)*speed;vy=Math.sin(i/total*Math.PI*2)*speed;}
  if(type==='palm'){const angle=i/total*Math.PI*2;vx=Math.cos(angle)*speed;vy=Math.sin(angle)*speed*.8-30;}
  const variation=custom?1:.88+Math.random()*.24;
  const long=type==='willow'||type==='palm';
  spark(x,y,vx*variation,vy*variation,{
   life:design.duration*(custom?1:.7+Math.random()*.5)*(long?1.25:1),
   hold:custom?Math.max(.8,design.duration-1.2):0,
   tint,secondary:design.twoTone?design.secondary:null,
   drag:long?.55:.9,gravity:long?40:26,
   trailTime:type==='peony'?.12:long?.65:.34,
   size:type==='palm'?2: .7+Math.random()*.55,
   emit:type!=='peony'&&!custom,crackle:type==='crackle',depth:.7+(z+1)*.25
  });
 }
 for(let i=0;i<32;i++){
  const a=Math.random()*Math.PI*2,s=Math.random()*speed*.4;
  spark(x,y,Math.cos(a)*s,Math.sin(a)*s,{life:.25+Math.random()*.35,tint:inner && design.twoTone ? design.secondary : design.color,trailTime:.12,size:1.2});
 }
 if(type==='double'&&!inner)delayed.push({wait:.38,x,y,design,inner:true});
 if(!inner){
  for(const stage of design.stages || []){
   delayed.push({wait:stage.delay,x,y,inner:false,design:{...design,...stage,stages:[],twoTone:false,points:[],text:'',density:Math.round(design.density*.7)}});
  }
 }
 soundBurst();
}
function designFromControls(){
 return studioDesign({shell:selected,color,secondary:fadeColor,twoTone,points:structuredClone(points),spread:Number($('#spread').value),altitude:Number($('#height').value),density:Number($('#density').value),duration:Number($('#duration').value)});
}
async function launch(design){
 if(playing||paused){notify('Stop the show before previewing a firework.');return;}
 if(rockets.length+scheduledLaunches.length>=30){notify('Let these shells burst before launching more.');return;}
 if(!recipeReady(design)){notify('Draw a shape before launching.');return;}
 if(sound && !audio){
  try{audio=new(window.AudioContext||window.webkitAudioContext)();await audio.resume();}
  catch{sound=false;$('#sound').textContent='Sound off';$('#sound').setAttribute('aria-pressed','false');}
 }
 if(playing||paused)return;
 lastDesign=structuredClone(design);
 $('#replay').disabled=false;
 scheduleRecipe(design);
 revealSky();
 notify('Shell away. You can launch another.');
}
function launchSingle(design,position=.5){
 launches++;
 $('#count').textContent=launches+' firework'+(launches===1?'':'s')+' launched';
 $('.sky-title').style.opacity='0';
 const flight=1.55,ground=height*.81,target=height*(1-design.altitude)*.8;
 const gravity=height*.25,vy=(target-ground-.5*gravity*flight*flight)/flight;
 rockets.push({x:width*position,y:ground,vx:design.letter?0:(Math.random()-.5)*8,vy,gravity,age:0,flight,design:structuredClone(design),trail:[],emitClock:0});
 noise(.6,.09,1300);
}
$('#launch').onclick=()=>launch(designFromControls());
$('#replay').onclick=()=>{if(lastDesign)launch(lastDesign);};
$('#sound').onclick=async()=>{
 sound=!sound;
 if(!sound&&audio){audio.close().catch(()=>{});audio=null;}
 if(sound){try{audio??=new(window.AudioContext||window.webkitAudioContext)();if(!paused)await audio.resume();}catch{sound=false;$('#message').textContent='Sound is unavailable in this browser.';}}
 $('#sound').textContent=sound?'Sound on':'Sound off';$('#sound').setAttribute('aria-pressed',String(sound));
};
$('#expand').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('main').requestFullscreen();}catch{$('#message').textContent='Full screen is unavailable in this browser.';}};
function renderTrail(p,alpha){
 const trail=p.trail;
 if(trail.length<2)return;
 ctx.strokeStyle=p.tint;ctx.lineWidth=p.size*p.depth;
 // Three tapered sections keep the tail faint and the leading edge hot.
 for(let part=0;part<3;part++){
  const start=Math.floor(part*(trail.length-1)/3),end=Math.floor((part+1)*(trail.length-1)/3);
  ctx.globalAlpha=alpha*(.12+part*.22);ctx.beginPath();ctx.moveTo(trail[start].x,trail[start].y);
  for(let j=start+1;j<=end;j++)ctx.lineTo(trail[j].x,trail[j].y);
  ctx.stroke();
 }
}
function frame(time){
 const frozen = typeof paused !== 'undefined' && paused;
 const dt=Math.min((time-previous)/1000,.04);previous=time;
 if(frozen){requestAnimationFrame(frame);return;}
 if(typeof tickStudio === 'function')tickStudio(dt);
 ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;ctx.fillStyle='#080e18';ctx.fillRect(0,0,width,height);
 const atmosphere=ctx.createLinearGradient(0,0,0,height);atmosphere.addColorStop(0,'#080e18');atmosphere.addColorStop(1,'#152332');ctx.fillStyle=atmosphere;ctx.fillRect(0,0,width,height);
 ctx.fillStyle='#a4b4c8';
 for(let i=0;i<65;i++){
  const x=((Math.sin(i*127.1)*43758.5453)%1+1)%1*width,y=((Math.sin(i*311.7)*96321.34)%1+1)%1*height*.88;
  ctx.globalAlpha=.15+(i%4)*.09;ctx.fillRect(x,y,i%9===0?1.2:.7,.8);
 }
 ctx.globalAlpha=1;
 smoke=smoke.filter(p=>{
  p.age+=dt;if(p.age>5)return false;
  const illumination=flashes.reduce((sum,f)=>sum+Math.max(0,1-f.age/.5)*.15,0);
  ctx.globalCompositeOperation='source-over';ctx.globalAlpha=(.025+illumination)*(1-p.age/5);
  ctx.fillStyle=p.color;ctx.beginPath();ctx.ellipse(p.x+p.age*5,p.y-p.age*9,p.size*(.4+p.age*.2),p.size*(.25+p.age*.12),0,0,7);ctx.fill();return true;
 });
 ctx.globalCompositeOperation='lighter';
 flashes=flashes.filter(f=>{
  f.age+=dt;if(f.age>.5)return false;
  const intensity=Math.exp(-f.age*16)*(reducedMotion?.2:1);
  drawGlow(f.x,f.y,f.size*(1+f.age*3),f.color,intensity*.8);
  drawGlow(f.x,f.y,28+f.age*70,'#fff8e8',intensity);
  if(!reducedMotion){ctx.globalAlpha=intensity*.035;ctx.fillStyle=f.color;ctx.fillRect(0,0,width,height);}
  return true;
 });
 const readyBursts=[];
 delayed=delayed.filter(d=>{d.wait-=dt;if(d.wait>0)return true;readyBursts.push(d);return false;});
 readyBursts.forEach(d=>burst(d.x,d.y,d.design,d.inner));
 rockets=rockets.filter(r=>{
  r.age+=dt;r.vy+=r.gravity*dt;r.x+=r.vx*dt;r.y+=r.vy*dt;
  r.trail.push({x:r.x,y:r.y});if(r.trail.length>18)r.trail.shift();
  const trailColor = r.design.color;
  renderTrail({...r,tint:trailColor,size:1,depth:1},.65);drawGlow(r.x,r.y,12,trailColor,.9);
  r.emitClock+=dt;
  while(r.emitClock>.018){r.emitClock-=.018;spark(r.x,r.y,(Math.random()-.5)*18,25+Math.random()*35,{life:.3+Math.random()*.35,tint:trailColor,drag:1.5,trailTime:.1,size:.6});}
  if(r.age>=r.flight){burst(r.x,r.y,r.design);return false;}return true;
 });
 const newborn=[];
 particles=particles.filter(p=>{
  p.age+=dt;if(p.age>=p.life)return false;
  const drag=Math.exp(-p.drag*dt);p.vx*=drag;p.vy=p.vy*drag+(p.age>p.hold?p.gravity:0)*dt;
  p.x+=p.vx*dt;p.y+=p.vy*dt;
  p.trail.push({x:p.x,y:p.y,age:p.age});while(p.trail.length>1&&p.age-p.trail[0].age>p.trailTime)p.trail.shift();
  const fraction=p.age/p.life;
  const fade = p.secondary ? sparkFadeProgress(p.fadeOffset + (1 - p.fadeOffset) * fraction) : 0;
  const tint = fade === 0 ? p.tint : fade === 1 ? p.secondary : mixSparkColors(p.fadeFrom, p.fadeTo, fade);
  p.visibleTint = tint;
  const alpha=Math.min(1,(1-fraction)*3)*(.85+Math.sin(p.age*31+p.depth*70)*.15);
  renderTrail({...p,tint},alpha);
  const glowRadius = (p.size * 4 + 2) * p.depth;
  if (fade < 1) drawGlow(p.x, p.y, glowRadius, p.tint, alpha * .42 * (1 - fade));
  if (fade > 0) drawGlow(p.x, p.y, glowRadius, p.secondary, alpha * .42 * fade);
  ctx.globalAlpha=alpha;ctx.fillStyle=p.age<.18?'#fff9e5':tint;ctx.fillRect(p.x-p.size*.5,p.y-p.size*.5,p.size,p.size);
  p.emitClock+=dt;
  if(p.emit&&p.emitClock>.055&&fraction<.8){
   p.emitClock=0;newborn.push({x:p.x,y:p.y,vx:p.vx*.1+(Math.random()-.5)*12,vy:p.vy*.1,options:{life:.25+Math.random()*.5,tint:p.tint,secondary:p.secondary,fadeOffset:fraction,drag:1.3,trailTime:.12,size:.55}});
  }
  if(p.crackle&&fraction>.6){
   p.crackle=false;noise(.13,.025,3800);
   for(let j=0;j<6;j++){const a=Math.random()*Math.PI*2;newborn.push({x:p.x,y:p.y,vx:Math.cos(a)*22,vy:Math.sin(a)*22,options:{life:.2+Math.random()*.3,tint:p.tint,secondary:p.secondary,fadeOffset:fraction,trailTime:.08,size:.7}});}
  }
  return true;
 });
 newborn.forEach(p=>spark(p.x,p.y,p.vx,p.vy,p.options));
 if(particles.length>5500)particles=particles.slice(-5500);
 ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
 if(typeof renderScene === 'function')renderScene(time/1000);
 requestAnimationFrame(frame);
}
chooseColor(color,'Amber');updateShell();drawEditor();resize();requestAnimationFrame(frame);
