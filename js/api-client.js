(function () {
  const legacyTokenKey = "steamCam.accessToken.v1";
  const profileKey = "steamCam.userProfile.v1";
  const csrfStorageKey = "steamCam.csrfToken.v1";
  const csrfCookieName = "steamcam_csrf_token";
  const unsafeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);
  const apiCachePrefix = "sc_api_cache:";
  const apiCacheTtlMs = 8000;
  const inflightGets = new Map();

  function clearApiCache() {
    try {
      const toRemove = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && k.startsWith(apiCachePrefix)) toRemove.push(k);
      }
      toRemove.forEach(k => sessionStorage.removeItem(k));
    } catch {
      /* ignore storage error */
    }
  }

  function readApiCache(path) {
    try {
      const raw = sessionStorage.getItem(apiCachePrefix + path);
      if (!raw) return null;
      const entry = JSON.parse(raw);
      if (!entry || typeof entry.ts !== "number") return null;
      if (Date.now() - entry.ts > apiCacheTtlMs) {
        sessionStorage.removeItem(apiCachePrefix + path);
        return null;
      }
      return entry;
    } catch {
      return null;
    }
  }

  function writeApiCache(path, data) {
    try {
      const serialized = JSON.stringify({ ts: Date.now(), data });
      if (serialized.length <= 450000) {
        sessionStorage.setItem(apiCachePrefix + path, serialized);
      }
    } catch {
      /* ignore quota or storage error */
    }
  }

  // Xóa triệt để access token cũ từng lưu trong localStorage để phòng XSS
  try {
    localStorage.removeItem(legacyTokenKey);
  } catch {
    /* ignore storage error */
  }

  function readCookie(name) {
    const prefix = `${name}=`;
    const parts = (document.cookie || "").split(";");
    for (const rawPart of parts) {
      const part = rawPart.trim();
      if (part.startsWith(prefix)) {
        return decodeURIComponent(part.slice(prefix.length));
      }
    }
    return "";
  }

  function getCsrfToken() {
    const cookieToken = readCookie(csrfCookieName);
    if (cookieToken) return cookieToken;
    try {
      return sessionStorage.getItem(csrfStorageKey) || "";
    } catch {
      return "";
    }
  }

  function setCsrfToken(token) {
    try {
      if (token) {
        sessionStorage.setItem(csrfStorageKey, token);
      } else {
        sessionStorage.removeItem(csrfStorageKey);
      }
    } catch {
      /* ignore storage error */
    }
  }

  function safeAvatarUrl(url, fallback) {
    const defaultFallback =
      fallback || window.SteamCamProfile?.defaultAvatar || "../img/avatar-default.svg";
    if (!url || typeof url !== "string") return defaultFallback;
    const trimmed = url.trim();
    if (/^\/uploads\/[0-9a-f]{32}\.(jpg|png|webp|gif)$/i.test(trimmed)) return trimmed;
    if (/^(?:\.\.\/|\/)?img\/[a-zA-Z0-9_.-]+\.(svg|png|jpg|jpeg|webp|gif)$/i.test(trimmed)) {
      return trimmed;
    }
    if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
      return trimmed;
    }
    return defaultFallback;
  }

  function hasSession() {
    if (readCookie(csrfCookieName)) return true;
    try {
      return Boolean(
        sessionStorage.getItem(csrfStorageKey) || localStorage.getItem(profileKey)
      );
    } catch {
      return false;
    }
  }

  async function fetchFromNetwork(path, options = {}, method = "GET") {
    const headers = new Headers(options.headers || {});
    if (unsafeMethods.has(method)) {
      const csrfToken = getCsrfToken();
      if (csrfToken && !headers.has("X-CSRF-Token")) {
        headers.set("X-CSRF-Token", csrfToken);
      }
    }
    if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    let response;
    try {
      response = await fetch(`/api${path}`, {
        ...options,
        method,
        headers,
        credentials: "same-origin"
      });
    } catch (networkError) {
      throw new Error("Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng hoặc bật backend rồi thử lại.");
    }
    if (response.status === 204) return null;
    const contentType = response.headers.get("content-type") || "";
    const body = contentType.includes("application/json")
      ? await response.json()
      : await response.text();
    if (!response.ok) {
      if (
        response.status === 401 &&
        path !== "/auth/login" &&
        path !== "/auth/register" &&
        path !== "/auth/change-password"
      ) {
        clearSession();
      }
      const message =
        body && typeof body === "object" && typeof body.detail === "string"
          ? body.detail
          : "Yêu cầu không thành công.";
      throw new Error(message);
    }
    if (method === "GET" && !options.skipCache && options.cache !== "no-store") {
      writeApiCache(path, body);
    }
    return body;
  }

  async function request(path, options = {}) {
    const method = String(options.method || "GET").toUpperCase();
    if (unsafeMethods.has(method)) {
      const result = await fetchFromNetwork(path, options, method);
      clearApiCache();
      return result;
    }

    if (method === "GET" && !options.skipCache && options.cache !== "no-store") {
      const cached = readApiCache(path);
      if (cached) {
        // Làm mới ngầm nếu dữ liệu đệm đã quá 2.5 giây để lần mở sau luôn mới nhất
        if (Date.now() - cached.ts > 2500 && !inflightGets.has(path)) {
          const bg = fetchFromNetwork(path, options, "GET")
            .catch(() => null)
            .finally(() => inflightGets.delete(path));
          inflightGets.set(path, bg);
        }
        return cached.data;
      }

      if (inflightGets.has(path)) {
        return inflightGets.get(path);
      }

      const pending = fetchFromNetwork(path, options, "GET").finally(() => {
        inflightGets.delete(path);
      });
      inflightGets.set(path, pending);
      return pending;
    }

    return fetchFromNetwork(path, options, method);
  }

  function prefetch(path) {
    if (!path || readApiCache(path) || inflightGets.has(path)) return;
    const p = fetchFromNetwork(path, {}, "GET")
      .catch(() => null)
      .finally(() => inflightGets.delete(path));
    inflightGets.set(path, p);
  }

  async function isAdmin() {
    if (!hasSession()) return false;
    try {
      const member = await request("/auth/me");
      return member.role === "admin";
    } catch {
      return false;
    }
  }

  function toProfile(member) {
    const defaultAvatar =
      window.SteamCamProfile?.defaultAvatar || "../img/avatar-default.svg";
    return {
      id: member.id,
      fullName: member.full_name,
      nickname: member.nickname || "",
      username: member.username,
      role: member.role,
      position: member.position || "Thành viên",
      avatar: safeAvatarUrl(member.avatar_url, defaultAvatar),
      email: member.email || "",
      introduction: member.introduction || "",
      createdAt: member.created_at || "",
      isOnline: Boolean(member.is_online)
    };
  }

  function roleLabel(role) {
    if (role === "admin") return "Quản trị viên";
    if (role === "user" || !role) return "Thành viên";
    return role;
  }

  function saveSession(session) {
    try {
      clearApiCache();
      localStorage.removeItem(legacyTokenKey);
      if (session && session.csrf_token) {
        setCsrfToken(session.csrf_token);
      }
      if (session && session.member) {
        localStorage.setItem(profileKey, JSON.stringify(toProfile(session.member)));
      }
    } catch {
      /* ignore storage error */
    }
  }

  function clearSession() {
    try {
      clearApiCache();
      localStorage.removeItem(legacyTokenKey);
      localStorage.removeItem(profileKey);
      sessionStorage.removeItem(csrfStorageKey);
    } catch {
      /* ignore storage error */
    }
  }

  window.SteamCamAPI = {
    request,
    prefetch,
    clearApiCache,
    isAdmin,
    hasSession,
    saveSession,
    clearSession,
    setCsrfToken,
    safeAvatarUrl,
    toProfile,
    roleLabel,
    profileKey
  };
})();
