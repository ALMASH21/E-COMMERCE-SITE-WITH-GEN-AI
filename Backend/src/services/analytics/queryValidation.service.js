const mongoose = require("mongoose");
const { analyticsError } = require("./errors");
const { getAllowedCollections } = require("./schema.service");
const { clampInt } = require("./utils");

const MAX_RESULT_ROWS = clampInt(process.env.ANALYTICS_MAX_ROWS, 100, 1, 500);
const MAX_PIPELINE_STAGES = 12;
const MAX_LOOKUPS = 2;
const MAX_DEPTH = 10;

const ALLOWED_OPERATIONS = new Set(["aggregate", "find", "countDocuments"]);
const ALLOWED_STAGES = new Set([
    "$match",
    "$group",
    "$sort",
    "$project",
    "$lookup",
    "$unwind",
    "$limit",
    "$count",
    "$addFields",
    "$set",
]);

const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

// A deliberately broad but explicit expression allowlist. Unknown $ operators
// are rejected instead of being passed through to MongoDB.
const ALLOWED_OPERATORS = new Set([
    "$eq", "$ne", "$gt", "$gte", "$lt", "$lte", "$in", "$nin", "$exists",
    "$regex", "$options", "$size", "$all", "$elemMatch", "$not", "$and", "$or", "$nor", "$expr", "$type", "$mod",
    "$sum", "$avg", "$min", "$max", "$first", "$last", "$push", "$addToSet", "$count",
    "$stdDevPop", "$stdDevSamp",
    "$toObjectId", "$toString", "$toLower", "$toUpper", "$concat", "$substr", "$substrCP",
    "$arrayElemAt", "$ifNull", "$cond", "$switch", "$add", "$subtract", "$multiply", "$divide",
    "$abs", "$ceil", "$floor", "$round", "$trunc", "$mod", "$size", "$filter", "$map", "$reduce",
    "$literal", "$dateToString", "$dateFromString", "$dateFromParts", "$dateToParts", "$dateTrunc",
    "$dateAdd", "$dateSubtract", "$dateDiff", "$year", "$month", "$dayOfMonth", "$dayOfWeek",
    "$hour", "$minute", "$second", "$mergeObjects", "$objectToArray", "$arrayToObject",
    "$getField", "$setField", "$regexMatch", "$isNumber", "$convert", "$strLenCP", "$split",
    "$trim", "$ltrim", "$rtrim", "$indexOfCP", "$slice", "$range", "$zip", "$let",
]);

function reject(reason) {
    const error = analyticsError(
        "I could not turn that question into a safe analytics query. Please try rephrasing it.",
        422,
        { code: "ANALYTICS_QUERY_REJECTED" },
    );
    error.reason = reason;
    return error;
}

function getQueryTimeoutMs() {
    const value = Number.parseInt(process.env.ANALYTICS_QUERY_TIMEOUT_MS, 10);
    return Number.isFinite(value) && value > 0 ? value : 8000;
}

function assertPlainObject(value, label) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw reject(`${label} must be an object.`);
    }
}

function assertFieldName(key, label) {
    if (typeof key !== "string" || key.length === 0 || key.length > 80) {
        throw reject(`${label} contains an invalid field name.`);
    }
    if (FORBIDDEN_KEYS.has(key) || key.includes("\0")) {
        throw reject(`${label} contains a forbidden field name.`);
    }
    if (!/^[A-Za-z_][A-Za-z0-9_.]*$/.test(key)) {
        throw reject(`${label} contains an unsupported field name.`);
    }
}

function assertSimpleAlias(key, label) {
    if (typeof key !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
        throw reject(`${label} must use a simple camelCase alias.`);
    }
}

function walkOperators(value, depth = 0) {
    if (depth > MAX_DEPTH) throw reject("The generated query is nested too deeply.");
    if (value === null || value === undefined) return;
    if (Array.isArray(value)) {
        value.forEach((item) => walkOperators(item, depth + 1));
        return;
    }
    if (typeof value !== "object") return;

    for (const [key, child] of Object.entries(value)) {
        if (FORBIDDEN_KEYS.has(key) || key.includes("\0")) {
            throw reject("The generated query contains a forbidden key.");
        }
        if (key.startsWith("$") && !ALLOWED_OPERATORS.has(key)) {
            throw reject(`The generated query uses an unsupported operator (${key}).`);
        }
        walkOperators(child, depth + 1);
    }
}

function validateFilter(filter, label = "$match") {
    assertPlainObject(filter, label);

    for (const [key, value] of Object.entries(filter)) {
        if (key.startsWith("$")) {
            if (!["$and", "$or", "$nor", "$expr"].includes(key)) {
                throw reject(`${label} uses an unsupported top-level operator.`);
            }
            if (["$and", "$or", "$nor"].includes(key)) {
                if (!Array.isArray(value) || value.length === 0) {
                    throw reject(`${label} uses an invalid logical operator.`);
                }
                value.forEach((item) => validateFilter(item, label));
            }
        } else {
            assertFieldName(key, label);
        }
    }

    walkOperators(filter);
    return filter;
}

