import { hashPassword } from "./auth.js";

let initialized = false;

const SERVICES = [
  // Instagram
  ["instagram", "Obunachilar", "Instagram obunachilar — sifatli (30 kun kafolat)", 32000, 100, 50000, "Sekin va barqaror tushadi, profilingiz uchun xavfsiz."],
  ["instagram", "Obunachilar", "Instagram obunachilar — tezkor start", 45000, 50, 20000, "Buyurtmadan so'ng 0-15 daqiqada boshlanadi."],
  ["instagram", "Obunachilar", "Instagram obunachilar — Premium (real ko'rinish)", 78000, 100, 10000, "Yuqori sifatli, faol profillarga o'xshash obunachilar."],
  ["instagram", "Layklar", "Instagram layklar — tezkor", 6000, 50, 20000, "Har qanday post, Reels yoki story uchun."],
  ["instagram", "Layklar", "Instagram layklar — Premium (30 kun kafolat)", 18000, 50, 10000, "Kafolat muddati davomida tiklanadi."],
  ["instagram", "Ko'rishlar", "Instagram Reels ko'rishlar", 8000, 500, 1000000, "Reels videolaringizni tavsiyalarga chiqaradi."],
  ["instagram", "Ko'rishlar", "Instagram post / story ko'rishlar", 6000, 100, 1000000, "Barcha ochiq postlar uchun."],
  ["instagram", "Ko'rishlar", "Instagram jonli efir ko'rishchilari", 26000, 100, 20000, "Efir davomida jonli tomoshabinlar."],
  ["instagram", "Kommentlar", "Instagram kommentlar (o'zbek / rus)", 95000, 10, 5000, "Sizning matningiz yoki tayyor ro'yxat asosida."],
  ["instagram", "Boshqa", "Instagram saqlashlar (saves)", 4000, 100, 50000, "Postni saqlab qo'yishlar soni oshadi."],
  ["instagram", "Boshqa", "Instagram ulashishlar (shares)", 5000, 100, 50000, "Postlaringiz ko'proq tarqaladi."],

  // TikTok
  ["tiktok", "Obunachilar", "TikTok obunachilar", 28000, 100, 50000, "Profilingizga barqaror obunachilar qo'shiladi."],
  ["tiktok", "Layklar", "TikTok layklar", 5000, 50, 50000, "Video darhol tavsiyaga tushadi."],
  ["tiktok", "Ko'rishlar", "TikTok ko'rishlar", 2500, 1000, 10000000, "Eng arzon ko'rish xizmati — 1 mln gacha."],
  ["tiktok", "Ko'rishlar", "TikTok jonli efir ko'rishchilari", 30000, 50, 20000, "Efir davomida jonli tomoshabinlar."],
  ["tiktok", "Kommentlar", "TikTok kommentlar", 100000, 10, 5000, "Sizning matningiz asosida yoziladi."],
  ["tiktok", "Boshqa", "TikTok ulashishlar (shares)", 3000, 100, 100000, "Videoning tarqalishini oshiradi."],
  ["tiktok", "Boshqa", "TikTok saqlashlar (favorites)", 2500, 100, 100000, "Saqlashlar soni oshadi."],

  // YouTube
  ["youtube", "Obunachilar", "YouTube obunachilar", 120000, 50, 20000, "Kanalingiz uchun sifatli obunachilar."],
  ["youtube", "Layklar", "YouTube layklar", 15000, 50, 50000, "Video va Shorts uchun layklar."],
  ["youtube", "Ko'rishlar", "YouTube ko'rishlar (kafolatli)", 22000, 500, 1000000, "4 daqiqadan uzun videolar uchun."],
  ["youtube", "Ko'rishlar", "YouTube Shorts ko'rishlar", 18000, 500, 1000000, "Shorts lentasida ko'rinishni oshiradi."],
  ["youtube", "Kommentlar", "YouTube kommentlar", 150000, 5, 2000, "Video ostiga izohlar yoziladi."],
  ["youtube", "Boshqa", "YouTube tomosha vaqti (soat)", 60000, 10, 5000, "Monetizatsiya talabiga yaqinlashish uchun."],
  ["youtube", "Boshqa", "YouTube jonli efir ko'rishchilari", 45000, 50, 5000, "Efir davomida jonli tomoshabinlar."],

  // Telegram
  ["telegram", "Obunachilar", "Telegram kanal a'zolari", 22000, 100, 50000, "Kanalingizga real ko'rinishdagi a'zolar."],
  ["telegram", "Obunachilar", "Telegram guruh a'zolari", 26000, 100, 20000, "Faol guruh a'zolari."],
  ["telegram", "Ko'rishlar", "Telegram post ko'rishlari", 2000, 100, 1000000, "Har bir post uchun ko'rishlar."],
  ["telegram", "Ko'rishlar", "Telegram avto-ko'rishlar (30 kun)", 15000, 100, 100000, "Yangi postlarga avtomatik ko'rish."],
  ["telegram", "Layklar", "Telegram reaksiyalar", 3500, 50, 50000, "Emoji reaksiyalar tanlangan postga."],
  ["telegram", "Kommentlar", "Telegram kommentlar", 80000, 10, 5000, "Guruhli kanallar uchun izohlar."],
  ["telegram", "Boshqa", "Telegram bot start (REF)", 40000, 100, 50000, "Bot referallari va startlari."],
  ["telegram", "Boshqa", "Telegram jonli efir ko'rishchilari", 25000, 50, 10000, "Efir davomida jonli tomoshabinlar."],
];

