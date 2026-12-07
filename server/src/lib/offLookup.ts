import { randomUUID } from "node:crypto";
import { prisma } from "./prisma.js";
import { parseOffRow } from "./foodImport/off.js";

const API_BASE = () => (process.env.OFF_API_BASE ?? "https://world.openfoodfacts.org").replace(/\/+$/, "");
const FIELDS = "code,product_name,product_name_en,brands,categories,serving_quantity,unique_scans_n,nutriments";

export class LookupError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// A scanner may read a UPC-A (12 digits) where Open Food Facts stores the 13-digit EAN with a leading 0
export function barcodeCandidates(code: string): string[] {
  const list = [code];
  if (code.length === 12) list.push(`0${code}`);
  if (code.length === 13 && code.startsWith("0")) list.push(code.slice(1));
  return list;
}

const text = (value: unknown): string | undefined => (typeof value === "string" || typeof value === "number" ? String(value) : undefined);

// Ask Open Food Facts about one barcode and keep the product in our own database for next time
export async function fetchFromOpenFoodFacts(code: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  let body: { status?: number; product?: Record<string, unknown> };
  try {
    const response = await fetch(`${API_BASE()}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`, {
      headers: { "User-Agent": "Repsy-FYP/1.0 (student project; nutrition tracker)", Accept: "application/json" },
      signal: controller.signal,
    });
    if (response.status === 404) throw new LookupError("Product not found", 404);
    if (!response.ok) throw new LookupError("Open Food Facts is not answering right now. Try again later.", 502);
    body = (await response.json()) as typeof body;
  } catch (error) {
    if (error instanceof LookupError) throw error;
    throw new LookupError("Could not reach Open Food Facts. Check your connection and try again.", 502);
  } finally {
    clearTimeout(timer);
  }

  const product = body.product;
  if (!product || body.status === 0) throw new LookupError("Product not found", 404);

  // Same column names as the Open Food Facts CSV, so the importer's checks apply here too
  const n = (product.nutriments ?? {}) as Record<string, unknown>;
  const kj = Number(n["energy_100g"]);
  const kcalDirect = text(n["energy-kcal_100g"]);
  const row: Record<string, string | undefined> = {
    code: text(product.code) ?? code,
    product_name: text(product.product_name) || text(product.product_name_en),
    brands: text(product.brands),
    categories_en: text(product.categories),
    serving_quantity: text(product.serving_quantity),
    unique_scans_n: "0",
    "energy-kcal_100g": kcalDirect ?? (Number.isFinite(kj) && kj > 0 ? String(Math.round((kj / 4.184) * 10) / 10) : undefined),
    proteins_100g: text(n["proteins_100g"]),
    carbohydrates_100g: text(n["carbohydrates_100g"]),
    fat_100g: text(n["fat_100g"]),
    fiber_100g: text(n["fiber_100g"]),
    sugars_100g: text(n["sugars_100g"]),
    "saturated-fat_100g": text(n["saturated-fat_100g"]),
    sodium_100g: text(n["sodium_100g"]),
    salt_100g: text(n["salt_100g"]),
  };
  const parsed = parseOffRow(row, { minScans: 0, latinOnly: false });
  if (!parsed.food) {
    throw new LookupError(
      parsed.skip === "noName" ? "Product not found" : "This product has no usable nutrition data on Open Food Facts. You can create it as your own food.",
      404,
    );
  }
  const { key: _key, portions, ...food } = parsed.food;

  const existing = await prisma.food.findUnique({ where: { source_sourceId: { source: "OPEN_FOOD_FACTS", sourceId: food.sourceId } }, select: { id: true } });
  if (existing) return existing.id;
  try {
    const created = await prisma.food.create({
      data: { id: randomUUID(), ...food, portions: { create: portions.map((p, seq) => ({ label: p.label, grams: p.grams, seq })) } },
      select: { id: true },
    });
    return created.id;
  } catch {
    // two people scanned the same new product at once: use the one that won
    const winner = await prisma.food.findUnique({ where: { source_sourceId: { source: "OPEN_FOOD_FACTS", sourceId: food.sourceId } }, select: { id: true } });
    if (winner) return winner.id;
    throw new LookupError("Could not save that product", 500);
  }
}