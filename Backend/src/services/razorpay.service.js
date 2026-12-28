const crypto = require("crypto");
const Razorpay = require("razorpay");

let cachedClient = null;

function getKeyId() {
    return (process.env.RAZORPAY_KEY_ID || "").trim();
}

function getKeySecret() {
    return (process.env.RAZORPAY_KEY_SECRET || "").trim();
}

function isConfigured() {
    return Boolean(getKeyId() && getKeySecret());
}

function requireKeys() {
    if (!isConfigured()) {
        const error = new Error("Online payments are not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to the backend environment.");
        error.status = 503;
        throw error;
    }
}

function getClient() {
    requireKeys();
    if (!cachedClient) {
        cachedClient = new Razorpay({ key_id: getKeyId(), key_secret: getKeySecret() });
    }
    return cachedClient;
}

function timingSafeEqualHex(expectedHex, received) {
    if (typeof received !== "string") return false;
    const expected = Buffer.from(expectedHex, "utf8");
    const actual = Buffer.from(received, "utf8");
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
}

// Razorpay amounts are always sent in the smallest currency unit (paise for INR).
function amountToPaise(amount) {
    const paise = Math.round(Number(amount) * 100);
    return Number.isFinite(paise) && paise > 0 ? paise : 0;
}

async function createOrder({ amountInPaise, receipt, notes }) {
    const client = getClient();
    const order = await client.orders.create({
        amount: amountInPaise,
        currency: "INR",
        receipt,
        notes,
    });
    return {
        id: order.id,
        amount: order.amount,
        currency: order.currency,
        receipt: order.receipt,
        status: order.status,
    };
}

// Verifies the checkout callback: HMAC_SHA256(order_id + "|" + payment_id, key_secret).
function verifyPaymentSignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
    requireKeys();
    if (![razorpayOrderId, razorpayPaymentId, razorpaySignature].every((value) => typeof value === "string" && value.length > 0)) {
        return false;
    }
    const expected = crypto
        .createHmac("sha256", getKeySecret())
        .update(`${razorpayOrderId}|${razorpayPaymentId}`)
        .digest("hex");
    return timingSafeEqualHex(expected, razorpaySignature);
}

module.exports = {
    getKeyId,
    isConfigured,
    amountToPaise,
    createOrder,
    verifyPaymentSignature,
};
