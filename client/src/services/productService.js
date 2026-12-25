import apiClient, { getBackendOfflineMessage } from "./api";
import { INITIAL_PRODUCTS } from "./mockData";
import heroBridalImg from "../assets/images/hero_banarasi_bridal_1791698980254.jpg";
const LOCAL_PRODUCTS_KEY = "saree_sansar_products_db";
const getStoredProducts = () => {
  try {
    const data = localStorage.getItem(LOCAL_PRODUCTS_KEY);
    if (data) return JSON.parse(data);
  } catch (e) {
    console.error("Failed reading products from storage", e);
  }
  localStorage.setItem(LOCAL_PRODUCTS_KEY, JSON.stringify(INITIAL_PRODUCTS));
  return INITIAL_PRODUCTS;
};
const saveStoredProducts = (products) => {
  localStorage.setItem(LOCAL_PRODUCTS_KEY, JSON.stringify(products));
};
const productService = {
  async getProducts(params, throwOnError = false) {
    try {
      const response = await apiClient.get("/products", { params });
      return response.data.products || response.data;
    } catch (err) {
      if (throwOnError) {
        const error = new Error(
          err?.response?.data?.error || getBackendOfflineMessage("load products")
        );
        error.status = err?.response?.status;
        throw error;
      }
      let products = getStoredProducts();
      if (params?.category && params.category !== "all") {
        products = products.filter(
          (p) => p.category.toLowerCase() === params.category.toLowerCase()
        );
      }
      if (params?.search) {
        const query = params.search.toLowerCase().trim();
        products = products.filter(
          (p) => p.name.toLowerCase().includes(query) || p.description.toLowerCase().includes(query) || p.fabric.toLowerCase().includes(query) || p.color.toLowerCase().includes(query) || p.sku?.toLowerCase().includes(query) || p.weavingTechnique?.toLowerCase().includes(query) || p.specifications?.Weave?.toLowerCase().includes(query) || p.artisan?.toLowerCase().includes(query)
        );
      }
      if (params?.weavingTechnique && params.weavingTechnique !== "all") {
        const wt = params.weavingTechnique.toLowerCase().trim();
        products = products.filter(
          (p) => p.weavingTechnique?.toLowerCase().includes(wt) || p.specifications?.Weave?.toLowerCase().includes(wt) || p.description?.toLowerCase().includes(wt)
        );
      }
      if (params?.artisan && params.artisan !== "all") {
        const art = params.artisan.toLowerCase().trim();
        products = products.filter(
          (p) => p.artisan?.toLowerCase().includes(art) || p.specifications?.Artisan?.toLowerCase().includes(art) || p.specifications?.Origin?.toLowerCase().includes(art)
        );
      }
      if (params?.fabric && params.fabric !== "all") {
        products = products.filter((p) => p.fabric === params.fabric);
      }
      if (params?.occasion && params.occasion !== "all") {
        products = products.filter((p) => p.occasion === params.occasion);
      }
      if (params?.minPrice !== void 0) {
        products = products.filter((p) => p.price >= params.minPrice);
      }
      if (params?.maxPrice !== void 0) {
        products = products.filter((p) => p.price <= params.maxPrice);
      }
      if (params?.inStockOnly) {
        products = products.filter((p) => p.stock > 0);
      }
      if (params?.sortBy) {
        switch (params.sortBy) {
          case "price-asc":
            products.sort((a, b) => a.price - b.price);
            break;
          case "price-desc":
            products.sort((a, b) => b.price - a.price);
            break;
          case "rating":
            products.sort((a, b) => b.rating - a.rating);
            break;
          case "newest":
            products.sort(
              (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
            break;
          case "popular":
          default:
            products.sort((a, b) => b.reviewsCount - a.reviewsCount);
            break;
        }
      }
      return products;
    }
  },
  async getProductByIdOrSlug(idOrSlug) {
    try {
      const response = await apiClient.get(`/products/${idOrSlug}`);
      const prod = response.data;
      if (prod) {
        if (!Array.isArray(prod.images) || prod.images.length === 0) {
          prod.images = prod.image ? [prod.image] : [heroBridalImg];
        }
      }
      return prod;
    } catch {
      const products = getStoredProducts();
      const prod = products.find((p) => p.id === idOrSlug || p.slug === idOrSlug) || null;
      if (prod) {
        if (!Array.isArray(prod.images) || prod.images.length === 0) {
          prod.images = prod.image ? [prod.image] : [heroBridalImg];
        }
      }
      return prod;
    }
  },
  async createProduct(productData) {
    try {
      const res = await apiClient.post("/products", productData);
      return res.data;
    } catch (err) {
      const error = new Error(
        err?.response?.data?.error || err?.message || "Cannot reach backend server to create saree listing."
      );
      error.status = err?.response?.status;
      throw error;
    }
  },
  async updateProduct(id, updates) {
    try {
      const res = await apiClient.put(`/products/${id}`, updates);
      return res.data;
    } catch (err) {
      const error = new Error(
        err?.response?.data?.error || err?.message || "Cannot reach backend server to update product."
      );
      error.status = err?.response?.status;
      throw error;
    }
  },
  async deleteProduct(id) {
    try {
      await apiClient.delete(`/products/${id}`);
      return true;
    } catch (err) {
      const error = new Error(
        err?.response?.data?.error || err?.message || "Cannot reach backend server to delete product."
      );
      error.status = err?.response?.status;
      throw error;
    }
  }
};
export {
  productService
};
