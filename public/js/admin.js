const API = "/api/admin";
const ADMIN_KEY = "saeed-admin-token";
const FA = "۰۱۲۳۴۵۶۷۸۹";
const root = document.getElementById("admin-root");

const TABS = [
  ["orders", "سفارش‌ها"],
  ["products", "محصولات"],
  ["categories", "دسته‌بندی‌ها"],
  ["slides", "اسلایدر"],
  ["reviews", "نظرات"],
  ["chat", "چت"],
  ["users", "کاربران"],
  ["storage", "فضای ذخیره‌سازی"],
  ["settings", "تنظیمات فروشگاه"]
];

const ORDER_STATUS = {
  awaiting_payment: "منتظر پرداخت",
  awaiting_receipt: "منتظر ارسال رسید",
  receipt_submitted: "فیش ارسال شده",
  confirmed: "تأیید شده",
  rejected: "رد شده"
};
const PAYMENT_STATUS = {
  none: "—",
  pending: "در انتظار بازگشت از درگاه",
  paid: "پرداخت‌شده",
  failed: "ناموفق یا لغوشده"
};
const REVIEW_STATUS = { pending: "در انتظار", approved: "تأیید شده", rejected: "رد شده" };

const state = {
  tab: "orders",
  data: {},
  orderFilter: "all",
  reviewFilter: "pending",
  openOrder: null,
  openConv: null
};

// ---------- ابزارهای کمکی ----------

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fa = (n) => String(n).replace(/\d/g, (d) => FA[d]);
const money = (n) => fa(Number(n).toLocaleString("en-US")) + " تومان";
const dateFa = (v) => (v ? fa(new Date(v).toLocaleString("fa-IR")) : "—");
const mb = (bytes) => fa((bytes / 1024 / 1024).toFixed(2)) + " مگابایت";

function toast(msg, ok = true) {
  const t = document.createElement("div");
  t.textContent = msg;
  t.style.cssText =
    "position:fixed;bottom:20px;left:50%;transform:translateX(-50%);padding:12px 20px;border-radius:10px;color:#fff;z-index:999;font-family:inherit;" +
    (ok ? "background:#2e7d32;" : "background:#c62828;");
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3000);
}

// ---------- ارتباط با API ----------

function adminGetToken() {
  return sessionStorage.getItem(ADMIN_KEY);
}

function logoutAdmin() {
  sessionStorage.removeItem(ADMIN_KEY);
  location.reload();
}

async function adminApi(path, opts = {}) {
  const headers = { Accept: "application/json" };
  let body;
  if (opts.form) {
    body = opts.form;
  } else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const token = adminGetToken();
  if (token) headers.Authorization = "Bearer " + token;

  let res;
  try {
    res = await fetch(API + path, { method: opts.method || "GET", headers, body });
  } catch (e) {
    throw new Error("ارتباط با سرور برقرار نشد.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "/login") {
    logoutAdmin();
    throw new Error("نشست مدیر تمام شده است.");
  }
  if (!res.ok) throw new Error(data.error || "خطای ناشناخته");
  return data;
}

// ---------- ورود ----------

function renderLogin(message = "") {
  root.innerHTML = `
    <div class="login-wrap">
      <form class="card login-card" id="login-form">
        <h2>ورود به پنل مدیریت</h2>
        <div class="form-row">
          <label for="user">نام کاربری</label>
          <input id="user" name="username" required>
        </div>
        <div class="form-row">
          <label for="pass">رمز عبور</label>
          <input id="pass" name="password" type="password" required>
        </div>
        <p class="error-text" id="login-error" ${message ? "" : "hidden"}>${esc(message)}</p>
        <button class="btn btn-primary" style="width:100%">ورود</button>
      </form>
    </div>`;

  document.getElementById("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const r = await adminApi("/login", { method: "POST", body: { username: f.get("username"), password: f.get("password") } });
      sessionStorage.setItem(ADMIN_KEY, r.token);
      location.reload();
    } catch (ex) {
      const err = document.getElementById("login-error");
      err.textContent = ex.message;
      err.hidden = false;
    }
  });
}

// ---------- قاب اصلی ----------

function shell() {
  root.innerHTML = `
    <div class="admin-wrap">
      <aside class="admin-side">
        <div class="admin-brand">saeed tools</div>
        <nav class="admin-nav">
          ${TABS.map(([k, l]) => `<button class="tab ${k === state.tab ? "active" : ""}" data-tab="${k}">${l}</button>`).join("")}
        </nav>
        <a href="index.html" class="tab" target="_blank">بازگشت به سایت</a>
        <button class="btn" id="logout">خروج</button>
      </aside>
      <main class="admin-main" id="admin-main"></main>
    </div>`;
}