const SETTINGS = {
  site_name: "SMMPRO",
  support_telegram: "smmpro_support",
  support_phone: "+998 90 000 00 00",
  card_number: "8600 1234 5678 9012",
  card_holder: "SMMPRO ADMIN",
  payme_merchant_id: "",
  payme_account_field: "order_id",
  click_service_id: "",
  click_merchant_id: "",
  usdt_address: "TQm3r9Yz1nV8Kp4Xc7Ld2Wf6Ha5Sb0UeJk",
  min_deposit: "5000",
  order_note: "Buyurtmalar har kuni 09:00 dan 23:00 gacha avtomatik ishlaydi.",
  auto_review_engine: "auto",
  auto_approve_limit: "1000000",
  card_payment_note: "To'lovni amalga oshirgach chek raqamini kiriting — tizim to'lovni avtomatik tekshiradi.",
};

const NEW_COLUMNS = [
  ["deposits", "auto_status", "TEXT"],
  ["deposits", "auto_confidence", "REAL"],
  ["deposits", "auto_reason", "TEXT"],
  ["deposits", "reviewed_by", "TEXT"],
  ["deposits", "provider_txn", "TEXT"],
  ["orders", "provider_error", "TEXT"],
  ["orders", "provider_attempts", "INTEGER NOT NULL DEFAULT 0"],
];

async function addColumn(env, table, column, definition) {
  try {
    await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).run();
  } catch {
    /* ustun allaqachon mavjud */
  }
}

