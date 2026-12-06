'use strict';

// Both renderers, walking anchors and picking use this same triangulated surface.
const MeadowGround=(()=>{
  const span=80,half=span/2,step=1,size=span/step+1;
  const heights=new Float32Array(size*size),gains=new Float32Array(size*size);
  const river=x=>-4.2+2.3*Math.sin((x+3)*.12),bridgeZ=river(3);
  function smooth(a,b,x){const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);}
  function shape(x,z){
    const hill=(cx,cz,rx,rz,h)=>h*Math.exp(-(((x-cx)/rx)**2+((z-cz)/rz)**2));
    const rolls=hill(-8,6.6,4.8,3.8,1.20)+hill(5,8.7,4.8,3.5,.98)
      +hill(-6,-12,5.1,3.4,.81)+hill(12,-6.9,5.7,3.9,.73);
    const distance=Math.abs(z-river(x));
    const bed=-.43*(1-smooth(1.4,3.7,distance));
    // The original bridge lands on level abutments on both sides of the channel.
    const ends=Math.abs(Math.abs(z-bridgeZ)-2.45);
    const abutment=1-(1-smooth(1.35,3.0,Math.abs(x-3)))*(1-smooth(.85,1.8,ends));
    // Two RO-style terraced meadow ledges with gentle access ramps.
    const orchardPlateau=smooth(-3.2,-5.0,x)*smooth(-7.8,-9.6,z);
    const millPlateau=smooth(4.8,6.8,x)*smooth(-10.5,-12.5,z);
    const ledges=(orchardPlateau*1.15+millPlateau*1.25)*smooth(2.0,4.2,distance);
    const edge=1-smooth(30,38,Math.max(Math.abs(x),Math.abs(z)));
    return ((rolls*smooth(1.6,4.6,distance)+bed)*abutment+ledges)*edge;
  }
  for(let j=0;j<size;j++)for(let i=0;i<size;i++)heights[j*size+i]=shape(i*step-half,j*step-half);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const n=j*size+i;
    const dx=(heights[j*size+Math.min(size-1,i+1)]-heights[j*size+Math.max(0,i-1)])/(2*step);
    const dz=(heights[Math.min(size-1,j+1)*size+i]-heights[Math.max(0,j-1)*size+i])/(2*step);
    gains[n]=Math.max(.64,Math.min(1.18,.96+1.55*(Landscape.diffuse(-dx,1,-dz)-Landscape.sun[1])));
  }
  function sample(field,x,z){
    const xx=Math.max(0,Math.min(size-1,(x+half)/step)),zz=Math.max(0,Math.min(size-1,(z+half)/step));
    const i=Math.min(size-2,Math.floor(xx)),j=Math.min(size-2,Math.floor(zz)),u=xx-i,v=zz-j,n=j*size+i;
    const a=field[n],b=field[n+1],c=field[n+size+1],d=field[n+size];
    return u>=v?a+(b-a)*u+(c-b)*v:a+(c-d)*u+(d-a)*v;
  }
  function height(x,z){return Landscape.features.hills?sample(heights,x,z):0;}
  function gain(x,z){return !Landscape.features.sun?1:Landscape.features.hills?sample(gains,x,z):.98;}
  function bridge(x,z){
    const d=Math.abs(z-bridgeZ);
    if(Math.abs(x-3)>1.16||d>2.45)return null;
    // Interpolate the top centers of the existing twenty bridge planks.
    return .48*(1-(d/2.45)**1.7);
  }
  function surface(x,z){return bridge(x,z)??height(x,z);}
  function pick(px,py){
    const ray=y=>Render.ground(px,py,y);
    const high=1.7,low=-.60;
    const start=ray(high),end=ray(low);if(!start||!end)return null;
    // The bridge has a separate deck. Test its actual footprint at the hit,
    // including rays entering from the banks or across a rail.
    function solve(fn,min,max){
      for(let n=0;n<25;n++){
        const y=(min+max)/2,p=ray(y);
        if(y>fn(p.x,p.z))max=y;else min=y;
      }
      const y=(min+max)/2;return {p:ray(y),y};
    }
    const land=solve(height,low,high);
    const deck=solve((_x,z)=>.48*(1-Math.min(1,Math.abs(z-bridgeZ)/2.45)**1.7),0,.48);
    return bridge(deck.p.x,deck.p.z)!==null&&deck.y>=land.y-.0001?deck.p:land.p;
  }
  return {step,size,half,heights,gains,river,bridgeZ,height,gain,bridge,surface,pick};
})();
