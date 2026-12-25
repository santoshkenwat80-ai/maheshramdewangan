import { db } from "../db.js";
import { isMongoConnected } from "../config/db.js";
import { User } from "../models/User.js";
import { verifySessionToken } from "../utils/sessionToken.js";
const verifyAdminBearerToken = async (authHeader) => {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const token = authHeader.substring(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    return false;
  }
  if (payload.role === "admin") {
    return true;
  }
  const matchedUser = db.users.find((u) => u.id === payload.sub);
  if (matchedUser?.role === "admin") {
    return true;
  }
  if (isMongoConnected()) {
    try {
      const mongoUser = await User.findOne({ id: payload.sub }).lean();
      if (mongoUser && mongoUser.role === "admin") {
        return true;
      }
    } catch {
    }
  }
  return false;
};
const requireAdmin = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Authentication required. Only Admin is permitted to perform this action."
    });
  }
  const token = authHeader.substring(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    return res.status(401).json({
      error: "Admin session expired or invalid. Please sign in again.",
      code: "ADMIN_SESSION_EXPIRED"
    });
  }
  let hasAdminAccess = payload.role === "admin";
  if (!hasAdminAccess) {
    const matchedUser = db.users.find((u) => u.id === payload.sub);
    hasAdminAccess = Boolean(matchedUser && matchedUser.role === "admin");
  }
  if (!hasAdminAccess && isMongoConnected()) {
    try {
      const mongoUser = await User.findOne({ id: payload.sub }).lean();
      hasAdminAccess = Boolean(mongoUser && mongoUser.role === "admin");
    } catch {
    }
  }
  if (!hasAdminAccess) {
    return res.status(403).json({
      error: "Access denied. Administrator privileges are required."
    });
  }
  next();
};
export {
  requireAdmin,
  verifyAdminBearerToken
};
