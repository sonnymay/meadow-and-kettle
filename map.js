'use strict';
const Meadow=(()=>{
  const R=Render, tau=Math.PI*2, bridgeX=3, river=MeadowGround.river;
  const bridgeZ=river(bridgeX), bank=(x,z)=>z-river(x);
  const surface=MeadowGround.surface;
  let seed=938169;function rnd(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}
  const props=[],flowers=[],colliders=[],houses=[],fences=[],structures=[];
  const wood=[.95,.92,.86,1],gold=[1,1,.96,1],cream=[1,1,.98,1];
  const woodUv=(band,u0=.004,u1=.996)=>{const v0=band*.25+.004,v1=(band+1)*.25-.004;return [[u0,v0],[u1,v0],[u1,v1],[u0,v1]];};
  let partCenter,building;
  function fixed(v,mat='wood',color=cream,uv){structures.push({v,mat,color,uv,center:partCenter,building});}
  function box(x,y,z,w,h,d,col=wood,assign=fixed,band=0,customUv){
    const previous=partCenter;partCenter=[x,y+h/2,z];
    const x0=x-w/2,x1=x+w/2,z0=z-d/2,z1=z+d/2,y1=y+h;
    const darker=[col[0]*.84,col[1]*.82,col[2]*.84,col[3]],lit=[Math.min(1,col[0]*1.08),Math.min(1,col[1]*1.07),col[2]*1.04,col[3]];
    const uv=customUv||woodUv(band);
    assign([[x0,y1,z1],[x1,y1,z1],[x1,y,z1],[x0,y,z1]],'wood',col,uv);
    assign([[x0,y1,z0],[x1,y1,z0],[x1,y,z0],[x0,y,z0]],'wood',darker,uv);
    for(const a of [x0,x1])assign([[a,y1,z1],[a,y1,z0],[a,y,z0],[a,y,z1]],'wood',darker,uv);
    assign([[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]],'wood',lit,uv);
    partCenter=previous;
  }
  function wallUv(cell){const a=cell/3+.001,b=(cell+1)/3-.001;return [[a,.004],[b,.004],[b,.996],[a,.996]];}
  function cottage(x,z,w,d,h,type='cottage'){
    w*=1.6;d*=1.6;h*=1.6;
    const b={x,z,w,d,h,type};building=b;partCenter=[x,h*.5,z];
    const x0=x-w/2,x1=x+w/2,z0=z-d/2,z1=z+d/2,peak=h+w*.40;
    fixed([[x0,h,z1],[x1,h,z1],[x1,0,z1],[x0,0,z1]],'structure',[1,1,1,1],wallUv(0));
    fixed([[x1,h,z0],[x0,h,z0],[x0,0,z0],[x1,0,z0]],'structure',[.92,.93,.87,1],wallUv(1));
    for(const [a,bright] of [[x0,.84],[x1,.96]])fixed([[a,h,z0],[a,h,z1],[a,0,z1],[a,0,z0]],'structure',[bright,bright,bright,1],wallUv(1));
    const gableUv=[[.004,.496],[.996,.496],[.5,.254]];
    for(const end of [z0,z1]){fixed([[x0,h,end],[x1,h,end],[x,peak,end]],'wood',cream,gableUv);box(x,h,end,.14,peak-h,.11,wood,fixed,0);}
    for(const [edge,f] of [[x0-.28,1],[x1+.28,.84]])fixed([[x,peak+.03,z0-.30],[x,peak+.03,z1+.30],[edge,h-.10,z1+.30],[edge,h-.10,z0-.30]],'structure',[f,f*.98,f*.95,1],wallUv(2));
    // Roof ridge beam, eaves fascia trim, stone chimney, and front doorway step.
    box(x,peak-.02,z,.18,.14,d+.64,wood,fixed,0);
    box(x0-.28,h-.16,z,.12,.14,d+.62,wood,fixed,0);
    box(x1+.28,h-.16,z,.12,.14,d+.62,wood,fixed,0);
    const chimUv=woodUv(2,.02,.48);
    box(x+w*.24,peak-.45,z-d*.25,.56,1.18,.56,cream,fixed,2,chimUv);
    box(x+w*.24,peak+.70,z-d*.25,.66,.12,.66,[.86,.84,.82,1],fixed,2,chimUv);
    if(type==='cottage')box(x,0,z1+.26,w*.32,.14,.50,cream,fixed,2);
    partCenter=null;building=null;
    houses.push(b);colliders.push({x,z,w:w/2+.18,d:d/2+.15});
  }
  cottage(8.7,-12.8,3.55,2.9,2.10);cottage(12.8,-17.5,3.0,2.6,2.35);cottage(4.3,-19.8,2.3,2.0,3.60,'mill');
  cottage(-10.4,-16.4,2.65,2.22,1.58);cottage(15.6,-10.6,2.4,2.1,1.85);
  for(let i=0;i<20;i++){
    const z=bridgeZ-2.45+(i+.5)*4.9/20;box(bridgeX,surface(bridgeX,z)-.12,z,2.18,.12,.25,i%3?gold:wood);
  }
  for(const x of [bridgeX-1.07,bridgeX+1.07]){
    for(let i=0;i<5;i++){
      const z=bridgeZ-2.36+i*1.18,y=surface(bridgeX,z);box(x,y-.12,z,.15,1.00,.16,wood);box(x,y+.86,z,.18,.08,.19,gold);
      if(i<4){const zz=z+1.18,yy=surface(bridgeX,zz);for(const off of [.42,.75]){
        fixed([[x,y+off+.08,z],[x,yy+off+.08,zz],[x,yy+off-.035,zz],[x,y+off-.035,z]],'wood',gold,woodUv(0));
        fixed([[x-.045,y+off+.08,z],[x+.045,y+off+.08,z],[x+.045,yy+off+.08,zz],[x-.045,yy+off+.08,zz]],'wood',wood,woodUv(0));
      }}
    }
  }
  // Willow Bridge set dressing: 4 mossy stone abutments + 4 warm wooden corner lanterns.
  const abutUv=woodUv(2,.02,.52),lanternGlow=[1,.88,.52,1];
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const ax=bridgeX+sx*1.26,az=bridgeZ+sz*2.42,ay=surface(bridgeX,az);
    box(ax,ay-.42,az,.56,.88,.62,cream,fixed,2,abutUv);
    box(ax,ay+.46,az,.14,.86,.14,wood,fixed,0);
    box(ax,ay+1.30,az,.28,.30,.28,lanternGlow,fixed,1);
    box(ax,ay+1.60,az,.38,.10,.38,wood,fixed,0);
  }
  const fenceUv=[[.004,.012],[.996,.012],[.996,.115],[.004,.115]];
  function fence(x,z,n,along){
    colliders.push({x:x+(along?(n-1)*.625:0),z:z+(along?0:(n-1)*.625),w:along?(n-1)*.625+.10:.14,d:along?.14:(n-1)*.625+.10});
    for(let i=0;i<n;i++){
      const xx=x+(along?i*1.25:0),zz=z+(along?0:i*1.25);
      box(xx,0,zz,.15,.78,.15,wood,fixed,0,fenceUv);if(i<n-1)for(const y of [.22,.54])box(xx+(along?.625:0),y,zz+(along?0:.625),along?1.25:.10,.115,along?.10:1.25,gold,fixed,0,fenceUv);
    }
  }
  fence(6,-9.5,5,true);fence(-13,-10,5,true);fence(5.1,2.4,5,true);fence(-12.5,10,4,true);
  // Continuous vertex-welded curved terrace cliff ribbons (zero gaps, continuous non-repeating UVs, grass-skirt blend).
  function curvedCliff(pts,h,backDepth=.65){
    let runU=0;
    for(let i=0;i<pts.length-1;i++){
      const [x0,z0]=pts[i],[x1,z1]=pts[i+1];
      const segLen=Math.hypot(x1-x0,z1-z0),nx=-(z1-z0)/segLen,nz=(x1-x0)/segLen;
      const bx0=x0-nx*backDepth,bz0=z0-nz*backDepth,bx1=x1-nx*backDepth,bz1=z1-nz*backDepth;
      const mx=(x0+x1)*.5,mz=(z0+z1)*.5;
      const prev=partCenter;partCenter=[mx,h*.4,mz];
      const [dr,dg,db]=Landscape.lightTint(Landscape.dapple(mx,mz));
      const col=[dr,dg,db,1],topCol=[dr*1.02,dg*1.02,db*1.0,1];
      const u0=runU,u1=runU+segLen*.52;runU=u1;
      const gu0=mx*.17,gu1=gu0+segLen*.17;
      const gv0=.52+((i*0.13)%0.22),gv1=gv0+.22;
      // Front stone face tucked -.24 below lower meadow for a seamless grass-skirt transition.
      fixed([[x0,h,z0],[x1,h,z1],[x1,-.24,z1],[x0,-.24,z0]],'cliff',col,[[u0,.004],[u1,.004],[u1,.494],[u0,.494]]);
      // Sloped grass-covered top ribbon blending smoothly into upper terrace (non-repeating UVs).
      fixed([[bx0,h+.04,bz0],[bx1,h+.04,bz1],[x1,h,z1],[x0,h,z0]],'cliff',topCol,[[gu0,gv0],[gu1,gv0],[gu1,gv1],[gu0,gv1]]);
      partCenter=prev;
    }
  }
  // Peachblossom Orchard curved terrace contour + Windmill Lane curved overlook contour.
  const orchardCurve=Array.from({length:13},(_,i)=>{const t=i/12,x=-15.0+t*11.4,z=-8.55+.32*Math.sin(t*Math.PI);return [x,z];});
  const millCurve=Array.from({length:11},(_,i)=>{const t=i/10,x=5.6+t*10.0,z=-11.35+.28*Math.sin(t*Math.PI);return [x,z];});
  curvedCliff(orchardCurve,.70,.75);
  curvedCliff(millCurve,.76,.75);
  // Natural low mossy stone perimeter border framing the south & side walkable edges (no invisible wall in open grass).
  curvedCliff(Array.from({length:15},(_,i)=>[-16.2+i*2.32,12.85+.25*Math.sin(i*.7)]),.58,.55);
  curvedCliff(Array.from({length:11},(_,i)=>[-16.45-.2*Math.sin(i*.8),12.6-i*3.4]),.62,.55);
  curvedCliff(Array.from({length:11},(_,i)=>[16.45+.2*Math.sin(i*.8),-21.4+i*3.4]),.62,.55);
  function prop(name,x,z,h,block=true){
    props.push({name,x,z,h,flip:rnd()>.5,phase:rnd()*7});
    if(block||(['willow','peachtree'].includes(name)&&Math.abs(x)<16.5&&z>=-22.1&&z<=12.9))colliders.push({x,z,w:name==='stone'?h*.55:.40,d:name==='stone'?h*.47:.43});
  }
  prop('willow',-8.25,4.15,6.2);prop('stone',-7.25,6.0,.82);prop('stone',7.1,-.91,.58);prop('willow',10.8,-4.8,4.9);
  prop('peachtree',-5.4,-10.5,3.25);prop('peachtree',-8.75,-8.9,3.55);prop('peachtree',-11.8,-12.6,3.45);
  prop('peachtree',-2,-14.5,3.28);prop('peachtree',-5.8,-17.9,3.9);prop('peachtree',-13.5,-6.9,3.7);
  prop('willow',-15,0,4.0);prop('stone',-3.9,-6.5,.65);prop('stone',5.9,9.8,.75);
  // Playable-area groves framing Willowbank Meadow & Windmill Lane (+10 trees, clear of paths & spawns).
  prop('willow',-11.2,7.4,5.2);prop('willow',-13.4,4.6,4.5);prop('willow',8.6,6.8,5.5);prop('willow',12.2,4.1,4.8);
  prop('willow',13.0,-6.4,5.1);prop('willow',14.2,-14.8,4.9);prop('peachtree',2.4,-14.2,3.6);prop('peachtree',7.8,-17.8,3.9);
  prop('willow',-1.6,10.4,4.7);prop('peachtree',11.6,-8.6,3.5);
  // Natural perimeter treeline framing the walkable edges so no invisible boundary sits in open grass.
  for(let i=0;i<128;i++){
    const a=rnd()*tau,dist=21+rnd()*14,x=Math.sin(a)*dist,z=-4+Math.cos(a)*dist;
    if(Math.abs(bank(x,z))>1.6)prop(rnd()>.26?'willow':'peachtree',x,z,2.9+rnd()*3,false);
  }
  for(let i=0;i<390;i++){
    const x=-19+rnd()*38,z=-24+rnd()*41;if(Math.abs(bank(x,z))<2.05||Math.abs(x-bridgeX)<1.5&&Math.abs(z-bridgeZ)<4.4)continue;
    if(Math.hypot(x+3,z-7)<.9)continue;
    flowers.push({name:rnd()<.60?'daisy':rnd()>.32?'lupine':'bush',x,z,h:.19+rnd()*.39,phase:rnd()*tau});
  }
  const obstacles=(x,z)=>colliders.some(o=>Math.abs(x-o.x)<o.w&&Math.abs(z-o.z)<o.d);
  function valid(x,z){
    if(x< -16||x>16||z< -21.6||z>12.4||obstacles(x,z))return false;
    if(Math.abs(bank(x,z))<1.94&&Math.abs(x-bridgeX)>.88)return false;
    return true;
  }
  const G=.5,NX=65,NZ=69;
  const pos=id=>({x:-16+id%NX*G,z:-21.6+Math.floor(id/NX)*G});
  const grid=Array.from({length:NX*NZ},(_,id)=>{const p=pos(id);return valid(p.x,p.z);});
  function nearest(x,z){
    let best=-1,dist=Infinity;for(let i=0;i<grid.length;i++)if(grid[i]){const p=pos(i),d=(x-p.x)**2+(z-p.z)**2;if(d<dist){best=i;dist=d;}}
    return best;
  }
  function sight(a,b){
    const count=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.14);
    for(let i=1;i<=count;i++){const t=i/count;if(!valid(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t))return false;}return true;
  }
  function route(start,requested){
    const dest=valid(requested.x,requested.z)?{x:requested.x,z:requested.z}:pos(nearest(requested.x,requested.z));
    if(sight(start,dest))return [dest];
    const a=nearest(start.x,start.z),b=nearest(dest.x,dest.z);
    const prev=new Int32Array(grid.length),gScore=new Float32Array(grid.length),closed=new Uint8Array(grid.length);
    prev.fill(-1);gScore.fill(Infinity);prev[a]=a;gScore[a]=0;
    const bx=b%NX,bz=Math.floor(b/NX),dirs=[[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,Math.SQRT2],[1,-1,Math.SQRT2],[-1,1,Math.SQRT2],[-1,-1,Math.SQRT2]];
    const heap=[[Math.hypot(a%NX-bx,Math.floor(a/NX)-bz),a]];
    const push=n=>{let i=heap.push(n)-1;while(i>0){const p=(i-1)>>1;if(heap[p][0]<=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p;}};
    const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){heap[0]=last;let i=0;for(;;){let l=i*2+1,r=l+1,s=i;if(l<heap.length&&heap[l][0]<heap[s][0])s=l;if(r<heap.length&&heap[r][0]<heap[s][0])s=r;if(s===i)break;[heap[i],heap[s]]=[heap[s],heap[i]];i=s;}}return top[1];};
    while(heap.length){
      const id=pop();if(id===b)break;if(closed[id])continue;closed[id]=1;
      const ix=id%NX,iz=Math.floor(id/NX),g0=gScore[id];
      for(const [dx,dz,step] of dirs){
        const xx=ix+dx,zz=iz+dz;if(xx<0||xx>=NX||zz<0||zz>=NZ)continue;
        const j=zz*NX+xx;if(!grid[j]||closed[j]||dx&&dz&&(!grid[id+dx]||!grid[id+dz*NX]))continue;
        const ng=g0+step;if(ng<gScore[j]){gScore[j]=ng;prev[j]=id;push([ng+Math.hypot(xx-bx,zz-bz),j]);}
      }
    }
    if(prev[b]===-1)return [];
    const raw=[dest];for(let id=b;id!==a;id=prev[id])raw.push(pos(id));raw.reverse();
    const result=[];let last=start,i=0;while(i<raw.length){let j=i;while(j+1<raw.length&&sight(last,raw[j+1]))j++;result.push(raw[j]);last=raw[j];i=j+1;}return result;
  }
  function zone(x,z){if(Math.abs(x-bridgeX)<1.4&&Math.abs(z-bridgeZ)<2.6)return 'Willow Bridge';return bank(x,z)>0?'Willowbank Meadow':x<1?'Peachblossom Orchard':'Windmill Lane';}
  function ring(x,y,z,rx,rz,color,width=.047){
    const lift=y-surface(x,z);
    const point=(a,ex,ez)=>{
      const xx=x+Math.cos(a)*ex,zz=z+Math.sin(a)*ez;
      return [xx,surface(xx,zz)+lift,zz];
    };
    for(let i=0;i<34;i++){
      const a=i*tau/34,b=(i+1)*tau/34;
      R.face([point(a,rx,rz),point(b,rx,rz),point(b,rx-width,rz-width),point(a,rx-width,rz-width)],'flat',color);
    }
  }
  // The span stays at its original elevation. Buildings sit on a single level
  // foundation, while fence rails and posts follow the terrain under each end.
  const elevatedStructures=structures.map(f=>{
    const xs=f.v.map(v=>v[0]),zs=f.v.map(v=>v[2]);
    const x=xs.reduce((a,b)=>a+b)/xs.length,z=zs.reduce((a,b)=>a+b)/zs.length;
    if(Math.abs(x-bridgeX)<1.5&&Math.abs(z-bridgeZ)<2.7)return f;
    const house=houses.find(b=>Math.abs(x-b.x)<=b.w/2+.4&&Math.abs(z-b.z)<=b.d/2+.4);
    const up=house?MeadowGround.height(house.x,house.z):null;
    return {...f,v:f.v.map(([x,y,z])=>[x,y+(up??MeadowGround.height(x,z)),z])};
  });
  const litStructures=structures.map(f=>Landscape.shade(f,f.center));
  const elevatedLit=elevatedStructures.map((f,i)=>({...f,color:litStructures[i].color}));
  const treeList=props.filter(p=>p.name!=='stone');
  function treeShade(x,z){
    if(!Landscape.features.sun)return 0;
    const [cx,cz]=Landscape.cast;
    let s=0;
    for(const t of treeList){
      const sx=t.x+cx*t.h*.26,sz=t.z+cz*t.h*.26,r=t.h*.44;
      const d=Math.hypot(x-sx,z-sz);
      if(d<r){const v=1-d/r;if(v>s)s=v;}
    }
    return Math.min(1,s*1.2);
  }
  function drawBases(p,base){
    if(p.name==='stone')R.shadow(p.x,base,p.z,p.h*.34,p.h*.22,.68,p.h*.45,true);
    else R.canopyShadow(p.x,base,p.z,p.h*.52,p.h*.40,.82,p.h*.68);
    if(p.name!=='stone'&&Landscape.features.trees)Trees.trunk(p,base);
  }
  // Stage 3 decorative props, scattered once from the ground region map (needs the
  // loaded land.webp, so on first draw). They add no colliders and no click targets.
  let decor=null;
  function decorations(){
    return decor??=Props.scatter(R.regions(),{trees:props.filter(p=>p.name!=='stone'),colliders,houses,river,bridgeX,bridgeZ,start:{x:-3.12,z:6.6}});
  }
  function decorShadow(q){
    const [rx,rz,opacity,reach,base]=q.shadow;
    R.shadow(q.x,MeadowGround.height(q.x,q.z),q.z,rx,rz,opacity,reach,base);
  }
  const fadedHouses=new Set();
  function draw(t,hero){
    const flags=Landscape.features,showProps=flags.props&&decorations();
    R.terrain();
    const hp=R.project(hero.x,1,hero.z);
    fadedHouses.clear();
    for(const b of houses){
      const by=MeadowGround.height(b.x,b.z),bp=R.project(b.x,by+b.h*.5,b.z);
      if(bp.d<hp.d&&Math.abs(bp.x-hp.x)<bp.k*(b.w*.62)&&Math.abs(bp.y-hp.y)<bp.k*(b.h*.85))fadedHouses.add(b);
    }
    R.scenery(Landscape.features.hills?(Landscape.features.sun?elevatedLit:elevatedStructures):(Landscape.features.sun?litStructures:structures),fadedHouses);
    if(R.gpu){
      // Prop and cottage shadows never move (world-space sun), so they join the static batch.
      const key=Number(flags.sun)*4+Number(flags.trees)*2+Number(flags.hills)+Number(!!showProps)*8;
      R.fixedProps(key,()=>{
        for(const b of houses){
          const by=MeadowGround.height(b.x,b.z);
          R.roofShadow(b.x,by,b.z,b.w,b.d,b.h,.42);
          R.shadow(b.x,by,b.z,b.w*.58,b.d*.58,.86,.10,true);
        }
        for(const p of props)drawBases(p,MeadowGround.height(p.x,p.z));
        if(showProps)for(const q of decor.list)decorShadow(q);
      });
    }
    for(const p of props){
      if(Math.hypot(p.x-hero.x,p.z-hero.z)>42)continue;
      const base=MeadowGround.height(p.x,p.z),pp=R.project(p.x,base+1,p.z);
      if(pp.d<.7||pp.x< -pp.k*p.h||pp.x>R.width+pp.k*p.h||pp.y< -pp.k*p.h||pp.y>R.height+pp.k*p.h)continue;
      const alpha=pp.d<hp.d&&Math.abs(pp.x-hp.x)<pp.k*p.h*.30&&Math.abs(pp.y-hp.y)<pp.k*p.h*.72?.40:1;
      if(!R.gpu)drawBases(p,base);
      if(p.name!=='stone'&&Landscape.features.trees){
        // Same fade as the rocks, measured against the wider spread of the crowns.
        const canopyAlpha=pp.d<hp.d&&Math.abs(pp.x-hp.x)<pp.k*p.h*.42&&Math.abs(pp.y-hp.y)<pp.k*p.h*.72?.40:1;
        Trees.crowns(p,base,canopyAlpha,t);
      }
      else R.sprite(p.name,p.x,base,p.z,p.h,{flip:p.flip,opacity:alpha,lean:p.name==='stone'?0:Math.sin(t*.57+p.phase)*.035});
    }
    if(showProps)R.props(decor.list,hero,surface(hero.x,hero.z),t,decorShadow);
    for(const p of flowers)if(Math.abs(p.x-hero.x)<20&&Math.abs(p.z-hero.z)<26)R.sprite(p.name,p.x,MeadowGround.height(p.x,p.z),p.z,p.h,{lean:Math.sin(p.phase+t*1.5)*.026});
    // Working sails occupy a vertical plane in front of the mill tower.
    const cx=4.3,cy=5.85+MeadowGround.height(4.3,-19.8),cz=-18.08;
    const sparUv=woodUv(0),sailUv=woodUv(3);
    for(let j=0;j<4;j++){const a=t*.26+j*Math.PI/2;
      const point=(rad,side)=>[cx+Math.sin(a)*rad+Math.cos(a)*side,cy+Math.cos(a)*rad-Math.sin(a)*side,cz];
      R.face([point(.20,-.065),point(2.85,-.065),point(2.85,.065),point(.20,.065)],'wood',wood,sparUv);
      R.face([point(.85,.015),point(2.75,.015),point(2.72,.52),point(.92,.28)],'wood',cream,sailUv);
    }
    // Warm flickering flames inside the 4 Willow Bridge corner lanterns.
    const [rx,,rz]=R.right;
    let li=0;
    for(const sx of [-1,1])for(const sz of [-1,1]){
      const ax=bridgeX+sx*1.26,az=bridgeZ+sz*2.42,ay=surface(bridgeX,az)+1.45;
      const fl=t?.86+.14*Math.sin(t*7.2+li*2.3)*Math.cos(t*4.1+li):1;
      const r=.19*fl,h=.24*fl;
      R.face([[ax-rx*r,ay,az-rz*r],[ax,ay+h,az],[ax+rx*r,ay,az+rz*r],[ax,ay-h*.6,az]],'flat',[1,.92*fl,.48,.78*fl]);
      li++;
    }
  }
  return {draw,route,valid,surface,zone,ring,river,bridgeZ,decorations,treeShade};
})();
