const assert = require("node:assert/strict");
const test = require("node:test");
const { validationResult } = require("express-validator");
const assistantValidators = require("../src/validators/assistant.validators");
const userModel = require("../src/models/user-model");
const assistantRateLimit = require("../src/middlewares/assistantRateLimit");

async function validateAdvisor(payload) {
    const req = { body: payload };
    await Promise.all(assistantValidators.map((validator) => validator.run(req)));
    return validationResult(req).array();
}

test("advisor accepts bounded product questions and history", async () => {
    const errors = await validateAdvisor({
        productId: "507f1f77bcf86cd799439011",
        message: "Can you compare this with another item?",
        history: [{ role: "user", text: "What is in stock?" }],
    });

    assert.deepEqual(errors, []);
});

test("advisor accepts a catalog-wide shopping question without a product ID", async () => {
    const errors = await validateAdvisor({
        message: "Find a gift under 2000 INR.",
        history: [],
    });

    assert.deepEqual(errors, []);
});

test("advisor accepts an explicit selected-product comparison", async () => {
    const errors = await validateAdvisor({
        productId: "507f1f77bcf86cd799439011",
        comparisonProductId: "507f1f77bcf86cd799439012",
        compareSelected: true,
        message: "Compare Tote with Scarf.",
    });

    assert.deepEqual(errors, []);
});

test("advisor rejects invalid product IDs and oversized histories", async () => {
    const errors = await validateAdvisor({
        productId: "not-an-id",
        message: "Question",
        history: Array.from({ length: 11 }, () => ({ role: "user", text: "Question" })),
    });

    assert.ok(errors.some((error) => error.path === "productId"));
    assert.ok(errors.some((error) => error.path === "history"));
});

test("AI personalization is disabled by default for new customers", () => {
    const customer = new userModel({ fullname: "Aurel Customer", email: "customer@example.com" });

    assert.equal(customer.preferences.aiPersonalization, false);
});

test("advisor rate limit rejects requests beyond its configured window", () => {
    let allowed = 0;
    const request = { ip: `advisor-test-${Date.now()}` };
    const response = {
        statusCode: 0,
        set() {},
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
    };

    for (let count = 0; count < 15; count += 1) {
        assistantRateLimit(request, response, () => { allowed += 1; });
    }
    assistantRateLimit(request, response, () => { allowed += 1; });

    assert.equal(allowed, 15);
    assert.equal(response.statusCode, 429);
});
