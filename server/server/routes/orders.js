import { Router } from "express";
import { OrderController } from "../controllers/OrderController.js";
import { requireAuth, optionalAuth } from "../middleware/requireAuth.js";
import { requireAdmin } from "../middleware/requireAdmin.js";
import { orderRateLimiter } from "../middleware/rateLimiters.js";
const router = Router();
router.get("/my-orders", requireAuth, OrderController.getMyOrders);
router.get("/", requireAdmin, OrderController.getAllOrders);
router.get("/:id", OrderController.getOrderById);
router.post("/cod", orderRateLimiter, optionalAuth, OrderController.createCODOrder);
router.post("/upi", orderRateLimiter, optionalAuth, OrderController.createUPIOrder);
router.post("/:id/cancel", optionalAuth, OrderController.cancelOrder);
router.post("/:id/return", optionalAuth, OrderController.returnOrder);
router.patch("/:id/status", requireAdmin, OrderController.updateOrderStatus);
var orders_default = router;
export {
  orders_default as default
};
