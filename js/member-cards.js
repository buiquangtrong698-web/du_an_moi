const memberModal = document.getElementById("memberModal");
const memberCard = document.getElementById("memberCard");
const memberCardInner = document.getElementById("memberCardInner");
const memberCarousel = document.getElementById("memberCarousel");
const memberModalClose = document.querySelector(".member-modal-close");
const toggleFeaturedButton = document.getElementById("toggleFeaturedButton");
const memberSearchInput = document.getElementById("memberSearchInput");
const clearMemberSearch = document.getElementById("clearMemberSearch");
const defaultAvatar = "../img/avatar-default.svg";

let allMembers = [];
let members = [];
let activeIndex = 0;
let canManagePosition = false;
let canManageFeatured = false;
let currentMemberId = null;
let selectedMember = null;
let lastSelectedControl = null;
let isFlipped = false;
let rotationX = 0;
let rotationY = 0;
let isDraggingCard = false;
let cardDragMoved = false;
let dragStartX = 0;
let dragStartY = 0;
let dragBaseX = 0;
let dragBaseY = 0;
let dockPointerStartX = 0;
const memberPermissions = window.SteamCamAPI.request("/auth/me").then(member => ({
  currentMemberId: member.id,
  canManagePosition: member.position === "Trưởng nhóm",
  canManageFeatured: member.role === "admin"
})).catch(error => {
  console.error("Không thể kiểm tra quyền thành viên.", error);
  return { currentMemberId: null, canManagePosition: false, canManageFeatured: false };
});

function isMemberOnline(member) {
  if (!member) return false;
  if (currentMemberId != null && member.id === currentMemberId) return true;
  return Boolean(member.is_online);
}

function renderMemberStatusElement(el, online) {
  if (!el) return;
  el.textContent = online ? "● Đang hoạt động" : "● Không hoạt động";
  el.classList.toggle("is-online", online);
  el.classList.toggle("is-offline", !online);
}

function getMemberCode(member) {
  return `#${String(member.id).padStart(3, "0")}`;
}

function getMemberAvatar(member) {
  return window.SteamCamAPI.safeAvatarUrl
    ? window.SteamCamAPI.safeAvatarUrl(member.avatar_url, defaultAvatar)
    : member.avatar_url || defaultAvatar;
}

function getCircularDistance(index, center, length) {
  let distance = index - center;
  if (distance > length / 2) distance -= length;
  if (distance < -length / 2) distance += length;
  return distance;
}

function updateCardTransform() {
  const yRotation = rotationY + (isFlipped ? 180 : 0);
  memberCardInner.style.transform =
    `rotateX(${rotationX.toFixed(1)}deg) rotateY(${yRotation.toFixed(1)}deg)`;
}

function setCardMember(member, index) {
  const code = getMemberCode(member);
  const name = member.full_name || "Thành viên steamCam";
  const nickname = member.nickname ? `“${member.nickname}”` : "Chưa cập nhật biệt danh";
  const position = member.position || "Thành viên";
  const introduction = member.introduction || "Thành viên chưa cập nhật phần giới thiệu.";
  const avatar = getMemberAvatar(member);
  const cardTheme = position === "Trưởng nhóm"
    ? "theme-leader"
    : position === "Phó nhóm"
      ? "theme-deputy"
      : "theme-member";

  memberCard.classList.remove("theme-leader", "theme-deputy", "theme-member");
  memberCard.classList.add(cardTheme);
  const showcaseRoot = memberCard.closest(".member-showcase");
  if (showcaseRoot) {
    showcaseRoot.classList.remove("theme-leader", "theme-deputy", "theme-member");
    showcaseRoot.classList.add(cardTheme);
  }
  document.getElementById("memberName").textContent = name;
  document.getElementById("memberNumber").textContent = code;
  document.getElementById("memberNickname").textContent = member.nickname
    ? `@${member.nickname}`
    : "";
  document.getElementById("memberPosition").textContent = position;
  const roleSummaryEl = document.getElementById("memberRoleSummary");
  if (roleSummaryEl) {
    roleSummaryEl.textContent = position === "Trưởng nhóm"
      ? "Vua"
      : position === "Phó nhóm"
        ? "Cận thần thân cận"
        : "Tốt";
  }
  renderMemberStatusElement(
    document.getElementById("memberStatus"),
    isMemberOnline(member)
  );
  document.getElementById("featuredBadge").hidden = !member.is_featured;
  document.getElementById("memberIntroduction").textContent = introduction;
  const profilePanelEl = document.getElementById("memberProfilePanel");
  if (profilePanelEl) {
    profilePanelEl.classList.remove("panel-pop");
    void profilePanelEl.offsetWidth;
    profilePanelEl.classList.add("panel-pop");
  }
  document.getElementById("cardPosition").textContent = position.toLocaleUpperCase("vi");
  document.getElementById("cardIndex").textContent = code;
  document.getElementById("cardAvatar").src = avatar;
  document.getElementById("cardAvatar").alt = `Ảnh đại diện ${name}`;
  document.getElementById("cardName").textContent = name;
  document.getElementById("cardNickname").textContent = nickname;
  document.getElementById("cardBackName").textContent = name;
  document.getElementById("cardBackIndex").textContent = `MEMBER • ${code}`;
  document.getElementById("showcaseCounter").textContent =
    `${String(index + 1).padStart(2, "0")} / ${String(members.length).padStart(2, "0")}`;
  document.getElementById("openMemberProfile").disabled = false;
  document.getElementById("memberLoadStatus").textContent = "";
  memberCard.setAttribute("aria-label", `Thẻ thành viên ${name}. Kéo để xoay hoặc nhấn để xoay 360 độ.`);
}

