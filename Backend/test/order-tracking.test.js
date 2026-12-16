const assert = require("node:assert/strict");
const test = require("node:test");
const { resolveTrackingNumber } = require("../src/services/order-tracking.service");

test("shipping an order requires a tracking number", () => {
    assert.throws(
        () => resolveTrackingNumber("Shipped", undefined, ""),
        { message: "A tracking number is required when shipping an order.", status: 400 }
    );
});

test("shipping can retain or trim a tracking number", () => {
    assert.equal(resolveTrackingNumber("Shipped", "TRACK-123", undefined), "TRACK-123");
    assert.equal(resolveTrackingNumber("Shipped", undefined, "  TRACK-456  "), "TRACK-456");
});

test("non-shipped statuses do not require tracking details", () => {
    assert.equal(resolveTrackingNumber("Processing", undefined, undefined), undefined);
});
