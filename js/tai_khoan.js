(function () {
  "use strict";

  const editModal = document.getElementById("editModal");
  const editButton = document.getElementById("editButton");
  const editForm = document.getElementById("editForm");
  const editAvatarInput = document.getElementById("editAvatarInput");
  const editAvatarPreview = document.getElementById("editAvatarPreview");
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
    if (!file.type.startsWith("image/")) {
      input.value = "";
      showToast("Vui lòng chọn một tệp hình ảnh.");
      return;
    }
    if (file.size > 1572864) {
      input.value = "";
      showToast("Ảnh đại diện cần có dung lượng tối đa 1,5 MB.");
      return;
    }

    avatarReadPending = true;
    const reader = new FileReader();
    reader.onload = () => {
      if (readToken !== avatarReadToken) return;
      avatarReadPending = false;
      if (typeof reader.result !== "string") {
        showToast("Không thể đọc ảnh này. Hãy thử chọn ảnh khác.");
        return;
      }
      selectedAvatar = reader.result;
      editAvatarPreview.src = selectedAvatar;
    };
    reader.onerror = () => {
      if (readToken !== avatarReadToken) return;
      avatarReadPending = false;
      input.value = "";
      showToast("Không thể đọc ảnh này. Hãy thử chọn ảnh khác.");
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("closeModal").addEventListener("click", closeModal);
  document.getElementById("cancelModal").addEventListener("click", closeModal);

  editForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (avatarReadPending) {
      showToast("Ảnh vẫn đang được tải. Vui lòng đợi một chút.");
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
      showToast("Vui lòng nhập họ tên và biệt danh.");
      return;
    }
    try {
      await window.SteamCamProfile.save(profile);
    } catch (error) {
      showToast(error.message);
      return;
    }
    closeModal();
    showToast("Đã lưu thay đổi");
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
      showToast(error.message);
    } finally {
      window.SteamCamAPI.clearSession();
      window.location.href = "dang_nhap.html";
    }
  });
})();
