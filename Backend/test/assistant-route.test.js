process.env.NODE_ENV = "test";

const assert = require("node:assert/strict");
const test = require("node:test");
const { once } = require("node:events");
const app = require("../src/app");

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

test("assistant endpoint rejects malformed product IDs before contacting Gemini", async () => {
    const response = await fetch(`${baseUrl}/assistant/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: "invalid", message: "Question" }),
    });

    assert.equal(response.status, 400);
    assert.equal((await response.json()).message, "Request validation failed.");
});

test("assistant endpoint rejects invalid supplied authentication", async () => {
    const response = await fetch(`${baseUrl}/assistant/chat`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Cookie: "token=invalid-token",
        },
        body: JSON.stringify({ productId: "507f1f77bcf86cd799439011", message: "Question" }),
    });

    assert.equal(response.status, 401);
    assert.equal((await response.json()).message, "Authentication token is invalid or expired.");
});
