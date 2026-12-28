const documents = [
    {
        id: "shipping-policy",
        title: "Shipping policy",
        source: "FasGifts Store Policies page",
        text: "Standard shipping is complimentary on every order with no minimum spend. Express shipping costs ₹18. Checkout estimates standard delivery at 3–5 business days and express delivery at 1–2 business days.",
        topics: ["shipping", "delivery", "cost", "free"],
    },
    {
        id: "returns-refunds-policy",
        title: "Returns and refunds policy",
        source: "FasGifts Store Policies page",
        text: "Return requests are accepted within 30 days of delivery for unused items in their original packaging. Returns are reviewed manually. This demo does not collect or process payments, so refunds are not automatic and are handled manually after review; no refund timing is promised.",
        topics: ["return", "refund", "exchange"],
    },
    {
        id: "warranty-policy",
        title: "Warranty policy",
        source: "FasGifts Store Policies page",
        text: "A warranty applies only when its duration and coverage are explicitly stated on that product's listing. Otherwise, no additional store warranty is promised.",
        topics: ["warranty", "guarantee", "coverage"],
    },
    {
        id: "support-contact",
        title: "Customer support contact",
        source: "FasGifts Store Policies page",
        text: "FasGifts has not published an official customer-support email address or phone number. Do not invent or guess contact details.",
        topics: ["support", "contact", "help"],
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
