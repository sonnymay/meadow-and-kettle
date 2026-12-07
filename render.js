'use strict';
// The map uses world-space coordinates. Both renderers share the camera, mesh and actor data.
const Render = (() => {
  const game=document.getElementById('world');
  const images={}, textures={}, groups={}, white=[1,1,1,1], uv=[[0,0],[1,0],[1,1],[0,1]];
  let gl,ctx,program,buffer,uniforms,software=[],width=1,height=1,dpr=1,eye,right,up,forward,focal,lensDistance;
  let staticMeshes=null,groundImage=null,groundTiles=null;
  const sceneryMeshes=new WeakMap();
  const crownTiles=new Map(),barkTiles=new Map(),propMeshes=new Map(),crownUvs=new Map();
  let uploadScratch=new Float32Array(0);
  let fixedBatch=null,activeProps;
  let sunSector=0;
  const playerRects={};
  const softwareTiles=new Map();
  const camera={x:-3,z:5,yaw:0,zoom:1};
  const minCameraDistance=42,groundLimit=39.9;
  const travelerScale=PlayerAnimation.paintedScale; // Visible painted body occupies about 15% at the default zoom.
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  function cameraUpdate(){
    width=game.clientWidth;height=game.clientHeight;
    dpr=Math.min(devicePixelRatio||1,gl?1.65:1);
    if(game.width!==Math.round(width*dpr)||game.height!==Math.round(height*dpr)){game.width=Math.round(width*dpr);game.height=Math.round(height*dpr);}
    const pitch=38*Math.PI/180,co=Math.cos(camera.yaw),si=Math.sin(camera.yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    sunSector=((Math.round(camera.yaw/(Math.PI/4))%8)+8)%8;
    right=[co,0,-si];up=[-si*sp,cp,-co*sp];forward=[-si*cp,-sp,-co*cp];
    // The composition opens smoothly from portrait to the 16:9 meadow view.
    const aspect=width/height,landscape=Math.max(0,Math.min(1,(aspect-.8)/(16/9-.8)));
    const narrow=Math.max(0,Math.min(1,(.43-aspect)/.15));
    const portraitFloor=height*(.042+.036*narrow);
    const portraitScale=Math.max(portraitFloor,Math.min(width/16,height*.076));
    const targetScale=portraitScale*(1-landscape)+height*.064*landscape;
    const scale=Math.max(targetScale*camera.zoom,width/35,portraitFloor*(1-landscape));
    const minLens=Math.max((3.8+1.0*(1-landscape))*height,2.2*width)+9*height*Math.max(0,1-camera.zoom);
    lensDistance=Math.max(minCameraDistance,minLens/scale);
    focal=scale*lensDistance;
    const side=0;
    const rise=(.08+.10*landscape)*height/scale;
    const focus=[camera.x+right[0]*side+up[0]*rise,up[1]*rise,camera.z+right[2]*side+up[2]*rise];
    eye=focus.map((v,i)=>v-forward[i]*lensDistance);
    const corners=[ground(0,0),ground(width,0),ground(0,height),ground(width,height)];
    for(const [axis,index] of [['x',0],['z',2]]){
      const lo=Math.min(...corners.map(p=>p[axis])),hi=Math.max(...corners.map(p=>p[axis]));
      const shift=Math.max(-groundLimit-lo,Math.min(0,groundLimit-hi));
      eye[index]+=shift;
    }
  }
  function project(x,y,z){
    const q=[x-eye[0],y-eye[1],z-eye[2]],dep=dot(q,forward);
    return {x:width*.5+focal*dot(q,right)/dep,y:height*.5-focal*dot(q,up)/dep,d:dep,k:focal/dep};
  }
  function ground(px,py,y=0){
    const a=(px-width*.5)/focal,b=(height*.5-py)/focal;
    const ray=forward.map((v,i)=>v+a*right[i]+b*up[i]);
    if(ray[1]>-.065)return null;
    const t=(y-eye[1])/ray[1];return {x:eye[0]+t*ray[0],z:eye[2]+t*ray[2]};
  }
  const vertex='attribute vec3 p;attribute vec2 t;attribute vec4 color;uniform vec3 eye,r,u,f;uniform vec2 lens;uniform float fogOffset;varying vec2 tex;varying vec4 tint;varying float depth;void main(){vec3 v=p-eye;float d=dot(v,f);gl_Position=vec4(dot(v,r)*lens.x,dot(v,u)*lens.y,d*1.001-.1501,d);tex=t;tint=color;depth=d-fogOffset;}';
  // Ground (land==1) with tiles loaded: land.webp is a colour map. A low-frequency region map picks
  // grass, flowered grass, dirt path or riverbank mud; the tiles repeat at high frequency for detail.
  // Painted river water is kept as is. Vertex tint (hill and sun shading), sparkle and fog are unchanged.
  const fragment='#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'+
    'uniform sampler2D img,regions,grassA,grassB,dirt,flowered,mud,water;uniform float land,clock,tiles;uniform vec3 crownLight;varying vec2 tex;varying vec4 tint;varying float depth;'+
    'float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}'+
    'float noise(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}'+
    'void main(){vec4 c=texture2D(img,tex);'+
    'if(land==1.&&tiles==1.){vec4 r=texture2D(regions,tex);vec2 t=tex*'+GroundTiles.scale.toFixed(4)+';'+
    'vec3 g=mix(texture2D(grassA,t).rgb,texture2D(grassB,t+vec2(.37,.61)).rgb,smoothstep(.3,.7,noise(tex*'+GroundTiles.cells.toFixed(4)+')));'+
    'g=mix(g,texture2D(flowered,t).rgb,r.b);g=mix(g,texture2D(dirt,t).rgb,r.r);g=mix(g,texture2D(mud,t).rgb,r.g);'+
    'float wx=tex.x*80.-40.,wz=tex.y*80.-40.;float edge=abs(wz-(-4.2+2.3*sin((wx+3.)*.12)));'+
    'vec2 wt1=tex*15.+vec2(clock*.045,sin(clock*.4+wx*.25)*.012);vec2 wt2=tex*22.+vec2(clock*.078,-clock*.026);'+
    'vec3 wcol=mix(texture2D(water,wt1).rgb,texture2D(water,wt2).rgb,.45);'+
    'float deep=1.-smoothstep(.0,1.45,edge);wcol*=mix(vec3(1.06,1.08,1.04),vec3(.62,.76,.88),deep);'+
    'float w1=noise(vec2(wx*2.1+clock*.68,wz*2.1-clock*.40));float w2=noise(vec2(wx*4.6-clock*.42,wz*4.6+clock*.58));'+
    'float bankBand=smoothstep(.92,1.38,edge)*(1.-smoothstep(1.54,2.10,edge))*smoothstep(.02,.28,r.a);'+
    'float foam=bankBand*smoothstep(.26,.64,w1*.65+w2*.35)+smoothstep(.04,.24,r.a)*(1.-smoothstep(.32,.76,r.a))*smoothstep(.28,.64,w1);'+
    'wcol=mix(wcol,vec3(.96,.98,.97),clamp(foam*.92,0.,.92));c.rgb=mix(g,wcol,r.a);}'+
    'c*=tint;if(c.a<.11 && land>=0.)discard;if(land==2.){vec2 n=(fract(tex*vec2(4.,2.))-.5)*vec2(1.74,-1.70);float nz=sqrt(max(.04,1.-dot(n,n)));c.rgb*=.88+.30*dot(vec3(n,nz),crownLight);}if(land==1.){float x=tex.x*80.-40.;float z=tex.y*80.-40.;float sky=noise(vec2(x*.09+3.1,z*.09-1.7));c.rgb*=mix(vec3(.94,.96,1.),vec3(1.05,1.03,.98),sky);}if(land>=0.)c.rgb=mix(c.rgb,vec3(.68,.79,.80),smoothstep(42.,92.,depth)*.26);gl_FragColor=c;}';
  function shader(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
  let attributes;
  function bindGeometry(handle){
    gl.bindBuffer(gl.ARRAY_BUFFER,handle);
    gl.vertexAttribPointer(attributes[0],3,gl.FLOAT,false,36,0);
    gl.vertexAttribPointer(attributes[1],2,gl.FLOAT,false,36,12);
    gl.vertexAttribPointer(attributes[2],4,gl.FLOAT,false,36,20);
  }
  function softwareTile(image,rect,scale=1){
    // Crop once. Repeatedly scaling a whole 2048px atlas for tiny flowers or
    // individual boots is particularly expensive on software-only browsers.
    const tile=document.createElement('canvas');
    tile.width=Math.max(1,Math.round(rect[2]*scale));
    tile.height=Math.max(1,Math.round(rect[3]*scale));
    const c=tile.getContext('2d',{willReadFrequently:true});
    c.imageSmoothingQuality='high';
    c.drawImage(image,...rect,0,0,tile.width,tile.height);
    return tile;
  }
  function initializeGL(){
    gl=game.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false,preserveDrawingBuffer:false});
    if(!gl){ctx=game.getContext('2d',{desynchronized:true});return;}
    program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    attributes=['p','t','color'].map(n=>gl.getAttribLocation(program,n));
    for(const slot of attributes)gl.enableVertexAttribArray(slot);
    bindGeometry(buffer);
    uniforms=Object.fromEntries(['eye','r','u','f','lens','land','clock','fogOffset','crownLight','tiles'].map(n=>[n,gl.getUniformLocation(program,n)]));
    // Ground tile samplers live on texture units 1-6; everything else keeps using unit 0.
    ['regions','grassA','grassB','dirt','flowered','mud','water'].forEach((n,i)=>gl.uniform1i(gl.getUniformLocation(program,n),i+1));
    gl.uniform1f(uniforms.tiles,0);
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  }
  function makeContactShadow(){
    const tile=document.createElement('canvas');
    tile.width=tile.height=96;
    const brush=tile.getContext('2d'),radius=tile.width/2;
    const fade=brush.createRadialGradient(radius,radius,0,radius,radius,radius);
    for(const [at,alpha] of [[0,.74],[.28,.62],[.54,.28],[.80,.08],[1,0]]){
      fade.addColorStop(at,'rgba(18,24,38,'+alpha+')');
    }
    brush.fillStyle=fade;brush.fillRect(0,0,tile.width,tile.height);
    return tile;
  }
  async function init(){
    initializeGL();const sources={actors:'actors.webp',monsters:'monsters.webp',land:'land.webp',structure:'structure.webp',cliff:'cliff.webp',wood:'wood.webp',bark:'bark.webp',canopyShadow:'shadow-canopy.webp',canopy:'canopies.webp',props:window.PROPS.sheet};
    for(const [action,meta] of Object.entries(PlayerAnimation.actions))sources[action]=meta.file;
    await Promise.all(Object.entries(sources).map(async ([n,file])=>{
      const im=new Image();im.src='art/'+file;await im.decode();images[n]=im;
    }));
    // Optional: without the tiles (e.g. an offline build that did not embed them) the painting is used.
    const tiles=await GroundTiles.load(f=>typeof embeddedArt==='undefined'?'art/tiles/'+f:embeddedArt['tiles/'+f]);
    if(tiles)groundTiles={images:tiles,map:GroundTiles.regions(images.land)};
    for(const [action,meta] of Object.entries(PlayerAnimation.actions)){
      const image=images[action], w=image.width/meta.columns, h=image.height/PlayerAnimation.rows;
      if(!Number.isInteger(w)||!Number.isInteger(h)||w!==h)throw Error('Invalid '+action+' sprite grid');
      playerRects[action]=Array.from({length:PlayerAnimation.rows},(_,row)=>
        Array.from({length:meta.columns},(_,column)=>[column*w,row*h,w,h]));
    }
    if(!gl){
      for(const [name,rect] of Object.entries(ART.rects)){
        if(name==='stand'||name==='ready'||name==='strike'||name.startsWith('walk-'))continue;
        const scale=['daisy','lupine','bush'].includes(name)?.5:1;
        softwareTiles.set(rect,softwareTile(images.actors,rect,scale));
      }
      groundImage=document.createElement('canvas');groundCtx=groundImage.getContext('2d',{alpha:false});
      groundImage.setAttribute('aria-hidden','true');
      groundImage.style.cssText='position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;will-change:transform';
      game.before(groundImage);
    }
    images.contact=makeContactShadow();
    const surface=document.createElement('canvas');surface.width=surface.height=2;const c=surface.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,2,2);images.flat=surface;

    prepareRelief();
    if(gl)for(const [name,im] of Object.entries(images)){
      const t=gl.createTexture();textures[name]=t;gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,name==='cliff'||name==='bark'?gl.REPEAT:gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,name==='bark'?gl.REPEAT:gl.CLAMP_TO_EDGE);
      if((im.width&(im.width-1))===0&&(im.height&(im.height-1))===0){gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);}
    }
    if(gl&&groundTiles)uploadGroundTiles();
    cameraUpdate();
  }
  function uploadGroundTiles(){
    // Uploaded once and left bound on units 1-6; the draw loop only ever rebinds unit 0.
    const aniso=gl.getExtension('EXT_texture_filter_anisotropic')||gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    const {size,data}=groundTiles.map;
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,data);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    ['grassA','grassB','dirt','flowered','mud','water'].forEach((name,i)=>{
      const im=groundTiles.images[name];
      gl.activeTexture(gl.TEXTURE2+i);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      if(aniso)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    });
    gl.activeTexture(gl.TEXTURE0);gl.uniform1f(uniforms.tiles,1);
  }
  // Stage 2 region map (dirt, mud, flowers, water). The props scatter needs it even
  // when the tiles themselves are unavailable, so it can be built from land.webp alone.
  let regionMap=null;
  function regions(){return regionMap??=groundTiles?.map??GroundTiles.regions(images.land);}

  // Stage 3 props: camera-facing cards like the traveler, bottom-center anchored, all
  // from props.webp. WebGL: one 'props' batch, back-to-front within the batch so soft
  // edges blend over the props behind; a card covering the traveler goes to 'propsFade',
  // drawn after him without writing depth (the canopy/rock fade). Shadows are static.
  const propUvs=PROPS.items.map(it=>{
    const [x,y,w,h]=it.rect,[sw,sh]=PROPS.size;
    const u0=(x+.5)/sw,u1=(x+w-.5)/sw,v0=(y+.5)/sh,v1=(y+h-.5)/sh;
    return [[[u0,v0],[u1,v0],[u1,v1],[u0,v1]],[[u1,v0],[u0,v0],[u0,v1],[u1,v1]]];
  });
  const propPool=[],propOrder=[],propQuad=[[0,0,0],[0,0,0],[0,0,0],[0,0,0]];
  // The painted body spans 62% of the traveler's cell height (2.28 world units).
  const travelerBody=PlayerAnimation.fullHeight*travelerScale*.62,propTiles=new Map();
  const propTint=[1,1,1,1],byDepth=(a,b)=>b.d-a.d;
  function worldLight(x,z){
    const shade=typeof Meadow!=='undefined'&&Meadow.treeShade?Meadow.treeShade(x,z):0;
    return Landscape.actorLight(x,z,shade);
  }
  function props(list,hero,heroY,t,shadowFn){
    const foot=project(hero.x,heroY,hero.z),body=foot.k*travelerBody,half=body*.16;
    let n=0;propOrder.length=0;
    for(const q of list){
      if(Math.abs(q.x-hero.x)>30||Math.abs(q.z-hero.z)>32)continue;
      const y=MeadowGround.height(q.x,q.z)+.02,p=project(q.x,y,q.z);
      if(p.d<.7||p.d-lensDistance+12.2>66)continue;
      const sw=p.k*q.w*.5,sh=p.k*q.h;
      if(p.x+sw<0||p.x-sw>width||p.y<0||p.y-sh>height)continue;
      // Fade only a nearer card that reaches above the traveler's knees and overlaps him.
      const covers=p.d<foot.d&&Math.abs(p.x-foot.x)<sw+half&&p.y-sh<foot.y-body*.35&&p.y>foot.y-body;
      const e=propPool[n]??=(propPool[n]={});n++;
      e.q=q;e.y=y;e.d=p.d;e.fade=covers;propOrder.push(e);
    }
    propOrder.sort(byDepth);
    for(const e of propOrder){
      const q=e.q,x=q.x,y=e.y,z=q.z,hw=q.w*.5,h=q.h;
      const wave=t&&q.sway?Math.sin(t*1.65+x*.22+z*.14+q.phase*.5):0;
      const lean=wave*q.sway*h*1.35;
      const lx=right[0]*hw,lz=right[2]*hw,tx=up[0]*h+right[0]*lean,ty=up[1]*h,tz=up[2]*h+right[2]*lean;
      if(!gl){
        // Software devices: only solid props (bushes, rocks, wood, mushrooms) cast a
        // per-frame shadow; the faint ovals under grass, flowers and reeds are skipped.
        if(q.shadow[4])shadowFn(q);
        // Cropped and halved once per prop type, like the software flowers.
        let tile=propTiles.get(q.index);
        if(!tile){tile=softwareTile(images.props,PROPS.items[q.index].rect,.5);propTiles.set(q.index,tile);}
        const v=[[x-lx+tx,y+ty,z-lz+tz],[x+lx+tx,y+ty,z+lz+tz],[x+lx,y,z+lz],[x-lx,y,z-lz]];
        software.push({kind:'sprite',image:tile,v,d:e.d,flip:q.flip,opacity:e.fade?.40:1});
        continue;
      }
      const v=propQuad;
      v[0][0]=x-lx+tx;v[0][1]=y+ty;v[0][2]=z-lz+tz;
      v[1][0]=x+lx+tx;v[1][1]=y+ty;v[1][2]=z+lz+tz;
      v[2][0]=x+lx;v[2][1]=y;v[2][2]=z+lz;
      v[3][0]=x-lx;v[3][1]=y;v[3][2]=z-lz;
      const [lr,lg,lb]=worldLight(x,z),shim=t&&q.sway>.02?1+.05*Math.sin(t*2.1+x*.4+q.phase):1;
      propTint[0]=lr*shim;propTint[1]=lg*shim;propTint[2]=lb*shim;propTint[3]=e.fade?.40:1;
      face(v,e.fade?'propsFade':'props',propTint,propUvs[q.index][q.flip?1:0]);
    }
  }
  function begin(){cameraUpdate();for(const k of Object.keys(groups))groups[k].length=0;software=[];}
  function face(v,mat='flat',color=white,coords=uv,depthBias=0,sortDepth){
    if(!gl){
      const points=v.map(p=>project(...p));if(points.some(p=>p.d<.16))return;
      if(points.every(p=>p.x<-3)||points.every(p=>p.x>width+3)||points.every(p=>p.y<-3)||points.every(p=>p.y>height+3))return;
      software.push({points,mat,color,coords,d:sortDepth??(points.reduce((s,p)=>s+p.d,0)/v.length+depthBias)});return;
    }
    const target=fixedBatch||groups,group=target[mat]||(target[mat]=[]);
    // Same 9 floats per vertex as before, without spread or per-triangle temporary arrays.
    for(let i=1;i<v.length-1;i++){
      pushVertex(group,v[0],coords[0],color);pushVertex(group,v[i],coords[i],color);pushVertex(group,v[i+1],coords[i+1],color);
    }
  }
  function pushVertex(group,p,c,col){group.push(p[0],p[1],p[2],c[0],c[1],col[0],col[1],col[2],col[3]);}
  function shadow(x,y,z,rx,rz,opacity=.4,reach=.56,base=false){
    if(!Landscape.features.sun)return;
    const [dx,dz]=Landscape.cast;
    function oval(offset,length,width,alpha){
      const onDeck=MeadowGround.bridge(x,z)!==null;
      const elevation=onDeck?MeadowGround.surface:MeadowGround.height;
      const bias=y-elevation(x,z)+.028;
      const point=(u,v)=>{
        const along=(2*v-1)*length+offset,across=(2*u-1)*width;
        const xx=x+dx*along+dz*across,zz=z+dz*along-dx*across;
        return [xx,elevation(xx,zz)+bias,zz];
      };
      const seg=gl&&Landscape.features.hills?Math.min(8,Math.max(2,Math.ceil(length*2/.65))):1;
      for(let j=0;j<seg;j++)for(let i=0;i<seg;i++){
        const coords=uv.map(([u,v])=>[(i+u)/seg,(j+v)/seg]);
        face(coords.map(([u,v])=>point(u,v)),'contact',[1,1,1,alpha],coords,.12);
      }
    }
    oval(reach*.46,rz+reach*.55,rx,opacity);
    if(base)oval(0,Math.max(.15,rz*.53),Math.max(.16,rx*.51),.74);
  }
  function canopyShadow(x,y,z,rx,rz,opacity=.76,reach=.72){
    if(!Landscape.features.sun)return;
    const [dx,dz]=Landscape.cast;
    const elevation=MeadowGround.height,bias=y-elevation(x,z)+.030;
    const cx=x+dx*reach*.55,cz=z+dz*reach*.55,len=rz+reach*.42;
    const point=(u,v)=>{
      const along=(2*v-1)*len,across=(2*u-1)*rx;
      const xx=cx+dx*along+dz*across,zz=cz+dz*along-dx*across;
      return [xx,elevation(xx,zz)+bias,zz];
    };
    const seg=gl&&Landscape.features.hills?Math.min(6,Math.max(2,Math.ceil(len*2/.85))):1;
    for(let j=0;j<seg;j++)for(let i=0;i<seg;i++){
      const coords=uv.map(([u,v])=>[(i+u)/seg,(j+v)/seg]);
      face(coords.map(([u,v])=>point(u,v)),'canopyShadow',[1,1,1,opacity],coords,.12);
    }
    shadow(x,y,z,rx*.22,rz*.16,.68,.12,false);
  }
  function roofShadow(x,y,z,w,d,h,opacity=.44){
    if(!Landscape.features.sun)return;
    const [dx,dz]=Landscape.cast,ox=dx*h*.52,oz=dz*h*.52;
    const el=MeadowGround.height,bias=.026;
    const pt=(px,pz)=>[px,el(px,pz)+bias,pz];
    const hw=w*.54,hd=d*.54;
    // Directional parallelogram cast from cottage footprint along sun cast vector.
    const q=[pt(x-hw+ox,z-hd+oz),pt(x+hw+ox,z-hd+oz),pt(x+hw+ox,z+hd+oz),pt(x-hw+ox,z+hd+oz)];
    face(q,'flat',[.09,.12,.19,opacity],uv,.11);
  }
  function playerShadow(x,y,z,seated){
    shadow(x,y,z,seated?.56:.36,seated?.36:.21,.90,seated?.50:.74,true);
  }
  function prepareRelief(){
    const rect=ART.rects.stone,tile=softwareTile(images.actors,rect,.45);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,c=Math.cos(a),s=Math.sin(a),[lx,,lz]=Landscape.sun;
      const lit=Landscape.lightTile(tile,lx*c-lz*s,lx*s+lz*c);
      images['stone'+i]=lit;
    }
  }
  function sprite(name,x,y,z,h,opts={}){
    const r=ART.rects[name],p=project(x,y+h*.4,z);if(p.d<.7||p.d-lensDistance+12.2>66||p.x< -p.k*h*1.3||p.x>width+p.k*h*1.3||p.y < -p.k*h||p.y>height+p.k*h)return;
    const w=h*r[2]/r[3]*(opts.stretch||1),a=opts.anchor??.5,dx=right[0],dz=right[2],lean=opts.lean||0;
    const l=-(opts.flip?1-a:a)*w,rr=l+w;
    const v=[[x+dx*(l+lean),y+h,z+dz*(l+lean)],[x+dx*(rr+lean),y+h,z+dz*(rr+lean)],[x+dx*rr,y,z+dz*rr],[x+dx*l,y,z+dz*l]];
    let u0=(r[0]+.5)/ART.size[0],u1=(r[0]+r[2]-.5)/ART.size[0],v0=(r[1]+.5)/ART.size[1],v1=(r[1]+r[3]-.5)/ART.size[1];if(opts.flip)[u0,u1]=[u1,u0];
    // A hit flash brightens the sprite toward white: tint above 1 in WebGL,
    // an additive second draw in the software renderer.
    const [lr,lg,lb]=worldLight(x,z),flash=opts.flash||0,color=[lr+flash,lg+flash,lb+flash*.85,opts.opacity??1];
    let mat='actors',tile=softwareTiles.get(r);
    if(name==='stone'&&Landscape.features.sun){
      // Flip the lighting basis with the artwork so the lit side stays sunward.
      const sector=opts.flip?((10-sunSector+8)%8):sunSector;
      mat=name+sector;tile=images[mat];
      u0=opts.flip?1:0;u1=opts.flip?0:1;v0=0;v1=1;
    }
    if(!gl){
      software.push({kind:'sprite',image:tile,v,d:project(x,y,z).d,flip:opts.flip,opacity:color[3],flash});
      return;
    }
    // A faded rock, like a faded crown, is drawn after the traveler without
    // writing depth, so he shows through it instead of being cut out.
    if(name==='stone'&&color[3]<1)mat='rockFade:'+mat;
    face(v,mat,color,[[u0,v0],[u1,v0],[u1,v1],[u0,v1]]);
  }
  const monsterRows={berry:0,peach:1,acorn:2},monsterTiles=new Map();
  function monsterFrame(kind,col,x,y,z,h,opts={}){
    const row=monsterRows[kind];if(row===undefined)return;
    const p=project(x,y+h*.4,z);if(p.d<.7||p.d-lensDistance+12.2>66||p.x<-p.k*h*1.5||p.x>width+p.k*h*1.5||p.y<-p.k*h||p.y>height+p.k*h)return;
    // Cell is 192x192 with base pivot at (96, 172); visible monster height ~134px -> cellH = h * (192/134).
    const cellH=h*(192/134),pivotY=172/192,halfW=cellH*.5;
    const yTop=y+cellH*pivotY,yBot=y-cellH*(1-pivotY),dx=right[0]*halfW,dz=right[2]*halfW;
    const v=[[x-dx,yTop,z-dz],[x+dx,yTop,z+dz],[x+dx,yBot,z+dz],[x-dx,yBot,z-dz]];
    const im=images.monsters,cw=im.width/16,ch=im.height/3;
    let u0=(col*cw+.5)/im.width,u1=((col+1)*cw-.5)/im.width,v0=(row*ch+.5)/im.height,v1=((row+1)*ch-.5)/im.height;
    if(opts.flip)[u0,u1]=[u1,u0];
    const [lr,lg,lb]=worldLight(x,z),flash=opts.flash||0,color=[lr+flash,lg+flash,lb+flash*.85,opts.opacity??1];
    if(!gl){
      const key=row*16+col;let tile=monsterTiles.get(key);
      if(!tile){tile=softwareTile(im,[col*cw,row*ch,cw,ch]);monsterTiles.set(key,tile);}
      software.push({kind:'sprite',image:tile,v,d:project(x,y,z).d,flip:opts.flip,opacity:color[3],flash});
      return;
    }
    face(v,'monsters',color,[[u0,v0],[u1,v0],[u1,v1],[u0,v1]]);
  }
  function crown(name,layer,x,y,z,w,h,depth,opacity=1,lean=0){
    const row=name==='willow'?0:1;
    const half=w*.5,dx=right[0]*half,dz=right[2]*half,lx=right[0]*lean,lz=right[2]*lean;
    // The top edge leans with the breeze; the bottom edge stays with the crown center.
    const v=[[x-dx+lx,y+h,z-dz+lz],[x+dx+lx,y+h,z+dz+lz],[x+dx,y,z+dz],[x-dx,y,z-dz]];
    const atlas=images.canopy,cw=atlas.width/4,ch=atlas.height/2;
    if(gl){
      // Atlas coordinates never change; build them once per crown cell.
      const key=row*4+layer;let coords=crownUvs.get(key);
      if(!coords){
        const u0=(layer*cw+.5)/atlas.width,u1=(layer*cw+cw-.5)/atlas.width;
        const v0=(row*ch+.5)/atlas.height,v1=(row*ch+ch-.5)/atlas.height;
        coords=[[u0,v0],[u1,v0],[u1,v1],[u0,v1]];crownUvs.set(key,coords);
      }
      // A faded crown is drawn after the traveler without writing depth, so he
      // shows through it instead of being cut out by the translucent canopy.
      if(opacity<1)face(v,'canopyFade',[1,1,1,opacity],coords);
      else face(v,'canopy',white,coords);
      return;
    }
    const rect=[layer*cw,row*ch,cw,ch];
    const sector=Landscape.features.sun?sunSector:-1,key=name+':'+layer+':'+sector;
    let tile=crownTiles.get(key);
    if(!tile){
      tile=softwareTile(atlas,rect);
      if(sector>=0){
        const a=sector*Math.PI/4,[lx,,lz]=Landscape.sun;
        tile=Landscape.lightTile(tile,lx*Math.cos(a)-lz*Math.sin(a),lx*Math.sin(a)+lz*Math.cos(a));
      }
      crownTiles.set(key,tile);
    }
    software.push({kind:'sprite',image:tile,v,d:depth,opacity});
  }
  const heroTint=[1,1,1,1];
  function playerFrame(pose,x,y,z){
    const pivot=PlayerAnimation.pivot,height=PlayerAnimation.fullHeight*travelerScale;
    const rect=playerRects[pose.action][pose.row][pose.column],im=images[pose.action];
    const w=height*rect[2]/rect[3];
    const [lr,lg,lb]=worldLight(x,z);heroTint[0]=lr;heroTint[1]=lg;heroTint[2]=lb;heroTint[3]=1;
    const axisX=-right[2],axisZ=right[0],targetDepth=(x-eye[0])*axisX+(z-eye[2])*axisZ;
    const corner=(u,v)=>{
      const horizontal=(u-pivot.x)*w,vertical=(pivot.y-v)*height;
      const point=[x+right[0]*horizontal+up[0]*vertical,y+up[1]*vertical,z+right[2]*horizontal+up[2]*vertical];
      const rayDepth=(point[0]-eye[0])*axisX+(point[2]-eye[2])*axisZ;
      const amount=targetDepth/rayDepth;
      for(let i=0;i<3;i++)point[i]=eye[i]+(point[i]-eye[i])*amount;
      const floor=y+.025;
      if(point[1]<floor){
        const scale=(floor-eye[1])/(point[1]-eye[1]);
        return [eye[0]+(point[0]-eye[0])*scale,floor,eye[2]+(point[2]-eye[2])*scale];
      }
      return point;
    };
    const vertices=[corner(0,0),corner(1,0),corner(1,1),corner(0,1)];
    if(!gl){
      let tile=softwareTiles.get(rect);
      if(!tile){tile=softwareTile(im,rect);softwareTiles.set(rect,tile);}
      software.push({kind:'sprite',image:tile,v:vertices,d:project(x,y,z).d,opacity:1});
      return;
    }
    const u0=(rect[0]+.5)/im.width,u1=(rect[0]+rect[2]-.5)/im.width;
    const v0=(rect[1]+.5)/im.height,v1=(rect[1]+rect[3]-.5)/im.height;
    face(vertices,pose.action,heroTint,[[u0,v0],[u1,v0],[u1,v1],[u0,v1]]);
  }

  function fixedProps(key,build){
    activeProps=propMeshes.get(key);
    if(activeProps)return;
    fixedBatch={};
    try{build();activeProps={};
      for(const [mat,data] of Object.entries(fixedBatch)){
        const handle=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,handle);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
        activeProps[mat]={handle,count:data.length/9};
      }
      propMeshes.set(key,activeProps);
    }finally{fixedBatch=null;}
  }
  function barkTexture(color){
    const level=Math.round(color[0]*16);
    if(!barkTiles.has(level)){
      const texture=images.bark,tile=softwareTile(texture,[0,0,texture.width,texture.height]);
      const brush=tile.getContext('2d');brush.globalCompositeOperation='source-atop';
      brush.fillStyle='rgba(24,16,9,'+Math.max(0,1-level/16)+')';brush.fillRect(0,0,tile.width,tile.height);
      barkTiles.set(level,tile);
    }
    return barkTiles.get(level);
  }
  // Flatten the actual bark mesh into a small camera-facing cache on software
  // devices. Trunks retain their own depth entry while each crown sorts separately.
  function cachedMesh(tree,x,y,z,building=false,opacity=1){
    const root=project(x,y,z),az=Math.atan2(eye[0]-x,eye[2]-z);
    const el=Math.atan2(eye[1]-y,Math.hypot(eye[0]-x,eye[2]-z));
    const key=[Math.round(az*6),Math.round(el*6),Math.round(camera.yaw*8),Landscape.features.sun].join(',');
    let saved=tree.cache;
    if(!saved||saved.key!==key){
      const faces=tree.faces.map(f=>{
        const points=f.v.map(v=>project(v[0],v[1]+(building?0:y),v[2]));
        return {f,points,d:points.reduce((a,p)=>a+p.d,0)/points.length};
      }).sort((a,b)=>b.d-a.d);
      const all=faces.flatMap(o=>o.points);
      const left=Math.floor(Math.min(...all.map(p=>p.x)))-1,top=Math.floor(Math.min(...all.map(p=>p.y)))-1;
      const sw=Math.ceil(Math.max(...all.map(p=>p.x)))-left+1,sh=Math.ceil(Math.max(...all.map(p=>p.y)))-top+1;
      if(sw<=0||sh<=0||!Number.isFinite(sw+sh))return;
      const tile=document.createElement('canvas'),scale=Math.min(1.5,260/Math.max(sw,sh));
      tile.width=Math.ceil(sw*scale);tile.height=Math.ceil(sh*scale);
      const brush=tile.getContext('2d');brush.setTransform(scale,0,0,scale,-left*scale,-top*scale);
      for(const {f,points} of faces){
        if(f.mat==='flat'){
          brush.fillStyle='rgb('+f.color.slice(0,3).map(n=>Math.round(n*255)).join(',')+')';
          brush.beginPath();points.forEach((p,i)=>brush[i?'lineTo':'moveTo'](p.x,p.y));brush.closePath();brush.fill();
        }else{
          const tex=f.mat==='wood'?images.wood:f.mat==='cliff'?images.cliff:building?images.structure:barkTexture(Landscape.features.sun?f.lit:f.color);
          const coords=f.uv||uv;
          for(let i=1;i<points.length-1;i++)softwareTri(tex,[points[0],points[i],points[i+1]],[coords[0],coords[i],coords[i+1]],brush);
        }
      }
      saved=tree.cache={key,tile,dx:(left-root.x)/root.k,dy:(top-root.y)/root.k,w:sw/root.k,h:sh/root.k};
    }
    software.push({kind:'cachedMesh',saved,root,d:root.d,opacity});
  }
  let activeFaded=null;
  function scenery(faces,faded){
    activeFaded=faded&&faded.size?faded:null;
    if(!gl){
      let scene=sceneryMeshes.get(faces);
      if(!scene){
        scene={houses:new Map(),other:[]};
        for(const f of faces){
          if(!f.building){scene.other.push(f);continue;}
          const group=scene.houses.get(f.building)||{faces:[]};
          group.faces.push(f);scene.houses.set(f.building,group);
        }
        sceneryMeshes.set(faces,scene);
      }
      for(const f of scene.other)face(f.v,f.mat,f.color,f.uv);
      for(const [b,house] of scene.houses){
        const {x,z}=b,y=MeadowGround.height(x,z),p=project(x,y,z),pad=p.k*10;
        if(p.d>.5&&p.x> -pad&&p.x<width+pad&&p.y> -pad&&p.y<height+pad)cachedMesh(house,x,y,z,true,activeFaded?.has(b)?.38:1);
      }
      return;
    }
    if(activeFaded){
      staticMeshes=null;
      for(const f of faces){
        const isFade=f.building&&activeFaded.has(f.building);
        const mat=isFade?(f.mat==='structure'?'structureFade':f.mat==='wood'?'woodFade':'flatFade'):f.mat;
        const col=isFade?[f.color[0],f.color[1],f.color[2],.38]:f.color;
        face(f.v,mat,col,f.uv);
      }
      return;
    }
    staticMeshes=sceneryMeshes.get(faces);if(staticMeshes)return;
    const batches={};
    for(const f of faces){
      const data=batches[f.mat]||(batches[f.mat]=[]);
      const coords=f.uv||uv;
      for(let i=1;i<f.v.length-1;i++){
        for(const j of [0,i,i+1])data.push(...f.v[j],...coords[j],...f.color);
      }
    }
    staticMeshes={};sceneryMeshes.set(faces,staticMeshes);
    for(const [material,data] of Object.entries(batches)){
      const handle=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,handle);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
      staticMeshes[material]={handle,count:data.length/9};
    }
  }

  const terrainMeshes=new Map();
  let groundMesh,groundCtx,softMaps,pixels,texcoords,lastView;
  function getGroundMesh(){
    const {hills,sun}=Landscape.features,key=Number(hills)*2+Number(sun);
    if(terrainMeshes.has(key))return terrainMeshes.get(key);
    const {size,heights,gains,half}=MeadowGround;
    const limit=hills?size-1:1,data=new Float32Array(limit*limit*6*9);
    let k=0;
    function vertex(i,j){
      const u=i/limit,v=j/limit,n=j*size+i;
      const wx=2*half*u-half,wz=2*half*v-half;
      const y=hills?heights[n]:0,g=sun?(hills?gains[n]:.98):1;
      const [tr,tg,tb]=sun?Landscape.lightTint(Landscape.dapple(wx,wz)):[1,1,1];
      data[k++]=wx;data[k++]=y;data[k++]=wz;
      data[k++]=u;data[k++]=v;data[k++]=g*tr;data[k++]=g*tg;data[k++]=g*tb;data[k++]=1;
    }
    for(let j=0;j<limit;j++)for(let i=0;i<limit;i++){
      vertex(i,j);vertex(i+1,j);vertex(i+1,j+1);
      vertex(i,j);vertex(i+1,j+1);vertex(i,j+1);
    }
    const handle=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,handle);
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    const mesh={handle,count:data.length/9};terrainMeshes.set(key,mesh);return mesh;
  }
  function buildSoftwareGround(){
    const art=images.land,w=art.width,h=art.height;
    const c=softwareTile(art,[0,0,w,h]).getContext('2d');
    let bytes=c.getImageData(0,0,w,h).data;
    // Same size map as before, so the per-frame rasterizer cost does not change.
    if(groundTiles)bytes=GroundTiles.bake(art,bytes,groundTiles.images,groundTiles.map);
    const lit=new Uint8ClampedArray(bytes);
    // Bake slope irradiance once. This is the same vertex field as the WebGL mesh.
    for(let j=0;j<h;j++){
      const z=(j+.5)/h*80-40;
      for(let i=0;i<w;i++){
        const wx=(i+.5)/w*80-40,gain=MeadowGround.gain(wx,z),n=(j*w+i)*4;
        const [dr,dg,db]=Landscape.lightTint(Landscape.dapple(wx,z));
        lit[n]*=gain*dr;lit[n+1]*=gain*dg;lit[n+2]*=gain*db;
      }
    }
    softMaps={plain:new Uint32Array(bytes.buffer),lit:new Uint32Array(lit.buffer),w,h};
  }
  let rasterCamera;
  const overscan=32;
  // A change of camera induces a homography on the reference plane. Reuse the
  // overscanned floor until relief parallax approaches a pixel. Actor positions,
  // markers and input still sample the physical terrain on every frame.
  function placeGroundRaster(){
    const {basis}=rasterCamera;
    function transform(q){
      const [x,z,w]=q,v=[x-eye[0]*w,-eye[1]*w,z-eye[2]*w],d=dot(v,forward);
      return [width*.5*d+focal*dot(v,right),height*.5*d-focal*dot(v,up),0,d];
    }
    const dx=transform(basis[1]),dy=transform(basis[2]),origin=transform(basis[0]);
    const inv=1/origin[3];
    const matrix=[...dx.map(v=>v*inv),...dy.map(v=>v*inv),0,0,1,0,...origin.map(v=>v*inv)];
    groundImage.style.transform='matrix3d('+matrix.join(',')+')';
  }
  function paintSoftwareGround(){
    if(!softMaps)buildSoftwareGround();
    const {hills,sun}=Landscape.features,signature=[...eye,...right,focal,width,height,hills,sun];
    if(lastView&&signature.every((v,i)=>typeof v==='boolean'?v===lastView[i]:Math.abs(v-lastView[i])<.0007))return;
    lastView=signature;
    const dw=width+2*overscan,dh=height+2*overscan;
    const focalScale=focal/lensDistance;
    if(rasterCamera&&rasterCamera.width===width&&rasterCamera.height===height&&rasterCamera.sun===sun&&rasterCamera.hills===hills){
      const rc=rasterCamera,shift=Math.hypot(eye[0]-rc.eye[0],eye[1]-rc.eye[1],eye[2]-rc.eye[2]);
      const zoom=Math.abs(focal/rc.focal-1),turn=Math.abs(camera.yaw-rc.yaw);
      if(shift*focalScale<overscan*.64&&zoom*Math.max(width,height)<overscan*.5&&turn*Math.max(width,height)<overscan*.45&&
          (!hills||shift*focalScale*1.3/eye[1]<.78)){
        placeGroundRaster();return;
      }
    }
    const plane=(u,v)=>{
      const a=(u-overscan-width*.5)/focal,b=(height*.5+overscan-v)/focal;
      const ry=forward[1]+b*up[1],rx=forward[0]+a*right[0]+b*up[0],rz=forward[2]+a*right[2]+b*up[2];
      return [eye[0]*ry-eye[1]*rx,eye[2]*ry-eye[1]*rz,ry];
    };
    const origin=plane(0,0),delta=(q)=>q.map((v,i)=>v-origin[i]);
    rasterCamera={width,height,sun,hills,eye:eye.slice(),focal,yaw:camera.yaw,basis:[origin,delta(plane(1,0)),delta(plane(0,1))]};
    groundImage.style.width=dw+'px';groundImage.style.height=dh+'px';
    placeGroundRaster();
    const scale=Math.min(1,Math.sqrt(720000/(dw*dh)));
    const w=Math.round(dw*scale),h=Math.round(dh*scale);
    if(groundImage.width!==w||groundImage.height!==h||!pixels){
      groundImage.width=w;groundImage.height=h;pixels=groundCtx.createImageData(w,h);texcoords=null;
    }
    const cell=8,cols=Math.ceil(w/cell)+1,rows=Math.ceil(h/cell)+1;
    texcoords??=new Float32Array(cols*rows*2);
    const src=hills&&sun?softMaps.lit:softMaps.plain,tw=softMaps.w,th=softMaps.h;
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const a=(i*cell/scale-overscan-width*.5)/focal,b=(height*.5+overscan-j*cell/scale)/focal;
      const rayY=forward[1]+b*up[1],dx=(forward[0]+a*right[0]+b*up[0])/rayY;
      const dz=(forward[2]+a*right[2]+b*up[2])/rayY;
      const x0=eye[0]-eye[1]*dx,z0=eye[2]-eye[1]*dz;
      let y=0;
      if(hills)for(let n=0;n<6;n++){
        const next=MeadowGround.height(x0+y*dx,z0+y*dz);
        if(Math.abs(next-y)<.0003){y=next;break;}y=next;
      }
      const k=2*(j*cols+i);
      texcoords[k]=Math.max(0,Math.min(tw-1.001,(x0+y*dx+40)/80*tw-.5));
      texcoords[k+1]=Math.max(0,Math.min(th-1.001,(z0+y*dz+40)/80*th-.5));
    }
    const out=new Uint32Array(pixels.data.buffer);
    // Bilinear sampling in packed RB/G lanes preserves the painted texture.
    const mix=(a,b,t)=>((((a&0xff00ff)*(256-t)+(b&0xff00ff)*t)>>>8)&0xff00ff)|
      ((((a&0x00ff00)*(256-t)+(b&0x00ff00)*t)>>>8)&0x00ff00);
    for(let y=0;y<h;y++){
      const j=y>>3,fy=(y&7)/cell;
      for(let i=0;i<cols-1;i++){
        const n=2*(j*cols+i),m=n+2*cols;
        let u=texcoords[n]+fy*(texcoords[m]-texcoords[n]),v=texcoords[n+1]+fy*(texcoords[m+1]-texcoords[n+1]);
        const du=(texcoords[n+2]+fy*(texcoords[m+2]-texcoords[n+2])-u)/cell;
        const dv=(texcoords[n+3]+fy*(texcoords[m+3]-texcoords[n+3])-v)/cell;
        const end=Math.min(w,(i+1)*cell);
        for(let x=i*cell;x<end;x++,u+=du,v+=dv){
          const iu=u|0,iv=v|0,t=(u-iu)*256|0,s=(v-iv)*256|0,at=iv*tw+iu;
          out[y*w+x]=0xff000000|mix(mix(src[at],src[at+1],t),mix(src[at+tw],src[at+tw+1],t),s);
        }
      }
    }
    groundCtx.putImageData(pixels,0,0);
    groundImage.style.filter=!hills&&sun?'brightness(.98)':'none';
  }
  function terrain(){
    if(gl)groundMesh=getGroundMesh();
    else paintSoftwareGround();
  }
  function softwareTri(im,p,t,brush=ctx){
    const x0=t[0][0]*im.width,y0=t[0][1]*im.height,x1=t[1][0]*im.width,y1=t[1][1]*im.height,x2=t[2][0]*im.width,y2=t[2][1]*im.height;
    const dx1=x1-x0,dy1=y1-y0,dx2=x2-x0,dy2=y2-y0,det=dx1*dy2-dx2*dy1;if(Math.abs(det)<.01)return;
    const a=((p[1].x-p[0].x)*dy2-(p[2].x-p[0].x)*dy1)/det,b=((p[1].y-p[0].y)*dy2-(p[2].y-p[0].y)*dy1)/det,c=(dx1*(p[2].x-p[0].x)-dx2*(p[1].x-p[0].x))/det,d=(dx1*(p[2].y-p[0].y)-dx2*(p[1].y-p[0].y))/det;
    const cx=(p[0].x+p[1].x+p[2].x)/3,cy=(p[0].y+p[1].y+p[2].y)/3;
    brush.save();brush.beginPath();p.forEach((q,i)=>brush[i?'lineTo':'moveTo'](q.x+(q.x-cx)*.007,q.y+(q.y-cy)*.007));brush.closePath();brush.clip();brush.transform(a,b,c,d,p[0].x-a*x0-c*y0,p[0].y-b*x0-d*y0);
    const sx=Math.max(0,Math.floor(Math.min(x0,x1,x2))-1),sy=Math.max(0,Math.floor(Math.min(y0,y1,y2))-1);
    const sw=Math.min(im.width-sx,Math.ceil(Math.max(x0,x1,x2))-sx+1),sh=Math.min(im.height-sy,Math.ceil(Math.max(y0,y1,y2))-sy+1);
    if(sw>0&&sh>0)brush.drawImage(im,sx,sy,sw,sh,sx,sy,sw,sh);brush.restore();
  }
  function finish(t){
    if(gl){
      gl.viewport(0,0,game.width,game.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      for(const [n,v] of [['eye',eye],['r',right],['u',up],['f',forward]])gl.uniform3fv(uniforms[n],v);
      gl.uniform2f(uniforms.lens,2*focal/width,2*focal/height);gl.uniform1f(uniforms.clock,t%1000);gl.uniform1f(uniforms.fogOffset,lensDistance-16.0);
      const [lx,ly,lz]=Landscape.sun;gl.uniform3f(uniforms.crownLight,lx*right[0]+lz*right[2],ly,-lx*right[2]+lz*right[0]);
      // Faded canopies, cottages and rocks come last and leave depth untouched so the traveler shows through.
      for(const mat of ['land','structure','cliff','wood','flat','contact','canopyShadow','bark','actors','monsters','canopy',...Object.keys(groups).filter(k=>k.startsWith('stone')),'props','idle','walk','attack','structureFade','woodFade','flatFade','canopyFade','propsFade',...Object.keys(groups).filter(k=>k.startsWith('rockFade:'))]){
        const rockFade=mat.startsWith('rockFade:')||mat==='propsFade',bldgFade=mat==='structureFade'||mat==='woodFade'||mat==='flatFade',canopyMat=mat==='canopy'||mat==='canopyFade';
        const texture=textures[mat==='canopyFade'?'canopy':mat==='propsFade'?'props':mat==='structureFade'?'structure':mat==='woodFade'?'wood':mat==='flatFade'?'flat':rockFade?mat.slice(9):mat];
        const mode=mat==='land'?1:(mat==='contact'||mat==='canopyShadow')?-1:canopyMat&&Landscape.features.sun?2:0;
        gl.uniform1f(uniforms.land,mode);gl.depthMask(mat!=='contact'&&mat!=='canopyShadow'&&mat!=='canopyFade'&&!rockFade&&!bldgFade);
        const mesh=mat==='land'?groundMesh:staticMeshes?.[mat];
        if(mesh||activeProps?.[mat]){
          gl.bindTexture(gl.TEXTURE_2D,texture);
          for(const fixed of [mesh,activeProps?.[mat]])if(fixed){
            bindGeometry(fixed.handle);gl.drawArrays(gl.TRIANGLES,0,fixed.count);
          }
        }
        const arr=groups[mat];if(!arr||!arr.length)continue;
        gl.bindTexture(gl.TEXTURE_2D,texture);
        // Reuse one upload array instead of allocating a new Float32Array per material per frame.
        if(uploadScratch.length<arr.length)uploadScratch=new Float32Array(Math.max(arr.length,uploadScratch.length*2));
        uploadScratch.set(arr);
        bindGeometry(buffer);gl.bufferData(gl.ARRAY_BUFFER,uploadScratch.subarray(0,arr.length),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,arr.length/9);

      }gl.depthMask(true);return;
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);software.sort((a,b)=>b.d-a.d);
    for(const item of software){
      if(item.kind==='cachedMesh'){
        const {saved:s,root:p,opacity=1}=item;ctx.globalAlpha=opacity;ctx.drawImage(s.tile,p.x+s.dx*p.k,p.y+s.dy*p.k,s.w*p.k,s.h*p.k);ctx.globalAlpha=1;continue;
      }
      if(item.kind==='sprite'){
        const p=item.v.map(v=>project(...v)),r=item.r;
        const x=(p[0].x+p[3].x)*.5,y=p[0].y,h=p[3].y-y;
        const w=r?((p[1].x-p[0].x)+(p[2].x-p[3].x))*.5:p[1].x-p[0].x;
        ctx.globalAlpha=item.opacity;
        if(item.flip)ctx.setTransform(-dpr,0,0,dpr,(2*x+w)*dpr,0);
        if(r)ctx.drawImage(item.image,...r,x,y,w,h);
        else ctx.drawImage(item.image,x,y,w,h);
        if(item.flash>0){
          ctx.globalCompositeOperation='lighter';ctx.globalAlpha=item.opacity*Math.min(1,item.flash*.7);
          ctx.drawImage(item.image,x,y,w,h);ctx.globalCompositeOperation='source-over';
        }
        if(item.flip)ctx.setTransform(dpr,0,0,dpr,0,0);
        ctx.globalAlpha=1;continue;
      }
      const {points,mat,color,coords}=item;
      if(mat==='contact'||mat==='canopyShadow'){
        const [a,b,c,d]=points;
        ctx.save();
        ctx.globalAlpha=color[3];
        ctx.transform(((b.x-a.x)+(c.x-d.x))*.5,((b.y-a.y)+(c.y-d.y))*.5,
          ((d.x-a.x)+(c.x-b.x))*.5,((d.y-a.y)+(c.y-b.y))*.5,a.x,a.y);
        ctx.drawImage(images[mat],0,0,1,1);
        ctx.restore();
        continue;
      }
      if(mat==='flat'){ctx.fillStyle='rgba('+color.slice(0,3).map(v=>Math.round(v*255)).join(',')+','+color[3]+')';ctx.beginPath();points.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](p.x,p.y));ctx.closePath();ctx.fill();continue;}
      const texture=images[mat];
      for(let i=1;i<points.length-1;i++)softwareTri(texture,[points[0],points[i],points[i+1]],[coords[0],coords[i],coords[i+1]]);
    }
  }
  return {init,begin,crown,fixedProps,regions,props,cachedMesh,terrain,scenery,finish,face,shadow,canopyShadow,roofShadow,playerShadow,sprite,monsterFrame,playerFrame,project,ground,camera,travelerScale,get width(){return width},get height(){return height},get right(){return right},get gpu(){return !!gl}};
})();
