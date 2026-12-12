(function () {
  "use strict";

  const prefersReducedMotion =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const isFinePointer =
    window.matchMedia && window.matchMedia("(pointer: fine)").matches;

  /* 1. Top Scroll Progress Bar & Back-to-top Button */
  function initScrollChrome() {
    const progressWrap = document.createElement("div");
    progressWrap.className = "sc-scroll-progress";
    progressWrap.setAttribute("aria-hidden", "true");
    const progressBar = document.createElement("div");
    progressBar.className = "sc-scroll-progress-bar";
    progressWrap.appendChild(progressBar);
    document.body.appendChild(progressWrap);

    const backToTop = document.createElement("button");
    backToTop.type = "button";
    backToTop.className = "sc-back-to-top";
    backToTop.setAttribute("aria-label", "Lên đầu trang");
    backToTop.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>';
    backToTop.addEventListener("click", () => {
      window.scrollTo({
        top: 0,
        behavior: prefersReducedMotion ? "auto" : "smooth"
      });
    });
    document.body.appendChild(backToTop);

    let ticking = false;
    function updateScroll() {
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      const percent = docHeight > 0 ? Math.min(100, (scrollTop / docHeight) * 100) : 0;
      progressBar.style.width = percent.toFixed(2) + "%";
      backToTop.classList.toggle("show", scrollTop > 280);
      ticking = false;
    }

    window.addEventListener(
      "scroll",
      () => {
        if (!ticking) {
          window.requestAnimationFrame(updateScroll);
          ticking = true;
        }
      },
      { passive: true }
    );
    updateScroll();
  }

  /* 2. Scroll Reveal (hỗ trợ cả phần tử render động qua API) */
  const REVEAL_SELECTORS = [
    ".hero",
    ".event-hero",
    ".community-hero",
    ".group-intro-panel",
    ".group-value",
    ".home-featured-members",
    ".home-feature-card",
    ".home-link-card",
    ".join-card",
    ".rules-page-heading",
    ".rule-card",
    ".event-toolbar-card",
    ".event-card",
    ".notification-card",
    ".notif-card",
    ".profile-card",
    ".account-info",
    ".bio-card",
    ".session-card",
    ".account-card",
    ".member-row"
  ].join(",");

  let revealObserver = null;

  function registerRevealElements(root) {
    if (prefersReducedMotion || !("IntersectionObserver" in window)) return;
    const scope = root && root.querySelectorAll ? root : document;
    const candidates = Array.from(scope.querySelectorAll(REVEAL_SELECTORS));

    if (
      root &&
      root.nodeType === 1 &&
      root.matches &&
      root.matches(REVEAL_SELECTORS)
    ) {
      candidates.unshift(root);
    }

    const parentCountMap = new Map();

    candidates.forEach((el) => {
      if (el.dataset.scRevealInit === "1") return;
      // Bỏ qua các thẻ bên trong modal hoặc thẻ xoay 3D riêng
      if (el.closest(".modal-backdrop") || el.closest(".member-card")) return;

      el.dataset.scRevealInit = "1";
      const parent = el.parentElement;
      const idx = parentCountMap.get(parent) || 0;
      parentCountMap.set(parent, idx + 1);

      const delay = Math.min(idx * 65, 360);
      el.style.setProperty("--sc-delay", delay + "ms");
      el.classList.add("sc-reveal");
      revealObserver.observe(el);
    });
  }

  function initScrollReveal() {
    if (prefersReducedMotion || !("IntersectionObserver" in window)) return;

    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -30px 0px" }
    );

    registerRevealElements(document);

    const content = document.querySelector(".content");
    if (content && "MutationObserver" in window) {
      const mo = new MutationObserver((mutations) => {
        mutations.forEach((m) => {
          m.addedNodes.forEach((node) => {
            if (node.nodeType === 1) {
              registerRevealElements(node);
              attachSpotlightToScope(node);
            }
          });
        });
      });
      mo.observe(content, { childList: true, subtree: true });
    }
  }

  /* 3. Button Click Ripple */
  function initButtonRipples() {
    if (prefersReducedMotion) return;

    document.addEventListener("click", (event) => {
      const btn = event.target.closest(
        ".primary-button, .secondary-button, .join-button"
      );
      if (!btn || btn.disabled) return;

      const rect = btn.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height);
      const ripple = document.createElement("span");
      ripple.className = "sc-ripple";
      ripple.style.width = size + "px";
      ripple.style.height = size + "px";
      ripple.style.left = event.clientX - rect.left - size / 2 + "px";
      ripple.style.top = event.clientY - rect.top - size / 2 + "px";

      btn.appendChild(ripple);
      ripple.addEventListener("animationend", () => ripple.remove());
    });
  }

  /* 4. Interactive Warm Spotlight on Cards */
  const SPOTLIGHT_SELECTORS = [
    ".home-link-card",
    ".join-card",
    ".group-value",
    ".member-highlight-card",
    ".rule-card",
    ".event-card",
    ".notification-card",
    ".notif-card",
    ".profile-card"
  ].join(",");

  function bindSpotlight(card) {
    if (card.dataset.scSpotlightInit === "1") return;
    if (card.closest(".member-card")) return;

    card.dataset.scSpotlightInit = "1";
    card.classList.add("sc-spotlight-card");

    card.addEventListener("pointermove", (e) => {
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      card.style.setProperty("--sc-mx", x + "px");
      card.style.setProperty("--sc-my", y + "px");
    });
  }

  function attachSpotlightToScope(root) {
    if (prefersReducedMotion || !isFinePointer) return;
    const scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll(SPOTLIGHT_SELECTORS).forEach(bindSpotlight);
    if (
      root &&
      root.nodeType === 1 &&
      root.matches &&
      root.matches(SPOTLIGHT_SELECTORS)
    ) {
      bindSpotlight(root);
    }
  }

  /* 5. Hero Ambient Particles & Subtle Parallax */
  function initHeroEffects() {
    if (prefersReducedMotion) return;

    const heroes = document.querySelectorAll(
      ".hero, .event-hero, .community-hero"
    );

    heroes.forEach((hero) => {
      if (hero.querySelector(".sc-hero-particles")) return;
      const layer = document.createElement("div");
      layer.className = "sc-hero-particles";
      layer.setAttribute("aria-hidden", "true");

      const specs = [
        { left: "12%", top: "24%", size: 12, dur: 6.5, delay: 0.2, dx: 14, op: 0.45 },
        { left: "28%", top: "74%", size: 16, dur: 7.8, delay: 1.4, dx: -16, op: 0.35 },
        { left: "48%", top: "18%", size: 10, dur: 5.9, delay: 0.9, dx: 12, op: 0.42 },
        { left: "66%", top: "78%", size: 14, dur: 7.2, delay: 2.1, dx: -12, op: 0.38 },
        { left: "82%", top: "26%", size: 18, dur: 8.4, delay: 0.6, dx: 18, op: 0.32 },
        { left: "90%", top: "66%", size: 11, dur: 6.2, delay: 1.8, dx: -10, op: 0.44 }
      ];

      specs.forEach((s) => {
        const dot = document.createElement("span");
        dot.className = "sc-particle";
        dot.style.left = s.left;
        dot.style.top = s.top;
        dot.style.width = s.size + "px";
        dot.style.height = s.size + "px";
        dot.style.setProperty("--sc-dur", s.dur + "s");
        dot.style.setProperty("--sc-pdelay", s.delay + "s");
        dot.style.setProperty("--sc-dx", s.dx + "px");
        dot.style.setProperty("--sc-popacity", String(s.op));
        layer.appendChild(dot);
      });

      hero.insertBefore(layer, hero.firstChild);

      // Subtle mouse parallax cho mascot ở trang chủ
      const heroArt = hero.querySelector(".hero-art");
      if (heroArt && isFinePointer) {
        heroArt.style.transition = "transform 0.25s ease-out";
        hero.addEventListener("pointermove", (e) => {
          const rect = hero.getBoundingClientRect();
          const relX = (e.clientX - rect.left) / rect.width - 0.5;
          const relY = (e.clientY - rect.top) / rect.height - 0.5;
          heroArt.style.transform = `translate3d(${(relX * -14).toFixed(1)}px, ${(relY * -10).toFixed(1)}px, 0)`;
        });
        hero.addEventListener("pointerleave", () => {
          heroArt.style.transform = "translate3d(0, 0, 0)";
        });
      }
    });
  }

  function boot() {
    initScrollChrome();
    initScrollReveal();
    initButtonRipples();
    attachSpotlightToScope(document);
    initHeroEffects();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
