const WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 10;
const MAX_REGISTER_ATTEMPTS = 5;
const buckets = new Map();

module.exports = function authRateLimit(req, res, next) {
    const now = Date.now();
    const identity = req.ip || req.socket.remoteAddress || "unknown";
    const isRegister = req.path === "/register";
    const maxRequests = isRegister ? MAX_REGISTER_ATTEMPTS : MAX_LOGIN_ATTEMPTS;
    const key = `${req.baseUrl}:${req.path}:${identity}`;

    for (const [bucketKey, entry] of buckets) {
        if (entry.resetAt <= now) buckets.delete(bucketKey);
    }

    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + WINDOW_MS };
        buckets.set(key, entry);
    }
    if (entry.count >= maxRequests) {
        res.set("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
        return res.status(429).json({ message: "Too many authentication attempts. Please try again later." });
    }
    entry.count += 1;
    return next();
};
