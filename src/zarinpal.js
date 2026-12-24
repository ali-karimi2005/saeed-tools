const config = require("./config");

const API_BASE = config.zarinpalSandbox
  ? "https://sandbox.zarinpal.com/pg/v4/payment"
  : "https://payment.zarinpal.com/pg/v4/payment";

const START_BASE = config.zarinpalSandbox
  ? "https://sandbox.zarinpal.com/pg/StartPay"
  : "https://www.zarinpal.com/pg/StartPay";

const CODE_OK = 100;
const CODE_ALREADY_VERIFIED = 101;

async function post(endpoint, body) {
  let res;
  try {
    res = await fetch(`${API_BASE}/${endpoint}.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000)
    });
  } catch (err) {
    const e = new Error("ارتباط با درگاه پرداخت برقرار نشد.");
    e.code = "NETWORK";
    throw e;
  }
  let json = null;
  try {
    json = await res.json();
  } catch (err) {
    json = null;
  }
  return { httpStatus: res.status, json };
}

function assertAmount(amountToman) {
  const n = Math.floor(Number(amountToman));
  if (!(n >= 1000)) throw new Error("مبلغ پرداخت معتبر نیست (حداقل ۱۰۰۰ تومان).");
  return n;
}

async function requestPayment({ amountToman, callbackUrl, description, orderId, mobile, email }) {
  if (!config.zarinpalMerchantId) {
    throw new Error("شناسه‌ی پذیرنده‌ی زرین‌پال در .env تنظیم نشده است.");
  }
  const { httpStatus, json } = await post("request", {
    merchant_id: config.zarinpalMerchantId,
    amount: assertAmount(amountToman),
    currency: "IRT",
    callback_url: callbackUrl,
    description: String(description || "").slice(0, 200),
    metadata: {
      order_id: String(orderId),
      ...(mobile ? { mobile } : {}),
      ...(email ? { email } : {})
    }
  });
  const data = json && json.data;
  if (httpStatus === 200 && data && data.code === CODE_OK && data.authority) {
    return { authority: data.authority, paymentUrl: `${START_BASE}/${data.authority}` };
  }
  const e = new Error("درخواست پرداخت ثبت نشد. لطفاً دوباره تلاش کنید.");
  e.code = "REQUEST_FAILED";
  e.gatewayCode = data ? data.code : httpStatus;
  throw e;
}

async function verifyPayment({ amountToman, authority }) {
  const { httpStatus, json } = await post("verify", {
    merchant_id: config.zarinpalMerchantId,
    amount: assertAmount(amountToman),
    currency: "IRT",
    authority: String(authority)
  });
  const data = json && json.data;
  const ok = httpStatus === 200 && data && (data.code === CODE_OK || data.code === CODE_ALREADY_VERIFIED);
  if (!ok) {
    const e = new Error("پرداخت تأیید نشد.");
    e.code = "VERIFY_FAILED";
    e.gatewayCode = data ? data.code : httpStatus;
    throw e;
  }
  return {
    alreadyVerified: data.code === CODE_ALREADY_VERIFIED,
    refId: data.ref_id ? String(data.ref_id) : null,
    cardPan: data.card_pan || null
  };
}

module.exports = { requestPayment, verifyPayment };