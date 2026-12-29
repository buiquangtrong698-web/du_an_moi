(function () {
  "use strict";

  const editModal = document.getElementById("editModal");
  const editButton = document.getElementById("editButton");
  const inlineEditInfoBtn = document.getElementById("inlineEditInfoBtn");
  const editBioQuickBtn = document.getElementById("editBioQuickBtn");
  const quickAvatarEditBtn = document.getElementById("quickAvatarEditBtn");

  const editForm = document.getElementById("editForm");
  const editFullName = document.getElementById("editFullName");
  const editNickname = document.getElementById("editNickname");
  const editIntroduction = document.getElementById("editIntroduction");
  const editIntroCounter = document.getElementById("editIntroCounter");
  const editAvatarInput = document.getElementById("editAvatarInput");
  const editAvatarPreview = document.getElementById("editAvatarPreview");
  const editAvatarThumbBtn = document.getElementById("editAvatarThumbBtn");
  const resetAvatarBtn = document.getElementById("resetAvatarBtn");
  const editAvatarHint = document.getElementById("editAvatarHint");
  const saveProfileSubmitBtn = document.getElementById("saveProfileSubmitBtn");

  const idPassCard = document.getElementById("idPassCard");

  const passwordModal = document.getElementById("passwordModal");
  const changePasswordButton = document.getElementById("changePasswordButton");
  const passwordForm = document.getElementById("passwordForm");
  const newPasswordInput = document.getElementById("newPasswordInput");
  const newPwMeter = document.getElementById("newPwMeter");
  const newPwMeterText = document.getElementById("newPwMeterText");
  const passwordFormError = document.getElementById("passwordFormError");
  const toast = document.getElementById("toast");

  const DEFAULT_AVATAR_HINT = "Hỗ trợ JPEG, PNG, WebP hoặc GIF tối đa 1,5 MB.";

  let selectedAvatar = window.SteamCamProfile.defaultAvatar;
  let avatarReadPending = false;
  let avatarReadToken = 0;
  let toastTimer = null;
  let lastTriggerEl = editButton;

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  function updateIntroCounter() {
    if (!editIntroduction || !editIntroCounter) return;
    editIntroCounter.textContent = `${editIntroduction.value.length} / 5000`;
  }

  if (editIntroduction) {
    editIntroduction.addEventListener("input", updateIntroCounter);
  }

  /* ---------- 1. Thẻ Định Danh Thành Viên 3D (Nghiêng Hologram & Lật 2 mặt) ---------- */
  if (idPassCard) {
    const finePointer = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function togglePassFlip() {
      const flipped = idPassCard.classList.toggle("is-flipped");
      idPassCard.setAttribute("aria-pressed", String(flipped));
    }

    idPassCard.addEventListener("click", () => {
      togglePassFlip();
    });

    idPassCard.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        togglePassFlip();
      }
    });

    if (finePointer && !reduceMotion) {
      idPassCard.addEventListener("pointermove", (event) => {
        const rect = idPassCard.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const px = (event.clientX - rect.left) / rect.width;
        const py = (event.clientY - rect.top) / rect.height;
        const rx = (0.5 - py) * 18;
        const ry = (px - 0.5) * 22;

        idPassCard.classList.add("is-tilting");
        idPassCard.style.setProperty("--pass-rx", `${rx.toFixed(2)}deg`);
        idPassCard.style.setProperty("--pass-ry", `${ry.toFixed(2)}deg`);
        idPassCard.style.setProperty("--pass-gx", `${(px * 100).toFixed(1)}%`);
        idPassCard.style.setProperty("--pass-gy", `${(py * 100).toFixed(1)}%`);
      });

      idPassCard.addEventListener("pointerleave", () => {
        idPassCard.classList.remove("is-tilting");
        idPassCard.style.setProperty("--pass-rx", "0deg");
        idPassCard.style.setProperty("--pass-ry", "0deg");
        idPassCard.style.setProperty("--pass-gx", "50%");
        idPassCard.style.setProperty("--pass-gy", "50%");
      });
    }
  }

  /* ---------- 3. Hộp thoại Chỉnh sửa hồ sơ ---------- */
  function openEditModal(options = {}) {
    if (!editModal) return;
    const { focusField = "name", triggerFile = false, triggerEl = editButton } = options;
    lastTriggerEl = triggerEl || editButton;

    const profile = window.SteamCamProfile.get();
    if (editFullName) {
      editFullName.value = profile
        ? profile.fullName
        : (document.getElementById("fullName")?.textContent || "");
    }
    if (editNickname) {
      editNickname.value = profile
        ? profile.nickname
        : (document.getElementById("nickname")?.textContent || "");
    }
    if (editIntroduction) {
      editIntroduction.value = profile ? profile.introduction || "" : "";
    }
    updateIntroCounter();

    avatarReadToken += 1;
    avatarReadPending = false;
    selectedAvatar = profile && profile.avatar ? profile.avatar : window.SteamCamProfile.defaultAvatar;
    if (editAvatarPreview) editAvatarPreview.src = selectedAvatar;
    if (editAvatarInput) editAvatarInput.value = "";
    if (editAvatarHint) editAvatarHint.textContent = DEFAULT_AVATAR_HINT;

    editModal.classList.add("open");
    editModal.setAttribute("aria-hidden", "false");

    if (triggerFile && editAvatarInput) {
      setTimeout(() => editAvatarInput.click(), 60);
    } else if (focusField === "bio" && editIntroduction) {
      editIntroduction.focus();
    } else if (editFullName) {
      editFullName.focus();
    }
  }

  function closeModal() {
    if (!editModal) return;
    editModal.classList.remove("open");
    editModal.setAttribute("aria-hidden", "true");
    if (lastTriggerEl && typeof lastTriggerEl.focus === "function") {
      lastTriggerEl.focus();
    }
  }

  editButton?.addEventListener("click", () => openEditModal({ focusField: "name", triggerEl: editButton }));
  inlineEditInfoBtn?.addEventListener("click", () => openEditModal({ focusField: "name", triggerEl: inlineEditInfoBtn }));
  editBioQuickBtn?.addEventListener("click", () => openEditModal({ focusField: "bio", triggerEl: editBioQuickBtn }));
  quickAvatarEditBtn?.addEventListener("click", () => openEditModal({ triggerFile: true, triggerEl: quickAvatarEditBtn }));

  editAvatarThumbBtn?.addEventListener("click", () => {
    editAvatarInput?.click();
  });

  resetAvatarBtn?.addEventListener("click", () => {
    avatarReadToken += 1;
    avatarReadPending = false;
    selectedAvatar = window.SteamCamProfile.defaultAvatar;
    if (editAvatarPreview) editAvatarPreview.src = selectedAvatar;
    if (editAvatarInput) editAvatarInput.value = "";
    if (editAvatarHint) editAvatarHint.textContent = "Đã đặt về ảnh đại diện mặc định.";
  });

  editAvatarInput?.addEventListener("change", (event) => {
    const input = event.currentTarget;
    const file = input.files[0];
    const readToken = ++avatarReadToken;
    avatarReadPending = false;
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      input.value = "";
      window.SteamCamUI?.error("Chỉ hỗ trợ ảnh JPEG, PNG, WebP hoặc GIF.");
      return;
    }
    if (file.size > 1572864) {
      input.value = "";
      window.SteamCamUI?.error("Ảnh đại diện cần có dung lượng tối đa 1,5 MB.");
      return;
    }

    avatarReadPending = true;
    const reader = new FileReader();
    reader.onload = () => {
      if (readToken !== avatarReadToken) return;
      avatarReadPending = false;
      if (typeof reader.result !== "string") {
        window.SteamCamUI?.error("Không thể đọc ảnh này. Hãy thử chọn ảnh khác.");
        return;
      }
      selectedAvatar = reader.result;
      if (editAvatarPreview) editAvatarPreview.src = selectedAvatar;
      if (editAvatarHint) editAvatarHint.textContent = `Đã chọn: ${file.name}`;
    };
    reader.onerror = () => {
      if (readToken !== avatarReadToken) return;
      avatarReadPending = false;
      input.value = "";
      window.SteamCamUI?.error("Không thể đọc ảnh này. Hãy thử chọn ảnh khác.");
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("closeModal")?.addEventListener("click", closeModal);
  document.getElementById("cancelModal")?.addEventListener("click", closeModal);
  editModal?.addEventListener("click", (event) => {
    if (event.target === editModal) closeModal();
  });

  editForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (avatarReadPending) {
      window.SteamCamUI?.error("Ảnh vẫn đang được tải. Vui lòng đợi một chút.");
      return;
    }
    const oldProfile = window.SteamCamProfile.get() || {};
    const profile = {
      fullName: editFullName.value.trim(),
      nickname: editNickname.value.trim(),
      username: oldProfile.username || "thanhvien",
      role: oldProfile.role || "user",
      avatar: selectedAvatar,
      email: oldProfile.email || "",
      introduction: editIntroduction.value.trim()
    };
    if (!profile.fullName || !profile.nickname) {
      window.SteamCamUI?.error("Vui lòng nhập đầy đủ họ tên và biệt danh.");
      return;
    }

    if (saveProfileSubmitBtn) saveProfileSubmitBtn.disabled = true;
    try {
      await window.SteamCamProfile.save(profile);
    } catch (error) {
      window.SteamCamUI?.error(error.message);
      return;
    } finally {
      if (saveProfileSubmitBtn) saveProfileSubmitBtn.disabled = false;
    }

    closeModal();
    showToast("Đã cập nhật hồ sơ & thẻ thành viên 3D!");

    if (idPassCard && window.steamCamFX?.sparks) {
      const rect = idPassCard.getBoundingClientRect();
      window.steamCamFX.sparks(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5, 12);
    }
  });

  /* ---------- 4. Hộp thoại Đổi mật khẩu + Đo độ mạnh mật khẩu ---------- */
  function evaluatePwStrength(val) {
    if (!val) return { level: 0, label: "" };
    let score = 0;
    if (val.length >= 6) score += 1;
    if (val.length >= 10) score += 1;
    if (/[A-Z]/.test(val) && /[a-z]/.test(val)) score += 1;
    if (/\d/.test(val) || /[^A-Za-z0-9]/.test(val)) score += 1;
    const level = Math.max(1, Math.min(4, score));
    const labels = ["", "Yếu", "Trung bình", "Khá tốt", "Rất mạnh"];
    return { level, label: labels[level] };
  }

  function resetPwMeter() {
    if (!newPwMeter || !newPwMeterText) return;
    newPwMeter.dataset.level = "0";
    newPwMeter.classList.remove("is-visible");
    newPwMeterText.textContent = "";
  }

  if (newPasswordInput && newPwMeter && newPwMeterText) {
    newPasswordInput.addEventListener("input", () => {
      const { level, label } = evaluatePwStrength(newPasswordInput.value);
      newPwMeter.dataset.level = String(level);
      newPwMeter.classList.toggle("is-visible", level > 0);
      newPwMeterText.textContent = label;
    });
  }

  function closePasswordModal() {
    if (!passwordModal) return;
    passwordModal.classList.remove("open");
    passwordModal.setAttribute("aria-hidden", "true");
    if (passwordForm) passwordForm.reset();
    resetPwMeter();
    if (passwordFormError) passwordFormError.textContent = "";
    if (changePasswordButton) changePasswordButton.focus();
  }

  if (changePasswordButton && passwordModal && passwordForm) {
    changePasswordButton.addEventListener("click", () => {
      passwordForm.reset();
      resetPwMeter();
      if (passwordFormError) passwordFormError.textContent = "";
      passwordModal.classList.add("open");
      passwordModal.setAttribute("aria-hidden", "false");
      document.getElementById("currentPasswordInput")?.focus();
    });

    document.getElementById("closePasswordModal")?.addEventListener("click", closePasswordModal);
    document.getElementById("cancelPasswordModal")?.addEventListener("click", closePasswordModal);
    passwordModal.addEventListener("click", (event) => {
      if (event.target === passwordModal) closePasswordModal();
    });

    passwordForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const currentPassword = document.getElementById("currentPasswordInput").value;
      const newPassword = newPasswordInput.value;
      const confirmNewPassword = document.getElementById("confirmNewPasswordInput").value;

      if (passwordFormError) passwordFormError.textContent = "";
      if (newPassword.length < 6) {
        const msg = "Mật khẩu mới cần có ít nhất 6 ký tự.";
        if (passwordFormError) passwordFormError.textContent = msg;
        window.SteamCamUI?.error(msg);
        return;
      }
      if (newPassword !== confirmNewPassword) {
        const msg = "Mật khẩu mới nhập lại chưa khớp.";
        if (passwordFormError) passwordFormError.textContent = msg;
        window.SteamCamUI?.error(msg);
        return;
      }

      const submitBtn = document.getElementById("savePasswordButton");
      if (submitBtn) submitBtn.disabled = true;
      try {
        const result = await window.SteamCamAPI.request("/auth/change-password", {
          method: "POST",
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword
          })
        });
        if (result && result.csrf_token) {
          window.SteamCamAPI.setCsrfToken(result.csrf_token);
        }
        closePasswordModal();
        showToast("Đã đổi mật khẩu & thu hồi các phiên cũ.");
      } catch (error) {
        if (passwordFormError) {
          passwordFormError.textContent = error.message;
        }
        window.SteamCamUI?.error(error.message);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (passwordModal && passwordModal.classList.contains("open")) {
        closePasswordModal();
      } else if (editModal && editModal.classList.contains("open")) {
        closeModal();
      }
    }
  });

  /* ---------- 5. Đăng xuất an toàn ---------- */
  document.getElementById("logoutButton")?.addEventListener("click", async () => {
    const message = "Bạn có chắc muốn đăng xuất khỏi tài khoản không?";
    const confirmed = window.SteamCamConfirm?.ask
      ? await window.SteamCamConfirm.ask({
          title: "Xác nhận đăng xuất?",
          message,
          confirmLabel: "Đăng xuất"
        })
      : window.confirm(message);
    if (!confirmed) return;

    try {
      await window.SteamCamAPI.request("/auth/logout", { method: "POST" });
    } catch (error) {
      window.SteamCamUI?.error(error.message);
    } finally {
      window.SteamCamAPI.clearSession();
      window.SteamCamProfile?.refresh(null, false);
      window.location.href = "dang_nhap.html";
    }
  });
})();
