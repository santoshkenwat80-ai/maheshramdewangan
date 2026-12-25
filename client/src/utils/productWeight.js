function getProductWeight(product) {
  if (!product) return "~550 grams";
  const explicit = product.weight?.trim() || product.specifications?.Weight?.trim() || product.specifications?.weight?.trim();
  if (explicit) return explicit;
  const fabricHay = `${product.fabric || ""} ${product.fabricType || ""} ${product.name || ""}`.toLowerCase();
  if (fabricHay.includes("kanjivaram") || fabricHay.includes("kanchipuram")) return "~780 grams";
  if (fabricHay.includes("banarasi") || fabricHay.includes("katan")) return "~720 grams";
  if (fabricHay.includes("kosa") || fabricHay.includes("tussar") || fabricHay.includes("ghicha")) return "~520 grams";
  if (fabricHay.includes("chanderi") || fabricHay.includes("organza") || fabricHay.includes("chiffon")) return "~420 grams";
  if (fabricHay.includes("georgette")) return "~580 grams";
  if (fabricHay.includes("cotton")) return "~460 grams";
  return "~550 grams";
}
export {
  getProductWeight
};
