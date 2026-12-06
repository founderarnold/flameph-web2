/**
 * How to scroll back to the top: smoothly, unless the phone or computer asks for less motion (Settings > Accessibility >
 * Reduce motion). Then the page jumps at once (WCAG 2.3.3, navigation Phase 9).
 */
export const scrollBehavior = (): ScrollBehavior =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
