(function () {
  "use strict";

  const prefersReducedMotion =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const isFinePointer =
    window.matchMedia && window.matchMedia("(pointer: fine)").matches;

  /* 0. 3 Designer Palettes (Hoàng Hôn / Ngọc Trai / Đêm Tối) + Artistic Background */
  const PALETTE_CONFIG = {
    sunset: {
      icon: "🌅",
      label: "Hoàng Hôn",
      title: "Hoàng Hôn Kem Sữa",
      rgb: "249, 115, 22",
      hueBase: 22,
      sparks: ["#f97316", "#fb923c", "#fbbf24", "#ea580c", "#fdba74"]
    },
    ivory: {
      icon: "💎",
      label: "Ngọc Trai",
      title: "Ngọc Trai Pastel",
      rgb: "249, 115, 22",
      hueBase: 18,
      sparks: ["#f97316", "#fb7185", "#a78bfa", "#38bdf8", "#fbbf24"]
    },
    midnight: {
      icon: "🌙",
      label: "Đêm Tối",
      title: "Đêm Hoàng Hôn",
      rgb: "251, 146, 60",
      hueBase: 28,
      sparks: ["#fb923c", "#fde047", "#f97316", "#fb7185", "#fdba74"]
    }
  };

  let currentPalette = "sunset";

  function applyPalette(name, persist) {
    currentPalette = PALETTE_CONFIG[name] ? name : "sunset";
    if (currentPalette === "sunset") {
      document.documentElement.removeAttribute("data-sc-palette");
    } else {
      document.documentElement.setAttribute("data-sc-palette", currentPalette);
    }
    if (persist) {
      try {
        window.localStorage.setItem("sc_palette", currentPalette);
      } catch {
        /* ignore storage errors */
      }
    }
    const cfg = PALETTE_CONFIG[currentPalette];
    const triggerIcon = document.querySelector(".sc-palette-trigger-icon");
    const triggerLabel = document.querySelector(".sc-palette-trigger-label");
    if (triggerIcon) triggerIcon.textContent = cfg.icon;
    if (triggerLabel) triggerLabel.textContent = cfg.label;

    document.querySelectorAll(".sc-palette-option").forEach((btn) => {
      const active = btn.dataset.palette === currentPalette;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", active ? "true" : "false");
    });
  }

  try {
    const savedPalette = window.localStorage.getItem("sc_palette");
    /* Màu nền đã chọn (ở Trang chủ) áp dụng cho tất cả các trang. */
    if (savedPalette) applyPalette(savedPalette, false);
  } catch {
    /* ignore storage errors */
  }

  function initArtisticBackground() {
    if (document.querySelector(".sc-bg-canvas")) return;
    const bg = document.createElement("div");
    bg.className = "sc-bg-canvas";
    bg.setAttribute("aria-hidden", "true");
    bg.innerHTML =
      '<div class="sc-bg-orb sc-bg-orb-1"></div>' +
      '<div class="sc-bg-orb sc-bg-orb-2"></div>' +
      '<div class="sc-bg-orb sc-bg-orb-3"></div>' +
      '<div class="sc-bg-dot-grid"></div>';
    document.body.insertBefore(bg, document.body.firstChild);
  }

  function initPaletteDock() {
    /* Menu đổi màu nền chỉ hiện ở Trang chủ; màu đã chọn vẫn áp dụng cho mọi trang. */
    if (!/trang_chu\.html$/i.test(window.location.pathname)) return;
    const topbar = document.querySelector(".topbar");
    if (!topbar || topbar.querySelector(".sc-palette-menu")) return;

    const menu = document.createElement("div");
    menu.className = "sc-palette-menu";

    const activeCfg = PALETTE_CONFIG[currentPalette] || PALETTE_CONFIG.sunset;
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "sc-palette-trigger";
    trigger.setAttribute("aria-haspopup", "menu");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-label", "Chọn giao diện màu");
    trigger.innerHTML =
      '<span class="sc-palette-trigger-icon" aria-hidden="true">' +
      activeCfg.icon +
      '</span><span class="sc-palette-trigger-label">' +
      activeCfg.label +
      '</span><svg class="sc-palette-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

    const dropdown = document.createElement("div");
    dropdown.className = "sc-palette-dropdown";
    dropdown.setAttribute("role", "menu");

    function closeMenu() {
      menu.classList.remove("is-open");
      trigger.setAttribute("aria-expanded", "false");
    }

    function toggleMenu() {
      const opening = !menu.classList.contains("is-open");
      menu.classList.toggle("is-open", opening);
      trigger.setAttribute("aria-expanded", opening ? "true" : "false");
    }

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMenu();
    });

    Object.keys(PALETTE_CONFIG).forEach((key) => {
      const cfg = PALETTE_CONFIG[key];
      const opt = document.createElement("button");
      opt.type = "button";
      const isAct = key === currentPalette;
      opt.className = "sc-palette-option" + (isAct ? " is-active" : "");
      opt.dataset.palette = key;
      opt.setAttribute("role", "menuitemradio");
      opt.setAttribute("aria-checked", isAct ? "true" : "false");
      opt.innerHTML =
        '<span aria-hidden="true">' +
        cfg.icon +
        "</span><span>" +
        cfg.title +
        '</span><span class="sc-palette-check" aria-hidden="true">✓</span>';
      opt.addEventListener("click", (e) => {
        applyPalette(key, true);
        spawnSparks(e.clientX, e.clientY, 10);
        closeMenu();
      });
      dropdown.appendChild(opt);
    });

    document.addEventListener("click", (e) => {
      if (!menu.contains(e.target)) closeMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeMenu();
    });

    menu.appendChild(trigger);
    menu.appendChild(dropdown);

    let actions = topbar.querySelector(".topbar-actions");
    if (!actions) {
      /* Trang không có khung hành động (Quy định, Sự kiện): gom nút tạo + menu màu
         vào một nhóm bên phải để không đè lên nhau. */
      actions = document.createElement("div");
      actions.className = "topbar-actions";
      topbar.appendChild(actions);
      topbar.querySelectorAll(":scope > .topbar-create").forEach((btn) => actions.appendChild(btn));
    }
    actions.insertBefore(menu, actions.firstChild);
  }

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
    ".home-link-card",
    ".join-card",
    ".rules-page-heading",
    ".rule-card",
    ".event-toolbar-card",
    ".event-card",
    ".profile-card",
    ".account-info",
    ".bio-card",
    ".session-card"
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

    const viewportCutoff = (window.innerHeight || 800) * 0.92;

    candidates.forEach((el) => {
      if (el.dataset.scRevealInit === "1") return;
      // Bỏ qua các thẻ bên trong modal hoặc thẻ xoay 3D riêng
      if (el.closest(".modal-backdrop") || el.closest(".member-card")) return;

      el.dataset.scRevealInit = "1";
      const parent = el.parentElement;
      const idx = parentCountMap.get(parent) || 0;
      parentCountMap.set(parent, idx + 1);

      const delay = Math.min(idx * 55, 280);
      el.style.setProperty("--sc-delay", delay + "ms");

      const rect = el.getBoundingClientRect();
      if (rect.top < viewportCutoff && rect.bottom > 0) {
        // Phần tử nằm sẵn trong khung nhìn đầu trang: dùng animation backwards
        // để View Transition chụp được nội dung sắc nét ngay ở frame đầu tiên!
        el.classList.add("sc-cascade-in");
      } else {
        el.classList.add("sc-reveal");
        revealObserver.observe(el);
      }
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
              attachProCardsToScope(node);
              attachMagneticToScope(node);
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
    ".rule-card",
    ".event-card",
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

  /* 5. Hero Interactive Canvas Fireflies, X-Ray Grid & Subtle Parallax */
  function initHeroEffects() {
    if (prefersReducedMotion) return;

    const heroes = document.querySelectorAll(
      ".hero, .event-hero, .community-hero, .notification-page-heading"
    );

    heroes.forEach((hero) => {
      if (hero.dataset.scHeroProInit === "1") return;
      hero.dataset.scHeroProInit = "1";

      // X-Ray Spotlight Grid overlay
      if (isFinePointer && !hero.querySelector(".sc-xray-grid")) {
        const xray = document.createElement("div");
        xray.className = "sc-xray-grid";
        xray.setAttribute("aria-hidden", "true");
        hero.insertBefore(xray, hero.firstChild);

        hero.addEventListener("pointermove", (e) => {
          const rect = hero.getBoundingClientRect();
          hero.style.setProperty("--sc-hx", (e.clientX - rect.left).toFixed(1) + "px");
          hero.style.setProperty("--sc-hy", (e.clientY - rect.top).toFixed(1) + "px");
        });
      }

      // Interactive Canvas Fireflies Network
      if (!hero.querySelector(".sc-fireflies-canvas")) {
        const canvas = document.createElement("canvas");
        canvas.className = "sc-fireflies-canvas";
        canvas.setAttribute("aria-hidden", "true");
        hero.insertBefore(canvas, hero.firstChild);

        const ctx = canvas.getContext("2d");
        let w = 0;
        let h = 0;
        const mouse = { x: -999, y: -999, active: false };
        const dots = [];
        let isVisible = true;

        function resize() {
          const rect = hero.getBoundingClientRect();
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          w = rect.width;
          h = rect.height;
          canvas.width = Math.max(1, Math.floor(w * dpr));
          canvas.height = Math.max(1, Math.floor(h * dpr));
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          dots.length = 0;
          const count = Math.min(34, Math.max(16, Math.floor((w * h) / 11000)));
          for (let i = 0; i < count; i++) {
            dots.push({
              x: Math.random() * w,
              y: Math.random() * h,
              vx: (Math.random() - 0.5) * 0.55,
              vy: (Math.random() - 0.5) * 0.55,
              r: 1.4 + Math.random() * 2.1,
              hue: 22 + Math.random() * 22
            });
          }
        }

        if (isFinePointer) {
          hero.addEventListener("pointermove", (e) => {
            const rect = hero.getBoundingClientRect();
            mouse.x = e.clientX - rect.left;
            mouse.y = e.clientY - rect.top;
            mouse.active = true;
          });
          hero.addEventListener("pointerleave", () => {
            mouse.active = false;
          });
        }

        if ("IntersectionObserver" in window) {
          const io = new IntersectionObserver((entries) => {
            isVisible = entries[0] ? entries[0].isIntersecting : true;
          });
          io.observe(hero);
        }

        function tick() {
          if (isVisible && w > 0 && h > 0) {
            ctx.clearRect(0, 0, w, h);
            for (let i = 0; i < dots.length; i++) {
              const p = dots[i];
              if (mouse.active) {
                const dx = mouse.x - p.x;
                const dy = mouse.y - p.y;
                const dist = Math.hypot(dx, dy);
                if (dist < 125 && dist > 1) {
                  p.vx += (dx / dist) * 0.045;
                  p.vy += (dy / dist) * 0.045;
                }
              }

              p.vx *= 0.988;
              p.vy *= 0.988;
              p.x += p.vx;
              p.y += p.vy;

              if (p.x < 0) { p.x = 0; p.vx *= -1; }
              if (p.x > w) { p.x = w; p.vx *= -1; }
              if (p.y < 0) { p.y = 0; p.vy *= -1; }
              if (p.y > h) { p.y = h; p.vy *= -1; }

              const activePal = PALETTE_CONFIG[currentPalette] || PALETTE_CONFIG.sunset;
              for (let j = i + 1; j < dots.length; j++) {
                const q = dots[j];
                const d = Math.hypot(p.x - q.x, p.y - q.y);
                if (d < 95) {
                  ctx.strokeStyle = `rgba(${activePal.rgb}, ${(1 - d / 95) * 0.24})`;
                  ctx.lineWidth = 1;
                  ctx.beginPath();
                  ctx.moveTo(p.x, p.y);
                  ctx.lineTo(q.x, q.y);
                  ctx.stroke();
                }
              }

              if (mouse.active) {
                const md = Math.hypot(p.x - mouse.x, p.y - mouse.y);
                if (md < 130) {
                  ctx.strokeStyle = `rgba(${activePal.rgb}, ${(1 - md / 130) * 0.42})`;
                  ctx.lineWidth = 1.1;
                  ctx.beginPath();
                  ctx.moveTo(p.x, p.y);
                  ctx.lineTo(mouse.x, mouse.y);
                  ctx.stroke();
                }
              }

              const dotHue = (activePal.hueBase + (p.hue - 22) + 360) % 360;
              const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 3.2);
              grad.addColorStop(0, `hsla(${dotHue}, 96%, 60%, 0.78)`);
              grad.addColorStop(1, `hsla(${dotHue}, 96%, 60%, 0)`);
              ctx.fillStyle = grad;
              ctx.beginPath();
              ctx.arc(p.x, p.y, p.r * 3.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          window.requestAnimationFrame(tick);
        }

        resize();
        window.addEventListener("resize", resize);
        window.requestAnimationFrame(tick);
      }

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

  /* 6. Cursor Warm Aura & Click Sparkle Burst */
  function spawnSparks(x, y, count) {
    if (prefersReducedMotion) return;
    const activePal = PALETTE_CONFIG[currentPalette] || PALETTE_CONFIG.sunset;
    const colors = activePal.sparks;
    const total = count || 9;
    for (let i = 0; i < total; i++) {
      const s = document.createElement("span");
      s.className = "sc-spark";
      const angle = (Math.PI * 2 * i) / total + (Math.random() - 0.5) * 0.5;
      const dist = 22 + Math.random() * 30;
      s.style.left = x + "px";
      s.style.top = y + "px";
      s.style.background = colors[i % colors.length];
      s.style.setProperty("--tx", (Math.cos(angle) * dist).toFixed(1) + "px");
      s.style.setProperty("--ty", (Math.sin(angle) * dist).toFixed(1) + "px");
      document.body.appendChild(s);
      s.addEventListener("animationend", () => s.remove());
    }
  }

  function initCursorAuraAndSparks() {
    if (prefersReducedMotion) return;

    if (isFinePointer) {
      const aura = document.createElement("div");
      aura.className = "sc-cursor-aura";
      aura.setAttribute("aria-hidden", "true");
      document.body.appendChild(aura);

      let mx = -500;
      let my = -500;
      let ax = -500;
      let ay = -500;

      window.addEventListener(
        "pointermove",
        (e) => {
          mx = e.clientX;
          my = e.clientY;
          if (!aura.classList.contains("is-active")) {
            aura.classList.add("is-active");
          }
        },
        { passive: true }
      );

      document.addEventListener("pointerleave", () => {
        aura.classList.remove("is-active");
      });

      function animateAura() {
        ax += (mx - ax) * 0.13;
        ay += (my - ay) * 0.13;
        aura.style.transform = `translate3d(${(ax - 130).toFixed(1)}px, ${(ay - 130).toFixed(1)}px, 0)`;
        window.requestAnimationFrame(animateAura);
      }
      window.requestAnimationFrame(animateAura);
    }

    document.addEventListener("click", (e) => {
      const target = e.target.closest(
        ".primary-button, .secondary-button, .join-button, .featured-all-link, .text-button"
      );
      if (!target || target.disabled) return;
      spawnSparks(e.clientX, e.clientY, 9);
      if (target.classList.contains("join-button")) {
        launchConfetti(e.clientX, e.clientY, 26);
      }
    });
  }

  /* 7. Magnetic Buttons */
  const MAGNETIC_SELECTORS =
    ".primary-button, .secondary-button, .join-button, .featured-all-link";

  function bindMagnetic(btn) {
    if (btn.dataset.scMagInit === "1") return;
    btn.dataset.scMagInit = "1";
    btn.classList.add("sc-magnetic");

    btn.addEventListener("pointermove", (e) => {
      if (btn.disabled) return;
      const rect = btn.getBoundingClientRect();
      const dx = (e.clientX - (rect.left + rect.width / 2)) * 0.18;
      const dy = (e.clientY - (rect.top + rect.height / 2)) * 0.22;
      btn.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    });

    btn.addEventListener("pointerleave", () => {
      btn.style.transform = "";
    });
  }

  function attachMagneticToScope(root) {
    if (prefersReducedMotion || !isFinePointer) return;
    const scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll(MAGNETIC_SELECTORS).forEach(bindMagnetic);
    if (
      root &&
      root.nodeType === 1 &&
      root.matches &&
      root.matches(MAGNETIC_SELECTORS)
    ) {
      bindMagnetic(root);
    }
  }

  /* 8. 3D Glass Tilt Cards & Animated Border Beam */
  const TILT_SELECTORS = [
    ".home-link-card",
    ".join-card",
    ".event-card",
    ".rule-card",
    ".group-value"
  ].join(",");

  const BORDER_BEAM_SELECTORS = [
    ".group-intro-panel",
    ".home-link-card",
    ".join-card",
    ".event-card"
  ].join(",");

  function bindTiltCard(card) {
    if (card.dataset.scTiltInit === "1") return;
    if (
      card.closest(".member-card") ||
      card.closest(".home-feature-card") ||
      card.closest(".modal-backdrop")
    ) {
      return;
    }

    card.dataset.scTiltInit = "1";
    card.classList.add("sc-tilt-card");

    if (!card.querySelector(".sc-tilt-glare")) {
      const glare = document.createElement("div");
      glare.className = "sc-tilt-glare";
      glare.setAttribute("aria-hidden", "true");
      card.appendChild(glare);
    }

    card.addEventListener("pointermove", (e) => {
      const rect = card.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const rx = (0.5 - py) * 7.5;
      const ry = (px - 0.5) * 9;
      card.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-3px)`;
      card.style.setProperty("--sc-gx", (px * 100).toFixed(1) + "%");
      card.style.setProperty("--sc-gy", (py * 100).toFixed(1) + "%");
    });

    card.addEventListener("pointerleave", () => {
      card.style.transform = "";
    });
  }

  function attachProCardsToScope(root) {
    if (prefersReducedMotion) return;
    const scope = root && root.querySelectorAll ? root : document;

    if (isFinePointer) {
      scope.querySelectorAll(TILT_SELECTORS).forEach(bindTiltCard);
      if (
        root &&
        root.nodeType === 1 &&
        root.matches &&
        root.matches(TILT_SELECTORS)
      ) {
        bindTiltCard(root);
      }
    }

    scope.querySelectorAll(BORDER_BEAM_SELECTORS).forEach((el) => {
      if (el.closest(".member-card") || el.closest(".modal-backdrop")) return;
      el.classList.add("sc-border-beam");
    });
    if (
      root &&
      root.nodeType === 1 &&
      root.matches &&
      root.matches(BORDER_BEAM_SELECTORS) &&
      !root.closest(".member-card")
    ) {
      root.classList.add("sc-border-beam");
    }
  }

  /* 9. Fluid Sliding Sidebar Hover Pill */
  function initSidebarFluidPill() {
    if (prefersReducedMotion || !isFinePointer) return;
    const navMenu = document.querySelector(".nav-menu");
    if (!navMenu || navMenu.querySelector(".sc-nav-hover-pill")) return;

    const pill = document.createElement("div");
    pill.className = "sc-nav-hover-pill";
    pill.setAttribute("aria-hidden", "true");
    navMenu.insertBefore(pill, navMenu.firstChild);
    navMenu.classList.add("sc-has-pill");

    const items = navMenu.querySelectorAll(".nav-item");
    items.forEach((item) => {
      item.addEventListener("pointerenter", () => {
        if (item.classList.contains("active")) {
          pill.style.opacity = "0";
          return;
        }
        pill.style.height = item.offsetHeight + "px";
        pill.style.transform = `translateY(${item.offsetTop}px)`;
        pill.style.opacity = "1";
      });
    });

    navMenu.addEventListener("pointerleave", () => {
      pill.style.opacity = "0";
    });
  }

  /* 10. Kinetic Scramble Hover on Section Kickers */
  function initKineticKickers() {
    if (prefersReducedMotion || !isFinePointer) return;
    const charset = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789✦★";
    const kickers = document.querySelectorAll(".section-kicker, .intro-label");

    kickers.forEach((el) => {
      if (el.dataset.scScrambleInit === "1") return;
      el.dataset.scScrambleInit = "1";
      const original = el.textContent;
      if (!original || original.length > 60) return;

      let timer = null;
      el.addEventListener("pointerenter", () => {
        let iter = 0;
        clearInterval(timer);
        timer = setInterval(() => {
          el.textContent = original
            .split("")
            .map((ch, idx) => {
              if (ch === " " || ch === "·") return ch;
              if (idx < iter) return original[idx];
              return charset[Math.floor(Math.random() * charset.length)];
            })
            .join("");
          iter += 0.9;
          if (iter >= original.length) {
            el.textContent = original;
            clearInterval(timer);
          }
        }, 24);
      });
    });
  }

  /* 11. Pro App-Shell Section Transitions, Smart Hover Prefetch & Top Laser Bar */
  const SECTION_ORDER = {
    "trang_chu.html": 0,
    "quy_dinh.html": 1,
    "thanh_vien.html": 2,
    "giao_luu.html": 3,
    "ky_niem.html": 4,
    "su_kien.html": 5,
    "thong_bao.html": 6,
    "tai_khoan.html": 7,
    "admin.html": 8
  };

  const SECTION_API_WARMUP = {
    "trang_chu.html": ["/members/featured"],
    "quy_dinh.html": ["/rules"],
    "thanh_vien.html": ["/members"],
    "su_kien.html": ["/events"],
    "thong_bao.html": ["/notifications"],
    "tai_khoan.html": ["/auth/me"]
  };

  function getPageKey(pathname) {
    const clean = String(pathname || "").split("/").pop() || "";
    return clean.toLowerCase();
  }

  function computeNavDirection(fromPath, toPath) {
    const fromKey = getPageKey(fromPath);
    const toKey = getPageKey(toPath);
    const fromIdx = SECTION_ORDER[fromKey];
    const toIdx = SECTION_ORDER[toKey];
    if (typeof fromIdx === "number" && typeof toIdx === "number" && toIdx < fromIdx) {
      return "backward";
    }
    return "forward";
  }

  function initPageTransitions() {
    const currentKey = getPageKey(window.location.pathname);

    // Đồng bộ hướng chuyển cảnh ngay cả khi người dùng bấm nút Back / Forward của trình duyệt
    try {
      const prevKey = window.sessionStorage.getItem("sc_last_page");
      if (prevKey && prevKey !== currentKey) {
        const autoDir = computeNavDirection(prevKey, currentKey);
        if (!window.sessionStorage.getItem("sc_nav_dir_explicit")) {
          document.documentElement.setAttribute("data-sc-nav-dir", autoDir);
          window.sessionStorage.setItem("sc_nav_dir", autoDir);
        }
      }
      window.sessionStorage.removeItem("sc_nav_dir_explicit");
      if (currentKey) {
        window.sessionStorage.setItem("sc_last_page", currentKey);
      }
    } catch {
      /* ignore storage errors */
    }

    if (prefersReducedMotion) return;

    // 1. Thanh tia sáng tiến trình chuyển mục (Top Laser Bar)
    const laser = document.createElement("div");
    laser.className = "sc-nav-laser";
    laser.setAttribute("aria-hidden", "true");
    const laserBar = document.createElement("div");
    laserBar.className = "sc-nav-laser-bar";
    laser.appendChild(laserBar);
    document.body.appendChild(laser);

    let laserTimer = null;
    function startLaser() {
      clearTimeout(laserTimer);
      laserBar.style.transition = "none";
      laserBar.style.width = "0%";
      laser.classList.add("is-active");
      void laserBar.offsetWidth;
      laserBar.style.transition = "width 0.32s cubic-bezier(0.22, 1, 0.36, 1)";
      laserBar.style.width = "74%";
    }

    function finishLaserIfRecent() {
      try {
        const ts = Number(window.sessionStorage.getItem("sc_nav_ts") || "0");
        window.sessionStorage.removeItem("sc_nav_ts");
        if (ts > 0 && Date.now() - ts < 3000) {
          laserBar.style.transition = "none";
          laserBar.style.width = "74%";
          laser.classList.add("is-active");
          void laserBar.offsetWidth;
          laserBar.style.transition = "width 0.24s cubic-bezier(0.22, 1, 0.36, 1)";
          laserBar.style.width = "100%";
          laserTimer = setTimeout(() => {
            laser.classList.remove("is-active");
          }, 220);
        }
      } catch {
        /* ignore storage errors */
      }
    }
    finishLaserIfRecent();

    // 2. Smart Hover Prefetch: Nạp sẵn tài liệu HTML & dữ liệu API ngay khi rê chuột lên menu!
    const prefetchedPages = new Set();
    function prefetchLinkTarget(link) {
      if (!link || !link.href) return;
      let url;
      try {
        url = new URL(link.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;

      const key = getPageKey(url.pathname);
      if (!key || !Object.prototype.hasOwnProperty.call(SECTION_ORDER, key)) return;

      if (!prefetchedPages.has(url.pathname)) {
        prefetchedPages.add(url.pathname);
        const hint = document.createElement("link");
        hint.rel = "prefetch";
        hint.href = url.pathname + url.search;
        document.head.appendChild(hint);
      }

      const endpoints = SECTION_API_WARMUP[key];
      if (endpoints && window.SteamCamAPI && typeof window.SteamCamAPI.prefetch === "function") {
        endpoints.forEach((ep) => window.SteamCamAPI.prefetch(ep));
      }
    }

    document.addEventListener(
      "pointerover",
      (e) => {
        const link = e.target.closest("a[href]");
        if (link) prefetchLinkTarget(link);
      },
      { passive: true }
    );

    document.addEventListener(
      "focusin",
      (e) => {
        const link = e.target.closest("a[href]");
        if (link) prefetchLinkTarget(link);
      },
      { passive: true }
    );

    // 3. Đồng bộ vòng đời Cross-Document View Transitions (pageswap / pagereveal / pageshow)
    const supportsCrossDocVT =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("view-transition-name", "sc-topbar") &&
      "onpagereveal" in window;

    window.addEventListener("pageswap", (e) => {
      const hoverPill = document.querySelector(".sc-nav-hover-pill");
      if (hoverPill) hoverPill.style.opacity = "0";

      if (e.viewTransition && e.activation && e.activation.entry && e.activation.entry.url) {
        try {
          const destUrl = new URL(e.activation.entry.url, window.location.href);
          const dir = computeNavDirection(window.location.pathname, destUrl.pathname);
          document.documentElement.setAttribute("data-sc-nav-dir", dir);
          window.sessionStorage.setItem("sc_nav_dir", dir);
        } catch {
          /* ignore url parse errors */
        }
      }
    });

    window.addEventListener("pagereveal", () => {
      document.documentElement.classList.remove("sc-stage-leaving");
      try {
        const savedDir = window.sessionStorage.getItem("sc_nav_dir");
        if (savedDir) {
          document.documentElement.setAttribute("data-sc-nav-dir", savedDir);
        }
      } catch {
        /* ignore storage errors */
      }
    });

    window.addEventListener("pageshow", () => {
      document.documentElement.classList.remove("sc-stage-leaving");
      laser.classList.remove("is-active");
    });

    // 4. Bắt sự kiện click điều hướng nội bộ mượt mà (0ms độ trễ với View Transitions)
    document.addEventListener("click", (e) => {
      const link = e.target.closest("a[href]");
      if (!link) return;
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey ||
        link.target === "_blank" ||
        link.hasAttribute("download")
      ) {
        return;
      }

      const rawHref = link.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("javascript:")) {
        return;
      }

      let targetUrl;
      try {
        targetUrl = new URL(link.href, window.location.href);
      } catch {
        return;
      }

      if (targetUrl.origin !== window.location.origin) return;
      if (
        targetUrl.pathname === window.location.pathname &&
        targetUrl.search === window.location.search
      ) {
        return;
      }

      const dir = computeNavDirection(window.location.pathname, targetUrl.pathname);
      document.documentElement.setAttribute("data-sc-nav-dir", dir);
      try {
        window.sessionStorage.setItem("sc_nav_dir", dir);
        window.sessionStorage.setItem("sc_nav_dir_explicit", "1");
        window.sessionStorage.setItem("sc_nav_ts", String(Date.now()));
      } catch {
        /* ignore storage errors */
      }

      // Ẩn lớp hover pill mờ để viên thuốc màu cam chính thức trượt sắc nét sang mục mới
      const hoverPill = document.querySelector(".sc-nav-hover-pill");
      if (hoverPill) hoverPill.style.opacity = "0";

      const openSidebar = document.querySelector(".sidebar.open");
      if (openSidebar) openSidebar.classList.remove("open");

      startLaser();

      // Trình duyệt hỗ trợ Cross-Document View Transitions: điều hướng tức thì 0ms để GPU morph mượt!
      if (supportsCrossDocVT) {
        return;
      }

      // Fallback cho trình duyệt cũ: chỉ chuyển mượt vùng nội dung chính, giữ nguyên Sidebar không chớp!
      e.preventDefault();
      document.documentElement.classList.add("sc-stage-leaving");
      setTimeout(() => {
        window.location.href = targetUrl.href;
      }, 145);
    });
  }

  /* 12. Physics Confetti & Glassmorphic Toast Helper (window.steamCamFX) */
  function launchConfetti(x, y, count) {
    if (prefersReducedMotion) return;
    const palette = ["#f97316", "#fbbf24", "#fb923c", "#f43f5e", "#34d399", "#fde047"];
    const total = count || 34;

    for (let i = 0; i < total; i++) {
      const c = document.createElement("span");
      c.className = "sc-confetti-piece";
      c.style.background = palette[i % palette.length];
      c.style.left = x + "px";
      c.style.top = y + "px";
      document.body.appendChild(c);

      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.0;
      const speed = 4.5 + Math.random() * 8.5;
      let vx = Math.cos(angle) * speed;
      let vy = Math.sin(angle) * speed - 1.5;
      let px = 0;
      let py = 0;
      let rot = Math.random() * 360;
      const vrot = (Math.random() - 0.5) * 16;
      let opacity = 1;

      const step = () => {
        vy += 0.3;
        vx *= 0.985;
        px += vx;
        py += vy;
        rot += vrot;
        opacity -= 0.015;
        c.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) rotate(${rot.toFixed(0)}deg)`;
        c.style.opacity = String(Math.max(0, opacity));
        if (opacity > 0) {
          window.requestAnimationFrame(step);
        } else {
          c.remove();
        }
      };
      window.requestAnimationFrame(step);
    }
  }

  let toastStack = null;
  function showToast(title, desc, icon) {
    if (!toastStack) {
      toastStack = document.createElement("div");
      toastStack.className = "sc-toast-stack";
      document.body.appendChild(toastStack);
    }

    const el = document.createElement("div");
    el.className = "sc-toast";
    const iconEl = document.createElement("div");
    iconEl.className = "sc-toast-icon";
    iconEl.textContent = icon || "✦";

    const bodyEl = document.createElement("div");
    bodyEl.className = "sc-toast-body";

    const titleEl = document.createElement("div");
    titleEl.className = "sc-toast-title";
    titleEl.textContent = title || "";
    bodyEl.appendChild(titleEl);

    if (desc) {
      const descEl = document.createElement("div");
      descEl.className = "sc-toast-desc";
      descEl.textContent = desc;
      bodyEl.appendChild(descEl);
    }

    el.appendChild(iconEl);
    el.appendChild(bodyEl);
    toastStack.appendChild(el);

    setTimeout(() => {
      el.classList.add("is-leaving");
      el.addEventListener("animationend", () => el.remove());
    }, 3000);
  }

  window.steamCamFX = {
    confetti: launchConfetti,
    toast: showToast,
    sparks: spawnSparks,
    setPalette: (name) => applyPalette(name, true)
  };

  function initMobileMenu() {
    const toggle = document.querySelector(".mobile-menu");
    const sidebar = document.querySelector(".sidebar");
    if (!toggle || !sidebar || toggle.dataset.scMenuInit === "1") return;
    toggle.dataset.scMenuInit = "1";
    toggle.addEventListener("click", () => sidebar.classList.toggle("open"));
  }

  function boot() {
    initMobileMenu();
    initArtisticBackground();
    initPaletteDock();
    initScrollChrome();
    initScrollReveal();
    initButtonRipples();
    attachSpotlightToScope(document);
    initHeroEffects();
    initCursorAuraAndSparks();
    attachMagneticToScope(document);
    attachProCardsToScope(document);
    initSidebarFluidPill();
    initKineticKickers();
    initPageTransitions();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
