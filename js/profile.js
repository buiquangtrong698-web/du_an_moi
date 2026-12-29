(function () {
  const profileKey = window.SteamCamAPI.profileKey;
  const defaultAvatar = "../img/avatar-default.svg";

  function safeAvatar(src) {
    return window.SteamCamAPI.safeAvatarUrl
      ? window.SteamCamAPI.safeAvatarUrl(src, defaultAvatar)
      : src || defaultAvatar;
  }

  function formatJoinDate(isoValue) {
    if (!isoValue) return "";
    const parsed = new Date(isoValue);
    if (Number.isNaN(parsed.getTime())) return "";
    return parsed.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    });
  }

  function getTenureDays(isoValue) {
    if (!isoValue) return 1;
    const parsed = new Date(isoValue);
    if (Number.isNaN(parsed.getTime())) return 1;
    const diffMs = Math.max(0, Date.now() - parsed.getTime());
    return Math.max(1, Math.floor(diffMs / 86400000) + 1);
  }

  function formatTenureLabel(isoValue) {
    if (!isoValue) return "Thành viên Hội Bé Cam";
    const parsed = new Date(isoValue);
    if (Number.isNaN(parsed.getTime())) return "Thành viên Hội Bé Cam";
    return `Đồng hành ${getTenureDays(isoValue)} ngày`;
  }

  function getPositionTier(position) {
    if (position === "Trưởng nhóm") return "leader";
    if (position === "Phó nhóm") return "deputy";
    return "member";
  }

  function getLevelRankTitle(level) {
    if (level >= 20) return "👑 Huyền Thoại Bé Cam";
    if (level >= 12) return "💎 Bé Cam Kỳ Cựu";
    if (level >= 8) return "🔥 Bé Cam Nhiệt Huyết";
    if (level >= 5) return "✨ Bé Cam Thân Thiết";
    if (level >= 3) return "🍊 Bé Cam Năng Động";
    return "🌱 Bé Cam Tập Sự";
  }

  function computeMemberLevel(profile) {
    if (!profile) {
      return {
        level: 1,
        rankTitle: "🌱 Bé Cam Tập Sự",
        currentXp: 0,
        nextXp: 100,
        percent: 10,
        hint: "Đăng nhập để xem cấp độ thành viên của bạn."
      };
    }

    const days = getTenureDays(profile.createdAt);
    const hasNickname = Boolean((profile.nickname || "").trim());
    const hasCustomAvatar = Boolean(
      profile.avatar && !String(profile.avatar).endsWith("avatar-default.svg")
    );
    const hasIntro = Boolean((profile.introduction || "").trim());

    let totalXp = 50 + days * 12;
    if (hasNickname) totalXp += 20;
    if (hasCustomAvatar) totalXp += 40;
    if (hasIntro) totalXp += 40;
    if (profile.position === "Trưởng nhóm") totalXp += 300;
    else if (profile.position === "Phó nhóm") totalXp += 180;
    if (profile.role === "admin") totalXp += 120;

    const xpPerLevel = 100;
    const level = Math.floor(totalXp / xpPerLevel) + 1;
    const currentXp = totalXp % xpPerLevel;
    const remainXp = xpPerLevel - currentXp;
    const percent = Math.max(8, Math.round((currentXp / xpPerLevel) * 100));
    const rankTitle = getLevelRankTitle(level);

    return {
      level,
      rankTitle,
      currentXp,
      nextXp: xpPerLevel,
      percent,
      hint: `Còn ${remainXp} XP nữa để lên Cấp ${level + 1} · Tổng tích lũy ${totalXp} XP.`
    };
  }

  function getProfile() {
    try {
      const stored = localStorage.getItem(profileKey);
      if (!stored) return null;

      const profile = JSON.parse(stored);
      if (
        !profile ||
        typeof profile.fullName !== "string" ||
        typeof profile.nickname !== "string" ||
        typeof profile.username !== "string"
      ) {
        throw new Error("Hồ sơ người dùng không đúng định dạng.");
      }
      if (typeof profile.role !== "string" || !profile.role.trim()) profile.role = "user";
      if (typeof profile.position !== "string" || !profile.position.trim()) {
        profile.position = "Thành viên";
      }
      if (typeof profile.introduction !== "string") profile.introduction = "";
      profile.avatar = safeAvatar(profile.avatar);
      return profile;
    } catch (error) {
      console.error("Không thể đọc hồ sơ người dùng.", error);
      return null;
    }
  }

  function saveProfile(profile) {
    return window.SteamCamAPI.request("/auth/me", {
      method: "PATCH",
      body: JSON.stringify({
        full_name: profile.fullName,
        nickname: profile.nickname,
        avatar_url: profile.avatar === defaultAvatar ? null : profile.avatar,
        introduction: (profile.introduction || "").trim() || null
      })
    }).then(member => {
      const updatedProfile = window.SteamCamAPI.toProfile(member);
      localStorage.setItem(profileKey, JSON.stringify(updatedProfile));
      refresh(updatedProfile);
      return updatedProfile;
    });
  }

  function updateAccountOnlineStatus(isOnline) {
    const label = isOnline ? "Đang hoạt động" : "Không hoạt động";

    const dot = document.getElementById("accountOnlineDot");
    if (dot) {
      dot.title = label;
      dot.classList.toggle("is-offline", !isOnline);
    }

    const pill = document.getElementById("accountStatusPill");
    const pillText = document.getElementById("accountStatusPillText");
    if (pill) {
      pill.classList.toggle("meta-pill-online", isOnline);
      pill.classList.toggle("meta-pill-offline", !isOnline);
    }
    if (pillText) {
      pillText.textContent = label;
    }

    const statusStrong = document.getElementById("accountStatusText");
    const statusLabel = document.getElementById("accountStatusLabel");
    if (statusStrong) {
      statusStrong.classList.toggle("is-offline", !isOnline);
    }
    if (statusLabel) {
      statusLabel.textContent = label;
    }

    const statusIcon = document.getElementById("accountStatusIcon");
    if (statusIcon) {
      statusIcon.classList.toggle("is-offline", !isOnline);
    }
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el && value !== undefined && value !== null) {
      el.textContent = value;
    }
  }

  function refresh(profile, isOnlineOverride) {
    const isOnline =
      typeof isOnlineOverride === "boolean"
        ? isOnlineOverride
        : Boolean(profile && window.SteamCamAPI.hasSession());
    updateAccountOnlineStatus(isOnline);

    const role = profile && profile.role ? profile.role : "user";
    const position = profile && profile.position ? profile.position : "Thành viên";
    const tier = getPositionTier(position);
    const roleLabel = window.SteamCamAPI.roleLabel(role);
    const avatarSrc = profile && profile.avatar ? safeAvatar(profile.avatar) : defaultAvatar;
    const altText = profile ? `Ảnh đại diện ${profile.fullName}` : "Ảnh đại diện mặc định";

    // 1. Cập nhật thẻ user góc dưới Sidebar (trên tất cả các trang)
    document.querySelectorAll(".sidebar-user").forEach(sidebarUser => {
      const avatar = sidebarUser.querySelector("img");
      if (avatar) {
        avatar.src = avatarSrc;
        avatar.alt = altText;
      }
      const name = sidebarUser.querySelector("strong");
      if (name && profile) name.textContent = profile.fullName;
      const sidebarRoleLabel = sidebarUser.querySelector("div span");
      if (sidebarRoleLabel) sidebarRoleLabel.textContent = roleLabel;
    });

    // 2. Cập nhật Studio Hồ Sơ & Thẻ Định Danh 3D (nếu đang ở trang tai_khoan.html)
    const heroAvatar = document.getElementById("heroAvatar");
    const passAvatar = document.getElementById("passAvatar");
    if (heroAvatar) {
      heroAvatar.src = avatarSrc;
      heroAvatar.alt = altText;
    }
    if (passAvatar) {
      passAvatar.src = avatarSrc;
      passAvatar.alt = altText;
    }

    const posBadge = document.getElementById("accountPositionBadge");
    if (posBadge) {
      posBadge.textContent = position;
      posBadge.dataset.tier = tier;
    }

    const passCard = document.getElementById("idPassCard");
    if (passCard) {
      passCard.dataset.tier = tier;
    }

    const memberLevel = computeMemberLevel(profile);
    setText(
      "accountLevelTitle",
      `Cấp độ · Cấp ${memberLevel.level} (${memberLevel.rankTitle})`
    );
    setText("accountLevelXp", `${memberLevel.currentXp} / ${memberLevel.nextXp} XP`);
    setText("accountLevelHint", memberLevel.hint);
    const levelFill = document.getElementById("accountLevelFill");
    if (levelFill) {
      levelFill.style.width = `${memberLevel.percent}%`;
    }

    if (!profile) return;

    const memberCode =
      profile.id != null ? `#${String(profile.id).padStart(3, "0")}` : "#---";
    const handle = `@${profile.username}`;
    const joinDate = formatJoinDate(profile.createdAt) || "Thành viên mới";
    const rawIntro = (profile.introduction || "").trim();

    // Hero Studio
    setText("accountMemberCode", memberCode);
    setText("heroFullName", profile.fullName);
    setText("heroNickname", profile.nickname ? `“${profile.nickname}”` : "Chưa đặt biệt danh");
    setText("heroUsername", handle);
    setText("heroRolePill", roleLabel);
    setText("accountTenureBadge", formatTenureLabel(profile.createdAt));

    // Thẻ Định Danh 3D (Mặt trước & Mặt sau)
    setText("passCode", memberCode);
    setText("passPosition", position.toUpperCase());
    setText("passFullName", profile.fullName);
    setText("passNickname", profile.nickname ? `“${profile.nickname}” · ${handle}` : handle);
    setText("passJoinDate", joinDate);
    setText("passRole", roleLabel);
    setText("passBackHandle", handle);
    setText(
      "passBioExcerpt",
      rawIntro || "Thành viên chính thức của cổng web cộng đồng steamCam · Nhóm Hội Bé Cam."
    );

    // Lưới Bento Thông tin chi tiết
    setText("fullName", profile.fullName);
    setText("nickname", profile.nickname || "Chưa cập nhật");
    setText("accountPosition", position);
    setText("accountRole", roleLabel);
    setText("accountCreatedAt", joinDate);

    // Thẻ Giới thiệu bản thân
    const bioBodyBox = document.getElementById("bioBodyBox");
    const editBioQuickBtn = document.getElementById("editBioQuickBtn");
    if (rawIntro) {
      setText("accountIntroduction", rawIntro);
      if (bioBodyBox) bioBodyBox.classList.remove("is-empty");
      if (editBioQuickBtn) editBioQuickBtn.textContent = "✎ Sửa giới thiệu";
    } else {
      setText(
        "accountIntroduction",
        "Bạn chưa viết lời giới thiệu. Hãy chia sẻ đôi điều thú vị để các thành viên Hội Bé Cam hiểu thêm về bạn nhé!"
      );
      if (bioBodyBox) bioBodyBox.classList.add("is-empty");
      if (editBioQuickBtn) editBioQuickBtn.textContent = "✎ Viết giới thiệu";
    }
  }

  window.SteamCamProfile = {
    get: getProfile,
    save: saveProfile,
    refresh: refresh,
    defaultAvatar: defaultAvatar
  };

  const initialProfile = getProfile();
  const hasActiveSession = window.SteamCamAPI.hasSession();
  refresh(initialProfile, Boolean(hasActiveSession && initialProfile));
  if (hasActiveSession) {
    window.SteamCamAPI.request("/auth/me")
      .then(member => {
        const profile = window.SteamCamAPI.toProfile(member);
        localStorage.setItem(profileKey, JSON.stringify(profile));
        refresh(profile, true);
      })
      .catch(error => {
        console.error("Không thể tải hồ sơ từ máy chủ.", error);
        if (!window.SteamCamAPI.hasSession()) {
          refresh(null, false);
        }
      });
  }
})();
