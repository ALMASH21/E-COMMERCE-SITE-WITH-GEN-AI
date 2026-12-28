const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const razorpayService = require("../src/services/razorpay.service");

const ENV_KEYS = ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET"];

function withEnv(values, fn) {
    const previous = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
    for (const key of ENV_KEYS) {
        if (values[key] === undefined) delete process.env[key];
        else process.env[key] = values[key];
    }
    try {
        return fn();
    } finally {
        for (const key of ENV_KEYS) {
            if (previous[key] === undefined) delete process.env[key];
            else process.env[key] = previous[key];
        }
    }
}

test("razorpay is not configured without keys and createOrder fails with 503", async () => {
    await withEnv({}, async () => {
        assert.equal(razorpayService.isConfigured(), false);
        assert.equal(razorpayService.amountToPaise(123.45), 12345);
        await assert.rejects(
            () => razorpayService.createOrder({ amountInPaise: 100, receipt: "FG-1", notes: {} }),
            (error) => error.status === 503 && /not configured/i.test(error.message)
        );
    });
});

test("verifyPaymentSignature accepts a valid HMAC and rejects tampering", () => {
    withEnv({ RAZORPAY_KEY_ID: "rzp_test_key", RAZORPAY_KEY_SECRET: "test_secret" }, () => {
        const razorpayOrderId = "order_ABC123";
        const razorpayPaymentId = "pay_XYZ789";
        const signature = crypto
            .createHmac("sha256", "test_secret")
            .update(`${razorpayOrderId}|${razorpayPaymentId}`)
            .digest("hex");

        assert.equal(razorpayService.isConfigured(), true);
        assert.equal(razorpayService.amountToPaise(19.99), 1999);
        assert.equal(razorpayService.verifyPaymentSignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature: signature }), true);
        assert.equal(razorpayService.verifyPaymentSignature({ razorpayOrderId, razorpayPaymentId: "pay_OTHER", razorpaySignature: signature }), false);
        assert.equal(razorpayService.verifyPaymentSignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature: "0".repeat(64) }), false);
        assert.equal(razorpayService.verifyPaymentSignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature: "" }), false);
    });
});
