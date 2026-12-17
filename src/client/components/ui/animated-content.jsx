import React, { useEffect, useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function AnimatedContent({
  children,
  container,
  distance = 100,
  direction = "vertical",
  reverse = false,
  duration = 0.8,
  ease = "power3.out",
  initialOpacity = 0,
  animateOpacity = true,
  scale = 1,
  threshold = 0.1,
  delay = 0,
  disappearAfter = 0,
  disappearDuration = 0.5,
  disappearEase = "power3.in",
  onComplete,
  onDisappearanceComplete,
  scrollTrigger = true,
  className = "",
}) {
  const ref = useRef(null);

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      gsap.set(el, { clearProps: "transform,opacity,visibility" });
      onComplete?.();
      return undefined;
    }

    let scrollerTarget =
      container ||
      (typeof document !== "undefined"
        ? document.getElementById("snap-main-container")
        : null) ||
      null;

    if (typeof scrollerTarget === "string" && typeof document !== "undefined") {
      scrollerTarget = document.querySelector(scrollerTarget);
    }

    const axis = direction === "horizontal" ? "x" : "y";
    const offset = reverse ? -distance : distance;
    const startPct = (1 - threshold) * 100;

    let ctx = gsap.context(() => {
      gsap.set(el, {
        [axis]: offset,
        scale,
        opacity: animateOpacity ? initialOpacity : 1,
        visibility: "visible",
      });

      const tl = gsap.timeline({
        paused: scrollTrigger,
        delay,
        onComplete: () => {
          if (disappearAfter > 0) {
            gsap.to(el, {
              [axis]: reverse ? distance : -distance,
              scale: 0.96,
              opacity: animateOpacity ? initialOpacity : 0,
              delay: disappearAfter,
              duration: disappearDuration,
              ease: disappearEase,
              onComplete: () => onDisappearanceComplete?.(),
            });
          } else {
            gsap.set(el, { clearProps: "transform,opacity,visibility" });
          }
          onComplete?.();
        },
      });

      tl.to(el, {
        [axis]: 0,
        scale: 1,
        opacity: 1,
        duration,
        ease,
      });

      if (scrollTrigger) {
        ScrollTrigger.create({
          trigger: el,
          scroller: scrollerTarget || window,
          start: `top ${startPct}%`,
          once: true,
          onEnter: () => tl.play(),
        });
      }
    }, ref);

    return () => {
      ctx.revert();
    };
  }, [
    container,
    distance,
    direction,
    reverse,
    duration,
    ease,
    initialOpacity,
    animateOpacity,
    scale,
    threshold,
    delay,
    disappearAfter,
    disappearDuration,
    disappearEase,
    scrollTrigger,
    onComplete,
    onDisappearanceComplete,
  ]);

  return (
    <div ref={ref} className={className || undefined}>
      {children}
    </div>
  );
}

export default AnimatedContent;
