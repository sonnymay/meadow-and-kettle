'use strict';

const Trees=(()=>{
  // Centers are fixed in world space. The four crowns separate in depth as the
  // traveler moves around the tree. Their combined silhouette fits the original tree.
  const willow=[
    [-.17,.46,-.10,.58,.46], [.16,.48,-.09,.55,.46],
    [.00,.56,.00,.64,.44], [.075,.32,.10,.50,.53]
  ];
  const blossom=[
    [-.18,.50,-.10,.51,.36], [.17,.54,-.07,.55,.36],
    [-.06,.65,.01,.58,.35], [.05,.47,.14,.63,.35]
  ];
  function assemble(p){
    const h=p.h,turn=(p.phase-.5)*.47,co=Math.cos(turn),si=Math.sin(turn);
    const sign=p.flip?-1:1;
    function point(u,y,v){
      u*=sign;
      return [p.x+h*(co*u-si*v),h*y,p.z+h*(si*u+co*v)];
    }
    const faces=[];
    function branch(start,end,r0,r1,sides){
      const axis=end.map((n,i)=>n-start[i]),length=Math.hypot(...axis);
      const [dx,dy,dz]=axis.map(n=>n/length),across=Math.hypot(dx,dy)||1;
      const a=[dy/across,-dx/across,0],b=[dz*dx/across,dz*dy/across,-across];
      function rim(center,r,k){
        const t=k/sides*Math.PI*2;
        return center.map((v,i)=>v+(Math.cos(t)*a[i]+Math.sin(t)*b[i])*r);
      }
      for(let k=0;k<sides;k++){
        const v=[rim(start,r0,k),rim(start,r0,k+1),rim(end,r1,k+1),rim(end,r1,k)];
        const bark=p.name==='willow'?[.98,.93,.81,1]:[1,.89,.79,1];
        const face={v,mat:'bark',color:bark,uv:[[0,1],[1,1],[1,0],[0,0]]};
        face.lit=Landscape.shade(face,start).color;
        faces.push(face);
      }
    }
    const base=point(0,-.015,0),waist=point(-.028,.13,.006);
    const bend=point(.038,.30,-.014),fork=point(-.052,.52,.005);
    branch(base,waist,.081*h,.049*h,7);
    // Taper the flared base into the grass, with three low spreading roots.
    for(const angle of [.45,2.63,4.72]){
      const dx=Math.cos(angle),dz=Math.sin(angle);
      branch(point(dx*.028,.068,dz*.028),point(dx*.126,-.004,dz*.126),.040*h,.006*h,5);
    }
    branch(waist,bend,.049*h,.049*h,7);
    branch(bend,fork,.049*h,.031*h,7);
    branch(fork,point(-.18,.68,-.065),.032*h,.012*h,5);
    branch(bend,point(.21,.66,.025),.035*h,.012*h,5);
    branch(fork,point(.065,.79,.075),.026*h,.009*h,5);
    const layout=p.name==='willow'?willow:blossom;
    const crowns=layout.map(([u,y,v,w,height],i)=>({center:point(u,y,v),w:h*w,h:h*height,layer:i}));
    return {faces,crowns};
  }
  function trunk(p,y){
    const R=Render;
    const tree=p.mesh??=assemble(p);
    const depth=R.project(p.x,y,p.z).d;
    if(!R.gpu){R.cachedMesh(tree,p.x,y,p.z);return;}
    for(const f of tree.faces){
      const verts=y===0?f.v:f.v.map(([x,up,z])=>[x,up+y,z]);
      R.face(verts,'bark',Landscape.features.sun?f.lit:f.color,f.uv,0,depth);
    }
  }
  // Light breeze: each crown layer drifts along the view plane on its own slow
  // sine, higher layers a little further, with a gentle gust wave across the map.
  // Trunks never move. t=0 (reduced motion) leaves every crown at rest.
  function crowns(p,y,opacity=1,t=0){
    const tree=p.mesh??=assemble(p),R=Render,right=R.right;
    const gust=.72+.28*Math.sin(t*.28+p.x*.12+p.z*.08);
    for(const c of tree.crowns){
      const [x,up,z]=c.center;
      const reach=p.h*(.020+.032*up/p.h)*gust;
      const ph=t*.95+p.x*.16+p.z*.11+p.phase+c.layer*1.25;
      const s=t?Math.sin(ph)*reach:0;
      const bob=t?Math.cos(ph*1.3)*p.h*.007:0;
      R.crown(p.name,c.layer,x+right[0]*s,y+up+bob,z+right[2]*s,c.w,c.h,R.project(x,y,z).d,opacity,s*1.15);
    }
  }
  return {trunk,crowns};
})();
