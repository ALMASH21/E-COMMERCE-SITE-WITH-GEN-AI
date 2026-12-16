const test = require("node:test");
const assert = require("node:assert/strict");
const { compareProducts, getOwnOrderStatus, getToolResponseForModel, normalizeAdvisorCurrency, retrieveStoreKnowledge, searchProducts } = require("../src/services/shoppingAdvisor.service");

test("advisor replies use INR currency labels", () => {
    assert.equal(normalizeAdvisorCurrency("The price is $1,200.00 USD."), "The price is ₹1,200.00 INR.");
});

test("policy retrieval returns both conflicting shipping facts with their sources", () => {
    const sources = retrieveStoreKnowledge("shipping cost");

    assert.equal(sources.length, 2);
    assert.ok(sources.some((source) => source.id === "storefront-shipping"));
    assert.ok(sources.some((source) => source.id === "checkout-shipping"));
    assert.ok(sources.every((source) => source.source));
});

test("policy retrieval does not invent warranty or support policies", () => {
    assert.deepEqual(retrieveStoreKnowledge("warranty support contact"), []);
});

test("product search only queries active products with available stock", async () => {
    let capturedFilter;
    const model = {
        find(filter) {
            capturedFilter = filter;
            return {
                sort() {
                    return {
                        async limit() {
                            return [{
                                _id: "507f1f77bcf86cd799439011",
                                name: "Leather tote",
                                category: "Accessories",
                                price: 120,
                                stock: 3,
                                status: "Active",
                            }];
                        },
                    };
                },
            };
        },
    };

    const result = await searchProducts({ query: "tote", maxPrice: 150 }, model);

    assert.equal(capturedFilter.status, "Active");
    assert.deepEqual(capturedFilter.stock, { $gt: 0 });
    assert.deepEqual(capturedFilter.$expr.$lte[1], 150);
    assert.equal(result.products[0].name, "Leather tote");
});

test("selected product comparison returns current and selected products in order", async () => {
    const currentProduct = {
        _id: "507f1f77bcf86cd799439011",
        name: "Gold Jewellery",
        category: "Accessories",
        price: 21000,
        stock: 5,
        status: "Active",
    };
    const selectedProduct = {
        _id: "507f1f77bcf86cd799439012",
        name: "Flower",
        category: "Accessories",
        price: 15000,
        stock: 3,
        status: "Active",
    };
    const model = {
        async find(filter) {
            assert.deepEqual(filter, {
                _id: { $in: [currentProduct._id, selectedProduct._id] },
                status: "Active",
            });
            return [selectedProduct, currentProduct];
        },
    };

    const result = await compareProducts({ productIds: [] }, currentProduct, selectedProduct, model);

    assert.deepEqual(result.products.map((product) => product.name), ["Gold Jewellery", "Flower"]);
    assert.deepEqual(result.products.map((product) => product.price), [21000, 15000]);
});

test("order lookup is customer-scoped and omits address details", async () => {
    const customer = { _id: "customer-1", role: "customer" };
    const order = {
        orderNumber: "FG-123",
        status: "Shipped",
        createdAt: new Date(0),
        items: [{ name: "Tote", quantity: 1 }],
        shippingAddress: { email: "private@example.com", street: "Private street" },
        trackingNumber: "TRACK-123",
        shippingCarrier: "Carrier",
        trackingUrl: "https://carrier.example/track/123",
    };
    let capturedFilter;
    const model = {
        findOne(filter) {
            capturedFilter = filter;
            return {
                sort() {
                    return { lean: async () => order };
                },
            };
        },
    };

    const result = await getOwnOrderStatus({ orderNumber: "FG-123" }, customer, model);

    assert.deepEqual(capturedFilter, { customer: "customer-1", orderNumber: "FG-123" });
    assert.equal(result.tracking.trackingNumber, "TRACK-123");
    assert.equal("shippingAddress" in result, false);
});

test("order lookup refuses unauthenticated customers without querying orders", async () => {
    let queried = false;
    const model = { findOne() { queried = true; } };

    const result = await getOwnOrderStatus({}, null, model);

    assert.match(result.error, /sign in/i);
    assert.equal(queried, false);
});

test("order tracking details stay in the secure response and are not sent to Gemini", () => {
    const privateOrder = {
        orderNumber: "FG-123",
        status: "Shipped",
        tracking: { trackingNumber: "TRACK-123", trackingUrl: "https://carrier.example/track/123" },
    };

    assert.deepEqual(getToolResponseForModel("get_my_order_status", privateOrder), {
        found: true,
        secureOrderCardDisplayed: true,
    });
});
