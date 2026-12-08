"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import bearManifest from "./bear-manifest.json";
import styles from "./bear.module.css";
import { useFrameIndex } from "./use-frame-index";

export type BearAnimation = keyof typeof bearManifest;

type BearProps = {
  animation: BearAnimation;
  size?: number;
  onFinish?: () => void;
  className?: string;
};

const labels: Record<BearAnimation, string> = {
  idle: "Cubby getting her stethoscope and thermometer ready",
  map: "Cubby reading a map",
  clipboard: "Cubby writing on a clipboard and handing it to another bear",
};

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

/**
 * Turn the manifest entry of an animation into the CSS custom properties
 * that the frame layers read. The build script writes the manifest, so a
 * new frame changes the sheet width and the frame count together.
 */
function frameVariables(animation: BearAnimation, size: number): CSSProperties {
  return {
    "--bear-size": `${size}px`,
    "--bear-frames": bearManifest[animation].frames,
  } as CSSProperties;
}

function framePosition(index: number, frames: number): CSSProperties {
  const percent = frames > 1 ? (index / (frames - 1)) * 100 : 0;
  return { backgroundPosition: `${percent}% 0` };
}

function subscribeToReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia(reducedMotionQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia(reducedMotionQuery).matches,
    () => false,
  );
}

function useIsOnScreen<T extends Element>() {
  const ref = useRef<T>(null);
  const [isOnScreen, setIsOnScreen] = useState(true);

  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setIsOnScreen(entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return { ref, isOnScreen };
}

/**
 * Show Cubby, the nurse bear mascot, as a frame animation. Each frame is
 * a layer cut from the sprite sheet, and the next frame fades in while
 * the last one fades out, so the bear moves from pose to pose without a
 * hard cut. The idle and map animations loop. The clipboard animation
 * plays once, holds the last frame and then calls onFinish. The clock
 * waits while the bear is off screen. When the user asks for reduced
 * motion, the bear shows the first frame only.
 */
export function Bear({ animation, size = 160, onFinish, className }: BearProps) {
  const { ref, isOnScreen } = useIsOnScreen<HTMLDivElement>();
  const reduced = usePrefersReducedMotion();
  const { frames, frameSeconds, loop } = bearManifest[animation];
  const onFinishRef = useRef(onFinish);

  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  useEffect(() => {
    if (animation === "clipboard" && reduced) {
      onFinishRef.current?.();
    }
  }, [animation, reduced]);

  const index = useFrameIndex({
    frames,
    frameMs: frameSeconds * 1000,
    loop,
    running: isOnScreen && !reduced,
    onFinish,
  });

  const wrapperClassName = [
    styles.wrapper,
    animation === "idle" ? styles.bob : "",
    isOnScreen ? "" : styles.paused,
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div ref={ref} className={wrapperClassName} style={frameVariables(animation, size)}>
      <div role="img" aria-label={labels[animation]} className={styles.stage}>
        {Array.from({ length: frames }, (_, frame) => (
          <div
            key={frame}
            className={`${styles.frame} ${styles[animation]} ${frame === index ? styles.frameShown : ""}`}
            style={framePosition(frame, frames)}
          />
        ))}
      </div>
    </div>
  );
}

type BearAvatarProps = {
  size?: number;
};

const smallAvatarMaxSize = 64;

/**
 * Show the portrait of Cubby in a circle. Sizes up to 64 pixels use the
 * 128 pixel file, so the image stays sharp on screens with a pixel ratio
 * of 2. Larger sizes use the 256 pixel file.
 */
export function BearAvatar({ size = 36 }: BearAvatarProps) {
  const fileSize = size <= smallAvatarMaxSize ? 128 : 256;
  return (
    <Image
      src={`/bear/portrait-${fileSize}.webp`}
      alt=""
      width={size}
      height={size}
      unoptimized
      className={styles.avatar}
    />
  );
}
