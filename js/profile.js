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

  function refresh(profile, isOnlineOverride) {
    const isOnline =
      typeof isOnlineOverride === "boolean"
        ? isOnlineOverride
        : Boolean(profile && window.SteamCamAPI.hasSession());
    updateAccountOnlineStatus(isOnline);

    const role = profile && profile.role ? profile.role : "user";
    const position = profile && profile.position ? profile.position : "Thành viên";
    const roleLabel = window.SteamCamAPI.roleLabel(role);
    const avatarSrc = profile && profile.avatar ? safeAvatar(profile.avatar) : defaultAvatar;

    document.querySelectorAll(".sidebar-user").forEach(sidebarUser => {
      const avatar = sidebarUser.querySelector("img");
      if (avatar) {
        avatar.src = avatarSrc;
        avatar.alt = profile ? `Ảnh đại diện ${profile.fullName}` : "Ảnh đại diện mặc định";
      }

      const name = sidebarUser.querySelector("strong");
      if (name && profile) name.textContent = profile.fullName;
      const sidebarRoleLabel = sidebarUser.querySelector("div span");
      if (sidebarRoleLabel) sidebarRoleLabel.textContent = roleLabel;
    });

    const profileCard = document.querySelector(".profile-card");
    if (profileCard) {
      const avatar = profileCard.querySelector("img");
      const name = profileCard.querySelector("h3");
      const nickname = profileCard.querySelector("p");
      const roleBadge = profileCard.querySelector(".role-badge");
      if (avatar) {
        avatar.src = avatarSrc;
        avatar.alt = profile ? `Ảnh đại diện ${profile.fullName}` : "Ảnh đại diện mặc định";
      }
      if (name && profile) name.textContent = profile.fullName;
      if (nickname && profile) nickname.textContent = profile.nickname;
      if (roleBadge) roleBadge.textContent = position;
    }

    if (!profile) return;
    const fields = {
      fullName: profile.fullName,
      username: profile.username,
      nickname: profile.nickname,
      accountPosition: position,
      accountRole: roleLabel,
      email: profile.email,
      accountCreatedAt: formatJoinDate(profile.createdAt),
      accountIntroduction: (profile.introduction || "").trim() || "Chưa có giới thiệu"
    };
    Object.keys(fields).forEach(id => {
      const field = document.getElementById(id);
      if (field && fields[id]) field.textContent = fields[id];
    });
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
