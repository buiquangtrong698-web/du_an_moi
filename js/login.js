const rememberKey = "steamCam.rememberedUsername.v1";
const loginForm = document.getElementById("loginForm");
const loginUsernameInput = document.getElementById("loginUsername");
const rememberCheckbox = document.getElementById("rememberUsername");
const loginSubmitBtn = document.getElementById("loginSubmitBtn");

const savedUsername = localStorage.getItem(rememberKey);
if (savedUsername && loginUsernameInput) {
  loginUsernameInput.value = savedUsername;
  if (rememberCheckbox) rememberCheckbox.checked = true;
}

loginForm.addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const error = document.getElementById("loginError");
  const username = String(form.get("username") || "").trim();
  const password = String(form.get("password") || "");
  const shouldRemember = Boolean(form.get("remember"));

  error.textContent = "";
  window.SteamCamAuthUI?.setButtonState(loginSubmitBtn, "loading", "Đang đăng nhập...");

  try {
    const loginPayload = { password };
    if (username.includes("@")) {
      loginPayload.email = username;
    } else {
      loginPayload.username = username;
    }
    const session = await window.SteamCamAPI.request("/auth/login", {
      method: "POST",
      body: JSON.stringify(loginPayload)
    });

    if (shouldRemember) {
      localStorage.setItem(rememberKey, username);
    } else {
      localStorage.removeItem(rememberKey);
    }

    window.SteamCamAPI.saveSession(session);
    window.SteamCamAuthUI?.setButtonState(loginSubmitBtn, "success", "Đăng nhập thành công!");

    window.setTimeout(() => {
      window.location.href = "trang_chu.html";
    }, 360);
  } catch (requestError) {
    window.SteamCamAuthUI?.setButtonState(loginSubmitBtn, "idle", "Đăng nhập");
    error.textContent = requestError.message;
    window.SteamCamUI?.error(requestError.message, "Đăng nhập không thành công");
    window.SteamCamAuthUI?.shakePanel(loginForm);
  }
});
