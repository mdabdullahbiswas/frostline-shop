import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const phoneRe = /^01[3-9]\d{8}$/;
const statusEnum = z.enum(["new", "confirmed", "shipped", "delivered", "returned", "cancelled"]);

const productOut = z.object({
  id: z.number(),
  slug: z.string(),
  name: z.string(),
  category: z.string(),
  price: z.number(),
  comparePrice: z.number().nullable(),
  colors: z.array(z.string()),
  fabric: z.string(),
  description: z.string(),
  stock: z.record(z.string(), z.number()),
  imageKey: z.string(),
  active: z.boolean(),
});

const orderItemOut = z.object({
  productId: z.number(),
  name: z.string(),
  size: z.string(),
  color: z.string(),
  qty: z.number(),
  price: z.number(),
});

const orderOut = z.object({
  id: z.number(),
  orderNo: z.string(),
  customerName: z.string(),
  phone: z.string(),
  district: z.string(),
  area: z.string(),
  address: z.string(),
  items: z.array(orderItemOut),
  subtotal: z.number(),
  discount: z.number(),
  deliveryCharge: z.number(),
  total: z.number(),
  advanceAmount: z.number(),
  advanceTrxid: z.string().nullable(),
  coupon: z.string().nullable(),
  status: statusEnum,
  riskFlags: z.array(z.string()),
  createdAt: z.string(),
});

const settingsOut = z.object({
  deliveryInside: z.number(),
  deliveryOutside: z.number(),
  advanceOutside: z.boolean(),
  freeDeliveryThreshold: z.number(),
});

type Settings = z.infer<typeof settingsOut>;

async function loadSettings(ctx: Ctx): Promise<Settings> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.settings);
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    deliveryInside: Number(map.get("delivery_inside") ?? 70),
    deliveryOutside: Number(map.get("delivery_outside") ?? 130),
    advanceOutside: (map.get("advance_outside") ?? "1") === "1",
    freeDeliveryThreshold: Number(map.get("free_delivery_threshold") ?? 2000),
  };
}

function isOwner(ctx: Ctx): boolean {
  return ctx.viewer?.isOwner === true;
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toProduct(row: typeof schema.products.$inferSelect) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    price: row.price,
    comparePrice: row.comparePrice,
    colors: parseJson<string[]>(row.colors, []),
    fabric: row.fabric,
    description: row.description,
    stock: parseJson<Record<string, number>>(row.stock, {}),
    imageKey: row.imageKey,
    active: row.active === 1,
  };
}

function toOrder(row: typeof schema.orders.$inferSelect) {
  return {
    id: row.id,
    orderNo: row.orderNo,
    customerName: row.customerName,
    phone: row.phone,
    district: row.district,
    area: row.area,
    address: row.address,
    items: parseJson<z.infer<typeof orderItemOut>[]>(row.items, []),
    subtotal: row.subtotal,
    discount: row.discount,
    deliveryCharge: row.deliveryCharge,
    total: row.total,
    advanceAmount: row.advanceAmount,
    advanceTrxid: row.advanceTrxid,
    coupon: row.coupon,
    status: row.status,
    riskFlags: parseJson<string[]>(row.riskFlags, []),
    createdAt: row.createdAt.toISOString(),
  };
}

function riskFlagsFor(args: {
  phone: string;
  address: string;
  area: string;
  repeatCount: number;
  advanceTrxid: string | null;
  advanceExpected: boolean;
}): string[] {
  const flags: string[] = [];
  const digits = args.phone.slice(3);
  if (/^(\d)\1{7}$/.test(digits) || digits === "12345678" || digits === "87654321") {
    flags.push("সন্দেহজনক মোবাইল নম্বর (একই সংখ্যার পুনরাবৃত্তি)");
  }
  if (args.repeatCount >= 2) {
    flags.push(`একই নম্বরে আগেও ${args.repeatCount}টি অর্ডার আছে`);
  }
  if (args.address.trim().length < 15 || args.area.trim().length < 3) {
    flags.push("ঠিকানা অসম্পূর্ণ মনে হচ্ছে");
  }
  if (args.advanceExpected && (!args.advanceTrxid || args.advanceTrxid.trim().length < 8)) {
    flags.push("বিকাশ অগ্রিমের TrxID দেওয়া হয়নি বা ছোট");
  }
  return flags;
}

