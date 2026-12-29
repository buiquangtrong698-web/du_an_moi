(function () {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Hiện / ẩn mật khẩu ---------- */
  document.querySelectorAll(".password-toggle").forEach(button => {
    button.addEventListener("click", () => {
      const input = button.previousElementSibling;
      if (!input) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      button.setAttribute("aria-pressed", String(show));
      button.setAttribute("aria-label", show ? "Ẩn mật khẩu" : "Hiện mật khẩu");
    });
  });

  /* ---------- Trượt giữa Đăng nhập / Đăng ký ---------- */
  const card = document.getElementById("authCard");
  const loginContainer = document.getElementById("loginContainer");
  const registerContainer = document.getElementById("registerContainer");
  const switchButtons = document.querySelectorAll("[data-auth-switch]");
  const overlayLeft = document.querySelector(".overlay-left");
  const overlayRight = document.querySelector(".overlay-right");
  const titles = {
    login: "Đăng nhập - steamCam | Cổng web Hội Bé Cam",
    register: "Đăng ký - steamCam | Cổng web Hội Bé Cam"
  };

  function getInitialMode() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "register") return "register";
    if (/^#(dang-ky|register)$/i.test(window.location.hash)) return "register";
    return "login";
  }

  function focusFirstField(container) {
    const target = container?.querySelector(".auth-panel:not([hidden]) input:not([type=hidden]):not([type=checkbox]):not([type=file])");
    if (target) target.focus({ preventScroll: true });
  }

  function setMode(mode, options = {}) {
    if (!card) return;
    const { animate = true, focus = true, updateUrl = true } = options;
    const isRegister = mode === "register";

    if (!animate) card.classList.add("no-anim");
    card.classList.toggle("is-register", isRegister);

    if (loginContainer) loginContainer.inert = isRegister;
    if (registerContainer) registerContainer.inert = !isRegister;
    // Nút trên lớp phủ đang bị che thì không cho Tab tới
    if (overlayLeft) overlayLeft.inert = !isRegister;
    if (overlayRight) overlayRight.inert = isRegister;

    document.querySelectorAll(".mobile-switch-btn").forEach(btn => {
      const active = btn.dataset.authSwitch === mode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    document.title = titles[isRegister ? "register" : "login"];

    if (updateUrl && window.history?.replaceState) {
      const url = isRegister ? "?mode=register" : window.location.pathname;
      window.history.replaceState(null, "", url);
    }

    if (!animate) {
      void card.offsetWidth;
      requestAnimationFrame(() => requestAnimationFrame(() => card.classList.remove("no-anim")));
    }

    if (focus && window.matchMedia("(pointer: fine)").matches) {
      const container = isRegister ? registerContainer : loginContainer;
      window.setTimeout(() => focusFirstField(container), animate && !reduceMotion ? 650 : 0);
    }
  }

  switchButtons.forEach(button => {
    button.addEventListener("click", () => {
      const mode = button.dataset.authSwitch;
      const current = card?.classList.contains("is-register") ? "register" : "login";
      if (mode === current) return;
      setMode(mode);
    });
  });

  if (card) {
    setMode(getInitialMode(), { animate: false, focus: false, updateUrl: false });
  }

  /* ---------- Parallax linh vật trên lớp phủ ---------- */
  const overlay = document.querySelector(".overlay-container");
  if (!reduceMotion && overlay) {
    const mascots = overlay.querySelectorAll(".overlay-mascot img");
    const chips = overlay.querySelectorAll(".float-chip");
    overlay.addEventListener("pointermove", event => {
      if (event.pointerType !== "mouse") return;
      const rect = overlay.getBoundingClientRect();
      const relX = (event.clientX - rect.left) / rect.width - 0.5;
      const relY = (event.clientY - rect.top) / rect.height - 0.5;
      mascots.forEach(img => {
        img.style.translate = `${(relX * 18).toFixed(1)}px ${(relY * 12).toFixed(1)}px`;
      });
      chips.forEach((chip, index) => {
        const factor = ((index % 2) + 1) * 8;
        chip.style.translate = `${(-relX * factor).toFixed(1)}px ${(-relY * factor).toFixed(1)}px`;
      });
    });
    overlay.addEventListener("pointerleave", () => {
      mascots.forEach(img => { img.style.translate = ""; });
      chips.forEach(chip => { chip.style.translate = ""; });
    });
  }

  /* ---------- Tiện ích dùng chung ---------- */
  function shakePanel(element) {
    if (!element) return;
    const panel = element.closest(".auth-panel") || element;
    panel.classList.remove("is-shaking", "is-entering-forward", "is-entering-backward");
    void panel.offsetWidth;
    panel.classList.add("is-shaking");
  }

  function setButtonState(button, state, label) {
    if (!button) return;
    const labelEl = button.querySelector(".btn-label");
    if (labelEl && label) {
      labelEl.textContent = label;
    }
    button.classList.remove("is-loading", "is-success");
    if (state === "loading") {
      button.disabled = true;
      button.classList.add("is-loading");
    } else if (state === "success") {
      button.disabled = true;
      button.classList.add("is-success");
    } else {
      button.disabled = false;
    }
  }

  window.SteamCamAuthUI = {
    shakePanel,
    setButtonState,
    setMode
  };
})();