function renderCarousel() {
  memberCarousel.replaceChildren();
  const count = members.length;
  document.getElementById("dockTotal").textContent = String(count);
  memberCarousel.classList.toggle("is-empty", count === 0);

  members.forEach((member, index) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "member-avatar-card";
    card.setAttribute("aria-label", `Chọn thành viên ${member.full_name}`);
    card.setAttribute("aria-current", index === activeIndex ? "true" : "false");

    const avatar = document.createElement("img");
    avatar.className = "member-avatar-image";
    avatar.src = getMemberAvatar(member);
    avatar.alt = "";

    const name = document.createElement("span");
    name.className = "member-avatar-name";
    name.textContent = member.nickname || member.full_name;

    const position = document.createElement("span");
    position.className = "member-avatar-position";
    position.textContent = member.position || "Thành viên";

    card.append(avatar, name, position);
    card.addEventListener("click", () => selectMember(index));
    memberCarousel.append(card);
  });
  updateCarouselLayout();
}

function updateCarouselLayout() {
  const cards = [...memberCarousel.querySelectorAll(".member-avatar-card")];
  if (!cards.length) return;

  const spacing = Math.min(87, Math.max(50, memberCarousel.clientWidth / 8.3));
  cards.forEach((card, index) => {
    const distance = getCircularDistance(index, activeIndex, cards.length);
    const absDistance = Math.abs(distance);
    const visible = absDistance <= 3.6;
    const y = Math.pow(absDistance, 1.45) * 6;
    const scale = Math.max(.77, 1.06 - absDistance * .075);
    const opacity = absDistance > 3
      ? Math.max(0, 1 - (absDistance - 3) * 1.65)
      : 1;
    card.style.opacity = visible ? opacity.toFixed(2) : "0";
    card.style.pointerEvents = visible && opacity > .2 ? "auto" : "none";
    card.style.zIndex = String(20 - Math.round(absDistance * 4));
    card.style.transform =
      `translate3d(calc(-50% + ${(distance * spacing).toFixed(1)}px), ${y.toFixed(1)}px, 0) rotate(${(distance * 2).toFixed(1)}deg) scale(${scale.toFixed(2)})`;
    card.classList.toggle("is-current", index === activeIndex);
    card.setAttribute("aria-current", index === activeIndex ? "true" : "false");
  });
}

function selectMember(index) {
  if (!members.length) return;
  activeIndex = ((index % members.length) + members.length) % members.length;
  setCardMember(members[activeIndex], activeIndex);
  updateCarouselLayout();
  resetCardView();
}

function stepMember(direction) {
  if (members.length > 1) selectMember(activeIndex + direction);
}

function showMemberLoadError(error) {
  console.error("Không thể tải danh sách thành viên.", error);
  const status = document.getElementById("memberLoadStatus");
  status.classList.add("is-error");
  status.textContent = `Không thể tải danh sách thành viên: ${error.message}`;
  window.SteamCamUI?.error(`Không thể tải danh sách thành viên: ${error.message}`);
  document.getElementById("memberName").textContent = "Chưa thể tải thành viên";
  const statusEl = document.getElementById("memberStatus");
  if (statusEl) {
    statusEl.textContent = "—";
    statusEl.classList.remove("is-online", "is-offline");
  }
  document.getElementById("memberIntroduction").textContent =
    "Vui lòng tải lại trang hoặc thử lại sau.";
  document.getElementById("openMemberProfile").disabled = true;
  document.getElementById("showcaseCounter").textContent = "— / —";
  document.getElementById("dockTotal").textContent = "0";
  memberCarousel.replaceChildren();
  memberCarousel.classList.add("is-empty");
}