const CATALOG_PRODUCTS = [
  { slug: "hoodie-black", name: "কালো প্রিমিয়াম হুডি", category: "হুডি", price: 1250, comparePrice: 1590, colors: ["কালো", "চারকোল", "নেভি"], fabric: "400 GSM কটন ফ্লিস, ভেতরে ব্রাশড", description: "মোটা ফ্লিস কাপড়, ক্যাঙ্গারু পকেট আর রিবড কাফ — ঢাকার শীতের জন্য একদম ঠিকঠাক ওজন।", stock: { M: 14, L: 9, XL: 3, XXL: 0 }, imageKey: "hoodie-black" },
  { slug: "hoodie-olive", name: "অলিভ ওভারসাইজ হুডি", category: "হুডি", price: 1150, comparePrice: 1450, colors: ["অলিভ", "খাকি", "কালো"], fabric: "380 GSM কটন ফ্লিস", description: "ঢিলেঢালা ফিট, ড্রপ শোল্ডার — জিন্স বা কার্গোর সঙ্গে সহজে মানিয়ে যায়।", stock: { M: 11, L: 12, XL: 6, XXL: 2 }, imageKey: "hoodie-olive" },
  { slug: "hoodie-navy-zip", name: "নেভি জিপার হুডি", category: "হুডি", price: 1350, comparePrice: null, colors: ["নেভি", "কালো", "ধূসর"], fabric: "360 GSM ফ্রেঞ্চ টেরি, YKK জিপার", description: "সামনে পুরো জিপার, দুই পাশে পকেট — অফিস বা ক্লাসে যাওয়ার পথে হালকা শীতে সেরা।", stock: { M: 8, L: 10, XL: 5, XXL: 4 }, imageKey: "hoodie-navy-zip" },
  { slug: "jacket-puffer-black", name: "কালো পাফার জ্যাকেট", category: "জ্যাকেট", price: 2450, comparePrice: 2990, colors: ["কালো", "নেভি"], fabric: "প্যাডেড পলিয়েস্টার, পানি-প্রতিরোধী শেল", description: "হালকা কিন্তু প্রচণ্ড গরম — উত্তরাঞ্চলের কনকনে শীতেও চলবে। ভাঁজ করে ব্যাগে রাখা যায়।", stock: { M: 6, L: 4, XL: 2, XXL: 1 }, imageKey: "jacket-puffer-black" },
  { slug: "jacket-parka-blue", name: "নীল পারকা জ্যাকেট", category: "জ্যাকেট", price: 2250, comparePrice: 2690, colors: ["রয়্যাল ব্লু", "কালো"], fabric: "প্যাডেড শেল, ফ্লিস-লাইনড কলার", description: "লম্বা কাট, বড় পকেট আর উঁচু কলার — বাতাস ঢোকার কোনো সুযোগ নেই।", stock: { M: 5, L: 7, XL: 3, XXL: 0 }, imageKey: "jacket-parka-blue" },
  { slug: "jacket-bomber-olive", name: "অলিভ বোমার জ্যাকেট", category: "জ্যাকেট", price: 1950, comparePrice: null, colors: ["অলিভ", "কালো", "খাকি"], fabric: "কটন টুইল, কুইল্টেড লাইনিং", description: "ক্লাসিক বোমার লুক, ভেতরে নরম কুইল্টিং — স্টাইল আর গরম দুটোই।", stock: { M: 9, L: 8, XL: 4, XXL: 3 }, imageKey: "jacket-bomber-olive" },
  { slug: "sweatshirt-maroon", name: "মেরুন সোয়েটশার্ট", category: "সোয়েটশার্ট", price: 950, comparePrice: 1190, colors: ["মেরুন", "কালো", "নেভি"], fabric: "320 GSM কটন ফ্লিস", description: "রাউন্ড নেক, নরম ভেতর — প্রতিদিনের ব্যবহারের জন্য আরামদায়ক।", stock: { M: 16, L: 13, XL: 7, XXL: 5 }, imageKey: "sweatshirt-maroon" },
  { slug: "sweatshirt-charcoal", name: "চারকোল সোয়েটশার্ট", category: "সোয়েটশার্ট", price: 890, comparePrice: null, colors: ["চারকোল", "ধূসর", "কালো"], fabric: "300 GSM কটন ব্লেন্ড", description: "হালকা শীতে টি-শার্টের ওপরে পরার জন্য পারফেক্ট লেয়ার।", stock: { M: 18, L: 2, XL: 9, XXL: 6 }, imageKey: "sweatshirt-charcoal" },
  { slug: "sweater-navy", name: "নেভি নিট সোয়েটার", category: "সোয়েটার", price: 1450, comparePrice: 1750, colors: ["নেভি", "কালো", "মেরুন"], fabric: "অ্যাক্রিলিক-উল ব্লেন্ড নিট", description: "স্মার্ট ফিট, অফিস বা অনুষ্ঠানে শার্টের ওপরে দারুণ মানায়।", stock: { M: 7, L: 6, XL: 3, XXL: 2 }, imageKey: "sweater-navy" },
  { slug: "sweater-cream", name: "ক্রিম কেবল-নিট সোয়েটার", category: "সোয়েটার", price: 1550, comparePrice: null, colors: ["ক্রিম", "বেজ", "ধূসর"], fabric: "কেবল-নিট অ্যাক্রিলিক, নরম হাতল", description: "প্রিমিয়াম কেবল বুনন — ছবিতে যেমন, হাতে নিলে আরও ভালো লাগবে।", stock: { M: 5, L: 4, XL: 2, XXL: 0 }, imageKey: "sweater-cream" },
  { slug: "sweater-turtleneck-grey", name: "ধূসর টার্টলনেক সোয়েটার", category: "সোয়েটার", price: 1250, comparePrice: 1490, colors: ["ধূসর", "কালো", "নেভি"], fabric: "রিবড নিট, স্ট্রেচ ফিট", description: "গলা ঢাকা টার্টলনেক — মাফলার ছাড়াই গলা গরম থাকবে।", stock: { M: 10, L: 9, XL: 5, XXL: 3 }, imageKey: "sweater-turtleneck-grey" },
  { slug: "jacket-denim", name: "ডেনিম ট্রাকার জ্যাকেট", category: "জ্যাকেট", price: 1850, comparePrice: 2190, colors: ["ইন্ডিগো ব্লু", "কালো"], fabric: "12 oz ডেনিম, মেটাল বোতাম", description: "শক্তপোক্ত ডেনিম, বুকের পকেটসহ ক্লাসিক ট্রাকার কাট — বছর বছর চলবে।", stock: { M: 8, L: 6, XL: 4, XXL: 2 }, imageKey: "jacket-denim" },
];

