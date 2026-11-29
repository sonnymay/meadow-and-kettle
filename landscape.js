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
    const k=.83+.25*diffuse(nx,ny,nz);
    return {...face,color:face.color.map((n,i)=>i<3?n*k:n)};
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
  return {features,sun,cast,diffuse,shade,lightTile};
})();