function mainBox() {
  return document.getElementById("admin-main");
}

async function load() {
  const main = mainBox();
  if (!main) return;
  main.innerHTML = `<p class="hint">در حال بارگذاری...</p>`;
  try {
    switch (state.tab) {
      case "orders":
        state.data.orders = await adminApi("/orders");
        return renderOrders();
      case "products":
        [state.data.products, state.data.categories] = await Promise.all([adminApi("/products"), adminApi("/categories")]);
        return renderProducts();
      case "categories":
        state.data.categories = await adminApi("/categories");
        return renderCategories();
      case "slides":
        [state.data.slides, state.data.products, state.data.categories] = await Promise.all([
          adminApi("/slides"),
          adminApi("/products"),
          adminApi("/categories")
        ]);
        return renderSlides();
      case "reviews":
        [state.data.reviews, state.data.products] = await Promise.all([
          adminApi(`/reviews?status=${state.reviewFilter}`),
          adminApi("/products")
        ]);
        return renderReviews();
      case "chat":
        state.data.convs = await adminApi("/chat");
        state.data.msgs = state.openConv ? await adminApi(`/chat/${encodeURIComponent(state.openConv)}`) : [];
        return renderChat();
      case "users":
        state.data.users = await adminApi("/users");
        return renderUsers();
      case "storage":
        state.data.storage = await adminApi("/storage");
        return renderStorage();
      case "settings":
        state.data.settings = await adminApi("/settings");
        return renderSettings();
    }
  } catch (e) {
    main.innerHTML = `<p class="error-text">${esc(e.message)}</p>`;
  }
}

// ---------- سفارش‌ها ----------

function statusBadge(status) {
  return `<span class="status s-${esc(status)}">${esc(ORDER_STATUS[status] || status)}</span>`;
}

function paymentBadge(o) {
  if (o.paymentMethod === "card") return `<span class="status s-awaiting_receipt">کارت‌به‌کارت (قدیمی)</span>`;
  const cls = o.paymentStatus === "paid" ? "s-confirmed" : o.paymentStatus === "failed" ? "s-rejected" : "s-awaiting_receipt";
  return `<span class="status ${cls}">${esc(PAYMENT_STATUS[o.paymentStatus] || o.paymentStatus)}</span>`;
}

function renderOrders() {
  const main = mainBox();
  const f = state.orderFilter;
  const list = state.data.orders.filter((o) => {
    if (f === "all") return true;
    if (f === "online") return o.paymentMethod !== "card";
    if (f === "card") return o.paymentMethod === "card";
    return o.status === f;
  });

  main.innerHTML = `
    <h1>سفارش‌ها</h1>
    <div class="filters">
      ${[
        ["all", "همه"],
        ["awaiting_payment", "منتظر پرداخت"],
        ["confirmed", "تأیید شده"],
        ["rejected", "رد شده"],
        ["online", "آنلاین"],
        ["card", "کارت‌به‌کارت قدیمی"]
      ]
        .map(([k, l]) => `<button class="filter-chip ${f === k ? "active" : ""}" data-f="${k}">${l}</button>`)
        .join("")}
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>کد سفارش</th><th>مشتری</th><th>مبلغ</th><th>وضعیت</th><th>پرداخت</th><th>تاریخ</th></tr></thead>
        <tbody>
          ${list.length
            ? list
                .map(
                  (o) => `
              <tr class="clickable" data-open="${esc(o.id)}">
                <td>${esc(o.id)}</td>
                <td>${esc(o.customer.name)}<br><small dir="ltr">${esc(o.customer.phone)}</small></td>
                <td>${money(o.total)}</td>
                <td>${statusBadge(o.status)}</td>
                <td>${paymentBadge(o)}</td>
                <td>${dateFa(o.date)}</td>
              </tr>`
                )
                .join("")
            : `<tr><td colspan="6" class="empty">سفارشی پیدا نشد.</td></tr>`}
        </tbody>
      </table>
    </div>
    <div id="order-detail"></div>`;

  main.querySelectorAll("[data-f]").forEach((b) => {
    b.onclick = () => {
      state.orderFilter = b.dataset.f;
      renderOrders();
    };
  });
  main.querySelectorAll("[data-open]").forEach((row) => {
    row.onclick = () => {
      state.openOrder = row.dataset.open;
      renderOrderDetail();
    };
  });
  renderOrderDetail();
}

