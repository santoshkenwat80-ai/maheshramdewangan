import { Router } from "express";
import { db } from "../db.js";
import { Category } from "../models/Category.js";
import { Product } from "../models/Product.js";
import { isMongoConnected } from "../config/db.js";
import { requireAdmin } from "../middleware/requireAdmin.js";
const router = Router();
router.get("/", async (_req, res) => {
  try {
    let categoriesList = db.categories;
    let productsList = db.products;
    if (isMongoConnected()) {
      try {
        const [mongoCategories, mongoProducts] = await Promise.all([
          Category.find().lean(),
          Product.find().select("category").lean()
        ]);
        if (mongoCategories && mongoCategories.length > 0) {
          categoriesList = mongoCategories.map((c) => ({
            ...c,
            id: c.id || c._id?.toString()
          }));
        }
        if (mongoProducts && mongoProducts.length > 0) {
          productsList = mongoProducts;
        }
      } catch (err) {
        console.warn("MongoDB categories fetch notice:", err);
      }
    }
    const countsBySlug = /* @__PURE__ */ new Map();
    for (const p of productsList) {
      const slug = String(p.category || "").trim().toLowerCase();
      if (slug) {
        countsBySlug.set(slug, (countsBySlug.get(slug) || 0) + 1);
      }
    }
    const enriched = categoriesList.map((cat) => {
      const slug = String(cat.slug || "").trim().toLowerCase();
      return {
        ...cat,
        productCount: countsBySlug.get(slug) ?? Number(cat.productCount || 0)
      };
    });
    res.json(enriched);
  } catch (err) {
    console.error("Categories GET error:", err);
    res.status(500).json({ error: "Failed to load categories" });
  }
});
router.post("/", requireAdmin, async (req, res) => {
  try {
    const { name, description, image, tagline } = req.body;
    if (!name || !String(name).trim()) return res.status(400).json({ error: "Name is required" });
    const cleanName = String(name).trim();
    const newCategory = {
      id: `cat-${Date.now()}`,
      name: cleanName,
      slug: cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
      description: description || "Handcrafted weaving guild.",
      image: image || db.categories[0]?.image || "",
      productCount: 0,
      tagline: tagline || "Artisanal Craft"
    };
    db.categories.push(newCategory);
    db.save();
    if (isMongoConnected()) {
      try {
        await Category.findOneAndUpdate({ slug: newCategory.slug }, newCategory, { upsert: true });
      } catch (err) {
        console.warn("MongoDB category create notice:", err);
      }
    }
    res.status(201).json(newCategory);
  } catch (err) {
    console.error("Category create error:", err);
    res.status(500).json({ error: "Failed to create category" });
  }
});
router.delete("/:id", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const target = db.categories.find((c) => c.id === id || c.slug === id);
    const localCountBefore = db.categories.length;
    if (target) {
      db.categories = db.categories.filter((c) => c.id !== target.id);
      db.save();
    }
    const deletedLocal = target !== void 0 && db.categories.length < localCountBefore;
    let deletedMongo = false;
    if (isMongoConnected()) {
      try {
        const isObjectId = /^[0-9a-fA-F]{24}$/.test(id);
        const query = isObjectId ? { $or: [{ _id: id }, { id }, { slug: target?.slug || id }] } : { $or: [{ id }, { slug: target?.slug || id }] };
        const result = await Category.deleteOne(query);
        deletedMongo = (result?.deletedCount || 0) > 0;
      } catch (err) {
        console.warn("MongoDB category delete notice:", err);
      }
    }
    if (!deletedLocal && !deletedMongo) {
      return res.status(404).json({ error: "Category not found" });
    }
    res.json({ success: true, message: "Category removed" });
  } catch (err) {
    console.error("Category delete error:", err);
    res.status(500).json({ error: "Failed to delete category" });
  }
});
var categories_default = router;
export {
  categories_default as default
};
