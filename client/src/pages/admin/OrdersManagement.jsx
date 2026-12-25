import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Search, Eye, Filter, RefreshCw } from "lucide-react";
import { orderService } from "../../services/orderService";
import { formatINR, formatDate } from "../../utils/currency";
import { resolveProductImage, handleImageError } from "../../utils/image";
import { Modal } from "../../components/common/Modal";
import { Loader } from "../../components/common/Loader";
import toast from "react-hot-toast";
const OrdersManagement = () => {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const loadOrders = () => {
    setLoading(true);
    orderService.getAllOrders(true).then(setOrders).catch((err) => toast.error(err?.message || "Could not load orders")).finally(() => setLoading(false));
  };
  useEffect(() => {
    loadOrders();
  }, []);
  const handleStatusChange = async (orderId, newStatus) => {
    if (!orderId || updatingOrderId === orderId) return;
    setUpdatingOrderId(orderId);
    try {
      const updated = await orderService.updateOrderStatus(orderId, newStatus);
      const updatedId = updated?.id || updated?._id || orderId;
      const resolvedStatus = updated?.orderStatus || newStatus;
      setOrders(
        (prev) => prev.map((o) => {
          const oId = o.id || o._id || o.orderNumber;
          return oId === orderId || oId === updatedId ? { ...o, ...updated, id: o.id || updatedId, orderStatus: resolvedStatus } : o;
        })
      );
      if (selectedOrder) {
        const selId = selectedOrder.id || selectedOrder._id || selectedOrder.orderNumber;
        if (selId === orderId || selId === updatedId) {
          setSelectedOrder({
            ...selectedOrder,
            ...updated,
            id: selectedOrder.id || updatedId,
            orderStatus: resolvedStatus
          });
        }
      }
      toast.success(`Order status updated to ${resolvedStatus.replace(/_/g, " ")}`);
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        localStorage.removeItem("saree_sansar_token");
        localStorage.removeItem("saree_sansar_user");
        toast.error("Admin session expired or unauthorized. Please sign in again.");
        navigate("/admin/login");
        return;
      }
      toast.error(err?.message || "Failed to update status");
    } finally {
      setUpdatingOrderId(null);
    }
  };
  const filtered = orders.filter((o) => {
    const matchSearch = o.orderNumber.toLowerCase().includes(search.toLowerCase()) || o.userName.toLowerCase().includes(search.toLowerCase()) || o.userEmail.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === "all" || o.orderStatus === statusFilter;
    return matchSearch && matchStatus;
  });
  return <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-stone-900">
            Fulfillment &amp; Order Pipeline
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Process patron orders, track Razorpay verification, and update logistics statuses
          </p>
        </div>
        <button
    type="button"
    onClick={loadOrders}
    disabled={loading}
    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-stone-300 rounded-lg text-xs font-semibold text-stone-700 hover:bg-stone-50 transition-colors shadow-2xs self-start sm:self-auto cursor-pointer disabled:opacity-50"
  >
          <RefreshCw className={`w-3.5 h-3.5 text-stone-500 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh Orders</span>
        </button>
      </div>

      {
    /* Filter and Search */
  }
      <div className="bg-white p-4 rounded-xl border border-stone-200/90 shadow-xs flex flex-col sm:flex-row gap-4 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
    type="text"
    placeholder="Search order ID, patron name, or email..."
    value={search}
    onChange={(e) => setSearch(e.target.value)}
    className="w-full pl-9 pr-3 py-2 text-xs border border-stone-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#881930]"
  />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-3.5 h-3.5 text-stone-400" />
          <label htmlFor="order-status-filter" className="text-xs text-stone-500 font-medium">Status Filter:</label>
          <select
    id="order-status-filter"
    value={statusFilter}
    onChange={(e) => setStatusFilter(e.target.value)}
    className="text-xs border border-stone-300 rounded-md px-3 py-2 bg-white focus:outline-none"
  >
            <option value="all">All Statuses ({orders.length})</option>
            <option value="PLACED">Placed</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="PACKED">Packed</option>
            <option value="SHIPPED">Shipped</option>
            <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
            <option value="DELIVERED">Delivered</option>
            <option value="RETURN_REQUESTED">Return Requested</option>
            <option value="RETURNED">Returned</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
      </div>

      {
    /* Orders Table */
  }
      {loading ? <Loader message="Loading orders..." /> : <div className="bg-white rounded-xl border border-stone-200/90 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-stone-50 text-stone-600 uppercase tracking-wider text-[11px] border-b border-stone-200">
                <tr>
                  <th className="px-5 py-3 font-semibold">Order</th>
                  <th className="px-5 py-3 font-semibold">Saree Ordered</th>
                  <th className="px-5 py-3 font-semibold">Patron Details</th>
                  <th className="px-5 py-3 font-semibold">Date</th>
                  <th className="px-5 py-3 font-semibold">Payment</th>
                  <th className="px-5 py-3 font-semibold">Current Status</th>
                  <th className="px-5 py-3 font-semibold text-right">Total (INR)</th>
                  <th className="px-5 py-3 font-semibold text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.map((order) => {
    const rowOrderId = order.id || order._id || order.orderNumber;
    const firstItem = order.items?.[0];
    const sareeImg = resolveProductImage(firstItem?.product?.images?.[0]);
    const sareeName = firstItem?.product?.name || "Handloom Silk Saree";
    const sareeFabric = firstItem?.product?.fabric || "Pure Silk";
    const itemsCount = order.items?.length || 1;
    return <tr key={rowOrderId} className="hover:bg-stone-50/70 transition-colors">
                      <td className="px-5 py-3.5 font-mono font-bold text-stone-900">
                        {order.orderNumber}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="relative shrink-0">
                            <img
      src={sareeImg}
      alt={sareeName}
      className="w-12 h-14 rounded-md object-cover border border-stone-200 shadow-2xs bg-stone-100"
      onError={handleImageError}
    />
                            {itemsCount > 1 && <span className="absolute -bottom-1 -right-1 bg-stone-900 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full shadow-xs">
                                +{itemsCount - 1}
                              </span>}
                          </div>
                          <div className="min-w-0 max-w-[190px]">
                            <p className="font-semibold text-stone-900 text-xs truncate" title={sareeName}>
                              {sareeName}
                            </p>
                            <p className="text-[11px] text-stone-500">
                              Qty: {firstItem?.quantity || 1} · {sareeFabric}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-stone-900">{order.userName}</p>
                        <p className="text-[10px] text-stone-400">{order.userEmail}</p>
                      </td>
                      <td className="px-5 py-3.5 text-stone-500">{formatDate(order.createdAt)}</td>
                      <td className="px-5 py-3.5">
                        <span className="font-semibold text-stone-900 block">{order.paymentMethod}</span>
                        <span
      className={`text-[10px] font-bold ${order.paymentStatus === "PAID" ? "text-emerald-700" : "text-amber-700"}`}
    >
                          {order.paymentStatus}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <select
      aria-label="Order Status"
      disabled={updatingOrderId === rowOrderId}
      value={String(order.orderStatus || "PLACED").trim().toUpperCase()}
      onChange={(e) => handleStatusChange(rowOrderId, e.target.value)}
      className={`text-[11px] font-semibold border border-stone-300 rounded px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-[#881930] ${updatingOrderId === rowOrderId ? "opacity-50 cursor-wait" : "cursor-pointer"}`}
    >
                          <option value="PLACED">PLACED</option>
                          <option value="CONFIRMED">CONFIRMED</option>
                          <option value="PACKED">PACKED</option>
                          <option value="SHIPPED">SHIPPED</option>
                          <option value="OUT_FOR_DELIVERY">OUT FOR DELIVERY</option>
                          <option value="DELIVERED">DELIVERED</option>
                          <option value="RETURN_REQUESTED">RETURN REQUESTED</option>
                          <option value="RETURNED">RETURNED</option>
                          <option value="CANCELLED">CANCELLED</option>
                        </select>
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-bold text-[#6b1426]">
                        {formatINR(order.totalAmount)}
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        <button
      type="button"
      onClick={() => setSelectedOrder(order)}
      className="p-1.5 text-stone-600 hover:text-[#6b1426] hover:bg-stone-100 rounded transition-colors inline-flex items-center gap-1 cursor-pointer"
      title="View details"
    >
                          <Eye className="w-4 h-4" />
                          <span>Inspect</span>
                        </button>
                      </td>
                    </tr>;
  })}
              </tbody>
            </table>
          </div>
        </div>}

      {
    /* Inspect Order Modal */
  }
      {selectedOrder && <Modal
    isOpen={!!selectedOrder}
    onClose={() => setSelectedOrder(null)}
    title={`Order Details: ${selectedOrder.orderNumber}`}
    maxWidth="lg"
  >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-4 p-3 bg-stone-50 rounded-lg">
              <div>
                <p className="text-stone-400">Patron Name</p>
                <p className="font-semibold text-stone-900">{selectedOrder.userName}</p>
                <p className="text-stone-500">{selectedOrder.userEmail}</p>
              </div>
              <div>
                <p className="text-stone-400">Payment Summary</p>
                <p className="font-semibold text-stone-900">
                  {selectedOrder.paymentMethod} ({selectedOrder.paymentStatus})
                </p>
                {selectedOrder.razorpayPaymentId && <p className="font-mono text-[10px] text-stone-500">
                    ID: {selectedOrder.razorpayPaymentId}
                  </p>}
              </div>
              <div className="col-span-2 pt-2 border-t border-stone-200 flex items-center justify-between gap-3">
                <label htmlFor="modal-order-status" className="font-semibold text-stone-700">
                  Current Status:
                </label>
                <select
    id="modal-order-status"
    disabled={updatingOrderId === (selectedOrder.id || selectedOrder._id || selectedOrder.orderNumber)}
    value={String(selectedOrder.orderStatus || "PLACED").trim().toUpperCase()}
    onChange={(e) => handleStatusChange(
      selectedOrder.id || selectedOrder._id || selectedOrder.orderNumber,
      e.target.value
    )}
    className="text-xs font-semibold border border-stone-300 rounded px-2.5 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-[#881930] cursor-pointer"
  >
                  <option value="PLACED">PLACED</option>
                  <option value="CONFIRMED">CONFIRMED</option>
                  <option value="PACKED">PACKED</option>
                  <option value="SHIPPED">SHIPPED</option>
                  <option value="OUT_FOR_DELIVERY">OUT FOR DELIVERY</option>
                  <option value="DELIVERED">DELIVERED</option>
                  <option value="RETURN_REQUESTED">RETURN REQUESTED</option>
                  <option value="RETURNED">RETURNED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </div>
            </div>

            {
    /* Delivery address */
  }
            <div className="p-3 border rounded-lg">
              <p className="font-semibold text-stone-900 mb-1">Destination Address:</p>
              <p className="text-stone-600">
                {selectedOrder.shippingAddress.addressLine}, {selectedOrder.shippingAddress.locality}
              </p>
              <p className="text-stone-600">
                {selectedOrder.shippingAddress.city}, {selectedOrder.shippingAddress.state} —{" "}
                {selectedOrder.shippingAddress.pincode}
              </p>
              <p className="text-stone-500 font-mono mt-0.5">
                Phone: {selectedOrder.shippingAddress.phone}
              </p>
            </div>

            {
    /* Item list */
  }
            <div>
              <p className="font-semibold text-stone-900 mb-2">Ordered Sarees:</p>
              <div className="divide-y divide-stone-100 max-h-56 overflow-y-auto space-y-2">
                {selectedOrder.items.map((item) => {
    const sareeImg = resolveProductImage(item.product?.images?.[0]);
    return <div key={item.id} className="pt-2 flex justify-between items-center gap-3">
                      <div className="flex items-center gap-3">
                        <img
      src={sareeImg}
      alt={item.product?.name || "Saree"}
      className="w-12 h-14 rounded-md object-cover border border-stone-200 bg-stone-100 shrink-0 shadow-2xs"
      onError={handleImageError}
    />
                        <div>
                          <p className="font-semibold text-stone-900 text-xs">{item.product?.name}</p>
                          <p className="text-stone-500 text-[11px]">
                            Qty: {item.quantity} · {item.product?.fabric || "Pure Silk"}
                          </p>
                          {item.product?.sku && <p className="text-stone-400 text-[10px] font-mono">
                              SKU: {item.product.sku}
                            </p>}
                        </div>
                      </div>
                      <p className="font-mono font-bold text-stone-900 text-xs shrink-0">
                        {formatINR(item.product?.price * item.quantity)}
                      </p>
                    </div>;
  })}
              </div>
            </div>

            {
    /* Total math */
  }
            <div className="pt-2 border-t flex justify-between items-baseline font-bold text-sm">
              <span>Total Payable</span>
              <span className="font-mono text-[#6b1426]">
                {formatINR(selectedOrder.totalAmount)}
              </span>
            </div>
          </div>
        </Modal>}
    </div>;
};
export {
  OrdersManagement
};