async function seed(env) {
  const serviceCount = await env.DB.prepare("SELECT COUNT(*) AS n FROM services").first();
  if (!serviceCount || serviceCount.n === 0) {
    const stmts = SERVICES.map((s) =>
      env.DB.prepare(
        "INSERT INTO services (platform, category, name, rate, min, max, description, active, provider_service_id) VALUES (?, ?, ?, ?, ?, ?, ?, 1, NULL)"
      ).bind(...s)
    );
    await env.DB.batch(stmts);
  }

  for (const [key, value] of Object.entries(SETTINGS)) {
    await env.DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)").bind(key, value).run();
  }

  const userCount = await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first();
  if (userCount && userCount.n === 0) {
    const admin = await hashPassword(env.ADMIN_PASSWORD || "admin12345");
    const demo = await hashPassword("demo12345");
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO users (email, name, password_hash, password_salt, balance, role, created_at) VALUES (?, ?, ?, ?, ?, 'admin', ?)"
      ).bind(
        env.ADMIN_EMAIL || "admin@smmpro.uz",
        "Administrator",
        admin.hash,
        admin.salt,
        0,
        new Date().toISOString()
      ),
      env.DB.prepare(
        "INSERT INTO users (email, name, password_hash, password_salt, balance, role, created_at) VALUES (?, ?, ?, ?, 250000, 'user', ?)"
      ).bind("demo@smmpro.uz", "Demo mijoz", demo.hash, demo.salt, new Date().toISOString()),
    ]);

    const demoUser = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind("demo@smmpro.uz").first();
    if (demoUser) {
      const now = Date.now();
      const rows = [
        [1, "https://instagram.com/p/demo-post", 1000, 32000, "completed", now - 86400000 * 3],
        [4, "https://instagram.com/reel/demo-reel", 500, 3000, "completed", now - 86400000],
        [13, "https://tiktok.com/@demo/video/123", 2000, 10000, "processing", now - 45000],
      ];
      const stmts = rows.map(([sid, link, qty, charge, status, ts]) =>
        env.DB.prepare(
          "INSERT INTO orders (user_id, service_id, link, quantity, charge, status, start_count, remains, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)"
        ).bind(demoUser.id, sid, link, qty, charge, status, status === "completed" ? 0 : qty, new Date(ts).toISOString(), new Date(ts).toISOString())
      );
      await env.DB.batch(stmts);
    }
  }
}

export async function ensureSchema(env) {
  if (initialized) return;
  const statements = [
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      name TEXT,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      balance INTEGER NOT NULL DEFAULT 0,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      platform TEXT NOT NULL,
      category TEXT NOT NULL,
      name TEXT NOT NULL,
      rate INTEGER NOT NULL,
      min INTEGER NOT NULL,
      max INTEGER NOT NULL,
      description TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      provider_service_id TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      service_id INTEGER NOT NULL,
      link TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      charge INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      start_count INTEGER NOT NULL DEFAULT 0,
      remains INTEGER NOT NULL,
      refunded INTEGER NOT NULL DEFAULT 0,
      provider_order_id TEXT,
      note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS deposits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      method TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      reference TEXT,
      created_at TEXT NOT NULL,
      confirmed_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS payme_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payme_id TEXT UNIQUE NOT NULL,
      deposit_id INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      state INTEGER NOT NULL DEFAULT 1,
      reason INTEGER,
      create_time INTEGER NOT NULL,
      perform_time INTEGER NOT NULL DEFAULT 0,
      cancel_time INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS click_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      click_trans_id TEXT UNIQUE NOT NULL,
      deposit_id INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      state TEXT NOT NULL DEFAULT 'prepared',
      sign_time TEXT,
      created_at TEXT NOT NULL,
      performed_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS review_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      deposit_id INTEGER NOT NULL,
      engine TEXT NOT NULL,
      decision TEXT NOT NULL,
      confidence REAL,
      reason TEXT,
      signals TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS provider_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      order_id INTEGER,
      provider_order_id TEXT,
      ok INTEGER NOT NULL,
      message TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_deposits_user ON deposits(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_payme_deposit ON payme_transactions(deposit_id)`,
    `CREATE INDEX IF NOT EXISTS idx_click_deposit ON click_transactions(deposit_id)`,
    `CREATE INDEX IF NOT EXISTS idx_review_deposit ON review_log(deposit_id)`,
  ];
  await env.DB.batch(statements.map((sql) => env.DB.prepare(sql)));

  for (const [table, column, definition] of NEW_COLUMNS) {
    await addColumn(env, table, column, definition);
  }

  await seed(env);
  initialized = true;
}
