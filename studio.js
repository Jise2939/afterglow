const storageKey = 'afterglow-studio-v1';
const shellTypes = [...shells.map(shell => shell[0]), 'custom', 'text', 'ring'];
const clone = value => structuredClone(value);
const newId = () => crypto.randomUUID();
const clamp = (value, min, max) => Math.min(max, Math.max(min, Number(value)));
let stages = [];
let textRecipe = null;
let fireworkBox = [];
let savedShows = [];
let cues = [];
let activeCue = null;
let playing = false;
let paused = false;
let startingPlayback = false;
let playbackAttempt = 0;
let undoStack = [], redoStack = [];
let insertAt = 0, insertPosition = .5;
let restoredDraft = null;
let showTime = 0;
let playback = [];
let scheduledLaunches = [];
let previewTime = 0;
let locationMode = 'lake';
let viewingDistance = 250;
let editingId = null;
let loadedShowId = null;
let initialStorageError = '';

function notify(text) { $('#message').textContent = text; }
function revealSky() {
 if(innerWidth <= 750) $('.sky').scrollIntoView({behavior:reducedMotion?'instant':'smooth',block:'start'});
}
function safeColor(value) { return /^#[\da-f]{6}$/i.test(value) ? value : '#ffb44b'; }
function numberOr(value, fallback, min, max) {
 return Number.isFinite(Number(value)) ? clamp(value, min, max) : fallback;
}
function cleanDesign(value) {
 if (!value || typeof value !== 'object' || !shellTypes.includes(value.shell)) throw new Error('Invalid firework recipe');
 const design = {
  shell: value.shell, color: safeColor(value.color), secondary: safeColor(value.secondary), twoTone: Boolean(value.twoTone),
  spread: numberOr(value.spread, 1, .3, 1.3), altitude: numberOr(value.altitude, .55, .3, .65),
  density: numberOr(value.density, 180, 80, 320), duration: numberOr(value.duration, 3.2, 2, 5),
  points: (Array.isArray(value.points) ? value.points : []).slice(0,700).filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)).map(p => ({ x: clamp(p.x,-1.2,1.2), y: clamp(p.y,-1.2,1.2), color: safeColor(p.color) })),
  stages: (Array.isArray(value.stages) ? value.stages : []).slice(0,3).map(stage => ({
   delay: numberOr(stage.delay, .6, .2, 3), shell: shells.some(s => s[0] === stage.shell) || stage.shell === 'ring' ? stage.shell : 'peony',
   color: safeColor(stage.color), spread: numberOr(stage.spread, .65, .3, 1.2)
  })),
  text: String(value.text || '').slice(0,24), textMode: value.textMode === 'letters' ? 'letters' : 'whole'
 };
 if ((design.shell === 'custom' || design.shell === 'text') && !design.points.length) throw new Error('This shape has no sparks');
 return design;
}
function cleanShow(value, preserveIds=false) {
 if (!value || !Array.isArray(value.cues) || value.cues.length > 60) throw new Error('Choose an Afterglow show file with up to 60 cues.');
 return {
  id: preserveIds && typeof value.id === 'string' ? value.id : newId(), name: String(value.name || 'Untitled show').slice(0,48),
  location: ['lake','rooftop','hills'].includes(value.location) ? value.location : 'lake',
  distance: numberOr(value.distance,250,100,800),
  cues: value.cues.map(cue => ({ id: preserveIds && typeof cue.id === 'string' ? cue.id : newId(), name: String(cue.name || 'Firework').slice(0,48), at: numberOr(cue.at,0,0,18.4), position: numberOr(cue.position,.5,.2,.8), count: Math.round(numberOr(cue.count,1,1,3)), design: cleanDesign(cue.design) }))
 };
}
try {
 const stored = JSON.parse(localStorage.getItem(storageKey) || 'null');
 if (stored?.version === 1) {
  for (const item of (stored.fireworks || []).slice(0,60)) {
   try { fireworkBox.push({ id:typeof item.id==='string'?item.id:newId(), name:String(item.name || 'Untitled firework').slice(0,48), design:cleanDesign(item.design) }); } catch { initialStorageError = 'Some unreadable saved fireworks were skipped.'; }
  }
  for (const show of (stored.shows || []).slice(0,30)) {
   try { savedShows.push(cleanShow(show,true)); } catch { initialStorageError = 'Some unreadable saved shows were skipped.'; }
  }
  if(stored.draft){
   try{restoredDraft={...cleanShow(stored.draft,true),activeCue:stored.draft.activeCue,loadedShowId:stored.draft.loadedShowId,insertAt:numberOr(stored.draft.insertAt,0,0,18.4),insertPosition:lanePositionsSafe(stored.draft.insertPosition)};}catch{initialStorageError='Your last draft could not be restored. Saved shows are still available.';}
  }
 }
} catch { initialStorageError = 'Browser storage is unavailable. Download your show to keep it.'; }
function lanePositionsSafe(value){return Number(value)<.375?.25:Number(value)>.625?.75:.5;}
function persist() { return saveDraft(); }
function switchPanel(panel) {
 ['design','box','show'].forEach(name => {
  $('#'+name+'-panel').hidden = name !== panel;
  document.querySelector(`[data-panel="${name}"]`).setAttribute('aria-pressed',String(name === panel));
 });
 $('#launch').hidden = panel !== 'design';
 document.body.dataset.workspace=panel;
 $('.sky-title h1').textContent=panel==='show'?'Your show starts here.':'Preview your firework.';
 $('.sky-title p').textContent=panel==='show'?(cues.length?'Press Play show to watch your arrangement.':'Choose a recipe and add it to the timeline.'):'Choose a shell and send it skyward.';
 $('.show-dock').hidden=panel!=='show'&&!playing&&!paused;
 $('.viewing-area').classList.toggle('with-timeline',!$('.show-dock').hidden);
 renderSources();
}
document.querySelectorAll('[data-panel]').forEach(button => button.onclick = () => switchPanel(button.dataset.panel));
$('#arrange').onclick = () => {switchPanel('show');$('#cue-source').focus();};

