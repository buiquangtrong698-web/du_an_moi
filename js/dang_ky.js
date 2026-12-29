const registerForm = document.getElementById("registerForm");
const profileForm = document.getElementById("profileForm");
const registerPanel = document.getElementById("registerPanel");
const profilePanel = document.getElementById("profilePanel");
const registerStepper = document.getElementById("registerStepper");
const stepIndicator1 = document.getElementById("stepIndicator1");
const stepIndicator2 = document.getElementById("stepIndicator2");
const registerPassword = document.getElementById("registerPassword");
const confirmPassword = document.getElementById("confirmPassword");
const registerEmail = document.getElementById("registerEmail");
const passwordStrength = document.getElementById("passwordStrength");
const passwordStrengthLabel = document.getElementById("passwordStrengthLabel");
const passwordMatchHint = document.getElementById("passwordMatchHint");
const profileIntroduction = document.getElementById("profileIntroduction");
const introCounter = document.getElementById("introCounter");
const avatarInput = document.getElementById("avatarInput");
const avatarPreview = document.getElementById("avatarPreview");
const avatarPreviewBtn = document.getElementById("avatarPreviewBtn");
const avatarClearBtn = document.getElementById("avatarClearBtn");
const avatarHint = document.getElementById("avatarHint");
const profileSubmitBtn = document.getElementById("profileSubmitBtn");
const defaultAvatarSrc = window.SteamCamProfile?.defaultAvatar || "../img/avatar-default.svg";
let pendingUsername = "";
let uploadedAvatar = "";

function setStep(step) {
  const isStepTwo = step === 2;
  registerPanel.hidden = isStepTwo;
  profilePanel.hidden = !isStepTwo;

  if (registerStepper) {
    registerStepper.classList.toggle("is-step-two", isStepTwo);
  }
  if (stepIndicator1) {
    stepIndicator1.classList.toggle("is-active", !isStepTwo);
    stepIndicator1.classList.toggle("is-done", isStepTwo);
  }
  if (stepIndicator2) {
    stepIndicator2.classList.toggle("is-active", isStepTwo);
  }

  const activePanel = isStepTwo ? profilePanel : registerPanel;
  const enterClass = isStepTwo ? "is-entering-forward" : "is-entering-backward";
  activePanel.classList.remove("is-entering", "is-entering-forward", "is-entering-backward");
  void activePanel.offsetWidth;
  activePanel.classList.add(enterClass);
}

function evaluatePasswordStrength(value) {
  if (!value) return { level: 0, label: "" };
  let score = 0;
  if (value.length >= 6) score += 1;
  if (value.length >= 10) score += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
  if (/\d/.test(value) || /[^A-Za-z0-9]/.test(value)) score += 1;
  const level = Math.max(1, Math.min(4, score));
  const labels = ["", "Yếu", "Trung bình", "Khá tốt", "Rất mạnh"];
  return { level, label: labels[level] };
}

function updatePasswordMatch() {
  if (!passwordMatchHint) return;
  const pass = registerPassword.value;
  const confirm = confirmPassword.value;
  passwordMatchHint.classList.remove("is-match", "is-mismatch");
  if (!confirm) {
    passwordMatchHint.textContent = "";
    return;
  }
  if (pass === confirm) {
    passwordMatchHint.textContent = "✓ Mật khẩu trùng khớp";
    passwordMatchHint.classList.add("is-match");
  } else {
    passwordMatchHint.textContent = "Mật khẩu nhập lại chưa khớp";
    passwordMatchHint.classList.add("is-mismatch");
  }
}

if (registerPassword && passwordStrength && passwordStrengthLabel) {
  registerPassword.addEventListener("input", () => {
    const { level, label } = evaluatePasswordStrength(registerPassword.value);
    passwordStrength.dataset.level = String(level);
    passwordStrength.classList.toggle("is-visible", level > 0);
    passwordStrengthLabel.textContent = label;
    updatePasswordMatch();
  });
}

if (confirmPassword) {
  confirmPassword.addEventListener("input", updatePasswordMatch);
}

if (profileIntroduction && introCounter) {
  profileIntroduction.addEventListener("input", () => {
    introCounter.textContent = `${profileIntroduction.value.length} / 5000`;
  });
}

function resetAvatarPreview() {
  uploadedAvatar = "";
  avatarInput.value = "";
  avatarPreview.src = defaultAvatarSrc;
  avatarPreview.alt = "Ảnh đại diện mặc định";
  if (avatarClearBtn) avatarClearBtn.hidden = true;
  if (avatarHint) avatarHint.textContent = "PNG, JPG tối đa 1,5 MB. Bỏ qua để dùng mặc định.";
}

if (avatarPreviewBtn) {
  avatarPreviewBtn.addEventListener("click", () => {
    avatarInput.click();
  });
}

if (avatarClearBtn) {
  avatarClearBtn.addEventListener("click", () => {
    resetAvatarPreview();
    document.getElementById("profileError").textContent = "";
  });
}

