import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Search, AlertTriangle, Check, Plus, Minus, RefreshCw, PackagePlus } from "lucide-react";
import { productService } from "../../services/productService";
import { formatINR } from "../../utils/currency";
import { resolveProductImage, handleImageError } from "../../utils/image";
import { Loader } from "../../components/common/Loader";
import toast from "react-hot-toast";
const Inventory = () => {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [adjustingId, setAdjustingId] = useState(null);
  const [stockDrafts, setStockDrafts] = useState({});
  const syncDrafts = (list) => {
    const next = {};
    list.forEach((p) => {
      next[p.id] = String(p.stock);
    });
    setStockDrafts(next);
  };
  const handleAuthRedirect = (err) => {
    if (err?.status === 401 || err?.status === 403 || err?.response?.status === 401 || err?.response?.status === 403) {
      localStorage.removeItem("saree_sansar_token");
      localStorage.removeItem("saree_sansar_user");
      toast.error("Admin session expired or unauthorized. Please sign in again.");
      navigate("/admin/login");
      return true;
    }
    return false;
  };
  const loadProducts = () => {
    setLoading(true);
    setLoadError(null);
    productService.getProducts(void 0, true).then((list) => {
      setProducts(list);
      syncDrafts(list);
    }).catch((err) => {
      if (handleAuthRedirect(err)) return;
      const msg = err?.message || "Failed to load inventory";
      setLoadError(msg);
      toast.error(msg);
    }).finally(() => setLoading(false));
  };
  useEffect(() => {
    loadProducts();
  }, []);
  const commitStockUpdate = async (target, nextStock) => {
    if (adjustingId === target.id) return;
    const clampedStock = Math.max(0, Math.round(nextStock));
    if (!Number.isFinite(clampedStock)) {
      toast.error("Please enter a valid non-negative stock count");
      return;
    }
    setAdjustingId(target.id);
    try {
      const updated = await productService.updateProduct(target.id, { stock: clampedStock });
      const savedStock = Number.isFinite(Number(updated?.stock)) ? Number(updated.stock) : clampedStock;
      setProducts(
        (prev) => prev.map((p) => p.id === target.id ? { ...p, ...updated, stock: savedStock } : p)
      );
      setStockDrafts((prev) => ({ ...prev, [target.id]: String(savedStock) }));
      window.dispatchEvent(new CustomEvent("admin-notice-updated"));
      toast.success(`Updated stock for ${target.sku}: ${savedStock} units`);
    } catch (err) {
      setStockDrafts((prev) => ({ ...prev, [target.id]: String(target.stock) }));
      if (handleAuthRedirect(err)) return;
      toast.error(err?.message || "Failed to update stock");
    } finally {
      setAdjustingId(null);
    }
  };
  const handleStockAdjust = (target, delta) => {
    const nextStock = Math.max(0, target.stock + delta);
    commitStockUpdate(target, nextStock);
  };
  const handleSaveDraft = (target) => {
    const raw = stockDrafts[target.id];
    const parsed = Number(raw);
    if (raw === "" || Number.isNaN(parsed) || parsed < 0) {
      toast.error("Stock must be 0 or higher");
      setStockDrafts((prev) => ({ ...prev, [target.id]: String(target.stock) }));
      return;
    }
    commitStockUpdate(target, parsed);
  };
  const outCount = products.filter((p) => p.stock === 0).length;
  const lowCount = products.filter((p) => p.stock <= 5).length;
  const healthyCount = products.filter((p) => p.stock > 5).length;
  const filtered = products.filter((p) => {
    const q = search.toLowerCase().trim();
    const matchSearch = !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.fabric.toLowerCase().includes(q);
    if (filterStatus === "out") return matchSearch && p.stock === 0;
    if (filterStatus === "low") return matchSearch && p.stock <= 5;
    if (filterStatus === "healthy") return matchSearch && p.stock > 5;
    return matchSearch;
  });
  return <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-stone-900">
            Stock &amp; Inventory Replenishment
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Real-time weaver loom tracking, SKU units, and low inventory safeguards
          </p>
        </div>

        <button
    type="button"
    onClick={loadProducts}
    disabled={loading}
    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-stone-300 rounded-lg text-xs font-semibold text-stone-700 hover:bg-stone-50 transition-colors shadow-2xs self-start sm:self-auto cursor-pointer disabled:opacity-50"
  >
          <RefreshCw className={`w-3.5 h-3.5 text-stone-500 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh Stock</span>
        </button>
      </div>

      {
    /* Filter and Search */
  }
      <div className="bg-white p-4 rounded-xl border border-stone-200/90 shadow-xs flex flex-col lg:flex-row gap-4 items-stretch lg:items-center justify-between">
        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
    type="text"
    placeholder="Search SKU, saree title, or fabric..."
    value={search}
    onChange={(e) => setSearch(e.target.value)}
    className="w-full pl-9 pr-3 py-2 text-xs border border-stone-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#881930]"
  />
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-stone-100 p-1 rounded-md text-xs self-start lg:self-auto">
          <button
    type="button"
    onClick={() => setFilterStatus("all")}
    className={`px-3 py-1.5 rounded transition-colors cursor-pointer ${filterStatus === "all" ? "bg-white font-semibold text-stone-900 shadow-xs" : "text-stone-600 hover:text-stone-900"}`}
  >
            All Items ({products.length})
          </button>
          <button
    type="button"
    onClick={() => setFilterStatus("out")}
    className={`px-3 py-1.5 rounded transition-colors cursor-pointer ${filterStatus === "out" ? "bg-white font-semibold text-rose-800 shadow-xs" : "text-stone-600 hover:text-stone-900"}`}
  >
            Out of Stock ({outCount})
          </button>
          <button
    type="button"
    onClick={() => setFilterStatus("low")}
    className={`px-3 py-1.5 rounded transition-colors cursor-pointer ${filterStatus === "low" ? "bg-white font-semibold text-amber-800 shadow-xs" : "text-stone-600 hover:text-stone-900"}`}
  >
            Low Stock &le; 5 ({lowCount})
          </button>
          <button
    type="button"
    onClick={() => setFilterStatus("healthy")}
    className={`px-3 py-1.5 rounded transition-colors cursor-pointer ${filterStatus === "healthy" ? "bg-white font-semibold text-emerald-800 shadow-xs" : "text-stone-600 hover:text-stone-900"}`}
  >
            Healthy Stock ({healthyCount})
          </button>
        </div>
      </div>

      {
    /* Table */
  }
      {loading ? <Loader message="Reading warehouse stock levels..." /> : loadError ? <div className="bg-rose-50 rounded-xl border border-rose-200 p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-rose-900">{loadError}</p>
          <button
    type="button"
    onClick={loadProducts}
    className="px-4 py-2 bg-[#881930] hover:bg-[#6b1426] text-white text-xs font-semibold rounded-lg cursor-pointer"
  >
            Retry Connection
          </button>
        </div> : filtered.length === 0 ? <div className="bg-white rounded-xl border border-stone-200 p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-stone-700">No sarees match this inventory filter</p>
          <button
    type="button"
    onClick={() => {
      setSearch("");
      setFilterStatus("all");
    }}
    className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-semibold rounded-lg cursor-pointer"
  >
            Show All Inventory
          </button>
        </div> : <div className="bg-white rounded-xl border border-stone-200/90 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-stone-50 text-stone-600 uppercase tracking-wider text-[11px] border-b border-stone-200">
                <tr>
                  <th className="px-5 py-3 font-semibold">SKU Code</th>
                  <th className="px-5 py-3 font-semibold">Saree Name</th>
                  <th className="px-5 py-3 font-semibold">Category</th>
                  <th className="px-5 py-3 font-semibold">Unit Price</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold text-center">Adjust Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.map((item) => {
    const draftVal = stockDrafts[item.id] ?? String(item.stock);
    const isDraftDirty = draftVal !== "" && !Number.isNaN(Number(draftVal)) && Math.max(0, Math.round(Number(draftVal))) !== item.stock;
    const isBusy = adjustingId === item.id;
    return <tr key={item.id} className="hover:bg-stone-50/70 transition-colors">
                      <td className="px-5 py-3.5 font-mono font-bold text-stone-900">
                        {item.sku}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <img
      src={resolveProductImage(item.images?.[0])}
      alt={item.name}
      referrerPolicy="no-referrer"
      onError={handleImageError}
      className="w-10 h-14 object-cover rounded bg-stone-100 border border-stone-200 shrink-0"
    />
                          <span className="font-semibold text-stone-900 max-w-xs truncate block">
                            {item.name}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-stone-500">{item.fabric}</td>
                      <td className="px-5 py-3.5 font-mono font-medium text-stone-900">
                        {formatINR(item.price)}
                      </td>
                      <td className="px-5 py-3.5">
                        {item.stock === 0 ? <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold uppercase">
                            Out of Stock
                          </span> : item.stock <= 5 ? <span className="inline-flex items-center gap-1 text-amber-700 bg-amber-50 px-2 py-0.5 rounded text-[11px] font-semibold">
                            <AlertTriangle className="w-3 h-3" />
                            Low Stock ({item.stock})
                          </span> : <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px] font-semibold">
                            <Check className="w-3 h-3" />
                            In Stock ({item.stock})
                          </span>}
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        <div className="inline-flex items-center gap-2">
                          <div className="inline-flex items-center border border-stone-300 rounded-md overflow-hidden bg-white">
                            <button
      type="button"
      onClick={() => handleStockAdjust(item, -1)}
      disabled={item.stock <= 0 || isBusy}
      className="px-2.5 py-1.5 text-stone-600 hover:bg-stone-100 disabled:opacity-30 cursor-pointer"
      title="Decrease 1 unit"
      aria-label={`Decrease stock for ${item.name}`}
    >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
      type="number"
      min={0}
      aria-label={`Stock count for ${item.name}`}
      value={draftVal}
      disabled={isBusy}
      onChange={(e) => setStockDrafts((prev) => ({
        ...prev,
        [item.id]: e.target.value
      }))}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          handleSaveDraft(item);
        }
      }}
      className="w-14 text-center py-1 font-mono font-bold text-stone-900 text-xs border-x border-stone-200 focus:outline-none focus:bg-rose-50/40"
    />
                            <button
      type="button"
      onClick={() => handleStockAdjust(item, 1)}
      disabled={isBusy}
      className="px-2.5 py-1.5 text-stone-600 hover:bg-stone-100 disabled:opacity-30 cursor-pointer"
      title="Increase 1 unit"
      aria-label={`Increase stock for ${item.name}`}
    >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          <button
      type="button"
      onClick={() => handleStockAdjust(item, 5)}
      disabled={isBusy}
      className="inline-flex items-center gap-1 px-2 py-1.5 bg-amber-50 hover:bg-amber-100 text-[#6b1426] border border-amber-200 rounded-md text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
      title="Quick restock +5 units"
    >
                            <PackagePlus className="w-3 h-3" />
                            <span>+5</span>
                          </button>

                          {isDraftDirty && <button
      type="button"
      onClick={() => handleSaveDraft(item)}
      disabled={isBusy}
      className="px-2.5 py-1.5 bg-[#6b1426] hover:bg-[#520f1d] text-white rounded-md text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
    >
                              Save
                            </button>}
                        </div>
                      </td>
                    </tr>;
  })}
              </tbody>
            </table>
          </div>
        </div>}
    </div>;
};
export {
  Inventory
};
