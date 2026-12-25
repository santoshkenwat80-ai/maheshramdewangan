import { Router } from "express";
import { db } from "../db.js";
import { User } from "../models/User.js";
import { Order } from "../models/Order.js";
import { Product } from "../models/Product.js";
import { AdminNotice } from "../models/AdminNotice.js";
import { pushAdminNotice } from "../utils/notices.js";
import {
  isMongoConnected,
  getMongoDBStatus,
  connectMongoDBWithUri,
  syncAllDataToMongoDB,
  disconnectMongoDB
} from "../config/db.js";
import { requireAdmin } from "../middleware/requireAdmin.js";
const router = Router();
router.use(requireAdmin);
router.get("/users", async (_req, res) => {
  try {
    let usersList = [];
    let ordersForAggregation = [];
    if (isMongoConnected()) {
      try {
        const [mongoUsers, mongoOrders] = await Promise.all([
          User.find().select("-password").sort({ createdAt: -1 }).lean(),
          Order.find().select("userId userEmail totalAmount").lean()
        ]);
        if (mongoUsers.length > 0) {
          usersList = mongoUsers.map((u) => ({
            id: u.id || u._id.toString(),
            _idStr: u._id.toString(),
            name: u.name,
            email: u.email,
            phone: u.phone,
            role: u.role,
            createdAt: u.createdAt,
            addresses: u.addresses || []
          }));
        }
        ordersForAggregation = mongoOrders;
      } catch (e) {
        console.warn("MongoDB users fetch notice:", e);
      }
    }
    if (usersList.length === 0) {
      usersList = db.users.map((u) => {
        const { password: _pw, ...safeUser } = u;
        return safeUser;
      });
    }
    if (ordersForAggregation.length === 0) {
      ordersForAggregation = db.orders;
    }
    const statsByUserId = /* @__PURE__ */ new Map();
    const emailTotals = /* @__PURE__ */ new Map();
    for (const ord of ordersForAggregation) {
      const amt = Number(ord.totalAmount) || 0;
      if (ord.userId) {
        const key = String(ord.userId);
        const prev = statsByUserId.get(key) || { count: 0, spend: 0 };
        prev.count += 1;
        prev.spend += amt;
        statsByUserId.set(key, prev);
      }
      if (ord.userEmail) {
        const emailKey = String(ord.userEmail).toLowerCase();
        const prev = emailTotals.get(emailKey) || { count: 0, spend: 0 };
        prev.count += 1;
        prev.spend += amt;
        emailTotals.set(emailKey, prev);
      }
    }
    const enrichedUsers = usersList.map((u) => {
      const idStats = statsByUserId.get(String(u.id)) || (u._idStr ? statsByUserId.get(u._idStr) : void 0);
      const emStats = u.email ? emailTotals.get(String(u.email).toLowerCase()) : void 0;
      const ordersCount = Math.max(idStats?.count || 0, emStats?.count || 0);
      const totalSpend = Math.max(idStats?.spend || 0, emStats?.spend || 0);
      const { _idStr: _omit, ...cleanUser } = u;
      return {
        ...cleanUser,
        ordersCount,
        totalSpend,
        status: cleanUser.role === "admin" ? "Super Administrator" : "Active Patron"
      };
    });
    res.json(enrichedUsers);
  } catch (error) {
    console.error("Error fetching admin users:", error);
    res.status(500).json({ error: "Failed to fetch users" });
  }
});
const formatCategoryLabel = (raw) => {
  const val = String(raw || "").trim();
  if (!val) return "Handloom Silk";
  if (val.includes("-") && val === val.toLowerCase()) {
    return val.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  }
  return val;
};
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
router.get("/dashboard-stats", async (_req, res) => {
  try {
    let ordersList = db.orders;
    let customersCount = db.users.filter((u) => u.role === "customer").length;
    let productsSnapshot = db.products;
    if (isMongoConnected()) {
      try {
        const [mongoOrders, mongoCustomerCount, mongoProducts] = await Promise.all([
          Order.find().select("id orderNumber totalAmount paymentMethod paymentStatus orderStatus userName userEmail items createdAt").sort({ createdAt: -1 }).lean(),
          User.countDocuments({ role: "customer" }),
          Product.find().select("id slug category fabric stock").lean()
        ]);
        if (mongoOrders.length > 0) {
          ordersList = mongoOrders.map((o) => ({
            ...o,
            id: o.id || o._id?.toString()
          }));
        }
        customersCount = mongoCustomerCount;
        if (mongoProducts.length > 0) {
          productsSnapshot = mongoProducts.map((p) => ({
            id: p.id || p._id?.toString(),
            slug: p.slug,
            category: p.category,
            fabric: p.fabric,
            stock: Number(p.stock) || 0
          }));
        }
      } catch {
      }
    }
    const totalRevenue = ordersList.reduce((sum, ord) => {
      return ord.paymentStatus === "PAID" || ord.orderStatus !== "CANCELLED" ? sum + Number(ord.totalAmount || 0) : sum;
    }, 0);
    const lowStockCount = productsSnapshot.filter((p) => p.stock <= 5).length;
    const totalProductsCount = productsSnapshot.length;
    const pendingOrdersCount = ordersList.filter(
      (o) => o.orderStatus === "PLACED" || o.orderStatus === "CONFIRMED"
    ).length;
    const now = /* @__PURE__ */ new Date();
    const rollingMonths = [];
    const monthIndexByKey = /* @__PURE__ */ new Map();
    for (let offset = 5; offset >= 0; offset -= 1) {
      const dt = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      const shortMonth = dt.toLocaleString("en-US", { month: "short" });
      const label = `${shortMonth} ${dt.getFullYear()}`;
      monthIndexByKey.set(key, rollingMonths.length);
      rollingMonths.push({ key, month: shortMonth, label, revenue: 0, orders: 0 });
    }
    for (const ord of ordersList) {
      if (ord.orderStatus === "CANCELLED") continue;
      const dt = new Date(ord.createdAt);
      if (Number.isNaN(dt.getTime())) continue;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      const idx = monthIndexByKey.get(key);
      if (idx !== void 0) {
        rollingMonths[idx].revenue += Number(ord.totalAmount) || 0;
        rollingMonths[idx].orders += 1;
      }
    }
    const monthlyRevenue = rollingMonths.map(({ month, label, revenue, orders }) => ({
      month,
      label,
      revenue,
      orders,
      avgOrderValue: orders > 0 ? Math.round(revenue / orders) : 0
    }));
    const activeOrdersCount = ordersList.filter((o) => o.orderStatus !== "CANCELLED").length;
    const avgOrderValue = activeOrdersCount > 0 ? Math.round(totalRevenue / activeOrdersCount) : 0;
    const orderStatusBreakdown = [
      {
        status: "CONFIRMED",
        label: "Confirmed",
        count: ordersList.filter((o) => o.orderStatus === "PLACED" || o.orderStatus === "CONFIRMED").length,
        color: "#c59b27"
      },
      {
        status: "SHIPPED",
        label: "In Transit",
        count: ordersList.filter(
          (o) => o.orderStatus === "PACKED" || o.orderStatus === "SHIPPED" || o.orderStatus === "OUT_FOR_DELIVERY"
        ).length,
        color: "#14234b"
      },
      {
        status: "DELIVERED",
        label: "Delivered",
        count: ordersList.filter((o) => o.orderStatus === "DELIVERED").length,
        color: "#0d5c3a"
      },
      {
        status: "CANCELLED",
        label: "Cancelled",
        count: ordersList.filter((o) => o.orderStatus === "CANCELLED" || o.orderStatus === "RETURNED").length,
        color: "#9f1239"
      }
    ];
    const prodCategoryLookup = /* @__PURE__ */ new Map();
    for (const p of productsSnapshot) {
      const catLabel = formatCategoryLabel(p.category || p.fabric || "Handloom Silk");
      if (p.id) prodCategoryLookup.set(String(p.id), catLabel);
      if (p.slug) prodCategoryLookup.set(String(p.slug), catLabel);
    }
    const categoryTotals = /* @__PURE__ */ new Map();
    for (const ord of ordersList) {
      if (ord.orderStatus === "CANCELLED") continue;
      for (const item of ord.items || []) {
        const pid = String(item?.productId || item?.product?.id || "");
        const rawCat = item?.product?.category || prodCategoryLookup.get(pid) || item?.product?.fabric || "Handloom Silk";
        const label = formatCategoryLabel(rawCat);
        const qty = Math.max(1, Number(item?.quantity) || 1);
        categoryTotals.set(label, (categoryTotals.get(label) || 0) + qty);
      }
    }
    if (categoryTotals.size === 0) {
      for (const p of productsSnapshot) {
        const label = formatCategoryLabel(p.category || p.fabric || "Handloom Silk");
        categoryTotals.set(label, (categoryTotals.get(label) || 0) + 1);
      }
    }
    const totalCategoryUnits = Array.from(categoryTotals.values()).reduce((s, v) => s + v, 0) || 1;
    const categorySales = Array.from(categoryTotals.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, units]) => ({
      name,
      value: Math.max(1, Math.round(units / totalCategoryUnits * 100))
    }));
    res.json({
      totalRevenue,
      totalOrders: ordersList.length,
      totalCustomers: Math.max(0, customersCount),
      totalProducts: totalProductsCount,
      lowStockCount,
      pendingOrdersCount,
      avgOrderValue,
      monthlyRevenue,
      categorySales,
      orderStatusBreakdown,
      recentOrders: ordersList.slice(0, 6)
    });
  } catch (error) {
    res.status(500).json({ error: "Failed to load stats" });
  }
});
router.get("/export-csv", async (_req, res) => {
  try {
    let ordersForCsv = db.orders;
    if (isMongoConnected()) {
      try {
        const mongoOrders = await Order.find().sort({ createdAt: -1 }).lean();
        if (mongoOrders.length > 0) {
          ordersForCsv = mongoOrders;
        }
      } catch {
      }
    }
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
    const rows = ordersForCsv.map(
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
    const csvContent = [headers.map(escapeCsvCell).join(","), ...rows.map((e) => e.join(","))].join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.attachment(`MaheshramDewangan_Sales_${(/* @__PURE__ */ new Date()).toISOString().split("T")[0]}.csv`);
    res.send(csvContent);
  } catch {
    res.status(500).json({ error: "Failed to export orders CSV" });
  }
});
router.get("/database-status", async (_req, res) => {
  try {
    const status = await getMongoDBStatus();
    res.json(status);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to get database status" });
  }
});
router.post("/connect-mongodb", async (req, res) => {
  try {
    const { mongoUri } = req.body;
    if (!mongoUri) {
      return res.status(400).json({ error: "Please enter your MongoDB connection string" });
    }
    const result = await connectMongoDBWithUri(mongoUri, true);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message || "Connection failed. Please check IP whitelist and credentials." });
  }
});
router.post("/sync-database", async (_req, res) => {
  try {
    const result = await syncAllDataToMongoDB();
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message || "Failed to sync data to MongoDB" });
  }
});
router.get("/notifications", async (_req, res) => {
  try {
    let noticesList = [...db.notices];
    if (isMongoConnected()) {
      try {
        const mongoNotices = await AdminNotice.find().sort({ createdAt: -1 }).limit(50).lean();
        if (mongoNotices.length > 0) {
          noticesList = mongoNotices.map((n) => ({
            id: n.id,
            type: n.type,
            title: n.title,
            message: n.message,
            severity: n.severity || "info",
            link: n.link || "/admin/dashboard",
            image: n.image || db.resolveNoticeImage(n.type, n.title),
            isRead: Boolean(n.isRead),
            createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : (/* @__PURE__ */ new Date()).toISOString()
          }));
        }
      } catch (e) {
        console.warn("MongoDB notices fetch notice:", e);
      }
    }
    noticesList = noticesList.map((n) => ({
      ...n,
      image: n.image || db.resolveNoticeImage(n.type, n.title)
    }));
    noticesList.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const unreadCount = noticesList.filter((n) => !n.isRead).length;
    res.json({ notices: noticesList, unreadCount });
  } catch (error) {
    console.error("Failed loading admin notifications:", error);
    res.status(500).json({ error: "Failed to load notifications" });
  }
});
router.post("/notifications", async (req, res) => {
  try {
    const {
      type = "SYSTEM_NOTICE",
      title,
      message,
      severity = "info",
      link = "/admin/dashboard",
      image
    } = req.body;
    if (!title || !message) {
      return res.status(400).json({ error: "Notice title and message are required" });
    }
    const created = await pushAdminNotice({
      type,
      title: String(title).trim(),
      message: String(message).trim(),
      severity,
      link,
      image: image ? String(image).trim() : void 0
    });
    res.status(201).json(created);
  } catch (error) {
    res.status(500).json({ error: "Failed to create notice" });
  }
});
router.patch("/notifications/:id/read", async (req, res) => {
  try {
    const { id } = req.params;
    const target = db.notices.find((n) => n.id === id);
    if (target) {
      target.isRead = true;
      db.save();
    }
    if (isMongoConnected()) {
      await AdminNotice.findOneAndUpdate({ id }, { isRead: true }).catch(() => {
      });
    }
    res.json({ success: true, id });
  } catch (error) {
    res.status(500).json({ error: "Failed to mark notice as read" });
  }
});
router.post("/notifications/mark-all-read", async (_req, res) => {
  try {
    db.notices = db.notices.map((n) => ({ ...n, isRead: true }));
    db.save();
    if (isMongoConnected()) {
      await AdminNotice.updateMany({}, { isRead: true }).catch(() => {
      });
    }
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: "Failed to mark notices as read" });
  }
});
router.delete("/notifications/:id", async (req, res) => {
  try {
    const { id } = req.params;
    db.notices = db.notices.filter((n) => n.id !== id);
    db.save();
    if (isMongoConnected()) {
      await AdminNotice.findOneAndDelete({ id }).catch(() => {
      });
    }
    res.json({ success: true, id });
  } catch (error) {
    res.status(500).json({ error: "Failed to delete notice" });
  }
});
router.post("/disconnect-mongodb", async (_req, res) => {
  try {
    const result = await disconnectMongoDB();
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to disconnect" });
  }
});
var admin_default = router;
export {
  admin_default as default
};
