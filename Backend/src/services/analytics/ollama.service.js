const { analyticsError } = require("./errors");
const { clampInt } = require("./utils");

function readPositiveInt(name, fallback) {
    const value = Number.parseInt(process.env[name], 10);
    return Number.isFinite(value) && value > 0 ? value : fallback;
}

function getOllamaConfig() {
    return {
        baseUrl: (process.env.OLLAMA_BASE_URL || "http://localhost:11434").replace(/\/+$/, ""),
        model: (process.env.OLLAMA_MODEL || "qwen2.5:3b").trim(),
        keepAlive: process.env.OLLAMA_KEEP_ALIVE || "30m",
        timeoutMs: readPositiveInt("OLLAMA_TIMEOUT_MS", 60000),
        warmupRetries: clampInt(process.env.OLLAMA_WARMUP_RETRIES, 3, 1, 10),
    };
}

function toMetrics(data) {
    const nanosecondsToMs = (value) => (
        Number.isFinite(value) ? Math.round(value / 1e6) : null
    );
    return {
        loadMs: nanosecondsToMs(data.load_duration),
        totalMs: nanosecondsToMs(data.total_duration),
        promptEvalCount: Number.isFinite(data.prompt_eval_count) ? data.prompt_eval_count : null,
        evalCount: Number.isFinite(data.eval_count) ? data.eval_count : null,
    };
}

async function requestJson(path, body, timeoutMs) {
    const config = getOllamaConfig();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs || config.timeoutMs);
    const startedAt = Date.now();

    try {
        const response = await fetch(`${config.baseUrl}${path}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: controller.signal,
        });

        if (!response.ok) {
            let payload = "";
            try {
                payload = await response.text();
            } catch {
                payload = "";
            }
            const lowerPayload = payload.toLowerCase();
            if (response.status === 404 || (lowerPayload.includes("model") && lowerPayload.includes("not found"))) {
                throw analyticsError(
                    "The configured analytics model is not available in Ollama. Pull the model and try again.",
                    503,
                    { code: "MODEL_UNAVAILABLE" },
                );
            }
            console.error(`[analytics] Ollama returned HTTP ${response.status}.`);
            throw analyticsError("The local AI model could not complete this request.", 502, { code: "OLLAMA_BAD_RESPONSE" });
        }

        let data;
        try {
            data = await response.json();
        } catch {
            throw analyticsError("The local AI model returned an invalid response.", 502, { code: "OLLAMA_INVALID_JSON" });
        }
        return { data, elapsedMs: Date.now() - startedAt };
    } catch (error) {
        if (error.status) throw error;
        if (error.name === "AbortError") {
            throw analyticsError("The local AI model took too long to respond.", 504, { code: "OLLAMA_TIMEOUT" });
        }
        throw analyticsError(
            "Unable to connect to the local AI model. Make sure Ollama is running.",
            503,
            { code: "OLLAMA_UNAVAILABLE" },
        );
    } finally {
        clearTimeout(timer);
    }
}

async function generate({
    prompt,
    system,
    format,
    temperature = 0.1,
    numPredict = 1,
    numCtx,
    timeoutMs,
    keepAlive,
    think,
}) {
    const config = getOllamaConfig();
    const body = {
        model: config.model,
        prompt: typeof prompt === "string" ? prompt : "",
        stream: false,
        keep_alive: keepAlive || config.keepAlive,
        options: {
            temperature,
            num_predict: numPredict,
            num_ctx: numCtx || 4096,
        },
    };
    if (system) body.system = system;
    if (format) body.format = format;
    if (think !== undefined) body.think = think;

    const { data, elapsedMs } = await requestJson("/api/generate", body, timeoutMs);
    return {
        content: typeof data.response === "string" ? data.response : "",
        elapsedMs,
        metrics: toMetrics(data),
    };
}

async function chat({
    messages,
    format,
    temperature = 0.1,
    numPredict = 700,
    numCtx,
    timeoutMs,
    keepAlive,
    think,
}) {
    if (!Array.isArray(messages) || messages.length === 0) {
        throw analyticsError("The local AI model requires a message.", 500);
    }
    const config = getOllamaConfig();
    const body = {
        model: config.model,
        messages: messages.map(({ role, content }) => ({
            role: role === "assistant" ? "assistant" : role === "system" ? "system" : "user",
            content: String(content || ""),
        })),
        stream: false,
        keep_alive: keepAlive || config.keepAlive,
        options: {
            temperature,
            num_predict: numPredict,
            num_ctx: numCtx || 8192,
        },
    };
    if (format) body.format = format;
    // Optional thinking control for models that support it.
    if (think !== undefined) body.think = think;

    const { data, elapsedMs } = await requestJson("/api/chat", body, timeoutMs);
    const content = data.message?.content;
    if (typeof content !== "string" || !content.trim()) {
        throw analyticsError("The local AI model returned an empty answer.", 502, { code: "OLLAMA_EMPTY" });
    }
    return { content, elapsedMs, metrics: toMetrics(data) };
}

module.exports = { getOllamaConfig, generate, chat, toMetrics };