function stageOptions() {
 return [['ring','Ring'],...shells.filter(s => s[0] !== 'double').map(s => [s[0],s[1]])];
}
function makeSelect(options, value, label) {
 const select = document.createElement('select');
 select.setAttribute('aria-label',label);
 options.forEach(([id,name]) => select.add(new Option(name,id)));
 select.value = value;
 return select;
}
function renderStages() {
 $('#stages').replaceChildren();
 stages.forEach((stage,index) => {
  const card = document.createElement('div'); card.className = 'stage-card';
  const row = document.createElement('div'); row.className = 'row';
  const select = makeSelect(stageOptions(),stage.shell,`Burst ${index+2} shape`);
  select.onchange = () => stage.shell = select.value;
  const tint = document.createElement('input'); tint.type = 'color'; tint.value = stage.color; tint.setAttribute('aria-label',`Burst ${index+2} color`);
  tint.oninput = () => stage.color = tint.value;
  const remove = document.createElement('button'); remove.textContent = 'Remove'; remove.onclick = () => { stages.splice(index,1); renderStages(); };
  row.append(select,tint,remove);
  const label = document.createElement('label'); label.htmlFor = `stage-delay-${index}`;
  label.textContent = `Burst ${index+2} · ${stage.delay.toFixed(1)} s after first`;
  const slider = document.createElement('input'); slider.type = 'range'; slider.min = '.2'; slider.max = '3'; slider.step = '.1'; slider.value = stage.delay; slider.id = label.htmlFor;
  slider.oninput = () => { stage.delay = Number(slider.value); label.textContent = `Burst ${index+2} · ${stage.delay.toFixed(1)} s after first`; };
  const sizeLabel = document.createElement('label'); sizeLabel.htmlFor = `stage-size-${index}`; sizeLabel.textContent = 'Burst size';
  const size = document.createElement('input'); size.type = 'range'; size.min = '.3'; size.max = '1.2'; size.step = '.05'; size.value = stage.spread; size.id = sizeLabel.htmlFor;
  size.oninput = () => stage.spread = Number(size.value);
  card.append(row,label,slider,sizeLabel,size); $('#stages').append(card);
 });
 $('#add-stage').disabled = stages.length >= 3;
}
$('#add-stage').onclick = () => {
 if(stages.length >= 3) return;
 stages.push({delay:.6+stages.length*.6,shell:stages.length ? 'crackle' : 'ring',color:stages.length ? '#ff89bd' : '#72cfff',spread:stages.length ? .85 : .6});
 renderStages();
};
function textPoints(text,tint,limit=650) {
 const canvas = document.createElement('canvas'); canvas.width = 480; canvas.height = 240;
 const context = canvas.getContext('2d', {willReadFrequently:true});
 context.font = 'bold 110px Arial, sans-serif';
 const size = Math.min(140,420 / Math.max(1,context.measureText(text).width)*110);
 context.font = `bold ${size}px Arial, sans-serif`; context.fillStyle = '#fff'; context.textAlign='center'; context.textBaseline='middle';
 context.fillText(text,240,120);
 const pixels = context.getImageData(0,0,480,240).data;
 const result = [];
 for(let y=12;y<228;y+=3) for(let x=12;x<468;x+=3) {
  if(pixels[(y*480+x)*4+3] > 120) result.push({x:(x-240)/230,y:(y-120)/230,color:tint});
 }
 if(!result.length)return [];
 const minX=Math.min(...result.map(p=>p.x)),maxX=Math.max(...result.map(p=>p.x));
 const minY=Math.min(...result.map(p=>p.y)),maxY=Math.max(...result.map(p=>p.y));
 const scale=1.8/Math.max(maxX-minX,maxY-minY,.1);
 const stride = Math.max(1,Math.ceil(result.length/limit));
 return result.filter((_,index) => index%stride === 0).map(p=>({...p,x:(p.x-(minX+maxX)/2)*scale,y:(p.y-(minY+maxY)/2)*scale}));
}
$('#use-text').onclick = () => {
 const text = $('#sky-text').value.trim();
 if(!text) { $('#text-status').textContent = 'Write a message first.'; $('#sky-text').focus(); return; }
 const generated = textPoints(text,color);
 if(!generated.length) { $('#text-status').textContent = 'Try letters or a different symbol.'; return; }
 remember(); points=generated; selected='text'; textRecipe={text,mode:$('#text-mode').value};
 drawEditor(); $('#text-status').textContent = `Ready to launch “${text}”.`;
};
function studioDesign(base) {
 return {...base, stages:clone(stages), text:selected === 'text' ? textRecipe?.text || '' : '', textMode:textRecipe?.mode || 'whole'};
}
function recipeReady(design) { return !['custom','text'].includes(design.shell) || design.points.length > 0; }
function loadDesign(design,id=null,name='') {
 stopShow(false);
 selected=design.shell; points=clone(design.points); stages=clone(design.stages || []); editingId=id;
 textRecipe={text:design.text || '',mode:design.textMode || 'whole'};
 $('#sky-text').value=textRecipe.text; $('#text-mode').value=textRecipe.mode;
 chooseColor(design.color,palette.find(p=>p[1]===design.color)?.[0] || 'Custom');
 setColorFade(design.twoTone);
 chooseFadeColor(design.secondary);
 for(const [key,input] of [['spread','spread'],['altitude','height'],['density','density'],['duration','duration']]) {
  $('#'+input).value=design[key]; $('#'+input+'-value').textContent=formatters[input](design[key]);
 }
 $('#design-name').value=name; $('#save-firework').textContent=id?'Update firework':'Save to box';
 history=[]; renderStages(); drawEditor(); switchPanel('design');
}
$('#save-firework').onclick = () => {
 const design=designFromControls();
 if(!recipeReady(design)) { notify('Draw a shape before saving.'); return; }
 const name=$('#design-name').value.trim() || $('#shell-name').textContent;
 const item=fireworkBox.find(item=>item.id===editingId);
 if(item) { item.name=name; item.design=clone(design); }
 else {
  if(fireworkBox.length>=60) { notify('Your box holds 60 fireworks. Edit an existing recipe.'); return; }
  editingId=newId(); fireworkBox.push({id:editingId,name,design:clone(design)});
 }
 $('#save-firework').textContent='Update firework';
 if(persist()) notify(`“${name}” saved to your firework box.`);
 renderBox(); renderSources();
};
function button(text,action) { const b=document.createElement('button'); b.textContent=text; b.onclick=action; return b; }
function renderBox() {
 const box=$('#firework-box'); box.replaceChildren();
 if(!fireworkBox.length) { const p=document.createElement('p');p.className='empty-state';p.textContent='Your box is empty. Design a firework, give it a name, and save it here.';box.append(p);return; }
 fireworkBox.forEach(item=>{
  const card=document.createElement('article');card.className='firework-card';card.draggable=true;
  card.ondragstart=event=>{event.dataTransfer.setData('application/x-afterglow-firework',item.id);event.dataTransfer.effectAllowed='copy';};
  const canvas=document.createElement('canvas');canvas.width=500;canvas.height=180;canvas.dataset.previewId=item.id;canvas.setAttribute('aria-label',`${item.name} preview`);
  const name=document.createElement('input');name.type='text';name.value=item.name;name.maxLength=48;name.setAttribute('aria-label','Firework name');
  name.onchange=()=>{item.name=name.value.trim() || item.name;name.value=item.name;persist();renderSources();};
  const actions=document.createElement('div');actions.className='card-actions';
  actions.append(button('Preview',()=>launch(clone(item.design))),button('Edit',()=>loadDesign(item.design,item.id,item.name)),button('Duplicate',()=>{
   if(fireworkBox.length>=60){notify('Your box holds 60 fireworks.');return;}
   fireworkBox.push({id:newId(),name:(item.name+' copy').slice(0,48),design:clone(item.design)});persist();renderBox();renderSources();
  }),button('Add to show',()=>addCue(item.design,item.name)));
  card.append(canvas,name,actions);box.append(card);
 });
 paintBoxPreviews(0);
}
function paintBoxPreviews(time) {
 if($('#box-panel').hidden)return;
 document.querySelectorAll('[data-preview-id]').forEach(canvas=>{
  const item=fireworkBox.find(item=>item.id===canvas.dataset.previewId);if(!item)return;
  const context=canvas.getContext('2d');const design=item.design;
  const progress=reducedMotion?.65:(time%3.5)/3.5;
  context.clearRect(0,0,500,180);
  const bloom=1-Math.exp(-progress*7);
  context.globalAlpha=progress>.7?(1-progress)/.3:1;
  const samples=['custom','text'].includes(design.shell)?design.points:Array.from({length:60},(_,i)=>({x:Math.cos(i*2.4)*Math.sqrt((i+1)/60),y:Math.sin(i*2.4)*Math.sqrt((i+1)/60),color:design.color}));
  samples.forEach(p=>{
   const x=250+p.x*75*bloom,y=78+p.y*70*bloom+progress*progress*20;
   context.strokeStyle=p.color;context.beginPath();context.moveTo(x-p.x*8,y-p.y*8);context.lineTo(x,y);context.stroke();context.fillStyle='#fff3d6';context.fillRect(x,y,1.4,1.4);
  });context.globalAlpha=1;
 });
}
function availableRecipes() {
 const defaults = shells.map(([id,name]) => ({
  id:'starter-'+id, name, design:{shell:id,color:palette[shells.findIndex(s=>s[0]===id)%palette.length][1],secondary:'#72cfff',twoTone:false,spread:1,altitude:.55,density:180,duration:3.2,points:[],stages:[],text:'',textMode:'whole'}
 }));
 return [{id:'current',name:'Current design',design:designFromControls()},...fireworkBox,...defaults];
}
function renderSources() {
 const sourceValue=$('#cue-source').value;
 const source=$('#cue-source'); source.replaceChildren();
 const current=new Option('Current design','current'); source.add(current);
 const savedGroup=document.createElement('optgroup'); savedGroup.label='Your firework box';
 fireworkBox.forEach(item=>savedGroup.append(new Option(item.name,item.id)));
 if(fireworkBox.length)source.append(savedGroup);
 const starters=document.createElement('optgroup'); starters.label='Ready to use';
 shells.forEach(([id,name])=>starters.append(new Option(name,'starter-'+id))); source.append(starters);
 source.value=availableRecipes().some(item=>item.id===sourceValue)?sourceValue:'current';
 renderRecipeSummary();
 const selectedShow=$('#saved-shows').value;
 $('#saved-shows').replaceChildren();savedShows.forEach(show=>$('#saved-shows').add(new Option(show.name,show.id)));
 const desired=loadedShowId || selectedShow;
 if(savedShows.some(show=>show.id===desired))$('#saved-shows').value=desired;
 $('#load-show').disabled=!savedShows.length;
 $('#box-count').textContent=fireworkBox.length+' saved';
}
function renderRecipeSummary() {
 const item=availableRecipes().find(item=>item.id===$('#cue-source').value);
 const summary=$('#recipe-summary'); summary.replaceChildren();
 if(!item)return;
 const dot=document.createElement('span');dot.className='recipe-dot';dot.style.background=item.design.color;
 const text=document.createElement('span');text.textContent=(shells.find(s=>s[0]===item.design.shell)?.[1] || 'Custom shape')+' · '+(1+(item.design.stages || []).length)+' burst'+((item.design.stages || []).length?'s':'');
 summary.append(dot,text);
}
$('#cue-source').onchange=renderRecipeSummary;
function draftSnapshot() {
 return {...snapshotShow(),activeCue,insertAt,insertPosition,loadedShowId};
}
function saveDraft() {
 try {
  localStorage.setItem(storageKey,JSON.stringify({version:1,fireworks:fireworkBox,shows:savedShows,draft:draftSnapshot()}));
  $('#draft-state').textContent='Draft saved';return true;
 } catch {$('#draft-state').textContent='Draft not saved';notify('Browser storage is unavailable. Download your show to keep it.');return false;}
}
function rememberShow() {
 undoStack.push(draftSnapshot());if(undoStack.length>40)undoStack.shift();redoStack=[];
}
function finishChange() {
 renderTimeline();renderCueEditor();saveDraft();
}
function restoreArrangement(snapshot) {
 stopShow();cues=clone(snapshot.cues);activeCue=snapshot.activeCue;insertAt=snapshot.insertAt;insertPosition=snapshot.insertPosition;loadedShowId=snapshot.loadedShowId;
 $('#show-name').value=snapshot.name;setView(snapshot.location,snapshot.distance);finishChange();
}
$('#undo-cue').onclick=()=>{if(playing||paused||!undoStack.length)return;redoStack.push(draftSnapshot());restoreArrangement(undoStack.pop());notify('Change undone.');};
$('#redo-cue').onclick=()=>{if(playing||paused||!redoStack.length)return;undoStack.push(draftSnapshot());restoreArrangement(redoStack.pop());notify('Change restored.');};
function selectCue(id,focus=false) {
 activeCue=id;switchPanel('show');renderTimeline();renderCueEditor();
 if(focus)document.querySelector(`[data-cue-id="${id}"]`)?.focus({preventScroll:true});
}
function addCue(design,name,drop=null) {
 if(playing||paused){notify('Reset playback before editing the show.');return;}
 if(!recipeReady(design)){notify('Draw a shape or choose a ready-to-use recipe first.');return;}
 if(cues.length>=60){notify('This show holds up to 60 cues.');return;}
 rememberShow();
 const at=drop?.at ?? insertAt;
 const cue={id:newId(),name,at,position:drop?.position ?? insertPosition,count:1,design:clone(design)};
 cues.push(cue);activeCue=cue.id;insertAt=Math.min(18.4,Math.round((at+2.5)*10)/10);
 switchPanel('show');finishChange();notify(`Added “${name}” at ${at.toFixed(1)} s.`);
}
$('#add-current').onclick=()=>addCue(designFromControls(),$('#design-name').value.trim() || $('#shell-name').textContent);
$('#add-saved-cue').onclick=()=>{const item=availableRecipes().find(item=>item.id===$('#cue-source').value);if(item)addCue(item.design,item.name);};
const lanePositions=[.25,.5,.75];
function laneIndex(position){return position<.375?0:position>.625?2:1;}
function snappedTime(value) {return Math.round(clamp(value,0,18.4)*10)/10;}
function setInsertion(at,position=insertPosition) {
 insertAt=snappedTime(at);insertPosition=position;updateInsertion();saveDraft();
}
function updateInsertion() {
 $('#insert-time').value=insertAt.toFixed(1);$('#insert-position').value=String(insertPosition);
 $('#insertion-line').style.left=`calc(48px + (100% - 48px) * ${insertAt/20})`;
 $('#insertion-line').hidden=playing||paused;
 $('#add-saved-cue').disabled=playing||paused;
 $('#insert-time').disabled=playing||paused;$('#insert-position').disabled=playing||paused;
}
$('#insert-time').onchange=event=>setInsertion(numberOr(event.target.value,insertAt,0,18.4));
$('#insert-position').onchange=event=>setInsertion(insertAt,Number(event.target.value));
$('#timeline-ruler').onclick=event=>{
 if(playing||paused)return;
 const rect=event.currentTarget.getBoundingClientRect();setInsertion((event.clientX-rect.left)/rect.width*20);
};
function renderTimeline() {
 const lanes=$('#lanes');lanes.replaceChildren();
 ['Left','Center','Right'].forEach((name,index)=>{
  const lane=document.createElement('div');lane.className='lane';lane.dataset.lane=index;
  const label=document.createElement('span');label.className='lane-label';label.textContent=name;lane.append(label);
  const rowEnds=[];
  cues.filter(cue=>laneIndex(cue.position)===index).sort((a,b)=>a.at-b.at).forEach(cue=>{
   let row=rowEnds.findIndex(end=>end<=cue.at);if(row<0)row=rowEnds.length;rowEnds[row]=cue.at+2;
   const chip=document.createElement('button');chip.className='cue';chip.dataset.cueId=cue.id;
   chip.style.left=cue.at/20*100+'%';chip.style.top=(row*48+5)+'px';chip.style.setProperty('--cue-color',cue.design.color);
   const title=document.createElement('span');title.textContent=cue.name;title.className='cue-title';
   const timing=document.createElement('span');timing.textContent=cue.at.toFixed(1)+' s'+(cue.count>1?' ×'+cue.count:'');timing.className='cue-timing';
   chip.append(title,timing);chip.title=`${cue.name} · ${cue.at.toFixed(1)} s · ${name}`;
   chip.setAttribute('aria-label',`${cue.name}, ${cue.at.toFixed(1)} seconds, ${name}, ${cue.count} ${cue.count===1?'shell':'shells'}`);
   chip.setAttribute('aria-pressed',String(cue.id===activeCue));chip.disabled=playing||paused;
   let drag=null,suppressClick=false;
   chip.onclick=()=>{if(suppressClick){suppressClick=false;return;}selectCue(cue.id,true);};
   chip.onpointerdown=event=>{
    if(playing||paused||event.button!==0)return;
    const rect=lane.getBoundingClientRect();
    drag={x:event.clientX,y:event.clientY,offset:event.clientX-(rect.left+cue.at/20*rect.width),changed:false,before:clone(cue)};
    chip.setPointerCapture(event.pointerId);
   };
   chip.onpointermove=event=>{
    if(!drag)return;
    if(!drag.changed&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5)return;
    if(!drag.changed){rememberShow();drag.changed=true;}
    const rect=lane.getBoundingClientRect();cue.at=snappedTime((event.clientX-rect.left-drag.offset)/rect.width*20);
    const target=Array.from(lanes.children).find(track=>{const r=track.getBoundingClientRect();return event.clientY>=r.top&&event.clientY<=r.bottom;});
    if(target)cue.position=lanePositions[Number(target.dataset.lane)];
    chip.style.left=cue.at/20*100+'%';chip.style.transform=`translateY(${event.clientY-drag.y}px)`;chip.style.zIndex='5';timing.textContent=cue.at.toFixed(1)+' s';
   };
   chip.onpointerup=()=>{
    if(!drag)return;
    const changed=drag.changed;drag=null;
    if(changed){suppressClick=true;activeCue=cue.id;finishChange();document.querySelector(`[data-cue-id="${cue.id}"]`)?.focus({preventScroll:true});}
   };
   chip.onpointercancel=()=>{
    if(drag?.changed){Object.assign(cue,drag.before);undoStack.pop();}
    drag=null;renderTimeline();renderCueEditor();
   };
   chip.onkeydown=event=>{
    if(playing||paused||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Delete','Backspace'].includes(event.key))return;
    event.preventDefault();rememberShow();activeCue=cue.id;
    const step=event.shiftKey?1:.1;
    if(event.key==='ArrowLeft')cue.at=snappedTime(cue.at-step);
    if(event.key==='ArrowRight')cue.at=snappedTime(cue.at+step);
    if(event.key==='ArrowUp')cue.position=lanePositions[Math.max(0,laneIndex(cue.position)-1)];
    if(event.key==='ArrowDown')cue.position=lanePositions[Math.min(2,laneIndex(cue.position)+1)];
    if(event.key==='Delete'||event.key==='Backspace'){cues=cues.filter(c=>c.id!==cue.id);activeCue=null;}
    finishChange();document.querySelector(`[data-cue-id="${cue.id}"]`)?.focus({preventScroll:true});
   };
   lane.append(chip);
  });
  lane.style.minHeight=(Math.max(1,rowEnds.length)*48+10)+'px';
  lane.onclick=event=>{
   if(event.target.closest('button')||playing||paused)return;
   const item=availableRecipes().find(item=>item.id===$('#cue-source').value);if(!item)return;
   const rect=lane.getBoundingClientRect();addCue(item.design,item.name,{at:snappedTime((event.clientX-rect.left)/rect.width*20),position:lanePositions[index]});
  };
  lane.ondragover=event=>{if(!playing&&!paused&&event.dataTransfer.types.includes('application/x-afterglow-firework'))event.preventDefault();};
  lane.ondrop=event=>{
   event.preventDefault();if(playing||paused)return;
   const item=fireworkBox.find(item=>item.id===event.dataTransfer.getData('application/x-afterglow-firework'));if(!item)return;
   const rect=lane.getBoundingClientRect();addCue(item.design,item.name,{at:snappedTime((event.clientX-rect.left)/rect.width*20),position:lanePositions[index]});
  };
  lanes.append(lane);
 });
 $('#cue-count').textContent=cues.length?cues.length+' cue'+(cues.length===1?'':'s'):'Choose a recipe, then click a track to begin.';
 $('#undo-cue').disabled=playing||paused||!undoStack.length;$('#redo-cue').disabled=playing||paused||!redoStack.length;
 updateTransport();updateInsertion();
}
function mutateCue(cue,change) {
 if(playing||paused)return;
 rememberShow();change();finishChange();
}
function renderCueEditor() {
 const editor=$('#cue-editor');editor.replaceChildren();
 const cue=cues.find(c=>c.id===activeCue);
 if(!cue){
  const p=document.createElement('p');p.className='empty-state';p.textContent=cues.length?'Select a firework on the timeline to adjust it.':'Your first cue starts here. Use a ready-to-use recipe or your current design.';editor.append(p);return;
 }
 const fieldset=document.createElement('fieldset');fieldset.disabled=playing||paused;fieldset.className='cue-form';
 const title=document.createElement('legend');title.textContent='Selected cue';
 const name=document.createElement('h3');name.textContent=cue.name;
 const timeLabel=document.createElement('label');timeLabel.textContent='Launch time';timeLabel.htmlFor='cue-time';
 const time=document.createElement('input');time.type='number';time.id='cue-time';time.min='0';time.max='18.4';time.step='.1';time.value=cue.at.toFixed(1);
 time.onchange=()=>mutateCue(cue,()=>cue.at=snappedTime(numberOr(time.value,cue.at,0,18.4)));
 const burstNote=document.createElement('p');burstNote.className='help';burstNote.textContent='First burst at '+(cue.at+1.55).toFixed(2)+' s';
 const positionLabel=document.createElement('label');positionLabel.textContent='Launch position';positionLabel.htmlFor='cue-position';
 const position=makeSelect([['0.25','Left'],['0.5','Center'],['0.75','Right']],String(lanePositions[laneIndex(cue.position)]),'Launch position');position.id='cue-position';
 position.onchange=()=>mutateCue(cue,()=>cue.position=Number(position.value));
 const countLabel=document.createElement('label');countLabel.textContent='Simultaneous shells';countLabel.htmlFor='cue-quantity';
 const quantity=makeSelect([['1','One'],['2','Two'],['3','Three']],String(cue.count),'Simultaneous shells');quantity.id='cue-quantity';quantity.onchange=()=>mutateCue(cue,()=>cue.count=Number(quantity.value));
 const actions=document.createElement('div');actions.className='cue-actions';
 actions.append(button('Preview cue',async()=>{
  resetSky();
  if(sound){try{audio=new(window.AudioContext||window.webkitAudioContext)();await audio.resume();}catch{sound=false;$('#sound').textContent='Sound off';$('#sound').setAttribute('aria-pressed','false');}}
  if(playing||paused)return;
  for(let i=0;i<cue.count;i++)scheduleRecipe(cue.design,clamp(cue.position+(i-(cue.count-1)/2)*.12,.12,.88));
  revealSky();notify('Previewing “'+cue.name+'”.');
 }),button('Duplicate',()=>{
  if(cues.length>=60){notify('This show holds up to 60 cues.');return;}
  rememberShow();const duplicate={...clone(cue),id:newId(),at:snappedTime(cue.at+1)};cues.push(duplicate);activeCue=duplicate.id;finishChange();
 }),button('Remove',()=>mutateCue(cue,()=>{cues=cues.filter(c=>c.id!==cue.id);activeCue=null;})));
 fieldset.append(title,name,timeLabel,time,burstNote,positionLabel,position,countLabel,quantity,actions);editor.append(fieldset);
}
function resetSky() {
 rockets=[];particles=[];flashes=[];smoke=[];delayed=[];scheduledLaunches=[];
 if(audio){audio.close().catch(()=>{});audio=null;}
}
function updateTransport() {
 $('#play-show').disabled=!cues.length||startingPlayback;
 $('#play-show').textContent=startingPlayback?'Starting…':playing?'Pause':paused?'Resume':showTime>=20?'Replay show':'Play show';
 $('#stop-show').disabled=!playing&&!paused&&showTime===0;
 $('#show-clock').textContent=showTime.toFixed(1)+' / 20 s';
 $('#playhead').hidden=showTime===0;
 $('#playhead').style.left=`calc(48px + (100% - 48px) * ${Math.min(20,showTime)/20})`;
}
async function playShow() {
 if(!cues.length||startingPlayback)return;
 if(playing){
  playing=false;paused=true;if(audio)await audio.suspend().catch(()=>{});renderTimeline();renderCueEditor();notify('Paused. Resume to continue, or reset to edit.');return;
 }
 startingPlayback=true;updateTransport();const attempt=++playbackAttempt;
 if(!paused)resetSky();
 if(sound){
  try{audio??=new(window.AudioContext||window.webkitAudioContext)();await audio.resume();}
  catch{sound=false;$('#sound').textContent='Sound off';$('#sound').setAttribute('aria-pressed','false');}
 }
 if(attempt!==playbackAttempt)return;
 if(!paused){showTime=0;playback=clone(cues).sort((a,b)=>a.at-b.at);}
 startingPlayback=false;playing=true;paused=false;revealSky();
 renderTimeline();renderCueEditor();notify('Show playing. Pause at any time.');
}
function stopShow(clear=true) {
 playbackAttempt++;startingPlayback=false;playing=false;paused=false;playback=[];
 if(clear){resetSky();showTime=0;}
 renderTimeline();renderCueEditor();
}
$('#play-show').onclick=playShow;
$('#stop-show').onclick=()=>{stopShow();notify('Back to the beginning. Your arrangement is ready to edit.');};
function snapshotShow() {return {id:loadedShowId || newId(),name:$('#show-name').value.trim() || 'Untitled show',cues:clone(cues),location:locationMode,distance:viewingDistance};}
function saveNamedShow(copy=false) {
 if(!cues.length){notify('Add a cue before saving your show.');return;}
 const show=snapshotShow();
 if(copy){show.id=newId();show.name=(show.name+' copy').slice(0,48);}
 const index=savedShows.findIndex(s=>s.id===show.id);
 if(index>=0)savedShows[index]=show;
 else{if(savedShows.length>=30){notify('You have 30 saved shows. Load one to update it.');return;}savedShows.push(show);}
 loadedShowId=show.id;$('#show-name').value=show.name;renderSources();
 if(persist())notify(`“${show.name}” saved.`);
}
$('#save-show').onclick=()=>saveNamedShow();$('#save-copy').onclick=()=>saveNamedShow(true);
$('#show-name').oninput=saveDraft;
function loadShow(show,remember=true) {
 if(remember)rememberShow();stopShow();cues=clone(show.cues);activeCue=cues[0]?.id || null;loadedShowId=show.id;
 $('#show-name').value=show.name;setView(show.location,show.distance);insertAt=cues.length?Math.min(18.4,Math.max(...cues.map(c=>c.at))+2.5):0;insertPosition=.5;
 finishChange();switchPanel('show');
}
$('#load-show').onclick=()=>{const show=savedShows.find(s=>s.id===$('#saved-shows').value);if(show){loadShow(show);notify(`“${show.name}” loaded. Undo returns to your previous arrangement.`);}};
$('#new-show').onclick=()=>{rememberShow();stopShow();cues=[];activeCue=null;loadedShowId=null;insertAt=0;insertPosition=.5;$('#show-name').value='';finishChange();notify('New show. Undo restores your previous arrangement.');};
$('#export-show').onclick=()=>{
 if(!cues.length){notify('Add a cue before downloading your show.');return;}
 const show=snapshotShow();const file=new Blob([JSON.stringify({format:'afterglow-show',version:1,...show},null,2)],{type:'application/json'});
 const url=URL.createObjectURL(file),link=document.createElement('a');link.href=url;link.download=(show.name.replace(/[^a-z0-9_-]/gi,'-') || 'afterglow')+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('Show downloaded. Import the file here to replay it.');
};
$('#import-show').onchange=async event=>{
 const file=event.target.files[0];if(!file)return;
 try{
  if(file.size>2000000)throw new Error('Choose a show file smaller than 2 MB.');
  const data=JSON.parse(await file.text());if(data.format!=='afterglow-show'||data.version!==1)throw new Error('Choose an Afterglow show file.');
  const show=cleanShow(data);loadShow(show);loadedShowId=null;saveDraft();notify(`“${show.name}” imported. Your draft is saved.`);
 }catch(error){notify(error instanceof SyntaxError?'This file is not valid JSON.':error.message);}
 event.target.value='';
};

function setView(location,distance) {
 locationMode=location;viewingDistance=distance;$('#location').value=location;$('#distance').value=distance;$('#distance-value').textContent=distance+' m';
}
$('#location').onchange=event=>{setView(event.target.value,viewingDistance);saveDraft();};
$('#distance').oninput=event=>setView(locationMode,Number(event.target.value));
$('#distance').onchange=saveDraft;
function sceneScale(){return 1-(viewingDistance-100)/1400;}
function soundDelay(){return viewingDistance/343;}
function scheduleRecipe(design,position=.5) {
 if(design.shell==='text'&&design.textMode==='letters') {
  const characters=Array.from(design.text);
  characters.forEach((character,index)=>{
   if(!character.trim())return;
   const row=Math.floor(index/8),column=index%8;
   const rowLength=Math.min(8,characters.length-row*8);
   const x=.5+(column-(rowLength-1)/2)*.085;
   const glyph=clone(design);glyph.points=textPoints(character,design.color,100);glyph.shell='custom';glyph.stages=[];glyph.spread=.18;glyph.duration=Math.max(3.2,(characters.length-index)*.2+2);glyph.altitude=.65-row*.16;glyph.textMode='whole';glyph.letter=true;
   scheduledLaunches.push({wait:index*.2,design:glyph,position:clamp(x+(position-.5)*.25,.12,.88)});
  });
  for(const stage of design.stages || []){
   scheduledLaunches.push({wait:(characters.length-1)*.2+1.55+stage.delay,position,burstOnly:true,design:{...design,...stage,stages:[],shell:stage.shell,text:'',points:[],twoTone:false}});
  }
 } else launchSingle(design,position);
}
function tickStudio(dt) {
 previewTime+=dt;
 if(Math.floor(previewTime*15)!==Math.floor((previewTime-dt)*15))paintBoxPreviews(previewTime);
 if(playing){
  showTime=Math.min(20,showTime+dt);
  while(playback.length&&playback[0].at<=showTime){
   const cue=playback.shift();for(let i=0;i<cue.count;i++)scheduleRecipe(cue.design,clamp(cue.position+(i-(cue.count-1)/2)*.12,.12,.88));
  }
  updateTransport();
  if(showTime>=20){stopShow(false);notify('Launch sequence complete. Let the final sparks fade.');}
 }
 const due=[];scheduledLaunches=scheduledLaunches.filter(item=>{item.wait-=dt;if(item.wait<=0){due.push(item);return false;}return true;});
 due.forEach(item=>{
  if(item.burstOnly)burst(width*item.position,height*(1-item.design.altitude)*.8,item.design);
  else launchSingle(item.design,item.position);
 });
}
function renderScene(time) {
 ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
 const horizon=height*.81;
 if(locationMode==='lake'){
  const water=ctx.createLinearGradient(0,horizon,0,height);water.addColorStop(0,'#122435');water.addColorStop(1,'#07131d');ctx.fillStyle=water;ctx.fillRect(0,horizon,width,height-horizon);
  ctx.fillStyle='#0b1420';ctx.beginPath();ctx.moveTo(0,horizon);
  for(let x=0;x<=width+20;x+=20)ctx.lineTo(x,horizon-8-Math.sin(x*.013)*5-Math.sin(x*.032)*4);
  ctx.lineTo(width,horizon+2);ctx.lineTo(0,horizon+2);ctx.fill();
  ctx.save();ctx.beginPath();ctx.rect(0,horizon+2,width,height-horizon);ctx.clip();ctx.globalCompositeOperation='lighter';
  particles.forEach((p,index)=>{
   if(index%3||p.y>horizon)return;
   const reflectionY=horizon+(horizon-p.y)*.38;
   const opacity=Math.max(0,1-p.age/p.life)*.28;ctx.globalAlpha=opacity;ctx.strokeStyle=p.visibleTint ?? p.tint;ctx.lineWidth=1;
   const jitter=Math.sin(time*1.6+reflectionY*.2)*4;ctx.beginPath();ctx.moveTo(p.x+jitter-3,reflectionY);ctx.lineTo(p.x+jitter+4,reflectionY);ctx.stroke();
  });
  flashes.forEach(f=>drawGlow(f.x,horizon+(horizon-f.y)*.3,60,f.color,Math.exp(-f.age*12)*.12));
  ctx.restore();
 } else if(locationMode==='rooftop'){
  const illumination=flashes.reduce((amount,f)=>amount+Math.exp(-f.age*12),0);
  for(let i=0;i<Math.ceil(width/32);i++){
   const x=i*32,building=22+(Math.sin(i*27)+1)*32;
   ctx.globalAlpha=1;ctx.fillStyle='#0a1421';ctx.fillRect(x,horizon-building,30,height-horizon+building);
   ctx.fillStyle='#f4c991';ctx.globalAlpha=.18;
   for(let y=horizon-building+9;y<horizon;y+=12)if((i+Math.floor(y))%3)ctx.fillRect(x+9,y,3,4);
   ctx.fillStyle=flashes[0]?.color || '#a8c3de';ctx.globalAlpha=Math.min(.23,illumination*.15);ctx.fillRect(x,horizon-building,30,2);
  }
  ctx.globalAlpha=1;ctx.fillStyle='#060c14';ctx.fillRect(0,height*.91,width,height*.09);ctx.fillStyle='#263441';ctx.fillRect(0,height*.91,width,2);
 } else {
  [0,1,2].forEach(layer=>{
   ctx.fillStyle=['#172334','#101d2a','#091520'][layer];ctx.beginPath();ctx.moveTo(0,height);
   for(let x=0;x<=width+16;x+=16)ctx.lineTo(x,horizon+layer*22-Math.sin(x*.005+layer*2)*26-Math.sin(x*.014+layer)*10);
   ctx.lineTo(width,height);ctx.fill();
  });
 }
 ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
}
renderStages();renderBox();renderSources();renderTimeline();renderCueEditor();
if(restoredDraft){
 cues=restoredDraft.cues;activeCue=restoredDraft.activeCue;loadedShowId=restoredDraft.loadedShowId;insertAt=restoredDraft.insertAt;insertPosition=restoredDraft.insertPosition;
 $('#show-name').value=restoredDraft.name;setView(restoredDraft.location,restoredDraft.distance);
 renderTimeline();renderCueEditor();if(cues.length){switchPanel('show');notify('Your draft is restored. Continue where you left off.');}
}
if(initialStorageError)notify(initialStorageError);
