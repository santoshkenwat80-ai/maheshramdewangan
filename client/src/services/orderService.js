import apiClient, { getBackendOfflineMessage } from "./api";
function toBackendError(e, fallbackMessage) {
  if (e?.response) {
    const err = new Error(e.response?.data?.error || fallbackMessage);
    err.status = e.response.status;
    err.response = e.response;
    return err;
  }
  return new Error(getBackendOfflineMessage("process orders"));
}
const broadcastNewOrderToAdmin = (order) => {
  try {
    localStorage.setItem("saree_sansar_latest_order_alert", JSON.stringify(order));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("new-order-placed", { detail: order }));
    }
  } catch (e) {
    console.warn("Failed broadcasting order alert", e);
  }
};
const orderService = {
  async getMyOrders(userId, userEmail) {
    try {
      const params = new URLSearchParams();
      if (userId) params.set("userId", userId);
      if (userEmail) params.set("userEmail", userEmail);
      const queryStr = params.toString() ? `?${params.toString()}` : "";
      const res = await apiClient.get(`/orders/my-orders${queryStr}`);
      return res.data;
    } catch (err) {
      throw toBackendError(err, "Could not load your orders.");
    }
  },
  async getAllOrders(throwOnNetworkError = false) {
    try {
      const res = await apiClient.get("/orders");
      return Array.isArray(res.data) ? res.data : [];
    } catch (err) {
      if (err?.response?.status === 401 || err?.response?.status === 403 || throwOnNetworkError) {
        throw toBackendError(err, "Could not load orders from backend.");
      }
      throw toBackendError(err, "Could not load orders from backend.");
    }
  },
  async getOrderById(id) {
    const cleanId = (id || "").trim();
    if (!cleanId) return null;
    try {
      const res = await apiClient.get(`/orders/${encodeURIComponent(cleanId)}`);
      return res.data;
    } catch (err) {
      if (err?.response?.status === 404) {
        return null;
      }
      throw toBackendError(err, "Could not fetch order details.");
    }
  },
  async createRazorpayOrder(amount) {
    try {
      const res = await apiClient.post("/payments/create-razorpay-order", { amount });
      return res.data;
    } catch (err) {
      throw toBackendError(err, "Failed to initialize Razorpay payment order.");
    }
  },
  async verifyPayment(paymentData) {
    try {
      const res = await apiClient.post("/payments/verify", paymentData);
      if (res.data?.order) {
        broadcastNewOrderToAdmin(res.data.order);
      }
      return res.data;
    } catch (err) {
      throw toBackendError(err, "Payment verification failed on backend.");
    }
  },
  async createCodOrder(orderData) {
    try {
      const res = await apiClient.post("/orders/cod", orderData);
      const order = res.data?.order || res.data;
      broadcastNewOrderToAdmin(order);
      return order;
    } catch (err) {
      throw toBackendError(err, "Failed to place Cash on Delivery order.");
    }
  },
  async createUpiOrder(orderData) {
    try {
      const res = await apiClient.post("/orders/upi", orderData);
      const order = res.data?.order || res.data;
      broadcastNewOrderToAdmin(order);
      return order;
    } catch (err) {
      throw toBackendError(err, "Failed to place UPI order.");
    }
  },
  async updateOrderStatus(id, status) {
    try {
      const res = await apiClient.patch(`/orders/${encodeURIComponent(id)}/status`, { status });
      return res.data?.order || res.data;
    } catch (e) {
      throw toBackendError(e, "Failed to update order status");
    }
  },
  async cancelOrder(id, reason) {
    const cleanId = (id || "").trim();
    if (!cleanId) throw new Error("Order identifier is required for cancellation");
    try {
      const res = await apiClient.post(`/orders/${encodeURIComponent(cleanId)}/cancel`, { reason });
      return res.data?.order || res.data;
    } catch (e) {
      throw toBackendError(e, "Could not cancel order");
    }
  },
  async requestReturn(id, reason) {
    const cleanId = (id || "").trim();
    if (!cleanId) throw new Error("Order identifier is required to request a return");
    try {
      const res = await apiClient.post(`/orders/${encodeURIComponent(cleanId)}/return`, { reason });
      return res.data?.order || res.data;
    } catch (e) {
      throw toBackendError(e, "Could not submit return request");
    }
  }
};
export {
  broadcastNewOrderToAdmin,
  orderService
};
