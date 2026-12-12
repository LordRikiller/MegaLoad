import { useEffect, useRef, useState } from "react";
import {
  AmbientLight,
  Box3,
  Vector3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  WebGLRenderer,
  type Material,
} from "three";
import { headPosition, loadManifest, loadPosedMesh, styleUnderHelmet, textureUrl, type AvatarArmor, type PosedMesh } from "../lib/avatar/pack";
import { debugWarn } from "../lib/debug";
import { cn } from "../lib/utils";

/**
 * The character drawn from the game's own body / hair / beard meshes (see lib/avatar/pack.ts),
 * tinted exactly the way PlayerMaterial / PlayerHair tint them: skin texture x skin colour with the
 * chest / legs layers on top, greyscale hair texture x hair colour. Equipped armour is attached the way
 * VisEquipment does it: its meshes on the same skeleton, chest / legs items repainting the body's
 * layers, and a helmet hiding or swapping the hair and beard. Nothing is captured from the game.
 */
export function PlayerAvatar({
  model,
  hair,
  beard,
  skinColor,
  hairColor,
  framing = "bust",
  equipment = [],
  className,
  label,
}: {
  model: number;
  hair: string;
  beard: string;
  skinColor: [number, number, number];
  hairColor: [number, number, number];
  framing?: "bust" | "full";
  /** Prefab names of the items worn (helmet, chest, legs, cape, utility); anything else is ignored. */
  equipment?: string[];
  className?: string;
  label?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const yawRef = useRef(framing === "bust" ? -0.32 : -0.22);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let renderer: WebGLRenderer | null = null;
    const disposables: { dispose(): void }[] = [];
    let cleanupPointer = () => {};
    let ro: ResizeObserver | null = null;

    (async () => {
      const man = await loadManifest();
      const sex = model === 1 ? "f" : "m";
      const worn: AvatarArmor[] = [];
      const seen = new Set<string>();
      for (const id of equipment) {
        const a = man.armor?.[id];
        if (a && !seen.has(a.slot)) { seen.add(a.slot); worn.push(a); }
      }
      const helmet = worn.find((a) => a.slot === "helmet");
      const hairKey = styleUnderHelmet(man, hair, helmet?.hideHair);
      const beardKey = sex === "m" ? styleUnderHelmet(man, beard, helmet?.hideBeard) : "";
      const chestLayer = worn.find((a) => a.chestTex)?.chestTex;
      const legsLayer = worn.find((a) => a.legsTex)?.legsTex;
      const keys = [`body_${sex}`, hairKey, beardKey, ...worn.flatMap((a) => a.meshes)].filter(Boolean);
      const meshes = (await Promise.all(keys.map((k) => loadPosedMesh(k)))).filter(Boolean) as PosedMesh[];
      const head = await headPosition();
      if (disposed || !meshes.length) return;

      renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
      renderer.outputColorSpace = SRGBColorSpace;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      renderer.domElement.style.display = "block";
      host.appendChild(renderer.domElement);

      const scene = new Scene();
      const loader = new TextureLoader();
      const tex = (name: string): Texture => {
        const t = loader.load(textureUrl(name), () => draw());
        t.colorSpace = SRGBColorSpace;
        t.anisotropy = 4;
        disposables.push(t);
        return t;
      };
      const tint = (c: [number, number, number]) => new Color().setRGB(
        Math.min(1, Math.max(0, c[0])), Math.min(1, Math.max(0, c[1])), Math.min(1, Math.max(0, c[2])), SRGBColorSpace);

      const hairTex = tex("Hair_01_bw.png");
      const hairMat = new MeshLambertMaterial({ map: hairTex, color: tint(hairColor), alphaTest: 0.45, side: DoubleSide });
      disposables.push(hairMat);

      // Unity is left-handed: mirror X so the parting / braids sit on the correct side, and lay the
      // Z-up mesh space on three's Y-up axes (front -Y -> +Z, toward the camera). 100x = metres.
      const rig = new Group();
      rig.rotation.x = -Math.PI / 2;
      rig.scale.set(-100, 100, 100);
      const turn = new Group();
      turn.add(rig);
      scene.add(turn);

      for (const pm of meshes) {
        const g = new BufferGeometry();
        g.setAttribute("position", new BufferAttribute(pm.positions, 3));
        g.setAttribute("normal", new BufferAttribute(pm.normals, 3));
        g.setAttribute("uv", new BufferAttribute(pm.uvs, 2));
        g.setIndex(new BufferAttribute(pm.indices, 1));
        disposables.push(g);
        const isBody = pm.key.startsWith("body_");
        if (pm.key.startsWith("arm_")) {
          // Armour: each submesh with its own texture, alpha cutout and _Color tint.
          const mats: Material[] = [];
          g.clearGroups();
          pm.info.groups.forEach((grp, gi) => {
            g.addGroup(grp.start, grp.count, gi);
            const m = new MeshLambertMaterial({
              map: grp.texture ? tex(grp.texture) : null,
              color: grp.color ? new Color().setRGB(grp.color[0], grp.color[1], grp.color[2], SRGBColorSpace) : 0xffffff,
              alphaTest: grp.cutout ? 0.4 : 0, side: DoubleSide,
            });
            disposables.push(m);
            mats.push(m);
          });
          rig.add(new Mesh(g, mats));
          continue;
        }
        if (!isBody) {
          rig.add(new Mesh(g, hairMat));
          continue;
        }
        const skinMat = new MeshLambertMaterial({ map: tex(pm.info.texture.skin!), color: tint(skinColor), side: DoubleSide });
        disposables.push(skinMat);
        const mats: Material[] = [];
        g.clearGroups();
        pm.info.groups.forEach((grp, gi) => {
          g.addGroup(grp.start, grp.count, gi);
          mats.push(grp.material === "skin" ? skinMat : hairMat);
        });
        rig.add(new Mesh(g, mats));
        // The shader's _ChestTex then _LegsTex, alpha-blended over the skin: underwear by default,
        // the equipped chest / legs item's m_armorMaterial layer when one is worn.
        const layers = [chestLayer ?? pm.info.texture.chest, legsLayer ?? pm.info.texture.legs].filter(Boolean) as string[];
        layers.forEach((layer, li) => {
          const lm = new MeshLambertMaterial({
            map: tex(layer), transparent: true, alphaTest: 0.35, side: DoubleSide,
            polygonOffset: true, polygonOffsetFactor: -1 - li, polygonOffsetUnits: -1 - li, depthWrite: false,
          });
          const og = g.clone();
          og.clearGroups();
          pm.info.groups.forEach((grp) => { if (grp.material === "skin") og.addGroup(grp.start, grp.count, 0); });
          disposables.push(lm, og);
          const overlay = new Mesh(og, [lm]);
          overlay.renderOrder = 1 + li;
          rig.add(overlay);
        });
      }

      scene.add(new HemisphereLight(0xdfe6ff, 0x3a2a1c, 1.25));
      scene.add(new AmbientLight(0xffffff, 0.25));
      const key = new DirectionalLight(0xfff1de, 2.1);
      key.position.set(-1.6, 2.4, 2.6);
      scene.add(key);
      const rim = new DirectionalLight(0x9fc4ff, 0.9);
      rim.position.set(2.2, 1.6, -2.4);
      scene.add(rim);

      turn.rotation.y = 0;
      turn.updateMatrixWorld(true);
      const fullBox = new Box3().setFromObject(turn, true);
      if (fullBox.isEmpty()) fullBox.set(new Vector3(-0.5, 0, -0.3), new Vector3(0.5, 2.05, 0.3));
      // Head in world space: mesh-space (x, y, z) -> (-100x, 100z, -100y) after the rig transform.
      const hx = -head[0] * 100, hy = head[2] * 100;
      const camera = new PerspectiveCamera(framing === "bust" ? 20 : 24, 1, 0.05, 50);
      const place = () => {
        const w = host.clientWidth || 1, h = host.clientHeight || 1;
        renderer!.setSize(w, h, false);
        camera.aspect = w / h;
        if (framing === "bust") {
          // Head bone sits at the base of the skull: frame upper chest to the top of the hair.
          const cy = hy + 0.06;
          const dist = 0.8 / Math.tan((camera.fov * Math.PI) / 360) / 2;
          camera.position.set(hx, cy + 0.05, dist);
          camera.lookAt(hx, cy, 0);
        } else {
          // Fit whatever is worn (antlers, tall helmets, capes) rather than a fixed body height.
          const height = Math.max(2.05, fullBox.max.y - Math.min(0, fullBox.min.y)) * 1.04;
          const width = Math.max(0.9, fullBox.max.x - fullBox.min.x) * 1.08;
          const fit = Math.max(height, width / camera.aspect);
          const cy = (Math.max(fullBox.max.y, 2.05) + Math.min(0, fullBox.min.y)) / 2;
          const dist = fit / 2 / Math.tan((camera.fov * Math.PI) / 360) + 0.3;
          camera.position.set(0, cy + 0.02, dist);
          camera.lookAt(0, cy, 0);
        }
        camera.updateProjectionMatrix();
      };
      function draw() {
        if (!renderer || disposed) return;
        turn.rotation.y = yawRef.current;
        renderer.render(scene, camera);
      }
      place();
      draw();
      ro = new ResizeObserver(() => { place(); draw(); });
      ro.observe(host);

      // Drag to turn the character.
      let dragX: number | null = null;
      const el = renderer.domElement;
      const down = (e: PointerEvent) => { dragX = e.clientX; el.setPointerCapture(e.pointerId); };
      const move = (e: PointerEvent) => {
        if (dragX === null) return;
        yawRef.current += (e.clientX - dragX) * 0.012;
        dragX = e.clientX;
        draw();
      };
      const up = () => { dragX = null; };
      el.addEventListener("pointerdown", down);
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
      el.style.cursor = "grab";
      cleanupPointer = () => {
        el.removeEventListener("pointerdown", down);
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
      };
    })().catch((e) => {
      debugWarn("PlayerAvatar failed", e);
      if (!disposed) setFailed(true);
    });

    return () => {
      disposed = true;
      cleanupPointer();
      ro?.disconnect();
      disposables.forEach((d) => d.dispose());
      if (renderer) {
        renderer.dispose();
        renderer.domElement.remove();
      }
    };
  }, [model, hair, beard, skinColor[0], skinColor[1], skinColor[2], hairColor[0], hairColor[1], hairColor[2], framing, equipment.join("|")]);

  return (
    <div
      ref={hostRef}
      role="img"
      aria-label={label ?? "Character"}
      className={cn("relative overflow-hidden", className)}
      title="Drag to turn"
    >
      {failed && (
        <div className="absolute inset-0 flex items-center justify-center text-[11px] text-zinc-500">Avatar unavailable</div>
      )}
    </div>
  );
}
