process.env.JWT_SECRET = "analytics-test-secret-at-least-32-characters-long";

const assert = require("node:assert/strict");
const test = require("node:test");
const { mock } = require("node:test");
const { once } = require("node:events");
const jwt = require("jsonwebtoken");
const app = require("../src/app");
const ownerModel = require("../src/models/owner-model");
const userModel = require("../src/models/user-model");

let server;
let baseUrl;

function cookieFor(role) {
    const token = jwt.sign(
        { id: "507f1f77bcf86cd799439011", role },
        process.env.JWT_SECRET,
        { expiresIn: "5m" },
    );
    return `token=${token}`;
}

function staffAccount(role) {
    return {
        _id: "507f1f77bcf86cd799439011",
        role,
        fullname: role === "owner" ? "Store Owner" : "Store Admin",
        email: `${role}@example.com`,
    };
}

test.before(async () => {
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test.afterEach(() => {
    mock.restoreAll();
});

async function request(path, { method = "GET", cookie, body } = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
            ...(body ? { "Content-Type": "application/json" } : {}),
            ...(cookie ? { Cookie: cookie } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { response, data: await response.json() };
}

test("analytics endpoints require authentication", async () => {
    const { response, data } = await request("/analytics/status");
    assert.equal(response.status, 401);
    assert.match(data.message, /Authentication is required/i);
});

test("admin is forbidden from analytics status and suggestions", async () => {
    mock.method(ownerModel, "findById", () => ({ select: async () => staffAccount("admin") }));
    const cookie = cookieFor("admin");

    for (const path of ["/analytics/status", "/analytics/suggestions"]) {
        const { response, data } = await request(path, { cookie });
        assert.equal(response.status, 403, `${path} should reject admin`);
        assert.match(data.message, /permission/i);
    }
});

test("customer is forbidden from analytics", async () => {
    mock.method(userModel, "findById", () => ({
        select: async () => ({
            _id: "507f1f77bcf86cd799439011",
            role: "customer",
            fullname: "Customer",
            email: "customer@example.com",
        }),
    }));

    const { response } = await request("/analytics/status", { cookie: cookieFor("customer") });
    assert.equal(response.status, 403);
});

test("owner can read model status", async () => {
    mock.method(ownerModel, "findById", () => ({ select: async () => staffAccount("owner") }));
    const { response, data } = await request("/analytics/status", { cookie: cookieFor("owner") });

    assert.equal(response.status, 200);
    assert.ok(data.model);
    assert.equal(typeof data.model.state, "string");
    assert.equal(data.limits.maxRows > 0, true);
    assert.ok(Array.isArray(data.cache));
});

test("admin cannot submit analytics questions", async () => {
    mock.method(ownerModel, "findById", () => ({ select: async () => staffAccount("admin") }));
    const { response, data } = await request("/analytics/ask", {
        method: "POST",
        cookie: cookieFor("admin"),
        body: { question: "What is the total revenue?" },
    });

    assert.equal(response.status, 403);
    assert.match(data.message, /permission/i);
});

test("owner question validation runs before any AI work", async () => {
    mock.method(ownerModel, "findById", () => ({ select: async () => staffAccount("owner") }));
    const cookie = cookieFor("owner");

    const empty = await request("/analytics/ask", {
        method: "POST",
        cookie,
        body: { question: "   " },
    });
    assert.equal(empty.response.status, 400);

    const extraField = await request("/analytics/ask", {
        method: "POST",
        cookie,
        body: { question: "Revenue this month", role: "owner" },
    });
    assert.equal(extraField.response.status, 400);
    assert.match(extraField.data.message, /unsupported fields/i);
});

test("owner suggestions are static and safe", async () => {
    mock.method(ownerModel, "findById", () => ({ select: async () => staffAccount("owner") }));
    const { response, data } = await request("/analytics/suggestions", { cookie: cookieFor("owner") });

    assert.equal(response.status, 200);
    assert.ok(data.suggestions.length >= 5);
    assert.ok(data.suggestions.every((item) => typeof item === "string"));
});
