const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const validation = require("../src/services/analytics/queryValidation.service");

const baseAggregate = (pipeline) => ({
    operation: "aggregate",
    collection: "orders",
    pipeline,
});

test("accepts a safe revenue aggregate and always appends a row cap", () => {
    const result = validation.validateQuery(baseAggregate([
        { $match: { status: { $ne: "Cancelled" } } },
        { $group: { _id: null, revenue: { $sum: { $subtract: ["$subtotal", "$discount"] } } } },
    ]));

    assert.equal(result.query.operation, "aggregate");
    assert.equal(result.query.collection, "orders");
    assert.equal(result.query.pipeline.at(-1).$limit, validation.MAX_RESULT_ROWS);
    assert.ok(result.query.pipeline[0].$match.createdAt === undefined);
});

test("rejects write and JavaScript aggregation stages", () => {
    for (const stage of [
        { $out: "stolen" },
        { $merge: { into: "stolen" } },
        { $graphLookup: { from: "users", startWith: "$customer", connectFromField: "x", connectToField: "y", as: "z" } },
        { $facet: { total: [{ $count: "count" }] } },
        { $setWindowFields: { output: { total: { $sum: "$total" } } } },
    ]) {
        assert.throws(
            () => validation.validateQuery(baseAggregate([stage])),
            /safe analytics query/,
            `expected ${Object.keys(stage)[0]} to be rejected`,
        );
    }
});

test("rejects unsafe match operators", () => {
    for (const filter of [
        { $where: "sleep(1000)" },
        { total: { $function: { body: "function(){}", args: [], lang: "js" } } },
        { total: { $accumulator: { init: "function(){}" } } },
        { $text: { $search: "secret" } },
    ]) {
        assert.throws(
            () => validation.validateQuery(baseAggregate([{ $match: filter }])),
            /safe analytics query/,
        );
    }
});

test("rejects unauthorized collections", () => {
    assert.throws(
        () => validation.validateQuery({ operation: "countDocuments", collection: "owners", filter: {} }),
        /safe analytics query/,
    );
    assert.throws(
        () => validation.validateQuery({ operation: "find", collection: "usershoppingmemories", filter: {} }),
        /safe analytics query/,
    );
});

test("restricts lookups to simple joins on allowed collections", () => {
    const valid = validation.validateQuery(baseAggregate([
        {
            $lookup: {
                from: "users",
                localField: "customer",
                foreignField: "_id",
                as: "customerInfo",
            },
        },
        { $limit: 10 },
    ]));
    assert.equal(valid.meta.lookupCount, 1);

    assert.throws(
        () => validation.validateQuery(baseAggregate([
            {
                $lookup: {
                    from: "users",
                    pipeline: [{ $match: {} }],
                    as: "customerInfo",
                },
            },
        ])),
        /safe analytics query/,
    );
    assert.throws(
        () => validation.validateQuery(baseAggregate([
            {
                $lookup: {
                    from: "owners",
                    localField: "customer",
                    foreignField: "_id",
                    as: "staffInfo",
                },
            },
        ])),
        /safe analytics query/,
    );
});

test("clamps find limits and rejects invalid limits", () => {
    const result = validation.validateQuery({
        operation: "find",
        collection: "products",
        filter: {},
        sort: { stock: 1 },
        limit: 5000,
    });
    assert.equal(result.query.limit, validation.MAX_RESULT_ROWS);

    assert.throws(
        () => validation.validateQuery({
            operation: "find",
            collection: "products",
            filter: {},
            limit: 0,
        }),
        /safe analytics query/,
    );
});

test("enforces the final row cap even when a limit appears before unwind", () => {
    const result = validation.validateQuery(baseAggregate([
        { $limit: 1000 },
        { $unwind: "$items" },
    ]));
    const limits = result.query.pipeline.filter((stage) => stage.$limit !== undefined);
    assert.equal(limits.length, 2);
    assert.ok(limits.every((stage) => stage.$limit <= validation.MAX_RESULT_ROWS));
    assert.equal(result.query.pipeline.at(-1).$limit, validation.MAX_RESULT_ROWS);
});

test("rejects prototype pollution keys and deeply nested queries", () => {
    const polluted = JSON.parse('{"operation":"find","collection":"users","filter":{"__proto__":{"admin":true}}}');
    assert.throws(() => validation.validateQuery(polluted), /safe analytics query/);

    let nested = { value: 1 };
    for (let index = 0; index < 20; index += 1) nested = { nested };
    assert.throws(
        () => validation.validateQuery(baseAggregate([{ $match: { $expr: nested } }])),
        /safe analytics query/,
    );
});

test("converts ISO date strings and ObjectId strings safely", () => {
    const result = validation.validateQuery(baseAggregate([
        {
            $match: {
                createdAt: { $gte: "2026-11-01T00:00:00.000Z" },
                customer: "507f1f77bcf86cd799439011",
                _id: "507f191e810c19729de860ea",
            },
        },
    ]));
    assert.ok(result.query.pipeline[0].$match.createdAt.$gte instanceof Date);
    assert.equal(String(result.query.pipeline[0].$match.customer), "507f1f77bcf86cd799439011");
    assert.ok(result.query.pipeline[0].$match._id instanceof mongoose.Types.ObjectId);
});

test("supports countDocuments and find projections", () => {
    const count = validation.validateQuery({
        operation: "countDocuments",
        collection: "users",
        filter: { role: "customer" },
    });
    assert.equal(count.query.operation, "countDocuments");

    const find = validation.validateQuery({
        operation: "find",
        collection: "products",
        filter: { status: "Active" },
        projection: { name: 1, stock: 1, price: 1 },
        sort: { stock: 1 },
        limit: 20,
    });
    assert.deepEqual(find.query.projection, { name: 1, stock: 1, price: 1 });
    assert.equal(find.query.limit, 20);
});
