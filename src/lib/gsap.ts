import gsap from "gsap";

export { gsap };

/**
 * Returns true when the user has requested reduced motion or when running on the server.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Animates a numeric counter element smoothly from 0 (or start) to end value using GSAP.
 * Respects prefers-reduced-motion.
 */
export function animateCounter(
  el: HTMLElement | null,
  target: number,
  options?: {
    duration?: number;
    decimals?: number;
    prefix?: string;
    suffix?: string;
    delay?: number;
  }
): gsap.core.Tween | null {
  if (!el) return null;
  const decimals = options?.decimals ?? 0;
  const prefix = options?.prefix ?? "";
  const suffix = options?.suffix ?? "";

  const format = (val: number) =>
    `${prefix}${decimals > 0 ? val.toFixed(decimals) : Math.round(val).toLocaleString("en-US")}${suffix}`;

  if (prefersReducedMotion()) {
    el.textContent = format(target);
    return null;
  }

  const counter = { val: 0 };
  return gsap.to(counter, {
    val: target,
    duration: options?.duration ?? 0.85,
    delay: options?.delay ?? 0,
    ease: "power2.out",
    onUpdate: () => {
      el.textContent = format(counter.val);
    },
    onComplete: () => {
      el.textContent = format(target);
    },
  });
}
