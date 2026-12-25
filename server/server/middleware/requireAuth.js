import { db } from "../db.js";
import { User } from "../models/User.js";
import { isMongoConnected } from "../config/db.js";
import { verifySessionToken } from "../utils/sessionToken.js";
async function resolveAuthenticatedUser(authHeader) {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.substring(7).trim();
  const payload = verifySessionToken(token);
  if (!payload || !payload.sub) {
    return null;
  }
  let user = db.users.find((u) => u.id === payload.sub);
  if (!user && isMongoConnected()) {
    try {
      const conditions = [{ id: payload.sub }];
      if (/^[0-9a-fA-F]{24}$/.test(payload.sub)) {
        conditions.push({ _id: payload.sub });
      }
      user = await User.findOne({ $or: conditions });
    } catch {
    }
  }
  if (!user) return null;
  return user;
}
const optionalAuth = async (req, _res, next) => {
  try {
    const user = await resolveAuthenticatedUser(req.headers.authorization);
    if (user) {
      req.authUser = user;
    }
  } catch {
  }
  next();
};
const requireAuth = async (req, res, next) => {
  try {
    const user = await resolveAuthenticatedUser(req.headers.authorization);
    if (!user) {
      return res.status(401).json({
        error: "Authentication required. Please sign in.",
        code: "AUTH_REQUIRED"
      });
    }
    req.authUser = user;
    next();
  } catch (err) {
    console.error("Auth verification error:", err);
    return res.status(401).json({
      error: "Authentication required. Please sign in.",
      code: "AUTH_REQUIRED"
    });
  }
};
export {
  optionalAuth,
  requireAuth,
  resolveAuthenticatedUser
};
