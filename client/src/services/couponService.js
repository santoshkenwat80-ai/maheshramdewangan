import apiClient, { getBackendOfflineMessage } from "./api";
import { INITIAL_COUPONS } from "./mockData";
const LOCAL_COUPONS_KEY = "saree_sansar_coupons_db";
const getStoredCoupons = () => {
  try {
    const data = localStorage.getItem(LOCAL_COUPONS_KEY);
    if (data) return JSON.parse(data);
  } catch (e) {
    console.error("Failed reading coupons", e);
  }
  localStorage.setItem(LOCAL_COUPONS_KEY, JSON.stringify(INITIAL_COUPONS));
  return INITIAL_COUPONS;
};
const saveStoredCoupons = (coupons) => {
  localStorage.setItem(LOCAL_COUPONS_KEY, JSON.stringify(coupons));
};
const couponService = {
  async getCoupons(throwOnError = false) {
    try {
      const res = await apiClient.get("/coupons");
      return res.data;
    } catch (err) {
      if (throwOnError) {
        const error = new Error(
          err?.response?.data?.error || getBackendOfflineMessage("load coupons")
        );
        error.status = err?.response?.status;
        throw error;
      }
      return getStoredCoupons();
    }
  },
  async validateCoupon(code, cartTotal) {
    try {
      const res = await apiClient.post("/coupons/validate", { code, cartTotal });
      return res.data;
    } catch {
      const coupons = getStoredCoupons();
      const coupon = coupons.find(
        (c) => c.code.toUpperCase() === code.trim().toUpperCase() && c.isActive
      );
      if (!coupon) {
        return { isValid: false, discount: 0, message: "Invalid or expired coupon code" };
      }
      if (cartTotal < coupon.minOrderValue) {
        return {
          isValid: false,
          discount: 0,
          message: `Minimum order value for ${coupon.code} is \u20B9${coupon.minOrderValue.toLocaleString("en-IN")}`
        };
      }
      let discount = 0;
      if (coupon.discountPercent) {
        discount = Math.round(cartTotal * coupon.discountPercent / 100);
        if (coupon.maxDiscount && discount > coupon.maxDiscount) {
          discount = coupon.maxDiscount;
        }
      } else if (coupon.discountAmount) {
        discount = coupon.discountAmount;
      }
      return {
        isValid: true,
        discount,
        message: `Coupon ${coupon.code} applied successfully!`,
        coupon
      };
    }
  },
  async addCoupon(couponData) {
    try {
      const res = await apiClient.post("/coupons", couponData);
      return res.data;
    } catch (err) {
      throw new Error(
        err?.response?.data?.error || err?.message || "Failed to create coupon on server"
      );
    }
  },
  async toggleCouponStatus(id) {
    try {
      const res = await apiClient.patch(`/coupons/${id}/toggle`);
      return res.data;
    } catch (err) {
      throw new Error(
        err?.response?.data?.error || err?.message || "Failed to update coupon status on server"
      );
    }
  },
  async deleteCoupon(id) {
    try {
      await apiClient.delete(`/coupons/${id}`);
      return true;
    } catch (err) {
      throw new Error(
        err?.response?.data?.error || err?.message || "Failed to delete coupon on server"
      );
    }
  }
};
export {
  couponService
};
