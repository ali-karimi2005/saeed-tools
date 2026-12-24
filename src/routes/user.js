const bcrypt = require("bcryptjs");
const express = require("express");
const db = require("../db");
const config = require("../config");
const { requireRole } = require("../auth");
const { uploadReceipt, registerUpload, removeUpload } = require("../uploads");
const { HttpError, wrap, randomId, now, normalizePhone, isPhone, cleanText } = require("../utils");
const { userJson, orderJson, reviewJson, chatJson } = require("../models");
const { requestPayment, verifyPayment } = require("../zarinpal");

const router = express.Router();
router.use(["/me", "/orders", "/chat", "/products"], requireRole("user"));

function currentUser(req) {
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.auth.sub);
  if (!user) throw new HttpError(401, "حساب کاربری پیدا نشد.");
  return user;
}

function ownOrder(req) {
  const order = db.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?").get(req.params.id, req.auth.sub);
  if (!order) throw new HttpError(404, "سفارش پیدا نشد.");
  return order;
}

function logPayment(orderId, event, detail = "") {
  db.prepare("INSERT INTO payment_logs (order_id, event, detail, created_at) VALUES (?, ?, ?, ?)").run(
    orderId || null,
    event,
    String(detail).slice(0, 300),
    now()
  );
}

router.get("/me", (req, res) => res.json(userJson(currentUser(req))));

router.patch(
  "/me",
  wrap(async (req, res) => {
    const user = currentUser(req);
    const name = cleanText(req.body.name, 100) || user.name;
    let hash = user.password_hash;
    if (req.body.newPassword) {
      const newPass = String(req.body.newPassword);
      if (newPass.length < 8) throw new HttpError(400, "رمز جدید باید حداقل ۸ کاراکتر باشد.");
      const okOld = await bcrypt.compare(String(req.body.oldPassword || ""), user.password_hash);
      if (!okOld) throw new HttpError(400, "رمز فعلی اشتباه است.");
      hash = await bcrypt.hash(newPass, 10);
      // بعد از تغییر رمز، توکن‌های قبلی باطل می‌شوند
      db.prepare("UPDATE users SET name = ?, password_hash = ?, token_version = token_version + 1 WHERE id = ?").run(
        name,
        hash,
        user.id
      );
    } else {
      db.prepare("UPDATE users SET name = ? WHERE id = ?").run(name, user.id);
    }
    res.json(userJson(db.prepare("SELECT * FROM users WHERE id = ?").get(user.id)));
  })
);

// ثبت سفارش: قیمت‌ها از دیتابیس خوانده می‌شوند و سفارش منتظر پرداخت آنلاین است
router.post("/orders", (req, res) => {
  const user = currentUser(req);
  const c = req.body.customer || {};
  const name = cleanText(c.name, 100);
  const phone = normalizePhone(c.phone);
  const address = cleanText(c.address, 500);
  const items = Array.isArray(req.body.items) ? req.body.items : [];

  if (!name) throw new HttpError(400, "نام را وارد کنید.");
  if (!isPhone(phone)) throw new HttpError(400, "شماره موبایل معتبر نیست.");
  if (!items.length || items.length > 50) throw new HttpError(400, "سبد خرید خالی یا نامعتبر است.");

  const lines = items.map((i) => {
    const p = db.prepare("SELECT * FROM products WHERE id = ?").get(Number(i.id));
    if (!p) throw new HttpError(400, "یکی از محصولات نامعتبر است.");
    if (!p.in_stock) throw new HttpError(400, `«${p.name}» ناموجود است.`);
    const qty = Math.floor(Number(i.qty));
    if (!(qty >= 1 && qty <= 20)) throw new HttpError(400, "تعداد هر محصول باید بین ۱ تا ۲۰ باشد.");
    return { p, qty };
  });
  const total = lines.reduce((sum, l) => sum + l.p.price * l.qty, 0);
  const id = "SO-" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();

  db.transaction(() => {
    db.prepare(
      `INSERT INTO orders (id, user_id, customer_name, customer_phone, customer_address, total, status, created_at, payment_method, payment_status)
       VALUES (?, ?, ?, ?, ?, ?, 'awaiting_payment', ?, 'zarinpal', 'pending')`
    ).run(id, user.id, name, phone, address, total, now());
    const insert = db.prepare("INSERT INTO order_items (order_id, product_id, product_name, price, qty) VALUES (?, ?, ?, ?, ?)");
    lines.forEach((l) => insert.run(id, l.p.id, l.p.name, l.p.price, l.qty));
  })();

  logPayment(id, "order_created", `total=${total}`);
  res.status(201).json({ order: orderJson(db.prepare("SELECT * FROM orders WHERE id = ?").get(id)) });
});

// شروع پرداخت: گرفتن authority از زرین‌پال و برگرداندن آدرس صفحه‌ی پرداخت
router.post(
  "/orders/:id/pay",
  wrap(async (req, res) => {
    const order = ownOrder(req);
    if (order.status !== "awaiting_payment") {
      throw new HttpError(400, "این سفارش در انتظار پرداخت نیست.");
    }

    let result;
    try {
      result = await requestPayment({
        amountToman: order.total,
        callbackUrl: `${config.publicBaseUrl}/api/payment/callback`,
        description: `سفارش ${order.id}`,
        orderId: order.id,
        mobile: order.customer_phone
      });
    } catch (err) {
      logPayment(order.id, "request_failed", err.gatewayCode || err.message);
      throw new HttpError(502, err.message);
    }

    db.prepare("UPDATE orders SET gateway_authority = ?, payment_status = 'pending' WHERE id = ?").run(
      result.authority,
      order.id
    );
    logPayment(order.id, "request_ok");
    res.json({ paymentUrl: result.paymentUrl });
  })
);

