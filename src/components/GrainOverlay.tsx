import { useEffect, useRef } from "react";

/**
 * GrainOverlay — a fixed, pointer-events-none canvas that paints animated
 * monochrome film grain across the whole viewport. Reinforces the CRT/analog
 * feel without affecting layout. Respects prefers-reduced-motion.
 */
export function GrainOverlay({
  opacity = 0.06,
  fps = 18,
}: {
  opacity?: number;
  fps?: number;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Lower-res buffer scaled up = chunkier, cheaper grain.
    const SCALE = 2;
    let w = 0;
    let h = 0;

    const resize = () => {
      w = Math.ceil(window.innerWidth / SCALE);
      h = Math.ceil(window.innerHeight / SCALE);
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = "100vw";
      canvas.style.height = "100vh";
    };

    const paint = () => {
      const img = ctx.createImageData(w, h);
      const data = img.data;
      for (let i = 0; i < data.length; i += 4) {
        const v = (Math.random() * 255) | 0;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        // alpha modulated by requested opacity
        data[i + 3] = (Math.random() * 255 * opacity) | 0;
      }
      ctx.putImageData(img, 0, 0);
    };

    resize();
    paint();
    window.addEventListener("resize", resize);

    let raf = 0;
    let last = 0;
    const interval = 1000 / fps;
    const loop = (now: number) => {
      if (now - last >= interval) {
        paint();
        last = now;
      }
      raf = requestAnimationFrame(loop);
    };
    if (!reduced) raf = requestAnimationFrame(loop);

    return () => {
      window.removeEventListener("resize", resize);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [opacity, fps]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-[55] mix-blend-overlay"
      style={{ imageRendering: "pixelated" }}
    />
  );
}
