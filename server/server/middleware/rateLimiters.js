import { rateLimit } from "express-rate-limit";
const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  limit: 5e3,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: "Too many requests from this IP. Please slow down and try again shortly.",
    code: "RATE_LIMITED"
  }
});
const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  limit: 100,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: "Too many authentication attempts. Please wait 15 minutes before trying again.",
    code: "AUTH_RATE_LIMITED"
  }
});
const orderRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  limit: 100,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: "Too many order or payment requests. Please wait a few minutes and try again.",
    code: "ORDER_RATE_LIMITED"
  }
});
export {
  apiRateLimiter,
  authRateLimiter,
  orderRateLimiter
};
