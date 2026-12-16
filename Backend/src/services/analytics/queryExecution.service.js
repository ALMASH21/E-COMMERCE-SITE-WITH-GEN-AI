const mongoose = require("mongoose");
const { analyticsError } = require("./errors");
const { resultCache } = require("./cache.service");
const { stableStringify, serializeValue } = require("./utils");
const { getQueryTimeoutMs, MAX_RESULT_ROWS } = require("./queryValidation.service");

function sanitizeRow(row) {
    if (!row || typeof row !== "object") return { value: serializeValue(row) };
    const output = {};
    for (const [key, value] of Object.entries(row)) {
        output[key] = serializeValue(value);
    }
    return output;
}

async function executeQuery(query) {
    const db = mongoose.connection.db;
    if (!db) {
        throw analyticsError("The analytics database is not connected.", 503, { code: "ANALYTICS_DB_UNAVAILABLE" });
    }

    const cacheKey = `v1:${stableStringify(query)}`;
    const cached = resultCache.get(cacheKey);
    if (cached) {
        return { ...cached, cached: true };
    }

    const startedAt = Date.now();
    const timeoutMs = getQueryTimeoutMs();
    const collection = db.collection(query.collection);

    try {
        let rows = [];
        if (query.operation === "aggregate") {
            rows = await collection.aggregate(query.pipeline, {
                maxTimeMS: timeoutMs,
                allowDiskUse: false,
            }).toArray();
        } else if (query.operation === "find") {
            const options = { maxTimeMS: timeoutMs };
            if (query.projection) options.projection = query.projection;
            if (query.sort) options.sort = query.sort;
            options.limit = query.limit || MAX_RESULT_ROWS;
            rows = await collection.find(query.filter, options).toArray();
        } else if (query.operation === "countDocuments") {
            const count = await collection.countDocuments(query.filter, { maxTimeMS: timeoutMs });
            rows = [{ count }];
        } else {
            throw analyticsError("Unsupported analytics operation.", 400);
        }

        const sanitizedRows = (Array.isArray(rows) ? rows : [])
            .slice(0, MAX_RESULT_ROWS)
            .map(sanitizeRow);

        const result = {
            rows: sanitizedRows,
            rowCount: sanitizedRows.length,
            elapsedMs: Date.now() - startedAt,
            cached: false,
        };
        resultCache.set(cacheKey, result);
        return result;
    } catch (error) {
        if (error.status) throw error;
        console.error(`[analytics] Query execution failed (${query.operation} on ${query.collection}): ${error.message}`);
        if (error.code === 50 || /maxTimeMS|operation exceeded time limit/i.test(error.message || "")) {
            throw analyticsError("The analytics query took too long. Try a narrower question.", 504, { code: "ANALYTICS_QUERY_TIMEOUT" });
        }
        throw analyticsError("The analytics query could not be completed.", 500, { code: "ANALYTICS_QUERY_FAILED" });
    }
}

module.exports = { executeQuery, sanitizeRow };
