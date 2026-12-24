const jwt = require("jsonwebtoken");
const config = require("./config");
const db = require("./db");
const { HttpError } = require("./utils");

// توکن کاربر شامل نسخه‌ی توکن است؛ با تغییر رمز، نسخه عوض می‌شود و توکن قدیمی باطل می‌شود
function signToken(payload, role) {
  const expiresIn = role === "admin" ? "12h" : "30d";
  return jwt.sign({ ...payload, role }, config.jwtSecret, { expiresIn });
}

function requireRole(role) {
  return (req, res, next) => {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return next(new HttpError(401, "ابتدا وارد شوید."));
    try {
      const payload = jwt.verify(token, config.jwtSecret);
      if (payload.role !== role) throw new Error("wrong role");

      if (role === "user") {
        const user = db.prepare("SELECT token_version FROM users WHERE id = ?").get(payload.sub);
        if (!user || user.token_version !== (payload.v || 0)) throw new Error("revoked");
      }

      req.auth = payload;
      next();
    } catch (e) {
      next(new HttpError(401, "نشست شما معتبر نیست؛ دوباره وارد شوید."));
    }
  };
}

module.exports = { signToken, requireRole };