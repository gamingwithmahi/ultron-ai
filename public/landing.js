(() => {
  "use strict";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Lightweight canvas Matrix rain: decorative only, no network or data collection.
  const rainCanvas = document.getElementById("matrix-rain");
  if (rainCanvas && !reduceMotion) {
    const ctx = rainCanvas.getContext("2d", { alpha: true });
    if (ctx) {
      const glyphs = "01アイウエオカキクケコサシスセソタチツテトナニヌネノABCDEFGHIJKLMNOPQRSTUVWXYZ{}[]<>/\\=+-_*";
      let width = 0, height = 0, columns = [], frame = 0, raf = 0;
      const cell = () => window.innerWidth < 620 ? 21 : 18;
      const resize = () => {
        const ratio = Math.min(window.devicePixelRatio || 1, 1.25);
        width = window.innerWidth; height = window.innerHeight;
        rainCanvas.width = Math.floor(width * ratio);
        rainCanvas.height = Math.floor(height * ratio);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        const count = Math.ceil(width / cell());
        columns = Array.from({ length: count }, () => ({
          y: Math.random() * (height / cell()),
          speed: 0.35 + Math.random() * 1.15,
          length: 5 + Math.floor(Math.random() * 13)
        }));
      };
      const draw = () => {
        ctx.fillStyle = "rgba(3, 9, 6, 0.105)";
        ctx.fillRect(0, 0, width, height);
        ctx.font = (window.innerWidth < 620 ? "10px" : "11px") + " monospace";
        const step = cell();
        columns.forEach((stream, index) => {
          const x = index * step;
          const headY = stream.y * step;
          for (let tail = stream.length; tail >= 0; tail--) {
            const y = headY - tail * step;
            if (y < 0 || y > height) continue;
            const char = glyphs[Math.floor(Math.random() * glyphs.length)];
            const fade = 1 - tail / (stream.length + 1);
            ctx.fillStyle = tail === 0 ? "rgba(190,255,205,0.95)" : "rgba(38,255,105," + (0.12 + fade * 0.52) + ")";
            ctx.fillText(char, x, y);
          }
          stream.y += stream.speed;
          if (headY - stream.length * step > height || Math.random() > 0.9992) {
            stream.y = -Math.random() * 24;
            stream.speed = 0.35 + Math.random() * 1.15;
            stream.length = 5 + Math.floor(Math.random() * 13);
          }
        });
        frame++;
        raf = window.requestAnimationFrame(draw);
      };
      const stop = () => { if (raf) window.cancelAnimationFrame(raf); raf = 0; };
      const start = () => { if (!raf && !document.hidden) draw(); };
      resize();
      start();
      window.addEventListener("resize", resize, { passive: true });
      document.addEventListener("visibilitychange", () => document.hidden ? stop() : start());
    }
  }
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