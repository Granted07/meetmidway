"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

export type SceneNode = { color: string; filled: boolean };

type MeetSceneProps = {
  nodes: SceneNode[];
  busy: boolean;
};

const MAX = 8;
const RING = 2.5;

// One cube per person orbiting a core. Filled addresses light up their cube;
// while searching they all fall in toward the middle.
export default function MeetScene({ nodes, busy }: MeetSceneProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  // Read every frame, so prop changes never rebuild the scene.
  const live = useRef({ nodes, busy });
  live.current = { nodes, busy };

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "low-power",
      });
    } catch {
      return; // No WebGL: the page works without the scene.
    }
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x07080d, 7, 18);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
    const rig = new THREE.Group();
    scene.add(rig);

    const grid = new THREE.GridHelper(16, 16, 0x4a5078, 0x232843);
    grid.position.y = -1.7;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.55;
    rig.add(grid);

    const core = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.5, 0.5),
      new THREE.MeshBasicMaterial({ color: 0xeceefa })
    );
    const shell = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.1, 1.1, 1.1)),
      new THREE.LineBasicMaterial({ color: 0xeceefa, transparent: true, opacity: 0.7 })
    );
    rig.add(core, shell);

    const boxGeo = new THREE.BoxGeometry(0.34, 0.34, 0.34);
    const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.52, 0.52, 0.52));
    const items = Array.from({ length: MAX }, () => {
      const material = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true });
      const mesh = new THREE.Mesh(boxGeo, material);
      const frame = new THREE.LineSegments(
        edgeGeo,
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true })
      );
      mesh.add(frame);
      const link = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true })
      );
      rig.add(mesh, link);
      return { mesh, frame, link, material, show: 0, glow: 0.3, hex: "" };
    });

    const dustGeo = new THREE.BufferGeometry();
    const dust = new Float32Array(240 * 3).map(() => (Math.random() - 0.5) * 12);
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dust, 3));
    const dustPoints = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({ color: 0x8a8fa8, size: 0.035, transparent: true, opacity: 0.6 })
    );
    rig.add(dustPoints);

    const resize = (): void => {
      const rect = mount.getBoundingClientRect();
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height, false); // CSS sizes the canvas
      camera.aspect = width / height;
      // Tall, narrow screens (phones) need the camera further back.
      camera.position.set(0, 1.4, 9 * Math.max(1, 0.85 / camera.aspect));
      camera.lookAt(0, -0.2, 0);
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const clamp = (value: number): number => Math.max(-1, Math.min(1, value));
    const onMove = (event: PointerEvent): void => {
      if (reduce) return;
      const rect = mount.getBoundingClientRect();
      pointer.tx = clamp(((event.clientX - rect.left) / rect.width - 0.5) * 2);
      pointer.ty = clamp(((event.clientY - rect.top) / rect.height - 0.5) * 2);
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const color = new THREE.Color();
    let join = 0;
    let last = performance.now();
    let raf = 0;

    const frame = (now: number): void => {
      raf = requestAnimationFrame(frame);
      if (document.hidden) return;

      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = reduce ? 0 : now / 1000;
      const { nodes: list, busy: working } = live.current;
      const count = Math.min(list.length, MAX);

      join += ((working ? 1 : 0) - join) * (1 - Math.exp(-dt * 3));
      pointer.x += (pointer.tx - pointer.x) * (1 - Math.exp(-dt * 4));
      pointer.y += (pointer.ty - pointer.y) * (1 - Math.exp(-dt * 4));
      rig.rotation.y = pointer.x * 0.5;
      rig.rotation.x = 0.1 + pointer.y * 0.12;

      items.forEach((item, i) => {
        const on = i < count;
        const filled = on && list[i].filled;
        item.show += ((on ? 1 : 0) - item.show) * (1 - Math.exp(-dt * 6));
        item.glow += ((filled ? 1 : 0.28) - item.glow) * (1 - Math.exp(-dt * 6));

        if (on && item.hex !== list[i].color) {
          item.hex = list[i].color;
          color.set(item.hex);
          item.material.color.copy(color);
          (item.frame.material as THREE.LineBasicMaterial).color.copy(color);
          (item.link.material as THREE.LineBasicMaterial).color.copy(color);
        }

        const angle = (i / Math.max(count, 1)) * Math.PI * 2 + t * 0.2;
        const radius = RING * (1 - join * 0.78) * (filled ? 1 : 1.12);
        item.mesh.position.set(
          Math.cos(angle) * radius,
          Math.sin(t * 0.9 + i * 1.7) * 0.3 + (filled ? 0 : -0.15),
          Math.sin(angle) * radius
        );
        item.mesh.rotation.set(t * 0.5 + i, t * 0.7, 0);
        item.mesh.scale.setScalar(Math.max(0.001, item.show) * (0.8 + item.glow * 0.3));
        item.material.opacity = item.glow;
        (item.frame.material as THREE.LineBasicMaterial).opacity = item.glow;
        (item.link.material as THREE.LineBasicMaterial).opacity = 0.15 + item.glow * 0.55;
        item.mesh.visible = item.show > 0.01;
        item.link.visible = item.mesh.visible;

        const positions = item.link.geometry.attributes.position as THREE.BufferAttribute;
        positions.setXYZ(0, 0, 0, 0);
        positions.setXYZ(1, item.mesh.position.x, item.mesh.position.y, item.mesh.position.z);
        positions.needsUpdate = true;
      });

      core.rotation.set(t * 0.4, t * 0.6, 0);
      core.scale.setScalar(1 + Math.sin(t * 2) * 0.06 + join * 0.3);
      shell.rotation.set(-t * 0.2, -t * 0.3, 0);
      shell.scale.setScalar(1 + join * 0.4);
      dustPoints.rotation.y = t * 0.02;

      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("pointermove", onMove);
      scene.traverse((object) => {
        const target = object as THREE.Mesh;
        target.geometry?.dispose();
        const material = target.material;
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
        else material?.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={mountRef} className="scene" aria-hidden="true" />;
}