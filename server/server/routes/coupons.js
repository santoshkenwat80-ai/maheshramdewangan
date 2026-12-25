import { Router } from "express";
import { db } from "../db.js";
import { Coupon } from "../models/Coupon.js";
import { isMongoConnected } from "../config/db.js";
import { requireAdmin } from "../middleware/requireAdmin.js";
const router = Router();
router.get("/", async (_req, res) => {
  if (isMongoConnected()) {
    try {
      const mongoCoupons = await Coupon.find().sort({ createdAt: -1 }).lean();
      if (mongoCoupons && mongoCoupons.length > 0) {
        return res.json(
          mongoCoupons.map((c) => ({
            ...c,
            id: c.id || c._id?.toString()
          }))
        );
      }
    } catch (e) {
      console.warn("MongoDB coupons fetch notice:", e);
    }
  }
  res.json(db.coupons);
});
router.post("/validate", async (req, res) => {
  try {
    const { code, cartTotal } = req.body || {};
    if (!code || typeof code !== "string") {
      return res.status(400).json({ isValid: false, message: "Coupon code is required" });
    }
    const cleanCode = code.trim().toUpperCase();
    let coupon = db.coupons.find(
      (c) => c.code.toUpperCase() === cleanCode && c.isActive
    );
    if (isMongoConnected()) {
      try {
        const mongoCoupon = await Coupon.findOne({ code: cleanCode, isActive: true }).lean();
        if (mongoCoupon) {
          coupon = {
            ...mongoCoupon,
            id: mongoCoupon.id || mongoCoupon._id?.toString()
          };
        }
      } catch (e) {
        console.warn("MongoDB coupon validate notice:", e);
      }
    }
    if (!coupon) {
      return res.json({ isValid: false, discount: 0, message: "Invalid or expired coupon" });
    }
    if (coupon.expiryDate) {
      const expiryEnd = /* @__PURE__ */ new Date(`${coupon.expiryDate}T23:59:59Z`);
      if (!Number.isNaN(expiryEnd.getTime()) && Date.now() > expiryEnd.getTime()) {
        return res.json({ isValid: false, discount: 0, message: `Coupon ${coupon.code} has expired` });
      }
    }
    const total = Number(cartTotal) || 0;
    const minVal = Number(coupon.minOrderValue) || 0;
    if (total < minVal) {
      return res.json({
        isValid: false,
        discount: 0,
        message: `Minimum order value for ${coupon.code} is \u20B9${minVal.toLocaleString("en-IN")}`
      });
    }
    let discount = 0;
    if (coupon.discountPercent) {
      discount = Math.round(total * Number(coupon.discountPercent) / 100);
      if (coupon.maxDiscount && discount > Number(coupon.maxDiscount)) {
        discount = Number(coupon.maxDiscount);
      }
    } else if (coupon.discountAmount) {
      discount = Number(coupon.discountAmount);
    }
    discount = Math.min(discount, total);
    res.json({
      isValid: true,
      discount,
      message: `Coupon ${coupon.code} applied successfully!`,
      coupon
    });
  } catch (err) {
    console.error("Coupon validate error:", err);
    res.status(500).json({ isValid: false, message: "Unable to validate coupon right now" });
  }
});
router.post("/", requireAdmin, async (req, res) => {
  try {
    const { code, description, discountPercent, discountAmount, minOrderValue, maxDiscount, expiryDate } = req.body || {};
    if (!code || !String(code).trim()) {
      return res.status(400).json({ error: "Coupon code is required" });
    }
    const cleanCode = String(code).toUpperCase().trim();
    const newCoupon = {
      id: `c-${Date.now()}`,
      code: cleanCode,
      description: description || "Special offer",
      discountPercent: discountAmount ? void 0 : Number(discountPercent) || 10,
      discountAmount: discountAmount ? Number(discountAmount) : void 0,
      minOrderValue: Number(minOrderValue) || 2e3,
      maxDiscount: maxDiscount ? Number(maxDiscount) : 1e3,
      expiryDate: expiryDate || "2026-12-31",
      isActive: true
    };
    const existingIdx = db.coupons.findIndex((c) => c.code.toUpperCase() === cleanCode);
    if (existingIdx >= 0) {
      db.coupons[existingIdx] = newCoupon;
    } else {
      db.coupons.push(newCoupon);
    }
    db.save();
    if (isMongoConnected()) {
      try {
        await Coupon.findOneAndUpdate({ code: cleanCode }, newCoupon, { upsert: true });
      } catch (e) {
        console.warn("MongoDB coupon create notice:", e);
      }
    }
    res.status(201).json(newCoupon);
  } catch (err) {
    console.error("Create coupon error:", err);
    res.status(500).json({ error: "Failed to create coupon" });
  }
});
router.patch("/:id/toggle", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    let item = db.coupons.find((c) => c.id === id || c.code === id);
    if (isMongoConnected()) {
      const isObjectId = /^[0-9a-fA-F]{24}$/.test(id);
      const query = isObjectId ? { $or: [{ _id: id }, { id }, { code: id }] } : { $or: [{ id }, { code: id }, ...item ? [{ code: item.code }] : []] };
      const mongoDoc = await Coupon.findOne(query).catch(() => null);
      if (mongoDoc) {
        const nextActive = item ? !item.isActive : !mongoDoc.isActive;
        mongoDoc.isActive = nextActive;
        await mongoDoc.save().catch(() => {
        });
        if (item) {
          item.isActive = nextActive;
          db.save();
        }
        return res.json({
          ...typeof mongoDoc.toObject === "function" ? mongoDoc.toObject() : mongoDoc,
          id: item?.id || mongoDoc.id || mongoDoc._id?.toString(),
          isActive: nextActive
        });
      }
    }
    if (!item) return res.status(404).json({ error: "Coupon not found" });
    item.isActive = !item.isActive;
    db.save();
    res.json(item);
  } catch (err) {
    console.error("Toggle coupon error:", err);
    res.status(500).json({ error: "Failed to toggle coupon status" });
  }
});
router.delete("/:id", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const target = db.coupons.find((c) => c.id === id || c.code === id);
    db.coupons = db.coupons.filter((c) => c.id !== id && c.code !== id);
    db.save();
    if (isMongoConnected()) {
      const isObjectId = /^[0-9a-fA-F]{24}$/.test(id);
      const query = isObjectId ? { $or: [{ _id: id }, { id }, ...target ? [{ code: target.code }] : []] } : { $or: [{ id }, { code: target?.code || id }] };
      await Coupon.deleteOne(query).catch((e) => console.warn("MongoDB coupon delete notice:", e));
    }
    res.json({ success: true, message: "Coupon deleted" });
  } catch (err) {
    console.error("Delete coupon error:", err);
    res.status(500).json({ error: "Failed to delete coupon" });
  }
});
var coupons_default = router;
export {
  coupons_default as default
};
