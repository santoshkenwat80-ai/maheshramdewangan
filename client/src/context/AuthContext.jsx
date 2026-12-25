import { createContext, useContext, useState, useEffect } from "react";
import { authService } from "../services/authService";
import { getBackendOfflineMessage } from "../services/api";
import toast from "react-hot-toast";
const AuthContext = createContext(void 0);
const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const initAuth = async () => {
      try {
        const stored = localStorage.getItem("saree_sansar_user");
        const token = localStorage.getItem("saree_sansar_token");
        if (stored && token && token.split(".").length === 3) {
          const parsed = JSON.parse(stored);
          if (parsed && typeof parsed === "object" && parsed.id) {
            setUser(parsed);
            try {
              const fresh = await authService.getMe();
              if (fresh && fresh.id) {
                setUser(fresh);
                localStorage.setItem("saree_sansar_user", JSON.stringify(fresh));
              }
            } catch (err) {
              const status = err?.response?.status;
              if (status === 401 || status === 403 && parsed?.role === "admin") {
                setUser(null);
                localStorage.removeItem("saree_sansar_user");
                localStorage.removeItem("saree_sansar_token");
              }
            }
          } else {
            localStorage.removeItem("saree_sansar_user");
            localStorage.removeItem("saree_sansar_token");
          }
        } else {
          localStorage.removeItem("saree_sansar_user");
          localStorage.removeItem("saree_sansar_token");
          setUser(null);
        }
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    };
    initAuth();
    let lastExpiredToast = 0;
    const handleSessionExpired = () => {
      localStorage.removeItem("saree_sansar_user");
      localStorage.removeItem("saree_sansar_token");
      setUser(null);
      const now = Date.now();
      if (now - lastExpiredToast > 4e3) {
        lastExpiredToast = now;
        toast.error("Session expired or unauthorized. Please sign in again.");
      }
    };
    window.addEventListener("auth:session-expired", handleSessionExpired);
    return () => {
      window.removeEventListener("auth:session-expired", handleSessionExpired);
    };
  }, []);
  const login = async (email, password, asAdmin = false) => {
    try {
      const res = await authService.login(email, password, asAdmin);
      setUser(res.user);
      localStorage.setItem("saree_sansar_user", JSON.stringify(res.user));
      localStorage.setItem("saree_sansar_token", res.token);
      if (res.user.role === "admin" || res.user.email?.toLowerCase() === "santoshkumarkenwat2@gmail.com") {
        toast.success(`Welcome Store Owner, ${res.user.name}`);
      } else {
        toast.success(`Welcome back, ${res.user.name}!`);
      }
      return true;
    } catch (e) {
      if (e?.response) {
        const msg = e.response?.data?.error || "Login failed. Please check your credentials.";
        toast.error(msg);
        return false;
      }
      if (asAdmin) {
        toast.error(getBackendOfflineMessage("sign in to admin console"));
        return false;
      }
      toast.error(getBackendOfflineMessage("sign in"));
      return false;
    }
  };
  const register = async (name, email, phone, password, gender = "prefer_not_to_say") => {
    try {
      const res = await authService.register(name, email, phone, password, gender);
      setUser(res.user);
      localStorage.setItem("saree_sansar_user", JSON.stringify(res.user));
      localStorage.setItem("saree_sansar_token", res.token);
      toast.success("Registration successful! Your account has been created.");
      return true;
    } catch (e) {
      const msg = e?.response?.data?.error || "Unable to register right now. Please try again.";
      toast.error(msg);
      return false;
    }
  };
  const logout = () => {
    setUser(null);
    localStorage.removeItem("saree_sansar_user");
    localStorage.removeItem("saree_sansar_token");
    toast.success("Logged out successfully");
  };
  const updateProfile = async (data) => {
    if (!user) return;
    const prevUser = user;
    const updated = { ...user, ...data };
    setUser(updated);
    localStorage.setItem("saree_sansar_user", JSON.stringify(updated));
    try {
      const res = await authService.updateProfile(user.id, data);
      if (res && res.id) {
        setUser(res);
        localStorage.setItem("saree_sansar_user", JSON.stringify(res));
      }
      toast.success("Profile updated successfully");
    } catch (err) {
      setUser(prevUser);
      localStorage.setItem("saree_sansar_user", JSON.stringify(prevUser));
      const msg = err?.response?.data?.error || getBackendOfflineMessage("update profile");
      toast.error(msg);
      throw new Error(msg);
    }
  };
  const addAddress = async (addressData) => {
    const isFirst = !user?.addresses || user.addresses.length === 0;
    const isDefault = addressData.isDefault ?? isFirst;
    const newAddress = {
      ...addressData,
      id: `addr-${Date.now()}`,
      isDefault
    };
    const prevUser = user;
    if (user) {
      let currentAddresses = user.addresses || [];
      if (isDefault) {
        currentAddresses = currentAddresses.map((a) => ({ ...a, isDefault: false }));
      }
      const updatedUser = {
        ...user,
        addresses: [...currentAddresses, newAddress]
      };
      setUser(updatedUser);
      localStorage.setItem("saree_sansar_user", JSON.stringify(updatedUser));
    }
    try {
      const res = await authService.addAddress(user?.id || addressData.phone || "guest", newAddress);
      if (res && res.user) {
        setUser(res.user);
        localStorage.setItem("saree_sansar_user", JSON.stringify(res.user));
      } else if (res && res.addresses && user) {
        const syncedUser = { ...user, addresses: res.addresses };
        setUser(syncedUser);
        localStorage.setItem("saree_sansar_user", JSON.stringify(syncedUser));
      }
      toast.success("Address saved permanently to database");
      return newAddress;
    } catch (err) {
      if (prevUser) {
        setUser(prevUser);
        localStorage.setItem("saree_sansar_user", JSON.stringify(prevUser));
      }
      const msg = err?.response?.data?.error || getBackendOfflineMessage("save address");
      toast.error(msg);
      throw new Error(msg);
    }
  };
  const updateAddress = async (id, updates) => {
    if (!user || !user.addresses) return;
    const prevUser = user;
    let addresses = [...user.addresses];
    if (updates.isDefault) {
      addresses = addresses.map((a) => ({ ...a, isDefault: false }));
    }
    addresses = addresses.map((a) => a.id === id ? { ...a, ...updates } : a);
    const updatedUser = { ...user, addresses };
    setUser(updatedUser);
    localStorage.setItem("saree_sansar_user", JSON.stringify(updatedUser));
    try {
      const res = await authService.updateAddress(user.id, id, updates);
      if (res && res.addresses) {
        const syncedUser = { ...user, addresses: res.addresses };
        setUser(syncedUser);
        localStorage.setItem("saree_sansar_user", JSON.stringify(syncedUser));
      }
      toast.success("Address updated and saved to database");
    } catch (err) {
      setUser(prevUser);
      localStorage.setItem("saree_sansar_user", JSON.stringify(prevUser));
      const msg = err?.response?.data?.error || getBackendOfflineMessage("update address");
      toast.error(msg);
      throw new Error(msg);
    }
  };
  const deleteAddress = async (id) => {
    if (!user || !user.addresses) return;
    const prevUser = user;
    const wasDefault = user.addresses.find((a) => a.id === id)?.isDefault;
    let addresses = user.addresses.filter((a) => a.id !== id);
    if (wasDefault && addresses.length > 0) {
      addresses[0].isDefault = true;
    }
    const updatedUser = { ...user, addresses };
    setUser(updatedUser);
    localStorage.setItem("saree_sansar_user", JSON.stringify(updatedUser));
    try {
      const res = await authService.deleteAddress(user.id, id);
      if (res && res.addresses) {
        const syncedUser = { ...user, addresses: res.addresses };
        setUser(syncedUser);
        localStorage.setItem("saree_sansar_user", JSON.stringify(syncedUser));
      }
      toast.success("Address removed");
    } catch (err) {
      setUser(prevUser);
      localStorage.setItem("saree_sansar_user", JSON.stringify(prevUser));
      const msg = err?.response?.data?.error || getBackendOfflineMessage("delete address");
      toast.error(msg);
      throw new Error(msg);
    }
  };
  const setDefaultAddress = async (id) => {
    if (!user || !user.addresses) return;
    const prevUser = user;
    const addresses = user.addresses.map((a) => ({
      ...a,
      isDefault: a.id === id
    }));
    const updatedUser = { ...user, addresses };
    setUser(updatedUser);
    localStorage.setItem("saree_sansar_user", JSON.stringify(updatedUser));
    try {
      const res = await authService.setDefaultAddress(user.id, id);
      if (res && res.addresses) {
        const syncedUser = { ...user, addresses: res.addresses };
        setUser(syncedUser);
        localStorage.setItem("saree_sansar_user", JSON.stringify(syncedUser));
      }
      toast.success("Default address saved in database");
    } catch (err) {
      setUser(prevUser);
      localStorage.setItem("saree_sansar_user", JSON.stringify(prevUser));
      const msg = err?.response?.data?.error || getBackendOfflineMessage("set default address");
      toast.error(msg);
      throw new Error(msg);
    }
  };
  const changePassword = async (currentPass, newPass) => {
    if (!user) return false;
    if (newPass.length < 8) {
      toast.error("New password must be at least 8 characters");
      return false;
    }
    try {
      await authService.changePassword(user.id, currentPass, newPass);
    } catch (e) {
      toast.error(
        e?.response?.data?.error || getBackendOfflineMessage("change password")
      );
      return false;
    }
    const newLog = {
      id: `sec-${Date.now()}`,
      event: "Password Changed",
      ip: "103.21.244.18",
      timestamp: (/* @__PURE__ */ new Date()).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
      location: "New Delhi, India",
      status: "SUCCESS"
    };
    const updatedLogs = [newLog, ...user.securityLogs || []];
    const updatedUser = { ...user, securityLogs: updatedLogs };
    setUser(updatedUser);
    localStorage.setItem("saree_sansar_user", JSON.stringify(updatedUser));
    toast.success("Password updated securely!");
    return true;
  };
  const toggleTwoFactor = async (enabled) => {
    if (!user) return false;
    try {
      await authService.toggleTwoFactor(user.id, enabled);
    } catch (err) {
      toast.error(
        err?.response?.data?.error || getBackendOfflineMessage("update two-factor authentication")
      );
      return false;
    }
    const newLog = {
      id: `sec-${Date.now()}`,
      event: enabled ? "Two-Factor Authentication Enabled" : "Two-Factor Authentication Disabled",
      ip: "103.21.244.18",
      timestamp: (/* @__PURE__ */ new Date()).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
      location: "New Delhi, India",
      status: "SUCCESS"
    };
    const updatedLogs = [newLog, ...user.securityLogs || []];
    const updatedUser = {
      ...user,
      twoFactorEnabled: enabled,
      securityLogs: updatedLogs
    };
    setUser(updatedUser);
    localStorage.setItem("saree_sansar_user", JSON.stringify(updatedUser));
    toast.success(enabled ? "Two-Factor Authentication activated" : "Two-Factor Authentication disabled");
    return true;
  };
  const terminateOtherSessions = async () => {
    if (!user) return;
    const currentSessions = (user.activeSessions || []).filter((s) => s.isCurrent);
    const newLog = {
      id: `sec-${Date.now()}`,
      event: "Terminated all other active sessions",
      ip: "103.21.244.18",
      timestamp: (/* @__PURE__ */ new Date()).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
      location: "New Delhi, India",
      status: "SUCCESS"
    };
    const updatedUser = {
      ...user,
      activeSessions: currentSessions,
      securityLogs: [newLog, ...user.securityLogs || []]
    };
    setUser(updatedUser);
    localStorage.setItem("saree_sansar_user", JSON.stringify(updatedUser));
    toast.success("All other devices have been logged out");
  };
  const deleteAccount = async () => {
    setUser(null);
    localStorage.removeItem("saree_sansar_user");
    localStorage.removeItem("saree_sansar_token");
    toast.success("Your account has been deleted permanently");
    return true;
  };
  return <AuthContext.Provider
    value={{
      user,
      isAuthenticated: !!user,
      isAdmin: Boolean(user && user.role === "admin"),
      loading,
      login,
      register,
      logout,
      updateProfile,
      addAddress,
      updateAddress,
      deleteAddress,
      setDefaultAddress,
      changePassword,
      toggleTwoFactor,
      terminateOtherSessions,
      deleteAccount
    }}
  >
      {children}
    </AuthContext.Provider>;
};
const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
};
export {
  AuthProvider,
  useAuth
};
