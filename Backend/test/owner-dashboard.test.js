process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "owner-dashboard-test-secret-at-least-32-characters";

const assert = require("node:assert/strict");
const test = require("node:test");
const { once } = require("node:events");
const jwt = require("jsonwebtoken");
const app = require("../src/app");
const ownerModel = require("../src/models/owner-model");
const orderModel = require("../src/models/order-model");
const productModel = require("../src/models/product-model");
const userModel = require("../src/models/user-model");

let server;
let baseUrl;

test.before(async () => {
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test.afterEach((t) => {
    t.mock.restoreAll();
});

test("owner dashboard returns live-metric shape and range-specific revenue buckets", async (t) => {
    const owner = {
        _id: "507f1f77bcf86cd799439011",
        role: "owner",
        fullname: "Store Owner",
        email: "owner@example.test",
    };
    t.mock.method(ownerModel, "findById", () => ({ select: async () => owner }));

    const recentOrder = {
        _id: "507f1f77bcf86cd799439012",
        orderNumber: "FG-123",
        createdAt: new Date(),
        total: 45,
        status: "Processing",
        customer: { fullname: "Customer" },
    };
    const chartOrder = {
        createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
        subtotal: 25,
        discount: 5,
    };
    const aggregatePipelines = [];
    t.mock.method(orderModel, "aggregate", async (pipeline) => {
        aggregatePipelines.push(pipeline);
        return pipeline.some((stage) => stage.$unwind)
            ? [{ _id: "Gifts", revenue: 80 }]
            : [{ orders: 2, revenue: 150 }];
    });
    t.mock.method(orderModel, "find", (filter = {}) => {
        if (filter.createdAt) {
            return {
                select() {
                    return {
                        sort: async () => [chartOrder],
                    };
                },
            };
        }
        return {
            populate() {
                return {
                    sort() {
                        return { limit: async () => [recentOrder] };
                    },
                };
            },
        };
    });
    t.mock.method(productModel, "countDocuments", async (filter = {}) => filter.$expr ? 1 : 8);
    t.mock.method(userModel, "countDocuments", async () => 5);

    const token = jwt.sign({ id: owner._id, role: "owner" }, process.env.JWT_SECRET, { expiresIn: "5m" });
    const response = await fetch(`${baseUrl}/owners/dashboard?range=7%20days`, {
        headers: { Cookie: `token=${token}` },
    });
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(data.metrics, { revenue: 150, orders: 2, customers: 5, products: 8 });
    assert.equal(data.lowStock, 1);
    assert.equal(data.recentOrders[0].orderNumber, "FG-123");
    assert.deepEqual(data.categories, [{ name: "Gifts", revenue: 80, share: 100 }]);
    assert.equal(data.revenue.length, 7);
    assert.equal(data.revenue.reduce((sum, bucket) => sum + bucket.revenue, 0), 20);
    assert.ok(aggregatePipelines.every((pipeline) => pipeline[0].$match.status.$ne === "Cancelled"));
});
