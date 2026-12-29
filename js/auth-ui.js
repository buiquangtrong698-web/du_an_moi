(function () {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const THEME_STORAGE_KEY = "steamCam.authTheme.v1";
  const THEME_INDEX = { amber: 0, sapphire: 1, peach: 2 };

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

  let onSlide3DHook = null;
  let onTheme3DHook = null;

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

    if (animate && typeof onSlide3DHook === "function") {
      onSlide3DHook(isRegister);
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

  /* ---------- Chuyển đổi 3 tông màu kính mờ (Hổ Phách / Xanh Đêm / Kem Đào) ---------- */
  let activeThemeName = "amber";
  const themeButtons = document.querySelectorAll("[data-auth-palette]");

  function applyAuthTheme(name, persist = true) {
    const validName = Object.prototype.hasOwnProperty.call(THEME_INDEX, name) ? name : "amber";
    activeThemeName = validName;
    document.body.setAttribute("data-auth-theme", validName);

    themeButtons.forEach(btn => {
      const active = btn.dataset.authPalette === validName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });

    if (persist) {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, validName);
      } catch {
        /* ignore storage errors */
      }
    }

    if (typeof onTheme3DHook === "function") {
      onTheme3DHook(THEME_INDEX[validName], persist);
    }
  }

  themeButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      applyAuthTheme(btn.dataset.authPalette, true);
    });
  });

  try {
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (savedTheme) applyAuthTheme(savedTheme, false);
  } catch {
    /* ignore storage errors */
  }

  /* ---------- Spotlight êm theo chuột bên phần nền Form ---------- */
  if (card && !reduceMotion) {
    card.addEventListener("pointermove", e => {
      const r = card.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const mx = (((e.clientX - r.left) / r.width) * 100).toFixed(1) + "%";
      const my = (((e.clientY - r.top) / r.height) * 100).toFixed(1) + "%";
      card.style.setProperty("--auth-mx", mx);
      card.style.setProperty("--auth-my", my);
    }, { passive: true });
  }

  /* =====================================================================
     ĐỘNG CƠ QUẢ CAM HẠT 3D VỠ NHẸ (22%) + NỀN VŨ TRỤ SỐNG ĐỘNG + BỤI NẮNG FORM
     ===================================================================== */
  const overlay = document.getElementById("authOverlay3D");
  const bgGlCanvas = document.getElementById("auth3dBgCanvas");
  const ptCanvas = document.getElementById("auth3dPtCanvas");
  const formMotesCanvas = document.getElementById("authFormMotes");

  if (overlay && bgGlCanvas && ptCanvas) {
    const SCATTER_SCALE = 0.22; // Mức vỡ nhẹ tinh tế (22%) đã được duyệt
    const initialIdx = THEME_INDEX[activeThemeName] ?? 0;

    let bgThemeTarget = initialIdx;
    let bgThemeCur = initialIdx;

    let pointerNormX = 0;
    let pointerNormY = 0;
    let smoothMouseX = 0;
    let smoothMouseY = 0;
    let pointerPxX = -999;
    let pointerPxY = -999;
    let prevPointerPxX = -999;
    let prevPointerPxY = -999;
    let pointerVelX = 0;
    let pointerVelY = 0;
    let pointerInside = false;
    let hoveringOrange = false;

    let dragYaw = 0.35;
    let dragPitch = -0.22;
    let curYaw = 0.35;
    let curPitch = -0.22;
    let isDragging = false;
    let dragMoved = false;
    let lastX = 0;
    let lastY = 0;

    let slideSpinTarget = 0;
    let slideSpinCur = 0;
    let shockwave = 1.2;
    let shockOrigin = [0.5, 0.5];
    let scatterVisualSmooth = 0;

    let pw = 1;
    let ph = 1;
    let fw = 1;
    let fh = 1;

    const stardust = [];
    const meteors = [];
    const modelPoints = [];

    function triggerShockwave(uvX, uvY) {
      shockwave = 0.0;
      shockOrigin = [uvX, uvY];
    }

    function spawnSparks(px, py, count) {
      if (reduceMotion) return;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.0 + Math.random() * 2.8;
        stardust.push({
          x: px,
          y: py,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 0.25,
          life: 1.0,
          decay: 0.025 + Math.random() * 0.02,
          size: 1.7 + Math.random() * 2.4,
          isGreen: i % 5 === 0
        });
      }
    }

    onSlide3DHook = function (isRegister) {
      slideSpinTarget += isRegister ? Math.PI * 2 : -Math.PI * 2;
      triggerShockwave(0.5, 0.5);
      spawnSparks(pw * 0.5, ph * 0.48, 18);
      for (let i = 0; i < modelPoints.length; i++) {
        const pt = modelPoints[i];
        if (pt.part === 4) continue;
        pt.vx += pt.scatX * 0.40;
        pt.vy += pt.scatY * 0.40;
        pt.vz += pt.scatZ * 0.40;
      }
    };

    onTheme3DHook = function (idx, animateWave) {
      bgThemeTarget = idx;
      if (animateWave) triggerShockwave(0.5, 0.5);
      else bgThemeCur = idx;
    };

    /* ----- Bụi sáng & sóng lụa nhẹ nhàng bên nền Form ----- */
    const fCtx = formMotesCanvas ? formMotesCanvas.getContext("2d") : null;
    const formMotes = [];
    for (let i = 0; i < 30; i++) {
      formMotes.push({
        u: Math.random(),
        v: Math.random(),
        vy: 0.010 + Math.random() * 0.020,
        sway: 12 + Math.random() * 20,
        freq: 0.38 + Math.random() * 0.65,
        phase: Math.random() * Math.PI * 2,
        r: 1.1 + Math.random() * 2.2
      });
    }

    function renderFormAmbient(t, dt) {
      if (!fCtx) return;
      fCtx.clearRect(0, 0, fw, fh);

      const palIdx = THEME_INDEX[activeThemeName] ?? 0;

      // 2 đường sóng lụa mảnh thở chậm dưới đáy thẻ Form
      fCtx.lineWidth = 1.1;
      for (let w = 0; w < 2; w++) {
        const alpha = palIdx === 2 ? 0.11 : 0.09;
        fCtx.strokeStyle = palIdx === 1
          ? `rgba(125, 211, 252, ${alpha})`
          : `rgba(251, 146, 60, ${alpha})`;
        fCtx.beginPath();
        for (let x = 0; x <= fw; x += 18) {
          const y = fh - 34 - w * 22
            + Math.sin(x * 0.009 + t * (0.68 - w * 0.18) + w * 2.0) * 10
            + Math.cos(x * 0.005 - t * 0.42) * 6;
          if (x === 0) fCtx.moveTo(x, y);
          else fCtx.lineTo(x, y);
        }
        fCtx.stroke();
      }

      // Đốm bụi nắng / đom đóm trôi êm
      for (let i = 0; i < formMotes.length; i++) {
        const m = formMotes[i];
        m.v -= m.vy * dt;
        if (m.v < -0.05) {
          m.v = 1.05;
          m.u = Math.random();
        }
        const x = m.u * fw + Math.sin(t * m.freq + m.phase) * m.sway;
        const y = m.v * fh;
        const pulse = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 1.5 + m.phase));

        if (palIdx === 1) {
          fCtx.fillStyle = `rgba(186, 230, 253, ${0.24 * pulse})`;
        } else if (palIdx === 2) {
          fCtx.fillStyle = `rgba(234, 88, 12, ${0.20 * pulse})`;
        } else {
          fCtx.fillStyle = `rgba(253, 186, 116, ${0.25 * pulse})`;
        }
        fCtx.beginPath();
        fCtx.arc(x, y, m.r, 0, Math.PI * 2);
        fCtx.fill();
      }
    }

    /* ----- Tương tác Chuột / Cảm ứng trên khung Quả Cam 3D ----- */
    overlay.addEventListener("pointerdown", e => {
      if (e.target.closest("button")) return;
      isDragging = true;
      dragMoved = false;
      lastX = e.clientX;
      lastY = e.clientY;
      try {
        overlay.setPointerCapture(e.pointerId);
      } catch {
        /* ignore pointer capture errors */
      }
    });

    overlay.addEventListener("pointermove", e => {
      const rect = overlay.getBoundingClientRect();
      const rx = e.clientX - rect.left;
      const ry = e.clientY - rect.top;

      if (pointerInside && prevPointerPxX > -500) {
        pointerVelX = Math.max(-18, Math.min(18, rx - prevPointerPxX));
        pointerVelY = Math.max(-18, Math.min(18, ry - prevPointerPxY));
      }
      prevPointerPxX = rx;
      prevPointerPxY = ry;
      pointerPxX = rx;
      pointerPxY = ry;
      pointerInside = true;

      pointerNormX = (rx / Math.max(1, rect.width)) * 2 - 1;
      pointerNormY = (ry / Math.max(1, rect.height)) * 2 - 1;

      if (!reduceMotion && stardust.length < 65 && Math.random() < 0.45) {
        stardust.push({
          x: rx + (Math.random() - 0.5) * 5,
          y: ry + (Math.random() - 0.5) * 5,
          vx: (Math.random() - 0.5) * 0.7,
          vy: -0.28 - Math.random() * 0.55,
          life: 1.0,
          decay: 0.030 + Math.random() * 0.02,
          size: 1.5 + Math.random() * 2.0,
          isGreen: Math.random() < 0.2
        });
      }

      if (isDragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        if (Math.abs(dx) + Math.abs(dy) > 3) dragMoved = true;
        dragYaw += dx * 0.012;
        dragPitch = Math.max(-0.82, Math.min(0.82, dragPitch + dy * 0.010));
        lastX = e.clientX;
        lastY = e.clientY;
      }
    });

    function endPointer(e) {
      if (!isDragging) return;
      isDragging = false;
      if (!dragMoved && !e.target.closest("button")) {
        const rect = overlay.getBoundingClientRect();
        const rx = e.clientX - rect.left;
        const ry = e.clientY - rect.top;
        triggerShockwave(rx / Math.max(1, rect.width), 1.0 - ry / Math.max(1, rect.height));
        spawnSparks(rx, ry, 18);
        for (let i = 0; i < modelPoints.length; i++) {
          const pt = modelPoints[i];
          if (pt.part === 4) continue;
          pt.vx += pt.scatX * 0.60;
          pt.vy += pt.scatY * 0.60;
          pt.vz += pt.scatZ * 0.60;
        }
      }
    }

    overlay.addEventListener("pointerup", endPointer);
    overlay.addEventListener("pointercancel", endPointer);
    overlay.addEventListener("pointerleave", () => {
      pointerInside = false;
      hoveringOrange = false;
      prevPointerPxX = -999;
      prevPointerPxY = -999;
      pointerVelX = 0;
      pointerVelY = 0;
      if (!isDragging) {
        pointerNormX = 0;
        pointerNormY = 0;
      }
    });

    /* ----- Lớp 1: WebGL Living Cosmic Background ----- */
    const gl = bgGlCanvas.getContext("webgl", { antialias: false, alpha: false });
    let bgProgram = null;
    let uBg = {};

    if (gl) {
      const vs = `
        attribute vec2 aPos;
        void main() {
          gl_Position = vec4(aPos, 0.0, 1.0);
        }
      `;

      const fs = `
        precision highp float;
        uniform vec2 uRes;
        uniform float uTime;
        uniform vec2 uMouse;
        uniform float uTheme;
        uniform float uShock;
        uniform vec2 uShockPos;
        uniform float uScatterAmt;

        mat2 rot(float a) {
          float s = sin(a), c = cos(a);
          return mat2(c, -s, s, c);
        }

        float silkNoise(vec2 p, float t) {
          float v = 0.0;
          float amp = 0.52;
          vec2 shift = vec2(t * 0.19, -t * 0.14);
          for (int i = 0; i < 4; i++) {
            p += sin(p.yx * 1.7 + shift) * 0.38;
            v += amp * sin(p.x * 1.4 + p.y * 1.15 + t * 0.42);
            p *= rot(0.64) * 1.62;
            amp *= 0.52;
          }
          return v * 0.5 + 0.5;
        }

        void main() {
          vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
          float dist = length(p);

          vec2 mPos = uMouse * 0.45;
          float mDist = length(p - mPos);
          vec2 wp = p + (p - mPos) * (-0.08 * exp(-mDist * 2.5));

          vec3 t0Base   = vec3(0.050, 0.024, 0.022);
          vec3 t0Edge   = vec3(0.18,  0.070, 0.045);
          vec3 t0Aurora = vec3(0.84,  0.34,  0.08);
          vec3 t0Acc    = vec3(0.72,  0.16,  0.32);

          vec3 t1Base   = vec3(0.024, 0.038, 0.088);
          vec3 t1Edge   = vec3(0.068, 0.115, 0.245);
          vec3 t1Aurora = vec3(0.16,  0.52,  0.85);
          vec3 t1Acc    = vec3(0.56,  0.22,  0.72);

          vec3 t2Base   = vec3(0.075, 0.028, 0.035);
          vec3 t2Edge   = vec3(0.24,  0.08,  0.09);
          vec3 t2Aurora = vec3(0.88,  0.38,  0.14);
          vec3 t2Acc    = vec3(0.82,  0.24,  0.36);

          float w01 = clamp(uTheme, 0.0, 1.0);
          float w12 = clamp(uTheme - 1.0, 0.0, 1.0);

          vec3 cBase   = mix(mix(t0Base,   t1Base,   w01), t2Base,   w12);
          vec3 cEdge   = mix(mix(t0Edge,   t1Edge,   w01), t2Edge,   w12);
          vec3 cAurora = mix(mix(t0Aurora, t1Aurora, w01), t2Aurora, w12);
          vec3 cAcc    = mix(mix(t0Acc,    t1Acc,    w01), t2Acc,    w12);

          vec3 col = mix(cBase, cEdge, smoothstep(0.16, 0.96, dist));
          float outerMask = smoothstep(0.21, 0.64, dist);

          float n1 = silkNoise(wp * 1.8, uTime * 0.78);
          float n2 = silkNoise(wp * 2.5 - vec2(1.5, 0.7), -uTime * 0.6);
          float curtain = sin(wp.x * 7.0 + sin(wp.y * 3.8 + uTime * 0.95) * 2.0 + uTime * 0.7) * 0.5 + 0.5;
          float topMask = smoothstep(-0.2, 0.55, p.y);

          col += cAurora * smoothstep(0.35, 0.88, n1) * outerMask * 0.44;
          col += cAcc * smoothstep(0.38, 0.90, n2) * outerMask * 0.40;
          col += mix(cAurora, vec3(1.0, 0.82, 0.45), 0.35) * curtain * smoothstep(0.45, 0.85, n1) * topMask * outerMask * 0.25;

          // Sóng thở đồng tâm dịu nhẹ
          float breathPhase = fract(dist * 2.2 - uTime * 0.22);
          float breathRing = sin(breathPhase * 3.14159) * smoothstep(0.24, 0.46, dist) * smoothstep(0.85, 0.42, dist);
          col += cAurora * breathRing * 0.12;

          // Vòng cổng thiên văn kép xoay ngược chiều
          float ang = atan(p.y, p.x + 0.00001);
          float rRing1 = 0.40 + uScatterAmt * 0.025;
          float dR1 = (dist - rRing1) * 75.0;
          float dash1 = smoothstep(-0.2, 0.3, sin(ang * 12.0 + uTime * 1.05));
          col += mix(cAurora, vec3(1.0, 0.78, 0.38), 0.5) * exp(-dR1 * dR1) * dash1 * 0.32;

          float rRing2 = 0.48 + uScatterAmt * 0.035;
          float dR2 = (dist - rRing2) * 90.0;
          float dash2 = smoothstep(0.1, 0.5, sin(ang * 24.0 - uTime * 0.75));
          col += cAcc * exp(-dR2 * dR2) * dash2 * 0.28;

          // 5 dải sóng địa hình ánh sáng 3D cuộn dưới đáy
          if (p.y < -0.14) {
            for (int w = 0; w < 5; w++) {
              float fw = float(w);
              float baseLineY = -0.21 - fw * 0.065;
              float waveY = baseLineY
                + sin(p.x * (4.5 + fw * 0.7) + uTime * (1.1 - fw * 0.1) + fw * 1.1) * 0.022
                + cos(p.x * 2.8 - uTime * 0.7 + uMouse.x * 1.4) * 0.013;
              float dyLine = (p.y - waveY) * (75.0 - fw * 6.0);
              float lineGlow = exp(-dyLine * dyLine);
              float edgeFade = smoothstep(0.75, 0.1, abs(p.x));
              col += mix(cAurora, cAcc, fw * 0.22) * lineGlow * edgeFade * (0.34 - fw * 0.045);
            }
          }

          vec2 floorDelta = p - vec2(0.0, -0.34);
          float floorGlow = exp(-(floorDelta.x * floorDelta.x * 8.0 + floorDelta.y * floorDelta.y * 50.0));
          col += vec3(0.68, 0.26, 0.06) * floorGlow * 0.34;

          float mouseRipple = sin(mDist * 34.0 - uTime * 6.0) * 0.5 + 0.5;
          col += mix(cAurora, vec3(1.0, 0.8, 0.4), 0.4) * mouseRipple * exp(-mDist * 5.2) * 0.20;

          if (uShock < 1.0) {
            vec2 sCenter = (uShockPos - 0.5) * vec2(uRes.x / min(uRes.x, uRes.y), uRes.y / min(uRes.x, uRes.y));
            float sd = length(p - sCenter);
            float dr = (sd - uShock * 1.3) * 18.0;
            float ring = exp(-dr * dr) * (1.0 - uShock);
            col += vec3(1.0, 0.65, 0.25) * ring * 0.46;
          }

          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }
      `;

      function compileShader(type, src) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          gl.deleteShader(s);
          return null;
        }
        return s;
      }

      const vShader = compileShader(gl.VERTEX_SHADER, vs);
      const fShader = compileShader(gl.FRAGMENT_SHADER, fs);
      if (vShader && fShader) {
        bgProgram = gl.createProgram();
        gl.attachShader(bgProgram, vShader);
        gl.attachShader(bgProgram, fShader);
        gl.linkProgram(bgProgram);

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
          gl.STATIC_DRAW
        );
        const loc = gl.getAttribLocation(bgProgram, "aPos");
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

        uBg = {
          res: gl.getUniformLocation(bgProgram, "uRes"),
          time: gl.getUniformLocation(bgProgram, "uTime"),
          mouse: gl.getUniformLocation(bgProgram, "uMouse"),
          theme: gl.getUniformLocation(bgProgram, "uTheme"),
          shock: gl.getUniformLocation(bgProgram, "uShock"),
          shockPos: gl.getUniformLocation(bgProgram, "uShockPos"),
          scatterAmt: gl.getUniformLocation(bgProgram, "uScatterAmt")
        };
      }
    }

    /* ----- Lớp 2: Quả Cam Hạt 3D Điêu Khắc & Mạng Lưới Sao Hậu Cảnh ----- */
    const ctx = ptCanvas.getContext("2d");

    function makeSoftHalo(rgb) {
      const c = document.createElement("canvas");
      c.width = 48;
      c.height = 48;
      const g = c.getContext("2d");
      const grad = g.createRadialGradient(24, 24, 0, 24, 24, 24);
      grad.addColorStop(0.0, `rgba(${rgb}, 0.72)`);
      grad.addColorStop(0.45, `rgba(${rgb}, 0.22)`);
      grad.addColorStop(1.0, `rgba(${rgb}, 0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, 48, 48);
      return c;
    }

    const HALO_ORANGE = makeSoftHalo("249, 115, 22");
    const HALO_LEAF   = makeSoftHalo("34, 197, 94");
    const HALO_GOLD   = makeSoftHalo("251, 191, 36");

    const bgNodes = [];
    for (let i = 0; i < 44; i++) {
      let u = Math.random();
      let v = Math.random();
      const du = u - 0.5, dv = v - 0.5;
      if (du * du + dv * dv < 0.07) {
        u = u < 0.5 ? u * 0.45 : 0.78 + u * 0.2;
      }
      bgNodes.push({
        u,
        v,
        vu: (Math.random() - 0.5) * 0.020,
        vv: (Math.random() - 0.5) * 0.020,
        r: 1.0 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        warm: i % 2 === 0
      });
    }

    const fireflies = [];
    for (let i = 0; i < 24; i++) {
      const side = i % 2 === 0 ? 0.04 + Math.random() * 0.22 : 0.74 + Math.random() * 0.22;
      fireflies.push({
        u: side,
        v: Math.random(),
        vy: 0.020 + Math.random() * 0.032,
        sway: 8 + Math.random() * 14,
        freq: 0.65 + Math.random() * 1.0,
        phase: Math.random() * Math.PI * 2,
        size: 5.5 + Math.random() * 8.0
      });
    }

    function addModelPoint(pt) {
      const len = Math.hypot(pt.x, pt.y, pt.z) || 1;
      const rx = pt.x / len;
      const ry = pt.y / len;
      const rz = pt.z / len;

      const swirlX = -rz;
      const swirlZ = rx;
      const unitSpread = 0.55 + ((modelPoints.length * 73) % 100) / 100 * 0.65;
      const randY = (((modelPoints.length * 37) % 100) / 100 - 0.5) * 0.5;

      pt.scatX = (rx * 0.95 + swirlX * 0.28) * unitSpread;
      pt.scatY = (ry * 0.90 + randY * 0.35) * unitSpread;
      pt.scatZ = (rz * 0.95 + swirlZ * 0.28) * unitSpread;

      pt.ox = 0;
      pt.oy = 0;
      pt.oz = 0;
      pt.vx = 0;
      pt.vy = 0;
      pt.vz = 0;

      modelPoints.push(pt);
    }

    function buildSculptedOrange() {
      modelPoints.length = 0;

      // 1. Thân Quả Cam 1.080 hạt + 10 rãnh múi cam + lúm đồng tiền đỉnh quả
      const N_BODY = 1080;
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < N_BODY; i++) {
        const u = (i + 0.5) / N_BODY;
        const cosPhi = 1 - 2 * u;
        const phi = Math.acos(cosPhi);
        const sinPhi = Math.sin(phi);
        const theta = goldenAngle * i;

        const segGroove = 1.0 - 0.026 * Math.pow(Math.abs(Math.sin(theta * 5.0)), 2.2) * sinPhi;
        const topDimple = 0.14 * Math.exp(-(phi * phi) / 0.048);
        const botDimple = 0.05 * Math.exp(-((Math.PI - phi) * (Math.PI - phi)) / 0.05);

        const rx = 1.05 * segGroove;
        const rz = 1.05 * segGroove;
        const x = rx * sinPhi * Math.cos(theta);
        const y = 0.91 * cosPhi - topDimple + botDimple - 0.08;
        const z = rz * sinPhi * Math.sin(theta);

        const segSlope = 0.08 * Math.sin(theta * 10.0) * sinPhi;
        const nx = sinPhi * Math.cos(theta) - segSlope * Math.sin(theta);
        const ny = cosPhi * 1.08;
        const nz = sinPhi * Math.sin(theta) + segSlope * Math.cos(theta);
        const nLen = Math.hypot(nx, ny, nz) || 1;

        addModelPoint({
          x, y, z,
          nx: nx / nLen,
          ny: ny / nLen,
          nz: nz / nLen,
          part: 0,
          size: 2.55 + (i % 3) * 0.4,
          phase: (i * 0.73) % (Math.PI * 2)
        });
      }

      // 2. Cuống gỗ 3D
      const STEM_RINGS = 15;
      const STEM_SIDES = 6;
      for (let r = 0; r < STEM_RINGS; r++) {
        const t = r / (STEM_RINGS - 1);
        const rad = 0.058 * (1 - 0.28 * t) + 0.022 * Math.pow(t, 4);
        const cx = 0.09 * t * t;
        const cy = 0.71 + 0.37 * t;
        const cz = 0.02 * t;
        for (let s = 0; s < STEM_SIDES; s++) {
          const a = (s / STEM_SIDES) * Math.PI * 2 + r * 0.4;
          const nx = Math.cos(a);
          const nz = Math.sin(a);
          addModelPoint({
            x: cx + nx * rad,
            y: cy,
            z: cz + nz * rad,
            nx, ny: 0.25, nz,
            part: 1,
            size: 2.3,
            phase: r * 0.5
          });
        }
      }

      // 3. Chiếc lá xanh mướt 3D có gân lá rõ nét
      const LEAF_ROWS = 26;
      for (let row = 1; row <= LEAF_ROWS; row++) {
        const u = row / LEAF_ROWS;
        const halfW = 0.255 * Math.sin(Math.pow(u, 0.72) * Math.PI) * (1.0 - 0.14 * u);
        const cols = Math.max(3, Math.round(3 + 11 * Math.sin(u * Math.PI)));

        for (let c = 0; c < cols; c++) {
          const v = cols === 1 ? 0 : (c / (cols - 1)) * 2 - 1;
          const isMidrib = Math.abs(v) < 0.13;
          const isSideVein = Math.abs(((u * 6 - Math.abs(v) * 1.4) % 1 + 1) % 1 - 0.5) < 0.09;

          const cup = 0.048 * Math.abs(v);
          const lx = -0.02 - u * 0.88;
          const ly = 0.86 + Math.sin(u * Math.PI * 0.80) * 0.31 + cup - u * u * 0.08;
          const lz = v * halfW + Math.sin(u * Math.PI) * 0.08;

          const nx = -0.18;
          const ny = 0.92;
          const nz = v * 0.38;
          const nl = Math.hypot(nx, ny, nz) || 1;

          addModelPoint({
            x: lx,
            y: ly,
            z: lz,
            nx: nx / nl,
            ny: ny / nl,
            nz: nz / nl,
            part: isMidrib || isSideVein ? 3 : 2,
            uLeaf: u,
            size: isMidrib ? 2.75 : 2.35,
            phase: u * 4.0 + v
          });
        }
      }

      // 4. Vành đai bụi sao mảnh quanh đế
      const N_RING = 98;
      for (let i = 0; i < N_RING; i++) {
        const ang = (i / N_RING) * Math.PI * 2;
        const rad = 1.50 + ((i % 3) - 1) * 0.045;
        const rx = Math.cos(ang) * rad;
        const rz = Math.sin(ang) * rad;
        addModelPoint({
          x: rx,
          y: -0.32 + rz * 0.18,
          z: rz,
          nx: 0, ny: 1, nz: 0,
          part: 4,
          size: 1.5 + (i % 3) * 0.38,
          phase: ang
        });
      }
    }
    buildSculptedOrange();

    function resizeCanvases() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (card && formMotesCanvas && fCtx) {
        const cRect = card.getBoundingClientRect();
        fw = Math.max(1, cRect.width);
        fh = Math.max(1, cRect.height);
        const fWpx = Math.max(1, Math.floor(fw * dpr));
        const fHpx = Math.max(1, Math.floor(fh * dpr));
        if (formMotesCanvas.width !== fWpx || formMotesCanvas.height !== fHpx) {
          formMotesCanvas.width = fWpx;
          formMotesCanvas.height = fHpx;
          fCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      }

      const rect = overlay.getBoundingClientRect();
      pw = Math.max(1, rect.width);
      ph = Math.max(1, rect.height);
      const w = Math.max(1, Math.floor(pw * dpr));
      const h = Math.max(1, Math.floor(ph * dpr));

      if (bgGlCanvas.width !== w || bgGlCanvas.height !== h) {
        bgGlCanvas.width = w;
        bgGlCanvas.height = h;
        if (gl) gl.viewport(0, 0, w, h);
      }

      if (ptCanvas.width !== w || ptCanvas.height !== h) {
        ptCanvas.width = w;
        ptCanvas.height = h;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }

    window.addEventListener("resize", resizeCanvases);
    if ("ResizeObserver" in window) {
      const ro = new ResizeObserver(() => resizeCanvases());
      ro.observe(overlay);
      if (card) ro.observe(card);
    }
    resizeCanvases();

    function maybeSpawnMeteor() {
      if (reduceMotion) return;
      if (meteors.length < 2 && Math.random() < 0.02) {
        meteors.push({
          x: pw * (0.18 + Math.random() * 0.78),
          y: 8 + Math.random() * ph * 0.28,
          vx: -4.6 - Math.random() * 2.8,
          vy: 2.0 + Math.random() * 1.7,
          len: 42 + Math.random() * 32,
          life: 1.0
        });
      }
    }

    function render3DScene(t, dt) {
      ctx.clearRect(0, 0, pw, ph);

      if (!bgProgram) {
        ctx.fillStyle = "#0d0707";
        ctx.fillRect(0, 0, pw, ph);
      }

      // Chòm sao nền trôi dịu & tự nối dây ánh sáng
      const starPositions = [];
      for (let i = 0; i < bgNodes.length; i++) {
        const n = bgNodes[i];
        if (!reduceMotion) {
          n.u += n.vu * dt;
          n.v += n.vv * dt;
          if (n.u < 0.02 || n.u > 0.98) n.vu *= -1;
          if (n.v < 0.02 || n.v > 0.98) n.vv *= -1;

          const du = n.u - 0.5, dv = n.v - 0.5;
          if (du * du + dv * dv < 0.055) {
            n.vu += du * 0.05;
            n.vv += dv * 0.05;
          }
        }

        const sx = n.u * pw - smoothMouseX * 9;
        const sy = n.v * ph - smoothMouseY * 7;
        const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.0 + n.phase));
        starPositions.push({ sx, sy });

        ctx.fillStyle = n.warm
          ? `rgba(253, 186, 116, ${0.52 * tw})`
          : `rgba(191, 219, 254, ${0.42 * tw})`;
        ctx.beginPath();
        ctx.arc(sx, sy, n.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.lineWidth = 0.75;
      for (let i = 0; i < starPositions.length; i++) {
        const a = starPositions[i];
        for (let j = i + 1; j < starPositions.length; j++) {
          const b = starPositions[j];
          const dx = a.sx - b.sx;
          const dy = a.sy - b.sy;
          const d2 = dx * dx + dy * dy;
          if (d2 < 4600) {
            const alpha = (1 - d2 / 4600) * 0.16;
            ctx.strokeStyle = `rgba(251, 146, 60, ${alpha})`;
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(b.sx, b.sy);
            ctx.stroke();
          }
        }
        if (pointerInside) {
          const mdx = a.sx - pointerPxX;
          const mdy = a.sy - pointerPxY;
          const md2 = mdx * mdx + mdy * mdy;
          if (md2 < 6800) {
            const mAlpha = (1 - md2 / 6800) * 0.24;
            ctx.strokeStyle = `rgba(253, 224, 140, ${mAlpha})`;
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(pointerPxX, pointerPxY);
            ctx.stroke();
          }
        }
      }

      // Đom đóm bay êm dọc rìa
      for (let i = 0; i < fireflies.length; i++) {
        const f = fireflies[i];
        if (!reduceMotion) {
          f.v -= f.vy * dt;
          if (f.v < -0.08) f.v = 1.08;
        }
        const fx = f.u * pw + Math.sin(t * f.freq + f.phase) * f.sway;
        const fy = f.v * ph;
        ctx.globalAlpha = 0.32 * (0.6 + 0.4 * Math.sin(t * 2.0 + f.phase));
        ctx.drawImage(HALO_GOLD, fx - f.size, fy - f.size, f.size * 2, f.size * 2);
      }
      ctx.globalAlpha = 1;

      // Sao băng nhẹ
      maybeSpawnMeteor();
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        m.x += m.vx;
        m.y += m.vy;
        m.life -= 0.022;
        if (m.life <= 0 || m.x < -80) {
          meteors.splice(i, 1);
          continue;
        }
        const mag = Math.hypot(m.vx, m.vy) || 1;
        const tx = m.x - (m.vx / mag) * m.len;
        const ty = m.y - (m.vy / mag) * m.len;
        const g = ctx.createLinearGradient(m.x, m.y, tx, ty);
        g.addColorStop(0, `rgba(255, 240, 200, ${0.72 * m.life})`);
        g.addColorStop(1, "rgba(249, 115, 22, 0)");
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }

      // Phép chiếu Quả Cam Hạt 3D & Vật lý vỡ nhẹ (22%)
      const autoYaw = reduceMotion ? 0 : t * 0.36;
      const spinDelta = slideSpinCur - slideSpinTarget;
      const yaw = curYaw + autoYaw + spinDelta;
      const pitch = curPitch;

      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);

      const fov = 3.6;
      const scaleBase = Math.min(pw, ph) * 0.315;
      const centerX = pw * 0.5;
      const centerY = ph * 0.50 + (reduceMotion ? 0 : Math.sin(t * 1.6) * 4.5);

      const orangeHitRadius = scaleBase * 1.05;
      if (pointerInside && !isDragging && !reduceMotion) {
        const distToOrange = Math.hypot(pointerPxX - centerX, pointerPxY - (centerY - scaleBase * 0.08));
        hoveringOrange = distToOrange < orangeHitRadius;
      } else if (isDragging) {
        hoveringOrange = false;
      }

      const targetVisualScatter = hoveringOrange ? 1.0 : 0.0;
      scatterVisualSmooth += (targetVisualScatter - scatterVisualSmooth) * 0.09;

      const lx = -0.48, ly = 0.64, lz = -0.60;
      const projected = new Array(modelPoints.length);

      for (let i = 0; i < modelPoints.length; i++) {
        const pt = modelPoints[i];
        let basePx = pt.x;
        let basePy = pt.y;
        let basePz = pt.z;

        if (!reduceMotion) {
          if (pt.part === 2 || pt.part === 3) {
            basePy += Math.sin(t * 2.4 - pt.uLeaf * 2.5) * 0.030 * pt.uLeaf;
          } else if (pt.part === 4) {
            const rs = t * 0.32;
            const rcx = basePx * Math.cos(rs) - basePz * Math.sin(rs);
            const rcz = basePx * Math.sin(rs) + basePz * Math.cos(rs);
            basePx = rcx;
            basePz = rcz;
          }
        }

        let targetOx = 0;
        let targetOy = 0;
        let targetOz = 0;

        if (pt.part !== 4 && hoveringOrange) {
          const gentleFloat = 0.14 * SCATTER_SCALE;
          targetOx = pt.scatX * SCATTER_SCALE + Math.sin(t * 2.1 + pt.phase) * gentleFloat;
          targetOy = pt.scatY * SCATTER_SCALE + Math.cos(t * 1.8 + pt.phase * 1.3) * gentleFloat;
          targetOz = pt.scatZ * SCATTER_SCALE + Math.sin(t * 2.3 + pt.phase * 0.8) * gentleFloat;
        }

        const stiffness = hoveringOrange ? 0.075 : 0.095;
        const damping = hoveringOrange ? 0.82 : 0.80;

        pt.vx = (pt.vx + (targetOx - pt.ox) * stiffness) * damping;
        pt.vy = (pt.vy + (targetOy - pt.oy) * stiffness) * damping;
        pt.vz = (pt.vz + (targetOz - pt.oz) * stiffness) * damping;

        pt.ox += pt.vx;
        pt.oy += pt.vy;
        pt.oz += pt.vz;

        const maxAllow = 0.16 + SCATTER_SCALE * 1.25;
        const curMag = Math.hypot(pt.ox, pt.oy, pt.oz);
        if (curMag > maxAllow) {
          const ratio = maxAllow / curMag;
          pt.ox *= ratio;
          pt.oy *= ratio;
          pt.oz *= ratio;
        }

        const px = basePx + pt.ox;
        const py = basePy + pt.oy;
        const pz = basePz + pt.oz;

        const x1 = px * cy - pz * sy;
        const z1 = px * sy + pz * cy;
        const y2 = py * cp - z1 * sp;
        const z2 = py * sp + z1 * cp;

        const nx1 = pt.nx * cy - pt.nz * sy;
        const nz1 = pt.nx * sy + pt.nz * cy;
        const ny2 = pt.ny * cp - nz1 * sp;
        const nz2 = pt.ny * sp + nz1 * cp;

        const persp = fov / (fov + z2 + 1.45);
        const sx = centerX + x1 * scaleBase * persp;
        const syScreen = centerY - y2 * scaleBase * persp;

        if (pointerInside && !isDragging && !reduceMotion && pt.part !== 4 && z2 < 0.25) {
          const dx = sx - pointerPxX;
          const dy = syScreen - pointerPxY;
          const hitR = 56;
          const d2 = dx * dx + dy * dy;
          if (d2 < hitR * hitR && d2 > 0.5) {
            const d = Math.sqrt(d2);
            const strength = (1 - d / hitR) * 0.036;
            const worldPushX = (dx / d) * strength + pointerVelX * 0.0006;
            const worldPushY = -(dy / d) * strength - pointerVelY * 0.0006;
            pt.vx += worldPushX * cy + 0.007 * pt.scatX;
            pt.vz += -worldPushX * sy + 0.007 * pt.scatZ;
            pt.vy += worldPushY;
          }
        }

        const dispMag = Math.min(1.0, curMag * 2.2);
        const isLeaf = pt.part === 2 || pt.part === 3;
        const rawDot = nx1 * lx + ny2 * ly + nz2 * lz;
        const ndotl = isLeaf ? (0.35 + 0.65 * Math.abs(rawDot)) : Math.max(0, rawDot);
        const frontFacing = isLeaf ? true : (nz2 < 0.08 + dispMag * 0.12);
        const rim = Math.pow(1.0 - Math.min(1.0, Math.abs(nz2)), 2.4);

        projected[i] = {
          sx,
          sy: syScreen,
          z: z2,
          r: pt.size * persp * (1.0 + dispMag * 0.08),
          part: pt.part,
          ndotl,
          rim,
          front: frontFacing,
          disp: dispMag,
          tw: 0.88 + 0.12 * Math.sin(t * 3.0 + pt.phase)
        };
      }

      projected.sort((a, b) => b.z - a.z);

      for (let i = 0; i < projected.length; i++) {
        const p = projected[i];

        if (p.part === 4) {
          const a = p.z < 0 ? 0.50 : 0.18;
          ctx.fillStyle = `rgba(253, 224, 140, ${a * p.tw})`;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, p.r, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        if (!p.front) {
          if (p.part === 0) {
            ctx.fillStyle = "rgba(154, 52, 18, 0.20)";
          } else if (p.part === 1) {
            ctx.fillStyle = "rgba(120, 53, 15, 0.22)";
          } else {
            ctx.fillStyle = "rgba(21, 128, 61, 0.22)";
          }
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, p.r * 0.78, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        let coreColor = "";
        let haloSprite = null;
        let haloAlpha = 0;

        if (p.part === 0) {
          const light = Math.min(1.0, p.ndotl * 0.85 + p.rim * 0.55 + p.disp * 0.18);
          haloSprite = HALO_ORANGE;
          haloAlpha = 0.16 + light * 0.14;

          if (p.ndotl > 0.76) {
            coreColor = `rgba(255, 235, 172, ${0.96 * p.tw})`;
          } else if (light > 0.52) {
            coreColor = `rgba(255, 146, 36, ${0.96 * p.tw})`;
          } else if (light > 0.24) {
            coreColor = `rgba(249, 102, 16, ${0.92 * p.tw})`;
          } else {
            coreColor = `rgba(194, 65, 12, ${0.86 * p.tw})`;
          }
        } else if (p.part === 1) {
          coreColor = p.ndotl > 0.45 ? "rgba(217, 119, 46, 0.95)" : "rgba(146, 64, 14, 0.92)";
        } else if (p.part === 3) {
          haloSprite = HALO_LEAF;
          haloAlpha = 0.24;
          coreColor = "rgba(187, 247, 208, 0.98)";
        } else {
          haloSprite = HALO_LEAF;
          haloAlpha = 0.17;
          coreColor = p.ndotl > 0.48 ? "rgba(74, 222, 128, 0.96)" : "rgba(22, 163, 74, 0.92)";
        }

        if (haloSprite) {
          ctx.globalAlpha = haloAlpha;
          const hs = p.r * 5.0;
          ctx.drawImage(haloSprite, p.sx - hs * 0.5, p.sy - hs * 0.5, hs, hs);
          ctx.globalAlpha = 1;
        }

        ctx.fillStyle = coreColor;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let i = stardust.length - 1; i >= 0; i--) {
        const s = stardust[i];
        s.x += s.vx;
        s.y += s.vy;
        s.vx *= 0.96;
        s.vy *= 0.96;
        s.life -= s.decay;
        if (s.life <= 0) {
          stardust.splice(i, 1);
          continue;
        }
        ctx.fillStyle = s.isGreen
          ? `rgba(134, 239, 172, ${s.life * 0.85})`
          : `rgba(253, 186, 116, ${s.life * 0.85})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * s.life, 0, Math.PI * 2);
        ctx.fill();
      }

      pointerVelX *= 0.8;
      pointerVelY *= 0.8;
    }

    let prevTime = performance.now();
    const startTime = prevTime;

    function animate(now) {
      if (document.hidden) {
        prevTime = now;
        requestAnimationFrame(animate);
        return;
      }

      const dt = Math.min(0.05, (now - prevTime) * 0.001);
      prevTime = now;
      const t = reduceMotion ? 0 : (now - startTime) * 0.001;

      smoothMouseX += (pointerNormX - smoothMouseX) * 0.08;
      smoothMouseY += (pointerNormY - smoothMouseY) * 0.08;
      bgThemeCur += (bgThemeTarget - bgThemeCur) * 0.08;
      slideSpinCur += (slideSpinTarget - slideSpinCur) * 0.068;

      if (shockwave < 1.1) {
        shockwave += dt * 1.1;
      }

      const wantYaw = 0.35 + smoothMouseX * 0.38 + (dragYaw - 0.35);
      const wantPitch = -0.22 + smoothMouseY * 0.24 + (dragPitch + 0.22);
      curYaw += (wantYaw - curYaw) * 0.1;
      curPitch += (wantPitch - curPitch) * 0.1;

      if (!reduceMotion) {
        renderFormAmbient(t, dt);
      }

      if (bgProgram) {
        gl.useProgram(bgProgram);
        gl.uniform2f(uBg.res, bgGlCanvas.width, bgGlCanvas.height);
        gl.uniform1f(uBg.time, t);
        gl.uniform2f(uBg.mouse, smoothMouseX, -smoothMouseY);
        gl.uniform1f(uBg.theme, bgThemeCur);
        gl.uniform1f(uBg.shock, shockwave);
        gl.uniform2f(uBg.shockPos, shockOrigin[0], shockOrigin[1]);
        gl.uniform1f(uBg.scatterAmt, scatterVisualSmooth);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      render3DScene(t, dt);

      if (!reduceMotion) {
        requestAnimationFrame(animate);
      }
    }

    requestAnimationFrame(animate);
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
    setMode,
    applyAuthTheme
  };
})();
