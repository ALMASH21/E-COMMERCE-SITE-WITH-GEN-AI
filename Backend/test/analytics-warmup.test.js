const assert = require("node:assert/strict");
const test = require("node:test");
const { mock } = require("node:test");
const ollama = require("../src/services/analytics/ollama.service");
const warmup = require("../src/services/analytics/modelWarmup.service");

const originalRetries = process.env.OLLAMA_WARMUP_RETRIES;

test.beforeEach(() => {
    process.env.OLLAMA_WARMUP_RETRIES = "1";
    warmup.resetForTests();
});

test.afterEach(() => {
    mock.restoreAll();
    warmup.resetForTests();
    if (originalRetries === undefined) delete process.env.OLLAMA_WARMUP_RETRIES;
    else process.env.OLLAMA_WARMUP_RETRIES = originalRetries;
});

test("warm-up loads the model and marks readiness", async () => {
    mock.method(ollama, "generate", async () => ({
        content: "1",
        elapsedMs: 12,
        metrics: { loadMs: 10 },
    }));

    const status = await warmup.startWarmup({ force: true });
    assert.equal(status.state, "ready");
    assert.equal(warmup.isReady(), true);
    assert.ok(status.warmupMs >= 0);
    assert.equal(status.model, ollama.getOllamaConfig().model);
    assert.equal(status.lastError, null);
});

test("warm-up failure is reported without throwing", async () => {
    mock.method(ollama, "generate", async () => {
        throw new Error("Ollama is down");
    });

    const status = await warmup.startWarmup({ force: true });
    assert.equal(status.state, "unavailable");
    assert.equal(warmup.isReady(), false);
    assert.match(status.lastError, /down/i);
});

test("warm-up recovers on a forced retry", async () => {
    mock.method(ollama, "generate", async () => {
        throw new Error("temporary failure");
    });
    await warmup.startWarmup({ force: true });
    assert.equal(warmup.getStatus().state, "unavailable");

    mock.restoreAll();
    mock.method(ollama, "generate", async () => ({ content: "1", elapsedMs: 1, metrics: {} }));
    const status = await warmup.startWarmup({ force: true });
    assert.equal(status.state, "ready");
});

test("concurrent warm-up calls share one request", async () => {
    let resolveGenerate;
    const generate = mock.method(ollama, "generate", () => new Promise((resolve) => {
        resolveGenerate = resolve;
    }));

    const first = warmup.startWarmup({ force: true });
    const second = warmup.startWarmup({ force: true });
    assert.equal(first, second);

    resolveGenerate({ content: "1", elapsedMs: 1, metrics: {} });
    const status = await first;
    assert.equal(status.state, "ready");
    assert.equal(generate.mock.callCount(), 1);
});
