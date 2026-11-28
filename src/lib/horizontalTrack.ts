import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Snap from "lenis/snap";
import { getLenis } from "./smoothScroll";
import { triggerPanelEntranceByElement, checkPanelEntrances } from "./panelAnimations";
import { updateCursorThemeExternal } from "./customCursor";

gsap.registerPlugin(ScrollTrigger);

let activeTrigger: ScrollTrigger | null = null;
let masterTimeline: gsap.core.Timeline | null = null;
let centerGeometry: {
  phase1Dist: number;
  zoomDuration: number;
  totalScroll: number;
  scrollDist: number;
} | null = null;

let headerElement: HTMLElement | null = null;
let panelElements: HTMLElement[] = [];
let activeThemePanel: HTMLElement | null = null;

export function getHorizontalTrigger(): ScrollTrigger | null {
  return activeTrigger;
}

function applyPanelTheme(panel: HTMLElement) {
  if (!headerElement || panel === activeThemePanel) return;
  activeThemePanel = panel;

  const bg = panel.dataset.headerBg || "#000000";
  const text = panel.dataset.headerText || "#ffffff";
  const border = panel.dataset.headerBorder || "#222222";

  headerElement.style.setProperty("--header-bg", bg);
  headerElement.style.setProperty("--header-text", text);
  headerElement.style.setProperty("--header-border", border);
  headerElement.style.color = text;
  headerElement.style.backgroundColor = bg;
  headerElement.style.borderColor = border;

  const isLight = bg.toLowerCase().trim() === "#ffffff" || bg.toLowerCase().trim() === "#fff";
  document.body.dataset.activeLight = isLight ? "true" : "false";
}

export function updateRailTheme() {
  if (!headerElement || !panelElements.length) return;

  const isDesktop = window.innerWidth >= 768;
  const headerRect = headerElement.getBoundingClientRect();
  const triggerPoint = isDesktop
    ? Math.max(0, headerRect.right - 2)
    : Math.max(0, headerRect.bottom - 2);

  for (const panel of panelElements) {
    const rect = panel.getBoundingClientRect();
    const coversPoint = isDesktop
      ? rect.left <= triggerPoint && rect.right > triggerPoint
      : rect.top <= triggerPoint && rect.bottom > triggerPoint;

    if (coversPoint) {
      applyPanelTheme(panel);
      break;
    }
  }
}