function renderOrderDetail() {
  const box = document.getElementById("order-detail");
  if (!box) return;
  const o = state.data.orders.find((x) => x.id === state.openOrder);
  if (!o) {
    box.innerHTML = "";
    return;
  }
  const isOnline = o.paymentMethod !== "card";
  const canConfirm = !isOnline && o.status === "receipt_submitted";
  const canReject = !isOnline && o.status !== "confirmed" && o.status !== "rejected";

  box.innerHTML = `
    <section class="card order-detail">
      <div class="order-head">
        <h2>سفارش ${esc(o.id)}</h2>
        <button class="btn btn-sm" id="close-detail">بستن</button>
      </div>

      <div class="grid2">
        <div>
          <h3>مشتری</h3>
          <p>${esc(o.customer.name)}</p>
          <p dir="ltr">${esc(o.customer.phone)}</p>
          <p>${esc(o.customer.address || "آدرس ثبت نشده")}</p>
        </div>
        <div>
          <h3>پرداخت</h3>
          <p>روش: ${isOnline ? "درگاه زرین‌پال" : "کارت‌به‌کارت (قدیمی)"}</p>
          <p>وضعیت پرداخت: ${paymentBadge(o)}</p>
          ${isOnline ? `<p>کد پیگیری درگاه: <span dir="ltr">${esc(o.gatewayRefId || "—")}</span></p><p>زمان پرداخت: ${dateFa(o.paidAt)}</p>` : ""}
          <p>وضعیت سفارش: ${statusBadge(o.status)}</p>
          <p>تاریخ ثبت: ${dateFa(o.date)}</p>
        </div>
      </div>

      <h3>اقلام سفارش</h3>
      <div class="table-wrap">
        <table>
          <thead><tr><th>محصول</th><th>قیمت</th><th>تعداد</th><th>جمع</th></tr></thead>
          <tbody>
            ${o.items.map((i) => `<tr><td>${esc(i.name)}</td><td>${money(i.price)}</td><td>${fa(i.qty)}</td><td>${money(i.price * i.qty)}</td></tr>`).join("")}
          </tbody>
          <tfoot><tr><th colspan="3">جمع کل</th><th>${money(o.total)}</th></tr></tfoot>
        </table>
      </div>

      ${!isOnline ? `<h3>فیش واریزی</h3>${receiptHtml(o)}` : ""}

      <div class="actions">
        ${canConfirm ? `<button class="btn btn-primary" data-act="confirm">تأیید پرداخت</button>` : ""}
        ${canReject ? `<button class="btn btn-danger" data-act="reject">رد سفارش</button>` : ""}
        ${isOnline ? `<p class="hint">پرداخت این سفارش به‌صورت خودکار از درگاه تأیید می‌شود و نیازی به تأیید دستی ندارد.</p>` : ""}
      </div>
    </section>`;

  document.getElementById("close-detail").onclick = () => {
    state.openOrder = null;
    box.innerHTML = "";
  };
  box.querySelectorAll("[data-act]").forEach((btn) => {
    btn.onclick = () => orderAction(o.id, btn.dataset.act);
  });
}

function receiptHtml(o) {
  if (!o.receipt) return `<p class="hint">فیش ارسال نشده است.</p>`;
  const isPdf = (o.receiptType || "").includes("pdf");
  return `
    <div class="receipt">
      ${isPdf ? `<a href="${esc(o.receipt)}" target="_blank">مشاهده فایل PDF</a>` : `<a href="${esc(o.receipt)}" target="_blank"><img src="${esc(o.receipt)}" alt="فیش واریزی" style="max-width:260px;border-radius:8px"></a>`}
      <small>ارسال شده: ${dateFa(o.receiptDate)}</small>
      ${o.status !== "confirmed" ? `<div><button class="btn btn-sm btn-danger" data-act="del-receipt">حذف فیش</button></div>` : ""}
    </div>`;
}