// بازگشت کاربر از درگاه: فقط با تأیید سرور به زرین‌پال سفارش پرداخت‌شده می‌شود
router.get(
  "/payment/callback",
  wrap(async (req, res) => {
    const authority = String(req.query.Authority || "");
    const status = String(req.query.Status || "");
    const order = authority
      ? db.prepare("SELECT * FROM orders WHERE gateway_authority = ?").get(authority)
      : null;

    const back = (query) => res.redirect(`${config.publicBaseUrl}/dashboard.html?${query}`);

    if (!order) {
      logPayment(null, "callback_unknown_authority");
      return back("payment=unknown");
    }
    // اگر قبلاً تأیید شده، دوباره تأیید نمی‌شود (جلوگیری از پرداخت تکراری)
    if (order.payment_status === "paid") {
      return back(`order=${order.id}&payment=ok`);
    }
    if (status !== "OK") {
      db.prepare("UPDATE orders SET payment_status = 'failed' WHERE id = ?").run(order.id);
      logPayment(order.id, "callback_not_ok", status);
      return back(`order=${order.id}&payment=failed`);
    }

    let result;
    try {
      result = await verifyPayment({ amountToman: order.total, authority });
    } catch (err) {
      db.prepare("UPDATE orders SET payment_status = 'failed' WHERE id = ?").run(order.id);
      logPayment(order.id, "verify_failed", err.gatewayCode || err.message);
      return back(`order=${order.id}&payment=failed`);
    }

    const paidAt = now();
    db.prepare(
      `UPDATE orders SET status = 'confirmed', payment_status = 'paid', gateway_ref_id = ?, paid_at = ?, confirmed_at = ?
       WHERE id = ? AND payment_status != 'paid'`
    ).run(result.refId, paidAt, paidAt, order.id);
    logPayment(order.id, "verify_ok", result.refId || "");
    back(`order=${order.id}&payment=ok`);
  })
);

router.get("/orders", (req, res) => {
  const rows = db.prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC").all(req.auth.sub);
  res.json(rows.map(orderJson));
});

router.get("/orders/:id", (req, res) => {
  res.json(orderJson(ownOrder(req)));
});

// آپلود فیش فقط برای سفارش‌های کارت‌به‌کارتی قدیمی باز است
router.post("/orders/:id/receipt", uploadReceipt.single("receipt"), (req, res) => {
  const order = ownOrder(req);
  if (order.payment_method !== "card") {
    throw new HttpError(400, "این سفارش نیازی به فیش ندارد.");
  }
  if (!req.file) throw new HttpError(400, "فایل رسید را انتخاب کنید.");
  if (order.status === "confirmed" || order.status === "rejected") {
    throw new HttpError(400, "این سفارش دیگر قابل تغییر نیست.");
  }
  const url = registerUpload(req.file, "receipt");
  removeUpload(order.receipt);
  db.prepare("UPDATE orders SET receipt = ?, receipt_mime = ?, receipt_at = ?, status = 'receipt_submitted' WHERE id = ?").run(
    url,
    req.file.mimetype,
    now(),
    order.id
  );
  res.json(orderJson(db.prepare("SELECT * FROM orders WHERE id = ?").get(order.id)));
});

router.get("/me/reviews", (req, res) => {
  const rows = db.prepare("SELECT * FROM reviews WHERE user_id = ? ORDER BY created_at DESC").all(req.auth.sub);
  res.json(rows.map(reviewJson));
});

router.post("/products/:id/reviews", (req, res) => {
  const user = currentUser(req);
  const productId = Number(req.params.id);
  const rating = Math.floor(Number(req.body.rating));
  const comment = cleanText(req.body.comment, 1000);

  if (!db.prepare("SELECT 1 FROM products WHERE id = ?").get(productId)) throw new HttpError(404, "محصول پیدا نشد.");
  if (!(rating >= 1 && rating <= 5)) throw new HttpError(400, "امتیاز باید بین ۱ تا ۵ باشد.");
  if (comment.length < 3) throw new HttpError(400, "متن نظر را کامل کنید.");
  if (db.prepare("SELECT 1 FROM reviews WHERE product_id = ? AND user_id = ?").get(productId, user.id)) {
    throw new HttpError(409, "شما قبلاً برای این محصول نظر ثبت کرده‌اید.");
  }

  const id = randomId("r");
  db.prepare(
    "INSERT INTO reviews (id, product_id, user_id, user_name, rating, comment, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)"
  ).run(id, productId, user.id, user.name, rating, comment, now());
  res.status(201).json(reviewJson(db.prepare("SELECT * FROM reviews WHERE id = ?").get(id)));
});

router.get("/chat", (req, res) => {
  const rows = db.prepare("SELECT * FROM chat_messages WHERE conv = ? ORDER BY id").all(req.auth.sub);
  res.json(rows.map(chatJson));
});

router.post("/chat", (req, res) => {
  const user = currentUser(req);
  const text = cleanText(req.body.text, 1000);
  if (!text) throw new HttpError(400, "متن پیام خالی است.");

  const isFirst = !db.prepare("SELECT 1 FROM chat_messages WHERE conv = ? LIMIT 1").get(user.id);
  const insert = db.prepare("INSERT INTO chat_messages (conv, sender, text, created_at) VALUES (?, ?, ?, ?)");
  db.transaction(() => {
    insert.run(user.id, "customer", text, now());
    if (isFirst) insert.run(user.id, "bot", "پیام شما ثبت شد. کارشناسان ما به زودی پاسخ می‌دهند.", now());
  })();

  const rows = db.prepare("SELECT * FROM chat_messages WHERE conv = ? ORDER BY id").all(user.id);
  res.status(201).json(rows.map(chatJson));
});

module.exports = router;