function validateSort(sort, label = "$sort") {
    assertPlainObject(sort, label);
    for (const [key, direction] of Object.entries(sort)) {
        assertFieldName(key, label);
        if (direction !== 1 && direction !== -1) {
            throw reject(`${label} directions must be 1 or -1.`);
        }
    }
    return sort;
}

function validateStageProjection(projection, label) {
    assertPlainObject(projection, label);
    for (const [key, value] of Object.entries(projection)) {
        assertFieldName(key, label);
        if (value !== 0 && value !== 1) {
            if (typeof value !== "object" || value === null) {
                throw reject(`${label} values must be 0, 1 or an expression.`);
            }
            walkOperators(value);
        }
    }
    return projection;
}

function validateFindProjection(projection) {
    assertPlainObject(projection, "projection");
    for (const [key, value] of Object.entries(projection)) {
        assertFieldName(key, "projection");
        if (value !== 0 && value !== 1) {
            throw reject("find projection values must be 0 or 1.");
        }
    }
    return projection;
}

function validateLimitValue(value, label) {
    if (!Number.isInteger(value) || value < 1) {
        throw reject(`${label} must be a positive integer.`);
    }
    return Math.min(value, MAX_RESULT_ROWS);
}

function validateLookup(lookup, state) {
    assertPlainObject(lookup, "$lookup");
    const allowed = ["from", "localField", "foreignField", "as"];
    for (const key of Object.keys(lookup)) {
        if (!allowed.includes(key)) {
            throw reject("$lookup only supports from, localField, foreignField and as.");
        }
    }
    if (typeof lookup.from !== "string" || !getAllowedCollections().includes(lookup.from)) {
        throw reject("$lookup references an unauthorized collection.");
    }
    assertFieldName(lookup.localField, "$lookup.localField");
    assertFieldName(lookup.foreignField, "$lookup.foreignField");
    assertSimpleAlias(lookup.as, "$lookup.as");
    state.lookupCount += 1;
    if (state.lookupCount > MAX_LOOKUPS) {
        throw reject(`The generated query uses more than ${MAX_LOOKUPS} lookups.`);
    }
}

function validateUnwind(unwind) {
    if (typeof unwind === "string") {
        if (!unwind.startsWith("$")) throw reject("$unwind path must start with $.");
        assertFieldName(unwind.slice(1), "$unwind");
        return;
    }
    assertPlainObject(unwind, "$unwind");
    const allowed = ["path", "includeArrayIndex", "preserveNullAndEmptyArrays"];
    for (const key of Object.keys(unwind)) {
        if (!allowed.includes(key)) throw reject("$unwind contains an unsupported option.");
    }
    if (typeof unwind.path !== "string" || !unwind.path.startsWith("$")) {
        throw reject("$unwind path must start with $.");
    }
    assertFieldName(unwind.path.slice(1), "$unwind");
    if (unwind.includeArrayIndex !== undefined) {
        assertSimpleAlias(unwind.includeArrayIndex, "$unwind.includeArrayIndex");
    }
    if (unwind.preserveNullAndEmptyArrays !== undefined && typeof unwind.preserveNullAndEmptyArrays !== "boolean") {
        throw reject("$unwind preserveNullAndEmptyArrays must be a boolean.");
    }
}

function validateGroup(group) {
    assertPlainObject(group, "$group");
    if (!Object.prototype.hasOwnProperty.call(group, "_id")) {
        throw reject("$group must include an _id field.");
    }
    for (const [key, value] of Object.entries(group)) {
        if (key === "_id") {
            walkOperators(value);
            continue;
        }
        assertFieldName(key, "$group");
        walkOperators(value);
    }
}

function validateAggregateStage(stage, state) {
    assertPlainObject(stage, "aggregation stage");
    const keys = Object.keys(stage);
    if (keys.length !== 1) throw reject("Each aggregation stage must contain exactly one operator.");
    const name = keys[0];
    if (!ALLOWED_STAGES.has(name)) throw reject(`Aggregation stage ${name} is not allowed.`);
    const payload = stage[name];

    switch (name) {
        case "$match":
            validateFilter(payload, "$match");
            break;
        case "$group":
            validateGroup(payload);
            break;
        case "$sort":
            validateSort(payload, "$sort");
            break;
        case "$project":
            validateStageProjection(payload, "$project");
            break;
        case "$lookup":
            validateLookup(payload, state);
            break;
        case "$unwind":
            validateUnwind(payload);
            break;
        case "$limit":
            validateLimitValue(payload, "$limit");
            break;
        case "$count":
            assertSimpleAlias(payload, "$count");
            break;
        case "$addFields":
        case "$set":
            assertPlainObject(payload, name);
            for (const [key, value] of Object.entries(payload)) {
                assertFieldName(key, name);
                walkOperators(value);
            }
            break;
        default:
            throw reject(`Aggregation stage ${name} is not allowed.`);
    }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})?)?$/;