async function orderAction(id, act) {
  try {
    if (act === "confirm") {
      if (!confirm("پرداخت این سفارش تأیید شود؟")) return;
      await adminApi(`/orders/${encodeURIComponent(id)}/confirm`, { method: "POST" });
      toast("سفارش تأیید شد.");
    }
    if (act === "reject") {
      if (!confirm("این سفارش رد شود؟")) return;
      await adminApi(`/orders/${encodeURIComponent(id)}/reject`, { method: "POST" });
      toast("سفارش رد شد.");
    }
    if (act === "del-receipt") {
      if (!confirm("فیش این سفارش حذف شود؟")) return;
      await adminApi(`/orders/${encodeURIComponent(id)}/receipt`, { method: "DELETE" });
      toast("فیش حذف شد.");
    }
    state.data.orders = await adminApi("/orders");
    renderOrders();
  } catch (e) {
    toast(e.message, false);
  }
}

// ---------- محصولات ----------

function renderProducts() {
  const main = mainBox();
  const cats = state.data.categories;
  const products = state.data.products;
  main.innerHTML = `
    <div class="head-row" style="display:flex;justify-content:space-between;align-items:center">
      <h1>محصولات</h1>
      <button class="btn btn-primary" id="new-product">افزودن محصول</button>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>تصویر</th><th>نام</th><th>دسته‌بندی</th><th>قیمت</th><th>موجودی</th><th></th></tr></thead>
        <tbody>
          ${products
            .map(
              (p) => `
            <tr>
              <td>${p.image ? `<img class="thumb" src="${esc(p.image)}" alt="">` : `<span class="empty-thumb"></span>`}</td>
              <td>${esc(p.name)}</td>
              <td>${esc((cats.find((c) => c.id === p.category) || {}).name || "—")}</td>
              <td>${money(p.price)}</td>
              <td><span class="status ${p.inStock ? "s-confirmed" : "s-rejected"}">${p.inStock ? "موجود" : "ناموجود"}</span></td>
              <td class="row-actions">
                <button class="btn btn-sm" data-edit="${p.id}">ویرایش</button>
                <button class="btn btn-sm btn-danger" data-del="${p.id}">حذف</button>
              </td>
            </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>
    <div id="form-area"></div>`;

  document.getElementById("new-product").onclick = () => productForm(null);
  main.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => productForm(products.find((p) => p.id === Number(b.dataset.edit)))));
  main.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => deleteItem(`/products/${b.dataset.del}`, "محصول حذف شود؟")));
}

function productForm(p) {
  const area = document.getElementById("form-area");
  area.innerHTML = `
    <section class="card">
      <h2>${p ? "ویرایش محصول" : "محصول جدید"}</h2>
      <form id="product-form">
        <div class="form-row"><label>نام</label><input name="name" value="${esc(p ? p.name : "")}" required maxlength="200"></div>
        <div class="form-row"><label>دسته‌بندی</label>
          <select name="category">
            <option value="">بدون دسته‌بندی</option>
            ${state.data.categories.map((c) => `<option value="${esc(c.id)}" ${p && p.category === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
          </select>
        </div>
        <div class="form-row"><label>قیمت (تومان)</label><input name="price" type="number" min="0" value="${p ? p.price : ""}" required></div>
        <div class="form-row"><label>توضیحات</label><textarea name="description" rows="3" maxlength="2000">${esc(p ? p.description : "")}</textarea></div>
        <div class="form-row"><label><input type="checkbox" name="inStock" ${!p || p.inStock ? "checked" : ""}> موجود در انبار</label></div>
        <div class="form-row"><label>تصویر</label><input type="file" name="image" accept="image/*"></div>
        <p class="error-text" id="product-error" hidden></p>
        <div class="actions">
          <button class="btn btn-primary" type="submit">ذخیره</button>
          <button class="btn" type="button" id="cancel-product">انصراف</button>
        </div>
      </form>
    </section>`;

  document.getElementById("cancel-product").onclick = () => (area.innerHTML = "");
  document.getElementById("product-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    f.set("inStock", e.target.inStock.checked ? "true" : "false");
    try {
      await adminApi(p ? `/products/${p.id}` : "/products", { method: p ? "PATCH" : "POST", form: f });
      toast("محصول ذخیره شد.");
      load();
    } catch (ex) {
      const err = document.getElementById("product-error");
      err.textContent = ex.message;
      err.hidden = false;
    }
  });
}

async function deleteItem(path, question) {
  if (!confirm(question)) return;
  try {
    await adminApi(path, { method: "DELETE" });
    toast("حذف شد.");
    load();
  } catch (e) {
    toast(e.message, false);
  }
}

// ---------- دسته‌بندی‌ها ----------

function renderCategories() {
  const main = mainBox();
  main.innerHTML = `
    <h1>دسته‌بندی‌ها</h1>
    <form id="cat-form" class="inline-form">
      <input name="name" placeholder="نام دسته‌بندی جدید" maxlength="100" required>
      <button class="btn btn-primary">افزودن</button>
    </form>
    <div class="card">
      ${state.data.categories
        .map(
          (c) => `
        <div class="cat-row">
          <input class="inline-edit" data-id="${esc(c.id)}" value="${esc(c.name)}" maxlength="100">
          <button class="btn btn-sm btn-danger" data-del="${esc(c.id)}">حذف</button>
        </div>`
        )
        .join("") || `<p class="empty">دسته‌بندی‌ای وجود ندارد.</p>`}
    </div>`;

  document.getElementById("cat-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await adminApi("/categories", { method: "POST", body: { name: e.target.name.value } });
      toast("دسته‌بندی افزوده شد.");
      load();
    } catch (ex) {
      toast(ex.message, false);
    }
  });
  main.querySelectorAll(".inline-edit").forEach((input) => {
    input.addEventListener("change", async () => {
      try {
        await adminApi(`/categories/${encodeURIComponent(input.dataset.id)}`, { method: "PATCH", body: { name: input.value } });
        toast("ذخیره شد.");
      } catch (ex) {
        toast(ex.message, false);
      }
    });
  });
  main.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => deleteItem(`/categories/${encodeURIComponent(b.dataset.del)}`, "دسته‌بندی حذف شود؟")));
}

