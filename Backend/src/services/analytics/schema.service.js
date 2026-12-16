const mongoose = require("mongoose");
const userModel = require("../../models/user-model");
const productModel = require("../../models/product-model");
const orderModel = require("../../models/order-model");
const activityEventModel = require("../../models/activity-event-model");
const { schemaCache } = require("./cache.service");

// Only business-safe collections are exposed to the model. Staff accounts and
// customer AI memory stay out of the analytics surface entirely.
const COLLECTION_MODELS = [
    {
        model: orderModel,
        label: "Orders",
        exclude: ["__v"],
    },
    {
        model: productModel,
        label: "Products",
        exclude: ["__v", "image", "bgcolor", "panelcolor", "textcolor"],
    },
    {
        model: userModel,
        label: "Customers",
        exclude: ["__v", "password", "googleId", "cart", "orders", "wishlist", "addresses", "picture"],
    },
    {
        model: activityEventModel,
        label: "Customer activity events",
        exclude: ["__v"],
    },
];

function refCollectionName(ref) {
    if (!ref) return null;
    try {
        return mongoose.model(ref).collection.name;
    } catch {
        return String(ref);
    }
}

function describeType(schemaType) {
    if (!schemaType) return null;
    const instance = schemaType.instance || "Mixed";
    const options = schemaType.options || {};
    const enumValues = Array.isArray(schemaType.enumValues) && schemaType.enumValues.length
        ? ` enum:[${schemaType.enumValues.join(", ")}]`
        : "";

    if (instance === "ObjectId") {
        const ref = options.ref || schemaType.caster?.options?.ref;
        return ref ? `ObjectId ref:${refCollectionName(ref)}` : "ObjectId";
    }
    if (instance === "Array") {
        if (schemaType.schema) return "Array<Object>";
        const caster = schemaType.caster;
        if (!caster) return "Array";
        if (caster.instance === "ObjectId") {
            const ref = caster.options?.ref;
            return ref ? `Array<ObjectId ref:${refCollectionName(ref)}>` : "Array<ObjectId>";
        }
        return `Array<${caster.instance || "Mixed"}>`;
    }
    if (instance === "Embedded" || instance === "Subdocument") return "Object";
    if (instance === "Mixed") return "Mixed (flexible object)";
    if (instance === "Decimal128") return "Number";
    if (["String", "Number", "Boolean", "Date", "Buffer"].includes(instance)) {
        return `${instance}${enumValues}`;
    }
    return `${instance}${enumValues}`;
}

function buildDefinitions() {
    const definitions = COLLECTION_MODELS.map(({ model, label, exclude }) => {
        const collection = model.collection.name;
        const fields = {};
        const relationships = [];

        for (const [path, schemaType] of Object.entries(model.schema.paths)) {
            if (path === "__v" || exclude.includes(path)) continue;
            const description = describeType(schemaType);
            if (!description) continue;
            fields[path] = description;

            const ref = schemaType.options?.ref || schemaType.caster?.options?.ref;
            if (ref) {
                relationships.push({
                    field: path,
                    references: `${refCollectionName(ref)}._id`,
                });
            }
        }

        let indexes = [];
        try {
            indexes = model.schema.indexes().map(([keys, options]) => ({
                keys: Object.keys(keys),
                unique: options?.unique === true,
            }));
        } catch {
            indexes = [];
        }

        return { collection, label, fields, relationships, indexes };
    });

    return {
        definitions,
        byCollection: new Map(definitions.map((definition) => [definition.collection, definition])),
        generatedAt: new Date().toISOString(),
    };
}

function getSchemaMetadata() {
    const cached = schemaCache.get("analytics-schema-v1");
    if (cached) return cached;
    return schemaCache.set("analytics-schema-v1", buildDefinitions());
}

function getAllowedCollections() {
    return getSchemaMetadata().definitions.map((definition) => definition.collection);
}

function isAllowedCollection(collection) {
    return getSchemaMetadata().byCollection.has(String(collection || ""));
}

// Send only the collections that the question is likely to touch.
function selectCollections(question) {
    const text = String(question || "").toLowerCase();
    const selected = new Set();
    const has = (pattern) => pattern.test(text);

    if (has(/\b(order|orders|sale|sales|revenue|sold|shipment|shipping|delivery|delivered|cancel|cancelled|purchase|purchases|aov|average order)\b/)) {
        selected.add("orders");
    }
    if (has(/\b(product|products|inventory|stock|category|categories|best.?sell|top.?sell|sku|bestseller)\b/)) {
        selected.add("products");
        selected.add("orders");
    }
    if (has(/\b(customer|customers|user|users|register|registered|registration|signup|sign.?up|account|accounts|buyer|buyers|member|members)\b/)) {
        selected.add("users");
    }
    if (has(/\b(activity|activities|view|views|viewed|search|searches|searched|wishlist|cart|engagement|browse|browsed|traffic)\b/)) {
        selected.add("activityevents");
    }
    if (selected.has("users") && has(/\b(top|most|spend|spent|order|orders|revenue|value|highest)\b/)) {
        selected.add("orders");
    }
    if (selected.size === 0) {
        selected.add("orders");
        selected.add("products");
        selected.add("users");
    }

    const metadata = getSchemaMetadata();
    return metadata.definitions.filter((definition) => selected.has(definition.collection));
}

function getSchemaContext(question) {
    const metadata = getSchemaMetadata();
    const selected = selectCollections(question);
    const selectedNames = new Set(selected.map((definition) => definition.collection));
    const collections = selected.map((definition) => ({
        name: definition.collection,
        label: definition.label,
        fields: definition.fields,
        relationships: definition.relationships,
        indexes: definition.indexes,
    }));

    return {
        collections,
        allowedCollections: metadata.definitions.map((definition) => definition.collection),
        omittedCollections: metadata.definitions
            .filter((definition) => !selectedNames.has(definition.collection))
            .map((definition) => definition.collection),
        generatedAt: metadata.generatedAt,
    };
}

function formatSchemaForPrompt(context) {
    return JSON.stringify({
        collections: context.collections.map((collection) => ({
            name: collection.name,
            label: collection.label,
            fields: collection.fields,
            relationships: collection.relationships,
        })),
        notes: [
            "All amounts are stored in Indian rupees (INR).",
            "createdAt and updatedAt are BSON dates.",
            "References are BSON ObjectIds. Use $lookup with localField/foreignField for joins.",
            "Do not use $lookup.pipeline or $lookup.let.",
            "For direct ObjectId comparisons use $toObjectId or $toString.",
            "Exclude orders with status 'Cancelled' from revenue and sales totals.",
        ],
    });
}

module.exports = {
    getSchemaMetadata,
    getSchemaContext,
    getAllowedCollections,
    isAllowedCollection,
    selectCollections,
    formatSchemaForPrompt,
};
