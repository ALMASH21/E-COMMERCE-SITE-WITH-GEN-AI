// Small bounded in-memory TTL cache. No Redis is needed for a single-process
// owner-only analytics feature, and this keeps every cached value process-local.
class TtlCache {
    constructor({ ttlMs, maxEntries = 200, name = "cache" }) {
        this.ttlMs = ttlMs;
        this.maxEntries = maxEntries;
        this.name = name;
        this.entries = new Map();
        this.hits = 0;
        this.misses = 0;
    }

    get(key) {
        const entry = this.entries.get(key);
        if (!entry) {
            this.misses += 1;
            return undefined;
        }
        if (entry.expiresAt <= Date.now()) {
            this.entries.delete(key);
            this.misses += 1;
            return undefined;
        }
        this.hits += 1;
        return entry.value;
    }

    set(key, value) {
        if (this.entries.has(key)) this.entries.delete(key);
        this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs });
        while (this.entries.size > this.maxEntries) {
            const oldest = this.entries.keys().next().value;
            if (oldest === undefined) break;
            this.entries.delete(oldest);
        }
        return value;
    }

    delete(key) {
        this.entries.delete(key);
    }

    clear() {
        this.entries.clear();
    }

    stats() {
        return { name: this.name, size: this.entries.size, hits: this.hits, misses: this.misses };
    }
}

const schemaCache = new TtlCache({ ttlMs: 10 * 60 * 1000, maxEntries: 5, name: "schema" });
const pipelineCache = new TtlCache({ ttlMs: 10 * 60 * 1000, maxEntries: 250, name: "pipeline" });
const resultCache = new TtlCache({ ttlMs: 30 * 1000, maxEntries: 250, name: "result" });

module.exports = { TtlCache, schemaCache, pipelineCache, resultCache };
