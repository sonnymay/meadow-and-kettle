'use strict';

const MotionDebug = (() => {
  const panel = document.getElementById('motion-debug');
  const label = document.getElementById('motion-pose');
  const slow = document.getElementById('motion-slow');
  const overlay = document.getElementById('motion-grid');
  const fpsLabel = document.getElementById('motion-fps');
  let fpsFrames = 0, fpsSince = 0;
  const chart=document.getElementById('walk-chart');
  const frames=document.getElementById('walk-frames');
  function showFrames(show){
    chart.hidden=!show;
    frames.setAttribute('aria-pressed',String(show));
  }
  frames.addEventListener('click',()=>showFrames(chart.hidden));
  const switches={s:'sun',t:'trees',h:'hills',p:'props'};
  function shortcut(key){
    if(!enabled)return false;
    if(key==='f'){showFrames(chart.hidden);return true;}
    const feature=switches[key];
    if(!feature)return false;
    const state=Landscape.features;
    state[feature]=!state[feature];
    document.getElementById('visual-'+key).setAttribute('aria-pressed',String(state[feature]));
    return true;
  }
  for(const key of Object.keys(switches)){
    document.getElementById('visual-'+key).addEventListener('click',()=>shortcut(key));
  }
  let ctx;
  let enabled = false;
  let rate = 1;
  const wallNow = () => Date.now() / 1000;
  let wallOrigin = wallNow();
  let gameOrigin = wallOrigin;

  function now(wall = wallNow()) {
    return gameOrigin + (wall - wallOrigin) * rate;
  }

  function setRate(next) {
    const wall = wallNow();
    gameOrigin = now(wall);
    wallOrigin = wall;
    rate = next;
    slow.setAttribute('aria-pressed', String(rate === 0.2));
  }

  function toggle() {
    enabled = !enabled;
    panel.hidden = !enabled;
    overlay.hidden = !enabled;
    fpsFrames = 0; fpsSince = performance.now(); fpsLabel.textContent = '– FPS';
    if (!enabled) {setRate(1);showFrames(false);}
  }

  slow.addEventListener('click', () => {
    if (enabled) setRate(rate === 1 ? 0.2 : 1);
  });

  function draw(pose, x, y, z) {
    if (!enabled) return;
    // Called once per painted frame while the panel is open; refresh about twice a second.
    fpsFrames++;
    const fpsNow = performance.now(), fpsSpan = fpsNow - fpsSince;
    if (fpsSpan >= 500) {
      fpsLabel.textContent = Math.round(fpsFrames * 1000 / fpsSpan) + ' FPS';
      fpsFrames = 0; fpsSince = fpsNow;
    }
    const columns = PlayerAnimation.actions[pose.action]?.columns ?? 1;
    const text = PlayerAnimation.directions[pose.row] + ' ' + pose.action + ' ' + (pose.column + 1) + '/' + columns;
    if (label.textContent !== text) label.textContent = text;

    const width = Render.width, height = Render.height;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(width * scale), h = Math.round(height * scale);
    if (overlay.width !== w || overlay.height !== h) {
      overlay.width = w;
      overlay.height = h;
    }
    ctx ??= overlay.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Each intersection is fixed in world space, including on the bridge deck.
    const radius = 5, left = Math.floor(x) - radius, top = Math.floor(z) - radius;
    const size = radius * 2 + 1;
    const grid = [];
    ctx.beginPath();
    for (let j = 0; j <= size; j++) {
      for (let i = 0; i <= size; i++) {
        const gx = left + i, gz = top + j;
        const p = Render.project(gx, Meadow.surface(gx, gz), gz);
        if (p.d > 0.2) {
          const west = i ? grid[i - 1] : null;
          const north = j ? grid[i] : null;
          if (west) { ctx.moveTo(west.x, west.y); ctx.lineTo(p.x, p.y); }
          if (north) { ctx.moveTo(north.x, north.y); ctx.lineTo(p.x, p.y); }
        }
        grid[i] = p.d > 0.2 ? p : null;
      }
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(26,62,72,.58)';
    ctx.stroke();

    const foot = Render.project(x, y, z);
    ctx.beginPath();
    ctx.arc(foot.x, foot.y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ff5197';
    ctx.fill();
    ctx.strokeStyle = '#331926';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  return {now, wallNow, toggle, shortcut, draw, get rate() { return rate; }, get enabled() { return enabled; }};
})();
