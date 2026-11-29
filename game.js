'use strict';
(async()=>{
  const el=id=>document.getElementById(id),R=Render,M=Meadow;
  const world=el('world'),marks=el('marks'),journal=el('journal'),live=el('live');
  const saveKey='meadow-and-kettle-v1',now=MotionDebug.now,clamp=(n,a,b)=>Math.min(b,Math.max(a,n)),dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  // Travel is measured in ground pixels per second, independent of the camera.
  const pathSpeed=275/PlayerAnimation.pixelsPerUnit,keySpeed=255/PlayerAnimation.pixelsPerUnit;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const kinds={berry:{title:'Blueberry Puff',hp:9,xp:8,h:.96},peach:{title:'Peachling',hp:12,xp:11,h:1.03},acorn:{title:'Acorn Pip',hp:11,xp:10,h:.85}};
  const homes=[['berry',-.95,5.9],['berry',-5.9,2.3],['acorn',4.5,4.25],['berry',-7.2,9.2],['peach',-3.8,-10.8],['peach',-9.4,-11.25],['acorn',6.8,-8.6],['peach',.5,-15.6],['acorn',10,-17.5]];
  const mobs=homes.map(([kind,x,z],id)=>({id,kind,x,z,sx:x,sz:z,hp:kinds[kind].hp,backAt:0,hit:0,phase:id*2.71,flip:false}));
  let xpTotal=0,counts={berry:0,peach:0,acorn:0},soundOn=true,storageOK=true;
  const hero={x:-3.12,z:6.6,dx:1,dz:-.12,walkDistance:0,state:'stand',moving:false};
  let path=[],target=null,nextHit=0,swingAt=-50,lastInput=now(),lastNow=now(),lastSave=0,turnUntil=0,routeDistance=0,saveDirty=false,marker=null,foundAt=0,desiredYaw=.04,goalZoom=1,seenInput=false;
  const keys=new Set(),particles=[],floaters=[],pendingDamage=[];
  function stats(){
    let level=1,spent=0,need=8;
    while(xpTotal-spent>=need){spent+=need;level++;need=Math.min(76,8+level*4);}
    return {level,need,xp:xpTotal-spent,power:Math.min(10,3+Math.floor(level/2))};
  }
  function updateHud(){
    const s=stats();el('level').textContent='Lv. '+s.level;el('xp').textContent=s.xp+' / '+s.need+' XP';el('bar').style.width=(100*s.xp/s.need)+'%';
    el('zone').textContent=M.zone(hero.x,hero.z);const b=el('sound');b.setAttribute('aria-label',soundOn?'Mute sound':'Turn on sound');b.title=b.getAttribute('aria-label');b.setAttribute('aria-pressed',String(soundOn));b.textContent=soundOn?'♫':'♩';
  }
  function snapshot(){
    // Keep stored deadlines compatible with regular-speed and older sessions.
    const wall=MotionDebug.wallNow(),offset=wall-now(wall);
    try{localStorage.setItem(saveKey,JSON.stringify({v:1,xpTotal,counts,soundOn,x:hero.x,z:hero.z,state:hero.state,dir:[hero.dx,hero.dz],yaw:desiredYaw,time:wall,lastInput:lastInput+offset,route:path,target:target?.id??null,nextHit:nextHit?nextHit+offset:0,mobs:mobs.map(m=>[m.hp,m.backAt?m.backAt+offset:0,m.x,m.z])}));storageOK=true;}catch{storageOK=false;}saveDirty=false;
  }
  function restore(){
    let a;try{a=JSON.parse(localStorage.getItem(saveKey));}catch{storageOK=false;}if(!a||a.v!==1)return false;
    if(Number.isSafeInteger(a.xpTotal)&&a.xpTotal>=0)xpTotal=Math.min(a.xpTotal,10000000);
    for(const k of Object.keys(counts))if(Number.isSafeInteger(a.counts?.[k])&&a.counts[k]>=0)counts[k]=a.counts[k];
    if(typeof a.soundOn==='boolean')soundOn=a.soundOn;
    if(Number.isFinite(a.x)&&Number.isFinite(a.z)&&M.valid(a.x,a.z)){hero.x=a.x;hero.z=a.z;}
    if(Number.isFinite(a.yaw))desiredYaw=a.yaw;
    if(a.dir?.length===2&&a.dir.every(Number.isFinite))[hero.dx,hero.dz]=a.dir;
    if(Array.isArray(a.mobs))mobs.forEach((m,i)=>{const s=a.mobs[i];if(!Array.isArray(s)||!s.every(Number.isFinite))return;m.hp=clamp(s[0],0,kinds[m.kind].hp);m.backAt=s[1];m.x=s[2];m.z=s[3];});
    hero.state=a.state==='tea'?'tea':'stand';lastInput=Number.isFinite(a.lastInput)?a.lastInput:now();
    if(Number.isInteger(a.target)&&mobs[a.target]?.hp>0)target=mobs[a.target];
    if(Array.isArray(a.route))path=a.route.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.z)&&M.valid(p.x,p.z)).slice(0,90);
    if(Number.isFinite(a.nextHit))nextHit=a.nextHit;
    routeDistance=remainingDistance();
    lastNow=clamp(Number(a.time)||now(),now()-70,now());return true;
  }
  let audio,volume;
  function enableAudio(){
    if(!soundOn)return;try{if(!audio){const A=window.AudioContext||window.webkitAudioContext;if(!A)return;audio=new A();volume=audio.createGain();volume.gain.value=.22;volume.connect(audio.destination);}if(audio.state==='suspended')audio.resume().catch(()=>{});}catch{audio=null;}
  }
  function tone(freq,len=.13,delay=0,loud=.32,type='sine'){
    if(!audio||!soundOn||document.hidden)return;
    const t=audio.currentTime+delay,o=audio.createOscillator(),v=audio.createGain();o.type=type;o.frequency.setValueAtTime(freq,t);v.gain.setValueAtTime(.0001,t);v.gain.exponentialRampToValueAtTime(loud,t+.012);v.gain.exponentialRampToValueAtTime(.0001,t+len);o.connect(v);v.connect(volume);o.start(t);o.stop(t+len+.025);o.onended=()=>{o.disconnect();v.disconnect();};
  }
  function note(s){live.textContent=s;}
  function state(text){
    const e=el('action');if(e.textContent!==text)e.textContent=text;e.hidden=!text;
  }
  function remainingDistance(){
    let from=hero, length=0;
    for(const point of path){length+=dist(from,point);from=point;}
    return length;
  }
  function faceRoute(){
    routeDistance=remainingDistance();
    const first=path.find(point=>dist(hero,point)>.0001);
    if(!first)return;
    const length=dist(hero,first);
    hero.dx=(first.x-hero.x)/length;hero.dz=(first.z-hero.z)/length;
    turnUntil=now()+.055;
  }
  function onInput(){swingAt=-50;pendingDamage.length=0;enableAudio();lastInput=now();seenInput=true;hero.state='stand';saveDirty=true;}
  function takeTea(manual=true){
    if(manual){onInput();target=null;path=[];marker=null;}
    hero.state='tea';hero.moving=false;if(manual){tone(587,.5);tone(784,.7,.19);snapshot();}note('Taking tea. Tap the meadow to walk again.');
  }
  function walk(to){
    if(!to)return;onInput();target=null;path=M.route(hero,to);faceRoute();
    marker=path.length?{...path.at(-1),t:now()}:null;
    if(marker)note('Walking to '+M.zone(marker.x,marker.z));
    snapshot();
  }
  function select(m){
    if(!m||m.hp<=0)return;onInput();target=m;marker=null;nextHit=now()+.24;swingAt=-50;
    const d=dist(hero,m);if(d>1.38){
      const dirX=(hero.x-m.x)/d,dirZ=(hero.z-m.z)/d;const dest={x:m.x+dirX*.97,z:m.z+dirZ*.97};
      path=M.route(hero,dest);
    }else path=[];
    if(path.length)faceRoute();
    else if(d>.0001){hero.dx=(m.x-hero.x)/d;hero.dz=(m.z-hero.z)/d;routeDistance=0;}
    note('Auto-attacking '+kinds[m.kind].title);snapshot();
  }
  function pop(x,y,z,text,kind,t){
    if(document.hidden||now()-t>1.7)return;const e=document.createElement('span');e.className='popup '+kind;e.textContent=text;el('effects').append(e);floaters.push({e,x,y,z,t,life:kind==='xp'?1.65:.78,pop:kind==='hit'&&!reduced});
  }
  function burst(m,t){
    for(let i=0;i<10;i++){const a=i*.71;particles.push({x:m.x,y:.50,z:m.z,dx:Math.cos(a)*(.3+.11*i),dz:Math.sin(a)*(.4+.07*i),t,life:.65+i*.05,color:i%2?'#ffe2a5':'#d9ed81'});}
  }
  function hit(t){
    if(!target||target.hp<=0)return;const m=target,s=stats();m.hp=Math.max(0,m.hp-s.power);m.hit=t;swingAt=t;nextHit=t+.88;hero.state='fight';
    if(!document.hidden&&now()-t<.78)pendingDamage.push({x:m.x,z:m.z,power:s.power,t});
    if(now()-t<.25)tone(184+Math.max(m.hp,0)*7,.11,0,.32,'triangle');
    if(m.hp===0){
      xpTotal+=kinds[m.kind].xp;counts[m.kind]++;m.backAt=t+13;
      if(now()-t<1){burst(m,t);tone(523,.32,.04);tone(659,.45,.16);}
      pop(hero.x,1.9,hero.z,'+'+kinds[m.kind].xp+' XP','xp',t);
      const level=stats().level;if(level>s.level&&now()-t<2){
        foundAt=t;el('levelUp').innerHTML='Level '+level+'<small>'+ (stats().power>s.power?'Your staff grew stronger.':'Another page in your journey.')+'</small>';el('levelUp').hidden=false;[523,659,784,1046].forEach((f,i)=>tone(f,.52,.05+i*.1,.22));
      }
      target=null;path=[];hero.state='stand';note('Gained '+kinds[m.kind].xp+' experience. Level '+level+'.');updateHud();saveDirty=true;
    }else saveDirty=true;
  }
  function followRoute(dt,t){
    let budget=Math.max(0,Math.min(dt,t-turnUntil))*pathSpeed;
    while(path.length&&budget>0){
      const point=path[0],dx=point.x-hero.x,dz=point.z-hero.z;
      const distance=Math.hypot(dx,dz);
      if(distance<.000001){path.shift();continue;}
      const step=Math.min(distance,budget);
      hero.dx=dx/distance;hero.dz=dz/distance;
      hero.walkDistance+=step;routeDistance=Math.max(0,routeDistance-step);
      if(step===distance){hero.x=point.x;hero.z=point.z;path.shift();}
      else {hero.x+=hero.dx*step;hero.z+=hero.dz*step;}
      budget-=step;hero.moving=path.length>0;
    }
    if(!path.length)marker=null;
    saveDirty=true;
  }
  function sim(dt,t){
    hero.moving=false;
    for(const m of mobs){
      if(m.hp===0&&t>=m.backAt){m.hp=kinds[m.kind].hp;m.backAt=0;}
      if(m.hp>0&&target!==m){
        const a=t*.31+m.phase,xx=m.sx+Math.sin(a)*.45,zz=m.sz+Math.cos(a*.73)*.24;
        if(M.valid(xx,zz)){m.flip=Math.cos(a)>0;m.x=xx;m.z=zz;}
      }
    }
    if(keys.size&&!journal.open){
      const v={x:(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0),z:(keys.has('s')||keys.has('arrowdown')?1:0)-(keys.has('w')||keys.has('arrowup')?1:0)};
      const len=Math.hypot(v.x,v.z);if(len){
        const co=Math.cos(R.camera.yaw),si=Math.sin(R.camera.yaw),dx=(v.x*co+v.z*si)/len,dz=(-v.x*si+v.z*co)/len;const dd=dt*keySpeed;
        if(M.valid(hero.x+dx*dd,hero.z+dz*dd)){hero.x+=dx*dd;hero.z+=dz*dd;hero.walkDistance+=dd;hero.moving=true;}
        hero.dx=dx;hero.dz=dz;lastInput=t;saveDirty=true;
      }
    }else if(path.length)followRoute(dt,t);
    if(target&&!path.length){
      const reach=dist(hero,target);
      if(reach<=1.72){hero.state='fight';hero.dx=(target.x-hero.x)/(reach||1);hero.dz=(target.z-hero.z)/(reach||1);if(t>=nextHit)hit(t);}
      else{target=null;note('Walk closer to that creature.');}
    }
    if(hero.moving){hero.state='walk';if(!path.length)marker=null;}
    else if(!path.length)hero.walkDistance=0;
    if(!hero.moving&&!target&&hero.state!=='tea'){hero.state='stand';if(!path.length&&t-lastInput>12&&t-swingAt>1)takeTea(false);}
  }
  function stepTime(t){
    let time=Math.max(lastNow,t-70);
    while(time<t){
      const end=Math.min(t,time+.085);
      sim(end-time,end);time=end;
    }
    lastNow=t;
  }
  function makeTargets(){
    for(const m of mobs){
      const b=document.createElement('button');b.className='target';b.setAttribute('aria-label','Fight '+kinds[m.kind].title);b.title='Fight '+kinds[m.kind].title;
      b.addEventListener('click',e=>{if(e.detail===0)select(m);});b.dataset.mob=m.id;marks.append(b);m.btn=b;
    }
  }
  const hp=document.createElement('div');hp.className='hp';hp.innerHTML='<i></i>';el('effects').append(hp);
  function drawMobs(t){
    for(const m of mobs){
      if(!m.hp){m.btn.hidden=true;continue;}const kind=kinds[m.kind];
      const mov=target!==m&&!reduced;const impact=Math.max(0,1-(t-m.hit)/.22);
      const y=M.surface(m.x,m.z),height=kind.h*(1-impact*.10);
      // Idle life (visual only): a soft jelly breath on each monster's own phase,
      // and while wandering a small hop that squashes a touch on landing.
      const breath=reduced?0:Math.sin(t*2.6+m.phase*1.9);
      const hop=mov?Math.abs(Math.sin(t*2.4+m.phase)):0,land=mov?(1-hop)**4:0;
      const squash=.035*breath-.06*land;
      // Combat pop: a brief white flash and a damped wobble away from the traveler.
      const since=t-m.hit,flash=reduced?0:Math.max(0,1-since/.12);
      let wx=0,wz=0;
      if(!reduced&&since>=0&&since<.6){
        const d=dist(hero,m)||1,wob=.085*Math.exp(-since*9)*Math.sin(since*30);
        wx=(m.x-hero.x)/d*wob;wz=(m.z-hero.z)/d*wob;
      }
      R.shadow(m.x,y,m.z,.42,.29,.9,.56,true);
      if(m===target)M.ring(m.x,y+.045,m.z,.65,.52,[1,.89,.54,.98],.065);
      R.sprite(m.kind,m.x+wx,y+hop*.045,m.z+wz,height*(1+squash),{stretch:(1+impact*.13)*(1-squash*.85),flip:m.flip,lean:Math.sin(t*1.3+m.phase)*.02,flash});
      const p=R.project(m.x,y,m.z),top=R.project(m.x,y+height,m.z);
      const hh=Math.max(36,p.y-top.y),ww=Math.max(40,hh*.92);
      m.btn.hidden=p.d<.9||p.x<-ww||p.x>R.width+ww||p.y<0||p.y>R.height+hh;
      if(!m.btn.hidden){Object.assign(m.btn.style,{left:p.x+'px',top:(p.y+3)+'px',height:hh+'px',width:ww+'px',zIndex:String(Math.max(0,Math.round(1000-p.d*10)))});}
      if(m===target){hp.hidden=false;hp.style.left=top.x+'px';hp.style.top=(top.y-7)+'px';hp.firstChild.style.width=(100*m.hp/kind.hp)+'%';}
    }
    if(!target)hp.hidden=true;
  }
  // Walk smoothing (render-only). Mid-stride the walk pose carries a faded
  // neighbour cell. Start and stop crossfade with idle only while the traveler is
  // stationary: on start, during the existing turn pause before the first step; on
  // stop, from the last drawn walk cell pinned to its ground spot. Nothing glides.
  const startPose={action:'walk',row:0,column:0,footX:0,footZ:0};
  const stopPose={action:'walk',row:0,column:0,footX:0,footZ:0};
  let wasWalking=false,stopAt=-50,stopFootX=0,stopFootZ=0;
  const ease=k=>k<=0?0:k>=1?1:k*k*(3-2*k);
  function crossfade(from,to,w,x,y,z){
    // Draw the dominant pose opaque and the other on top at its smaller weight.
    if(w<.5){R.playerFrame(from,x,y,z);if(w>.02)R.playerFrame(to,x,y,z,w);}
    else{R.playerFrame(to,x,y,z);if(w<.98)R.playerFrame(from,x,y,z,1-w);}
  }
  function drawBlended(pose,x,y,z,t){
    if(pose.action==='walk'){
      wasWalking=true;
      stopPose.row=pose.row;stopPose.column=pose.column;
      stopFootX=x+(pose.footX||0);stopFootZ=z+(pose.footZ||0);
      R.playerFrame(pose,x,y,z);
      if(pose.blend)R.playerFrame(pose.blend,x,y,z,pose.blend.weight);
      return;
    }
    if(wasWalking){wasWalking=false;stopAt=t;}
    if(pose.action==='idle'&&!reduced){
      if(path.length&&!hero.moving&&t<turnUntil){
        startPose.row=pose.row;
        crossfade(pose,startPose,ease(1-(turnUntil-t)/.055),x,y,z);return;
      }
      const k=(t-stopAt)/.15;
      if(k>=0&&k<1){
        stopPose.footX=stopFootX-x;stopPose.footZ=stopFootZ-z;
        crossfade(stopPose,pose,ease(k),x,y,z);return;
      }
    }
    R.playerFrame(pose,x,y,z);
  }
  function drawHero(t){
    const x=hero.x,z=hero.z,y=M.surface(x,z);
    const scale=R.travelerScale;
    const screenDx=hero.dx*Math.cos(R.camera.yaw)-hero.dz*Math.sin(R.camera.yaw);
    const flip=screenDx<0;
    R.playerShadow(x,y,z,hero.state==='tea');
    let pose;
    if(hero.state==='tea'){
      pose={row:PlayerAnimation.facing(hero.dx,hero.dz,R.camera.yaw),action:'tea',column:0};wasWalking=false;
      R.sprite('tea',x,y,z,(1.41+Math.sin(t*2.4)*.009)*scale,{anchor:.48});
    }else{
      // An approach may reach its target after the initial attack timer has expired.
      // Anticipate that first hit while the legs are still covering the last step.
      const arrival=path.length?Math.max(turnUntil-t,0)+routeDistance/pathSpeed:0;
      const until=target?Math.max(nextHit-t,arrival):Infinity;
      pose=PlayerAnimation.pose(hero,t,R.camera.yaw,swingAt,until,reduced);
      // An entire contact interval may pass between paints on a slow device.
      // Present the contact cell and its number together on the next visible frame.
      const contact=pendingDamage.some(hit=>t-hit.t<.78);
      if(contact&&!hero.moving)pose={row:pose.row,action:'attack',column:PlayerAnimation.hitColumn};
      drawBlended(pose,x,y,z,t);
      if(pose.action==='attack'&&pose.column===PlayerAnimation.hitColumn){
        for(const hit of pendingDamage)if(t-hit.t<.78)pop(hit.x,1.03,hit.z,'−'+hit.power,'hit',t);
      }
    }
    pendingDamage.length=0;
    if(MotionDebug.enabled)MotionDebug.draw(pose,x,y,z);
    if(hero.state==='tea'){
      // Steam hangs above the cup in three changing, translucent curls.
      const right=R.right;for(let i=0;i<6;i++){const a=(t*.55+i/6)%1,xx=x+right[0]*(.09+.08*Math.sin(5*a+t))*scale,zz=z+right[2]*.12*scale;mist(xx,y+(1.08+a*.50)*scale,zz,(.028+a*.027)*scale,[1,.99,.88,.45*(1-a)]);}
    }
    if(t-swingAt>=0&&t-swingAt<.24&&!reduced){
      const off=(t-swingAt)/.24,sgn=flip?-1:1;const right=R.right;
      for(let j=0;j<5;j++){
        const a=off*1.30+j*.10,rad=(.45+.58*Math.sin(a))*sgn*scale;
        mist(x+right[0]*rad,y+(1.24+.42*Math.cos(a*2.55))*scale,z+right[2]*rad+.05*scale,(.040-j*.005)*scale,[1,.91,.58,.79-j*.09]);
      }
    }
  }
  function mist(x,y,z,r,c){const [a,,b]=R.right;R.face([[x-r*a,y,z-r*b],[x,y+r,z],[x+r*a,y,z+r*b],[x,y-r,z]],'flat',c);}
  function effects(t){
    for(let i=particles.length-1;i>=0;i--){const p=particles[i],a=t-p.t;if(a>p.life){particles.splice(i,1);continue;}mist(p.x+p.dx*a,M.surface(p.x,p.z)+p.y+a*1.8-a*a,p.z+p.dz*a,(1-a/p.life)*.06,[1,.89,.50,.80]);}
    for(let i=floaters.length-1;i>=0;i--){
      const f=floaters[i],a=t-f.t;if(a>f.life){f.e.remove();floaters.splice(i,1);continue;}
      // Damage numbers pop (quick overshoot, settle), then ease upward and fade.
      let rise=.42*a;
      if(f.pop){
        const u=a/f.life;rise=.40*f.life*(1-(1-u)*(1-u));
        if(a<.22){
          const s=a<.08?.55+.8*Math.sin(a/.08*Math.PI/2):1.35-.35*(1-Math.cos((a-.08)/.14*Math.PI))/2;
          f.e.style.transform='translate(-50%,-100%) scale('+s.toFixed(3)+')';
        }else if(f.pop!=='done'){f.e.style.transform='';f.pop='done';}
      }
      const p=R.project(f.x,M.surface(f.x,f.z)+f.y+rise,f.z);f.e.style.left=p.x+'px';f.e.style.top=p.y+'px';f.e.style.opacity=Math.min(1,2.4*(1-a/f.life));
    }
    if(marker&&path.length){const s=.32+Math.sin(t*5)*.045;M.ring(marker.x,M.surface(marker.x,marker.z)+.044,marker.z,s,s,[1,.94,.65,.9]);}
  }
  let lastDraw=0,axisAngle=.04;
  function followCamera(a){
    R.camera.x+=(hero.x-R.camera.x)*a;
    R.camera.z+=(hero.z-R.camera.z)*a;
  }
  const zoneLabel=el('zone'),teaLabel=el('tea').querySelector('span');
  function frame(ms){
    const t=now(),dt=Math.min(.10,(ms-lastDraw)/1000||.016)*MotionDebug.rate;lastDraw=ms;
    if(!document.hidden){
      stepTime(t);
      const a=1-Math.exp(-dt*6);axisAngle+=(desiredYaw-axisAngle)*a;R.camera.yaw=axisAngle;R.camera.zoom+=(goalZoom-R.camera.zoom)*a;
      followCamera(a);
      R.begin();M.draw(reduced?0:t%10000,hero);drawMobs(t);drawHero(t);effects(t);R.finish(t%10000);
      const zone=M.zone(hero.x,hero.z);if(zoneLabel.textContent!==zone)zoneLabel.textContent=zone;
      const phrase=target?(hero.moving?'Approaching '+kinds[target.kind].title:'↻  Auto-attacking'):hero.state==='tea'?'☕  Taking tea':'';
      state(phrase);const teaText=hero.state==='tea'?'Stand up':'Take tea';if(teaLabel.textContent!==teaText)teaLabel.textContent=teaText;
      el('hint').style.opacity=seenInput||t-lastInput>13?'0':'1';
      if(t-foundAt>2.8)el('levelUp').hidden=true;
      if(t-lastSave>2&&saveDirty){snapshot();lastSave=t;}
    }
    requestAnimationFrame(frame);
  }
  let pointer=null;
  function pointerDown(e){if(e.button!==0)return;pointer={id:e.pointerId,x:e.clientX,y:e.clientY,angle:desiredYaw,mob:e.target.dataset.mob,drag:false};e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();enableAudio();}
  function pointerMove(e){if(!pointer||pointer.id!==e.pointerId)return;const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;if(Math.hypot(dx,dy)>9)pointer.drag=true;if(pointer.drag){desiredYaw=pointer.angle-dx*.008;saveDirty=true;}}
  function pointerUp(e){if(!pointer||pointer.id!==e.pointerId)return;const p=pointer;pointer=null;if(p.drag)return;if(p.mob!==undefined)select(mobs[+p.mob]);else{
    walk(MeadowGround.pick(e.clientX,e.clientY));
  }}
  for(const targetEl of [world,marks]){targetEl.addEventListener('pointerdown',pointerDown);targetEl.addEventListener('pointermove',pointerMove);targetEl.addEventListener('pointerup',pointerUp);targetEl.addEventListener('pointercancel',()=>pointer=null);}
  el('rotate').onclick=()=>{desiredYaw+=Math.PI/4;saveDirty=true;};
  world.addEventListener('wheel',e=>{e.preventDefault();goalZoom=clamp(goalZoom-e.deltaY*.001,.76,1.34);},{passive:false});
  el('tea').onclick=()=>{if(hero.state==='tea'){onInput();snapshot();}else takeTea();};
  el('sound').onclick=()=>{soundOn=!soundOn;if(soundOn){enableAudio();tone(659,.35);}updateHud();snapshot();};
  const moves=['w','a','s','d','arrowleft','arrowright','arrowup','arrowdown'];
  // A tap toggles debug. A held D or a movement chord still walks east.
  let dTimer=null,sTimer=null;
  function cancelD(){
    if(dTimer!==null){clearTimeout(dTimer);dTimer=null;}
  }
  function startMove(k){
    if(!keys.has(k))onInput();
    target=null;path=[];marker=null;keys.add(k);
  }
  function startEast(){cancelD();startMove('d');}
  function startSouth(){clearTimeout(sTimer);sTimer=null;startMove('s');}
  function releaseKeys(){cancelD();clearTimeout(sTimer);sTimer=null;keys.clear();}
  window.addEventListener('keydown',e=>{
    if(journal.open||e.altKey||e.metaKey||e.ctrlKey)return;
    const k=e.key.toLowerCase();
    if((k==='f'||k==='t'||k==='h'||k==='p')&&MotionDebug.enabled){if(!e.repeat)MotionDebug.shortcut(k);e.preventDefault();return;}
    if(k==='s'&&MotionDebug.enabled){
      e.preventDefault();
      if(!e.repeat&&sTimer===null&&!keys.has('s')){
        if(keys.size||dTimer!==null){if(dTimer!==null)startEast();startSouth();}
        else sTimer=setTimeout(startSouth,150);
      }
      return;
    }
    if(sTimer!==null&&moves.includes(k))startSouth();
    if(k==='d'){
      e.preventDefault();
      if(e.repeat||dTimer!==null||keys.has('d'))return;
      if(keys.size)startEast();
      else dTimer=setTimeout(startEast,150);
    }else if(moves.includes(k)){
      e.preventDefault();
      if(dTimer!==null)startEast();
      startMove(k);
    }else if(k==='q'||k==='e'){
      desiredYaw+=(k==='q'?-1:1)*.13;saveDirty=true;
    }
  });
  window.addEventListener('keyup',e=>{
    const k=e.key.toLowerCase();
    if(k==='s'&&sTimer!==null){clearTimeout(sTimer);sTimer=null;MotionDebug.shortcut('s');}
    if(k==='d'&&dTimer!==null){cancelD();MotionDebug.toggle();}
    keys.delete(k);
  });
  window.addEventListener('blur',releaseKeys);
  function openJournal(){
    const s=stats();el('summary').textContent='Level '+s.level+' · '+xpTotal+' total XP · '+s.power+' damage per hit';
    el('entries').replaceChildren();for(const [k,v] of Object.entries(kinds)){const row=document.createElement('div');row.innerHTML='<b>'+v.title+'</b><small>'+counts[k]+' encounters won</small>';el('entries').append(row);}
    el('saveStatus').textContent=storageOK?'Your journey saves on this device.':'Progress lasts for this visit. Device storage is unavailable.';releaseKeys();journal.showModal();
  }
  el('journalButton').onclick=openJournal;journal.addEventListener('click',e=>{if(e.target===journal)journal.close();});
  for(const b of el('landmarks').querySelectorAll('button'))b.onclick=()=>{journal.close();const x=Number(b.dataset.x),z=b.textContent==='The footbridge'?M.bridgeZ:Number(b.dataset.z);walk({x,z});};
  document.addEventListener('visibilitychange',()=>{releaseKeys();if(document.hidden){stepTime(now());snapshot();}else{stepTime(now());snapshot();}});
  window.addEventListener('pagehide',()=>{stepTime(now());snapshot();});
  try{
    await R.init();M.decorations();const restored=restore();stepTime(now());axisAngle=desiredYaw;R.camera.yaw=axisAngle;followCamera(1);
    makeTargets();updateHud();if(restored)seenInput=true;el('loading').hidden=true;requestAnimationFrame(frame);
  }catch(e){el('loading').textContent='The meadow could not load. Refresh to try again.';console.error(e);}
})();
