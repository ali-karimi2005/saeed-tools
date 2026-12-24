// فعال‌سازی لودینگ اولیه
try {
  if (!sessionStorage.getItem("st-loaded")) {
    document.documentElement.classList.add("loading-screen-active");
  }
} catch (e) {}

/*
  منطق صفحات کاربر. همه‌ی داده‌ها از سرور خوانده و به سرور فرستاده می‌شوند.
*/

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ORDER_STATUS = {
  awaiting_payment: "منتظر پرداخت",
  awaiting_receipt: "منتظر ارسال رسید",
  receipt_submitted: "در انتظار تأیید",
  confirmed: "تأیید شده",
  rejected: "رد شده"
};
const REVIEW_STATUS = { pending: "در انتظار تأیید", approved: "تأیید شده", rejected: "رد شده" };
const CART_KEY = "saeed-tools-cart";
const RECEIPT_MAX_MB = 6;
const MAX_QTY = 20;

// ---------- ابزارهای کمکی ----------

function faNum(value) {
  return String(value).replace(/\d/g, (d) => FA_DIGITS[d]);
}

function formatPrice(value) {
  return Number(value).toLocaleString("fa-IR") + " تومان";
}

function findProduct(id) {
  return PRODUCTS.find((p) => p.id === Number(id));
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

function stars(n) {
  return "★".repeat(n) + "☆".repeat(5 - n);
}

function safeNext(raw) {
  const v = raw || "dashboard.html";
  return /^[a-z-]+\.html(\?[\w=&%.-]*)?$/i.test(v) ? v : "dashboard.html";
}

// ---------- سئو: عنوان، توضیح متا و canonical ----------

function setMeta(name, content) {
  let el = document.querySelector(`meta[name="${name}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.name = name;
    document.head.appendChild(el);
  }
  el.content = content;
}

function setCanonical(url) {
  let el = document.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement("link");
    el.rel = "canonical";
    document.head.appendChild(el);
  }
  el.href = url;
}

// ---------- سبد خرید (فقط در مرورگر) ----------

function getCart() {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY)) || [];
  } catch (e) {
    return [];
  }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateCartBadge();
}

function addToCart(productId, qty = 1) {
  const cart = getCart();
  const item = cart.find((i) => i.id === Number(productId));
  if (item) item.qty = Math.min(MAX_QTY, item.qty + qty);
  else cart.push({ id: Number(productId), qty: Math.min(MAX_QTY, qty) });
  saveCart(cart);
}

function updateQty(productId, qty) {
  saveCart(
    getCart()
      .map((i) => (i.id === Number(productId) ? { ...i, qty: Math.min(MAX_QTY, qty) } : i))
      .filter((i) => i.qty > 0)
  );
}

function removeFromCart(productId) {
  saveCart(getCart().filter((i) => i.id !== Number(productId)));
}

function cartCount() {
  return getCart().reduce((sum, i) => sum + i.qty, 0);
}

function cartTotal() {
  return getCart().reduce((sum, i) => {
    const p = findProduct(i.id);
    return p ? sum + p.price * i.qty : sum;
  }, 0);
}

function updateCartBadge() {
  const badge = document.querySelector("[data-cart-count]");
  if (badge) badge.textContent = faNum(cartCount());
}

// ---------- هدر و فوتر ----------

function renderHeader(activePage) {
  const header = document.getElementById("site-header");
  if (!header) return;
  const user = currentUser();
  const links = [
    { key: "home", href: "index.html", label: "خانه" },
    { key: "products", href: "products.html", label: "محصولات" },
    { key: "contact", href: "contact.html", label: "تماس با ما" }
  ];
  const nav = links
    .map((l) => `<a href="${l.href}" class="${l.key === activePage ? "active" : ""}">${l.label}</a>`)
    .join("");
  const account = user
    ? `<a href="dashboard.html" class="account-link ${activePage === "dashboard" ? "active" : ""}">حساب من</a>
       <button class="account-link logout" id="logout-btn">خروج</button>`
    : `<a href="auth.html" class="account-link">ورود / ثبت نام</a>`;

  header.innerHTML = `
    <div class="container header-inner">
      <a href="index.html" class="brand">
        <span class="brand-mark">ST</span>
        <span class="brand-text">${escapeHtml(SHOP.name || "saeed tools")}</span>
      </a>
      <nav class="main-nav">${nav}</nav>
      <div class="header-actions">
        <a href="cart.html" class="cart-link">
          سبد خرید
          <span class="cart-badge" data-cart-count>۰</span>
        </a>
        ${account}
        <a href="admin.html" class="admin-link">ورود پنل</a>
      </div>
    </div>`;

  const logout = document.getElementById("logout-btn");
  if (logout) {
    logout.onclick = () => {
      logoutUser();
      location.href = "index.html";
    };
  }
}

function renderFooter() {
  const footer = document.getElementById("site-footer");
  if (!footer) return;
  footer.innerHTML = `
    <div class="container footer-inner">
      <div>
        <strong>${escapeHtml(SHOP.name || "")}</strong>
        <p>${escapeHtml(SHOP.subtitle || "")}</p>
      </div>
      <div>
        <p>${escapeHtml(SHOP.address || "")}</p>
        <p>تلفن: <span dir="ltr">${escapeHtml(SHOP.phone || "")}</span></p>
      </div>
    </div>
    <div class="footer-bottom">© ${new Date().toLocaleDateString("fa-IR", { year: "numeric" })} ${escapeHtml(SHOP.name || "")}</div>`;
}

// ---------- اسلایدر ----------

function slideHref(s) {
  if (!s.link) return "";
  if (s.link.type === "product") return `product.html?id=${encodeURIComponent(s.link.value)}`;
  if (s.link.type === "category") return `products.html?cat=${encodeURIComponent(s.link.value)}`;
  return "";
}

function initSlider() {
  const box = document.getElementById("hero-slider");
  if (!box || !SLIDES.length) return;

  box.innerHTML = `
    <div class="slides">
      ${SLIDES.map((s, idx) => {
        const url = fileUrl(s.image) || "images/tools-bg.jpg";
        const href = slideHref(s);
        return `
          <article class="slide ${idx === 0 ? "active" : ""}"
            style="background-image: linear-gradient(rgba(28,28,28,.55), rgba(28,28,28,.78)), url('${encodeURI(url)}');">
            <div class="slide-inner">
              <h1>${escapeHtml(s.title)}</h1>
              ${s.subtitle ? `<p>${escapeHtml(s.subtitle)}</p>` : ""}
              ${href ? `<a href="${escapeHtml(href)}" class="btn btn-primary">مشاهده</a>` : ""}
            </div>
          </article>`;
      }).join("")}
    </div>
    ${
      SLIDES.length > 1
        ? `<button class="slide-nav next" aria-label="اسلاید بعدی">‹</button>
           <button class="slide-nav prev" aria-label="اسلاید قبلی">›</button>
           <div class="dots">${SLIDES.map((_, idx) => `<span class="dot ${idx === 0 ? "active" : ""}" data-i="${idx}"></span>`).join("")}</div>`
        : ""
    }`;

  const slides = [...box.querySelectorAll(".slide")];
  const dots = [...box.querySelectorAll(".dot")];
  let index = 0;
  let timer = null;

  const go = (n) => {
    slides[index].classList.remove("active");
    if (dots[index]) dots[index].classList.remove("active");
    index = (n + slides.length) % slides.length;
    slides[index].classList.add("active");
    if (dots[index]) dots[index].classList.add("active");
  };
  const restart = () => {
    clearInterval(timer);
    if (slides.length > 1) timer = setInterval(() => go(index + 1), 5000);
  };

  const next = box.querySelector(".next");
  const prev = box.querySelector(".prev");
  if (next) next.addEventListener("click", () => { go(index + 1); restart(); });
  if (prev) prev.addEventListener("click", () => { go(index - 1); restart(); });
  dots.forEach((d) => d.addEventListener("click", () => { go(Number(d.dataset.i)); restart(); }));
  restart();
}

// ---------- محصولات ----------

function renderProductCard(p) {
  const img = fileUrl(p.image);
  const stock = p.inStock ? "" : `<span class="badge-out">ناموجود</span>`;
  return `
    <a href="product.html?id=${encodeURIComponent(p.id)}" class="product-card">
      <div class="product-image">
        ${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(p.name)}">` : `<span class="placeholder">${escapeHtml(p.name.charAt(0))}</span>`}
        ${stock}
      </div>
      <div class="product-body">
        <h3>${escapeHtml(p.name)}</h3>
        <p class="price">${formatPrice(p.price)}</p>
      </div>
    </a>`;
}

function initHome() {
  initSlider();
  const cats = document.getElementById("home-categories");
  if (cats) {
    cats.innerHTML = CATEGORIES.map(
      (c) => `<a href="products.html?cat=${encodeURIComponent(c.id)}" class="category-card">${escapeHtml(c.name)}</a>`
    ).join("");
  }
  const featured = document.getElementById("featured-products");
  if (featured) featured.innerHTML = PRODUCTS.slice(0, 4).map(renderProductCard).join("");
}

function initProducts() {
  const currentCat = new URLSearchParams(location.search).get("cat");
  const filters = document.getElementById("category-filters");
  const grid = document.getElementById("products-grid");
  const title = document.getElementById("products-title");

  const all = [{ id: "all", name: "همه" }, ...CATEGORIES];
  filters.innerHTML = all
    .map((c) => {
      const isActive = (c.id === "all" && !currentCat) || String(c.id) === String(currentCat);
      const href = c.id === "all" ? "products.html" : `products.html?cat=${encodeURIComponent(c.id)}`;
      return `<a href="${href}" class="filter-chip ${isActive ? "active" : ""}">${escapeHtml(c.name)}</a>`;
    })
    .join("");

  const catName = CATEGORIES.find((c) => String(c.id) === String(currentCat));
  const list = catName
    ? PRODUCTS.filter((p) => String(p.category) === String(currentCat))
    : currentCat
      ? []
      : PRODUCTS;

  const pageTitle = catName
    ? `${catName.name} | خرید ابزار در بندرعباس`
    : "خرید انواع ابزار دستی و برقی در بندرعباس";

  title.textContent = catName ? catName.name : "همه محصولات";
  document.title = `${pageTitle} | ${SHOP.name || "SAEED TOOLS"}`;
  setMeta(
    "description",
    catName
      ? `خرید ${catName.name} از فروشگاه ابزار سعید در بندرعباس. مشاهده محصولات و قیمت‌ها.`
      : "مشاهده و خرید انواع ابزار دستی، برقی و صنعتی از فروشگاه ابزار سعید در بندرعباس."
  );
  setCanonical(location.origin + location.pathname + (catName ? `?cat=${encodeURIComponent(currentCat)}` : ""));

  grid.innerHTML = list.length
    ? list.map(renderProductCard).join("")
    : `<p class="empty">محصولی در این دسته‌بندی وجود ندارد.</p>`;
}

function initProduct() {
  const id = new URLSearchParams(location.search).get("id");
  const p = findProduct(id);
  const box = document.getElementById("product-detail");

  if (!p) {
    box.innerHTML = `<p class="empty">محصول پیدا نشد. <a href="products.html">بازگشت به محصولات</a></p>`;
    document.getElementById("reviews-section").hidden = true;
    return;
  }

  const cat = CATEGORIES.find((c) => c.id === p.category);
  const img = fileUrl(p.image);

  document.title = `${p.name} | ${SHOP.name || "SAEED TOOLS"}`;
  setMeta("description", (p.description || `خرید ${p.name} از فروشگاه ابزار سعید در بندرعباس`).slice(0, 160));
  setCanonical(location.origin + location.pathname + location.search);

  box.innerHTML = `
    <div class="detail-image">
      ${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(p.name)}">` : `<span class="placeholder big">${escapeHtml(p.name.charAt(0))}</span>`}
    </div>
    <div class="detail-info">
      <p class="crumb"><a href="products.html?cat=${encodeURIComponent(p.category)}">${escapeHtml(cat ? cat.name : "")}</a></p>
      <h1>${escapeHtml(p.name)}</h1>
      <p class="price big">${formatPrice(p.price)}</p>
      <p class="desc">${escapeHtml(p.description)}</p>
      <p class="stock ${p.inStock ? "in" : "out"}">${p.inStock ? "موجود در انبار" : "ناموجود"}</p>
      ${
        p.inStock
          ? `<div class="qty-row">
               <label for="qty">تعداد:</label>
               <input type="number" id="qty" min="1" max="${MAX_QTY}" value="1">
             </div>
             <button class="btn btn-primary" id="add-btn">افزودن به سبد خرید</button>
             <p class="added-msg" id="added-msg" hidden>به سبد خرید اضافه شد ✓</p>`
          : `<button class="btn" disabled>ناموجود</button>`
      }
    </div>`;

  const addBtn = document.getElementById("add-btn");
  if (addBtn) {
    addBtn.addEventListener("click", () => {
      const raw = parseInt(document.getElementById("qty").value, 10) || 1;
      const qty = Math.min(MAX_QTY, Math.max(1, raw));
      addToCart(p.id, qty);
      document.getElementById("added-msg").hidden = false;
    });
  }

  renderReviews(p);
}

// ---------- نظرات محصول ----------

async function renderReviews(p) {
  const box = document.getElementById("reviews");
  if (!box) return;
  const user = currentUser();
  const here = encodeURIComponent(`product.html?id=${p.id}`);

  let approved;
  let mine = null;
  try {
    approved = await api(`/products/${p.id}/reviews`, { auth: false });
    if (user) {
      const mineList = await api("/me/reviews");
      mine = mineList.find((r) => r.productId === p.id) || null;
    }
  } catch (e) {
    box.innerHTML = `<p class="error-text">${escapeHtml(e.message)}</p>`;
    return;
  }

  const avg = approved.length ? approved.reduce((s, r) => s + r.rating, 0) / approved.length : 0;
  const list = approved.length
    ? approved
        .map(
          (r) => `
          <div class="review">
            <div class="review-head">
              <strong>${escapeHtml(r.userName)}</strong>
              <span class="stars">${stars(r.rating)}</span>
            </div>
            <p>${escapeHtml(r.comment)}</p>
            <small>${faNum(new Date(r.date).toLocaleDateString("fa-IR"))}</small>
          </div>`
        )
        .join("")
    : `<p class="empty">هنوز نظری برای این محصول ثبت نشده است.</p>`;

  let form;
  if (!user) {
    form = `<p class="hint">برای ثبت نظر، ابتدا <a href="auth.html?next=${here}">وارد حساب کاربری</a> شوید.</p>`;
  } else if (mine) {
    form = `<p class="hint">نظر شما برای این محصول ثبت شده و وضعیت آن: <strong>${REVIEW_STATUS[mine.status]}</strong></p>`;
  } else {
    form = `
      <form id="review-form" class="review-form">
        <label>امتیاز شما</label>
        <div class="star-input">
          ${[5, 4, 3, 2, 1].map((n) => `<input type="radio" id="s${n}" name="rating" value="${n}"><label for="s${n}">★</label>`).join("")}
        </div>
        <textarea name="comment" rows="3" required minlength="3" maxlength="1000" placeholder="نظر خود را بنویسید..."></textarea>
        <button class="btn btn-primary" type="submit">ثبت نظر</button>
        <p class="hint">نظر شما پس از تأیید مدیر نمایش داده می‌شود.</p>
        <p class="error" id="review-error" hidden></p>
      </form>`;
  }

  box.innerHTML = `
    <h2>نظرات کاربران</h2>
    <p class="rating-summary">
      ${approved.length ? `<span class="stars big">${stars(Math.round(avg))}</span> ${faNum(avg.toFixed(1))} از ۵ (${faNum(approved.length)} نظر)` : "هنوز امتیازی ثبت نشده است."}
    </p>
    ${list}
    <div class="review-box">${form}</div>`;

  const reviewForm = document.getElementById("review-form");
  if (reviewForm) {
    reviewForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = reviewForm.querySelector("button[type=submit]");
      const f = new FormData(reviewForm);
      const err = document.getElementById("review-error");
      btn.disabled = true;
      try {
        await api(`/products/${p.id}/reviews`, {
          method: "POST",
          body: { rating: Number(f.get("rating")), comment: String(f.get("comment") || "") }
        });
        renderReviews(p);
      } catch (ex) {
        err.textContent = ex.message;
        err.hidden = false;
        btn.disabled = false;
      }
    });
  }
}

// ---------- سبد خرید ----------

function initCart() {
  const box = document.getElementById("cart-box");
  const cart = getCart().filter((i) => findProduct(i.id));

  if (!cart.length) {
    box.innerHTML = `
      <p class="empty">سبد خرید شما خالی است.</p>
      <div class="center"><a href="products.html" class="btn btn-primary">مشاهده محصولات</a></div>`;
    return;
  }

  const rows = cart
    .map((i) => {
      const p = findProduct(i.id);
      return `
        <div class="cart-row">
          <div class="cart-name">
            <a href="product.html?id=${p.id}">${escapeHtml(p.name)}</a>
            <p class="price">${formatPrice(p.price)}</p>
          </div>
          <div class="qty-control">
            <button data-act="dec" data-id="${p.id}">−</button>
            <span>${faNum(i.qty)}</span>
            <button data-act="inc" data-id="${p.id}" ${i.qty >= MAX_QTY ? "disabled" : ""}>+</button>
          </div>
          <div class="cart-line">${formatPrice(p.price * i.qty)}</div>
          <button class="remove-btn" data-act="remove" data-id="${p.id}">حذف</button>
        </div>`;
    })
    .join("");

  box.innerHTML = `
    <div class="cart-list">${rows}</div>
    <div class="cart-summary">
      <p>جمع کل: <strong>${formatPrice(cartTotal())}</strong></p>
      <a href="checkout.html" class="btn btn-primary">ادامه و ثبت سفارش</a>
    </div>`;

  box.onclick = (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const id = btn.dataset.id;
    const current = getCart().find((i) => i.id === Number(id));
    if (!current) return;
    if (btn.dataset.act === "inc") updateQty(id, current.qty + 1);
    if (btn.dataset.act === "dec") updateQty(id, current.qty - 1);
    if (btn.dataset.act === "remove") removeFromCart(id);
    initCart();
  };
}

// ---------- ثبت سفارش و پرداخت آنلاین ----------

function needLoginBox(message, next) {
  return `
    <div class="need-login">
      <p>${escapeHtml(message)}</p>
      <div class="actions center">
        <a class="btn btn-primary" href="auth.html?next=${encodeURIComponent(next)}">ورود</a>
        <a class="btn" href="auth.html?next=${encodeURIComponent(next)}">ثبت‌نام</a>
      </div>
    </div>`;
}

// شروع پرداخت: سرور آدرس درگاه را می‌دهد و کاربر به آنجا منتقل می‌شود
async function startOnlinePayment(orderId) {
  const r = await api(`/orders/${encodeURIComponent(orderId)}/pay`, { method: "POST" });
  if (!r || !r.paymentUrl) throw new Error("آدرس پرداخت دریافت نشد.");
  location.href = r.paymentUrl;
}

function initCheckout() {
  const box = document.getElementById("checkout-box");
  const user = currentUser();

  if (!user) {
    box.innerHTML = `<h1>ثبت سفارش</h1>${needLoginBox("برای ثبت سفارش ابتدا باید وارد حساب کاربری خود شوید.", "checkout.html")}`;
    return;
  }

  const cart = getCart().filter((i) => findProduct(i.id));
  if (!cart.length) {
    box.innerHTML = `<p class="empty">سبد خرید شما خالی است. <a href="products.html">خرید از فروشگاه</a></p>`;
    return;
  }
  renderOrderForm(box, cart, user);
}

function renderOrderForm(box, cart, user) {
  const items = cart
    .map((i) => `<li>${escapeHtml(findProduct(i.id).name)} × ${faNum(i.qty)}</li>`)
    .join("");

  box.innerHTML = `
    <h1>ثبت سفارش</h1>
    <ul class="order-items">${items}</ul>
    <p class="checkout-total">جمع سفارش: <strong>${formatPrice(cartTotal())}</strong></p>
    <div class="error" id="form-error" hidden></div>
    <form id="checkout-form" novalidate>
      <div class="form-row">
        <label for="name">نام و نام خانوادگی</label>
        <input type="text" id="name" name="name" value="${escapeHtml(user.name)}" required>
      </div>
      <div class="form-row">
        <label for="phone">شماره موبایل</label>
        <input type="tel" id="phone" name="phone" dir="ltr" value="${escapeHtml(user.phone)}" required>
      </div>
      <div class="form-row">
        <label for="address">آدرس (اختیاری)</label>
        <textarea id="address" name="address" rows="3"></textarea>
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%">ادامه و پرداخت آنلاین</button>
    </form>`;

  const form = document.getElementById("checkout-form");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button[type=submit]");
    const f = new FormData(form);
    const err = document.getElementById("form-error");
    err.hidden = true;
    btn.disabled = true;
    btn.textContent = "در حال ثبت سفارش...";

    let created;
    try {
      created = await api("/orders", {
        method: "POST",
        body: {
          customer: {
            name: String(f.get("name") || ""),
            phone: String(f.get("phone") || ""),
            address: String(f.get("address") || "")
          },
          items: cart.map((i) => ({ id: i.id, qty: i.qty }))
        }
      });
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      btn.disabled = false;
      btn.textContent = "ادامه و پرداخت آنلاین";
      return;
    }

    // سبد تا تأیید پرداخت پاک نمی‌شود
    btn.textContent = "انتقال به درگاه پرداخت...";
    try {
      await startOnlinePayment(created.order.id);
    } catch (ex) {
      // سفارش ثبت شده؛ کاربر می‌تواند از داشبورد دوباره پرداخت کند
      box.innerHTML = `
        <div class="need-login">
          <p>سفارش شما با کد <strong>${escapeHtml(created.order.id)}</strong> ثبت شد، اما انتقال به درگاه انجام نشد.</p>
          <p class="hint">${escapeHtml(ex.message)}</p>
          <div class="actions center">
            <a class="btn btn-primary" href="dashboard.html">رفتن به حساب کاربری و پرداخت</a>
          </div>
        </div>`;
    }
  });
}

// ---------- ورود و ثبت‌نام ----------

function initAuth() {
  const box = document.getElementById("auth-box");
  const params = new URLSearchParams(location.search);
  const next = safeNext(params.get("next"));
  if (currentUser()) {
    location.href = next;
    return;
  }

  const notice =
    params.get("pw") === "changed"
      ? `<p class="ok">رمز شما تغییر کرد؛ لطفاً دوباره وارد شوید.</p>`
      : "";

  let mode = "login";
  box.innerHTML = `
    ${notice}
    <div class="auth-tabs">
      <button type="button" class="active" data-mode="login">ورود</button>
      <button type="button" data-mode="register">ثبت‌نام</button>
    </div>
    <form id="auth-form">
      <div class="form-row" id="name-row" hidden>
        <label for="a-name">نام و نام خانوادگی</label>
        <input id="a-name" name="name" maxlength="100">
      </div>
      <div class="form-row">
        <label for="a-phone">شماره موبایل</label>
        <input id="a-phone" name="phone" dir="ltr" placeholder="09xxxxxxxxx" required>
      </div>
      <div class="form-row">
        <label for="a-pass">رمز عبور</label>
        <input id="a-pass" name="password" type="password" required minlength="8">
      </div>
      <p class="hint" id="register-hint" hidden>رمز عبور باید حداقل ۸ کاراکتر باشد.</p>
      <div class="error" id="auth-error" hidden></div>
      <button class="btn btn-primary" id="auth-submit" style="width:100%">ورود</button>
    </form>`;

  const err = document.getElementById("auth-error");
  box.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.onclick = () => {
      mode = btn.dataset.mode;
      box.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("active", b === btn));
      document.getElementById("name-row").hidden = mode === "login";
      document.getElementById("register-hint").hidden = mode === "login";
      document.getElementById("auth-submit").textContent = mode === "login" ? "ورود" : "ثبت‌نام";
      err.hidden = true;
    };
  });

  document.getElementById("auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById("auth-submit");
    const f = new FormData(e.target);
    submitBtn.disabled = true;
    try {
      if (mode === "login") {
        await loginUser(f.get("phone"), f.get("password"));
      } else {
        await registerUser({ name: f.get("name"), phone: f.get("phone"), password: f.get("password") });
      }
      location.href = next;
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      submitBtn.disabled = false;
    }
  });
}

// ---------- داشبورد کاربر ----------

function paymentBannerHtml(params) {
  const payment = params.get("payment");
  const orderId = params.get("order") || "";
  if (payment === "ok") {
    return `
      <div class="success-box">
        <h2>پرداخت با موفقیت انجام شد</h2>
        <p>کد سفارش: <strong>${escapeHtml(orderId)}</strong></p>
        <p>از خرید شما سپاسگزاریم.</p>
      </div>`;
  }
  if (payment === "failed") {
    return `<p class="error-text">پرداخت انجام نشد یا لغو شد. از همین صفحه می‌توانید دوباره پرداخت کنید.</p>`;
  }
  if (payment === "unknown") {
    return `<p class="error-text">تراکنش پیدا نشد. اگر مبلغی پرداخت شده، با پشتیبانی تماس بگیرید.</p>`;
  }
  return "";
}

function orderCardHtml(o) {
  const items = o.items.map((i) => `<li>${escapeHtml(i.name)} × ${faNum(i.qty)}</li>`).join("");

  let action = "";
  if (o.status === "awaiting_payment") {
    action = `<button class="btn btn-primary" data-act="pay" data-id="${escapeHtml(o.id)}">پرداخت آنلاین</button>`;
  } else if (o.status === "awaiting_receipt" || (o.status === "receipt_submitted" && !o.receipt)) {
    // سفارش‌های کارت‌به‌کارتی قدیمی
    action = `
      <form class="receipt-form" data-form="receipt" data-id="${escapeHtml(o.id)}">
        <label>آپلود فیش واریزی (حداکثر ${faNum(RECEIPT_MAX_MB)} مگابایت)</label>
        <input type="file" name="receipt" accept="image/*,application/pdf" required>
        <button class="btn btn-primary">ارسال رسید</button>
        <p class="error" hidden></p>
      </form>`;
  }

  const note =
    o.status === "confirmed"
      ? `<p class="ok">پرداخت این سفارش تأیید شده است. سپاس از خرید شما.</p>`
      : o.status === "rejected"
      ? `<p class="error-text">این سفارش رد شده است. برای پیگیری از چت پشتیبانی استفاده کنید.</p>`
      : o.status === "awaiting_payment"
      ? `<p class="hint">پرداخت این سفارش هنوز انجام نشده است.</p>`
      : o.receipt
      ? `<p class="hint">فیش شما دریافت شده و در انتظار بررسی است.</p>`
      : "";

  return `
    <div class="order-row">
      <div class="order-summary" data-act="toggle">
        <strong>${escapeHtml(o.id)}</strong>
        <span class="status s-${escapeHtml(o.status)}">${ORDER_STATUS[o.status] || escapeHtml(o.status)}</span>
        <span>${formatPrice(o.total)}</span>
      </div>
      <div class="order-body" hidden>
        <ul>${items}</ul>
        ${note}
        ${action}
      </div>
    </div>`;
}

async function initDashboard() {
  const box = document.getElementById("dash-box");
  const user = currentUser();
  if (!user) {
    box.innerHTML = needLoginBox("برای مشاهده‌ی حساب کاربری ابتدا وارد شوید.", "dashboard.html");
    return;
  }

  const params = new URLSearchParams(location.search);
  const banner = paymentBannerHtml(params);
  // پرداخت موفق: سبد خرید پاک می‌شود
  if (params.get("payment") === "ok") saveCart([]);
  if (params.has("payment")) history.replaceState(null, "", location.pathname);

  let orders;
  let reviews;
  try {
    [orders, reviews] = await Promise.all([api("/orders"), api("/me/reviews")]);
  } catch (e) {
    box.innerHTML = `<p class="error-text">${escapeHtml(e.message)}</p>`;
    return;
  }
  const waiting = orders.filter((o) => o.status === "awaiting_payment" || o.status === "awaiting_receipt").length;

  box.innerHTML = `
    ${banner}
    <div class="dash-head">
      <h1>سلام ${escapeHtml(user.name)}</h1>
      <p>به حساب کاربری خود خوش آمدید.</p>
    </div>
    <div class="dash-stats">
      <div class="stat"><span>${faNum(orders.length)}</span>سفارش</div>
      <div class="stat"><span>${faNum(waiting)}</span>منتظر پرداخت</div>
      <div class="stat"><span>${faNum(reviews.length)}</span>نظر</div>
    </div>

    <section class="card">
      <h2>سفارش‌های من</h2>
      ${orders.length ? orders.map(orderCardHtml).join("") : `<p class="empty">هنوز سفارشی ثبت نکرده‌اید. <a href="products.html">مشاهده‌ی محصولات</a></p>`}
    </section>

    <section class="card">
      <h2>نظرات من</h2>
      ${
        reviews.length
          ? reviews
              .map(
                (r) => `
                <div class="review-row">
                  <span>${escapeHtml(productName(r.productId))}</span>
                  <span class="stars">${stars(r.rating)}</span>
                  <span class="status s-${escapeHtml(r.status)}">${REVIEW_STATUS[r.status]}</span>
                </div>`
              )
              .join("")
          : `<p class="empty">هنوز نظری ثبت نکرده‌اید.</p>`
      }
    </section>

    <section class="card">
      <h2>اطلاعات حساب</h2>
      <form id="profile-form" data-form="profile">
        <div class="form-row"><label>نام و نام خانوادگی</label><input name="name" value="${escapeHtml(user.name)}" required maxlength="100"></div>
        <div class="form-row"><label>شماره موبایل</label><input dir="ltr" value="${escapeHtml(user.phone)}" disabled></div>
        <div class="form-row"><label>رمز فعلی (فقط برای تغییر رمز)</label><input type="password" name="oldPassword"></div>
        <div class="form-row"><label>رمز جدید (حداقل ۸ کاراکتر)</label><input type="password" name="newPassword" minlength="8"></div>
        <p class="error" hidden></p>
        <p class="ok" id="profile-ok" hidden>اطلاعات ذخیره شد.</p>
        <button class="btn btn-primary">ذخیره تغییرات</button>
      </form>
    </section>

    <section class="card">
      <h2>پشتیبانی</h2>
      <p>سؤالات خود را از طریق چت آنلاین (دکمه‌ی 💬 پایین صفحه) برای ما بفرستید.</p>
      <button class="btn" id="open-chat">باز کردن چت</button>
    </section>`;

  box.onclick = async (e) => {
    const toggle = e.target.closest("[data-act='toggle']");
    if (toggle) {
      const body = toggle.nextElementSibling;
      body.hidden = !body.hidden;
      return;
    }

    const payBtn = e.target.closest("[data-act='pay']");
    if (payBtn) {
      payBtn.disabled = true;
      payBtn.textContent = "در حال انتقال به درگاه...";
      try {
        await startOnlinePayment(payBtn.dataset.id);
      } catch (ex) {
        alert(ex.message);
        payBtn.disabled = false;
        payBtn.textContent = "پرداخت آنلاین";
      }
      return;
    }

    if (e.target.id === "open-chat") document.getElementById("chat-fab").click();
  };

  box.onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target;
    const errBox = form.querySelector(".error");
    const submitBtn = form.querySelector("button");
    if (submitBtn) submitBtn.disabled = true;
    try {
      if (form.dataset.form === "receipt") {
        const file = form.receipt.files[0];
        if (!file) throw new Error("فایل رسید را انتخاب کنید.");
        if (file.size > RECEIPT_MAX_MB * 1024 * 1024) throw new Error(`حجم فایل بیشتر از ${faNum(RECEIPT_MAX_MB)} مگابایت است.`);
        await uploadReceipt(form.dataset.id, file);
        return initDashboard();
      }
      if (form.dataset.form === "profile") {
        const f = new FormData(form);
        const changingPassword = !!f.get("newPassword");
        const updated = await api("/me", {
          method: "PATCH",
          body: {
            name: String(f.get("name") || ""),
            oldPassword: String(f.get("oldPassword") || ""),
            newPassword: String(f.get("newPassword") || "")
          }
        });
        if (changingPassword) {
          // توکن قبلی باطل شده است؛ کاربر دوباره وارد می‌شود
          logoutUser();
          location.href = "auth.html?pw=changed&next=dashboard.html";
          return;
        }
        Object.assign(user, updated);
        document.getElementById("profile-ok").hidden = false;
        if (errBox) errBox.hidden = true;
      }
    } catch (ex) {
      if (errBox) {
        errBox.textContent = ex.message;
        errBox.hidden = false;
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  };
}

// آپلود فیش برای سفارش کارت‌به‌کارتی قدیمی
function uploadReceipt(orderId, file) {
  const fd = new FormData();
  fd.append("receipt", file);
  return api(`/orders/${encodeURIComponent(orderId)}/receipt`, { method: "POST", form: fd });
}

function productName(id) {
  const p = findProduct(id);
  return p ? p.name : "محصول حذف‌شده";
}

// ---------- تماس با ما ----------

function initContact() {
  const box = document.getElementById("contact-info");
  if (!box) return;
  const hours = (SHOP.hours || [])
    .map((h) => `<li><span>${escapeHtml(h.label)}:</span> ${escapeHtml(h.time)}</li>`)
    .join("");
  box.innerHTML = `
    <div class="contact-card"><h3>آدرس</h3><p>${escapeHtml(SHOP.address || "")}</p></div>
    <div class="contact-card"><h3>تلفن</h3><p><a href="tel:${escapeHtml(SHOP.phone || "")}" dir="ltr">${escapeHtml(SHOP.phone || "")}</a></p></div>
    <div class="contact-card"><h3>ساعت کاری</h3><ul class="hours">${hours}</ul></div>`;

  const photo = document.getElementById("shop-photo");
  const url = fileUrl(SHOP.photo);
  if (photo) {
    photo.innerHTML = url
      ? `<img src="${escapeHtml(url)}" alt="${escapeHtml(SHOP.name || "")}">`
      : `<span class="placeholder big">عکس مغازه</span>`;
  }
}

// ---------- چت آنلاین (فقط کاربر وارد شده) ----------

function drawChat(msgs) {
  const list = document.getElementById("chat-msgs");
  const user = currentUser();
  if (!list) return;
  list.innerHTML = msgs.length
    ? msgs.map((m) => `<div class="msg msg-${m.from === "customer" ? "customer" : m.from === "admin" ? "admin" : "bot"}"><span>${escapeHtml(m.text)}</span></div>`).join("")
    : `<div class="msg msg-bot"><span>سلام ${escapeHtml(user ? user.name : "")}! 👋 سؤال خود را بپرسید تا کارشناسان ما پاسخ دهند.</span></div>`;
  list.scrollTop = list.scrollHeight;
}

async function renderChat() {
  const list = document.getElementById("chat-msgs");
  const form = document.getElementById("chat-form");
  if (!list) return;
  const user = currentUser();
  form.hidden = !user;

  if (!user) {
    list.innerHTML = `<div class="msg msg-bot"><span>برای گفتگو با پشتیبانی ابتدا <a href="auth.html">وارد حساب کاربری</a> شوید.</span></div>`;
    return;
  }
  try {
    drawChat(await api("/chat"));
  } catch (e) {
    list.innerHTML = `<div class="msg msg-bot"><span>${escapeHtml(e.message)}</span></div>`;
  }
}

function initChat() {
  const wrap = document.createElement("div");
  wrap.innerHTML = `
    <button class="chat-fab" id="chat-fab" aria-label="پشتیبانی آنلاین">💬</button>
    <div class="chat-panel" id="chat-panel" hidden>
      <div class="chat-head">
        <span>پشتیبانی آنلاین</span>
        <button id="chat-close" aria-label="بستن">×</button>
      </div>
      <div class="chat-msgs" id="chat-msgs"></div>
      <form class="chat-form" id="chat-form">
        <input id="chat-input" placeholder="پیام خود را بنویسید..." autocomplete="off" maxlength="1000">
        <button class="btn btn-primary" type="submit">ارسال</button>
      </form>
    </div>`;
  document.body.appendChild(wrap);

  const panel = document.getElementById("chat-panel");
  let timer = null;

  const setOpen = (open) => {
    panel.hidden = !open;
    clearInterval(timer);
    if (open) {
      renderChat();
      timer = setInterval(renderChat, 3000);
    }
  };

  document.getElementById("chat-fab").onclick = () => setOpen(panel.hidden);
  document.getElementById("chat-close").onclick = () => setOpen(false);

  document.getElementById("chat-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("chat-input");
    const text = input.value.trim();
    if (!text || !currentUser()) return;
    try {
      const msgs = await api("/chat", { method: "POST", body: { text } });
      input.value = "";
      drawChat(msgs);
    } catch (ex) {
      alert(ex.message);
    }
  });
}

// ---------- لودینگ انیمیشنی (یک بار در هر نشست) ----------

function showLoader() {
  const loader = document.getElementById("site-loader");

  if (!loader) {
    document.documentElement.classList.remove("loading-screen-active");
    return;
  }

  let alreadyLoaded = false;
  try {
    alreadyLoaded = sessionStorage.getItem("st-loaded") === "1";
  } catch (e) {}

  if (alreadyLoaded) {
    loader.remove();
    document.documentElement.classList.remove("loading-screen-active");
    return;
  }

  try {
    sessionStorage.setItem("st-loaded", "1");
  } catch (e) {}

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  setTimeout(() => {
    loader.classList.add("hide");
    setTimeout(() => {
      loader.remove();
      document.documentElement.classList.remove("loading-screen-active");
    }, 700);
  }, reduce ? 0 : 2600);
}

// ---------- راه‌اندازی ----------

document.addEventListener("DOMContentLoaded", async () => {
  await initDb();
  const page = document.body.dataset.page;

  renderHeader(page);
  renderFooter();
  updateCartBadge();
  initChat();
  showLoader();

  switch (page) {
    case "home": initHome(); break;
    case "products": initProducts(); break;
    case "product": initProduct(); break;
    case "cart": initCart(); break;
    case "checkout": initCheckout(); break;
    case "contact": initContact(); break;
    case "dashboard": initDashboard(); break;
    case "auth": initAuth(); break;
  }
});