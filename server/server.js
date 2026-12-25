import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import authRoutes from "./server/routes/auth.js";
import productRoutes from "./server/routes/products.js";
import categoryRoutes from "./server/routes/categories.js";
import couponRoutes from "./server/routes/coupons.js";
import orderRoutes from "./server/routes/orders.js";
import paymentRoutes from "./server/routes/payments.js";
import adminRoutes from "./server/routes/admin.js";
import sareeRoutes from "./server/routes/sarees.js";
import reviewRoutes from "./server/routes/reviews.js";
import heroSlidesRoutes from "./server/routes/heroSlides.js";
import uploadsRoutes from "./server/routes/uploads.js";
import { connectMongoDB } from "./server/config/db.js";
import { pushAdminNotice } from "./server/utils/notices.js";
import { apiRateLimiter } from "./server/middleware/rateLimiters.js";
dotenv.config();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
async function createServer() {
  const app = express();
  const portArgIdx = process.argv.indexOf("--port");
  const cliPort = portArgIdx !== -1 ? Number(process.argv[portArgIdx + 1]) : NaN;
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  const PORT = (!Number.isNaN(cliPort) && cliPort > 0 ? cliPort : void 0) || (envPort && envPort !== nginxPort ? envPort : void 0) || Number(process.env.DEFAULT_APP_PORT) || 5e3;
  app.set("trust proxy", 1);
  const jsonParser = express.json({ limit: "10mb" });
  const urlencodedParser = express.urlencoded({ extended: true, limit: "10mb" });
  const fallbackUtf8BodyParser = (req, res, next) => {
    if (req.body !== undefined || req.readableEnded) return next();
    const ct = String(req.headers["content-type"] || "").toLowerCase();
    if (!ct.includes("application/json") && !ct.includes("application/x-www-form-urlencoded")) {
      return next();
    }
    const chunks = [];
    let totalBytes = 0;
    const maxBytes = 10 * 1024 * 1024;
    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes <= maxBytes) chunks.push(chunk);
    });
    req.on("end", () => {
      if (totalBytes > maxBytes) {
        return res.status(413).json({ error: "Request payload too large" });
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) {
        req.body = {};
        return next();
      }
      try {
        if (ct.includes("application/json")) {
          req.body = JSON.parse(raw);
        } else {
          const params = new URLSearchParams(raw);
          const obj = {};
          for (const [k, v] of params.entries()) obj[k] = v;
          req.body = obj;
        }
        return next();
      } catch {
        return res.status(400).json({ error: "Invalid request payload" });
      }
    });
    req.on("error", () => res.status(400).json({ error: "Failed to read request body" }));
  };
  app.use((req, res, next) => {
    jsonParser(req, res, (err) => {
      if (!err) return next();
      if (err && err.code === "MODULE_NOT_FOUND" && String(err.message || "").includes("encodings")) {
        return fallbackUtf8BodyParser(req, res, next);
      }
      return next(err);
    });
  });
  app.use((req, res, next) => {
    urlencodedParser(req, res, (err) => {
      if (!err) return next();
      if (err && err.code === "MODULE_NOT_FOUND" && String(err.message || "").includes("encodings")) {
        return fallbackUtf8BodyParser(req, res, next);
      }
      return next(err);
    });
  });
  app.use((req, res, next) => {
    const allowedRaw = (process.env.CLIENT_URL || "").trim();
    const requestOrigin = req.headers.origin;
    const isLocalDevOrigin = typeof requestOrigin === "string" && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(requestOrigin);
    if (!allowedRaw) {
      res.header("Access-Control-Allow-Origin", requestOrigin || "*");
      if (requestOrigin) {
        res.header("Access-Control-Allow-Credentials", "true");
      }
    } else {
      const allowedList = allowedRaw.split(",").map((s) => s.trim()).filter(Boolean);
      if (requestOrigin && (allowedList.includes(requestOrigin) || isLocalDevOrigin)) {
        res.header("Access-Control-Allow-Origin", requestOrigin);
        res.header("Access-Control-Allow-Credentials", "true");
      } else if (allowedList.includes("*")) {
        res.header("Access-Control-Allow-Origin", "*");
      } else {
        res.header("Access-Control-Allow-Origin", allowedList[0] || "*");
      }
    }
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, PATCH, OPTIONS");
    res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
    if (req.method === "OPTIONS") {
      return res.sendStatus(200);
    }
    next();
  });
  app.get("/favicon.ico", (_req, res) => {
    res.status(204).end();
  });
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "Maheshram Dewangan & Bros. MERN API",
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app.use("/api", apiRateLimiter);
  app.use("/api/auth", authRoutes);
  app.use("/api/products", productRoutes);
  app.use("/api/sarees", sareeRoutes);
  app.use("/api/reviews", reviewRoutes);
  app.use("/api/categories", categoryRoutes);
  app.use("/api/coupons", couponRoutes);
  app.use("/api/orders", orderRoutes);
  app.use("/api/payments", paymentRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/hero-slides", heroSlidesRoutes);
  app.use("/api/uploads", uploadsRoutes);
  app.post("/api/newsletter/subscribe", async (req, res) => {
    const { email, preferences } = req.body;
    if (!email || typeof email !== "string" || !email.includes("@")) {
      return res.status(400).json({ error: "Valid email address is required" });
    }
    try {
      const dbPath = path.join(__dirname, "data", "database.json");
      if (fs.existsSync(dbPath)) {
        const raw = fs.readFileSync(dbPath, "utf-8");
        const db = JSON.parse(raw);
        if (!db.newsletterSubscribers) db.newsletterSubscribers = [];
        const cleanEmail = email.toLowerCase().trim();
        const existingIdx = db.newsletterSubscribers.findIndex(
          (sub) => typeof sub === "string" ? sub.toLowerCase() === cleanEmail : sub.email?.toLowerCase() === cleanEmail
        );
        const subscriberData = {
          email: cleanEmail,
          preferences: Array.isArray(preferences) && preferences.length > 0 ? preferences : ["Tussar Silk", "Banarasi Silk", "Kanjivaram Silk"],
          subscribedAt: (/* @__PURE__ */ new Date()).toISOString(),
          source: "footer_newsletter_section"
        };
        if (existingIdx === -1) {
          db.newsletterSubscribers.push(subscriberData);
        } else {
          db.newsletterSubscribers[existingIdx] = subscriberData;
        }
        fs.writeFileSync(dbPath, JSON.stringify(db, null, 2), "utf-8");
      }
    } catch (e) {
      console.warn("Newsletter file save notice:", e);
    }
    await pushAdminNotice({
      type: "NEWSLETTER",
      title: "New Newsletter Subscriber",
      message: `${email.toLowerCase().trim()} subscribed for new handloom updates.`,
      severity: "info",
      link: "/admin/users",
      image: "/images/saree_banarasi_blue_1791699014715.jpg"
    });
    res.json({
      success: true,
      message: "Dhanyavaad! You have joined Maheshram Dewangan & Bros. newsletter for handloom collections."
    });
  });
  app.get("/api/download/:target", (req, res) => {
    const rawTarget = String(req.params.target || "").trim().toLowerCase();
    const fileMap = {
      mern: "maheshram-dewangan-mern.zip",
      frontend: "maheshram-dewangan-frontend.zip",
      backend: "maheshram-dewangan-backend.zip",
      project: "maheshram-dewangan-project.zip"
    };
    const filename = fileMap[rawTarget];
    if (!filename) {
      return res.status(404).json({ error: "Requested package not found" });
    }
    const publicDir = path.resolve(__dirname, "public");
    const resolvedPath = path.resolve(publicDir, filename);
    if (!resolvedPath.startsWith(publicDir + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: "Requested package not found" });
    }
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return res.download(resolvedPath, filename);
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found" });
  });
  const skipViteModuleQuery = (handler) => (req, res, next) => {
    if (req.query.import !== void 0 || req.query.url !== void 0 || req.query.raw !== void 0 || req.query.inline !== void 0) {
      return next();
    }
    return handler(req, res, next);
  };
  app.use("/images", skipViteModuleQuery(express.static(path.join(__dirname, "public", "images"))));
  app.use("/images", skipViteModuleQuery(express.static(path.join(__dirname, "src", "assets", "images"))));
  app.use("/assets/images", skipViteModuleQuery(express.static(path.join(__dirname, "public", "images"))));
  app.use("/assets/images", skipViteModuleQuery(express.static(path.join(__dirname, "src", "assets", "images"))));
  app.use("/uploads", express.static(path.join(__dirname, "public", "uploads")));
  const clientDistCandidates = [
    path.resolve(__dirname, "..", "client", "dist"),
    path.resolve(__dirname, "dist"),
  ];
  const clientDist = clientDistCandidates.find((dir) => fs.existsSync(path.join(dir, "index.html")));
  if (clientDist) {
    app.use("/src/assets/images", express.static(path.join(__dirname, "public", "images")));
    app.use(express.static(clientDist));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api")) return next();
      res.sendFile(path.join(clientDist, "index.html"));
    });
  } else {
    app.get("/", (_req, res) => {
      res.json({
        status: "ok",
        service: "Maheshram Dewangan & Bros. MERN Backend API",
        frontend: process.env.CLIENT_URL || "https://maheshramdewangan.vercel.app",
      });
    });
  }
  app.use((err, _req, res, _next) => {
    console.error("Unhandled API/Server error:", err);
    if (res.headersSent) return;
    res.status(err?.status || 500).json({
      error: err?.message || "Internal server error"
    });
  });
  const httpServer = app.listen(PORT, () => {
    console.log(`\u2728 Maheshram Dewangan & Bros. Full-Stack Server running at http://localhost:${PORT}`);
    connectMongoDB().catch((err) => {
      console.warn("\u26A0\uFE0F [MERN Stack] Background MongoDB init notice:", err?.message || err);
    });
  });
  httpServer.keepAliveTimeout = 65e3;
  httpServer.headersTimeout = 66e3;
  httpServer.on("error", async (err) => {
    if (err?.code === "EADDRINUSE") {
      try {
        const res = await fetch(`http://localhost:${PORT}/api/health`);
        if (res.ok) {
          console.log(`\u2705 Backend is already running once at http://localhost:${PORT}.`);
          process.exit(0);
        }
      } catch {
      }
      console.error(`\u26A0\uFE0F Port ${PORT} is already in use. Backend only runs once \u2014 stop the existing process before restarting.`);
      process.exit(1);
    }
    throw err;
  });
  const shutdown = () => {
    httpServer.close(() => process.exit(0));
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Promise Rejection:", reason);
});
process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
});
createServer().catch((err) => {
  console.error("Server startup error:", err);
});
