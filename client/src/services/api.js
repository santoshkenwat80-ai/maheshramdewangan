import axios from "axios";
const CONFIGURED_API_URL = (import.meta.env.VITE_API_URL || "/api").trim().replace(/\/+$/, "") || "/api";
const CONFIGURED_BACKEND_ORIGIN = (import.meta.env.VITE_BACKEND_URL || "http://localhost:5000").trim().replace(/\/+$/, "");
const BACKEND_PORT = (() => {
  try {
    return new URL(CONFIGURED_BACKEND_ORIGIN).port || "5000";
  } catch {
    return "5000";
  }
})();
const STANDALONE_DEV_PORTS = /* @__PURE__ */ new Set(["5173", "5174", "4173", "3001"]);
function isStandaloneLocalVite() {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  const port = window.location.port;
  return (host === "localhost" || host === "127.0.0.1" || host === "[::1]") && STANDALONE_DEV_PORTS.has(port);
}
const RESOLVED_BASE_URL = isStandaloneLocalVite() ? "/api" : CONFIGURED_API_URL;
let activeBaseUrl = RESOLVED_BASE_URL;
let isCurrentlyOffline = false;
function markBackendOnline() {
  if (isCurrentlyOffline && typeof window !== "undefined") {
    isCurrentlyOffline = false;
    window.dispatchEvent(new CustomEvent("backend:online", { detail: { baseUrl: activeBaseUrl } }));
  } else {
    isCurrentlyOffline = false;
  }
}
function markBackendOffline() {
  if (!isStandaloneLocalVite() || typeof window === "undefined") return;
  if (!isCurrentlyOffline) {
    isCurrentlyOffline = true;
    window.dispatchEvent(
      new CustomEvent("backend:offline", { detail: { baseUrl: activeBaseUrl } })
    );
  }
}
function getActiveApiBaseUrl() {
  return activeBaseUrl;
}
function getBackendPortLabel() {
  return BACKEND_PORT;
}
function getBackendOfflineMessage(action = "complete this action") {
  if (isStandaloneLocalVite()) {
    return `Backend server on http://localhost:${BACKEND_PORT} is not running. Start it with "npm run dev" inside the server folder to ${action}.`;
  }
  return `Unable to reach the server to ${action}. Please try again.`;
}
const apiClient = axios.create({
  baseURL: RESOLVED_BASE_URL,
  headers: {
    "Content-Type": "application/json"
  },
  timeout: 3e4
});
apiClient.interceptors.request.use(
  (config) => {
    config.baseURL = RESOLVED_BASE_URL;
    const token = localStorage.getItem("saree_sansar_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);
function isViteProxyBackendOfflineResponse(error) {
  const status = error?.response?.status;
  if (status !== 503) return false;
  const data = error?.response?.data;
  if (data?.code === "BACKEND_OFFLINE") return true;
  const msg = String(data?.error || "");
  return msg.includes("is not running") && msg.includes("Backend server");
}
apiClient.interceptors.response.use(
  (response) => {
    markBackendOnline();
    return response;
  },
  async (error) => {
    const config = error?.config || {};
    const status = error?.response?.status;
    const isProxyOffline = isViteProxyBackendOfflineResponse(error);
    const isTransientProxyReset = !isProxyOffline && (!error?.response || status === 502 || status === 504);
    if (isProxyOffline && isStandaloneLocalVite()) {
      markBackendOffline();
    } else if (isTransientProxyReset && isStandaloneLocalVite() && config.url && !config._transientRetried) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      try {
        const headers = { ...config.headers };
        const token = localStorage.getItem("saree_sansar_token");
        if (token && !headers.Authorization) {
          headers.Authorization = `Bearer ${token}`;
        }
        const retryResponse = await axios.request({
          ...config,
          baseURL: RESOLVED_BASE_URL,
          headers,
          _transientRetried: true
        });
        markBackendOnline();
        return retryResponse;
      } catch (retryErr) {
        error = retryErr;
        const retryStatus = retryErr?.response?.status;
        if (isViteProxyBackendOfflineResponse(retryErr) || !retryErr?.response || retryStatus === 502 || retryStatus === 503 || retryStatus === 504) {
          markBackendOffline();
        }
      }
    }
    const finalStatus = error?.response?.status;
    const reqUrl = String(error?.config?.url || "");
    const isAdminRoute = typeof window !== "undefined" && window.location.pathname.startsWith("/admin") && !window.location.pathname.startsWith("/admin/login");
    if ((finalStatus === 401 || finalStatus === 403 && isAdminRoute) && !reqUrl.includes("/auth/login") && !reqUrl.includes("/auth/register") && !reqUrl.includes("/auth/verify")) {
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("auth:session-expired", {
            detail: { isAdminPath: window.location.pathname.startsWith("/admin") }
          })
        );
      }
    }
    return Promise.reject(error);
  }
);
async function checkBackendHealth() {
  try {
    const res = await axios.get(`${RESOLVED_BASE_URL}/health`, { timeout: 3e3 });
    if (res.status >= 200 && res.status < 300 && res.data?.status === "ok") {
      markBackendOnline();
      return true;
    }
  } catch {
  }
  markBackendOffline();
  return false;
}
var api_default = apiClient;
export {
  apiClient,
  checkBackendHealth,
  api_default as default,
  getActiveApiBaseUrl,
  getBackendOfflineMessage,
  getBackendPortLabel
};
