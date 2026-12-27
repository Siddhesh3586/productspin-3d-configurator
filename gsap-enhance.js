/* ProductSpin GSAP layer — "spec-sheet slide" personality:
   stage settles like a product placed on the turntable, rail blocks slide
   in from the right like spec sheets, ticket stamps down last.
   No-op without GSAP / with reduced motion. Never hides content. */
(function () {
  "use strict";
  if (!window.gsap) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var gsap = window.gsap;
  if (window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);

  gsap.from(".stage-head > div", { y: 26, opacity: 0, duration: 0.7, ease: "power3.out" });
  gsap.from(".angle-readout", { x: 24, opacity: 0, duration: 0.7, delay: 0.1, ease: "power3.out" });
  gsap.from(".product-tab", { y: 16, opacity: 0, duration: 0.5, stagger: 0.08, delay: 0.15, ease: "back.out(1.7)" });
  gsap.from(".stage", { y: 34, scale: 0.985, opacity: 0, duration: 0.85, delay: 0.2, ease: "power3.out" });
  gsap.from(".stage-controls > *", { y: 14, opacity: 0, duration: 0.45, stagger: 0.06, delay: 0.45, ease: "power2.out" });
  gsap.from(".spec-cell", { y: 18, opacity: 0, duration: 0.5, stagger: 0.07, delay: 0.55, ease: "back.out(1.6)" });

  gsap.utils.toArray(".rail-block").forEach(function (block, i) {
    gsap.from(block, {
      x: 42, opacity: 0, duration: 0.65, delay: 0.25 + i * 0.09, ease: "power3.out",
      scrollTrigger: window.ScrollTrigger ? { trigger: block, start: "top 92%" } : undefined
    });
  });
  gsap.from(".ticket", {
    y: -22, rotation: -1.4, opacity: 0, duration: 0.6, delay: 0.85, ease: "back.out(2.2)",
    scrollTrigger: window.ScrollTrigger ? { trigger: ".ticket", start: "top 94%" } : undefined
  });
})();
