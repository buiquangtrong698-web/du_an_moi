(function () {
  "use strict";
  if (window.SteamCamUI && window.SteamCamUI.error) return;

  // Tự nạp CSS cùng thư mục ../css/error-popup.css
  try {
    var me = document.currentScript && document.currentScript.src;
    var cssHref = me ? me.replace(/\/js\/[^/]*$/, "/css/error-popup.css?v=2") : "../css/error-popup.css?v=2";
    if (!document.querySelector('link[data-error-popup]')) {
      var l = document.createElement("link");
      l.rel = "stylesheet"; l.href = cssHref; l.setAttribute("data-error-popup", "1");
      document.head.appendChild(l);
    }
  } catch (e) { /* ignore */ }

  var overlay = null, lastMsg = "", lastAt = 0, nextFocus = null;

  function build() {
    overlay = document.createElement("div");
    overlay.className = "err-popup-overlay";
    overlay.innerHTML =
      '<div class="err-popup" role="alertdialog" aria-modal="true" aria-labelledby="errPopupTitle" aria-describedby="errPopupMsg">' +
      '<div class="err-popup-icon" aria-hidden="true">!</div>' +
      '<h3 id="errPopupTitle" class="err-popup-title"></h3>' +
      '<p id="errPopupMsg" class="err-popup-msg"></p>' +
      '<button type="button" class="err-popup-btn">Đã hiểu</button></div>';
    document.body.appendChild(overlay);
    overlay.addEventListener("click", function (e) { if (e.target === overlay) close(); });
    overlay.querySelector(".err-popup-btn").addEventListener("click", close);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && overlay.classList.contains("open")) close();
    });
  }

  function close() {
    if (!overlay) return;
    overlay.classList.remove("open");
    var target = nextFocus;
    nextFocus = null;
    if (target && target.focus) { try { target.focus(); } catch (e) { /* ignore */ } }
  }

  function normalize(msg) {
    if (msg && typeof msg === "object") msg = msg.message || String(msg);
    msg = String(msg || "").trim();
    return msg || "Đã xảy ra lỗi không xác định. Vui lòng thử lại.";
  }

  function showError(message, title, focusEl) {
    var text = normalize(message);
    var now = Date.now();
    if (text === lastMsg && now - lastAt < 800) return; // chống bật trùng
    lastMsg = text; lastAt = now;
    function render() {
      if (!overlay) build();
      overlay.querySelector(".err-popup-title").textContent = title || "Thông báo lỗi";
      overlay.querySelector(".err-popup-msg").textContent = text;
      nextFocus = focusEl || document.activeElement;
      overlay.classList.add("open");
      overlay.querySelector(".err-popup-btn").focus();
    }
    if (document.body) render(); else document.addEventListener("DOMContentLoaded", render);
  }

  window.SteamCamUI = Object.assign(window.SteamCamUI || {}, { error: showError });

  // ===== Rà soát & chặn lỗi nhập liệu trên tất cả form (thay tooltip mặc định) =====
  function lowerFirst(s) { return s ? s.charAt(0).toLowerCase() + s.slice(1) : s; }
  function capFirst(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  function getFieldLabel(el) {
    var raw = el.getAttribute("data-label") || "";
    if (!raw) {
      var lbl = el.id ? document.querySelector('label[for="' + el.id + '"]') : null;
      if (!lbl && el.closest) lbl = el.closest("label");
      if (lbl) {
        var fl = lbl.querySelector(".field-label");
        if (fl) {
          raw = fl.textContent;
        } else {
          var clone = lbl.cloneNode(true);
          clone.querySelectorAll("input, textarea, select, button, svg, small, .password-strength, .password-match-hint").forEach(function (n) { n.remove(); });
          raw = clone.textContent;
        }
      }
    }
    if (!raw) raw = el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.name || "thông tin này";
    raw = String(raw)
      .replace(/\(không bắt buộc\)/gi, "")
      .replace(/[\*\:]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return raw || "thông tin này";
  }

  function validateField(el) {
    if (!el || el.disabled || el.type === "hidden" || el.type === "submit" || el.type === "button") return "";
    if (el.offsetParent === null && el.type !== "file") return "";

    var label = getFieldLabel(el);
    var lower = lowerFirst(label);
    var cap = capFirst(label);
    var v = el.validity;
    var isChoose = el.tagName === "SELECT" || el.type === "file" || el.type === "checkbox" || el.type === "radio" || el.type === "date" || el.type === "time";

    // Bắt cả trường hợp chỉ nhập toàn khoảng trắng cho ô text/textarea/email bắt buộc
    var isTextLike = el.tagName === "TEXTAREA" || el.type === "text" || el.type === "email" || el.type === "search" || el.type === "url";
    var blankRequired = el.required && isTextLike && String(el.value || "").trim() === "";

    if ((v && v.valueMissing) || blankRequired) {
      if (isChoose) return "Bạn chưa chọn " + lower + ".";
      if (lower.indexOf("nhập ") === 0) return "Bạn chưa " + lower + ".";
      return "Bạn chưa nhập " + lower + ".";
    }
    if (!v || v.valid) return "";
    if (v.typeMismatch) {
      if (el.type === "email") return "Email không đúng định dạng.";
      return cap + " không đúng định dạng.";
    }
    if (v.tooShort) return cap + " cần có ít nhất " + el.minLength + " ký tự.";
    if (v.tooLong) return cap + " chỉ được tối đa " + el.maxLength + " ký tự.";
    if (v.rangeUnderflow) return cap + " phải từ " + el.min + " trở lên.";
    if (v.rangeOverflow) return cap + " tối đa là " + el.max + ".";
    if (v.patternMismatch) return cap + " chưa đúng định dạng.";
    return el.validationMessage || (cap + " không hợp lệ.");
  }

  function disableNativeValidation() {
    document.querySelectorAll("form").forEach(function (f) { f.noValidate = true; });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", disableNativeValidation);
  } else {
    disableNativeValidation();
  }

  // Dự phòng cho form tạo động chưa kịp gắn noValidate
  document.addEventListener("invalid", function (e) {
    e.preventDefault();
    var el = e.target;
    var msg = validateField(el);
    if (msg) showError(msg, "Thiếu hoặc sai thông tin", el);
  }, true);

  // Chặn submit ở pha capture để kiểm tra toàn bộ input trước khi gửi
  document.addEventListener("submit", function (e) {
    var form = e.target;
    if (!form || form.tagName !== "FORM") return;
    form.noValidate = true;
    var els = form.elements;
    for (var i = 0; i < els.length; i++) {
      var msg = validateField(els[i]);
      if (msg) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (window.SteamCamAuthUI && window.SteamCamAuthUI.shakePanel) {
          window.SteamCamAuthUI.shakePanel(form);
        }
        showError(msg, "Thiếu hoặc sai thông tin", els[i]);
        return;
      }
    }
  }, true);

  // Lỗi không ai bắt: hiện khung thay vì chỉ ghi console
  window.addEventListener("unhandledrejection", function (e) {
    var r = e.reason;
    if (r && r.name === "AbortError") return;
    showError(r && r.message ? r.message : "Yêu cầu không thành công. Vui lòng thử lại.");
  });
  window.addEventListener("error", function (e) {
    if (!e || !e.error || e.message === "Script error.") return;
    showError(e.error.message || e.message || "Đã xảy ra lỗi không mong muốn.");
  });
})();
