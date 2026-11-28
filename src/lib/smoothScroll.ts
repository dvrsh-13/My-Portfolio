import gsap from "gsap";
import Lenis from "lenis";
import { ScrollTrigger } from "gsap/ScrollTrigger";

let lenisInstance: Lenis | null = null;
let isScrollLocked = false;
let tickerCallback: ((time: number) => void) | null = null;
let refreshHandler: (() => void) | null = null;

export function initSmoothScroll(startLocked = false): Lenis {
  if (tickerCallback) {
    gsap.ticker.remove(tickerCallback);
    tickerCallback = null;
  }
  if (refreshHandler) {
    ScrollTrigger.removeEventListener("refresh", refreshHandler);
    refreshHandler = null;
  }
  if (lenisInstance) {
    lenisInstance.destroy();
  }

  isScrollLocked = startLocked;

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  lenisInstance = new Lenis({
    lerp: prefersReducedMotion ? 1 : 0.1,
    orientation: "vertical",
    gestureOrientation: "vertical",
    smoothWheel: !prefersReducedMotion,
    wheelMultiplier: 1.0,
    touchMultiplier: 1.25,
    prevent: (node) => {
      const el = node instanceof Element ? node : (node as Node)?.parentElement;
      return Boolean(el?.closest?.("[data-lenis-prevent]"));
    },
  });

  // Keep GSAP ScrollTrigger in sync with Lenis virtual scroll on a single RAF ticker
  lenisInstance.on("scroll", ScrollTrigger.update);

  refreshHandler = () => {
    lenisInstance?.resize();
  };
  ScrollTrigger.addEventListener("refresh", refreshHandler);

  tickerCallback = (time: number) => {
    lenisInstance?.raf(time * 1000);
  };
  gsap.ticker.add(tickerCallback);
  gsap.ticker.lagSmoothing(0);

  if (isScrollLocked) {
    lenisInstance.stop();
  }

  return lenisInstance;
}

export function lockScroll(locked: boolean) {
  isScrollLocked = locked;
  if (!lenisInstance) return;

  if (locked) {
    lenisInstance.stop();
    document.documentElement.classList.add("lenis-stopped");
  } else {
    lenisInstance.start();
    document.documentElement.classList.remove("lenis-stopped");
  }
}

export function getLenis(): Lenis | null {
  return lenisInstance;
}
