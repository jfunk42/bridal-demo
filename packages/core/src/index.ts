export * from "./purchasing.ts";
export * from "./special-order-fixtures.ts";

export const API_BASE = "http://localhost:4100";
export const API_PATH = "/wp-json/bridal/v1";
export const silhouettes = ["A-line", "Fit & flare", "Ball gown", "Sheath"] as const;
export const fabrics = ["Satin", "Lace", "Tulle", "Crepe", "Mikado", "Chiffon"] as const;
export const storefronts = ["remix", "nuxt", "next"] as const;

export function storefrontLinks(publicDemo = false) {
  return publicDemo
    ? { remix: "/bridal/remix/", nuxt: "/bridal/nuxt/", next: "/bridal/next/", studio: "/bridal/next/admin/" }
    : { remix: "http://localhost:3000", nuxt: "http://localhost:3001", next: "http://localhost:3002", studio: "http://localhost:3002/admin" };
}

export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  compareAt: number | null;
  silhouette: (typeof silhouettes)[number];
  fabric: string;
  trim: string;
  sizes: string[];
  colors: string[];
  stock: number;
  readyToShip: boolean;
  featured: boolean;
  published: boolean;
  art: number;
  inventoryVersion?: number;
  retailerId?: string;
  sample?: boolean;
  showroom?: Showroom;
}

export interface Showroom {
  id: number;
  locationId?: number;
  version?: number;
  retailerId: string;
  name: string;
  address1: string;
  address2: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  latitude: number | null;
  longitude: number | null;
  timeZoneId: string;
}

export interface LocationMatch {
  latitude: number;
  longitude: number;
  formattedAddress: string;
}

export function findNearbyGowns(products: Product[], origin: { latitude: number; longitude: number }, radiusKm: number) {
  if (!Number.isFinite(origin.latitude) || Math.abs(origin.latitude) > 90 ||
      !Number.isFinite(origin.longitude) || Math.abs(origin.longitude) > 180 ||
      !Number.isFinite(radiusKm) || radiusKm <= 0) throw new Error("Enter valid coordinates and a positive radius.");
  const radians = (degrees: number) => degrees * Math.PI / 180;
  return products.flatMap(product => {
    const location = product.showroom;
    if (!product.published || product.sample !== true || product.stock <= 0 || !location ||
        location.latitude === null || location.longitude === null) return [];
    const a = Math.sin(radians(location.latitude - origin.latitude) / 2) ** 2 +
      Math.cos(radians(origin.latitude)) * Math.cos(radians(location.latitude)) *
      Math.sin(radians(location.longitude - origin.longitude) / 2) ** 2;
    const distanceKm = 6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
    return distanceKm <= radiusKm ? [{ ...product, distanceKm }] : [];
  }).sort((a, b) => a.distanceKm - b.distanceKm || a.name.localeCompare(b.name));
}

export interface Settings {
  announcement: string;
  shippingDays: number;
  collectionTitle: string;
}

export interface Catalog {
  products: Product[];
  settings: Settings;
}

export interface CartItem {
  productId: string;
  size: string;
  color: string;
  quantity: number;
}

export interface Order {
  id: string;
  createdAt: string;
  storefront: (typeof storefronts)[number];
  status: "new" | "confirmed" | "fulfilled" | "cancelled";
  total: number;
  inventoryReserved: false;
  items: (CartItem & { name: string; price: number })[];
}

export interface Filters {
  search: string;
  silhouette: Product["silhouette"][];
  fabric: string;
  maxPrice: number;
  readyOnly: boolean;
  favoritesOnly: boolean;
  sort: string;
}

export const defaultFilters: Filters = {
  search: "", silhouette: [], fabric: "", maxPrice: 300000,
  readyOnly: true, favoritesOnly: false, sort: "featured"
};