const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export function scrollToSection(
  targetId: string,
  options: { duration?: number; immediate?: boolean } = {}
) {

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const {
    duration = prefersReducedMotion ? 0 : 1.05,
    immediate = prefersReducedMotion,
  } = options;
  const cleanId = targetId.replace(/^#/, "");
  const targetEl =
    document.getElementById(cleanId) ||
    document.querySelector<HTMLElement>(`[data-section='${cleanId}']`);

  const lenis = getLenis();
  const trigger = activeTrigger;

  if (!targetEl && cleanId !== "site-top" && cleanId !== "hero") return;

  // Desktop horizontal pin track mode
  if (window.innerWidth >= 768 && trigger) {
    const track = document.querySelector<HTMLElement>("[data-horizontal-track]");
    if (!track) return;

    if (cleanId === "site-top" || cleanId === "hero" || !targetEl) {
      if (immediate) {
        if (masterTimeline) masterTimeline.progress(0);
        window.scrollTo(0, 0);
        lenis?.scrollTo(0, { immediate: true });
        if (panelElements[0]) applyPanelTheme(panelElements[0]);
      } else if (lenis) {
        lenis.scrollTo(0, { duration, easing: easeInOutCubic });
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }

    const panelList = Array.from(track.querySelectorAll<HTMLElement>(".horizontal-panel"));
    const targetIndex = panelList.indexOf(targetEl);
    const targetOffset = targetIndex >= 0 ? targetIndex * window.innerWidth : targetEl.offsetLeft;

    const scrollDist = track.scrollWidth - window.innerWidth;
    let targetScrollY: number;
    let progress: number;

    if (centerGeometry) {
      const { phase1Dist, zoomDuration, totalScroll } = centerGeometry;
      const timelineOffset =
        targetOffset <= phase1Dist ? targetOffset : targetOffset + zoomDuration;

      progress = Math.min(1, Math.max(0, timelineOffset / totalScroll));
      targetScrollY = trigger.start + progress * (trigger.end - trigger.start);
    } else {
      progress = Math.min(1, Math.max(0, targetOffset / scrollDist));
      targetScrollY = trigger.start + progress * (trigger.end - trigger.start);
    }

    if (immediate) {
      if (masterTimeline) {
        masterTimeline.progress(progress);
      }
      window.scrollTo(0, targetScrollY);
      lenis?.scrollTo(targetScrollY, { immediate: true });
      applyPanelTheme(targetEl);
    } else if (lenis) {
      lenis.scrollTo(targetScrollY, { duration, easing: easeInOutCubic });
    } else {
      window.scrollTo({ top: targetScrollY, behavior: "smooth" });
    }
  } else {
    // Mobile vertical mode
    if (cleanId === "site-top" || cleanId === "hero" || !targetEl) {
      if (immediate) {
        window.scrollTo(0, 0);
        lenis?.scrollTo(0, { immediate: true });
      } else if (lenis) {
        lenis.scrollTo(0, { duration, easing: easeInOutCubic });
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }

    const headerEl = document.querySelector<HTMLElement>("[data-intro-header]");
    const headerHeight = headerEl ? headerEl.offsetHeight : 56;

    if (immediate) {
      const top = targetEl.getBoundingClientRect().top + window.scrollY - headerHeight;
      window.scrollTo(0, Math.max(0, top));
      lenis?.scrollTo(Math.max(0, top), { immediate: true });
    } else if (lenis) {
      lenis.scrollTo(targetEl, { offset: -headerHeight, duration, easing: easeInOutCubic });
    } else {
      const top = targetEl.getBoundingClientRect().top + window.scrollY - headerHeight;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
  }
}

function isBlockingOverlayOpen(): boolean {
  const menu = document.getElementById("fullscreen-menu");
  if (menu && menu.getAttribute("aria-hidden") === "false") return true;
  return ["#vertical-archive-view", "#vertical-article-view", "#vertical-project-view"].some((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    return Boolean(el && el.style.display !== "none" && el.getAttribute("aria-hidden") !== "true");
  });
}

export function initHorizontalTrack() {
  const pinContainer = document.querySelector<HTMLElement>("[data-horizontal-pin]");
  const track = document.querySelector<HTMLElement>("[data-horizontal-track]");
  const progressBar = document.querySelector<HTMLElement>("[data-header-scroll-progress]");
  const centerSection = document.querySelector<HTMLElement>("[data-transition-section]");
  const centerMedia = centerSection?.querySelector<HTMLElement>("[data-transition-media]");
  const centerLeftWord = centerSection?.querySelector<HTMLElement>("[data-word-left]");
  const centerRightWord = centerSection?.querySelector<HTMLElement>("[data-word-right]");
  headerElement = document.querySelector<HTMLElement>("[data-intro-header]");
  panelElements = Array.from(document.querySelectorAll<HTMLElement>("[data-horizontal-panel]"));

  if (!pinContainer || !track) return () => {};

  // GPU layer promotion for jitter-free horizontal track translation
  track.style.willChange = "transform";

  // Support direct static panel preview for headless capture and testing
  const urlPanel = new URLSearchParams(window.location.search).get("panel");
  if (urlPanel) {
    const target =
      document.getElementById(urlPanel) ||
      document.querySelector<HTMLElement>(`[data-section='${urlPanel}']`);
    if (target) {
      const panelList = Array.from(track.querySelectorAll<HTMLElement>(".horizontal-panel"));
      const targetIndex = panelList.indexOf(target);
      const offset = targetIndex >= 0 ? targetIndex * window.innerWidth : target.offsetLeft;

      track.style.transform = `translate3d(-${offset}px, 0, 0)`;
      applyPanelTheme(target);
      return () => {};
    }
  }

  let activePanelIdx = 0;
  let visibleDesktopPanels: HTMLElement[] = [];

  const mm = gsap.matchMedia();

  mm.add("(min-width: 768px)", () => {
    const getScrollDistance = () => track.scrollWidth - window.innerWidth;
    visibleDesktopPanels = Array.from(track.querySelectorAll<HTMLElement>(".horizontal-panel"));

    masterTimeline = gsap.timeline({
      defaults: { ease: "none" },
    });

    const scrollDist = getScrollDistance();
    let totalTimelineDist = scrollDist;
    let p1Dist = 0;
    let zDuration = 0;

    if (centerSection && centerMedia && centerLeftWord && centerRightWord) {
      const centerIndex = visibleDesktopPanels.indexOf(centerSection);
      const sectionOffset =
        centerIndex >= 0 ? centerIndex * window.innerWidth : centerSection.offsetLeft;

      const centeredX = -(sectionOffset - (window.innerWidth - centerSection.offsetWidth) / 2);
      p1Dist = Math.max(0, -centeredX);
      const phase3Dist = Math.max(0, scrollDist - p1Dist);
      zDuration = window.innerHeight * 1.1;
      totalTimelineDist = scrollDist + zDuration;

      const mediaW = centerMedia.offsetWidth || 560;
      const mediaH = centerMedia.offsetHeight || 350;
      const fullScreenScale =
        Math.max(window.innerWidth / mediaW, window.innerHeight / mediaH) * 1.15;

      centerGeometry = {
        phase1Dist: p1Dist,
        zoomDuration: zDuration,
        totalScroll: totalTimelineDist,
        scrollDist,
      };

      gsap.set(centerMedia, { scale: 0, opacity: 0, transformOrigin: "center center", force3D: true });
      gsap.set(centerLeftWord, { x: 0, opacity: 1, force3D: true });
      gsap.set(centerRightWord, { x: 0, opacity: 1, force3D: true });

      masterTimeline.fromTo(track, { x: 0 }, { x: centeredX, duration: p1Dist, force3D: true });

      masterTimeline.addLabel("centerPause");
      masterTimeline.fromTo(
        centerMedia,
        { scale: 0, opacity: 0 },
        { scale: fullScreenScale, opacity: 1, duration: zDuration, ease: "power1.inOut", force3D: true },
        "centerPause"
      );
      masterTimeline.fromTo(
        centerLeftWord,
        { x: 0, opacity: 1 },
        { x: -window.innerWidth * 0.75, opacity: 0, duration: zDuration, ease: "power1.inOut", force3D: true },
        "centerPause"
      );
      masterTimeline.fromTo(
        centerRightWord,
        { x: 0, opacity: 1 },
        { x: window.innerWidth * 0.75, opacity: 0, duration: zDuration, ease: "power1.inOut", force3D: true },
        "centerPause"
      );

      masterTimeline.fromTo(track, { x: centeredX }, { x: -scrollDist, duration: phase3Dist, force3D: true });
    } else {
      masterTimeline.fromTo(track, { x: 0 }, { x: () => -getScrollDistance(), force3D: true });
    }

    const syncActivePanelFromProgress = (progress: number) => {
      const timelinePos = progress * totalTimelineDist;
      const horizontalX =
        zDuration > 0
          ? timelinePos <= p1Dist
            ? timelinePos
            : timelinePos <= p1Dist + zDuration
              ? p1Dist
              : timelinePos - zDuration
          : timelinePos;

      const vw = window.innerWidth || 1440;
      const railIdx = Math.min(
        visibleDesktopPanels.length - 1,
        Math.max(0, Math.floor((horizontalX + 62) / vw))
      );
      const centerIdx = Math.min(
        visibleDesktopPanels.length - 1,
        Math.max(0, Math.floor((horizontalX + vw * 0.5) / vw))
      );

      if (visibleDesktopPanels[railIdx] && visibleDesktopPanels[railIdx] !== activeThemePanel) {
        applyPanelTheme(visibleDesktopPanels[railIdx]);
        updateCursorThemeExternal();
      }
      if (visibleDesktopPanels[centerIdx]) {
        activePanelIdx = centerIdx;
        triggerPanelEntranceByElement(visibleDesktopPanels[centerIdx]);
      }
    };

    activeTrigger = ScrollTrigger.create({
      trigger: pinContainer,
      animation: masterTimeline,
      start: "top top",
      end: () => `+=${totalTimelineDist}`,
      pin: true,
      scrub: true,
      invalidateOnRefresh: true,
      onUpdate: (self) => {
        if (progressBar) {
          progressBar.style.transform = `scaleY(${self.progress})`;
        }
        syncActivePanelFromProgress(self.progress);
      },
    });

    if (visibleDesktopPanels[0]) {
      applyPanelTheme(visibleDesktopPanels[0]);
      activePanelIdx = 0;
    }

    const lenis = getLenis();
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let snapInstance: Snap | null = null;
    let removeSnapPoints: Array<() => void> = [];

    const syncSnapPoints = () => {
      removeSnapPoints.forEach((fn) => fn());
      removeSnapPoints = [];
      if (!snapInstance || !activeTrigger) return;

      snapInstance.options.distanceThreshold = Math.round((window.innerWidth || 1440) * 0.42);
      const total = activeTrigger.end - activeTrigger.start;
      for (let idx = 0; idx < visibleDesktopPanels.length; idx++) {
        const targetOffset = idx * window.innerWidth;
        const timelineOffset =
          zDuration > 0 && targetOffset > p1Dist ? targetOffset + zDuration : targetOffset;
        const p =
          totalTimelineDist > 0 ? Math.min(1, Math.max(0, timelineOffset / totalTimelineDist)) : 0;
        removeSnapPoints.push(snapInstance.add(Math.round(activeTrigger.start + p * total)));
      }
    };

    if (lenis && !prefersReducedMotion) {
      snapInstance = new Snap(lenis, {
        type: "proximity",
        distanceThreshold: Math.round((window.innerWidth || 1440) * 0.42),
        debounce: 300,
        lerp: 0.045,
      });
      syncSnapPoints();
      ScrollTrigger.addEventListener("refresh", syncSnapPoints);
    }

    return () => {
      ScrollTrigger.removeEventListener("refresh", syncSnapPoints);
      removeSnapPoints.forEach((fn) => fn());
      removeSnapPoints = [];
      snapInstance?.destroy();
      snapInstance = null;
    };
  });

  // Desktop ArrowLeft / ArrowRight chapter navigation
  const onDesktopKeydown = (e: KeyboardEvent) => {
    if (window.innerWidth < 768 || isBlockingOverlayOpen()) return;
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;

    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
      return;
    }

    const panels = visibleDesktopPanels.length ? visibleDesktopPanels : panelElements;
    if (!panels.length) return;

    const nextIdx =
      e.key === "ArrowRight"
        ? Math.min(panels.length - 1, activePanelIdx + 1)
        : Math.max(0, activePanelIdx - 1);

    if (nextIdx !== activePanelIdx) {
      e.preventDefault();
      const targetPanel = panels[nextIdx];
      const targetKey = targetPanel.id || targetPanel.dataset.section || "hero";
      scrollToSection(targetKey, { duration: 0.85 });
    }
  };
  window.addEventListener("keydown", onDesktopKeydown);

  // Ensure keyboard Tab into off-screen panels scrolls the horizontal track to keep focus visible
  const onPanelFocusIn = (e: FocusEvent) => {
    if (window.innerWidth < 768 || isBlockingOverlayOpen()) return;
    const panel = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-horizontal-panel]");
    if (!panel) return;
    const idx = visibleDesktopPanels.indexOf(panel);
    if (idx !== -1 && idx !== activePanelIdx) {
      const targetKey = panel.id || panel.dataset.section || "hero";
      scrollToSection(targetKey, { duration: 0.55 });
    }
  };
  track.addEventListener("focusin", onPanelFocusIn);

  // Mobile real-time scroll progress tracking
  const updateMobileProgress = () => {
    if (window.innerWidth < 768 && progressBar) {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const progress = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
      progressBar.style.transform = `scaleX(${progress})`;
      checkPanelEntrances();
    }
  };
  window.addEventListener("scroll", updateMobileProgress, { passive: true });
  window.addEventListener("resize", updateMobileProgress, { passive: true });
  updateMobileProgress();

  return () => {
    window.removeEventListener("keydown", onDesktopKeydown);
    track.removeEventListener("focusin", onPanelFocusIn);
    window.removeEventListener("scroll", updateMobileProgress);
    window.removeEventListener("resize", updateMobileProgress);
    activeTrigger?.kill();
    activeTrigger = null;
    masterTimeline?.kill();
    masterTimeline = null;
    centerGeometry = null;
    activeThemePanel = null;
    mm.revert();
  };
}
