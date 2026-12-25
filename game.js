(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const screens = $$('.screen');
  const canvas = $('#game-canvas');
  const ctx = canvas.getContext('2d');
  const video = $('#camera-feed');
  const state = { screen:'home', mode:'solo', playing:false, paused:false, score:0, health:100, ammo:30, seconds:90, drones:[], lastSpawn:0, lastHit:0, lastDamage:0, aim:false, gyro:false, cross:{x:.5,y:.5}, drag:null, shot:null, hitTime:0, lastFrame:0, raf:0, media:null, audio:null, lastShot:0 };
  const droneNames=['SKIMMER','WISP','SPARK','BUZZER'];
  const random=(a,b)=>a+Math.random()*(b-a);
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

  function showScreen(id){
    screens.forEach(el=>el.classList.toggle('active',el.id===id));
    state.screen=id;
    $$('.nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.screen===id));
    $('#app').classList.toggle('in-match',id==='match');
    if(id==='match'){resizeCanvas();}
    if(id!=='match'&&state.playing){stopMatch();}
  }
  function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),2500);}
  function setMode(mode){state.mode=mode;$('#lobby-mode').textContent=mode==='solo'?'SOLO DRONES':mode==='ffa'?'FREE FOR ALL':'TEAMS';$('#match-mode-name').textContent=mode==='solo'?'DRONE HUNT':mode==='ffa'?'FREE FOR ALL':'SQUAD PLAY';$('#room-code').textContent=mode==='solo'?'S O L O':Array.from({length:4},()=> 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random()*32)]).join(' ');buildSlots();$('#lobby-status-text').textContent=mode==='solo'?'TRAINING SIMULATION READY':'DEMO LOBBY · ONLINE SETUP REQUIRED';}
  function buildSlots(){
    const area=$('#player-slots');
    if(state.mode==='solo'){
      area.innerHTML='<div class="player-slot"><div class="slot-avatar">R</div><div class="slot-info"><b class="slot-name">RANGER_07</b><span class="slot-weapon">VESPER PULSE</span></div><span class="host-tag">HOST</span><span class="slot-ready"><i></i> READY</span></div><div class="player-slot empty-slot"><div class="slot-avatar">✦</div><div class="slot-info"><b class="slot-name">DRONE SWARM</b><span class="slot-weapon">TARGETS INCOMING</span></div><span class="slot-ready">AI</span></div><div class="player-slot empty-slot"><div class="slot-avatar">+</div><div class="slot-info"><b class="slot-name">OPEN SLOT</b><span class="slot-weapon">—</span></div><span class="slot-ready">INVITE</span></div><div class="player-slot empty-slot"><div class="slot-avatar">+</div><div class="slot-info"><b class="slot-name">OPEN SLOT</b><span class="slot-weapon">—</span></div><span class="slot-ready">INVITE</span></div>';
    }else{
      area.innerHTML='<div class="player-slot"><div class="slot-avatar">R</div><div class="slot-info"><b class="slot-name">RANGER_07</b><span class="slot-weapon">VESPER PULSE</span></div><span class="host-tag">HOST</span><span class="slot-ready"><i></i> READY</span></div><div class="player-slot empty-slot"><div class="slot-avatar">+</div><div class="slot-info"><b class="slot-name">WAITING FOR PLAYER</b><span class="slot-weapon">SHARE THE ROOM CODE</span></div><span class="slot-ready">OPEN</span></div><div class="player-slot empty-slot"><div class="slot-avatar">+</div><div class="slot-info"><b class="slot-name">WAITING FOR PLAYER</b><span class="slot-weapon">—</span></div><span class="slot-ready">OPEN</span></div><div class="player-slot empty-slot"><div class="slot-avatar">+</div><div class="slot-info"><b class="slot-name">WAITING FOR PLAYER</b><span class="slot-weapon">—</span></div><span class="slot-ready">OPEN</span></div>';
    }
  }
  $('#home-play').addEventListener('click',()=>{setMode('solo');showScreen('lobby')});
  $('#direct-solo').addEventListener('click',()=>{setMode('solo');startMatch();});
  $$('.nav-btn').forEach(btn=>btn.addEventListener('click',()=>showScreen(btn.dataset.screen)));
  $$('.mode-card').forEach(btn=>btn.addEventListener('click',()=>{setMode(btn.dataset.mode);showScreen('lobby')}));
  $$('[data-back]').forEach(btn=>btn.addEventListener('click',()=>showScreen(btn.dataset.back)));
  $('#start-match').addEventListener('click',()=>{
    if(state.mode!=='solo'){toast('Online multiplayer is not connected yet. Solo Drone Hunt is ready to play.');return;}
    startMatch();
  });
  $('#play-again').addEventListener('click',()=>{setMode('solo');startMatch();});
  $('#pause-btn').addEventListener('click',pauseMatch);
  $('#resume-btn').addEventListener('click',()=>{state.paused=false;$('#pause-overlay').classList.remove('open');state.lastFrame=performance.now();});
  $('#quit-btn').addEventListener('click',()=>{stopMatch();showScreen('home')});
  $('#fire-btn').addEventListener('pointerdown',e=>{e.preventDefault();fire()});
  $('#reload-btn').addEventListener('click',reload);
  $('#aim-btn').addEventListener('click',()=>{state.aim=!state.aim;$('#aim-btn').classList.toggle('active',state.aim);$('#crosshair').classList.toggle('aiming',state.aim);toast(state.aim?'AIM ZOOM · 1.5×':'AIM ZOOM OFF')});

  async function startMatch(){
    state.score=0;state.health=100;state.ammo=30;state.seconds=90;state.drones=[];state.lastSpawn=0;state.lastDamage=0;state.tickTimer=performance.now();state.lastShot=0;state.shot=null;reload.busy=false;state.playing=true;state.paused=false;state.cross={x:.5,y:.5};state.aim=false;
    $('#pause-overlay').classList.remove('open');$('#aim-btn').classList.remove('active');$('#crosshair').classList.remove('aiming');$('#match-hint').style.display='block';$('#offscreen-arrow').style.display='none';
    $('#camera-status').textContent='CAMERA LOCAL';$('#gyro-status').textContent='DRAG TO AIM';
    updateHud();showScreen('match');
    requestCamera();requestGyro();initAudio();
    state.lastFrame=performance.now();cancelAnimationFrame(state.raf);state.raf=requestAnimationFrame(loop);
  }
  async function requestCamera(){
    if(!navigator.mediaDevices?.getUserMedia){$('#camera-status').textContent='CAMERA UNAVAILABLE';return;}
    try{
      if(state.media)state.media.getTracks().forEach(track=>track.stop());
      state.media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
      video.srcObject=state.media;video.style.display='block';await video.play();$('#camera-status').textContent='BACK CAMERA · LOCAL';
    }catch(err){video.style.display='none';$('#camera-status').textContent='AR BACKDROP MODE';if(err.name==='NotAllowedError')toast('Camera denied — playing with the built-in AR backdrop.');}
  }
  async function requestGyro(){
    if(!('DeviceOrientationEvent' in window)){$('#gyro-status').textContent='DRAG TO AIM';return;}
    try{
      if(typeof DeviceOrientationEvent.requestPermission==='function'){
        const permission=await DeviceOrientationEvent.requestPermission();
        if(permission!=='granted')throw new Error('permission denied');
      }
      window.addEventListener('deviceorientation',onOrientation,{passive:true});
      state.gyro=true;$('#gyro-status').textContent='GYRO AIM ACTIVE';
    }catch(e){state.gyro=false;$('#gyro-status').textContent='DRAG TO AIM';}
  }
  function onOrientation(e){
    if(!state.playing||state.paused||!state.gyro||e.gamma==null)return;
    // Relative device tilt controls the reticle; drag remains available at any time.
    state.cross.x=clamp(.5+(e.gamma/90)*.62,.08,.92);
    const beta=e.beta==null?0:e.beta;
    state.cross.y=clamp(.5+((beta-45)/90)*.55,.12,.88);
    placeCrosshair();
  }
  const match=$('#match');
  match.addEventListener('pointerdown',e=>{
    if(!state.playing||e.target.closest('button')||e.target.closest('.pause-overlay'))return;
    state.drag={x:e.clientX,y:e.clientY};match.setPointerCapture?.(e.pointerId);
  });
  match.addEventListener('pointermove',e=>{
    if(!state.drag||!state.playing)return;
    const dx=e.clientX-state.drag.x,dy=e.clientY-state.drag.y;state.drag={x:e.clientX,y:e.clientY};
    state.cross.x=clamp(state.cross.x+dx/innerWidth,.06,.94);state.cross.y=clamp(state.cross.y+dy/innerHeight,.1,.9);placeCrosshair();
  });
  match.addEventListener('pointerup',()=>state.drag=null);
  function placeCrosshair(){const ch=$('#crosshair');ch.style.left=(state.cross.x*100)+'%';ch.style.top=(state.cross.y*100)+'%';}
  function initAudio(){try{state.audio=state.audio||new (window.AudioContext||window.webkitAudioContext)();if(state.audio.state==='suspended')state.audio.resume();}catch(e){}}
  function beep(freq,duration,type='sine',volume=.05){if(!state.audio)return;try{const osc=state.audio.createOscillator(),gain=state.audio.createGain();osc.type=type;osc.frequency.setValueAtTime(freq,state.audio.currentTime);gain.gain.setValueAtTime(volume,state.audio.currentTime);gain.gain.exponentialRampToValueAtTime(.001,state.audio.currentTime+duration);osc.connect(gain);gain.connect(state.audio.destination);osc.start();osc.stop(state.audio.currentTime+duration);}catch(e){}}
  function fire(){
    if(!state.playing||state.paused)return;
    const now=performance.now();if(now-state.lastShot<190)return;state.lastShot=now;
    if(state.ammo<=0){beep(170,.08,'square',.025);toast('MAG EMPTY · RELOAD');return;}
    state.ammo--;state.shot={time:now,x:state.cross.x*canvas.width,y:state.cross.y*canvas.height};beep(115,.1,'sawtooth',.05);if(navigator.vibrate)navigator.vibrate(14);
    const cx=state.cross.x*canvas.width,cy=state.cross.y*canvas.height;
    // The center reticle must overlap a drone's visible hit circle to register a hit.
    const target=state.drones.find(d=>{if(d.dead)return false;const x=d.x*canvas.width,y=d.y*canvas.height;const radius=d.r*canvas.width;return Math.hypot(cx-x,cy-y)<radius*.8;});
    if(target){target.hp--;state.score+=target.hp<=0?150:45;state.hitTime=now;$('#crosshair').classList.add('hit');setTimeout(()=>$('#crosshair').classList.remove('hit'),170);$('#hit-flash').classList.remove('on');void $('#hit-flash').offsetWidth;$('#hit-flash').classList.add('on');damageText(cx,cy,target.hp<=0?'150':'45');beep(610,.12,'triangle',.045);if(navigator.vibrate)navigator.vibrate([18,30,18]);if(target.hp<=0){target.dead=true;target.deadAt=now;state.score+=50;}
    }else{state.score+=5;}
    updateHud();
  }
  function damageText(x,y,text){const el=document.createElement('span');el.className='damage-number';el.textContent=text;el.style.left=(x/innerWidth*100)+'%';el.style.top=(y/innerHeight*100)+'%';$('#damage-layer').appendChild(el);setTimeout(()=>el.remove(),850);}
  function reload(){if(!state.playing||state.paused||state.ammo===30)return;if(reload.busy)return;reload.busy=true;$('#reload-btn').style.opacity='.45';beep(340,.05,'triangle',.02);setTimeout(()=>{state.ammo=30;reload.busy=false;$('#reload-btn').style.opacity='1';updateHud();beep(500,.07,'triangle',.025)},900);}
  function pauseMatch(){if(!state.playing)return;state.paused=!state.paused;$('#pause-overlay').classList.toggle('open',state.paused);if(!state.paused){state.lastFrame=performance.now();state.raf=requestAnimationFrame(loop)}}
  function updateHud(){
    $('#score').textContent=String(state.score).padStart(4,'0');$('#ammo-count').textContent=state.ammo;$('#health-value').textContent=state.health;$('#health-fill').style.width=state.health+'%';$('#health-fill').style.background=state.health<30?'#ff785b':'var(--green)';
    const mins=Math.floor(state.seconds/60),secs=state.seconds%60;$('#timer').textContent=`${String(mins).padStart(2,'0')}:${String(secs).padStart(2,'0')}`;
    $('#ammo-track').innerHTML=Array.from({length:30},(_,i)=>`<i class="${i>=state.ammo?'empty':''}"></i>`).join('');
  }
  function resizeCanvas(){const dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(innerWidth*dpr);canvas.height=Math.round(innerHeight*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);}
  window.addEventListener('resize',()=>{if(state.screen==='match')resizeCanvas()});
  function spawnDrone(){
    const edge=Math.random();let x,y;if(edge<.22){x=random(.12,.88);y=random(.24,.42)}else if(edge<.56){x=Math.random()<.5?random(-.08,.05):random(.95,1.08);y=random(.3,.76)}else{x=random(.16,.85);y=random(.3,.71)}
    state.drones.push({x,y,baseX:x,baseY:y,r:random(.027,.039),phase:random(0,7),speed:random(.25,.5),hp:Math.random()<.2?2:1,dead:false,deadAt:0,rot:random(0,Math.PI*2),color:Math.random()<.2?'#ff9b5a':'#56f2e8'});
  }
  function loop(now){
    if(!state.playing||state.paused)return;
    const dt=Math.min((now-state.lastFrame)/1000,.05);state.lastFrame=now;
    if(now-state.lastSpawn>1550&&state.drones.filter(d=>!d.dead).length<5){spawnDrone();state.lastSpawn=now;}
    // Training mode has a finite 90-second round. Drones chip at integrity occasionally.
    if(!state.tickTimer)state.tickTimer=now;
    if(now-state.tickTimer>=1000){const elapsed=Math.floor((now-state.tickTimer)/1000);state.seconds=Math.max(0,state.seconds-elapsed);state.tickTimer+=elapsed*1000;updateHud();}
    if(now-state.lastDamage>6200&&state.drones.some(d=>!d.dead)){state.health=Math.max(0,state.health-5);state.lastDamage=now;updateHud();if(state.health<30)beep(90,.1,'square',.025);}
    state.drones.forEach(d=>{d.x+=Math.sin(now/1000*d.speed+d.phase)*dt*.018;d.y=d.baseY+Math.sin(now/900+d.phase)*.035;d.rot+=dt*.5;});
    state.drones=state.drones.filter(d=>!d.dead||now-d.deadAt<450);
    drawScene(now);updateOffscreen();
    if(state.seconds<=0||state.health<=0){finishMatch();return;}
    state.raf=requestAnimationFrame(loop);
  }
  function drawScene(now){
    const w=innerWidth,h=innerHeight;ctx.clearRect(0,0,canvas.width,canvas.height);
    // With camera permission granted, keep the view live and draw game elements locally over it.
    if(video.style.display!=='block')drawBackdrop(w,h);
    state.drones.forEach(d=>drawDrone(d,w,h,now));
    if(state.shot&&now-state.shot.time<115){ctx.save();const sx=w*.82,sy=h*.83;ctx.globalAlpha=1-(now-state.shot.time)/120;ctx.strokeStyle='#ffb96f';ctx.shadowColor='#ff9e55';ctx.shadowBlur=17;ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(state.cross.x*w,state.cross.y*h);ctx.stroke();ctx.restore();}
    drawBlaster(w,h,now);
  }
  function drawBackdrop(w,h){
    const grad=ctx.createLinearGradient(0,0,0,h);grad.addColorStop(0,'#0b1922');grad.addColorStop(.52,'#1a3435');grad.addColorStop(1,'#080f17');ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
    const horizon=h*.49;ctx.fillStyle='#15282c';ctx.beginPath();ctx.moveTo(0,horizon+35);for(let x=0;x<=w+50;x+=80){let bh=25+((x*17)%90);ctx.lineTo(x,horizon+35-bh);ctx.lineTo(x+10,horizon+35-bh);ctx.lineTo(x+10,horizon+35);}ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.fill();
    ctx.strokeStyle='#81eeeb19';ctx.lineWidth=1;for(let i=0;i<12;i++){const y=horizon+(i*i*3);ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
    const glow=ctx.createRadialGradient(w*.7,h*.45,10,w*.7,h*.45,w*.45);glow.addColorStop(0,'#5cd9b815');glow.addColorStop(1,'transparent');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
  }
  function drawDrone(d,w,h,now){
    const x=d.x*w,y=d.y*h,r=d.r*w;if(x<-r*2||x>w+r*2||y<-r*2||y>h+r*2)return;
    ctx.save();ctx.translate(x,y);ctx.rotate(Math.sin(now/800+d.phase)*.12);
    const glow=ctx.createRadialGradient(0,0,2,0,0,r*2);glow.addColorStop(0,d.color+'55');glow.addColorStop(1,d.color+'00');ctx.fillStyle=glow;ctx.beginPath();ctx.arc(0,0,r*2,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle=d.color;ctx.lineWidth=2;ctx.shadowColor=d.color;ctx.shadowBlur=13;
    // A little three-wing scout drone, custom vector art.
    for(let i=0;i<3;i++){ctx.save();ctx.rotate(i*Math.PI*2/3+now*.0003);ctx.beginPath();ctx.moveTo(0,-r*.35);ctx.lineTo(-r*1.02,-r*.82);ctx.lineTo(-r*1.58,-r*.7);ctx.lineTo(-r*1.42,-r*.3);ctx.lineTo(-r*.48,-r*.1);ctx.stroke();ctx.fillStyle='#0d222b';ctx.fill();ctx.beginPath();ctx.ellipse(-r*1.12,-r*.56,r*.35,r*.12,0,0,Math.PI*2);ctx.fillStyle=d.color+'99';ctx.fill();ctx.restore();}
    ctx.beginPath();ctx.arc(0,0,r*.55,0,Math.PI*2);ctx.fillStyle='#122b34';ctx.fill();ctx.stroke();ctx.beginPath();ctx.arc(0,0,r*.21,0,Math.PI*2);ctx.fillStyle=d.color;ctx.shadowBlur=20;ctx.fill();ctx.shadowBlur=0;
    ctx.strokeStyle='#d9ffffaa';ctx.lineWidth=1;ctx.beginPath();ctx.arc(0,0,r*.8,now*.001,now*.001+Math.PI*1.15);ctx.stroke();
    if(d.hp>1){ctx.fillStyle='#fff';ctx.font=`${Math.max(9,r*.5)}px monospace`;ctx.textAlign='center';ctx.fillText('×2',0,r*1.45);}
    ctx.restore();
  }
  function drawBlaster(w,h,now){
    const s=Math.min(w/1280,h/720),x=w*.78,y=h*.91;ctx.save();ctx.translate(x,y);ctx.rotate(-.1);ctx.scale(s,s);
    // Forearm and glove silhouette at bottom-right, then the Vesper pulse pistol.
    ctx.shadowColor='#000';ctx.shadowBlur=22;ctx.fillStyle='#17252b';ctx.beginPath();ctx.moveTo(-85,95);ctx.lineTo(-25,6);ctx.lineTo(130,-5);ctx.lineTo(245,68);ctx.lineTo(290,190);ctx.lineTo(70,240);ctx.lineTo(-44,170);ctx.closePath();ctx.fill();
    ctx.fillStyle='#263b42';ctx.beginPath();ctx.moveTo(-75,85);ctx.lineTo(-17,20);ctx.lineTo(100,26);ctx.lineTo(143,85);ctx.lineTo(72,144);ctx.lineTo(-27,133);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#3f5860';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-30,69);ctx.lineTo(55,86);ctx.lineTo(87,124);ctx.stroke();ctx.beginPath();ctx.moveTo(1,39);ctx.lineTo(66,55);ctx.stroke();
    ctx.fillStyle='#263a49';ctx.strokeStyle='#829aa5';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-310,-96);ctx.lineTo(80,-96);ctx.lineTo(132,-55);ctx.lineTo(117,23);ctx.lineTo(63,43);ctx.lineTo(-113,43);ctx.lineTo(-149,14);ctx.lineTo(-290,11);ctx.lineTo(-326,-25);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle='#12212c';ctx.fillRect(-395,-72,96,42);ctx.fillStyle='#697e87';ctx.fillRect(-447,-62,57,19);ctx.fillStyle='#63f5ed';ctx.shadowColor='#63f5ed';ctx.shadowBlur=13;ctx.fillRect(-445,-57,39,5);ctx.shadowBlur=0;
    ctx.fillStyle='#1d303c';ctx.strokeStyle='#6a818d';ctx.beginPath();ctx.moveTo(-192,-95);ctx.lineTo(-167,-142);ctx.lineTo(-67,-142);ctx.lineTo(-28,-94);ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle='#50e9eb';ctx.fillRect(-154,-120,73,5);
    ctx.fillStyle='#162632';ctx.strokeStyle='#536d7c';ctx.beginPath();ctx.moveTo(-61,25);ctx.lineTo(48,25);ctx.lineTo(73,62);ctx.lineTo(58,178);ctx.lineTo(7,193);ctx.lineTo(-39,170);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.strokeStyle='#58717e';ctx.lineWidth=7;for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(-31+i*26,54);ctx.lineTo(-43+i*26,147);ctx.stroke();}
    ctx.fillStyle='#9fffff';ctx.shadowColor='#63f4ef';ctx.shadowBlur=16;ctx.beginPath();ctx.arc(93,-27,8,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
    ctx.fillStyle='#a5b6bd';ctx.font='bold 11px monospace';ctx.fillText('VESPER / 01',-88,-24);ctx.restore();
  }
  function updateOffscreen(){
    const d=state.drones.find(a=>!a.dead&&(a.x<.09||a.x>.91||a.y<.22||a.y>.78));const el=$('#offscreen-arrow');
    if(!d){el.style.display='none';return;}const angle=Math.atan2(d.y-.5,d.x-.5);el.style.display='block';el.style.left=(50+Math.cos(angle)*39)+'%';el.style.top=(50+Math.sin(angle)*32)+'%';el.style.transform=`translate(-50%,-50%) rotate(${angle+Math.PI/2}rad)`;
  }
  function finishMatch(){state.playing=false;cancelAnimationFrame(state.raf);if(state.media){state.media.getTracks().forEach(t=>t.stop());state.media=null;}video.srcObject=null;video.style.display='none';$('#pause-overlay').classList.remove('open');$('#final-score').textContent=String(state.score).padStart(4,'0');$('#earned-xp').textContent=Math.max(80,Math.floor(state.score*.18));$('#winner-points').textContent=`${state.score.toLocaleString()} PTS`;$('#result-title').innerHTML=state.score>0?'MISSION <em>COMPLETE.</em>':'MISSION <em>ENDED.</em>';$('#result-subtitle').textContent=state.seconds<=0?'The night belongs to you.':'Your suit needs a recharge. Reset and go again.';showScreen('victory');}
  function stopMatch(){state.playing=false;state.paused=false;cancelAnimationFrame(state.raf);if(state.media){state.media.getTracks().forEach(t=>t.stop());state.media=null;}video.srcObject=null;video.style.display='none';$('#pause-overlay').classList.remove('open');}
  document.addEventListener('keydown',e=>{if(e.code==='Space'){e.preventDefault();fire()}if(e.key.toLowerCase()==='r')reload();if(e.key==='Escape'&&state.screen==='match')pauseMatch()});
  window.addEventListener('beforeunload',()=>{if(state.media)state.media.getTracks().forEach(t=>t.stop())});
  resizeCanvas();
})();
