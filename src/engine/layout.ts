import type { Edge } from './risk';

export interface Placed {
  name: string;
  x: number;
  y: number;
}

/** Linked areas sit closer together. It starts from a circle, so the same project always looks the same. */
export function layout(names: string[], links: Edge[], width: number, height: number, margin = 60): Placed[] {
  const nodes = names.map((name, i) => {
    const angle = (2 * Math.PI * i) / names.length - Math.PI / 2;
    return { name, x: width / 2 + (width / 3) * Math.cos(angle), y: height / 2 + (height / 3) * Math.sin(angle) };
  });
  const byName = new Map(nodes.map((n) => [n.name, n]));
  const ideal = Math.sqrt((width * height) / Math.max(1, nodes.length)) * 0.55;

  for (let step = 0; step < 200; step++) {
    const move = nodes.map(() => ({ x: 0, y: 0 }));
    nodes.forEach((a, i) => {
      nodes.forEach((b, j) => {
        if (i === j) return;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const distance = Math.max(1, Math.hypot(dx, dy));
        const push = (ideal * ideal) / distance;
        move[i].x += (dx / distance) * push;
        move[i].y += (dy / distance) * push;
      });
      // A pull to the middle keeps unlinked areas on the picture.
      move[i].x += (width / 2 - a.x) * 1.1;
      move[i].y += (height / 2 - a.y) * 1.7;
    });
    for (const [from, to] of links) {
      const a = byName.get(from);
      const b = byName.get(to);
      if (!a || !b) continue;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const pull = (distance * distance) / ideal;
      const i = nodes.indexOf(a);
      const j = nodes.indexOf(b);
      move[i].x -= (dx / distance) * pull;
      move[i].y -= (dy / distance) * pull;
      move[j].x += (dx / distance) * pull;
      move[j].y += (dy / distance) * pull;
    }
    const limit = 20 * (1 - step / 200) + 1;
    nodes.forEach((n, i) => {
      const size = Math.max(1, Math.hypot(move[i].x, move[i].y));
      n.x = Math.min(width - margin, Math.max(margin, n.x + (move[i].x / size) * Math.min(size, limit)));
      n.y = Math.min(height - margin, Math.max(margin, n.y + (move[i].y / size) * Math.min(size, limit)));
    });
  }
  return nodes;
}
