import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import jwt from "jsonwebtoken";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
function getSessionSecret() {
  const envSecret = (process.env.JWT_SECRET || "").trim();
  if (envSecret && !envSecret.includes("change-this") && !envSecret.includes("your-secret") && !envSecret.includes("replace_with_")) {
    return envSecret;
  }
  const g = globalThis;
  if (g.__SAREE_JWT_SECRET__) {
    return g.__SAREE_JWT_SECRET__;
  }
  const secretFile = path.resolve(__dirname, "..", "..", "data", ".jwt_secret");
  try {
    if (fs.existsSync(secretFile)) {
      const saved = fs.readFileSync(secretFile, "utf-8").trim();
      if (saved.length >= 32) {
        g.__SAREE_JWT_SECRET__ = saved;
        return saved;
      }
    }
    const generated = crypto.randomBytes(32).toString("hex");
    fs.mkdirSync(path.dirname(secretFile), { recursive: true });
    fs.writeFileSync(secretFile, generated, { encoding: "utf-8", mode: 384 });
    g.__SAREE_JWT_SECRET__ = generated;
    return generated;
  } catch {
    g.__SAREE_JWT_SECRET__ = crypto.randomBytes(32).toString("hex");
    return g.__SAREE_JWT_SECRET__;
  }
}
function createSessionToken(userId, role = "customer") {
  const payload = {
    sub: String(userId),
    role: role === "admin" ? "admin" : "customer"
  };
  return jwt.sign(payload, getSessionSecret(), {
    algorithm: "HS256",
    expiresIn: "7d"
  });
}
function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;
  const trimmed = token.trim();
  if (!trimmed || trimmed.split(".").length !== 3) return null;
  try {
    const decoded = jwt.verify(trimmed, getSessionSecret(), {
      algorithms: ["HS256"]
    });
    if (!decoded || typeof decoded.sub !== "string" || !decoded.sub) {
      return null;
    }
    return {
      sub: decoded.sub,
      role: decoded.role === "admin" ? "admin" : "customer",
      iat: Number(decoded.iat) || 0,
      exp: decoded.exp !== void 0 ? Number(decoded.exp) : void 0
    };
  } catch {
    return null;
  }
}
export {
  createSessionToken,
  verifySessionToken
};
