import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { api } from "../api";
import { useI18n } from "../i18n";
import { buildWorld, type Actor, type AgentRow, type Dept, type SessionRow } from "../metaverse/world";

type Picked = Actor | null;

function label(text: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "rgba(10,10,13,0.82)";
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = "#ff6a00";
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 506, 122);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 52px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text.slice(0, 22), 256, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(3.4, 0.85, 1);
  return sprite;
}

export default function Office3D() {
  const host = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<Picked>(null);
  const [counts, setCounts] = useState({ agents: 0, working: 0, rooms: 0 });
  const [status, setStatus] = useState("");
  const { locale } = useI18n();
  const ar = locale === "ar";

  useEffect(() => {
    let disposed = false;
    let raf = 0;
    const el = host.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#07070a");
    scene.fog = new THREE.Fog("#07070a", 26, 60);

    const camera = new THREE.PerspectiveCamera(45, el.clientWidth / el.clientHeight, 0.1, 400);
    camera.position.set(14, 17, 20);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.shadowMap.enabled = true;
    el.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 9;
    controls.maxDistance = 48;
    controls.maxPolarAngle = Math.PI / 2.25;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 0.35;
    controls.target.set(0, 0, 0);

    scene.add(new THREE.HemisphereLight("#ffffff", "#1a1a22", 1.15));
    const key = new THREE.DirectionalLight("#ffb27a", 1.5);
    key.position.set(12, 20, 10);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);
    const fill = new THREE.DirectionalLight("#6b8bff", 0.35);
    fill.position.set(-14, 10, -8);
    scene.add(fill);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: "#0c0c11", roughness: 0.95 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(140, 70, "#1b1b22", "#141419");
    scene.add(grid);

    const planBox = new THREE.Box3();
    const agentsGroup = new THREE.Group();
    scene.add(agentsGroup);
    const bodies: { mesh: THREE.Object3D; actor: Actor; phase: number }[] = [];

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onClick = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(agentsGroup.children, true);
      if (!hits.length) return;
      let node: THREE.Object3D | null = hits[0].object;
      while (node && !node.userData.actor) node = node.parent;
      if (node?.userData.actor) setPicked(node.userData.actor as Actor);
    };
    renderer.domElement.addEventListener("pointerdown", onClick);

    const build = (departments: Dept[], agents: AgentRow[], sessions: SessionRow[]) => {
      const world = buildWorld(departments, agents, sessions);
      const S = 0.11;
      const cx = 240;
      const cz = 135;

      for (const room of world.rooms) {
        const w = room.w * S;
        const d = room.h * S;
        const x = (room.x + room.w / 2 - cx) * S;
        const z = (room.y + room.h / 2 - cz) * S;

        const floor = new THREE.Mesh(
          new THREE.BoxGeometry(w, 0.12, d),
          new THREE.MeshStandardMaterial({ color: "#1e1e28", roughness: 0.85, metalness: 0.05 }),
        );
        floor.position.set(x, 0.06, z);
        floor.receiveShadow = true;
        scene.add(floor);
        planBox.expandByObject(floor);

        const edge = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.12, d)),
          new THREE.LineBasicMaterial({ color: "#ff6a00", transparent: true, opacity: 0.45 }),
        );
        edge.position.copy(floor.position);
        scene.add(edge);

        const wall = new THREE.Mesh(
          new THREE.BoxGeometry(w, 1.1, 0.08),
          new THREE.MeshStandardMaterial({ color: "#1d1d26", roughness: 0.8 }),
        );
        wall.position.set(x, 0.55, z - d / 2);
        wall.castShadow = true;
        scene.add(wall);

        const tag = label(room.label);
        tag.position.set(x, 1.9, z - d / 2 + 0.2);
        scene.add(tag);
      }

      for (const actor of world.actors) {
        const g = new THREE.Group();
        const color = new THREE.Color(actor.color || "#ff6a00");
        const body = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.26, 0.55, 4, 12),
          new THREE.MeshStandardMaterial({ color, roughness: 0.55, emissive: color.clone().multiplyScalar(actor.working ? 0.35 : 0.08) }),
        );
        body.position.y = 0.62;
        body.castShadow = true;
        g.add(body);

        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.19, 16, 16),
          new THREE.MeshStandardMaterial({ color: "#f0e6dc", roughness: 0.6 }),
        );
        head.position.y = 1.12;
        head.castShadow = true;
        g.add(head);

        if (actor.working) {
          const halo = new THREE.Mesh(
            new THREE.RingGeometry(0.34, 0.46, 28),
            new THREE.MeshBasicMaterial({ color: "#ff6a00", transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
          );
          halo.rotation.x = -Math.PI / 2;
          halo.position.y = 0.09;
          g.add(halo);
        }

        const desk = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 0.12, 0.55),
          new THREE.MeshStandardMaterial({ color: "#23232e", roughness: 0.75 }),
        );
        desk.position.set((actor.x - cx) * S, 0.34, (actor.y - cz) * S + 0.42);
        desk.castShadow = true;
        scene.add(desk);

        g.position.set((actor.x - cx) * S, 0.12, (actor.y - cz) * S);
        g.userData.actor = actor;
        agentsGroup.add(g);
        bodies.push({ mesh: g, actor, phase: Math.random() * Math.PI * 2 });
      }

      const size = planBox.getSize(new THREE.Vector3());
      const centre = planBox.getCenter(new THREE.Vector3());
      const radius = Math.max(size.x, size.z, 6);
      controls.autoRotate = false;
      controls.target.copy(centre);
      camera.position.set(centre.x + radius * 0.62, radius * 1.05, centre.z + radius * 0.95);
      camera.lookAt(centre);
      camera.updateProjectionMatrix();
      controls.update();

      setCounts({ agents: world.actors.length, working: world.actors.filter((a) => a.working).length, rooms: world.rooms.length });
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t = performance.now() / 1000;
      for (const b of bodies) {
        b.mesh.position.y = 0.12 + Math.sin(t * 1.6 + b.phase) * 0.045;
        b.mesh.rotation.y = Math.sin(t * 0.5 + b.phase) * 0.35;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    const resize = () => {
      if (!host.current) return;
      camera.aspect = host.current.clientWidth / host.current.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(host.current.clientWidth, host.current.clientHeight);
    };
    window.addEventListener("resize", resize);

    (async () => {
      try {
        const [agents, sessions, company] = await Promise.all([
          api.agents(),
          api.sessions(),
          api.company().catch(() => null),
        ]);
        if (disposed) return;
        const rows = ((agents as any).agents || []) as AgentRow[];
        const sess = ((sessions as any).sessions || []) as SessionRow[];
        const departments: Dept[] =
          ((company as any)?.company?.departments as Dept[]) ||
          [...new Set(rows.map((r) => String(r.department || "")))].filter(Boolean).map((slug) => ({ slug, name: slug }));
        if (!departments.length) departments.push({ slug: "engineering", name: "الهندسة" });
        build(departments, rows, sess);
        setStatus("");
      } catch (err) {
        setStatus((err as Error).message);
      }
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      renderer.domElement.removeEventListener("pointerdown", onClick);
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div className="office3d">
      <div ref={host} className="office3d-stage" />
      <div className="office3d-hud">
        <div className="office3d-brand">Egytronic HQ</div>
        <div className="office3d-chips">
          <span>{counts.rooms} {ar ? "قسم" : "rooms"}</span>
          <span>{counts.agents} {ar ? "وكيل" : "agents"}</span>
          <span className="live">{counts.working} {ar ? "شغّال الآن" : "working"}</span>
        </div>
        <p className="office3d-hint">{ar ? "اسحب للدوران · اضغط على وكيل لفتح ملفه" : "drag to orbit · click an agent"}</p>
        {status && <p className="office3d-err">{status}</p>}
      </div>
      {picked && (
        <div className="office3d-card">
          <b>{picked.name}</b>
          <span>{picked.role}</span>
          <span>{picked.room.label}</span>
          {picked.task && <p>{picked.task}</p>}
          <button className="btn primary sm" onClick={() => setPicked(null)}>{ar ? "إغلاق" : "close"}</button>
        </div>
      )}
    </div>
  );
}
