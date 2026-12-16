const assert = require("node:assert/strict");
const test = require("node:test");
const { mock } = require("node:test");
const ollama = require("../src/services/analytics/ollama.service");
const insight = require("../src/services/analytics/insight.service");

test.afterEach(() => {
    mock.restoreAll();
});

test("empty results are explained without calling the model", async () => {
    const chat = mock.method(ollama, "chat", async () => {
        throw new Error("should not be called");
    });
    const result = await insight.generateInsight({
        question: "Revenue this month",
        query: { operation: "aggregate", collection: "orders" },
        result: { rows: [], rowCount: 0 },
    });

    assert.equal(result.source, "empty");
    assert.match(result.answer, /No matching records/i);
    assert.equal(chat.mock.callCount(), 0);
});

test("falls back to a direct summary when the model is unavailable", async () => {
    mock.method(ollama, "chat", async () => {
        throw new Error("model offline");
    });
    const result = await insight.generateInsight({
        question: "How many orders?",
        query: { operation: "countDocuments", collection: "orders" },
        result: { rows: [{ count: 12 }], rowCount: 1 },
    });

    assert.equal(result.source, "fallback");
    assert.match(result.answer, /database returned 1 row/i);
    assert.deepEqual(result.table.columns.map((column) => column.key), ["count"]);
});

test("uses actual rows and normalizes currency symbols from the model", async () => {
    mock.method(ollama, "chat", async () => ({
        content: "Revenue was $1,200 this month.",
        elapsedMs: 7,
        metrics: { evalCount: 10 },
    }));
    const result = await insight.generateInsight({
        question: "Revenue this month",
        query: { operation: "aggregate", collection: "orders" },
        result: { rows: [{ revenue: 1200 }], rowCount: 1 },
    });

    assert.equal(result.source, "model");
    assert.match(result.answer, /₹1,200/);
    assert.equal(result.table.rows[0].revenue, 1200);
});

test("buildTable keeps columns readable and bounded", () => {
    const table = insight.buildTable([{ totalRevenue: 10, _id: "x", nested: { a: 1 } }]);
    assert.deepEqual(table.columns.map((column) => column.label), ["Total Revenue", "Id", "Nested"]);
    assert.equal(table.rows.length, 1);
    assert.equal(typeof table.rows[0].nested, "string");
});
