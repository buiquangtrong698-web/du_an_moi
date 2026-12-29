(function () {
  const api = window.SteamCamAPI;
  const grid = document.getElementById("kmGrid");
  const empty = document.getElementById("kmEmpty");
  const form = document.getElementById("kmForm");
  const msg = document.getElementById("kmMsg");
  const uploadBox = document.getElementById("kmUpload");
  let filter = "";
  let admin = false;

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = (u) => (/^\/uploads\/[0-9a-f]{32}\.(jpg|png|webp|gif|mp4|webm)$/.test(u) ? u : "");

  function card(m) {
    const url = safeUrl(m.url);
    if (!url) return "";
    const media =
      m.media_type === "video"
        ? `<video src="${url}" controls preload="metadata" playsinline></video>`
        : `<img src="${url}" alt="${esc(m.title)}" loading="lazy">`;
    const date = m.created_at ? new Date(m.created_at).toLocaleDateString("vi-VN") : "";
    return `<article class="km-card" data-id="${m.id}">
      <div class="km-media">${media}<span class="km-badge">${m.media_type === "video" ? "Video" : "Ảnh"}</span></div>
      <div class="km-info"><h3>${esc(m.title)}</h3>${m.description ? `<p>${esc(m.description)}</p>` : ""}
      <div class="km-meta"><span>${date}</span>${admin ? `<button type="button" class="km-del" data-id="${m.id}">Xoá</button>` : ""}</div></div>
    </article>`;
  }

  async function load() {
    try {
      const q = filter ? `?media_type=${filter}` : "";
      const items = await api.request(`/memories${q}`);
      grid.innerHTML = items.map(card).join("");
      empty.hidden = items.length > 0;
    } catch (e) {
      grid.innerHTML = "";
      empty.hidden = false;
      empty.textContent = "Không thể tải kỉ niệm.";
      window.SteamCamUI?.error("Không thể tải danh sách kỉ niệm. Vui lòng thử lại sau.");
    }
  }

  document.querySelectorAll(".km-tab").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll(".km-tab").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      filter = b.dataset.filter;
      load();
    })
  );

  grid.addEventListener("click", async (e) => {
    const btn = e.target.closest(".km-del");
    if (!btn || !confirm("Xoá kỉ niệm này?")) return;
    try {
      await api.request(`/memories/${btn.dataset.id}`, { method: "DELETE" });
      load();
    } catch (err) {
      window.SteamCamUI?.error(err.message);
    }
  });

  const fileInput = document.getElementById("kmFile");
  const fileLabel = document.getElementById("kmFileLabel");
  fileInput.addEventListener("change", () => {
    fileLabel.textContent = fileInput.files[0] ? fileInput.files[0].name : "Chọn ảnh / video";
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!fileInput.files || !fileInput.files.length) {
      window.SteamCamUI?.error("Vui lòng chọn một ảnh hoặc video để đăng.");
      return;
    }
    const btn = form.querySelector("button");
    btn.disabled = true;
    msg.textContent = "Đang tải lên...";
    try {
      await api.request("/memories", { method: "POST", body: new FormData(form) });
      form.reset();
      fileLabel.textContent = "Chọn ảnh / video";
      msg.textContent = "Đã đăng kỉ niệm!";
      load();
    } catch (err) {
      msg.textContent = "";
      window.SteamCamUI?.error(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  api.isAdmin().then((ok) => {
    admin = ok;
    uploadBox.hidden = !ok;
    load();
  });
})();
