const documents = [
    {
        id: "storefront-shipping",
        title: "Shipping statement shown on product pages",
        source: "Frontend/src/ScreenPages.jsx",
        text: "The product page currently states: Complimentary shipping over ₹150.",
        topics: ["shipping", "delivery", "cost", "free"],
    },
    {
        id: "checkout-shipping",
        title: "Shipping amounts calculated by checkout",
        source: "Backend/src/routes/ordersRouter.js",
        text: "The checkout implementation currently charges ₹0 for standard shipping and ₹18 for express shipping. It does not enforce a ₹150 free-shipping threshold. This conflicts with the product-page statement; the applicable policy is unverified.",
        topics: ["shipping", "delivery", "cost", "free"],
    },
    {
        id: "storefront-returns",
        title: "Returns statement shown on product pages",
        source: "Frontend/src/ScreenPages.jsx",
        text: "The product page currently states: Returns accepted within 30 days of delivery. The store data does not specify eligibility exclusions, refund timing, or the return process.",
        topics: ["return", "refund", "exchange"],
    },
];

function retrieveStoreKnowledge(query, limit = 3) {
    const terms = String(query || "").toLowerCase().match(/[a-z0-9]{3,}/g) || [];
    if (!terms.length) return [];

    return documents
        .map((document) => {
            const searchable = `${document.title} ${document.text} ${document.topics.join(" ")}`.toLowerCase();
            const score = new Set(terms.filter((term) => searchable.includes(term))).size;
            return { document, score };
        })
        .filter((entry) => entry.score > 0)
        .sort((left, right) => right.score - left.score)
        .slice(0, limit)
        .map(({ document }) => ({
            id: document.id,
            title: document.title,
            source: document.source,
            text: document.text,
        }));
}

module.exports = { retrieveStoreKnowledge };
