import apiClient from "./api";
const authService = {
  async register(name, email, phone, password, gender) {
    const res = await apiClient.post("/auth/register", { name, email, phone, password, gender });
    return res.data;
  },
  async login(email, password, asAdmin = false) {
    const res = await apiClient.post("/auth/login", { email, password, asAdmin });
    return res.data;
  },
  async getUserById(userId) {
    const res = await apiClient.get(`/auth/user/${userId}`);
    return res.data;
  },
  async resetPassword(email, phone, newPassword) {
    const res = await apiClient.post("/auth/forgot-password/reset", { email, phone, newPassword });
    return res.data;
  },
  async getMe() {
    const res = await apiClient.get("/auth/me");
    return res.data;
  },
  async updateProfile(id, updates) {
    const res = await apiClient.put("/auth/profile", { id, ...updates });
    return res.data?.user || res.data;
  },
  async addAddress(userId, address) {
    const res = await apiClient.post("/auth/addresses", { userId, address });
    return res.data;
  },
  async updateAddress(userId, addressId, address) {
    const res = await apiClient.put(`/auth/addresses/${addressId}`, { userId, address });
    return res.data;
  },
  async deleteAddress(userId, addressId) {
    const res = await apiClient.delete(`/auth/addresses/${addressId}`, { data: { userId } });
    return res.data;
  },
  async setDefaultAddress(userId, addressId) {
    const res = await apiClient.put(`/auth/addresses/${addressId}/default`, { userId });
    return res.data;
  },
  async changePassword(userId, currentPass, newPass) {
    const res = await apiClient.put("/auth/security/password", { userId, currentPass, newPass });
    return res.data;
  },
  async toggleTwoFactor(userId, enabled) {
    const res = await apiClient.put("/auth/security/2fa", { userId, enabled });
    return res.data;
  }
};
var authService_default = authService;
export {
  authService,
  authService_default as default
};
