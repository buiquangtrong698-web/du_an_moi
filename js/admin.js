const statsContainer = document.getElementById("adminStats");
const statusText = document.getElementById("adminStatus");

function createStatItem(labelText, countValue) {
  const wrapper = document.createElement("div");
  wrapper.className = "group-value";

  const badge = document.createElement("span");
  badge.className = "value-icon value-peach";
  badge.setAttribute("aria-hidden", "true");
  badge.textContent = String(countValue).padStart(2, "0");

  const copy = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = labelText;
  const sub = document.createElement("span");
  sub.textContent = "Đang cập nhật theo dữ liệu hệ thống";

  copy.append(title, sub);
  wrapper.append(badge, copy);
  return wrapper;
}

async function loadStats() {
  try {
    const stats = await window.SteamCamAPI.request("/admin/stats");
    const labels = {
      accounts: "Tài khoản",
      members: "Thành viên hoạt động",
      events: "Sự kiện",
      notifications: "Thông báo",
      registrations: "Lượt đăng ký"
    };
    const items = Object.entries(stats).map(([key, value]) =>
      createStatItem(labels[key] || key, value)
    );
    statsContainer.replaceChildren(...items);
    statusText.textContent = "Dữ liệu đã được tải thành công.";
  } catch (error) {
    statsContainer.replaceChildren();
    statusText.textContent =
      error.message || "Chỉ quản trị viên mới có thể xem dashboard.";
    window.SteamCamUI?.error(statusText.textContent);
  }
}

loadStats();