function normalizeSearchText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function applyMemberFilter(preserveMemberId) {
  const rawQuery = memberSearchInput ? memberSearchInput.value.trim() : "";
  const query = normalizeSearchText(rawQuery);
  if (clearMemberSearch) {
    clearMemberSearch.hidden = !rawQuery;
  }

  if (!query) {
    members = [...allMembers];
  } else {
    members = allMembers.filter(member => {
      const haystack = normalizeSearchText([
        member.full_name,
        member.nickname,
        member.position,
        member.introduction,
        isMemberOnline(member) ? "Đang hoạt động" : "Không hoạt động",
        getMemberCode(member),
        String(member.id)
      ].join(" "));
      return haystack.includes(query);
    });
  }

  document.getElementById("previousMember").disabled = members.length < 2;
  document.getElementById("nextMember").disabled = members.length < 2;
  document.getElementById("dockPrevious").disabled = members.length < 2;
  document.getElementById("dockNext").disabled = members.length < 2;

  if (!members.length) {
    document.getElementById("memberName").textContent = rawQuery
      ? "Không tìm thấy thành viên"
      : "Chưa có thành viên";
    document.getElementById("memberNumber").textContent = "#---";
    document.getElementById("memberNickname").textContent = "";
    document.getElementById("memberPosition").textContent = "Thành viên";
    const emptyStatusEl = document.getElementById("memberStatus");
    if (emptyStatusEl) {
      emptyStatusEl.textContent = "—";
      emptyStatusEl.classList.remove("is-online", "is-offline");
    }
    document.getElementById("featuredBadge").hidden = true;
    document.getElementById("memberIntroduction").textContent = rawQuery
      ? `Không có thành viên nào khớp với “${rawQuery}”. Hãy thử từ khóa khác hoặc xóa bộ lọc.`
      : "Danh sách thành viên hiện chưa có dữ liệu.";
    document.getElementById("memberLoadStatus").textContent = rawQuery
      ? `0 kết quả cho “${rawQuery}”.`
      : "Chưa có thành viên để hiển thị.";
    document.getElementById("showcaseCounter").textContent = "00 / 00";
    document.getElementById("openMemberProfile").disabled = true;
    renderCarousel();
    return;
  }

  if (preserveMemberId != null) {
    const keepIdx = members.findIndex(m => m.id === preserveMemberId);
    activeIndex = keepIdx >= 0 ? keepIdx : 0;
  } else {
    activeIndex = Math.min(activeIndex, members.length - 1);
  }
  setCardMember(members[activeIndex], activeIndex);
  renderCarousel();
}

async function loadMembers() {
  const [loadedMembers, permissions] = await Promise.all([
    window.SteamCamAPI.request("/members"),
    memberPermissions
  ]);
  allMembers = loadedMembers;
  currentMemberId = permissions.currentMemberId;
  canManagePosition = permissions.canManagePosition;
  canManageFeatured = permissions.canManageFeatured;
  const currentId = members[activeIndex] ? members[activeIndex].id : null;
  applyMemberFilter(currentId);
}

function openMemberDetails(member, trigger) {
  selectedMember = member;
  lastSelectedControl = trigger;
  document.getElementById("memberInfoAvatar").src = getMemberAvatar(member);
  document.getElementById("memberInfoAvatar").alt = `Ảnh đại diện ${member.full_name}`;
  document.getElementById("memberInfoName").textContent = member.full_name;
  document.getElementById("memberInfoNickname").textContent =
    member.nickname || "Chưa có biệt danh";
  renderMemberStatusElement(
    document.getElementById("memberInfoStatus"),
    isMemberOnline(member)
  );
  document.getElementById("memberInfoPosition").textContent =
    member.position || "Thành viên";
  document.getElementById("memberInfoIntroduction").textContent =
    member.introduction || "Chưa có thông tin giới thiệu.";
  document.getElementById("featuredActionStatus").textContent = "";
  document.getElementById("memberPositionStatus").textContent = "";
  document.getElementById("memberCurrentPosition").textContent =
    member.position || "Thành viên";
  document.getElementById("memberPositionEditor").hidden = !canManagePosition;
  setSelectedPosition(member.position || "Thành viên");
  document.getElementById("saveMemberPositionButton").disabled = true;
  toggleFeaturedButton.hidden = !canManageFeatured;
  toggleFeaturedButton.textContent = member.is_featured
    ? "Gỡ khỏi thành viên nổi bật"
    : "Đưa lên thành viên nổi bật";
  memberModal.hidden = false;
  if (canManagePosition) {
    document.querySelector(".member-position-choice[aria-pressed='true']")?.focus();
  } else if (canManageFeatured) {
    toggleFeaturedButton.focus();
  } else {
    memberModalClose.focus();
  }
}

