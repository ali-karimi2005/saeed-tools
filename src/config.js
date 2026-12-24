require("dotenv").config();
const path = require("path");

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`متغیر ${name} در فایل .env تنظیم نشده است.`);
  return value;
}

const storageDir = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const jwtSecret = required("JWT_SECRET");
const adminPassword = required("ADMIN_PASSWORD");

if (jwtSecret.length < 32) console.warn("[امنیت] JWT_SECRET کوتاه است؛ حداقل ۳۲ کاراکتر توصیه می‌شود.");
if (adminPassword.length < 12) console.warn("[امنیت] ADMIN_PASSWORD کوتاه است؛ حداقل ۱۲ کاراکتر توصیه می‌شود.");

module.exports = {
  port: Number(process.env.PORT) || 3000,
  jwtSecret,
  adminUsername: process.env.ADMIN_USERNAME || "admin",
  adminPassword,
  frontendOrigins: (process.env.FRONTEND_ORIGINS || "http://127.0.0.1:5500,http://localhost:5500")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),

  publicBaseUrl: (process.env.PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/+$/, ""),

  zarinpalMerchantId: process.env.ZARINPAL_MERCHANT_ID || "",
  zarinpalSandbox: String(process.env.ZARINPAL_SANDBOX || "true").toLowerCase() === "true",

  dbPath: path.join(storageDir, "app.db"),
  uploadDir: path.join(storageDir, "uploads")
};