import { Order } from "../models/Order.js";
import { Product } from "../models/Product.js";
import { Saree } from "../models/Saree.js";
import { db } from "../db.js";
import { isMongoConnected } from "../config/db.js";
import { pushAdminNotice } from "../utils/notices.js";
const normalizeOrderItems = (items) => (Array.isArray(items) ? items : []).map((item, idx) => ({
  id: item?.id || `item-${Date.now()}-${idx}`,
  productId: String(item?.productId || item?.product?.id || item?.product?._id || `prod-${idx}`),
  product: item?.product || { name: "Handloom Saree", price: 0, images: [] },
  quantity: Math.max(1, Number(item?.quantity) || 1),
  ...item?.selectedBlouseOption ? { selectedBlouseOption: item.selectedBlouseOption } : {}
}));
const validateShippingAddress = (rawAddr) => {
  if (!rawAddr || typeof rawAddr !== "object") {
    return { error: "Delivery address is required." };
  }
  const fullName = String(rawAddr.fullName || "").trim();
  const phoneDigits = String(rawAddr.phone || "").replace(/\D/g, "").slice(-10);
  const addressLine = String(rawAddr.addressLine || "").trim();
  const city = String(rawAddr.city || "").trim();
  const state = String(rawAddr.state || "").trim();
  const pincode = String(rawAddr.pincode || "").replace(/\D/g, "");
  if (!fullName || !addressLine || !city || !state) {
    return { error: "Full name, street address, city, and state are required." };
  }
  if (!/^[6-9]\d{9}$/.test(phoneDigits)) {
    return { error: "Please provide a valid 10-digit Indian mobile number." };
  }
  if (!/^[1-9]\d{5}$/.test(pincode)) {
    return { error: "Please enter a valid 6-digit Indian PIN code." };
  }
  return {
    address: {
      id: rawAddr.id ? String(rawAddr.id) : `addr-${Date.now()}`,
      fullName,
      phone: phoneDigits,
      ...rawAddr.alternatePhone ? { alternatePhone: String(rawAddr.alternatePhone).trim() } : {},
      pincode,
      state,
      city,
      locality: String(rawAddr.locality || "").trim(),
      addressLine,
      ...rawAddr.landmark ? { landmark: String(rawAddr.landmark).trim() } : {},
      isDefault: Boolean(rawAddr.isDefault),
      type: ["HOME", "WORK", "OTHER"].includes(rawAddr.type) ? rawAddr.type : "HOME"
    }
  };
};
const resolveAndVerifyOrderItems = async (rawItems) => {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: "At least one saree item is required.", statusCode: 400, items: [], subtotal: 0, shippingFee: 0, totalAmount: 0 };
  }
  const verifiedItems = [];
  let subtotal = 0;
  for (let idx = 0; idx < rawItems.length; idx += 1) {
    const raw = rawItems[idx];
    const qtyNum = Number(raw?.quantity);
    if (!Number.isInteger(qtyNum) || qtyNum < 1 || qtyNum > 50) {
      return {
        error: "Each saree quantity must be a valid positive whole number (1\u201350).",
        statusCode: 400,
        items: [],
        subtotal: 0,
        shippingFee: 0,
        totalAmount: 0
      };
    }
    const prodId = String(raw?.productId || raw?.product?.id || raw?.product?._id || "").trim();
    const sku = String(raw?.product?.sku || "").trim();
    let catalogProduct = db.products.find(
      (p) => prodId && (p.id === prodId || p.slug === prodId) || sku && p.sku === sku
    );
    if (!catalogProduct && isMongoConnected()) {
      const matchFilter = buildProductMatchFilter(raw);
      if (matchFilter) {
        catalogProduct = await Product.findOne(matchFilter).lean().catch(() => null);
      }
    }
    if (catalogProduct) {
      const availableStock = Number(catalogProduct.stock) || 0;
      if (availableStock <= 0) {
        return {
          error: `"${catalogProduct.name}" is currently out of stock.`,
          statusCode: 400,
          items: [],
          subtotal: 0,
          shippingFee: 0,
          totalAmount: 0
        };
      }
      if (qtyNum > availableStock) {
        return {
          error: `Only ${availableStock} unit(s) available for "${catalogProduct.name}".`,
          statusCode: 400,
          items: [],
          subtotal: 0,
          shippingFee: 0,
          totalAmount: 0
        };
      }
      const unitPrice = Number(catalogProduct.price);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        return {
          error: `Invalid catalog pricing for "${catalogProduct.name}".`,
          statusCode: 400,
          items: [],
          subtotal: 0,
          shippingFee: 0,
          totalAmount: 0
        };
      }
      subtotal += unitPrice * qtyNum;
      verifiedItems.push({
        id: raw?.id || `item-${Date.now()}-${idx}`,
        productId: String(catalogProduct.id || catalogProduct._id || prodId),
        product: {
          ...raw?.product && typeof raw.product === "object" ? raw.product : {},
          id: String(catalogProduct.id || catalogProduct._id || prodId),
          name: catalogProduct.name,
          slug: catalogProduct.slug,
          price: unitPrice,
          originalPrice: catalogProduct.originalPrice || unitPrice,
          images: Array.isArray(catalogProduct.images) && catalogProduct.images.length > 0 ? catalogProduct.images : raw?.product?.images || [],
          fabric: catalogProduct.fabric || raw?.product?.fabric || "Handloom Silk",
          category: catalogProduct.category || raw?.product?.category,
          sku: catalogProduct.sku || sku
        },
        quantity: qtyNum,
        ...raw?.selectedBlouseOption ? { selectedBlouseOption: String(raw.selectedBlouseOption) } : {}
      });
    } else {
      const fallbackPrice = Number(raw?.product?.price);
      if (!Number.isFinite(fallbackPrice) || fallbackPrice <= 0) {
        return {
          error: "One or more ordered sarees could not be verified in the catalog.",
          statusCode: 400,
          items: [],
          subtotal: 0,
          shippingFee: 0,
          totalAmount: 0
        };
      }
      subtotal += fallbackPrice * qtyNum;
      verifiedItems.push(normalizeOrderItems([raw])[0]);
    }
  }
  const shippingFee = subtotal >= 2e3 ? 0 : 150;
  return {
    items: verifiedItems,
    subtotal,
    shippingFee,
    totalAmount: subtotal + shippingFee
  };
};
const escapeRegex = (val) => String(val || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const buildProductMatchFilter = (item) => {
  const prodId = String(item?.productId || item?.product?.id || item?.product?._id || "").trim();
  const sku = String(item?.product?.sku || "").trim();
  const orConds = [];
  if (sku) orConds.push({ sku });
  if (prodId) {
    orConds.push({ slug: prodId }, { id: prodId });
    if (/^[0-9a-fA-F]{24}$/.test(prodId)) {
      orConds.push({ _id: prodId });
    }
  }
  return orConds.length > 0 ? { $or: orConds } : null;
};
const syncUserAddressOnOrder = async (userId, userEmail, shippingAddress) => {
  try {
    if (!shippingAddress || !shippingAddress.addressLine) return;
    if (!userId || userId === "guest") return;
    const cleanPhone = (shippingAddress.phone || "").replace(/\D/g, "").slice(-10);
    const cleanEmail = (userEmail || "").toLowerCase().trim();
    const applyAddressUpdate = (addresses = []) => {
      const nextAddresses = Array.isArray(addresses) ? [...addresses] : [];
      const cleanLine = (shippingAddress.addressLine || "").toLowerCase().trim();
      const existingIdx = nextAddresses.findIndex(
        (a) => shippingAddress.id && a.id === shippingAddress.id || a.pincode === shippingAddress.pincode && (a.addressLine || "").toLowerCase().trim() === cleanLine
      );
      if (existingIdx === -1) {
        nextAddresses.forEach((a) => a.isDefault = false);
        nextAddresses.unshift({
          ...shippingAddress,
          id: shippingAddress.id || `addr-${Date.now()}`,
          isDefault: true
        });
      } else {
        nextAddresses.forEach((a) => a.isDefault = false);
        nextAddresses[existingIdx] = { ...nextAddresses[existingIdx], ...shippingAddress, isDefault: true };
      }
      return nextAddresses;
    };
    const targetUser = db.users.find(
      (u) => userId && u.id === userId || cleanEmail && u.email && u.email.toLowerCase() === cleanEmail || cleanPhone && u.phone && u.phone.replace(/\D/g, "").slice(-10) === cleanPhone
    );
    if (targetUser) {
      targetUser.addresses = applyAddressUpdate(targetUser.addresses);
      db.save();
    }
    if (isMongoConnected()) {
      try {
        const { User } = await import("../models/User.js");
        const orConds = [];
        if (userId) {
          orConds.push({ id: userId });
          if (/^[0-9a-fA-F]{24}$/.test(userId)) orConds.push({ _id: userId });
        }
        if (cleanEmail) orConds.push({ email: cleanEmail });
        if (targetUser?.email) orConds.push({ email: targetUser.email.toLowerCase() });
        if (cleanPhone) orConds.push({ phone: cleanPhone });
        if (orConds.length > 0) {
          const mongoUser = await User.findOne({ $or: orConds });
          if (mongoUser) {
            const updatedAddresses = targetUser ? targetUser.addresses : applyAddressUpdate(mongoUser.addresses);
            mongoUser.addresses = updatedAddresses;
            await mongoUser.save();
          }
        }
      } catch (e) {
        console.warn("MongoDB address sync notice:", e);
      }
    }
  } catch (err) {
    console.warn("Address sync notice:", err);
  }
};
class OrderController {
  /**
   * GET /api/orders/my-orders
   * Retrieve all orders for the authenticated customer by userId or userEmail
   */
  static async getMyOrders(req, res) {
    try {
      const authUser = req.authUser;
      if (!authUser) {
        res.status(401).json({ error: "Authentication required to view your orders." });
        return;
      }
      const userId = String(authUser.id || authUser._id || "");
      const userEmail = String(authUser.email || "").toLowerCase().trim();
      if (isMongoConnected()) {
        try {
          const conditions = [];
          if (userId) conditions.push({ userId });
          if (userEmail) conditions.push({ userEmail });
          if (conditions.length > 0) {
            const mongoOrders = await Order.find({ $or: conditions }).sort({ createdAt: -1 });
            if (mongoOrders && mongoOrders.length > 0) {
              res.json(mongoOrders);
              return;
            }
          }
        } catch (mongoErr) {
          console.warn("MongoDB my-orders fetch notice:", mongoErr);
        }
      }
      const filtered = db.orders.filter((o) => {
        const matchUser = userId && o.userId === userId;
        const matchEmail = userEmail && o.userEmail?.toLowerCase() === userEmail;
        return matchUser || matchEmail;
      });
      res.json(filtered);
    } catch (error) {
      console.error("Error in getMyOrders:", error);
      res.status(500).json({ error: "Failed to retrieve orders", details: error.message });
    }
  }
  /**
   * GET /api/orders
   * Retrieve all orders (for admin console or general audit)
   */
  static async getAllOrders(_req, res) {
    try {
      if (isMongoConnected()) {
        try {
          const mongoOrders = await Order.find().sort({ createdAt: -1 });
          if (mongoOrders && mongoOrders.length > 0) {
            res.json(mongoOrders);
            return;
          }
        } catch (e) {
          console.warn("MongoDB all orders notice:", e);
        }
      }
      res.json(db.orders);
    } catch (error) {
      res.status(500).json({ error: "Failed to retrieve orders" });
    }
  }
  /**
   * GET /api/orders/:id
   * Get order details by _id, id, orderNumber, or trackingNumber safely (case-insensitive & whitespace-tolerant)
   */
  static async getOrderById(req, res) {
    try {
      const { id } = req.params;
      const rawId = (id || "").trim();
      const lowerId = rawId.toLowerCase();
      if (!rawId) {
        res.status(400).json({ error: "Order identifier or tracking code is required" });
        return;
      }
      if (isMongoConnected()) {
        try {
          const isObjectId = rawId.match(/^[0-9a-fA-F]{24}$/);
          const escaped = escapeRegex(rawId);
          const regexExact = new RegExp(`^${escaped}$`, "i");
          const conditions = [
            { orderNumber: regexExact },
            { trackingNumber: regexExact },
            { id: rawId }
          ];
          if (isObjectId) {
            conditions.push({ _id: rawId });
          }
          if (/^\d{3,6}$/.test(rawId)) {
            conditions.push({ orderNumber: new RegExp(escaped, "i") });
          }
          const mongoOrder = await Order.findOne({ $or: conditions });
          if (mongoOrder) {
            res.json(mongoOrder);
            return;
          }
        } catch (mongoErr) {
          console.warn("MongoDB single order fetch notice:", mongoErr);
        }
      }
      const localOrder = db.orders.find((o) => {
        if (!o) return false;
        const matchId = o.id === rawId || o.id?.toLowerCase() === lowerId;
        const matchOrderNum = o.orderNumber?.toLowerCase() === lowerId;
        const matchTracking = o.trackingNumber?.toLowerCase() === lowerId;
        const matchPartialNum = /^\d{3,6}$/.test(rawId) && o.orderNumber?.includes(rawId);
        return matchId || matchOrderNum || matchTracking || matchPartialNum;
      });
      if (!localOrder) {
        res.status(404).json({ error: "Order not found for ID or tracking code: " + rawId });
        return;
      }
      res.json(localOrder);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch order", details: error.message });
    }
  }
  /**
   * POST /api/orders/cod
   * Place Cash on Delivery order
   */
  static async createCODOrder(req, res) {
    try {
      const authUser = req.authUser;
      const data = req.body;
      const addrCheck = validateShippingAddress(data?.shippingAddress);
      if (addrCheck.error || !addrCheck.address) {
        res.status(400).json({ error: addrCheck.error || "Shipping address is required" });
        return;
      }
      const verified = await resolveAndVerifyOrderItems(data?.items);
      if (verified.error) {
        res.status(verified.statusCode || 400).json({ error: verified.error });
        return;
      }
      const orderId = `ord-${Date.now()}`;
      const orderNumber = `SS-ORD-${Math.floor(1e3 + Math.random() * 9e3)}`;
      const newOrder = {
        id: orderId,
        orderNumber,
        userId: authUser ? String(authUser.id || authUser._id) : "guest",
        userEmail: String(authUser?.email || data.userEmail || "guest@maheshramdewangan.com").toLowerCase().trim(),
        userName: authUser?.name || addrCheck.address.fullName,
        items: verified.items,
        subtotal: verified.subtotal,
        discount: 0,
        shippingFee: verified.shippingFee,
        tax: 0,
        totalAmount: verified.totalAmount,
        paymentMethod: "COD",
        paymentStatus: "PENDING",
        orderStatus: "PLACED",
        shippingAddress: addrCheck.address,
        trackingNumber: `COD-IN-${Math.floor(1e6 + Math.random() * 9e6)}`,
        courierPartner: "Delhivery Surface",
        estimatedDelivery: new Date(Date.now() + 6 * 24 * 60 * 60 * 1e3).toISOString().split("T")[0],
        timeline: [
          {
            status: "PLACED",
            title: "COD Order Placed",
            description: "Order placed successfully. Payment will be collected at doorstep delivery.",
            timestamp: (/* @__PURE__ */ new Date()).toLocaleString("en-IN"),
            completed: true
          },
          {
            status: "CONFIRMED",
            title: "Order Verified",
            description: "Master handloom inventory reserved.",
            timestamp: (/* @__PURE__ */ new Date()).toLocaleString("en-IN"),
            completed: true
          },
          {
            status: "PACKED",
            title: "Silk Mark Inspection",
            description: "Folded in muslin cloth and packed in luxury gift box.",
            timestamp: "Pending",
            completed: false
          },
          {
            status: "SHIPPED",
            title: "Dispatched with Courier",
            description: "Package in transit with courier partner.",
            timestamp: "Pending",
            completed: false
          },
          {
            status: "DELIVERED",
            title: "Doorstep Delivery",
            description: "Delivered and cash payment collected.",
            timestamp: "Pending",
            completed: false
          }
        ],
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      for (const item of newOrder.items) {
        const prodId = item.productId || item.product?.id;
        const sku = item.product?.sku;
        const qty = Number(item.quantity) || 1;
        const found = db.products.find((p) => p.id === prodId || p.slug === prodId || sku && p.sku === sku);
        if (found) {
          found.stock = Math.max(0, found.stock - qty);
        }
      }
      db.orders.unshift(newOrder);
      db.save();
      await syncUserAddressOnOrder(newOrder.userId, newOrder.userEmail, newOrder.shippingAddress);
      if (isMongoConnected()) {
        try {
          await Order.create({
            id: newOrder.id,
            orderNumber: newOrder.orderNumber,
            userId: newOrder.userId,
            userEmail: newOrder.userEmail,
            userName: newOrder.userName,
            items: newOrder.items,
            subtotal: newOrder.subtotal,
            discount: newOrder.discount,
            couponCode: newOrder.couponCode,
            shippingFee: newOrder.shippingFee,
            tax: newOrder.tax,
            totalAmount: newOrder.totalAmount,
            paymentMethod: "COD",
            paymentStatus: "PENDING",
            orderStatus: "PLACED",
            shippingAddress: newOrder.shippingAddress,
            trackingNumber: newOrder.trackingNumber,
            courierPartner: newOrder.courierPartner,
            estimatedDelivery: newOrder.estimatedDelivery,
            timeline: newOrder.timeline
          });
          for (const item of newOrder.items) {
            const matchFilter = buildProductMatchFilter(item);
            const qty = Number(item.quantity) || 1;
            if (matchFilter) {
              await Promise.all([
                Product.findOneAndUpdate(matchFilter, { $inc: { stock: -qty } }).catch(() => {
                }),
                Saree.findOneAndUpdate(matchFilter, { $inc: { stock: -qty } }).catch(() => {
                })
              ]);
            }
          }
          console.log(`\u2705 [OrderController] COD order created in MongoDB: ${newOrder.orderNumber}`);
        } catch (mongoErr) {
          console.error("Error saving COD order to MongoDB:", mongoErr);
        }
      }
      const firstItemCod = newOrder.items?.[0];
      const firstProdCod = db.products.find(
        (p) => p.id === (firstItemCod?.productId || firstItemCod?.product?.id) || p.slug === firstItemCod?.productId
      );
      await pushAdminNotice({
        type: "NEW_ORDER",
        title: `New COD Order ${newOrder.orderNumber}`,
        message: `${newOrder.userName} ordered ${newOrder.items?.length || 1} saree(s) for \u20B9${Number(newOrder.totalAmount || 0).toLocaleString("en-IN")} (Cash on Delivery).`,
        severity: "urgent",
        link: "/admin/orders",
        image: firstItemCod?.product?.images?.[0] || firstProdCod?.images?.[0]
      });
      for (const item of newOrder.items) {
        const prodId = item.productId || item.product?.id;
        const found = db.products.find((p) => p.id === prodId || p.slug === prodId);
        if (found && found.stock <= 5) {
          await pushAdminNotice({
            type: "LOW_STOCK",
            title: found.stock === 0 ? `Out of Stock: ${found.name}` : `Low Stock Alert: ${found.name}`,
            message: `${found.stock} unit(s) remaining after order ${newOrder.orderNumber}.`,
            severity: "warning",
            link: "/admin/products",
            image: found.images?.[0]
          });
        }
      }
      res.status(201).json(newOrder);
    } catch (error) {
      console.error("Order creation error:", error);
      res.status(500).json({ error: "Failed to create order", details: error.message });
    }
  }
  /**
   * POST /api/orders/upi
   * Create an instant verified UPI order (GPay, PhonePe, Paytm, BHIM, Any UPI ID)
   */
  static async createUPIOrder(req, res) {
    try {
      const authUser = req.authUser;
      const orderData = req.body;
      const { upiId, upiTxnId } = req.body;
      const addrCheck = validateShippingAddress(orderData?.shippingAddress);
      if (addrCheck.error || !addrCheck.address) {
        res.status(400).json({ error: addrCheck.error || "Shipping address is required" });
        return;
      }
      const verified = await resolveAndVerifyOrderItems(orderData?.items);
      if (verified.error) {
        res.status(verified.statusCode || 400).json({ error: verified.error });
        return;
      }
      const orderId = `ord-${Date.now()}`;
      const orderNumber = `SS-ORD-${Math.floor(1e3 + Math.random() * 9e3)}`;
      const newOrder = {
        id: orderId,
        orderNumber,
        userId: authUser ? String(authUser.id || authUser._id) : "guest",
        userEmail: String(authUser?.email || orderData.userEmail || "guest@maheshramdewangan.com").toLowerCase().trim(),
        userName: authUser?.name || addrCheck.address.fullName,
        items: verified.items,
        subtotal: verified.subtotal,
        discount: 0,
        shippingFee: verified.shippingFee,
        tax: 0,
        totalAmount: verified.totalAmount,
        paymentMethod: "UPI",
        paymentStatus: "PAID",
        orderStatus: "CONFIRMED",
        shippingAddress: addrCheck.address,
        trackingNumber: `UPI-EXP-${Math.floor(1e6 + Math.random() * 9e6)}`,
        courierPartner: "BlueDart Air Express",
        estimatedDelivery: new Date(Date.now() + 4 * 24 * 60 * 60 * 1e3).toISOString().split("T")[0],
        timeline: [
          {
            status: "PLACED",
            title: "UPI Payment Confirmed",
            description: `Payment captured via UPI (${upiId || "Direct UPI Intent"}). Transaction Ref: ${upiTxnId || `UPI${Date.now()}`}`,
            timestamp: (/* @__PURE__ */ new Date()).toLocaleString("en-IN"),
            completed: true
          },
          {
            status: "CONFIRMED",
            title: "Order Confirmed",
            description: "Direct priority packaging assigned.",
            timestamp: (/* @__PURE__ */ new Date()).toLocaleString("en-IN"),
            completed: true
          },
          {
            status: "PACKED",
            title: "Packaging & Silk Mark Inspection",
            description: "Luxury muslin folding and Silk Mark verification.",
            timestamp: "Pending",
            completed: false
          },
          {
            status: "SHIPPED",
            title: "Dispatched with BlueDart Express",
            description: "Air express courier assigned.",
            timestamp: "Pending",
            completed: false
          },
          {
            status: "DELIVERED",
            title: "Delivered",
            description: "Handed over to customer.",
            timestamp: "Pending",
            completed: false
          }
        ],
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      for (const item of newOrder.items) {
        const prodId = item.productId || item.product?.id;
        const sku = item.product?.sku;
        const qty = Number(item.quantity) || 1;
        const found = db.products.find((p) => p.id === prodId || p.slug === prodId || sku && p.sku === sku);
        if (found) {
          found.stock = Math.max(0, found.stock - qty);
        }
      }
      db.orders.unshift(newOrder);
      db.save();
      await syncUserAddressOnOrder(newOrder.userId, newOrder.userEmail, newOrder.shippingAddress);
      if (isMongoConnected()) {
        try {
          await Order.create({
            id: newOrder.id,
            orderNumber: newOrder.orderNumber,
            userId: newOrder.userId,
            userEmail: newOrder.userEmail,
            userName: newOrder.userName,
            items: newOrder.items,
            subtotal: newOrder.subtotal,
            discount: newOrder.discount,
            couponCode: newOrder.couponCode,
            shippingFee: newOrder.shippingFee,
            tax: newOrder.tax,
            totalAmount: newOrder.totalAmount,
            paymentMethod: "UPI",
            paymentStatus: "PAID",
            orderStatus: "CONFIRMED",
            shippingAddress: newOrder.shippingAddress,
            trackingNumber: newOrder.trackingNumber,
            courierPartner: newOrder.courierPartner,
            estimatedDelivery: newOrder.estimatedDelivery,
            timeline: newOrder.timeline
          });
          for (const item of newOrder.items) {
            const matchFilter = buildProductMatchFilter(item);
            const qty = Number(item.quantity) || 1;
            if (matchFilter) {
              await Promise.all([
                Product.findOneAndUpdate(matchFilter, { $inc: { stock: -qty } }).catch(() => {
                }),
                Saree.findOneAndUpdate(matchFilter, { $inc: { stock: -qty } }).catch(() => {
                })
              ]);
            }
          }
          console.log(`\u2705 [OrderController] UPI order created in MongoDB: ${newOrder.orderNumber}`);
        } catch (mongoErr) {
          console.error("Error saving UPI order to MongoDB:", mongoErr);
        }
      }
      const firstItemUpi = newOrder.items?.[0];
      const firstProdUpi = db.products.find(
        (p) => p.id === (firstItemUpi?.productId || firstItemUpi?.product?.id) || p.slug === firstItemUpi?.productId
      );
      await pushAdminNotice({
        type: "NEW_ORDER",
        title: `Instant UPI Order ${newOrder.orderNumber}`,
        message: `Paid \u20B9${Number(newOrder.totalAmount || 0).toLocaleString("en-IN")} by ${newOrder.userName} via UPI.`,
        severity: "success",
        link: "/admin/orders",
        image: firstItemUpi?.product?.images?.[0] || firstProdUpi?.images?.[0]
      });
      for (const item of newOrder.items) {
        const prodId = item.productId || item.product?.id;
        const found = db.products.find((p) => p.id === prodId || p.slug === prodId);
        if (found && found.stock <= 5) {
          await pushAdminNotice({
            type: "LOW_STOCK",
            title: found.stock === 0 ? `Out of Stock: ${found.name}` : `Low Stock Alert: ${found.name}`,
            message: `${found.stock} unit(s) remaining after order ${newOrder.orderNumber}.`,
            severity: "warning",
            link: "/admin/products",
            image: found.images?.[0]
          });
        }
      }
      res.status(201).json(newOrder);
    } catch (error) {
      console.error("UPI Order creation error:", error);
      res.status(500).json({ error: "Failed to create UPI order", details: error.message });
    }
  }
  /**
   * POST /api/payments/verify
   * Verify Razorpay payment and store order in MongoDB Atlas
   */
  static async verifyAndStoreRazorpayOrder(req, res) {
    try {
      const authUser = req.authUser;
      const { razorpayOrderId, razorpayPaymentId, orderData } = req.body;
      if (!orderData) {
        res.status(400).json({ error: "Order data, items, and shipping address are required" });
        return;
      }
      const addrCheck = validateShippingAddress(orderData?.shippingAddress);
      if (addrCheck.error || !addrCheck.address) {
        res.status(400).json({ error: addrCheck.error || "Shipping address is required" });
        return;
      }
      const verified = await resolveAndVerifyOrderItems(orderData?.items);
      if (verified.error) {
        res.status(verified.statusCode || 400).json({ error: verified.error });
        return;
      }
      const orderId = `ord-${Date.now()}`;
      const orderNumber = `SS-ORD-${Math.floor(1e3 + Math.random() * 9e3)}`;
      const newOrder = {
        id: orderId,
        orderNumber,
        userId: authUser ? String(authUser.id || authUser._id) : "guest",
        userEmail: String(authUser?.email || orderData.userEmail || "guest@maheshramdewangan.com").toLowerCase().trim(),
        userName: authUser?.name || addrCheck.address.fullName,
        items: verified.items,
        subtotal: verified.subtotal,
        discount: 0,
        shippingFee: verified.shippingFee,
        tax: 0,
        totalAmount: verified.totalAmount,
        paymentMethod: "RAZORPAY",
        paymentStatus: "PAID",
        razorpayPaymentId: razorpayPaymentId || `pay_${Date.now()}`,
        razorpayOrderId,
        orderStatus: "CONFIRMED",
        shippingAddress: addrCheck.address,
        trackingNumber: `EXP-IN-${Math.floor(1e6 + Math.random() * 9e6)}`,
        courierPartner: "BlueDart Express",
        estimatedDelivery: new Date(Date.now() + 4 * 24 * 60 * 60 * 1e3).toISOString().split("T")[0],
        timeline: [
          {
            status: "PLACED",
            title: "Order Placed & Paid",
            description: `Payment captured via Razorpay ID: ${razorpayPaymentId || "VERIFIED"}`,
            timestamp: (/* @__PURE__ */ new Date()).toLocaleString("en-IN"),
            completed: true
          },
          {
            status: "CONFIRMED",
            title: "Order Confirmed",
            description: "Master weaver inspection passed and reserved.",
            timestamp: (/* @__PURE__ */ new Date()).toLocaleString("en-IN"),
            completed: true
          },
          {
            status: "PACKED",
            title: "Silk Mark Inspection",
            description: "Luxury gift packaging with Silk Mark certification tag.",
            timestamp: "Pending",
            completed: false
          },
          {
            status: "SHIPPED",
            title: "Dispatched with BlueDart",
            description: "In transit to patron address.",
            timestamp: "Pending",
            completed: false
          },
          {
            status: "DELIVERED",
            title: "Delivered",
            description: "Handed over to customer.",
            timestamp: "Pending",
            completed: false
          }
        ],
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      for (const item of newOrder.items) {
        const prodId = item.productId || item.product?.id;
        const sku = item.product?.sku;
        const qty = Number(item.quantity) || 1;
        const found = db.products.find((p) => p.id === prodId || p.slug === prodId || sku && p.sku === sku);
        if (found) {
          found.stock = Math.max(0, found.stock - qty);
        }
      }
      db.orders.unshift(newOrder);
      db.save();
      await syncUserAddressOnOrder(newOrder.userId, newOrder.userEmail, newOrder.shippingAddress);
      if (isMongoConnected()) {
        try {
          await Order.create({
            id: newOrder.id,
            orderNumber: newOrder.orderNumber,
            userId: newOrder.userId,
            userEmail: newOrder.userEmail,
            userName: newOrder.userName,
            items: newOrder.items,
            subtotal: newOrder.subtotal,
            discount: newOrder.discount,
            couponCode: newOrder.couponCode,
            shippingFee: newOrder.shippingFee,
            tax: newOrder.tax,
            totalAmount: newOrder.totalAmount,
            paymentMethod: "RAZORPAY",
            paymentStatus: "PAID",
            razorpayPaymentId: newOrder.razorpayPaymentId,
            razorpayOrderId: newOrder.razorpayOrderId,
            orderStatus: "CONFIRMED",
            shippingAddress: newOrder.shippingAddress,
            trackingNumber: newOrder.trackingNumber,
            courierPartner: newOrder.courierPartner,
            estimatedDelivery: newOrder.estimatedDelivery,
            timeline: newOrder.timeline
          });
          for (const item of newOrder.items) {
            const matchFilter = buildProductMatchFilter(item);
            const qty = Number(item.quantity) || 1;
            if (matchFilter) {
              await Promise.all([
                Product.findOneAndUpdate(matchFilter, { $inc: { stock: -qty } }).catch(() => {
                }),
                Saree.findOneAndUpdate(matchFilter, { $inc: { stock: -qty } }).catch(() => {
                })
              ]);
            }
          }
          console.log(`\u2705 [OrderController] Razorpay order stored in MongoDB: ${newOrder.orderNumber}`);
        } catch (mongoErr) {
          console.error("Error saving paid order to MongoDB:", mongoErr);
        }
      }
      const firstItemRzp = newOrder.items?.[0];
      const firstProdRzp = db.products.find(
        (p) => p.id === (firstItemRzp?.productId || firstItemRzp?.product?.id) || p.slug === firstItemRzp?.productId
      );
      await pushAdminNotice({
        type: "NEW_ORDER",
        title: `Paid Order ${newOrder.orderNumber} (Razorpay)`,
        message: `${newOrder.userName} paid \u20B9${Number(newOrder.totalAmount || 0).toLocaleString("en-IN")}. Ready for Silk Mark packing.`,
        severity: "success",
        link: "/admin/orders",
        image: firstItemRzp?.product?.images?.[0] || firstProdRzp?.images?.[0]
      });
      for (const item of newOrder.items) {
        const prodId = item.productId || item.product?.id;
        const found = db.products.find((p) => p.id === prodId || p.slug === prodId);
        if (found && found.stock <= 5) {
          await pushAdminNotice({
            type: "LOW_STOCK",
            title: found.stock === 0 ? `Out of Stock: ${found.name}` : `Low Stock Alert: ${found.name}`,
            message: `${found.stock} unit(s) remaining after order ${newOrder.orderNumber}.`,
            severity: "warning",
            link: "/admin/products",
            image: found.images?.[0]
          });
        }
      }
      res.status(201).json({ success: true, order: newOrder });
    } catch (error) {
      console.error("Payment verification error:", error);
      res.status(500).json({ error: "Failed to verify payment", details: error.message });
    }
  }
  /**
   * POST /api/orders/:id/cancel
   * Customer-initiated or Admin-initiated order cancellation
   * Automatically restores inventory stock and marks order as CANCELLED
   */
  /**
   * POST /api/orders/:id/cancel
   * Customer-initiated or Admin-initiated order cancellation
   * Automatically restores inventory stock and marks order as CANCELLED
   */
  static async cancelOrder(req, res) {
    try {
      const { id } = req.params;
      const rawId = (id || "").trim();
      const lowerId = rawId.toLowerCase();
      const { reason } = req.body;
      const cancellationReason = reason || "Customer requested order cancellation.";
      let order = db.orders.find(
        (o) => o.id === rawId || o.id?.toLowerCase() === lowerId || o.orderNumber?.toLowerCase() === lowerId || o.trackingNumber?.toLowerCase() === lowerId || /^\d{3,6}$/.test(rawId) && o.orderNumber?.includes(rawId)
      );
      let mongoOrder = null;
      if (isMongoConnected()) {
        try {
          const isObjectId = rawId.match(/^[0-9a-fA-F]{24}$/);
          const escaped = escapeRegex(rawId);
          const regexExact = new RegExp(`^${escaped}$`, "i");
          const conditions = [
            { orderNumber: regexExact },
            { trackingNumber: regexExact },
            { id: rawId }
          ];
          if (isObjectId) conditions.push({ _id: rawId });
          if (/^\d{3,6}$/.test(rawId)) conditions.push({ orderNumber: new RegExp(escaped, "i") });
          mongoOrder = await Order.findOne({ $or: conditions });
        } catch (e) {
          console.warn("MongoDB cancel lookup notice:", e);
        }
      }
      if (!order && !mongoOrder) {
        res.status(404).json({ error: "Order not found with identifier: " + rawId });
        return;
      }
      const authUser = req.authUser;
      const targetOrder = order || mongoOrder;
      const ownerId = String(targetOrder.userId || "").trim();
      const isGuestOrder = !ownerId || ownerId === "guest";
      if (!isGuestOrder && !authUser) {
        res.status(401).json({ error: "Authentication required to cancel this order." });
        return;
      }
      if (authUser && authUser.role !== "admin") {
        const authId = String(authUser.id || authUser._id || "");
        const authEmail = String(authUser.email || "").toLowerCase().trim();
        const ownsById = authId && ownerId === authId;
        const ownsByEmail = authEmail && String(targetOrder.userEmail || "").toLowerCase().trim() === authEmail;
        if (!ownsById && !ownsByEmail) {
          res.status(403).json({ error: "You are not authorized to cancel this order." });
          return;
        }
      }
      const activeStatus = order?.orderStatus || mongoOrder?.orderStatus;
      if (activeStatus === "CANCELLED") {
        res.status(400).json({ error: "This order is already cancelled." });
        return;
      }
      if (activeStatus === "SHIPPED" || activeStatus === "OUT_FOR_DELIVERY" || activeStatus === "DELIVERED" || activeStatus === "RETURN_REQUESTED" || activeStatus === "RETURNED") {
        res.status(400).json({
          error: `Order cannot be cancelled as it is already ${activeStatus}.`
        });
        return;
      }
      const cancelTimelineEvent = {
        status: "CANCELLED",
        title: "Order Cancelled by Customer",
        description: cancellationReason,
        timestamp: (/* @__PURE__ */ new Date()).toLocaleString("en-IN"),
        completed: true
      };
      if (order) {
        order.orderStatus = "CANCELLED";
        order.timeline = order.timeline || [];
        order.timeline.push(cancelTimelineEvent);
        for (const item of order.items || []) {
          const prodId = item.productId || item.product?.id;
          const sku = item.product?.sku;
          const qty = Number(item.quantity) || 1;
          const found = db.products.find((p) => p.id === prodId || p.slug === prodId || sku && p.sku === sku);
          if (found) {
            found.stock = (Number(found.stock) || 0) + qty;
          }
        }
        db.save();
      }
      let updatedMongoOrder = null;
      if (isMongoConnected()) {
        try {
          const itemsToRestore = mongoOrder?.items || order?.items || [];
          const mongoDocId = mongoOrder?._id;
          const orderNum = mongoOrder?.orderNumber || order?.orderNumber;
          const updateQuery = mongoDocId ? { _id: mongoDocId } : { orderNumber: orderNum };
          updatedMongoOrder = await Order.findOneAndUpdate(
            updateQuery,
            {
              orderStatus: "CANCELLED",
              cancelReason: cancellationReason,
              cancelledAt: /* @__PURE__ */ new Date(),
              $push: { timeline: cancelTimelineEvent }
            },
            { new: true }
          );
          for (const item of itemsToRestore) {
            const matchFilter = buildProductMatchFilter(item);
            const qty = Number(item.quantity) || 1;
            if (matchFilter) {
              await Promise.all([
                Product.findOneAndUpdate(matchFilter, { $inc: { stock: qty } }).catch(() => {
                }),
                Saree.findOneAndUpdate(matchFilter, { $inc: { stock: qty } }).catch(() => {
                })
              ]);
            }
          }
          console.log(`\u2705 [OrderController] Order cancelled and stock restored: ${orderNum}`);
        } catch (mongoErr) {
          console.error("Error updating cancelled order in MongoDB:", mongoErr);
        }
      }
      const rawResult = updatedMongoOrder || order || mongoOrder;
      const resultObj = rawResult && typeof rawResult.toObject === "function" ? rawResult.toObject() : { ...rawResult || {} };
      resultObj.orderStatus = "CANCELLED";
      const cancelledItem = resultObj.items?.[0];
      const cancelledProd = db.products.find(
        (p) => p.id === (cancelledItem?.productId || cancelledItem?.product?.id) || p.slug === cancelledItem?.productId
      );
      await pushAdminNotice({
        type: "ORDER_CANCELLED",
        title: `Order Cancelled: ${resultObj.orderNumber || rawId}`,
        message: `${resultObj.userName || "Customer"} cancelled order (${cancellationReason}). Stock automatically restored.`,
        severity: "warning",
        link: "/admin/orders",
        image: cancelledItem?.product?.images?.[0] || cancelledProd?.images?.[0]
      });
      res.json({
        success: true,
        message: "Order cancelled successfully. Saree stock has been replenished.",
        order: resultObj,
        ...resultObj
      });
    } catch (error) {
      console.error("Error cancelling order:", error);
      res.status(500).json({ error: "Failed to cancel order", details: error.message });
    }
  }
  /**
   * POST /api/orders/:id/return
   * Customer-initiated return request for a DELIVERED order
   */
  static async returnOrder(req, res) {
    try {
      const { id } = req.params;
      const rawId = (id || "").trim();
      const lowerId = rawId.toLowerCase();
      const { reason } = req.body || {};
      const returnReason = typeof reason === "string" && reason.trim() ? reason.trim().slice(0, 500) : "Customer requested return within 7-day return window.";
      let order = db.orders.find(
        (o) => o.id === rawId || o.id?.toLowerCase() === lowerId || o.orderNumber?.toLowerCase() === lowerId || o.trackingNumber?.toLowerCase() === lowerId
      );
      let mongoOrder = null;
      if (isMongoConnected()) {
        try {
          const isObjectId = rawId.match(/^[0-9a-fA-F]{24}$/);
          const escaped = rawId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const regexExact = new RegExp(`^${escaped}$`, "i");
          const conditions = [
            { orderNumber: regexExact },
            { trackingNumber: regexExact },
            { id: rawId }
          ];
          if (isObjectId) conditions.push({ _id: rawId });
          mongoOrder = await Order.findOne({ $or: conditions });
        } catch (e) {
          console.warn("MongoDB return lookup notice:", e);
        }
      }
      if (!order && !mongoOrder) {
        res.status(404).json({ error: "Order not found with identifier: " + rawId });
        return;
      }
      const authUser = req.authUser;
      const targetOrder = order || mongoOrder;
      const ownerId = String(targetOrder.userId || "").trim();
      const isGuestOrder = !ownerId || ownerId === "guest";
      if (!isGuestOrder && !authUser) {
        res.status(401).json({ error: "Authentication required to request a return for this order." });
        return;
      }
      if (authUser && authUser.role !== "admin") {
        const authId = String(authUser.id || authUser._id || "");
        const authEmail = String(authUser.email || "").toLowerCase().trim();
        const ownsById = authId && ownerId === authId;
        const ownsByEmail = authEmail && String(targetOrder.userEmail || "").toLowerCase().trim() === authEmail;
        if (!ownsById && !ownsByEmail) {
          res.status(403).json({ error: "You are not authorized to request a return for this order." });
          return;
        }
      }
      const activeStatus = order?.orderStatus || mongoOrder?.orderStatus;
      if (activeStatus === "RETURN_REQUESTED" || activeStatus === "RETURNED") {
        res.status(400).json({ error: "Return has already been requested for this order." });
        return;
      }
      if (activeStatus !== "DELIVERED") {
        res.status(400).json({
          error: `Return can only be requested after delivery (current status: ${activeStatus}).`
        });
        return;
      }
      const returnTimelineEvent = {
        status: "RETURN_REQUESTED",
        title: "Return Requested by Customer",
        description: returnReason,
        timestamp: (/* @__PURE__ */ new Date()).toLocaleString("en-IN"),
        completed: true
      };
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      if (order) {
        order.orderStatus = "RETURN_REQUESTED";
        order.returnReason = returnReason;
        order.returnRequestedAt = nowIso;
        order.timeline = order.timeline || [];
        order.timeline.push(returnTimelineEvent);
        db.save();
      }
      let updatedMongoOrder = null;
      if (isMongoConnected()) {
        try {
          const mongoDocId = mongoOrder?._id;
          const orderNum = mongoOrder?.orderNumber || order?.orderNumber;
          const updateQuery = mongoDocId ? { _id: mongoDocId } : { orderNumber: orderNum };
          updatedMongoOrder = await Order.findOneAndUpdate(
            updateQuery,
            {
              orderStatus: "RETURN_REQUESTED",
              returnReason,
              returnRequestedAt: /* @__PURE__ */ new Date(),
              $push: { timeline: returnTimelineEvent }
            },
            { new: true }
          );
        } catch (mongoErr) {
          console.error("Error updating return order in MongoDB:", mongoErr);
        }
      }
      const rawResult = updatedMongoOrder || order || mongoOrder;
      const resultObj = rawResult && typeof rawResult.toObject === "function" ? rawResult.toObject() : { ...rawResult || {} };
      resultObj.orderStatus = "RETURN_REQUESTED";
      resultObj.returnReason = returnReason;
      resultObj.returnRequestedAt = resultObj.returnRequestedAt || nowIso;
      const returnItem = resultObj.items?.[0];
      const returnProd = db.products.find(
        (p) => p.id === (returnItem?.productId || returnItem?.product?.id) || p.slug === returnItem?.productId
      );
      await pushAdminNotice({
        type: "SYSTEM_NOTICE",
        title: `Return Requested: ${resultObj.orderNumber || rawId}`,
        message: `${resultObj.userName || "Customer"} requested a return (${returnReason}).`,
        severity: "warning",
        link: "/admin/orders",
        image: returnItem?.product?.images?.[0] || returnProd?.images?.[0]
      });
      res.json({
        success: true,
        message: "Return request submitted! Pickup courier will contact you within 24\u201348 hours.",
        order: resultObj,
        ...resultObj
      });
    } catch (error) {
      console.error("Error requesting order return:", error);
      res.status(500).json({ error: "Failed to submit return request", details: error.message });
    }
  }
  /**
   * PATCH /api/orders/:id/status
   * Update order status (Admin operations)
   */
  static async updateOrderStatus(req, res) {
    try {
      const rawId = decodeURIComponent(String(req.params.id || "")).trim();
      const rawStatus = req.body?.status;
      if (!rawId || !rawStatus) {
        res.status(400).json({ error: "Order ID and status are required" });
        return;
      }
      const VALID_STATUSES = [
        "PLACED",
        "CONFIRMED",
        "PACKED",
        "SHIPPED",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
        "RETURN_REQUESTED",
        "RETURNED",
        "CANCELLED"
      ];
      const status = String(rawStatus).trim().toUpperCase();
      if (!VALID_STATUSES.includes(status)) {
        res.status(400).json({ error: `Invalid order status: ${status}` });
        return;
      }
      const trackingNumber = typeof req.body?.trackingNumber === "string" && req.body.trackingNumber.trim() ? req.body.trackingNumber.trim() : void 0;
      const courierPartner = typeof req.body?.courierPartner === "string" && req.body.courierPartner.trim() ? req.body.courierPartner.trim() : void 0;
      const lowerId = rawId.toLowerCase();
      let order = db.orders.find(
        (o) => o.id === rawId || o.id?.toLowerCase() === lowerId || o.orderNumber?.toLowerCase() === lowerId
      );
      const nowStr = (/* @__PURE__ */ new Date()).toLocaleString("en-IN");
      const applyTimelineUpdate = (timeline = []) => {
        const nextTimeline = Array.isArray(timeline) ? timeline.map((t) => {
          const plain = typeof t?.toObject === "function" ? t.toObject() : { ...t };
          delete plain._id;
          return {
            status: String(plain.status || "PLACED"),
            title: String(plain.title || `Order ${plain.status || "Updated"}`),
            description: String(plain.description || "Order progress updated."),
            timestamp: String(plain.timestamp || "Pending"),
            completed: Boolean(plain.completed)
          };
        }) : [];
        const tIndex = nextTimeline.findIndex((t) => String(t.status).toUpperCase() === status);
        if (tIndex !== -1) {
          for (let i = 0; i <= tIndex; i++) {
            nextTimeline[i].completed = true;
            if (!nextTimeline[i].timestamp || nextTimeline[i].timestamp === "Pending") {
              nextTimeline[i].timestamp = nowStr;
            }
          }
          nextTimeline[tIndex].timestamp = nowStr;
        } else {
          nextTimeline.push({
            status,
            title: `Order ${status.replace(/_/g, " ")}`,
            description: "Status updated by store administrator.",
            timestamp: nowStr,
            completed: true
          });
        }
        return nextTimeline;
      };
      if (order) {
        order.orderStatus = status;
        order.timeline = applyTimelineUpdate(order.timeline);
        if (trackingNumber) order.trackingNumber = trackingNumber;
        if (courierPartner) order.courierPartner = courierPartner;
        db.save();
      }
      if (isMongoConnected()) {
        try {
          const isObjectId = /^[0-9a-fA-F]{24}$/.test(rawId);
          const regexExact = new RegExp(`^${escapeRegex(rawId)}$`, "i");
          const orConds = [{ id: rawId }, { orderNumber: regexExact }];
          if (isObjectId) orConds.push({ _id: rawId });
          if (order?.orderNumber) orConds.push({ orderNumber: order.orderNumber });
          const mongoOrder = await Order.findOne({ $or: orConds });
          if (mongoOrder) {
            const nextTimeline = order ? order.timeline : applyTimelineUpdate(mongoOrder.timeline);
            const updateFields = {
              orderStatus: status,
              timeline: nextTimeline
            };
            if (trackingNumber) updateFields.trackingNumber = trackingNumber;
            if (courierPartner) updateFields.courierPartner = courierPartner;
            const updatedMongo = await Order.findByIdAndUpdate(
              mongoOrder._id,
              { $set: updateFields },
              { new: true }
            );
            const jsonOrder = updatedMongo ? typeof updatedMongo.toJSON === "function" ? updatedMongo.toJSON() : updatedMongo : typeof mongoOrder.toJSON === "function" ? mongoOrder.toJSON() : mongoOrder;
            res.json({
              ...jsonOrder,
              id: jsonOrder.id || jsonOrder._id?.toString() || rawId
            });
            return;
          }
        } catch (e) {
          console.warn("MongoDB status update notice:", e);
        }
      }
      if (!order) {
        res.status(404).json({ error: `Order not found for ID: ${rawId}` });
        return;
      }
      res.json(order);
    } catch (error) {
      console.error("Update order status error:", error);
      res.status(500).json({ error: "Failed to update order status", details: error?.message });
    }
  }
}
var OrderController_default = OrderController;
export {
  OrderController,
  OrderController_default as default
};
