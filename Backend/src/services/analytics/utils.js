function normalizeQuestion(question) {
    return String(question || "")
        .trim()
        .toLowerCase()
        .replace(/[?!.]+$/g, "")
        .trim()
        .replace(/\s+/g, " ");
}

function clampInt(value, fallback, min, max) {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
}

// Stable stringify is used for cache keys so equivalent query objects hit the
// same entry even when the model emits keys in a different order.
function stableStringify(value) {
    if (value === null || value === undefined) return "null";
    if (value instanceof Date) return JSON.stringify(value.toISOString());
    if (typeof value === "object" && typeof value.toHexString === "function") {
        return JSON.stringify(String(value));
    }
    if (Array.isArray(value)) {
        return `[${value.map(stableStringify).join(",")}]`;
    }
    if (typeof value === "object") {
        return `{${Object.keys(value).sort().map((key) => (
            `${JSON.stringify(key)}:${stableStringify(value[key])}`
        )).join(",")}}`;
    }
    return JSON.stringify(value);
}

function truncateText(value, maxLength = 400) {
    const text = String(value);
    return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

// Convert Mongo/BSON values and nested documents into table-safe primitives.
function serializeValue(value, depth = 0) {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "object" && typeof value.toHexString === "function") {
        return String(value);
    }
    if (typeof value === "number" || typeof value === "boolean") return value;
    if (typeof value === "string") return truncateText(value);
    if (depth >= 4) return "[nested]";
    if (Array.isArray(value)) {
        return `[${value.slice(0, 20).map((item) => JSON.stringify(serializeValue(item, depth + 1))).join(", ")}]`;
    }
    if (typeof value === "object") {
        try {
            return truncateText(JSON.stringify(value, (key, item) => {
                if (item && typeof item === "object" && typeof item.toHexString === "function") return String(item);
                if (item instanceof Date) return item.toISOString();
                return item;
            }));
        } catch {
            return "[object]";
        }
    }
    return truncateText(String(value));
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {
    normalizeQuestion,
    clampInt,
    stableStringify,
    truncateText,
    serializeValue,
    sleep,
};