export function filterProducts(products: Product[], filters: Filters, favorites: string[] = []) {
  const search = filters.search.trim().toLowerCase();
  return products.filter(product =>
    product.published &&
    (!search || `${product.name} ${product.description} ${product.fabric} ${product.colors.join(" ")} ${product.trim}`.toLowerCase().includes(search)) &&
    (!filters.silhouette.length || filters.silhouette.includes(product.silhouette)) &&
    (!filters.fabric || product.fabric === filters.fabric) &&
    product.price <= filters.maxPrice &&
    (!filters.readyOnly || (product.readyToShip && product.stock > 0)) &&
    (!filters.favoritesOnly || favorites.includes(product.id))
  ).sort((a, b) => {
    if (filters.sort === "price-asc") return a.price - b.price;
    if (filters.sort === "price-desc") return b.price - a.price;
    if (filters.sort === "name") return a.name.localeCompare(b.name);
    return Number(b.featured) - Number(a.featured) || a.art - b.art;
  });
}

export const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(cents / 100);

export const productImage = (product: Product, base = API_BASE) => `${base}/media/${product.id}.svg`;

export async function api<T>(path: string, options: RequestInit = {}, base = API_BASE): Promise<T> {
  const response = await fetch(`${base}${API_PATH}${path}`, {
    ...options,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...options.headers }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(body?.error || `Request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

export const initialSettings: Settings = {
  announcement: "Your next chapter, a little sooner. Complimentary shipping on every gown.",
  shippingDays: 7,
  collectionTitle: "Ready for your forever"
};

export const seedProducts: Product[] = [
  { id: "p-alba", name: "Alba", silhouette: "A-line", fabric: "Satin", price: 129000, compareAt: 149000, art: 0, featured: true, stock: 12, description: "Clean lines, a softly draped neckline, and a sweeping satin skirt. A modern classic for an unforgettable entrance." },
  { id: "p-celeste", name: "Celeste", silhouette: "Fit & flare", fabric: "Lace", price: 168000, compareAt: null, art: 1, featured: true, stock: 8, description: "Botanical lace traces an elegant fitted silhouette, opening into a soft, romantic train." },
  { id: "p-margot", name: "Margot", silhouette: "Ball gown", fabric: "Mikado", price: 189000, compareAt: null, art: 2, featured: true, stock: 5, description: "Sculptural mikado, a perfectly shaped bodice, and a generous skirt made for a grand celebration." },
  { id: "p-junie", name: "Junie", silhouette: "Sheath", fabric: "Crepe", price: 98000, compareAt: 119000, art: 3, featured: false, stock: 16, description: "An understated crepe column with delicate straps and beautiful movement. Effortless from ceremony to last dance." },
  { id: "p-flora", name: "Flora", silhouette: "A-line", fabric: "Tulle", price: 145000, compareAt: null, art: 4, featured: false, stock: 9, description: "Airy layers of tulle and scattered floral embroidery bring a little garden magic to your day." },
  { id: "p-odette", name: "Odette", silhouette: "Fit & flare", fabric: "Satin", price: 156000, compareAt: null, art: 5, featured: false, stock: 7, description: "Fluid satin, an open neckline, and a gently flared hem. Thoughtfully made for a city celebration." },
  { id: "p-iris", name: "Iris", silhouette: "A-line", fabric: "Chiffon", price: 112000, compareAt: null, art: 6, featured: false, stock: 11, description: "Whisper-light chiffon and soft draping for sunlit vows, seaside promises, and everything after." },
  { id: "p-seren", name: "Seren", silhouette: "Ball gown", fabric: "Tulle", price: 215000, compareAt: 239000, art: 7, featured: false, stock: 4, description: "A luminous tulle skirt meets a beautifully structured bodice. A little drama, entirely your own." }
].map(product => ({
  ...product,
  silhouette: product.silhouette as Product["silhouette"],
  fabric: product.fabric as Product["fabric"],
  sizes: ["0", "2", "4", "6", "8", "10", "12", "14", "16", "18", "20", "22", "24", "26", "28"],
  colors: ["Ivory", "Champagne", "Pearl"],
  trim: "",
  readyToShip: true,
  published: true
}));