// ---------- اسلایدر ----------

function renderSlides() {
  const main = mainBox();
  const slides = state.data.slides;
  const targetOptions = [
    { value: "none", label: "بدون لینک" },
    ...state.data.categories.map((c) => ({ value: "c:" + c.id, label: "دسته‌بندی: " + c.name })),
    ...state.data.products.map((p) => ({ value: "p:" + p.id, label: "محصول: " + p.name }))
  ];
  main.innerHTML = `
    <div class="head-row" style="display:flex;justify-content:space-between;align-items:center">
      <h1>اسلایدر</h1>
      <button class="btn btn-primary" id="new-slide">افزودن اسلاید</button>
    </div>
    ${slides
      .map(
        (s, idx) => `
      <div class="slide-admin" data-id="${s.id}">
        <div class="slide-thumb">${s.image ? `<img src="${esc(s.image)}" alt="" class="thumb">` : ""}</div>
        <div class="slide-info"><strong>${esc(s.title)}</strong><small>${esc(s.subtitle)}</small></div>
        <div class="row-actions">
          <button class="btn btn-sm" data-move="-1" ${idx === 0 ? "disabled" : ""}>▲</button>
          <button class="btn btn-sm" data-move="1" ${idx === slides.length - 1 ? "disabled" : ""}>▼</button>
          <button class="btn btn-sm" data-edit="${s.id}">ویرایش</button>
          <button class="btn btn-sm btn-danger" data-del="${s.id}">حذف</button>
        </div>
      </div>`
      )
      .join("") || `<p class="empty">اسلایدی وجود ندارد.</p>`}
    <div id="form-area"></div>`;

  const currentTarget = (s) => (s.link ? (s.link.type === "product" ? "p:" : "c:") + s.link.value : "none");
  document.getElementById("new-slide").onclick = () => slideForm(null, targetOptions, currentTarget);
  main.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => slideForm(slides.find((s) => s.id === b.dataset.edit), targetOptions, currentTarget)));
  main.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => deleteItem(`/slides/${b.dataset.del}`, "اسلاید حذف شود؟")));
  main.querySelectorAll("[data-move]").forEach((b) => {
    b.onclick = async () => {
      const card = b.closest("[data-id]");
      const ids = slides.map((s) => s.id);
      const i = ids.indexOf(card.dataset.id);
      const j = i + Number(b.dataset.move);
      [ids[i], ids[j]] = [ids[j], ids[i]];
      try {
        await adminApi("/slides-order", { method: "PUT", body: { ids } });
        load();
      } catch (ex) {
        toast(ex.message, false);
      }
    };
  });
}

