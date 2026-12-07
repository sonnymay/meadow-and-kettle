'use strict';

// Stage 3 scene density: decorative props from art/props.webp (see props-data.js).
// Props are scattered once, at load, from the Stage 2 ground region map with fixed
// random numbers, so the layout is the same on every load. They are decoration only:
// no colliders, no click targets, and walking/picking never look at them.
const Props=(()=>{
  const items=window.PROPS.items,kinds={};
  items.forEach((it,i)=>(kinds[it.kind]??=[]).push(i));
  const name=Object.fromEntries(items.map((it,i)=>[it.name,i]));

  // Each candidate draws its random numbers from its own index (an integer hash),
  // not from a running stream. A borderline region test that differs between
  // browsers then changes only that one candidate, never the rest of the layout.
  const SEED=20261129;
  function rand(id,k){
    let h=Math.imul(id^SEED,0x9e3779b1)^Math.imul(k+1,0x85ebca77);
    h^=h>>>15;h=Math.imul(h,0x2c1b3c6d);h^=h>>>12;h=Math.imul(h,0x297a2d39);h^=h>>>15;
    return (h>>>0)/4294967296;
  }

  // Main meadow (the walkable area plus a margin) gets the density target; the
  // outer ring that the camera can still see is filled more loosely.
  const main={x0:-17.5,x1:17.5,z0:-23,z1:14};
  const outer={x0:-30,x1:30,z0:-34,z1:26};
  const inside=(b,x,z)=>x>=b.x0&&x<=b.x1&&z>=b.z0&&z<=b.z1;

  // Per-kind instance rules. sway: breeze lean (fraction of height); shadow: solid
  // props get the full tree/monster style (with the dark base oval), airy ones a soft oval.
  const style={
    bush:{scale:[.85,1.12],sway:.008,solid:true,lift:.8},
    grass:{scale:[.80,1.20],sway:.035,solid:false,lift:.75},
    flowers:{scale:[.80,1.10],sway:.012,solid:false,lift:.28},
    mushrooms:{scale:[.80,1.25],sway:0,solid:true,lift:.8},
    wood:{scale:[.90,1.10],sway:0,solid:true,lift:.65},
    rock:{scale:[.75,1.15],sway:0,solid:true,lift:.8},
    reeds:{scale:[.85,1.15],sway:.04,solid:false,lift:.85},
    landmark:{scale:[1,1],sway:0,solid:true,lift:1.0},
    village:{scale:[1,1],sway:0,solid:true,lift:.85},
  };

  function scatter(map,scene){
    const {size,data}=map,span=80,texel=span/size;
    const cell=(x,z)=>{
      const i=Math.max(0,Math.min(size-1,Math.floor((x+40)/span*size)));
      const j=Math.max(0,Math.min(size-1,Math.floor((z+40)/span*size)));
      return j*size+i;
    };
    // Region channels: 0 dirt path, 1 riverbank mud, 2 flowered grass, 3 water.
    const region=(x,z,ch)=>data[4*cell(x,z)+ch]/255;

    // Chamfer distance (world units) from every texel to the nearest texel of a region.
    function distance(ch,threshold){
      const n=size*size,d=new Float32Array(n),D=1,E=Math.SQRT2;
      for(let i=0;i<n;i++)d[i]=data[4*i+ch]>=threshold*255?0:1e9;
      for(let j=0;j<size;j++)for(let i=0;i<size;i++){
        const k=j*size+i;let v=d[k];
        if(i>0)v=Math.min(v,d[k-1]+D);
        if(j>0){v=Math.min(v,d[k-size]+D);if(i>0)v=Math.min(v,d[k-size-1]+E);if(i<size-1)v=Math.min(v,d[k-size+1]+E);}
        d[k]=v;
      }
      for(let j=size-1;j>=0;j--)for(let i=size-1;i>=0;i--){
        const k=j*size+i;let v=d[k];
        if(i<size-1)v=Math.min(v,d[k+1]+D);
        if(j<size-1){v=Math.min(v,d[k+size]+D);if(i<size-1)v=Math.min(v,d[k+size+1]+E);if(i>0)v=Math.min(v,d[k+size-1]+E);}
        d[k]=v;
      }
      for(let i=0;i<n;i++)d[i]*=texel;
      return d;
    }
    const toPath=distance(0,.35),toWater=distance(3,.30);

    const bridge=(x,z,m)=>Math.abs(x-scene.bridgeX)<1.25+m&&Math.abs(z-scene.bridgeZ)<2.6+m;
    const blocked=(x,z,m)=>
      scene.houses.some(h=>Math.abs(x-h.x)<h.w/2+.55+m&&Math.abs(z-h.z)<h.d/2+.55+m)||
      scene.colliders.some(o=>Math.abs(x-o.x)<o.w+m*.5&&Math.abs(z-o.z)<o.d+m*.5);
    // Nothing on the path surface, the bridge or in the river: the anchor and four
    // points around the footprint must all be off the path and out of the water.
    const around=[[0,0],[1,0],[-1,0],[0,1],[0,-1]];
    function ground(x,z,r,onMud=false){
      if(!inside(outer,x,z)||bridge(x,z,r+.25)||blocked(x,z,r))return false;
      if(Math.hypot(x-scene.start.x,z-scene.start.z)<1.0+r)return false;
      for(const [ox,oz] of around){
        const k=cell(x+ox*r,z+oz*r);
        // The painted grey river rim reads up to ~25 on the dirt channel; the path ~255.
        if(data[4*k]>(onMud?40:15)||data[4*k+3]>8)return false;
        if(!onMud&&data[4*k+1]>110)return false;  // reeds alone own the mud banks
      }
      return toPath[cell(x,z)]>r*.85+.12&&toWater[cell(x,z)]>(onMud?.4:.6);
    }

    // Placed props in a coarse spatial hash, for spacing and for the coverage test.
    const placed=[],grid=new Map(),G=2;
    const key=(i,j)=>i*4096+j;
    function near(x,z,radius,fn){
      const i0=Math.floor((x-radius)/G),i1=Math.floor((x+radius)/G),j0=Math.floor((z-radius)/G),j1=Math.floor((z+radius)/G);
      for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++)for(const q of grid.get(key(i,j))||[])if(fn(q))return true;
      return false;
    }
    function remember(q){
      const k=key(Math.floor(q.x/G),Math.floor(q.z/G));
      if(!grid.has(k))grid.set(k,[]);
      grid.get(k).push(q);
    }
    // Trees, rocks and houses count as occupied for the coverage test.
    for(const t of scene.trees)remember({x:t.x,z:t.z,r:.25,landmark:true});
    for(const h of scene.houses)remember({x:h.x,z:h.z,r:Math.max(h.w,h.d)/2,landmark:true});

    const count={};
    function put(index,x,z,id,k,opts={}){
      const it=items[index],st=style[it.kind];
      const s=st.scale[0]+(st.scale[1]-st.scale[0])*rand(id,k);
      const w=it.world[0]*s,h=it.world[1]*s,r=w*.5;
      if(!ground(x,z,it.kind==='flowers'?r*.75:it.kind==='reeds'?r*.25:r*.6,!!opts.onMud))return null;
      if(it.kind==='flowers'&&(region(x,z,2)<.30||region(x-r*.5,z,2)<.2||region(x+r*.5,z,2)<.2))return null;
      if(it.kind==='reeds'&&region(x,z,1)<.35)return null;
      // Members of one cluster may overlap a little; anything else keeps its distance.
      const tight=opts.cluster??-1;
      if(near(x,z,3,q=>!q.landmark&&Math.hypot(q.x-x,q.z-z)<(q.r+r)*(q.cluster===tight&&tight>=0?.42:.62)))return null;
      const lift=st.lift*h;  // physical height that casts the shadow
      const q={index,x,z,w,h,r,cluster:tight,flip:rand(id,k+40)<.5,phase:rand(id,k+41)*6.283,sway:st.sway,
        shadow:st.solid?[w*.34,w*.17,.62,lift*.5,true]:[w*.40,w*.20,.42,lift*.5,false]};
      placed.push(q);remember(q);count[it.name]=(count[it.name]||0)+1;
      return q;
    }
    const pick=(list,u)=>list[Math.min(list.length-1,Math.floor(u*list.length))];
    let serial=0,clusterId=0;
    // Jittered grid scan: every cell gets an id whether or not it is used.
    function scan(step,bounds,fn){
      for(let z=bounds.z0;z<bounds.z1;z+=step)for(let x=bounds.x0;x<bounds.x1;x+=step){
        const id=++serial;fn(x+rand(id,0)*step,z+rand(id,1)*step,id);
      }
    }
    // Members are scattered around a cluster center at random angle and distance.
    function cluster(cx,cz,id,members,spread,opts={}){
      const c=clusterId++;let made=0;
      members.forEach((index,m)=>{
        const a=rand(id,10+m)*6.283,d=m===0?rand(id,30)*.3:spread[0]+(spread[1]-spread[0])*rand(id,20+m);
        if(put(index,cx+Math.cos(a)*d,cz+Math.sin(a)*d,id,50+m,{...opts,cluster:c}))made++;
      });
      return made;
    }

    // 1. Reeds only on the mud banks. Walk the river and, on each side, find the
    //    muddiest dry texel next to the water; clumps of 3-6 grow along the bank there,
    //    with gaps between clumps.
    const reeds=[name['reeds-cattail'],name['reeds-flower']];
    for(let x=outer.x0;x<outer.x1;x+=1.7)for(const side of [-1,1]){
      const id=++serial,cx=x+rand(id,0)*1.2;
      if(rand(id,2)<.3)continue;
      let best=-1,bz=0;
      for(let o=.4;o<4;o+=.1){
        const z=scene.river(cx)+side*o,m=region(cx,z,1);
        if(region(cx,z,3)<=.03&&m>best){best=m;bz=z;}
        if(best>.6&&m<best*.6)break;  // past the bank's peak
      }
      if(best<.5)continue;
      const dominant=rand(id,3)<.5?0:1,n=3+Math.floor(rand(id,4)*4),c=clusterId++;
      for(let m=0;m<n;m++){
        // Spread along the bank; across it only away from the water, never toward it.
        const dx=(rand(id,10+m)-.5)*2.4,ox=cx+dx,oz=bz+(scene.river(ox)-scene.river(cx))+side*rand(id,20+m)*.45;
        put(reeds[rand(id,30+m)<.75?dominant:1-dominant],ox,oz,id,50+m,{onMud:true,cluster:c});
      }
    }
    // 2. Rocks along (not on) the dirt path: 1-2 stones with a grass tuft or two.
    scan(1.5,outer,(x,z,id)=>{
      const d=toPath[cell(x,z)];
      if(d<.55||d>1.4||rand(id,2)<.35)return;
      if(near(x,z,3.2,q=>items[q.index]?.kind==='rock'&&Math.hypot(q.x-x,q.z-z)<3.2))return;
      const members=[pick(kinds.rock,rand(id,3))];
      if(rand(id,4)<.4)members.push(pick(kinds.rock,rand(id,5)));
      for(let m=0;m<1+Math.floor(rand(id,6)*2);m++)members.push(pick(kinds.grass,rand(id,7+m)));
      cluster(x,z,id,members,[.55,1.0]);
    });
    // 3. Tree bases: bushes beside most trunks, mushrooms in their shade, sometimes a
    //    stump or fallen log.
    scene.trees.forEach((t,n)=>{
      const id=100000+n;
      if(!inside(outer,t.x,t.z)||rand(id,0)<.25)return;
      const a=rand(id,1)*6.283,d=.95+rand(id,2)*.8,cx=t.x+Math.cos(a)*d,cz=t.z+Math.sin(a)*d;
      const members=[pick(kinds.bush,rand(id,3))];
      if(rand(id,4)<.45)members.push(pick(kinds.bush,rand(id,5)));
      if(rand(id,6)<.5)members.push(pick(kinds.grass,rand(id,7)));
      cluster(cx,cz,id,members,[.9,1.4]);
      if(rand(id,8)<.55){
        const b=a+2+rand(id,9)*2.2,m=.55+rand(id,10)*.45,kind=pick(kinds.mushrooms,rand(id,11));
        cluster(t.x+Math.cos(b)*m,t.z+Math.sin(b)*m,id+500000,rand(id,12)<.4?[kind,kind]:[kind],[.3,.5]);
      }
      if(rand(id,13)<.13){
        const b=a+3.1,m=1.6+rand(id,14)*.6;
        cluster(t.x+Math.cos(b)*m,t.z+Math.sin(b)*m,id+700000,[name[rand(id,15)<.5?'log':'stump'],pick(kinds.grass,rand(id,16))],[.7,1.0]);
      }
    });
    // 4. Map edges: the band around the walkable meadow's boundary, toward the treeline.
    const edgeBand=(x,z)=>{
      const e=Math.max(Math.abs(x)-16,-21.6-z,z-12.4);
      return e>-1.8&&e<6;
    };
    scan(3.0,outer,(x,z,id)=>{
      if(!edgeBand(x,z)||rand(id,2)<.4)return;
      const members=[pick(kinds.bush,rand(id,3))];
      if(rand(id,4)<.5)members.push(pick(kinds.bush,rand(id,5)));
      if(rand(id,6)<.35)members.push(pick(kinds.mushrooms,rand(id,7)));
      if(rand(id,8)<.12)members.push(name[rand(id,9)<.5?'log':'stump']);
      members.push(pick(kinds.grass,rand(id,10)));
      cluster(x,z,id,members,[.9,1.6]);
    });
    // 5. Flower patches only in the flowered regions: 1-3 patches, mostly one species.
    scan(2.3,outer,(x,z,id)=>{
      if(region(x,z,2)<.45||rand(id,2)<.15)return;
      const species=pick(kinds.flowers,rand(id,3)),n=1+Math.floor(rand(id,4)*3);
      const members=Array.from({length:n},(_,m)=>rand(id,5+m)<.75?species:pick(kinds.flowers,rand(id,8+m)));
      if(rand(id,11)<.35)members.push(pick(kinds.grass,rand(id,12)));
      cluster(x,z,id,members,[.8,1.3]);
    });
    // 6. Grass clumps anywhere on grass, in tufts of 3-6 that favour one variety.
    const tuft=(id,n)=>{
      const main=pick(kinds.grass,rand(id,3));
      return Array.from({length:n},(_,m)=>rand(id,4+m)<.6?main:pick(kinds.grass,rand(id,12+m)));
    };
    scan(3.6,outer,(x,z,id)=>{
      if(rand(id,2)<.35)return;
      cluster(x,z,id,tuft(id,3+Math.floor(rand(id,9)*4)),[.35,1.0]);
    });
    // 7. Fill gaps: walk a fine grid and start a grass tuft wherever no prop, tree or
    //    house lies within reach (2.0 in the main meadow, 3.4 in the outer ring).
    for(let z=outer.z0;z<=outer.z1;z+=.5)for(let x=outer.x0;x<=outer.x1;x+=.5){
      const id=++serial,reach=inside(main,x,z)?2.1:3.4;
      if(!ground(x,z,.3))continue;
      if(near(x,z,reach,q=>Math.hypot(q.x-x,q.z-z)<reach))continue;
      cluster(x,z,id,tuft(id,3+Math.floor(rand(id,9)*2)),[.35,.85]);
    }
    // Hand-placed village set dressing (signpost at road fork, barrels/flowerboxes against cottages, mossy fence stones).
    function placeFixed(propName,x,z,flip=false){
      const idx=name[propName];if(idx===undefined)return;
      const it=items[idx],st=style[it.kind],w=it.world[0],h=it.world[1],lift=st.lift*h;
      placed.push({index:idx,x,z,w,h,r:w*.5,cluster:-1,flip,phase:0,sway:0,shadow:[w*.34,w*.18,.68,lift*.5,true]});
    }
    placeFixed('signpost',1.65,-5.85,false);
    for(const h of scene.houses){
      if(h.type==='cottage'){
        placeFixed('flowerbox',h.x-h.w*.34,h.z+h.d*.5+.32,false);
        placeFixed('barrels',h.x+h.w*.42,h.z+h.d*.5+.42,h.x<0);
      }else{
        placeFixed('barrels',h.x-h.w*.48,h.z+h.d*.5+.45,false);
        placeFixed('barrels',h.x+h.w*.48,h.z+h.d*.5+.45,true);
      }
    }
    for(const [fx,fz] of [[5.5,-9.1],[11.5,-9.1],[-13.4,-9.6],[-7.6,-9.6],[4.7,2.8],[10.4,2.8],[-12.9,10.3],[-8.2,10.3]]){
      placeFixed('fence-stones',fx,fz,fx>0);
    }
    return {list:placed,count,toPath,toWater,ground};
  }
  return {items,scatter,rand};
})();
