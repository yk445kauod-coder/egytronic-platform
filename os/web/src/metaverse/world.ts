/**
 * The company floor, generated from company.toml via D1.
 *
 * Nothing is hand-placed: rooms come from the department list that
 * apply_company.py wrote, desks from the agents assigned to each department,
 * and who is sitting or walking from live sessions. Change company.toml,
 * re-apply, and the building changes. That is "metaverse as code".
 */

export const W = 480;
export const H = 270;

const ROOM_W = 86;
const ROOM_H = 52;
const STEP = 94;
const TOP = 28;

const PALETTE = ["#FF6A00", "#FFB000", "#22C55E", "#38BDF8", "#A78BFA", "#F472B6", "#F87171", "#34D399", "#60A5FA", "#FBBF24"];

export type Dept = { slug: string; name: string };
export type AgentRow = {
  slug: string;
  name_ar?: string;
  name_en?: string;
  department?: string;
  role?: string;
};
export type SessionRow = {
  id: string;
  agent_slug?: string;
  agent?: string;
  status?: string;
  task_title?: string;
  title?: string;
};

export type Room = { slug: string; label: string; x: number; y: number; w: number; h: number; index: number };
export type Actor = {
  slug: string;
  name: string;
  role: string;
  room: Room;
  x: number;
  y: number;
  tx: number;
  ty: number;
  deskX: number;
  deskY: number;
  color: string;
  working: boolean;
  task: string;
  wait: number;
  facing: number;
};

export type World = { rooms: Room[]; actors: Actor[] };

const LIVE = new Set(["running", "in_progress", "queued"]);

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

export function buildRooms(departments: Dept[]): Room[] {
  const list = departments.length ? departments.slice(0, 10) : [{ slug: "engineering", name: "الهندسة" }];
  return list.map((dept, i) => ({
    slug: dept.slug,
    label: dept.name,
    x: 8 + (i % 5) * STEP,
    y: TOP + Math.floor(i / 5) * (ROOM_H + 8),
    w: ROOM_W,
    h: ROOM_H,
    index: i,
  }));
}

export function buildWorld(departments: Dept[], agents: AgentRow[], sessions: SessionRow[]): World {
  const rooms = buildRooms(departments);
  const bySlug = new Map(rooms.map((r) => [r.slug, r]));
  const live = new Map<string, SessionRow>();
  for (const s of sessions) {
    const slug = s.agent_slug || s.agent || "";
    if (slug && LIVE.has(String(s.status))) live.set(slug, s);
  }

  const counters = new Map<string, number>();
  const actors: Actor[] = agents.map((agent) => {
    const room = bySlug.get(String(agent.department || "")) || rooms[0];
    const slot = counters.get(room.slug) || 0;
    counters.set(room.slug, slot + 1);
    const deskX = room.x + 14 + (slot % 3) * 24;
    const deskY = room.y + 18 + Math.floor(slot / 3) % 2 * 20;
    const session = live.get(agent.slug);
    return {
      slug: agent.slug,
      name: agent.name_ar || agent.name_en || agent.slug,
      role: agent.role || "",
      room,
      x: deskX,
      y: deskY + 8,
      tx: deskX,
      ty: deskY + 8,
      deskX,
      deskY,
      color: PALETTE[hash(agent.slug) % PALETTE.length],
      working: Boolean(session),
      task: String(session?.task_title || session?.title || ""),
      wait: (hash(agent.slug) % 40) / 10,
      facing: 1,
    };
  });

  return { rooms, actors };
}

export function step(world: World, dt: number) {
  for (const actor of world.actors) {
    if (actor.working) {
      actor.tx = actor.deskX;
      actor.ty = actor.deskY + 6;
    } else if (Math.abs(actor.x - actor.tx) < 1 && Math.abs(actor.y - actor.ty) < 1) {
      actor.wait -= dt;
      if (actor.wait <= 0) {
        actor.tx = actor.room.x + 8 + Math.random() * (actor.room.w - 16);
        actor.ty = actor.room.y + 22 + Math.random() * (actor.room.h - 28);
        actor.wait = 1.6 + Math.random() * 3.2;
      }
    }
    const dx = actor.tx - actor.x;
    const dy = actor.ty - actor.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.6) {
      const move = Math.min(dist, (actor.working ? 30 : 16) * dt);
      actor.x += (dx / dist) * move;
      actor.y += (dy / dist) * move;
      if (Math.abs(dx) > 0.2) actor.facing = dx > 0 ? 1 : -1;
    }
  }
}

