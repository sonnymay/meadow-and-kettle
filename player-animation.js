'use strict';

// Sheet rows run clockwise from north. Each cell shares a ground pivot.
const PlayerAnimation = (() => {
  const actions = {
    idle: {file: 'player-idle.webp', columns: 3},
    walk: {file: 'player-walk.webp', columns: 8},
    attack: {file: 'player-attack.webp', columns: 4}
  };
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const rows = directions.length;
  // The center of the footprint is the bottom-center anchor of the character.
  // Transparent padding underneath leaves room for boots stepping toward the camera.
  const pivot = {x: 0.5, y: 0.8125};
  const fullHeight = 2.56;
  const pixelsPerUnit = 100;
  const paintedScale = 1.445;
  const stride = 60 * paintedScale / pixelsPerUnit; // Full two-step distance baked into the walk sheet.
  const hitColumn = 2;

  function facing(dx, dz, cameraYaw) {
    const cos = Math.cos(cameraYaw), sin = Math.sin(cameraYaw);
    const side = dx * cos - dz * sin;
    const toward = dx * sin + dz * cos;
    return (Math.round(Math.atan2(side, -toward) / (Math.PI / 4)) + rows) % rows;
  }

  function pose(hero, time, yaw, hitAt, timeToHit, reducedMotion) {
    const row = facing(hero.dx, hero.dz, yaw);
    const sinceHit = time - hitAt;
    const windingUp = timeToHit >= 0 && timeToHit <= 0.235;
    if (hero.moving) {
      const columns = actions.walk.columns;
      const phase = hero.walkDistance / stride;
      const nearest = Math.round(phase * columns);
      const drift = (phase - nearest / columns) * stride;
      const result = {
        action: 'walk', row, column: nearest % columns,
        footX: -hero.dx * drift, footZ: -hero.dz * drift,
        windup: windingUp ? (timeToHit > 0.115 ? 0 : 1) : undefined
      };
      // Soften the cut between neighbouring cells. Still distance-driven: the
      // overlay is the adjacent cell, faded in only near the switch point (0 → 0.5
      // at the boundary, where the two cells swap roles), with its own drift so
      // its planted boot sits on the same ground spot. Stride is unchanged.
      if (!windingUp && !reducedMotion) {
        const offset = phase * columns - nearest;           // −0.5 … 0.5
        const near = Math.abs(offset), k = Math.min(1, Math.max(0, (near - 0.18) / 0.32));
        const weight = 0.5 * k * k * (3 - 2 * k);
        if (weight > 0.02) {
          const other = nearest + (offset >= 0 ? 1 : -1);
          const otherDrift = (phase - other / columns) * stride;
          result.blend = {
            action: 'walk', row, column: ((other % columns) + columns) % columns,
            footX: -hero.dx * otherDrift, footZ: -hero.dz * otherDrift, weight
          };
        }
      }
      return result;
    }
    if (sinceHit >= 0 && sinceHit < 0.33) {
      return {action: 'attack', row, column: sinceHit < 0.13 ? hitColumn : 3};
    }
    if (windingUp) return {action: 'attack', row, column: timeToHit > 0.115 ? 0 : 1};
    const breath = [0, 1, 2, 1];
    return {action: 'idle', row, column: reducedMotion ? 0 : breath[Math.floor(time * 2.1) % 4]};
  }
  return {actions, directions, rows, pivot, fullHeight, pixelsPerUnit, paintedScale, stride, hitColumn, facing, pose};
})();