function slideForm(s, targetOptions, currentTarget) {
  const area = document.getElementById("form-area");
  area.innerHTML = `
    <section class="card">
      <h2>${s ? "ویرایش اسلاید" : "اسلاید جدید"}</h2>
      <form id="slide-form">
        <div class="form-row"><label>عنوان</label><input name="title" value="${esc(s ? s.title : "")}" required maxlength="200"></div>
        <div class="form-row"><label>متن کوتاه</label><input name="subtitle" value="${esc(s ? s.subtitle : "")}" maxlength="300"></div>
        <div class="form-row"><label>لینک به</label>
          <select name="target">
            ${targetOptions.map((o) => `<option value="${esc(o.value)}" ${s && currentTarget(s) === o.value ? "selected" : ""}>${esc(o.label)}</option>`).join("")}
          </select>
        </div>
        <div class="form-row"><label>تصویر</label><input type="file" name="image" accept="image/*"></div>
        <p class="error-text" id="slide-error" hidden></p>
        <div class="actions">
          <button class="btn btn-primary" type="submit">ذخیره</button>
          <button class="btn" type="button" id="cancel-slide">انصراف</button>
        </div>
      </form>
    </section>`;

  document.getElementById("cancel-slide").onclick = () => (area.innerHTML = "");
  document.getElementById("slide-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await adminApi(s ? `/slides/${s.id}` : "/slides", { method: s ? "PATCH" : "POST", form: new FormData(e.target) });
      toast("اسلاید ذخیره شد.");
      load();
    } catch (ex) {
      const err = document.getElementById("slide-error");
      err.textContent = ex.message;
      err.hidden = false;
    }
  });
}

// ---------- نظرات ----------

function renderReviews() {
  const main = mainBox();
  const f = state.reviewFilter;
  const list = state.data.reviews;
  main.innerHTML = `
    <h1>نظرات کاربران</h1>
    <div class="filters">
      ${[["pending", "در انتظار"], ["approved", "تأیید شده"], ["rejected", "رد شده"], ["all", "همه"]]
        .map(([k, l]) => `<button class="filter-chip ${f === k ? "active" : ""}" data-f="${k}">${l}</button>`)
        .join("")}
    </div>
    ${list.length
      ? list
          .map((r) => {
            const product = state.data.products.find((p) => p.id === r.productId);
            return `
          <div class="review-admin">
            <div class="review-top">
              <strong>${esc(r.userName)}</strong>
              <span>${esc(product ? product.name : "محصول حذف‌شده")}</span>
              <span>${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</span>
              <span class="status s-${esc(r.status)}">${REVIEW_STATUS[r.status] || esc(r.status)}</span>
            </div>
            <p class="review-text">${esc(r.comment)}</p>
            <small>${dateFa(r.date)}</small>
            <div class="row-actions">
              ${r.status !== "approved" ? `<button class="btn btn-sm" data-set="approved" data-id="${r.id}">تأیید</button>` : ""}
              ${r.status !== "rejected" ? `<button class="btn btn-sm" data-set="rejected" data-id="${r.id}">رد</button>` : ""}
              <button class="btn btn-sm btn-danger" data-del="${r.id}">حذف</button>
            </div>
          </div>`;
          })
          .join("")
      : `<p class="empty">نظری در این بخش نیست.</p>`}`;

  main.querySelectorAll("[data-f]").forEach((b) => {
    b.onclick = () => {
      state.reviewFilter = b.dataset.f;
      load();
    };
  });
  main.querySelectorAll("[data-set]").forEach((b) => {
    b.onclick = async () => {
      try {
        await adminApi(`/reviews/${b.dataset.id}`, { method: "PATCH", body: { status: b.dataset.set } });
        toast("وضعیت نظر به‌روز شد.");
        load();
      } catch (ex) {
        toast(ex.message, false);
      }
    };
  });
  main.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => deleteItem(`/reviews/${b.dataset.del}`, "نظر حذف شود؟")));
}

// ---------- چت ----------