registerForm.addEventListener("submit", event => {
  event.preventDefault();
  const password = registerPassword.value;
  const confirmation = confirmPassword.value;
  const error = document.getElementById("registerError");

  if (password !== confirmation) {
    error.textContent = "Mật khẩu nhập lại chưa khớp.";
    window.SteamCamUI?.error("Mật khẩu nhập lại chưa khớp.");
    window.SteamCamAuthUI?.shakePanel(registerForm);
    confirmPassword.focus();
    return;
  }

  error.textContent = "";
  pendingUsername = document.getElementById("registerUsername").value.trim();
  setStep(2);
  document.getElementById("profileFullName").focus();
});

document.getElementById("backToRegister").addEventListener("click", () => {
  setStep(1);
  document.getElementById("registerUsername").focus();
});

avatarInput.addEventListener("change", () => {
  const file = avatarInput.files[0];
  const error = document.getElementById("profileError");
  uploadedAvatar = "";

  if (!file) {
    resetAvatarPreview();
    error.textContent = "";
    return;
  }

  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
    resetAvatarPreview();
    error.textContent = "Chỉ hỗ trợ ảnh JPEG, PNG, WebP hoặc GIF.";
    window.SteamCamUI?.error("Chỉ hỗ trợ ảnh JPEG, PNG, WebP hoặc GIF.");
    window.SteamCamAuthUI?.shakePanel(profileForm);
    return;
  }

  if (file.size > 1572864) {
    resetAvatarPreview();
    error.textContent = "Ảnh đại diện cần có dung lượng tối đa 1,5 MB.";
    window.SteamCamUI?.error("Ảnh đại diện cần có dung lượng tối đa 1,5 MB.");
    window.SteamCamAuthUI?.shakePanel(profileForm);
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result !== "string") {
      error.textContent = "Không thể đọc ảnh này. Hãy thử chọn ảnh khác.";
      window.SteamCamUI?.error("Không thể đọc ảnh này. Hãy thử chọn ảnh khác.");
      return;
    }
    uploadedAvatar = reader.result;
    avatarPreview.src = uploadedAvatar;
    avatarPreview.alt = "Ảnh đại diện xem trước";
    if (avatarPreviewBtn) {
      avatarPreviewBtn.classList.remove("is-updated");
      void avatarPreviewBtn.offsetWidth;
      avatarPreviewBtn.classList.add("is-updated");
    }
    if (avatarClearBtn) avatarClearBtn.hidden = false;
    if (avatarHint) avatarHint.textContent = `Đã chọn: ${file.name}`;
    error.textContent = "";
  };
  reader.onerror = () => {
    resetAvatarPreview();
    error.textContent = "Không thể đọc ảnh này. Hãy thử chọn ảnh khác.";
    window.SteamCamUI?.error("Không thể đọc ảnh này. Hãy thử chọn ảnh khác.");
  };
  reader.readAsDataURL(file);
});

profileForm.addEventListener("submit", async event => {
  event.preventDefault();
  const error = document.getElementById("profileError");
  const selectedFile = avatarInput.files[0];

  if (selectedFile && !uploadedAvatar) {
    error.textContent = "Ảnh vẫn đang được tải. Vui lòng đợi một chút.";
    window.SteamCamUI?.error("Ảnh vẫn đang được tải. Vui lòng đợi một chút.");
    return;
  }

  const profile = {
    fullName: document.getElementById("profileFullName").value.trim(),
    nickname: document.getElementById("profileNickname").value.trim(),
    username: pendingUsername,
    avatar: uploadedAvatar || null
  };

  if (!profile.fullName || !profile.nickname || !profile.username) {
    error.textContent = "Vui lòng nhập họ tên và biệt danh.";
    window.SteamCamUI?.error("Vui lòng nhập họ tên và biệt danh.");
    window.SteamCamAuthUI?.shakePanel(profileForm);
    return;
  }

  error.textContent = "";
  window.SteamCamAuthUI?.setButtonState(profileSubmitBtn, "loading", "Đang tạo tài khoản...");

  try {
    const session = await window.SteamCamAPI.request("/auth/register", {
      method: "POST",
      body: JSON.stringify({
        username: profile.username,
        email: registerEmail.value.trim() || null,
        password: registerPassword.value,
        full_name: profile.fullName,
        nickname: profile.nickname,
        avatar_url: profile.avatar,
        introduction: profileIntroduction.value.trim() || null
      })
    });
    window.SteamCamAPI.saveSession(session);
    window.SteamCamAuthUI?.setButtonState(profileSubmitBtn, "success", "Tạo tài khoản thành công!");
  } catch (requestError) {
    error.textContent = requestError.message;
    window.SteamCamUI?.error(requestError.message);
    window.SteamCamAuthUI?.setButtonState(profileSubmitBtn, "idle", "Hoàn tất đăng ký");
    window.SteamCamAuthUI?.shakePanel(profileForm);
    return;
  }

  window.setTimeout(() => {
    window.location.href = "trang_chu.html";
  }, 400);
});
