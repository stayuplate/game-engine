import { Cell } from '../../engine';
import { Enemy, Projectile } from './types';
import { TdSim } from './sim';

/**
 * Draw the dynamic scene (paths, enemies, projectiles, effects) onto the
 * canvas. Static board chrome (grid cells, tower icons) lives in the DOM.
 */
export function drawScene(ctx: CanvasRenderingContext2D, sim: TdSim): void {
  const cellSize = sim.grid.cellSize;

  // 1. Lane guides
  drawPathLine(ctx, sim.paths.ground.A.cells, cellSize, 'rgba(255, 180, 84, 0.08)');
  drawPathLine(ctx, sim.paths.ground.B.cells, cellSize, 'rgba(255, 180, 84, 0.08)');
  drawPathLine(ctx, sim.paths.air.cells, cellSize, 'rgba(199, 125, 255, 0.08)');

  // 2. Beacon aura ranges
  sim.towers.forEach(tower => {
    if (tower.type !== 'beacon') return;
    const center = sim.grid.center(tower.col, tower.row);
    ctx.beginPath();
    ctx.arc(center.x, center.y, tower.range * cellSize, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 95, 168, 0.15)';
    ctx.fillStyle = 'rgba(255, 95, 168, 0.02)';
    ctx.fill();
    ctx.stroke();
  });

  // 3. Background effects (markers, lightning arcs)
  sim.effects.forEach(effect => {
    if (effect.type === 'airstrike_marker') {
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, effect.size, 0, Math.PI * 2);
      ctx.strokeStyle = effect.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(effect.x - effect.size, effect.y);
      ctx.lineTo(effect.x + effect.size, effect.y);
      ctx.moveTo(effect.x, effect.y - effect.size);
      ctx.lineTo(effect.x, effect.y + effect.size);
      ctx.stroke();
    }

    if (effect.type === 'lightning' && effect.points && effect.points.length > 1) {
      ctx.beginPath();
      ctx.moveTo(effect.points[0].x, effect.points[0].y);
      for (let i = 1; i < effect.points.length; i++) {
        const p1 = effect.points[i - 1];
        const p2 = effect.points[i];
        // Jittered zig-zag midpoint for the electric look.
        ctx.lineTo((p1.x + p2.x) / 2 + (Math.random() - 0.5) * 16, (p1.y + p2.y) / 2 + (Math.random() - 0.5) * 16);
        ctx.lineTo(p2.x, p2.y);
      }
      ctx.strokeStyle = '#fff066';
      ctx.lineWidth = 2.5;
      ctx.shadowColor = '#fff066';
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  });

  // 4. Enemies
  sim.enemies.forEach(enemy => drawEnemy(ctx, enemy));

  // 5. Projectiles
  sim.projectiles.forEach(proj => drawProjectile(ctx, proj));

  // 6. Foreground effects (explosions, blasts, impact rings)
  sim.effects.forEach(effect => {
    if (effect.type === 'explosion') {
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, effect.size, 0, Math.PI * 2);
      ctx.strokeStyle = effect.color;
      ctx.lineWidth = 3 * (1 - effect.age / effect.duration);
      ctx.fillStyle = 'rgba(255, 138, 79, 0.08)';
      ctx.fill();
      ctx.stroke();
    }

    if (effect.type === 'airstrike_bomb') {
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, effect.size, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 180, 84, 0.15)';
      ctx.strokeStyle = '#ffb454';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
    }

    if (effect.type === 'impact') {
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, effect.size / 2, 0, Math.PI * 2);
      ctx.strokeStyle = effect.color;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  });

  // 7. Engine particles & floating combat text
  sim.particles.draw(ctx);
  sim.floatingText.draw(ctx);
}

function drawPathLine(ctx: CanvasRenderingContext2D, cells: Cell[], cellSize: number, color: string): void {
  ctx.lineWidth = 4;
  ctx.strokeStyle = color;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  cells.forEach((p, idx) => {
    const x = (p.col + 0.5) * cellSize;
    const y = (p.row + 0.5) * cellSize;
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawEnemy(ctx: CanvasRenderingContext2D, enemy: Enemy): void {
  const { x, y } = enemy;

  ctx.save();
  ctx.translate(x, y);

  // Frost aura
  if (enemy.slowFactor > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(125, 232, 255, 0.2)';
    ctx.strokeStyle = 'rgba(125, 232, 255, 0.6)';
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.stroke();
  }

  // Poison gas glow
  if (enemy.poisonEffects.length > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(139, 212, 80, 0.15)';
    ctx.fill();
  }

  // Enraged boss ring
  if (enemy.enraged) {
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 42, 42, 0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Core shape
  ctx.beginPath();
  ctx.fillStyle = enemy.color;

  if (enemy.type === 'fast') {
    ctx.moveTo(0, -9);
    ctx.lineTo(8, 7);
    ctx.lineTo(-8, 7);
    ctx.closePath();
  } else if (enemy.type === 'tank') {
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3;
      const px = Math.cos(angle) * 11;
      const py = Math.sin(angle) * 11;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else if (enemy.type === 'flying') {
    ctx.moveTo(0, -11);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 11);
    ctx.lineTo(-8, 0);
    ctx.closePath();
  } else if (enemy.type === 'boss') {
    for (let i = 0; i < 8; i++) {
      const radius = i % 2 === 0 ? 15 : 8;
      const angle = (i * Math.PI) / 4;
      const px = Math.cos(angle) * radius;
      const py = Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else {
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
  }

  ctx.fill();

  // Boss face details
  if (enemy.type === 'boss') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(-4, -4, 2, 2);
    ctx.fillRect(2, -4, 2, 2);
    ctx.fillRect(-3, 2, 6, 2);
  }

  ctx.restore();

  // HP / shield bars
  const barW = 20;
  const barH = 3;
  const bx = x - barW / 2;
  const by = y - 11;

  if (enemy.maxShield > 0) {
    const shieldY = by - 4;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(bx, shieldY, barW, barH - 1);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(bx, shieldY, (enemy.shield / enemy.maxShield) * barW, barH - 1);
  }

  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.fillRect(bx, by, barW, barH);
  ctx.fillStyle = enemy.enraged ? '#ff2a2a' : '#ff5f5a';
  ctx.fillRect(bx, by, (enemy.hp / enemy.maxHp) * barW, barH);

  // Poison stack indicators
  if (enemy.poisonEffects.length > 0) {
    ctx.fillStyle = '#8bd450';
    for (let i = 0; i < enemy.poisonEffects.length; i++) {
      ctx.beginPath();
      ctx.arc(bx + 3 + i * 4, by - 6, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawProjectile(ctx: CanvasRenderingContext2D, proj: Projectile): void {
  ctx.beginPath();
  ctx.fillStyle = proj.color;

  if (proj.type === 'missile') {
    ctx.arc(proj.x, proj.y, 4, 0, Math.PI * 2);
    ctx.fill();
    // Flame tail trailing away from the flight direction.
    ctx.beginPath();
    ctx.arc(proj.x - (proj.targetX - proj.x) * 0.05, proj.y - (proj.targetY - proj.y) * 0.05, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ff8a4f';
    ctx.fill();
  } else if (proj.type === 'poison_dart') {
    ctx.arc(proj.x, proj.y, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (proj.type === 'laser_beam') {
    ctx.arc(proj.x, proj.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.arc(proj.x, proj.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}
