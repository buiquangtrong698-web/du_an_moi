(function () {
  "use strict";

  const grid = document.getElementById("homeFeaturedGrid");
  if (!grid) return;

  const defaultAvatar = "../img/avatar-default.svg";
  const prefersReducedMotion =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isFinePointer =
    window.matchMedia && window.matchMedia("(pointer: fine)").matches;

  function getMemberCode(member) {
    return `#${String(member.id || 0).padStart(3, "0")}`;
  }

  function getCardTheme(position) {
    if (position === "Trưởng nhóm") return "theme-leader";
    if (position === "Phó nhóm") return "theme-deputy";
    return "theme-member";
  }

  function arrangeForPodium(members) {
    const list = members.slice(0, 5);
    if (list.length <= 2) return list;

    const leaderIndex = list.findIndex((m) => m.position === "Trưởng nhóm");
    const centerMember = leaderIndex >= 0 ? list[leaderIndex] : list[0];
    const others = list.filter((m) => m !== centerMember);

    // Xếp đối xứng 2 bên, đưa centerMember vào chính giữa
    const result = new Array(list.length);
    const mid = Math.floor(list.length / 2);
    result[mid] = centerMember;

    let left = mid - 1;
    let right = mid + 1;
    let idx = 0;
    while (idx < others.length) {
      if (left >= 0) {
        result[left--] = others[idx++];
      }
      if (idx < others.length && right < list.length) {
        result[right++] = others[idx++];
      }
    }
    return result.filter(Boolean);
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function buildMemberCardSlot(member, index, total) {
    const mid = Math.floor(total / 2);
    const isCenter =
      total === 1 ||
      member.position === "Trưởng nhóm" ||
      (total >= 3 && index === mid);
    const isOuter = total === 5 && (index === 0 || index === total - 1);

    const code = getMemberCode(member);
    const name = member.full_name || "Thành viên steamCam";
    const nickname = member.nickname
      ? `“${member.nickname}”`
      : "Chưa cập nhật biệt danh";
    const position = member.position || "Thành viên";
    const avatarUrl = window.SteamCamAPI.safeAvatarUrl
      ? window.SteamCamAPI.safeAvatarUrl(member.avatar_url, defaultAvatar)
      : member.avatar_url || defaultAvatar;
    const theme = getCardTheme(position);

    const slot = createEl(
      "div",
      "home-featured-slot" +
        (isCenter ? " is-center" : "") +
        (isOuter ? " is-outer" : "")
    );

    if (isCenter) {
      const crown = createEl("span", "home-card-crown", "👑");
      crown.setAttribute("role", "img");
      crown.setAttribute("aria-label", "Thành viên tiêu biểu");
      slot.appendChild(crown);
    }

    const perspective = createEl("div", "member-card-perspective home-card-perspective");
    const card = createEl("div", `member-card ${theme}`);
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-pressed", "false");
    card.setAttribute(
      "aria-label",
      `Thẻ thành viên nổi bật ${name}, chức vụ ${position}. Nhấn để lật mặt sau.`
    );

    const inner = createEl("div", "member-card-inner");

    /* --- Mặt trước --- */
    const front = createEl("article", "member-card-face member-card-front");
    const holo = createEl("div", "card-holo");
    holo.setAttribute("aria-hidden", "true");

    const frontContent = createEl("div", "card-front-content");

    const topline = createEl("div", "card-topline");
    topline.append(
      createEl("span", "card-edition", "STEAMCAM COMMUNITY"),
      (() => {
        const star = createEl("span", "card-star", "✦");
        star.setAttribute("aria-hidden", "true");
        return star;
      })()
    );

    const heading = createEl("div", "card-member-heading");
    heading.append(
      createEl("span", "card-position", position.toLocaleUpperCase("vi")),
      createEl("span", "card-index", code)
    );

    const artFrame = createEl("div", "card-art-frame");
    const img = document.createElement("img");
    img.src = avatarUrl;
    img.alt = `Ảnh đại diện ${name}`;
    img.loading = "lazy";
    artFrame.append(
      img,
      createEl("span", "card-art-caption", "STEAMCAM • MEMBER")
    );

    const nameplate = createEl("div", "card-nameplate");
    const nameWrap = document.createElement("div");
    nameWrap.append(
      createEl("span", "card-label", "THẺ CỘNG ĐỒNG"),
      createEl("h3", "", name)
    );
    const sparkle = createEl("span", "card-sparkle", "✦");
    sparkle.setAttribute("aria-hidden", "true");
    nameplate.append(nameWrap, sparkle);

    const nickEl = createEl("p", "card-nickname", nickname);

    const footer = createEl("div", "card-footer");
    footer.append(
      createEl("span", "", "CONNECT · CREATE · GROW"),
      createEl("span", "card-mark", "SC")
    );

    frontContent.append(topline, heading, artFrame, nameplate, nickEl, footer);
    front.append(holo, frontContent);

    /* --- Mặt sau --- */
    const back = createEl("article", "member-card-face member-card-back");
    back.setAttribute("aria-hidden", "true");

    const backPattern = createEl("div", "card-back-pattern");
    backPattern.setAttribute("aria-hidden", "true");

    const emblem = createEl("div", "back-emblem");
    const logo = document.createElement("img");
    logo.src = "../img/logo.png";
    logo.alt = "";
    emblem.appendChild(logo);

    const backOverline = createEl("span", "back-overline", "STEAM CAM COMMUNITY");
    const backName = createEl("strong", "", name);
    const backDivider = createEl("span", "back-divider");
    const backDesc = document.createElement("p");
    backDesc.append(
      document.createTextNode("Kết nối, chia sẻ"),
      document.createElement("br"),
      document.createTextNode("và cùng nhau phát triển.")
    );
    const backSerial = createEl("span", "back-serial", `MEMBER • ${code}`);
    const backStars = createEl("span", "back-stars", "✦　✧　✦");
    backStars.setAttribute("aria-hidden", "true");

    back.append(
      backPattern,
      emblem,
      backOverline,
      backName,
      backDivider,
      backDesc,
      backSerial,
      backStars
    );

    inner.append(front, back);
    card.appendChild(inner);
    perspective.appendChild(card);
    slot.appendChild(perspective);

    attachCardInteractions(card, inner, holo, back);
    return slot;
  }

  function attachCardInteractions(card, inner, holo, back) {
    let isFlipped = false;
    let rotX = 0;
    let rotY = 0;

    function applyTransform(smooth) {
      inner.style.transition = smooth
        ? "transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)"
        : "transform 0.12s ease-out";
      const totalY = rotY + (isFlipped ? 180 : 0);
      inner.style.transform = `rotateX(${rotX.toFixed(1)}deg) rotateY(${totalY.toFixed(1)}deg)`;
    }

    function toggleFlip() {
      isFlipped = !isFlipped;
      card.setAttribute("aria-pressed", String(isFlipped));
      back.setAttribute("aria-hidden", String(!isFlipped));
      rotX = 0;
      rotY = 0;
      applyTransform(true);
    }

    card.addEventListener("click", toggleFlip);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggleFlip();
      }
    });

    if (!prefersReducedMotion && isFinePointer) {
      card.addEventListener("pointermove", (e) => {
        const rect = card.getBoundingClientRect();
        const px = (e.clientX - rect.left) / rect.width - 0.5;
        const py = (e.clientY - rect.top) / rect.height - 0.5;
        rotY = px * 22;
        rotX = -py * 18;
        holo.style.setProperty("--shine-x", `${(px * 46).toFixed(1)}%`);
        applyTransform(false);
      });

      card.addEventListener("pointerleave", () => {
        rotX = 0;
        rotY = 0;
        holo.style.setProperty("--shine-x", "-15%");
        applyTransform(true);
      });
    }
  }

  window.SteamCamAPI.request("/members/featured")
    .then((members) => {
      grid.replaceChildren();
      if (!Array.isArray(members) || members.length === 0) {
        grid.dataset.count = "0";
        grid.appendChild(
          createEl("p", "home-featured-loading", "Chưa có thành viên nổi bật.")
        );
        return;
      }

      const ordered = arrangeForPodium(members);
      grid.dataset.count = String(ordered.length);
      ordered.forEach((member, index) => {
        grid.appendChild(buildMemberCardSlot(member, index, ordered.length));
      });
    })
    .catch((error) => {
      console.error("Không thể tải thành viên nổi bật.", error);
      window.SteamCamUI?.error("Không thể tải thành viên nổi bật. Vui lòng thử lại sau.");
      grid.replaceChildren(
        createEl(
          "p",
          "home-featured-loading",
          "Không thể tải danh sách thành viên nổi bật."
        )
      );
    });
})();