function renderChat() {
  const main = mainBox();
  const convs = state.data.convs;
  const msgs = state.data.msgs;
  main.innerHTML = `
    <h1>چت پشتیبانی</h1>
    <div class="chat-layout">
      <div class="conv-list">
        ${convs.length
          ? convs
              .map(
                (c) => `
          <button class="conv ${state.openConv === c.conv ? "active" : ""}" data-conv="${esc(c.conv)}">
            <strong>${esc(c.userName)}</strong>
            <small dir="ltr">${esc(c.userPhone)}</small>
            <span>${esc(c.lastText.slice(0, 45))}</span>
          </button>`
              )
              .join("")
          : `<p class="empty">گفتگویی وجود ندارد.</p>`}
      </div>
      <div class="chat-thread">
        ${
          state.openConv
            ? `<div class="msg-box">
                ${msgs.map((m) => `<div class="msg msg-${esc(m.from)}"><span>${esc(m.text)}</span></div>`).join("")}
               </div>
               <form id="reply-form" class="inline-form">
                 <input name="text" placeholder="پاسخ خود را بنویسید..." maxlength="1000" required>
                 <button class="btn btn-primary">ارسال</button>
               </form>`
            : `<p class="empty">یک گفتگو را انتخاب کنید.</p>`
        }
      </div>
    </div>`;

  main.querySelectorAll("[data-conv]").forEach((b) => {
    b.onclick = () => {
      state.openConv = b.dataset.conv;
      load();
    };
  });
  const box = main.querySelector(".msg-box");
  if (box) box.scrollTop = box.scrollHeight;

  const reply = document.getElementById("reply-form");
  if (reply) {
    reply.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await adminApi(`/chat/${encodeURIComponent(state.openConv)}`, { method: "POST", body: { text: e.target.text.value } });
        load();
      } catch (ex) {
        toast(ex.message, false);
      }
    });
  }
}

// ---------- کاربران ----------

function renderUsers() {
  const main = mainBox();
  main.innerHTML = `
    <h1>کاربران</h1>
    <div class="table-wrap">
      <table>
        <thead><tr><th>نام</th><th>موبایل</th><th>سفارش</th><th>نظر</th><th>آخرین ورود</th><th></th></tr></thead>
        <tbody>
          ${state.data.users.length
            ? state.data.users
                .map(
                  (u) => `
              <tr>
                <td>${esc(u.name)}</td>
                <td dir="ltr">${esc(u.phone)}</td>
                <td>${fa(u.orderCount)}</td>
                <td>${fa(u.reviewCount)}</td>
                <td>${dateFa(u.lastLogin)}</td>
                <td class="row-actions"><button class="btn btn-sm btn-danger" data-del="${u.id}">حذف</button></td>
              </tr>`
                )
                .join("")
            : `<tr><td colspan="6" class="empty">کاربری ثبت نشده است.</td></tr>`}
        </tbody>
      </table>
    </div>`;

  main.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => deleteItem(`/users/${b.dataset.del}`, "این کاربر حذف شود؟ سفارش‌های او حفظ می‌شوند.")));
}

// ---------- فضای ذخیره‌سازی ----------

function renderStorage() {
  const main = mainBox();
  const s = state.data.storage;
  main.innerHTML = `
    <h1>فضای ذخیره‌سازی</h1>
    <div class="card">
      <p>تعداد فایل: ${fa(s.files.length)} | حجم کل: ${mb(s.totalSize)} | بلااستفاده: ${fa(s.unusedCount)}</p>
      <button class="btn btn-primary" id="cleanup">پاک‌سازی فایل‌های بلااستفاده</button>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>فایل</th><th>نوع</th><th>حجم</th><th>تاریخ</th><th>وضعیت</th></tr></thead>
        <tbody>
          ${s.files
            .map(
              (f) => `
            <tr>
              <td><a href="${esc(f.path)}" target="_blank" dir="ltr">${esc(f.path.split("/").pop())}</a></td>
              <td>${esc(f.kind)}</td>
              <td>${mb(f.size)}</td>
              <td>${dateFa(f.createdAt)}</td>
              <td><span class="status ${f.inUse ? "s-confirmed" : "s-rejected"}">${f.inUse ? "در استفاده" : "بلااستفاده"}</span></td>
            </tr>`
            )
            .join("") || `<tr><td colspan="5" class="empty">فایلی وجود ندارد.</td></tr>`}
        </tbody>
      </table>
    </div>`;

  document.getElementById("cleanup").onclick = async () => {
    if (!confirm("فایل‌های بلااستفاده حذف شوند؟")) return;
    try {
      const r = await adminApi("/storage/cleanup", { method: "POST" });
      toast(`${fa(r.removed)} فایل حذف شد.`);
      load();
    } catch (e) {
      toast(e.message, false);
    }
  };
}

// ---------- تنظیمات فروشگاه ----------

