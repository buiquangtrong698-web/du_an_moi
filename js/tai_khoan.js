(function () {
  "use strict";

  const editModal = document.getElementById("editModal");
  const editButton = document.getElementById("editButton");
  const editForm = document.getElementById("editForm");
  const editAvatarInput = document.getElementById("editAvatarInput");
  const editAvatarPreview = document.getElementById("editAvatarPreview");
  const passwordModal = document.getElementById("passwordModal");
  const changePasswordButton = document.getElementById("changePasswordButton");
  const passwordForm = document.getElementById("passwordForm");
  const passwordFormError = document.getElementById("passwordFormError");
  const toast = document.getElementById("toast");

  let selectedAvatar = window.SteamCamProfile.defaultAvatar;
  let avatarReadPending = false;
  let avatarReadToken = 0;
  let toastTimer = null;

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  function closeModal() {
    editModal.classList.remove("open");
    editModal.setAttribute("aria-hidden", "true");
    editButton.focus();
  }

  function closePasswordModal() {
    if (!passwordModal) return;
    passwordModal.classList.remove("open");
    passwordModal.setAttribute("aria-hidden", "true");
    if (passwordForm) passwordForm.reset();
    if (passwordFormError) passwordFormError.textContent = "";
    if (changePasswordButton) changePasswordButton.focus();
  }

  editButton.addEventListener("click", () => {
    const profile = window.SteamCamProfile.get();
    document.getElementById("editFullName").value = profile
      ? profile.fullName
      : document.getElementById("fullName").textContent;
    document.getElementById("editNickname").value = profile
      ? profile.nickname
      : document.getElementById("nickname").textContent;
    document.getElementById("editIntroduction").value = profile ? profile.introduction || "" : "";
    avatarReadToken += 1;
    avatarReadPending = false;
    selectedAvatar = profile && profile.avatar ? profile.avatar : window.SteamCamProfile.defaultAvatar;
    editAvatarPreview.src = selectedAvatar;
    editAvatarInput.value = "";
    editModal.classList.add("open");
    editModal.setAttribute("aria-hidden", "false");
  });

  editAvatarInput.addEventListener("change", event => {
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
      editAvatarPreview.src = selectedAvatar;
    };
    reader.onerror = () => {
      if (readToken !== avatarReadToken) return;
      avatarReadPending = false;
      input.value = "";
      window.SteamCamUI?.error("Không thể đọc ảnh này. Hãy thử chọn ảnh khác.");
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("closeModal").addEventListener("click", closeModal);
  document.getElementById("cancelModal").addEventListener("click", closeModal);
  editModal.addEventListener("click", event => {
    if (event.target === editModal) closeModal();
  });

  editForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (avatarReadPending) {
      window.SteamCamUI?.error("Ảnh vẫn đang được tải. Vui lòng đợi một chút.");
      return;
    }
    const oldProfile = window.SteamCamProfile.get() || {};
    const profile = {
      fullName: document.getElementById("editFullName").value.trim(),
      nickname: document.getElementById("editNickname").value.trim(),
      username: oldProfile.username || "nguyenminh",
      role: oldProfile.role || "user",
      avatar: selectedAvatar,
      email: oldProfile.email || "",
      introduction: document.getElementById("editIntroduction").value.trim()
    };
    if (!profile.fullName || !profile.nickname) {
      window.SteamCamUI?.error("Vui lòng nhập họ tên và biệt danh.");
      return;
    }
    try {
      await window.SteamCamProfile.save(profile);
    } catch (error) {
      window.SteamCamUI?.error(error.message);
      return;
    }
    closeModal();
    showToast("Đã lưu thay đổi");
  });

  if (changePasswordButton && passwordModal && passwordForm) {
    changePasswordButton.addEventListener("click", () => {
      passwordForm.reset();
      if (passwordFormError) passwordFormError.textContent = "";
      passwordModal.classList.add("open");
      passwordModal.setAttribute("aria-hidden", "false");
      document.getElementById("currentPasswordInput")?.focus();
    });

    document.getElementById("closePasswordModal")?.addEventListener("click", closePasswordModal);
    document.getElementById("cancelPasswordModal")?.addEventListener("click", closePasswordModal);
    passwordModal.addEventListener("click", event => {
      if (event.target === passwordModal) closePasswordModal();
    });

    passwordForm.addEventListener("submit", async event => {
      event.preventDefault();
      const currentPassword = document.getElementById("currentPasswordInput").value;
      const newPassword = document.getElementById("newPasswordInput").value;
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

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      if (passwordModal && passwordModal.classList.contains("open")) {
        closePasswordModal();
      } else if (editModal.classList.contains("open")) {
        closeModal();
      }
    }
  });

  document.getElementById("logoutButton").addEventListener("click", async () => {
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
