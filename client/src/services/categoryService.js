import apiClient, { getBackendOfflineMessage } from "./api";
import { INITIAL_CATEGORIES } from "./mockData";
const LOCAL_CATEGORIES_KEY = "saree_sansar_categories_db";
const getStoredCategories = () => {
  try {
    const data = localStorage.getItem(LOCAL_CATEGORIES_KEY);
    if (data) return JSON.parse(data);
  } catch (e) {
    console.error("Failed reading categories from storage", e);
  }
  localStorage.setItem(LOCAL_CATEGORIES_KEY, JSON.stringify(INITIAL_CATEGORIES));
  return INITIAL_CATEGORIES;
};
const saveStoredCategories = (cats) => {
  localStorage.setItem(LOCAL_CATEGORIES_KEY, JSON.stringify(cats));
};
const categoryService = {
  async getCategories(throwOnError = false) {
    try {
      const response = await apiClient.get("/categories");
      return response.data;
    } catch (err) {
      if (throwOnError) {
        const error = new Error(
          err?.response?.data?.error || getBackendOfflineMessage("load categories")
        );
        error.status = err?.response?.status;
        throw error;
      }
      return getStoredCategories();
    }
  },
  async addCategory(categoryData) {
    try {
      const res = await apiClient.post("/categories", categoryData);
      return res.data;
    } catch (err) {
      throw new Error(
        err?.response?.data?.error || err?.message || "Failed to add category on server"
      );
    }
  },
  async deleteCategory(id) {
    try {
      await apiClient.delete(`/categories/${id}`);
      return true;
    } catch (err) {
      throw new Error(
        err?.response?.data?.error || err?.message || "Failed to delete category on server"
      );
    }
  }
};
export {
  categoryService
};
