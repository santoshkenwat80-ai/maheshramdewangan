import { Router } from "express";
import { db } from "../db.js";
import { Saree } from "../models/Saree.js";
import { Product } from "../models/Product.js";
import { isMongoConnected } from "../config/db.js";
import { requireAdmin } from "../middleware/requireAdmin.js";
const router = Router();
function matchesCategorySlug(p, rawCategory) {
  const catLower = rawCategory.toLowerCase().trim();
  if (!catLower || catLower === "all") return true;
  const pCatLower = (p.category || "").toLowerCase();
  if (pCatLower === catLower || pCatLower.includes(catLower)) return true;
  const hay = `${p.name || ""} ${p.fabric || ""} ${p.fabricType || ""} ${p.weavingTechnique || ""} ${p.specifications?.Weave || ""} ${p.category || ""}`.toLowerCase();
  if (catLower === "kosa-silk" || catLower === "kosa") {
    return /kosa|champa/i.test(hay);
  }
  if (catLower === "tussar-silk" || catLower === "tussar") {
    return /tussar|tassar|ghicha|kosa/i.test(hay);
  }
  if (catLower === "kosa-tussar") {
    return /kosa|tussar|tassar|ghicha|champa/i.test(hay);
  }
  if (catLower === "silk") {
    return /silk|katan|mulberry|tussar|kosa|banarasi|kanjivaram/i.test(hay);
  }
  return false;
}
function matchesOccasionFilter(p, rawOccasion) {
  const occLower = rawOccasion.toLowerCase().trim();
  if (!occLower || occLower === "all") return true;
  const pOccLower = (p.occasion || "").toLowerCase();
  const pNameLower = (p.name || "").toLowerCase();
  const pCatLower = (p.category || "").toLowerCase();
  if (pOccLower.includes(occLower) || pNameLower.includes(occLower)) return true;
  const hay = `${pOccLower} ${pNameLower} ${pCatLower}`;
  if (occLower === "wedding" || occLower === "bridal") {
    return /wedding|bridal|dulhan|trousseau|shahi/i.test(hay);
  }
  if (occLower === "festive") {
    return /festive|pooja|puja|diwali|celebration|traditional/i.test(hay);
  }
  if (occLower === "casual") {
    return /casual|daily|office|cotton|comfort/i.test(hay);
  }
  if (occLower.includes("party")) {
    return /party|reception|evening|cocktail/i.test(hay);
  }
  return false;
}
router.get("/", async (req, res) => {
  try {
    const {
      category,
      search,
      fabric,
      occasion,
      minPrice,
      maxPrice,
      sortBy,
      inStockOnly,
      weavingTechnique,
      technique,
      artisan,
      color
    } = req.query;
    let list = [...db.products];
    if (isMongoConnected()) {
      try {
        const mongoProducts = await Product.find().lean();
        if (mongoProducts && mongoProducts.length > 0) {
          list = mongoProducts.map((p) => ({
            ...p,
            id: p.id || p._id?.toString(),
            weight: p.weight || p.specifications?.Weight || "",
            specifications: p.specifications instanceof Map ? Object.fromEntries(p.specifications) : p.specifications || {}
          }));
        }
      } catch (err) {
        console.warn("MongoDB products query fallback notice:", err);
      }
    }
    list = list.map((p) => ({
      ...p,
      weight: p.weight || p.specifications?.Weight || ""
    }));
    if (category && category !== "all") {
      list = list.filter((p) => matchesCategorySlug(p, category));
    }
    if (search) {
      const q = search.toLowerCase().trim();
      list = list.filter(
        (p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) || p.fabric.toLowerCase().includes(q) || p.color.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.weavingTechnique?.toLowerCase().includes(q) || p.specifications?.Weave?.toLowerCase().includes(q) || p.artisan?.toLowerCase().includes(q) || p.specifications?.Origin?.toLowerCase().includes(q)
      );
    }
    const targetTechnique = weavingTechnique || technique;
    if (targetTechnique && targetTechnique !== "all") {
      const tq = targetTechnique.toLowerCase().trim();
      list = list.filter(
        (p) => p.weavingTechnique?.toLowerCase().includes(tq) || p.specifications?.Weave?.toLowerCase().includes(tq) || p.description?.toLowerCase().includes(tq)
      );
    }
    if (artisan && artisan !== "all") {
      const art = artisan.toLowerCase().trim();
      list = list.filter(
        (p) => p.artisan?.toLowerCase().includes(art) || p.specifications?.Artisan?.toLowerCase().includes(art) || p.specifications?.Origin?.toLowerCase().includes(art) || p.description?.toLowerCase().includes(art)
      );
    }
    if (fabric && fabric !== "all") {
      const matLower = fabric.toLowerCase().trim();
      list = list.filter((p) => {
        const hay = `${p.fabric || ""} ${p.name || ""} ${p.weavingTechnique || ""} ${p.specifications?.Weave || ""}`.toLowerCase();
        if (hay.includes(matLower)) return true;
        if (matLower === "tussar") return /tussar|tassar|kosa|ghicha|wild silk/i.test(hay);
        if (matLower === "silk") return /silk|katan|mulberry|tussar|kosa|banarasi|kanjivaram|paithani/i.test(hay);
        if (matLower === "cotton") return /cotton|jamdani|linen|muslin/i.test(hay);
        if (matLower === "georgette") return /georgette|khaddi/i.test(hay);
        if (matLower === "chiffon") return /chiffon/i.test(hay);
        if (matLower === "chanderi") return /chanderi/i.test(hay);
        if (matLower === "organza") return /organza|tissue/i.test(hay);
        return false;
      });
    }
    if (color && color !== "all") {
      const colorKey = color.toLowerCase().trim();
      list = list.filter((p) => {
        const hay = `${p.color || ""} ${p.name || ""}`.toLowerCase();
        if (hay.includes(colorKey)) return true;
        if (colorKey === "red") return /red|maroon|crimson|scarlet|ruby/i.test(hay);
        if (colorKey === "pink") return /pink|rose|blush|rani|magenta/i.test(hay);
        if (colorKey === "blue") return /blue|navy|royal|indigo/i.test(hay);
        if (colorKey === "green") return /green|emerald|olive|mint/i.test(hay);
        if (colorKey === "yellow") return /yellow|mustard|amber/i.test(hay);
        if (colorKey === "white") return /white|ivory|cream|off-white/i.test(hay);
        if (colorKey === "gold") return /gold|zari|metallic/i.test(hay);
        if (colorKey === "purple") return /purple|plum|violet|jamuni|lavender/i.test(hay);
        return false;
      });
    }
    if (occasion && occasion !== "all") {
      list = list.filter((p) => matchesOccasionFilter(p, occasion));
    }
    if (minPrice !== void 0) {
      list = list.filter((p) => p.price >= Number(minPrice));
    }
    if (maxPrice !== void 0) {
      list = list.filter((p) => p.price <= Number(maxPrice));
    }
    if (inStockOnly === "true") {
      list = list.filter((p) => p.stock > 0);
    }
    if (sortBy) {
      switch (sortBy) {
        case "price-asc":
          list.sort((a, b) => a.price - b.price);
          break;
        case "price-desc":
          list.sort((a, b) => b.price - a.price);
          break;
        case "rating":
          list.sort((a, b) => b.rating - a.rating);
          break;
        case "newest":
          list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          break;
        case "popular":
        default:
          list.sort((a, b) => (b.isBestSeller ? 1 : 0) - (a.isBestSeller ? 1 : 0));
          break;
      }
    }
    res.json(list);
  } catch (err) {
    console.error("Products GET error:", err);
    res.status(500).json({ error: "Failed to load products" });
  }
});
router.get("/:slug", async (req, res) => {
  try {
    const { slug } = req.params;
    if (isMongoConnected()) {
      try {
        const isMongoId = slug.match(/^[0-9a-fA-F]{24}$/);
        const query = isMongoId ? { $or: [{ _id: slug }, { slug }, { id: slug }, { sku: slug }] } : { $or: [{ slug }, { id: slug }, { sku: slug }] };
        const [mongoProduct, mongoSaree] = await Promise.all([
          Product.findOne(query).lean(),
          Saree.findOne(query).lean()
        ]);
        const found = mongoProduct || mongoSaree;
        if (found) {
          const prod = {
            ...found,
            id: found.id || found._id?.toString()
          };
          if (!Array.isArray(prod.images) || prod.images.length === 0) {
            prod.images = [prod.image || "/images/hero_banarasi_bridal_1791698980254.jpg"];
          }
          return res.json(prod);
        }
      } catch (e) {
        console.warn("MongoDB single product lookup notice:", e);
      }
    }
    const product = db.products.find((p) => p.slug === slug || p.id === slug || p.sku === slug);
    if (!product) {
      return res.status(404).json({ error: "Product not found" });
    }
    if (!Array.isArray(product.images) || product.images.length === 0) {
      product.images = ["/images/hero_banarasi_bridal_1791698980254.jpg"];
    }
    res.json(product);
  } catch (err) {
    console.error("Get product error:", err);
    res.status(500).json({ error: "Failed to load product" });
  }
});
router.post("/", requireAdmin, async (req, res) => {
  try {
    const data = req.body;
    if (!data.name || !data.price) {
      return res.status(400).json({ error: "Name and price are required" });
    }
    const priceNum = Number(data.price);
    const originalPriceNum = Number(data.originalPrice) || Math.round(priceNum * 1.25);
    const computedDiscount = originalPriceNum > priceNum ? Math.round((originalPriceNum - priceNum) / originalPriceNum * 100) : 0;
    const cleanSpecs = {};
    if (data.specifications && typeof data.specifications === "object") {
      for (const [k, v] of Object.entries(data.specifications)) {
        const key = String(k).trim();
        const val = String(v ?? "").trim();
        if (key && val) cleanSpecs[key] = val;
      }
    }
    const explicitWeight = String(data.weight || cleanSpecs.Weight || "").trim();
    if (explicitWeight && !cleanSpecs.Weight) {
      cleanSpecs.Weight = explicitWeight;
    }
    const newProduct = {
      id: `prod-${Date.now()}`,
      name: data.name,
      slug: data.slug || data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
      price: priceNum,
      originalPrice: originalPriceNum,
      discountPercent: computedDiscount,
      description: data.description || "Authentic handloom saree crafted by master weavers.",
      category: data.category || "banarasi-silk",
      fabric: data.fabric || data.fabricType || "Banarasi Silk",
      color: data.color || "Royal Crimson",
      occasion: data.occasion || "Festive",
      stock: Number(data.stock) >= 0 ? Number(data.stock) : 10,
      sku: data.sku || `SS-WEAVE-${Math.floor(100 + Math.random() * 900)}`,
      images: data.images && data.images.length > 0 ? data.images : [db.products[0]?.images[0] || ""],
      rating: 5,
      reviewsCount: 1,
      isFeatured: Boolean(data.isFeatured),
      isBestSeller: Boolean(data.isBestSeller),
      isNewArrival: true,
      blousePieceIncluded: data.blousePieceIncluded ?? true,
      sareeLength: data.sareeLength || "5.5 meters saree + 0.8 meter blouse",
      weight: explicitWeight || "550 grams",
      careInstructions: data.careInstructions || "Dry clean only. Store in muslin.",
      weavingTechnique: data.weavingTechnique || cleanSpecs.Weave || "Handloom Pitloom",
      artisan: data.artisan || cleanSpecs.Origin || "Maheshram Dewangan Heritage Looms",
      specifications: Object.keys(cleanSpecs).length > 0 ? cleanSpecs : {
        Weave: data.weavingTechnique || "Handloom",
        Origin: data.artisan || "Champa / Varanasi",
        Weight: explicitWeight || "550 grams"
      },
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.products.unshift(newProduct);
    db.save();
    if (isMongoConnected()) {
      try {
        const sareeDoc = {
          name: newProduct.name,
          slug: newProduct.slug,
          description: newProduct.description,
          price: newProduct.price,
          originalPrice: newProduct.originalPrice,
          discountPercent: newProduct.discountPercent,
          fabricType: newProduct.fabric,
          artisan: newProduct.artisan || "Heritage Handloom Guild",
          inventoryStatus: newProduct.stock === 0 ? "OUT_OF_STOCK" : newProduct.stock <= 5 ? "LOW_STOCK" : "IN_STOCK",
          category: newProduct.category,
          color: newProduct.color,
          stock: newProduct.stock,
          sku: newProduct.sku,
          images: newProduct.images,
          silkMarkCertified: true,
          zariType: newProduct.specifications?.Zari || "Tested Pure Gold & Silver Zari",
          blousePieceIncluded: newProduct.blousePieceIncluded,
          sareeLength: newProduct.sareeLength,
          weight: newProduct.weight,
          careInstructions: newProduct.careInstructions,
          specifications: newProduct.specifications
        };
        await Promise.all([
          Saree.findOneAndUpdate({ sku: newProduct.sku }, sareeDoc, { upsert: true }),
          Product.findOneAndUpdate({ sku: newProduct.sku }, newProduct, { upsert: true })
        ]);
        console.log(`\u2705 [MongoDB Atlas] Saree saved to [sarees] collection: ${newProduct.name}`);
      } catch (mongoErr) {
        console.error("MongoDB Saree save notice:", mongoErr);
      }
    }
    res.status(201).json(newProduct);
  } catch (err) {
    console.error("Create product error:", err);
    res.status(500).json({ error: "Failed to create product" });
  }
});
router.put("/:id", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    let index = db.products.findIndex((p) => p.id === id || p.slug === id || p.sku === id);
    let existing = index !== -1 ? db.products[index] : null;
    let mongoDoc = null;
    if (!existing && isMongoConnected()) {
      try {
        const isMongoId = /^[0-9a-fA-F]{24}$/.test(id);
        const query = isMongoId ? { $or: [{ _id: id }, { id }, { slug: id }, { sku: id }] } : { $or: [{ id }, { slug: id }, { sku: id }] };
        const sareeQuery = isMongoId ? { $or: [{ _id: id }, { slug: id }, { sku: id }] } : { $or: [{ slug: id }, { sku: id }] };
        mongoDoc = await Product.findOne(query).lean() || await Saree.findOne(sareeQuery).lean();
        if (mongoDoc) {
          existing = {
            ...mongoDoc,
            id: mongoDoc.id || mongoDoc._id?.toString(),
            fabric: mongoDoc.fabric || mongoDoc.fabricType || "Banarasi Silk"
          };
        }
      } catch (e) {
        console.warn("MongoDB product find notice:", e);
      }
    }
    if (!existing) {
      return res.status(404).json({ error: "Product not found" });
    }
    const body = { ...req.body || {} };
    delete body._id;
    const cleanExisting = { ...existing };
    delete cleanExisting._id;
    const nextPrice = body.price !== void 0 && Number.isFinite(Number(body.price)) ? Number(body.price) : cleanExisting.price;
    const nextOriginalPrice = body.originalPrice !== void 0 && Number.isFinite(Number(body.originalPrice)) ? Number(body.originalPrice) : cleanExisting.originalPrice;
    const nextDiscount = nextOriginalPrice > nextPrice ? Math.round((nextOriginalPrice - nextPrice) / nextOriginalPrice * 100) : 0;
    let nextSpecs = cleanExisting.specifications || {};
    if (body.specifications && typeof body.specifications === "object") {
      const sanitized = {};
      for (const [k, v] of Object.entries(body.specifications)) {
        const key = String(k).trim();
        const val = String(v ?? "").trim();
        if (key && val) sanitized[key] = val;
      }
      nextSpecs = sanitized;
    }
    const nextWeight = String(body.weight || nextSpecs.Weight || cleanExisting.weight || "").trim();
    if (nextWeight) {
      nextSpecs = { ...nextSpecs, Weight: nextWeight };
    }
    const parsedStock = body.stock !== void 0 && Number.isFinite(Number(body.stock)) ? Math.max(0, Math.round(Number(body.stock))) : cleanExisting.stock;
    const preservedId = cleanExisting.id || id;
    const updated = {
      ...cleanExisting,
      ...body,
      id: preservedId,
      // protect id
      price: nextPrice,
      originalPrice: nextOriginalPrice,
      discountPercent: nextDiscount,
      stock: parsedStock,
      weight: nextWeight || cleanExisting.weight,
      specifications: nextSpecs
    };
    if (index !== -1) {
      db.products[index] = updated;
    } else {
      db.products.unshift(updated);
    }
    db.save();
    if (isMongoConnected()) {
      try {
        const sareeDoc = {
          name: updated.name,
          slug: updated.slug,
          description: updated.description,
          price: updated.price,
          originalPrice: updated.originalPrice,
          discountPercent: updated.discountPercent || 0,
          fabricType: updated.fabric || updated.fabricType || "Banarasi Silk",
          artisan: updated.artisan || "Heritage Handloom Guild",
          inventoryStatus: updated.stock === 0 ? "OUT_OF_STOCK" : updated.stock <= 5 ? "LOW_STOCK" : "IN_STOCK",
          category: updated.category,
          color: updated.color,
          stock: updated.stock,
          sku: updated.sku,
          images: updated.images,
          zariType: updated.specifications?.Zari || "Tested Pure Gold & Silver Zari",
          blousePieceIncluded: updated.blousePieceIncluded,
          sareeLength: updated.sareeLength,
          weight: updated.weight,
          careInstructions: updated.careInstructions,
          specifications: updated.specifications
        };
        const mongoProductUpdate = { ...updated };
        delete mongoProductUpdate._id;
        const isMongoId = /^[0-9a-fA-F]{24}$/.test(id);
        const matchOr = [{ id: preservedId }, { sku: cleanExisting.sku || updated.sku }];
        if (isMongoId) matchOr.push({ _id: id });
        const skuValue = String(cleanExisting.sku || updated.sku || "").trim();
        const slugValue = String(cleanExisting.slug || updated.slug || "").trim();
        const sareeMatchOr = [];
        if (isMongoId) sareeMatchOr.push({ _id: id });
        if (skuValue) {
          sareeMatchOr.push({ sku: skuValue });
          const upperSku = skuValue.toUpperCase();
          if (upperSku !== skuValue) sareeMatchOr.push({ sku: upperSku });
        }
        if (slugValue) {
          sareeMatchOr.push({ slug: slugValue });
          const lowerSlug = slugValue.toLowerCase();
          if (lowerSlug !== slugValue) sareeMatchOr.push({ slug: lowerSlug });
        }
        const mongoTasks = [
          Product.findOneAndUpdate({ $or: matchOr }, { $set: mongoProductUpdate }, { upsert: true })
        ];
        if (sareeMatchOr.length > 0) {
          mongoTasks.push(
            Saree.findOneAndUpdate({ $or: sareeMatchOr }, { $set: sareeDoc }, { upsert: true })
          );
        }
        await Promise.all(mongoTasks);
      } catch (e) {
        console.warn("MongoDB update notice:", e);
      }
    }
    res.json(updated);
  } catch (err) {
    console.error("Update product error:", err);
    res.status(500).json({ error: "Failed to update product" });
  }
});
router.delete("/:id", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const target = db.products.find((p) => p.id === id || p.slug === id || p.sku === id);
    const initialLen = db.products.length;
    db.products = db.products.filter((p) => p.id !== id && p.slug !== id && p.sku !== id);
    const removedFromLocal = db.products.length < initialLen;
    if (removedFromLocal) {
      db.save();
    }
    let removedFromMongo = false;
    if (isMongoConnected()) {
      try {
        const isMongoId = /^[0-9a-fA-F]{24}$/.test(id);
        const orClauses = [{ id }, { slug: id }, { sku: id }];
        if (isMongoId) orClauses.push({ _id: id });
        if (target?.sku) orClauses.push({ sku: target.sku });
        const query = { $or: orClauses };
        const [sRes, pRes] = await Promise.all([
          Saree.deleteOne(query),
          Product.deleteOne(query)
        ]);
        removedFromMongo = Boolean((sRes?.deletedCount || 0) > 0 || (pRes?.deletedCount || 0) > 0);
      } catch (e) {
        console.warn("MongoDB delete notice:", e);
      }
    }
    if (!removedFromLocal && !removedFromMongo) {
      return res.status(404).json({ error: "Product not found" });
    }
    res.json({ success: true, message: "Product deleted from catalogue and MongoDB" });
  } catch (err) {
    console.error("Delete product error:", err);
    res.status(500).json({ error: "Failed to delete product" });
  }
});
var products_default = router;
export {
  products_default as default
};
