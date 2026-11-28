(() => {
  "use strict";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const targets = document.querySelectorAll(
    ".ticker, .section-heading, .feature-card, .privacy-band, .privacy-list > div, .principles .principle-list article, .closing, footer"
  );
  if (reduceMotion || !("IntersectionObserver" in window)) {
    targets.forEach((el) => el.classList.add("is-visible"));
    return;
  }
  targets.forEach((el, index) => {
    el.classList.add("reveal");
    if (el.classList.contains("feature-card")) {
      el.style.setProperty("--reveal-delay", (index % 4) * 75 + "ms");
    }
  });
  const observer = new IntersectionObserver((entries, currentObserver) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      currentObserver.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -35px 0px" });
  targets.forEach((el) => observer.observe(el));
})();