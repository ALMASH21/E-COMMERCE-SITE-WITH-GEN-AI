const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS = 10;
const MAX_BUCKETS = 5000;
const requests = new Map();

module.exports = function analyticsRateLimit(req, res, next) {
    const now = Date.now();
    for (const [key, entry] of requests) {
        if (entry.resetAt <= now) requests.delete(key);
    }

    const identity = req.user?._id ? String(req.user._id) : req.ip || req.socket.remoteAddress;
    const key = `${identity}:${req.ip || "unknown"}`;
    let entry = requests.get(key);
    if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + WINDOW_MS };
        requests.set(key, entry);
    }
    if (entry.count >= MAX_REQUESTS) {
        res.set("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
        return res.status(429).json({ message: "Too many analytics requests. Please try again in a minute." });
    }
    entry.count += 1;

    if (requests.size > MAX_BUCKETS) {
        const oldestKey = requests.keys().next().value;
        if (oldestKey) requests.delete(oldestKey);
    }
    return next();
};