export function paintStatic(ctx: CanvasRenderingContext2D, world: World) {
  ctx.fillStyle = "#08080a";
  ctx.fillRect(0, 0, W, H);

  for (let y = 0; y < H; y += 8) {
    for (let x = 0; x < W; x += 8) {
      ctx.fillStyle = (x / 8 + y / 8) % 2 === 0 ? "#0d0d10" : "#0b0b0e";
      ctx.fillRect(x, y, 8, 8);
    }
  }

  ctx.fillStyle = "#121215";
  ctx.fillRect(120, 158, 240, 74);
  ctx.fillStyle = "#17171b";
  ctx.fillRect(124, 162, 232, 66);

  for (const room of world.rooms) {
    ctx.fillStyle = "#1b1b20";
    ctx.fillRect(room.x - 2, room.y - 2, room.w + 4, room.h + 4);
    ctx.fillStyle = "#101014";
    ctx.fillRect(room.x, room.y, room.w, room.h);
    ctx.fillStyle = "#0b0f14";
    ctx.fillRect(room.x + 4, room.y + 3, room.w - 8, 6);
    ctx.fillStyle = "#132030";
    for (let wx = room.x + 5; wx < room.x + room.w - 6; wx += 8) ctx.fillRect(wx, room.y + 4, 6, 4);
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = "#FF6A00";
    ctx.fillRect(room.x + 2, room.y + room.h - 3, room.w - 4, 1);
    ctx.globalAlpha = 1;
    for (let i = 0; i < 6; i += 1) {
      const dx = room.x + 14 + (i % 3) * 24;
      const dy = room.y + 18 + Math.floor(i / 3) * 20;
      ctx.fillStyle = "#242428";
      ctx.fillRect(dx - 6, dy + 4, 13, 6);
      ctx.fillStyle = "#3a3a40";
      ctx.fillRect(dx - 5, dy + 9, 2, 2);
      ctx.fillRect(dx + 4, dy + 9, 2, 2);
      ctx.fillStyle = "#0a0a0c";
      ctx.fillRect(dx - 4, dy - 1, 9, 5);
    }
    ctx.fillStyle = "#16321f";
    ctx.fillRect(room.x + room.w - 8, room.y + room.h - 12, 4, 6);
    ctx.fillStyle = "#2a7d4f";
    ctx.fillRect(room.x + room.w - 9, room.y + room.h - 15, 6, 4);
  }

  ctx.fillStyle = "#202024";
  ctx.fillRect(196, 196, 88, 12);
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = "#FF6A00";
  ctx.fillRect(196, 196, 88, 1);
  ctx.globalAlpha = 1;
  // sofas + coffee table so the lobby reads as a place, not dead space
  ctx.fillStyle = "#1d1d22";
  ctx.fillRect(150, 172, 26, 9);
  ctx.fillRect(304, 172, 26, 9);
  ctx.fillStyle = "#26262c";
  ctx.fillRect(150, 172, 26, 3);
  ctx.fillRect(304, 172, 26, 3);
  ctx.fillStyle = "#15151a";
  ctx.fillRect(222, 206, 36, 14);
  ctx.fillStyle = "#2b2b31";
  ctx.fillRect(224, 208, 32, 3);

  for (const px of [40, 436]) {
    ctx.fillStyle = "#16321f";
    ctx.fillRect(px, 224, 8, 10);
    ctx.fillStyle = "#2a7d4f";
    ctx.fillRect(px - 2, 218, 12, 8);
  }
}

export function paintActors(ctx: CanvasRenderingContext2D, world: World, time: number, selected?: string) {
  const order = [...world.actors].sort((a, b) => a.y - b.y);
  for (const actor of order) {
    const bob = actor.working ? Math.round(Math.sin(time * 6 + actor.x) * 0.6) : 0;
    const x = Math.round(actor.x);
    const y = Math.round(actor.y) + bob;
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(x - 3, y + 8, 7, 2);
    ctx.fillStyle = "#141418";
    ctx.fillRect(x - 2, y + 5, 2, 3);
    ctx.fillRect(x + 1, y + 5, 2, 3);
    ctx.fillStyle = actor.color;
    ctx.fillRect(x - 3, y - 1, 6, 6);
    ctx.fillStyle = "#f0c9a0";
    ctx.fillRect(x - 2, y - 5, 5, 4);
    ctx.fillStyle = "#1a1208";
    ctx.fillRect(x - 2, y - 6, 5, 2);
    if (selected === actor.slug) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 4.5, y - 8.5, 9, 18);
    }
    if (actor.working) {
      ctx.globalAlpha = 0.35 + Math.sin(time * 4) * 0.15;
      ctx.fillStyle = "#FF6A00";
      ctx.fillRect(x - 5, y - 1, 10, 6);
      ctx.globalAlpha = 1;
    }
  }
}

export function hitTest(world: World, x: number, y: number): { kind: "agent"; actor: Actor } | { kind: "room"; room: Room } | null {
  let best: Actor | null = null;
  let bestDist = 8;
  for (const actor of world.actors) {
    const d = Math.hypot(actor.x - x, actor.y - y);
    if (d < bestDist) {
      best = actor;
      bestDist = d;
    }
  }
  if (best) return { kind: "agent", actor: best };
  for (const room of world.rooms) {
    if (x >= room.x && x <= room.x + room.w && y >= room.y && y <= room.y + room.h) return { kind: "room", room };
  }
  return null;
}
