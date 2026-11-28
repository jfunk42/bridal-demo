import { z } from "zod";
import { fabrics, silhouettes, storefronts } from "@bridal-demo/core";

export class InputError extends Error {
  status = 400;
}

export const productSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().min(10).max(1500),
  price: z.number().int().min(100).max(10000000),
  compareAt: z.number().int().min(100).max(10000000).nullable(),
  silhouette: z.enum(silhouettes), fabric: z.enum(fabrics),
  sizes: z.array(z.string().trim().min(1).max(10)).min(1).max(30),
  colors: z.array(z.string().trim().min(1).max(30)).min(1).max(12),
  stock: z.number().int().min(0).max(10000),
  readyToShip: z.boolean(), featured: z.boolean(), published: z.boolean(),
  art: z.number().int().min(0).max(7)
}).strict();

export const settingsSchema = z.object({
  announcement: z.string().trim().min(1).max(180),
  shippingDays: z.number().int().min(1).max(90),
  collectionTitle: z.string().trim().min(1).max(80)
}).strict();

export const orderSchema = z.object({
  storefront: z.enum(storefronts),
  items: z.array(z.object({
    productId: z.string().max(80), size: z.string().max(10), color: z.string().max(30),
    quantity: z.number().int().min(1).max(5)
  }).strict()).min(1).max(20)
}).strict();

export const productUpdateSchema = productSchema.partial().extend({
  inventoryVersion: z.number().int().positive().optional()
});
export const orderStatusSchema = z.object({
  status: z.enum(["new", "confirmed", "fulfilled", "cancelled"])
}).strict();
export const loginSchema = z.object({ password: z.string().max(256) }).strict();