const OBJECT_ID = /^[a-f\d]{24}$/i;

function coerceQueryValues(value, key = "") {
    if (value === null || value === undefined) return value;
    if (value instanceof Date) return value;
    if (value instanceof mongoose.Types.ObjectId) return value;
    if (Array.isArray(value)) return value.map((item) => coerceQueryValues(item, key));
    if (typeof value === "object") {
        const output = {};
        for (const [childKey, childValue] of Object.entries(value)) {
            output[childKey] = coerceQueryValues(childValue, childKey);
        }
        return output;
    }
    if (typeof value === "string") {
        if (OBJECT_ID.test(value) && (key === "_id" || key.endsWith("Id") || key.endsWith("_id"))) {
            return new mongoose.Types.ObjectId(value);
        }
        if (ISO_DATE.test(value)) {
            const date = new Date(value);
            if (!Number.isNaN(date.getTime())) return date;
        }
    }
    return value;
}

function validateAggregate(raw) {
    if (!Array.isArray(raw.pipeline) || raw.pipeline.length === 0) {
        throw reject("The aggregation pipeline is empty.");
    }
    if (raw.pipeline.length > MAX_PIPELINE_STAGES) {
        throw reject(`The aggregation pipeline exceeds ${MAX_PIPELINE_STAGES} stages.`);
    }

    const state = { lookupCount: 0 };
    raw.pipeline.forEach((stage) => validateAggregateStage(stage, state));

    // Clamp any explicit limit and always finish with a hard row cap. A stage
    // after $limit (for example $unwind) could otherwise increase row count.
    const pipeline = raw.pipeline.map((stage) => (
        stage.$limit !== undefined
            ? { $limit: validateLimitValue(stage.$limit, "$limit") }
            : stage
    ));
    if (pipeline[pipeline.length - 1].$limit === undefined) {
        pipeline.push({ $limit: MAX_RESULT_ROWS });
    }

    return {
        query: { operation: "aggregate", collection: raw.collection, pipeline },
        meta: { stageCount: pipeline.length, lookupCount: state.lookupCount },
    };
}

function validateFind(raw) {
    const filter = validateFilter(raw.filter ?? raw.query ?? {}, "filter");
    const query = { operation: "find", collection: raw.collection, filter };

    if (raw.projection !== undefined) {
        query.projection = validateFindProjection(raw.projection);
    }
    if (raw.sort !== undefined) {
        query.sort = validateSort(raw.sort, "sort");
    }
    if (raw.limit === undefined) {
        query.limit = MAX_RESULT_ROWS;
    } else {
        if (!Number.isInteger(raw.limit) || raw.limit < 1) {
            throw reject("limit must be a positive integer.");
        }
        query.limit = Math.min(raw.limit, MAX_RESULT_ROWS);
    }

    return { query, meta: { stageCount: 0, lookupCount: 0 } };
}

function validateCount(raw) {
    return {
        query: {
            operation: "countDocuments",
            collection: raw.collection,
            filter: validateFilter(raw.filter ?? raw.query ?? {}, "filter"),
        },
        meta: { stageCount: 0, lookupCount: 0 },
    };
}

function validateQuery(raw) {
    assertPlainObject(raw, "Generated query");
    const operation = String(raw.operation || "");
    if (!ALLOWED_OPERATIONS.has(operation)) {
        throw reject("The generated query uses an unsupported operation.");
    }
    if (typeof raw.collection !== "string" || !getAllowedCollections().includes(raw.collection)) {
        throw reject("The generated query references an unauthorized collection.");
    }

    let result;
    if (operation === "aggregate") result = validateAggregate(raw);
    else if (operation === "find") result = validateFind(raw);
    else result = validateCount(raw);

    result.query = coerceQueryValues(result.query);
    result.meta = {
        ...result.meta,
        maxRows: MAX_RESULT_ROWS,
        timeoutMs: getQueryTimeoutMs(),
    };
    return result;
}

module.exports = {
    MAX_RESULT_ROWS,
    MAX_PIPELINE_STAGES,
    MAX_LOOKUPS,
    ALLOWED_OPERATIONS,
    ALLOWED_STAGES,
    getQueryTimeoutMs,
    validateQuery,
    validateAggregate,
    validateFind,
    validateCount,
    validateFilter,
    validateLookup,
    coerceQueryValues,
};
