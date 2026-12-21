import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import type { SceneSpec } from "@/lib/sceneSpec";
import { drawCaptions } from "@/lib/render/captions";
import { createSceneRuntime, type SceneRuntime } from "@/lib/render/scene";

const DEG = Math.PI / 180;

/** Live preview: the same renderAt(t) as the MP4 render; t comes from the playhead, never from a clock here. */
export function ScenePreview({
  spec,
  timeRef,
  orbit,
  children,
}: {
  spec: SceneSpec;
  timeRef: MutableRefObject<() => number>;
  orbit: boolean;
  children?: React.ReactNode;
}) {
  const runtime = useMemo(() => createSceneRuntime(spec), [spec]);
  useEffect(() => () => runtime.dispose(), [runtime]);
  const overlay = useRef<HTMLCanvasElement>(null);

  return (
    <div className="relative size-full">
      <Canvas
        shadows
        dpr={[1, 1.5]}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        className="absolute inset-0"
        aria-label="Preview animasi"
      >
        <Stage runtime={runtime} spec={spec} timeRef={timeRef} orbit={orbit} overlay={overlay} />
      </Canvas>
      <canvas
        ref={overlay}
        className="pointer-events-none absolute inset-0 size-full"
        aria-hidden
      />
      {children}
    </div>
  );
}

function Stage({
  runtime,
  spec,
  timeRef,
  orbit,
  overlay,
}: {
  runtime: SceneRuntime;
  spec: SceneSpec;
  timeRef: MutableRefObject<() => number>;
  orbit: boolean;
  overlay: React.RefObject<HTMLCanvasElement | null>;
}) {
  const set = useThree((s) => s.set);
  const scene = useThree((s) => s.scene);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);

  useLayoutEffect(() => {
    set({ camera: runtime.camera });
    scene.background = runtime.scene.background;
    scene.fog = runtime.scene.fog;
    scene.add(runtime.root);
    runtime.renderAt(timeRef.current());
    return () => {
      scene.remove(runtime.root);
    };
  }, [runtime, scene, set, timeRef]);

  useEffect(() => {
    const c = overlay.current;
    if (!c) return;
    c.width = Math.round(size.width * dpr);
    c.height = Math.round(size.height * dpr);
  }, [overlay, size.width, size.height, dpr]);

  useFrame(() => {
    const t = timeRef.current();
    runtime.renderAt(t, { camera: !orbit });
    const c = overlay.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    drawCaptions(ctx, spec, t, c.width, c.height, runtime.faceRects());
  });

  // Free orbit is off by default; when on, the vertical angle stays between 5° and 35° above the floor.
  return orbit ? (
    <OrbitControls
      camera={runtime.camera}
      target={[0, 2.5, 0]}
      enablePan={false}
      minPolarAngle={(90 - 35) * DEG}
      maxPolarAngle={(90 - 5) * DEG}
      minDistance={6}
      maxDistance={45}
    />
  ) : null;
}
