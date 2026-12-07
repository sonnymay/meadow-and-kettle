'use strict';

// Sheet rows run clockwise from north. Each cell shares a ground pivot.
const PlayerAnimation = (() => {
  const actions = {
    idle: {file: 'player-idle.webp', columns: 6},
    walk: {file: 'player-walk.webp', columns: 16},
    attack: {file: 'player-attack.webp', columns: 8}
  };
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const rows = directions.length;
  // The center of the footprint is the bottom-center anchor of the character.
  // Transparent padding underneath leaves room for boots stepping toward the camera.
  const pivot = {x: 0.5, y: 0.8125};
  const fullHeight = 2.56;
  const pixelsPerUnit = 100;
  const paintedScale = 1.20;
  const stride = 95.5 * paintedScale / pixelsPerUnit; // 1.146 world units: measured 95.5px two-step stride (47.75px/step) in 16-frame walk sheet.
  const hitColumn = 4;

  function facing(dx, dz, cameraYaw) {
    const cos = Math.cos(cameraYaw), sin = Math.sin(cameraYaw);
    const side = dx * cos - dz * sin;
    const toward = dx * sin + dz * cos;
    return (Math.round(Math.atan2(side, -toward) / (Math.PI / 4)) + rows) % rows;
  }

  function pose(hero, time, yaw, hitAt, timeToHit, reducedMotion) {
    const row = facing(hero.dx, hero.dz, yaw);
    const sinceHit = time - hitAt;
    const windingUp = timeToHit >= 0 && timeToHit <= 0.28;
    if (hero.moving) {
      const columns = actions.walk.columns;
      const phase = hero.walkDistance / stride;
      const column = Math.floor(phase * columns) % columns;
      return {action: 'walk', row, column};
    }
    if (sinceHit >= 0 && sinceHit < 0.38) {
      const col = Math.min(7, hitColumn + Math.floor(sinceHit / 0.095));
      return {action: 'attack', row, column: col};
    }
    if (windingUp) {
      const col = Math.min(3, Math.floor((0.28 - timeToHit) / 0.07));
      return {action: 'attack', row, column: col};
    }
    return {action: 'idle', row, column: reducedMotion ? 0 : Math.floor(time * 5.2) % 6};
  }
  return {actions, directions, rows, pivot, fullHeight, pixelsPerUnit, paintedScale, stride, hitColumn, facing, pose};
})();