function renderSettings() {
  const main = mainBox();
  const st = state.data.settings || {};
  const bank = st.bank || {};
  const hours = (st.hours || []).map((h) => `${h.label} | ${h.time}`).join("\n");
  const notes = (st.paymentNotes || []).join("\n");

  main.innerHTML = `
    <h1>تنظیمات فروشگاه</h1>
    <div class="grid2">
      <section class="card">
        <h2>اطلاعات فروشگاه</h2>
        <form id="shop-form">
          <div class="form-row"><label>نام فروشگاه</label><input name="name" value="${esc(st.name || "")}" maxlength="100"></div>
          <div class="form-row"><label>زیرعنوان</label><input name="subtitle" value="${esc(st.subtitle || "")}" maxlength="200"></div>
          <div class="form-row"><label>تلفن</label><input name="phone" dir="ltr" value="${esc(st.phone || "")}" maxlength="20"></div>
          <div class="form-row"><label>آدرس</label><textarea name="address" rows="2" maxlength="300">${esc(st.address || "")}</textarea></div>
          <div class="form-row"><label>ساعت کاری (هر خط: برچسب | ساعت)</label><textarea name="hours" rows="3">${esc(hours)}</textarea></div>
          <button class="btn btn-primary" type="submit">ذخیره اطلاعات</button>
        </form>
      </section>

      <section class="card">
        <h2>عکس مغازه</h2>
        ${st.photo ? `<img class="thumb" src="${esc(st.photo)}" alt="" style="width:160px;height:auto">` : `<p class="hint">عکسی ثبت نشده است.</p>`}
        <form id="photo-form">
          <div class="form-row"><input type="file" name="photo" accept="image/*" required></div>
          <button class="btn" type="submit">آپلود عکس</button>
        </form>
      </section>
    </div>

    <section class="card danger-zone">
      <h2>اطلاعات کارت‌به‌کارت (فقط برای سفارش‌های قدیمی)</h2>
      <p class="hint">این بخش تا پایان پرداخت سفارش‌های قدیمی نگه داشته می‌شود. سفارش‌های جدید از درگاه پرداخت می‌شوند.</p>
      <form id="bank-form">
        <div class="form-row"><label>نام بانک</label><input name="bankName" value="${esc(bank.bankName || "")}" maxlength="100"></div>
        <div class="form-row"><label>شماره کارت</label><input name="cardNumber" dir="ltr" value="${esc(bank.cardNumber || "")}" maxlength="30"></div>
        <div class="form-row"><label>نام صاحب کارت</label><input name="holder" value="${esc(bank.holder || "")}" maxlength="100"></div>
        <div class="form-row"><label>نکات پرداخت (هر خط یک نکته)</label><textarea name="paymentNotes" rows="2">${esc(notes)}</textarea></div>
        <button class="btn" type="submit">ذخیره</button>
      </form>
    </section>`;

  document.getElementById("shop-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const hoursList = String(f.get("hours") || "")
      .split("\n")
      .map((line) => line.split("|").map((x) => x.trim()))
      .filter((p) => p[0] && p[1])
      .map(([label, time]) => ({ label, time }));
    try {
      await adminApi("/settings", {
        method: "PATCH",
        body: { name: f.get("name"), subtitle: f.get("subtitle"), phone: f.get("phone"), address: f.get("address"), hours: hoursList }
      });
      toast("اطلاعات فروشگاه ذخیره شد.");
    } catch (ex) {
      toast(ex.message, false);
    }
  });

  document.getElementById("photo-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await adminApi("/settings/photo", { method: "POST", form: new FormData(e.target) });
      toast("عکس ذخیره شد.");
      load();
    } catch (ex) {
      toast(ex.message, false);
    }
  });

  document.getElementById("bank-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await adminApi("/settings", {
        method: "PATCH",
        body: {
          bank: { bankName: f.get("bankName"), cardNumber: f.get("cardNumber"), holder: f.get("holder") },
          paymentNotes: String(f.get("paymentNotes") || "").split("\n").map((x) => x.trim()).filter(Boolean)
        }
      });
      toast("اطلاعات کارت ذخیره شد.");
    } catch (ex) {
      toast(ex.message, false);
    }
  });
}

// ---------- راه‌اندازی ----------

document.addEventListener("DOMContentLoaded", () => {
  if (!adminGetToken()) {
    renderLogin();
    return;
  }

  // یک‌بار برای کل پنل: کلیک روی تب‌ها و خروج
  root.addEventListener("click", (e) => {
    const tabBtn = e.target.closest("button[data-tab]");
    if (tabBtn) {
      state.tab = tabBtn.dataset.tab;
      state.openOrder = null;
      state.openConv = null;
      shell();
      load();
      return;
    }
    if (e.target.id === "logout") logoutAdmin();
  });

  shell();
  load();
});