function closeMemberModal() {
  memberModal.hidden = true;
  if (lastSelectedControl && lastSelectedControl.isConnected) {
    lastSelectedControl.focus();
  }
}

function resetCardView() {
  isFlipped = false;
  rotationX = 0;
  rotationY = 0;
  memberCardInner.classList.remove("is-spinning");
  document.getElementById("flipMemberLabel").textContent = "Lật mặt sau";
  updateCardTransform();
}

function spinCard() {
  isFlipped = false;
  rotationX = 0;
  rotationY = 0;
  document.getElementById("flipMemberLabel").textContent = "Lật mặt sau";
  memberCardInner.classList.remove("is-spinning");
  void memberCardInner.offsetWidth;
  memberCardInner.classList.add("is-spinning");
}

memberCardInner.addEventListener("animationend", event => {
  if (event.animationName !== "member-card-spin") return;
  memberCardInner.classList.remove("is-spinning");
  updateCardTransform();
});

memberCard.addEventListener("pointerdown", event => {
  if (!members.length || event.button !== 0) return;
  isDraggingCard = true;
  cardDragMoved = false;
  dragStartX = event.clientX;
  dragStartY = event.clientY;
  dragBaseX = rotationX;
  dragBaseY = rotationY;
  memberCard.setPointerCapture(event.pointerId);
});

memberCard.addEventListener("pointermove", event => {
  if (!isDraggingCard) return;
  const dx = event.clientX - dragStartX;
  const dy = event.clientY - dragStartY;
  if (Math.abs(dx) + Math.abs(dy) > 5) cardDragMoved = true;
  rotationY = dragBaseY + dx * .65;
  rotationX = Math.max(-40, Math.min(40, dragBaseX - dy * .4));
  memberCard.style.setProperty("--shine-x", `${Math.max(-45, Math.min(45, dx))}%`);
  updateCardTransform();
});

memberCard.addEventListener("pointerup", () => {
  isDraggingCard = false;
  window.setTimeout(() => {
    cardDragMoved = false;
  }, 50);
});
memberCard.addEventListener("pointercancel", () => {
  isDraggingCard = false;
});
memberCard.addEventListener("click", () => {
  if (!cardDragMoved) spinCard();
});
memberCard.addEventListener("keydown", event => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    spinCard();
  }
});

memberCarousel.addEventListener("pointerdown", event => {
  dockPointerStartX = event.clientX;
});
memberCarousel.addEventListener("pointerup", event => {
  const delta = event.clientX - dockPointerStartX;
  if (Math.abs(delta) > 45) stepMember(delta < 0 ? 1 : -1);
});

document.getElementById("previousMember").addEventListener("click", () => stepMember(-1));
document.getElementById("nextMember").addEventListener("click", () => stepMember(1));
document.getElementById("dockPrevious").addEventListener("click", () => stepMember(-1));
document.getElementById("dockNext").addEventListener("click", () => stepMember(1));
document.getElementById("spinMemberCard").addEventListener("click", spinCard);
document.getElementById("flipMemberCard").addEventListener("click", () => {
  isFlipped = !isFlipped;
  document.getElementById("flipMemberLabel").textContent =
    isFlipped ? "Lật mặt trước" : "Lật mặt sau";
  updateCardTransform();
});
document.getElementById("resetMemberCard").addEventListener("click", resetCardView);
document.getElementById("openMemberProfile").addEventListener("click", event => {
  if (members[activeIndex]) openMemberDetails(members[activeIndex], event.currentTarget);
});

function setSelectedPosition(position) {
  document.querySelectorAll(".member-position-choice").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.position === position));
  });
  document.getElementById("saveMemberPositionButton").disabled =
    !selectedMember || position === selectedMember.position;
}

document.querySelectorAll(".member-position-choice").forEach(button => {
  button.addEventListener("click", () => setSelectedPosition(button.dataset.position));
});

