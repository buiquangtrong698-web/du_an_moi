const statsContainer = document.getElementById("adminStats");
const statusText = document.getElementById("adminStatus");

async function loadStats() {
  try {
    const stats = await window.SteamCamAPI.request("/admin/stats");
    const labels = {
      accounts: "Tài khoản",
      members: "Thành viên hoạt động",
      events: "Sự kiện",
      notifications: "Thông báo",
      registrations: "Lượt đăng ký",
    };
    statsContainer.innerHTML = Object.entries(stats).map(([key, value]) => `
      <div class="group-value">
        <span class="value-icon value-peach" aria-hidden="true">${String(value).padStart(2, "0")}</span>
        <div><strong>${labels[key]}</strong><span>Đang cập nhật theo dữ liệu hệ thống</span></div>
      </div>
    `).join("");
    statusText.textContent = "Dữ liệu đã được tải thành công.";
  } catch (error) {
    statusText.textContent = error.message || "Chỉ quản trị viên mới có thể xem dashboard.";
  }
}

loadStats();
