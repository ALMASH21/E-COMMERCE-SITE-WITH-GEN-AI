const assert = require("node:assert/strict");
const test = require("node:test");
const { mock } = require("node:test");
const ollama = require("../src/services/analytics/ollama.service");
const queryGeneration = require("../src/services/analytics/queryGeneration.service");
const schemaService = require("../src/services/analytics/schema.service");
const { pipelineCache } = require("../src/services/analytics/cache.service");

test.afterEach(() => {
    mock.restoreAll();
    pipelineCache.clear();
});

const schemaContext = () => schemaService.getSchemaContext("total revenue this month");

test("extracts JSON from fenced model output", () => {
    const parsed = queryGeneration.extractJsonObject(
        "```json\n{\"operation\":\"countDocuments\",\"collection\":\"users\",\"filter\":{}}\n```",
    );
    assert.equal(parsed.operation, "countDocuments");
});

test("normalizes count and find output", () => {
    const count = queryGeneration.normalizeGeneratedQuery({
        operation: "count",
        collection: "users",
        filter: { role: "customer" },
    });
    assert.equal(count.operation, "countDocuments");

    const find = queryGeneration.normalizeGeneratedQuery({
        operation: "find",
        collection: "products",
        query: { status: "Active" },
        limit: 10,
    });
    assert.deepEqual(find.filter, { status: "Active" });
    assert.equal(find.limit, 10);
});

test("rejects unsupported operations in model output", () => {
    assert.throws(
        () => queryGeneration.normalizeGeneratedQuery({ operation: "deleteMany", collection: "orders" }),
        /unsupported operation/i,
    );
});

test("caches a generated query per normalized question", async () => {
    const chat = mock.method(ollama, "chat", async () => ({
        content: JSON.stringify({
            operation: "aggregate",
            collection: "orders",
            pipeline: [{ $count: "total" }],
            title: "Order count",
        }),
        elapsedMs: 5,
        metrics: {},
    }));

    const first = await queryGeneration.generateQuery({
        question: "How many orders were placed?",
        schemaContext: schemaContext(),
    });
    const second = await queryGeneration.generateQuery({
        question: "  how many orders were placed?  ",
        schemaContext: schemaContext(),
    });

    assert.equal(chat.mock.callCount(), 1);
    assert.equal(first.cached, false);
    assert.equal(second.cached, true);
    assert.deepEqual(second.query, first.query);
});

test("retries once when the model returns invalid JSON", async () => {
    let calls = 0;
    mock.method(ollama, "chat", async () => {
        calls += 1;
        if (calls === 1) {
            return { content: "not json at all", elapsedMs: 1, metrics: {} };
        }
        return {
            content: JSON.stringify({
                operation: "countDocuments",
                collection: "users",
                filter: {},
                title: "Customer count",
            }),
            elapsedMs: 1,
            metrics: {},
        };
    });

    const result = await queryGeneration.generateQuery({
        question: "How many customers are there?",
        schemaContext: schemaContext(),
    });
    assert.equal(calls, 2);
    assert.equal(result.attempts, 2);
    assert.equal(result.query.operation, "countDocuments");
});

test("throws when the model keeps returning invalid JSON", async () => {
    mock.method(ollama, "chat", async () => ({ content: "still not json", elapsedMs: 1, metrics: {} }));
    await assert.rejects(
        () => queryGeneration.generateQuery({
            question: "How many customers are there?",
            schemaContext: schemaContext(),
        }),
        /JSON/i,
    );
});
