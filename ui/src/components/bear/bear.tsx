"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type AnimationEvent, type CSSProperties } from "react";
import bearManifest from "./bear-manifest.json";
import styles from "./bear.module.css";

export type BearAnimation = keyof typeof bearManifest;

type BearProps = {
  animation: BearAnimation;
  size?: number;
  still?: boolean;
  onFinish?: () => void;
  className?: string;
};

const labels: Record<BearAnimation, string> = {
  idle: "Nurse bear getting her stethoscope and thermometer ready",
  map: "Nurse bear reading a map",
  clipboard: "Nurse bear writing on a clipboard and handing it to another bear",
};

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

/**
 * Turn the manifest entry of an animation into the CSS custom properties
 * that the sprite rule reads. The build script writes the manifest, so a
 * new frame changes the sheet width, the duration and the steps together.
 */
function spriteVariables(animation: BearAnimation, size: number): CSSProperties {
  const { frames, frameSeconds, loop } = bearManifest[animation];
  return {
    "--bear-size": `${size}px`,
    "--bear-frames": frames,
    "--bear-duration": `${frames * frameSeconds}s`,
    "--bear-iterations": loop ? "infinite" : "1",
  } as CSSProperties;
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
 * Show the nurse bear mascot as a CSS sprite animation. The idle and map
 * animations loop. The clipboard animation plays once, holds the last
 * frame and then calls onFinish. The animation pauses when the bear is
 * off screen. When the user asks for reduced motion, or when still is
 * set, the bear shows the first frame only.
 */
export function Bear({ animation, size = 160, still = false, onFinish, className }: BearProps) {
  const { ref, isOnScreen } = useIsOnScreen<HTMLDivElement>();
  const onFinishRef = useRef(onFinish);

  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  useEffect(() => {
    if (animation === "clipboard" && (still || window.matchMedia(reducedMotionQuery).matches)) {
      onFinishRef.current?.();
    }
  }, [animation, still]);

  function handleAnimationEnd(event: AnimationEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) {
      onFinishRef.current?.();
    }
  }

  const wrapperClassName = [
    styles.wrapper,
    animation === "idle" && !still ? styles.bob : "",
    still ? styles.still : "",
    isOnScreen ? "" : styles.paused,
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div ref={ref} className={wrapperClassName} style={spriteVariables(animation, size)}>
      <div
        role="img"
        aria-label={labels[animation]}
        className={`${styles.sprite} ${styles[animation]}`}
        onAnimationEnd={animation === "clipboard" ? handleAnimationEnd : undefined}
      />
    </div>
  );
}

type BearAvatarProps = {
  size?: number;
};

const smallAvatarMaxSize = 64;

/**
 * Show the nurse bear portrait in a circle. Sizes up to 64 pixels use the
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
