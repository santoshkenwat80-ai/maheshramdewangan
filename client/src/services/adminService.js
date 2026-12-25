import apiClient, { getBackendOfflineMessage } from "./api";
const adminService = {
  async getDashboardMetrics() {
    try {
      const res = await apiClient.get("/admin/dashboard-stats", { timeout: 3e4 });
      return res.data;
    } catch (err) {
      if (err?.response?.status === 401 || err?.response?.status === 403) {
        throw new Error(err.response?.data?.error || "Admin authentication required");
      }
      throw new Error(
        err?.response?.data?.error || getBackendOfflineMessage("load live dashboard metrics")
      );
    }
  },
  async exportOrdersCSV(orders) {
    const escapeCsvCell = (val) => {
      let str = String(val ?? "").replace(/\r\n|\r|\n/g, " ");
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
      }
      if (/[",]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const headers = [
      "Order Number",
      "Date",
      "Customer Name",
      "Email",
      "Payment Method",
      "Payment Status",
      "Order Status",
      "Total Amount (INR)"
    ];
    const rows = orders.map(
      (o) => [
        o.orderNumber,
        new Date(o.createdAt).toLocaleDateString("en-IN"),
        o.userName,
        o.userEmail,
        o.paymentMethod,
        o.paymentStatus,
        o.orderStatus,
        o.totalAmount
      ].map(escapeCsvCell)
    );
    return [headers.map(escapeCsvCell).join(","), ...rows.map((e) => e.join(","))].join("\n");
  },
  async getUsers() {
    const res = await apiClient.get("/admin/users", { timeout: 3e4 });
    return res.data;
  },
  async getDatabaseStatus() {
    const res = await apiClient.get("/admin/database-status", { timeout: 3e4 });
    return res.data;
  },
  async connectMongoDB(mongoUri) {
    const res = await apiClient.post("/admin/connect-mongodb", { mongoUri }, { timeout: 6e4 });
    return res.data;
  },
  async syncDatabase() {
    const res = await apiClient.post("/admin/sync-database", void 0, { timeout: 6e4 });
    return res.data;
  },
  async getNotifications() {
    const res = await apiClient.get("/admin/notifications");
    return {
      notices: res.data?.notices || [],
      unreadCount: Number(res.data?.unreadCount || 0)
    };
  },
  async createNotification(payload) {
    const res = await apiClient.post("/admin/notifications", payload);
    return res.data;
  },
  async markNotificationRead(id) {
    await apiClient.patch(`/admin/notifications/${id}/read`);
  },
  async markAllNotificationsRead() {
    await apiClient.post("/admin/notifications/mark-all-read");
  },
  async deleteNotification(id) {
    await apiClient.delete(`/admin/notifications/${id}`);
  },
  async disconnectMongoDB() {
    const res = await apiClient.post("/admin/disconnect-mongodb");
    return res.data;
  }
};
export {
  adminService
};