document.getElementById("saveMemberPositionButton").addEventListener("click", async () => {
  if (!canManagePosition || !selectedMember) return;
  const saveButton = document.getElementById("saveMemberPositionButton");
  const status = document.getElementById("memberPositionStatus");
  const position = document.querySelector(".member-position-choice[aria-pressed='true']")?.dataset.position;
  if (!position || position === selectedMember.position) return;
  saveButton.disabled = true;
  let updatedMember;
  try {
    updatedMember = await window.SteamCamAPI.request(
      `/leader/members/${selectedMember.id}/position`,
      {
        method: "PATCH",
        body: JSON.stringify({ position })
      }
    );
  } catch (error) {
    status.textContent = `Không thể cập nhật chức vụ: ${error.message}`;
    window.SteamCamUI?.error(`Không thể cập nhật chức vụ: ${error.message}`);
    saveButton.disabled = false;
    return;
  }

  Object.assign(selectedMember, updatedMember);
  status.textContent = `Đã cập nhật chức vụ thành ${updatedMember.position}.`;
  document.getElementById("memberInfoPosition").textContent = updatedMember.position;
  document.getElementById("memberCurrentPosition").textContent = updatedMember.position;
  try {
    await loadMembers();
  } catch (error) {
    console.error("Đã cập nhật chức vụ nhưng không thể tải lại thành viên.", error);
    status.textContent = "Đã cập nhật chức vụ nhưng không thể làm mới danh sách.";
  }
});

toggleFeaturedButton.addEventListener("click", async () => {
  if (!canManageFeatured || !selectedMember) return;
  const nextFeatured = !selectedMember.is_featured;
  if (!nextFeatured) {
    const confirmed = window.SteamCamConfirm?.ask
      ? await window.SteamCamConfirm.ask({
        title: "Gỡ thành viên nổi bật?",
        message: `Bạn có chắc muốn gỡ ${selectedMember.full_name} khỏi danh sách thành viên nổi bật không?`,
        confirmLabel: "Gỡ khỏi danh sách"
      })
      : window.confirm(`Bạn có chắc muốn gỡ ${selectedMember.full_name} khỏi danh sách thành viên nổi bật không?`);
    if (!confirmed) return;
  }

  toggleFeaturedButton.disabled = true;
  let updatedMember;
  try {
    updatedMember = await window.SteamCamAPI.request(
      `/admin/members/${selectedMember.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({ is_featured: nextFeatured })
      }
    );
  } catch (error) {
    document.getElementById("featuredActionStatus").textContent =
      `Không thể cập nhật trạng thái: ${error.message}`;
    window.SteamCamUI?.error(`Không thể cập nhật trạng thái: ${error.message}`);
    toggleFeaturedButton.disabled = false;
    return;
  }

  Object.assign(selectedMember, updatedMember);
  toggleFeaturedButton.textContent = updatedMember.is_featured
    ? "Gỡ khỏi thành viên nổi bật"
    : "Đưa lên thành viên nổi bật";
  document.getElementById("featuredActionStatus").textContent =
    updatedMember.is_featured
      ? "Đã thêm vào danh sách thành viên nổi bật."
      : "Đã gỡ khỏi danh sách thành viên nổi bật.";
  try {
    await loadMembers();
  } catch (error) {
    console.error("Đã cập nhật trạng thái nổi bật nhưng không thể tải lại thành viên.", error);
    document.getElementById("featuredActionStatus").textContent =
      "Đã cập nhật trạng thái nhưng không thể làm mới danh sách.";
  }
  toggleFeaturedButton.disabled = false;
});

memberModalClose.addEventListener("click", closeMemberModal);
memberModal.addEventListener("click", event => {
  if (event.target === memberModal) closeMemberModal();
});
document.addEventListener("keydown", event => {
  const isTyping = document.activeElement &&
    ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
  if (event.key === "Escape" && !memberModal.hidden) closeMemberModal();
  if (!isTyping && event.key === "ArrowLeft" && memberModal.hidden) stepMember(-1);
  if (!isTyping && event.key === "ArrowRight" && memberModal.hidden) stepMember(1);
});

if (memberSearchInput) {
  memberSearchInput.addEventListener("input", () => {
    activeIndex = 0;
    applyMemberFilter(null);
  });
}

if (clearMemberSearch && memberSearchInput) {
  clearMemberSearch.addEventListener("click", () => {
    memberSearchInput.value = "";
    activeIndex = 0;
    applyMemberFilter(null);
    memberSearchInput.focus();
  });
}

if (memberCard) {
  memberCard.addEventListener("pointermove", event => {
    const rect = memberCard.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
    const py = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
    memberCard.style.setProperty("--holo-x", px.toFixed(1));
    memberCard.style.setProperty("--holo-y", py.toFixed(1));
  });
  memberCard.addEventListener("pointerleave", () => {
    memberCard.style.setProperty("--holo-x", "50");
    memberCard.style.setProperty("--holo-y", "50");
  });
}

window.addEventListener("resize", updateCarouselLayout);
loadMembers().catch(showMemberLoadError);
