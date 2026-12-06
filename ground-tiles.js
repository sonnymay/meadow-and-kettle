'use strict';

// Repeating painted ground tiles. land.webp stays the colour map: its painted
// regions decide where each tile goes, and the river water is still taken
// straight from the painting. Everything here runs once at load.
const GroundTiles=(()=>{
  const files={grassA:'grass-a.webp',grassB:'grass-b.webp',dirt:'dirt.webp',flowered:'flowered.webp',mud:'mud.webp',water:'water.webp'};
  const span=80;      // world units covered by land.webp
  const repeat=5;     // world units per tile repeat
  const variant=7;    // world units per grass-a / grass-b noise cell
  const mapSize=512;  // region map resolution (about 0.16 world units per texel)
  const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};

  // Identical to the shader's hash/noise, so both renderers place the variants alike.
  function hash(x,y){const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s);}
  function noise(x,y){
    const ix=Math.floor(x),iy=Math.floor(y);let fx=x-ix,fy=y-iy;
    fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
    const a=hash(ix,iy),b=hash(ix+1,iy),c=hash(ix,iy+1),d=hash(ix+1,iy+1);
    return (a+(b-a)*fx)+((c+(d-c)*fx)-(a+(b-a)*fx))*fy;
  }

  // Separable box blur with clamped edges.
  function blur(src,radius){
    const n=mapSize,tmp=new Float32Array(n*n),out=new Float32Array(n*n),k=2*radius+1;
    for(const [from,to,stride,step] of [[src,tmp,n,1],[tmp,out,1,n]]){
      for(let line=0;line<n;line++){
        const base=line*stride;let sum=0;
        for(let o=-radius;o<=radius;o++)sum+=from[base+Math.max(0,Math.min(n-1,o))*step];
        for(let p=0;p<n;p++){
          to[base+p*step]=sum/k;
          sum+=from[base+Math.min(n-1,p+radius+1)*step]-from[base+Math.max(0,p-radius)*step];
        }
      }
    }
    return out;
  }

  // Region map from the painted colours: R dirt path, G riverbank mud, B flowered grass, A water.
  function regions(land){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=mapSize;
    const c=canvas.getContext('2d',{willReadFrequently:true});
    c.imageSmoothingQuality='high';c.drawImage(land,0,0,mapSize,mapSize);
    const px=c.getImageData(0,0,mapSize,mapSize).data,n=mapSize*mapSize;
    const water=new Float32Array(n),dirt=new Float32Array(n),grey=new Float32Array(n),lum=new Float32Array(n);
    for(let i=0;i<n;i++){
      const r=px[4*i],g=px[4*i+1],b=px[4*i+2];
      water[i]=smooth(10,60,b-r);                                // blue river
      dirt[i]=smooth(-8,12,r-g)*(1-water[i]);                    // tan path: red above green
      grey[i]=smooth(-60,-20,b-r)*(1-water[i])*(1-dirt[i]);      // grey pebble rim of the river
      lum[i]=.3*r+.6*g+.1*b;
    }
    // Banks: the painted rim plus a narrow strip just outside the painted water.
    const near=blur(water,7),mud=new Float32Array(n),busy=new Float32Array(n);
    for(let i=0;i<n;i++){
      mud[i]=Math.max(0,Math.min(1,Math.max(grey[i],near[i]*2.5))-water[i]);
      busy[i]=Math.max(dirt[i],mud[i],water[i]);
    }
    // No flower regions are painted, so the lighter mottled grass patches become flowers.
    const light=blur(lum,12),sorted=light.slice().sort(),lo=sorted[n*.70|0],hi=sorted[n*.88|0];
    const clear=blur(busy,8),soft=blur(dirt,4),bank=blur(mud,1),river=blur(water,1);
    const data=new Uint8Array(n*4),variants=new Float32Array(n),cells=span/variant;
    for(let i=0;i<n;i++){
      data[4*i]=soft[i]*255+.5;
      data[4*i+1]=bank[i]*255+.5;
      data[4*i+2]=smooth(lo,hi,light[i])*(1-Math.min(1,clear[i]*3))*255+.5;
      data[4*i+3]=river[i]*255+.5;
      const u=((i%mapSize)+.5)/mapSize,v=(Math.floor(i/mapSize)+.5)/mapSize;
      variants[i]=smooth(.3,.7,noise(u*cells,v*cells));
    }
    return {size:mapSize,data,variants};
  }

  async function load(source){
    try{
      const pairs=await Promise.all(Object.entries(files).map(async ([key,file])=>{
        const src=source(file);if(!src)throw Error('No data for '+file);
        const im=new Image();im.src=src;await im.decode();return [key,im];
      }));
      return Object.fromEntries(pairs);
    }catch(error){
      console.warn('Ground tiles unavailable; drawing the painted ground instead.',error);
      return null;
    }
  }

  // Canvas2D fallback: bake the tiled ground once at the painting's own resolution,
  // so the per-frame software rasterizer reads exactly the same size of map as before.
  function bake(land,landBytes,tiles,map){
    const w=land.width,h=land.height,tp=Math.max(1,Math.round(repeat*w/span));
    const pixels={};
    for(const key of Object.keys(files)){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=tp;
      const c=canvas.getContext('2d',{willReadFrequently:true});
      c.imageSmoothingQuality='high';c.drawImage(tiles[key],0,0,tp,tp);
      pixels[key]=c.getImageData(0,0,tp,tp).data;
    }
    const {grassA,grassB,dirt,flowered,mud,water}=pixels,{size,data,variants}=map;
    const out=new Uint8ClampedArray(w*h*4),bx=Math.round(.37*tp),by=Math.round(.61*tp);
    const weights=new Float32Array(5);
    for(let j=0;j<h;j++){
      const rv=Math.max(0,Math.min(size-1.001,(j+.5)/h*size-.5)),r0=rv|0,fy=rv-r0,tj=j%tp,tb=(j+by)%tp;
      for(let i=0;i<w;i++){
        const ru=Math.max(0,Math.min(size-1.001,(i+.5)/w*size-.5)),c0=ru|0,fx=ru-c0;
        const a=r0*size+c0,b=a+1,c=a+size,d=c+1;
        const ka=(1-fx)*(1-fy),kb=fx*(1-fy),kc=(1-fx)*fy,kd=fx*fy;
        for(let ch=0;ch<4;ch++)weights[ch]=(data[4*a+ch]*ka+data[4*b+ch]*kb+data[4*c+ch]*kc+data[4*d+ch]*kd)/255;
        weights[4]=variants[a]*ka+variants[b]*kb+variants[c]*kc+variants[d]*kd;
        const t=4*(tj*tp+i%tp),tB=4*(tb*tp+(i+bx)%tp),n=4*(j*w+i);
        for(let ch=0;ch<3;ch++){
          let g=grassA[t+ch]+(grassB[tB+ch]-grassA[t+ch])*weights[4];
          g+=(flowered[t+ch]-g)*weights[2];
          g+=(dirt[t+ch]-g)*weights[0];
          g+=(mud[t+ch]-g)*weights[1];
          out[n+ch]=g+(water[t+ch]-g)*weights[3];
        }
        out[n+3]=255;
      }
    }
    return out;
  }

  // Tile repeats and variant cells per unit of ground texture coordinate, for the shader.
  return {files,repeat,variant,scale:span/repeat,cells:span/variant,regions,load,bake};
})();