export const Actions = {
  getShop: defineAction({
    description: "Returns the shop's active products and delivery settings for the storefront.",
    request: z.object({}),
    response: z.object({ products: z.array(productOut), settings: settingsOut }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.products).orderBy(asc(schema.products.sort));
      return { products: rows.map(toProduct), settings: await loadSettings(ctx) };
    },
  }),

  placeOrder: defineAction({
    description: "Places a cash-on-delivery order, computes charges server-side, flags fake-order risk, and returns the order number.",
    request: z.object({
      customerName: z.string().trim().min(2).max(80),
      phone: z.string().trim().regex(phoneRe, "সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন"),
      district: z.string().trim().min(1).max(60),
      area: z.string().trim().min(2).max(80),
      address: z.string().trim().min(8).max(300),
      items: z
        .array(
          z.object({
            productId: z.number().int().positive(),
            size: z.string().min(1).max(10),
            color: z.string().min(1).max(40),
            qty: z.number().int().min(1).max(10),
          }),
        )
        .min(1)
        .max(20),
      coupon: z.string().trim().max(30).optional(),
      advanceTrxid: z.string().trim().max(30).optional(),
      sessionKey: z.string().max(80).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      orderNo: z.string().nullable(),
      total: z.number(),
      deliveryCharge: z.number(),
      discount: z.number(),
      error: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const settings = await loadSettings(ctx);
      const productRows = await db.select().from(schema.products);
      const byId = new Map(productRows.map((p) => [p.id, p]));
      const items: z.infer<typeof orderItemOut>[] = [];
      let subtotal = 0;
      for (const item of args.items) {
        const product = byId.get(item.productId);
        if (!product || product.active !== 1) {
          return { ok: false, orderNo: null, total: 0, deliveryCharge: 0, discount: 0, error: "কার্টের একটি প্রোডাক্ট এখন পাওয়া যাচ্ছে না।" };
        }
        const stock = parseJson<Record<string, number>>(product.stock, {});
        if ((stock[item.size] ?? 0) < item.qty) {
          return { ok: false, orderNo: null, total: 0, deliveryCharge: 0, discount: 0, error: `${product.name} (${item.size}) স্টকে যথেষ্ট নেই।` };
        }
        items.push({ productId: product.id, name: product.name, size: item.size, color: item.color, qty: item.qty, price: product.price });
        subtotal += product.price * item.qty;
      }
      const coupon = (args.coupon ?? "").toUpperCase();
      const discount = coupon === "WINTER10" ? Math.round(subtotal * 0.1) : 0;
      const insideDhaka = args.district === "ঢাকা";
      let deliveryCharge = insideDhaka ? settings.deliveryInside : settings.deliveryOutside;
      if (coupon === "SHIPFREE" || subtotal - discount >= settings.freeDeliveryThreshold) deliveryCharge = 0;
      const total = subtotal - discount + deliveryCharge;
      const advanceExpected = !insideDhaka && settings.advanceOutside && deliveryCharge > 0;
      const advanceAmount = advanceExpected ? deliveryCharge : 0;

      const previous = await db.select().from(schema.orders).where(eq(schema.orders.phone, args.phone));
      const flags = riskFlagsFor({
        phone: args.phone,
        address: args.address,
        area: args.area,
        repeatCount: previous.length,
        advanceTrxid: args.advanceTrxid ?? null,
        advanceExpected,
      });

      const now = new Date();
      const orderNo = `FL${now.getFullYear().toString().slice(2)}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${Math.floor(1000 + Math.random() * 9000)}`;
      await db.insert(schema.orders).values({
        orderNo,
        customerName: args.customerName,
        phone: args.phone,
        district: args.district,
        area: args.area,
        address: args.address,
        items: JSON.stringify(items),
        subtotal,
        discount,
        deliveryCharge,
        total,
        advanceAmount,
        advanceTrxid: args.advanceTrxid?.trim() ? args.advanceTrxid.trim() : null,
        coupon: coupon || null,
        status: "new",
        riskFlags: JSON.stringify(flags),
        createdAt: now,
        updatedAt: now,
      });
      // Decrement stock
      for (const item of args.items) {
        const product = byId.get(item.productId);
        if (!product) continue;
        const stock = parseJson<Record<string, number>>(product.stock, {});
        stock[item.size] = Math.max(0, (stock[item.size] ?? 0) - item.qty);
        product.stock = JSON.stringify(stock);
        await db.update(schema.products).set({ stock: product.stock }).where(eq(schema.products.id, product.id));
      }
      if (args.sessionKey) {
        await db.delete(schema.incompleteCheckouts).where(eq(schema.incompleteCheckouts.sessionKey, args.sessionKey));
      }
      ctx.invalidateQueries();
      return { ok: true, orderNo, total, deliveryCharge, discount, error: null };
    },
  }),

  trackOrder: defineAction({
    description: "Looks up an order by order number and mobile number for buyer tracking.",
    request: z.object({
      orderNo: z.string().trim().min(3).max(30),
      phone: z.string().trim().regex(phoneRe, "সঠিক মোবাইল নম্বর দিন"),
    }),
    response: z.object({ found: z.boolean(), order: orderOut.nullable() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.orderNo, args.orderNo.toUpperCase()));
      const row = rows[0];
      if (!row || row.phone !== args.phone) return { found: false, order: null };
      return { found: true, order: toOrder(row) };
    },
  }),

  saveIncomplete: defineAction({
    description: "Saves an unfinished checkout (mobile entered, order not completed) so the owner can follow up.",
    request: z.object({
      sessionKey: z.string().min(4).max(80),
      customerName: z.string().max(80).default(""),
      phone: z.string().trim().regex(phoneRe),
      district: z.string().max(60).default(""),
      area: z.string().max(80).default(""),
      address: z.string().max(300).default(""),
      cartSummary: z.string().max(500).default(""),
      cartTotal: z.number().int().min(0).max(1000000).default(0),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = new Date();
      const existing = await db
        .select()
        .from(schema.incompleteCheckouts)
        .where(eq(schema.incompleteCheckouts.sessionKey, args.sessionKey));
      const values = {
        customerName: args.customerName,
        phone: args.phone,
        district: args.district,
        area: args.area,
        address: args.address,
        cartSummary: args.cartSummary,
        cartTotal: args.cartTotal,
        updatedAt: now,
      };
      if (existing[0]) {
        await db.update(schema.incompleteCheckouts).set(values).where(eq(schema.incompleteCheckouts.id, existing[0].id));
      } else {
        await db.insert(schema.incompleteCheckouts).values({ sessionKey: args.sessionKey, createdAt: now, ...values });
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  submitMessage: defineAction({
    description: "Records a customer contact or newsletter message for the shop owner.",
    request: z.object({
      name: z.string().trim().min(2).max(80),
      phone: z.string().trim().regex(phoneRe, "সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন"),
      message: z.string().trim().min(2).max(1000),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.insert(schema.messages).values({ ...args, createdAt: new Date() });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminData: defineAction({
    description: "Returns owner admin data: orders, incomplete checkouts, messages, products, settings, and dashboard stats. Customer records are owner-only.",
    request: z.object({}),
    response: z.object({
      readOnly: z.boolean(),
      orders: z.array(orderOut),
      incomplete: z.array(
        z.object({
          id: z.number(),
          customerName: z.string(),
          phone: z.string(),
          district: z.string(),
          area: z.string(),
          address: z.string(),
          cartSummary: z.string(),
          cartTotal: z.number(),
          updatedAt: z.string(),
        }),
      ),
      messages: z.array(
        z.object({ id: z.number(), name: z.string(), phone: z.string(), message: z.string(), createdAt: z.string() }),
      ),
      products: z.array(productOut),
      settings: settingsOut,
      stats: z.object({
        todayOrders: z.number(),
        todaySales: z.number(),
        totalOrders: z.number(),
        returns: z.number(),
        lowStock: z.array(z.object({ name: z.string(), size: z.string(), left: z.number() })),
      }),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const owner = isOwner(ctx);
      const allOrders = await db.select().from(schema.orders).orderBy(desc(schema.orders.id)).limit(200);
      // Customer records are visible to the shop owner only.
      const orderRows = owner ? allOrders : [];
      const incompleteRows = owner
        ? await db.select().from(schema.incompleteCheckouts).orderBy(desc(schema.incompleteCheckouts.updatedAt)).limit(100)
        : [];
      const messageRows = owner ? await db.select().from(schema.messages).orderBy(desc(schema.messages.id)).limit(100) : [];
      const productRows = await db.select().from(schema.products).orderBy(asc(schema.products.sort));

      const dhakaToday = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
      const isToday = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" }) === dhakaToday;
      const today = orderRows.filter((o) => isToday(o.createdAt));
      const lowStock: { name: string; size: string; left: number }[] = [];
      for (const p of productRows) {
        const stock = parseJson<Record<string, number>>(p.stock, {});
        for (const [size, left] of Object.entries(stock)) {
          if (left <= 3) lowStock.push({ name: p.name, size, left });
        }
      }
      return {
        readOnly: !owner,
        orders: orderRows.map(toOrder),
        incomplete: incompleteRows.map((r) => ({
          id: r.id,
          customerName: r.customerName,
          phone: r.phone,
          district: r.district,
          area: r.area,
          address: r.address,
          cartSummary: r.cartSummary,
          cartTotal: r.cartTotal,
          updatedAt: r.updatedAt.toISOString(),
        })),
        messages: messageRows.map((r) => ({
          id: r.id,
          name: r.name,
          phone: r.phone,
          message: r.message,
          createdAt: r.createdAt.toISOString(),
        })),
        products: productRows.map(toProduct),
        settings: await loadSettings(ctx),
        stats: {
          todayOrders: today.length,
          todaySales: today.filter((o) => o.status !== "cancelled" && o.status !== "returned").reduce((s, o) => s + o.total, 0),
          totalOrders: orderRows.length,
          returns: orderRows.filter((o) => o.status === "returned").length,
          lowStock,
        },
      };
    },
  }),

  updateOrderStatus: defineAction({
    description: "Changes an order's status; the buyer's tracking page reflects it immediately.",
    request: z.object({ orderId: z.number().int().positive(), status: statusEnum }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      if (!isOwner(ctx)) return { ok: false };
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.orders)
        .set({ status: args.status, updatedAt: new Date() })
        .where(eq(schema.orders.id, args.orderId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  updateProduct: defineAction({
    description: "Updates a product's price, per-size stock, and active flag from the admin panel.",
    request: z.object({
      productId: z.number().int().positive(),
      price: z.number().int().min(1).max(100000),
      stock: z.record(z.string(), z.number().int().min(0).max(10000)),
      active: z.boolean(),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      if (!isOwner(ctx)) return { ok: false };
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.products)
        .set({ price: args.price, stock: JSON.stringify(args.stock), active: args.active ? 1 : 0 })
        .where(eq(schema.products.id, args.productId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  updateSettings: defineAction({
    description: "Updates delivery charges, outside-Dhaka advance requirement, and free-delivery threshold.",
    request: z.object({
      deliveryInside: z.number().int().min(0).max(1000),
      deliveryOutside: z.number().int().min(0).max(1000),
      advanceOutside: z.boolean(),
      freeDeliveryThreshold: z.number().int().min(0).max(100000),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      if (!isOwner(ctx)) return { ok: false };
      const db = ctx.db<typeof schema>();
      const entries: [string, string][] = [
        ["delivery_inside", String(args.deliveryInside)],
        ["delivery_outside", String(args.deliveryOutside)],
        ["advance_outside", args.advanceOutside ? "1" : "0"],
        ["free_delivery_threshold", String(args.freeDeliveryThreshold)],
      ];
      for (const [key, value] of entries) {
        const existing = await db.select().from(schema.settings).where(eq(schema.settings.key, key));
        if (existing[0]) await db.update(schema.settings).set({ value }).where(eq(schema.settings.key, key));
        else await db.insert(schema.settings).values({ key, value });
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  seedCatalog: defineAction({
    description: "Seeds the product catalog and delivery settings once; never overwrites existing data.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.products).limit(1);
      if (existing.length > 0) return { seeded: false };

      for (const [i, p] of CATALOG_PRODUCTS.entries()) {
        await db.insert(schema.products).values({
          slug: p.slug,
          name: p.name,
          category: p.category,
          price: p.price,
          comparePrice: p.comparePrice,
          colors: JSON.stringify(p.colors),
          fabric: p.fabric,
          description: p.description,
          stock: JSON.stringify(p.stock),
          imageKey: p.imageKey,
          active: 1,
          sort: i,
        });
      }
      const defaults: [string, string][] = [
        ["delivery_inside", "70"],
        ["delivery_outside", "130"],
        ["advance_outside", "1"],
        ["free_delivery_threshold", "2000"],
      ];
      for (const [key, value] of defaults) await db.insert(schema.settings).values({ key, value });

      ctx.invalidateQueries();
      return { seeded: true };
    },
  }),
} satisfies ActionsModule;
