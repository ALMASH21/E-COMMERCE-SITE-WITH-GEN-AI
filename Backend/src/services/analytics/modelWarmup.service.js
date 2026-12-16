const ollama = require("./ollama.service");
const { sleep } = require("./utils");

// Readiness is deliberately separate from application health. Ollama being
// down must never prevent the rest of FasGifts from starting or serving.
const state = {
    status: "initializing",
    attempts: 0,
    warmupMs: null,
    readyAt: null,
    lastError: null,
    lastCheckedAt: null,
};

let currentWarmup = null;
let nextRetryAt = 0;

function getStatus() {
    const config = ollama.getOllamaConfig();
    return {
        state: state.status,
        model: config.model,
        keepAlive: config.keepAlive,
        attempts: state.attempts,
        warmupMs: state.warmupMs,
        readyAt: state.readyAt,
        lastError: state.lastError,
        lastCheckedAt: state.lastCheckedAt,
    };
}

function isReady() {
    return state.status === "ready";
}

function markReady() {
    state.status = "ready";
    state.readyAt = new Date().toISOString();
    state.lastCheckedAt = state.readyAt;
    state.lastError = null;
    nextRetryAt = 0;
}

function markUnavailable(message) {
    state.status = "unavailable";
    state.lastError = message || "The local AI model is unavailable.";
    state.lastCheckedAt = new Date().toISOString();
    nextRetryAt = Date.now() + 15000;
}

async function runWarmup() {
    const config = ollama.getOllamaConfig();
    const startedAt = Date.now();
    state.status = "warming_up";
    state.attempts = 0;
    state.lastError = null;
    state.warmupMs = null;

    for (let attempt = 1; attempt <= config.warmupRetries; attempt += 1) {
        state.attempts = attempt;
        if (attempt > 1) {
            await sleep(Math.min(8000, 500 * (2 ** (attempt - 2))));
        }
        try {
            // A one-token request loads the model into memory without doing
            // any useful generation. keep_alive decides how long it stays hot.
            await ollama.generate({
                prompt: "1",
                temperature: 0,
                numPredict: 1,
                timeoutMs: Math.min(config.timeoutMs, 120000),
                keepAlive: config.keepAlive,
            });
            state.status = "ready";
            state.warmupMs = Date.now() - startedAt;
            state.readyAt = new Date().toISOString();
            state.lastCheckedAt = state.readyAt;
            state.lastError = null;
            nextRetryAt = 0;
            console.log(`[analytics] Ollama warm-up ready in ${state.warmupMs} ms (model: ${config.model}).`);
            return getStatus();
        } catch (error) {
            state.lastError = error.message;
            state.lastCheckedAt = new Date().toISOString();
            console.warn(`[analytics] Ollama warm-up attempt ${attempt}/${config.warmupRetries} failed: ${error.message}`);
        }
    }

    state.status = "unavailable";
    state.warmupMs = Date.now() - startedAt;
    nextRetryAt = Date.now() + 15000;
    console.warn(`[analytics] Ollama warm-up unavailable after ${config.warmupRetries} attempt(s).`);
    return getStatus();
}

function startWarmup({ force = false } = {}) {
    if (currentWarmup) return currentWarmup;
    if (state.status === "ready" && !force) return Promise.resolve(getStatus());
    if (!force && Date.now() < nextRetryAt) return Promise.resolve(getStatus());

    currentWarmup = runWarmup().finally(() => {
        currentWarmup = null;
    });
    return currentWarmup;
}

// Called lazily when the owner asks a question while the model is cold.
async function ensureReady() {
    if (isReady()) return true;
    await startWarmup();
    return isReady();
}

function resetForTests() {
    currentWarmup = null;
    nextRetryAt = 0;
    Object.assign(state, {
        status: "initializing",
        attempts: 0,
        warmupMs: null,
        readyAt: null,
        lastError: null,
        lastCheckedAt: null,
    });
}

module.exports = {
    getStatus,
    isReady,
    markReady,
    markUnavailable,
    startWarmup,
    ensureReady,
    resetForTests,
};
