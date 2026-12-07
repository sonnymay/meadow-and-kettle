'use strict';

// A single world-space sun. Rotating the camera never rotates a cast shadow on the map.
const Landscape=(()=>{
  const features={sun:true,trees:true,hills:true,props:true};
  const sx=-.59,sy=.82,sz=-.48,length=Math.hypot(sx,sy,sz);
  const sun=[sx/length,sy/length,sz/length];
  const castLength=Math.hypot(sx,sz),cast=[-sx/castLength,-sz/castLength];
  function diffuse(nx,ny,nz){
    const magnitude=Math.hypot(nx,ny,nz)||1;
    return (nx*sun[0]+ny*sun[1]+nz*sun[2])/magnitude;
  }
  function shade(face,center){
    const [a,b,c]=face.v;
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2];
    const vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
    let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    if(center?(a[0]-center[0])*nx+(a[1]-center[1])*ny+(a[2]-center[2])*nz<0:ny<0){
      nx=-nx;ny=-ny;nz=-nz;
    }
    const d=Math.max(0,Math.min(1,(diffuse(nx,ny,nz)+.35)/1.35));
    const sr=.74+.32*d,sg=.78+.26*d,sb=.90+.06*d;
    const mul=[sr,sg,sb];
    return {...face,color:face.color.map((n,i)=>i<3?Math.min(1,n*mul[i]):n)};
  }
  // Bitmap relief is cached per sun direction for the painted rock and foliage.
  // Its rounded surface has an upward crown and a lip that turns away underneath.
  function lightTile(tile,side,toward,strength=1){
    const out=document.createElement('canvas');out.width=tile.width;out.height=tile.height;
    const c=out.getContext('2d');c.drawImage(tile,0,0);
    const im=c.getImageData(0,0,out.width,out.height),a=im.data;
    for(let y=0;y<out.height;y++)for(let x=0;x<out.width;x++){
      const i=(y*out.width+x)*4;if(!a[i+3])continue;
      const nx=(2*(x+.5)/out.width-1)*.87,ny=(1-2*(y+.5)/out.height)*.85;
      const nz=Math.sqrt(Math.max(.04,1-nx*nx-ny*ny));
      const k=1+strength*(-.09+.27*(nx*side+ny*sun[1]+nz*toward));
      a[i]*=k;a[i+1]*=k;a[i+2]*=k;
    }
    c.putImageData(im,0,0);return out;
  }
  function hash2(x,y){const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s);}
  function noise2(x,y){
    const ix=Math.floor(x),iy=Math.floor(y);let fx=x-ix,fy=y-iy;
    fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
    const a=hash2(ix,iy),b=hash2(ix+1,iy),c=hash2(ix,iy+1),d=hash2(ix+1,iy+1);
    return (a+(b-a)*fx)+((c+(d-c)*fx)-(a+(b-a)*fx))*fy;
  }
  // World-space dappled light/shade driven by actual tree canopy positions (+ subtle sky drift).
  function dapple(x,z){
    if(!features.sun)return 1;
    let shade=0;try{if(Meadow&&Meadow.treeShade)shade=Meadow.treeShade(x,z);}catch{}
    const sky=.86+.14*noise2(x*.09+3.1,z*.09-1.7);
    return Math.max(0,Math.min(1,sky*(1-shade*.88)));
  }
  function lightTint(sunAmt){
    // Warm sunlight vs cool blue-tinted shade (classic RO field contrast).
    return [.76+.30*sunAmt,.81+.22*sunAmt,.92+.02*sunAmt];
  }
  function actorLight(x,z,canopyShade=0){
    if(!features.sun)return [1,1,1];
    const slope=typeof MeadowGround!=='undefined'?MeadowGround.gain(x,z):1;
    const sunAmt=Math.max(0,Math.min(1,dapple(x,z)*(1-canopyShade*.55)));
    const [r,g,b]=lightTint(sunAmt);
    const s=.72+.28*Math.max(.65,Math.min(1.15,slope));
    return [Math.min(1.08,r*s),Math.min(1.06,g*s),Math.min(1.04,b*s)];
  }
  return {features,sun,cast,diffuse,shade,lightTile,dapple,lightTint,actorLight};
})();
