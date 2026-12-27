import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const products = sqliteTable("products", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  price: integer("price").notNull(),
  comparePrice: integer("compare_price"),
  colors: text("colors").notNull(),
  fabric: text("fabric").notNull(),
  description: text("description").notNull(),
  stock: text("stock").notNull(),
  imageKey: text("image_key").notNull(),
  active: integer("active").notNull().default(1),
  sort: integer("sort").notNull().default(0),
});

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderNo: text("order_no").notNull().unique(),
  customerName: text("customer_name").notNull(),
  phone: text("phone").notNull(),
  district: text("district").notNull(),
  area: text("area").notNull(),
  address: text("address").notNull(),
  items: text("items").notNull(),
  subtotal: integer("subtotal").notNull(),
  discount: integer("discount").notNull().default(0),
  deliveryCharge: integer("delivery_charge").notNull(),
  total: integer("total").notNull(),
  advanceAmount: integer("advance_amount").notNull().default(0),
  advanceTrxid: text("advance_trxid"),
  coupon: text("coupon"),
  status: text("status", {
    enum: ["new", "confirmed", "shipped", "delivered", "returned", "cancelled"],
  })
    .notNull()
    .default("new"),
  riskFlags: text("risk_flags").notNull().default("[]"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const incompleteCheckouts = sqliteTable("incomplete_checkouts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionKey: text("session_key").notNull().unique(),
  customerName: text("customer_name").notNull().default(""),
  phone: text("phone").notNull(),
  district: text("district").notNull().default(""),
  area: text("area").notNull().default(""),
  address: text("address").notNull().default(""),
  cartSummary: text("cart_summary").notNull().default(""),
  cartTotal: integer("cart_total").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const messages = sqliteTable("messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  message: text("message").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
